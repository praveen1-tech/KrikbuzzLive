const User = require('../models/user.model');
const {
  hashPassword,
  verifyPassword,
  signAuthToken,
  formatUser,
} = require('../utils/auth');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

async function signup(req, res) {
  const name = normalizeString(req.body?.name);
  const email = normalizeString(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }
  if (!EMAIL_REGEX.test(email)) {
    return res.status(400).json({ error: 'Valid email is required' });
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    });
  }

  const existing = await User.exists({ email });
  if (existing) {
    return res.status(409).json({ error: 'Email already registered' });
  }

  const passwordHash = await hashPassword(password);

  let user;
  try {
    // Role is always forced to "fan" on public signup to prevent privilege escalation.
    user = await User.create({
      name,
      email,
      password: passwordHash,
      role: 'fan',
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Email already registered' });
    }
    throw err;
  }

  const token = signAuthToken(user);
  return res.status(201).json({ token, user: formatUser(user) });
}

async function login(req, res) {
  const email = normalizeString(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = await User.findOne({ email }).select('+password');
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const isValid = await verifyPassword(password, user.password);
  if (!isValid) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = signAuthToken(user);
  return res.status(200).json({ token, user: formatUser(user) });
}

function me(req, res) {
  return res.status(200).json({ user: formatUser(req.user) });
}

module.exports = {
  signup,
  login,
  me,
};
