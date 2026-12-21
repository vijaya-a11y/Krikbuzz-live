import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { resetRateLimitsForTest } from '../server/chat';
import { calculatePredictionPoints } from '../server/predictions';
import { type AppServerHandle, createKrikbuzzServer } from '../server';

let handle: AppServerHandle;
let baseUrl: string;
let wsBaseUrl: string;

async function jsonReq(path: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const body = await res.json();
  return { status: res.status, body };
}

beforeAll(async () => {
  process.env.ADMIN_EMAIL = 'admin@krikbuzz.test';
  process.env.ADMIN_PASSWORD = 'AdminPassword123!';
  handle = createKrikbuzzServer({
    dbPath: ':memory:',
    enableSimulator: false,
  });

  await new Promise<void>((resolve) => {
    handle.server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = handle.server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  handle.stopSimulator();
  handle.wsHub.close();
  await new Promise<void>((resolve) => handle.server.close(() => resolve()));
});

describe('Krikbuzz Live — Full Contract & Core Requirements Suite', () => {
  let fanToken = '';
  let fan2Token = '';
  let adminToken = '';

  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await jsonReq('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('M1: Auth signup, login, and server-side RBAC on /simulate', async () => {
    const signup = await jsonReq('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: 'fan1@example.com',
        password: 'password123',
        name: 'Aarav Fan',
      }),
    });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toBeTypeOf('string');
    expect(signup.body.user.role).toBe('fan');
    fanToken = signup.body.token;

    const signup2 = await jsonReq('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: 'fan2@example.com',
        password: 'password123',
        name: 'Meera Fan',
      }),
    });
    expect(signup2.status).toBe(201);
    fan2Token = signup2.body.token;

    // Unauthenticated simulate -> 401
    const unauthSim = await jsonReq('/api/matches/demo/simulate', { method: 'POST', body: '{}' });
    expect(unauthSim.status).toBe(401);

    // Fan simulate -> 403
    const fanSim = await jsonReq('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: '{}',
    });
    expect(fanSim.status).toBe(403);

    // Admin login -> 200 and can simulate
    const adminLogin = await jsonReq('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@krikbuzz.test',
        password: 'AdminPassword123!',
      }),
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');
    adminToken = adminLogin.body.token;

    const adminSim = await jsonReq('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runsOffBat: 4 }),
    });
    expect(adminSim.status).toBe(200);
    expect(adminSim.body.ball.seq).toBe(1);
    expect(adminSim.body.ball.runsOffBat).toBe(4);
  });

  it('M2: Matches list and sequenced ball replay via GET /api/matches/:id/balls?since=<seq>', async () => {
    const matches = await jsonReq('/api/matches');
    expect(matches.status).toBe(200);
    expect(matches.body.matches.some((m: { id: string }) => m.id === 'demo')).toBe(true);

    // Bowl 2 more balls (seq 2 and 3)
    handle.triggerBall('demo', { runsOffBat: 1 });
    handle.triggerBall('demo', { runsOffBat: 6 });

    const replay = await jsonReq('/api/matches/demo/balls?since=1');
    expect(replay.status).toBe(200);
    expect(replay.body.balls.map((b: { seq: number }) => b.seq)).toEqual([2, 3]);
  });

  it('M3: WebSocket reconnect replay in exact order before live balls + 50-client sub-1s fan-out', async () => {
    // Client reconnects with since=1: must receive seq 2, 3 (replay) THEN seq 4 (live)
    const receivedSeqs: number[] = [];
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=1`);

    await new Promise<void>((resolve, reject) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') {
          receivedSeqs.push(msg.seq);
          if (msg.seq === 4) resolve();
        } else if (msg.type === 'sync_complete') {
          // Trigger live ball #4 right after replay completes
          handle.triggerBall('demo', { runsOffBat: 2 });
        }
      });
      ws.on('error', reject);
    });
    ws.close();
    expect(receivedSeqs).toEqual([2, 3, 4]);

    // 50 concurrent clients live fan-out benchmark (<1000ms)
    const sockets: WebSocket[] = [];
    const readyPromises: Promise<void>[] = [];
    const receivedBall5: Promise<number>[] = [];

    for (let i = 0; i < 50; i++) {
      const sock = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=4`);
      sockets.push(sock);

      let resolveReady!: () => void;
      let resolveBall!: (ts: number) => void;
      readyPromises.push(new Promise<void>((r) => (resolveReady = r)));
      receivedBall5.push(new Promise<number>((r) => (resolveBall = r)));

      sock.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'sync_complete') resolveReady();
        if (msg.type === 'ball' && msg.seq === 5) resolveBall(Date.now());
      });
    }

    await Promise.all(readyPromises);
    const startMs = Date.now();
    handle.triggerBall('demo', { runsOffBat: 0 });
    const arrivalTimes = await Promise.all(receivedBall5);
    const maxLatencyMs = Math.max(...arrivalTimes) - startMs;

    for (const s of sockets) s.close();
    expect(maxLatencyMs).toBeLessThan(1000);
  });

  it('M4: Predictions locking, duplicate rejection, scoring (10 exact / 3 adjacent), and live leaderboard', async () => {
    // Unit test scoring math
    expect(calculatePredictionPoints('0-5', '0-5')).toBe(10);
    expect(calculatePredictionPoints('0-5', '6-10')).toBe(3);
    expect(calculatePredictionPoints('0-5', '11+')).toBe(0);
    expect(calculatePredictionPoints('11+', '6-10')).toBe(3);

    // Over 1 already started (5 balls bowled) -> predicting over 1 must fail with 409
    const lockedRes = await jsonReq('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '11+' }),
    });
    expect(lockedRes.status).toBe(409);

    // Over 2 has NOT started yet -> fan1 predicts '6-10', fan2 predicts '11+'
    const pred1 = await jsonReq('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    expect(pred1.status).toBe(201);

    // Duplicate prediction by fan1 for same over -> 409
    const dupPred = await jsonReq('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '0-5' }),
    });
    expect(dupPred.status).toBe(409);

    const pred2 = await jsonReq('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fan2Token}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '11+' }),
    });
    expect(pred2.status).toBe(201);

    // Finish ball 6 of over 1
    handle.triggerBall('demo', { runsOffBat: 1 });

    // Bowl all 6 balls of over 2 totaling 8 runs ('6-10' bucket)
    handle.triggerBall('demo', { runsOffBat: 4 });
    handle.triggerBall('demo', { runsOffBat: 1 });
    handle.triggerBall('demo', { runsOffBat: 0 });
    handle.triggerBall('demo', { runsOffBat: 2 });
    handle.triggerBall('demo', { runsOffBat: 1 });
    handle.triggerBall('demo', { runsOffBat: 0 });

    const lb = await jsonReq('/api/matches/demo/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.leaderboard.length).toBe(2);
    // Fan 1 hit '6-10' exact -> 10 pts; Fan 2 had adjacent '11+' -> 3 pts
    expect(lb.body.leaderboard[0].name).toBe('Aarav Fan');
    expect(lb.body.leaderboard[0].points).toBe(10);
    expect(lb.body.leaderboard[1].name).toBe('Meera Fan');
    expect(lb.body.leaderboard[1].points).toBe(3);
  });

  it('M5: Fan chat real-time posting, HTTP 422 abuse moderation, and HTTP 429 rate limit (5 msgs / 10s)', async () => {
    resetRateLimitsForTest();

    // Abuse blocked with HTTP 422
    const abusive = await jsonReq('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'You stupid idiot go die' }),
    });
    expect(abusive.status).toBe(422);

    // Reset window and test 5 allowed messages, 6th returns HTTP 429
    resetRateLimitsForTest();
    for (let i = 1; i <= 5; i++) {
      const ok = await jsonReq('/api/matches/demo/chat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fanToken}` },
        body: JSON.stringify({ text: `Great shot number ${i}!` }),
      });
      expect(ok.status).toBe(201);
    }

    const limited = await jsonReq('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'Sixth message within 10 seconds' }),
    });
    expect(limited.status).toBe(429);
  });

  it('M6: Grounded Ask the Match answers from stored data and refuses ungrounded questions', async () => {
    const topScorer = await jsonReq('/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'Who is the top scorer?' }),
    });
    expect(topScorer.status).toBe(200);
    expect(topScorer.body.answer).toBeTypeOf('string');
    expect(topScorer.body.answer.length).toBeGreaterThan(10);

    const outOfScope = await jsonReq('/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'What is the ticket price for next month in London?' }),
    });
    expect(outOfScope.status).toBe(200);
    expect(outOfScope.body.answer.toLowerCase()).toMatch(/not|cannot|can't|only|don't|no|unavailable|available/);
  });
});
