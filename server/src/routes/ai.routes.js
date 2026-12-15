import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { canUserAccessCase } from '../utils/permissions.js';
import { generateLegalAnalysis, runLegalChatbotQuery } from '../services/ai.js';
import { getIO } from '../services/notifications.js';

const router = Router();

async function canLawyerAccessSession(user, session) {
  if (!user || user.role !== 'lawyer' || !session) return false;
  if (session.case_id) {
    const caseRow = await db.get('SELECT * FROM cases WHERE id = ?', session.case_id);
    if (caseRow && !(await canUserAccessCase(user, caseRow))) {
      return false;
    }
  }
  if (session.lawyer_id === user.id) return true;
  if (
    session.scope === 'firm' &&
    user.practice_type === 'firm' &&
    user.firm_id &&
    session.firm_id === user.firm_id
  ) {
    return true;
  }
  return false;
}

async function hydrateSession(session) {
  const rawMsgs = await db.all(`SELECT * FROM ai_research_messages WHERE session_id = ? ORDER BY created_at ASC`, session.id);
  const msgs = rawMsgs.map((m) => ({
    ...m,
    detected_actions: JSON.parse(m.detected_actions_json || '[]')
  }));
  const linkedCase = session.case_id
    ? await db.get(`SELECT id, title, category, status FROM cases WHERE id = ?`, session.case_id)
    : null;
  return { ...session, linked_case: linkedCase, messages: msgs };
}

// Legacy quick case analyzer used inside CasesWorkspace
router.post('/analyze', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const { case_id, question } = req.body;
  if (!question || !String(question).trim()) {
    return res.status(400).json({ error: 'Question or prompt is required' });
  }

  let caseData = null;
  let docs = [];
  if (case_id) {
    const row = await db.get('SELECT * FROM cases WHERE id = ?', case_id);
    if (!row) return res.status(404).json({ error: 'Case not found' });
    if (!(await canUserAccessCase(user, row))) {
      return res.status(403).json({ error: 'Access denied to this case.' });
    }
    const events = await db.all('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC', row.id);
    caseData = { ...row, events };
    docs = await db.all('SELECT id, title FROM documents WHERE case_id = ?', row.id);
  }

  const result = await generateLegalAnalysis({
    question: String(question).trim(),
    caseData,
    documents: docs,
    userRole: user.role
  });

  res.json({ success: true, ...result });
}));

// List AI Research Sessions (Lawyers & Law Firms only)
router.get('/sessions', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') {
    return res.status(403).json({ error: 'LegalBot AI Research Workbench is exclusively for advocates and law firms.' });
  }

  const rows = await db.all(`SELECT * FROM ai_research_sessions ORDER BY updated_at DESC`);
  const sessions = [];
  for (const s of rows) {
    if (await canLawyerAccessSession(user, s)) {
      sessions.push(await hydrateSession(s));
    }
  }

  res.json({ sessions });
}));

