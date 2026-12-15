import React, { useState, useEffect } from 'react';
import {
  Briefcase, Plus, Sparkles, ShieldAlert, CheckSquare, Clock, FileText
} from 'lucide-react';
import { api } from '../services/api';
import type { LegalCase, User, LawyerProfile, TaskItem, Appointment } from '../services/api';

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
  onCreateCase: (data: { title: string; category: string; lawyer_id?: string; customer_id?: string }) => Promise<void>;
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
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [subTab, setSubTab] = useState<'timeline' | 'tasks' | 'notes'>('timeline');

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

  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [newCaseCategory, setNewCaseCategory] = useState('Civil & Commercial Litigation');
  const [newCasePeerId, setNewCasePeerId] = useState('');

  useEffect(() => {
    if (currentUser.role === 'customer' && connectedLawyers.length > 0 && !newCasePeerId) {
      setNewCasePeerId(connectedLawyers[0].user_id);
    } else if (currentUser.role === 'lawyer' && connectedClients.length > 0 && !newCasePeerId) {
      setNewCasePeerId(connectedClients[0].id);
    }
  }, [currentUser.role, connectedLawyers, connectedClients, newCasePeerId]);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDetails, setNewTaskDetails] = useState('');

  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [newNoteInternal, setNewNoteInternal] = useState(false);

  const [editingNextStep, setEditingNextStep] = useState('');
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiResponse, setAiResponse] = useState<{ provider: string; analysis: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const filteredCases = cases.filter((c) => {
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
    }
  }, [activeCase?.id, activeCase?.next_hearing_or_step]);

  const canOpenMatter =
    (currentUser.role === 'customer' && connectedLawyers.length > 0) ||
    currentUser.role === 'lawyer';

  return (
    <div className="p-6 lg:p-8 space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">My Cases</h2>
          <p className="text-sm text-slate-500 mt-1">
            Follow case updates, upcoming dates, to-do tasks, and shared notes.
          </p>
        </div>
      </div>

      {/* Open New Matter Bar */}
      {canOpenMatter ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newCaseTitle.trim()) return;
            await onCreateCase({
              title: newCaseTitle.trim(),
              category: newCaseCategory,
              lawyer_id: currentUser.role === 'customer' ? newCasePeerId : undefined,
              customer_id: currentUser.role === 'lawyer' && newCasePeerId ? newCasePeerId : undefined
            });
            setNewCaseTitle('');
          }}
          className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm flex flex-col md:flex-row gap-2.5 items-stretch md:items-center"
        >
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

          {currentUser.role === 'lawyer' && connectedClients.length > 0 && (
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

          <button
            type="submit"
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Start Case</span>
          </button>
        </form>
      ) : (
        <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl flex items-center justify-between gap-4 text-xs">
          <span className="text-amber-900 font-medium">
            Book an appointment with a lawyer first before starting a new case.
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
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-2">
          <Briefcase className="w-10 h-10 text-gray-300 mx-auto" />
          <h3 className="text-sm font-bold text-gray-800">No Cases Yet</h3>
          <p className="text-xs text-gray-500">Start a case above to track updates, dates, and notes.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left Column: Cases List */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 text-xs font-bold text-gray-700 uppercase tracking-wider">
              Cases ({filteredCases.length})
            </div>
            <div className="divide-y divide-gray-100">
              {filteredCases.map((c) => {
                const isSelected = c.id === activeCase?.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => { setSelectedCaseId(c.id); setAiResponse(null); }}
                    className={`p-4 cursor-pointer transition-colors relative ${
                      isSelected ? 'bg-blue-50/50' : 'hover:bg-gray-50'
                    }`}
                  >
                    {isSelected && <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-600" />}
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-bold text-gray-900">{c.title}</h4>
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-100 text-blue-800 uppercase shrink-0">
                        {c.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">{c.category}</p>
                    <div className="text-[11px] text-gray-600 mt-1.5">
                      {currentUser.role === 'customer' ? `Counsel: ${c.lawyer_name}` : `Client: ${c.customer_name}`}
                      {c.assigned_associate && <span> · {c.assigned_associate}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 2 Columns: Selected Case Details */}
          {activeCase && (
            <div className="lg:col-span-2 space-y-5">
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 lg:p-7 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-100">
                  <div>
                    <h3 className="text-xl font-bold text-slate-900 tracking-tight">{activeCase.title}</h3>
                    <p className="text-[13px] text-slate-500 mt-1">
                      Client: <span className="font-semibold text-slate-800">{activeCase.customer_name}</span> · Lawyer:{' '}
                      <span className="font-semibold text-slate-800">{activeCase.lawyer_name}</span>
                      {activeCase.firm_name && <span className="text-blue-600 font-semibold"> · {activeCase.firm_name}</span>}
                    </p>
                  </div>

                  {currentUser.role === 'lawyer' ? (
                    <div className="flex items-center gap-2">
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
                    </div>
                  ) : (
                    <span className="text-xs bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1 rounded-lg font-medium">
                      Next: {activeCase.next_hearing_or_step}
                    </span>
                  )}
                </div>

                {/* Lawyer Next Step Editor */}
                {currentUser.role === 'lawyer' && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api.updateCase(activeCase.id, { next_hearing_or_step: editingNextStep });
                      await onRefreshCasesAndTasks();
                    }}
                    className="flex gap-2 items-center bg-amber-50/70 border border-amber-200 p-2.5 rounded-xl"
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
                        className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer"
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
                  <div className="flex gap-2">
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
                <div className="flex border-b border-gray-200 gap-2 pt-1">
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
                        className={`px-3.5 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 cursor-pointer ${
                          active ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {subTab === 'timeline' && (
                  <div className="relative pl-6 space-y-4 border-l-2 border-gray-200 ml-2 pt-2">
                    {activeCase.events.map((ev) => (
                      <div key={ev.id} className="relative">
                        <div className="absolute -left-[31px] top-1 w-3 h-3 rounded-full bg-blue-600 border-2 border-white" />
                        <div className="bg-gray-50 p-3 rounded-xl border border-gray-100 text-xs">
                          <div className="flex justify-between">
                            <span className="font-bold text-gray-800">{ev.action}</span>
                            <span className="text-[10px] text-gray-400">{new Date(ev.timestamp).toLocaleDateString()}</span>
                          </div>
                          <p className="text-gray-600 mt-1">{ev.details}</p>
                          <span className="text-[10px] text-gray-400 block mt-1">Logged by {ev.actor}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {subTab === 'tasks' && (
                  <div className="space-y-4">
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
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newTaskDetails}
                          onChange={(e) => setNewTaskDetails(e.target.value)}
                          placeholder="Details / deadline notes..."
                          className="flex-1 text-xs p-2.5 rounded-lg border border-gray-300 bg-white"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer"
                        >
                          Add Task
                        </button>
                      </div>
                    </form>

                    <div className="space-y-2.5">
                      {caseTasks.length === 0 ? (
                        <p className="text-xs text-gray-400">No tasks created for this matter yet.</p>
                      ) : (
                        caseTasks.map((t) => (
                          <div key={t.id} className="p-3 rounded-xl border border-gray-200 flex items-center justify-between text-xs">
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={t.status === 'completed'}
                                onChange={async () => {
                                  await api.updateTask(t.id, {
                                    status: t.status === 'completed' ? 'todo' : 'completed'
                                  });
                                  await onRefreshCasesAndTasks();
                                }}
                                className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                              />
                              <div>
                                <div className={`font-semibold ${t.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-900'}`}>
                                  {t.title}
                                </div>
                                {t.description && <div className="text-[11px] text-gray-500">{t.description}</div>}
                              </div>
                            </div>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              t.status === 'completed' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                            }`}>
                              {t.status.replace('_', ' ')}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {subTab === 'notes' && (
                  <div className="space-y-4">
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
                      {currentUser.role === 'lawyer' && (
                        <label className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newNoteInternal}
                            onChange={(e) => setNewNoteInternal(e.target.checked)}
                          />
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Private Lawyer Note (Hidden from Client)</span>
                        </label>
                      )}
                      <button
                        type="submit"
                        className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer"
                      >
                        Save Note
                      </button>
                    </form>

                    <div className="space-y-3">
                      {activeCase.events
                        .filter((ev) => ev.event_type === 'note' || ev.event_type === 'internal_note' || ev.action.toLowerCase().includes('note'))
                        .map((ev) => (
                          <div key={ev.id} className="p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-1.5 text-xs">
                            <div className="flex justify-between items-center text-[11px]">
                              <span className="font-bold text-gray-800">{ev.action}</span>
                              <span className="text-gray-400">{new Date(ev.timestamp).toLocaleDateString()}</span>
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
