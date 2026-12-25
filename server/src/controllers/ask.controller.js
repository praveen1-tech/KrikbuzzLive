const { answerMatchQuestion } = require('../services/ai.service');

async function askMatch(req, res) {
  const answer = await answerMatchQuestion({
    matchId: req.params.id,
    question: req.body?.question,
  });
  return res.status(200).json({ answer });
}

module.exports = {
  askMatch,
};
