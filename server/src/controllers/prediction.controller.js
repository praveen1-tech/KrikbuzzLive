const {
  submitPrediction,
  getLeaderboard,
  getUserPredictions,
} = require('../services/prediction.service');

async function createPrediction(req, res) {
  const { innings, over, bucket } = req.body || {};
  const prediction = await submitPrediction({
    matchId: req.params.id,
    user: req.user,
    innings,
    over,
    bucket,
  });
  return res.status(201).json({ prediction });
}

async function listMyPredictions(req, res) {
  const predictions = await getUserPredictions(req.params.id, req.user._id);
  return res.status(200).json({ predictions });
}

async function fetchLeaderboard(req, res) {
  const result = await getLeaderboard(req.params.id);
  return res.status(200).json(result);
}

module.exports = {
  createPrediction,
  listMyPredictions,
  fetchLeaderboard,
};
