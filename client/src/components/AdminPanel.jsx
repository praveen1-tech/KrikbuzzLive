import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { SIMULATE_PRESETS } from '../utils/adminPresets';

const STAT_CARDS = [
  { key: 'usersCount', label: 'Total Users' },
  { key: 'liveMatchesCount', label: 'Live Matches' },
  { key: 'wsClientsCount', label: 'WS Clients' },
  { key: 'predictionsCount', label: 'Predictions' },
  { key: 'chatMessagesCount', label: 'Chat Messages' },
];

export function AdminPanel({
  user,
  token,
  matches = [],
  selectedMatchId = 'demo',
  onSelectMatch,
  onMatchCreated,
}) {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [ctrlBusy, setCtrlBusy] = useState(false);
  const [ctrlMessage, setCtrlMessage] = useState({ type: '', text: '' });
  const [targetMatchId, setTargetMatchId] = useState(selectedMatchId || 'demo');

  const [newMatchId, setNewMatchId] = useState('');
  const [title, setTitle] = useState('');
  const [teamAName, setTeamAName] = useState('');
  const [teamAShort, setTeamAShort] = useState('');
  const [teamBName, setTeamBName] = useState('');
  const [teamBShort, setTeamBShort] = useState('');
  const [oversLimit, setOversLimit] = useState(5);
  const [scheduledAt, setScheduledAt] = useState('');
  const [teamASquad, setTeamASquad] = useState('');
  const [teamBSquad, setTeamBSquad] = useState('');
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .getAdminOverview(token)
      .then((data) => {
        if (cancelled) return;
        setOverview(data);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message || 'Unable to load admin overview');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, refreshTick]);

  const handleRefresh = () => {
    setLoading(true);
    setRefreshTick((t) => t + 1);
  };

  const handleToggleSimulator = async () => {
    const running = Boolean(overview?.simulatorRunning);
    if (running && !window.confirm('Pause the live demo ball simulator?')) {
      return;
    }

    setCtrlBusy(true);
    setCtrlMessage({ type: '', text: '' });
    try {
      const res = running
        ? await api.pauseSimulator(token)
        : await api.resumeSimulator(token);
      setOverview((prev) =>
        prev ? { ...prev, simulatorRunning: Boolean(res.running) } : prev
      );
      setCtrlMessage({
        type: 'ok',
        text: res.running ? 'Demo simulator resumed.' : 'Demo simulator paused.',
      });
    } catch (err) {
      setCtrlMessage({
        type: 'error',
        text: err.message || 'Failed to update simulator state',
      });
    } finally {
      setCtrlBusy(false);
    }
  };

  const handleSimulateBall = async (preset) => {
    setCtrlBusy(true);
    setCtrlMessage({ type: '', text: '' });
    try {
      const res = await api.simulateBall(targetMatchId, preset.payload, token);
      const ball = res.ball;
      setCtrlMessage({
        type: 'ok',
        text: `[${targetMatchId}] Simulated ball #${ball.seq} (${ball.batsman}: ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}${ball.isWicket ? ', WICKET' : ''}).`,
      });
    } catch (err) {
      setCtrlMessage({
        type: 'error',
        text: err.message || 'Failed to simulate delivery',
      });
    } finally {
      setCtrlBusy(false);
    }
  };

  const handleCreateMatch = async (e) => {
    e.preventDefault();
    setCreating(true);
    setCreateMsg({ type: '', text: '' });
    try {
      const res = await api.createAdminMatch(
        {
          matchId: newMatchId.trim().toLowerCase(),
          title: title.trim() || undefined,
          oversLimit: Number(oversLimit),
          scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
          teamA: {
            name: teamAName.trim(),
            shortName: teamAShort.trim().toUpperCase(),
            squad: teamASquad.trim() || undefined,
          },
          teamB: {
            name: teamBName.trim(),
            shortName: teamBShort.trim().toUpperCase(),
            squad: teamBSquad.trim() || undefined,
          },
        },
        token
      );
      const created = res.match;
      setTargetMatchId(created.matchId);
      setCreateMsg({
        type: 'ok',
        text: `Created "${created.title}" (${created.matchId}).`,
      });
      setNewMatchId('');
      setTitle('');
      setScheduledAt('');
      setTeamAName('');
      setTeamAShort('');
      setTeamBName('');
      setTeamBShort('');
      setTeamASquad('');
      setTeamBSquad('');
      if (typeof onMatchCreated === 'function') {
        onMatchCreated(created);
      }
      handleRefresh();
    } catch (err) {
      setCreateMsg({
        type: 'error',
        text: err.message || 'Failed to create match',
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: '0.9rem' }}>
      <section className="card" aria-label="Admin overview">
        <div className="section-title">
          <span>Admin Overview</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <span className="stat-pill" style={{ padding: '0.18rem 0.55rem' }}>
              {user?.name} • Admin
            </span>
            <button type="button" className="btn btn-sm" onClick={handleRefresh} disabled={loading}>
              {loading ? 'Loading...' : 'Refresh'}
            </button>
          </div>
        </div>

        {error && (
          <div
            className="banner banner-error"
            role="alert"
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}
          >
            <span>{error}</span>
            <button type="button" className="btn btn-sm" onClick={handleRefresh}>
              Retry
            </button>
          </div>
        )}

        {loading && !overview ? (
          <p className="empty-state">Loading platform metrics...</p>
        ) : !overview ? (
          <p className="empty-state">No overview metrics available.</p>
        ) : (
          <div className="overview-grid">
            {STAT_CARDS.map((card) => (
              <div key={card.key} className="overview-stat">
                <span className="crease-label">{card.label}</span>
                <strong className="overview-value">{overview[card.key] ?? 0}</strong>
              </div>
            ))}
            <div className="overview-stat">
              <span className="crease-label">Demo Simulator</span>
              <strong
                className="overview-value"
                style={{
                  fontSize: '1.05rem',
                  color: overview.simulatorRunning ? 'var(--live-green)' : 'var(--warn-amber)',
                }}
              >
                {overview.simulatorRunning ? 'Running' : 'Paused'}
              </strong>
            </div>
          </div>
        )}
      </section>

      <section className="card" aria-label="Match controls">
        <div className="section-title">
          <span>Match Controls</span>
          <button
            type="button"
            className={`btn btn-sm ${overview?.simulatorRunning ? '' : 'btn-primary'}`}
            disabled={ctrlBusy || !overview}
            onClick={handleToggleSimulator}
          >
            {overview?.simulatorRunning ? 'Pause Demo Simulator' : 'Resume Demo Simulator'}
          </button>
        </div>

        {ctrlMessage.text && (
          <div
            className={`banner ${ctrlMessage.type === 'error' ? 'banner-error' : 'banner-ok'}`}
            role={ctrlMessage.type === 'error' ? 'alert' : 'status'}
          >
            {ctrlMessage.text}
          </div>
        )}

        {matches.length > 0 && (
          <div className="field-row" style={{ alignItems: 'center' }}>
            <label htmlFor="admin-target-match" className="crease-label" style={{ margin: 0 }}>
              Target Match
            </label>
            <select
              id="admin-target-match"
              className="input input-inline"
              value={targetMatchId}
              onChange={(e) => {
                setTargetMatchId(e.target.value);
                if (typeof onSelectMatch === 'function') onSelectMatch(e.target.value);
              }}
            >
              {matches.map((m) => (
                <option key={m.matchId} value={m.matchId}>
                  {m.title} ({m.matchId})
                </option>
              ))}
            </select>
          </div>
        )}

        <span className="crease-label">Simulate One Ball ({targetMatchId})</span>
        <div className="field-row" style={{ marginBottom: 0 }}>
          {SIMULATE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="btn btn-sm"
              disabled={ctrlBusy}
              onClick={() => handleSimulateBall(preset)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      <section className="card" aria-label="Create new match">
        <div className="section-title">
          <span>Create New Match</span>
        </div>

        {createMsg.text && (
          <div
            className={`banner ${createMsg.type === 'error' ? 'banner-error' : 'banner-ok'}`}
            role={createMsg.type === 'error' ? 'alert' : 'status'}
          >
            {createMsg.text}
          </div>
        )}

        <form onSubmit={handleCreateMatch} style={{ display: 'grid', gap: '0.6rem' }}>
          <div className="overview-grid">
            <div>
              <label htmlFor="new-match-id" className="crease-label">
                Match ID (URL slug)
              </label>
              <input
                id="new-match-id"
                className="input"
                type="text"
                required
                pattern="[a-z0-9][a-z0-9_-]{1,39}"
                value={newMatchId}
                onChange={(e) => setNewMatchId(e.target.value.toLowerCase())}
                placeholder="ind-eng-t20"
              />
            </div>
            <div>
              <label htmlFor="new-match-overs" className="crease-label">
                Overs Limit
              </label>
              <input
                id="new-match-overs"
                className="input"
                type="number"
                required
                min={1}
                max={50}
                value={oversLimit}
                onChange={(e) => setOversLimit(e.target.value)}
              />
            </div>
          </div>

          <div className="overview-grid">
            <div>
              <label htmlFor="new-match-title" className="crease-label">
                Match Title (optional)
              </label>
              <input
                id="new-match-title"
                className="input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="India vs England — T20"
              />
            </div>
            <div>
              <label htmlFor="new-match-datetime" className="crease-label">
                Date &amp; Time (optional)
              </label>
              <input
                id="new-match-datetime"
                className="input"
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
            </div>
          </div>

          <div className="overview-grid">
            <div>
              <label htmlFor="team-a-name" className="crease-label">
                Team A Name
              </label>
              <input
                id="team-a-name"
                className="input"
                type="text"
                required
                value={teamAName}
                onChange={(e) => setTeamAName(e.target.value)}
                placeholder="India"
              />
            </div>
            <div>
              <label htmlFor="team-a-short" className="crease-label">
                Team A Short
              </label>
              <input
                id="team-a-short"
                className="input"
                type="text"
                required
                maxLength={6}
                value={teamAShort}
                onChange={(e) => setTeamAShort(e.target.value.toUpperCase())}
                placeholder="IND"
              />
            </div>
            <div>
              <label htmlFor="team-b-name" className="crease-label">
                Team B Name
              </label>
              <input
                id="team-b-name"
                className="input"
                type="text"
                required
                value={teamBName}
                onChange={(e) => setTeamBName(e.target.value)}
                placeholder="England"
              />
            </div>
            <div>
              <label htmlFor="team-b-short" className="crease-label">
                Team B Short
              </label>
              <input
                id="team-b-short"
                className="input"
                type="text"
                required
                maxLength={6}
                value={teamBShort}
                onChange={(e) => setTeamBShort(e.target.value.toUpperCase())}
                placeholder="ENG"
              />
            </div>
          </div>

          <div className="overview-grid">
            <div>
              <label htmlFor="team-a-squad" className="crease-label">
                Team A Batters (optional, comma-separated)
              </label>
              <input
                id="team-a-squad"
                className="input"
                type="text"
                value={teamASquad}
                onChange={(e) => setTeamASquad(e.target.value)}
                placeholder="Rohit, Jaiswal, Kohli..."
              />
            </div>
            <div>
              <label htmlFor="team-b-squad" className="crease-label">
                Team B Batters (optional, comma-separated)
              </label>
              <input
                id="team-b-squad"
                className="input"
                type="text"
                value={teamBSquad}
                onChange={(e) => setTeamBSquad(e.target.value)}
                placeholder="Buttler, Salt, Brook..."
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={creating}>
            {creating ? 'Creating Match...' : 'Create Match'}
          </button>
        </form>
      </section>
    </div>
  );
}
