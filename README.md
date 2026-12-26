# Krikbuzz Live — Real-Time AI Cricket Match Centre

A mobile-first, full-stack live cricket match centre featuring sub-second WebSocket ball-by-ball fan-out, ordered reconnect replay, locked over predictions with live leaderboards, rate-limited & AI-moderated fan chat, grounded AI Q&A, voice Q&A, wicket notifications, and an offline-capable PWA scorecard.

## Quick Start

```bash
npm install
npm run dev      # Starts Express API + WebSocket hub + Vite client on port 3000
npm test         # Runs full Vitest contract & unit test suite
npm run build    # Production bundle
```

## API & WebSocket Contract

| Method / Path | Auth | Description |
|---|---|---|
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | Creates `fan` user (`bcrypt` hash), returns `{ token, user }` |
| `POST /api/auth/login` | Public | Authenticates fan/admin, returns `{ token, user }` |
| `GET /api/matches` | Public | Lists live matches including always-live `demo` |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ balls: [...] }` strictly after `seq` in ascending order |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls in order before live fan-out (`type: "ball"`, increasing `seq`) |
| `POST /api/matches/:id/predictions` | Bearer | Predicts `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`); locks on over start |
| `GET /api/matches/:id/leaderboard` | Public | Live ranked leaderboard (`10` pts exact, `3` pts adjacent) |
| `POST /api/matches/:id/chat` | Bearer | Realtime fan chat; `429` over 5 msgs/10s; `422` on abusive content |
| `POST /api/matches/:id/ask` | Public | Grounded AI match Q&A (`{ question } -> { answer }`) |
| `POST /api/matches/:id/simulate` | Admin | Admin-only manual ball simulation & pause/resume controls |

## Architecture & Walkthrough Notes

1. **How a reconnecting fan gets missed balls without gaps or duplicates**:
   - Every persisted delivery has a strictly monotonic per-match integer `seq` (`UNIQUE(match_id, seq)` in SQLite).
   - The client tracks `lastSeqRef` and reconnects to `/ws?matchId=<id>&since=<lastSeq>`.
   - On connect, `MatchWebSocketHub` marks the client as `replaying = true`, buffers any concurrent live deliveries in `client.liveBuffer`, queries SQLite for `seq > since ORDER BY seq ASC`, streams them in order, flushes buffered live balls deduplicated by `lastSentSeq`, and then switches to direct live broadcast.

2. **How we stop the AI from inventing stats**:
   - **Ball commentary** runs asynchronously *after* the ball is already broadcast over WebSocket, receiving *only* that single delivery's JSON payload.
   - **Ask the Match** builds a deterministic SQLite snapshot (live score, batting card, bowling card, top scorer, top wicket-taker, recent balls) and instructs the model to answer *exclusively* from those JSON fields and explicitly refuse anything absent from the snapshot.

3. **What breaks first at 100,000 concurrent fans (and how to scale)**:
   - First bottleneck: single-node Node.js event loop + TCP socket file-descriptor/memory ceiling (`ulimit -n`, ~60k–100k sockets per process) and single-writer SQLite write contention during chat/prediction bursts.
   - Scale-out path: Shard stateless WebSocket edge gateways behind an L4/L7 load balancer, bridge ball/chat/leaderboard fan-out via **Redis Pub/Sub** (or Redis Streams for replay buffer), move persistent storage to PostgreSQL with read replicas, and pre-serialize each ball JSON frame once per gateway node.
4. See [ARCHITECTURE.md](ARCHITECTURE.md) for the diagram, data model and trade-offs.
