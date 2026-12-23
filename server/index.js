const http = require('node:http');
const env = require('./src/config/env');
const connectToDB = require('./src/config/db');
const app = require('./src/app');
const { ensureDemoMatch } = require('./src/services/match.service');
const { startDemoSimulator, stopDemoSimulator } = require('./src/services/simulator');

const server = http.createServer(app);
async function startServer() {
  await connectToDB(env.mongoUri);
  await ensureDemoMatch();
  await startDemoSimulator();

  server.listen(env.port, () => {
    console.log(`Server running on port ${env.port}`);
  });
}

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down...`);
  stopDemoSimulator();
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();