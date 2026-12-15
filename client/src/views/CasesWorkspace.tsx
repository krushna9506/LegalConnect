import React, { useState, useEffect } from 'react';
import {
  Briefcase, Plus, Sparkles, ShieldAlert, CheckSquare, Clock, FileText,
  Archive, RotateCcw, Trash2, Pencil, Check, X, UserPlus
} from 'lucide-react';
import { api } from '../services/api';
import type { LegalCase, CaseEvent, User, LawyerProfile, TaskItem, Appointment } from '../services/api';

interface CasesWorkspaceProps {
  currentUser: User;
  cases: LegalCase[];
  tasks: TaskItem[];
  lawyers: LawyerProfile[];
  connectedClients?: Array<{ id: string; name: string; email: string }>;
  appointments?: Appointment[];
  globalSearchQuery?: string;
  initialCaseId?: string | null;
  onConsumeInitialCase?: () => void;
  onCreateCase: (data: {
    title: string;
    category: string;
    lawyer_id?: string;
    customer_id?: string;
    customer_name?: string;
    is_external_client?: boolean;
    client_email?: string;
    client_phone?: string;
    client_address?: string;
    client_notes?: string;
  }) => Promise<void>;
  onAddCaseNote: (caseId: string, title: string, note: string, isInternal?: boolean) => Promise<void>;
  onRefreshCasesAndTasks: () => Promise<void>;
  onGoToDirectory: () => void;
}

