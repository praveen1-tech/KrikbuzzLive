function getBallBadge(ball) {
  if (ball.isWicket) return { text: 'W', cls: 'ball-badge badge-wicket' };
  if (ball.extraType === 'wide') return { text: `${ball.totalRuns}wd`, cls: 'ball-badge' };
  if (ball.extraType === 'noball') return { text: `${ball.totalRuns}nb`, cls: 'ball-badge' };
  if (ball.runsOffBat === 6) return { text: '6', cls: 'ball-badge badge-six' };
  if (ball.runsOffBat === 4) return { text: '4', cls: 'ball-badge badge-four' };
  return { text: String(ball.totalRuns), cls: 'ball-badge' };
}

export function BallFeed({ balls, loading }) {
  const ordered = [...balls].reverse();

  return (
    <section className="card" aria-label="Ball-by-ball commentary">
      <div className="section-title">
        <span>Ball-by-Ball Feed</span>
        <span className="pill">{balls.length} balls</span>
      </div>

      {loading && balls.length === 0 ? (
        <p className="empty-state">Waiting for live deliveries...</p>
      ) : ordered.length === 0 ? (
        <p className="empty-state">No balls bowled in this match cycle yet.</p>
      ) : (
        <ul className="ball-list" aria-live="polite">
          {ordered.map((ball) => {
            const badge = getBallBadge(ball);
            const overLabel = `${ball.over - 1}.${ball.ballInOver}`;
            return (
              <li key={ball.seq} className="ball-item">
                <div className={badge.cls} aria-label={`Outcome ${badge.text}`}>
                  {badge.text}
                </div>
                <div>
                  <div className="ball-meta">
                    Inn {ball.innings} • Ov {overLabel} • {ball.bowler} to {ball.batsman} • Score{' '}
                    {ball.scoreSnapshot?.runs}/{ball.scoreSnapshot?.wickets} (seq #{ball.seq})
                  </div>
                  <p className="ball-commentary">
                    {ball.commentary ||
                      `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}${
                        ball.isWicket ? ` • WICKET (${ball.wicketType})` : ''
                      }`}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
