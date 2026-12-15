import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, asyncHandler } from '../middleware/auth.middleware.js';
import { createNotification, getIO } from '../services/notifications.js';

const router = Router();

const VALID_STAGES = ['registered', 'under_review', 'legal_notice', 'resolved'];

function computeJurisdiction(claimPaise) {
  const claimRupees = claimPaise / 100;
  if (claimRupees <= 5000000) return 'District Commission (≤ ₹50L)';
  if (claimRupees <= 20000000) return 'State Commission (₹50L – ₹2Cr)';
  return 'National Commission (> ₹2Cr)';
}

function formatComplaintRow(row, viewer, proposals = []) {
  const isOwner = viewer?.role === 'customer' && row.customer_id === viewer.id;
  const isAssignedLawyer =
    viewer?.role === 'lawyer' &&
    (row.assigned_lawyer_id === viewer.id ||
      (viewer.practice_type === 'firm' && viewer.firm_id && row.assigned_firm_id === viewer.firm_id));

  const maskName = (name) => {
    const parts = String(name || 'Verified Consumer').trim().split(/\s+/);
    if (parts.length === 1) return `${parts[0]} (${row.city})`;
    return `${parts[0]} ${parts[parts.length - 1].charAt(0)}.`;
  };

  return {
    id: row.id,
    reference_no: row.reference_no,
    customer_id: isOwner || isAssignedLawyer ? row.customer_id : undefined,
    customer_name: isOwner || isAssignedLawyer ? row.customer_name : maskName(row.customer_name),
    city: row.city,
    company_name: row.company_name,
    category: row.category,
    claim_amount_paise: row.claim_amount_paise,
    jurisdiction_tier: row.jurisdiction_tier,
    plan_tier: row.plan_tier,
    plan_fee_paise: row.plan_fee_paise,
    incident_date: row.incident_date,
    summary: row.summary,
    relief_sought: row.relief_sought,
    evidence_checklist: JSON.parse(row.evidence_checklist_json || '[]'),
    is_public: Boolean(row.is_public),
    status: row.status,
    assigned_lawyer_id: row.assigned_lawyer_id,
    assigned_lawyer_name: row.assigned_lawyer_name,
    assigned_firm_id: row.assigned_firm_id,
    assigned_firm_name: row.assigned_firm_name,
    case_id: isOwner || isAssignedLawyer ? row.case_id : null,
    legal_notice_text: isOwner || isAssignedLawyer ? row.legal_notice_text : null,
    resolution_note: row.resolution_note,
    created_at: row.created_at,
    updated_at: row.updated_at,
    proposals
  };
}

// Public Consumer Forum Feed (requires login inside platform, returns strictly anonymized public grievances)
router.get('/forum', requireAuth, asyncHandler(async (req, res) => {
  const rows = await db.all(`SELECT * FROM complaints WHERE is_public = 1 ORDER BY updated_at DESC`);

  const forumItems = rows.map((row) => ({
    id: row.id,
    reference_no: row.reference_no,
    consumer_label: `Verified Consumer · ${row.city}`,
    city: row.city,
    company_name: row.company_name,
    category: row.category,
    claim_amount_paise: row.claim_amount_paise,
    jurisdiction_tier: row.jurisdiction_tier,
    status: row.status,
    summary: row.summary,
    relief_sought: row.relief_sought,
    resolution_note: row.resolution_note,
    assigned_firm_name: row.assigned_firm_name || (row.assigned_lawyer_name ? 'Verified Advocate Assigned' : null),
    created_at: row.created_at,
    updated_at: row.updated_at
  }));

  res.json({ forum: forumItems });
}));

