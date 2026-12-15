import React, { useEffect, useState } from 'react';
import { Check, X, ShieldCheck, Users, Building2, Activity } from 'lucide-react';
import { api } from '../services/api';
import type { VerificationItem } from '../services/api';

interface VerificationsWorkspaceProps {
  verifications: VerificationItem[];
  onDecision: (id: string, decision: 'approved' | 'rejected') => Promise<void>;
}

export const VerificationsWorkspace: React.FC<VerificationsWorkspaceProps> = ({
  verifications,
  onDecision
}) => {
  const [tab, setTab] = useState<'verifications' | 'users' | 'firms' | 'audit'>('verifications');
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [firms, setFirms] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const loadAdminData = async () => {
    const [ovRes, uRes, fRes, aRes] = await Promise.all([
      api.getAdminOverview(),
      api.getAdminUsers(),
      api.getAdminFirms(),
      api.getAdminAuditLogs()
    ]);
    if (ovRes.overview) setOverview(ovRes.overview);
    if (uRes.users) setUsers(uRes.users);
    if (fRes.firms) setFirms(fRes.firms);
    if (aRes.audit_logs) setAuditLogs(aRes.audit_logs);
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const handleToggleUserStatus = async (u: any) => {
    const nextStatus = u.status === 'suspended' ? 'active' : 'suspended';
    await api.updateAdminUser(u.id, { status: nextStatus });
    await loadAdminData();
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto w-full">
      <div className="pb-5 border-b border-slate-200/80 space-y-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Platform Admin Console</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Independent control over lawyer approvals, user accounts, law firms, and platform activity.
          </p>
        </div>

        {overview && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Total Users', value: overview.users, sub: `${overview.lawyers} lawyers · ${overview.clients} clients` },
              { label: 'Law Firms', value: overview.firms, sub: `${overview.pending_verifications} pending approvals` },
              { label: 'Cases', value: overview.active_cases, sub: `${overview.archived_cases} past records` },
              { label: 'Revenue', value: `₹${Math.round((overview.revenue_paise || 0) / 100).toLocaleString('en-IN')}`, sub: 'Succeeded payments' }
            ].map((s) => (
              <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 shadow-xs">
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{s.label}</div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">{s.value}</div>
                <div className="text-[11px] text-slate-500 mt-0.5 truncate">{s.sub}</div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
          {[
            { id: 'verifications', label: `Approvals (${verifications.length})`, icon: ShieldCheck },
            { id: 'users', label: `Users (${users.length})`, icon: Users },
            { id: 'firms', label: `Law Firms (${firms.length})`, icon: Building2 },
            { id: 'audit', label: `Activity (${auditLogs.length})`, icon: Activity }
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  tab === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'verifications' && (
        <div className="space-y-4">
          {verifications.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
              No verification requests found.
            </div>
          ) : (
            verifications.map((v) => {
              const isPending = v.status === 'under_review';
              return (
                <div
                  key={v.id}
                  className="bg-white p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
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

                    <div className="text-xs text-gray-600 space-y-0.5 break-words">
                      <p><strong>Bar Reg #:</strong> <span className="font-mono text-gray-800">{v.bar_registration}</span></p>
                      <p><strong>State Bar Council:</strong> {v.state_bar_council}</p>
                      <p><strong>Enrollment Document:</strong> {v.enrollment_certificate_key}</p>
                      <p className="text-[11px] text-gray-400">Submitted: {new Date(v.submitted_at).toLocaleDateString()}</p>
                    </div>
                  </div>

                  {isPending ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        onClick={async () => { await onDecision(v.id, 'rejected'); await loadAdminData(); }}
                        className="px-3.5 py-2 border border-red-200 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        onClick={async () => { await onDecision(v.id, 'approved'); await loadAdminData(); }}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shadow-sm cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve Lawyer</span>
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-gray-400 italic shrink-0">
                      Reviewed by {v.reviewed_by || 'usr_admin'}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[640px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Firm</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{u.name}</div>
                    <div className="text-[11px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 capitalize font-medium text-slate-700">
                    {u.role}{u.firm_role ? ` · ${u.firm_role}` : ''}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{u.firm_name || '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      u.status === 'active' ? 'bg-emerald-50 text-emerald-700' :
                      u.status === 'suspended' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'
                    }`}>
                      {u.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {u.role !== 'admin' && (
                      <button
                        onClick={() => handleToggleUserStatus(u)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer border ${
                          u.status === 'suspended'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                        }`}
                      >
                        {u.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'firms' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {firms.map((f) => (
            <div key={f.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{f.name}</h3>
                <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded font-mono text-[10px] font-bold shrink-0">
                  {f.code}
                </span>
              </div>
              <p className="text-slate-600"><strong>Managing Partner:</strong> {f.managing_partner_name}</p>
              <p className="text-slate-600"><strong>Reg #:</strong> {f.registration_no || '—'} · <strong>GSTIN:</strong> {f.gstin || '—'}</p>
              <p className="text-slate-500">{f.address || '—'}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs divide-y divide-slate-100">
          {auditLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No activity logs recorded yet. Actions on cases, files, tasks, and users will appear here.
            </div>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900">{log.actor_name}</span>{' '}
                  <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded font-mono text-[10px]">{log.action}</span>
                  {log.details && <p className="text-slate-600 mt-0.5 break-words">{log.details}</p>}
                </div>
                <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                  {new Date(log.timestamp).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
