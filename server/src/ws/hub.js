const { WebSocketServer, WebSocket } = require('ws');
const matchEvents = require('../events/matchEvents');
const { getBallsSince } = require('../services/match.service');

const DEFAULT_HEARTBEAT_MS = 30000;

function parseSinceParam(rawSince) {
  if (rawSince === null || rawSince === '') return 0;
  if (!/^\d+$/.test(rawSince)) return null;
  const parsed = Number(rawSince);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function safeSend(ws, raw) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(raw);
  }
}

function closeWithError(ws, code, message) {
  safeSend(ws, JSON.stringify({ type: 'error', error: message }));
  if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
    ws.close(code, message);
  }
}

function serializeBall(ball, match = null) {
  const payload = {
    type: 'ball',
    seq: ball.seq,
    ball,
  };
  if (match) {
    payload.match = match;
  }
  return JSON.stringify(payload);
}

/**
 * Attach a WebSocket hub at /ws?matchId=<id>&since=<seq> to an http.Server.
 * Guarantees missed balls are replayed in order before live balls with no gaps or duplicates.
 */
function createWebSocketHub(httpServer, { heartbeatMs = DEFAULT_HEARTBEAT_MS } = {}) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const rooms = new Map();

  function addToRoom(matchId, ws) {
    let room = rooms.get(matchId);
    if (!room) {
      room = new Set();
      rooms.set(matchId, room);
    }
    room.add(ws);
  }

  function removeFromRoom(ws) {
    if (!ws.matchId) return;
    const room = rooms.get(ws.matchId);
    if (!room) return;
    room.delete(ws);
    if (room.size === 0) {
      rooms.delete(ws.matchId);
    }
  }

  function broadcastToMatch(matchId, messageObj) {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) return;

    const raw = JSON.stringify(messageObj);
    for (const ws of room) {
      safeSend(ws, raw);
    }
  }

  function handleBallEvent({ match, ball }) {
    const room = rooms.get(ball.matchId);
    if (!room || room.size === 0) return;

    const raw = serializeBall(ball, match);
    for (const ws of room) {
      if (ws.readyState !== WebSocket.OPEN) continue;

      if (ws.isReplaying) {
        ws.pendingBalls.push({ seq: ball.seq, raw });
      } else if (ball.seq > ws.lastSentSeq) {
        ws.send(raw);
        ws.lastSentSeq = ball.seq;
      }
    }
  }

  function handleLeaderboardEvent({ matchId, matchCycle, leaderboard }) {
    broadcastToMatch(matchId, {
      type: 'leaderboard',
      matchId,
      matchCycle,
      leaderboard,
    });
  }

  function handleChatEvent({ matchId, message }) {
    broadcastToMatch(matchId, {
      type: 'chat',
      matchId,
      message,
    });
  }

  function handleCommentaryEvent({ matchId, seq, commentary }) {
    broadcastToMatch(matchId, {
      type: 'commentary',
      matchId,
      seq,
      commentary,
    });
  }

  function handleInningsSummaryEvent({ matchId, matchCycle, innings, highlights }) {
    broadcastToMatch(matchId, {
      type: 'innings_summary',
      matchId,
      matchCycle,
      innings,
      highlights,
    });
  }

  matchEvents.on('ball', handleBallEvent);
  matchEvents.on('leaderboard', handleLeaderboardEvent);
  matchEvents.on('chat', handleChatEvent);
  matchEvents.on('commentary', handleCommentaryEvent);
  matchEvents.on('innings_summary', handleInningsSummaryEvent);
  
  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = (url.searchParams.get('matchId') || '').trim();
    const since = parseSinceParam(url.searchParams.get('since'));

    if (!matchId) {
      closeWithError(ws, 1008, 'matchId query parameter is required');
      return;
    }
    if (since === null) {
      closeWithError(ws, 1008, 'since must be a non-negative integer');
      return;
    }

    ws.matchId = matchId;
    ws.isAlive = true;
    ws.isReplaying = true;
    ws.pendingBalls = [];
    ws.lastSentSeq = since;

    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('close', () => removeFromRoom(ws));
    ws.on('error', () => removeFromRoom(ws));

    // Join room before querying DB so live balls emitted mid-query are buffered, not missed.
    addToRoom(matchId, ws);

    try {
      const missedBalls = await getBallsSince(matchId, since);
      if (ws.readyState !== WebSocket.OPEN) {
        removeFromRoom(ws);
        return;
      }

      for (const ball of missedBalls) {
        if (ball.seq > ws.lastSentSeq) {
          ws.send(serializeBall(ball));
          ws.lastSentSeq = ball.seq;
        }
      }

      // Synchronous drain + flag flip prevents any live ball slipping in out of order.
      while (ws.pendingBalls.length > 0) {
        const next = ws.pendingBalls.shift();
        if (next.seq > ws.lastSentSeq) {
          ws.send(next.raw);
          ws.lastSentSeq = next.seq;
        }
      }

      ws.isReplaying = false;
    } catch (err) {
      removeFromRoom(ws);
      const code = err.status === 404 ? 1008 : 1011;
      closeWithError(ws, code, err.status === 404 ? 'Match not found' : 'Replay failed');
    }
  });

  const heartbeatTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, heartbeatMs);

  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }

  function close() {
    clearInterval(heartbeatTimer);
    matchEvents.off('ball', handleBallEvent);
    matchEvents.off('leaderboard', handleLeaderboardEvent);
    matchEvents.off('chat', handleChatEvent);
    matchEvents.off('commentary', handleCommentaryEvent);
    matchEvents.off('innings_summary', handleInningsSummaryEvent);
    for (const ws of wss.clients) {
      ws.terminate();
    }
    return new Promise((resolve) => wss.close(resolve));
  }

  return {
    wss,
    broadcastToMatch,
    getRoomSize: (matchId) => rooms.get(matchId)?.size || 0,
    getTotalClientCount: () => wss.clients.size,
    close,
  };
}

module.exports = {
  createWebSocketHub,
};
