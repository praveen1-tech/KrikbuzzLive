const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { WebSocket } = require('ws');

process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/krikbuzz_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-for-admin-suite';

const User = require('../src/models/user.model');
const Match = require('../src/models/match.model');
const Ball = require('../src/models/ball.model');
const Prediction = require('../src/models/prediction.model');
const ChatMessage = require('../src/models/chatMessage.model');
const app = require('../src/app');
const { signAuthToken } = require('../src/utils/auth');
const { createWebSocketHub } = require('../src/ws/hub');
const { setActiveHub } = require('../src/ws/runtime');
const { ensureDemoMatch } = require('../src/services/match.service');
const { stopDemoSimulator } = require('../src/services/simulator');

describe('Admin API routes', () => {
  let server;
  let hub;
  let baseUrl;
  let wsBaseUrl;
  let originals;
  let matchDoc = null;
  const matches = new Map();
  const balls = [];

  const fanUser = {
    _id: '65a1b2c3d4e5f6a7b8c9d101',
    name: 'Fan User',
    email: 'fan@admin-test.com',
    role: 'fan',
  };
  const adminUser = {
    _id: '65a1b2c3d4e5f6a7b8c9d102',
    name: 'Admin User',
    email: 'admin@admin-test.com',
    role: 'admin',
  };

  before(async () => {
    originals = {
      userFindById: User.findById,
      userCount: User.countDocuments,
      matchCount: Match.countDocuments,
      matchExists: Match.exists,
      matchFindOne: Match.findOne,
      matchCreate: Match.create,
      matchUpdate: Match.findOneAndUpdate,
      ballCreate: Ball.create,
      ballFind: Ball.find,
      predCount: Prediction.countDocuments,
      chatCount: ChatMessage.countDocuments,
    };

    User.findById = async (id) => {
      if (id === fanUser._id) return fanUser;
      if (id === adminUser._id) return adminUser;
      return null;
    };
    User.countDocuments = async () => 12;
    Match.countDocuments = async (q) => (q?.status === 'live' ? 1 : 2);
    Match.exists = async ({ matchId }) => (matches.has(matchId) ? { _id: '1' } : null);
    Match.findOne = (q) => {
      const found = matches.get(q.matchId) || null;
      const doc = found ? structuredClone(found) : null;
      return Object.assign(
        Promise.resolve(doc ? { ...doc, toObject: () => structuredClone(doc) } : null),
        { lean: async () => doc }
      );
    };
    Match.create = async (doc) => {
      if (matches.has(doc.matchId)) {
        const err = new Error('dup');
        err.code = 11000;
        throw err;
      }
      const saved = structuredClone(doc);
      matches.set(saved.matchId, saved);
      if (saved.matchId === 'demo') matchDoc = saved;
      return { ...saved, toObject: () => structuredClone(saved) };
    };
    Match.findOneAndUpdate = async (q, update) => {
      const cur = matches.get(q.matchId);
      const updated = { ...cur, ...update.$set };
      matches.set(q.matchId, updated);
      if (q.matchId === 'demo') matchDoc = updated;
      return structuredClone(updated);
    };
    Ball.create = async (doc) => {
      const saved = { ...doc };
      balls.push(saved);
      return saved;
    };
    Ball.find = ({ matchId, seq }) => ({
      sort: () => ({
        lean: async () =>
          balls
            .filter((b) => b.matchId === matchId && (!seq || b.seq > seq.$gt))
            .sort((a, b) => a.seq - b.seq),
      }),
    });
    Prediction.countDocuments = async () => 9;
    ChatMessage.countDocuments = async () => 15;

    await ensureDemoMatch();

    server = http.createServer(app);
    hub = createWebSocketHub(server, { heartbeatMs: 60000 });
    setActiveHub(hub);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
    wsBaseUrl = `ws://127.0.0.1:${port}/ws`;
  });

  after(async () => {
    stopDemoSimulator();
    setActiveHub(null);
    await hub.close();
    User.findById = originals.userFindById;
    User.countDocuments = originals.userCount;
    Match.countDocuments = originals.matchCount;
    Match.exists = originals.matchExists;
    Match.findOne = originals.matchFindOne;
    Match.create = originals.matchCreate;
    Match.findOneAndUpdate = originals.matchUpdate;
    Ball.create = originals.ballCreate;
    Ball.find = originals.ballFind;
    Prediction.countDocuments = originals.predCount;
    ChatMessage.countDocuments = originals.chatCount;
    await new Promise((resolve) => server.close(resolve));
  });

  async function api(method, path, token, body) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  }

  it('enforces 401 signed-out, 403 fan, and 200 admin on /api/admin', async () => {
    const fanToken = signAuthToken(fanUser);
    const adminToken = signAuthToken(adminUser);

    assert.equal((await api('GET', '/api/admin')).status, 401);
    assert.equal((await api('GET', '/api/admin', fanToken)).status, 403);

    const adminRes = await api('GET', '/api/admin', adminToken);
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.data.status, 'ok');
  });

  it('enforces auth and returns overview counts including live WS clients', async () => {
    const fanToken = signAuthToken(fanUser);
    const adminToken = signAuthToken(adminUser);

    assert.equal((await api('GET', '/api/admin/overview')).status, 401);
    assert.equal((await api('GET', '/api/admin/overview', fanToken)).status, 403);

    const ws = new WebSocket(`${wsBaseUrl}?matchId=demo&since=0`);
    await new Promise((resolve) => ws.on('open', resolve));

    try {
      const res = await api('GET', '/api/admin/overview', adminToken);
      assert.equal(res.status, 200);
      assert.deepEqual(res.data, {
        usersCount: 12,
        liveMatchesCount: 1,
        wsClientsCount: 1,
        predictionsCount: 9,
        chatMessagesCount: 15,
        simulatorRunning: false,
      });
    } finally {
      ws.close();
    }
  });

  it('pauses and resumes demo simulator while keeping ball seq strictly increasing', async () => {
    const fanToken = signAuthToken(fanUser);
    const adminToken = signAuthToken(adminUser);

    assert.equal((await api('POST', '/api/admin/simulator/pause')).status, 401);
    assert.equal((await api('POST', '/api/admin/simulator/pause', fanToken)).status, 403);
    assert.equal((await api('POST', '/api/admin/simulator/resume')).status, 401);
    assert.equal((await api('POST', '/api/admin/simulator/resume', fanToken)).status, 403);

    const resumed = await api('POST', '/api/admin/simulator/resume', adminToken);
    assert.equal(resumed.status, 200);
    assert.equal(resumed.data.running, true);

    const paused = await api('POST', '/api/admin/simulator/pause', adminToken);
    assert.equal(paused.status, 200);
    assert.equal(paused.data.running, false);

    // Manual single-ball simulate while paused must keep seq strictly increasing
    const s1 = await api('POST', '/api/matches/demo/simulate', adminToken, { runsOffBat: 4 });
    const s2 = await api('POST', '/api/matches/demo/simulate', adminToken, { runsOffBat: 6 });
    assert.equal(s1.status, 201);
    assert.equal(s2.status, 201);
    assert.ok(s2.data.ball.seq > s1.data.ball.seq);

    const resumedAgain = await api('POST', '/api/admin/simulator/resume', adminToken);
    assert.equal(resumedAgain.status, 200);
    assert.equal(resumedAgain.data.running, true);

    stopDemoSimulator();
  });

  it('creates a new match as admin and rejects invalid, unauthorized, or duplicate matchIds', async () => {
    const fanToken = signAuthToken(fanUser);
    const adminToken = signAuthToken(adminUser);

    const payload = {
      matchId: 'ind-eng-t20',
      oversLimit: 5,
      scheduledAt: '2026-12-28T19:30:00.000Z',
      teamA: { name: 'India', shortName: 'IND', squad: 'Rohit, Kohli' },
      teamB: { name: 'England', shortName: 'ENG', squad: 'Buttler, Salt' },
    };

    assert.equal((await api('POST', '/api/admin/matches', null, payload)).status, 401);
    assert.equal((await api('POST', '/api/admin/matches', fanToken, payload)).status, 403);
    assert.equal(
      (await api('POST', '/api/admin/matches', adminToken, { ...payload, matchId: 'bad id!' })).status,
      400
    );
    assert.equal(
      (await api('POST', '/api/admin/matches', adminToken, { ...payload, scheduledAt: 'not-a-date' })).status,
      400
    );

    const created = await api('POST', '/api/admin/matches', adminToken, payload);
    assert.equal(created.status, 201);
    assert.equal(created.data.match.matchId, 'ind-eng-t20');
    assert.equal(created.data.match.innings1.battingTeam, 'IND');
    assert.equal(new Date(created.data.match.scheduledAt).toISOString(), '2026-12-28T19:30:00.000Z');

    assert.equal((await api('POST', '/api/admin/matches', adminToken, payload)).status, 409);

    const sim = await api('POST', '/api/matches/ind-eng-t20/simulate', adminToken, { runsOffBat: 4 });
    assert.equal(sim.status, 201);
    assert.equal(sim.data.ball.seq, 1);
  });
});
