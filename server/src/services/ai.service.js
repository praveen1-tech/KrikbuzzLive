const Match = require('../models/match.model');
const Ball = require('../models/ball.model');
const matchEvents = require('../events/matchEvents');
const { generateText } = require('./llm.service');
const { buildMatchFactSheet, buildInningsFactSheet } = require('../utils/matchStats');

let listenersRegistered = false;

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function toSingleLine(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function formatDeterministicCommentary(ball) {
  const overLabel = `${ball.over - 1}.${ball.ballInOver}`;
  const scoreLabel = `${ball.scoreSnapshot.runs}/${ball.scoreSnapshot.wickets} (${ball.scoreSnapshot.overs} ov)`;
  const prefix = `${overLabel}: ${ball.bowler} to ${ball.batsman}`;

  if (ball.isWicket) {
    return `${prefix} — WICKET (${ball.wicketType})! ${ball.dismissedBatter || ball.batsman} departs. ${scoreLabel}.`;
  }
  if (ball.extraType === 'wide') {
    return `${prefix} — Wide ball, ${ball.totalRuns} extra run${ball.totalRuns === 1 ? '' : 's'}. ${scoreLabel}.`;
  }
  if (ball.extraType === 'noball') {
    return `${prefix} — No-ball! ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} added. ${scoreLabel}.`;
  }
  if (ball.runsOffBat === 6) {
    return `${prefix} — SIX! Massive hit for 6 runs! ${scoreLabel}.`;
  }
  if (ball.runsOffBat === 4) {
    return `${prefix} — FOUR! Timed for 4 runs! ${scoreLabel}.`;
  }
  if (ball.totalRuns === 0) {
    return `${prefix} — Dot ball, no run. ${scoreLabel}.`;
  }
  return `${prefix} — ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}. ${scoreLabel}.`;
}

/**
 * Generate one single-line commentary sentence strictly from stored ball facts.
 */
async function generateBallCommentary(ball, { llmGenerate = generateText } = {}) {
  const ballFacts = {
    overBall: `${ball.over - 1}.${ball.ballInOver}`,
    innings: ball.innings,
    batsman: ball.batsman,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extraType: ball.extraType,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    score: `${ball.scoreSnapshot.runs}/${ball.scoreSnapshot.wickets}`,
    overs: ball.scoreSnapshot.overs,
  };

  const aiLine = await llmGenerate({
    systemPrompt:
      'You are a live cricket commentator. Write exactly ONE lively sentence (max 24 words) describing the delivery. ' +
      'Use ONLY facts present in the BALL_JSON. Never invent shot names, ball speed, fielders, or numbers not in BALL_JSON. ' +
      'No newlines.',
    userPrompt: `BALL_JSON: ${JSON.stringify(ballFacts)}`,
    temperature: 0.3,
    maxTokens: 70,
  });

  const clean = toSingleLine(aiLine);
  return clean || formatDeterministicCommentary(ball);
}

function buildDeterministicHighlights(summary) {
  const topScorerText =
    summary.topScorers.length > 0
      ? summary.topScorers.map((b) => `${b.name} (${b.runs} off ${b.balls} balls)`).join(' & ')
      : 'No batter scored';
  const topBowlerText =
    summary.topBowlers.length > 0
      ? summary.topBowlers.map((bw) => `${bw.name} (${bw.wickets}/${bw.runsConceded} in ${bw.overs} ov)`).join(' & ')
      : 'No wickets fell';

  const highlights = [
    `${summary.battingTeam} finished innings ${summary.innings} at ${summary.runs}/${summary.wickets} in ${summary.overs} overs (RR ${summary.runRate}).`,
    `Top batting effort: ${topScorerText}, with ${summary.fours} fours and ${summary.sixes} sixes.`,
    `Bowling & extras: ${topBowlerText}; ${summary.extras.total} extras conceded.`,
  ];

  if (summary.innings === 1 && summary.targetSet) {
    highlights[2] = `Target set: ${summary.targetSet} runs; leading bowling: ${topBowlerText}.`;
  } else if (summary.result) {
    highlights[2] = `Result: ${summary.result}; leading bowling: ${topBowlerText}.`;
  }

  return highlights;
}

async function generateInningsSummary(match, balls, inningsNumber, { llmGenerate = generateText } = {}) {
  const summary = buildInningsFactSheet(match, balls, inningsNumber);
  const raw = await llmGenerate({
    systemPrompt:
      'Summarize the completed cricket innings into strictly 3 concise bullet highlights based ONLY on INNINGS_JSON. ' +
      'Never invent numbers or facts not in INNINGS_JSON. Return JSON: {"highlights": ["...", "...", "..."]}.',
    userPrompt: `INNINGS_JSON: ${JSON.stringify(summary)}`,
    temperature: 0.2,
    maxTokens: 180,
  });

  if (raw) {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        if (Array.isArray(parsed.highlights) && parsed.highlights.length === 3) {
          return parsed.highlights.map(toSingleLine).filter(Boolean);
        }
      } catch {
        // Fall through to deterministic grounded highlights.
      }
    }
  }

  return buildDeterministicHighlights(summary);
}

