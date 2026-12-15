import React, { useState } from 'react';
import {
  LayoutDashboard, Calendar, MessageSquare, Users, Briefcase, Menu, X,
  FileText, CreditCard, ShieldCheck, Building2, LogOut, Scale, AlertCircle, Sparkles, CheckSquare
} from 'lucide-react';
import type { User } from '../services/api';
import { canAccessWorkspace } from '../roleAccess';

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mainNav: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  ];

  // Role-specific navigation hierarchy (strict separation of concerns)
  const appNav: NavItem[] = [];
  const extraNav: NavItem[] = [];

  if (currentUser.role === 'admin') {
    appNav.push(
      { id: 'verifications', label: 'Admin Console', icon: ShieldCheck, badge: pendingVerifCount },
      { id: 'firm', label: 'Law Firms', icon: Building2 },
      { id: 'cases', label: 'All Cases', icon: Briefcase },
      { id: 'tasks', label: 'Task Board', icon: CheckSquare },
      { id: 'complaints', label: 'Complaints', icon: AlertCircle },
      { id: 'calendar', label: 'Appointments', icon: Calendar },
      { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadCount }
    );
    extraNav.push(
      { id: 'documents', label: 'Files & Docs', icon: FileText },
      { id: 'invoices', label: 'Payments & Bills', icon: CreditCard }
    );
  } else {
    if (currentUser.role === 'lawyer' && currentUser.practice_type === 'firm') {
      appNav.push({ id: 'firm', label: 'Law Firm Team', icon: Building2 });
    }
    if (currentUser.role === 'lawyer') {
      appNav.push({ id: 'tasks', label: 'My Task Board', icon: CheckSquare });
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
  const visibleAppNav = appNav.filter((item) => canAccessWorkspace(currentUser, item.id));
  const visibleExtraNav = extraNav.filter((item) => canAccessWorkspace(currentUser, item.id));
  const allNav = [...mainNav, ...visibleAppNav, ...visibleExtraNav];
  const mobilePrimaryIds = currentUser.role === 'admin'
    ? ['dashboard', 'verifications', 'complaints']
    : currentUser.role === 'lawyer'
    ? ['dashboard', 'cases', 'messages', 'tasks']
    : ['dashboard', 'cases', 'messages', 'calendar'];
  const mobilePrimaryNav = mobilePrimaryIds
    .map((id) => allNav.find((item) => item.id === id))
    .filter((item): item is NavItem => Boolean(item));
  const mobileMoreNav = allNav.filter((item) => !mobilePrimaryIds.includes(item.id));

  return (
    <>
    <aside className="hidden h-full w-64 shrink-0 select-none flex-col justify-between overflow-y-auto border-r border-gray-800 bg-[#111827] text-gray-300 lg:flex">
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
              {visibleAppNav.map((item) => {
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

          {visibleExtraNav.length > 0 && (
            <div>
              <div className="px-3 mb-2 text-[10px] font-bold text-slate-500 uppercase tracking-[0.08em]">FILES &amp; BILLING</div>
              <div className="space-y-1">
                {visibleExtraNav.map((item) => {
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
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around border-t border-slate-200 bg-white/95 px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden"
    >
      {mobilePrimaryNav.map((item) => {
        const Icon = item.icon;
        const active = currentTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => setCurrentTab(item.id)}
            aria-current={active ? 'page' : undefined}
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] font-semibold ${
              active ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Icon className="h-5 w-5" />
            <span className="max-w-full truncate">{item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => setMobileMenuOpen(true)}
        aria-expanded={mobileMenuOpen}
        aria-haspopup="dialog"
        className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] font-semibold ${
          mobileMenuOpen ? 'text-blue-700' : 'text-slate-500'
        }`}
      >
        <Menu className="h-5 w-5" />
        <span>More</span>
      </button>
    </nav>
    {mobileMenuOpen && (
      <div
        className="fixed inset-0 z-50 bg-slate-950/40 lg:hidden"
        onClick={() => setMobileMenuOpen(false)}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-label="More navigation"
          className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">More</h2>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 max-h-[65vh] overflow-y-auto">
            {mobileMoreNav.map((item) => {
              const Icon = item.icon;
              const active = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setCurrentTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 text-left text-xs font-semibold ${
                    active
                      ? 'border-blue-200 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    )}
    </>
  );
};
