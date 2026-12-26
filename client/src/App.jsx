import { useCallback, useEffect, useState } from 'react';
import { api } from './api/client';
import { useMatchStream } from './hooks/useMatchStream';
import { Scoreboard } from './components/Scoreboard';
import { BallFeed } from './components/BallFeed';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskPanel } from './components/AskPanel';
import { AuthModal } from './components/AuthModal';

const TOKEN_KEY = 'krikbuzz_token';

const TABS = [
  { id: 'feed', label: 'Live Feed' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask AI' },
];

export default function App() {
  const [matchId, setMatchId] = useState('demo');
  const [matches, setMatches] = useState([]);
  const [activeTab, setActiveTab] = useState('feed');
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [wicketAlerts, setWicketAlerts] = useState(false);

  // Restore user session on load when a token exists
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .me(token)
      .then((res) => {
        if (!cancelled) setUser(res.user);
      })
      .catch(() => {
        if (cancelled) return;
        localStorage.removeItem(TOKEN_KEY);
        setToken('');
        setUser(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const activeUser = token ? user : null;

  // Load match list for switcher
  useEffect(() => {
    api
      .listMatches()
      .then((res) => setMatches(res.matches || []))
      .catch(() => {});
  }, []);

  const handleWicketBall = useCallback(
    (ball) => {
      if (!wicketAlerts || typeof Notification === 'undefined') return;
      if (Notification.permission === 'granted') {
        new Notification('WICKET! — Krikbuzz Live', {
          body: `${ball.dismissedBatter || ball.batsman} (${ball.wicketType}) by ${ball.bowler}. Score: ${ball.scoreSnapshot.runs}/${ball.scoreSnapshot.wickets}`,
        });
      }
    },
    [wicketAlerts]
  );

  const {
    match,
    balls,
    leaderboard,
    chatMessages,
    inningsSummary,
    wsStatus,
    loading,
    error,
    retry,
  } = useMatchStream(matchId, { onWicketBall: handleWicketBall });

  const toggleWicketAlerts = async () => {
    if (typeof Notification === 'undefined') return;
    if (wicketAlerts) {
      setWicketAlerts(false);
      return;
    }
    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (perm === 'granted') {
      setWicketAlerts(true);
    }
  };

  const handleAuthSuccess = ({ token: nextToken, user: nextUser }) => {
    localStorage.setItem(TOKEN_KEY, nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setShowAuth(false);
  };

  const handleSignOut = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    setUser(null);
  };

  const handleTabKeyDown = (e, index) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const nextIdx =
      e.key === 'ArrowRight'
        ? (index + 1) % TABS.length
        : (index - 1 + TABS.length) % TABS.length;
    setActiveTab(TABS[nextIdx].id);
  };

  const statusPillClass =
    wsStatus === 'live'
      ? 'pill pill-live'
      : wsStatus === 'offline'
        ? 'pill pill-error'
        : 'pill pill-warn';

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          <h1 className="brand-title">Krikbuzz Live</h1>
        </div>

        <div className="status-row">
          {matches.length > 1 && (
            <>
              <label htmlFor="match-select" className="sr-only">
                Select match
              </label>
              <select
                id="match-select"
                className="btn btn-sm"
                value={matchId}
                onChange={(e) => setMatchId(e.target.value)}
              >
                {matches.map((m) => (
                  <option key={m.matchId} value={m.matchId}>
                    {m.title}
                  </option>
                ))}
              </select>
            </>
          )}

          <span className={statusPillClass} role="status">
            {wsStatus === 'live'
              ? 'LIVE'
              : wsStatus === 'reconnecting'
                ? 'Catching up...'
                : wsStatus === 'offline'
                  ? 'Offline'
                  : 'Connecting...'}
          </span>

          {typeof Notification !== 'undefined' && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={toggleWicketAlerts}
              aria-pressed={wicketAlerts}
            >
              {wicketAlerts ? 'Wicket Alerts On' : 'Wicket Alerts'}
            </button>
          )}

          {activeUser ? (
            <>
              <span className="pill">
                {activeUser.name} ({activeUser.role})
              </span>
              <button type="button" className="btn btn-sm" onClick={handleSignOut}>
                Sign Out
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAuth(true)}>
              Sign In
            </button>
          )}
        </div>
      </header>

      <main>
        {error && (
          <div className="banner banner-error" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <span>{error}</span>
            <button type="button" className="btn btn-sm" onClick={retry}>
              Retry
            </button>
          </div>
        )}

        <Scoreboard
          match={match}
          inningsSummary={inningsSummary}
          user={activeUser}
          token={token}
          loading={loading}
        />

        <nav className="tabs" role="tablist" aria-label="Match centre sections">
          {TABS.map((tab, index) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls={`panel-${tab.id}`}
              className="tab-btn"
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="layout-grid">
          <div
            id="panel-feed"
            role="tabpanel"
            aria-labelledby="tab-feed"
            className={activeTab === 'feed' ? '' : 'panel-hidden-mobile'}
          >
            <BallFeed balls={balls} loading={loading} />
          </div>

          <div className="right-stack">
            <div
              id="panel-predict"
              role="tabpanel"
              aria-labelledby="tab-predict"
              className={activeTab === 'predict' ? '' : 'panel-hidden-mobile'}
            >
              <PredictionsPanel
                match={match}
                balls={balls}
                leaderboard={leaderboard}
                user={activeUser}
                token={token}
                onRequireAuth={() => setShowAuth(true)}
              />
            </div>

            <div
              id="panel-chat"
              role="tabpanel"
              aria-labelledby="tab-chat"
              className={activeTab === 'chat' ? '' : 'panel-hidden-mobile'}
            >
              <ChatPanel
                matchId={matchId}
                messages={chatMessages}
                user={activeUser}
                token={token}
                onRequireAuth={() => setShowAuth(true)}
              />
            </div>

            <div
              id="panel-ask"
              role="tabpanel"
              aria-labelledby="tab-ask"
              className={activeTab === 'ask' ? '' : 'panel-hidden-mobile'}
            >
              <AskPanel matchId={matchId} />
            </div>
          </div>
        </div>
      </main>

      {showAuth && (
        <AuthModal onClose={() => setShowAuth(false)} onSuccess={handleAuthSuccess} />
      )}
    </div>
  );
}
