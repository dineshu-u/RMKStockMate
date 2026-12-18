const jwt = require('jsonwebtoken');

/**
 * Require a valid JWT (Authorization: Bearer <token>) on protected routes.
 * The secret comes ONLY from process.env.JWT_SECRET (BackEnd/.env) — there
 * is deliberately no hardcoded fallback secret.
 */
function requireAuth(req, res, next) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error(
      '[auth] JWT_SECRET is not set — refusing request. Set JWT_SECRET in BackEnd/.env (see .env.example).'
    );
    return res.status(500).json({ error: 'Authentication is not configured on the server.' });
  }

  const header = req.headers?.authorization || '';
  const [scheme, token] = header.split(' ');
  if (!token || /^Bearer$/i.test(scheme) === false) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    req.user = jwt.verify(token, secret);
    return next();
  } catch (_) {
    return res.status(401).json({ error: 'Authentication required' });
  }
}

module.exports = { requireAuth };
