import { db } from '../db/database.js';
import { verifyToken } from '../utils/auth.js';

export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export async function requireAuth(req, res, next) {
  try {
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

    const user = await db.get('SELECT * FROM users WHERE id = ?', decoded.userId);
    if (!user) {
      return res.status(401).json({ error: 'Account no longer exists.' });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
