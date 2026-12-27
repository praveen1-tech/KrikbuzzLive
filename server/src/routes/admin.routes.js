const express = require('express');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');
const {
  fetchOverview,
  handlePauseSimulator,
  handleResumeSimulator,
  handleCreateMatch,
} = require('../controllers/admin.controller');

const router = express.Router();

// Enforce authentication and admin role on every /api/admin endpoint.
router.use(authenticate, requireAdmin);

router.get('/', (req, res) => {
  res.json({ status: 'ok', admin: req.user.name });
});
router.get('/overview', fetchOverview);
router.post('/simulator/pause', handlePauseSimulator);
router.post('/simulator/resume', handleResumeSimulator);
router.post('/matches', handleCreateMatch);

module.exports = router;