// Workspace Complaints (Role-Scoped)
router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;

  if (user.role === 'customer') {
    const rows = await db.all(`SELECT * FROM complaints WHERE customer_id = ? ORDER BY created_at DESC`, user.id);
    const enriched = [];
    for (const r of rows) {
      const proposals = await db.all(
        `SELECT * FROM complaint_proposals WHERE complaint_id = ? ORDER BY created_at DESC`,
        r.id
      );
      enriched.push(formatComplaintRow(r, user, proposals));
    }
    return res.json({ complaints: enriched });
  }

  if (user.role === 'lawyer') {
    if (user.status !== 'active') {
      return res.json({ complaints: [] });
    }
    const rows = (user.practice_type === 'firm' && user.firm_id)
      ? await db.all(
          `SELECT * FROM complaints
           WHERE assigned_lawyer_id = ?
              OR assigned_firm_id = ?
              OR assigned_lawyer_id IS NULL
           ORDER BY updated_at DESC`,
          user.id, user.firm_id
        )
      : await db.all(
          `SELECT * FROM complaints
           WHERE assigned_lawyer_id = ?
              OR assigned_lawyer_id IS NULL
           ORDER BY updated_at DESC`,
          user.id
        );

    const enriched = [];
    for (const r of rows) {
      const proposals = await db.all(
        `SELECT * FROM complaint_proposals WHERE complaint_id = ? AND lawyer_id = ? ORDER BY created_at DESC`,
        r.id, user.id
      );
      enriched.push(formatComplaintRow(r, user, proposals));
    }
    return res.json({ complaints: enriched });
  }

  // Admin gets compliance metadata only
  const rows = await db.all(`SELECT * FROM complaints ORDER BY created_at DESC`);
  return res.json({
    complaints: rows.map((r) => ({
      id: r.id,
      reference_no: r.reference_no,
      city: r.city,
      company_name: r.company_name,
      category: r.category,
      claim_amount_paise: r.claim_amount_paise,
      jurisdiction_tier: r.jurisdiction_tier,
      plan_tier: r.plan_tier,
      status: r.status,
      is_public: Boolean(r.is_public),
      created_at: r.created_at
    }))
  });
}));

// File a New Consumer Complaint (Customer only)
router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'customer') {
    return res.status(403).json({ error: 'Only consumer/client accounts can file consumer complaints.' });
  }

  const {
    company_name,
    category,
    city,
    claim_amount_rupees,
    incident_date,
    summary,
    relief_sought,
    evidence_checklist,
    plan_tier,
    is_public
  } = req.body;

  if (!company_name?.trim() || !category?.trim() || !summary?.trim()) {
    return res.status(400).json({ error: 'Company name, dispute category, and complaint summary are required.' });
  }

  const claimRupeesNum = Math.max(0, Number(claim_amount_rupees) || 0);
  const claimPaise = Math.round(claimRupeesNum * 100);
  const jurisdiction = computeJurisdiction(claimPaise);

  const selectedPlan = plan_tier === 'notice_plus' ? 'notice_plus' : 'standard';
  const planFeePaise = selectedPlan === 'notice_plus' ? 294900 : 176900; // ₹2,499+18%GST or ₹1,499+18%GST
  const now = new Date().toISOString();
  const complaintId = `cmp_${Date.now()}`;
  const refNo = `LC-CMP-2026-${Math.floor(100 + Math.random() * 899)}`;

  await db.run(
    `INSERT INTO complaints (
       id, reference_no, customer_id, customer_name, city, company_name, category,
       claim_amount_paise, jurisdiction_tier, plan_tier, plan_fee_paise, incident_date,
       summary, relief_sought, evidence_checklist_json, is_public, status,
       resolution_note, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    complaintId,
    refNo,
    user.id,
    user.name,
    (city || 'Mumbai').trim(),
    company_name.trim(),
    category.trim(),
    claimPaise,
    jurisdiction,
    selectedPlan,
    planFeePaise,
    incident_date || now.slice(0, 10),
    summary.trim(),
    (relief_sought || 'Full Refund & Statutory Compensation').trim(),
    JSON.stringify(Array.isArray(evidence_checklist) ? evidence_checklist : []),
    is_public === false ? 0 : 1,
    'registered',
    'Complaint registered & verified under Consumer Protection Act, 2019. Open for verified advocate review.',
    now,
    now
  );

  // Record GST Invoice in payments
  const payId = `pay_${Date.now()}`;
  const invNo = `INV-2026-${Math.floor(1000 + Math.random() * 9000)}`;
  const provRef = `PAY_LC_CMP_${Math.floor(100000 + Math.random() * 900000)}`;
  await db.run(
    `INSERT INTO payments (id, appointment_id, customer_id, lawyer_id, firm_id, firm_name, amount_paise, currency, status, provider_reference, invoice_number, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    payId,
    complaintId,
    user.id,
    'platform_legalconnect',
    null,
    selectedPlan === 'notice_plus' ? 'LegalConnect Notice+ Filing (incl. 18% GST)' : 'LegalConnect Standard Filing (incl. 18% GST)',
    planFeePaise,
    'INR',
    'succeeded',
    provRef,
    invNo,
    now
  );

  // Notify verified active advocates about the new open consumer grievance
  const activeLawyers = await db.all(`SELECT id FROM users WHERE role = 'lawyer' AND status = 'active'`);
  const io = getIO();
  for (const lw of activeLawyers) {
    await createNotification(
      lw.id,
      'complaint',
      'New Consumer Grievance Open',
      `${category} complaint (${refNo}) against ${company_name.trim()} in ${city || 'India'}. Submit a strategy proposal.`,
      'complaints'
    );
    if (io) io.to(`user:${lw.id}`).emit('complaint:updated', { complaintId });
  }

  const created = await db.get(`SELECT * FROM complaints WHERE id = ?`, complaintId);
  const payment = await db.get(`SELECT * FROM payments WHERE id = ?`, payId);
  res.status(201).json({ success: true, complaint: formatComplaintRow(created, user, []), payment });
}));

