const Match = require('../models/match.model');
const Ball = require('../models/ball.model');
const matchEvents = require('../events/matchEvents');
const {
  createInitialInningsState,
  applyDelivery,
  pickRandomDelivery,
} = require('../utils/cricket');

const DEMO_MATCH_ID = 'demo';

const DEMO_TEAM_A = {
  name: 'India',
  shortName: 'IND',
  squad: [
    'Rohit Sharma',
    'Yashasvi Jaiswal',
    'Virat Kohli',
    'Suryakumar Yadav',
    'Rishabh Pant',
    'Hardik Pandya',
    'Ravindra Jadeja',
    'Axar Patel',
    'Kuldeep Yadav',
    'Jasprit Bumrah',
    'Arshdeep Singh',
  ],
  bowlers: ['Jasprit Bumrah', 'Arshdeep Singh', 'Hardik Pandya', 'Kuldeep Yadav', 'Ravindra Jadeja'],
};

const DEMO_TEAM_B = {
  name: 'Australia',
  shortName: 'AUS',
  squad: [
    'Travis Head',
    'Mitchell Marsh',
    'Steve Smith',
    'Glenn Maxwell',
    'Marcus Stoinis',
    'Tim David',
    'Josh Inglis',
    'Pat Cummins',
    'Mitchell Starc',
    'Adam Zampa',
    'Josh Hazlewood',
  ],
  bowlers: ['Mitchell Starc', 'Josh Hazlewood', 'Pat Cummins', 'Adam Zampa', 'Glenn Maxwell'],
};

// Serialize writes per matchId so concurrent simulator ticks and admin
// /simulate calls never collide on seq or overwrite innings state.
const matchLocks = new Map();

function withMatchLock(matchId, task) {
  const prev = matchLocks.get(matchId) || Promise.resolve();
  const next = prev.then(task, task);
  const tail = next.catch(() => {}).finally(() => {
    if (matchLocks.get(matchId) === tail) {
      matchLocks.delete(matchId);
    }
  });
  matchLocks.set(matchId, tail);
  return next;
}

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function buildInitialDemoFields() {
  return {
    matchId: DEMO_MATCH_ID,
    title: 'India vs Australia — Live Demo',
    teams: {
      teamA: DEMO_TEAM_A,
      teamB: DEMO_TEAM_B,
    },
    oversLimit: 5,
    status: 'live',
    matchCycle: 1,
    currentInnings: 1,
    lastSeq: 0,
    target: null,
    result: '',
    scheduledAt: new Date(),
    innings1: createInitialInningsState(DEMO_TEAM_A, DEMO_TEAM_B),
    innings2: {},
  };
}

async function ensureDemoMatch() {
  const existing = await Match.findOne({ matchId: DEMO_MATCH_ID });
  if (existing) return existing;

  try {
    return await Match.create(buildInitialDemoFields());
  } catch (err) {
    if (err.code === 11000) {
      return Match.findOne({ matchId: DEMO_MATCH_ID });
    }
    throw err;
  }
}

async function resetDemoMatch(match) {
  return Match.findOneAndUpdate(
    { matchId: match.matchId },
    {
      $set: {
        status: 'live',
        matchCycle: (match.matchCycle || 1) + 1,
        currentInnings: 1,
        target: null,
        result: '',
        innings1: createInitialInningsState(match.teams.teamA, match.teams.teamB),
        innings2: {},
      },
    },
    { returnDocument: 'after' }
  );
}

/**
 * Persist one delivery with the next monotonic seq, update match scoreboard,
 * and emit an internal ball event for WS fan-out and async enrichment.
 */
async function emitBall(matchId, deliveryInput = null, { autoResetDemo = true } = {}) {
  return withMatchLock(matchId, async () => {
    let match = await Match.findOne({ matchId });
    if (!match) {
      throw createHttpError(404, 'Match not found');
    }

    if (match.status === 'completed') {
      if (matchId === DEMO_MATCH_ID && autoResetDemo) {
        match = await resetDemoMatch(match);
      } else {
        throw createHttpError(400, 'Match is already completed');
      }
    }

    const delivery = deliveryInput && Object.keys(deliveryInput).length > 0
      ? deliveryInput
      : pickRandomDelivery();

    const transition = applyDelivery(match.toObject ? match.toObject() : match, delivery);
    const nextSeq = (match.lastSeq || 0) + 1;

    const savedBall = await Ball.create({
      ...transition.ballFields,
      seq: nextSeq,
    });

    const updatedMatch = await Match.findOneAndUpdate(
      { matchId },
      {
        $set: {
          ...transition.matchUpdate,
          lastSeq: nextSeq,
        },
      },
      { returnDocument: 'after' }
    );

    const payload = {
      match: updatedMatch,
      ball: savedBall,
      meta: {
        overCompleted: transition.overCompleted,
        inningsEnded: transition.inningsEnded,
        completedInningsNumber: transition.completedInningsNumber,
        matchEnded: transition.matchEnded,
      },
    };

    matchEvents.emit('ball', payload);
    return payload;
  });
}

