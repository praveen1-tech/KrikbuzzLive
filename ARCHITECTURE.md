# Krikbuzz Live — Architecture

This document describes the system architecture, data model, real-time data flows, and engineering trade-offs implemented in Krikbuzz Live.

---

## 1. System Architecture Diagram

```mermaid
flowchart LR
  subgraph Client["Web Client (React + Vite PWA)"]
    UI["Scoreboard / Feed / Predict / Chat / Ask UI"]
    Stream["useMatchStream Hook (WS + since=seq + localStorage cache)"]
    UI --> Stream
  end

  subgraph Server["Node.js Server (Express 5 + ws on single HTTP port)"]
    API["REST API (/api/auth, /api/matches)"]
    AuthMW["JWT Auth & Role Guard (fan | admin)"]
    Hub["WebSocket Hub (/ws?matchId&since)"]
    Bus["matchEvents (EventEmitter)"]
    Sim["Demo Ball Simulator (<= 3s loop)"]
    MatchSvc["Match Service (withMatchLock + cricket.js)"]
    PredSvc["Prediction Service (Over Lock + 10/3 Scoring)"]
    ChatSvc["Chat Service (5/10s Rate Limit + Moderation)"]
    AiSvc["AI Service (Commentary, Ask, Innings Summary)"]
    LlmSvc["LLM Client (Gemini Interactions / Groq / OpenRouter)"]

    API --> AuthMW
    API --> MatchSvc
    API --> PredSvc
    API --> ChatSvc
    API --> AiSvc
    Sim --> MatchSvc
    MatchSvc --> Bus
    Bus --> Hub
    Bus --> PredSvc
    Bus --> AiSvc
    ChatSvc --> Bus
    PredSvc --> Bus
    ChatSvc --> LlmSvc
    AiSvc --> LlmSvc
  end

  Mongo[("MongoDB Atlas (Users, Matches, Balls, Predictions, ChatMessages)")]
  LLM["External LLM API (Gemini / Groq / OpenRouter)"]

  UI -- "HTTP REST (/api/*)" --> API
  Stream <-- "WebSocket (/ws)" --> Hub
  MatchSvc <--> Mongo
  PredSvc <--> Mongo
  ChatSvc <--> Mongo
  AuthMW <--> Mongo
  LlmSvc <-- "HTTPS JSON" --> LLM
```

---

## 2. Real-Time Delivery & Reconnect Catch-Up Flow

To guarantee sub-second fan-out and **strictly ordered replay before live balls** without dropping deliveries emitted mid-query:

```mermaid
sequenceDiagram
  participant Sim as Simulator / Admin
  participant MS as match.service (withMatchLock)
  participant DB as MongoDB
  participant Hub as ws/hub.js
  participant Client as Reconnecting Client (?since=10)
  participant AI as ai.service (Non-blocking)

  Client->>Hub: Connect /ws?matchId=demo&since=10
  Hub->>Hub: Add socket to room (isReplaying = true, pendingBalls = [])
  Hub->>DB: getBallsSince("demo", 10)
  Note over Sim,Hub: Ball seq=13 emitted while DB query is in flight
  Sim->>MS: emitBall("demo")
  MS->>DB: Save Ball seq=13 + update Match
  MS->>Hub: matchEvents.emit("ball", seq=13)
  Hub->>Hub: Socket isReplaying -> push seq=13 to pendingBalls
  MS->>AI: matchEvents.emit("ball") (async, non-blocking)
  DB-->>Hub: Return missed balls [11, 12]
  Hub-->>Client: Send seq=11, seq=12 (lastSentSeq=12)
  Hub->>Hub: Drain pendingBalls (seq > 12) synchronously -> flip isReplaying=false
  Hub-->>Client: Send seq=13 (lastSentSeq=13)
  AI->>DB: Update Ball seq=13 commentary
  AI->>Hub: matchEvents.emit("commentary", seq=13)
  Hub-->>Client: Send { type: "commentary", seq: 13 }
```

---

## 3. Data Model

```mermaid
erDiagram
  USER ||--o{ PREDICTION : "submits"
  USER ||--o{ CHAT_MESSAGE : "posts"
  MATCH ||--o{ BALL : "has deliveries"
  MATCH ||--o{ PREDICTION : "scored against"
  MATCH ||--o{ CHAT_MESSAGE : "has room chat"

  USER {
    ObjectId _id PK
    string name
    string email UK "lowercase, trimmed"
    string password "bcrypt hash, select: false"
    string role "fan | admin"
  }

  MATCH {
    ObjectId _id PK
    string matchId UK "e.g. demo"
    string title
    object teams "teamA, teamB (squad, bowlers)"
    number oversLimit "default 5"
    string status "live | completed"
    number matchCycle "increments on demo reset"
    number currentInnings "1 | 2"
    number lastSeq "monotonic across cycles"
    number target
    string result
    object innings1 "runs, wickets, legalBalls, overs, runRate, striker, nonStriker, bowler"
    object innings2 "runs, wickets, legalBalls, overs, runRate, striker, nonStriker, bowler"
  }

  BALL {
    ObjectId _id PK
    string matchId
    number seq "unique with matchId"
    number matchCycle
    number innings "1 | 2"
    number over "1-based"
    number ballInOver "1..6"
    string batsman
    string nonStriker
    string bowler
    number runsOffBat
    number extraRuns
    string extraType "none | wide | noball | bye | legbye"
    number totalRuns
    boolean isLegal "false for wide, noball"
    boolean isWicket
    string wicketType "none | bowled | caught | lbw | run_out | stumped"
    string dismissedBatter
    object scoreSnapshot "runs, wickets, legalBalls, overs, runRate"
    string commentary "populated async"
  }

  PREDICTION {
    ObjectId _id PK
    string matchId
    number matchCycle
    ObjectId userId FK
    string userName
    number innings "1 | 2"
    number over
    string bucket "0-5 | 6-10 | 11+"
    string status "pending | scored"
    number pointsAwarded "10 | 3 | 0"
    number actualRuns
    string actualBucket
    date scoredAt
  }

  CHAT_MESSAGE {
    ObjectId _id PK
    string matchId
    number matchCycle
    ObjectId userId FK
    string userName
    string text "max 500 chars"
    date createdAt
  }
```

