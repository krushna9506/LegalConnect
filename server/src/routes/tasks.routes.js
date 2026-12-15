import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { canUserAccessCase } from '../utils/permissions.js';
import { canAccessTask, canAssignTaskTo } from '../utils/access-control.js';
import { createNotification, getIO } from '../services/notifications.js';
import { logAudit } from '../services/audit.js';

const router = Router();
const TASK_STATUSES = new Set(['todo', 'in_progress', 'review', 'completed']);
const TASK_PRIORITIES = new Set(['low', 'medium', 'high', 'urgent']);

async function authorizeTask(user, task, action) {
  const taskCase = task.case_id
    ? await db.get('SELECT * FROM cases WHERE id = ?', task.case_id)
    : null;
  const hasCaseAccess = Boolean(taskCase && await canUserAccessCase(user, taskCase));
  return {
    allowed: canAccessTask(user, task, hasCaseAccess, action),
    taskCase
  };
}

function emitTaskUpdated(task) {
  const io = getIO();
  if (!io) return;

  const userIds = new Set([task.created_by_id, task.assigned_to_id].filter(Boolean));
  for (const userId of userIds) {
    io.to(`user:${userId}`).emit('task:updated', { taskId: task.id });
  }
  if (task.firm_id) io.to(`firm:${task.firm_id}`).emit('task:updated', { taskId: task.id });
}

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const includeDeleted = req.query.include_deleted === 'true' && (user.role === 'admin' || user.role === 'lawyer');
  const delCond = includeDeleted ? '' : 'AND deleted_at IS NULL';
  const delCondT = includeDeleted ? '' : 'AND t.deleted_at IS NULL';

  let rawRows = [];
  if (user.role === 'admin') {
    rawRows = await db.all(`SELECT * FROM tasks WHERE 1=1 ${delCond} ORDER BY created_at DESC`);
  } else if (user.role === 'lawyer' && user.practice_type === 'firm' && user.firm_id) {
    rawRows = await db.all(
      `SELECT * FROM tasks WHERE (firm_id = ? OR created_by_id = ? OR assigned_to_id = ?) ${delCond} ORDER BY created_at DESC`,
      user.firm_id, user.id, user.id
    );
  } else if (user.role === 'lawyer') {
    rawRows = await db.all(
      `SELECT t.* FROM tasks t
       LEFT JOIN cases c ON c.id = t.case_id
       WHERE (t.created_by_id = ? OR t.assigned_to_id = ? OR c.lawyer_id = ?) ${delCondT}
       ORDER BY t.created_at DESC`,
      user.id, user.id, user.id
    );
  } else if (user.role === 'customer') {
    rawRows = await db.all(
      `SELECT t.* FROM tasks t
       LEFT JOIN cases c ON c.id = t.case_id
       WHERE (t.created_by_id = ? OR c.customer_id = ?) AND t.is_client_visible = 1 ${delCondT}
       ORDER BY t.created_at DESC`,
      user.id, user.id
    );
  } else {
    return res.status(403).json({ error: 'Task access is restricted.' });
  }

  const rows = [];
  for (const task of rawRows) {
    const { allowed } = await authorizeTask(user, task, 'read');
    if (allowed) rows.push(task);
  }
  res.json({ tasks: rows });
}));

