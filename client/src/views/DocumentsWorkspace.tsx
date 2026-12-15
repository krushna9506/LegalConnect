import React, { useRef, useState } from 'react';
import { FileText, Upload, Download, Search, Building2 } from 'lucide-react';
import { api } from '../services/api';
import type { DocumentItem, LawyerProfile, User } from '../services/api';

interface DocumentsWorkspaceProps {
  currentUser: User;
  documents: DocumentItem[];
  lawyers: LawyerProfile[];
  globalSearchQuery?: string;
  onUploadFile: (file: File, shareWithLawyerId?: string) => Promise<void>;
}

export const DocumentsWorkspace: React.FC<DocumentsWorkspaceProps> = ({
  currentUser,
  documents,
  lawyers,
  globalSearchQuery = '',
  onUploadFile
}) => {
  const [search, setSearch] = useState('');
  const [shareTargetId, setShareTargetId] = useState<string>(lawyers[0]?.user_id || '');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveSearch = (search || globalSearchQuery).toLowerCase().trim();
  const filteredDocs = documents.filter((d) => {
    if (!effectiveSearch) return true;
    return d.title.toLowerCase().includes(effectiveSearch) || d.owner_name.toLowerCase().includes(effectiveSearch);
  });

  return (
    <div className="p-6 lg:p-8 space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Files &amp; Documents</h2>
          <p className="text-sm text-slate-500 mt-1">
            Upload, share, and download contracts, receipts, and case documents safely.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents..."
              className="text-xs pl-8 pr-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-blue-500 w-48"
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
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload File</span>
          </button>
        </div>
      </div>

      {filteredDocs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-2">
          <FileText className="w-10 h-10 text-gray-300 mx-auto" />
          <h3 className="text-sm font-bold text-gray-800">No Files Uploaded Yet</h3>
          <p className="text-xs text-gray-500">Upload a file above to save and share it safely.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredDocs.map((doc) => (
            <div key={doc.id} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 font-bold text-[10px] flex items-center justify-center shrink-0">
                  {doc.file_type || 'FILE'}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{doc.title}</div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">
                    {doc.size_formatted} · {doc.owner_name}
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {new Date(doc.uploaded_at).toLocaleDateString()}
                    </span>
                    {doc.firm_id && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                        <Building2 className="w-2.5 h-2.5" /> Team File
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <a
                href={api.getDownloadUrl(doc.id)}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-blue-600" />
                <span>Download</span>
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

