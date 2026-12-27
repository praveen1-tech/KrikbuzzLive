# Krikbuzz Live

A real-time, mobile-first cricket match centre built with Express, MongoDB/Mongoose, WebSockets (`ws`), and React + Vite. See [ARCHITECTURE.md](./ARCHITECTURE.md) for system diagrams, data models, and trade-offs.

## Architecture

* **Server (`server/`)**:
  * **Auth & Roles (M1)**: JWT Bearer authentication (`POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`) with `fan` and `admin` roles enforced server-side.
  * **Match & Ball Engine (M2)**: Sequenced deliveries (`seq` unique per match), cricket-accurate overs/run rate (legal balls only), per-match write lock, and an always-live `demo` simulator emitting a ball every ~2.5 seconds (`<= 3s`) across looping match cycles while keeping `seq` strictly increasing.
  * **WebSocket Hub (M3, `/ws?matchId=<id>&since=<seq>`)**: Replays missed balls in strict `seq` order before draining buffered live balls—no gaps or duplicates—and fans out live balls, AI commentary, fan chat, leaderboard updates, and innings summaries under 1 second.
  * **Predictions & Leaderboard (M4)**: Over-start locking (including illegal opening deliveries), unique DB constraint per `(matchCycle, user, innings, over)`, automatic scoring on over completion, and live leaderboard aggregation:
    * **Scoring rules**: Buckets are ordered `0-5`, `6-10`, `11+` (any over total `>= 11` maps to `11+`, with no higher bucket past `11+`). After an over finishes, fans earn **10 points** for the exact bucket, **3 points** for an adjacent bucket (`0-5` ↔ `6-10` or `6-10` ↔ `11+`), and **0 points** otherwise (`0-5` vs `11+`).
  * **Fan Chat (M5)**: Sliding-window rate limit (5 messages per 10 seconds → HTTP `429`) and AI + rule-based abuse moderation (HTTP `422`).
  * **AI Features (M6 & G2)**:
    * **Which features use Gemini (`GEMINI_API_KEY`)**:
      1. **Ball-by-ball commentary (M6a)**: Non-blocking 1-line commentary generated **only from the stored ball data** (`batsman`, `bowler`, `runsOffBat`, `extraType`, `isWicket`, `scoreSnapshot`), never blocking the live ball feed.
      2. **Ask the Match (M6b, `POST /api/matches/:id/ask`)**: Answers strictly from a computed match fact sheet of stored balls and explicitly refuses unanswerable queries (e.g., ball speed, weather, pitch, toss, career stats).
      3. **Chat moderation (M5)**: Classifies abuse, slurs, harassment, and threats (`422`) while allowing normal cricket banter.
      4. **Innings summary (G2)**: Emits 3 highlights when an innings ends.
    * **Behavior without `GEMINI_API_KEY`**: All 4 features remain functional using deterministic local fallbacks—single-line ball templates built from ball fields, a grounded fact-sheet Q&A engine (with the same refusal guardrails), a local abuse/profanity blocklist (`422`), and 3-bullet innings stat highlights.
* **Client (`client/`, M7 & Bonus)**:
  * Mobile-first underline-tabbed UI / desktop two-column match centre with automatic WebSocket reconnect & `since=<lastSeq>` catch-up, live scoreboard, batting/bowling tables, ball-by-ball feed, over predictions, fan chat, Ask the Match (plus optional voice input), browser wicket notifications, and offline scorecard caching (`localStorage` + PWA service worker).
  * **Product quality & accessibility (M7)**: Explicit **loading**, **empty**, and **error** states (with retry buttons and inline `422`/`429` feedback), **keyboard navigation** (`ArrowLeft`/`ArrowRight` across `role="tab"` tabs, `Escape` to close modals, visible `:focus-visible` rings), and **screen-reader support** (`<header>`/`<main>`/`<nav>` landmarks, `role="tablist"`/`tab`/`tabpanel`, `aria-live="polite"` score/feed/chat updates, `role="alert"`/`status`, and explicit form labels).

## Setup

### Prerequisites
* **Node.js** (v20+ recommended; tested on Node 23) and **npm**
* **MongoDB** (MongoDB Atlas cluster or local `mongod` instance)

### 1. Server
```bash
cd server
npm install
```

Create `server/.env` from the template:
* **Windows (PowerShell / CMD):** `copy .env.example .env`
* **macOS / Linux:** `cp .env.example .env`

Edit `server/.env`:
* `PORT=4040` — **required** (`4040` is needed because `client/vite.config.js` proxies `/api` and `/ws` to `http://localhost:4040`).
* `MONGODB_URI` — your MongoDB connection string.
* `JWT_SECRET` — a long random string for signing Bearer tokens.
* `GEMINI_API_KEY` (optional) — enables live Gemini LLM responses; omit to run with deterministic local fallbacks.

Seed an admin user (optional, for `POST /api/matches/:id/simulate`):
```bash
npm run seed:admin -- admin@krikbuzz.live YourPass123 "Match Admin"
```

Start the backend:
```bash
npm run dev
```

Run unit + HTTP/WebSocket contract tests:
```bash
npm test
```

### 2. Client
```bash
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
