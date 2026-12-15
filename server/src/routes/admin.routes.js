import { Router } from 'express';
import { sqlite } from '../db/database.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { formatLawyerProfile } from '../utils/permissions.js';
import { createNotification } from '../services/notifications.js';

const router = Router();

router.get('/verifications', requireAuth, (req, res) => {
  if (req.user.role !== 'admin') return res.json({ verifications: [] });
  const rows = sqlite.prepare('SELECT * FROM verifications ORDER BY submitted_at DESC').all();
  res.json({ verifications: rows });
});

router.post('/verifications/:id/decision', requireAuth, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
  const { decision, reason } = req.body;
  const verif = sqlite.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
  if (!verif) return res.status(404).json({ error: 'Verification record not found' });

  const now = new Date().toISOString();
  sqlite.prepare(`
    UPDATE verifications SET status = ?, decision_reason = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?
  `).run(decision, reason || 'Cross-checked Bar Council gazette.', now, req.user.id, verif.id);

  sqlite.prepare('UPDATE lawyer_profiles SET verification_status = ? WHERE user_id = ?').run(decision, verif.lawyer_id);
  if (decision === 'approved') {
    sqlite.prepare(`UPDATE users SET status = 'active' WHERE id = ?`).run(verif.lawyer_id);
  }

  createNotification(
    verif.lawyer_id,
    'verification',
    `Bar Council Verification ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
    decision === 'approved' ? 'Your advocate profile is now live in the directory.' : (reason || 'Please review your Bar Council credentials.'),
    'dashboard'
  );

  const updatedVerif = sqlite.prepare('SELECT * FROM verifications WHERE id = ?').get(verif.id);
  const profile = formatLawyerProfile(sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(verif.lawyer_id));
  res.json({ success: true, verification: updatedVerif, profile });
});

export default router;