// Verified Lawyer submits strategy + fee proposal on an unassigned complaint
router.post('/:id/proposals', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'lawyer' || user.status !== 'active') {
    return res.status(403).json({ error: 'Only Bar Council verified advocates can submit grievance proposals.' });
  }

  const complaint = await db.get(`SELECT * FROM complaints WHERE id = ?`, req.params.id);
  if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });
  if (complaint.assigned_lawyer_id && complaint.assigned_lawyer_id !== user.id) {
    return res.status(400).json({ error: 'This complaint has already been assigned to counsel.' });
  }

  const { proposed_fee_rupees, estimated_days, strategy_summary } = req.body;
  if (!strategy_summary?.trim()) {
    return res.status(400).json({ error: 'Action plan / legal notice strategy is required.' });
  }

  const propId = `prop_${Date.now()}`;
  const now = new Date().toISOString();
  const feePaise = Math.max(0, Math.round((Number(proposed_fee_rupees) || 2500) * 100));

  await db.run(
    `INSERT INTO complaint_proposals (id, complaint_id, lawyer_id, lawyer_name, firm_id, firm_name, proposed_fee_paise, estimated_days, strategy_summary, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    propId,
    complaint.id,
    user.id,
    user.name,
    user.practice_type === 'firm' ? user.firm_id : null,
    user.practice_type === 'firm' ? user.firm_name : 'Independent Chambers',
    feePaise,
    Math.max(1, Number(estimated_days) || 14),
    strategy_summary.trim(),
    'pending',
    now
  );

  if (complaint.status === 'registered') {
    await db.run(`UPDATE complaints SET status = 'under_review', updated_at = ? WHERE id = ?`, now, complaint.id);
  }

  await createNotification(
    complaint.customer_id,
    'complaint',
    `New Advocate Proposal on ${complaint.reference_no}`,
    `${user.name} proposed an action plan for your grievance against ${complaint.company_name}.`,
    'complaints'
  );

  const io = getIO();
  if (io) {
    io.to(`user:${complaint.customer_id}`).emit('complaint:updated', { complaintId: complaint.id });
    io.to(`user:${user.id}`).emit('complaint:updated', { complaintId: complaint.id });
  }

  const proposal = await db.get(`SELECT * FROM complaint_proposals WHERE id = ?`, propId);
  res.status(201).json({ success: true, proposal });
}));

// Customer accepts an advocate's proposal -> assigns counsel, opens linked Case Matter & enables direct chat
router.post('/:id/accept-proposal', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const { proposal_id } = req.body;
  const complaint = await db.get(`SELECT * FROM complaints WHERE id = ?`, req.params.id);
  if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });
  if (user.role !== 'customer' || complaint.customer_id !== user.id) {
    return res.status(403).json({ error: 'Only the filing consumer can accept an advocate proposal.' });
  }

  const proposal = await db.get(
    `SELECT * FROM complaint_proposals WHERE id = ? AND complaint_id = ?`,
    proposal_id, complaint.id
  );
  if (!proposal) return res.status(404).json({ error: 'Proposal not found.' });

  const now = new Date().toISOString();
  await db.run(`UPDATE complaint_proposals SET status = 'accepted' WHERE id = ?`, proposal.id);
  await db.run(`UPDATE complaint_proposals SET status = 'declined' WHERE complaint_id = ? AND id != ?`, complaint.id, proposal.id);

  // Create connected Case Matter so messaging, calling, tasks & vault automatically connect
  const caseId = `case_cmp_${Date.now()}`;
  const caseTitle = `${complaint.reference_no}: ${complaint.company_name} (${complaint.category})`;
  await db.run(
    `INSERT INTO cases (id, title, category, customer_id, customer_name, lawyer_id, lawyer_name, firm_id, firm_name, status, priority, created_at, next_hearing_or_step)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    caseId,
    caseTitle,
    complaint.category,
    user.id,
    user.name,
    proposal.lawyer_id,
    proposal.lawyer_name,
    proposal.firm_id || null,
    proposal.firm_name || 'Independent Chambers',
    'active',
    'high',
    now,
    `Draft & dispatch statutory Legal Notice within ${proposal.estimated_days} days`
  );

  await db.run(
    `INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    `ev_${Date.now()}`,
    caseId,
    proposal.lawyer_name,
    'milestone',
    'Consumer Grievance Accepted',
    `Proposal accepted on complaint ${complaint.reference_no} (${complaint.jurisdiction_tier}). Action Plan: ${proposal.strategy_summary}`,
    0,
    now
  );

  // Ensure direct Messenger thread exists
  const conv = await db.get(
    `SELECT * FROM conversations WHERE channel_type = 'client_lawyer' AND customer_id = ? AND lawyer_id = ?`,
    user.id, proposal.lawyer_id
  );
  if (!conv) {
    const convId = `conv_${Date.now()}`;
    const intro = `Advocate proposal accepted for Consumer Grievance ${complaint.reference_no} against ${complaint.company_name}.`;
    await db.run(
      `INSERT INTO conversations (id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id, channel_type, channel_title, archived_by_json, last_message, last_message_at)
       VALUES (?, ?, ?, ?, ?, ?, 'client_lawyer', '', ?, ?, ?)`,
      convId,
      user.id,
      user.name,
      proposal.lawyer_id,
      proposal.firm_id ? `${proposal.lawyer_name} (${proposal.firm_name})` : proposal.lawyer_name,
      proposal.firm_id || null,
      '[]',
      intro,
      now
    );
    await db.run(
      `INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      `msg_${Date.now()}`, convId, 'system', 'LegalConnect Concierge', intro, now, 'delivered'
    );
  }

  await db.run(
    `UPDATE complaints
     SET assigned_lawyer_id = ?, assigned_lawyer_name = ?, assigned_firm_id = ?, assigned_firm_name = ?,
         case_id = ?, status = 'under_review', resolution_note = ?, updated_at = ?
     WHERE id = ?`,
    proposal.lawyer_id,
    proposal.lawyer_name,
    proposal.firm_id || null,
    proposal.firm_name || null,
    caseId,
    `Counsel assigned: ${proposal.lawyer_name}. Case docket ${caseId} opened for notice drafting.`,
    now,
    complaint.id
  );

  await createNotification(
    proposal.lawyer_id,
    'complaint',
    `Proposal Accepted: ${complaint.reference_no}`,
    `${user.name} accepted your strategy proposal. Case docket & direct messaging are now active.`,
    'complaints'
  );

  const io = getIO();
  if (io) {
    io.to(`user:${user.id}`).emit('complaint:updated', { complaintId: complaint.id });
    io.to(`user:${proposal.lawyer_id}`).emit('complaint:updated', { complaintId: complaint.id });
    io.to(`user:${proposal.lawyer_id}`).emit('firm:updated', { caseId });
    if (proposal.firm_id) io.to(`firm:${proposal.firm_id}`).emit('firm:updated', { caseId });
  }

  const updated = await db.get(`SELECT * FROM complaints WHERE id = ?`, complaint.id);
  const proposals = await db.all(`SELECT * FROM complaint_proposals WHERE complaint_id = ?`, complaint.id);
  res.json({ success: true, complaint: formatComplaintRow(updated, user, proposals), case_id: caseId });
}));

