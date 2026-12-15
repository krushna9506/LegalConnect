import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { getFirmWithMembers, canUserAccessCase, canUserAccessDocument } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';
import { logAudit } from '../services/audit.js';

const router = Router();

function isFirmAdmin(user) {
  return user.role === 'admin' || (user.role === 'lawyer' && user.practice_type === 'firm' && user.firm_role === 'Managing Partner');
}

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  let targetFirmId = user.firm_id;

  if (user.role === 'admin') {
    if (req.query.firm_id) {
      targetFirmId = String(req.query.firm_id);
    } else {
      const firstFirm = await db.get('SELECT id FROM firms ORDER BY created_at ASC LIMIT 1');
      targetFirmId = firstFirm?.id || null;
    }
    if (!targetFirmId) {
      return res.json({ firm: null, members: [], cases: [], tasks: [], documents: [], appointments: [], payments: [], clients: [], audit_logs: [] });
    }
  } else if (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id) {
    return res.status(403).json({ error: 'Firm Workspace is restricted to enrolled law firm members.' });
  }

  const firm = await getFirmWithMembers(targetFirmId);
  const rawCases = await db.all(
    'SELECT * FROM cases WHERE firm_id = ? AND deleted_at IS NULL ORDER BY created_at DESC',
    targetFirmId
  );
  const firmCases = [];
  for (const c of rawCases) {
    if (await canUserAccessCase(user, c)) {
      const events = await db.all(
        'SELECT * FROM case_events WHERE case_id = ? AND deleted_at IS NULL ORDER BY timestamp DESC',
        c.id
      );
      firmCases.push({
        ...c,
        is_walled: Boolean(c.is_walled),
        is_external_client: Boolean(c.is_external_client),
        is_archived: Boolean(c.is_archived),
        events
      });
    }
  }

  const rawTasks = await db.all(
    'SELECT * FROM tasks WHERE firm_id = ? AND deleted_at IS NULL ORDER BY created_at DESC',
    targetFirmId
  );
  const firmTasks = [];
  for (const t of rawTasks) {
    if (!t.case_id) {
      firmTasks.push(t);
      continue;
    }
    const c = await db.get('SELECT * FROM cases WHERE id = ?', t.case_id);
    if (c && await canUserAccessCase(user, c)) {
      firmTasks.push(t);
    }
  }

  const rawDocs = await db.all(
    'SELECT * FROM documents WHERE firm_id = ? AND deleted_at IS NULL ORDER BY uploaded_at DESC',
    targetFirmId
  );
  const firmDocuments = [];
  for (const d of rawDocs) {
    if (await canUserAccessDocument(user, d)) {
      firmDocuments.push({
        ...d,
        is_archived: Boolean(d.is_archived),
        shared_with: JSON.parse(d.shared_with_json || '[]')
      });
    }
  }

  const canViewAllFirmOps = isFirmAdmin(user);
  const firmAppointments = canViewAllFirmOps
    ? await db.all('SELECT * FROM appointments WHERE firm_id = ? ORDER BY created_at DESC', targetFirmId)
    : await db.all('SELECT * FROM appointments WHERE firm_id = ? AND lawyer_id = ? ORDER BY created_at DESC', targetFirmId, user.id);

  const firmPayments = canViewAllFirmOps
    ? await db.all('SELECT * FROM payments WHERE firm_id = ? ORDER BY created_at DESC', targetFirmId)
    : await db.all('SELECT * FROM payments WHERE firm_id = ? AND lawyer_id = ? ORDER BY created_at DESC', targetFirmId, user.id);

  // Build unified firm client directory (registered + walk-in external clients)
  const clientMap = new Map();
  for (const c of firmCases) {
    if (!clientMap.has(c.customer_id)) {
      clientMap.set(c.customer_id, {
        id: c.customer_id,
        name: c.customer_name,
        email: c.client_email || '',
        phone: c.client_phone || '',
        is_external: Boolean(c.is_external_client),
        active_cases: 0,
        closed_cases: 0,
        assigned_lawyers: new Set()
      });
    }
    const entry = clientMap.get(c.customer_id);
    if (c.is_archived || c.status === 'closed') entry.closed_cases += 1;
    else entry.active_cases += 1;
    if (c.lawyer_name) entry.assigned_lawyers.add(c.lawyer_name);
    if (c.assigned_associate) entry.assigned_lawyers.add(c.assigned_associate);
  }
  for (const apt of firmAppointments) {
    if (!clientMap.has(apt.customer_id)) {
      clientMap.set(apt.customer_id, {
        id: apt.customer_id,
        name: apt.customer_name,
        email: apt.customer_email || '',
        phone: '',
        is_external: false,
        active_cases: 0,
        closed_cases: 0,
        assigned_lawyers: new Set([apt.lawyer_name].filter(Boolean))
      });
    }
  }
  const firmClients = Array.from(clientMap.values()).map((cl) => ({
    ...cl,
    assigned_lawyers: Array.from(cl.assigned_lawyers)
  }));

  const auditLogs = canViewAllFirmOps
    ? await db.all('SELECT * FROM audit_logs WHERE firm_id = ? ORDER BY timestamp DESC LIMIT 50', targetFirmId)
    : [];

  res.json({
    firm,
    members: firm ? firm.members : [],
    cases: firmCases,
    tasks: firmTasks,
    documents: firmDocuments,
    appointments: firmAppointments,
    payments: firmPayments,
    clients: firmClients,
    audit_logs: auditLogs
  });
}));

