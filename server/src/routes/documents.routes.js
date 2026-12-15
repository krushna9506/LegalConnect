import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import multer from 'multer';
import { sqlite, UPLOADS_DIR } from '../db/database.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { canUserAccessDocument, canUserAccessCase, hasAppointmentConnection } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';

const router = Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}_${safeName}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 15 * 1024 * 1024 } });

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

router.get('/', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Confidential legal documents cannot be viewed by administrators.' });
  }

  const docs = sqlite.prepare('SELECT * FROM documents ORDER BY uploaded_at DESC')
    .all()
    .filter(d => canUserAccessDocument(user, d))
    .map(d => ({ ...d, shared_with: JSON.parse(d.shared_with_json || '[]') }));

  res.json({ documents: docs });
});

router.post('/upload', requireAuth, upload.single('file'), (req, res) => {
  const user = req.user;
  if (user.role === 'admin') return res.status(403).json({ error: 'Admins cannot upload documents into private vaults.' });
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'No file uploaded' });

  const { title, case_id, share_with_lawyer_id } = req.body;
  if (case_id) {
    const c = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(case_id);
    if (!c || !canUserAccessCase(user, c)) {
      return res.status(403).json({ error: 'Access denied to attach documents to this case.' });
    }
  }

  let docFirmId = user.practice_type === 'firm' && user.firm_id ? user.firm_id : null;

  if (share_with_lawyer_id) {
    if (!hasAppointmentConnection(user.id, share_with_lawyer_id)) {
      return res.status(403).json({ error: 'Consultation or matter connection required before sharing documents with this user.' });
    }
    if (!docFirmId) {
      const targetLawyer = sqlite.prepare('SELECT firm_id FROM lawyer_profiles WHERE user_id = ?').get(share_with_lawyer_id);
      if (targetLawyer && targetLawyer.firm_id) docFirmId = targetLawyer.firm_id;
    }
  }

  const ext = path.extname(file.originalname).replace('.', '').toUpperCase() || 'FILE';
  const docId = `doc_${Date.now()}`;
  const now = new Date().toISOString();
  const sharedWith = share_with_lawyer_id ? [share_with_lawyer_id] : [];

  sqlite.prepare(`
    INSERT INTO documents (id, title, file_name, stored_path, mime_type, size_bytes, size_formatted, file_type, owner_id, owner_name, case_id, firm_id, shared_with_json, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    docId, title || file.originalname, file.originalname, file.path,
    file.mimetype || 'application/octet-stream', file.size, formatBytes(file.size),
    ext, user.id, user.name, case_id || null, docFirmId, JSON.stringify(sharedWith), now
  );

  const io = getIO();
  if (share_with_lawyer_id && share_with_lawyer_id !== user.id) {
    createNotification(share_with_lawyer_id, 'document', 'Document Shared With You', `${user.name} uploaded "${title || file.originalname}".`, 'documents');
    if (io) io.to(`user:${share_with_lawyer_id}`).emit('document:uploaded', { docId });
  }
  if (io && docFirmId) io.to(`firm:${docFirmId}`).emit('document:uploaded', { docId });

  const doc = sqlite.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
  res.status(201).json({ document: { ...doc, shared_with: sharedWith } });
});

router.get('/:id/download', requireAuth, (req, res) => {
  const doc = sqlite.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  if (!canUserAccessDocument(req.user, doc)) {
    return res.status(403).json({ error: 'Access denied to this confidential document.' });
  }

  if (doc.stored_path && fs.existsSync(doc.stored_path)) {
    return res.download(doc.stored_path, doc.file_name || doc.title);
  }
  res.setHeader('Content-Disposition', `attachment; filename="${doc.title || 'document.txt'}"`);
  res.type('text/plain').send(`LegalConnect Encrypted Vault Record\nDocument: ${doc.title}\nUploaded by: ${doc.owner_name}\nUploaded at: ${doc.uploaded_at}\n`);
});

export default router;
