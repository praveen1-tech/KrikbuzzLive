import { computeInningsTables } from '../utils/liveStats';

function InningsCard({ title, state, balls, inningsNumber }) {
  const { batters, bowlers } = computeInningsTables(balls, inningsNumber);

  if (!state || (!state.battingTeam && batters.length === 0)) {
    return null;
  }

  return (
    <section className="card" style={{ marginBottom: '0.85rem' }} aria-label={title}>
      <div className="section-title">
        <span>
          {title} — {state.battingTeam}
        </span>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          {state.runs ?? 0}-{state.wickets ?? 0} ({state.overs ?? '0.0'} ov)
        </span>
      </div>

      {batters.length === 0 ? (
        <p className="empty-state">Yet to bat.</p>
      ) : (
        <>
          <table className="mini-table" aria-label={`${title} batting`}>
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
              {batters.map((b) => (
                <tr key={b.name}>
                  <td>
                    <span className="player-link">{b.name}</span>
                    <span className="player-sub">{b.out ? b.dismissal : 'not out'}</span>
                  </td>
                  <td>
                    <strong>{b.runs}</strong>
                  </td>
                  <td>{b.balls}</td>
                  <td>{b.fours}</td>
                  <td>{b.sixes}</td>
                  <td>{b.sr}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {bowlers.length > 0 && (
            <table className="mini-table" aria-label={`${title} bowling`} style={{ marginTop: '0.75rem' }}>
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
                {bowlers.map((bw) => (
                  <tr key={bw.name}>
                    <td>
                      <span className="player-link">{bw.name}</span>
                    </td>
                    <td>{bw.overs}</td>
                    <td>{bw.maidens}</td>
                    <td>{bw.runs}</td>
                    <td>
                      <strong>{bw.wickets}</strong>
                    </td>
                    <td>{bw.er}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}

export function ScorecardPanel({ match, balls, loading }) {
  if (loading && !match) {
    return (
      <div className="card">
        <p className="empty-state">Loading full scorecard...</p>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="card">
        <p className="empty-state">No scorecard data available.</p>
      </div>
    );
  }

  return (
    <div>
      <InningsCard
        title="1st Innings"
        state={match.innings1}
        balls={balls}
        inningsNumber={1}
      />
      {(match.currentInnings === 2 || match.status === 'completed') && (
        <InningsCard
          title="2nd Innings"
          state={match.innings2}
          balls={balls}
          inningsNumber={2}
        />
      )}
    </div>
  );
}
