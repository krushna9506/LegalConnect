import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { getFirmWithMembers, canUserAccessCase, canUserAccessDocument } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';

const router = Router();

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id) {
    return res.status(403).json({ error: 'Firm Workspace is restricted to enrolled law firm members.' });
  }

  const firm = await getFirmWithMembers(user.firm_id);
  const rawCases = await db.all('SELECT * FROM cases WHERE firm_id = ? ORDER BY created_at DESC', user.firm_id);
  const firmCases = [];
  for (const c of rawCases) {
    if (await canUserAccessCase(user, c)) {
      const events = await db.all('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC', c.id);
      firmCases.push({
        ...c,
        is_walled: Boolean(c.is_walled),
        events
      });
    }
  }

  const rawTasks = await db.all('SELECT * FROM tasks WHERE firm_id = ? ORDER BY created_at DESC', user.firm_id);
  const firmTasks = [];
  for (const t of rawTasks) {
    if (!t.case_id) {
      firmTasks.push(t);
      continue;
    }
    const c = await db.get('SELECT * FROM cases WHERE id = ?', t.case_id);
    if (!c || await canUserAccessCase(user, c)) {
      firmTasks.push(t);
    }
  }

  const rawDocs = await db.all('SELECT * FROM documents WHERE firm_id = ? ORDER BY uploaded_at DESC', user.firm_id);
  const firmDocuments = [];
  for (const d of rawDocs) {
    if (await canUserAccessDocument(user, d)) {
      firmDocuments.push({
        ...d,
        shared_with: JSON.parse(d.shared_with_json || '[]')
      });
    }
  }

  const isManagingPartner = user.firm_role === 'Managing Partner';
  const firmAppointments = isManagingPartner
    ? await db.all('SELECT * FROM appointments WHERE firm_id = ? ORDER BY created_at DESC', user.firm_id)
    : await db.all('SELECT * FROM appointments WHERE firm_id = ? AND lawyer_id = ? ORDER BY created_at DESC', user.firm_id, user.id);

  const firmPayments = isManagingPartner
    ? await db.all('SELECT * FROM payments WHERE firm_id = ? ORDER BY created_at DESC', user.firm_id)
    : await db.all('SELECT * FROM payments WHERE firm_id = ? AND lawyer_id = ? ORDER BY created_at DESC', user.firm_id, user.id);

  res.json({
    firm,
    members: firm ? firm.members : [],
    cases: firmCases,
    tasks: firmTasks,
    documents: firmDocuments,
    appointments: firmAppointments,
    payments: firmPayments
  });
}));

router.post('/assign-associate', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id) {
    return res.status(403).json({ error: 'Only law firm members can assign matters.' });
  }
  const { case_id, associate_user_id } = req.body;

  const targetCase = await db.get('SELECT * FROM cases WHERE id = ?', case_id);
  const targetAssoc = await db.get('SELECT * FROM users WHERE id = ?', associate_user_id);

  if (!targetCase || !targetAssoc) {
    return res.status(404).json({ error: 'Case or associate not found' });
  }
  if (targetCase.firm_id !== user.firm_id || targetAssoc.firm_id !== user.firm_id) {
    return res.status(403).json({ error: 'Cannot assign cases across firms' });
  }
  if (user.firm_role !== 'Managing Partner' && targetCase.lawyer_id !== user.id) {
    return res.status(403).json({ error: 'Only Managing Partners or lead matter counsel can reassign associates.' });
  }

  await db.run('UPDATE cases SET assigned_associate_id = ?, assigned_associate = ? WHERE id = ?', targetAssoc.id, targetAssoc.name, targetCase.id);

  await db.run(
    `INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    `ev_${Date.now()}`,
    targetCase.id,
    user.name,
    'system',
    'Case Assigned to Firm Associate',
    `Matter responsibility assigned to ${targetAssoc.name}.`,
    0,
    new Date().toISOString()
  );

  await createNotification(targetAssoc.id, 'firm', 'New Matter Assigned', `${user.name} assigned "${targetCase.title}" to you.`, 'firm');
  const io = getIO();
  if (io) io.to(`firm:${user.firm_id}`).emit('firm:updated', { caseId: targetCase.id });

  const updated = await db.get('SELECT * FROM cases WHERE id = ?', targetCase.id);
  updated.is_walled = Boolean(updated.is_walled);
  updated.events = await db.all('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC', targetCase.id);
  res.json({ success: true, case: updated });
}));

export default router;
