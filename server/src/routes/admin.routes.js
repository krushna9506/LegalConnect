import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { formatLawyerProfile } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';
import { logAudit } from '../services/audit.js';

const router = Router();

router.get('/overview', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
  const users = await db.get('SELECT COUNT(*) as c FROM users');
  const lawyers = await db.get("SELECT COUNT(*) as c FROM users WHERE role = 'lawyer'");
  const clients = await db.get("SELECT COUNT(*) as c FROM users WHERE role = 'customer'");
  const firms = await db.get('SELECT COUNT(*) as c FROM firms');
  const activeCases = await db.get('SELECT COUNT(*) as c FROM cases WHERE deleted_at IS NULL AND is_archived = 0');
  const archivedCases = await db.get('SELECT COUNT(*) as c FROM cases WHERE deleted_at IS NULL AND is_archived = 1');
  const pendingVerifs = await db.get("SELECT COUNT(*) as c FROM verifications WHERE status = 'under_review'");
  const revenue = await db.get("SELECT COALESCE(SUM(amount_paise), 0) as total FROM payments WHERE status = 'succeeded'");
  res.json({
    overview: {
      users: Number(users?.c || 0),
      lawyers: Number(lawyers?.c || 0),
      clients: Number(clients?.c || 0),
      firms: Number(firms?.c || 0),
      active_cases: Number(activeCases?.c || 0),
      archived_cases: Number(archivedCases?.c || 0),
      pending_verifications: Number(pendingVerifs?.c || 0),
      revenue_paise: Number(revenue?.total || 0)
    }
  });
}));

router.get('/users', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
  const rows = await db.all(
    `SELECT id, name, email, phone, role, status, practice_type, firm_id, firm_name, firm_role, created_at
     FROM users ORDER BY created_at DESC`
  );
  res.json({ users: rows });
}));

router.patch('/users/:id', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
  const target = await db.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });

  const { status, role, firm_role } = req.body;
  const nextStatus = status && ['active', 'suspended', 'unverified'].includes(status) ? status : target.status;
  const nextRole = role && ['customer', 'lawyer', 'admin'].includes(role) ? role : target.role;
  const nextFirmRole = firm_role !== undefined ? firm_role : target.firm_role;

  await db.run('UPDATE users SET status = ?, role = ?, firm_role = ? WHERE id = ?', nextStatus, nextRole, nextFirmRole, target.id);
  // Keep lawyer_profiles & verifications in sync when Admin activates/suspends a lawyer via Users tab
  if (nextRole === 'lawyer') {
    if (nextStatus === 'active') {
      await db.run(`UPDATE lawyer_profiles SET verification_status = 'approved' WHERE user_id = ?`, target.id);
      await db.run(`UPDATE verifications SET status = 'approved', reviewed_at = ?, reviewed_by = ? WHERE lawyer_id = ? AND status = 'under_review'`, new Date().toISOString(), req.user.id, target.id);
    } else if (nextStatus === 'suspended') {
      await db.run(`UPDATE lawyer_profiles SET verification_status = 'rejected' WHERE user_id = ?`, target.id);
    }
  }
  const io = getIO();
  if (io && nextRole === 'lawyer') io.emit('lawyers:updated', { lawyerId: target.id });
  await logAudit(req.user, 'admin.user_updated', 'user', target.id, `Set status=${nextStatus}, role=${nextRole}`, target.firm_id);
  const updated = await db.get(
    `SELECT id, name, email, phone, role, status, practice_type, firm_id, firm_name, firm_role, created_at FROM users WHERE id = ?`,
    target.id
  );
  res.json({ success: true, user: updated });
}));

router.get('/firms', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
  const rows = await db.all('SELECT * FROM firms ORDER BY created_at DESC');
  res.json({ firms: rows });
}));

router.get('/audit-logs', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
  const rows = await db.all('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 100');
  res.json({ audit_logs: rows });
}));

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
  const io = getIO();
  if (io) io.emit('lawyers:updated', { lawyerId: verif.lawyer_id, decision });

  await logAudit(req.user, `verification.${decision}`, 'verification', verif.id, reason || `Decision on ${verif.lawyer_name}`);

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
