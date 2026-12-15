import React, { useState } from 'react';
import { Calendar, CheckSquare, Plus, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import type { LegalCase, TaskItem, User } from '../services/api';

interface TasksWorkspaceProps {
  currentUser: User;
  cases: LegalCase[];
  tasks: TaskItem[];
  onRefreshTasks: () => Promise<void>;
}

const STATUS_COLUMNS: { id: TaskItem['status']; label: string; badgeClass: string }[] = [
  { id: 'todo', label: 'To Do', badgeClass: 'bg-gray-100 text-gray-700' },
  { id: 'in_progress', label: 'In Progress', badgeClass: 'bg-blue-100 text-blue-700' },
  { id: 'review', label: 'In Review', badgeClass: 'bg-amber-100 text-amber-800' },
  { id: 'completed', label: 'Completed', badgeClass: 'bg-emerald-100 text-emerald-700' }
];

export const TasksWorkspace: React.FC<TasksWorkspaceProps> = ({
  currentUser,
  cases,
  tasks,
  onRefreshTasks
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [caseId, setCaseId] = useState('');
  const [priority, setPriority] = useState<TaskItem['priority']>('medium');
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const visibleTasks = currentUser.practice_type === 'firm'
    ? tasks.filter((task) => task.created_by_id === currentUser.id || task.assigned_to_id === currentUser.id)
    : tasks;
  const caseNames = new Map(cases.map((legalCase) => [legalCase.id, legalCase.title]));

  const handleCreateTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;

    setError('');
    setSaving(true);
    try {
      const result = await api.createTask({
        title: title.trim(),
        description: description.trim(),
        case_id: caseId || null,
        assigned_to_id: currentUser.id,
        priority,
        due_date: dueDate || null,
        status: 'todo',
        is_client_visible: false
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setTitle('');
      setDescription('');
      setDueDate('');
      await onRefreshTasks();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Unable to create task.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateTask = async (task: TaskItem, status: TaskItem['status']) => {
    setError('');
    try {
      const result = await api.updateTask(task.id, { status });
      if (result.error) {
        setError(result.error);
        return;
      }
      await onRefreshTasks();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Unable to update task.');
    }
  };

  const handleDeleteTask = async (task: TaskItem) => {
    if (!window.confirm(`Delete "${task.title}"?`)) return;
    setError('');
    try {
      const result = await api.deleteTask(task.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      await onRefreshTasks();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Unable to delete task.');
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto w-full">
      <div className="flex items-center gap-3 pb-5 border-b border-slate-200/80">
        <CheckSquare className="w-6 h-6 text-blue-600" />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Task Board</h1>
          <p className="text-sm text-slate-500 mt-1">Track work across your matters and personal tasks.</p>
        </div>
      </div>

      <form
        onSubmit={handleCreateTask}
        className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-2.5"
      >
        <input
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Task title"
          aria-label="Task title"
          required
          className="sm:col-span-2 xl:col-span-2 text-xs px-3 py-2 rounded-lg border border-gray-300"
        />
        <select
          value={caseId}
          onChange={(event) => setCaseId(event.target.value)}
          aria-label="Related case"
          className="text-xs px-2.5 py-2 rounded-lg border border-gray-300 bg-white"
        >
          <option value="">Personal task</option>
          {cases.map((legalCase) => (
            <option key={legalCase.id} value={legalCase.id}>{legalCase.title}</option>
          ))}
        </select>
        <select
          value={priority}
          onChange={(event) => setPriority(event.target.value as TaskItem['priority'])}
          aria-label="Task priority"
          className="text-xs px-2.5 py-2 rounded-lg border border-gray-300 bg-white"
        >
          <option value="low">Low priority</option>
          <option value="medium">Medium priority</option>
          <option value="high">High priority</option>
          <option value="urgent">Urgent</option>
        </select>
        <input
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          aria-label="Task due date"
          className="text-xs px-2.5 py-2 rounded-lg border border-gray-300 bg-white"
        />
        <button
          type="submit"
          disabled={saving}
          className="px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{saving ? 'Adding...' : 'Add Task'}</span>
        </button>
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Task details (optional)"
          aria-label="Task details"
          rows={2}
          className="sm:col-span-2 xl:col-span-6 text-xs px-3 py-2 rounded-lg border border-gray-300 resize-y"
        />
      </form>

      {error && (
        <div role="alert" className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {STATUS_COLUMNS.map((column) => {
          const columnTasks = visibleTasks.filter((task) => task.status === column.id);
          return (
            <section
              key={column.id}
              aria-label={`${column.label} tasks`}
              className="bg-gray-50/80 rounded-xl border border-gray-200 p-3 space-y-3 min-h-[220px]"
            >
              <div className="flex items-center justify-between">
                <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${column.badgeClass}`}>
                  {column.label}
                </span>
                <span className="text-[11px] font-semibold text-gray-400">{columnTasks.length}</span>
              </div>
              <div className="space-y-2.5">
                {columnTasks.map((task) => (
                  <article key={task.id} className="bg-white p-3 rounded-lg border border-gray-200 shadow-2xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-gray-900 leading-snug">{task.title}</div>
                      <button
                        type="button"
                        onClick={() => handleDeleteTask(task)}
                        aria-label={`Delete ${task.title}`}
                        className="text-gray-300 hover:text-red-500 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {task.description && <p className="text-[11px] text-gray-500">{task.description}</p>}
                    {task.case_id && caseNames.has(task.case_id) && (
                      <div className="text-[11px] text-blue-700 truncate">{caseNames.get(task.case_id)}</div>
                    )}
                    <div className="flex items-center justify-between text-[10px]">
                      <span className={`px-1.5 py-0.5 rounded font-bold uppercase ${
                        task.priority === 'urgent' ? 'bg-red-50 text-red-700' :
                        task.priority === 'high' ? 'bg-amber-50 text-amber-700' :
                        'bg-gray-100 text-gray-600'
                      }`}>
                        {task.priority}
                      </span>
                      {task.due_date && (
                        <span className="text-gray-400 flex items-center gap-1">
                          <Calendar className="w-3 h-3" /> {task.due_date}
                        </span>
                      )}
                    </div>
                    {task.assigned_to_name && (
                      <div className="text-[11px] text-gray-500 truncate">
                        Assignee: <strong className="text-gray-700">{task.assigned_to_name}</strong>
                      </div>
                    )}
                    <select
                      value={task.status}
                      onChange={(event) => handleUpdateTask(task, event.target.value as TaskItem['status'])}
                      aria-label={`Move ${task.title}`}
                      className="w-full text-[11px] px-2 py-1 rounded border border-gray-200 bg-gray-50 font-medium text-gray-700 cursor-pointer"
                    >
                      {STATUS_COLUMNS.map((option) => (
                        <option key={option.id} value={option.id}>Move to: {option.label}</option>
                      ))}
                    </select>
                  </article>
                ))}
                {columnTasks.length === 0 && (
                  <div className="text-[11px] text-gray-400 text-center py-6 border border-dashed border-gray-200 rounded-lg">
                    No tasks
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
