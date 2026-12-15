import { Router } from 'express';
import { db } from '../db/database.js';
import { hashPassword, verifyPassword, signToken, sanitizeUser } from '../utils/auth.js';
import { formatLawyerProfile, getFirmWithMembers } from '../utils/permissions.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';

const router = Router();

router.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = await db.get('SELECT * FROM users WHERE LOWER(email) = LOWER(?)', email.trim());
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = signToken({ userId: user.id, role: user.role });
  const profile = user.role === 'lawyer'
    ? formatLawyerProfile(await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', user.id))
    : null;
  const firm = user.firm_id ? await getFirmWithMembers(user.firm_id) : null;

  res.json({ success: true, token, user: sanitizeUser(user), profile, firm });
}));

router.post('/register', asyncHandler(async (req, res) => {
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

  const existing = await db.get('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', email.trim());
  if (existing) {
    return res.status(409).json({ error: 'An account already exists with this email' });
  }

  const newId = `usr_${Date.now()}`;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  try {
    const { assignedFirmId, userRole } = await db.transaction(async (tx) => {
      let fId = null;
      let fName = null;
      let fRole = null;

      if (role === 'lawyer' && practice_type === 'firm') {
        if (firm_code && firm_code.trim()) {
          const existingFirm = await tx.get('SELECT * FROM firms WHERE UPPER(code) = UPPER(?)', firm_code.trim());
          if (!existingFirm) {
            const err = new Error(`No law firm found with invite code "${firm_code.trim()}"`);
            err.status = 404;
            throw err;
          }
          fId = existingFirm.id;
          fName = existingFirm.name;
          fRole = 'Associate';
        } else {
          const newFirmId = `firm_${Date.now()}`;
          const generatedCode = `FIRM-${Math.floor(1000 + Math.random() * 9000)}`;
          fId = newFirmId;
          fName = (firm_name && firm_name.trim()) || `${name} & Associates LLP`;
          fRole = 'Managing Partner';

          await tx.run(
            `INSERT INTO firms (id, name, code, registration_no, gstin, address, managing_partner_id, managing_partner_name, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            newFirmId, fName, generatedCode,
            firm_reg_no || `LLP-REG-${Math.floor(10000 + Math.random() * 90000)}`,
            firm_gstin || '27AABCA9999F1Z1',
            firm_address || 'Commercial Chambers, Financial District',
            newId, name, now
          );
        }
      }

      const uRole = role === 'lawyer' ? 'lawyer' : 'customer';
      const uStatus = uRole === 'lawyer' ? 'unverified' : 'active';
      const uPractice = uRole === 'lawyer' ? (practice_type || 'independent') : null;

      await tx.run(
        `INSERT INTO users (id, name, email, phone, password_hash, role, status, practice_type, firm_id, firm_name, firm_role, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId, name.trim(), email.trim().toLowerCase(), phone || '', passwordHash,
        uRole, uStatus, uPractice, fId, fName, fRole, now
      );

      if (uRole === 'lawyer') {
        const profId = `lawyer_prof_${Date.now()}`;
        const barReg = (bar_registration && bar_registration.trim()) || `BAR/${Math.floor(1000 + Math.random() * 9000)}/2026`;
        const specs = Array.isArray(specializations) && specializations.length > 0
          ? specializations
          : ['Corporate Law', 'Civil Disputes'];

        await tx.run(
          `INSERT INTO lawyer_profiles (id, user_id, name, email, bar_registration, experience_years, location, practice_type, firm_id, firm_name, firm_role, languages_json, fee_paise, rating, reviews_count, bio, specializations_json, verification_status, consultation_modes_json, availability_days_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          profId, newId, name.trim(), email.trim().toLowerCase(), barReg,
          Number(experience_years) || 3, location || 'Mumbai, Maharashtra', uPractice,
          fId, fName || 'Solo Lawyer', fRole || 'Principal Lawyer',
          JSON.stringify(['English', 'Hindi']), (Number(fee) || 1200) * 100, 5.0, 0,
          bio || `${fRole || 'Lawyer'} specializing in advisory and dispute resolution.`,
          JSON.stringify(specs), 'under_review',
          JSON.stringify(['Video', 'Phone']), JSON.stringify(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])
        );

        const day1 = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
        const day2 = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
        await tx.run(
          `INSERT INTO availability_slots (id, lawyer_id, date, start_time, end_time, status) VALUES (?, ?, ?, ?, ?, ?)`,
          `slot_${Date.now()}_1`, newId, day1, '10:00 AM', '10:45 AM', 'available'
        );
        await tx.run(
          `INSERT INTO availability_slots (id, lawyer_id, date, start_time, end_time, status) VALUES (?, ?, ?, ?, ?, ?)`,
          `slot_${Date.now()}_2`, newId, day2, '03:00 PM', '03:45 PM', 'available'
        );

        await tx.run(
          `INSERT INTO verifications (id, lawyer_id, lawyer_name, bar_registration, state_bar_council, id_document_key, enrollment_certificate_key, status, submitted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          `verif_${Date.now()}`, newId, name.trim(), barReg,
          state_bar_council || 'Bar Council of India',
          'GOVT_ID_UPLOAD.pdf', 'BAR_ENROLLMENT_CERT.pdf', 'under_review', now
        );
      }

      return { assignedFirmId: fId, userRole: uRole };
    });

    const user = await db.get('SELECT * FROM users WHERE id = ?', newId);
    const profile = userRole === 'lawyer'
      ? formatLawyerProfile(await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', newId))
      : null;
    const firm = assignedFirmId ? await getFirmWithMembers(assignedFirmId) : null;
    const token = signToken({ userId: user.id, role: user.role });

    res.status(201).json({ success: true, token, user: sanitizeUser(user), profile, firm });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Registration failed' });
  }
}));

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const profile = user.role === 'lawyer'
    ? formatLawyerProfile(await db.get('SELECT * FROM lawyer_profiles WHERE user_id = ?', user.id))
    : null;
  const firm = user.firm_id ? await getFirmWithMembers(user.firm_id) : null;
  res.json({ user: sanitizeUser(user), profile, firm });
}));

export default router;
