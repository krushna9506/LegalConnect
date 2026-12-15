import { Router } from 'express';
import { sqlite } from '../db/database.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { hasAppointmentConnection } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';

const router = Router();

function ensureDefaultFirmGroup(user) {
  if (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id) return;
  const existing = sqlite
    .prepare(`SELECT id FROM conversations WHERE channel_type = 'firm_group' AND firm_id = ? LIMIT 1`)
    .get(user.firm_id);
  if (existing) return;

  const firm = sqlite.prepare(`SELECT * FROM firms WHERE id = ?`).get(user.firm_id);
  if (!firm) return;

  const now = new Date().toISOString();
  const convId = `conv_fg_${firm.id}_${Date.now()}`;
  const intro = `Welcome to the ${firm.name} internal partners & associates group room.`;
  sqlite.prepare(`
    INSERT INTO conversations (
      id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id,
      channel_type, channel_title, archived_by_json, last_message, last_message_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'firm_group', ?, '[]', ?, ?)
  `).run(
    convId,
    `firm_group:${firm.id}`,
    `${firm.name} (All Members)`,
    firm.managing_partner_id,
    firm.name,
    firm.id,
    `${firm.name} — Firm Team Group`,
    intro,
    now
  );

  sqlite.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
    VALUES (?, ?, 'system', 'LegalConnect Concierge', ?, ?, 'delivered')
  `).run(`msg_${Date.now()}`, convId, intro, now);
}

function canAccessConversation(user, conv) {
  if (!user || !conv || user.role === 'admin') return false;
  const chType = conv.channel_type || 'client_lawyer';

  if (chType === 'firm_group') {
    return user.role === 'lawyer' && user.practice_type === 'firm' && Boolean(user.firm_id) && conv.firm_id === user.firm_id;
  }
  if (chType === 'firm_dm') {
    return (
      user.role === 'lawyer' &&
      user.practice_type === 'firm' &&
      Boolean(user.firm_id) &&
      conv.firm_id === user.firm_id &&
      (conv.customer_id === user.id || conv.lawyer_id === user.id)
    );
  }

  // client_lawyer
  if (user.role === 'customer') return conv.customer_id === user.id;
  if (user.role === 'lawyer') {
    if (conv.lawyer_id === user.id) return true;
    if (user.practice_type === 'firm' && user.firm_id && conv.firm_id === user.firm_id) return true;
  }
  return false;
}

function getConversationsForUser(user) {
  let convs = [];
  if (user.role === 'customer') {
    convs = sqlite
      .prepare(`SELECT * FROM conversations WHERE channel_type = 'client_lawyer' AND customer_id = ? ORDER BY last_message_at DESC`)
      .all(user.id);
  } else if (user.role === 'lawyer') {
    if (user.practice_type === 'firm' && user.firm_id) {
      ensureDefaultFirmGroup(user);
      convs = sqlite
        .prepare(`
          SELECT * FROM conversations
          WHERE (channel_type = 'firm_group' AND firm_id = ?)
             OR (channel_type = 'firm_dm' AND firm_id = ? AND (customer_id = ? OR lawyer_id = ?))
             OR (channel_type = 'client_lawyer' AND (firm_id = ? OR lawyer_id = ?))
          ORDER BY last_message_at DESC
        `)
        .all(user.firm_id, user.firm_id, user.id, user.id, user.firm_id, user.id);
    } else {
      // Independent counsel: only external client_lawyer conversations belonging directly to them
      convs = sqlite
        .prepare(`SELECT * FROM conversations WHERE channel_type = 'client_lawyer' AND lawyer_id = ? ORDER BY last_message_at DESC`)
        .all(user.id);
    }
  } else {
    return [];
  }

  const getMsgs = sqlite.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC');
  return convs.map((c) => ({
    ...c,
    channel_type: c.channel_type || 'client_lawyer',
    archived_by: JSON.parse(c.archived_by_json || '[]'),
    messages: getMsgs.all(c.id)
  }));
}

router.get('/', requireAuth, (req, res) => {
  if (req.user.role === 'admin') {
    return res.status(403).json({ error: 'Private attorney-client and firm communications are strictly confidential.' });
  }
  res.json({ conversations: getConversationsForUser(req.user) });
});

router.post('/', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Admins cannot initiate private messaging channels.' });
  }

  const { channel_type = 'client_lawyer', channel_title, colleague_id, lawyer_id, customer_id, initial_message } = req.body;
  const now = new Date().toISOString();
  const io = getIO();

  // 1. FIRM TEAM GROUP CHAT (Only Firm Partners & Associates)
  if (channel_type === 'firm_group') {
    if (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id) {
      return res.status(403).json({ error: 'Firm group channels are restricted to enrolled law firm members.' });
    }
    const cleanTitle = (channel_title || `${user.firm_name} — Firm Team Group`).trim();
    let conv = sqlite
      .prepare(`SELECT * FROM conversations WHERE channel_type = 'firm_group' AND firm_id = ? AND channel_title = ?`)
      .get(user.firm_id, cleanTitle);

    if (!conv) {
      const convId = `conv_fg_${Date.now()}`;
      const welcome = initial_message || `Firm group channel "${cleanTitle}" created by ${user.name}.`;
      sqlite.prepare(`
        INSERT INTO conversations (
          id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id,
          channel_type, channel_title, archived_by_json, last_message, last_message_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'firm_group', ?, '[]', ?, ?)
      `).run(
        convId,
        `firm_group:${user.firm_id}:${Date.now()}`,
        `${user.firm_name} Group`,
        user.id,
        user.firm_name || 'Law Firm Group',
        user.firm_id,
        cleanTitle,
        welcome,
        now
      );

      sqlite.prepare(`
        INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        `msg_${Date.now()}`,
        convId,
        user.id,
        user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
        welcome,
        now,
        'sent'
      );

      conv = sqlite.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
      if (io) io.to(`firm:${user.firm_id}`).emit('conversation:updated', { conversationId: convId });
    }

    conv.archived_by = JSON.parse(conv.archived_by_json || '[]');
    conv.messages = sqlite.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC').all(conv.id);
    return res.status(201).json({ success: true, conversation: conv });
  }

  // 2. INDIVIDUAL 1-ON-1 FIRM COLLEAGUE DM (Strictly same firm_id)
  if (channel_type === 'firm_dm') {
    if (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id) {
      return res.status(403).json({ error: 'Colleague direct messages are restricted to law firm members.' });
    }
    if (!colleague_id || colleague_id === user.id) {
      return res.status(400).json({ error: 'Valid firm colleague_id is required.' });
    }
    const colleague = sqlite
      .prepare(`SELECT * FROM users WHERE id = ? AND role = 'lawyer' AND firm_id = ?`)
      .get(colleague_id, user.firm_id);
    if (!colleague) {
      return res.status(403).json({ error: 'Colleague must belong to your law firm.' });
    }

    let conv = sqlite
      .prepare(`
        SELECT * FROM conversations
        WHERE channel_type = 'firm_dm' AND firm_id = ?
          AND ((customer_id = ? AND lawyer_id = ?) OR (customer_id = ? AND lawyer_id = ?))
      `)
      .get(user.firm_id, user.id, colleague.id, colleague.id, user.id);

    if (!conv) {
      const convId = `conv_fdm_${Date.now()}`;
      const intro = initial_message || `Direct colleague channel opened between ${user.name} and ${colleague.name}.`;
      sqlite.prepare(`
        INSERT INTO conversations (
          id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id,
          channel_type, channel_title, archived_by_json, last_message, last_message_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'firm_dm', ?, '[]', ?, ?)
      `).run(
        convId,
        user.id,
        user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
        colleague.id,
        colleague.firm_role ? `${colleague.name} (${colleague.firm_role})` : colleague.name,
        user.firm_id,
        `${user.name} ↔ ${colleague.name}`,
        intro,
        now
      );

      sqlite.prepare(`
        INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        `msg_${Date.now()}`,
        convId,
        user.id,
        user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
        intro,
        now,
        'sent'
      );

      conv = sqlite.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
      createNotification(colleague.id, 'message', `Direct Message from ${user.name}`, intro, 'messages');
      if (io) io.to(`user:${colleague.id}`).emit('conversation:updated', { conversationId: convId });
    }

    conv.archived_by = JSON.parse(conv.archived_by_json || '[]');
    conv.messages = sqlite.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC').all(conv.id);
    return res.status(201).json({ success: true, conversation: conv });
  }

  // 3. STANDARD CLIENT <-> COUNSEL CONSULTATION CHANNEL (Requires booking/case/accepted complaint)
  let lawyer = null;
  let customer = null;

  if (user.role === 'customer') {
    customer = user;
    lawyer = sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ? OR id = ?').get(lawyer_id, lawyer_id);
  } else if (user.role === 'lawyer') {
    lawyer = sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(user.id) || {
      user_id: user.id, name: user.name, firm_id: user.firm_id, firm_name: user.firm_name
    };
    customer = customer_id ? sqlite.prepare(`SELECT * FROM users WHERE id = ? AND role = 'customer'`).get(customer_id) : null;
  }

  if (!lawyer || !customer) return res.status(404).json({ error: 'Participant not found' });

  if (!hasAppointmentConnection(customer.id, lawyer.user_id)) {
    return res.status(403).json({
      error: 'Appointment required: please book a consultation before messaging.',
      code: 'APPOINTMENT_REQUIRED'
    });
  }

  let conv = sqlite
    .prepare(`SELECT * FROM conversations WHERE channel_type = 'client_lawyer' AND customer_id = ? AND lawyer_id = ?`)
    .get(customer.id, lawyer.user_id);

  if (!conv) {
    const convId = `conv_${Date.now()}`;
    const defaultMsg = initial_message || 'Consultation communication channel established.';
    sqlite.prepare(`
      INSERT INTO conversations (
        id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id,
        channel_type, channel_title, archived_by_json, last_message, last_message_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'client_lawyer', '', '[]', ?, ?)
    `).run(
      convId, customer.id, customer.name, lawyer.user_id,
      lawyer.firm_name ? `${lawyer.name} (${lawyer.firm_name})` : lawyer.name,
      lawyer.firm_id || null, defaultMsg, now
    );

    sqlite.prepare(`
      INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(`msg_${Date.now()}`, convId, user.id, user.firm_role ? `${user.name} (${user.firm_role})` : user.name, defaultMsg, now, 'sent');

    conv = sqlite.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
    const recipientId = user.id === customer.id ? lawyer.user_id : customer.id;
    createNotification(recipientId, 'message', `New Message from ${user.name}`, defaultMsg, 'messages');
    if (io) io.to(`user:${recipientId}`).emit('conversation:updated', { conversationId: convId });
  } else if (initial_message) {
    sqlite.prepare(`
      INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(`msg_${Date.now()}`, conv.id, user.id, user.firm_role ? `${user.name} (${user.firm_role})` : user.name, initial_message, now, 'sent');
    sqlite.prepare('UPDATE conversations SET last_message = ?, last_message_at = ? WHERE id = ?').run(initial_message, now, conv.id);
    conv = sqlite.prepare('SELECT * FROM conversations WHERE id = ?').get(conv.id);
  }

  conv.archived_by = JSON.parse(conv.archived_by_json || '[]');
  conv.messages = sqlite.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC').all(conv.id);
  res.status(201).json({ success: true, conversation: conv });
});

router.post('/:id/messages', requireAuth, (req, res) => {
  const user = req.user;
  const conv = sqlite.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });

  if (!canAccessConversation(user, conv)) {
    return res.status(403).json({ error: 'Cannot send message to this conversation' });
  }

  const { content, attachment_doc_id, attachment_title } = req.body;
  if (!content) return res.status(400).json({ error: 'Content is required' });

  const now = new Date().toISOString();
  const newMsg = {
    id: `msg_${Date.now()}`,
    conversation_id: conv.id,
    sender_id: user.id,
    sender_name: user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
    content,
    attachment_doc_id: attachment_doc_id || null,
    attachment_title: attachment_title || null,
    created_at: now,
    status: 'sent'
  };

  sqlite.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, attachment_doc_id, attachment_title, created_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(newMsg.id, newMsg.conversation_id, newMsg.sender_id, newMsg.sender_name, newMsg.content, newMsg.attachment_doc_id, newMsg.attachment_title, newMsg.created_at, 'sent');

  sqlite.prepare('UPDATE conversations SET last_message = ?, last_message_at = ? WHERE id = ?').run(content, now, conv.id);

  const io = getIO();
  const chType = conv.channel_type || 'client_lawyer';

  if (chType === 'firm_group') {
    if (io && conv.firm_id) io.to(`firm:${conv.firm_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
    const members = sqlite.prepare(`SELECT id FROM users WHERE firm_id = ? AND id != ?`).all(conv.firm_id, user.id);
    for (const m of members) {
      createNotification(m.id, 'message', `${conv.channel_title || 'Firm Group'} (${user.name})`, content.slice(0, 90), 'messages');
    }
  } else if (chType === 'firm_dm') {
    if (io) {
      io.to(`user:${conv.customer_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
      io.to(`user:${conv.lawyer_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
    }
    const peerId = user.id === conv.customer_id ? conv.lawyer_id : conv.customer_id;
    createNotification(peerId, 'message', `Colleague DM from ${user.name}`, content.slice(0, 90), 'messages');
  } else {
    if (io) {
      io.to(`user:${conv.customer_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
      io.to(`user:${conv.lawyer_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
      if (conv.firm_id) io.to(`firm:${conv.firm_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
    }
    const recipientId = user.id === conv.customer_id ? conv.lawyer_id : conv.customer_id;
    createNotification(recipientId, 'message', `Message from ${user.name}`, content.slice(0, 90), 'messages');
  }

  res.status(201).json({ message: newMsg });
});

router.post('/:id/archive', requireAuth, (req, res) => {
  const user = req.user;
  const conv = sqlite.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });

  if (!canAccessConversation(user, conv)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const archivedBy = JSON.parse(conv.archived_by_json || '[]');
  const idx = archivedBy.indexOf(user.id);
  if (idx >= 0) archivedBy.splice(idx, 1);
  else archivedBy.push(user.id);

  sqlite.prepare('UPDATE conversations SET archived_by_json = ? WHERE id = ?').run(JSON.stringify(archivedBy), conv.id);
  res.json({ success: true, archived_by: archivedBy });
});

export default router;
