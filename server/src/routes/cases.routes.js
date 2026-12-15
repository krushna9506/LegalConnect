import { Router } from 'express';
import { sqlite } from '../db/database.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { canUserAccessCase, hasAppointmentConnection } from '../utils/permissions.js';
import { getIO } from '../services/notifications.js';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  const user = req.user;
  let rows = [];
  if (user.role === 'customer') {
    rows = sqlite.prepare('SELECT * FROM cases WHERE customer_id = ? ORDER BY created_at DESC').all(user.id);
  } else if (user.role === 'lawyer') {
    if (user.practice_type === 'firm' && user.firm_id) {
      rows = sqlite.prepare('SELECT * FROM cases WHERE firm_id = ? OR lawyer_id = ? ORDER BY created_at DESC').all(user.firm_id, user.id);
    } else {
      rows = sqlite.prepare('SELECT * FROM cases WHERE lawyer_id = ? ORDER BY created_at DESC').all(user.id);
    }
    rows = rows.filter(c => canUserAccessCase(user, c));
  } else {
    rows = [];
  }

  const getEvents = sqlite.prepare('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC');
  res.json({
    cases: rows.map(c => {
      let evs = getEvents.all(c.id);
      if (user.role === 'customer') evs = evs.filter(e => !e.is_internal);
      return {
        ...c,
        is_walled: Boolean(c.is_walled),
        walled_allowed_ids: JSON.parse(c.walled_allowed_ids_json || '[]'),
        events: evs
      };
    })
  });
});

router.post('/', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role === 'admin') return res.status(403).json({ error: 'Admins cannot create client legal matters.' });

  const { title, category, customer_id, customer_name, lawyer_id, next_hearing_or_step, priority, initial_note } = req.body;

  let assignedLawyer = null;
  let custId = null;
  let custName = null;

  if (user.role === 'lawyer') {
    assignedLawyer = sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(user.id);
    if (!customer_id) {
      // Allow creating an internal firm matter without a specific client only if firm_id exists, or use connected client
      const firstClient = sqlite.prepare(`
        SELECT DISTINCT customer_id, customer_name FROM appointments WHERE lawyer_id = ? OR (firm_id IS NOT NULL AND firm_id = ?) LIMIT 1
      `).get(user.id, user.firm_id || '');
      custId = firstClient?.customer_id || user.id;
      custName = customer_name || firstClient?.customer_name || `${user.firm_name || user.name} Internal`;
    } else {
      if (!hasAppointmentConnection(user.id, customer_id)) {
        return res.status(403).json({ error: 'Client must have an appointment or existing matter with your chambers/firm.' });
      }
      const custObj = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(customer_id);
      custId = customer_id;
      custName = customer_name || custObj?.name || 'Client';
    }
  } else {
    custId = user.id;
    custName = user.name;
    if (!lawyer_id || !hasAppointmentConnection(user.id, lawyer_id)) {
      return res.status(403).json({ error: 'Appointment required before opening a matter with this advocate.' });
    }
    assignedLawyer = sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ? OR id = ?').get(lawyer_id, lawyer_id);
    if (!assignedLawyer) return res.status(404).json({ error: 'Assigned advocate not found' });
  }

  const caseId = `case_${Date.now()}`;
  const now = new Date().toISOString();
  const firmId = assignedLawyer?.firm_id || user.firm_id || null;
  const firmName = assignedLawyer?.firm_name || user.firm_name || null;

  sqlite.prepare(`
    INSERT INTO cases (id, title, category, customer_id, customer_name, lawyer_id, lawyer_name, firm_id, firm_name, status, priority, created_at, next_hearing_or_step)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    caseId,
    title || 'New Legal Matter',
    category || 'General Litigation & Advisory',
    custId,
    custName,
    assignedLawyer ? assignedLawyer.user_id : user.id,
    assignedLawyer ? assignedLawyer.name : user.name,
    firmId,
    firmName,
    'active',
    priority || 'medium',
    now,
    next_hearing_or_step || 'Initial document scrutinization & evidence collation'
  );

  sqlite.prepare(`
    INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `ev_${Date.now()}`, caseId,
    user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
    'milestone', 'Case Docket Registered',
    initial_note || 'Legal matter opened and logged into LegalConnect workspace.',
    0, now
  );

  const io = getIO();
  if (io && firmId) io.to(`firm:${firmId}`).emit('firm:updated', { caseId });

  const created = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
  created.is_walled = Boolean(created.is_walled);
  created.events = sqlite.prepare('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC').all(caseId);
  res.status(201).json({ success: true, case: created });
});

