import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2, Users, Briefcase, FileText, Plus, Trash2,
  Copy, Check, Download, Calendar, ShieldAlert
} from 'lucide-react';
import { api } from '../services/api';
import type { User, LegalCase, DocumentItem, TaskItem } from '../services/api';

interface FirmWorkspaceProps {
  currentUser: User;
  cases: LegalCase[];
  documents: DocumentItem[];
  tasks: TaskItem[];
  onRefreshData: () => Promise<void>;
}

const STATUS_COLUMNS: { id: TaskItem['status']; label: string; badgeClass: string }[] = [
  { id: 'todo', label: 'To Do', badgeClass: 'bg-gray-100 text-gray-700' },
  { id: 'in_progress', label: 'In Progress', badgeClass: 'bg-blue-100 text-blue-700' },
  { id: 'review', label: 'Partner Review', badgeClass: 'bg-amber-100 text-amber-800' },
  { id: 'completed', label: 'Completed', badgeClass: 'bg-emerald-100 text-emerald-700' }
];

export const FirmWorkspace: React.FC<FirmWorkspaceProps> = ({
  currentUser,
  cases,
  documents,
  tasks,
  onRefreshData
}) => {
  const [firmData, setFirmData] = useState<any>(null);
  const [selectedCaseToAssign, setSelectedCaseToAssign] = useState<string>('');
  const [selectedAssociate, setSelectedAssociate] = useState<string>('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Project Management New Task Form
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCaseId, setNewTaskCaseId] = useState('');
  const [newTaskAssigneeId, setNewTaskAssigneeId] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskItem['priority']>('medium');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');

  // New Firm Matter Form
  const [newMatterTitle, setNewMatterTitle] = useState('');
  const [newMatterCategory, setNewMatterCategory] = useState('Corporate & Contracts');

  const loadFirmDetails = useCallback(async () => {
    try {
      const res = await api.getFirmMe();
      setFirmData(res);
      if (res.cases && res.cases.length > 0) {
        setSelectedCaseToAssign((prev) => prev || res.cases[0].id);
        setNewTaskCaseId((prev) => prev || res.cases[0].id);
      }
      if (res.members && res.members.length > 0) {
        setSelectedAssociate((prev) => prev || res.members[0].user_id);
        setNewTaskAssigneeId((prev) => prev || res.members[0].user_id);
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    loadFirmDetails();
  }, [currentUser.id, loadFirmDetails]);

  const handleAssignAssociate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCaseToAssign || !selectedAssociate) return;
    setIsAssigning(true);
    try {
      await api.assignAssociate(selectedCaseToAssign, selectedAssociate);
      await loadFirmDetails();
      await onRefreshData();
    } catch (err) {
      console.error(err);
    } finally {
      setIsAssigning(false);
    }
  };

  const handleCreateFirmTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await api.createTask({
      title: newTaskTitle.trim(),
      case_id: newTaskCaseId || null,
      assigned_to_id: newTaskAssigneeId || null,
      priority: newTaskPriority,
      due_date: newTaskDueDate || null,
      status: 'todo'
    });
    setNewTaskTitle('');
    setNewTaskDueDate('');
    await onRefreshData();
  };

  const handleCreateFirmMatter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMatterTitle.trim()) return;
    await api.createCase({
      title: newMatterTitle.trim(),
      category: newMatterCategory
    });
    setNewMatterTitle('');
    await loadFirmDetails();
    await onRefreshData();
  };

  const handleMoveTask = async (taskId: string, newStatus: TaskItem['status']) => {
    await api.updateTask(taskId, { status: newStatus });
    await onRefreshData();
  };

  const handleDeleteTask = async (taskId: string) => {
    await api.deleteTask(taskId);
    await onRefreshData();
  };

  if (!currentUser.firm_id || !firmData || !firmData.firm) {
    return (
      <div className="p-8 text-center bg-white rounded-2xl border border-gray-200 shadow-sm max-w-xl mx-auto my-12 space-y-3">
        <Building2 className="w-12 h-12 text-gray-400 mx-auto" />
        <h3 className="text-base font-bold text-gray-800">Solo Lawyer Account</h3>
        <p className="text-xs text-gray-500">
          You are signed in as a solo lawyer. Team project boards are available for law firm members.
        </p>
      </div>
    );
  }

  const { firm, members = [] } = firmData;
  const firmCases = cases.filter((c) => c.firm_id === firm.id);
  const firmDocs = documents.filter((d) => d.firm_id === firm.id);
  const firmTasks = tasks.filter((t) => t.firm_id === firm.id);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 max-w-7xl mx-auto w-full">
      {/* Firm Header Banner */}
      <div className="bg-[#111827] text-white p-6 lg:p-7 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] uppercase font-bold tracking-[0.08em] px-2 py-0.5 rounded bg-blue-600 text-white">
              Your Law Firm
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(firm.code);
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 2000);
              }}
              className="text-xs text-blue-300 hover:text-white font-mono bg-slate-800 px-2.5 py-0.5 rounded flex items-center gap-1.5 cursor-pointer"
              title="Copy Invite Code for New Associates"
            >
              <span>Invite Code: {firm.code}</span>
              {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-2">{firm.name}</h1>
          <p className="text-xs text-slate-300 mt-1">
            Registration: <span className="font-mono text-slate-200">{firm.registration_no}</span> · GSTIN:{' '}
            <span className="font-mono text-slate-200">{firm.gstin}</span>
          </p>
          <p className="text-[11px] text-slate-400 mt-1">{firm.address}</p>
        </div>

        <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700/80 text-xs text-right space-y-1 shrink-0">
          <div className="text-[11px] text-slate-400">Managing Partner</div>
          <div className="font-bold text-white text-sm">{firm.managing_partner_name}</div>
          <div className="text-[11px] text-blue-400 font-semibold">Your Role: {currentUser.firm_role}</div>
        </div>
      </div>

      {/* Firm KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs text-slate-500 font-medium block">Team Lawyers</span>
          <span className="text-3xl font-bold text-slate-900 mt-2.5 block tabular-nums tracking-tight">{members.length}</span>
          <span className="text-[11px] text-emerald-600 font-medium block mt-1.5">Partners &amp; Associates</span>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs text-slate-500 font-medium block">Firm Cases</span>
          <span className="text-3xl font-bold text-slate-900 mt-2.5 block tabular-nums tracking-tight">{firmCases.length}</span>
          <span className="text-[11px] text-blue-600 font-medium block mt-1.5">Shared team cases</span>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs text-slate-500 font-medium block">Open Tasks</span>
          <span className="text-3xl font-bold text-slate-900 mt-2.5 block tabular-nums tracking-tight">
            {firmTasks.filter((t) => t.status !== 'completed').length}
          </span>
          <span className="text-[11px] text-amber-600 font-medium block mt-1.5 tabular-nums">
            {firmTasks.filter((t) => t.status === 'completed').length} done
          </span>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs text-slate-500 font-medium block">Shared Files</span>
          <span className="text-3xl font-bold text-slate-900 mt-2.5 block tabular-nums tracking-tight">{firmDocs.length}</span>
          <span className="text-[11px] text-slate-400 block mt-1.5">Team file access</span>
        </div>
      </div>

      {/* LAW FIRM PROJECT MANAGEMENT KANBAN BOARD */}
      <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-gray-900">Team Task Board</h3>
            <p className="text-xs text-gray-500">
              Live to-do tasks shared across all lawyers at {firm.name}.
            </p>
          </div>
        </div>

        {/* Add Task Bar */}
        <form onSubmit={handleCreateFirmTask} className="grid grid-cols-1 gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3.5 sm:grid-cols-2 xl:grid-cols-6">
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="New firm task (e.g. File Written Statement)..."
            required
            className="text-xs px-3 py-2 rounded-lg border border-gray-300 bg-white sm:col-span-2 xl:col-span-2"
          />
          <select
            value={newTaskCaseId}
            onChange={(e) => setNewTaskCaseId(e.target.value)}
            className="text-xs px-2.5 py-2 rounded-lg border border-gray-300 bg-white"
          >
            <option value="">General Firm Task</option>
            {firmCases.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
          <select
            value={newTaskAssigneeId}
            onChange={(e) => setNewTaskAssigneeId(e.target.value)}
            className="text-xs px-2.5 py-2 rounded-lg border border-gray-300 bg-white"
          >
            <option value="">Unassigned</option>
            {members.map((m: any) => (
              <option key={m.user_id} value={m.user_id}>{m.name}</option>
            ))}
          </select>
          <select
            value={newTaskPriority}
            onChange={(e) => setNewTaskPriority(e.target.value as any)}
            className="text-xs px-2.5 py-2 rounded-lg border border-gray-300 bg-white"
          >
            <option value="low">Low Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="high">High Priority</option>
            <option value="urgent">Urgent</option>
          </select>
          <button
            type="submit"
            className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Task</span>
          </button>
        </form>

        {/* 4-Column Kanban Pipeline */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {STATUS_COLUMNS.map((col) => {
            const colTasks = firmTasks.filter((t) => t.status === col.id);
            return (
              <div key={col.id} className="bg-gray-50/80 rounded-xl border border-gray-200 p-3 space-y-3 min-h-[240px]">
                <div className="flex items-center justify-between">
                  <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${col.badgeClass}`}>
                    {col.label}
                  </span>
                  <span className="text-[11px] font-semibold text-gray-400">{colTasks.length}</span>
                </div>

                <div className="space-y-2.5">
                  {colTasks.map((t) => (
                    <div key={t.id} className="bg-white p-3 rounded-lg border border-gray-200 shadow-2xs space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-bold text-gray-900 leading-snug">{t.title}</div>
                        <button
                          onClick={() => handleDeleteTask(t.id)}
                          className="text-gray-300 hover:text-red-500 cursor-pointer shrink-0"
                          title="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[10px]">
                        <span className={`px-1.5 py-0.5 rounded font-bold uppercase ${
                          t.priority === 'urgent' ? 'bg-red-50 text-red-700' :
                          t.priority === 'high' ? 'bg-amber-50 text-amber-700' :
                          'bg-gray-100 text-gray-600'
                        }`}>
                          {t.priority}
                        </span>
                        {t.due_date && (
                          <span className="text-gray-400 flex items-center gap-1">
                            <Calendar className="w-3 h-3" /> {t.due_date}
                          </span>
                        )}
                      </div>

                      {t.assigned_to_name && (
                        <div className="text-[11px] text-gray-500 truncate">
                          Assignee: <strong className="text-gray-700">{t.assigned_to_name}</strong>
                        </div>
                      )}

                      <select
                        value={t.status}
                        onChange={(e) => handleMoveTask(t.id, e.target.value as TaskItem['status'])}
                        className="w-full text-[11px] px-2 py-1 rounded border border-gray-200 bg-gray-50 font-medium text-gray-700 cursor-pointer"
                      >
                        {STATUS_COLUMNS.map((opt) => (
                          <option key={opt.id} value={opt.id}>Move to: {opt.label}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                  {colTasks.length === 0 && (
                    <div className="text-[11px] text-gray-400 text-center py-6 border border-dashed border-gray-200 rounded-lg">
                      No tasks
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Associates Roster, Case Assignment & Shared Vault */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Firm Associates List + Shared Vault */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-gray-100">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                <span>Your Firm Team</span>
              </h3>
              <span className="text-xs text-gray-400">{members.length} Team Members</span>
            </div>

            <div className="space-y-3">
              {members.map((member: any) => (
                <div
                  key={member.user_id}
                  className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 font-bold text-sm flex items-center justify-center">
                      {member.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-bold text-xs sm:text-sm text-gray-900 flex items-center gap-2">
                        <span>{member.name}</span>
                        <span className="px-2 py-0.5 text-[10px] rounded-full font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                          {member.role_in_firm}
                        </span>
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">
                        {member.specialization} · {member.email}
                      </div>
                    </div>
                  </div>
                  <div className="text-right text-xs">
                    <span className="text-gray-400 block text-[11px]">Experience</span>
                    <span className="font-bold text-gray-800">{member.experience_years}+ Years</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2 pb-2 border-b border-gray-100">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Shared Team Files ({firmDocs.length})</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {firmDocs.map((doc) => (
                <div key={doc.id} className="p-3 rounded-xl border border-gray-200 flex items-center justify-between text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-gray-900 truncate">{doc.title}</div>
                    <div className="text-[11px] text-gray-400">{doc.size_formatted} · {doc.owner_name}</div>
                  </div>
                  <a
                    href={api.getDownloadUrl(doc.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:underline font-semibold flex items-center gap-1 shrink-0 ml-2"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 1 Col: Open Matter & Assign Associate */}
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2 pb-2 border-b border-gray-100">
              <Briefcase className="w-4 h-4 text-blue-600" />
              <span>Assign Case to a Team Member</span>
            </h3>

            <form onSubmit={handleAssignAssociate} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-700 font-semibold mb-1">Choose Case</label>
                <select
                  value={selectedCaseToAssign}
                  onChange={(e) => setSelectedCaseToAssign(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-gray-300 bg-white"
                >
                  {firmCases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.customer_name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-gray-700 font-semibold mb-1">Assign to Lawyer</label>
                <select
                  value={selectedAssociate}
                  onChange={(e) => setSelectedAssociate(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-gray-300 bg-white"
                >
                  {members.map((m: any) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.name} ({m.role_in_firm})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={isAssigning || firmCases.length === 0}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {isAssigning ? 'Assigning...' : 'Assign Case to Lawyer'}
              </button>
            </form>

            {/* Private Case Lock for Managing Partner */}
            {(currentUser.firm_role === 'Managing Partner' || currentUser.role === 'admin') && firmCases.length > 0 && (
              <div className="pt-3 border-t border-gray-100 space-y-2">
                <div className="text-[11px] font-bold text-gray-800 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                  <span>Private Case Lock (Hide from Team)</span>
                </div>
                {firmCases.map((c) => (
                  <div key={c.id} className="flex items-center justify-between text-[11px] bg-gray-50 p-2 rounded-lg border border-gray-200">
                    <span className="truncate font-medium text-gray-700 max-w-[160px]">{c.title}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateCase(c.id, {
                          is_walled: !c.is_walled,
                          walled_allowed_ids: c.assigned_associate_id ? [c.assigned_associate_id] : []
                        });
                        await onRefreshData();
                      }}
                      className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                        c.is_walled
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : 'bg-white text-gray-600 border border-gray-300 hover:bg-gray-100'
                      }`}
                    >
                      {c.is_walled ? 'Locked' : 'Lock Case'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-gray-900 pb-2 border-b border-gray-100">
              + Start New Firm Case
            </h3>
            <form onSubmit={handleCreateFirmMatter} className="space-y-3 text-xs">
              <input
                type="text"
                value={newMatterTitle}
                onChange={(e) => setNewMatterTitle(e.target.value)}
                placeholder="Case Name (e.g. Property Agreement Review)"
                required
                className="w-full p-2.5 rounded-lg border border-gray-300 bg-white"
              />
              <select
                value={newMatterCategory}
                onChange={(e) => setNewMatterCategory(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-gray-300 bg-white"
              >
                <option value="Corporate & Contracts">Corporate & Contracts</option>
                <option value="Property & Real Estate Law">Property & Real Estate Law</option>
                <option value="Civil & Commercial Litigation">Civil & Commercial Litigation</option>
                <option value="Intellectual Property">Intellectual Property</option>
              </select>
              <button
                type="submit"
                className="w-full py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Create Firm Case
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Law Firm Admin Control Center (Managing Partner & Platform Admin) */}
      {(currentUser.firm_role === 'Managing Partner' || currentUser.role === 'admin') && (
        <div className="space-y-6 pt-2">
          {/* Firm Lawyers Control */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Firm Admin: Lawyer Control ({members.length})</h3>
                <p className="text-xs text-slate-500">Update roles, suspend/reactivate, or remove lawyers from your firm.</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[600px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Lawyer</th>
                    <th className="px-4 py-3">Firm Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m: any) => (
                    <tr key={m.user_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{m.name}</div>
                        <div className="text-[11px] text-slate-500">{m.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={m.role_in_firm}
                          onChange={async (e) => {
                            await api.updateFirmMember(m.user_id, { firm_role: e.target.value });
                            await loadFirmDetails();
                            await onRefreshData();
                          }}
                          className="text-xs px-2 py-1 border border-slate-300 rounded bg-white"
                        >
                          <option value="Managing Partner">Managing Partner</option>
                          <option value="Senior Associate">Senior Associate</option>
                          <option value="Associate">Associate</option>
                          <option value="Junior Associate">Junior Associate</option>
                          <option value="Paralegal">Paralegal</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          m.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                        }`}>
                          {m.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {m.user_id !== currentUser.id && (
                          <>
                            <button
                              onClick={async () => {
                                await api.updateFirmMember(m.user_id, {
                                  status: m.status === 'suspended' ? 'active' : 'suspended'
                                });
                                await loadFirmDetails();
                              }}
                              className="px-2.5 py-1 rounded text-[11px] font-semibold border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                            >
                              {m.status === 'suspended' ? 'Activate' : 'Suspend'}
                            </button>
                            <button
                              onClick={async () => {
                                await api.removeFirmMember(m.user_id);
                                await loadFirmDetails();
                                await onRefreshData();
                              }}
                              className="px-2.5 py-1 rounded text-[11px] font-semibold border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Unified Firm Clients & Activity Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">
                  All Firm Clients ({firmData?.clients?.length || 0})
                </h3>
                <p className="text-xs text-slate-500">Includes registered clients and walk-in clients added by associates.</p>
              </div>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {(firmData?.clients || []).length === 0 ? (
                  <p className="p-6 text-xs text-slate-400 text-center">No firm clients recorded yet.</p>
                ) : (
                  (firmData?.clients || []).map((cl: any) => (
                    <div key={cl.id} className="p-3.5 sm:p-4 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                          <span>{cl.name}</span>
                          {cl.is_external && (
                            <span className="px-1.5 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded text-[9px] font-bold">
                              Walk-in
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {[cl.phone, cl.email].filter(Boolean).join(' · ') || 'No contact info'}
                        </div>
                        {cl.assigned_lawyers?.length > 0 && (
                          <div className="text-[10px] text-blue-700 mt-0.5">
                            Team: {cl.assigned_lawyers.join(', ')}
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0 text-[11px] text-slate-600">
                        <div><strong>{cl.active_cases}</strong> active</div>
                        <div className="text-slate-400">{cl.closed_cases} past</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">
                  Team Activity &amp; Oversight Log ({firmData?.audit_logs?.length || 0})
                </h3>
                <p className="text-xs text-slate-500">Live record of lawyer and case actions across your firm.</p>
              </div>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {(firmData?.audit_logs || []).length === 0 ? (
                  <p className="p-6 text-xs text-slate-400 text-center">No activity logged for this firm yet.</p>
                ) : (
                  (firmData?.audit_logs || []).map((log: any) => (
                    <div key={log.id} className="p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {log.actor_name}{' '}
                          <span className="font-mono text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded">
                            {log.action}
                          </span>
                        </span>
                        <span className="text-[10px] text-slate-400 tabular-nums">
                          {new Date(log.timestamp).toLocaleString()}
                        </span>
                      </div>
                      {log.details && <p className="text-[11px] text-slate-600 mt-0.5">{log.details}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
