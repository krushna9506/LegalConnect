import './config/env.js';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import path from 'node:path';
import { Server as SocketIOServer } from 'socket.io';
import { PORT, CORS_ORIGIN, CLIENT_DIST_PATH } from './config/env.js';
import { sqlite } from './db/database.js';
import { canUserAccessCase } from './utils/permissions.js';
import { requireAuth } from './middleware/auth.middleware.js';
import { setupSocketServer } from './realtime/socket.js';

import authRoutes from './routes/auth.routes.js';
import lawyersRoutes from './routes/lawyers.routes.js';
import appointmentsRoutes from './routes/appointments.routes.js';
import firmsRoutes from './routes/firms.routes.js';
import tasksRoutes from './routes/tasks.routes.js';
import casesRoutes from './routes/cases.routes.js';
import messagesRoutes from './routes/messages.routes.js';
import documentsRoutes from './routes/documents.routes.js';
import billingRoutes from './routes/billing.routes.js';
import adminRoutes from './routes/admin.routes.js';
import aiRoutes from './routes/ai.routes.js';
import complaintsRoutes from './routes/complaints.routes.js';

const app = express();
app.set('trust proxy', 1);
const httpServer = http.createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: { origin: CORS_ORIGIN, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }
});

setupSocketServer(io);

app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json({ limit: '5mb' }));

// Health
app.get('/api/health', (_req, res) => {
  const counts = {
    users: sqlite.prepare('SELECT COUNT(*) as c FROM users').get().c,
    firms: sqlite.prepare('SELECT COUNT(*) as c FROM firms').get().c,
    cases: sqlite.prepare('SELECT COUNT(*) as c FROM cases').get().c
  };
  res.json({
    status: 'ok',
    service: 'LegalConnect API',
    version: '2.0.0',
    database: 'SQLite (Persistent)',
    realtime: 'Socket.IO + WebRTC',
    counts,
    timestamp: new Date().toISOString()
  });
});

// Connected Clients for Lawyer Directory (strictly role, firm & ethical-wall scoped)
app.get('/api/v1/clients/connected', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer' || user.status !== 'active') return res.json({ clients: [] });

  const accessibleCaseIds = sqlite
    .prepare('SELECT * FROM cases')
    .all()
    .filter((c) => canUserAccessCase(user, c))
    .map((c) => c.customer_id);

  let apptClientIds = [];
  if (user.practice_type === 'firm' && user.firm_id && user.firm_role === 'Managing Partner') {
    apptClientIds = sqlite
      .prepare(`SELECT DISTINCT customer_id FROM appointments WHERE (firm_id = ? OR lawyer_id = ?) AND status IN ('confirmed', 'completed')`)
      .all(user.firm_id, user.id)
      .map((r) => r.customer_id);
  } else {
    apptClientIds = sqlite
      .prepare(`SELECT DISTINCT customer_id FROM appointments WHERE lawyer_id = ? AND status IN ('confirmed', 'completed')`)
      .all(user.id)
      .map((r) => r.customer_id);
  }

  const allowedIds = Array.from(new Set([...accessibleCaseIds, ...apptClientIds]));
  if (allowedIds.length === 0) return res.json({ clients: [] });

  const placeholders = allowedIds.map(() => '?').join(', ');
  const clientRows = sqlite
    .prepare(`SELECT id, name, email, phone FROM users WHERE role = 'customer' AND id IN (${placeholders})`)
    .all(...allowedIds);
  res.json({ clients: clientRows });
});

// Notifications
app.get('/api/v1/notifications', requireAuth, (req, res) => {
  const rows = sqlite.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(req.user.id);
  res.json({ notifications: rows.map(n => ({ ...n, is_read: Boolean(n.is_read) })) });
});
app.post('/api/v1/notifications/read-all', requireAuth, (req, res) => {
  sqlite.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ success: true });
});
app.post('/api/v1/notifications/:id/read', requireAuth, (req, res) => {
  sqlite.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ success: true });
});

// Modular Domain Routers
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/lawyers', lawyersRoutes);
app.use('/api/v1/appointments', appointmentsRoutes);
app.use('/api/v1/firms', firmsRoutes);
app.use('/api/v1/tasks', tasksRoutes);
app.use('/api/v1/cases', casesRoutes);
app.use('/api/v1/conversations', messagesRoutes);
app.use('/api/v1/documents', documentsRoutes);
app.use('/api/v1/payments', billingRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1/complaints', complaintsRoutes);

// Static SPA (if built locally or in unified Render deploy; falls back cleanly to API JSON status when deployed backend-only)
const INDEX_HTML_PATH = path.join(CLIENT_DIST_PATH, 'index.html');
if (fs.existsSync(CLIENT_DIST_PATH)) {
  app.use(express.static(CLIENT_DIST_PATH));
}
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
  if (fs.existsSync(INDEX_HTML_PATH)) {
    return res.sendFile(INDEX_HTML_PATH);
  }
  return res.json({ status: 'ok', service: 'LegalConnect Backend API', health: '/api/health' });
});

const server = httpServer.listen(PORT, () => {
  console.log(`LegalConnect Unified Server (Modular SQLite + Socket.IO) running at http://localhost:${PORT}`);
});

const shutdown = (signal) => {
  console.log(`${signal} received: closing LegalConnect HTTP & Socket servers...`);
  io.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
