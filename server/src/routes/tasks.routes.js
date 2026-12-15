import { Router } from 'express';
import { sqlite } from '../db/database.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { canUserAccessCase } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  const user = req.user;
  let rows = [];
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Private case tasks are confidential.' });
  } else if (user.role === 'lawyer' && user.practice_type === 'firm' && user.firm_id) {
    rows = sqlite.prepare('SELECT * FROM tasks WHERE firm_id = ? OR created_by_id = ? OR assigned_to_id = ? ORDER BY created_at DESC')
      .all(user.firm_id, user.id, user.id);
    rows = rows.filter(t => {
      if (!t.case_id) return true;
      const c = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(t.case_id);
      return c ? canUserAccessCase(user, c) : true;
    });
  } else if (user.role === 'lawyer') {
    rows = sqlite.prepare(`
      SELECT t.* FROM tasks t
      LEFT JOIN cases c ON c.id = t.case_id
      WHERE t.created_by_id = ? OR t.assigned_to_id = ? OR c.lawyer_id = ?
      ORDER BY t.created_at DESC
    `).all(user.id, user.id, user.id);
  } else {
    rows = sqlite.prepare(`
      SELECT t.* FROM tasks t
      LEFT JOIN cases c ON c.id = t.case_id
      WHERE (t.created_by_id = ? OR c.customer_id = ?) AND t.is_client_visible = 1
      ORDER BY t.created_at DESC
    `).all(user.id, user.id);
  }
  res.json({ tasks: rows });
});

router.post('/', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role === 'admin') return res.status(403).json({ error: 'Admins cannot manage case tasks.' });
  const { case_id, title, description, priority, assigned_to_id, due_date, status, is_client_visible } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: 'Task title is required' });

  let firmId = user.firm_id || null;
  if (case_id) {
    const c = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(case_id);
    if (!c || !canUserAccessCase(user, c)) return res.status(403).json({ error: 'Access denied to this case.' });
    if (c.firm_id) firmId = c.firm_id;
  }

  let assigneeName = null;
  if (assigned_to_id) {
    const u = sqlite.prepare('SELECT id, name, firm_id FROM users WHERE id = ?').get(assigned_to_id);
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

  sqlite.prepare(`
    INSERT INTO tasks (id, case_id, firm_id, title, description, status, priority, is_client_visible, assigned_to_id, assigned_to_name, created_by_id, due_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    task.id, task.case_id, task.firm_id, task.title, task.description, task.status,
    task.priority, task.is_client_visible, task.assigned_to_id, task.assigned_to_name, task.created_by_id, task.due_date, task.created_at
  );

  if (task.assigned_to_id && task.assigned_to_id !== user.id) {
    createNotification(task.assigned_to_id, 'task', 'New Task Assigned', `${user.name} assigned "${task.title}" to you.`, firmId ? 'firm' : 'cases');
  }
  const io = getIO();
  if (io && firmId) io.to(`firm:${firmId}`).emit('task:updated', task);

  res.status(201).json({ success: true, task });
});

router.patch('/:id', requireAuth, (req, res) => {
  const existing = sqlite.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Task not found' });

  if (existing.case_id) {
    const c = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(existing.case_id);
    if (c && !canUserAccessCase(req.user, c)) return res.status(403).json({ error: 'Access denied' });
  } else if (existing.firm_id && req.user.firm_id !== existing.firm_id && existing.created_by_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const { status, priority, assigned_to_id, title, description, due_date } = req.body;
  let assigneeId = assigned_to_id !== undefined ? assigned_to_id : existing.assigned_to_id;
  let assigneeName = existing.assigned_to_name;
  if (assigned_to_id !== undefined) {
    const u = assigned_to_id ? sqlite.prepare('SELECT name FROM users WHERE id = ?').get(assigned_to_id) : null;
    assigneeName = u ? u.name : null;
  }

  sqlite.prepare(`
    UPDATE tasks
    SET title = ?, description = ?, status = ?, priority = ?, assigned_to_id = ?, assigned_to_name = ?, due_date = ?
    WHERE id = ?
  `).run(
    title ?? existing.title,
    description ?? existing.description,
    status ?? existing.status,
    priority ?? existing.priority,
    assigneeId,
    assigneeName,
    due_date !== undefined ? due_date : existing.due_date,
    existing.id
  );

  const updated = sqlite.prepare('SELECT * FROM tasks WHERE id = ?').get(existing.id);
  const io = getIO();
  if (io && updated.firm_id) io.to(`firm:${updated.firm_id}`).emit('task:updated', updated);
  res.json({ success: true, task: updated });
});

router.delete('/:id', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role === 'admin') return res.status(403).json({ error: 'Admins cannot delete practice tasks.' });
  const existing = sqlite.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Task not found' });

  if (existing.case_id) {
    const c = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(existing.case_id);
    if (c && !canUserAccessCase(user, c)) return res.status(403).json({ error: 'Access denied to this task.' });
    if (user.role === 'customer' && existing.created_by_id !== user.id) {
      return res.status(403).json({ error: 'Clients can only delete their own tasks.' });
    }
  } else {
    const isFirmSame = Boolean(user.firm_id && existing.firm_id === user.firm_id && user.role === 'lawyer');
    if (existing.created_by_id !== user.id && existing.assigned_to_id !== user.id && !isFirmSame) {
      return res.status(403).json({ error: 'Access denied to delete this task.' });
    }
  }

  sqlite.prepare('DELETE FROM tasks WHERE id = ?').run(existing.id);
  const io = getIO();
  if (io && existing.firm_id) io.to(`firm:${existing.firm_id}`).emit('task:updated', { id: existing.id, deleted: true });
  res.json({ success: true });
});

export default router;