// Assigned Lawyer updates 4-stage progress tracker or legal notice text
router.patch('/:id/stage', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const complaint = await db.get(`SELECT * FROM complaints WHERE id = ?`, req.params.id);
  if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });

  const isAssignedLawyer =
    user.role === 'lawyer' &&
    user.status === 'active' &&
    (complaint.assigned_lawyer_id === user.id ||
      (user.practice_type === 'firm' && user.firm_id && complaint.assigned_firm_id === user.firm_id));

  if (!isAssignedLawyer) {
    return res.status(403).json({ error: 'Only the assigned verified advocate can advance grievance stages.' });
  }

  const { status, resolution_note, legal_notice_text } = req.body;
  if (status && !VALID_STAGES.includes(status)) {
    return res.status(400).json({ error: 'Invalid complaint stage.' });
  }

  const now = new Date().toISOString();
  const nextStatus = status || complaint.status;
  const nextNote = resolution_note !== undefined ? resolution_note : complaint.resolution_note;
  const nextNotice = legal_notice_text !== undefined ? legal_notice_text : complaint.legal_notice_text;

  await db.run(
    `UPDATE complaints
     SET status = ?, resolution_note = ?, legal_notice_text = ?, updated_at = ?
     WHERE id = ?`,
    nextStatus, nextNote, nextNotice, now, complaint.id
  );

  if (complaint.case_id) {
    await db.run(
      `INSERT INTO case_events (id, case_id, actor, event_type, action, details, is_internal, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      `ev_${Date.now()}`,
      complaint.case_id,
      user.name,
      'milestone',
      `Grievance Stage: ${nextStatus.replace('_', ' ').toUpperCase()}`,
      nextNote || `Updated complaint ${complaint.reference_no} status.`,
      0,
      now
    );
  }

  await createNotification(
    complaint.customer_id,
    'complaint',
    `Complaint ${complaint.reference_no} → ${nextStatus.replace('_', ' ').toUpperCase()}`,
    nextNote || `Your consumer complaint against ${complaint.company_name} moved to ${nextStatus.replace('_', ' ')}.`,
    'complaints'
  );

  const io = getIO();
  if (io) {
    io.to(`user:${complaint.customer_id}`).emit('complaint:updated', { complaintId: complaint.id });
    io.to(`user:${user.id}`).emit('complaint:updated', { complaintId: complaint.id });
  }

  const updated = await db.get(`SELECT * FROM complaints WHERE id = ?`, complaint.id);
  res.json({ success: true, complaint: formatComplaintRow(updated, user, []) });
}));

// Generate structured Statutory Legal Notice draft under Consumer Protection Act, 2019
router.post('/:id/legal-notice-draft', requireAuth, asyncHandler(async (req, res) => {
  const user = req.user;
  const complaint = await db.get(`SELECT * FROM complaints WHERE id = ?`, req.params.id);
  if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });

  const isOwner = user.role === 'customer' && complaint.customer_id === user.id;
  const isAssignedLawyer =
    user.role === 'lawyer' &&
    (complaint.assigned_lawyer_id === user.id ||
      (user.practice_type === 'firm' && user.firm_id && complaint.assigned_firm_id === user.firm_id));

  if (!isOwner && !isAssignedLawyer) {
    return res.status(403).json({ error: 'Access denied to draft legal notice for this grievance.' });
  }

  const claimFormatted = `₹${Math.round(complaint.claim_amount_paise / 100).toLocaleString('en-IN')}`;
  const counselLine = complaint.assigned_lawyer_name || 'Empanelled Independent Advocate';
  const today = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });

  const noticeText = [
    `STATUTORY LEGAL NOTICE`,
    `Under Section 2(9) & Section 35 of the Consumer Protection Act, 2019`,
    `Reference No: ${complaint.reference_no} | Date: ${today}`,
    ``,
    `TO:`,
    `The Managing Director / Grievance Redressal Officer`,
    `${complaint.company_name}`,
    `Jurisdiction: ${complaint.city}, India`,
    ``,
    `ON BEHALF OF COMPLAINANT: ${complaint.customer_name}`,
    `THROUGH COUNSEL: ${counselLine}${complaint.assigned_firm_name ? ` (${complaint.assigned_firm_name})` : ''}`,
    ``,
    `SUBJECT: Notice for Deficiency in Service / Unfair Trade Practice (${complaint.category}) & Demand for ${claimFormatted}`,
    ``,
    `Sir / Madam,`,
    `1. That our client/complainant availed products/services from your organization on ${complaint.incident_date}.`,
    `2. Statement of Grievance: ${complaint.summary}`,
    `3. Relief Demanded: ${complaint.relief_sought} (Total Claim Value: ${claimFormatted}).`,
    `4. Appropriate Forum Jurisdiction: ${complaint.jurisdiction_tier}.`,
    ``,
    `YOU ARE HEREBY CALLED UPON to redress the above consumer grievance and settle the rightful claim of ${claimFormatted} within 15 (fifteen) days from receipt of this Legal Notice, failing which our client shall be constrained to initiate formal proceedings before the ${complaint.jurisdiction_tier} at your sole risk, cost, and consequences.`,
    ``,
    `Issued via LegalConnect Verified Grievance Engine.`
  ].join('\n');

  const now = new Date().toISOString();
  await db.run(`UPDATE complaints SET legal_notice_text = ?, updated_at = ? WHERE id = ?`, noticeText, now, complaint.id);

  res.json({ success: true, legal_notice_text: noticeText });
}));

export default router;
