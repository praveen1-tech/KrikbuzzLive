const express = require('express');
const {
  getMatches,
  getMatch,
  getMatchBalls,
  simulateBall,
} = require('../controllers/match.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

const router = express.Router();

router.get('/', getMatches);
router.get('/:id', getMatch);
router.get('/:id/balls', getMatchBalls);
router.post('/:id/simulate', authenticate, requireAdmin, simulateBall);

module.exports = router;
