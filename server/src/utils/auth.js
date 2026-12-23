const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

const SALT_ROUNDS = 10;

/**
 * Hash a plaintext password with a per-user random bcrypt salt.
 */
async function hashPassword(plainPassword) {
  return await bcrypt.hash(plainPassword, SALT_ROUNDS);
}

/**
 * Compare a plaintext password against a stored bcrypt hash.
 */
async function verifyPassword(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}

/**
 * Sign a short/medium-lived Bearer JWT containing minimal identity claims.
 */
function signAuthToken(user) {
  return jwt.sign(
    {
      sub: String(user._id || user.id),
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

/**
 * Verify a Bearer JWT signature and expiration, returning its decoded claims.
 */
function verifyAuthToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

/**
 * Project a User document into a safe public shape without password or internal fields.
 */
function formatUser(user) {
  return {
    id: String(user._id || user.id),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  signAuthToken,
  verifyAuthToken,
  formatUser,
};