// Firm Admin: Update firm details
router.patch('/me', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (!isFirmAdmin(user)) {
    return res.status(403).json({ error: 'Only the Managing Partner or Platform Admin can update firm settings.' });
  }
  const targetFirmId = user.role === 'admin' && req.body.firm_id ? req.body.firm_id : user.firm_id;
  if (!targetFirmId) return res.status(404).json({ error: 'Firm not found.' });

  const existing = await db.get('SELECT * FROM firms WHERE id = ?', targetFirmId);
  if (!existing) return res.status(404).json({ error: 'Firm not found.' });

  const { name, registration_no, gstin, address } = req.body;
  await db.run(
    'UPDATE firms SET name = ?, registration_no = ?, gstin = ?, address = ? WHERE id = ?',
    name?.trim() || existing.name,
    registration_no ?? existing.registration_no,
    gstin ?? existing.gstin,
    address ?? existing.address,
    existing.id
  );
  if (name?.trim()) {
    await db.run('UPDATE users SET firm_name = ? WHERE firm_id = ?', name.trim(), existing.id);
    await db.run('UPDATE lawyer_profiles SET firm_name = ? WHERE firm_id = ?', name.trim(), existing.id);
  }
  await logAudit(user, 'firm.updated', 'firm', existing.id, `Updated firm settings for ${name?.trim() || existing.name}`, existing.id);

  const io = getIO();
  if (io) io.to(`firm:${existing.id}`).emit('firm:updated', { firmId: existing.id });
  res.json({ success: true, firm: await getFirmWithMembers(existing.id) });
}));

// Firm Admin: Update member role or active/suspended status
router.patch('/members/:userId', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (!isFirmAdmin(user)) {
    return res.status(403).json({ error: 'Only the Managing Partner or Platform Admin can manage firm members.' });
  }
  const member = await db.get('SELECT * FROM users WHERE id = ? AND role = ?', req.params.userId, 'lawyer');
  if (!member) return res.status(404).json({ error: 'Firm member not found.' });
  if (user.role !== 'admin' && member.firm_id !== user.firm_id) {
    return res.status(403).json({ error: 'Cannot manage lawyers from another firm.' });
  }

  const { firm_role, status } = req.body;
  const nextRole = firm_role?.trim() || member.firm_role;
  const nextStatus = status && ['active', 'suspended', 'unverified'].includes(status) ? status : member.status;

  await db.run('UPDATE users SET firm_role = ?, status = ? WHERE id = ?', nextRole, nextStatus, member.id);
  await db.run('UPDATE lawyer_profiles SET firm_role = ? WHERE user_id = ?', nextRole, member.id);
  await logAudit(user, 'firm.member_updated', 'user', member.id, `Updated ${member.name}: role=${nextRole}, status=${nextStatus}`, member.firm_id);

  const io = getIO();
  if (io && member.firm_id) io.to(`firm:${member.firm_id}`).emit('firm:updated', { memberId: member.id });
  res.json({ success: true, member: await db.get('SELECT id, name, email, role, status, firm_id, firm_role FROM users WHERE id = ?', member.id) });
}));

