import React, { useState, useEffect } from 'react';
import { LawyerProfile, AvailabilitySlot, api, User } from '../services/api';
import { X, CheckCircle, ShieldCheck, Calendar, Clock, Video, CreditCard, Award, MapPin } from 'lucide-react';

interface BookingModalProps {
  lawyer: LawyerProfile;
  availableSlots?: AvailabilitySlot[];
  currentUser: User;
  onClose: () => void;
  onSuccess: () => void;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  lawyer,
  availableSlots = [],
  currentUser,
  onClose,
  onSuccess
}) => {
  const [slots, setSlots] = useState<AvailabilitySlot[]>(availableSlots);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(
    availableSlots.length > 0 ? availableSlots[0] : null
  );
  const [consultationType, setConsultationType] = useState('Video');
  const [matterSummary, setMatterSummary] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bookingConfirmed, setBookingConfirmed] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function loadRealSlots() {
      try {
        const targetId = lawyer.id || lawyer.user_id;
        const res = await api.getLawyerById(targetId);
        if (res && res.available_slots && res.available_slots.length > 0) {
          setSlots(res.available_slots);
          setSelectedSlot(res.available_slots[0]);
        }
      } catch (e) {
        console.error('Error fetching slots:', e);
      }
    }
    loadRealSlots();
  }, [lawyer.id, lawyer.user_id]);

  const feeInRupees = Math.round(lawyer.fee_paise / 100);

  const handleBooking = async () => {
    setIsSubmitting(true);
    setErrorMsg('');
    try {
      const payload = {
        lawyer_id: lawyer.user_id,
        slot_id: selectedSlot?.id || null,
        date: selectedSlot?.date || new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        time: selectedSlot ? `${selectedSlot.start_time} - ${selectedSlot.end_time}` : '10:00 AM',
        consultation_type: consultationType,
        matter_summary: matterSummary || 'General preliminary legal advice'
      };

      const res = await api.bookAppointment(payload);
      if (!res || res.error || !res.appointment) {
        setErrorMsg(res?.error || 'Unable to confirm booking. Please try again.');
        return;
      }
      setBookingConfirmed(res);
      setTimeout(() => {
        onSuccess();
      }, 2500);
    } catch (err) {
      console.error(err);
      setErrorMsg('Network error while booking consultation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-2 sm:items-center sm:p-4">
      <div className="max-h-[calc(100dvh-1rem)] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gray-100 bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)]">
        {/* Header */}
        <div className="relative bg-[#142D4E] p-4 text-white sm:p-6">
          <button
            onClick={onClose}
            className="absolute top-5 right-5 text-gray-300 hover:text-white p-1 rounded-full hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-center space-x-4">
            <div className="w-16 h-16 rounded-full bg-[#1f3f6a] border-2 border-[#C6A66B] flex items-center justify-center text-xl font-bold text-white shadow-md">
              {lawyer.name.replace('Adv. ', '').charAt(0)}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-xl font-bold">{lawyer.name}</h3>
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-[#16865A] text-white">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Verified</span>
                </span>
              </div>
              <p className="text-gray-300 text-xs mt-0.5 flex items-center space-x-3">
                <span>Bar Reg: {lawyer.bar_registration}</span>
                <span>•</span>
                <span>{lawyer.experience_years} Years Practice</span>
                <span>•</span>
                <span className="flex items-center"><MapPin className="w-3 h-3 mr-0.5" /> {lawyer.location}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        {bookingConfirmed ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#16865A] flex items-center justify-center mx-auto">
              <CheckCircle className="w-10 h-10" />
            </div>
            <h4 className="text-2xl font-bold text-[#142D4E]">Appointment Confirmed!</h4>
            <p className="text-sm text-gray-600 max-w-md mx-auto">
              Your appointment is booked with <strong>{lawyer.name}</strong>. Payment receipt (<strong>{bookingConfirmed.payment?.invoice_number}</strong>) and your private call room are ready.
            </p>
            <div className="bg-[#F5F6F8] p-4 rounded-xl text-left text-xs space-y-1.5 border border-gray-200 inline-block w-full max-w-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Scheduled Date:</span>
                <span className="font-semibold text-gray-800">{bookingConfirmed.appointment?.date}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Consultation Time:</span>
                <span className="font-semibold text-gray-800">{bookingConfirmed.appointment?.time}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Mode:</span>
                <span className="font-semibold text-gray-800">{bookingConfirmed.appointment?.consultation_type}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Meeting Room:</span>
                <span className="font-semibold text-[#142D4E] underline truncate max-w-[200px]">
                  {bookingConfirmed.appointment?.meet_link}
                </span>
              </div>
            </div>
            <p className="text-xs text-[#16865A] font-medium animate-pulse">
              Redirecting to your dashboard appointments...
            </p>
          </div>
        ) : (
          <div className="p-6 space-y-5">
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

            {/* Select Consultation Type */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide mb-2">
                1. Select Consultation Mode
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {['Video', 'Phone', 'In-Person'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setConsultationType(mode)}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border flex items-center justify-center space-x-1.5 transition-all ${
                      consultationType === mode
                        ? 'border-[#142D4E] bg-[#142D4E] text-white shadow-sm'
                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>{mode} Consultation</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Select Slot */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide mb-2">
                2. Select Available Slot
              </label>
              {slots.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto p-1">
                  {slots.map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setSelectedSlot(slot)}
                      className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                        selectedSlot?.id === slot.id
                          ? 'border-[#C6A66B] bg-[#C6A66B]/10 ring-1 ring-[#C6A66B]'
                          : 'border-gray-200 hover:border-gray-300 bg-white'
                      }`}
                    >
                      <div className="font-semibold text-gray-900 flex items-center space-x-1">
                        <Calendar className="w-3 h-3 text-[#C6A66B]" />
                        <span>{slot.date}</span>
                      </div>
                      <div className="text-gray-500 text-[11px] flex items-center space-x-1 mt-0.5">
                        <Clock className="w-3 h-3" />
                        <span>{slot.start_time} - {slot.end_time}</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg text-xs text-amber-800">
                  Advocate's schedule is currently busy. Booking will create an priority slot request for tomorrow at 10:00 AM.
                </div>
              )}
            </div>

            {/* Matter Brief */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide mb-1.5">
                3. Briefly Describe Your Legal Matter
              </label>
              <textarea
                value={matterSummary}
                onChange={(e) => setMatterSummary(e.target.value)}
                placeholder="e.g. Contract review regarding non-compete clause, or guidance for commercial property lease dispute..."
                rows={2}
                className="w-full text-xs p-2.5 border border-gray-300 rounded-lg focus:ring-1 focus:ring-[#142D4E] focus:outline-none"
              />
            </div>

            {/* Error Banner */}
            {errorMsg && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-lg">
                {errorMsg}
              </div>
            )}

            {/* Fee summary & Checkout CTA */}
            <div className="border-t border-gray-200 pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <span className="text-xs text-gray-500 block">Total Consultation Fee:</span>
                <span className="text-2xl font-bold text-[#142D4E]">₹{feeInRupees.toLocaleString()}</span>
                <span className="text-[11px] text-gray-400 block">Includes platform fee & 256-bit encryption</span>
              </div>

              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBooking}
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-[#C6A66B] hover:bg-[#b59556] text-[#142D4E] font-bold rounded-lg text-xs flex items-center space-x-2 shadow-sm transition-all"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>{isSubmitting ? 'Confirming...' : 'Confirm & Book Consultation'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

