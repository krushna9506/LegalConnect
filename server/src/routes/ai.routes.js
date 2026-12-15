import { Router } from 'express';
import { sqlite } from '../db/database.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { canUserAccessCase } from '../utils/permissions.js';
import { generateLegalAnalysis, runLegalChatbotQuery } from '../services/ai.js';
import { getIO } from '../services/notifications.js';

const router = Router();

function canLawyerAccessSession(user, session) {
  if (!user || user.role !== 'lawyer' || !session) return false;
  if (session.case_id) {
    const caseRow = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(session.case_id);
    if (caseRow && !canUserAccessCase(user, caseRow)) {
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

function hydrateSession(session) {
  const msgs = sqlite
    .prepare(`SELECT * FROM ai_research_messages WHERE session_id = ? ORDER BY created_at ASC`)
    .all(session.id)
    .map((m) => ({
      ...m,
      detected_actions: JSON.parse(m.detected_actions_json || '[]')
    }));
  const linkedCase = session.case_id
    ? sqlite.prepare(`SELECT id, title, category, status FROM cases WHERE id = ?`).get(session.case_id)
    : null;
  return { ...session, linked_case: linkedCase, messages: msgs };
}

// Legacy quick case analyzer used inside CasesWorkspace
router.post('/analyze', requireAuth, async (req, res) => {
  const user = req.user;
  const { case_id, question } = req.body;
  if (!question || !String(question).trim()) {
    return res.status(400).json({ error: 'Question or prompt is required' });
  }

  let caseData = null;
  let docs = [];
  if (case_id) {
    const row = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(case_id);
    if (!row) return res.status(404).json({ error: 'Case not found' });
    if (!canUserAccessCase(user, row)) {
      return res.status(403).json({ error: 'Access denied to this case.' });
    }
    const events = sqlite.prepare('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC').all(row.id);
    caseData = { ...row, events };
    docs = sqlite.prepare('SELECT id, title FROM documents WHERE case_id = ?').all(row.id);
  }

  const result = await generateLegalAnalysis({
    question: String(question).trim(),
    caseData,
    documents: docs,
    userRole: user.role
  });

  res.json({ success: true, ...result });
});

// List AI Research Sessions (Lawyers & Law Firms only)
router.get('/sessions', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') {
    return res.status(403).json({ error: 'LegalBot AI Research Workbench is exclusively for advocates and law firms.' });
  }

  const rows = sqlite
    .prepare(`SELECT * FROM ai_research_sessions ORDER BY updated_at DESC`)
    .all()
    .filter((s) => canLawyerAccessSession(user, s));

  res.json({ sessions: rows.map(hydrateSession) });
});

// Create a new AI Research Session (optionally linked to a firm or case)
router.post('/sessions', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') {
    return res.status(403).json({ error: 'Only advocates and law firms can create legal research sessions.' });
  }

  const { title, case_id, scope } = req.body;
  if (case_id) {
    const caseRow = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(case_id);
    if (!caseRow || !canUserAccessCase(user, caseRow)) {
      return res.status(403).json({ error: 'Access denied to linked case matter.' });
    }
  }

  const finalScope = scope === 'firm' && user.practice_type === 'firm' && user.firm_id ? 'firm' : 'private';
  const now = new Date().toISOString();
  const sessId = `ai_sess_${Date.now()}`;

  sqlite.prepare(`
    INSERT INTO ai_research_sessions (id, lawyer_id, lawyer_name, firm_id, case_id, title, scope, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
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

  const created = sqlite.prepare(`SELECT * FROM ai_research_sessions WHERE id = ?`).get(sessId);
  const io = getIO();
  if (io && finalScope === 'firm' && user.firm_id) {
    io.to(`firm:${user.firm_id}`).emit('ai_research:updated', { sessionId: sessId });
  }
  res.status(201).json({ success: true, session: hydrateSession(created) });
});

// Query LegalBot inside a Research Session (supports Chat Query or Notice Drafter payload)
router.post('/sessions/:id/query', requireAuth, async (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') {
    return res.status(403).json({ error: 'LegalBot Research Service is restricted to verified advocates & law firms.' });
  }

  const session = sqlite.prepare(`SELECT * FROM ai_research_sessions WHERE id = ?`).get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Research session not found.' });
  if (!canLawyerAccessSession(user, session)) {
    return res.status(403).json({ error: 'Access denied to this research session.' });
  }

  const { query, preferred_provider, notice_payload, case_id, scope } = req.body;
  const effectiveCaseId = case_id !== undefined ? case_id : session.case_id;
  if (effectiveCaseId) {
    const cCheck = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(effectiveCaseId);
    if (!cCheck || !canUserAccessCase(user, cCheck)) {
      return res.status(403).json({ error: 'Access denied to linked case matter.' });
    }
  }

  if (!notice_payload && (!query || !String(query).trim())) {
    return res.status(400).json({ error: 'Legal query or notice payload is required.' });
  }

  let caseData = null;
  let docs = [];
  if (effectiveCaseId) {
    const row = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(effectiveCaseId);
    if (row) {
      const events = sqlite.prepare('SELECT * FROM case_events WHERE case_id = ? ORDER BY timestamp DESC').all(row.id);
      caseData = { ...row, events };
      docs = sqlite.prepare('SELECT id, title FROM documents WHERE case_id = ?').all(row.id);
    }
  }

  const history = sqlite
    .prepare(`SELECT * FROM ai_research_messages WHERE session_id = ? ORDER BY created_at ASC`)
    .all(session.id);

  const userDisplayPrompt = notice_payload
    ? `[Notice Drafter] ${notice_payload.noticeType}\nSender: ${notice_payload.senderName || '-'} | Recipient: ${notice_payload.recipientName || '-'}\nFacts: ${notice_payload.facts || '-'}`
    : String(query).trim();

  const nowUser = new Date().toISOString();
  const userMsgId = `ai_m_${Date.now()}_u`;
  sqlite.prepare(`
    INSERT INTO ai_research_messages (id, session_id, sender_role, sender_name, content, statute_citation, provider, detected_actions_json, created_at)
    VALUES (?, ?, 'user', ?, ?, NULL, NULL, '[]', ?)
  `).run(userMsgId, session.id, user.name, userDisplayPrompt, nowUser);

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
  sqlite.prepare(`
    INSERT INTO ai_research_messages (id, session_id, sender_role, sender_name, content, statute_citation, provider, detected_actions_json, created_at)
    VALUES (?, ?, 'assistant', 'LegalBot Research AI', ?, ?, ?, ?, ?)
  `).run(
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

  sqlite.prepare(`
    UPDATE ai_research_sessions SET case_id = ?, title = ?, scope = ?, updated_at = ? WHERE id = ?
  `).run(effectiveCaseId || null, nextTitle, nextScope, nowBot, session.id);

  const updatedSession = hydrateSession(
    sqlite.prepare(`SELECT * FROM ai_research_sessions WHERE id = ?`).get(session.id)
  );

  const io = getIO();
  if (io && nextScope === 'firm' && user.firm_id) {
    io.to(`firm:${user.firm_id}`).emit('ai_research:updated', { sessionId: session.id });
  }

  res.json({ success: true, session: updatedSession, latest: aiOut });
});

// Save an AI Research answer straight into a Case Matter's Counsel Notes
router.post('/sessions/:id/save-note', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') {
    return res.status(403).json({ error: 'Only advocates can save counsel notes.' });
  }

  const { case_id, title, content, is_internal } = req.body;
  if (!case_id || !content?.trim()) {
    return res.status(400).json({ error: 'Target Case Matter and research note content are required.' });
  }

  const caseRow = sqlite.prepare('SELECT * FROM cases WHERE id = ?').get(case_id);
  if (!caseRow || !canUserAccessCase(user, caseRow)) {
    return res.status(403).json({ error: 'Access denied to target case.' });
  }

  const now = new Date().toISOString();
  const evId = `ev_${Date.now()}`;
  sqlite.prepare(`
    INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, timestamp)
    VALUES (?, ?, ?, 'internal_note', ?, ?, ?, ?)
  `).run(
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
});

router.delete('/sessions/:id', requireAuth, (req, res) => {
  const user = req.user;
  const session = sqlite.prepare(`SELECT * FROM ai_research_sessions WHERE id = ?`).get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Research session not found.' });
  if (session.lawyer_id !== user.id) {
    return res.status(403).json({ error: 'Only the session creator can delete this thread.' });
  }
  sqlite.prepare(`DELETE FROM ai_research_sessions WHERE id = ?`).run(session.id);
  res.json({ success: true });
});

export default router;
