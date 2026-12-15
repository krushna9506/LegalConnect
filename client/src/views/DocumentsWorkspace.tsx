import React, { useRef, useState } from 'react';
import { FileText, Upload, Download, Search, Building2, Archive, RotateCcw, Trash2, Pencil, Check, X } from 'lucide-react';
import { api } from '../services/api';
import type { DocumentItem, LawyerProfile, User } from '../services/api';

interface DocumentsWorkspaceProps {
  currentUser: User;
  documents: DocumentItem[];
  lawyers: LawyerProfile[];
  globalSearchQuery?: string;
  onUploadFile: (file: File, shareWithLawyerId?: string) => Promise<void>;
  onRefreshDocuments?: () => Promise<void>;
}

export const DocumentsWorkspace: React.FC<DocumentsWorkspaceProps> = ({
  currentUser,
  documents,
  lawyers,
  globalSearchQuery = '',
  onUploadFile,
  onRefreshDocuments
}) => {
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'active' | 'archived'>('active');
  const [shareTargetId, setShareTargetId] = useState<string>(lawyers[0]?.user_id || '');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [undoDoc, setUndoDoc] = useState<{ id: string; title: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveSearch = (search || globalSearchQuery).toLowerCase().trim();
  const activeCount = documents.filter((d) => !d.is_archived).length;
  const archivedCount = documents.filter((d) => Boolean(d.is_archived)).length;

  const filteredDocs = documents.filter((d) => {
    const matchesMode = viewMode === 'archived' ? Boolean(d.is_archived) : !d.is_archived;
    if (!matchesMode) return false;
    if (!effectiveSearch) return true;
    return d.title.toLowerCase().includes(effectiveSearch) || d.owner_name.toLowerCase().includes(effectiveSearch);
  });

  const refresh = async () => {
    await onRefreshDocuments?.();
  };

  const handleToggleArchive = async (doc: DocumentItem) => {
    setBusyId(doc.id);
    try {
      await api.updateDocument(doc.id, { is_archived: !doc.is_archived });
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveTitle = async (docId: string) => {
    if (!editingTitle.trim()) return;
    setBusyId(docId);
    try {
      await api.updateDocument(docId, { title: editingTitle.trim() });
      setEditingId(null);
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (doc: DocumentItem) => {
    setBusyId(doc.id);
    try {
      const res = await api.deleteDocument(doc.id);
      if (!res.error) {
        setUndoDoc({ id: doc.id, title: doc.title });
        await refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleUndo = async () => {
    if (!undoDoc) return;
    await api.restoreDocument(undoDoc.id);
    setUndoDoc(null);
    await refresh();
  };

  const canManage = (doc: DocumentItem) =>
    currentUser.role === 'admin' || currentUser.role === 'lawyer' || doc.owner_id === currentUser.id;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto w-full">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Files &amp; Documents</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Upload, edit, move to Past Records, delete with Undo, and download files safely.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents..."
              className="text-xs pl-8 pr-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-blue-500 w-full sm:w-48"
            />
          </div>

          {currentUser.role === 'customer' && lawyers.length > 0 && (
            <select
              value={shareTargetId}
              onChange={(e) => setShareTargetId(e.target.value)}
              className="text-xs px-2.5 py-2 bg-white border border-gray-200 rounded-lg"
              title="Share uploaded document with counsel"
            >
              {lawyers.map((l) => (
                <option key={l.user_id} value={l.user_id}>Share with: {l.name}</option>
              ))}
            </select>
          )}

          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                await onUploadFile(file, currentUser.role === 'customer' ? shareTargetId : undefined);
                e.target.value = '';
              }
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload File</span>
          </button>
        </div>
      </div>

      {/* Undo banner */}
      {undoDoc && (
        <div className="bg-slate-900 text-white px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm">
          <span>Removed &ldquo;{undoDoc.title}&rdquo;.</span>
          <div className="flex items-center gap-2">
            <button
              onClick={handleUndo}
              className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold rounded-md flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Undo
            </button>
            <button onClick={() => setUndoDoc(null)} className="text-slate-400 hover:text-white cursor-pointer" aria-label="Dismiss">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Active vs Past Records toggle */}
      <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl w-fit">
        <button
          onClick={() => setViewMode('active')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            viewMode === 'active' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Active Files ({activeCount})
        </button>
        <button
          onClick={() => setViewMode('archived')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
            viewMode === 'archived' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Archive className="w-3.5 h-3.5" />
          Past Records ({archivedCount})
        </button>
      </div>

      {filteredDocs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 sm:p-12 text-center space-y-2">
          <FileText className="w-10 h-10 text-gray-300 mx-auto" />
          <h3 className="text-sm font-bold text-gray-800">
            {viewMode === 'archived' ? 'No Past Records Yet' : 'No Active Files Uploaded'}
          </h3>
          <p className="text-xs text-gray-500">
            {viewMode === 'archived'
              ? 'Files you close/archive move here so you can still edit or restore them anytime.'
              : 'Upload a file above to save and share it safely.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {filteredDocs.map((doc) => (
            <div key={doc.id} className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className={`w-10 h-10 rounded-xl font-bold text-[10px] flex items-center justify-center shrink-0 ${
                  doc.is_archived ? 'bg-slate-100 text-slate-600' : 'bg-red-50 text-red-600'
                }`}>
                  {doc.file_type || 'FILE'}
                </div>
                <div className="min-w-0 flex-1">
                  {editingId === doc.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        className="text-xs px-2 py-1 border border-blue-400 rounded flex-1 min-w-0 focus:outline-none"
                        autoFocus
                      />
                      <button
                        onClick={() => handleSaveTitle(doc.id)}
                        className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                        title="Save title"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="p-1 text-slate-400 hover:bg-slate-100 rounded cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="text-sm font-semibold text-slate-900 truncate" title={doc.title}>{doc.title}</div>
                  )}
                  <div className="text-xs text-slate-500 truncate mt-0.5">
                    {doc.size_formatted} · {doc.owner_name}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {new Date(doc.uploaded_at).toLocaleDateString()}
                    </span>
                    {doc.firm_id && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                        <Building2 className="w-2.5 h-2.5" /> Team File
                      </span>
                    )}
                    {doc.is_archived && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded">
                        Past Record
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <a
                  href={api.getDownloadUrl(doc.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600" />
                  <span>Download</span>
                </a>

                {canManage(doc) && (
                  <div className="flex items-center gap-1">
                    <button
                      disabled={busyId === doc.id}
                      onClick={() => { setEditingId(doc.id); setEditingTitle(doc.title); }}
                      className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                      title="Rename file"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      disabled={busyId === doc.id}
                      onClick={() => handleToggleArchive(doc)}
                      className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                      title={doc.is_archived ? 'Restore to Active' : 'Move to Past Records'}
                    >
                      {doc.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      disabled={busyId === doc.id}
                      onClick={() => handleDelete(doc)}
                      className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      title="Delete file (with Undo)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
