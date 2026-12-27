const http = require('node:http');
const env = require('./src/config/env');
const connectToDB = require('./src/config/db');
const app = require('./src/app');
const { ensureDemoMatch } = require('./src/services/match.service');
const { startDemoSimulator, stopDemoSimulator } = require('./src/services/simulator');
const { registerPredictionScoringListener } = require('./src/services/prediction.service');
const { registerAiListeners } = require('./src/services/ai.service');
const { createWebSocketHub } = require('./src/ws/hub');
const { setActiveHub } = require('./src/ws/runtime');

const server = http.createServer(app);
let wsHub = null;

async function startServer() {
  await connectToDB(env.mongoUri);
  await ensureDemoMatch();
  registerPredictionScoringListener();
  registerAiListeners();
  wsHub = createWebSocketHub(server);
  setActiveHub(wsHub);
  await startDemoSimulator();

  server.listen(env.port, () => {
    console.log(`Server running on port ${env.port}`);
  });
}

async function shutdown(signal) {
  console.log(`Received ${signal}, shutting down...`);
  stopDemoSimulator();
  if (wsHub) {
    setActiveHub(null);
    await wsHub.close();
  }
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();