require('dotenv').config();
/**
 * config .env data before the server starts
 */
if (!process.env.MONGODB_URI) {
  console.error('Missing MONGODB_URI. Add it to server/.env');
  process.exit(1);
}

const env = {
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
};

module.exports = env