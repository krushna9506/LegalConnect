import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { canUserAccessCase } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';

const router = Router();

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  let rows = [];
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Private case tasks are confidential.' });
  } else if (user.role === 'lawyer' && user.practice_type === 'firm' && user.firm_id) {
    const rawRows = await db.all(
      'SELECT * FROM tasks WHERE firm_id = ? OR created_by_id = ? OR assigned_to_id = ? ORDER BY created_at DESC',
      user.firm_id, user.id, user.id
    );
    for (const t of rawRows) {
      if (!t.case_id) {
        rows.push(t);
        continue;
      }
      const c = await db.get('SELECT * FROM cases WHERE id = ?', t.case_id);
      if (!c || await canUserAccessCase(user, c)) {
        rows.push(t);
      }
    }
  } else if (user.role === 'lawyer') {
    rows = await db.all(
      `SELECT t.* FROM tasks t
       LEFT JOIN cases c ON c.id = t.case_id
       WHERE t.created_by_id = ? OR t.assigned_to_id = ? OR c.lawyer_id = ?
       ORDER BY t.created_at DESC`,
      user.id, user.id, user.id
    );
  } else {
    rows = await db.all(
      `SELECT t.* FROM tasks t
       LEFT JOIN cases c ON c.id = t.case_id
       WHERE (t.created_by_id = ? OR c.customer_id = ?) AND t.is_client_visible = 1
       ORDER BY t.created_at DESC`,
      user.id, user.id
    );
  }
  res.json({ tasks: rows });
}));

router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role === 'admin') return res.status(403).json({ error: 'Admins cannot manage case tasks.' });
  const { case_id, title, description, priority, assigned_to_id, due_date, status, is_client_visible } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: 'Task title is required' });

  let firmId = user.firm_id || null;
  if (case_id) {
    const c = await db.get('SELECT * FROM cases WHERE id = ?', case_id);
    if (!c || !(await canUserAccessCase(user, c))) return res.status(403).json({ error: 'Access denied to this case.' });
    if (c.firm_id) firmId = c.firm_id;
  }

  let assigneeName = null;
  if (assigned_to_id) {
    const u = await db.get('SELECT id, name, firm_id FROM users WHERE id = ?', assigned_to_id);
    if (!u) return res.status(404).json({ error: 'Assignee user not found.' });
    if (u.id !== user.id && (!user.firm_id || u.firm_id !== user.firm_id)) {
      return res.status(403).json({ error: 'Cannot assign tasks outside your law firm.' });
    }
    assigneeName = u.name;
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
  const io = getIO();
  if (io && firmId) io.to(`firm:${firmId}`).emit('task:updated', task);

  res.status(201).json({ success: true, task });
}));

router.patch('/:id', requireAuth, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Task not found' });

  if (existing.case_id) {
    const c = await db.get('SELECT * FROM cases WHERE id = ?', existing.case_id);
    if (c && !(await canUserAccessCase(req.user, c))) return res.status(403).json({ error: 'Access denied' });
  } else if (existing.firm_id && req.user.firm_id !== existing.firm_id && existing.created_by_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const { status, priority, assigned_to_id, title, description, due_date } = req.body;
  const assigneeId = assigned_to_id !== undefined ? assigned_to_id : existing.assigned_to_id;
  let assigneeName = existing.assigned_to_name;
  if (assigned_to_id !== undefined) {
    const u = assigned_to_id ? await db.get('SELECT name FROM users WHERE id = ?', assigned_to_id) : null;
    assigneeName = u ? u.name : null;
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
  const io = getIO();
  if (io && updated.firm_id) io.to(`firm:${updated.firm_id}`).emit('task:updated', updated);
  res.json({ success: true, task: updated });
}));

router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role === 'admin') return res.status(403).json({ error: 'Admins cannot delete practice tasks.' });
  const existing = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Task not found' });

  if (existing.case_id) {
    const c = await db.get('SELECT * FROM cases WHERE id = ?', existing.case_id);
    if (c && !(await canUserAccessCase(user, c))) return res.status(403).json({ error: 'Access denied to this task.' });
    if (user.role === 'customer' && existing.created_by_id !== user.id) {
      return res.status(403).json({ error: 'Clients can only delete their own tasks.' });
    }
  } else {
    const isFirmSame = Boolean(user.firm_id && existing.firm_id === user.firm_id && user.role === 'lawyer');
    if (existing.created_by_id !== user.id && existing.assigned_to_id !== user.id && !isFirmSame) {
      return res.status(403).json({ error: 'Access denied to delete this task.' });
    }
  }

  await db.run('DELETE FROM tasks WHERE id = ?', existing.id);
  const io = getIO();
  if (io && existing.firm_id) io.to(`firm:${existing.firm_id}`).emit('task:updated', { id: existing.id, deleted: true });
  res.json({ success: true });
}));

export default router;
