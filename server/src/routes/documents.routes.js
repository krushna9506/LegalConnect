import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import multer from 'multer';
import { db, UPLOADS_DIR, isPostgres, saveFileBlob, getFileBlob } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { canUserAccessDocument, canUserAccessCase, hasAppointmentConnection } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';
import { logAudit } from '../services/audit.js';

const router = Router();

// Memory storage works on BOTH stateless cloud (PostgreSQL BYTEA) & local disk seamlessly
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Confidential legal documents cannot be viewed by platform administrators.' });
  }
  const includeDeleted = req.query.include_deleted === 'true' && user.role === 'lawyer';
  const allDocs = await db.all(
    includeDeleted
      ? 'SELECT * FROM documents ORDER BY uploaded_at DESC'
      : 'SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY uploaded_at DESC'
  );
  const docs = [];
  for (const d of allDocs) {
    if (await canUserAccessDocument(user, d)) {
      docs.push({ ...d, is_archived: Boolean(d.is_archived), shared_with: JSON.parse(d.shared_with_json || '[]') });
    }
  }

  res.json({ documents: docs });
}));

router.post('/upload', requireAuth, upload.single('file'), asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Platform administrators cannot upload documents into private vaults.' });
  }
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'No file uploaded' });

  const { title, case_id, share_with_lawyer_id } = req.body;
  if (case_id) {
    const c = await db.get('SELECT * FROM cases WHERE id = ?', case_id);
    if (!c || !(await canUserAccessCase(user, c))) {
      return res.status(403).json({ error: 'Access denied to attach documents to this case.' });
    }
  }

  let docFirmId = user.practice_type === 'firm' && user.firm_id ? user.firm_id : null;

  if (share_with_lawyer_id) {
    if (!(await hasAppointmentConnection(user.id, share_with_lawyer_id))) {
      return res.status(403).json({ error: 'Consultation or matter connection required before sharing documents with this user.' });
    }
    if (!docFirmId) {
      const targetLawyer = await db.get('SELECT firm_id FROM lawyer_profiles WHERE user_id = ?', share_with_lawyer_id);
      if (targetLawyer && targetLawyer.firm_id) docFirmId = targetLawyer.firm_id;
    }
  }

  const ext = path.extname(file.originalname).replace('.', '').toUpperCase() || 'FILE';
  const docId = `doc_${Date.now()}`;
  const now = new Date().toISOString();
  const sharedWith = share_with_lawyer_id ? [share_with_lawyer_id] : [];

  let storedPath = `db://${docId}`;
  if (!isPostgres) {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    storedPath = path.join(UPLOADS_DIR, `${Date.now()}_${safeName}`);
    fs.writeFileSync(storedPath, file.buffer);
  }

  await db.run(
    `INSERT INTO documents (id, title, file_name, stored_path, mime_type, size_bytes, size_formatted, file_type, owner_id, owner_name, case_id, firm_id, shared_with_json, uploaded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    docId, title || file.originalname, file.originalname, storedPath,
    file.mimetype || 'application/octet-stream', file.size, formatBytes(file.size),
    ext, user.id, user.name, case_id || null, docFirmId, JSON.stringify(sharedWith), now
  );

  // Store binary content inside database so files persist forever across stateless free-tier restarts
  await saveFileBlob(docId, file.buffer);

  const io = getIO();
  if (share_with_lawyer_id && share_with_lawyer_id !== user.id) {
    await createNotification(share_with_lawyer_id, 'document', 'Document Shared With You', `${user.name} uploaded "${title || file.originalname}".`, 'documents');
    if (io) io.to(`user:${share_with_lawyer_id}`).emit('document:uploaded', { docId });
  }
  if (io && docFirmId) io.to(`firm:${docFirmId}`).emit('document:uploaded', { docId });

  const doc = await db.get('SELECT * FROM documents WHERE id = ?', docId);
  res.status(201).json({ document: { ...doc, shared_with: sharedWith } });
}));

router.get('/:id/download', requireAuth, asyncHandler(async (req, res) => {
  const doc = await db.get('SELECT * FROM documents WHERE id = ?', req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  if (!(await canUserAccessDocument(req.user, doc))) {
    return res.status(403).json({ error: 'Access denied to this confidential document.' });
  }

  const blob = await getFileBlob(doc.id);
  if (blob) {
    res.setHeader('Content-Disposition', `attachment; filename="${doc.file_name || doc.title || 'document'}"`);
    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    return res.send(blob);
  }

  if (doc.stored_path && fs.existsSync(doc.stored_path)) {
    return res.download(doc.stored_path, doc.file_name || doc.title);
  }

  res.setHeader('Content-Disposition', `attachment; filename="${doc.title || 'document.txt'}"`);
  res.type('text/plain').send(`LegalConnect Saved File\nDocument: ${doc.title}\nUploaded by: ${doc.owner_name}\nUploaded at: ${doc.uploaded_at}\n`);
}));

router.patch('/:id', requireAuth, asyncHandler(async (req, res) => {
  const doc = await db.get('SELECT * FROM documents WHERE id = ?', req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  if (!(await canUserAccessDocument(req.user, doc))) {
    return res.status(403).json({ error: 'Access denied to this document.' });
  }

  const { title, is_archived } = req.body;
  const now = new Date().toISOString();
  const nextArchived = is_archived !== undefined ? (is_archived ? 1 : 0) : doc.is_archived;
  const archivedAt = is_archived !== undefined ? (is_archived ? now : null) : doc.archived_at;

  await db.run(
    'UPDATE documents SET title = ?, is_archived = ?, archived_at = ? WHERE id = ?',
    title !== undefined ? title.trim() : doc.title,
    nextArchived,
    archivedAt,
    doc.id
  );
  await logAudit(req.user, 'document.updated', 'document', doc.id, `Updated doc (archived=${Boolean(nextArchived)})`, doc.firm_id);
  const updated = await db.get('SELECT * FROM documents WHERE id = ?', doc.id);
  res.json({ success: true, document: { ...updated, is_archived: Boolean(updated.is_archived), shared_with: JSON.parse(updated.shared_with_json || '[]') } });
}));

router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const doc = await db.get('SELECT * FROM documents WHERE id = ?', req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  if (!(await canUserAccessDocument(req.user, doc))) {
    return res.status(403).json({ error: 'Access denied to delete this document.' });
  }
  const now = new Date().toISOString();
  await db.run('UPDATE documents SET deleted_at = ? WHERE id = ?', now, doc.id);
  await logAudit(req.user, 'document.deleted', 'document', doc.id, `Soft-deleted "${doc.title}"`, doc.firm_id);
  res.json({ success: true, id: doc.id, deleted_at: now });
}));

router.post('/:id/restore', requireAuth, asyncHandler(async (req, res) => {
  const doc = await db.get('SELECT * FROM documents WHERE id = ?', req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  if (!(await canUserAccessDocument(req.user, doc))) {
    return res.status(403).json({ error: 'Access denied to restore this document.' });
  }
  await db.run('UPDATE documents SET deleted_at = NULL WHERE id = ?', doc.id);
  await logAudit(req.user, 'document.restored', 'document', doc.id, `Restored "${doc.title}"`, doc.firm_id);
  const updated = await db.get('SELECT * FROM documents WHERE id = ?', doc.id);
  res.json({ success: true, document: { ...updated, is_archived: Boolean(updated.is_archived), shared_with: JSON.parse(updated.shared_with_json || '[]') } });
}));

export default router;
