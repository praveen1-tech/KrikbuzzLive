import { useState } from 'react';
import { api } from '../api/client';

const ADMIN_PRESETS = [
  { label: 'Dot', payload: { runsOffBat: 0 } },
  { label: '1 Run', payload: { runsOffBat: 1 } },
  { label: '4', payload: { runsOffBat: 4 } },
  { label: '6', payload: { runsOffBat: 6 } },
  { label: 'Wide', payload: { extraType: 'wide', extraRuns: 1 } },
  { label: 'Wicket', payload: { isWicket: true, wicketType: 'bowled' } },
  { label: 'Random', payload: {} },
];

export function Scoreboard({ match, inningsSummary, user, token, loading }) {
  const [simError, setSimError] = useState('');
  const [simBusy, setSimBusy] = useState(false);

  if (loading && !match) {
    return (
      <section className="card scoreboard" aria-label="Live scoreboard">
        <p className="empty-state">Loading match scoreboard...</p>
      </section>
    );
  }

  if (!match) {
    return (
      <section className="card scoreboard" aria-label="Live scoreboard">
        <p className="empty-state">No match data available yet.</p>
      </section>
    );
  }

  const activeInnings = match.currentInnings === 2 ? match.innings2 : match.innings1;
  const inn1 = match.innings1;
  const needed =
    match.currentInnings === 2 && match.target
      ? Math.max(0, match.target - (activeInnings?.runs || 0))
      : null;

  const triggerSimulate = async (payload) => {
    setSimError('');
    setSimBusy(true);
    try {
      await api.simulateBall(match.matchId, payload, token);
    } catch (err) {
      setSimError(err.message || 'Simulate failed');
    } finally {
      setSimBusy(false);
    }
  };

  return (
    <section className="card scoreboard" aria-label="Live scoreboard">
      <div className="scoreboard-head">
        <h2 className="match-title">{match.title}</h2>
        <span className="pill">
          Innings {match.currentInnings} of 2 • {match.oversLimit} ov • Cycle #{match.matchCycle}
        </span>
      </div>

      <div className="score-main" aria-live="polite">
        <div>
          <div className="score-big">
            {activeInnings?.battingTeam} {activeInnings?.runs ?? 0}/{activeInnings?.wickets ?? 0}
          </div>
          <div className="score-meta">
            Overs: {activeInnings?.overs ?? '0.0'} / {match.oversLimit}.0 • Run Rate:{' '}
            {Number(activeInnings?.runRate ?? 0).toFixed(2)}
          </div>
        </div>

        <div className="score-meta" style={{ textAlign: 'right' }}>
          {match.currentInnings === 2 && inn1 && (
            <div>
              {inn1.battingTeam}: {inn1.runs}/{inn1.wickets} ({inn1.overs} ov)
            </div>
          )}
          {match.status === 'completed' && match.result ? (
            <strong style={{ color: '#fcd34d' }}>{match.result}</strong>
          ) : (
            needed !== null && (
              <strong>
                Target {match.target} • Need {needed}
              </strong>
            )
          )}
        </div>
      </div>

      <div className="crease-grid">
        <div className="crease-item">
          <span className="crease-label">On Strike</span>
          <strong>{activeInnings?.striker || '—'} *</strong>
        </div>
        <div className="crease-item">
          <span className="crease-label">Non-Striker</span>
          <strong>{activeInnings?.nonStriker || '—'}</strong>
        </div>
        <div className="crease-item">
          <span className="crease-label">Bowler</span>
          <strong>{activeInnings?.bowler || '—'}</strong>
        </div>
      </div>

      {inningsSummary && inningsSummary.highlights?.length > 0 && (
        <div className="summary-banner" role="region" aria-label="Innings summary">
          <h3>Innings {inningsSummary.innings} Highlights</h3>
          <ul>
            {inningsSummary.highlights.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {user?.role === 'admin' && (
        <div className="admin-bar" aria-label="Admin simulator controls">
          <span className="crease-label" style={{ marginRight: '0.35rem' }}>
            Admin Simulate:
          </span>
          {ADMIN_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="btn btn-sm"
              disabled={simBusy}
              onClick={() => triggerSimulate(preset.payload)}
            >
              {preset.label}
            </button>
          ))}
          {simError && (
            <span style={{ color: '#fca5a5', fontSize: '0.8rem' }}>{simError}</span>
          )}
        </div>
      )}
    </section>
  );
}
