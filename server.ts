import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {
  askTheMatch,
  generateInningsSummary,
  generateNonBlockingBallCommentary,
  getInningsSummaries,
} from './server/ai';
import {
  type AuthenticatedRequest,
  bootstrapEnvAdminIfConfigured,
  claimFirstRunAdmin,
  hasAnyAdmin,
  isEnvAdminConfigured,
  loginUser,
  optionalAuth,
  requireAdmin,
  requireAuth,
  signupUser,
} from './server/auth';
import { getRecentChat, postChatMessage } from './server/chat';
import { initDb } from './server/db';
import {
  computeScorecard,
  getBallsSince,
  getMatch,
  listMatches,
  seedDefaultMatches,
  simulateNextBall,
  type SimulateBallOverrides,
  updateBallCommentary,
} from './server/matchEngine';
import {
  createPrediction,
  getLeaderboard,
  getUserPredictions,
  scorePredictionsForOver,
} from './server/predictions';
import { MatchWebSocketHub } from './server/wsHub';

export interface AppServerHandle {
  app: express.Express;
  server: http.Server;
  wsHub: MatchWebSocketHub;
  triggerBall: (matchId: string, overrides?: SimulateBallOverrides) => ReturnType<typeof simulateNextBall>;
  stopSimulator: () => void;
}

