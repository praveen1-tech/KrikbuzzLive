const VALID_BUCKETS = ['0-5', '6-10', '11+'];

const BUCKET_INDEX = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

function isValidBucket(bucket) {
  return VALID_BUCKETS.includes(bucket);
}

function runsToBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Score a prediction after an over completes:
 * 10 points for exact bucket, 3 points for adjacent bucket, 0 otherwise.
 */
function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = runsToBucket(actualRuns);
  const diff = Math.abs(BUCKET_INDEX[predictedBucket] - BUCKET_INDEX[actualBucket]);

  let pointsAwarded = 0;
  if (diff === 0) pointsAwarded = 10;
  else if (diff === 1) pointsAwarded = 3;

  return { pointsAwarded, actualBucket };
}

/**
 * An over is locked once the match is completed, that innings has passed,
 * or at least one ball (legal or illegal) of that over has already been bowled.
 */
function isOverLocked(match, innings, over, overHasAnyBall = false) {
  if (match.status === 'completed') return true;
  if (innings < match.currentInnings) return true;
  if (innings > match.currentInnings) return false;

  const inningsState = innings === 2 ? match.innings2 : match.innings1;
  const legalBalls = inningsState?.legalBalls || 0;
  const overStartLegalBall = (over - 1) * 6;

  return legalBalls > overStartLegalBall || Boolean(overHasAnyBall);
}

module.exports = {
  VALID_BUCKETS,
  isValidBucket,
  runsToBucket,
  scorePrediction,
  isOverLocked,
};
