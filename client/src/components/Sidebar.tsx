import React from 'react';
import {
  LayoutDashboard, Calendar, MessageSquare, Users, Briefcase,
  FileText, CreditCard, ShieldCheck, Building2, LogOut, Scale, AlertCircle, Sparkles
} from 'lucide-react';
import type { User } from '../services/api';

interface NavItem {
  id: string;
  label: string;
  icon: any;
  badge?: number;
}

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  currentUser: User;
  unreadCount?: number;
  pendingVerifCount?: number;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  currentUser,
  unreadCount = 0,
  pendingVerifCount = 0,
  onLogout
}) => {
  const mainNav: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  ];

  // Role-specific navigation hierarchy (strict separation of concerns)
  const appNav: NavItem[] = [];
  const extraNav: NavItem[] = [];

  if (currentUser.role === 'admin') {
    appNav.push(
      { id: 'verifications', label: 'Lawyer Approvals', icon: ShieldCheck, badge: pendingVerifCount },
      { id: 'complaints', label: 'Complaints Board', icon: AlertCircle }
    );
  } else {
    if (currentUser.role === 'lawyer' && currentUser.practice_type === 'firm') {
      appNav.push({ id: 'firm', label: 'Law Firm Team', icon: Building2 });
    }
    if (currentUser.role === 'lawyer') {
      appNav.push({ id: 'research', label: 'AI Legal Help', icon: Sparkles });
    }
    appNav.push(
      { id: 'complaints', label: 'Complaints', icon: AlertCircle },
      { id: 'contacts', label: currentUser.role === 'customer' ? 'Find Lawyers' : 'My Clients', icon: Users },
      { id: 'calendar', label: 'Appointments', icon: Calendar },
      { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadCount },
      { id: 'cases', label: 'My Cases', icon: Briefcase }
    );
    extraNav.push(
      { id: 'documents', label: 'Files & Docs', icon: FileText },
      { id: 'invoices', label: 'Payments & Bills', icon: CreditCard }
    );
  }

  return (
    <aside className="w-64 bg-[#111827] text-gray-300 flex flex-col justify-between shrink-0 min-h-screen border-r border-gray-800 select-none">
      <div>
        <div className="h-16 flex items-center px-6 border-b border-gray-800/80 gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-md font-bold">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white flex items-center">
              Legal<span className="text-blue-500">Connect</span>
            </div>
            <div className="text-[10px] text-gray-400 font-medium truncate max-w-[140px]">
              {currentUser.practice_type === 'firm'
                ? currentUser.firm_name
                : currentUser.role === 'admin'
                ? 'Admin Panel'
                : 'Lawyer Workspace'}
            </div>
          </div>
        </div>

        <div className="px-3 py-5 space-y-7">
          <div>
            <div className="px-3 mb-2 text-[10px] font-bold text-slate-500 uppercase tracking-[0.08em]">MAIN</div>
            <div className="space-y-1">
              {mainNav.map((item) => {
                const Icon = item.icon;
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setCurrentTab(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[13px] transition-all cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white font-semibold shadow-sm'
                        : 'text-slate-400 font-medium hover:text-slate-100 hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                      <span>{item.label}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="px-3 mb-2 text-[10px] font-bold text-slate-500 uppercase tracking-[0.08em]">
              {currentUser.role === 'admin' ? 'ADMIN TOOLS' : 'YOUR WORKSPACE'}
            </div>
            <div className="space-y-1">
              {appNav.map((item) => {
                const Icon = item.icon;
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setCurrentTab(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[13px] transition-all cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white font-semibold shadow-sm'
                        : 'text-slate-400 font-medium hover:text-slate-100 hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                      <span>{item.label}</span>
                    </div>
                    {item.badge ? (
                      <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-blue-500/20 text-blue-300 font-semibold border border-blue-500/30 tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {extraNav.length > 0 && (
            <div>
              <div className="px-3 mb-2 text-[10px] font-bold text-slate-500 uppercase tracking-[0.08em]">FILES &amp; BILLING</div>
              <div className="space-y-1">
                {extraNav.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setCurrentTab(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[13px] transition-all cursor-pointer ${
                        isActive
                          ? 'bg-blue-600 text-white font-semibold shadow-sm'
                          : 'text-slate-400 font-medium hover:text-slate-100 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                        <span>{item.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="p-3 border-t border-gray-800/80 bg-gray-900/40 space-y-2">
        <div className="flex items-center gap-3 p-2 rounded-lg bg-gray-800/40">
          <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
            {currentUser.name.charAt(0)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-white truncate">{currentUser.name}</div>
            <div className="text-[10px] text-gray-400 truncate">
              {currentUser.practice_type === 'firm'
                ? `${currentUser.firm_role} · ${currentUser.firm_name}`
                : currentUser.role === 'lawyer'
                ? 'Solo Lawyer'
                : `${currentUser.role === 'customer' ? 'Client' : 'Admin'} Account`}
            </div>
          </div>
        </div>

        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-slate-400 hover:text-white hover:bg-red-950/60 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 text-red-400" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
};
