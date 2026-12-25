const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  formatOvers,
  calcRunRate,
  createInitialInningsState,
  applyDelivery,
} = require('../src/utils/cricket');
const {
  runsToBucket,
  scorePrediction,
  isOverLocked,
} = require('../src/utils/prediction');
const { SlidingWindowRateLimiter } = require('../src/utils/rateLimiter');
const { moderateChatMessage } = require('../src/utils/moderation');
const { buildMatchFactSheet } = require('../src/utils/matchStats');
const { generateBallCommentary } = require('../src/services/ai.service');

describe('Cricket scoring utilities', () => {
  it('formats overs and run rate strictly from legal balls', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(14), '2.2');
    assert.equal(calcRunRate(0, 0), 0);
    assert.equal(calcRunRate(18, 12), 9);
  });

  it('tracks wides, legal balls, wickets, innings switch, and chase completion', () => {
    const teamA = { name: 'India', shortName: 'IND', squad: ['Rohit', 'Jaiswal', 'Kohli'], bowlers: ['Bumrah'] };
    const teamB = { name: 'Australia', shortName: 'AUS', squad: ['Head', 'Marsh'], bowlers: ['Starc'] };
    const match = {
      matchId: 'demo',
      oversLimit: 1,
      status: 'live',
      matchCycle: 1,
      currentInnings: 1,
      target: null,
      result: '',
      teams: { teamA, teamB },
      innings1: createInitialInningsState(teamA, teamB),
      innings2: {},
    };

    const wide = applyDelivery(match, { extraType: 'wide', extraRuns: 1 });
    assert.equal(wide.ballFields.isLegal, false);
    assert.equal(wide.ballFields.scoreSnapshot.overs, '0.0');
    assert.equal(wide.ballFields.scoreSnapshot.runs, 1);
    Object.assign(match, wide.matchUpdate);

    const wicket = applyDelivery(match, { isWicket: true, wicketType: 'bowled' });
    assert.equal(wicket.ballFields.dismissedBatter, 'Rohit');
    assert.equal(wicket.matchUpdate.innings1.striker, 'Kohli');
    Object.assign(match, wicket.matchUpdate);

    let last;
    for (let i = 0; i < 5; i += 1) {
      last = applyDelivery(match, { runsOffBat: 2 });
      Object.assign(match, last.matchUpdate);
    }
    assert.equal(last.inningsEnded, true);
    assert.equal(match.currentInnings, 2);
    assert.equal(match.target, 12);

    const six1 = applyDelivery(match, { runsOffBat: 6 });
    Object.assign(match, six1.matchUpdate);
    const six2 = applyDelivery(match, { runsOffBat: 6 });
    Object.assign(match, six2.matchUpdate);

    assert.equal(six2.matchEnded, true);
    assert.equal(match.status, 'completed');
    assert.match(match.result, /AUS won by 10 wickets/);
  });
});

describe('Prediction scoring and locking', () => {
  it('maps runs to buckets and awards 10 / 3 / 0 points', () => {
    assert.equal(runsToBucket(5), '0-5');
    assert.equal(runsToBucket(6), '6-10');
    assert.equal(runsToBucket(11), '11+');
    assert.equal(scorePrediction('6-10', 9).pointsAwarded, 10);
    assert.equal(scorePrediction('0-5', 9).pointsAwarded, 3);
    assert.equal(scorePrediction('0-5', 14).pointsAwarded, 0);
  });

  it('locks over as soon as any ball (including wide) is bowled', () => {
    const match = { status: 'live', currentInnings: 1, innings1: { legalBalls: 6 }, innings2: {} };
    assert.equal(isOverLocked(match, 1, 1, true), true);
    assert.equal(isOverLocked(match, 1, 2, false), false);
    assert.equal(isOverLocked(match, 1, 2, true), true);
    assert.equal(isOverLocked(match, 2, 1, false), false);
  });
});

describe('Rate limiter, moderation, and AI helpers', () => {
  it('enforces 5 messages per 10s sliding window', () => {
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 10000 });
    for (let i = 0; i < 5; i += 1) {
      assert.equal(limiter.consume('u1', 1000 + i * 100).allowed, true);
    }
    assert.equal(limiter.consume('u1', 2000).allowed, false);
    assert.equal(limiter.consume('u1', 11001).allowed, true);
  });

  it('blocks abuse in moderation and collapses commentary to one line', async () => {
    const localBlocked = await moderateChatMessage('you fucking idiot', { llmGenerate: async () => null });
    assert.equal(localBlocked.allowed, false);

    const llmBlocked = await moderateChatMessage('targeted harassment', {
      llmGenerate: async () => JSON.stringify({ allowed: false, reason: 'Harassment' }),
    });
    assert.equal(llmBlocked.allowed, false);

    const line = await generateBallCommentary(
      {
        over: 1,
        ballInOver: 1,
        innings: 1,
        batsman: 'Rohit',
        bowler: 'Starc',
        runsOffBat: 4,
        extraType: 'none',
        extraRuns: 0,
        totalRuns: 4,
        isWicket: false,
        wicketType: 'none',
        dismissedBatter: null,
        scoreSnapshot: { runs: 4, wickets: 0, overs: '0.1' },
      },
      { llmGenerate: async () => 'Cracking drive!\nFour runs!' }
    );
    assert.equal(line.includes('\n'), false);
  });

  it('computes exact match stats from stored balls', () => {
    const match = {
      matchId: 'demo',
      title: 'IND vs AUS',
      matchCycle: 1,
      status: 'live',
      oversLimit: 5,
      currentInnings: 1,
      target: null,
      teams: {
        teamA: { name: 'India', shortName: 'IND' },
        teamB: { name: 'Australia', shortName: 'AUS' },
      },
      innings1: { battingTeam: 'IND', bowlingTeam: 'AUS', runs: 10, wickets: 1, overs: '0.3', runRate: 20 },
      innings2: {},
    };
    const balls = [
      { seq: 1, innings: 1, over: 1, ballInOver: 1, batsman: 'Rohit', nonStriker: 'Jaiswal', bowler: 'Starc', runsOffBat: 4, extraRuns: 0, extraType: 'none', totalRuns: 4, isLegal: true, isWicket: false, wicketType: 'none' },
      { seq: 2, innings: 1, over: 1, ballInOver: 2, batsman: 'Rohit', nonStriker: 'Jaiswal', bowler: 'Starc', runsOffBat: 6, extraRuns: 0, extraType: 'none', totalRuns: 6, isLegal: true, isWicket: false, wicketType: 'none' },
      { seq: 3, innings: 1, over: 1, ballInOver: 3, batsman: 'Rohit', nonStriker: 'Jaiswal', bowler: 'Starc', runsOffBat: 0, extraRuns: 0, extraType: 'none', totalRuns: 0, isLegal: true, isWicket: true, wicketType: 'bowled', dismissedBatter: 'Rohit' },
    ];
    const sheet = buildMatchFactSheet(match, balls);
    assert.equal(sheet.topScorers[0].name, 'Rohit');
    assert.equal(sheet.topScorers[0].runs, 10);
    assert.equal(sheet.topBowlers[0].name, 'Starc');
    assert.equal(sheet.topBowlers[0].wickets, 1);
  });
});
