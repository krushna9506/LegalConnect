import React, { useState } from 'react';
import {
  Search, Building2, ShieldCheck, MapPin, Calendar, MessageSquare,
  Phone, Video, Lock, Briefcase, Users
} from 'lucide-react';
import type { LawyerProfile, User, Appointment, LegalCase } from '../services/api';

interface DirectoryWorkspaceProps {
  currentUser: User;
  lawyers: LawyerProfile[];
  connectedClients: Array<{ id: string; name: string; email: string; phone?: string }>;
  appointments: Appointment[];
  cases: LegalCase[];
  globalSearchQuery?: string;
  onBookCall: (lawyer: LawyerProfile) => void;
  onGoToMessages: (peerUserId: string) => void;
  onGoToCases: () => void;
  onStartCall: (peerId: string, peerName: string, callType: 'video' | 'audio') => void;
}

export const DirectoryWorkspace: React.FC<DirectoryWorkspaceProps> = ({
  currentUser,
  lawyers,
  connectedClients,
  appointments,
  cases,
  globalSearchQuery = '',
  onBookCall,
  onGoToMessages,
  onGoToCases,
  onStartCall
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [practiceFilter, setPracticeFilter] = useState<'all' | 'firm' | 'independent'>('all');
  const [specFilter, setSpecFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'rating' | 'fee_low' | 'experience'>('rating');

  const effectiveSearch = (searchTerm || globalSearchQuery).toLowerCase().trim();

  // LAWYER VIEW: Connected Clients Directory (strictly isolated to clients with appointments/cases)
  if (currentUser.role === 'lawyer') {
    const filteredClients = connectedClients.filter((cl) => {
      if (!effectiveSearch) return true;
      return (
        cl.name.toLowerCase().includes(effectiveSearch) ||
        cl.email.toLowerCase().includes(effectiveSearch)
      );
    });

    return (
      <div className="p-4 sm:p-6 lg:p-8 space-y-8 max-w-7xl mx-auto w-full">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">My Clients</h2>
            <p className="text-sm text-slate-500 mt-1">
              Clients who booked a call or have an active case with {currentUser.firm_name || 'you'}.
            </p>
          </div>
          <div className="relative w-full sm:w-auto">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search your clients..."
              className="w-full text-xs pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 sm:w-64"
            />
          </div>
        </div>

        {filteredClients.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-2">
            <Users className="w-10 h-10 text-gray-300 mx-auto" />
            <h3 className="text-sm font-bold text-gray-800">No Clients Yet</h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              Clients will appear here after they book an appointment with you or your firm.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredClients.map((client) => {
              const clientCases = cases.filter((c) => c.customer_id === client.id);
              const clientAppts = appointments.filter((a) => a.customer_id === client.id && a.status !== 'cancelled');
              return (
                <div key={client.id} className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 flex flex-col justify-between space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-blue-100 text-blue-700 font-bold text-sm flex items-center justify-center shrink-0">
                        {client.name.charAt(0)}
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900">{client.name}</h3>
                        <p className="text-xs text-slate-500">{client.email}</p>
                        {client.phone && <p className="text-[11px] text-slate-400 tabular-nums">{client.phone}</p>}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Connected
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50/90 p-3.5 rounded-xl border border-slate-200/70">
                    <div>
                      <span className="text-[11px] text-slate-400 block">Active Cases</span>
                      <span className="text-base font-bold text-slate-900 tabular-nums">{clientCases.length}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">Appointments</span>
                      <span className="text-base font-bold text-slate-900 tabular-nums">{clientAppts.length}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => onGoToMessages(client.id)}
                      className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Message</span>
                    </button>
                    <button
                      onClick={() => onStartCall(client.id, client.name, 'audio')}
                      className="p-2 border border-gray-200 text-gray-600 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg cursor-pointer"
                      title="Audio Call"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onStartCall(client.id, client.name, 'video')}
                      className="p-2 border border-gray-200 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                      title="Video Call"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                    <button
                      onClick={onGoToCases}
                      className="p-2 border border-gray-200 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg cursor-pointer"
                      title="View Matters"
                    >
                      <Briefcase className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // CUSTOMER / ADMIN VIEW: Verified Advocates Directory
  const allSpecs = Array.from(new Set(lawyers.flatMap((l) => l.specializations)));
  const filteredLawyers = lawyers
    .filter((l) => {
      if (practiceFilter === 'firm' && l.practice_type !== 'firm') return false;
      if (practiceFilter === 'independent' && l.practice_type !== 'independent') return false;
      if (specFilter !== 'All' && !l.specializations.includes(specFilter)) return false;
      if (effectiveSearch) {
        const matchName = l.name.toLowerCase().includes(effectiveSearch);
        const matchFirm = l.firm_name && l.firm_name.toLowerCase().includes(effectiveSearch);
        const matchLoc = l.location.toLowerCase().includes(effectiveSearch);
        const matchSpec = l.specializations.some((s) => s.toLowerCase().includes(effectiveSearch));
        if (!matchName && !matchFirm && !matchLoc && !matchSpec) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'fee_low') return a.fee_paise - b.fee_paise;
      if (sortBy === 'experience') return b.experience_years - a.experience_years;
      return b.rating - a.rating;
    });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 max-w-7xl mx-auto w-full">
      {/* Header & Filter Bar */}
      <div className="flex flex-col gap-5 pb-5 border-b border-slate-200/80">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Find a Lawyer</h2>
          <p className="text-sm text-slate-500 mt-1">
            Browse verified solo lawyers and law firms. Book an appointment to unlock private chat and calls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-auto">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, firm, city, law..."
              className="w-full text-xs pl-8 pr-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-blue-500 sm:w-52"
            />
          </div>

          <select
            value={practiceFilter}
            onChange={(e) => setPracticeFilter(e.target.value as any)}
            className="text-xs font-semibold bg-white border border-gray-200 text-gray-700 py-2 px-3 rounded-lg cursor-pointer"
          >
            <option value="all">All Lawyers</option>
            <option value="firm">Law Firm Lawyers</option>
            <option value="independent">Solo Lawyers</option>
          </select>

          <select
            value={specFilter}
            onChange={(e) => setSpecFilter(e.target.value)}
            className="text-xs font-semibold bg-white border border-gray-200 text-gray-700 py-2 px-3 rounded-lg cursor-pointer"
          >
            <option value="All">All Specializations</option>
            {allSpecs.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="text-xs font-semibold bg-white border border-gray-200 text-gray-700 py-2 px-3 rounded-lg cursor-pointer"
          >
            <option value="rating">Top Rated</option>
            <option value="fee_low">Lowest Fee</option>
            <option value="experience">Most Experienced</option>
          </select>
        </div>
      </div>

      {/* Advocate Cards Grid */}
      {filteredLawyers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-xs text-gray-500">
          No verified advocates match your current filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredLawyers.map((lawyer) => {
            const feeRupees = Math.round(lawyer.fee_paise / 100);
            const isFirm = lawyer.practice_type === 'firm' && lawyer.firm_name;
            const isConnected =
              appointments.some(
                (a) =>
                  a.status !== 'cancelled' &&
                  (a.lawyer_id === lawyer.user_id || (lawyer.firm_id && a.firm_id === lawyer.firm_id))
              ) ||
              cases.some(
                (c) => c.lawyer_id === lawyer.user_id || (lawyer.firm_id && c.firm_id === lawyer.firm_id)
              );

            return (
              <div key={lawyer.id} className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <div className="w-12 h-12 rounded-full bg-amber-100 border border-amber-200 text-amber-900 font-bold text-base flex items-center justify-center">
                          {lawyer.name.replace('Adv. ', '').charAt(0)}
                        </div>
                        <div className="absolute -bottom-1 -right-1 bg-emerald-500 text-white rounded-full p-0.5 border-2 border-white">
                          <ShieldCheck className="w-3 h-3" />
                        </div>
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 leading-snug">{lawyer.name}</h3>
                        {isFirm ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200/80 mt-1">
                            <Building2 className="w-3 h-3" />
                            <span>{lawyer.firm_name}</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-slate-500 block mt-1">Solo Lawyer</span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-lg font-bold text-slate-900 tabular-nums">₹{feeRupees.toLocaleString()}</div>
                      <div className="text-[10px] text-slate-400">per call</div>
                    </div>
                  </div>

                  <p className="text-[13px] text-slate-600 line-clamp-2 leading-relaxed">{lawyer.bio}</p>

                  <div className="flex flex-wrap gap-1.5">
                    {lawyer.specializations.map((spec, i) => (
                      <span key={i} className="px-2 py-0.5 text-[10px] font-medium bg-slate-50 text-slate-600 rounded border border-slate-200/80">
                        {spec}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2.5 border-t border-slate-100">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-400" />
                      {lawyer.location}
                    </span>
                    <span className="font-semibold text-slate-700 tabular-nums">{lawyer.experience_years}+ yrs · ★ {lawyer.rating}</span>
                  </div>
                </div>

                {/* 3-Tier CTA: 1 clear Primary button + Secondary outline or muted locked badge */}
                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    onClick={() => onBookCall(lawyer)}
                    className="flex-1 py-2.5 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Book Consultation</span>
                  </button>

                  {isConnected ? (
                    <button
                      onClick={() => onGoToMessages(lawyer.user_id)}
                      className="py-2.5 px-3.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      title="Open Direct Messages"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Message</span>
                    </button>
                  ) : (
                    <span
                      className="py-2.5 px-3 bg-slate-50 text-slate-400 border border-slate-200/80 rounded-lg text-[11px] font-medium flex items-center gap-1"
                      title="Book an appointment first to unlock messaging"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Locked</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

