import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { canUserAccessCase, hasAppointmentConnection } from '../utils/permissions.js';
import { canManageCase } from '../utils/access-control.js';
import { getIO } from '../services/notifications.js';
import { logAudit } from '../services/audit.js';

const router = Router();

async function hydrateCase(c, user) {
  let evs = await db.all(
    'SELECT * FROM case_events WHERE case_id = ? AND deleted_at IS NULL ORDER BY timestamp DESC',
    c.id
  );
  if (user.role === 'customer') {
    evs = evs.filter((e) => !e.is_internal);
  }
  return {
    ...c,
    is_walled: Boolean(c.is_walled),
    is_external_client: Boolean(c.is_external_client),
    is_archived: Boolean(c.is_archived),
    walled_allowed_ids: JSON.parse(c.walled_allowed_ids_json || '[]'),
    events: evs.map((e) => ({
      ...e,
      is_internal: Boolean(e.is_internal),
      is_archived: Boolean(e.is_archived)
    }))
  };
}

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Confidential case records of lawyers and clients cannot be viewed by platform administrators.' });
  }
  const includeArchived = req.query.include_archived !== 'false';
  const includeDeleted = req.query.include_deleted === 'true' && user.role === 'lawyer';
  const deletedClause = includeDeleted ? '1=1' : 'deleted_at IS NULL';
  const archivedClause = includeArchived ? '1=1' : 'is_archived = 0';

  let rows = [];
  if (user.role === 'customer') {
    rows = await db.all(
      `SELECT * FROM cases
       WHERE (customer_id = ? OR (is_external_client = 1 AND client_email != '' AND LOWER(client_email) = LOWER(?)))
         AND deleted_at IS NULL AND ${archivedClause}
       ORDER BY created_at DESC`,
      user.id,
      (user.email || '').trim()
    );
  } else if (user.role === 'lawyer') {
    const rawRows = (user.practice_type === 'firm' && user.firm_id)
      ? await db.all(
          `SELECT * FROM cases WHERE (firm_id = ? OR lawyer_id = ?) AND ${deletedClause} AND ${archivedClause} ORDER BY created_at DESC`,
          user.firm_id, user.id
        )
      : await db.all(
          `SELECT * FROM cases WHERE lawyer_id = ? AND ${deletedClause} AND ${archivedClause} ORDER BY created_at DESC`,
          user.id
        );

    for (const r of rawRows) {
      if (await canUserAccessCase(user, r)) {
        rows.push(r);
      }
    }
  }

  const enriched = [];
  for (const c of rows) {
    enriched.push(await hydrateCase(c, user));
  }

  res.json({ cases: enriched });
}));

