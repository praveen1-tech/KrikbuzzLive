function formatOversFromLegal(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function computeInningsTables(balls, inningsNumber) {
  const innBalls = balls.filter((b) => b.innings === inningsNumber);
  const battersMap = new Map();
  const bowlersMap = new Map();
  const overRunsByBowler = new Map();

  const ensureBatter = (name) => {
    if (!name) return null;
    if (!battersMap.has(name)) {
      battersMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        sr: '0.00',
        out: false,
        dismissal: 'not out',
      });
    }
    return battersMap.get(name);
  };

  const ensureBowler = (name) => {
    if (!name) return null;
    if (!bowlersMap.has(name)) {
      bowlersMap.set(name, {
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        er: '0.00',
      });
    }
    return bowlersMap.get(name);
  };

  for (const ball of innBalls) {
    const batter = ensureBatter(ball.batsman);
    ensureBatter(ball.nonStriker);
    const bowler = ensureBowler(ball.bowler);

    const runsOffBat = ball.runsOffBat || 0;
    const extraType = ball.extraType || 'none';

    if (batter) {
      batter.runs += runsOffBat;
      if (extraType !== 'wide') {
        batter.balls += 1;
      }
      if (runsOffBat === 4) batter.fours += 1;
      if (runsOffBat === 6) batter.sixes += 1;
    }

    if (bowler) {
      if (ball.isLegal) {
        bowler.legalBalls += 1;
      }
      const conceded = extraType === 'bye' || extraType === 'legbye' ? 0 : ball.totalRuns || 0;
      bowler.runs += conceded;

      const overKey = `${ball.bowler}::${ball.over}`;
      const prev = overRunsByBowler.get(overKey) || { runs: 0, legal: 0 };
      prev.runs += conceded;
      if (ball.isLegal) prev.legal += 1;
      overRunsByBowler.set(overKey, prev);
    }

    if (ball.isWicket) {
      const outName = ball.dismissedBatter || ball.batsman;
      const dismissed = ensureBatter(outName);
      if (dismissed) {
        dismissed.out = true;
        dismissed.dismissal =
          ball.wicketType === 'run_out'
            ? 'run out'
            : `${ball.wicketType || 'out'} b ${ball.bowler}`;
      }
      if (bowler && ball.wicketType !== 'run_out') {
        bowler.wickets += 1;
      }
    }
  }

  for (const [key, info] of overRunsByBowler.entries()) {
    if (info.legal === 6 && info.runs === 0) {
      const [bowlerName] = key.split('::');
      const bowler = bowlersMap.get(bowlerName);
      if (bowler) bowler.maidens += 1;
    }
  }

  const batters = Array.from(battersMap.values()).map((b) => ({
    ...b,
    sr: b.balls > 0 ? ((b.runs * 100) / b.balls).toFixed(2) : '0.00',
  }));

  const bowlers = Array.from(bowlersMap.values()).map((bw) => ({
    ...bw,
    overs: formatOversFromLegal(bw.legalBalls),
    er: bw.legalBalls > 0 ? ((bw.runs * 6) / bw.legalBalls).toFixed(1) : '0.0',
  }));

  return { batters, bowlers };
}

export function getCreaseStats(match, balls) {
  if (!match) return { batters: [], bowler: null };
  const inningsNum = match.currentInnings === 2 ? 2 : 1;
  const active = inningsNum === 2 ? match.innings2 : match.innings1;
  const { batters, bowlers } = computeInningsTables(balls, inningsNum);

  const byBatter = new Map(batters.map((b) => [b.name, b]));
  const byBowler = new Map(bowlers.map((bw) => [bw.name, bw]));

  const makeEmptyBatter = (name) => ({
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    sr: '0.00',
  });

  const activeBatters = [];
  if (active?.striker) {
    activeBatters.push({ ...(byBatter.get(active.striker) || makeEmptyBatter(active.striker)), isStriker: true });
  }
  if (active?.nonStriker && active.nonStriker !== active.striker) {
    activeBatters.push({ ...(byBatter.get(active.nonStriker) || makeEmptyBatter(active.nonStriker)), isStriker: false });
  }

  const activeBowler = active?.bowler
    ? byBowler.get(active.bowler) || {
        name: active.bowler,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        er: '0.0',
      }
    : null;

  return { batters: activeBatters, bowler: activeBowler };
}
