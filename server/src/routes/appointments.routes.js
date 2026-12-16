import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { createNotification, getIO } from '../services/notifications.js';
import { logAudit } from '../services/audit.js';

const router = Router();

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Private consultations are restricted to the client and assigned counsel.' });
  }
  let rows = [];
  if (user.role === 'customer') {
    rows = await db.all('SELECT * FROM appointments WHERE customer_id = ? ORDER BY created_at DESC', user.id);
  } else if (user.role === 'lawyer') {
    if (user.status !== 'active') return res.json({ appointments: [] });
    if (user.practice_type === 'firm' && user.firm_id && user.firm_role === 'Managing Partner') {
      rows = await db.all('SELECT * FROM appointments WHERE firm_id = ? OR lawyer_id = ? ORDER BY created_at DESC', user.firm_id, user.id);
    } else {
      rows = await db.all('SELECT * FROM appointments WHERE lawyer_id = ? ORDER BY created_at DESC', user.id);
    }
  }
  res.json({ appointments: rows });
}));

// Client submits a matter-based Consultancy Request (starts as pending_approval; NO auto-confirmation!)
router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'customer') {
    return res.status(403).json({ error: 'Only client accounts can submit consultancy requests.' });
  }
  const { lawyer_id, matter_title, matter_summary } = req.body;

  if (!matter_summary || !String(matter_summary).trim()) {
    return res.status(400).json({ error: 'Please describe your case or legal matter before requesting consultancy.' });
  }

  const lawyer = await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', lawyer_id);
  if (!lawyer) return res.status(404).json({ error: 'Lawyer not found' });

  const now = new Date().toISOString();
  const apptId = `apt_${Date.now()}`;
  const meetLink = `in-app://call/${apptId}`;
  const reqDate = now.slice(0, 10);

  await db.run(
    `INSERT INTO appointments (
       id, slot_id, customer_id, customer_name, customer_email, lawyer_id, lawyer_name,
       firm_id, firm_name, date, time, consultation_type, matter_title, matter_summary,
       amount_paise, status, lawyer_note, meet_link, created_at
     ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', '', ?, ?)`,
    apptId,
    user.id,
    user.name,
    user.email,
    lawyer.user_id,
    lawyer.name,
    lawyer.firm_id || null,
    lawyer.firm_name || null,
    reqDate,
    'Pending Lawyer Review',
    'Consultancy Request',
    (matter_title || 'Legal Consultancy Request').trim(),
    String(matter_summary).trim(),
    lawyer.fee_paise,
    meetLink,
    now
  );

  await logAudit(user, 'consultation.requested', 'appointment', apptId, `Requested consultancy with ${lawyer.name}`, lawyer.firm_id);

  await createNotification(
    lawyer.user_id,
    'appointment',
    'New Consultancy Request',
    `${user.name} sent a request: "${(matter_title || 'Legal Consultancy Request').trim()}". Review and approve or reject.`,
    'calendar'
  );

  const io = getIO();
  if (io) {
    io.to(`user:${lawyer.user_id}`).emit('appointment:updated', { appointmentId: apptId });
    io.to(`user:${user.id}`).emit('appointment:updated', { appointmentId: apptId });
    if (lawyer.firm_id) io.to(`firm:${lawyer.firm_id}`).emit('appointment:updated', { appointmentId: apptId });
  }

  const appt = await db.get('SELECT * FROM appointments WHERE id = ?', apptId);
  res.status(201).json({ appointment: appt, status: 'pending_approval' });
}));

