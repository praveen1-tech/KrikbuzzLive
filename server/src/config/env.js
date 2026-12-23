const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Validate required environment variables before the server starts.
 */
const requiredVars = ['MONGODB_URI', 'JWT_SECRET'];
for (const key of requiredVars) {
  if (!process.env[key] || !process.env[key].trim()) {
    console.error(`Missing ${key}. Add it to server/.env`);
    process.exit(1);
  }
}

const env = {
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '2d',
};

module.exports = env