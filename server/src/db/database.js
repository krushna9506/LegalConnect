import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../utils/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = process.env.DB_PATH
  ? path.dirname(path.resolve(process.env.DB_PATH))
  : path.resolve(__dirname, '../../data');
export const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.resolve(__dirname, '../../uploads');
const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(DATA_DIR, 'legalconnect.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const sqlite = new DatabaseSync(DB_PATH);
sqlite.exec('PRAGMA journal_mode = WAL;');
sqlite.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS firms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      registration_no TEXT,
      gstin TEXT,
      address TEXT,
      managing_partner_id TEXT NOT NULL,
      managing_partner_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('customer', 'lawyer', 'admin')),
      status TEXT NOT NULL DEFAULT 'active',
      practice_type TEXT,
      firm_id TEXT,
      firm_name TEXT,
      firm_role TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS lawyer_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      bar_registration TEXT NOT NULL,
      experience_years INTEGER NOT NULL DEFAULT 3,
      location TEXT NOT NULL,
      practice_type TEXT NOT NULL,
      firm_id TEXT,
      firm_name TEXT,
      firm_role TEXT,
      languages_json TEXT NOT NULL,
      fee_paise INTEGER NOT NULL DEFAULT 120000,
      rating REAL NOT NULL DEFAULT 5.0,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      bio TEXT NOT NULL,
      specializations_json TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'under_review',
      consultation_modes_json TEXT NOT NULL,
      availability_days_json TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id TEXT PRIMARY KEY,
      lawyer_id TEXT NOT NULL,
      lawyer_name TEXT NOT NULL,
      bar_registration TEXT NOT NULL,
      state_bar_council TEXT NOT NULL,
      id_document_key TEXT NOT NULL,
      enrollment_certificate_key TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'under_review',
      submitted_at TEXT NOT NULL,
      reviewed_by TEXT,
      decision_reason TEXT,
      reviewed_at TEXT,
      FOREIGN KEY (lawyer_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS availability_slots (
      id TEXT PRIMARY KEY,
      lawyer_id TEXT NOT NULL,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'available',
      FOREIGN KEY (lawyer_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      slot_id TEXT,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      lawyer_id TEXT NOT NULL,
      lawyer_name TEXT NOT NULL,
      firm_id TEXT,
      firm_name TEXT,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      consultation_type TEXT NOT NULL,
      matter_summary TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      meet_link TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      appointment_id TEXT,
      customer_id TEXT NOT NULL,
      lawyer_id TEXT NOT NULL,
      firm_id TEXT,
      firm_name TEXT,
      amount_paise INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'succeeded',
      provider_reference TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cases (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      lawyer_id TEXT NOT NULL,
      lawyer_name TEXT NOT NULL,
      firm_id TEXT,
      firm_name TEXT,
      assigned_associate_id TEXT,
      assigned_associate TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      priority TEXT NOT NULL DEFAULT 'medium',
      is_walled INTEGER NOT NULL DEFAULT 0,
      walled_allowed_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      next_hearing_or_step TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS case_events (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      actor TEXT NOT NULL,
      event_type TEXT NOT NULL DEFAULT 'milestone',
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      is_internal INTEGER NOT NULL DEFAULT 0,
      timestamp TEXT NOT NULL,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      case_id TEXT,
      firm_id TEXT,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo',
      priority TEXT NOT NULL DEFAULT 'medium',
      is_client_visible INTEGER NOT NULL DEFAULT 1,
      assigned_to_id TEXT,
      assigned_to_name TEXT,
      created_by_id TEXT NOT NULL,
      due_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      file_name TEXT,
      stored_path TEXT,
      mime_type TEXT DEFAULT 'application/pdf',
      size_bytes INTEGER DEFAULT 0,
      size_formatted TEXT NOT NULL,
      file_type TEXT NOT NULL DEFAULT 'PDF',
      owner_id TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      case_id TEXT,
      firm_id TEXT,
      shared_with_json TEXT NOT NULL DEFAULT '[]',
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      lawyer_id TEXT NOT NULL,
      lawyer_name TEXT NOT NULL,
      firm_id TEXT,
      archived_by_json TEXT NOT NULL DEFAULT '[]',
      last_message TEXT NOT NULL,
      last_message_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      content TEXT NOT NULL,
      attachment_doc_id TEXT,
      attachment_title TEXT,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'sent',
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_tab TEXT DEFAULT 'contacts',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS call_logs (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      caller_id TEXT NOT NULL,
      caller_name TEXT NOT NULL,
      callee_id TEXT NOT NULL,
      callee_name TEXT NOT NULL,
      call_type TEXT NOT NULL DEFAULT 'video',
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      ip TEXT DEFAULT '127.0.0.1'
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      reference_no TEXT UNIQUE NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      city TEXT NOT NULL,
      company_name TEXT NOT NULL,
      category TEXT NOT NULL,
      claim_amount_paise INTEGER NOT NULL DEFAULT 0,
      jurisdiction_tier TEXT NOT NULL,
      plan_tier TEXT NOT NULL DEFAULT 'standard',
      plan_fee_paise INTEGER NOT NULL DEFAULT 176900,
      incident_date TEXT NOT NULL,
      summary TEXT NOT NULL,
      relief_sought TEXT NOT NULL,
      evidence_checklist_json TEXT NOT NULL DEFAULT '[]',
      is_public INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'registered',
      assigned_lawyer_id TEXT,
      assigned_lawyer_name TEXT,
      assigned_firm_id TEXT,
      assigned_firm_name TEXT,
      case_id TEXT,
      legal_notice_text TEXT,
      resolution_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaint_proposals (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL,
      lawyer_id TEXT NOT NULL,
      lawyer_name TEXT NOT NULL,
      firm_id TEXT,
      firm_name TEXT,
      proposed_fee_paise INTEGER NOT NULL DEFAULT 0,
      estimated_days INTEGER NOT NULL DEFAULT 14,
      strategy_summary TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_research_sessions (
      id TEXT PRIMARY KEY,
      lawyer_id TEXT NOT NULL,
      lawyer_name TEXT NOT NULL,
      firm_id TEXT,
      case_id TEXT,
      title TEXT NOT NULL,
      scope TEXT NOT NULL DEFAULT 'private',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_research_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      sender_role TEXT NOT NULL CHECK(sender_role IN ('user', 'assistant')),
      sender_name TEXT NOT NULL,
      content TEXT NOT NULL,
      statute_citation TEXT,
      provider TEXT,
      detected_actions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES ai_research_sessions(id) ON DELETE CASCADE
    );
  `);

  const ensureCol = (table, col, def) => {
    const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
    if (!cols.includes(col)) {
      sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  };
  ensureCol('cases', 'is_walled', 'INTEGER NOT NULL DEFAULT 0');
  ensureCol('cases', 'walled_allowed_ids_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureCol('case_events', 'is_internal', 'INTEGER NOT NULL DEFAULT 0');
  ensureCol('conversations', 'channel_type', "TEXT NOT NULL DEFAULT 'client_lawyer'");
  ensureCol('conversations', 'channel_title', "TEXT NOT NULL DEFAULT ''");
  ensureCol('tasks', 'is_client_visible', 'INTEGER NOT NULL DEFAULT 1');
}

function seedDatabase() {
  const countRow = sqlite.prepare('SELECT COUNT(*) as cnt FROM users').get();
  if (countRow.cnt > 0) return;

  const defaultPassHash = hashPassword('Legal@2026');

  sqlite.prepare(`
    INSERT INTO firms (id, name, code, registration_no, gstin, address, managing_partner_id, managing_partner_name, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'firm_apex',
    'Apex Juris & Associates LLP',
    'APEX-2026',
    'LLP-MUM-88421',
    '27AABCA1234F1Z8',
    'Express Towers, 14th Floor, Nariman Point, Mumbai',
    'usr_lawyer1',
    'Adv. Rajesh Sharma',
    '2024-01-15T00:00:00Z'
  );

  const insertUser = sqlite.prepare(`
    INSERT INTO users (id, name, email, phone, password_hash, role, status, practice_type, firm_id, firm_name, firm_role, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertUser.run('usr_admin', 'Platform Administrator', 'admin@legalconnect.com', '+91 90000 00001', defaultPassHash, 'admin', 'active', null, null, null, null, '2026-01-10T09:00:00Z');
  insertUser.run('usr_lawyer1', 'Adv. Rajesh Sharma', 'rajesh.sharma@legalconnect.com', '+91 98765 43210', defaultPassHash, 'lawyer', 'active', 'firm', 'firm_apex', 'Apex Juris & Associates LLP', 'Managing Partner', '2026-02-15T10:30:00Z');
  insertUser.run('usr_lawyer_assoc1', 'Adv. Sneha Kulkarni', 'sneha.kulkarni@apexjuris.com', '+91 98334 55667', defaultPassHash, 'lawyer', 'active', 'firm', 'firm_apex', 'Apex Juris & Associates LLP', 'Senior Associate', '2026-06-01T11:15:00Z');
  insertUser.run('usr_lawyer2', 'Adv. Priya Deshmukh', 'priya.deshmukh@legalconnect.com', '+91 98230 11223', defaultPassHash, 'lawyer', 'active', 'independent', null, null, null, '2026-03-01T11:00:00Z');
  insertUser.run('usr_lawyer3', 'Adv. Amit Verma', 'amit.verma@legalconnect.com', '+91 98111 22334', defaultPassHash, 'lawyer', 'unverified', 'independent', null, null, null, '2026-10-28T14:20:00Z');
  insertUser.run('usr_cust1', 'Vikram Malhotra', 'vikram@example.com', '+91 99887 76655', defaultPassHash, 'customer', 'active', null, null, null, null, '2026-05-12T16:45:00Z');

  const insertProfile = sqlite.prepare(`
    INSERT INTO lawyer_profiles (id, user_id, name, email, bar_registration, experience_years, location, practice_type, firm_id, firm_name, firm_role, languages_json, fee_paise, rating, reviews_count, bio, specializations_json, verification_status, consultation_modes_json, availability_days_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertProfile.run(
    'lawyer_prof_1', 'usr_lawyer1', 'Adv. Rajesh Sharma', 'rajesh.sharma@legalconnect.com', 'MAH/1042/2012', 12,
    'Mumbai, Maharashtra', 'firm', 'firm_apex', 'Apex Juris & Associates LLP', 'Managing Partner',
    JSON.stringify(['English', 'Hindi', 'Marathi']), 150000, 4.9, 42,
    'Managing Partner at Apex Juris & Associates LLP. 12+ years experience in Corporate Governance, Commercial Real Estate, and High Court Litigation.',
    JSON.stringify(['Corporate Law', 'Property Law', 'Commercial Contracts', 'Civil Litigation']),
    'approved', JSON.stringify(['Video', 'Phone', 'In-Person']), JSON.stringify(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])
  );

  insertProfile.run(
    'lawyer_prof_assoc1', 'usr_lawyer_assoc1', 'Adv. Sneha Kulkarni', 'sneha.kulkarni@apexjuris.com', 'MAH/4102/2018', 6,
    'Mumbai, Maharashtra', 'firm', 'firm_apex', 'Apex Juris & Associates LLP', 'Senior Associate',
    JSON.stringify(['English', 'Hindi']), 100000, 4.7, 18,
    'Senior Associate at Apex Juris LLP specializing in domestic arbitration, joint venture agreements, and IP compliance.',
    JSON.stringify(['Commercial Contracts', 'Arbitration', 'Intellectual Property']),
    'approved', JSON.stringify(['Video', 'Phone']), JSON.stringify(['Monday', 'Wednesday', 'Friday'])
  );

  insertProfile.run(
    'lawyer_prof_2', 'usr_lawyer2', 'Adv. Priya Deshmukh', 'priya.deshmukh@legalconnect.com', 'DEL/3419/2016', 8,
    'New Delhi & Pune', 'independent', null, 'Independent Chambers', 'Principal Advocate',
    JSON.stringify(['English', 'Hindi']), 120000, 4.8, 29,
    'Independent legal counsel focusing on family dispute resolution, matrimonial settlements, child custody matters, consumer protection litigation, and civil rights.',
    JSON.stringify(['Family Law', 'Consumer Protection', 'Civil Disputes', 'Mediation']),
    'approved', JSON.stringify(['Video', 'Phone']), JSON.stringify(['Tuesday', 'Wednesday', 'Thursday', 'Saturday'])
  );

  insertProfile.run(
    'lawyer_prof_3', 'usr_lawyer3', 'Adv. Amit Verma', 'amit.verma@legalconnect.com', 'KAR/5512/2021', 4,
    'Bengaluru, Karnataka', 'independent', null, 'Independent Chambers', 'Solo Practitioner',
    JSON.stringify(['English', 'Kannada', 'Hindi']), 90000, 0, 0,
    'Tech startup advocate and intellectual property specialist assisting SaaS founders with trademark registrations, founder agreements, and cyber law compliance.',
    JSON.stringify(['Intellectual Property', 'Startup Law', 'Cyber Law']),
    'under_review', JSON.stringify(['Video']), JSON.stringify(['Monday', 'Wednesday', 'Friday'])
  );

  sqlite.prepare(`
    INSERT INTO verifications (id, lawyer_id, lawyer_name, bar_registration, state_bar_council, id_document_key, enrollment_certificate_key, status, submitted_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('verif_01', 'usr_lawyer3', 'Adv. Amit Verma', 'KAR/5512/2021', 'Karnataka Bar Council', 'GOVT_ID_PAN_AMIT_VERMA.pdf', 'KAR_BAR_COUNCIL_CERT_5512.pdf', 'under_review', '2026-10-28T14:30:00Z');

  const insertSlot = sqlite.prepare(`
    INSERT INTO availability_slots (id, lawyer_id, date, start_time, end_time, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  [
    ['slot_1', 'usr_lawyer1', '2026-12-15', '10:00 AM', '10:45 AM', 'available'],
    ['slot_2', 'usr_lawyer1', '2026-12-15', '11:30 AM', '12:15 PM', 'available'],
    ['slot_3', 'usr_lawyer1', '2026-12-16', '02:00 PM', '02:45 PM', 'available'],
    ['slot_4', 'usr_lawyer1', '2026-12-16', '04:30 PM', '05:15 PM', 'available'],
    ['slot_5', 'usr_lawyer2', '2026-12-15', '09:30 AM', '10:15 AM', 'available'],
    ['slot_6', 'usr_lawyer2', '2026-12-15', '03:00 PM', '03:45 PM', 'available'],
    ['slot_7', 'usr_lawyer_assoc1', '2026-12-16', '11:00 AM', '11:45 AM', 'available']
  ].forEach(s => insertSlot.run(...s));

  const insertAppt = sqlite.prepare(`
    INSERT INTO appointments (id, slot_id, customer_id, customer_name, customer_email, lawyer_id, lawyer_name, firm_id, firm_name, date, time, consultation_type, matter_summary, amount_paise, status, meet_link, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAppt.run('apt_101', null, 'usr_cust1', 'Vikram Malhotra', 'vikram@example.com', 'usr_lawyer1', 'Adv. Rajesh Sharma', 'firm_apex', 'Apex Juris & Associates LLP', '2026-12-15', '10:30 AM', 'Video', 'Review commercial office lease agreement clauses regarding lock-in period and indemnity.', 150000, 'confirmed', 'https://meet.legalconnect.com/room-sharma-malhotra', '2026-10-31T15:20:00Z');
  insertAppt.run('apt_102', null, 'usr_cust1', 'Vikram Malhotra', 'vikram@example.com', 'usr_lawyer2', 'Adv. Priya Deshmukh', null, 'Independent Chambers', '2026-10-20', '03:00 PM', 'Video', 'Consumer forum complaint guidance against defective electronics vendor.', 120000, 'completed', 'https://meet.legalconnect.com/room-deshmukh-malhotra', '2026-10-18T11:00:00Z');

  const insertPay = sqlite.prepare(`
    INSERT INTO payments (id, appointment_id, customer_id, lawyer_id, firm_id, firm_name, amount_paise, currency, status, provider_reference, invoice_number, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertPay.run('pay_101', 'apt_101', 'usr_cust1', 'usr_lawyer1', 'firm_apex', 'Apex Juris & Associates LLP', 150000, 'INR', 'succeeded', 'PAY_RAZOR_992144', 'INV-2026-0082', '2026-10-31T15:22:00Z');
  insertPay.run('pay_102', 'apt_102', 'usr_cust1', 'usr_lawyer2', null, null, 120000, 'INR', 'succeeded', 'PAY_RAZOR_881902', 'INV-2026-0071', '2026-10-18T11:05:00Z');

  sqlite.prepare(`
    INSERT INTO cases (id, title, category, customer_id, customer_name, lawyer_id, lawyer_name, firm_id, firm_name, assigned_associate_id, assigned_associate, status, priority, created_at, next_hearing_or_step)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'case_01', 'Commercial Lease Dispute & Penalty Resolution', 'Property & Real Estate Law',
    'usr_cust1', 'Vikram Malhotra', 'usr_lawyer1', 'Adv. Rajesh Sharma', 'firm_apex', 'Apex Juris & Associates LLP',
    'usr_lawyer_assoc1', 'Adv. Sneha Kulkarni', 'active', 'high', '2026-10-25T12:00:00Z',
    'Draft legal response to landlord notice by Dec 18'
  );

  const insertEvent = sqlite.prepare(`
    INSERT INTO case_events (id, case_id, actor, event_type, action, details, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertEvent.run('ev_1', 'case_01', 'Adv. Rajesh Sharma (Managing Partner)', 'milestone', 'Matter Created & Assigned to Firm', 'Case initiated under Apex Juris LLP. Co-assigned to Adv. Sneha Kulkarni for research & notice drafting.', '2026-10-25T12:00:00Z');
  insertEvent.run('ev_2', 'case_01', 'Vikram Malhotra', 'milestone', 'Document Shared', "Uploaded 'Executed_Lease_Deed_2024.pdf' and granted access to Apex Juris legal team.", '2026-10-26T14:10:00Z');
  insertEvent.run('ev_3', 'case_01', 'Adv. Sneha Kulkarni (Senior Associate)', 'note', 'Notice Rebuttal Draft Completed', 'Draft completed citing Section 108 of Transfer of Property Act. Reviewed and approved by Managing Partner.', '2026-10-30T17:00:00Z');

  const insertTask = sqlite.prepare(`
    INSERT INTO tasks (id, case_id, firm_id, title, description, status, priority, assigned_to_id, assigned_to_name, created_by_id, due_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTask.run('task_01', 'case_01', 'firm_apex', 'Scrutinize Clause 14 Lock-in Covenant', 'Verify force majeure & utility failure exceptions under Section 108.', 'completed', 'high', 'usr_lawyer_assoc1', 'Adv. Sneha Kulkarni', 'usr_lawyer1', '2026-12-14', '2026-10-26T10:00:00Z');
  insertTask.run('task_02', 'case_01', 'firm_apex', 'Serve Formal Rebuttal Notice to Landlord', 'Dispatch signed legal notice via speed post & email.', 'in_progress', 'urgent', 'usr_lawyer_assoc1', 'Adv. Sneha Kulkarni', 'usr_lawyer1', '2026-12-18', '2026-10-30T17:10:00Z');
  insertTask.run('task_03', 'case_01', 'firm_apex', 'Client Approval on Settlement Floor', 'Confirm minimum security deposit refund threshold with Vikram.', 'todo', 'medium', 'usr_lawyer1', 'Adv. Rajesh Sharma', 'usr_lawyer1', '2026-12-20', '2026-11-01T09:00:00Z');

  // Seed sample physical files for default documents so download/preview works immediately
  const samplePdf1 = path.join(UPLOADS_DIR, 'Executed_Lease_Deed_2024.txt');
  const samplePdf2 = path.join(UPLOADS_DIR, 'Draft_Rebuttal_Notice_v1.txt');
  fs.writeFileSync(samplePdf1, 'LEGALCONNECT ENCRYPTED VAULT\nDocument: Executed_Lease_Deed_2024.pdf\nParties: Vikram Malhotra & Nariman Commercial Estates\nClause 14: Lock-in & Utility Maintenance Covenants\n');
  fs.writeFileSync(samplePdf2, 'LEGALCONNECT ENCRYPTED VAULT\nDocument: Draft_Rebuttal_Notice_v1.pdf\nPrepared by: Adv. Sneha Kulkarni (Apex Juris & Associates LLP)\nSubject: Statutory Rebuttal under Section 108, Transfer of Property Act\n');

  const insertDoc = sqlite.prepare(`
    INSERT INTO documents (id, title, file_name, stored_path, mime_type, size_bytes, size_formatted, file_type, owner_id, owner_name, case_id, firm_id, shared_with_json, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertDoc.run('doc_01', 'Executed_Lease_Deed_2024.pdf', 'Executed_Lease_Deed_2024.txt', samplePdf1, 'text/plain', 180, '3.2 MB', 'PDF', 'usr_cust1', 'Vikram Malhotra', 'case_01', 'firm_apex', JSON.stringify(['usr_lawyer1', 'usr_lawyer_assoc1']), '2026-10-26T14:10:00Z');
  insertDoc.run('doc_02', 'Draft_Rebuttal_Notice_v1.pdf', 'Draft_Rebuttal_Notice_v1.txt', samplePdf2, 'text/plain', 210, '1.1 MB', 'PDF', 'usr_lawyer_assoc1', 'Adv. Sneha Kulkarni', 'case_01', 'firm_apex', JSON.stringify(['usr_cust1', 'usr_lawyer1']), '2026-10-30T17:00:00Z');

  sqlite.prepare(`
    INSERT INTO conversations (id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id, archived_by_json, last_message, last_message_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('conv_01', 'usr_cust1', 'Vikram Malhotra', 'usr_lawyer1', 'Adv. Rajesh Sharma (Apex Juris LLP)', 'firm_apex', '[]', 'Our senior associate Adv. Sneha has scrutinized Clause 14. We can send the response tomorrow.', '2026-11-01T16:30:00Z');

  const insertMsg = sqlite.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertMsg.run('msg_1', 'conv_01', 'usr_cust1', 'Vikram Malhotra', 'Hello Adv. Sharma, I uploaded the lease agreement copy. Please check the lock-in clause.', '2026-10-26T14:15:00Z', 'read');
  insertMsg.run('msg_2', 'conv_01', 'usr_lawyer1', 'Adv. Rajesh Sharma', 'Thank you Vikram. I have assigned Senior Associate Adv. Sneha Kulkarni to analyze the covenants.', '2026-10-26T15:00:00Z', 'read');
  insertMsg.run('msg_3', 'conv_01', 'usr_lawyer_assoc1', 'Adv. Sneha Kulkarni', 'I have reviewed Clause 14 and prepared the notice draft. We have uploaded it to your document vault.', '2026-10-30T17:15:00Z', 'read');
  insertMsg.run('msg_4', 'conv_01', 'usr_lawyer1', 'Adv. Rajesh Sharma', 'Our senior associate Adv. Sneha has scrutinized Clause 14. We can send the response tomorrow.', '2026-11-01T16:30:00Z', 'delivered');

  const insertNotif = sqlite.prepare(`
    INSERT INTO notifications (id, user_id, type, title, body, link_tab, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run('notif_1', 'usr_cust1', 'message', 'New Message from Adv. Rajesh Sharma', 'Our senior associate Adv. Sneha has scrutinized Clause 14.', 'messages', 0, '2026-11-01T16:30:00Z');
  insertNotif.run('notif_2', 'usr_lawyer_assoc1', 'case', 'Matter Assigned: Commercial Lease Dispute', 'Adv. Rajesh Sharma assigned you to Vikram Malhotra case.', 'firm', 0, '2026-10-25T12:05:00Z');
}

function seedComplaints() {
  const countRow = sqlite.prepare('SELECT COUNT(*) as cnt FROM complaints').get();
  if (countRow.cnt > 0) return;

  const insertComplaint = sqlite.prepare(`
    INSERT INTO complaints (
      id, reference_no, customer_id, customer_name, city, company_name, category,
      claim_amount_paise, jurisdiction_tier, plan_tier, plan_fee_paise, incident_date,
      summary, relief_sought, evidence_checklist_json, is_public, status,
      assigned_lawyer_id, assigned_lawyer_name, assigned_firm_id, assigned_firm_name,
      case_id, legal_notice_text, resolution_note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertComplaint.run(
    'cmp_101', 'LC-CMP-2026-101', 'usr_cust1', 'Vikram Malhotra', 'Mumbai',
    'VoltEdge Electronics Pvt Ltd', 'E-Commerce & Refund Denial',
    4200000, 'District Commission (≤ ₹50L)', 'notice_plus', 294900, '2026-11-12',
    'Ordered workstation laptop online; unit arrived with dead display. Vendor refused replacement or ₹42,000 refund despite 7-day DOA warranty.',
    'Full Refund + ₹10,000 Mental Harassment Compensation',
    JSON.stringify(['Tax Invoice & UPI Receipt', 'Unpacking Video & DOA Report', 'Support Ticket Transcripts']),
    1, 'legal_notice', 'usr_lawyer2', 'Adv. Priya Deshmukh', null, 'Solo Lawyer', null,
    'STATUTORY LEGAL NOTICE UNDER CONSUMER PROTECTION ACT, 2019\nTo: Grievance Officer, VoltEdge Electronics Pvt Ltd\nOn behalf of our client, you are called upon to refund ₹42,000 along with interest within 15 days of receipt of this notice, failing which a formal complaint shall be filed before the District Consumer Disputes Redressal Commission.',
    'Formal legal notice dispatched via registered speed post & email; waiting 15-day statutory compliance window.',
    '2026-11-18T10:00:00Z', '2026-12-01T14:30:00Z'
  );

  insertComplaint.run(
    'cmp_102', 'LC-CMP-2026-102', 'usr_cust1', 'Vikram Malhotra', 'Mumbai',
    'ShieldPlus Health Insurance Co.', 'Insurance Claim Rejection',
    18500000, 'District Commission (≤ ₹50L)', 'notice_plus', 294900, '2026-10-05',
    'Cashless hospitalization claim of ₹1,85,000 arbitrarily repudiated citing non-applicable pre-existing clause.',
    'Full Insurance Claim Settlement + 9% Interest',
    JSON.stringify(['Policy Schedule', 'Discharge Summary & Hospital Bills', 'Repudiation Letter']),
    1, 'under_review', null, null, null, null, null, null,
    'Complaint verified under Consumer Protection Act, 2019. Open for verified lawyer proposals.',
    '2026-12-05T09:15:00Z', '2026-12-05T09:15:00Z'
  );

  sqlite.prepare(`
    INSERT INTO complaint_proposals (id, complaint_id, lawyer_id, lawyer_name, firm_id, firm_name, proposed_fee_paise, estimated_days, strategy_summary, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'prop_101', 'cmp_102', 'usr_lawyer2', 'Adv. Priya Deshmukh', null, 'Solo Lawyer',
    350000, 14,
    'Draft Ombudsman + Consumer Protection Act Sec. 35 Legal Notice challenging policy clause misapplication with IRDAI circular citations.',
    'pending', '2026-12-06T12:00:00Z'
  );
}

function seedAiResearch() {
  const countRow = sqlite.prepare('SELECT COUNT(*) as cnt FROM ai_research_sessions').get();
  if (countRow.cnt > 0) return;

  sqlite.prepare(`
    INSERT INTO ai_research_sessions (id, lawyer_id, lawyer_name, firm_id, case_id, title, scope, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'ai_sess_firm1',
    'usr_lawyer1',
    'Adv. Rajesh Sharma',
    'firm_apex',
    'case_01',
    'Lease Lock-in & Sec 108 TPA Research',
    'firm',
    '2026-12-10T10:00:00Z',
    '2026-12-10T10:01:00Z'
  );

  const insertAiMsg = sqlite.prepare(`
    INSERT INTO ai_research_messages (id, session_id, sender_role, sender_name, content, statute_citation, provider, detected_actions_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAiMsg.run(
    'ai_msg_1',
    'ai_sess_firm1',
    'user',
    'Adv. Rajesh Sharma',
    'Analyze Section 106 & 108 Transfer of Property Act remedies for lock-in breach in commercial leases.',
    null,
    null,
    '[]',
    '2026-12-10T10:00:00Z'
  );
  insertAiMsg.run(
    'ai_msg_2',
    'ai_sess_firm1',
    'assistant',
    'LegalBot Research AI',
    '### Tenancy, Lease & Eviction (Transfer of Property Act, 1882 & Rent Acts)\n- **Termination Notice (Section 106 TPA):** Monthly tenancies require **15 days** written notice; commercial covenants follow registered instrument covenants.\n- **Lessee Rights & Repairs (Section 108 TPA):** Covers quiet enjoyment, essential utility maintenance, and lock-in force majeure rebuttal.',
    'Sections 106 & 108, Transfer of Property Act, 1882',
    'built-in',
    JSON.stringify([
      {
        type: 'TASK',
        title: 'Serve Sec 106 TPA Termination Notice (15 Days)',
        description: 'Dispatch notice ending with tenancy month via Registered Post AD & preserve tracking.',
        dueDate: '2026-12-28',
        priority: 'high'
      }
    ]),
    '2026-12-10T10:01:00Z'
  );

  sqlite.prepare(`
    INSERT INTO ai_research_sessions (id, lawyer_id, lawyer_name, firm_id, case_id, title, scope, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'ai_sess_ind1',
    'usr_lawyer2',
    'Adv. Priya Deshmukh',
    null,
    null,
    'BNS vs IPC & Anticipatory Bail Precedents',
    'private',
    '2026-12-11T09:00:00Z',
    '2026-12-11T09:01:00Z'
  );
  insertAiMsg.run(
    'ai_msg_3',
    'ai_sess_ind1',
    'user',
    'Adv. Priya Deshmukh',
    'Provide BNSS Section 482 anticipatory bail checklist and Sushila Aggarwal ratio.',
    null,
    null,
    '[]',
    '2026-12-11T09:00:00Z'
  );
  insertAiMsg.run(
    'ai_msg_4',
    'ai_sess_ind1',
    'assistant',
    'LegalBot Research AI',
    '### Bail Framework — BNSS, 2023 (Formerly CrPC, 1973)\n- **Anticipatory Bail (BNSS § 482 / CrPC § 438):** Pre-arrest protection before Sessions Court or High Court (*Sushila Aggarwal v. State (NCT of Delhi), (2020) 5 SCC 1* — protection may continue till end of trial).\n- **Notice Before Arrest:** Verify BNSS § 35(3) (*Arnesh Kumar* safeguards) for offences ≤ 7 years.',
    'BNSS § 480, 482 & 483 (Formerly CrPC § 437, 438, 439)',
    'built-in',
    JSON.stringify([]),
    '2026-12-11T09:01:00Z'
  );
}

function seedFirmChannels() {
  const existingGroup = sqlite
    .prepare(`SELECT COUNT(*) as cnt FROM conversations WHERE channel_type = 'firm_group'`)
    .get();
  if (existingGroup.cnt > 0) return;

  const firm = sqlite.prepare(`SELECT * FROM firms WHERE id = 'firm_apex'`).get();
  if (!firm) return;

  sqlite.prepare(`
    INSERT INTO conversations (
      id, customer_id, customer_name, lawyer_id, lawyer_name, firm_id,
      channel_type, channel_title, archived_by_json, last_message, last_message_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'conv_firm_apex_group',
    'firm_group:firm_apex',
    `${firm.name} (All Members)`,
    firm.managing_partner_id,
    firm.name,
    firm.id,
    'firm_group',
    `${firm.name} — Firm Team Group`,
    '[]',
    'Welcome to the Apex Juris LLP internal partners & associates group room.',
    '2026-12-12T09:00:00Z'
  );

  sqlite.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, sender_name, content, created_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    'msg_fg_1',
    'conv_firm_apex_group',
    'usr_lawyer1',
    'Adv. Rajesh Sharma (Managing Partner)',
    'Team, please drop weekly litigation status and High Court filing updates in this firm channel.',
    '2026-12-12T09:00:00Z',
    'read'
  );
}

function sanitizeOrphanedRecords() {
  sqlite.exec(`
    DELETE FROM complaints WHERE customer_id NOT IN (SELECT id FROM users);
    UPDATE complaints SET assigned_lawyer_id = NULL, assigned_lawyer_name = NULL
      WHERE assigned_lawyer_id IS NOT NULL AND assigned_lawyer_id NOT IN (SELECT id FROM users);
    UPDATE complaints SET case_id = NULL
      WHERE case_id IS NOT NULL AND case_id NOT IN (SELECT id FROM cases);
    DELETE FROM complaint_proposals WHERE complaint_id NOT IN (SELECT id FROM complaints) OR lawyer_id NOT IN (SELECT id FROM users);
    DELETE FROM notifications WHERE user_id NOT IN (SELECT id FROM users);
    DELETE FROM ai_research_sessions WHERE lawyer_id NOT IN (SELECT id FROM users);
  `);
}

initSchema();
seedDatabase();
seedComplaints();
seedAiResearch();
seedFirmChannels();
sanitizeOrphanedRecords();
