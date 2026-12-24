const Match = require('../models/match.model');
const Ball = require('../models/ball.model');
const Prediction = require('../models/prediction.model');
const matchEvents = require('../events/matchEvents');
const { isValidBucket, isOverLocked, scorePrediction } = require('../utils/prediction');

let listenerRegistered = false;

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function submitPrediction({ matchId, user, innings, over, bucket }) {
  const inningsNum = Number(innings);
  const overNum = Number(over);

  if (inningsNum !== 1 && inningsNum !== 2) {
    throw createHttpError(400, 'innings must be 1 or 2');
  }
  if (!Number.isInteger(overNum) || overNum < 1) {
    throw createHttpError(400, 'over must be a positive integer');
  }
  if (!isValidBucket(bucket)) {
    throw createHttpError(400, 'bucket must be 0-5, 6-10, or 11+');
  }

  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw createHttpError(404, 'Match not found');
  }
  if (overNum > match.oversLimit) {
    throw createHttpError(400, `over must be between 1 and ${match.oversLimit}`);
  }

  const overHasAnyBall = Boolean(
    await Ball.exists({
      matchId,
      matchCycle: match.matchCycle,
      innings: inningsNum,
      over: overNum,
    })
  );

  if (isOverLocked(match, inningsNum, overNum, overHasAnyBall)) {
    throw createHttpError(409, 'Predictions are locked once the over starts');
  }

  try {
    const prediction = await Prediction.create({
      matchId,
      matchCycle: match.matchCycle,
      userId: user._id,
      userName: user.name,
      innings: inningsNum,
      over: overNum,
      bucket,
    });
    return prediction;
  } catch (err) {
    if (err.code === 11000) {
      throw createHttpError(409, 'You have already submitted a prediction for this over');
    }
    throw err;
  }
}

async function getLeaderboard(matchId, explicitMatchCycle = null) {
  let matchCycle = explicitMatchCycle;
  if (!matchCycle) {
    const match = await Match.findOne({ matchId }).lean();
    if (!match) {
      throw createHttpError(404, 'Match not found');
    }
    matchCycle = match.matchCycle;
  }

  const rows = await Prediction.aggregate([
    { $match: { matchId, matchCycle } },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        points: { $sum: '$pointsAwarded' },
        predictionsCount: { $sum: 1 },
        scoredCount: {
          $sum: { $cond: [{ $eq: ['$status', 'scored'] }, 1, 0] },
        },
        exactHits: {
          $sum: { $cond: [{ $eq: ['$pointsAwarded', 10] }, 1, 0] },
        },
      },
    },
    { $sort: { points: -1, exactHits: -1, predictionsCount: 1, name: 1 } },
  ]);

  const leaderboard = rows.map((row, index) => ({
    rank: index + 1,
    userId: String(row._id),
    name: row.name,
    points: row.points,
    predictionsCount: row.predictionsCount,
    scoredCount: row.scoredCount,
    exactHits: row.exactHits,
  }));

  return { matchId, matchCycle, leaderboard };
}

async function getUserPredictions(matchId, userId) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw createHttpError(404, 'Match not found');
  }

  return Prediction.find({
    matchId,
    matchCycle: match.matchCycle,
    userId,
  })
    .sort({ innings: 1, over: 1 })
    .lean();
}

async function scoreCompletedOver({ matchId, matchCycle, innings, over }) {
  const pending = await Prediction.find({
    matchId,
    matchCycle,
    innings,
    over,
    status: 'pending',
  }).lean();

  if (pending.length === 0) {
    return { scoredCount: 0 };
  }

  const overBalls = await Ball.find({
    matchId,
    matchCycle,
    innings,
    over,
  }).lean();

  const actualRuns = overBalls.reduce((sum, ball) => sum + (ball.totalRuns || 0), 0);
  const now = new Date();

  const ops = pending.map((pred) => {
    const { pointsAwarded, actualBucket } = scorePrediction(pred.bucket, actualRuns);
    return {
      updateOne: {
        filter: { _id: pred._id, status: 'pending' },
        update: {
          $set: {
            status: 'scored',
            pointsAwarded,
            actualRuns,
            actualBucket,
            scoredAt: now,
          },
        },
      },
    };
  });

  await Prediction.bulkWrite(ops);

  const board = await getLeaderboard(matchId, matchCycle);
  matchEvents.emit('leaderboard', board);

  return { scoredCount: pending.length, actualRuns, ...board };
}

function registerPredictionScoringListener() {
  if (listenerRegistered) return;
  listenerRegistered = true;

  matchEvents.on('ball', ({ ball, meta }) => {
    if (!meta?.overCompleted && !meta?.inningsEnded) return;

    scoreCompletedOver({
      matchId: ball.matchId,
      matchCycle: ball.matchCycle,
      innings: ball.innings,
      over: ball.over,
    }).catch((err) => {
      console.error('Prediction scoring error:', err.message);
    });
  });
}

module.exports = {
  submitPrediction,
  getLeaderboard,
  getUserPredictions,
  scoreCompletedOver,
  registerPredictionScoringListener,
};
