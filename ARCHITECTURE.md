# Architecture

## Diagram

```mermaid
flowchart LR
  C[React PWA] -->|REST| API[Express server]
  C <-->|WebSocket /ws| HUB[WebSocket hub]
  ENG[Match engine] --> DB[(SQLite)]
  ENG --> HUB
  API --> DB
  HUB -->|replay seq > since| DB
  API -->|moderation and Q&A| AI[Gemini API]
  ENG -.->|commentary and summaries| AI
```

## Data model

| Table | Purpose | Key constraint |
|---|---|---|
| `users` | Fans and admin, hashed passwords | unique `email` |
| `matches` | Teams, venue, status, innings, cycle | primary key `id` |
| `balls` | One row per delivery | unique `(match_id, seq)` |
| `predictions` | Over predictions and points | unique `(match_id, cycle, user_id, innings, over_num)` |
| `chat_messages` | Fan chat | indexed by match and time |
| `innings_summaries` | Innings summaries and highlights | unique `(match_id, cycle, innings)` |

## Main flows

**Reconnect replay.** The client remembers the last `seq` it saw and reconnects with `since=<seq>`, with increasing delays between attempts. The hub buffers new balls while replaying stored ones, then sends the buffer without duplicates.

**Predictions.** A fan picks a run bucket (`0-5`, `6-10`, `11+`) before an over starts. An exact bucket scores 10 points and an adjacent one scores 3.

**Chat.** Messages are rate limited, checked by a rule-based filter and by Gemini, then stored.

**Match Q&A.** The server builds a snapshot of the match from SQLite and instructs the model to answer only from it.

## Trade-offs

| Choice | Benefit | Cost |
|---|---|---|
| SQLite | No separate database server | Single writer; data is lost on redeploy without a persistent volume |
| Single Node process | Simple deployment and fan-out | Cannot scale horizontally as built |
| WebSockets | Low-latency two-way updates | Needs reconnect and replay logic |
| Prompt-based grounding | Simple to implement | Does not guarantee the model never makes an error |

## Scaling path

Move to PostgreSQL, share live events between several WebSocket servers through Redis, and put them behind a load balancer.
