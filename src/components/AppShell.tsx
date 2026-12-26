import React, { useState } from 'react';
import {
  LayoutDashboard,
  Clock,
  Users,
  Building2,
  ClipboardCheck,
  FileSpreadsheet,
  Settings,
  LogOut,
  Plus,
  Menu,
  X,
} from 'lucide-react';
import type { AppSection, WorkspaceProfile } from '../types/ledger';

interface AppShellProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onOpenNewShift: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
  userEmail: string;
  profile: WorkspaceProfile;
  pendingCount: number;
  pendingEvaluationCount?: number;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'shifts', label: 'Shift Log', icon: Clock },
  { id: 'guards', label: 'Guards & Rates', icon: Users },
  { id: 'sites', label: 'Sites', icon: Building2 },
  { id: 'evaluations', label: 'Evaluations', icon: ClipboardCheck },
  { id: 'payroll', label: 'Payroll Reports', icon: FileSpreadsheet },
];

const SECTION_LABELS: Record<AppSection, string> = {
  overview: 'Overview',
  shifts: 'Shift Log',
  guards: 'Guards & Rates',
  sites: 'Invigilation Sites',
  evaluations: 'Officer Evaluations',
  payroll: 'Payroll Reports',
};

export function AppShell({
  activeSection,
  onSelectSection,
  onOpenNewShift,
  onOpenSettings,
  onSignOut,
  userEmail,
  profile,
  pendingCount,
  pendingEvaluationCount = 0,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleNav = (section: AppSection) => {
    onSelectSection(section);
    setDrawerOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0]">
      {/* Brand Wordmark */}
      <div className="h-16 px-6 flex items-center justify-between border-b border-[#E2E8F0] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('overview')}
          className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap cursor-pointer"
        >
          WatchLedger
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 text-[#475569] hover:text-[#0F172A] rounded-md"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#EEF2F6] text-[#1E3A5F]'
                  : 'text-[#475569] hover:bg-[#F6F8FA] hover:text-[#0F172A]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#1E3A5F]' : 'text-[#64748B]'}`} />
                <span>{item.label}</span>
              </span>
              {item.id === 'shifts' && pendingCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-[#B45309]">
                  {pendingCount}
                </span>
              )}
              {item.id === 'evaluations' && pendingEvaluationCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-[#B45309]">
                  {pendingEvaluationCount}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              onOpenSettings();
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-[#475569] hover:bg-[#F6F8FA] hover:text-[#0F172A] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-4 h-4 text-[#64748B] shrink-0" />
            <span>Payroll Rules</span>
          </button>
        </div>
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-[#E2E8F0] shrink-0">
        <div className="mb-3 px-2">
          <p className="text-sm font-medium text-[#0F172A] truncate">{profile.displayName}</p>
          <p className="text-xs text-[#64748B] truncate">{userEmail}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F8FA] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] z-10 shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Strictly breadcrumb left, 1 primary action right) */}
        <header className="h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#475569] hover:text-[#0F172A] rounded-md"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              {profile.organizationIcon && (
                <img
                  src={profile.organizationIcon}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="hidden sm:block w-5 h-5 rounded-sm object-contain shrink-0"
                />
              )}
              <span className="hidden sm:inline text-[#64748B] truncate">
                {profile.organizationName}
              </span>
              <span className="hidden sm:inline text-[#CBD5E1]" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-[#0F172A] whitespace-nowrap truncate">
                {SECTION_LABELS[activeSection]}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenNewShift}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Log Shift</span>
          </button>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 max-w-[1360px] w-full mx-auto print-full">
          {children}
        </main>
      </div>
    </div>
  );
}
