import React from 'react';
import { Calendar, FileText, Clock, Video, ShieldCheck, Briefcase, Users } from 'lucide-react';
import type { User, Appointment, LegalCase, LawyerProfile, DocumentItem, VerificationItem } from '../services/api';

interface DashboardWorkspaceProps {
  currentUser: User;
  appointments: Appointment[];
  cases: LegalCase[];
  lawyers: LawyerProfile[];
  connectedClients?: Array<{ id: string; name: string; email: string; phone?: string }>;
  documents?: DocumentItem[];
  verifications?: VerificationItem[];
  onNavigateTab: (tab: string) => void;
  onStartCall: (peerId: string, peerName: string, callType: 'video' | 'audio') => void;
}

export const DashboardWorkspace: React.FC<DashboardWorkspaceProps> = ({
  currentUser,
  appointments,
  cases,
  lawyers,
  connectedClients = [],
  documents = [],
  verifications = [],
  onNavigateTab,
  onStartCall
}) => {
  const nextAppt = appointments.find((a) => a.status === 'confirmed');
  const pendingVerifs = verifications.filter((v) => v.status === 'under_review');

  // ADMIN GOVERNANCE DASHBOARD
  if (currentUser.role === 'admin') {
    return (
      <div className="p-4 sm:p-6 lg:p-8 space-y-8 max-w-7xl mx-auto w-full">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200/80">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] uppercase tracking-[0.08em] font-bold text-blue-600">Admin Overview</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span className="text-[11px] font-medium text-slate-500">Online</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-1.5">Welcome, {currentUser.name}</h1>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
              Review lawyer Bar Council details before listing them for clients. Private chats, cases, and client files stay completely hidden.
            </p>
          </div>
          <button
            onClick={() => onNavigateTab('verifications')}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm cursor-pointer shrink-0 tabular-nums"
          >
            Review Approvals ({pendingVerifs.length})
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs">
            <span className="text-xs text-slate-500 font-medium">Pending Approvals</span>
            <div className="text-3xl font-bold text-amber-600 mt-2 tabular-nums tracking-tight">{pendingVerifs.length}</div>
            <span className="text-[11px] text-slate-400 mt-1.5 block">Waiting for review</span>
          </div>
          <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs">
            <span className="text-xs text-slate-500 font-medium">Approved Lawyers</span>
            <div className="text-3xl font-bold text-emerald-600 mt-2 tabular-nums tracking-tight">{lawyers.length}</div>
            <span className="text-[11px] text-slate-400 mt-1.5 block">Visible to clients</span>
          </div>
          <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs">
            <span className="text-xs text-slate-500 font-medium">Total Applications</span>
            <div className="text-3xl font-bold text-slate-900 mt-2 tabular-nums tracking-tight">{verifications.length}</div>
            <span className="text-[11px] text-slate-400 mt-1.5 block">All Bar Council submissions</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 max-w-7xl mx-auto w-full">
      {/* Page Header — clean editorial hierarchy without boxed card noise */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-[0.08em] font-bold text-blue-600">Home</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            <span className="text-[11px] font-medium text-slate-500">Online</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-1.5">
            Welcome back, {currentUser.name}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Signed in as <span className="font-semibold text-slate-700">{currentUser.role === 'customer' ? 'Client' : 'Lawyer'}</span>
            {currentUser.firm_name ? ` · ${currentUser.firm_name}` : ''} — your calls, cases, and saved files at a glance.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => onNavigateTab('calendar')}
            className="px-4 py-2.5 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            View Appointments
          </button>
          <button
            onClick={() => onNavigateTab('contacts')}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            {currentUser.role === 'customer' ? '+ Find a Lawyer' : 'My Clients'}
          </button>
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Active Cases</span>
            <Briefcase className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-2.5 tabular-nums tracking-tight">{cases.length}</div>
          <div className="text-[11px] text-emerald-600 font-medium mt-1.5">In progress</div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Appointments</span>
            <Calendar className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-2.5 tabular-nums tracking-tight">{appointments.length}</div>
          <div className="text-[11px] text-slate-400 mt-1.5">Upcoming &amp; past</div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>{currentUser.role === 'lawyer' ? 'My Clients' : 'Approved Lawyers'}</span>
            {currentUser.role === 'lawyer' ? (
              <Users className="w-4 h-4 text-emerald-600" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-2.5 tabular-nums tracking-tight">
            {currentUser.role === 'lawyer' ? connectedClients.length : lawyers.length}
          </div>
          <div className="text-[11px] text-emerald-600 font-medium mt-1.5">
            {currentUser.role === 'lawyer' ? 'Booked or active' : 'Verified on Bar Council'}
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Saved Files</span>
            <FileText className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-2.5 tabular-nums tracking-tight">{documents.length}</div>
          <div className="text-[11px] text-slate-400 mt-1.5">Private shared docs</div>
        </div>
      </div>

      {/* Split Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              <span>Next Scheduled Call</span>
            </h3>
            <button onClick={() => onNavigateTab('calendar')} className="text-xs text-blue-600 font-semibold hover:underline cursor-pointer">
              See all
            </button>
          </div>

          {nextAppt ? (
            <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200/80 space-y-3.5">
              <div className="flex justify-between items-start gap-3">
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    {currentUser.role === 'customer' ? nextAppt.lawyer_name : nextAppt.customer_name}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {nextAppt.date} at {nextAppt.time} · {nextAppt.consultation_type}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase tracking-wide">
                  {nextAppt.status}
                </span>
              </div>

              <p className="text-[13px] text-slate-600 bg-white p-3 rounded-lg border border-slate-200/70 leading-relaxed">
                "{nextAppt.matter_summary}"
              </p>

              <div className="flex items-center justify-between pt-1">
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  ₹{Math.round(nextAppt.amount_paise / 100).toLocaleString()}
                </span>
                <button
                  onClick={() => {
                    const peerId = currentUser.role === 'customer' ? nextAppt.lawyer_id : nextAppt.customer_id;
                    const peerName = currentUser.role === 'customer' ? nextAppt.lawyer_name : nextAppt.customer_name;
                    onStartCall(peerId, peerName, nextAppt.consultation_type === 'Phone' ? 'audio' : 'video');
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Join Live Call</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No confirmed consultations upcoming.
            </div>
          )}
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-blue-600" />
              <span>Your Recent Cases</span>
            </h3>
            <button onClick={() => onNavigateTab('cases')} className="text-xs text-blue-600 font-semibold hover:underline cursor-pointer">
              View all
            </button>
          </div>

          {cases.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No cases started yet.
            </div>
          ) : (
            <div className="space-y-3">
              {cases.slice(0, 3).map((c) => (
                <div
                  key={c.id}
                  onClick={() => onNavigateTab('cases')}
                  className="p-4 bg-slate-50/80 hover:bg-slate-100/80 rounded-xl border border-slate-200/80 space-y-2 cursor-pointer transition-colors"
                >
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">{c.title}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 uppercase shrink-0">
                      {c.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {currentUser.role === 'customer' ? `Lawyer: ${c.lawyer_name}` : `Client: ${c.customer_name}`} · {c.category}
                  </p>
                  <div className="text-xs text-slate-700 bg-white px-3 py-2 rounded-lg border border-slate-200/70">
                    <span className="font-semibold text-slate-900">What&apos;s Next:</span> {c.next_hearing_or_step}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