export const CasesWorkspace: React.FC<CasesWorkspaceProps> = ({
  currentUser,
  cases,
  tasks,
  lawyers,
  connectedClients = [],
  appointments = [],
  globalSearchQuery = '',
  initialCaseId = null,
  onConsumeInitialCase,
  onCreateCase,
  onAddCaseNote,
  onRefreshCasesAndTasks,
  onGoToDirectory
}) => {
  const isPrivileged = currentUser.role === 'lawyer' || currentUser.role === 'admin';
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [subTab, setSubTab] = useState<'timeline' | 'tasks' | 'notes'>('timeline');
  const [viewMode, setViewMode] = useState<'active' | 'past'>('active');
  const [showArchivedEvents, setShowArchivedEvents] = useState(false);

  // Undo banner state
  const [undoBanner, setUndoBanner] = useState<{ label: string; onUndo: () => Promise<void> } | null>(null);

  useEffect(() => {
    if (initialCaseId) {
      setSelectedCaseId(initialCaseId);
      onConsumeInitialCase?.();
    }
  }, [initialCaseId, onConsumeInitialCase]);

  const connectedLawyers = lawyers.filter((l) =>
    appointments.some(
      (a) =>
        a.status !== 'cancelled' &&
        (a.lawyer_id === l.user_id || (l.firm_id && a.firm_id === l.firm_id))
    ) ||
    cases.some((c) => c.lawyer_id === l.user_id || (l.firm_id && c.firm_id === l.firm_id))
  );

  // New case state (supports walk-in / non-existing client!)
  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [newCaseCategory, setNewCaseCategory] = useState('Civil & Commercial Litigation');
  const [newCasePeerId, setNewCasePeerId] = useState('');
  const [isExternalClient, setIsExternalClient] = useState(false);
  const [extName, setExtName] = useState('');
  const [extPhone, setExtPhone] = useState('');
  const [extEmail, setExtEmail] = useState('');
  const [extAddress, setExtAddress] = useState('');
  const [extNotes, setExtNotes] = useState('');

  useEffect(() => {
    if (currentUser.role === 'customer' && connectedLawyers.length > 0 && !newCasePeerId) {
      setNewCasePeerId(connectedLawyers[0].user_id);
    } else if (isPrivileged && !isExternalClient && connectedClients.length > 0 && !newCasePeerId) {
      setNewCasePeerId(connectedClients[0].id);
    } else if (isPrivileged && connectedClients.length === 0 && !isExternalClient) {
      setIsExternalClient(true);
    }
  }, [currentUser.role, isPrivileged, isExternalClient, connectedLawyers, connectedClients, newCasePeerId]);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDetails, setNewTaskDetails] = useState('');

  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [newNoteInternal, setNewNoteInternal] = useState(false);

  const [editingNextStep, setEditingNextStep] = useState('');
  const [editingStage, setEditingStage] = useState('intake');
  const [editingProgress, setEditingProgress] = useState(15);
  const [editingBlocker, setEditingBlocker] = useState('');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingEventAction, setEditingEventAction] = useState('');
  const [editingEventDetails, setEditingEventDetails] = useState('');

  const [aiQuestion, setAiQuestion] = useState('');
  const [aiResponse, setAiResponse] = useState<{ provider: string; analysis: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const isPastRecord = (c: LegalCase) => Boolean(c.is_archived) || c.status === 'closed';
  const activeCasesCount = cases.filter((c) => !isPastRecord(c)).length;
  const pastCasesCount = cases.filter((c) => isPastRecord(c)).length;

  const filteredCases = cases.filter((c) => {
    const matchesMode = viewMode === 'past' ? isPastRecord(c) : !isPastRecord(c);
    if (!matchesMode) return false;
    if (!globalSearchQuery.trim()) return true;
    const q = globalSearchQuery.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      c.customer_name.toLowerCase().includes(q) ||
      c.lawyer_name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q)
    );
  });

  const activeCase = filteredCases.find((c) => c.id === selectedCaseId) || filteredCases[0] || null;
  const caseTasks = activeCase ? tasks.filter((t) => t.case_id === activeCase.id) : [];

  useEffect(() => {
    if (activeCase) {
      setEditingNextStep(activeCase.next_hearing_or_step);
      setEditingStage(activeCase.stage || 'intake');
      setEditingProgress(activeCase.progress_pct ?? 15);
      setEditingBlocker(activeCase.blocker_reason || '');
    }
  }, [activeCase?.id, activeCase?.next_hearing_or_step, activeCase?.stage, activeCase?.progress_pct, activeCase?.blocker_reason]);

  const canOpenMatter = isPrivileged;

  const handleDeleteCase = async (c: LegalCase) => {
    const res = await api.deleteCase(c.id);
    if (!res.error) {
      setUndoBanner({
        label: `Removed case "${c.title}".`,
        onUndo: async () => {
          await api.restoreCase(c.id);
          await onRefreshCasesAndTasks();
        }
      });
      await onRefreshCasesAndTasks();
    }
  };

  const handleDeleteEvent = async (caseId: string, ev: CaseEvent) => {
    const res = await api.deleteCaseEvent(caseId, ev.id);
    if (!res.error) {
      setUndoBanner({
        label: `Removed entry "${ev.action}".`,
        onUndo: async () => {
          await api.restoreCaseEvent(caseId, ev.id);
          await onRefreshCasesAndTasks();
        }
      });
      await onRefreshCasesAndTasks();
    }
  };

  const handleSaveEventEdit = async (caseId: string, eventId: string) => {
    await api.updateCaseEvent(caseId, eventId, {
      action: editingEventAction.trim(),
      details: editingEventDetails.trim()
    });
    setEditingEventId(null);
    await onRefreshCasesAndTasks();
  };

  const handleToggleEventArchive = async (caseId: string, ev: CaseEvent) => {
    await api.updateCaseEvent(caseId, ev.id, { is_archived: !ev.is_archived });
    await onRefreshCasesAndTasks();
  };

  const visibleEvents = (activeCase?.events || []).filter((ev) =>
    showArchivedEvents ? Boolean(ev.is_archived) : !ev.is_archived
  );
  const archivedEventsCount = (activeCase?.events || []).filter((ev) => Boolean(ev.is_archived)).length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {currentUser.role === 'admin' ? 'All Platform Cases' : 'My Cases'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {isPrivileged
              ? 'Track active matters, walk-in clients, confidential timelines, and editable Past Records.'
              : 'View live progress, current stage, blockers, and updates shared by your assigned lawyer.'}
          </p>
        </div>

        {/* Active vs Past/Closed toggle */}
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
          <button
            onClick={() => setViewMode('active')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              viewMode === 'active' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active ({activeCasesCount})
          </button>
          <button
            onClick={() => setViewMode('past')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'past' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            {isPrivileged ? `Past Records (${pastCasesCount})` : `Closed Cases (${pastCasesCount})`}
          </button>
        </div>
      </div>

      {/* Undo banner */}
      {undoBanner && (
        <div className="bg-slate-900 text-white px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm">
          <span>{undoBanner.label}</span>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                await undoBanner.onUndo();
                setUndoBanner(null);
              }}
              className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold rounded-md flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Undo
            </button>
            <button onClick={() => setUndoBanner(null)} className="text-slate-400 hover:text-white cursor-pointer" aria-label="Dismiss">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Open New Matter Bar (with Walk-in / Non-existing client support) */}
      {canOpenMatter ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newCaseTitle.trim()) return;
            if (isPrivileged && isExternalClient && !extName.trim()) return;
            await onCreateCase({
              title: newCaseTitle.trim(),
              category: newCaseCategory,
              lawyer_id: currentUser.role === 'customer' ? newCasePeerId : undefined,
              customer_id: isPrivileged && !isExternalClient && newCasePeerId ? newCasePeerId : undefined,
              is_external_client: isPrivileged && isExternalClient,
              customer_name: isPrivileged && isExternalClient ? extName.trim() : undefined,
              client_phone: isPrivileged && isExternalClient ? extPhone.trim() : undefined,
              client_email: isPrivileged && isExternalClient ? extEmail.trim() : undefined,
              client_address: isPrivileged && isExternalClient ? extAddress.trim() : undefined,
              client_notes: isPrivileged && isExternalClient ? extNotes.trim() : undefined
            });
            setNewCaseTitle('');
            setExtName('');
            setExtPhone('');
            setExtEmail('');
            setExtAddress('');
            setExtNotes('');
          }}
          className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm space-y-3"
        >
          <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center">
            <input
              type="text"
              value={newCaseTitle}
              onChange={(e) => setNewCaseTitle(e.target.value)}
              placeholder="Start a new case (e.g. Rental Deposit Dispute)..."
              required
              className="flex-1 text-xs px-3 py-2.5 rounded-lg border border-gray-300 bg-gray-50 focus:bg-white focus:outline-none focus:border-blue-500"
            />
            <select
              value={newCaseCategory}
              onChange={(e) => setNewCaseCategory(e.target.value)}
              className="text-xs px-3 py-2.5 rounded-lg border border-gray-300 bg-white"
            >
              <option value="Civil & Commercial Litigation">Civil & Commercial Litigation</option>
              <option value="Property & Real Estate Law">Property & Real Estate Law</option>
              <option value="Corporate & Contracts">Corporate & Contracts</option>
              <option value="Consumer Protection">Consumer Protection</option>
              <option value="Family Law">Family Law</option>
            </select>

            {currentUser.role === 'customer' && (
              <select
                value={newCasePeerId}
                onChange={(e) => setNewCasePeerId(e.target.value)}
                className="text-xs px-3 py-2.5 rounded-lg border border-gray-300 bg-white"
              >
                {connectedLawyers.map((l) => (
                  <option key={l.user_id} value={l.user_id}>Counsel: {l.name}</option>
                ))}
              </select>
            )}

            {isPrivileged && !isExternalClient && connectedClients.length > 0 && (
              <select
                value={newCasePeerId}
                onChange={(e) => setNewCasePeerId(e.target.value)}
                className="text-xs px-3 py-2.5 rounded-lg border border-gray-300 bg-white"
              >
                {connectedClients.map((cl) => (
                  <option key={cl.id} value={cl.id}>Client: {cl.name}</option>
                ))}
              </select>
            )}

            {isPrivileged && (
              <button
                type="button"
                onClick={() => setIsExternalClient((prev) => !prev)}
                className={`px-3 py-2.5 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                  isExternalClient
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{isExternalClient ? 'Using Walk-in Client' : 'New Client (No Login)'}</span>
              </button>
            )}

            <button
              type="submit"
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Start Case</span>
            </button>
          </div>

          {isPrivileged && isExternalClient && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100">
              <input
                type="text"
                value={extName}
                onChange={(e) => setExtName(e.target.value)}
                placeholder="Client Full Name *"
                required
                className="text-xs px-3 py-2 rounded-lg border border-amber-200 bg-amber-50/40 focus:bg-white focus:outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={extPhone}
                onChange={(e) => setExtPhone(e.target.value)}
                placeholder="Phone Number"
                className="text-xs px-3 py-2 rounded-lg border border-gray-300 bg-white focus:outline-none focus:border-blue-500"
              />
              <input
                type="email"
                value={extEmail}
                onChange={(e) => setExtEmail(e.target.value)}
                placeholder="Email (optional)"
                className="text-xs px-3 py-2 rounded-lg border border-gray-300 bg-white focus:outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={extAddress}
                onChange={(e) => setExtAddress(e.target.value)}
                placeholder="City / Address"
                className="text-xs px-3 py-2 rounded-lg border border-gray-300 bg-white focus:outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={extNotes}
                onChange={(e) => setExtNotes(e.target.value)}
                placeholder="Client Tracking Notes"
                className="text-xs px-3 py-2 rounded-lg border border-gray-300 bg-white focus:outline-none focus:border-blue-500"
              />
            </div>
          )}
        </form>
      ) : (
        <div className="bg-blue-50/70 border border-blue-200 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <span className="text-blue-900 font-medium">
            Your lawyer creates and updates your cases. Need help with a new matter? Request a consultancy first.
          </span>
          <button
            onClick={onGoToDirectory}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold cursor-pointer shrink-0"
          >
            Find a Lawyer
          </button>
        </div>
      )}

      {filteredCases.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 sm:p-12 text-center space-y-2">
          <Briefcase className="w-10 h-10 text-gray-300 mx-auto" />
          <h3 className="text-sm font-bold text-gray-800">
            {viewMode === 'past' ? 'No Past Records Yet' : 'No Active Cases Yet'}
          </h3>
          <p className="text-xs text-gray-500">
            {viewMode === 'past'
              ? 'Closed or archived cases move here so you can still view and edit them.'
              : 'Start a case above (with an existing or new walk-in client) to track updates and notes.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-start">
          {/* Left Column: Cases List */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 text-xs font-bold text-gray-700 uppercase tracking-wider">
              {viewMode === 'past' ? 'Past Records' : 'Active Cases'} ({filteredCases.length})
            </div>
            <div className="divide-y divide-gray-100 max-h-[520px] overflow-y-auto">
              {filteredCases.map((c) => {
                const isSelected = c.id === activeCase?.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => { setSelectedCaseId(c.id); setAiResponse(null); setEditingEventId(null); }}
                    className={`p-4 cursor-pointer transition-colors relative ${
                      isSelected ? 'bg-blue-50/50' : 'hover:bg-gray-50'
                    }`}
                  >
                    {isSelected && <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-600" />}
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-bold text-gray-900">{c.title}</h4>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                        isPastRecord(c) ? 'bg-slate-200 text-slate-700' : 'bg-blue-100 text-blue-800'
                      }`}>
                        {c.is_archived ? 'archived' : c.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">{c.category}</p>
                    <div className="text-[11px] text-gray-600 mt-1.5 flex flex-wrap items-center gap-1">
                      <span>{currentUser.role === 'customer' ? `Counsel: ${c.lawyer_name}` : `Client: ${c.customer_name}`}</span>
                      {c.is_external_client && (
                        <span className="px-1.5 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded text-[9px] font-bold">
                          Walk-in
                        </span>
                      )}
                      {c.assigned_associate && <span>· {c.assigned_associate}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 2 Columns: Selected Case Details */}
          {activeCase && (
            <div className="lg:col-span-2 space-y-5">
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 lg:p-7 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-100">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight break-words">
                        {activeCase.title}
                      </h3>
                      {activeCase.is_external_client && (
                        <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-md text-[10px] font-bold">
                          Walk-in / External Client
                        </span>
                      )}
                      {activeCase.is_archived && (
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-700 border border-slate-300 rounded-md text-[10px] font-bold">
                          Past Record (Editable)
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-[13px] text-slate-500 mt-1">
                      Client: <span className="font-semibold text-slate-800">{activeCase.customer_name}</span> · Lawyer:{' '}
                      <span className="font-semibold text-slate-800">{activeCase.lawyer_name}</span>
                      {activeCase.firm_name && <span className="text-blue-600 font-semibold"> · {activeCase.firm_name}</span>}
                    </p>
                    {(activeCase.client_phone || activeCase.client_email || activeCase.client_address) && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        {[activeCase.client_phone, activeCase.client_email, activeCase.client_address].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>

                  {isPrivileged ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={activeCase.status}
                        onChange={async (e) => {
                          await api.updateCase(activeCase.id, { status: e.target.value });
                          await onRefreshCasesAndTasks();
                        }}
                        className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white cursor-pointer"
                      >
                        <option value="active">Status: Active</option>
                        <option value="pending">Status: Pending</option>
                        <option value="closed">Status: Closed</option>
                      </select>

                      <button
                        onClick={async () => {
                          await api.updateCase(activeCase.id, {
                            is_archived: !activeCase.is_archived,
                            status: !activeCase.is_archived ? 'closed' : 'active'
                          });
                          await onRefreshCasesAndTasks();
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1 cursor-pointer"
                        title={activeCase.is_archived ? 'Restore to Active Cases' : 'Close & move to Past Records (not deleted)'}
                      >
                        {activeCase.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        <span className="hidden sm:inline">{activeCase.is_archived ? 'Reopen' : 'Past Record'}</span>
                      </button>

                      <button
                        onClick={() => handleDeleteCase(activeCase)}
                        className="p-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                        title="Delete case (with Undo)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1 rounded-lg font-medium">
                      Next: {activeCase.next_hearing_or_step}
                    </span>
                  )}
                </div>

                {/* Transparent Progress Tracker & Stuck/Blocker Visibility */}
                {(() => {
                  const STAGES = [
                    { id: 'intake', label: 'Intake' },
                    { id: 'evidence', label: 'Evidence' },
                    { id: 'notice_drafting', label: 'Notice' },
                    { id: 'filing', label: 'Filing' },
                    { id: 'hearing', label: 'Hearing' },
                    { id: 'resolution', label: 'Resolution' },
                    { id: 'closed', label: 'Closed' }
                  ];
                  const pct = Math.max(0, Math.min(100, activeCase.progress_pct ?? 15));
                  const stageIdx = Math.max(0, STAGES.findIndex((s) => s.id === (activeCase.stage || 'intake')));
                  return (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900">
                          Case Progress &amp; Transparency
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold text-[11px] tabular-nums">
                          {pct}% Complete · {STAGES[stageIdx]?.label || 'Intake'}
                        </span>
                      </div>

                      <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            activeCase.blocker_reason ? 'bg-amber-500' : pct === 100 ? 'bg-emerald-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 text-[10px] font-semibold">
                        {STAGES.map((s, idx) => (
                          <div
                            key={s.id}
                            className={`text-center py-1 px-1 rounded-md truncate ${
                              idx < stageIdx
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : idx === stageIdx
                                ? activeCase.blocker_reason
                                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                  : 'bg-blue-600 text-white'
                                : 'bg-white text-slate-400 border border-slate-200'
                            }`}
                          >
                            {s.label}
                          </div>
                        ))}
                      </div>

                      {activeCase.blocker_reason && (
                        <div className="flex items-start gap-2 bg-amber-50 border border-amber-300 text-amber-900 p-3 rounded-lg text-xs">
                          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-bold">Case Waiting / Stuck: </span>
                            <span>{activeCase.blocker_reason}</span>
                          </div>
                        </div>
                      )}

                      {isPrivileged && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            await api.updateCase(activeCase.id, {
                              stage: editingStage,
                              progress_pct: editingProgress,
                              blocker_reason: editingBlocker
                            });
                            await onRefreshCasesAndTasks();
                          }}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-200 items-center"
                        >
                          <select
                            value={editingStage}
                            onChange={(e) => setEditingStage(e.target.value)}
                            className="sm:col-span-3 text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                          >
                            {STAGES.map((s) => (
                              <option key={s.id} value={s.id}>Stage: {s.label}</option>
                            ))}
                          </select>
                          <div className="sm:col-span-2 flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={editingProgress}
                              onChange={(e) => setEditingProgress(Number(e.target.value))}
                              className="w-full text-xs px-2 py-1.5 rounded-lg border border-slate-300 bg-white tabular-nums"
                              title="Progress percentage (0-100)"
                            />
                            <span className="text-xs font-semibold text-slate-500">%</span>
                          </div>
                          <input
                            type="text"
                            value={editingBlocker}
                            onChange={(e) => setEditingBlocker(e.target.value)}
                            placeholder="Where stuck / waiting? (leave blank if clear)"
                            className="sm:col-span-5 text-xs px-2.5 py-1.5 rounded-lg border border-amber-200 bg-white focus:outline-none focus:border-amber-500"
                          />
                          <button
                            type="submit"
                            className="sm:col-span-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Update
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })()}

                {/* Lawyer/Admin Next Step Editor */}
                {isPrivileged && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api.updateCase(activeCase.id, { next_hearing_or_step: editingNextStep });
                      await onRefreshCasesAndTasks();
                    }}
                    className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center bg-amber-50/70 border border-amber-200 p-2.5 rounded-xl"
                  >
                    <span className="text-[11px] font-bold text-amber-900 shrink-0">Next Hearing / Step:</span>
                    <input
                      type="text"
                      value={editingNextStep}
                      onChange={(e) => setEditingNextStep(e.target.value)}
                      className="flex-1 text-xs px-2.5 py-1.5 rounded border border-amber-200 bg-white"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Save Step
                    </button>
                  </form>
                )}

                {/* AI Legal Assistant */}
                <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                      <span>LegalConnect AI Assistant</span>
                    </span>
                    {aiResponse && (
                      <span className="text-[10px] font-semibold text-blue-700 uppercase bg-white px-2 py-0.5 rounded border border-blue-200">
                        {aiResponse.provider}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={aiQuestion}
                      onChange={(e) => setAiQuestion(e.target.value)}
                      placeholder="Ask AI for a simple summary, next steps, or checklist..."
                      className="flex-1 text-xs px-3 py-2 rounded-lg border border-blue-200 bg-white focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={async () => {
                        setAiLoading(true);
                        const q = aiQuestion.trim() || 'Summarize current matter status and next procedural steps.';
                        const res = await api.analyzeCaseWithAI(q, activeCase.id);
                        if (res.analysis) setAiResponse({ provider: res.provider, analysis: res.analysis });
                        setAiLoading(false);
                      }}
                      className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                    >
                      {aiLoading ? 'Analyzing...' : 'Analyze Matter'}
                    </button>
                  </div>
                  {aiResponse && (
                    <pre className="text-[11px] text-gray-800 bg-white p-3 rounded-lg border border-blue-100 whitespace-pre-wrap font-sans leading-relaxed">
                      {aiResponse.analysis}
                    </pre>
                  )}
                </div>

                {/* Sub-tabs */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pt-1">
                  <div className="flex gap-1 sm:gap-2 overflow-x-auto">
                    {[
                      { id: 'timeline', label: 'Updates', icon: Clock },
                      { id: 'tasks', label: `To-Do Tasks (${caseTasks.length})`, icon: CheckSquare },
                      { id: 'notes', label: 'Notes', icon: FileText }
                    ].map((t) => {
                      const Icon = t.icon;
                      const active = subTab === t.id;
                      return (
                        <button
                          key={t.id}
                          onClick={() => setSubTab(t.id as any)}
                          className={`px-3 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            active ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-800'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {isPrivileged && (subTab === 'timeline' || subTab === 'notes') && (
                    <button
                      onClick={() => setShowArchivedEvents((prev) => !prev)}
                      className={`mb-1 px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                        showArchivedEvents ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <Archive className="w-3 h-3" />
                      <span>{showArchivedEvents ? 'Showing Past Entries' : `Past Entries (${archivedEventsCount})`}</span>
                    </button>
                  )}
                </div>

                {subTab === 'timeline' && (
                  <div className="relative pl-6 space-y-4 border-l-2 border-gray-200 ml-2 pt-2">
                    {visibleEvents.length === 0 ? (
                      <p className="text-xs text-gray-400">
                        {showArchivedEvents ? 'No archived timeline entries yet.' : 'No active timeline updates yet.'}
                      </p>
                    ) : (
                      visibleEvents.map((ev) => (
                        <div key={ev.id} className="relative">
                          <div className={`absolute -left-[31px] top-1 w-3 h-3 rounded-full border-2 border-white ${
                            ev.is_internal ? 'bg-amber-500' : ev.is_archived ? 'bg-slate-400' : 'bg-blue-600'
                          }`} />
                          <div className="bg-gray-50 p-3 rounded-xl border border-gray-100 text-xs space-y-1.5">
                            {editingEventId === ev.id ? (
                              <div className="space-y-2">
                                <input
                                  value={editingEventAction}
                                  onChange={(e) => setEditingEventAction(e.target.value)}
                                  className="w-full text-xs px-2.5 py-1.5 rounded border border-blue-400 bg-white"
                                />
                                <textarea
                                  value={editingEventDetails}
                                  onChange={(e) => setEditingEventDetails(e.target.value)}
                                  rows={2}
                                  className="w-full text-xs px-2.5 py-1.5 rounded border border-blue-400 bg-white"
                                />
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => handleSaveEventEdit(activeCase.id, ev.id)}
                                    className="px-2.5 py-1 bg-blue-600 text-white rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" /> Save
                                  </button>
                                  <button
                                    onClick={() => setEditingEventId(null)}
                                    className="px-2.5 py-1 bg-slate-200 text-slate-700 rounded text-[11px] font-semibold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-gray-800 flex items-center gap-1.5">
                                    <span>{ev.action}</span>
                                    {ev.is_internal && (
                                      <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded text-[9px] font-bold">
                                        Confidential
                                      </span>
                                    )}
                                    {ev.is_archived && (
                                      <span className="px-1.5 py-0.5 bg-slate-200 text-slate-700 rounded text-[9px] font-bold">
                                        Past Record
                                      </span>
                                    )}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <span className="text-[10px] text-gray-400 mr-1">{new Date(ev.timestamp).toLocaleDateString()}</span>
                                    {isPrivileged && (
                                      <>
                                        <button
                                          onClick={() => {
                                            setEditingEventId(ev.id);
                                            setEditingEventAction(ev.action);
                                            setEditingEventDetails(ev.details);
                                          }}
                                          className="p-1 text-slate-400 hover:text-blue-600 rounded cursor-pointer"
                                          title="Edit entry"
                                        >
                                          <Pencil className="w-3 h-3" />
                                        </button>
                                        <button
                                          onClick={() => handleToggleEventArchive(activeCase.id, ev)}
                                          className="p-1 text-slate-400 hover:text-amber-700 rounded cursor-pointer"
                                          title={ev.is_archived ? 'Restore to Active Timeline' : 'Move to Past Records'}
                                        >
                                          {ev.is_archived ? <RotateCcw className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                                        </button>
                                        <button
                                          onClick={() => handleDeleteEvent(activeCase.id, ev)}
                                          className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                          title="Delete (with Undo)"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <p className="text-gray-600">{ev.details}</p>
                                <span className="text-[10px] text-gray-400 block">Logged by {ev.actor}</span>
                              </>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {subTab === 'tasks' && (
                  <div className="space-y-4">
                    {isPrivileged && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!newTaskTitle.trim()) return;
                          await api.createTask({
                            case_id: activeCase.id,
                            title: newTaskTitle.trim(),
                            description: newTaskDetails.trim(),
                            status: 'todo'
                          });
                          setNewTaskTitle('');
                          setNewTaskDetails('');
                          await onRefreshCasesAndTasks();
                        }}
                        className="bg-gray-50 p-4 rounded-xl border border-gray-200 space-y-2.5"
                      >
                        <input
                          type="text"
                          value={newTaskTitle}
                          onChange={(e) => setNewTaskTitle(e.target.value)}
                          placeholder="Add a task (e.g. Send legal notice)..."
                          required
                          className="w-full text-xs p-2.5 rounded-lg border border-gray-300 bg-white"
                        />
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={newTaskDetails}
                            onChange={(e) => setNewTaskDetails(e.target.value)}
                            placeholder="Details / deadline notes..."
                            className="flex-1 text-xs p-2.5 rounded-lg border border-gray-300 bg-white"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer shrink-0"
                          >
                            Add Task
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="space-y-2.5">
                      {caseTasks.length === 0 ? (
                        <p className="text-xs text-gray-400">No tasks created for this matter yet.</p>
                      ) : (
                        caseTasks.map((t) => (
                          <div key={t.id} className="p-3 rounded-xl border border-gray-200 flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={t.status === 'completed'}
                                disabled={currentUser.role === 'customer' && t.created_by_id !== currentUser.id}
                                onChange={async () => {
                                  await api.updateTask(t.id, {
                                    status: t.status === 'completed' ? 'todo' : 'completed'
                                  });
                                  await onRefreshCasesAndTasks();
                                }}
                                className="w-4 h-4 text-blue-600 rounded cursor-pointer disabled:cursor-not-allowed shrink-0"
                              />
                              <div className="min-w-0">
                                <div className={`font-semibold truncate ${t.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-900'}`}>
                                  {t.title}
                                </div>
                                {t.description && <div className="text-[11px] text-gray-500 truncate">{t.description}</div>}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                t.status === 'completed' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                              }`}>
                                {t.status.replace('_', ' ')}
                              </span>
                              {(isPrivileged || t.created_by_id === currentUser.id) && (
                                <button
                                  onClick={async () => {
                                    await api.deleteTask(t.id);
                                    setUndoBanner({
                                      label: `Deleted task "${t.title}".`,
                                      onUndo: async () => {
                                        await api.restoreTask(t.id);
                                        await onRefreshCasesAndTasks();
                                      }
                                    });
                                    await onRefreshCasesAndTasks();
                                  }}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                  title="Delete task (with Undo)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {subTab === 'notes' && (
                  <div className="space-y-4">
                    {isPrivileged && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!newNoteContent.trim()) return;
                          await onAddCaseNote(activeCase.id, newNoteTitle.trim(), newNoteContent.trim(), newNoteInternal);
                          setNewNoteTitle('');
                          setNewNoteContent('');
                          setNewNoteInternal(false);
                        }}
                        className="bg-gray-50 p-4 rounded-xl border border-gray-200 space-y-2.5"
                      >
                        <input
                          type="text"
                          value={newNoteTitle}
                          onChange={(e) => setNewNoteTitle(e.target.value)}
                          placeholder="Note title..."
                          required
                          className="w-full text-xs p-2.5 rounded-lg border border-gray-300 bg-white"
                        />
                        <textarea
                          value={newNoteContent}
                          onChange={(e) => setNewNoteContent(e.target.value)}
                          placeholder="Enter legal analysis or consultation notes..."
                          rows={3}
                          required
                          className="w-full text-xs p-2.5 rounded-lg border border-gray-300 bg-white"
                        />
                        <label className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newNoteInternal}
                            onChange={(e) => setNewNoteInternal(e.target.checked)}
                          />
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Private / Confidential Note (Hidden from Client)</span>
                        </label>
                        <button
                          type="submit"
                          className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer"
                        >
                          Save Note
                        </button>
                      </form>
                    )}

                    <div className="space-y-3">
                      {visibleEvents
                        .filter((ev) => ev.event_type === 'note' || ev.event_type === 'internal_note' || ev.action.toLowerCase().includes('note'))
                        .map((ev) => (
                          <div key={ev.id} className="p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-1.5 text-xs">
                            <div className="flex flex-wrap justify-between items-center gap-2 text-[11px]">
                              <span className="font-bold text-gray-800 flex items-center gap-1.5">
                                {ev.action}
                                {ev.is_internal && <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded text-[9px] font-bold">Confidential</span>}
                              </span>
                              <div className="flex items-center gap-1">
                                <span className="text-gray-400 mr-1">{new Date(ev.timestamp).toLocaleDateString()}</span>
                                {isPrivileged && (
                                  <>
                                    <button
                                      onClick={() => handleToggleEventArchive(activeCase.id, ev)}
                                      className="p-1 text-slate-400 hover:text-amber-700 rounded cursor-pointer"
                                      title={ev.is_archived ? 'Restore Note' : 'Move to Past Records'}
                                    >
                                      {ev.is_archived ? <RotateCcw className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                                    </button>
                                    <button
                                      onClick={() => handleDeleteEvent(activeCase.id, ev)}
                                      className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                      title="Delete note (with Undo)"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                            <p className="text-gray-700 leading-relaxed">{ev.details}</p>
                            <div className="text-[10px] text-gray-400">Written by {ev.actor}</div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
