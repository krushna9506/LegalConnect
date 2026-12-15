import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles, Plus, Send, Scale, Building2, Lock, FileText,
  Trash2, CheckSquare, BookOpen, Calendar, Briefcase, X, Check
} from 'lucide-react';
import { api } from '../services/api';
import type {
  User, LegalCase, AiResearchSession, AiDetectedAction
} from '../services/api';

interface LegalResearchWorkspaceProps {
  currentUser: User;
  sessions: AiResearchSession[];
  cases: LegalCase[];
  globalSearchQuery: string;
  onRefreshResearch: () => Promise<void>;
  onRefreshCasesAndTasks: () => Promise<void>;
}

const QUICK_PROMPTS = [
  { label: 'BNS vs IPC Map', query: 'Provide key criminal section cross-references from legacy IPC 1860 to BNS 2023 and CrPC to BNSS 2023.' },
  { label: 'Anticipatory Bail (BNSS § 482)', query: 'Explain anticipatory bail requirements under BNSS Section 482 (formerly CrPC 438) and Sushila Aggarwal precedent.' },
  { label: 'Sec 138 Cheque Bounce', query: 'Outline mandatory statutory notice and filing timelines for cheque dishonour under Section 138 NI Act, 1881.' },
  { label: 'Tenancy Eviction (Sec 106 TPA)', query: 'Summarize legal requirements for tenancy termination notice under Section 106 Transfer of Property Act.' },
  { label: 'FIR & Arrest Safeguards', query: 'Explain Zero FIR registration under BNSS Section 173 and Arnesh Kumar arrest safeguards under BNSS Section 35.' }
];

const NOTICE_TYPES = [
  'Cheque Dishonour Notice (Sec 138 Negotiable Instruments Act)',
  'Tenancy Eviction / Rent Default Notice (Transfer of Property Act)',
  'Consumer Deficiency Notice (Consumer Protection Act, 2019)',
  'Recovery of Outstanding Dues / Demand Notice',
  'Employment Unpaid Salary / Wrongful Termination Notice'
];

function renderFormattedText(text: string) {
  return text.split('\n').map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-1.5" />;

    if (trimmed.startsWith('### ')) {
      return (
        <h4 key={i} className="text-sm font-bold text-slate-900 mt-2 mb-1">
          {trimmed.replace(/^###\s+/, '')}
        </h4>
      );
    }

    const renderInlineBold = (str: string) => {
      const parts = str.split(/(\*\*[^*]+\*\*)/g);
      return parts.map((p, idx) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <strong key={idx} className="font-semibold text-slate-900">
            {p.slice(2, -2)}
          </strong>
        ) : (
          <span key={idx}>{p}</span>
        )
      );
    };

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={i} className="flex items-start gap-2 pl-1 text-[13px] text-slate-700 leading-relaxed">
          <span className="text-blue-600 font-bold mt-0.5">•</span>
          <span>{renderInlineBold(trimmed.slice(2))}</span>
        </div>
      );
    }

    return (
      <p key={i} className="text-[13px] text-slate-700 leading-relaxed">
        {renderInlineBold(trimmed)}
      </p>
    );
  });
}