// Firm Admin: Remove member from firm (converts back to independent lawyer)
router.delete('/members/:userId', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (!isFirmAdmin(user)) {
    return res.status(403).json({ error: 'Only the Managing Partner or Platform Admin can remove firm members.' });
  }
  const member = await db.get('SELECT * FROM users WHERE id = ? AND role = ?', req.params.userId, 'lawyer');
  if (!member) return res.status(404).json({ error: 'Firm member not found.' });
  if (user.role !== 'admin' && member.firm_id !== user.firm_id) {
    return res.status(403).json({ error: 'Cannot remove lawyers from another firm.' });
  }
  if (member.id === user.id) {
    return res.status(400).json({ error: 'Managing Partner cannot remove themselves from the firm.' });
  }

  const oldFirmId = member.firm_id;
  await db.run(
    `UPDATE users SET practice_type = 'independent', firm_id = NULL, firm_name = NULL, firm_role = NULL WHERE id = ?`,
    member.id
  );
  await db.run(
    `UPDATE lawyer_profiles SET practice_type = 'independent', firm_id = NULL, firm_name = 'Independent Chambers', firm_role = 'Principal Advocate' WHERE user_id = ?`,
    member.id
  );
  await logAudit(user, 'firm.member_removed', 'user', member.id, `Removed ${member.name} from firm`, oldFirmId);

  const io = getIO();
  if (io && oldFirmId) io.to(`firm:${oldFirmId}`).emit('firm:updated', { memberId: member.id });
  res.json({ success: true });
}));

router.post('/assign-associate', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'admin' && (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id)) {
    return res.status(403).json({ error: 'Only law firm members or administrators can assign matters.' });
  }
  const { case_id, associate_user_id } = req.body;

  const targetCase = await db.get('SELECT * FROM cases WHERE id = ?', case_id);
  const targetAssoc = await db.get(
    `SELECT * FROM users WHERE id = ? AND role = 'lawyer'`,
    associate_user_id
  );

  if (!targetCase || !targetAssoc) {
    return res.status(404).json({ error: 'Case or associate not found' });
  }
  if (user.role !== 'admin' && (targetCase.firm_id !== user.firm_id || targetAssoc.firm_id !== user.firm_id)) {
    return res.status(403).json({ error: 'Cannot assign cases across firms' });
  }
  if (!(await canUserAccessCase(user, targetCase))) {
    return res.status(403).json({ error: 'Access denied to this case.' });
  }
  if (user.role !== 'admin' && user.firm_role !== 'Managing Partner' && targetCase.lawyer_id !== user.id) {
    return res.status(403).json({ error: 'Only Managing Partners, Platform Admins, or lead matter counsel can reassign associates.' });
  }

  await db.run('UPDATE cases SET assigned_associate_id = ?, assigned_associate = ? WHERE id = ?', targetAssoc.id, targetAssoc.name, targetCase.id);

  await db.run(
    `INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, is_archived, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    `ev_${Date.now()}`,
    targetCase.id,
    user.name,
    'system',
    'Case Assigned to Firm Associate',
    `Matter responsibility assigned to ${targetAssoc.name}.`,
    0,
    new Date().toISOString()
  );

  await logAudit(user, 'case.assigned', 'case', targetCase.id, `Assigned case "${targetCase.title}" to ${targetAssoc.name}`, targetCase.firm_id);
  await createNotification(targetAssoc.id, 'firm', 'New Matter Assigned', `${user.name} assigned "${targetCase.title}" to you.`, 'firm');
  const io = getIO();
  if (io && targetCase.firm_id) io.to(`firm:${targetCase.firm_id}`).emit('firm:updated', { caseId: targetCase.id });

  const updated = await db.get('SELECT * FROM cases WHERE id = ?', targetCase.id);
  updated.is_walled = Boolean(updated.is_walled);
  updated.events = await db.all('SELECT * FROM case_events WHERE case_id = ? AND deleted_at IS NULL ORDER BY timestamp DESC', targetCase.id);
  res.json({ success: true, case: updated });
}));

export default router;
