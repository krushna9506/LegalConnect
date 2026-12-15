import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { createNotification, getIO } from '../services/notifications.js';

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

router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'customer') {
    return res.status(403).json({ error: 'Only client accounts can book consultations.' });
  }
  const { lawyer_id, slot_id, date, time, consultation_type, matter_summary } = req.body;

  const lawyer = await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', lawyer_id);
  if (!lawyer) return res.status(404).json({ error: 'Lawyer not found' });

  if (slot_id) {
    await db.run(`UPDATE availability_slots SET status = 'booked' WHERE id = ?`, slot_id);
  }

  const now = new Date().toISOString();
  const apptId = `apt_${Date.now()}`;
  const meetLink = `in-app://call/${apptId}`;
  const fallbackDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  await db.run(
    `INSERT INTO appointments (id, slot_id, customer_id, customer_name, customer_email, lawyer_id, lawyer_name, firm_id, firm_name, date, time, consultation_type, matter_summary, amount_paise, status, meet_link, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    apptId, slot_id || null, user.id, user.name, user.email,
    lawyer.user_id, lawyer.name, lawyer.firm_id || null, lawyer.firm_name || null,
    date || fallbackDate, time || '10:00 AM', consultation_type || 'Video',
    matter_summary || 'Preliminary legal consultation', lawyer.fee_paise, 'confirmed', meetLink, now
  );

  const payId = `pay_${Date.now()}`;
  const invNo = `INV-2026-${Math.floor(1000 + Math.random() * 9000)}`;
  const provRef = `PAY_LC_${Math.floor(100000 + Math.random() * 900000)}`;
  await db.run(
    `INSERT INTO payments (id, appointment_id, customer_id, lawyer_id, firm_id, firm_name, amount_paise, currency, status, provider_reference, invoice_number, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    payId, apptId, user.id, lawyer.user_id, lawyer.firm_id || null, lawyer.firm_name || null, lawyer.fee_paise, 'INR', 'succeeded', provRef, invNo, now
  );

  const conv = await db.get(
    `SELECT * FROM conversations WHERE channel_type = 'client_lawyer' AND customer_id = ? AND lawyer_id = ?`,
    user.id, lawyer.user_id
  );
  if (!conv) {
    const convId = `conv_${Date.now()}`;
    const msgText = `Appointment confirmed for ${date || fallbackDate} at ${time || '10:00 AM'} (${consultation_type || 'Video'}).`;
    await db.run(
      `INSERT INTO conversations (id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id, channel_type, channel_title, archived_by_json, last_message, last_message_at)
       VALUES (?, ?, ?, ?, ?, ?, 'client_lawyer', '', '[]', ?, ?)`,
      convId, user.id, user.name, lawyer.user_id, lawyer.firm_name ? `${lawyer.name} (${lawyer.firm_name})` : lawyer.name, lawyer.firm_id || null, msgText, now
    );

    await db.run(
      `INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
       VALUES (?, ?, 'system', 'LegalConnect Concierge', ?, ?, 'delivered')`,
      `msg_${Date.now()}`, convId, msgText, now
    );
  }

  await createNotification(
    lawyer.user_id,
    'appointment',
    'New Appointment Booked',
    `${user.name} booked a ${consultation_type || 'Video'} call on ${date || fallbackDate}.`,
    'calendar'
  );

  const io = getIO();
  if (io) {
    io.to(`user:${lawyer.user_id}`).emit('appointment:updated', { appointmentId: apptId });
    if (lawyer.firm_id) io.to(`firm:${lawyer.firm_id}`).emit('appointment:updated', { appointmentId: apptId });
  }

  const appt = await db.get('SELECT * FROM appointments WHERE id = ?', apptId);
  const payment = await db.get('SELECT * FROM payments WHERE id = ?', payId);
  res.status(201).json({ appointment: appt, payment });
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
  if (appt.slot_id) {
    await db.run(`UPDATE availability_slots SET status = 'available' WHERE id = ?`, appt.slot_id);
  }
  const updated = await db.get('SELECT * FROM appointments WHERE id = ?', appt.id);
  const io = getIO();
  if (io) {
    io.to(`user:${appt.customer_id}`).emit('appointment:updated', { appointmentId: appt.id });
    io.to(`user:${appt.lawyer_id}`).emit('appointment:updated', { appointmentId: appt.id });
  }
  res.json({ success: true, appointment: updated, message: 'Appointment cancelled.' });
}));

export default router;