export const LegalResearchWorkspace: React.FC<LegalResearchWorkspaceProps> = ({
  currentUser,
  sessions,
  cases,
  globalSearchQuery,
  onRefreshResearch,
  onRefreshCasesAndTasks
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(sessions[0]?.id || null);
  const [scopeFilter, setScopeFilter] = useState<'all' | 'firm' | 'private'>('all');
  const [queryInput, setQueryInput] = useState('');
  const [preferredProvider, setPreferredProvider] = useState<'auto' | 'built-in' | 'gemini' | 'openai' | 'groq'>('auto');
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [sessionScope, setSessionScope] = useState<'private' | 'firm'>(
    currentUser.practice_type === 'firm' ? 'firm' : 'private'
  );
  const [sending, setSending] = useState(false);

  // Notice Drafter drawer/modal state (from LegalChatbot bottom_sheet_notice_drafter)
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);
  const [noticeType, setNoticeType] = useState(NOTICE_TYPES[0]);
  const [noticeSender, setNoticeSender] = useState('');
  const [noticeRecipient, setNoticeRecipient] = useState('');
  const [noticeFacts, setNoticeFacts] = useState('');

  // Feedback badges for saved notes / tasks
  const [savedTaskKeys, setSavedTaskKeys] = useState<Record<string, boolean>>({});
  const [savedNoteMsgIds, setSavedNoteMsgIds] = useState<Record<string, boolean>>({});
  const endRef = useRef<HTMLDivElement>(null);

  const filteredSessions = sessions.filter((s) => {
    if (scopeFilter === 'firm' && s.scope !== 'firm') return false;
    if (scopeFilter === 'private' && s.scope !== 'private') return false;
    if (!globalSearchQuery.trim()) return true;
    return s.title.toLowerCase().includes(globalSearchQuery.toLowerCase());
  });

  const activeSession = filteredSessions.find((s) => s.id === selectedSessionId) || filteredSessions[0] || null;

  useEffect(() => {
    if (activeSession) {
      setSelectedCaseId(activeSession.case_id || '');
      setSessionScope(activeSession.scope);
    }
  }, [activeSession?.id, activeSession?.case_id, activeSession?.scope]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages?.length]);

  const handleNewThread = async () => {
    const res = await api.createAiResearchSession({
      title: 'New Legal Research Thread',
      case_id: selectedCaseId || null,
      scope: currentUser.practice_type === 'firm' ? sessionScope : 'private'
    });
    if (res.session) {
      await onRefreshResearch();
      setSelectedSessionId(res.session.id);
    }
  };

  const ensureActiveSession = async (): Promise<string | null> => {
    if (activeSession) return activeSession.id;
    const res = await api.createAiResearchSession({
      title: 'New Legal Research Thread',
      case_id: selectedCaseId || null,
      scope: currentUser.practice_type === 'firm' ? sessionScope : 'private'
    });
    if (res.session) {
      await onRefreshResearch();
      setSelectedSessionId(res.session.id);
      return res.session.id;
    }
    return null;
  };

  const handleRunQuery = async (textOverride?: string) => {
    const q = (textOverride ?? queryInput).trim();
    if (!q || sending) return;
    setSending(true);
    const sid = await ensureActiveSession();
    if (!sid) {
      setSending(false);
      return;
    }
    if (!textOverride) setQueryInput('');
    const res = await api.queryAiResearchSession(sid, {
      query: q,
      preferred_provider: preferredProvider,
      case_id: selectedCaseId || null,
      scope: sessionScope
    });
    setSending(false);
    if (res.error) alert(res.error);
    await onRefreshResearch();
  };

  const handleDraftNoticeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    const sid = await ensureActiveSession();
    if (!sid) {
      setSending(false);
      return;
    }
    const res = await api.queryAiResearchSession(sid, {
      preferred_provider: preferredProvider,
      case_id: selectedCaseId || null,
      scope: sessionScope,
      notice_payload: {
        noticeType,
        senderName: noticeSender,
        recipientName: noticeRecipient,
        facts: noticeFacts
      }
    });
    setSending(false);
    setNoticeModalOpen(false);
    setNoticeFacts('');
    if (res.error) alert(res.error);
    await onRefreshResearch();
  };

  const handleAddActionTask = async (msgId: string, idx: number, action: AiDetectedAction) => {
    const key = `${msgId}_${idx}`;
    const res = await api.createTask({
      title: action.title,
      description: action.description,
      case_id: selectedCaseId || activeSession?.case_id || null,
      assigned_to_id: currentUser.id,
      due_date: action.dueDate,
      priority: action.priority === 'urgent' ? 'urgent' : action.priority === 'high' ? 'high' : 'medium'
    });
    if (res.error) {
      alert(res.error);
      return;
    }
    setSavedTaskKeys((prev) => ({ ...prev, [key]: true }));
    await onRefreshCasesAndTasks();
  };

  const handleSaveToCaseNote = async (msgId: string, content: string, citation?: string | null) => {
    const targetCaseId = selectedCaseId || activeSession?.case_id;
    if (!targetCaseId || !activeSession) {
      alert('Select an active Case Matter in the toolbar above to attach this research memo to its Counsel Notes.');
      return;
    }
    const res = await api.saveAiResearchNote(activeSession.id, {
      case_id: targetCaseId,
      title: citation || activeSession.title,
      content,
      is_internal: true
    });
    if (res.error) {
      alert(res.error);
      return;
    }
    setSavedNoteMsgIds((prev) => ({ ...prev, [msgId]: true }));
    await onRefreshCasesAndTasks();
  };

  return (
    <div className="mx-auto flex h-[calc(100dvh-9rem)] min-h-[20rem] w-full max-w-7xl flex-col gap-4 px-4 py-4 sm:gap-5 sm:px-6 sm:py-6 lg:h-[calc(100dvh-4rem)] lg:px-8 lg:py-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-[0.08em] font-bold text-blue-600">
              AI Legal Helper
            </span>
            <span className="text-[11px] font-medium text-slate-400">· Quick Law Lookup &amp; Notice Drafting</span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
            AI Legal Help &amp; Notice Writer
          </h2>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setNoticeModalOpen(true)}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600" />
            <span>Write a Legal Notice</span>
          </button>
          <button
            type="button"
            onClick={handleNewThread}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
        </div>
      </div>

      {/* Main 2-Panel Workbench */}
      <div className="flex-1 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row overflow-hidden min-h-0">
        {/* Left Rail: Research Sessions */}
        <div className="w-full md:w-80 border-r border-slate-200 bg-slate-50/60 flex flex-col shrink-0">
          <div className="p-3.5 border-b border-slate-200 bg-white space-y-2.5">
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center justify-between">
              <span>Saved Chats</span>
              <span className="text-slate-400 tabular-nums">{filteredSessions.length}</span>
            </div>

            {currentUser.practice_type === 'firm' && (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                {(['all', 'firm', 'private'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setScopeFilter(sc)}
                    className={`flex-1 py-1 rounded-md capitalize cursor-pointer ${
                      scopeFilter === sc
                        ? 'bg-blue-50 text-blue-700 font-bold'
                        : 'text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {sc === 'all' ? 'All' : sc === 'firm' ? 'Firm Shared' : 'Private'}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredSessions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 space-y-2">
                <BookOpen className="w-7 h-7 text-slate-300 mx-auto" />
                <p>No research threads yet. Ask a legal query or click New Thread.</p>
              </div>
            ) : (
              filteredSessions.map((sess) => {
                const isActive = sess.id === activeSession?.id;
                return (
                  <div
                    key={sess.id}
                    onClick={() => setSelectedSessionId(sess.id)}
                    className={`p-3.5 cursor-pointer transition-colors relative group ${
                      isActive ? 'bg-white' : 'hover:bg-slate-100/70'
                    }`}
                  >
                    {isActive && <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-600" />}
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-900 line-clamp-1">{sess.title}</h4>
                      {sess.lawyer_id === currentUser.id && (
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await api.deleteAiResearchSession(sess.id);
                            await onRefreshResearch();
                          }}
                          className="text-slate-300 hover:text-red-500 cursor-pointer shrink-0"
                          title="Delete Thread"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
                      {sess.scope === 'firm' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                          <Building2 className="w-2.5 h-2.5" /> Firm Shared
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          <Lock className="w-2.5 h-2.5" /> Private
                        </span>
                      )}
                      {sess.linked_case && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded max-w-[140px] truncate">
                          <Briefcase className="w-2.5 h-2.5 shrink-0" />
                          {sess.linked_case.title}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Panel: Chat Research Canvas */}
        <div className="flex-1 flex flex-col min-w-0 bg-white">
          {/* Context & Engine Toolbar */}
          <div className="p-3.5 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={selectedCaseId}
                  onChange={(e) => setSelectedCaseId(e.target.value)}
                  className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 max-w-[230px]"
                  title="Attach Case Matter for contextual research"
                >
                  <option value="">General Law Question (No Case Linked)</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      Case: {c.title}
                    </option>
                  ))}
                </select>
              </div>

              {currentUser.practice_type === 'firm' && (
                <select
                  value={sessionScope}
                  onChange={(e) => setSessionScope(e.target.value as 'private' | 'firm')}
                  className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700"
                >
                  <option value="firm">Share with {currentUser.firm_name}</option>
                  <option value="private">Private (Only Me)</option>
                </select>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-500">AI Mode:</span>
              <select
                value={preferredProvider}
                onChange={(e) => setPreferredProvider(e.target.value as any)}
                className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800"
              >
                <option value="auto">Automatic (Smart Choice)</option>
                <option value="built-in">Built-in Indian Law Guide (Fast)</option>
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI GPT-4o Mini</option>
                <option value="groq">Groq Llama 3.3 70B</option>
              </select>
            </div>
          </div>

          {/* Quick Prompt Bar */}
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center gap-2 overflow-x-auto bg-white">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">Common Topics:</span>
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                disabled={sending}
                onClick={() => handleRunQuery(qp.query)}
                className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200/80 whitespace-nowrap cursor-pointer transition-colors"
              >
                {qp.label}
              </button>
            ))}
          </div>

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/40">
            {!activeSession || activeSession.messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3 py-10">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/80 flex items-center justify-center text-blue-600">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-slate-900">Ask Any Indian Law Question</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Ask in plain words about new vs old criminal laws (BNS/IPC), bail rules, cheque bounce timelines, or link a case above for custom help and automatic task reminders.
                </p>
              </div>
            ) : (
              activeSession.messages.map((msg) => {
                const isUser = msg.sender_role === 'user';
                return (
                  <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl p-4 ${
                        isUser
                          ? 'bg-blue-600 text-white rounded-br-xs shadow-xs'
                          : 'bg-white border border-slate-200/80 text-slate-800 rounded-bl-xs shadow-xs space-y-3'
                      }`}
                    >
                      {!isUser && (
                        <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                            <Scale className="w-3.5 h-3.5 text-blue-600" />
                            <span>LegalBot Research AI</span>
                          </div>
                          {msg.provider && (
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              {msg.provider}
                            </span>
                          )}
                        </div>
                      )}

                      {!isUser && msg.statute_citation && (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200/80 px-2.5 py-1 rounded-lg">
                          <BookOpen className="w-3 h-3 shrink-0" />
                          <span>{msg.statute_citation}</span>
                        </div>
                      )}

                      {isUser ? (
                        <div className="text-[13px] whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                      ) : (
                        <div className="space-y-1">{renderFormattedText(msg.content)}</div>
                      )}

                      {/* Detected Statutory Deadlines -> 1-Click Task Creation */}
                      {!isUser && msg.detected_actions && msg.detected_actions.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 space-y-2">
                          <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-amber-600" />
                            <span>Suggested Deadline Tasks</span>
                          </div>
                          {msg.detected_actions.map((act, idx) => {
                            const done = savedTaskKeys[`${msg.id}_${idx}`];
                            return (
                              <div
                                key={idx}
                                className="flex items-center justify-between gap-3 bg-amber-50/70 border border-amber-200/80 rounded-xl p-2.5 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 truncate">{act.title}</div>
                                  <div className="text-[11px] text-slate-600 tabular-nums">
                                    Due: {act.dueDate} · Priority: {act.priority.toUpperCase()}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={done}
                                  onClick={() => handleAddActionTask(msg.id, idx, act)}
                                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer ${
                                    done
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                                  }`}
                                >
                                  {done ? <Check className="w-3 h-3" /> : <CheckSquare className="w-3 h-3" />}
                                  <span>{done ? 'Added to Tasks' : 'Add to Task Board'}</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Save to Case Counsel Notes Action */}
                      {!isUser && (selectedCaseId || activeSession?.case_id) && (
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            disabled={savedNoteMsgIds[msg.id]}
                            onClick={() => handleSaveToCaseNote(msg.id, msg.content, msg.statute_citation)}
                            className="text-[11px] font-semibold text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            <span>
                              {savedNoteMsgIds[msg.id] ? 'Saved to Case Counsel Notes ✓' : 'Save to Case Counsel Notes'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 px-1">
                      {msg.sender_name} · {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {/* Query Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRunQuery();
            }}
            className="p-4 border-t border-slate-200 bg-white flex items-center gap-2.5"
          >
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Ask anything in plain words (e.g. rules for anticipatory bail, or cheque bounce time limit)..."
              className="flex-1 text-xs px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={sending || !queryInput.trim()}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Researching...' : 'Ask LegalBot'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Indian Legal Notice Drafter Modal (Ported from Android LegalChatbot) */}
      {noticeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Indian Legal Notice Drafter</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Draft statutory legal notices citing exact Indian Acts, cure windows & limitation periods.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNoticeModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDraftNoticeSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notice Template</label>
                <select
                  value={noticeType}
                  onChange={(e) => setNoticeType(e.target.value)}
                  className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-white"
                >
                  {NOTICE_TYPES.map((nt) => (
                    <option key={nt} value={nt}>{nt}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Sender / Client</label>
                  <input
                    type="text"
                    required
                    value={noticeSender}
                    onChange={(e) => setNoticeSender(e.target.value)}
                    placeholder="e.g. Vikram Malhotra"
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Recipient / Opposite Party</label>
                  <input
                    type="text"
                    required
                    value={noticeRecipient}
                    onChange={(e) => setNoticeRecipient(e.target.value)}
                    placeholder="e.g. Nariman Estates Pvt Ltd"
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Core Facts, Cheque # / Rent Arrears / Dispute Details
                </label>
                <textarea
                  rows={4}
                  required
                  value={noticeFacts}
                  onChange={(e) => setNoticeFacts(e.target.value)}
                  placeholder="Enter exact dates, amounts, dishonour memo details, or contractual breach facts..."
                  className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setNoticeModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{sending ? 'Drafting...' : 'Generate Legal Notice'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
