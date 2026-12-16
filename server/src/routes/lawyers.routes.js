import { Router } from 'express';
import { db } from '../db/database.js';
import { formatLawyerProfile } from '../utils/permissions.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const { query, specialization, location, max_fee, sort, practice_type } = req.query;
  const rows = await db.all(
    `SELECT lp.*
     FROM lawyer_profiles lp
     JOIN users u ON u.id = lp.user_id
     WHERE u.role = 'lawyer'
       AND u.status = 'active'
       AND lp.verification_status != 'rejected'`
  );
  let lawyers = rows.map((p) => formatLawyerProfile(p, false));

  if (query) {
    const q = String(query).toLowerCase();
    lawyers = lawyers.filter((l) =>
      l.name.toLowerCase().includes(q) ||
      l.bio.toLowerCase().includes(q) ||
      (l.firm_name && l.firm_name.toLowerCase().includes(q)) ||
      l.specializations.some((s) => s.toLowerCase().includes(q))
    );
  }
  if (practice_type && practice_type !== 'All') {
    lawyers = lawyers.filter((l) => l.practice_type === practice_type);
  }
  if (specialization && specialization !== 'All') {
    lawyers = lawyers.filter((l) => l.specializations.some((s) => s.toLowerCase() === String(specialization).toLowerCase()));
  }
  if (location && location !== 'All') {
    lawyers = lawyers.filter((l) => l.location.toLowerCase().includes(String(location).toLowerCase()));
  }
  if (max_fee) {
    const maxPaise = Number(max_fee) * 100;
    lawyers = lawyers.filter((l) => l.fee_paise <= maxPaise);
  }
  if (sort === 'rating') lawyers.sort((a, b) => b.rating - a.rating);
  else if (sort === 'fee_low') lawyers.sort((a, b) => a.fee_paise - b.fee_paise);
  else if (sort === 'experience') lawyers.sort((a, b) => b.experience_years - a.experience_years);

  res.json({ total: lawyers.length, lawyers });
}));

router.get('/me/slots', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'lawyer') return res.status(403).json({ error: 'Lawyer access required' });
  const slots = await db.all('SELECT * FROM availability_slots WHERE lawyer_id = ? ORDER BY date ASC, start_time ASC', req.user.id);
  res.json({ slots });
}));

router.post('/me/slots', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'lawyer') return res.status(403).json({ error: 'Only lawyers can manage availability slots' });
  const { date, start_time, end_time } = req.body;
  if (!date || !start_time || !end_time) {
    return res.status(400).json({ error: 'Date, start_time, and end_time are required' });
  }
  const slotId = `slot_${Date.now()}`;
  await db.run(
    `INSERT INTO availability_slots (id, lawyer_id, date, start_time, end_time, status)
     VALUES (?, ?, ?, ?, ?, 'available')`,
    slotId, req.user.id, date, start_time, end_time
  );
  const slot = await db.get('SELECT * FROM availability_slots WHERE id = ?', slotId);
  res.status(201).json({ success: true, slot });
}));

router.delete('/me/slots/:slotId', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'lawyer') return res.status(403).json({ error: 'Only lawyers can remove availability slots' });
  const slot = await db.get('SELECT * FROM availability_slots WHERE id = ? AND lawyer_id = ?', req.params.slotId, req.user.id);
  if (!slot) return res.status(404).json({ error: 'Slot not found' });
  if (slot.status === 'booked') return res.status(409).json({ error: 'Cannot delete an already booked slot' });
  await db.run('DELETE FROM availability_slots WHERE id = ?', slot.id);
  res.json({ success: true });
}));

router.put('/me', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'lawyer') return res.status(403).json({ error: 'Only lawyers can edit lawyer profiles' });
  const existing = await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', req.user.id);
  if (!existing) return res.status(404).json({ error: 'Profile not found' });

  const { bio, location, fee, specializations } = req.body;
  const newFeePaise = fee ? Number(fee) * 100 : existing.fee_paise;
  const newSpecsJson = Array.isArray(specializations) ? JSON.stringify(specializations) : existing.specializations_json;

  await db.run(
    `UPDATE lawyer_profiles SET bio = ?, location = ?, fee_paise = ?, specializations_json = ? WHERE user_id = ?`,
    bio ?? existing.bio, location ?? existing.location, newFeePaise, newSpecsJson, req.user.id
  );

  const updated = formatLawyerProfile(await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', req.user.id), true);
  res.json({ success: true, profile: updated });
}));

router.post('/me/verification', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') return res.status(403).json({ error: 'Only lawyers can submit verification documents' });
  const { bar_registration, state_bar_council, id_document_key, enrollment_certificate_key } = req.body;
  if (!bar_registration || !state_bar_council) {
    return res.status(400).json({ error: 'Bar registration number and State Bar Council are required' });
  }

  await db.run(
    `UPDATE lawyer_profiles SET bar_registration = ?, verification_status = 'under_review' WHERE user_id = ?`,
    bar_registration, user.id
  );

  let verif = await db.get('SELECT * FROM verifications WHERE lawyer_id = ?', user.id);
  const now = new Date().toISOString();
  if (verif) {
    await db.run(
      `UPDATE verifications
       SET bar_registration = ?, state_bar_council = ?, id_document_key = ?, enrollment_certificate_key = ?, status = 'under_review', submitted_at = ?, reviewed_by = NULL, decision_reason = NULL, reviewed_at = NULL
       WHERE id = ?`,
      bar_registration, state_bar_council, id_document_key || verif.id_document_key, enrollment_certificate_key || verif.enrollment_certificate_key, now, verif.id
    );
    verif = await db.get('SELECT * FROM verifications WHERE id = ?', verif.id);
  } else {
    const newVerifId = `verif_${Date.now()}`;
    await db.run(
      `INSERT INTO verifications (id, lawyer_id, lawyer_name, bar_registration, state_bar_council, id_document_key, enrollment_certificate_key, status, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newVerifId, user.id, user.name, bar_registration, state_bar_council, id_document_key || 'BAR_ID.pdf', enrollment_certificate_key || 'ENROLLMENT_CERT.pdf', 'under_review', now
    );
    verif = await db.get('SELECT * FROM verifications WHERE id = ?', newVerifId);
  }

  res.status(201).json({ success: true, verification: verif });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const row = await db.get('SELECT * FROM lawyer_profiles WHERE id = ? OR user_id = ?', req.params.id, req.params.id);
  if (!row) return res.status(404).json({ error: 'Lawyer profile not found' });
  const profile = formatLawyerProfile(row);
  const slots = await db.all(`SELECT * FROM availability_slots WHERE lawyer_id = ? AND status = 'available'`, profile.user_id);
  res.json({ profile, available_slots: slots });
}));

export default router;
