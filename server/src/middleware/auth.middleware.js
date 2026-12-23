const User = require('../models/user.model');
const { verifyAuthToken } = require('../utils/auth');

function extractBearerToken(authHeader) {
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Verify Bearer JWT and attach the live User document to req.user.
 */
async function authenticate(req, res, next) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  let claims;
  try {
    claims = verifyAuthToken(token);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  if (!claims?.sub) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  const user = await User.findById(claims.sub);
  if (!user) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  req.user = user;
  return next();
}

/**
 * Enforce that req.user holds one of the allowed server-side roles.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    return next();
  };
}

const requireAdmin = requireRole('admin');

module.exports = {
  authenticate,
  requireRole,
  requireAdmin,
};