router.patch('/:id', requireAuth, (req, res) => {
  const existing = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Case not found' });
  if (!canUserAccessCase(req.user, existing)) return res.status(403).json({ error: 'Access denied to this case.' });

  const { status, next_hearing_or_step, priority, is_walled, walled_allowed_ids } = req.body;
  const newWalled = is_walled !== undefined && req.user.role === 'lawyer' ? (is_walled ? 1 : 0) : existing.is_walled;
  const newAllowed = walled_allowed_ids !== undefined && req.user.role === 'lawyer'
    ? JSON.stringify(walled_allowed_ids)
    : existing.walled_allowed_ids_json;

  sqlite.prepare('UPDATE cases SET status = ?, next_hearing_or_step = ?, priority = ?, is_walled = ?, walled_allowed_ids_json = ? WHERE id = ?').run(
    status ?? existing.status,
    next_hearing_or_step ?? existing.next_hearing_or_step,
    priority ?? existing.priority,
    newWalled,
    newAllowed,
    existing.id
  );
  const io = getIO();
  if (io && existing.firm_id) io.to(`firm:${existing.firm_id}`).emit('firm:updated', { caseId: existing.id });
  const updated = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(existing.id);
  updated.is_walled = Boolean(updated.is_walled);
  updated.events = sqlite.prepare('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC').all(existing.id);
  res.json({ success: true, case: updated });
});

router.post('/:id/events', requireAuth, (req, res) => {
  const user = req.user;
  const item = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Case not found' });
  if (!canUserAccessCase(user, item)) return res.status(403).json({ error: 'Access denied to this case.' });

  const { action, details, event_type, is_internal } = req.body;
  const internalFlag = user.role === 'lawyer' && is_internal ? 1 : 0;
  const ev = {
    id: `ev_${Date.now()}`,
    case_id: item.id,
    actor: user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
    event_type: event_type || 'milestone',
    action: action || 'Procedural Update',
    details: details || '',
    is_internal: internalFlag,
    timestamp: new Date().toISOString()
  };

  sqlite.prepare(`
    INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(ev.id, ev.case_id, ev.actor, ev.event_type, ev.action, ev.details, ev.is_internal, ev.timestamp);

  const updated = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(item.id);
  updated.events = sqlite.prepare('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC').all(item.id);
  res.status(201).json({ event: ev, case: updated });
});

router.post('/:id/notes', requireAuth, (req, res) => {
  const user = req.user;
  const item = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Case not found' });
  if (!canUserAccessCase(user, item)) return res.status(403).json({ error: 'Access denied to this case.' });

  const { title, note, is_internal } = req.body;
  if (!note) return res.status(400).json({ error: 'Note content is required' });

  const internalFlag = user.role === 'lawyer' && is_internal ? 1 : 0;
  const ev = {
    id: `ev_${Date.now()}`,
    case_id: item.id,
    actor: user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
    event_type: internalFlag ? 'internal_note' : 'note',
    action: title ? `${internalFlag ? '[Internal] ' : ''}Note: ${title}` : (internalFlag ? '[Internal] Counsel Note' : 'Counsel Consultation Note'),
    details: note,
    is_internal: internalFlag,
    timestamp: new Date().toISOString()
  };

  sqlite.prepare(`
    INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(ev.id, ev.case_id, ev.actor, ev.event_type, ev.action, ev.details, ev.is_internal, ev.timestamp);

  const updated = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(item.id);
  updated.events = sqlite.prepare('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC').all(item.id);
  res.status(201).json({ success: true, event: ev, case: updated });
});

export default router;