// Lawyer reviews pending request -> Approve (confirms, opens chat, issues invoice) or Reject
router.post('/:id/decision', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const { decision, note } = req.body;
  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
  }

  const appt = await db.get('SELECT * FROM appointments WHERE id = ?', req.params.id);
  if (!appt) return res.status(404).json({ error: 'Consultancy request not found' });

  const isManagingPartner =
    user.role === 'lawyer' &&
    user.firm_id &&
    user.firm_role === 'Managing Partner' &&
    appt.firm_id === user.firm_id;

  if (user.role !== 'lawyer' || (appt.lawyer_id !== user.id && !isManagingPartner)) {
    return res.status(403).json({ error: 'Only the requested lawyer (or Managing Partner) can review this request.' });
  }

  if (appt.status !== 'pending_approval') {
    return res.status(400).json({ error: `This request has already been ${appt.status}.` });
  }

  const now = new Date().toISOString();
  const cleanNote = (note || '').trim();
  const nextStatus = decision === 'approved' ? 'confirmed' : 'rejected';

  await db.run(
    `UPDATE appointments SET status = ?, lawyer_note = ?, time = ? WHERE id = ?`,
    nextStatus,
    cleanNote,
    decision === 'approved' ? 'Approved by Counsel' : 'Declined by Counsel',
    appt.id
  );

  let payment = null;
  if (decision === 'approved') {
    const payId = `pay_${Date.now()}`;
    const invNo = `INV-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const provRef = `PAY_LC_${Math.floor(100000 + Math.random() * 900000)}`;
    await db.run(
      `INSERT INTO payments (id, appointment_id, customer_id, lawyer_id, firm_id, firm_name, amount_paise, currency, status, provider_reference, invoice_number, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      payId, appt.id, appt.customer_id, appt.lawyer_id, appt.firm_id || null, appt.firm_name || null, appt.amount_paise, 'INR', 'succeeded', provRef, invNo, now
    );
    payment = await db.get('SELECT * FROM payments WHERE id = ?', payId);

    const conv = await db.get(
      `SELECT * FROM conversations WHERE channel_type = 'client_lawyer' AND customer_id = ? AND lawyer_id = ?`,
      appt.customer_id, appt.lawyer_id
    );
    if (!conv) {
      const convId = `conv_${Date.now()}`;
      const msgText = `Consultancy request "${appt.matter_title || 'Legal Matter'}" approved by ${appt.lawyer_name}.${cleanNote ? ` Note: ${cleanNote}` : ''}`;
      await db.run(
        `INSERT INTO conversations (id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id, channel_type, channel_title, archived_by_json, last_message, last_message_at)
         VALUES (?, ?, ?, ?, ?, ?, 'client_lawyer', '', '[]', ?, ?)`,
        convId,
        appt.customer_id,
        appt.customer_name,
        appt.lawyer_id,
        appt.firm_name ? `${appt.lawyer_name} (${appt.firm_name})` : appt.lawyer_name,
        appt.firm_id || null,
        msgText,
        now
      );
      await db.run(
        `INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
         VALUES (?, ?, 'system', 'LegalConnect Concierge', ?, ?, 'delivered')`,
        `msg_${Date.now()}`, convId, msgText, now
      );
    }
  }

  await logAudit(
    user,
    `consultation.${decision}`,
    'appointment',
    appt.id,
    `${decision === 'approved' ? 'Approved' : 'Rejected'} request from ${appt.customer_name}${cleanNote ? `: ${cleanNote}` : ''}`,
    appt.firm_id
  );

  await createNotification(
    appt.customer_id,
    'appointment',
    decision === 'approved' ? 'Consultancy Request Approved!' : 'Consultancy Request Declined',
    decision === 'approved'
      ? `${appt.lawyer_name} approved your request "${appt.matter_title || 'Legal Matter'}". You can now chat, call, and open a case.`
      : `${appt.lawyer_name} declined your request.${cleanNote ? ` Reason: ${cleanNote}` : ''}`,
    'calendar'
  );

  const io = getIO();
  if (io) {
    io.to(`user:${appt.customer_id}`).emit('appointment:updated', { appointmentId: appt.id });
    io.to(`user:${appt.lawyer_id}`).emit('appointment:updated', { appointmentId: appt.id });
    if (appt.firm_id) io.to(`firm:${appt.firm_id}`).emit('appointment:updated', { appointmentId: appt.id });
  }

  const updated = await db.get('SELECT * FROM appointments WHERE id = ?', appt.id);
  res.json({ success: true, appointment: updated, payment });
}));

router.post('/:id/cancel', requireAuth, asyncHandler(async (req, res) => {
  const appt = await db.get('SELECT * FROM appointments WHERE id = ?', req.params.id);
  if (!appt) return res.status(404).json({ error: 'Appointment not found' });

  const isManagingPartner =
    req.user.role === 'lawyer' &&
    req.user.firm_id &&
    req.user.firm_role === 'Managing Partner' &&
    appt.firm_id === req.user.firm_id;
  if (appt.customer_id !== req.user.id && appt.lawyer_id !== req.user.id && !isManagingPartner) {
    return res.status(403).json({ error: 'Access denied to this appointment' });
  }

  await db.run(`UPDATE appointments SET status = 'cancelled' WHERE id = ?`, appt.id);
  const updated = await db.get('SELECT * FROM appointments WHERE id = ?', appt.id);
  const io = getIO();
  if (io) {
    io.to(`user:${appt.customer_id}`).emit('appointment:updated', { appointmentId: appt.id });
    io.to(`user:${appt.lawyer_id}`).emit('appointment:updated', { appointmentId: appt.id });
  }
  res.json({ success: true, appointment: updated, message: 'Consultancy request cancelled.' });
}));

export default router;