async function listMatches() {
  return Match.find({}).sort({ matchId: 1 }).lean();
}

async function getMatchById(matchId) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw createHttpError(404, 'Match not found');
  }
  return match;
}

async function getBallsSince(matchId, sinceSeq = 0) {
  const exists = await Match.exists({ matchId });
  if (!exists) {
    throw createHttpError(404, 'Match not found');
  }
  return Ball.find({ matchId, seq: { $gt: sinceSeq } })
    .sort({ seq: 1 })
    .lean();
}

const MATCH_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,39}$/;

function normalizePlayerList(input, fallbackPrefix, count) {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : [];
  const cleaned = rawList.map((s) => String(s).trim()).filter(Boolean);
  if (cleaned.length >= 2) return cleaned;
  return Array.from({ length: count }, (_, i) => `${fallbackPrefix} ${i + 1}`);
}

function normalizeTeamInput(team, label) {
  const name = typeof team?.name === 'string' ? team.name.trim() : '';
  const shortName = typeof team?.shortName === 'string' ? team.shortName.trim().toUpperCase() : '';
  if (!name || !shortName) {
    throw createHttpError(400, `${label} name and shortName are required`);
  }
  const squad = normalizePlayerList(team.squad, `${shortName} Batter`, 11);
  const bowlers = normalizePlayerList(team.bowlers, `${shortName} Bowler`, 5);
  return { name, shortName, squad, bowlers };
}

async function createMatch({ matchId, title, teamA, teamB, oversLimit = 5, scheduledAt }) {
  const cleanId = typeof matchId === 'string' ? matchId.trim().toLowerCase() : '';
  if (!MATCH_ID_REGEX.test(cleanId)) {
    throw createHttpError(
      400,
      'matchId must be 2-40 lowercase letters, numbers, hyphens, or underscores'
    );
  }

  const overs = Number(oversLimit);
  if (!Number.isInteger(overs) || overs < 1 || overs > 50) {
    throw createHttpError(400, 'oversLimit must be an integer between 1 and 50');
  }

  let matchDate = new Date();
  if (scheduledAt !== undefined && scheduledAt !== null && String(scheduledAt).trim() !== '') {
    const parsedDate = new Date(scheduledAt);
    if (Number.isNaN(parsedDate.getTime())) {
      throw createHttpError(400, 'scheduledAt must be a valid date and time');
    }
    matchDate = parsedDate;
  }

  const normTeamA = normalizeTeamInput(teamA, 'teamA');
  const normTeamB = normalizeTeamInput(teamB, 'teamB');
  const cleanTitle =
    typeof title === 'string' && title.trim()
      ? title.trim()
      : `${normTeamA.name} vs ${normTeamB.name}`;

  const existing = await Match.exists({ matchId: cleanId });
  if (existing) {
    throw createHttpError(409, 'Match ID already exists');
  }

  try {
    return await Match.create({
      matchId: cleanId,
      title: cleanTitle,
      teams: { teamA: normTeamA, teamB: normTeamB },
      oversLimit: overs,
      status: 'live',
      matchCycle: 1,
      currentInnings: 1,
      lastSeq: 0,
      target: null,
      result: '',
      scheduledAt: matchDate,
      innings1: createInitialInningsState(normTeamA, normTeamB),
      innings2: {},
    });
  } catch (err) {
    if (err.code === 11000) {
      throw createHttpError(409, 'Match ID already exists');
    }
    throw err;
  }
}

module.exports = {
  DEMO_MATCH_ID,
  ensureDemoMatch,
  resetDemoMatch,
  createMatch,
  emitBall,
  listMatches,
  getMatchById,
  getBallsSince,
};