const UNANSWERABLE_PATTERNS = [
  { regex: /\b(speed|km\/h|kmph|mph|pace|velocity)\b/i, topic: 'delivery speeds' },
  { regex: /\b(weather|rain|temperature|humidity|forecast|wind)\b/i, topic: 'weather conditions' },
  { regex: /\b(pitch|soil|grass|dew)\b/i, topic: 'pitch conditions' },
  { regex: /\b(toss|coin)\b/i, topic: 'toss details' },
  { regex: /\b(venue|stadium|city|ground|crowd|attendance)\b/i, topic: 'venue or crowd details' },
  { regex: /\b(umpire|referee|drs|hawk-eye|snicko)\b/i, topic: 'umpire or DRS details' },
  { regex: /\b(career|odi|test match|ipl|ranking|age|birth|salary)\b/i, topic: 'player career or biographical data' },
  { regex: /\b(who will win|predict|prediction|odds|chances)\b/i, topic: 'future match outcomes' },
];

function checkOutOfScopeQuestion(question) {
  for (const rule of UNANSWERABLE_PATTERNS) {
    if (rule.regex.test(question)) {
      return `I cannot answer that from the stored match data because ${rule.topic} are not recorded in the ball-by-ball feed.`;
    }
  }
  return null;
}

function answerFromFactSheet(question, factSheet) {
  const q = question.toLowerCase();

  if (factSheet.totalBallsRecorded === 0) {
    if (/\b(score|top|scorer|bowler|wicket|run|best|highest|last|extra)\b/i.test(q)) {
      return `No deliveries have been bowled yet in ${factSheet.title}, so player and score stats are not available yet.`;
    }
  }

  const activeInn = factSheet.currentInnings === 2 ? factSheet.innings2 : factSheet.innings1;

  if (/\b(top scorer|highest scorer|most runs|leading run|best batter|best batsman|who scored the most)\b/i.test(q)) {
    if (factSheet.topScorers.length === 0) {
      return 'No runs have been recorded by any batter yet in the stored match data.';
    }
    const text = factSheet.topScorers
      .map((b) => `${b.name} with ${b.runs} run${b.runs === 1 ? '' : 's'} off ${b.balls} ball${b.balls === 1 ? '' : 's'} (${b.fours}x4, ${b.sixes}x6)`)
      .join(' and ');
    return `Top scorer: ${text}.`;
  }

  if (/\b(top bowler|most wickets|leading wicket|best bowler|highest wicket)\b/i.test(q)) {
    if (factSheet.topBowlers.length === 0) {
      return 'No bowler wickets have fallen yet in the stored match data.';
    }
    const text = factSheet.topBowlers
      .map((bw) => `${bw.name} with ${bw.wickets} wicket${bw.wickets === 1 ? '' : 's'} for ${bw.runsConceded} runs in ${bw.overs} overs`)
      .join(' and ');
    return `Leading wicket-taker: ${text}.`;
  }

  if (/\b(who is batting|current batter|striker|non-striker|crease)\b/i.test(q)) {
    if (factSheet.status === 'completed') {
      return `The match is completed (${factSheet.result}).`;
    }
    return `Currently batting for ${activeInn.battingTeam}: ${activeInn.striker} (striker) and ${activeInn.nonStriker} (non-striker).`;
  }

  if (/\b(who is bowling|current bowler)\b/i.test(q)) {
    if (factSheet.status === 'completed') {
      return `The match is completed (${factSheet.result}).`;
    }
    return `Current bowler for ${activeInn.bowlingTeam}: ${activeInn.bowler}.`;
  }

  if (/\b(score|scorecard|run rate|overs|target|result|status|how many runs|how many wickets)\b/i.test(q)) {
    const parts = [
      `Innings 1 (${factSheet.innings1.battingTeam}): ${factSheet.innings1.runs}/${factSheet.innings1.wickets} in ${factSheet.innings1.overs} overs (RR ${factSheet.innings1.runRate}).`,
    ];
    if (factSheet.currentInnings === 2 || factSheet.innings2.runs > 0 || factSheet.status === 'completed') {
      parts.push(
        `Innings 2 (${factSheet.innings2.battingTeam}): ${factSheet.innings2.runs}/${factSheet.innings2.wickets} in ${factSheet.innings2.overs} overs (RR ${factSheet.innings2.runRate})${factSheet.target ? `, target ${factSheet.target}` : ''}.`
      );
    }
    if (factSheet.result) {
      parts.push(`Result: ${factSheet.result}.`);
    }
    return parts.join(' ');
  }

  if (/\b(extra|extras|wide|wides|no-?ball|bye|legbye)\b/i.test(q)) {
    const ex = activeInn.extras;
    return `Extras in innings ${factSheet.currentInnings} (${activeInn.battingTeam}): ${ex.total} total (wides ${ex.wide}, no-balls ${ex.noball}, byes ${ex.bye}, leg-byes ${ex.legbye}).`;
  }

  if (/\b(last ball|previous ball|latest ball|recent)\b/i.test(q)) {
    const last = factSheet.recentBalls[factSheet.recentBalls.length - 1];
    if (!last) return 'No deliveries have been recorded yet in the stored match data.';
    return `Last ball (${last.overBall}, innings ${last.innings}): ${last.bowler} to ${last.batsman}, ${last.totalRuns} run${last.totalRuns === 1 ? '' : 's'}${last.isWicket ? `, WICKET (${last.wicketType})` : ''}.`;
  }

  // Check if the question names any player present in the stored match data.
  const allBatters = [...factSheet.innings1.batters, ...factSheet.innings2.batters];
  const allBowlers = [...factSheet.innings1.bowlers, ...factSheet.innings2.bowlers];
  const matchedBatter = allBatters.find((b) => q.includes(b.name.toLowerCase()));
  const matchedBowler = allBowlers.find((bw) => q.includes(bw.name.toLowerCase()));

  if (matchedBatter || matchedBowler) {
    const lines = [];
    if (matchedBatter) {
      lines.push(
        `${matchedBatter.name} (batting): ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours}x4, ${matchedBatter.sixes}x6, SR ${matchedBatter.strikeRate}, ${matchedBatter.out ? matchedBatter.dismissal : 'not out'}).`
      );
    }
    if (matchedBowler) {
      lines.push(
        `${matchedBowler.name} (bowling): ${matchedBowler.wickets} wickets for ${matchedBowler.runsConceded} runs in ${matchedBowler.overs} overs (Econ ${matchedBowler.economy}).`
      );
    }
    return lines.join(' ');
  }

  return 'I cannot answer that from the stored match data. Try asking about the score, top scorer, leading bowler, current batters/bowler, extras, or a player in this match.';
}

