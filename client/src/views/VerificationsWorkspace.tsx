import React from 'react';
import { Check, X } from 'lucide-react';
import type { VerificationItem } from '../services/api';

interface VerificationsWorkspaceProps {
  verifications: VerificationItem[];
  onDecision: (id: string, decision: 'approved' | 'rejected') => Promise<void>;
}

export const VerificationsWorkspace: React.FC<VerificationsWorkspaceProps> = ({
  verifications,
  onDecision
}) => {
  return (
    <div className="p-6 lg:p-8 space-y-8 max-w-7xl mx-auto">
      <div className="pb-5 border-b border-slate-200/80">
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Lawyer Approval Requests</h2>
        <p className="text-sm text-slate-500 mt-1">
          Check each lawyer&apos;s Bar Council registration before allowing them to meet clients.
        </p>
      </div>

      <div className="space-y-4">
        {verifications.map((v) => {
          const isPending = v.status === 'under_review';
          return (
            <div
              key={v.id}
              className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-base text-gray-900">{v.lawyer_name}</h3>
                  <span
                    className={`px-2.5 py-0.5 rounded text-[10px] font-bold ${
                      v.status === 'approved'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : v.status === 'under_review'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-red-50 text-red-700 border border-red-200'
                    }`}
                  >
                    {v.status.toUpperCase()}
                  </span>
                </div>

                <div className="text-xs text-gray-600 space-y-0.5">
                  <p>
                    <strong>Bar Reg #:</strong> <span className="font-mono text-gray-800">{v.bar_registration}</span>
                  </p>
                  <p>
                    <strong>State Bar Council:</strong> {v.state_bar_council}
                  </p>
                  <p>
                    <strong>Enrollment Document:</strong> {v.enrollment_certificate_key} (Encrypted)
                  </p>
                  <p className="text-[11px] text-gray-400">
                    Submitted: {new Date(v.submitted_at).toLocaleDateString()}
                  </p>
                </div>
              </div>

              {isPending ? (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onDecision(v.id, 'rejected')}
                    className="px-3.5 py-2 border border-red-200 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                  <button
                    onClick={() => onDecision(v.id, 'approved')}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shadow-sm transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve Lawyer</span>
                  </button>
                </div>
              ) : (
                <div className="text-xs text-gray-400 italic">
                  Reviewed by {v.reviewed_by || 'usr_admin'}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

