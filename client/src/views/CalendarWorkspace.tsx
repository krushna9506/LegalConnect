import React, { useEffect, useState } from 'react';
import { Calendar as CalendarIcon, Clock, Video, Plus, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import type { Appointment, LawyerProfile, User, AvailabilitySlot } from '../services/api';

interface CalendarWorkspaceProps {
  currentUser: User;
  appointments: Appointment[];
  lawyers: LawyerProfile[];
  globalSearchQuery?: string;
  onBookCall: (lawyer: LawyerProfile) => void;
  onBrowseLawyers?: () => void;
  onCancelAppointment: (id: string) => Promise<void>;
  onStartCall: (peerId: string, peerName: string, callType: 'video' | 'audio') => void;
}

export const CalendarWorkspace: React.FC<CalendarWorkspaceProps> = ({
  currentUser,
  appointments,
  lawyers,
  globalSearchQuery = '',
  onBookCall,
  onBrowseLawyers,
  onCancelAppointment,
  onStartCall
}) => {
  const [mySlots, setMySlots] = useState<AvailabilitySlot[]>([]);
  const [slotDate, setSlotDate] = useState('2026-12-20');
  const [slotStart, setSlotStart] = useState('10:00 AM');
  const [slotEnd, setSlotEnd] = useState('10:45 AM');

  useEffect(() => {
    if (currentUser.role !== 'lawyer') return;
    api.getMySlots().then((res) => {
      if (res.slots) setMySlots(res.slots);
    });
  }, [currentUser.role, currentUser.id]);

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.addSlot({ date: slotDate, start_time: slotStart, end_time: slotEnd });
    if (res.slot) {
      setMySlots((prev) => [...prev, res.slot]);
    }
  };

  const handleDeleteSlot = async (id: string) => {
    const res = await api.deleteSlot(id);
    if (res.success) {
      setMySlots((prev) => prev.filter((s) => s.id !== id));
    } else if (res.error) {
      alert(res.error);
    }
  };

  const filteredAppointments = appointments.filter((apt) => {
    if (!globalSearchQuery.trim()) return true;
    const q = globalSearchQuery.toLowerCase();
    return (
      apt.lawyer_name.toLowerCase().includes(q) ||
      apt.customer_name.toLowerCase().includes(q) ||
      apt.matter_summary.toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 max-w-7xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Appointments &amp; Schedule</h2>
          <p className="text-sm text-slate-500 mt-1">
            {currentUser.role === 'lawyer'
              ? 'Manage your client calls and add open time slots clients can book.'
              : 'Your upcoming and past video or phone calls with verified lawyers.'}
          </p>
        </div>

        {currentUser.role === 'customer' && (
          <button
            onClick={() => (onBrowseLawyers ? onBrowseLawyers() : lawyers[0] && onBookCall(lawyers[0]))}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Browse Lawyers &amp; Book</span>
          </button>
        )}
      </div>

      {/* Lawyer Availability Slot Manager */}
      {currentUser.role === 'lawyer' && (
        <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-gray-900">My Availability Slots</h3>
              <p className="text-[11px] text-gray-500">Clients see open slots when booking a consultation with you.</p>
            </div>
          </div>

          <form onSubmit={handleAddSlot} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-gray-50 p-3 rounded-xl border border-gray-200">
            <input
              type="date"
              value={slotDate}
              onChange={(e) => setSlotDate(e.target.value)}
              required
              className="text-xs px-3 py-2 rounded-lg border border-gray-300 bg-white"
            />
            <input
              type="text"
              value={slotStart}
              onChange={(e) => setSlotStart(e.target.value)}
              placeholder="Start (e.g. 10:00 AM)"
              required
              className="text-xs px-3 py-2 rounded-lg border border-gray-300 bg-white"
            />
            <input
              type="text"
              value={slotEnd}
              onChange={(e) => setSlotEnd(e.target.value)}
              placeholder="End (e.g. 10:45 AM)"
              required
              className="text-xs px-3 py-2 rounded-lg border border-gray-300 bg-white"
            />
            <button
              type="submit"
              className="px-3 py-2 bg-gray-900 hover:bg-gray-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Open Slot</span>
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {mySlots.map((slot) => (
              <div
                key={slot.id}
                className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2.5 ${
                  slot.status === 'booked' ? 'bg-blue-50 border-blue-200 text-blue-800' : 'bg-white border-gray-200 text-gray-700'
                }`}
              >
                <span className="font-semibold">{slot.date}</span>
                <span>{slot.start_time} - {slot.end_time}</span>
                <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                  slot.status === 'booked' ? 'bg-blue-200 text-blue-900' : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {slot.status}
                </span>
                {slot.status !== 'booked' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteSlot(slot.id)}
                    className="text-gray-400 hover:text-red-600 cursor-pointer"
                    title="Remove Slot"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Appointments List */}
      <div className="space-y-4">
        {filteredAppointments.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl border border-gray-200 text-center text-xs text-gray-500">
            No consultations found.
          </div>
        ) : (
          filteredAppointments.map((apt) => {
            const feeRupees = Math.round(apt.amount_paise / 100);
            const peerName = currentUser.role === 'customer' ? apt.lawyer_name : apt.customer_name;
            const peerId = currentUser.role === 'customer' ? apt.lawyer_id : apt.customer_id;

            return (
              <div
                key={apt.id}
                className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm text-gray-900">
                      {currentUser.role === 'customer' ? apt.lawyer_name : `Client: ${apt.customer_name}`}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        apt.status === 'confirmed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : apt.status === 'completed'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {apt.status.toUpperCase()}
                    </span>
                  </div>

                  <div className="text-xs text-gray-500 flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <CalendarIcon className="w-3.5 h-3.5 text-blue-600" />
                      {apt.date}
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {apt.time}
                    </span>
                    <span>·</span>
                    <span>Mode: {apt.consultation_type}</span>
                  </div>

                  <p className="text-xs text-gray-600 italic bg-gray-50 p-2 rounded-lg border border-gray-100 mt-1">
                    "{apt.matter_summary}"
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[11px] text-slate-400 block">Consultation Fee</span>
                    <span className="text-base font-bold text-slate-900 tabular-nums">₹{feeRupees.toLocaleString()}</span>
                  </div>

                  {apt.status === 'confirmed' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartCall(peerId, peerName, apt.consultation_type === 'Phone' ? 'audio' : 'video')}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>Join Live Call</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCancelAppointment(apt.id)}
                        className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
