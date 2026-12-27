import { useState } from 'react';
import { api } from '../api/client';
import { getCreaseStats } from '../utils/liveStats';
import { SIMULATE_PRESETS } from '../utils/adminPresets';

export function Scoreboard({ match, balls, inningsSummary, user, token, loading, onOpenScorecard }) {
  const [simError, setSimError] = useState('');
  const [simBusy, setSimBusy] = useState(false);

  if (loading && !match) {
    return (
      <section className="card score-card" aria-label="Live scoreboard">
        <p className="empty-state">Loading match scoreboard...</p>
      </section>
    );
  }

  if (!match) {
    return (
      <section className="card score-card" aria-label="Live scoreboard">
        <p className="empty-state">No match data available yet.</p>
      </section>
    );
  }

  const active = match.currentInnings === 2 ? match.innings2 : match.innings1;
  const inn1 = match.innings1;
  const maxBalls = match.oversLimit * 6;
  const ballsRemaining = Math.max(0, maxBalls - (active?.legalBalls || 0));
  const needed =
    match.currentInnings === 2 && match.target
      ? Math.max(0, match.target - (active?.runs || 0))
      : null;
  const reqRate =
    needed !== null && ballsRemaining > 0 ? ((needed * 6) / ballsRemaining).toFixed(2) : null;

  const { batters, bowler } = getCreaseStats(match, balls);

  let statusHeadline = `1st Innings • ${active?.battingTeam} batting`;
  let statusIsLive = true;
  if (match.status === 'completed' && match.result) {
    statusHeadline = match.result;
    statusIsLive = false;
  } else if (needed !== null) {
    statusHeadline = `${active?.battingTeam} need ${needed} run${needed === 1 ? '' : 's'} with ${ballsRemaining} ball${ballsRemaining === 1 ? '' : 's'} remaining`;
    statusIsLive = false;
  }

  const rawDate = match.scheduledAt || match.createdAt;
  const formattedSchedule = rawDate
    ? new Date(rawDate).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '';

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
    <section aria-label="Live scoreboard" style={{ marginBottom: '0.85rem' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: '0.4rem',
          marginBottom: '0.55rem',
        }}
      >
        <p
          className={`chase-status ${statusIsLive ? 'live-status' : ''}`}
          style={{ margin: 0 }}
          aria-live="polite"
        >
          {statusHeadline}
        </p>
        {formattedSchedule && (
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {formattedSchedule}
          </span>
        )}
      </div>

      <div className="card score-card">
        <div className="score-split" aria-live="polite">
          <div>
            <div className="team-tag">
              <span className={`team-badge ${match.currentInnings === 2 ? 'away' : ''}`}>
                {active?.battingTeam}
              </span>
              <span>{match.currentInnings === 2 ? match.teams?.teamB?.name : match.teams?.teamA?.name}</span>
            </div>
            <div className="score-hero">
              {active?.runs ?? 0}-{active?.wickets ?? 0}
            </div>
          </div>

          <div className="overs-col">
            <div className="overs-label">OVERS</div>
            <div className="overs-value">
              {active?.overs ?? '0.0'}
              <span className="overs-limit">/{match.oversLimit}.0</span>
            </div>
          </div>
        </div>
      </div>

      <div className="meta-pill-row">
        <div className="stat-pill">
          <span>
            CRR <strong>{Number(active?.runRate ?? 0).toFixed(2)}</strong>
          </span>
          {reqRate !== null && (
            <span>
              REQ <strong>{reqRate}</strong>
            </span>
          )}
          {match.currentInnings === 2 && inn1 && (
            <span>
              {inn1.battingTeam} <strong>{inn1.runs}-{inn1.wickets}</strong>
            </span>
          )}
        </div>

        {onOpenScorecard && (
          <button type="button" className="pill-action" onClick={onOpenScorecard}>
            Scorecard
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '0.65rem 0.9rem' }}>
        <table className="mini-table" aria-label="Current batters">
          <thead>
            <tr>
              <th>Batter</th>
              <th>R</th>
              <th>B</th>
              <th>4s</th>
              <th>6s</th>
              <th>SR</th>
            </tr>
          </thead>
          <tbody>
            {batters.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'left', color: 'var(--text-muted)' }}>
                  Waiting for opening batter...
                </td>
              </tr>
            ) : (
              batters.map((b) => (
                <tr key={b.name}>
                  <td>
                    <span className="player-link">
                      {b.name}
                      {b.isStriker ? '*' : ''}
                    </span>
                  </td>
                  <td>
                    <strong>{b.runs}</strong>
                  </td>
                  <td>{b.balls}</td>
                  <td>{b.fours}</td>
                  <td>{b.sixes}</td>
                  <td>{b.sr}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {bowler && (
          <table className="mini-table" aria-label="Current bowler" style={{ marginTop: '0.55rem' }}>
            <thead>
              <tr>
                <th>Bowler</th>
                <th>O</th>
                <th>M</th>
                <th>R</th>
                <th>W</th>
                <th>ER</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <span className="player-link">{bowler.name}</span>
                </td>
                <td>{bowler.overs}</td>
                <td>{bowler.maidens}</td>
                <td>{bowler.runs}</td>
                <td>
                  <strong>{bowler.wickets}</strong>
                </td>
                <td>{bowler.er}</td>
              </tr>
            </tbody>
          </table>
        )}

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
            <span className="crease-label" style={{ margin: 0, marginRight: '0.35rem' }}>
              Admin Simulate:
            </span>
            {SIMULATE_PRESETS.map((preset) => (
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
              <span style={{ color: 'var(--wicket-red)', fontSize: '0.8rem' }}>{simError}</span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
