const User = require('../models/user.model');
const Match = require('../models/match.model');
const Prediction = require('../models/prediction.model');
const ChatMessage = require('../models/chatMessage.model');
const { getConnectedClientsCount } = require('../ws/runtime');
const {
  getSimulatorStatus,
  pauseDemoSimulator,
  resumeDemoSimulator,
} = require('./simulator');
const { createMatch } = require('./match.service');

async function getOverview() {
  const [usersCount, liveMatchesCount, predictionsCount, chatMessagesCount] = await Promise.all([
    User.countDocuments({}),
    Match.countDocuments({ status: 'live' }),
    Prediction.countDocuments({}),
    ChatMessage.countDocuments({}),
  ]);

  const sim = getSimulatorStatus();

  return {
    usersCount,
    liveMatchesCount,
    wsClientsCount: getConnectedClientsCount(),
    predictionsCount,
    chatMessagesCount,
    simulatorRunning: sim.running,
  };
}

function pauseSimulator() {
  return pauseDemoSimulator();
}

async function resumeSimulator() {
  return resumeDemoSimulator();
}

async function createAdminMatch(payload) {
  return createMatch(payload || {});
}

module.exports = {
  getOverview,
  pauseSimulator,
  resumeSimulator,
  createAdminMatch,
};
