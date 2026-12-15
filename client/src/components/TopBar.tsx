import React, { useState } from 'react';
import { Search, Bell, Shield, LogOut, Building2, CheckCheck } from 'lucide-react';
import type { User, NotificationItem } from '../services/api';

interface TopBarProps {
  currentUser: User;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onNewActionClick: () => void;
  onLogout: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onNotificationClick: (notif: NotificationItem) => void;
  newActionLabel?: string;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentUser,
  searchQuery,
  setSearchQuery,
  onNewActionClick,
  onLogout,
  notifications,
  onMarkAllRead,
  onNotificationClick,
  newActionLabel = '+ Book Consultation'
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3 backdrop-blur-sm sm:gap-4 sm:px-6 lg:px-8">
      {/* Search Input */}
      <div className="min-w-0 max-w-md flex-1">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search lawyers, cases, or files..."
            className="w-full text-[13px] pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/80 rounded-lg text-slate-700 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 transition-all"
          />
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-2.5">
        {/* Practice/Firm Badge if Lawyer */}
        {currentUser.role === 'lawyer' && (
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-gray-100 text-gray-700 border border-gray-200">
            {currentUser.practice_type === 'firm' ? (
              <>
                <Building2 className="w-3.5 h-3.5 text-blue-600" />
                <span>{currentUser.firm_name}</span>
                <span className="text-gray-400">({currentUser.firm_role})</span>
              </>
            ) : (
              <>
                <Shield className="w-3.5 h-3.5 text-emerald-600" />
                <span>Solo Lawyer</span>
              </>
            )}
          </div>
        )}

        {/* Authenticated User Chip */}
        <div className="hidden md:flex items-center gap-2 bg-gray-50 border border-gray-200 py-1 px-2.5 rounded-lg">
          <div className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
            {currentUser.name.charAt(0)}
          </div>
          <span className="text-xs font-semibold text-gray-800 max-w-[140px] truncate">
            {currentUser.name}
          </span>
          <span className="text-[10px] font-bold uppercase text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
            {currentUser.role === 'customer' ? 'Client' : currentUser.role === 'lawyer' ? 'Lawyer' : 'Admin'}
          </span>
        </div>

        {/* Secondary Quick Action Button (demoted from solid fill to avoid competing with view H1 primary CTA) */}
        {currentUser.role === 'customer' && (
          <button
            onClick={onNewActionClick}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-blue-50/80 hover:bg-blue-100 text-blue-700 border border-blue-200/80 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            <span>{newActionLabel}</span>
          </button>
        )}

        {/* Real-Time Notification Bell */}
        <div className="relative">
          <button
            onClick={() => setNotifOpen(!notifOpen)}
            className="relative p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
            title="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-1rem))] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl z-50">
              <div className="p-3 border-b border-gray-100 flex items-center justify-between bg-gray-50">
                <span className="text-xs font-bold text-gray-900">
                  Notifications ({unreadCount} unread)
                </span>
                {unreadCount > 0 && (
                  <button
                    onClick={onMarkAllRead}
                    className="text-[11px] font-semibold text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCheck className="w-3 h-3" />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-gray-400">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => {
                        onNotificationClick(n);
                        setNotifOpen(false);
                      }}
                      className={`p-3 cursor-pointer hover:bg-gray-50 transition-colors ${
                        !n.is_read ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-gray-900 truncate">{n.title}</span>
                        {!n.is_read && <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-gray-600 mt-0.5 line-clamp-2">{n.body}</p>
                      <span className="text-[10px] text-gray-400 mt-1 block">
                        {new Date(n.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sign Out */}
        <button
          onClick={onLogout}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg text-xs font-medium transition-colors cursor-pointer"
          title="Sign Out"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    </header>
  );
};
