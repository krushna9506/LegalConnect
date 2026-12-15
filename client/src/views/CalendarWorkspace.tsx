import React, { useState } from 'react';
import { Calendar as CalendarIcon, Video, Plus, Check, X, Clock, Building2, AlertCircle } from 'lucide-react';
import { api } from '../services/api';
import type { Appointment, LawyerProfile, User } from '../services/api';

interface CalendarWorkspaceProps {
  currentUser: User;
  appointments: Appointment[];
  lawyers: LawyerProfile[];
  globalSearchQuery?: string;
  onBookCall: (lawyer: LawyerProfile) => void;
  onBrowseLawyers?: () => void;
  onCancelAppointment: (id: string) => Promise<void>;
  onStartCall: (peerId: string, peerName: string, callType: 'video' | 'audio') => void;
  onRefreshAppointments?: () => Promise<void>;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending_approval: { label: 'Pending Review', cls: 'bg-amber-100 text-amber-800 border border-amber-200' },
  confirmed: { label: 'Approved', cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200' },
  completed: { label: 'Completed', cls: 'bg-blue-100 text-blue-800 border border-blue-200' },
  rejected: { label: 'Declined', cls: 'bg-red-100 text-red-700 border border-red-200' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 border border-slate-200' }
};

export const CalendarWorkspace: React.FC<CalendarWorkspaceProps> = ({
  currentUser,
  appointments,
  lawyers,
  globalSearchQuery = '',
  onBookCall,
  onBrowseLawyers,
  onCancelAppointment,
  onStartCall,
  onRefreshAppointments
}) => {
  const [filter, setFilter] = useState<'all' | 'pending_approval' | 'confirmed' | 'closed'>('all');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleDecision = async (aptId: string, decision: 'approved' | 'rejected') => {
    setBusyId(aptId);
    try {
      const res = await api.decideAppointment(aptId, decision, reviewNotes[aptId] || '');
      if (res?.error) {
        alert(res.error);
        return;
      }
      if (onRefreshAppointments) {
        await onRefreshAppointments();
      } else {
        window.location.reload();
      }
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = appointments.filter((a) => a.status === 'pending_approval').length;
  const approvedCount = appointments.filter((a) => a.status === 'confirmed' || a.status === 'completed').length;
  const closedCount = appointments.filter((a) => a.status === 'rejected' || a.status === 'cancelled').length;

  const filteredAppointments = appointments.filter((apt) => {
    if (filter === 'pending_approval' && apt.status !== 'pending_approval') return false;
    if (filter === 'confirmed' && apt.status !== 'confirmed' && apt.status !== 'completed') return false;
    if (filter === 'closed' && apt.status !== 'rejected' && apt.status !== 'cancelled') return false;
    if (!globalSearchQuery.trim()) return true;
    const q = globalSearchQuery.toLowerCase();
    return (
      apt.lawyer_name.toLowerCase().includes(q) ||
      apt.customer_name.toLowerCase().includes(q) ||
      (apt.matter_title || '').toLowerCase().includes(q) ||
      apt.matter_summary.toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Consultancy Requests</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {currentUser.role === 'lawyer'
              ? 'Review incoming client case requests and approve or decline before chat & billing unlock.'
              : 'Track your submitted consultancy requests and connect once the lawyer approves.'}
          </p>
        </div>

        {currentUser.role === 'customer' && (
          <button
            onClick={() => (onBrowseLawyers ? onBrowseLawyers() : lawyers[0] && onBookCall(lawyers[0]))}
            className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Browse Lawyers &amp; Request</span>
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
        {[
          { id: 'all', label: `All (${appointments.length})` },
          { id: 'pending_approval', label: `Pending Review (${pendingCount})` },
          { id: 'confirmed', label: `Approved (${approvedCount})` },
          { id: 'closed', label: `Declined / Cancelled (${closedCount})` }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              filter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Requests List */}
      <div className="space-y-4">
        {filteredAppointments.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl border border-gray-200 text-center space-y-2">
            <Clock className="w-9 h-9 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-800">No Consultancy Requests</p>
            <p className="text-xs text-slate-500">
              {currentUser.role === 'customer'
                ? 'Browse verified lawyers or law firms to submit a case request.'
                : 'New client matter requests will appear here for your approval.'}
            </p>
          </div>
        ) : (
          filteredAppointments.map((apt) => {
            const feeRupees = Math.round(apt.amount_paise / 100);
            const peerName = currentUser.role === 'customer' ? apt.lawyer_name : apt.customer_name;
            const peerId = currentUser.role === 'customer' ? apt.lawyer_id : apt.customer_id;
            const badge = STATUS_BADGE[apt.status] || { label: apt.status.toUpperCase(), cls: 'bg-slate-100 text-slate-700' };
            const isPending = apt.status === 'pending_approval';

            return (
              <div
                key={apt.id}
                className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 shadow-sm space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-sm sm:text-base text-gray-900">
                        {apt.matter_title || 'Legal Consultancy Request'}
                      </h3>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <div className="text-xs text-gray-500 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-medium text-slate-700">
                        {currentUser.role === 'customer' ? `Lawyer: ${apt.lawyer_name}` : `Client: ${apt.customer_name}`}
                      </span>
                      {apt.firm_name && (
                        <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                          <Building2 className="w-3 h-3" /> {apt.firm_name}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <CalendarIcon className="w-3.5 h-3.5 text-blue-600" />
                        Requested: {apt.date}
                      </span>
                    </div>

                    <p className="text-xs text-gray-700 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
                      {apt.matter_summary}
                    </p>

                    {apt.lawyer_note && (
                      <div className="flex items-start gap-2 text-xs bg-blue-50 border border-blue-200 text-blue-900 p-2.5 rounded-lg">
                        <AlertCircle className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                        <span><strong>Lawyer Note:</strong> {apt.lawyer_note}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-row md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
                    <div className="md:text-right">
                      <span className="text-[11px] text-slate-400 block">
                        {isPending ? 'Fee (on approval)' : 'Consultancy Fee'}
                      </span>
                      <span className="text-base font-bold text-slate-900 tabular-nums">
                        ₹{feeRupees.toLocaleString('en-IN')}
                      </span>
                    </div>

                    {apt.status === 'confirmed' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onStartCall(peerId, peerName, 'video')}
                          className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>Start Call</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onCancelAppointment(apt.id)}
                          className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {isPending && currentUser.role === 'customer' && (
                      <button
                        type="button"
                        onClick={() => onCancelAppointment(apt.id)}
                        className="px-3 py-1.5 text-red-600 border border-red-200 hover:bg-red-50 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        Withdraw Request
                      </button>
                    )}
                  </div>
                </div>

                {/* Lawyer Review Controls */}
                {isPending && currentUser.role === 'lawyer' && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                    <input
                      type="text"
                      value={reviewNotes[apt.id] || ''}
                      onChange={(e) => setReviewNotes((prev) => ({ ...prev, [apt.id]: e.target.value }))}
                      placeholder="Optional note to client (e.g. accepted, let's discuss on chat / reason if declining)..."
                      className="flex-1 text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                    />
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === apt.id}
                        onClick={() => handleDecision(apt.id, 'rejected')}
                        className="flex-1 sm:flex-initial px-3.5 py-2 border border-red-200 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Decline</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === apt.id}
                        onClick={() => handleDecision(apt.id, 'approved')}
                        className="flex-1 sm:flex-initial px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 shadow-sm cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve Request</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
