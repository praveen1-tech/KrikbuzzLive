function getEventCircle(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'event-circle event-wicket' };
  if (ball.runsOffBat === 6) return { label: '6', cls: 'event-circle event-six' };
  if (ball.runsOffBat === 4) return { label: '4', cls: 'event-circle event-four' };
  if (ball.extraType === 'wide') return { label: 'WD', cls: 'event-circle event-extra' };
  if (ball.extraType === 'noball') return { label: 'NB', cls: 'event-circle event-extra' };
  return null;
}

export function BallFeed({ balls, loading }) {
  const ordered = [...balls].reverse();

  return (
    <section className="card" aria-label="Ball-by-ball commentary">
      <div className="section-title">
        <span>Commentary</span>
        <span className="stat-pill" style={{ padding: '0.2rem 0.6rem' }}>
          {balls.length} balls
        </span>
      </div>

      {loading && balls.length === 0 ? (
        <p className="empty-state">Waiting for live deliveries...</p>
      ) : ordered.length === 0 ? (
        <p className="empty-state">No balls bowled in this match cycle yet.</p>
      ) : (
        <ul className="comm-list" aria-live="polite">
          {ordered.map((ball) => {
            const eventCircle = getEventCircle(ball);
            const overLabel = `${ball.over - 1}.${ball.ballInOver}`;
            const fallbackText = `${ball.bowler} to ${ball.batsman}, ${ball.totalRuns} run${
              ball.totalRuns === 1 ? '' : 's'
            }${ball.isWicket ? `, OUT (${ball.wicketType})` : ''}`;

            return (
              <li key={ball.seq} className="comm-item">
                <div className="comm-over-col">
                  <span className="comm-over-num">{overLabel}</span>
                  {eventCircle && (
                    <span className={eventCircle.cls} aria-label={`Event ${eventCircle.label}`}>
                      {eventCircle.label}
                    </span>
                  )}
                </div>
                <div>
                  <p className="comm-text">{ball.commentary || fallbackText}</p>
                  <div className="comm-meta">
                    Inn {ball.innings} • Score {ball.scoreSnapshot?.runs}-{ball.scoreSnapshot?.wickets} • seq #{ball.seq}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
