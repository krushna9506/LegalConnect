// LegalConnect API client layer with JWT authentication

export const BACKEND_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const API_BASE = `${BACKEND_URL}/api`;
const TOKEN_KEY = 'legalconnect_token';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch(url: string, options: RequestInit = {}) {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {})
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${url}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { error: data.error || `Request failed (${res.status})`, status: res.status, ...data };
  }
  return data;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: 'customer' | 'lawyer' | 'admin';
  status: 'active' | 'unverified' | 'suspended';
  practice_type?: 'independent' | 'firm' | null;
  firm_id?: string | null;
  firm_name?: string | null;
  firm_role?: string | null;
}

export interface FirmMember {
  user_id: string;
  name: string;
  role_in_firm: string;
  specialization: string;
  email: string;
  experience_years: number;
  status: string;
}

export interface LawFirm {
  id: string;
  name: string;
  code: string;
  registration_no: string;
  gstin: string;
  address: string;
  managing_partner_id: string;
  managing_partner_name: string;
  members: FirmMember[];
}

export interface LawyerProfile {
  id: string;
  user_id: string;
  name: string;
  email: string;
  bar_registration: string;
  experience_years: number;
  location: string;
  practice_type?: 'independent' | 'firm';
  firm_id?: string | null;
  firm_name?: string | null;
  firm_role?: string | null;
  languages: string[];
  fee_paise: number;
  rating: number;
  reviews_count: number;
  bio: string;
  specializations: string[];
  verification_status: 'approved' | 'under_review' | 'draft' | 'rejected';
  consultation_modes: string[];
  availability_days: string[];
}

export interface AvailabilitySlot {
  id: string;
  lawyer_id: string;
  date: string;
  start_time: string;
  end_time: string;
  status: 'available' | 'booked';
}

export interface Appointment {
  id: string;
  slot_id?: string | null;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  lawyer_id: string;
  lawyer_name: string;
  firm_id?: string | null;
  firm_name?: string | null;
  date: string;
  time: string;
  consultation_type: string;
  matter_title?: string;
  matter_summary: string;
  lawyer_note?: string;
  amount_paise: number;
  status: 'pending_approval' | 'confirmed' | 'rejected' | 'pending_payment' | 'cancelled' | 'completed';
  meet_link: string;
  created_at: string;
}

export interface CaseEvent {
  id: string;
  case_id?: string;
  actor: string;
  event_type?: string;
  action: string;
  details: string;
  is_internal?: boolean | number;
  is_archived?: boolean | number;
  archived_at?: string | null;
  updated_at?: string | null;
  timestamp: string;
}

export interface ComplaintProposalItem {
  id: string;
  complaint_id: string;
  lawyer_id: string;
  lawyer_name: string;
  firm_id?: string | null;
  firm_name?: string | null;
  proposed_fee_paise: number;
  estimated_days: number;
  strategy_summary: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
}

export interface ComplaintItem {
  id: string;
  reference_no: string;
  customer_id?: string;
  customer_name: string;
  city: string;
  company_name: string;
  category: string;
  claim_amount_paise: number;
  jurisdiction_tier: string;
  plan_tier: 'standard' | 'notice_plus';
  plan_fee_paise: number;
  incident_date: string;
  summary: string;
  relief_sought: string;
  evidence_checklist: string[];
  is_public: boolean;
  status: 'registered' | 'under_review' | 'legal_notice' | 'resolved';
  assigned_lawyer_id?: string | null;
  assigned_lawyer_name?: string | null;
  assigned_firm_id?: string | null;
  assigned_firm_name?: string | null;
  case_id?: string | null;
  legal_notice_text?: string | null;
  resolution_note?: string | null;
  created_at: string;
  updated_at: string;
  proposals?: ComplaintProposalItem[];
}

