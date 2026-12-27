import { useCallback, useEffect, useState } from 'react';
import { api } from './api/client';
import { useMatchStream } from './hooks/useMatchStream';
import { Scoreboard } from './components/Scoreboard';
import { ScorecardPanel } from './components/ScorecardPanel';
import { BallFeed } from './components/BallFeed';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskPanel } from './components/AskPanel';
import { AuthModal } from './components/AuthModal';
import { AdminPanel } from './components/AdminPanel';

const TOKEN_KEY = 'krikbuzz_token';

const BASE_TABS = [
  { id: 'live', label: 'Live', desktopHidden: false },
  { id: 'scorecard', label: 'Scorecard', desktopHidden: false },
  { id: 'predict', label: 'Predict', desktopHidden: true },
  { id: 'chat', label: 'Chat', desktopHidden: true },
  { id: 'ask', label: 'Ask AI', desktopHidden: true },
];

export default function App() {
  const [matchId, setMatchId] = useState('demo');
  const [matches, setMatches] = useState([]);
  const [activeTab, setActiveTab] = useState('live');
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
  const isAdmin = activeUser?.role === 'admin';
  const tabs = isAdmin
    ? [...BASE_TABS, { id: 'admin', label: 'Admin', desktopHidden: false }]
    : BASE_TABS;
  const currentTab = tabs.some((t) => t.id === activeTab) ? activeTab : 'live';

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
          body: `${ball.dismissedBatter || ball.batsman} (${ball.wicketType}) by ${ball.bowler}. Score: ${ball.scoreSnapshot.runs}-${ball.scoreSnapshot.wickets}`,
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
        ? (index + 1) % tabs.length
        : (index - 1 + tabs.length) % tabs.length;
    setActiveTab(tabs[nextIdx].id);
  };

  const statusText =
    wsStatus === 'live'
      ? 'LIVE'
      : wsStatus === 'reconnecting'
        ? 'Catching up...'
        : wsStatus === 'offline'
          ? 'Offline'
          : 'Connecting...';

  const statusDotColor =
    wsStatus === 'live'
      ? '#00a878'
      : wsStatus === 'offline'
        ? '#dc2626'
        : '#d97706';

  const shortMatchTitle = match?.teams
    ? `${match.teams.teamA.shortName} vs ${match.teams.teamB.shortName}`
    : 'Krikbuzz Live';

  return (
    <div>
      <header className="hero-header">
        <div className="hero-inner">
          <div className="top-nav">
            <div className="brand-group">
              <h1 className="brand-wordmark">krikbuzz</h1>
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
                        {m.teams?.teamA?.shortName} vs {m.teams?.teamB?.shortName}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            <div className="match-pill">
              <div className="match-pill-title">{shortMatchTitle}</div>
              <div className="match-pill-sub" role="status">
                <span
                  aria-hidden="true"
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: statusDotColor,
                    display: 'inline-block',
                  }}
                />
                <span>
                  {statusText} • {match ? `${match.oversLimit} ov • #${match.matchCycle}` : 'Match Centre'}
                </span>
              </div>
            </div>

            <div className="nav-actions">
              {typeof Notification !== 'undefined' && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={toggleWicketAlerts}
                  aria-pressed={wicketAlerts}
                  aria-label={wicketAlerts ? 'Disable wicket alerts' : 'Enable wicket alerts'}
                  title={wicketAlerts ? 'Wicket alerts on' : 'Wicket alerts off'}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                </button>
              )}

              {activeUser ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleSignOut}
                  title={`Signed in as ${activeUser.name} (${activeUser.role}) — click to sign out`}
                >
                  {activeUser.name} • Out
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAuth(true)}>
                  Sign In
                </button>
              )}
            </div>
          </div>

          <nav className="underline-tabs" role="tablist" aria-label="Match centre sections">
            {tabs.map((tab, index) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={currentTab === tab.id}
                aria-controls={`panel-${tab.id}`}
                className={`underline-tab ${tab.desktopHidden ? 'desktop-hide-tab' : ''}`}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="app-main">
        {error && (
          <div
            className="banner banner-error"
            role="alert"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>{error}</span>
            <button type="button" className="btn btn-sm" onClick={retry}>
              Retry
            </button>
          </div>
        )}

        {isAdmin && currentTab === 'admin' ? (
          <div id="panel-admin" role="tabpanel" aria-labelledby="tab-admin">
            <AdminPanel
              user={activeUser}
              token={token}
              matches={matches}
              selectedMatchId={matchId}
              onSelectMatch={setMatchId}
              onMatchCreated={(created) => {
                setMatches((prev) =>
                  prev.some((m) => m.matchId === created.matchId)
                    ? prev
                    : [...prev, created]
                );
                setMatchId(created.matchId);
              }}
            />
          </div>
        ) : (
          <div className="layout-grid">
            <div>
              {currentTab === 'scorecard' ? (
                <div id="panel-scorecard" role="tabpanel" aria-labelledby="tab-scorecard">
                  <ScorecardPanel match={match} balls={balls} loading={loading} />
                </div>
              ) : (
                <div
                  id="panel-live"
                  role="tabpanel"
                  aria-labelledby="tab-live"
                  className={currentTab === 'live' ? '' : 'panel-hidden-mobile'}
                >
                  <Scoreboard
                    match={match}
                    balls={balls}
                    inningsSummary={inningsSummary}
                    user={activeUser}
                    token={token}
                    loading={loading}
                    onOpenScorecard={() => setActiveTab('scorecard')}
                  />
                  <BallFeed balls={balls} loading={loading} />
                </div>
              )}
            </div>

            <div className="right-stack">
              <div
                id="panel-predict"
                role="tabpanel"
                aria-labelledby="tab-predict"
                className={currentTab === 'predict' ? '' : 'panel-hidden-mobile'}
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
                className={currentTab === 'chat' ? '' : 'panel-hidden-mobile'}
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
                className={currentTab === 'ask' ? '' : 'panel-hidden-mobile'}
              >
                <AskPanel matchId={matchId} />
              </div>
            </div>
          </div>
        )}
      </main>

      {showAuth && (
        <AuthModal onClose={() => setShowAuth(false)} onSuccess={handleAuthSuccess} />
      )}
    </div>
  );
}
