import { Router } from 'express';
import { sqlite } from '../db/database.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { getFirmWithMembers, canUserAccessCase, canUserAccessDocument } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';

const router = Router();

router.get('/me', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id) {
    return res.status(403).json({ error: 'Firm Workspace is restricted to enrolled law firm members.' });
  }

  const firm = getFirmWithMembers(user.firm_id);
  const firmCases = sqlite.prepare('SELECT * FROM cases WHERE firm_id = ? ORDER BY created_at DESC')
    .all(user.firm_id)
    .filter(c => canUserAccessCase(user, c))
    .map(c => ({
      ...c,
      is_walled: Boolean(c.is_walled),
      events: sqlite.prepare('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC').all(c.id)
    }));

  const firmTasks = sqlite.prepare('SELECT * FROM tasks WHERE firm_id = ? ORDER BY created_at DESC')
    .all(user.firm_id)
    .filter(t => {
      if (!t.case_id) return true;
      const c = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(t.case_id);
      return c ? canUserAccessCase(user, c) : true;
    });

  const firmDocuments = sqlite.prepare('SELECT * FROM documents WHERE firm_id = ? ORDER BY uploaded_at DESC')
    .all(user.firm_id)
    .filter(d => canUserAccessDocument(user, d))
    .map(d => ({
      ...d,
      shared_with: JSON.parse(d.shared_with_json || '[]')
    }));

  const isManagingPartner = user.firm_role === 'Managing Partner';
  const firmAppointments = isManagingPartner
    ? sqlite.prepare('SELECT * FROM appointments WHERE firm_id = ? ORDER BY created_at DESC').all(user.firm_id)
    : sqlite.prepare('SELECT * FROM appointments WHERE firm_id = ? AND lawyer_id = ? ORDER BY created_at DESC').all(user.firm_id, user.id);

  const firmPayments = isManagingPartner
    ? sqlite.prepare('SELECT * FROM payments WHERE firm_id = ? ORDER BY created_at DESC').all(user.firm_id)
    : sqlite.prepare('SELECT * FROM payments WHERE firm_id = ? AND lawyer_id = ? ORDER BY created_at DESC').all(user.firm_id, user.id);

  res.json({
    firm,
    members: firm ? firm.members : [],
    cases: firmCases,
    tasks: firmTasks,
    documents: firmDocuments,
    appointments: firmAppointments,
    payments: firmPayments
  });
});

router.post('/assign-associate', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id) {
    return res.status(403).json({ error: 'Only law firm members can assign matters.' });
  }
  const { case_id, associate_user_id } = req.body;

  const targetCase = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(case_id);
  const targetAssoc = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(associate_user_id);

  if (!targetCase || !targetAssoc) {
    return res.status(404).json({ error: 'Case or associate not found' });
  }
  if (targetCase.firm_id !== user.firm_id || targetAssoc.firm_id !== user.firm_id) {
    return res.status(403).json({ error: 'Cannot assign cases across firms' });
  }
  if (user.firm_role !== 'Managing Partner' && targetCase.lawyer_id !== user.id) {
    return res.status(403).json({ error: 'Only Managing Partners or lead matter counsel can reassign associates.' });
  }

  sqlite.prepare('UPDATE cases SET assigned_associate_id = ?, assigned_associate = ? WHERE id = ?')
    .run(targetAssoc.id, targetAssoc.name, targetCase.id);

  sqlite.prepare(`
    INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `ev_${Date.now()}`, targetCase.id, user.name, 'system',
    'Case Assigned to Firm Associate',
    `Matter responsibility assigned to ${targetAssoc.name}.`,
    0, new Date().toISOString()
  );

  createNotification(targetAssoc.id, 'firm', 'New Matter Assigned', `${user.name} assigned "${targetCase.title}" to you.`, 'firm');
  const io = getIO();
  if (io) io.to(`firm:${user.firm_id}`).emit('firm:updated', { caseId: targetCase.id });

  const updated = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(targetCase.id);
  updated.is_walled = Boolean(updated.is_walled);
  updated.events = sqlite.prepare('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC').all(targetCase.id);
  res.json({ success: true, case: updated });
});

export default router;
