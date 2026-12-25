const { generateText } = require('../services/llm.service');

// Deterministic fallback rules so obvious abuse is always blocked even without an LLM key.
const ABUSIVE_PATTERNS = [
  /\b(fuck|fucking|fucked|fucker|shit|bitch|asshole|bastard|dick|cunt|motherfucker|slut|whore)\b/i,
  /\b(kill yourself|kys|go die|i will kill you|i'll kill you)\b/i,
  /\b(nigger|faggot|retard|chink|spic|kike)\b/i,
];

function checkLocalBlocklist(text) {
  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(text)) {
      return { allowed: false, reason: 'Message violates community guidelines' };
    }
  }
  return null;
}

function parseModerationJson(raw) {
  if (!raw) return null;
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    if (typeof parsed.allowed === 'boolean') {
      return {
        allowed: parsed.allowed,
        reason: typeof parsed.reason === 'string' && parsed.reason.trim()
          ? parsed.reason.trim()
          : 'Message blocked by moderation',
      };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Moderate fan chat text using deterministic safety checks plus an LLM classifier.
 * Returns { allowed: boolean, reason?: string }.
 */
async function moderateChatMessage(text, { llmGenerate = generateText } = {}) {
  const localBlock = checkLocalBlocklist(text);
  if (localBlock) {
    return localBlock;
  }

  const raw = await llmGenerate({
    systemPrompt:
      'You are a strict chat moderator for a live cricket fan room. ' +
      'Allow normal cricket banter and frustration about the game (e.g. "terrible shot", "bad umpiring"). ' +
      'Block hate speech, slurs, profanity/sexual abuse, threats of violence, or targeted personal harassment. ' +
      'Reply ONLY with JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}.',
    userPrompt: `Message: ${JSON.stringify(text)}`,
    temperature: 0,
    maxTokens: 80,
  });

  const parsed = parseModerationJson(raw);
  if (parsed) {
    return parsed;
  }

  // If no LLM is configured or response could not be parsed, local pre-check already ran.
  return { allowed: true };
}

module.exports = {
  checkLocalBlocklist,
  moderateChatMessage,
};
