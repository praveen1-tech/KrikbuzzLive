const Match = require('../models/match.model');
const ChatMessage = require('../models/chatMessage.model');
const matchEvents = require('../events/matchEvents');
const { SlidingWindowRateLimiter } = require('../utils/rateLimiter');
const { moderateChatMessage } = require('../utils/moderation');

const MAX_MESSAGE_LENGTH = 500;
const chatRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: 5,
  windowMs: 10000,
});

function createHttpError(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

function formatChatMessage(doc) {
  return {
    id: String(doc._id),
    matchId: doc.matchId,
    matchCycle: doc.matchCycle,
    userName: doc.userName,
    text: doc.text,
    createdAt: doc.createdAt || new Date(),
  };
}

async function sendChatMessage({ matchId, user, text }) {
  const cleanText = typeof text === 'string' ? text.trim() : '';
  if (!cleanText) {
    throw createHttpError(400, 'Message text is required');
  }
  if (cleanText.length > MAX_MESSAGE_LENGTH) {
    throw createHttpError(400, `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer`);
  }

  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw createHttpError(404, 'Match not found');
  }

  // Enforce rate limit before AI moderation so spam floods don't burn LLM quota.
  const rate = chatRateLimiter.consume(String(user._id));
  if (!rate.allowed) {
    throw createHttpError(
      429,
      'Rate limit exceeded: max 5 messages per 10 seconds',
      { retryAfterSec: Math.ceil(rate.retryAfterMs / 1000) }
    );
  }

  const moderation = await moderateChatMessage(cleanText);
  if (!moderation.allowed) {
    throw createHttpError(422, moderation.reason || 'Message blocked by moderation');
  }

  const saved = await ChatMessage.create({
    matchId,
    matchCycle: match.matchCycle,
    userId: user._id,
    userName: user.name,
    text: cleanText,
  });

  const message = formatChatMessage(saved);
  matchEvents.emit('chat', { matchId, message });

  return message;
}

async function getRecentChat(matchId, limit = 50) {
  const exists = await Match.exists({ matchId });
  if (!exists) {
    throw createHttpError(404, 'Match not found');
  }

  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const docs = await ChatMessage.find({ matchId })
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean();

  return docs.reverse().map(formatChatMessage);
}

module.exports = {
  chatRateLimiter,
  sendChatMessage,
  getRecentChat,
};