router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Platform administrators cannot create or modify client legal matters.' });
  }
  if (user.role === 'customer' && !req.body.lawyer_id) {
    return res.status(400).json({ error: 'Select a verified advocate to open a case.' });
  }

  const {
    title,
    category,
    customer_id,
    customer_name,
    is_external_client,
    client_email,
    client_phone,
    client_address,
    client_notes,
    lawyer_id,
    next_hearing_or_step,
    priority,
    initial_note
  } = req.body;

  let assignedLawyer = null;
  let custId = null;
  let custName = null;
  let externalFlag = 0;

  if (user.role === 'lawyer' || user.role === 'admin') {
    if (lawyer_id) {
      assignedLawyer = await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ? OR id = ?', lawyer_id, lawyer_id);
    } else if (user.role === 'lawyer') {
      assignedLawyer = await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', user.id);
    }

    const wantExternal = Boolean(is_external_client) || (!customer_id && Boolean(customer_name?.trim()));
    if (wantExternal) {
      if (!customer_name?.trim()) {
        return res.status(400).json({ error: 'Client name is required for an unregistered/walk-in client.' });
      }
      // If email belongs to an existing registered client, auto-link so they can track progress immediately
      const normalizedEmail = (client_email || '').trim().toLowerCase();
      const matchedUser = normalizedEmail
        ? await db.get(`SELECT id, name FROM users WHERE role = 'customer' AND LOWER(email) = ?`, normalizedEmail)
        : null;
      if (matchedUser) {
        externalFlag = 0;
        custId = matchedUser.id;
        custName = customer_name.trim() || matchedUser.name;
      } else {
        externalFlag = 1;
        custId = `ext_${Date.now()}`;
        custName = customer_name.trim();
      }
    } else if (!customer_id) {
      const firstClient = user.firm_id
        ? await db.get('SELECT DISTINCT customer_id, customer_name FROM appointments WHERE lawyer_id = ? OR firm_id = ? LIMIT 1', user.id, user.firm_id)
        : await db.get('SELECT DISTINCT customer_id, customer_name FROM appointments WHERE lawyer_id = ? LIMIT 1', user.id);
      custId = firstClient?.customer_id || `ext_${Date.now()}`;
      custName = customer_name || firstClient?.customer_name || `${user.firm_name || user.name} Client`;
      externalFlag = firstClient?.customer_id ? 0 : 1;
    } else {
      if (user.role === 'lawyer' && !(await hasAppointmentConnection(user.id, customer_id))) {
        return res.status(403).json({ error: 'Registered client must have an appointment or matter with your chambers, or switch to Walk-in / External Client mode.' });
      }
      const custObj = await db.get('SELECT * FROM users WHERE id = ?', customer_id);
      custId = customer_id;
      custName = customer_name || custObj?.name || 'Client';
    }
  } else {
    custId = user.id;
    custName = user.name;
    if (!lawyer_id || !(await hasAppointmentConnection(user.id, lawyer_id))) {
      return res.status(403).json({ error: 'Appointment required before opening a matter with this advocate.' });
    }
    assignedLawyer = await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ? OR id = ?', lawyer_id, lawyer_id);
    if (!assignedLawyer) return res.status(404).json({ error: 'Assigned advocate not found' });
  }

  const caseId = `case_${Date.now()}`;
  const now = new Date().toISOString();
  const firmId = assignedLawyer?.firm_id || user.firm_id || null;
  const firmName = assignedLawyer?.firm_name || user.firm_name || null;

  await db.run(
    `INSERT INTO cases (
       id, title, category, customer_id, customer_name, lawyer_id, lawyer_name, firm_id, firm_name,
       status, priority, is_external_client, client_email, client_phone, client_address, client_notes,
       is_archived, created_at, next_hearing_or_step
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    caseId,
    (title || 'New Legal Matter').trim(),
    (category || 'General Litigation & Advisory').trim(),
    custId,
    custName,
    assignedLawyer ? assignedLawyer.user_id : user.id,
    assignedLawyer ? assignedLawyer.name : user.name,
    firmId,
    firmName,
    'active',
    priority || 'medium',
    externalFlag,
    (client_email || '').trim(),
    (client_phone || '').trim(),
    (client_address || '').trim(),
    (client_notes || '').trim(),
    now,
    next_hearing_or_step || 'Initial document scrutinization & evidence collation'
  );

  await db.run(
    `INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, is_archived, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    `ev_${Date.now()}`,
    caseId,
    user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
    'milestone',
    externalFlag ? 'Case Docket Registered (Walk-in Client)' : 'Case Docket Registered',
    initial_note || (externalFlag ? `Opened directly for non-registered client ${custName}.` : 'Legal matter opened and logged into LegalConnect workspace.'),
    0,
    now
  );

  await logAudit(user, 'case.created', 'case', caseId, `Opened case "${title || 'New Legal Matter'}" for ${custName}${externalFlag ? ' (External)' : ''}`, firmId);

  const io = getIO();
  if (io && firmId) io.to(`firm:${firmId}`).emit('firm:updated', { caseId });

  const created = await db.get('SELECT * FROM cases WHERE id = ?', caseId);
  res.status(201).json({ success: true, case: await hydrateCase(created, user) });
}));

