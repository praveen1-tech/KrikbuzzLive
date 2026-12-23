const ILLEGAL_EXTRA_TYPES = new Set(['wide', 'noball']);

function formatOvers(legalBalls) {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

function calcRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

function isLegalDelivery(extraType = 'none') {
  return !ILLEGAL_EXTRA_TYPES.has(extraType);
}

function createInitialInningsState(battingTeam, bowlingTeam) {
  const squad = battingTeam.squad || [];
  const bowlers = bowlingTeam.bowlers || [];
  return {
    battingTeam: battingTeam.shortName || battingTeam.name,
    bowlingTeam: bowlingTeam.shortName || bowlingTeam.name,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    striker: squad[0] || 'Batter 1',
    nonStriker: squad[1] || 'Batter 2',
    bowler: bowlers[0] || 'Bowler 1',
    nextBatterIndex: 2,
    bowlerIndex: 0,
  };
}

/**
 * 1-based over and ball slot for the upcoming delivery before legalBalls increments.
 */
function computeDeliverySlot(legalBallsBefore) {
  return {
    over: Math.floor(legalBallsBefore / 6) + 1,
    ballInOver: (legalBallsBefore % 6) + 1,
  };
}

function resolveResultText(match, innings1, innings2) {
  if (innings2.runs >= match.target) {
    const wicketsRemaining = 10 - innings2.wickets;
    return `${innings2.battingTeam} won by ${wicketsRemaining} wicket${wicketsRemaining === 1 ? '' : 's'}`;
  }
  if (innings2.runs === innings1.runs) {
    return 'Match tied';
  }
  const runMargin = innings1.runs - innings2.runs;
  return `${innings1.battingTeam} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
}

/**
 * Pure state transition: apply one delivery to a match and return the
 * persisted Ball fields plus updated Match fields.
 */
function applyDelivery(match, input = {}) {
  if (match.status === 'completed') {
    throw new Error('Cannot apply delivery to a completed match');
  }

  const inningsNumber = match.currentInnings === 2 ? 2 : 1;
  const inningsKey = inningsNumber === 2 ? 'innings2' : 'innings1';
  const battingTeam = inningsNumber === 1 ? match.teams.teamA : match.teams.teamB;
  const bowlingTeam = inningsNumber === 1 ? match.teams.teamB : match.teams.teamA;

  const current = { ...(match[inningsKey] || createInitialInningsState(battingTeam, bowlingTeam)) };

  const extraType = input.extraType || 'none';
  const runsOffBat = Number(input.runsOffBat ?? 0);
  const extraRuns = Number(input.extraRuns ?? (extraType === 'wide' || extraType === 'noball' ? 1 : 0));
  const isLegal = isLegalDelivery(extraType);
  const isWicket = Boolean(input.isWicket);
  const wicketType = isWicket ? (input.wicketType && input.wicketType !== 'none' ? input.wicketType : 'caught') : 'none';

  const { over, ballInOver } = computeDeliverySlot(current.legalBalls);
  const batsman = input.batsman || current.striker;
  const nonStriker = input.nonStriker || current.nonStriker;
  const bowler = input.bowler || current.bowler;
  const totalRuns = runsOffBat + extraRuns;

  current.runs += totalRuns;
  if (isLegal) {
    current.legalBalls += 1;
  }
  current.overs = formatOvers(current.legalBalls);
  current.runRate = calcRunRate(current.runs, current.legalBalls);

  let dismissedBatter = null;
  if (isWicket) {
    current.wickets = Math.min(10, current.wickets + 1);
    dismissedBatter = batsman;
    const squad = battingTeam.squad || [];
    if (current.wickets < 10 && current.nextBatterIndex < squad.length) {
      current.striker = squad[current.nextBatterIndex];
      current.nextBatterIndex += 1;
    } else if (current.wickets < 10) {
      current.striker = `Batter ${current.wickets + 2}`;
      current.nextBatterIndex += 1;
    }
  }

  // Rotate strike on odd runs scored off bat or byes/legbyes (not wide penalty alone).
  const runningRuns = extraType === 'bye' || extraType === 'legbye' ? extraRuns : runsOffBat;
  if (runningRuns % 2 === 1) {
    [current.striker, current.nonStriker] = [current.nonStriker, current.striker];
  }

  const overCompleted = isLegal && current.legalBalls % 6 === 0;
  if (overCompleted) {
    [current.striker, current.nonStriker] = [current.nonStriker, current.striker];
    const bowlers = bowlingTeam.bowlers || [];
    if (bowlers.length > 0) {
      current.bowlerIndex = (current.bowlerIndex + 1) % bowlers.length;
      current.bowler = bowlers[current.bowlerIndex];
    }
  }

  const scoreSnapshot = {
    runs: current.runs,
    wickets: current.wickets,
    legalBalls: current.legalBalls,
    overs: current.overs,
    runRate: current.runRate,
  };

  const maxBalls = match.oversLimit * 6;
  const chasedTarget = inningsNumber === 2 && match.target !== null && current.runs >= match.target;
  const inningsEnded = current.wickets >= 10 || current.legalBalls >= maxBalls || chasedTarget;

  let nextStatus = match.status;
  let nextInnings = inningsNumber;
  let nextTarget = match.target;
  let nextResult = match.result || '';
  let nextInnings1 = inningsNumber === 1 ? current : match.innings1;
  let nextInnings2 = inningsNumber === 2 ? current : match.innings2;
  let matchEnded = false;

  if (inningsEnded && inningsNumber === 1) {
    nextInnings = 2;
    nextTarget = current.runs + 1;
    nextInnings2 = createInitialInningsState(match.teams.teamB, match.teams.teamA);
  } else if (inningsEnded && inningsNumber === 2) {
    nextStatus = 'completed';
    matchEnded = true;
    nextResult = resolveResultText({ target: match.target }, nextInnings1, nextInnings2);
  }

  return {
    ballFields: {
      matchId: match.matchId,
      matchCycle: match.matchCycle,
      innings: inningsNumber,
      over,
      ballInOver,
      batsman,
      nonStriker,
      bowler,
      runsOffBat,
      extraRuns,
      extraType,
      totalRuns,
      isLegal,
      isWicket,
      wicketType,
      dismissedBatter,
      scoreSnapshot,
    },
    matchUpdate: {
      status: nextStatus,
      currentInnings: nextInnings,
      target: nextTarget,
      result: nextResult,
      innings1: nextInnings1,
      innings2: nextInnings2,
    },
    overCompleted,
    inningsEnded,
    completedInningsNumber: inningsEnded ? inningsNumber : null,
    matchEnded,
  };
}

const DELIVERY_WEIGHTS = [
  { weight: 30, outcome: { runsOffBat: 0, extraType: 'none', extraRuns: 0, isWicket: false } },
  { weight: 28, outcome: { runsOffBat: 1, extraType: 'none', extraRuns: 0, isWicket: false } },
  { weight: 12, outcome: { runsOffBat: 2, extraType: 'none', extraRuns: 0, isWicket: false } },
  { weight: 2, outcome: { runsOffBat: 3, extraType: 'none', extraRuns: 0, isWicket: false } },
  { weight: 12, outcome: { runsOffBat: 4, extraType: 'none', extraRuns: 0, isWicket: false } },
  { weight: 6, outcome: { runsOffBat: 6, extraType: 'none', extraRuns: 0, isWicket: false } },
  { weight: 3, outcome: { runsOffBat: 0, extraType: 'wide', extraRuns: 1, isWicket: false } },
  { weight: 2, outcome: { runsOffBat: 1, extraType: 'noball', extraRuns: 1, isWicket: false } },
  { weight: 5, outcome: { runsOffBat: 0, extraType: 'none', extraRuns: 0, isWicket: true, wicketType: 'caught' } },
];

const WICKET_TYPES = ['bowled', 'caught', 'lbw', 'run_out', 'stumped'];

function pickRandomDelivery(rng = Math.random) {
  const totalWeight = DELIVERY_WEIGHTS.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * totalWeight;
  for (const item of DELIVERY_WEIGHTS) {
    roll -= item.weight;
    if (roll <= 0) {
      if (item.outcome.isWicket) {
        const wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)];
        return { ...item.outcome, wicketType };
      }
      return { ...item.outcome };
    }
  }
  return { runsOffBat: 0, extraType: 'none', extraRuns: 0, isWicket: false };
}

module.exports = {
  formatOvers,
  calcRunRate,
  isLegalDelivery,
  createInitialInningsState,
  computeDeliverySlot,
  applyDelivery,
  pickRandomDelivery,
};