export function createKrikbuzzServer(options?: {
  dbPath?: string;
  enableSimulator?: boolean;
  simulatorIntervalMs?: number;
}): AppServerHandle {
  initDb(options?.dbPath);
  seedDefaultMatches();
  bootstrapEnvAdminIfConfigured();
const app = express();

app.use(cors({
  origin: 'https://vijaya-a11y.github.io',
  credentials: true,
}));

app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));

  const server = http.createServer(app);
  const wsHub = new MatchWebSocketHub(server);

  let simulatorPaused = false;

  const triggerBall = (matchId: string, overrides?: SimulateBallOverrides) => {
    const result = simulateNextBall(matchId, overrides);

    // 1. Immediate sub-10ms WebSocket fan-out (NEVER blocked by LLM)
    wsHub.broadcastBall(result.ball, result.scorecard);

    // 2. Score predictions immediately when over completes & push live leaderboard
    if (result.overCompleted) {
      const scored = scorePredictionsForOver({
        matchId,
        cycle: result.overCompleted.cycle,
        innings: result.overCompleted.innings,
        over: result.overCompleted.over,
        actualRuns: result.overCompleted.actualRuns,
      });
      if (scored.scoredCount > 0 || wsHub.getConnectedCount(matchId) > 0) {
        const leaderboard = getLeaderboard(matchId);
        wsHub.broadcastLeaderboard(matchId, leaderboard, {
          innings: result.overCompleted.innings,
          over: result.overCompleted.over,
          actualRuns: result.overCompleted.actualRuns,
          actualBucket: result.overCompleted.actualBucket,
        });
      }
    }

    // 3. Non-blocking async Gemini commentary upgrade
    void generateNonBlockingBallCommentary(result.ball).then((aiLine) => {
      if (aiLine) {
        updateBallCommentary(matchId, result.ball.seq, aiLine);
        wsHub.broadcastCommentaryUpdate(matchId, result.ball.seq, aiLine);
      }
    });

    // 4. Good-to-have G2: AI innings summary with 3 highlights when innings ends
    if (result.inningsEnded) {
      void generateInningsSummary({
        matchId,
        cycle: result.inningsEnded.cycle,
        innings: result.inningsEnded.innings,
        battingTeam: result.inningsEnded.battingTeam,
        scoreLine: result.inningsEnded.scoreLine,
      }).then((summary) => {
        wsHub.broadcastInningsSummary(matchId, summary);
      });
    }

    return result;
  };

  // --- REQUIRED CONTRACT ROUTES ---

  // 1. Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // 2. Auth & Roles (M1)
  app.get('/api/auth/admin-status', (_req, res) => {
    res.json({
      hasAdmin: hasAnyAdmin() || isEnvAdminConfigured(),
      canClaimFirstRunAdmin: !hasAnyAdmin() && !isEnvAdminConfigured(),
    });
  });

  app.post('/api/auth/signup', (req, res) => {
    const result = signupUser({
      email: req.body?.email,
      password: req.body?.password,
      name: req.body?.name,
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.post('/api/auth/login', (req, res) => {
    const result = loginUser({
      email: req.body?.email,
      password: req.body?.password,
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/auth/admin-claim', (req, res) => {
    const result = claimFirstRunAdmin({
      email: req.body?.email,
      password: req.body?.password,
      name: req.body?.name,
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // 3. Matches & Sequenced Balls Replay (M2)
  app.get('/api/matches', (_req, res) => {
    const matches = listMatches().map((m) => ({
      ...m,
      scorecard: computeScorecard(m.id),
      connectedFans: wsHub.getConnectedCount(m.id),
    }));
    res.json({ matches });
  });

  app.get('/api/matches/:id', (req, res) => {
    const match = getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    res.json({
      match,
      scorecard: computeScorecard(match.id),
      summaries: getInningsSummaries(match.id),
      connectedFans: wsHub.getConnectedCount(match.id),
      simulatorPaused,
    });
  });

  app.get('/api/matches/:id/balls', (req, res) => {
    const match = getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const sinceParam = req.query.since;
    const since = sinceParam !== undefined ? Math.max(0, Number(sinceParam) || 0) : 0;
    const balls = getBallsSince(match.id, since, 1000);
    res.json({
      balls,
      lastSeq: balls.length > 0 ? balls[balls.length - 1].seq : since,
    });
  });

  // 4. Predictions & Live Leaderboard (M4)
  app.post('/api/matches/:id/predictions', requireAuth, (req: AuthenticatedRequest, res) => {
    const result = createPrediction({
      matchId: req.params.id,
      userId: req.user!.id,
      innings: req.body?.innings,
      over: req.body?.over,
      bucket: req.body?.bucket,
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.get('/api/matches/:id/predictions/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const match = getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    res.json({ predictions: getUserPredictions(match.id, req.user!.id) });
  });

  app.get('/api/matches/:id/leaderboard', (req, res) => {
    const match = getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    res.json({ leaderboard: getLeaderboard(match.id) });
  });

  // 5. Fan Chat with Rate Limit & AI Moderation (M5)
  app.get('/api/matches/:id/chat', (req, res) => {
    const match = getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    res.json({ messages: getRecentChat(match.id) });
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    const result = await postChatMessage({
      matchId: req.params.id,
      user: req.user!,
      text: req.body?.text,
    });
    if ('error' in result) {
      if (result.retryAfterMs) {
        res.setHeader('Retry-After', String(Math.ceil(result.retryAfterMs / 1000)));
      }
      res.status(result.status).json({ error: result.error });
      return;
    }
    wsHub.broadcastChat(req.params.id, result.message);
    res.status(201).json(result);
  });

  // 6. Grounded "Ask the Match" AI Q&A (M6)
  app.post('/api/matches/:id/ask', optionalAuth, async (req, res) => {
    const match = getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const question = String(req.body?.question || '').trim();
    if (!question) {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }
    if (question.length > 300) {
      res.status(400).json({ error: 'Question must be under 300 characters.' });
      return;
    }
    const result = await askTheMatch(match.id, question);
    res.json(result);
  });

  // 7. Innings Summaries (G2)
  app.get('/api/matches/:id/summaries', (req, res) => {
    const match = getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    res.json({ summaries: getInningsSummaries(match.id) });
  });

  // 8. Admin-Only Ball Simulator Control (M1 + Contract)
  app.post(
    '/api/matches/:id/simulate',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res) => {
      const match = getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const action = req.body?.action as string | undefined;
      if (action === 'pause') {
        simulatorPaused = true;
        res.json({ ok: true, simulatorPaused });
        return;
      }
      if (action === 'resume') {
        simulatorPaused = false;
        res.json({ ok: true, simulatorPaused });
        return;
      }

      const overrides: SimulateBallOverrides | undefined =
        req.body &&
        (req.body.runsOffBat !== undefined ||
          req.body.runs !== undefined ||
          req.body.isWicket !== undefined ||
          req.body.extraType !== undefined)
          ? {
              runsOffBat: req.body.runsOffBat ?? req.body.runs,
              isWicket: req.body.isWicket,
              extraType: req.body.extraType,
              wicketType: req.body.wicketType,
            }
          : undefined;

      const result = triggerBall(match.id, overrides);
      res.json({
        ball: result.ball,
        scorecard: result.scorecard,
        simulatorPaused,
      });
    }
  );

  // Always-live ball simulator for 'demo' (and 'ind-eng') — 1 ball every 2.5s (< 3s requirement), looping forever
  let simTimer: ReturnType<typeof setInterval> | null = null;
  if (options?.enableSimulator !== false) {
    const intervalMs = options?.simulatorIntervalMs ?? 2500;
    // Seed initial 3 balls on demo if completely empty so first-time visitors see live action right away
    if (getBallsSince('demo', 0, 1).length === 0) {
      triggerBall('demo');
      triggerBall('demo');
      triggerBall('demo');
    }
    if (getBallsSince('ind-eng', 0, 1).length === 0) {
      triggerBall('ind-eng');
      triggerBall('ind-eng');
    }

    let tick = 0;
    simTimer = setInterval(() => {
      if (simulatorPaused) return;
      tick += 1;
      try {
        triggerBall('demo');
        if (tick % 2 === 0) {
          triggerBall('ind-eng');
        }
      } catch (err) {
        console.error('[Simulator Error]', err);
      }
    }, intervalMs);
  }

  return {
    app,
    server,
    wsHub,
    triggerBall,
    stopSimulator: () => {
      if (simTimer) {
        clearInterval(simTimer);
        simTimer = null;
      }
    },
  };
}

async function startMainServer() {
  const PORT = Number(process.env.PORT || 3000);
  const { app, server } = createKrikbuzzServer({
    enableSimulator: true,
    simulatorIntervalMs: 2500,
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Krikbuzz Live server running on http://0.0.0.0:${PORT}`);
  });
}

// Only start listening when executed directly (not when imported by Vitest)
const isDirectExecution =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirectExecution) {
  startMainServer().catch((err) => {
    console.error('Failed to start Krikbuzz Live server:', err);
    process.exit(1);
  });
}