### Key Indexes
* **`User`**: `{ email: 1 }` (`unique: true`).
* **`Match`**: `{ matchId: 1 }` (`unique: true`) — enables readable string IDs like `"demo"` instead of exposing raw ObjectIds in URLs.
* **`Ball`**:
  * `{ matchId: 1, seq: 1 }` (`unique: true`) — enforces strictly unique sequence numbers and makes `seq > since` catch-up queries an ordered index scan.
  * `{ matchId: 1, matchCycle: 1, innings: 1, over: 1 }` — accelerates over-lock checks (`Ball.exists`), over-end run summation, and innings stat aggregation.
* **`Prediction`**:
  * `{ matchId: 1, matchCycle: 1, userId: 1, innings: 1, over: 1 }` (`unique: true`) — enforces one prediction per fan per over at the database layer while allowing fresh picks in new `demo` cycles.
  * `{ matchId: 1, matchCycle: 1, innings: 1, over: 1, status: 1 }` — fast lookup of pending predictions when an over completes.
* **`ChatMessage`**: `{ matchId: 1, createdAt: -1 }` — fast recent chat history loading.

---

## 4. Key Architectural Trade-Offs

| Area | Choice Made | Benefit | Trade-Off & Evolution Path |
| :--- | :--- | :--- | :--- |
| **Event Bus & Locking** | In-process `EventEmitter` (`matchEvents`) + per-match promise queue (`withMatchLock`) + in-memory `SlidingWindowRateLimiter` | Zero extra infrastructure (Redis) needed for single-node deployment; sub-20ms 50-client WS fan-out; prevents `seq` races between `demo` simulator and admin `/simulate`. | Single-process only. Scaling across 2+ server instances (G1) requires replacing `matchEvents` with Redis Pub/Sub, moving rate-limit buckets to Redis, and shifting sequence allocation to atomic MongoDB `$inc`. |
| **Forever-Looping `demo` Match** | Increment `matchCycle` on match reset while keeping `lastSeq` monotonically increasing | Connected or reconnecting clients sending `since=<seq>` never stall or lose ordering when `demo` restarts. | `Ball` documents accumulate across cycles until a scheduled TTL/archival job prunes older `matchCycle` records. |
| **Non-Blocking AI Commentary** | Save `Ball` with `commentary: null`, broadcast immediately, then enrich async via `Ball.updateOne` + WS `commentary` event | Live score updates stay under 1s regardless of LLM latency or timeouts (`AI_TIMEOUT_MS`), with deterministic template fallback when LLM is unavailable. | Clients briefly see fallback delivery text before the AI line swaps in; continuous 2.5s simulation consumes ~24 RPM on LLM free tiers unless gated by active WS viewers or throttled. |
| **Grounded "Ask the Match"** | Compute exact cricket statistics in Node (`matchStats.js`) into a structured JSON fact sheet, send to LLM with refusal rules, and back up with `answerFromFactSheet` | Eliminates hallucinated math (e.g., excluding wides from balls faced and byes/leg-byes from bowler runs), blocks prompt injection to DB, and works deterministically without an API key. | Novel analytical questions outside the computed fact sheet and deterministic rules are refused rather than executing dynamic DB queries. |
| **Rate Limit Before Moderation** | Check `SlidingWindowRateLimiter` (5 msgs / 10s) before calling `moderateChatMessage` | Stops spam bursts (`429`) from burning external LLM moderation quota. | Blocked (`422`) messages still consume a rate-limit slot (intentional anti-abuse behavior). |
| **Embedded Snapshots** | Store `scoreSnapshot` on `Ball` and `userName` on `Prediction` / `ChatMessage` | Replay feeds and leaderboard aggregations require zero joins or history replays. | Slightly higher storage per document; user display-name edits would not retroactively update older chat/prediction records. |
| **Server-Side Role Enforcement & Auth** | `authenticate` loads live `User` from MongoDB by JWT `sub` rather than trusting JWT `role` alone | Role promotions/demotions take effect on the next request; public `/signup` forces `role: "fan"`. | Adds one indexed `findById` query per authenticated HTTP request (negligible at current scale; can be cached with short TTL later). |
