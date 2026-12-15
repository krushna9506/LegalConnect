import { Router } from 'express';
import { sqlite } from '../db/database.js';
import { hashPassword, verifyPassword, signToken, sanitizeUser } from '../utils/auth.js';
import { formatLawyerProfile, getFirmWithMembers } from '../utils/permissions.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.post('/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = sqlite.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = signToken({ userId: user.id, role: user.role });
  const profile = user.role === 'lawyer'
    ? formatLawyerProfile(sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(user.id))
    : null;
  const firm = user.firm_id ? getFirmWithMembers(user.firm_id) : null;

  res.json({ success: true, token, user: sanitizeUser(user), profile, firm });
});

router.post('/register', (req, res) => {
  const {
    name, email, phone, password, role, practice_type,
    firm_name, firm_code, firm_reg_no, firm_gstin, firm_address,
    bar_registration, state_bar_council, experience_years, location, fee, bio, specializations
  } = req.body;

  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'Name, email, password, and account role are required' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const existing = sqlite.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (existing) {
    return res.status(409).json({ error: 'An account already exists with this email' });
  }

  const newId = `usr_${Date.now()}`;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  let assignedFirmId = null;
  let assignedFirmName = null;
  let assignedFirmRole = null;

  const tx = sqlite.prepare('BEGIN');
  const commit = sqlite.prepare('COMMIT');
  const rollback = sqlite.prepare('ROLLBACK');

  try {
    tx.run();

    if (role === 'lawyer' && practice_type === 'firm') {
      if (firm_code && firm_code.trim()) {
        const existingFirm = sqlite.prepare('SELECT * FROM firms WHERE UPPER(code) = UPPER(?)').get(firm_code.trim());
        if (!existingFirm) {
          rollback.run();
          return res.status(404).json({ error: `No law firm found with invite code "${firm_code.trim()}"` });
        }
        assignedFirmId = existingFirm.id;
        assignedFirmName = existingFirm.name;
        assignedFirmRole = 'Associate';
      } else {
        const newFirmId = `firm_${Date.now()}`;
        const generatedCode = `FIRM-${Math.floor(1000 + Math.random() * 9000)}`;
        assignedFirmId = newFirmId;
        assignedFirmName = (firm_name && firm_name.trim()) || `${name} & Associates LLP`;
        assignedFirmRole = 'Managing Partner';

        sqlite.prepare(`
          INSERT INTO firms (id, name, code, registration_no, gstin, address, managing_partner_id, managing_partner_name, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          newFirmId, assignedFirmName, generatedCode,
          firm_reg_no || `LLP-REG-${Math.floor(10000 + Math.random() * 90000)}`,
          firm_gstin || '27AABCA9999F1Z1',
          firm_address || 'Commercial Chambers, Financial District',
          newId, name, now
        );
      }
    }

    const userRole = role === 'lawyer' ? 'lawyer' : 'customer';
    const userStatus = userRole === 'lawyer' ? 'unverified' : 'active';
    const userPracticeType = userRole === 'lawyer' ? (practice_type || 'independent') : null;

    sqlite.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, role, status, practice_type, firm_id, firm_name, firm_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId, name.trim(), email.trim().toLowerCase(), phone || '', passwordHash,
      userRole, userStatus, userPracticeType, assignedFirmId, assignedFirmName, assignedFirmRole, now
    );

    if (userRole === 'lawyer') {
      const profId = `lawyer_prof_${Date.now()}`;
      const barReg = (bar_registration && bar_registration.trim()) || `BAR/${Math.floor(1000 + Math.random() * 9000)}/2026`;
      const specs = Array.isArray(specializations) && specializations.length > 0
        ? specializations
        : ['Corporate Law', 'Civil Disputes'];

      sqlite.prepare(`
        INSERT INTO lawyer_profiles (id, user_id, name, email, bar_registration, experience_years, location, practice_type, firm_id, firm_name, firm_role, languages_json, fee_paise, rating, reviews_count, bio, specializations_json, verification_status, consultation_modes_json, availability_days_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        profId, newId, name.trim(), email.trim().toLowerCase(), barReg,
        Number(experience_years) || 3, location || 'Mumbai, Maharashtra', userPracticeType,
        assignedFirmId, assignedFirmName || 'Independent Chambers', assignedFirmRole || 'Principal Advocate',
        JSON.stringify(['English', 'Hindi']), (Number(fee) || 1200) * 100, 5.0, 0,
        bio || `${assignedFirmRole || 'Advocate'} specializing in advisory and litigation.`,
        JSON.stringify(specs), 'under_review',
        JSON.stringify(['Video', 'Phone']), JSON.stringify(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])
      );

      const day1 = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const day2 = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      const insertSlot = sqlite.prepare(`
        INSERT INTO availability_slots (id, lawyer_id, date, start_time, end_time, status)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      insertSlot.run(`slot_${Date.now()}_1`, newId, day1, '10:00 AM', '10:45 AM', 'available');
      insertSlot.run(`slot_${Date.now()}_2`, newId, day2, '03:00 PM', '03:45 PM', 'available');

      sqlite.prepare(`
        INSERT INTO verifications (id, lawyer_id, lawyer_name, bar_registration, state_bar_council, id_document_key, enrollment_certificate_key, status, submitted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `verif_${Date.now()}`, newId, name.trim(), barReg,
        state_bar_council || 'Bar Council of India',
        'GOVT_ID_UPLOAD.pdf', 'BAR_ENROLLMENT_CERT.pdf', 'under_review', now
      );
    }

    commit.run();

    const user = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(newId);
    const profile = userRole === 'lawyer'
      ? formatLawyerProfile(sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(newId))
      : null;
    const firm = assignedFirmId ? getFirmWithMembers(assignedFirmId) : null;
    const token = signToken({ userId: user.id, role: user.role });

    res.status(201).json({ success: true, token, user: sanitizeUser(user), profile, firm });
  } catch (err) {
    try { rollback.run(); } catch {}
    res.status(500).json({ error: err.message || 'Registration failed' });
  }
});

router.get('/me', requireAuth, (req, res) => {
  const user = req.user;
  const profile = user.role === 'lawyer'
    ? formatLawyerProfile(sqlite.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(user.id))
    : null;
  const firm = user.firm_id ? getFirmWithMembers(user.firm_id) : null;
  res.json({ user: sanitizeUser(user), profile, firm });
});

export default router;