router.patch('/:id', requireAuth, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Case not found' });
  const isOwnerClient = req.user.role === 'customer' && existing.customer_id === req.user.id;
  if (!canManageCase(req.user) && !isOwnerClient) {
    return res.status(403).json({ error: 'Access denied to update this case.' });
  }
  if (!(await canUserAccessCase(req.user, existing))) return res.status(403).json({ error: 'Access denied to this case.' });

  const {
    title,
    category,
    customer_name,
    client_email,
    client_phone,
    client_address,
    client_notes,
    status,
    stage,
    progress_pct,
    blocker_reason,
    next_hearing_or_step,
    priority,
    is_walled,
    walled_allowed_ids,
    is_archived
  } = req.body;

  const isLawyer = req.user.role === 'lawyer';
  const now = new Date().toISOString();
  const nextStatus = status ?? existing.status;
  const nextStage = isLawyer ? (stage ?? existing.stage ?? 'intake') : (existing.stage ?? 'intake');
  const nextProgress = isLawyer && progress_pct !== undefined
    ? Math.max(0, Math.min(100, Number(progress_pct) || 0))
    : (existing.progress_pct ?? 15);
  const nextBlocker = isLawyer && blocker_reason !== undefined
    ? String(blocker_reason).trim()
    : (existing.blocker_reason || '');
  const nextArchived = is_archived !== undefined ? (is_archived ? 1 : 0) : existing.is_archived;
  const archivedAt = is_archived !== undefined
    ? (is_archived ? now : null)
    : existing.archived_at;
  const closedAt = status !== undefined
    ? (status === 'closed' ? (existing.closed_at || now) : null)
    : existing.closed_at;

  const newWalled = isLawyer && is_walled !== undefined ? (is_walled ? 1 : 0) : existing.is_walled;
  const newAllowed = isLawyer && walled_allowed_ids !== undefined
    ? JSON.stringify(walled_allowed_ids)
    : existing.walled_allowed_ids_json;

  await db.run(
    `UPDATE cases
     SET title = ?, category = ?, customer_name = ?, client_email = ?, client_phone = ?,
         client_address = ?, client_notes = ?, status = ?, stage = ?, progress_pct = ?,
         blocker_reason = ?, next_hearing_or_step = ?, priority = ?, is_walled = ?,
         walled_allowed_ids_json = ?, is_archived = ?, archived_at = ?, closed_at = ?
     WHERE id = ?`,
    title !== undefined ? title.trim() : existing.title,
    category !== undefined ? category.trim() : existing.category,
    customer_name !== undefined ? customer_name.trim() : existing.customer_name,
    client_email !== undefined ? client_email.trim() : (existing.client_email || ''),
    client_phone !== undefined ? client_phone.trim() : (existing.client_phone || ''),
    client_address !== undefined ? client_address.trim() : (existing.client_address || ''),
    client_notes !== undefined ? client_notes.trim() : (existing.client_notes || ''),
    nextStatus,
    nextStage,
    nextProgress,
    nextBlocker,
    next_hearing_or_step ?? existing.next_hearing_or_step,
    priority ?? existing.priority,
    newWalled,
    newAllowed,
    nextArchived,
    archivedAt,
    closedAt,
    existing.id
  );

  // Auto-log client-visible transparency update when lawyer changes progress, stage, or blocker
  const stageChanged = stage !== undefined && stage !== (existing.stage || 'intake');
  const progressChanged = progress_pct !== undefined && nextProgress !== (existing.progress_pct ?? 15);
  const blockerChanged = blocker_reason !== undefined && nextBlocker !== (existing.blocker_reason || '');
  if (stageChanged || progressChanged || blockerChanged) {
    const parts = [];
    if (stageChanged) parts.push(`Stage → ${nextStage.replace(/_/g, ' ').toUpperCase()}`);
    if (progressChanged) parts.push(`Progress → ${nextProgress}%`);
    if (blockerChanged) parts.push(nextBlocker ? `Stuck/Waiting: ${nextBlocker}` : 'Blocker cleared — case moving forward');
    await db.run(
      `INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, is_archived, timestamp)
       VALUES (?, ?, ?, 'milestone', ?, ?, 0, 0, ?)`,
      `ev_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      existing.id,
      req.user.firm_role ? `${req.user.name} (${req.user.firm_role})` : req.user.name,
      blockerChanged && nextBlocker ? 'Case On Hold / Blocker Noted' : 'Case Progress Updated',
      parts.join(' · '),
      now
    );
  }

  await logAudit(req.user, 'case.updated', 'case', existing.id, `Updated case status=${nextStatus}, archived=${Boolean(nextArchived)}`, existing.firm_id);

  const io = getIO();
  if (io) {
    if (existing.firm_id) io.to(`firm:${existing.firm_id}`).emit('firm:updated', { caseId: existing.id });
    if (existing.customer_id && !String(existing.customer_id).startsWith('ext_')) {
      io.to(`user:${existing.customer_id}`).emit('firm:updated', { caseId: existing.id });
    }
    if (existing.client_email) {
      const matchedCust = await db.get(`SELECT id FROM users WHERE role = 'customer' AND LOWER(email) = LOWER(?)`, existing.client_email.trim());
      if (matchedCust?.id) io.to(`user:${matchedCust.id}`).emit('firm:updated', { caseId: existing.id });
    }
    if (existing.lawyer_id) io.to(`user:${existing.lawyer_id}`).emit('firm:updated', { caseId: existing.id });
  }
  const updated = await db.get('SELECT * FROM cases WHERE id = ?', existing.id);
  res.json({ success: true, case: await hydrateCase(updated, req.user) });
}));

// Soft-delete case (undoable via POST /:id/restore)
router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Case not found' });
  const isOwnerClient = req.user.role === 'customer' && existing.customer_id === req.user.id;
  if (!canManageCase(req.user) && !isOwnerClient) {
    return res.status(403).json({ error: 'Access denied to delete this case.' });
  }
  if (!(await canUserAccessCase(req.user, existing))) return res.status(403).json({ error: 'Access denied to this case.' });

  const now = new Date().toISOString();
  await db.run('UPDATE cases SET deleted_at = ? WHERE id = ?', now, existing.id);
  await logAudit(req.user, 'case.deleted', 'case', existing.id, `Soft-deleted case "${existing.title}"`, existing.firm_id);

  const io = getIO();
  if (io && existing.firm_id) io.to(`firm:${existing.firm_id}`).emit('firm:updated', { caseId: existing.id });
  res.json({ success: true, id: existing.id, deleted_at: now });
}));

router.post('/:id/restore', requireAuth, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Case not found' });
  const isOwnerClient = req.user.role === 'customer' && existing.customer_id === req.user.id;
  if (!canManageCase(req.user) && !isOwnerClient) {
    return res.status(403).json({ error: 'Access denied to restore this case.' });
  }
  if (!(await canUserAccessCase(req.user, existing))) return res.status(403).json({ error: 'Access denied to this case.' });

  await db.run('UPDATE cases SET deleted_at = NULL WHERE id = ?', existing.id);
  await logAudit(req.user, 'case.restored', 'case', existing.id, `Restored case "${existing.title}"`, existing.firm_id);

  const updated = await db.get('SELECT * FROM cases WHERE id = ?', existing.id);
  const io = getIO();
  if (io && existing.firm_id) io.to(`firm:${existing.firm_id}`).emit('firm:updated', { caseId: existing.id });
  res.json({ success: true, case: await hydrateCase(updated, req.user) });
}));

router.post('/:id/events', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const item = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  if (!item) return res.status(404).json({ error: 'Case not found' });
  if (!(await canUserAccessCase(user, item))) return res.status(403).json({ error: 'Access denied to this case.' });

  const { action, details, event_type, is_internal } = req.body;
  const internalFlag = (user.role === 'lawyer' || user.role === 'admin') && is_internal ? 1 : 0;
  const ev = {
    id: `ev_${Date.now()}`,
    case_id: item.id,
    actor: user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
    event_type: event_type || 'milestone',
    action: action || 'Procedural Update',
    details: details || '',
    is_internal: internalFlag,
    is_archived: 0,
    timestamp: new Date().toISOString()
  };

  await db.run(
    `INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, is_archived, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    ev.id, ev.case_id, ev.actor, ev.event_type, ev.action, ev.details, ev.is_internal, ev.timestamp
  );

  await logAudit(user, 'case_event.created', 'case_event', ev.id, `Added event "${ev.action}" to case ${item.id}`, item.firm_id);
  const updated = await db.get('SELECT * FROM cases WHERE id = ?', item.id);
  res.status(201).json({ event: ev, case: await hydrateCase(updated, user) });
}));

