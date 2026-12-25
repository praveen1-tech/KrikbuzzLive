const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { WebSocket } = require('ws');

process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/krikbuzz_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-for-contract-suite';
process.env.GEMINI_API_KEY = '';

const User = require('../src/models/user.model');
const Match = require('../src/models/match.model');
const Ball = require('../src/models/ball.model');
const Prediction = require('../src/models/prediction.model');
const ChatMessage = require('../src/models/chatMessage.model');
const app = require('../src/app');
const { ensureDemoMatch, emitBall } = require('../src/services/match.service');
const { registerPredictionScoringListener } = require('../src/services/prediction.service');
const { registerAiListeners } = require('../src/services/ai.service');
const { chatRateLimiter } = require('../src/services/chat.service');
const { createWebSocketHub } = require('../src/ws/hub');
const { hashPassword } = require('../src/utils/auth');

function setupInMemoryMongoose() {
  const users = [];
  let matchDoc = null;
  const balls = [];
  const preds = [];
  const chats = [];
  let idSeq = 1;
  let queryDelayMs = 0;

  User.exists = async ({ email }) => (users.some((u) => u.email === email) ? { _id: '1' } : null);
  User.create = async (doc) => {
    if (users.some((u) => u.email === doc.email)) {
      const err = new Error('dup');
      err.code = 11000;
      throw err;
    }
    const saved = { _id: String(idSeq++).padStart(24, '0'), ...doc };
    users.push(saved);
    return { ...saved };
  };
  User.findOne = ({ email }) => ({
    select: async () => {
      const found = users.find((u) => u.email === email);
      return found ? { ...found } : null;
    },
  });
  User.findById = async (id) => {
    const found = users.find((u) => u._id === id);
    if (!found) return null;
    const { password, ...rest } = found;
    return rest;
  };

  Match.find = () => ({ sort: () => ({ lean: async () => (matchDoc ? [structuredClone(matchDoc)] : []) }) });
  Match.findOne = (q) => {
    const doc = matchDoc && matchDoc.matchId === q.matchId ? structuredClone(matchDoc) : null;
    return Object.assign(Promise.resolve(doc ? { ...doc, toObject: () => structuredClone(doc) } : null), {
      lean: async () => doc,
    });
  };
  Match.exists = async ({ matchId }) => (matchDoc && matchDoc.matchId === matchId ? { _id: '1' } : null);
  Match.create = async (doc) => {
    matchDoc = structuredClone(doc);
    return { ...matchDoc, toObject: () => structuredClone(doc) };
  };
  Match.findOneAndUpdate = async (q, update) => {
    matchDoc = { ...matchDoc, ...update.$set };
    return structuredClone(matchDoc);
  };

  Ball.create = async (doc) => {
    const saved = { ...doc };
    balls.push(saved);
    return saved;
  };
  Ball.updateOne = async ({ matchId, seq }, update) => {
    const b = balls.find((x) => x.matchId === matchId && x.seq === seq);
    if (b) Object.assign(b, update.$set);
  };
  Ball.exists = async (q) =>
    balls.some(
      (b) =>
        b.matchId === q.matchId &&
        b.matchCycle === q.matchCycle &&
        b.innings === q.innings &&
        b.over === q.over
    )
      ? { _id: '1' }
      : null;
  Ball.find = (q) => {
    const filtered = () =>
      balls
        .filter((b) => {
          if (q.matchId && b.matchId !== q.matchId) return false;
          if (q.matchCycle !== undefined && b.matchCycle !== q.matchCycle) return false;
          if (q.innings !== undefined && b.innings !== q.innings) return false;
          if (q.over !== undefined && b.over !== q.over) return false;
          if (q.seq && b.seq <= q.seq.$gt) return false;
          return true;
        })
        .sort((a, b) => a.seq - b.seq);
    return {
      lean: async () => filtered(),
      sort: () => ({
        lean: async () => {
          if (queryDelayMs > 0) await new Promise((r) => setTimeout(r, queryDelayMs));
          return filtered();
        },
      }),
    };
  };

  Prediction.create = async (doc) => {
    const dup = preds.find(
      (p) =>
        p.matchId === doc.matchId &&
        p.matchCycle === doc.matchCycle &&
        p.userId === doc.userId &&
        p.innings === doc.innings &&
        p.over === doc.over
    );
    if (dup) {
      const err = new Error('dup');
      err.code = 11000;
      throw err;
    }
    const saved = { _id: String(idSeq++), pointsAwarded: 0, status: 'pending', ...doc };
    preds.push(saved);
    return saved;
  };
  Prediction.find = (q) => {
    const filtered = () => preds.filter((p) => Object.entries(q).every(([k, v]) => p[k] === v));
    return {
      lean: async () => filtered(),
      sort: () => ({ lean: async () => filtered() }),
    };
  };
  Prediction.bulkWrite = async (ops) => {
    for (const op of ops) {
      const { filter, update } = op.updateOne;
      const p = preds.find((x) => x._id === filter._id && x.status === filter.status);
      if (p) Object.assign(p, update.$set);
    }
  };
  Prediction.aggregate = async () => {
    const map = new Map();
    for (const p of preds) {
      const key = String(p.userId);
      const cur = map.get(key) || {
        _id: key,
        name: p.userName,
        points: 0,
        predictionsCount: 0,
        scoredCount: 0,
        exactHits: 0,
      };
      cur.points += p.pointsAwarded;
      cur.predictionsCount += 1;
      if (p.status === 'scored') cur.scoredCount += 1;
      if (p.pointsAwarded === 10) cur.exactHits += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.points - a.points || b.exactHits - a.exactHits || a.name.localeCompare(b.name)
    );
  };

  ChatMessage.create = async (doc) => {
    const saved = { _id: String(idSeq++), ...doc, createdAt: new Date() };
    chats.push(saved);
    return saved;
  };
  ChatMessage.find = ({ matchId }) => ({
    sort: () => ({
      limit: (lim) => ({
        lean: async () => chats.filter((m) => m.matchId === matchId).slice(-lim).reverse(),
      }),
    }),
  });

  return {
    users,
    setQueryDelayMs: (ms) => {
      queryDelayMs = ms;
    },
  };
}

