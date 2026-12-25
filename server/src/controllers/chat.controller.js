const { sendChatMessage, getRecentChat } = require('../services/chat.service');

async function postChatMessage(req, res) {
  try {
    const message = await sendChatMessage({
      matchId: req.params.id,
      user: req.user,
      text: req.body?.text,
    });
    return res.status(201).json({ message });
  } catch (err) {
    if (err.status === 429 && err.retryAfterSec) {
      res.set('Retry-After', String(err.retryAfterSec));
    }
    throw err;
  }
}

async function listChatMessages(req, res) {
  const messages = await getRecentChat(req.params.id, req.query.limit);
  return res.status(200).json({ messages });
}

module.exports = {
  postChatMessage,
  listChatMessages,
};