router.patch('/:id/events/:eventId', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const item = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  if (!item) return res.status(404).json({ error: 'Case not found' });
  const isOwnerClient = user.role === 'customer' && item.customer_id === user.id;
  if (!canManageCase(user) && !isOwnerClient) return res.status(403).json({ error: 'Access denied to edit timeline entries.' });
  if (!(await canUserAccessCase(user, item))) return res.status(403).json({ error: 'Access denied to this case.' });

  const ev = await db.get('SELECT * FROM case_events WHERE id = ? AND case_id = ?', req.params.eventId, item.id);
  if (!ev) return res.status(404).json({ error: 'Timeline entry not found' });
  if (isOwnerClient && ev.is_internal) return res.status(403).json({ error: 'Confidential lawyer notes cannot be edited by clients.' });

  const { action, details, is_internal, is_archived } = req.body;
  const now = new Date().toISOString();
  const nextArchived = is_archived !== undefined ? (is_archived ? 1 : 0) : ev.is_archived;
  const archivedAt = is_archived !== undefined ? (is_archived ? now : null) : ev.archived_at;
  const nextInternal = user.role === 'lawyer' && is_internal !== undefined ? (is_internal ? 1 : 0) : ev.is_internal;

  await db.run(
    `UPDATE case_events
     SET action = ?, details = ?, is_internal = ?, is_archived = ?, archived_at = ?, updated_at = ?
     WHERE id = ?`,
    action !== undefined ? action : ev.action,
    details !== undefined ? details : ev.details,
    nextInternal,
    nextArchived,
    archivedAt,
    now,
    ev.id
  );

  await logAudit(user, 'case_event.updated', 'case_event', ev.id, `Updated event (archived=${Boolean(nextArchived)})`, item.firm_id);
  const updated = await db.get('SELECT * FROM cases WHERE id = ?', item.id);
  res.json({ success: true, case: await hydrateCase(updated, user) });
}));

