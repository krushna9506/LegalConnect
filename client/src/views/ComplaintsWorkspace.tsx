import React, { useState } from 'react';
import {
  AlertCircle, CheckCircle2, FileText, Globe, Plus, Scale,
  Search, Send, ShieldCheck, Sparkles, Building2, Clock, ArrowRight
} from 'lucide-react';
import { api } from '../services/api';
import type { ComplaintItem, ForumComplaintItem, User } from '../services/api';

interface ComplaintsWorkspaceProps {
  currentUser: User;
  complaints: ComplaintItem[];
  forumComplaints: ForumComplaintItem[];
  globalSearchQuery: string;
  onRefresh: () => Promise<void>;
  onOpenMessages: (peerId: string) => void;
  onOpenCase: (caseId?: string) => void;
}

const CATEGORIES = [
  'E-Commerce & Refund Denial',
  'Defective Product / Service',
  'Insurance Claim Rejection',
  'Banking & Credit Dispute',
  'RERA & Property Delay',
  'Cheque Bounce (Sec. 138 NI Act)',
  'Telecom & Utility Billing',
  'Travel & Airline Dispute',
  'Online Fraud'
];

const EVIDENCE_OPTIONS = [
  'Tax Invoice / UPI Receipt',
  'Warranty / Policy Schedule',
  'Support Chat / Email Trail',
  'Delivery / Rejection Proof'
];

const STAGES: Array<{ id: ComplaintItem['status']; label: string }> = [
  { id: 'registered', label: '1. Registered' },
  { id: 'under_review', label: '2. Under Review' },
  { id: 'legal_notice', label: '3. Legal Notice' },
  { id: 'resolved', label: '4. Resolved' }
];

function getJurisdictionPreview(rupeesStr: string) {
  const amt = Number(rupeesStr) || 0;
  if (amt <= 5000000) return 'District Commission (≤ ₹50 Lakhs)';
  if (amt <= 20000000) return 'State Commission (₹50L – ₹2 Cr)';
  return 'National Commission (> ₹2 Cr)';
}