export interface ForumComplaintItem {
  id: string;
  reference_no: string;
  consumer_label: string;
  city: string;
  company_name: string;
  category: string;
  claim_amount_paise: number;
  jurisdiction_tier: string;
  status: 'registered' | 'under_review' | 'legal_notice' | 'resolved';
  summary: string;
  relief_sought: string;
  resolution_note?: string | null;
  assigned_firm_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AiDetectedAction {
  type: 'TASK' | string;
  title: string;
  description: string;
  dueDate: string;
  priority: string;
}

export interface AiResearchMessage {
  id: string;
  session_id: string;
  sender_role: 'user' | 'assistant';
  sender_name: string;
  content: string;
  statute_citation?: string | null;
  provider?: string | null;
  detected_actions?: AiDetectedAction[];
  created_at: string;
}

export interface AiResearchSession {
  id: string;
  lawyer_id: string;
  lawyer_name: string;
  firm_id?: string | null;
  case_id?: string | null;
  title: string;
  scope: 'private' | 'firm';
  created_at: string;
  updated_at: string;
  linked_case?: { id: string; title: string; category: string; status: string } | null;
  messages: AiResearchMessage[];
}

export interface LegalCase {
  id: string;
  title: string;
  category: string;
  customer_id: string;
  customer_name: string;
  is_external_client?: boolean;
  client_email?: string;
  client_phone?: string;
  client_address?: string;
  client_notes?: string;
  lawyer_id: string;
  lawyer_name: string;
  firm_id?: string | null;
  firm_name?: string | null;
  assigned_associate_id?: string | null;
  assigned_associate?: string | null;
  status: 'active' | 'pending' | 'closed';
  stage?: string;
  progress_pct?: number;
  blocker_reason?: string;
  priority?: string;
  is_walled?: boolean;
  is_archived?: boolean;
  archived_at?: string | null;
  closed_at?: string | null;
  walled_allowed_ids?: string[];
  created_at: string;
  next_hearing_or_step: string;
  events: CaseEvent[];
}

export interface TaskItem {
  id: string;
  case_id?: string | null;
  firm_id?: string | null;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'review' | 'completed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assigned_to_id?: string | null;
  assigned_to_name?: string | null;
  created_by_id: string;
  is_client_visible?: boolean;
  due_date?: string | null;
  created_at: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  file_name?: string;
  mime_type?: string;
  owner_id: string;
  owner_name: string;
  size_formatted: string;
  file_type: string;
  case_id?: string | null;
  firm_id?: string | null;
  is_archived?: boolean;
  archived_at?: string | null;
  shared_with: string[];
  uploaded_at: string;
}

export interface MessageItem {
  id: string;
  conversation_id?: string;
  sender_id: string;
  sender_name: string;
  content: string;
  attachment_doc_id?: string | null;
  attachment_title?: string | null;
  created_at: string;
  status: string;
}

export interface Conversation {
  id: string;
  customer_id: string;
  customer_name: string;
  lawyer_id: string;
  lawyer_name: string;
  firm_id?: string | null;
  channel_type?: 'client_lawyer' | 'firm_group' | 'firm_dm';
  channel_title?: string;
  archived_by?: string[];
  last_message: string;
  last_message_at: string;
  messages: MessageItem[];
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link_tab?: string;
  is_read: boolean;
  created_at: string;
}

export interface VerificationItem {
  id: string;
  lawyer_id: string;
  lawyer_name: string;
  bar_registration: string;
  state_bar_council: string;
  id_document_key: string;
  enrollment_certificate_key: string;
  status: 'under_review' | 'approved' | 'rejected' | 'correction_required';
  submitted_at: string;
  reviewed_by?: string | null;
  decision_reason?: string | null;
  reviewed_at?: string | null;
}

export const api = {
  // Auth
  async getMe() {
    return apiFetch('/v1/auth/me');
  },

  async login(data: { email: string; password: string }) {
    return apiFetch('/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async register(data: any) {
    return apiFetch('/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  // Firm Endpoints
  async getFirmMe(firmId?: string) {
    return apiFetch(`/v1/firms/me${firmId ? `?firm_id=${encodeURIComponent(firmId)}` : ''}`);
  },

  async updateFirmSettings(data: { name?: string; registration_no?: string; gstin?: string; address?: string; firm_id?: string }) {
    return apiFetch('/v1/firms/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async updateFirmMember(userId: string, data: { firm_role?: string; status?: 'active' | 'suspended' | 'unverified' }) {
    return apiFetch(`/v1/firms/members/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async removeFirmMember(userId: string) {
    return apiFetch(`/v1/firms/members/${userId}`, { method: 'DELETE' });
  },

  async assignAssociate(caseId: string, associateId: string) {
    return apiFetch('/v1/firms/assign-associate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ case_id: caseId, associate_user_id: associateId })
    });
  },

  // Project / Case Tasks & Connected Clients
  async getConnectedClients() {
    return apiFetch('/v1/clients/connected');
  },

  async getTasks() {
    return apiFetch('/v1/tasks');
  },

  async createTask(data: Partial<TaskItem>) {
    return apiFetch('/v1/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async updateTask(id: string, data: Partial<TaskItem>) {
    return apiFetch(`/v1/tasks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async deleteTask(id: string) {
    return apiFetch(`/v1/tasks/${id}`, { method: 'DELETE' });
  },

  async restoreTask(id: string) {
    return apiFetch(`/v1/tasks/${id}/restore`, { method: 'POST' });
  },

  // Lawyers Directory
  async getLawyers(params?: { query?: string; specialization?: string; location?: string; max_fee?: number; sort?: string; practice_type?: string }) {
    const query = new URLSearchParams();
    if (params?.query) query.set('query', params.query);
    if (params?.specialization) query.set('specialization', params.specialization);
    if (params?.location) query.set('location', params.location);
    if (params?.max_fee) query.set('max_fee', String(params.max_fee));
    if (params?.sort) query.set('sort', params.sort);
    if (params?.practice_type) query.set('practice_type', params.practice_type);

    return apiFetch(`/v1/lawyers?${query.toString()}`);
  },

  async getLawyerById(id: string) {
    return apiFetch(`/v1/lawyers/${id}`);
  },

  async getMySlots() {
    return apiFetch('/v1/lawyers/me/slots');
  },

  async addSlot(data: { date: string; start_time: string; end_time: string }) {
    return apiFetch('/v1/lawyers/me/slots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async deleteSlot(slotId: string) {
    return apiFetch(`/v1/lawyers/me/slots/${slotId}`, { method: 'DELETE' });
  },

  async updateLawyerProfile(data: { bio?: string; location?: string; fee?: number; specializations?: string[] }) {
    return apiFetch('/v1/lawyers/me', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  // Verification
  async submitVerification(data: any) {
    return apiFetch('/v1/lawyers/me/verification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async getAdminVerifications() {
    return apiFetch('/v1/admin/verifications');
  },

  async getAdminOverview() {
    return apiFetch('/v1/admin/overview');
  },

  async getAdminUsers() {
    return apiFetch('/v1/admin/users');
  },

  async updateAdminUser(userId: string, data: { status?: string; role?: string; firm_role?: string }) {
    return apiFetch(`/v1/admin/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async getAdminFirms() {
    return apiFetch('/v1/admin/firms');
  },

  async getAdminAuditLogs() {
    return apiFetch('/v1/admin/audit-logs');
  },

  async submitVerificationDecision(verifId: string, decision: 'approved' | 'rejected', reason?: string) {
    return apiFetch(`/v1/admin/verifications/${verifId}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, reason })
    });
  },

  // Appointments
  async getAppointments() {
    return apiFetch('/v1/appointments');
  },

  async bookAppointment(data: any) {
    return apiFetch('/v1/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async cancelAppointment(id: string) {
    return apiFetch(`/v1/appointments/${id}/cancel`, { method: 'POST' });
  },

  async decideAppointment(id: string, decision: 'approved' | 'rejected', note?: string) {
    return apiFetch(`/v1/appointments/${id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, note })
    });
  },

  // Conversations & Messaging
  async getConversations() {
    return apiFetch('/v1/conversations');
  },

  async createConversation(lawyerId: string, initialMessage?: string, customerId?: string) {
    return apiFetch('/v1/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lawyer_id: lawyerId, customer_id: customerId, initial_message: initialMessage })
    });
  },

  async createFirmGroupChat(channelTitle: string, initialMessage?: string) {
    return apiFetch('/v1/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel_type: 'firm_group',
        channel_title: channelTitle,
        initial_message: initialMessage
      })
    });
  },

  async startFirmColleagueDM(colleagueId: string, initialMessage?: string) {
    return apiFetch('/v1/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel_type: 'firm_dm',
        colleague_id: colleagueId,
        initial_message: initialMessage
      })
    });
  },

  async sendMessage(convId: string, content: string, attachmentDocId?: string, attachmentTitle?: string) {
    return apiFetch(`/v1/conversations/${convId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, attachment_doc_id: attachmentDocId, attachment_title: attachmentTitle })
    });
  },

  async archiveConversation(convId: string) {
    return apiFetch(`/v1/conversations/${convId}/archive`, { method: 'POST' });
  },

  // Real File Upload & Documents
  async getDocuments() {
    return apiFetch('/v1/documents');
  },

  async updateDocument(docId: string, data: { title?: string; is_archived?: boolean }) {
    return apiFetch(`/v1/documents/${docId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async deleteDocument(docId: string) {
    return apiFetch(`/v1/documents/${docId}`, { method: 'DELETE' });
  },

  async restoreDocument(docId: string) {
    return apiFetch(`/v1/documents/${docId}/restore`, { method: 'POST' });
  },

  async uploadFile(file: File, options?: { title?: string; case_id?: string; share_with_lawyer_id?: string }) {
    const formData = new FormData();
    formData.append('file', file);
    if (options?.title) formData.append('title', options.title);
    if (options?.case_id) formData.append('case_id', options.case_id);
    if (options?.share_with_lawyer_id) formData.append('share_with_lawyer_id', options.share_with_lawyer_id);

    return apiFetch('/v1/documents/upload', {
      method: 'POST',
      body: formData
    });
  },

  getDownloadUrl(docId: string): string {
    const token = getAuthToken();
    return `${API_BASE}/v1/documents/${docId}/download${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },

  // Cases
  async getCases() {
    return apiFetch('/v1/cases');
  },

  async createCase(data: any) {
    return apiFetch('/v1/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async updateCase(caseId: string, data: any) {
    return apiFetch(`/v1/cases/${caseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async deleteCase(caseId: string) {
    return apiFetch(`/v1/cases/${caseId}`, { method: 'DELETE' });
  },

  async restoreCase(caseId: string) {
    return apiFetch(`/v1/cases/${caseId}/restore`, { method: 'POST' });
  },

  async addCaseEvent(caseId: string, data: any) {
    return apiFetch(`/v1/cases/${caseId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async updateCaseEvent(caseId: string, eventId: string, data: { action?: string; details?: string; is_internal?: boolean; is_archived?: boolean }) {
    return apiFetch(`/v1/cases/${caseId}/events/${eventId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async deleteCaseEvent(caseId: string, eventId: string) {
    return apiFetch(`/v1/cases/${caseId}/events/${eventId}`, { method: 'DELETE' });
  },

  async restoreCaseEvent(caseId: string, eventId: string) {
    return apiFetch(`/v1/cases/${caseId}/events/${eventId}/restore`, { method: 'POST' });
  },

  async addCaseNote(caseId: string, data: { title?: string; note: string; is_internal?: boolean }) {
    return apiFetch(`/v1/cases/${caseId}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  // Notifications
  async getNotifications() {
    return apiFetch('/v1/notifications');
  },

  async markAllNotificationsRead() {
    return apiFetch('/v1/notifications/read-all', { method: 'POST' });
  },

  async markNotificationRead(id: string) {
    return apiFetch(`/v1/notifications/${id}/read`, { method: 'POST' });
  },

  // Payments & Invoices
  async getPayments() {
    return apiFetch('/v1/payments');
  },

  getInvoiceDownloadUrl(paymentId: string): string {
    const token = getAuthToken();
    return `${API_BASE}/v1/payments/${paymentId}/invoice${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },

  // Legal AI Assistant
  async analyzeCaseWithAI(question: string, caseId?: string) {
    return apiFetch('/v1/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, case_id: caseId || null })
    });
  },

  // Consumer Complaints & Public Forum (LegalConnect India workflows)
  async getComplaints() {
    return apiFetch('/v1/complaints');
  },

  async getPublicForumComplaints() {
    return apiFetch('/v1/complaints/forum');
  },

  async createComplaint(data: {
    company_name: string;
    category: string;
    city: string;
    claim_amount_rupees: number;
    incident_date: string;
    summary: string;
    relief_sought: string;
    evidence_checklist: string[];
    plan_tier: 'standard' | 'notice_plus';
    is_public: boolean;
  }) {
    return apiFetch('/v1/complaints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async submitComplaintProposal(
    complaintId: string,
    data: { proposed_fee_rupees: number; estimated_days: number; strategy_summary: string }
  ) {
    return apiFetch(`/v1/complaints/${complaintId}/proposals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async acceptComplaintProposal(complaintId: string, proposalId: string) {
    return apiFetch(`/v1/complaints/${complaintId}/accept-proposal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposal_id: proposalId })
    });
  },

  async updateComplaintStage(
    complaintId: string,
    data: { status?: 'registered' | 'under_review' | 'legal_notice' | 'resolved'; resolution_note?: string; legal_notice_text?: string }
  ) {
    return apiFetch(`/v1/complaints/${complaintId}/stage`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async generateLegalNoticeDraft(complaintId: string) {
    return apiFetch(`/v1/complaints/${complaintId}/legal-notice-draft`, {
      method: 'POST'
    });
  },

  // LegalBot AI Research & Drafting Service (Lawyers & Firms)
  async getAiResearchSessions() {
    return apiFetch('/v1/ai/sessions');
  },

  async createAiResearchSession(data: { title?: string; case_id?: string | null; scope?: 'private' | 'firm' }) {
    return apiFetch('/v1/ai/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async queryAiResearchSession(
    sessionId: string,
    data: {
      query?: string;
      preferred_provider?: 'auto' | 'built-in' | 'gemini' | 'openai' | 'groq';
      case_id?: string | null;
      scope?: 'private' | 'firm';
      notice_payload?: { noticeType: string; senderName: string; recipientName: string; facts: string };
    }
  ) {
    return apiFetch(`/v1/ai/sessions/${sessionId}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async saveAiResearchNote(
    sessionId: string,
    data: { case_id: string; title?: string; content: string; is_internal?: boolean }
  ) {
    return apiFetch(`/v1/ai/sessions/${sessionId}/save-note`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async deleteAiResearchSession(sessionId: string) {
    return apiFetch(`/v1/ai/sessions/${sessionId}`, { method: 'DELETE' });
  }
};
