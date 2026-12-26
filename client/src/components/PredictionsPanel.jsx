import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';

const BUCKETS = ['0-5', '6-10', '11+'];

function isOverOpen(match, balls, innings, over) {
  if (!match || match.status === 'completed') return false;
  if (innings < match.currentInnings) return false;
  if (innings > match.currentInnings) return true;

  const state = innings === 2 ? match.innings2 : match.innings1;
  const legalBalls = state?.legalBalls || 0;
  const hasBallInOver = balls.some((b) => b.innings === innings && b.over === over);
  return legalBalls <= (over - 1) * 6 && !hasBallInOver;
}

export function PredictionsPanel({ match, balls, leaderboard, user, token, onRequireAuth }) {
  const [bucket, setBucket] = useState('6-10');
  const [myPredictions, setMyPredictions] = useState([]);
  const [selectedOver, setSelectedOver] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const openOvers = useMemo(() => {
    if (!match || match.status === 'completed') return [];
    const list = [];
    for (let ov = 1; ov <= match.oversLimit; ov += 1) {
      if (isOverOpen(match, balls, match.currentInnings, ov)) {
        list.push(ov);
      }
    }
    return list;
  }, [match, balls]);

  const targetOver =
    selectedOver && openOvers.includes(selectedOver) ? selectedOver : openOvers[0] || null;

  const matchId = match?.matchId;

  const refreshPredictions = useCallback(async () => {
    if (!matchId || !token) return;
    try {
      const res = await api.getMyPredictions(matchId, token);
      setMyPredictions(res.predictions || []);
    } catch {
      // Ignore transient fetch errors; user can still submit.
    }
  }, [matchId, token]);

  useEffect(() => {
    if (!matchId || !token) return;
    let cancelled = false;
    api
      .getMyPredictions(matchId, token)
      .then((res) => {
        if (!cancelled) setMyPredictions(res.predictions || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [matchId, token, match?.matchCycle, leaderboard]);

  const visiblePredictions = token ? myPredictions : [];

  const handlePredict = async (e) => {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    if (!targetOver || !match) return;

    setSubmitting(true);
    setFeedback({ type: '', text: '' });
    try {
      await api.submitPrediction(
        match.matchId,
        { innings: match.currentInnings, over: targetOver, bucket },
        token
      );
      setFeedback({
        type: 'ok',
        text: `Locked "${bucket}" for Innings ${match.currentInnings}, Over ${targetOver}.`,
      });
      await refreshPredictions();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Prediction failed' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: '0.9rem' }}>
      <section className="card" aria-label="Over predictions">
        <div className="section-title">
          <span>Predict Next Over</span>
          <span className="stat-pill" style={{ padding: '0.18rem 0.55rem' }}>
            10 exact • 3 near
          </span>
        </div>

        {feedback.text && (
          <div
            className={`banner ${feedback.type === 'error' ? 'banner-error' : 'banner-ok'}`}
            role="status"
          >
            {feedback.text}
          </div>
        )}

        {!match || openOvers.length === 0 ? (
          <p className="empty-state">All overs in this innings have started or match ended.</p>
        ) : (
          <form onSubmit={handlePredict}>
            <div className="field-row">
              <label htmlFor="predict-over" className="sr-only">
                Select over
              </label>
              <select
                id="predict-over"
                className="input"
                value={targetOver || ''}
                onChange={(e) => setSelectedOver(Number(e.target.value))}
              >
                {openOvers.map((ov) => (
                  <option key={ov} value={ov}>
                    Innings {match.currentInnings} — Over {ov} (Open)
                  </option>
                ))}
              </select>
            </div>

            <div className="bucket-grid" role="group" aria-label="Runs bucket">
              {BUCKETS.map((b) => (
                <button
                  key={b}
                  type="button"
                  className="bucket-btn"
                  aria-pressed={bucket === b}
                  onClick={() => setBucket(b)}
                >
                  {b} runs
                </button>
              ))}
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
              {!user
                ? 'Sign in to Predict'
                : submitting
                  ? 'Submitting...'
                  : `Predict Over ${targetOver}`}
            </button>
          </form>
        )}

        {visiblePredictions.length > 0 && (
          <div style={{ marginTop: '0.8rem' }}>
            <span className="crease-label">Your Picks (Cycle #{match?.matchCycle})</span>
            <ul style={{ listStyle: 'none', margin: '0.35rem 0 0', padding: 0, fontSize: '0.84rem' }}>
              {visiblePredictions.map((p) => (
                <li
                  key={`${p.innings}-${p.over}`}
                  style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0' }}
                >
                  <span>
                    Inn {p.innings} Ov {p.over}: <strong>{p.bucket}</strong>
                  </span>
                  <span>
                    {p.status === 'scored'
                      ? `${p.actualRuns} runs (${p.actualBucket}) • +${p.pointsAwarded} pts`
                      : 'Pending'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card" aria-label="Live leaderboard">
        <div className="section-title">
          <span>Points Table</span>
          <span className="stat-pill" style={{ padding: '0.18rem 0.55rem' }}>
            {leaderboard.length} fans
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="empty-state">No predictions submitted in this cycle yet.</p>
        ) : (
          <table className="mini-table">
            <thead>
              <tr>
                <th>#</th>
                <th style={{ textAlign: 'left' }}>Fan</th>
                <th>Pts</th>
                <th>Exact</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((row) => (
                <tr key={row.userId}>
                  <td style={{ textAlign: 'left' }}>{row.rank}</td>
                  <td style={{ textAlign: 'left' }}>
                    <strong>{row.name}</strong>
                  </td>
                  <td>
                    <strong>{row.points}</strong>
                  </td>
                  <td>{row.exactHits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
