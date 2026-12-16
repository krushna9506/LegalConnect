import { db } from '../db/database.js';

export function formatLawyerProfile(p, includeEmail = false) {
  if (!p) return null;
  const { email, ...safeProfile } = p;
  return {
    ...(includeEmail ? { ...p } : safeProfile),
    languages: JSON.parse(p.languages_json || '[]'),
    specializations: JSON.parse(p.specializations_json || '[]'),
    consultation_modes: JSON.parse(p.consultation_modes_json || '[]'),
    availability_days: JSON.parse(p.availability_days_json || '[]')
  };
}

export async function getFirmWithMembers(firmId) {
  if (!firmId) return null;
  const firm = await db.get('SELECT * FROM firms WHERE id = ?', firmId);
  if (!firm) return null;

  const rows = await db.all(
    `SELECT u.id as user_id, u.name, u.firm_role as role_in_firm, u.email, u.status,
            COALESCE(lp.experience_years, 2) as experience_years,
            COALESCE(lp.specializations_json, '["General Practice"]') as specializations_json
     FROM users u
     LEFT JOIN lawyer_profiles lp ON lp.user_id = u.id
     WHERE u.firm_id = ? AND u.role = 'lawyer'`,
    firmId
  );

  const members = rows.map((m) => {
    const specs = JSON.parse(m.specializations_json || '[]');
    return {
      user_id: m.user_id,
      name: m.name,
      role_in_firm: m.role_in_firm || 'Associate',
      specialization: specs[0] || 'General Practice',
      email: m.email,
      experience_years: m.experience_years,
      status: m.status
    };
  });
  return { ...firm, members };
}

export async function hasAppointmentConnection(userAId, userBId) {
  if (!userAId || !userBId) return false;
  if (userAId === userBId) return true;

  const directAppt = await db.get(
    `SELECT id FROM appointments
     WHERE status IN ('confirmed', 'completed')
       AND ((customer_id = ? AND lawyer_id = ?) OR (customer_id = ? AND lawyer_id = ?))
     LIMIT 1`,
    userAId, userBId, userBId, userAId
  );
  if (directAppt) return true;

  const directCase = await db.get(
    `SELECT id FROM cases
     WHERE (customer_id = ? AND (lawyer_id = ? OR assigned_associate_id = ?))
        OR (customer_id = ? AND (lawyer_id = ? OR assigned_associate_id = ?))
     LIMIT 1`,
    userAId, userBId, userBId, userBId, userAId, userAId
  );
  if (directCase) return true;

  const directComplaint = await db.get(
    `SELECT id FROM complaints
     WHERE (customer_id = ? AND assigned_lawyer_id = ?)
        OR (customer_id = ? AND assigned_lawyer_id = ?)
     LIMIT 1`,
    userAId, userBId, userBId, userAId
  );
  if (directComplaint) return true;

  const uA = await db.get('SELECT id, role, firm_id FROM users WHERE id = ?', userAId);
  const uB = await db.get('SELECT id, role, firm_id FROM users WHERE id = ?', userBId);
  if (uA && uB) {
    if (uA.firm_id && uB.firm_id && uA.firm_id === uB.firm_id) return true;
    const cust = uA.role === 'customer' ? uA : uB.role === 'customer' ? uB : null;
    const law = uA.role === 'lawyer' ? uA : uB.role === 'lawyer' ? uB : null;
    if (cust && law && law.firm_id) {
      const firmAppt = await db.get(
        `SELECT id FROM appointments
         WHERE status IN ('confirmed', 'completed') AND customer_id = ? AND firm_id = ?
         LIMIT 1`,
        cust.id, law.firm_id
      );
      if (firmAppt) return true;

      const firmComplaint = await db.get(
        `SELECT id FROM complaints
         WHERE customer_id = ? AND assigned_firm_id = ?
         LIMIT 1`,
        cust.id, law.firm_id
      );
      if (firmComplaint) return true;
    }
  }
  return false;
}

export async function canUserAccessCase(user, caseRow) {
  if (!user || !caseRow || user.role === 'admin') return false;
  if (user.role === 'customer') {
    if (caseRow.customer_id === user.id) return true;
    if (
      caseRow.is_external_client &&
      caseRow.client_email &&
      user.email &&
      String(caseRow.client_email).trim().toLowerCase() === String(user.email).trim().toLowerCase()
    ) {
      return true;
    }
    return false;
  }
  if (user.role === 'lawyer') {
    if (caseRow.is_walled) {
      if (caseRow.lawyer_id === user.id) return true;
      if (user.practice_type === 'firm' && user.firm_id && caseRow.firm_id === user.firm_id) {
        if (user.firm_role === 'Managing Partner') return true;
        const allowed = JSON.parse(caseRow.walled_allowed_ids_json || '[]');
        return allowed.includes(user.id);
      }
      return false;
    }
    if (caseRow.lawyer_id === user.id || caseRow.assigned_associate_id === user.id) return true;
    if (user.practice_type === 'firm' && user.firm_id && caseRow.firm_id === user.firm_id) {
      return true;
    }
  }
  return false;
}

export async function canUserAccessDocument(user, docRow) {
  if (!user || !docRow || user.role === 'admin') return false;
  if (docRow.owner_id === user.id) return true;
  if (docRow.case_id) {
    const c = await db.get('SELECT * FROM cases WHERE id = ?', docRow.case_id);
    if (c && c.is_walled) {
      return canUserAccessCase(user, c);
    }
  }
  const shared = JSON.parse(docRow.shared_with_json || '[]');
  if (shared.includes(user.id)) return true;
  if (user.role === 'lawyer' && user.practice_type === 'firm' && user.firm_id && docRow.firm_id === user.firm_id) {
    if (docRow.case_id) {
      const c = await db.get('SELECT * FROM cases WHERE id = ?', docRow.case_id);
      if (c) return canUserAccessCase(user, c);
    }
    return true;
  }
  return false;
}

export function canUserAccessPayment(user, paymentRow) {
  if (!user || !paymentRow || user.role === 'admin') return false;
  if (user.role === 'customer') return paymentRow.customer_id === user.id;
  if (user.role === 'lawyer') {
    if (paymentRow.lawyer_id === user.id) return true;
    if (
      user.practice_type === 'firm' &&
      user.firm_id &&
      user.firm_role === 'Managing Partner' &&
      paymentRow.firm_id === user.firm_id
    ) {
      return true;
    }
  }
  return false;
}
