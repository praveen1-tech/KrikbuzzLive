const {
  listMatches,
  getMatchById,
  getBallsSince,
  emitBall,
} = require('../services/match.service');

const VALID_EXTRA_TYPES = new Set(['none', 'wide', 'noball', 'bye', 'legbye']);
const VALID_WICKET_TYPES = new Set(['none', 'bowled', 'caught', 'lbw', 'run_out', 'stumped']);

function parseSinceParam(rawSince) {
  if (rawSince === undefined || rawSince === '') return 0;
  if (!/^\d+$/.test(String(rawSince))) return null;
  const parsed = Number(rawSince);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function parseDeliveryOverride(body) {
  if (!body || typeof body !== 'object' || Object.keys(body).length === 0) {
    return null;
  }

  const delivery = {};

  if (body.runsOffBat !== undefined) {
    const runs = Number(body.runsOffBat);
    if (!Number.isInteger(runs) || runs < 0 || runs > 6) {
      return { error: 'runsOffBat must be an integer between 0 and 6' };
    }
    delivery.runsOffBat = runs;
  }

  if (body.extraRuns !== undefined) {
    const extraRuns = Number(body.extraRuns);
    if (!Number.isInteger(extraRuns) || extraRuns < 0 || extraRuns > 6) {
      return { error: 'extraRuns must be an integer between 0 and 6' };
    }
    delivery.extraRuns = extraRuns;
  }

  if (body.extraType !== undefined) {
    if (!VALID_EXTRA_TYPES.has(body.extraType)) {
      return { error: 'Invalid extraType' };
    }
    delivery.extraType = body.extraType;
  }

  if (body.isWicket !== undefined) {
    delivery.isWicket = Boolean(body.isWicket);
  }

  if (body.wicketType !== undefined) {
    if (!VALID_WICKET_TYPES.has(body.wicketType)) {
      return { error: 'Invalid wicketType' };
    }
    delivery.wicketType = body.wicketType;
  }

  return { delivery };
}

async function getMatches(req, res) {
  const matches = await listMatches();
  return res.status(200).json({ matches });
}

async function getMatch(req, res) {
  const match = await getMatchById(req.params.id);
  return res.status(200).json({ match });
}

async function getMatchBalls(req, res) {
  const since = parseSinceParam(req.query.since);
  if (since === null) {
    return res.status(400).json({ error: 'since must be a non-negative integer' });
  }

  const balls = await getBallsSince(req.params.id, since);
  return res.status(200).json({ balls });
}

async function simulateBall(req, res) {
  const parsed = parseDeliveryOverride(req.body);
  if (parsed?.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { ball, match } = await emitBall(req.params.id, parsed ? parsed.delivery : null);
  return res.status(201).json({ ball, match });
}

module.exports = {
  getMatches,
  getMatch,
  getMatchBalls,
  simulateBall,
};
