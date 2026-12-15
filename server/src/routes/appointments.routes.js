import { Router } from 'express';
import { sqlite } from '../db/database.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { createNotification, getIO } from '../services/notifications.js';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role === 'admin') {
    return res.status(403).json({ error: 'Private consultations are restricted to the client and assigned counsel.' });
  }
  let rows = [];
  if (user.role === 'customer') {
    rows = sqlite.prepare('SELECT * FROM appointments WHERE customer_id = ? ORDER BY created_at DESC').all(user.id);
  } else if (user.role === 'lawyer') {
    if (user.status !== 'active') return res.json({ appointments: [] });
    if (user.practice_type === 'firm' && user.firm_id && user.firm_role === 'Managing Partner') {
      rows = sqlite.prepare('SELECT * FROM appointments WHERE firm_id = ? OR lawyer_id = ? ORDER BY created_at DESC').all(user.firm_id, user.id);
    } else {
      rows = sqlite.prepare('SELECT * FROM appointments WHERE lawyer_id = ? ORDER BY created_at DESC').all(user.id);
    }
  }
  res.json({ appointments: rows });
});

router.post('/', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role !== 'customer') {
    return res.status(403).json({ error: 'Only client accounts can book consultations.' });
  }
  const { lawyer_id, slot_id, date, time, consultation_type, matter_summary } = req.body;

  const lawyer = sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(lawyer_id);
  if (!lawyer) return res.status(404).json({ error: 'Lawyer not found' });

  if (slot_id) {
    sqlite.prepare(`UPDATE availability_slots SET status = 'booked' WHERE id = ?`).run(slot_id);
  }

  const now = new Date().toISOString();
  const apptId = `apt_${Date.now()}`;
  const meetLink = `in-app://call/${apptId}`;

  sqlite.prepare(`
    INSERT INTO appointments (id, slot_id, customer_id, customer_name, customer_email, lawyer_id, lawyer_name, firm_id, firm_name, date, time, consultation_type, matter_summary, amount_paise, status, meet_link, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    apptId, slot_id || null, user.id, user.name, user.email,
    lawyer.user_id, lawyer.name, lawyer.firm_id || null, lawyer.firm_name || null,
    date || '2026-12-16', time || '10:00 AM', consultation_type || 'Video',
    matter_summary || 'Preliminary legal consultation', lawyer.fee_paise, 'confirmed', meetLink, now
  );

  const payId = `pay_${Date.now()}`;
  const invNo = `INV-2026-${Math.floor(1000 + Math.random() * 9000)}`;
  const provRef = `PAY_LC_${Math.floor(100000 + Math.random() * 900000)}`;
  sqlite.prepare(`
    INSERT INTO payments (id, appointment_id, customer_id, lawyer_id, firm_id, firm_name, amount_paise, currency, status, provider_reference, invoice_number, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(payId, apptId, user.id, lawyer.user_id, lawyer.firm_id || null, lawyer.firm_name || null, lawyer.fee_paise, 'INR', 'succeeded', provRef, invNo, now);

  let conv = sqlite.prepare('SELECT * FROM conversations WHERE customer_id = ? AND lawyer_id = ?').get(user.id, lawyer.user_id);
  if (!conv) {
    const convId = `conv_${Date.now()}`;
    const msgText = `Appointment confirmed for ${date || '2026-12-16'} at ${time || '10:00 AM'} (${consultation_type || 'Video'}).`;
    sqlite.prepare(`
      INSERT INTO conversations (id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id, archived_by_json, last_message, last_message_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(convId, user.id, user.name, lawyer.user_id, lawyer.firm_name ? `${lawyer.name} (${lawyer.firm_name})` : lawyer.name, lawyer.firm_id || null, '[]', msgText, now);

    sqlite.prepare(`
      INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(`msg_${Date.now()}`, convId, 'system', 'LegalConnect Concierge', msgText, now, 'delivered');
  }

  createNotification(
    lawyer.user_id,
    'appointment',
    'New Consultation Booked',
    `${user.name} booked a ${consultation_type || 'Video'} consultation on ${date || '2026-12-16'}.`,
    'calendar'
  );

  const io = getIO();
  if (io) {
    io.to(`user:${lawyer.user_id}`).emit('appointment:updated', { appointmentId: apptId });
    if (lawyer.firm_id) io.to(`firm:${lawyer.firm_id}`).emit('appointment:updated', { appointmentId: apptId });
  }

  const appt = sqlite.prepare('SELECT * FROM appointments WHERE id = ?').get(apptId);
  const payment = sqlite.prepare('SELECT * FROM payments WHERE id = ?').get(payId);
  res.status(201).json({ appointment: appt, payment });
});

router.post('/:id/cancel', requireAuth, (req, res) => {
  const appt = sqlite.prepare('SELECT * FROM appointments WHERE id = ?').get(req.params.id);
  if (!appt) return res.status(404).json({ error: 'Appointment not found' });

  const isManagingPartner =
    req.user.role === 'lawyer' &&
    req.user.firm_id &&
    req.user.firm_role === 'Managing Partner' &&
    appt.firm_id === req.user.firm_id;
  if (appt.customer_id !== req.user.id && appt.lawyer_id !== req.user.id && !isManagingPartner) {
    return res.status(403).json({ error: 'Access denied to this appointment' });
  }

  sqlite.prepare(`UPDATE appointments SET status = 'cancelled' WHERE id = ?`).run(appt.id);
  if (appt.slot_id) {
    sqlite.prepare(`UPDATE availability_slots SET status = 'available' WHERE id = ?`).run(appt.slot_id);
  }
  const updated = sqlite.prepare('SELECT * FROM appointments WHERE id = ?').get(appt.id);
  const io = getIO();
  if (io) {
    io.to(`user:${appt.customer_id}`).emit('appointment:updated', { appointmentId: appt.id });
    io.to(`user:${appt.lawyer_id}`).emit('appointment:updated', { appointmentId: appt.id });
  }
  res.json({ success: true, appointment: updated, message: 'Appointment cancelled.' });
});

export default router;
