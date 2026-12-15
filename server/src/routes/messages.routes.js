import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { hasAppointmentConnection } from '../utils/permissions.js';
import { createNotification, getIO } from '../services/notifications.js';

const router = Router();

async function ensureDefaultFirmGroup(user) {
  if (user.role !== 'lawyer' || user.practice_type !== 'firm' || !user.firm_id) return;
  const existing = await db.get(
    `SELECT id FROM conversations WHERE channel_type = 'firm_group' AND firm_id = ? LIMIT 1`,
    user.firm_id
  );
  if (existing) return;

  const firm = await db.get(`SELECT * FROM firms WHERE id = ?`, user.firm_id);
  if (!firm) return;

  const now = new Date().toISOString();
  const convId = `conv_fg_${firm.id}_${Date.now()}`;
  const intro = `Welcome to the ${firm.name} internal partners & associates group room.`;
  await db.run(
    `INSERT INTO conversations (
       id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id,
       channel_type, channel_title, archived_by_json, last_message, last_message_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'firm_group', ?, '[]', ?, ?)`,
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

  await db.run(
    `INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
     VALUES (?, ?, 'system', 'LegalConnect Concierge', ?, ?, 'delivered')`,
    `msg_${Date.now()}`, convId, intro, now
  );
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

async function getConversationsForUser(user) {
  let convs = [];
  if (user.role === 'customer') {
    convs = await db.all(
      `SELECT * FROM conversations WHERE channel_type = 'client_lawyer' AND customer_id = ? ORDER BY last_message_at DESC`,
      user.id
    );
  } else if (user.role === 'lawyer') {
    if (user.practice_type === 'firm' && user.firm_id) {
      await ensureDefaultFirmGroup(user);
      convs = await db.all(
        `SELECT * FROM conversations
         WHERE (channel_type = 'firm_group' AND firm_id = ?)
            OR (channel_type = 'firm_dm' AND firm_id = ? AND (customer_id = ? OR lawyer_id = ?))
            OR (channel_type = 'client_lawyer' AND (firm_id = ? OR lawyer_id = ?))
         ORDER BY last_message_at DESC`,
        user.firm_id, user.firm_id, user.id, user.id, user.firm_id, user.id
      );
    } else {
      // Independent counsel: only external client_lawyer conversations belonging directly to them
      convs = await db.all(
        `SELECT * FROM conversations WHERE channel_type = 'client_lawyer' AND lawyer_id = ? ORDER BY last_message_at DESC`,
        user.id
      );
    }
  } else {
    return [];
  }

  const hydrated = [];
  for (const c of convs) {
    const messages = await db.all('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC', c.id);
    hydrated.push({
      ...c,
      channel_type: c.channel_type || 'client_lawyer',
      archived_by: JSON.parse(c.archived_by_json || '[]'),
      messages
    });
  }
  return hydrated;
}

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role === 'admin') {
    return res.status(403).json({ error: 'Private attorney-client and firm communications are strictly confidential.' });
  }
  const conversations = await getConversationsForUser(req.user);
  res.json({ conversations });
}));

