import React, { useState } from 'react';
import { LawyerProfile, AvailabilitySlot, api, User } from '../services/api';
import { X, Clock, ShieldCheck, MapPin, Send, Building2 } from 'lucide-react';

interface BookingModalProps {
  lawyer: LawyerProfile;
  availableSlots?: AvailabilitySlot[];
  currentUser: User;
  onClose: () => void;
  onSuccess: () => void;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  lawyer,
  onClose,
  onSuccess
}) => {
  const [matterTitle, setMatterTitle] = useState('');
  const [matterSummary, setMatterSummary] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRequest, setSubmittedRequest] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const feeInRupees = Math.round(lawyer.fee_paise / 100);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matterSummary.trim()) {
      setErrorMsg('Please briefly describe your case or legal matter.');
      return;
    }
    setIsSubmitting(true);
    setErrorMsg('');
    try {
      const res = await api.bookAppointment({
        lawyer_id: lawyer.user_id,
        matter_title: matterTitle.trim() || 'Legal Consultancy Request',
        matter_summary: matterSummary.trim()
      });
      if (!res || res.error || !res.appointment) {
        setErrorMsg(res?.error || 'Unable to submit request. Please try again.');
        return;
      }
      setSubmittedRequest(res.appointment);
      setTimeout(() => {
        onSuccess();
      }, 2200);
    } catch (err) {
      console.error(err);
      setErrorMsg('Network error while sending consultancy request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-2 sm:items-center sm:p-4">
      <div className="max-h-[calc(100dvh-1rem)] w-full max-w-xl overflow-y-auto rounded-2xl border border-gray-100 bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)]">
        {/* Header */}
        <div className="relative bg-[#142D4E] p-5 text-white sm:p-6">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 text-gray-300 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-4 pr-8">
            <div className="w-14 h-14 rounded-full bg-[#1f3f6a] border-2 border-[#C6A66B] flex items-center justify-center text-lg font-bold text-white shadow-md shrink-0">
              {lawyer.name.replace('Adv. ', '').charAt(0)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg sm:text-xl font-bold truncate">{lawyer.name}</h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#16865A] text-white shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Verified</span>
                </span>
              </div>
              <p className="text-gray-300 text-xs mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>Bar Reg: {lawyer.bar_registration}</span>
                <span>·</span>
                <span>{lawyer.experience_years} yrs</span>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5">
                  <MapPin className="w-3 h-3" /> {lawyer.location}
                </span>
              </p>
              {lawyer.firm_name && (
                <p className="text-[11px] text-amber-200 mt-1 inline-flex items-center gap-1">
                  <Building2 className="w-3 h-3" /> {lawyer.firm_name}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Body */}
        {submittedRequest ? (
          <div className="p-6 sm:p-8 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <Clock className="w-9 h-9" />
            </div>
            <h4 className="text-xl sm:text-2xl font-bold text-[#142D4E]">Request Sent — Pending Approval</h4>
            <p className="text-sm text-gray-600 max-w-md mx-auto">
              Your consultancy request has been sent to <strong>{lawyer.name}</strong>. You will be notified as soon as the lawyer reviews and approves or declines your request.
            </p>
            <div className="bg-slate-50 p-4 rounded-xl text-left text-xs space-y-1.5 border border-slate-200 inline-block w-full max-w-sm">
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Status:</span>
                <span className="font-bold text-amber-800 uppercase">Pending Review</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Matter:</span>
                <span className="font-semibold text-gray-800 text-right">{submittedRequest.matter_title}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Standard Fee:</span>
                <span className="font-semibold text-gray-800">₹{feeInRupees.toLocaleString('en-IN')} (on approval)</span>
              </div>
            </div>
            <p className="text-xs text-slate-500 font-medium">
              Redirecting to your Consultancy Requests...
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmitRequest} className="p-5 sm:p-6 space-y-5">
            {/* Specializations & Bio */}
            <div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {lawyer.specializations.map((spec, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#F5F6F8] text-[#142D4E] border border-gray-200"
                  >
                    {spec}
                  </span>
                ))}
              </div>
              <p className="text-xs text-gray-600 leading-relaxed bg-gray-50 p-3 rounded-lg border border-gray-100">
                {lawyer.bio}
              </p>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
              <strong>How it works:</strong> Submit your case details below. The lawyer will review your matter and either <strong>approve</strong> or <strong>decline</strong> the request. Chat, calls, and invoice unlock only after lawyer approval.
            </div>

            {/* Matter Title */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide mb-1.5">
                1. Case / Matter Subject
              </label>
              <input
                type="text"
                value={matterTitle}
                onChange={(e) => setMatterTitle(e.target.value)}
                placeholder="e.g. Commercial Lease Dispute, Contract Review, Consumer Complaint..."
                required
                className="w-full text-xs sm:text-sm p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#142D4E]/15 focus:border-[#142D4E] focus:outline-none"
              />
            </div>

            {/* Matter Brief */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide mb-1.5">
                2. Describe Your Case &amp; Matter
              </label>
              <textarea
                value={matterSummary}
                onChange={(e) => setMatterSummary(e.target.value)}
                placeholder="Share key facts, timeline, opposite party (if any), and what legal help you need..."
                rows={4}
                required
                className="w-full text-xs sm:text-sm p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#142D4E]/15 focus:border-[#142D4E] focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-lg">
                {errorMsg}
              </div>
            )}

            {/* Fee summary & Submit CTA */}
            <div className="border-t border-gray-200 pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <span className="text-xs text-gray-500 block">Estimated Consultancy Fee</span>
                <span className="text-2xl font-bold text-[#142D4E]">₹{feeInRupees.toLocaleString('en-IN')}</span>
                <span className="text-[11px] text-gray-400 block">Billed only after lawyer approves</span>
              </div>

              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-[#C6A66B] hover:bg-[#b59556] disabled:opacity-60 text-[#142D4E] font-bold rounded-lg text-xs flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Sending...' : 'Send Consultancy Request'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
