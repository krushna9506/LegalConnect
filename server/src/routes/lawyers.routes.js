import { Router } from 'express';
import { sqlite } from '../db/database.js';
import { formatLawyerProfile } from '../utils/permissions.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/', (req, res) => {
  const { query, specialization, location, max_fee, sort, practice_type } = req.query;
  let lawyers = sqlite.prepare(`SELECT * FROM lawyer_profiles WHERE verification_status = 'approved'`)
    .all()
    .map(formatLawyerProfile);

  if (query) {
    const q = String(query).toLowerCase();
    lawyers = lawyers.filter(l =>
      l.name.toLowerCase().includes(q) ||
      l.bio.toLowerCase().includes(q) ||
      (l.firm_name && l.firm_name.toLowerCase().includes(q)) ||
      l.specializations.some(s => s.toLowerCase().includes(q))
    );
  }
  if (practice_type && practice_type !== 'All') {
    lawyers = lawyers.filter(l => l.practice_type === practice_type);
  }
  if (specialization && specialization !== 'All') {
    lawyers = lawyers.filter(l => l.specializations.some(s => s.toLowerCase() === String(specialization).toLowerCase()));
  }
  if (location && location !== 'All') {
    lawyers = lawyers.filter(l => l.location.toLowerCase().includes(String(location).toLowerCase()));
  }
  if (max_fee) {
    const maxPaise = Number(max_fee) * 100;
    lawyers = lawyers.filter(l => l.fee_paise <= maxPaise);
  }
  if (sort === 'rating') lawyers.sort((a, b) => b.rating - a.rating);
  else if (sort === 'fee_low') lawyers.sort((a, b) => a.fee_paise - b.fee_paise);
  else if (sort === 'experience') lawyers.sort((a, b) => b.experience_years - a.experience_years);

  res.json({ total: lawyers.length, lawyers });
});

// Lawyer manages their own availability slots
router.get('/me/slots', requireAuth, (req, res) => {
  if (req.user.role !== 'lawyer') return res.status(403).json({ error: 'Lawyer access required' });
  const slots = sqlite.prepare('SELECT * FROM availability_slots WHERE lawyer_id = ? ORDER BY date ASC, start_time ASC').all(req.user.id);
  res.json({ slots });
});

router.post('/me/slots', requireAuth, (req, res) => {
  if (req.user.role !== 'lawyer') return res.status(403).json({ error: 'Only lawyers can manage availability slots' });
  const { date, start_time, end_time } = req.body;
  if (!date || !start_time || !end_time) {
    return res.status(400).json({ error: 'Date, start_time, and end_time are required' });
  }
  const slotId = `slot_${Date.now()}`;
  sqlite.prepare(`
    INSERT INTO availability_slots (id, lawyer_id, date, start_time, end_time, status)
    VALUES (?, ?, ?, ?, ?, 'available')
  `).run(slotId, req.user.id, date, start_time, end_time);
  const slot = sqlite.prepare('SELECT * FROM availability_slots WHERE id = ?').get(slotId);
  res.status(201).json({ success: true, slot });
});

router.delete('/me/slots/:slotId', requireAuth, (req, res) => {
  if (req.user.role !== 'lawyer') return res.status(403).json({ error: 'Only lawyers can remove availability slots' });
  const slot = sqlite.prepare('SELECT * FROM availability_slots WHERE id = ? AND lawyer_id = ?').get(req.params.slotId, req.user.id);
  if (!slot) return res.status(404).json({ error: 'Slot not found' });
  if (slot.status === 'booked') return res.status(409).json({ error: 'Cannot delete an already booked slot' });
  sqlite.prepare('DELETE FROM availability_slots WHERE id = ?').run(slot.id);
  res.json({ success: true });
});

router.put('/me', requireAuth, (req, res) => {
  if (req.user.role !== 'lawyer') return res.status(403).json({ error: 'Only lawyers can edit lawyer profiles' });
  const existing = sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(req.user.id);
  if (!existing) return res.status(404).json({ error: 'Profile not found' });

  const { bio, location, fee, specializations } = req.body;
  const newFeePaise = fee ? Number(fee) * 100 : existing.fee_paise;
  const newSpecsJson = Array.isArray(specializations) ? JSON.stringify(specializations) : existing.specializations_json;

  sqlite.prepare(`
    UPDATE lawyer_profiles SET bio = ?, location = ?, fee_paise = ?, specializations_json = ? WHERE user_id = ?
  `).run(bio ?? existing.bio, location ?? existing.location, newFeePaise, newSpecsJson, req.user.id);

  const updated = formatLawyerProfile(sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(req.user.id), true);
  res.json({ success: true, profile: updated });
});

router.post('/me/verification', requireAuth, (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer') return res.status(403).json({ error: 'Only lawyers can submit verification documents' });
  const { bar_registration, state_bar_council, id_document_key, enrollment_certificate_key } = req.body;
  if (!bar_registration || !state_bar_council) {
    return res.status(400).json({ error: 'Bar registration number and State Bar Council are required' });
  }

  sqlite.prepare(`UPDATE lawyer_profiles SET bar_registration = ?, verification_status = 'under_review' WHERE user_id = ?`)
    .run(bar_registration, user.id);

  let verif = sqlite.prepare('SELECT * FROM verifications WHERE lawyer_id = ?').get(user.id);
  const now = new Date().toISOString();
  if (verif) {
    sqlite.prepare(`
      UPDATE verifications
      SET bar_registration = ?, state_bar_council = ?, id_document_key = ?, enrollment_certificate_key = ?, status = 'under_review', submitted_at = ?, reviewed_by = NULL, decision_reason = NULL, reviewed_at = NULL
      WHERE id = ?
    `).run(bar_registration, state_bar_council, id_document_key || verif.id_document_key, enrollment_certificate_key || verif.enrollment_certificate_key, now, verif.id);
    verif = sqlite.prepare('SELECT * FROM verifications WHERE id = ?').get(verif.id);
  } else {
    const newVerifId = `verif_${Date.now()}`;
    sqlite.prepare(`
      INSERT INTO verifications (id, lawyer_id, lawyer_name, bar_registration, state_bar_council, id_document_key, enrollment_certificate_key, status, submitted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newVerifId, user.id, user.name, bar_registration, state_bar_council, id_document_key || 'BAR_ID.pdf', enrollment_certificate_key || 'ENROLLMENT_CERT.pdf', 'under_review', now);
    verif = sqlite.prepare('SELECT * FROM verifications WHERE id = ?').get(newVerifId);
  }

  res.status(201).json({ success: true, verification: verif });
});

router.get('/:id', (req, res) => {
  const row = sqlite.prepare('SELECT * FROM lawyer_profiles WHERE id = ? OR user_id = ?').get(req.params.id, req.params.id);
  if (!row) return res.status(404).json({ error: 'Lawyer profile not found' });
  const profile = formatLawyerProfile(row);
  const slots = sqlite.prepare(`SELECT * FROM availability_slots WHERE lawyer_id = ? AND status = 'available'`).all(profile.user_id);
  res.json({ profile, available_slots: slots });
});

export default router;