router.delete('/:id/events/:eventId', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const item = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  if (!item) return res.status(404).json({ error: 'Case not found' });
  const isOwnerClient = user.role === 'customer' && item.customer_id === user.id;
  if (!canManageCase(user) && !isOwnerClient) return res.status(403).json({ error: 'Access denied to delete timeline entries.' });
  if (!(await canUserAccessCase(user, item))) return res.status(403).json({ error: 'Access denied to this case.' });

  const ev = await db.get('SELECT * FROM case_events WHERE id = ? AND case_id = ?', req.params.eventId, item.id);
  if (!ev) return res.status(404).json({ error: 'Timeline entry not found' });
  if (isOwnerClient && ev.is_internal) return res.status(403).json({ error: 'Confidential lawyer notes cannot be deleted by clients.' });

  const now = new Date().toISOString();
  await db.run('UPDATE case_events SET deleted_at = ? WHERE id = ?', now, ev.id);
  await logAudit(user, 'case_event.deleted', 'case_event', ev.id, `Soft-deleted event "${ev.action}"`, item.firm_id);

  const updated = await db.get('SELECT * FROM cases WHERE id = ?', item.id);
  res.json({ success: true, deleted_event_id: ev.id, case: await hydrateCase(updated, user) });
}));

router.post('/:id/events/:eventId/restore', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const item = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  if (!item) return res.status(404).json({ error: 'Case not found' });
  const isOwnerClient = user.role === 'customer' && item.customer_id === user.id;
  if (!canManageCase(user) && !isOwnerClient) return res.status(403).json({ error: 'Access denied to restore timeline entries.' });
  if (!(await canUserAccessCase(user, item))) return res.status(403).json({ error: 'Access denied to this case.' });

  await db.run('UPDATE case_events SET deleted_at = NULL WHERE id = ? AND case_id = ?', req.params.eventId, item.id);
  await logAudit(user, 'case_event.restored', 'case_event', req.params.eventId, 'Restored timeline entry', item.firm_id);

  const updated = await db.get('SELECT * FROM cases WHERE id = ?', item.id);
  res.json({ success: true, case: await hydrateCase(updated, user) });
}));

router.post('/:id/notes', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const item = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  if (!item) return res.status(404).json({ error: 'Case not found' });
  if (!(await canUserAccessCase(user, item))) return res.status(403).json({ error: 'Access denied to this case.' });

  const { title, note, is_internal } = req.body;
  if (!note) return res.status(400).json({ error: 'Note content is required' });

  const internalFlag = (user.role === 'lawyer' || user.role === 'admin') && is_internal ? 1 : 0;
  const ev = {
    id: `ev_${Date.now()}`,
    case_id: item.id,
    actor: user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
    event_type: internalFlag ? 'internal_note' : 'note',
    action: title ? `${internalFlag ? '[Internal] ' : ''}Note: ${title}` : (internalFlag ? '[Internal] Counsel Note' : 'Counsel Consultation Note'),
    details: note,
    is_internal: internalFlag,
    is_archived: 0,
    timestamp: new Date().toISOString()
  };

  await db.run(
    `INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, is_archived, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    ev.id, ev.case_id, ev.actor, ev.event_type, ev.action, ev.details, ev.is_internal, ev.timestamp
  );

  await logAudit(user, 'case_note.created', 'case_event', ev.id, `Added ${internalFlag ? 'confidential ' : ''}note to case ${item.id}`, item.firm_id);
  const updated = await db.get('SELECT * FROM cases WHERE id = ?', item.id);
  res.status(201).json({ success: true, event: ev, case: await hydrateCase(updated, user) });
}));

export default router;