async function answerMatchQuestion({ matchId, question, llmGenerate = generateText }) {
  const cleanQuestion = typeof question === 'string' ? question.trim() : '';
  if (!cleanQuestion) {
    throw createHttpError(400, 'question is required');
  }
  if (cleanQuestion.length > 300) {
    throw createHttpError(400, 'question must be 300 characters or fewer');
  }

  const outOfScope = checkOutOfScopeQuestion(cleanQuestion);
  if (outOfScope) {
    return outOfScope;
  }

  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw createHttpError(404, 'Match not found');
  }

  const balls = await Ball.find({ matchId, matchCycle: match.matchCycle })
    .sort({ seq: 1 })
    .lean();

  const factSheet = buildMatchFactSheet(match, balls);

  const aiAnswer = await llmGenerate({
    systemPrompt:
      'You are Krikbuzz Live match assistant. Answer the user question using ONLY the provided MATCH_DATA JSON. ' +
      'NEVER invent, guess, or extrapolate any number, stat, speed, weather, toss, or external fact not explicitly in MATCH_DATA. ' +
      'If MATCH_DATA does not contain the answer, refuse clearly by saying the stored match data does not have that information. ' +
      'Keep answers concise (1-3 sentences).',
    userPrompt: `MATCH_DATA: ${JSON.stringify(factSheet)}\n\nQuestion: ${cleanQuestion}`,
    temperature: 0,
    maxTokens: 160,
  });

  if (aiAnswer && aiAnswer.trim()) {
    return aiAnswer.trim();
  }

  return answerFromFactSheet(cleanQuestion, factSheet);
}

function registerAiListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  matchEvents.on('ball', ({ match, ball, meta }) => {
    // Non-blocking commentary enrichment: live feed never waits for LLM.
    generateBallCommentary(ball)
      .then(async (commentary) => {
        await Ball.updateOne(
          { matchId: ball.matchId, seq: ball.seq },
          { $set: { commentary } }
        );
        matchEvents.emit('commentary', {
          matchId: ball.matchId,
          seq: ball.seq,
          commentary,
        });
      })
      .catch((err) => {
        console.error('Ball commentary error:', err.message);
      });

    if (meta?.inningsEnded && meta?.completedInningsNumber) {
      Ball.find({
        matchId: ball.matchId,
        matchCycle: ball.matchCycle,
        innings: meta.completedInningsNumber,
      })
        .sort({ seq: 1 })
        .lean()
        .then((inningsBalls) =>
          generateInningsSummary(match, inningsBalls, meta.completedInningsNumber)
        )
        .then((highlights) => {
          matchEvents.emit('innings_summary', {
            matchId: ball.matchId,
            matchCycle: ball.matchCycle,
            innings: meta.completedInningsNumber,
            highlights,
          });
        })
        .catch((err) => {
          console.error('Innings summary error:', err.message);
        });
    }
  });
}

module.exports = {
  formatDeterministicCommentary,
  generateBallCommentary,
  generateInningsSummary,
  answerMatchQuestion,
  registerAiListeners,
};
