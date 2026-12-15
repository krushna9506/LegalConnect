import React from 'react';
import { Download, CreditCard } from 'lucide-react';
import { api } from '../services/api';

interface InvoicesWorkspaceProps {
  payments: any[];
}

export const InvoicesWorkspace: React.FC<InvoicesWorkspaceProps> = ({ payments }) => {
  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 max-w-7xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Payments &amp; Receipts</h2>
          <p className="text-sm text-slate-500 mt-1">
            View all your payments and download tax receipts anytime.
          </p>
        </div>
      </div>

      {payments.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-2">
          <CreditCard className="w-10 h-10 text-gray-300 mx-auto" />
          <h3 className="text-sm font-bold text-gray-800">No Payments Yet</h3>
          <p className="text-xs text-gray-500">Receipts are created automatically when you book a call or file a complaint.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
              <tr>
                <th className="p-4 font-semibold">Receipt #</th>
                <th className="p-4 font-semibold">Transaction ID</th>
                <th className="p-4 font-semibold">Paid To</th>
                <th className="p-4 font-semibold">Amount</th>
                <th className="p-4 font-semibold">Date</th>
                <th className="p-4 font-semibold">Status</th>
                <th className="p-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {payments.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50/60">
                  <td className="p-4 font-bold text-slate-900 tabular-nums">{p.invoice_number}</td>
                  <td className="p-4 font-mono text-slate-500 text-[11px]">{p.provider_reference}</td>
                  <td className="p-4 text-slate-600">{p.firm_name || 'Solo Lawyer'}</td>
                  <td className="p-4 font-bold text-slate-900 tabular-nums">
                    ₹{Math.round(p.amount_paise / 100).toLocaleString()}
                  </td>
                  <td className="p-4 text-slate-500 tabular-nums">{new Date(p.created_at).toLocaleDateString()}</td>
                  <td className="p-4">
                    <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      PAID
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    <a
                      href={api.getInvoiceDownloadUrl(p.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
};
