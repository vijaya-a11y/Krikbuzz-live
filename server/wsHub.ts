import type http from 'http';
import { URL } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  BallRecord,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  PredictionBucket,
  Scorecard,
  ServerWsEvent,
} from '../src/types/match';
import { computeScorecard, getBallsSince, getMatch } from './matchEngine';

interface TrackedClient {
  ws: WebSocket;
  matchId: string;
  lastSentSeq: number;
  replaying: boolean;
  liveBuffer: Array<{ seq: number; payload: string }>;
  isAlive: boolean;
}

export class MatchWebSocketHub {
  private wss: WebSocketServer;
  private rooms = new Map<string, Set<TrackedClient>>();
  private heartbeatTimer: ReturnType<typeof setInterval>;

  constructor(server: http.Server) {
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request, socket, head) => {
      try {
        const parsedUrl = new URL(request.url || '/', 'http://localhost');
        if (parsedUrl.pathname !== '/ws') {
          return;
        }
        this.wss.handleUpgrade(request, socket, head, (ws) => {
          this.handleConnection(ws, parsedUrl);
        });
      } catch {
        socket.destroy();
      }
    });

    this.heartbeatTimer = setInterval(() => {
      for (const room of this.rooms.values()) {
        for (const client of room) {
          if (!client.isAlive) {
            client.ws.terminate();
            room.delete(client);
            continue;
          }
          client.isAlive = false;
          if (client.ws.readyState === WebSocket.OPEN) {
            client.ws.ping();
          }
        }
      }
    }, 30_000);
    if (typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }
  }

  private handleConnection(ws: WebSocket, parsedUrl: URL): void {
    const matchId = parsedUrl.searchParams.get('matchId') || 'demo';
    const sinceParam = parsedUrl.searchParams.get('since');
    const sinceSeq = sinceParam !== null && sinceParam !== '' ? Math.max(0, Number(sinceParam) || 0) : null;

    if (!getMatch(matchId)) {
      ws.close(1008, `Unknown matchId: ${matchId}`);
      return;
    }

    const client: TrackedClient = {
      ws,
      matchId,
      lastSentSeq: sinceSeq ?? 0,
      replaying: true,
      liveBuffer: [],
      isAlive: true,
    };

    if (!this.rooms.has(matchId)) {
      this.rooms.set(matchId, new Set());
    }
    this.rooms.get(matchId)!.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; since?: number };
        if (msg.type === 'sync' && typeof msg.since === 'number' && Number.isFinite(msg.since)) {
          this.replayForClient(client, Math.max(0, Math.floor(msg.since)));
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      this.rooms.get(matchId)?.delete(client);
    });

    ws.on('error', () => {
      this.rooms.get(matchId)?.delete(client);
    });

    // Guaranteed ordered replay BEFORE live fan-out!
    const effectiveSince = sinceSeq !== null ? sinceSeq : 0;
    this.replayForClient(client, effectiveSince);
  }

  private replayForClient(client: TrackedClient, sinceSeq: number): void {
    client.replaying = true;
    const missedBalls = getBallsSince(client.matchId, sinceSeq, 1000);
    const scorecard = computeScorecard(client.matchId);

    for (const ball of missedBalls) {
      if (client.ws.readyState !== WebSocket.OPEN) break;
      if (ball.seq <= client.lastSentSeq && sinceSeq >= client.lastSentSeq) {
        continue;
      }
      const event: ServerWsEvent = this.makeBallEvent(ball, scorecard, true);
      client.ws.send(JSON.stringify(event));
      client.lastSentSeq = Math.max(client.lastSentSeq, ball.seq);
    }

    // Flush any live balls buffered during replay in strict ascending seq order, deduplicating
    client.liveBuffer.sort((a, b) => a.seq - b.seq);
    for (const item of client.liveBuffer) {
      if (client.ws.readyState !== WebSocket.OPEN) break;
      if (item.seq > client.lastSentSeq) {
        client.ws.send(item.payload);
        client.lastSentSeq = item.seq;
      }
    }
    client.liveBuffer = [];
    client.replaying = false;

    if (client.ws.readyState === WebSocket.OPEN) {
      const syncMsg: ServerWsEvent = {
        type: 'sync_complete',
        matchId: client.matchId,
        lastSeq: Math.max(client.lastSentSeq, scorecard.lastSeq),
        replayedCount: missedBalls.length,
        scorecard,
      };
      client.ws.send(JSON.stringify(syncMsg));
    }
  }

  private makeBallEvent(ball: BallRecord, scorecard: Scorecard, replayed = false): ServerWsEvent {
    return {
      type: 'ball',
      seq: ball.seq,
      matchId: ball.matchId,
      ball,
      scorecard,
      replayed,
      innings: ball.innings,
      over: ball.over,
      runs: ball.totalRuns,
      isWicket: ball.isWicket,
      commentary: ball.commentary,
    };
  }

  public broadcastBall(ball: BallRecord, scorecard: Scorecard): void {
    const room = this.rooms.get(ball.matchId);
    if (!room || room.size === 0) return;

    // Serialize JSON ONCE for O(N) sub-10ms fan-out across 50-1000+ sockets
    const payload = JSON.stringify(this.makeBallEvent(ball, scorecard, false));

    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) {
        room.delete(client);
        continue;
      }
      if (client.replaying) {
        client.liveBuffer.push({ seq: ball.seq, payload });
        continue;
      }
      if (ball.seq > client.lastSentSeq) {
        client.ws.send(payload);
        client.lastSentSeq = ball.seq;
      }
    }
  }

  public broadcastCommentaryUpdate(matchId: string, seq: number, commentary: string): void {
    this.broadcastRaw(matchId, {
      type: 'commentary_update',
      matchId,
      seq,
      commentary,
    });
  }

  public broadcastChat(matchId: string, message: ChatMessage): void {
    this.broadcastRaw(matchId, {
      type: 'chat',
      matchId,
      message,
    });
  }

  public broadcastLeaderboard(
    matchId: string,
    leaderboard: LeaderboardEntry[],
    scoredOver?: {
      innings: number;
      over: number;
      actualRuns: number;
      actualBucket: PredictionBucket;
    }
  ): void {
    this.broadcastRaw(matchId, {
      type: 'leaderboard',
      matchId,
      leaderboard,
      scoredOver,
    });
  }

  public broadcastInningsSummary(matchId: string, summary: InningsSummaryRecord): void {
    this.broadcastRaw(matchId, {
      type: 'innings_summary',
      matchId,
      summary,
    });
  }

  private broadcastRaw(matchId: string, event: ServerWsEvent): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;
    const payload = JSON.stringify(event);
    for (const client of room) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(payload);
      } else {
        room.delete(client);
      }
    }
  }

  public getConnectedCount(matchId?: string): number {
    if (matchId) {
      return this.rooms.get(matchId)?.size || 0;
    }
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.size;
    }
    return total;
  }

  public close(): void {
    clearInterval(this.heartbeatTimer);
    this.wss.close();
  }
}