router.post('/', requireAuth, asyncHandler(async (req, res) => {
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
    let conv = await db.get(
      `SELECT * FROM conversations WHERE channel_type = 'firm_group' AND firm_id = ? AND channel_title = ?`,
      user.firm_id, cleanTitle
    );

    if (!conv) {
      const convId = `conv_fg_${Date.now()}`;
      const welcome = initial_message || `Firm group channel "${cleanTitle}" created by ${user.name}.`;
      await db.run(
        `INSERT INTO conversations (
           id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id,
           channel_type, channel_title, archived_by_json, last_message, last_message_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'firm_group', ?, '[]', ?, ?)`,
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

      await db.run(
        `INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        `msg_${Date.now()}`,
        convId,
        user.id,
        user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
        welcome,
        now,
        'sent'
      );

      conv = await db.get('SELECT * FROM conversations WHERE id = ?', convId);
      if (io) io.to(`firm:${user.firm_id}`).emit('conversation:updated', { conversationId: convId });
    }

    conv.archived_by = JSON.parse(conv.archived_by_json || '[]');
    conv.messages = await db.all('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC', conv.id);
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
    const colleague = await db.get(
      `SELECT * FROM users WHERE id = ? AND role = 'lawyer' AND firm_id = ?`,
      colleague_id, user.firm_id
    );
    if (!colleague) {
      return res.status(403).json({ error: 'Colleague must belong to your law firm.' });
    }

    let conv = await db.get(
      `SELECT * FROM conversations
       WHERE channel_type = 'firm_dm' AND firm_id = ?
         AND ((customer_id = ? AND lawyer_id = ?) OR (customer_id = ? AND lawyer_id = ?))`,
      user.firm_id, user.id, colleague.id, colleague.id, user.id
    );

    if (!conv) {
      const convId = `conv_fdm_${Date.now()}`;
      const intro = initial_message || `Direct colleague channel opened between ${user.name} and ${colleague.name}.`;
      await db.run(
        `INSERT INTO conversations (
           id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id,
           channel_type, channel_title, archived_by_json, last_message, last_message_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'firm_dm', ?, '[]', ?, ?)`,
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

      await db.run(
        `INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        `msg_${Date.now()}`,
        convId,
        user.id,
        user.firm_role ? `${user.name} (${user.firm_role})` : user.name,
        intro,
        now,
        'sent'
      );

      conv = await db.get('SELECT * FROM conversations WHERE id = ?', convId);
      await createNotification(colleague.id, 'message', `Direct Message from ${user.name}`, intro, 'messages');
      if (io) io.to(`user:${colleague.id}`).emit('conversation:updated', { conversationId: convId });
    }

    conv.archived_by = JSON.parse(conv.archived_by_json || '[]');
    conv.messages = await db.all('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC', conv.id);
    return res.status(201).json({ success: true, conversation: conv });
  }

  // 3. STANDARD CLIENT <-> COUNSEL CONSULTATION CHANNEL (Requires booking/case/accepted complaint)
  let lawyer = null;
  let customer = null;

  if (user.role === 'customer') {
    customer = user;
    lawyer = await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ? OR id = ?', lawyer_id, lawyer_id);
  } else if (user.role === 'lawyer') {
    lawyer = (await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', user.id)) || {
      user_id: user.id, name: user.name, firm_id: user.firm_id, firm_name: user.firm_name
    };
    customer = customer_id ? await db.get(`SELECT * FROM users WHERE id = ? AND role = 'customer'`, customer_id) : null;
  }

  if (!lawyer || !customer) return res.status(404).json({ error: 'Participant not found' });

  if (!(await hasAppointmentConnection(customer.id, lawyer.user_id))) {
    return res.status(403).json({
      error: 'Appointment required: please book a consultation before messaging.',
      code: 'APPOINTMENT_REQUIRED'
    });
  }

  let conv = await db.get(
    `SELECT * FROM conversations WHERE channel_type = 'client_lawyer' AND customer_id = ? AND lawyer_id = ?`,
    customer.id, lawyer.user_id
  );

  if (!conv) {
    const convId = `conv_${Date.now()}`;
    const defaultMsg = initial_message || 'Consultation communication channel established.';
    await db.run(
      `INSERT INTO conversations (
         id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id,
         channel_type, channel_title, archived_by_json, last_message, last_message_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'client_lawyer', '', '[]', ?, ?)`,
      convId, customer.id, customer.name, lawyer.user_id,
      lawyer.firm_name ? `${lawyer.name} (${lawyer.firm_name})` : lawyer.name,
      lawyer.firm_id || null, defaultMsg, now
    );

    await db.run(
      `INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      `msg_${Date.now()}`, convId, user.id, user.firm_role ? `${user.name} (${user.firm_role})` : user.name, defaultMsg, now, 'sent'
    );

    conv = await db.get('SELECT * FROM conversations WHERE id = ?', convId);
    const recipientId = user.id === customer.id ? lawyer.user_id : customer.id;
    await createNotification(recipientId, 'message', `New Message from ${user.name}`, defaultMsg, 'messages');
    if (io) io.to(`user:${recipientId}`).emit('conversation:updated', { conversationId: convId });
  } else if (initial_message) {
    await db.run(
      `INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      `msg_${Date.now()}`, conv.id, user.id, user.firm_role ? `${user.name} (${user.firm_role})` : user.name, initial_message, now, 'sent'
    );
    await db.run('UPDATE conversations SET last_message = ?, last_message_at = ? WHERE id = ?', initial_message, now, conv.id);
    conv = await db.get('SELECT * FROM conversations WHERE id = ?', conv.id);
  }

  conv.archived_by = JSON.parse(conv.archived_by_json || '[]');
  conv.messages = await db.all('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC', conv.id);
  res.status(201).json({ success: true, conversation: conv });
}));

router.post('/:id/messages', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const conv = await db.get('SELECT * FROM conversations WHERE id = ?', req.params.id);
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

  await db.run(
    `INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, attachment_doc_id, attachment_title, created_at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newMsg.id, newMsg.conversation_id, newMsg.sender_id, newMsg.sender_name, newMsg.content, newMsg.attachment_doc_id, newMsg.attachment_title, newMsg.created_at, 'sent'
  );

  await db.run('UPDATE conversations SET last_message = ?, last_message_at = ? WHERE id = ?', content, now, conv.id);

  const io = getIO();
  const chType = conv.channel_type || 'client_lawyer';

  if (chType === 'firm_group') {
    if (io && conv.firm_id) io.to(`firm:${conv.firm_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
    const members = await db.all(`SELECT id FROM users WHERE firm_id = ? AND id != ?`, conv.firm_id, user.id);
    for (const m of members) {
      await createNotification(m.id, 'message', `${conv.channel_title || 'Firm Group'} (${user.name})`, content.slice(0, 90), 'messages');
    }
  } else if (chType === 'firm_dm') {
    if (io) {
      io.to(`user:${conv.customer_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
      io.to(`user:${conv.lawyer_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
    }
    const peerId = user.id === conv.customer_id ? conv.lawyer_id : conv.customer_id;
    await createNotification(peerId, 'message', `Colleague DM from ${user.name}`, content.slice(0, 90), 'messages');
  } else {
    if (io) {
      io.to(`user:${conv.customer_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
      io.to(`user:${conv.lawyer_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
      if (conv.firm_id) io.to(`firm:${conv.firm_id}`).emit('message:new', { conversationId: conv.id, message: newMsg });
    }
    const recipientId = user.id === conv.customer_id ? conv.lawyer_id : conv.customer_id;
    await createNotification(recipientId, 'message', `Message from ${user.name}`, content.slice(0, 90), 'messages');
  }

  res.status(201).json({ message: newMsg });
}));

router.post('/:id/archive', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const conv = await db.get('SELECT * FROM conversations WHERE id = ?', req.params.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });

  if (!canAccessConversation(user, conv)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const archivedBy = JSON.parse(conv.archived_by_json || '[]');
  const idx = archivedBy.indexOf(user.id);
  if (idx >= 0) archivedBy.splice(idx, 1);
  else archivedBy.push(user.id);

  await db.run('UPDATE conversations SET archived_by_json = ? WHERE id = ?', JSON.stringify(archivedBy), conv.id);
  res.json({ success: true, archived_by: archivedBy });
}));

export default router;