router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'customer' && user.role !== 'lawyer' && user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { case_id, title, description, priority, assigned_to_id, due_date, status, is_client_visible } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: 'Task title is required' });
  if (status !== undefined && !TASK_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Invalid task status.' });
  }
  if (priority !== undefined && !TASK_PRIORITIES.has(priority)) {
    return res.status(400).json({ error: 'Invalid task priority.' });
  }

  let taskCase = null;
  let firmId = user.role === 'lawyer' && user.practice_type === 'firm' ? user.firm_id || null : null;
  if (case_id) {
    taskCase = await db.get('SELECT * FROM cases WHERE id = ?', case_id);
    if (!taskCase || !(await canUserAccessCase(user, taskCase))) {
      return res.status(403).json({ error: 'Access denied to this case.' });
    }
    if (taskCase.firm_id) firmId = taskCase.firm_id;
  }

  let assigneeName = null;
  if (assigned_to_id) {
    const assignee = await db.get(
      'SELECT id, name, role, firm_id, firm_role, practice_type FROM users WHERE id = ?',
      assigned_to_id
    );
    if (!assignee) return res.status(404).json({ error: 'Assignee user not found.' });
    const assigneeCanAccessCase = !taskCase || await canUserAccessCase(assignee, taskCase);
    if (!canAssignTaskTo(user, assignee, assigneeCanAccessCase)) {
      return res.status(403).json({ error: 'Cannot assign tasks outside your law firm.' });
    }
    assigneeName = assignee.name;
  }

  const clientVisible = user.role === 'lawyer' && is_client_visible === false ? 0 : 1;
  const task = {
    id: `task_${Date.now()}`,
    case_id: case_id || null,
    firm_id: firmId,
    title: title.trim(),
    description: description || '',
    status: status || 'todo',
    priority: priority || 'medium',
    is_client_visible: clientVisible,
    assigned_to_id: assigned_to_id || null,
    assigned_to_name: assigneeName,
    created_by_id: user.id,
    due_date: due_date || null,
    created_at: new Date().toISOString()
  };

  await db.run(
    `INSERT INTO tasks (id, case_id, firm_id, title, description, status, priority, is_client_visible, assigned_to_id, assigned_to_name, created_by_id, due_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    task.id, task.case_id, task.firm_id, task.title, task.description, task.status,
    task.priority, task.is_client_visible, task.assigned_to_id, task.assigned_to_name, task.created_by_id, task.due_date, task.created_at
  );

  if (task.assigned_to_id && task.assigned_to_id !== user.id) {
    await createNotification(task.assigned_to_id, 'task', 'New Task Assigned', `${user.name} assigned "${task.title}" to you.`, firmId ? 'firm' : 'cases');
  }
  emitTaskUpdated(task);

  res.status(201).json({ success: true, task });
}));

router.patch('/:id', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const existing = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Task not found' });

  const { allowed, taskCase } = await authorizeTask(user, existing, 'write');
  if (!allowed) return res.status(403).json({ error: 'Access denied to this task.' });

  const { status, priority, assigned_to_id, title, description, due_date } = req.body;
  if (status !== undefined && !TASK_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Invalid task status.' });
  }
  if (priority !== undefined && !TASK_PRIORITIES.has(priority)) {
    return res.status(400).json({ error: 'Invalid task priority.' });
  }

  const assigneeId = assigned_to_id !== undefined ? assigned_to_id : existing.assigned_to_id;
  let assigneeName = existing.assigned_to_name;
  if (assigned_to_id !== undefined) {
    const assignee = assigned_to_id
      ? await db.get('SELECT id, name, role, firm_id, firm_role, practice_type FROM users WHERE id = ?', assigned_to_id)
      : null;
    if (assigned_to_id && !assignee) return res.status(404).json({ error: 'Assignee user not found.' });
    const assigneeCanAccessCase = !taskCase || !assignee || await canUserAccessCase(assignee, taskCase);
    if (assignee && !canAssignTaskTo(user, assignee, assigneeCanAccessCase)) {
      return res.status(403).json({ error: 'Cannot assign tasks outside your law firm.' });
    }
    assigneeName = assignee ? assignee.name : null;
  }

  await db.run(
    `UPDATE tasks
     SET title = ?, description = ?, status = ?, priority = ?, assigned_to_id = ?, assigned_to_name = ?, due_date = ?
     WHERE id = ?`,
    title ?? existing.title,
    description ?? existing.description,
    status ?? existing.status,
    priority ?? existing.priority,
    assigneeId,
    assigneeName,
    due_date !== undefined ? due_date : existing.due_date,
    existing.id
  );

  const updated = await db.get('SELECT * FROM tasks WHERE id = ?', existing.id);
  emitTaskUpdated(updated);
  res.json({ success: true, task: updated });
}));

router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const existing = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Task not found' });

  const { allowed } = await authorizeTask(user, existing, 'write');
  if (!allowed) return res.status(403).json({ error: 'Access denied to delete this task.' });

  const now = new Date().toISOString();
  await db.run('UPDATE tasks SET deleted_at = ? WHERE id = ?', now, existing.id);
  await logAudit(user, 'task.deleted', 'task', existing.id, `Soft-deleted task "${existing.title}"`, existing.firm_id);
  emitTaskUpdated(existing);
  res.json({ success: true, id: existing.id, deleted_at: now });
}));

router.post('/:id/restore', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const existing = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Task not found' });

  const { allowed } = await authorizeTask(user, existing, 'write');
  if (!allowed) return res.status(403).json({ error: 'Access denied to restore this task.' });

  await db.run('UPDATE tasks SET deleted_at = NULL WHERE id = ?', existing.id);
  await logAudit(user, 'task.restored', 'task', existing.id, `Restored task "${existing.title}"`, existing.firm_id);
  const updated = await db.get('SELECT * FROM tasks WHERE id = ?', existing.id);
  emitTaskUpdated(updated);
  res.json({ success: true, task: updated });
}));

export default router;