// Create a new AI Research Session (optionally linked to a firm or case)
router.post('/sessions', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') {
    return res.status(403).json({ error: 'Only advocates and law firms can create legal research sessions.' });
  }

  const { title, case_id, scope } = req.body;
  if (case_id) {
    const caseRow = await db.get('SELECT * FROM cases WHERE id = ?', case_id);
    if (!caseRow || !(await canUserAccessCase(user, caseRow))) {
      return res.status(403).json({ error: 'Access denied to linked case matter.' });
    }
  }

  const finalScope = scope === 'firm' && user.practice_type === 'firm' && user.firm_id ? 'firm' : 'private';
  const now = new Date().toISOString();
  const sessId = `ai_sess_${Date.now()}`;

  await db.run(
    `INSERT INTO ai_research_sessions (id, lawyer_id, lawyer_name, firm_id, case_id, title, scope, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    sessId,
    user.id,
    user.name,
    user.practice_type === 'firm' ? user.firm_id : null,
    case_id || null,
    (title || 'New Legal Research Thread').trim(),
    finalScope,
    now,
    now
  );

  const created = await db.get(`SELECT * FROM ai_research_sessions WHERE id = ?`, sessId);
  const io = getIO();
  if (io && finalScope === 'firm' && user.firm_id) {
    io.to(`firm:${user.firm_id}`).emit('ai_research:updated', { sessionId: sessId });
  }
  res.status(201).json({ success: true, session: await hydrateSession(created) });
}));

// Query LegalBot inside a Research Session (supports Chat Query or Notice Drafter payload)
router.post('/sessions/:id/query', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') {
    return res.status(403).json({ error: 'LegalBot Research Service is restricted to verified advocates & law firms.' });
  }

  const session = await db.get(`SELECT * FROM ai_research_sessions WHERE id = ?`, req.params.id);
  if (!session) return res.status(404).json({ error: 'Research session not found.' });
  if (!(await canLawyerAccessSession(user, session))) {
    return res.status(403).json({ error: 'Access denied to this research session.' });
  }

  const { query, preferred_provider, notice_payload, case_id, scope } = req.body;
  const effectiveCaseId = case_id !== undefined ? case_id : session.case_id;
  if (effectiveCaseId) {
    const cCheck = await db.get('SELECT * FROM cases WHERE id = ?', effectiveCaseId);
    if (!cCheck || !(await canUserAccessCase(user, cCheck))) {
      return res.status(403).json({ error: 'Access denied to linked case matter.' });
    }
  }

  if (!notice_payload && (!query || !String(query).trim())) {
    return res.status(400).json({ error: 'Legal query or notice payload is required.' });
  }

  let caseData = null;
  let docs = [];
  if (effectiveCaseId) {
    const row = await db.get('SELECT * FROM cases WHERE id = ?', effectiveCaseId);
    if (row) {
      const events = await db.all('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC', row.id);
      caseData = { ...row, events };
      docs = await db.all('SELECT id, title FROM documents WHERE case_id = ?', row.id);
    }
  }

  const history = await db.all(`SELECT * FROM ai_research_messages WHERE session_id = ? ORDER BY created_at ASC`, session.id);

  const userDisplayPrompt = notice_payload
    ? `[Notice Drafter] ${notice_payload.noticeType}\nSender: ${notice_payload.senderName || '-'} | Recipient: ${notice_payload.recipientName || '-'}\nFacts: ${notice_payload.facts || '-'}`
    : String(query).trim();

  const nowUser = new Date().toISOString();
  const userMsgId = `ai_m_${Date.now()}_u`;
  await db.run(
    `INSERT INTO ai_research_messages (id, session_id, sender_role, sender_name, content, statute_citation, provider, detected_actions_json, created_at)
     VALUES (?, ?, 'user', ?, ?, NULL, NULL, '[]', ?)`,
    userMsgId, session.id, user.name, userDisplayPrompt, nowUser
  );

  const aiOut = await runLegalChatbotQuery({
    query: userDisplayPrompt,
    caseData,
    documents: docs,
    history,
    preferredProvider: preferred_provider || 'auto',
    noticePayload: notice_payload || null,
    lawyerName: user.name,
    firmName: user.firm_name
  });

  const nowBot = new Date(Date.now() + 1).toISOString();
  const botMsgId = `ai_m_${Date.now()}_a`;
  await db.run(
    `INSERT INTO ai_research_messages (id, session_id, sender_role, sender_name, content, statute_citation, provider, detected_actions_json, created_at)
     VALUES (?, ?, 'assistant', 'LegalBot Research AI', ?, ?, ?, ?, ?)`,
    botMsgId,
    session.id,
    aiOut.analysis,
    aiOut.statuteCitation || null,
    aiOut.provider,
    JSON.stringify(aiOut.detectedActions || []),
    nowBot
  );

  // Auto-title session from first query if still default
  const nextTitle =
    session.title === 'New Legal Research Thread'
      ? userDisplayPrompt.replace(/^\[Notice Drafter\]\s*/i, '').slice(0, 52)
      : session.title;
  const nextScope =
    scope === 'firm' && user.practice_type === 'firm' && user.firm_id
      ? 'firm'
      : scope === 'private'
      ? 'private'
      : session.scope;

  await db.run(
    `UPDATE ai_research_sessions SET case_id = ?, title = ?, scope = ?, updated_at = ? WHERE id = ?`,
    effectiveCaseId || null, nextTitle, nextScope, nowBot, session.id
  );

  const updatedRow = await db.get(`SELECT * FROM ai_research_sessions WHERE id = ?`, session.id);
  const updatedSession = await hydrateSession(updatedRow);

  const io = getIO();
  if (io && nextScope === 'firm' && user.firm_id) {
    io.to(`firm:${user.firm_id}`).emit('ai_research:updated', { sessionId: session.id });
  }

  res.json({ success: true, session: updatedSession, latest: aiOut });
}));

// Save an AI Research answer straight into a Case Matter's Counsel Notes
router.post('/sessions/:id/save-note', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') {
    return res.status(403).json({ error: 'Only advocates can save counsel notes.' });
  }

  const { case_id, title, content, is_internal } = req.body;
  if (!case_id || !content?.trim()) {
    return res.status(400).json({ error: 'Target Case Matter and research note content are required.' });
  }

  const caseRow = await db.get('SELECT * FROM cases WHERE id = ?', case_id);
  if (!caseRow || !(await canUserAccessCase(user, caseRow))) {
    return res.status(403).json({ error: 'Access denied to target case.' });
  }

  const now = new Date().toISOString();
  const evId = `ev_${Date.now()}`;
  await db.run(
    `INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, timestamp)
     VALUES (?, ?, ?, 'internal_note', ?, ?, ?, ?)`,
    evId,
    caseRow.id,
    user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
    is_internal !== false ? `[LegalBot Research] ${title || 'Statutory Memo'}` : `[Shared Research] ${title || 'Legal Memo'}`,
    content.trim(),
    is_internal !== false ? 1 : 0,
    now
  );

  const io = getIO();
  if (io && caseRow.firm_id) io.to(`firm:${caseRow.firm_id}`).emit('firm:updated', { caseId: caseRow.id });
  res.status(201).json({ success: true, event_id: evId });
}));

router.delete('/sessions/:id', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const session = await db.get(`SELECT * FROM ai_research_sessions WHERE id = ?`, req.params.id);
  if (!session) return res.status(404).json({ error: 'Research session not found.' });
  if (session.lawyer_id !== user.id) {
    return res.status(403).json({ error: 'Only the session creator can delete this thread.' });
  }
  await db.run(`DELETE FROM ai_research_sessions WHERE id = ?`, session.id);
  res.json({ success: true });
}));

export default router;