export const ComplaintsWorkspace: React.FC<ComplaintsWorkspaceProps> = ({
  currentUser,
  complaints,
  forumComplaints,
  globalSearchQuery,
  onRefresh,
  onOpenMessages,
  onOpenCase
}) => {
  const [viewMode, setViewMode] = useState<'my' | 'forum'>('my');
  const [showFileForm, setShowFileForm] = useState(false);

  // Filing form state (Customer)
  const [companyName, setCompanyName] = useState('');
  const [city, setCity] = useState('Mumbai');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [claimRupees, setClaimRupees] = useState('45000');
  const [incidentDate, setIncidentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState('');
  const [reliefSought, setReliefSought] = useState('Full Refund & Statutory Compensation');
  const [evidenceSelected, setEvidenceSelected] = useState<string[]>(['Tax Invoice / UPI Receipt']);
  const [planTier, setPlanTier] = useState<'standard' | 'notice_plus'>('notice_plus');
  const [isPublic, setIsPublic] = useState(true);
  const [filingBusy, setFilingBusy] = useState(false);

  // Forum filter state
  const [forumSearch, setForumSearch] = useState('');
  const [forumCategory, setForumCategory] = useState('All');
  const [forumStage, setForumStage] = useState('All');

  // Lawyer proposal & stage update state
  const [proposalDrafts, setProposalDrafts] = useState<Record<string, { fee: string; days: string; strategy: string }>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const toggleEvidence = (item: string) => {
    setEvidenceSelected((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleFileComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !summary.trim()) return;
    setFilingBusy(true);
    const res = await api.createComplaint({
      company_name: companyName.trim(),
      city: city.trim(),
      category,
      claim_amount_rupees: Number(claimRupees) || 0,
      incident_date: incidentDate,
      summary: summary.trim(),
      relief_sought: reliefSought.trim(),
      evidence_checklist: evidenceSelected,
      plan_tier: planTier,
      is_public: isPublic
    });
    setFilingBusy(false);
    if (res.error) {
      alert(res.error);
      return;
    }
    setCompanyName('');
    setSummary('');
    setShowFileForm(false);
    await onRefresh();
  };

  const handleSubmitProposal = async (complaintId: string) => {
    const draft = proposalDrafts[complaintId] || { fee: '2500', days: '14', strategy: '' };
    if (!draft.strategy.trim()) {
      alert('Please enter your legal action plan / notice strategy.');
      return;
    }
    setBusyId(complaintId);
    const res = await api.submitComplaintProposal(complaintId, {
      proposed_fee_rupees: Number(draft.fee) || 2500,
      estimated_days: Number(draft.days) || 14,
      strategy_summary: draft.strategy.trim()
    });
    setBusyId(null);
    if (res.error) {
      alert(res.error);
      return;
    }
    setProposalDrafts((prev) => ({ ...prev, [complaintId]: { fee: '2500', days: '14', strategy: '' } }));
    await onRefresh();
  };

  const handleAcceptProposal = async (complaintId: string, proposalId: string) => {
    setBusyId(complaintId);
    const res = await api.acceptComplaintProposal(complaintId, proposalId);
    setBusyId(null);
    if (res.error) {
      alert(res.error);
      return;
    }
    await onRefresh();
  };

  const handleGenerateNotice = async (complaintId: string) => {
    setBusyId(complaintId);
    const res = await api.generateLegalNoticeDraft(complaintId);
    setBusyId(null);
    if (res.error) alert(res.error);
    else await onRefresh();
  };

  const handleStageUpdate = async (complaintId: string, status: ComplaintItem['status']) => {
    setBusyId(complaintId);
    const note = noteDrafts[complaintId];
    const res = await api.updateComplaintStage(complaintId, {
      status,
      ...(note ? { resolution_note: note } : {})
    });
    setBusyId(null);
    if (res.error) alert(res.error);
    else await onRefresh();
  };

  const effectiveSearch = (forumSearch || globalSearchQuery).toLowerCase().trim();
  const filteredForum = forumComplaints.filter((f) => {
    if (forumCategory !== 'All' && f.category !== forumCategory) return false;
    if (forumStage !== 'All' && f.status !== forumStage) return false;
    if (!effectiveSearch) return true;
    return (
      f.company_name.toLowerCase().includes(effectiveSearch) ||
      f.city.toLowerCase().includes(effectiveSearch) ||
      f.category.toLowerCase().includes(effectiveSearch) ||
      f.summary.toLowerCase().includes(effectiveSearch) ||
      f.reference_no.toLowerCase().includes(effectiveSearch)
    );
  });

  const filteredMy = complaints.filter((c) => {
    if (!globalSearchQuery.trim()) return true;
    const q = globalSearchQuery.toLowerCase();
    return (
      c.company_name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.reference_no.toLowerCase().includes(q) ||
      c.summary.toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-[0.08em] font-bold text-blue-600">
              Consumer Rights Help
            </span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight mt-1">
            Consumer Complaints
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {currentUser.role === 'customer'
              ? 'Report a company issue, track every step clearly, and get help from an approved lawyer.'
              : currentUser.role === 'lawyer'
              ? 'Check new consumer complaints, send your plan & fee quote, and prepare formal notices.'
              : 'View public consumer complaints and complaint progress across the platform.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-slate-100 p-1 rounded-lg flex flex-wrap items-center text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('my')}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                viewMode === 'my' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {currentUser.role === 'customer' ? `My Complaints (${complaints.length})` : `Complaints (${complaints.length})`}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('forum')}
              className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                viewMode === 'forum' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Public Complaints ({forumComplaints.length})</span>
            </button>
          </div>

          {currentUser.role === 'customer' && (
            <button
              type="button"
              onClick={() => {
                setViewMode('my');
                setShowFileForm(!showFileForm);
              }}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{showFileForm ? 'Close Form' : 'File a Complaint'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Customer Filing Wizard */}
      {showFileForm && currentUser.role === 'customer' && viewMode === 'my' && (
        <form
          onSubmit={handleFileComplaint}
          className="bg-white rounded-2xl border border-blue-200/80 shadow-sm p-6 lg:p-7 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">File a Consumer Complaint</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically shows the right Consumer Court based on your claim amount and gives you a payment receipt.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg shrink-0">
              <Scale className="w-3.5 h-3.5" />
              <span>{getJurisdictionPreview(claimRupees)}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Company or Brand Name *</label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Acme Electronics Pvt Ltd"
                className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Problem Type *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-blue-500"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Amount Claimed (₹) *</label>
              <input
                type="number"
                min={0}
                required
                value={claimRupees}
                onChange={(e) => setClaimRupees(e.target.value)}
                className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Your City *</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Mumbai"
                className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">When Did This Happen?</label>
              <input
                type="date"
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">What Do You Want? (Refund / Fix)</label>
              <input
                type="text"
                value={reliefSought}
                onChange={(e) => setReliefSought(e.target.value)}
                placeholder="Full Refund & Compensation"
                className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tell Us What Happened *</label>
            <textarea
              rows={3}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Describe the transaction, defect or deficiency, prior company support response, and exact timeline..."
              className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
            {/* Evidence Checklist */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-2.5">
              <div className="text-xs font-bold text-slate-800">Supporting Evidence Available</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {EVIDENCE_OPTIONS.map((ev) => (
                  <label key={ev} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={evidenceSelected.includes(ev)}
                      onChange={() => toggleEvidence(ev)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>{ev}</span>
                  </label>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 pt-2 border-t border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Show on Public Complaints board (hides your name, email &amp; phone)</span>
              </label>
            </div>

            {/* Plan Tier Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPlanTier('standard')}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  planTier === 'standard'
                    ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold text-slate-900">Standard Plan</div>
                <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                  ₹1,499 <span className="text-[11px] font-medium text-slate-500">+ 18% GST</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                  Complaint listing, lawyer offers, and 4-step status tracking.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPlanTier('notice_plus')}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  planTier === 'notice_plus'
                    ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">Notice+ Plan</span>
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                    Recommended
                  </span>
                </div>
                <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                  ₹2,499 <span className="text-[11px] font-medium text-slate-500">+ 18% GST</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                  Everything above plus a ready-to-send Formal Legal Notice drafted for the company.
                </p>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowFileForm(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={filingBusy}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {filingBusy
                  ? 'Registering...'
                  : `Register Complaint & Pay ₹${planTier === 'notice_plus' ? '2,949' : '1,769'}`}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* VIEW MODE 1: PUBLIC CONSUMER FORUM */}
      {viewMode === 'forum' ? (
        <div className="space-y-6">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={forumSearch}
                onChange={(e) => setForumSearch(e.target.value)}
                placeholder="Search company, brand, city, or complaint #..."
                className="w-full text-xs pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <select
              value={forumCategory}
              onChange={(e) => setForumCategory(e.target.value)}
              className="text-xs font-semibold bg-white border border-slate-200 text-slate-700 py-2 px-3 rounded-lg cursor-pointer"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={forumStage}
              onChange={(e) => setForumStage(e.target.value)}
              className="text-xs font-semibold bg-white border border-slate-200 text-slate-700 py-2 px-3 rounded-lg cursor-pointer"
            >
              <option value="All">All Progress Stages</option>
              {STAGES.map((st) => (
                <option key={st.id} value={st.id}>{st.label}</option>
              ))}
            </select>
          </div>

          {filteredForum.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-xs text-slate-400">
              No public consumer complaints match your filter criteria.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredForum.map((item) => (
                <div key={item.id} className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                        <span>{item.reference_no}</span>
                        <span>·</span>
                        <span>{item.consumer_label}</span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 mt-1">{item.company_name}</h3>
                      <span className="inline-block text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded mt-1">
                        {item.category}
                      </span>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                          item.status === 'resolved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.status === 'legal_notice'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {item.status.replace('_', ' ')}
                      </span>
                      <div className="text-base font-bold text-slate-900 mt-2 tabular-nums">
                        ₹{Math.round(item.claim_amount_paise / 100).toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>

                  <p className="text-[13px] text-slate-600 leading-relaxed">{item.summary}</p>

                  {item.resolution_note && (
                    <div className="text-xs bg-slate-50 border border-slate-200/70 rounded-lg p-3 text-slate-700">
                      <strong className="text-slate-900">Progress Update:</strong> {item.resolution_note}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100">
                    <span>{item.jurisdiction_tier}</span>
                    {item.assigned_firm_name && (
                      <span className="font-semibold text-slate-600 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-600" />
                        {item.assigned_firm_name}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* VIEW MODE 2: WORKSPACE GRIEVANCE DESK */
        <div className="space-y-6">
          {currentUser.role === 'lawyer' && currentUser.status !== 'active' && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center gap-3 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Your Bar Council verification is pending admin approval. Once verified, incoming consumer grievances will appear here so you can submit proposals.
              </span>
            </div>
          )}

          {filteredMy.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-2.5">
              <Scale className="w-10 h-10 text-slate-300 mx-auto" />
              <h3 className="text-sm font-bold text-slate-900">No Consumer Complaints Found</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {currentUser.role === 'customer'
                  ? 'Click "File Consumer Complaint" above to register a consumer grievance and receive verified advocate proposals.'
                  : 'Incoming consumer complaints and assigned grievances will appear here in real time.'}
              </p>
            </div>
          ) : (
            filteredMy.map((c) => {
              const stageIndex = STAGES.findIndex((s) => s.id === c.status);
              const isAssignedToMe =
                currentUser.role === 'lawyer' &&
                currentUser.status === 'active' &&
                (c.assigned_lawyer_id === currentUser.id ||
                  (currentUser.practice_type === 'firm' && currentUser.firm_id && c.assigned_firm_id === currentUser.firm_id));
              const draft = proposalDrafts[c.id] || { fee: '2500', days: '14', strategy: '' };

              return (
                <div key={c.id} className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 lg:p-7 space-y-6">
                  {/* Top Row */}
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="font-mono text-xs font-bold text-slate-500">{c.reference_no}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/70">
                          {c.category}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                          {c.jurisdiction_tier}
                        </span>
                      </div>
                      <h3 className="text-xl font-bold text-slate-900 tracking-tight">
                        {c.company_name} <span className="text-sm font-medium text-slate-400">· {c.city}</span>
                      </h3>
                      <p className="text-xs text-slate-500">
                        Filed by: <strong className="text-slate-700">{c.customer_name}</strong> · Asking for:{' '}
                        <span className="text-slate-700">{c.relief_sought}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <span className="text-[11px] text-slate-400 block">Claim Value</span>
                        <span className="text-xl font-bold text-slate-900 tabular-nums">
                          ₹{Math.round(c.claim_amount_paise / 100).toLocaleString('en-IN')}
                        </span>
                      </div>

                      {c.assigned_lawyer_id && (
                        <div className="bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl text-xs">
                          <div className="text-[10px] uppercase font-bold text-emerald-700">Assigned Counsel</div>
                          <div className="font-bold text-emerald-950">{c.assigned_lawyer_name}</div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4-Stage Progress Pipeline (LegalConnect.help workflow) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200/70">
                    {STAGES.map((st, idx) => {
                      const reached = idx <= stageIndex;
                      const current = idx === stageIndex;
                      return (
                        <div
                          key={st.id}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
                            current
                              ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                              : reached
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-white border-slate-200 text-slate-400'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{st.label}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-2">
                    <p className="text-[13px] text-slate-700 leading-relaxed">{c.summary}</p>
                    {c.resolution_note && (
                      <div className="text-xs bg-amber-50/70 border border-amber-200/80 text-amber-950 px-3.5 py-2.5 rounded-xl flex items-start gap-2">
                        <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>Latest Status Note:</strong> {c.resolution_note}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Connected Counsel Actions: Direct Chat / Case */}
                  {c.assigned_lawyer_id && (currentUser.role === 'customer' || isAssignedToMe) && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {(currentUser.role === 'customer' ? c.assigned_lawyer_id : c.customer_id) && (
                        <button
                          type="button"
                          onClick={() => {
                            const targetPeerId = currentUser.role === 'customer' ? c.assigned_lawyer_id : c.customer_id;
                            if (targetPeerId) onOpenMessages(targetPeerId);
                          }}
                          className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Message {currentUser.role === 'customer' ? 'Lawyer' : 'Client'}
                        </button>
                      )}
                      {c.case_id && (
                        <button
                          type="button"
                          onClick={() => onOpenCase(c.case_id || undefined)}
                          className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <span>Open Case</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {(c.plan_tier === 'notice_plus' || isAssignedToMe) && (
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => handleGenerateNotice(c.id)}
                          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                          <span>{c.legal_notice_text ? 'Refresh Legal Notice' : 'Create Legal Notice'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Legal Notice Draft Preview */}
                  {c.legal_notice_text && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-blue-600" />
                        <span>Formal Legal Notice Draft</span>
                      </div>
                      <pre className="text-[11px] text-slate-700 whitespace-pre-wrap font-sans leading-relaxed bg-white p-3.5 rounded-lg border border-slate-200/80">
                        {c.legal_notice_text}
                      </pre>
                    </div>
                  )}

                  {/* Customer View: Advocate Proposals */}
                  {currentUser.role === 'customer' && !c.assigned_lawyer_id && (
                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <div className="text-xs font-bold text-slate-900">
                        Advocate Strategy Proposals ({c.proposals?.length || 0})
                      </div>
                      {!c.proposals || c.proposals.length === 0 ? (
                        <div className="text-xs text-slate-400 italic">
                          Awaiting verified advocate strategy proposals...
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          {c.proposals.map((p) => (
                            <div key={p.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="text-sm font-bold text-slate-900">{p.lawyer_name}</div>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                                    <Building2 className="w-3 h-3" />
                                    {p.firm_name || 'Independent Chambers'}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-sm font-bold text-slate-900 tabular-nums">
                                    ₹{Math.round(p.proposed_fee_paise / 100).toLocaleString('en-IN')}
                                  </div>
                                  <div className="text-[10px] text-slate-400">{p.estimated_days} days est.</div>
                                </div>
                              </div>
                              <p className="text-xs text-slate-600 leading-relaxed">{p.strategy_summary}</p>
                              <button
                                type="button"
                                disabled={busyId === c.id}
                                onClick={() => handleAcceptProposal(c.id, p.id)}
                                className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                              >
                                Choose This Lawyer
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Lawyer View: Submit Proposal on Open Unassigned Grievance */}
                  {currentUser.role === 'lawyer' && currentUser.status === 'active' && !c.assigned_lawyer_id && (
                    <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-3">
                      <div className="text-xs font-bold text-blue-950">Submit Legal Action Proposal</div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <input
                          type="number"
                          value={draft.fee}
                          onChange={(e) =>
                            setProposalDrafts((prev) => ({
                              ...prev,
                              [c.id]: { ...draft, fee: e.target.value }
                            }))
                          }
                          placeholder="Fee (₹)"
                          className="text-xs px-3 py-2 rounded-lg border border-blue-200 bg-white tabular-nums"
                        />
                        <input
                          type="number"
                          value={draft.days}
                          onChange={(e) =>
                            setProposalDrafts((prev) => ({
                              ...prev,
                              [c.id]: { ...draft, days: e.target.value }
                            }))
                          }
                          placeholder="Est. Days"
                          className="text-xs px-3 py-2 rounded-lg border border-blue-200 bg-white tabular-nums"
                        />
                        <input
                          type="text"
                          value={draft.strategy}
                          onChange={(e) =>
                            setProposalDrafts((prev) => ({
                              ...prev,
                              [c.id]: { ...draft, strategy: e.target.value }
                            }))
                          }
                          placeholder="Action plan (e.g. Statutory Sec. 35 Notice + E-Jagriti filing)..."
                          className="sm:col-span-2 text-xs px-3 py-2 rounded-lg border border-blue-200 bg-white"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleSubmitProposal(c.id)}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Proposal to Consumer</span>
                      </button>
                    </div>
                  )}

                  {/* Assigned Lawyer: Advance 4-Stage Pipeline */}
                  {isAssignedToMe && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <div className="text-xs font-bold text-slate-900">Advance Grievance Stage & Status Note</div>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={noteDrafts[c.id] ?? c.resolution_note ?? ''}
                          onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                          placeholder="Update progress note (visible to complainant & tracker)..."
                          className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white"
                        />
                        <div className="flex flex-wrap gap-2">
                          {STAGES.filter((s) => s.id !== 'registered').map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              disabled={busyId === c.id}
                              onClick={() => handleStageUpdate(c.id, st.id)}
                              className={`px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer border ${
                                c.status === st.id
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
