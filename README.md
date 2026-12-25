# Krikbuzz Live

A real-time, mobile-first cricket match centre built with Express, MongoDB/Mongoose, WebSockets (`ws`), and React + Vite.

## Architecture

* **Server (`server/`)**:
  * **Auth & Roles**: JWT Bearer authentication (`POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`) with `fan` and `admin` roles enforced server-side.
  * **Match & Ball Engine**: Sequenced deliveries (`seq` unique per match), cricket-accurate overs/run rate (legal balls only), per-match write lock, and an always-live `demo` simulator emitting a ball every ~2.5 seconds (`<= 3s`) across looping match cycles while keeping `seq` strictly increasing.
  * **WebSocket Hub (`/ws?matchId=<id>&since=<seq>`)**: Replays missed balls in strict `seq` order before draining buffered live balls—no gaps or duplicates—and fans out live balls, AI commentary, fan chat, leaderboard updates, and innings summaries under 1 second.
  * **Predictions & Leaderboard**: Over-start locking (including illegal opening deliveries), unique DB constraint per `(matchCycle, user, innings, over)`, automatic `10 / 3 / 0` point scoring on over completion, and live leaderboard aggregation.
  * **Fan Chat**: Sliding-window rate limit (5 messages per 10 seconds → HTTP `429`) and AI + rule-based abuse moderation (HTTP `422`).
  * **AI Features**: Non-blocking 1-line commentary per ball, 3-highlight innings summaries on innings completion, and grounded **Ask the Match** (`POST /api/matches/:id/ask`) that computes facts strictly from stored balls and refuses unanswerable queries.
* **Client (`client/`)**:
  * Mobile-first tabbed UI / desktop two-column match centre with automatic WebSocket reconnect & `since=<lastSeq>` catch-up, live scoreboard, ball-by-ball feed, over predictions, fan chat, Ask the Match (plus optional voice input), wicket browser notifications, and offline scorecard caching (`localStorage` + PWA service worker).

## Setup

### 1. Server
```powershell
cd server
npm install
copy .env.example .env
# Fill in MONGODB_URI, JWT_SECRET, and optionally GEMINI_API_KEY
```

Seed an admin user (optional, for `POST /api/matches/:id/simulate`):
```powershell
npm run seed:admin -- admin@krikbuzz.live YourPass123 "Match Admin"
```

Start the backend (`PORT` in `.env`, e.g. `4040`):
```powershell
npm run dev
```

Run unit + HTTP/WebSocket contract tests:
```powershell
npm test
```

### 2. Client
```powershell
cd client
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api` and `/ws` to `http://localhost:4040`.

## API Contract

* `GET /api/health` → `{ "status": "ok" }`
* `POST /api/auth/signup` `{ email, password, name }` → `201 { token, user }`
* `POST /api/auth/login` `{ email, password }` → `200 { token, user }`
* `GET /api/matches` → `200 { matches }`
* `GET /api/matches/:id/balls?since=<seq>` → `200 { balls }`
* `WS /ws?matchId=<id>&since=<seq>` → `{ type: "ball", seq, ball, match? }`
* `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5` | `6-10` | `11+`) → `201 { prediction }`
* `GET /api/matches/:id/leaderboard` → `200 { matchId, matchCycle, leaderboard }`
* `POST /api/matches/:id/chat` `{ text }` → `201 { message }` (`422` moderation block, `429` rate limit)
* `POST /api/matches/:id/ask` `{ question }` → `200 { answer }`
* `POST /api/matches/:id/simulate` (Admin only) → `201 { ball, match }`