describe('Krikbuzz Live HTTP + WebSocket Contract Suite', () => {
  let server;
  let hub;
  let store;
  let baseUrl;
  let wsBaseUrl;

  before(async () => {
    store = setupInMemoryMongoose();
    chatRateLimiter.reset();
    await ensureDemoMatch();
    registerPredictionScoringListener();
    registerAiListeners();

    server = http.createServer(app);
    hub = createWebSocketHub(server, { heartbeatMs: 60000 });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
    wsBaseUrl = `ws://127.0.0.1:${port}/ws`;
  });

  after(async () => {
    await hub.close();
    await new Promise((resolve) => server.close(resolve));
  });

  async function api(method, path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  }

  function connectWs(query) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}${query}`);
      const messages = [];
      ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
      ws.on('open', () => resolve({ ws, messages }));
      ws.on('error', reject);
    });
  }

  it('covers health, auth roles, 50-client WS fan-out, replay, predictions, chat, and ask', async () => {
    const health = await api('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.data, { status: 'ok' });

    const fanSignup = await api('POST', '/api/auth/signup', {
      name: 'Asha',
      email: 'asha@example.com',
      password: 'password123',
      role: 'admin',
    });
    assert.equal(fanSignup.status, 201);
    assert.equal(fanSignup.data.user.role, 'fan');
    const fanToken = fanSignup.data.token;

    const fanLogin = await api('POST', '/api/auth/login', {
      email: 'asha@example.com',
      password: 'password123',
    });
    assert.equal(fanLogin.status, 200);

    // Seed an admin account in-memory and login
    store.users.push({
      _id: '65a1b2c3d4e5f6a7b8c9d999',
      name: 'Admin',
      email: 'admin@example.com',
      password: await hashPassword('adminpass123'),
      role: 'admin',
    });
    const adminLogin = await api('POST', '/api/auth/login', {
      email: 'admin@example.com',
      password: 'adminpass123',
    });
    const adminToken = adminLogin.data.token;

    // Fan cannot simulate, admin can
    assert.equal((await api('POST', '/api/matches/demo/simulate', {}, fanToken)).status, 403);

    // Prediction before over 1 starts
    assert.equal(
      (await api('POST', '/api/matches/demo/predictions', { innings: 1, over: 1, bucket: '6-10' }, fanToken)).status,
      201
    );
    assert.equal(
      (await api('POST', '/api/matches/demo/predictions', { innings: 1, over: 1, bucket: '0-5' }, fanToken)).status,
      409
    );

    // Connect 50 concurrent WS clients
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => connectWs('?matchId=demo&since=0'))
    );
    const t0 = Date.now();
    for (const runs of [4, 2, 1, 1, 0, 0]) {
      const sim = await api('POST', '/api/matches/demo/simulate', { runsOffBat: runs }, adminToken);
      assert.equal(sim.status, 201);
    }

    const deadline = Date.now() + 1000;
    while (Date.now() < deadline) {
      if (clients.every((c) => c.messages.filter((m) => m.type === 'ball').length === 6)) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.ok(Date.now() - t0 < 1000);
    for (const c of clients) {
      assert.deepEqual(
        c.messages.filter((m) => m.type === 'ball').map((m) => m.seq),
        [1, 2, 3, 4, 5, 6]
      );
    }

    // Reconnect replay with DB delay + live ball mid-replay
    store.setQueryDelayMs(30);
    const reconnecting = await connectWs('?matchId=demo&since=3');
    await new Promise((r) => setTimeout(r, 10));
    await emitBall('demo', { isWicket: true, wicketType: 'bowled' }); // seq 7
    await new Promise((r) => setTimeout(r, 70));
    store.setQueryDelayMs(0);

    assert.deepEqual(
      reconnecting.messages.filter((m) => m.type === 'ball').map((m) => m.seq),
      [4, 5, 6, 7]
    );

    // Over 1 scored (8 runs -> 6-10 -> 10 pts)
    const lb = await api('GET', '/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    assert.equal(lb.data.leaderboard[0].points, 10);

    // Balls since=5
    const ballsRes = await api('GET', '/api/matches/demo/balls?since=5');
    assert.deepEqual(
      ballsRes.data.balls.map((b) => b.seq),
      [6, 7]
    );

    // Chat moderation (422) and rate limit (429 after 5 in 10s)
    assert.equal((await api('POST', '/api/matches/demo/chat', { text: 'Great shot!' }, fanToken)).status, 201);
    assert.equal((await api('POST', '/api/matches/demo/chat', { text: 'fucking terrible' }, fanToken)).status, 422);
    for (let i = 0; i < 3; i += 1) {
      assert.equal((await api('POST', '/api/matches/demo/chat', { text: `Cheer ${i}` }, fanToken)).status, 201);
    }
    assert.equal((await api('POST', '/api/matches/demo/chat', { text: 'Spam' }, fanToken)).status, 429);

    // Ask the match: grounded stat & refusal
    const topScorer = await api('POST', '/api/matches/demo/ask', { question: 'Who is the top scorer?' });
    assert.equal(topScorer.status, 200);
    assert.match(topScorer.data.answer, /Rohit Sharma/);

    const weather = await api('POST', '/api/matches/demo/ask', { question: 'What is the weather report?' });
    assert.equal(weather.status, 200);
    assert.match(weather.data.answer, /cannot answer/i);

    for (const c of [...clients, reconnecting]) c.ws.close();
  });
});
