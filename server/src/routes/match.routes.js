const express = require('express');
const {
  getMatches,
  getMatch,
  getMatchBalls,
  simulateBall,
} = require('../controllers/match.controller');

const {
  createPrediction,
  listMyPredictions,
  fetchLeaderboard,
} = require('../controllers/prediction.controller');

const {
  postChatMessage,
  listChatMessages,
} = require('../controllers/chat.controller');

const { askMatch } = require('../controllers/ask.controller');

const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

const router = express.Router();

router.get('/', getMatches);
router.get('/:id', getMatch);
router.get('/:id/balls', getMatchBalls);
router.post('/:id/simulate', authenticate, requireAdmin, simulateBall);
router.get('/:id/predictions', authenticate, listMyPredictions);
router.post('/:id/predictions', authenticate, createPrediction);
router.get('/:id/leaderboard', fetchLeaderboard);
router.get('/:id/chat', listChatMessages);
router.post('/:id/chat', authenticate, postChatMessage);
router.post('/:id/ask', askMatch);

module.exports = router;
