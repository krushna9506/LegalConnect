import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { formatLawyerProfile } from '../utils/permissions.js';
import { createNotification } from '../services/notifications.js';

const router = Router();

router.get('/verifications', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') return res.json({ verifications: [] });
  const rows = await db.all('SELECT * FROM verifications ORDER BY submitted_at DESC');
  res.json({ verifications: rows });
}));

router.post('/verifications/:id/decision', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
  const { decision, reason } = req.body;
  const verif = await db.get('SELECT * FROM verifications WHERE id = ?', req.params.id);
  if (!verif) return res.status(404).json({ error: 'Verification record not found' });

  const now = new Date().toISOString();
  await db.run(
    `UPDATE verifications SET status = ?, decision_reason = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?`,
    decision, reason || 'Cross-checked Bar Council gazette.', now, req.user.id, verif.id
  );

  await db.run('UPDATE lawyer_profiles SET verification_status = ? WHERE user_id = ?', decision, verif.lawyer_id);
  if (decision === 'approved') {
    await db.run(`UPDATE users SET status = 'active' WHERE id = ?`, verif.lawyer_id);
  }

  await createNotification(
    verif.lawyer_id,
    'verification',
    `Bar Council Approval ${decision === 'approved' ? 'Granted' : 'Declined'}`,
    decision === 'approved' ? 'Your profile is now live so clients can find and book you.' : (reason || 'Please check your Bar Council details.'),
    'dashboard'
  );

  const updatedVerif = await db.get('SELECT * FROM verifications WHERE id = ?', verif.id);
  const profile = formatLawyerProfile(await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', verif.lawyer_id));
  res.json({ success: true, verification: updatedVerif, profile });
}));

export default router;
