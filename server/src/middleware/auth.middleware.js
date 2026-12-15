import { sqlite } from '../db/database.js';
import { verifyToken } from '../utils/auth.js';

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  let token = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7);
  } else if (req.query.token) {
    token = String(req.query.token);
  }

  const decoded = verifyToken(token);
  if (!decoded || !decoded.userId) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const user = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(decoded.userId);
  if (!user) {
    return res.status(401).json({ error: 'Account no longer exists.' });
  }
  req.user = user;
  next();
}
