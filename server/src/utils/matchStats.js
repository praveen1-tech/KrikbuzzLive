const { formatOvers } = require('./cricket');

function summarizeInningsPlayers(balls) {
  const battersMap = new Map();
  const bowlersMap = new Map();
  const extras = { total: 0, wide: 0, noball: 0, bye: 0, legbye: 0 };

  const ensureBatter = (name) => {
    if (!battersMap.has(name)) {
      battersMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissal: null,
      });
    }
    return battersMap.get(name);
  };

  const ensureBowler = (name) => {
    if (!bowlersMap.has(name)) {
      bowlersMap.set(name, {
        name,
        legalBalls: 0,
        overs: '0.0',
        runsConceded: 0,
        wickets: 0,
        economy: 0,
      });
    }
    return bowlersMap.get(name);
  };

  for (const ball of balls) {
    const batter = ensureBatter(ball.batsman);
    if (ball.nonStriker) ensureBatter(ball.nonStriker);
    const bowler = ensureBowler(ball.bowler);

    const runsOffBat = ball.runsOffBat || 0;
    const extraRuns = ball.extraRuns || 0;
    const extraType = ball.extraType || 'none';

    batter.runs += runsOffBat;
    if (extraType !== 'wide') {
      batter.balls += 1;
    }
    if (runsOffBat === 4) batter.fours += 1;
    if (runsOffBat === 6) batter.sixes += 1;

    if (extraType !== 'none' && extraRuns > 0) {
      extras.total += extraRuns;
      if (extras[extraType] !== undefined) {
        extras[extraType] += extraRuns;
      }
    }

    if (ball.isLegal) {
      bowler.legalBalls += 1;
    }
    if (extraType !== 'bye' && extraType !== 'legbye') {
      bowler.runsConceded += ball.totalRuns || 0;
    }

    if (ball.isWicket) {
      const outName = ball.dismissedBatter || ball.batsman;
      const dismissed = ensureBatter(outName);
      dismissed.out = true;
      dismissed.dismissal =
        ball.wicketType === 'run_out'
          ? 'run out'
          : `${ball.wicketType || 'out'} b ${ball.bowler}`;

      if (ball.wicketType !== 'run_out') {
        bowler.wickets += 1;
      }
    }
  }

  const batters = Array.from(battersMap.values()).map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0,
  }));

  const bowlers = Array.from(bowlersMap.values()).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: bw.legalBalls > 0 ? Number(((bw.runsConceded * 6) / bw.legalBalls).toFixed(2)) : 0,
  }));

  return { batters, bowlers, extras };
}

function getTopBatters(batters) {
  if (batters.length === 0) return [];
  const maxRuns = Math.max(...batters.map((b) => b.runs));
  return batters.filter((b) => b.runs === maxRuns);
}

function getTopBowlers(bowlers) {
  if (bowlers.length === 0) return [];
  const maxWickets = Math.max(...bowlers.map((b) => b.wickets));
  if (maxWickets === 0) return [];
  return bowlers.filter((b) => b.wickets === maxWickets);
}

function formatRecentBall(ball) {
  return {
    seq: ball.seq,
    innings: ball.innings,
    overBall: `${ball.over - 1}.${ball.ballInOver}`,
    batsman: ball.batsman,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extraType: ball.extraType,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    commentary: ball.commentary || null,
  };
}

/**
 * Compute exact match facts strictly from stored Match and Ball documents.
 */
function buildMatchFactSheet(match, balls) {
  const innings1Balls = balls.filter((b) => b.innings === 1);
  const innings2Balls = balls.filter((b) => b.innings === 2);

  const inn1Stats = summarizeInningsPlayers(innings1Balls);
  const inn2Stats = summarizeInningsPlayers(innings2Balls);
  const overallStats = summarizeInningsPlayers(balls);

  return {
    matchId: match.matchId,
    title: match.title,
    matchCycle: match.matchCycle,
    status: match.status,
    oversLimit: match.oversLimit,
    currentInnings: match.currentInnings,
    target: match.target,
    result: match.result || null,
    totalBallsRecorded: balls.length,
    teams: {
      teamA: { name: match.teams.teamA.name, shortName: match.teams.teamA.shortName },
      teamB: { name: match.teams.teamB.name, shortName: match.teams.teamB.shortName },
    },
    innings1: {
      battingTeam: match.innings1?.battingTeam || match.teams.teamA.shortName,
      bowlingTeam: match.innings1?.bowlingTeam || match.teams.teamB.shortName,
      runs: match.innings1?.runs || 0,
      wickets: match.innings1?.wickets || 0,
      overs: match.innings1?.overs || '0.0',
      runRate: match.innings1?.runRate || 0,
      striker: match.innings1?.striker || null,
      nonStriker: match.innings1?.nonStriker || null,
      bowler: match.innings1?.bowler || null,
      ...inn1Stats,
    },
    innings2: {
      battingTeam: match.innings2?.battingTeam || match.teams.teamB.shortName,
      bowlingTeam: match.innings2?.bowlingTeam || match.teams.teamA.shortName,
      runs: match.innings2?.runs || 0,
      wickets: match.innings2?.wickets || 0,
      overs: match.innings2?.overs || '0.0',
      runRate: match.innings2?.runRate || 0,
      striker: match.innings2?.striker || null,
      nonStriker: match.innings2?.nonStriker || null,
      bowler: match.innings2?.bowler || null,
      ...inn2Stats,
    },
    topScorers: getTopBatters(overallStats.batters),
    topBowlers: getTopBowlers(overallStats.bowlers),
    recentBalls: balls.slice(-5).map(formatRecentBall),
  };
}

function buildInningsFactSheet(match, balls, inningsNumber) {
  const inningsBalls = balls.filter((b) => b.innings === inningsNumber);
  const inningsState = inningsNumber === 2 ? match.innings2 : match.innings1;
  const stats = summarizeInningsPlayers(inningsBalls);

  return {
    matchId: match.matchId,
    title: match.title,
    innings: inningsNumber,
    battingTeam: inningsState?.battingTeam || '',
    bowlingTeam: inningsState?.bowlingTeam || '',
    runs: inningsState?.runs || 0,
    wickets: inningsState?.wickets || 0,
    overs: inningsState?.overs || '0.0',
    runRate: inningsState?.runRate || 0,
    targetSet: inningsNumber === 1 ? (inningsState?.runs || 0) + 1 : match.target,
    result: match.result || null,
    topScorers: getTopBatters(stats.batters),
    topBowlers: getTopBowlers(stats.bowlers),
    fours: stats.batters.reduce((sum, b) => sum + b.fours, 0),
    sixes: stats.batters.reduce((sum, b) => sum + b.sixes, 0),
    extras: stats.extras,
  };
}

module.exports = {
  buildMatchFactSheet,
  buildInningsFactSheet,
};
