const {
  getOverview,
  pauseSimulator,
  resumeSimulator,
  createAdminMatch,
} = require('../services/admin.service');

async function fetchOverview(req, res) {
  const overview = await getOverview();
  return res.status(200).json(overview);
}

function handlePauseSimulator(req, res) {
  const status = pauseSimulator();
  return res.status(200).json(status);
}

async function handleResumeSimulator(req, res) {
  const status = await resumeSimulator();
  return res.status(200).json(status);
}

async function handleCreateMatch(req, res) {
  const match = await createAdminMatch(req.body);
  return res.status(201).json({ match });
}

module.exports = {
  fetchOverview,
  handlePauseSimulator,
  handleResumeSimulator,
  handleCreateMatch,
};
