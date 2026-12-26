import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

const STORAGE_PREFIX = 'krikbuzz_offline_';

function readCachedMatch(matchId) {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${matchId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedMatch(matchId, payload) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${matchId}`, JSON.stringify(payload));
  } catch {
    // Ignore quota errors in restricted storage modes.
  }
}

export function useMatchStream(matchId, { onWicketBall } = {}) {
  const cached = readCachedMatch(matchId);

  const [match, setMatch] = useState(cached?.match || null);
  const [balls, setBalls] = useState(cached?.balls || []);
  const [leaderboard, setLeaderboard] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [inningsSummary, setInningsSummary] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [wsStatus, setWsStatus] = useState(navigator.onLine ? 'connecting' : 'offline');
  const [loading, setLoading] = useState(!cached?.match);
  const [error, setError] = useState('');

  const lastSeqRef = useRef(0);
  const matchCycleRef = useRef(cached?.match?.matchCycle || 1);
  const onWicketRef = useRef(onWicketBall);

  useEffect(() => {
    onWicketRef.current = onWicketBall;
  }, [onWicketBall]);

  const retry = useCallback(() => {
    setRetryCount((c) => c + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let ws = null;
    let reconnectTimer = null;
    let attempt = 0;

    // Reset stream cursor when matchId changes
    lastSeqRef.current = 0;

    const loadInitial = () => {
      Promise.all([
        api.getMatch(matchId),
        api.getLeaderboard(matchId),
        api.getChat(matchId),
      ])
        .then(([matchRes, lbRes, chatRes]) => {
          if (cancelled) return;
          setError('');
          setMatch(matchRes.match);
          matchCycleRef.current = matchRes.match.matchCycle;
          setLeaderboard(lbRes.leaderboard || []);
          setChatMessages(chatRes.messages || []);
          setLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setLoading(false);
          setError(
            navigator.onLine
              ? err.message || 'Unable to load match data'
              : 'Offline mode: showing last saved scorecard'
          );
        });
    };

    loadInitial();

    const connectWs = () => {
      if (cancelled) return;
      if (!navigator.onLine) {
        setWsStatus('offline');
        return;
      }

      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(
        matchId
      )}&since=${lastSeqRef.current}`;

      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setWsStatus('live');
        setError('');
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'ball' && msg.ball) {
          const incoming = msg.ball;
          if (incoming.seq > lastSeqRef.current) {
            lastSeqRef.current = incoming.seq;
          }

          const isLiveBall = Boolean(msg.match);
          if (incoming.matchCycle && incoming.matchCycle !== matchCycleRef.current) {
            matchCycleRef.current = incoming.matchCycle;
            setInningsSummary(null);
            setLeaderboard([]);
          }

          if (msg.match) {
            setMatch(msg.match);
          }

          setBalls((prev) => {
            if (prev.some((b) => b.seq === incoming.seq)) return prev;
            const next = [...prev, incoming];
            // Keep active cycle balls cleanly visible, or cap memory at 180 balls
            return next.slice(-180);
          });

          if (isLiveBall && incoming.isWicket && typeof onWicketRef.current === 'function') {
            onWicketRef.current(incoming);
          }
        } else if (msg.type === 'commentary') {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b
            )
          );
        } else if (msg.type === 'leaderboard') {
          setLeaderboard(msg.leaderboard || []);
        } else if (msg.type === 'chat' && msg.message) {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev, msg.message].slice(-100);
          });
        } else if (msg.type === 'innings_summary') {
          setInningsSummary({
            innings: msg.innings,
            highlights: msg.highlights || [],
          });
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        if (!navigator.onLine) {
          setWsStatus('offline');
          return;
        }
        attempt += 1;
        setWsStatus('reconnecting');
        const delay = Math.min(8000, 800 * Math.pow(2, attempt - 1));
        reconnectTimer = window.setTimeout(connectWs, delay);
      };

      ws.onerror = () => {
        // onclose handles reconnect scheduling cleanly.
      };
    };

    const handleOnline = () => {
      loadInitial();
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        attempt = 0;
        connectWs();
      }
    };

    const handleOffline = () => {
      setWsStatus('offline');
      setError('You are offline — showing last saved scorecard');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connectWs();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [matchId, retryCount]);

  // Persist scorecard snapshot for offline PWA support
  useEffect(() => {
    if (match) {
      writeCachedMatch(matchId, {
        match,
        balls: balls.slice(-24),
      });
    }
  }, [matchId, match, balls]);

  const activeCycleBalls = match
    ? balls.filter((b) => b.matchId === matchId && b.matchCycle === match.matchCycle)
    : [];

  return {
    match,
    balls: activeCycleBalls,
    leaderboard,
    chatMessages,
    inningsSummary,
    wsStatus,
    loading,
    error,
    retry,
  };
}
