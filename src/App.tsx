import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signOutUser, testConnection } from './lib/firebase';
import { getCurrentMonthKey } from './lib/calculations';
import {
  bulkApproveShifts,
  createGuard,
  createShift,
  createSite,
  deleteDraftPayrollReport,
  deleteGuard,
  deleteShift,
  deleteSite,
  fetchGuards,
  fetchPayrollReports,
  fetchRateHistory,
  fetchShifts,
  fetchSites,
  finalizePayrollReport,
  generatePayrollReport,
  getOrCreateWorkspaceProfile,
  loadSampleDataset,
  markPayrollLinePaid,
  markPayrollReportPaid,
  updateGuard,
  updateShift,
  updateShiftStatus,
  updateSite,
  updateWorkspaceProfile,
} from './services/ledgerService';
import type {
  AppSection,
  CurrencyCode,
  Guard,
  GuardRole,
  GuardStatus,
  PayrollReport,
  RateHistoryEntry,
  Shift,
  ShiftStatus,
  Site,
  WorkspaceProfile,
} from './types/ledger';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { AppShell } from './components/AppShell';
import { OverviewView } from './components/OverviewView';
import { ShiftsView } from './components/ShiftsView';
import { GuardsView } from './components/GuardsView';
import { SitesView } from './components/SitesView';
import { PayrollView } from './components/PayrollView';
import { ShiftModal } from './components/ShiftModal';
import { GuardModal } from './components/GuardModal';
import { SiteModal } from './components/SiteModal';
import { SettingsModal } from './components/SettingsModal';
import { ConfirmDialog } from './components/ConfirmDialog';

type ConfirmState =
  | null
  | {
      title: string;
      description: string;
      confirmLabel: string;
      destructive?: boolean;
      onConfirm: () => Promise<void>;
    };

function WorkspaceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [profile, setProfile] = useState<WorkspaceProfile | null>(null);
  const [sites, setSites] = useState<Site[]>([]);
  const [guards, setGuards] = useState<Guard[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [reports, setReports] = useState<PayrollReport[]>([]);
  const [rateHistory, setRateHistory] = useState<RateHistoryEntry[]>([]);

  const [activeSection, setActiveSection] = useState<AppSection>('overview');
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey());

  // Modals
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);

  const [guardModalOpen, setGuardModalOpen] = useState(false);
  const [editingGuard, setEditingGuard] = useState<Guard | null>(null);

  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Site | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const [seedingSample, setSeedingSample] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(async (currentUser: User) => {
    setLoadingData(true);
    try {
      const wsProfile = await getOrCreateWorkspaceProfile(
        currentUser.uid,
        currentUser.displayName || 'Coordinator',
      );
      const [sitesRes, guardsRes, shiftsRes, reportsRes, historyRes] = await Promise.all([
        fetchSites(currentUser.uid),
        fetchGuards(currentUser.uid),
        fetchShifts(currentUser.uid),
        fetchPayrollReports(currentUser.uid),
        fetchRateHistory(currentUser.uid),
      ]);
      setProfile(wsProfile);
      setSites(sitesRes);
      setGuards(guardsRes);
      setShifts(shiftsRes);
      setReports(reportsRes);
      setRateHistory(historyRes);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProfile(null);
      setSites([]);
      setGuards([]);
      setShifts([]);
      setReports([]);
      setRateHistory([]);
      return;
    }
    loadWorkspaceData(user);
  }, [authReady, user, loadWorkspaceData]);

  const pendingShiftCount = useMemo(
    () => shifts.filter((s) => s.status === 'logged' || s.status === 'disputed').length,
    [shifts],
  );

  // ----------------------------------------------------------------
  // Handlers
  // ----------------------------------------------------------------
  async function handleSaveSettings(values: {
    displayName: string;
    organizationName: string;
    currency: CurrencyCode;
    overtimeThresholdHours: number;
    overtimeMultiplier: number;
    defaultHourlyRate: number;
  }) {
    if (!user) return;
    await updateWorkspaceProfile(user.uid, values);
    setProfile((prev) => (prev ? { ...prev, ...values } : prev));
    showToast('Payroll rules updated');
  }

  async function handleSaveGuard(values: {
    fullName: string;
    badgeNumber: string;
    role: GuardRole;
    hourlyRate: number;
    status: GuardStatus;
    email: string;
    phone: string;
    notes: string;
    rateChangeReason?: string;
    rateEffectiveDate?: string;
  }) {
    if (!user) return;
    if (editingGuard) {
      await updateGuard(user.uid, editingGuard, values);
      const [updatedGuards, updatedHistory] = await Promise.all([
        fetchGuards(user.uid),
        fetchRateHistory(user.uid),
      ]);
      setGuards(updatedGuards);
      setRateHistory(updatedHistory);
      showToast('Guard record updated');
    } else {
      const created = await createGuard(user.uid, values);
      setGuards((prev) =>
        [...prev, created].sort((a, b) => a.fullName.localeCompare(b.fullName)),
      );
      showToast(`${created.fullName} added to roster`);
    }
  }

  function handleRequestDeleteGuard(guard: Guard) {
    if (!user) return;
    setConfirmState({
      title: `Remove ${guard.fullName}?`,
      description:
        'Removing this guard deletes their profile from the active roster. Past shifts remain intact with their snapshotted names and hourly rates.',
      confirmLabel: 'Remove Guard',
      destructive: true,
      onConfirm: async () => {
        await deleteGuard(user.uid, guard.id);
        setGuards((prev) => prev.filter((g) => g.id !== guard.id));
        showToast(`${guard.fullName} removed`);
      },
    });
  }

  async function handleSaveSite(values: {
    name: string;
    code: string;
    address: string;
    defaultHourlyRate: number;
    isActive: boolean;
  }) {
    if (!user) return;
    if (editingSite) {
      await updateSite(user.uid, editingSite.id, values);
      setSites(await fetchSites(user.uid));
      showToast('Site updated');
    } else {
      const created = await createSite(user.uid, values);
      setSites((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      showToast(`${created.name} added`);
    }
  }

  function handleRequestDeleteSite(site: Site) {
    if (!user) return;
    setConfirmState({
      title: `Delete ${site.name}?`,
      description:
        'Deleting this site removes it from future scheduling. Historical shift logs keep their site name snapshot.',
      confirmLabel: 'Delete Site',
      destructive: true,
      onConfirm: async () => {
        await deleteSite(user.uid, site.id);
        setSites((prev) => prev.filter((s) => s.id !== site.id));
        showToast(`${site.name} deleted`);
      },
    });
  }

  async function handleSaveShift(values: {
    guardId: string;
    guardName: string;
    siteId: string;
    siteName: string;
    date: string;
    startTime: string;
    endTime: string;
    breakMinutes: number;
    hourlyRate: number;
    overtimeThresholdHours: number;
    overtimeMultiplier: number;
    status: ShiftStatus;
    notes: string;
  }) {
    if (!user) return;
    if (editingShift) {
      await updateShift(user.uid, editingShift.id, values);
      setShifts(await fetchShifts(user.uid));
      showToast('Shift updated');
    } else {
      await createShift(user.uid, values);
      setShifts(await fetchShifts(user.uid));
      setSelectedMonth(values.date.slice(0, 7));
      showToast('Shift logged');
    }
  }

  async function handleQuickShiftStatus(shiftId: string, status: ShiftStatus) {
    if (!user) return;
    await updateShiftStatus(user.uid, shiftId, status);
    setShifts((prev) => prev.map((s) => (s.id === shiftId ? { ...s, status } : s)));
    showToast(status === 'approved' ? 'Shift approved' : 'Shift marked as disputed');
  }

  async function handleBulkApprove(shiftIds: string[]) {
    if (!user || shiftIds.length === 0) return;
    await bulkApproveShifts(user.uid, shiftIds);
    const idSet = new Set(shiftIds);
    setShifts((prev) => prev.map((s) => (idSet.has(s.id) ? { ...s, status: 'approved' } : s)));
    showToast(`${shiftIds.length} shifts approved`);
  }

  function handleRequestDeleteShift(shift: Shift) {
    if (!user) return;
    setConfirmState({
      title: 'Delete shift log?',
      description: `Permanently delete ${shift.guardName}'s shift on ${shift.date} (${shift.startTime}–${shift.endTime})?`,
      confirmLabel: 'Delete Shift',
      destructive: true,
      onConfirm: async () => {
        await deleteShift(user.uid, shift.id);
        setShifts((prev) => prev.filter((s) => s.id !== shift.id));
        showToast('Shift deleted');
      },
    });
  }

  async function handleGenerateReport(payload: {
    monthKey: string;
    reportTitle: string;
    notes: string;
    includedShifts: Shift[];
  }): Promise<PayrollReport> {
    if (!user || !profile) throw new Error('Workspace not ready');
    const { report } = await generatePayrollReport(user.uid, {
      monthKey: payload.monthKey,
      reportTitle: payload.reportTitle,
      currency: profile.currency,
      notes: payload.notes,
      includedShifts: payload.includedShifts,
      guards,
    });
    setReports((prev) => [report, ...prev].sort((a, b) => b.monthKey.localeCompare(a.monthKey)));
    showToast('Draft monthly payroll report generated');
    return report;
  }

  async function handleFinalizeReport(reportId: string, notes: string) {
    if (!user) return;
    await finalizePayrollReport(user.uid, reportId, notes);
    setReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, status: 'finalized' } : r)),
    );
    showToast('Payroll report finalized');
  }

  async function handleMarkLinePaid(reportId: string, lineId: string) {
    if (!user) return;
    await markPayrollLinePaid(user.uid, reportId, lineId);
    showToast('Guard payout marked paid');
  }

  async function handleMarkReportPaid(
    reportId: string,
    notes: string,
    pendingLineIds: string[],
  ) {
    if (!user) return;
    await markPayrollReportPaid(user.uid, reportId, notes, pendingLineIds);
    setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status: 'paid' } : r)));
    showToast('Payroll report marked paid and locked');
  }

  function handleRequestDeleteDraftReport(reportId: string, lineIds: string[]) {
    if (!user) return;
    setConfirmState({
      title: 'Delete draft payroll report?',
      description:
        'This draft report and its guard payout lines will be removed. Your underlying approved shifts remain untouched.',
      confirmLabel: 'Delete Draft',
      destructive: true,
      onConfirm: async () => {
        await deleteDraftPayrollReport(user.uid, reportId, lineIds);
        setReports((prev) => prev.filter((r) => r.id !== reportId));
        showToast('Draft report deleted');
      },
    });
  }

  async function handleLoadSampleData() {
    if (!user || !profile) return;
    setSeedingSample(true);
    try {
      await loadSampleDataset(user.uid, profile);
      const [sitesRes, guardsRes, shiftsRes] = await Promise.all([
        fetchSites(user.uid),
        fetchGuards(user.uid),
        fetchShifts(user.uid),
      ]);
      setSites(sitesRes);
      setGuards(guardsRes);
      setShifts(shiftsRes);
      showToast('Sample roster, sites, and shifts loaded');
    } finally {
      setSeedingSample(false);
    }
  }

  async function handleExecuteConfirm() {
    if (!confirmState) return;
    setConfirmLoading(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } finally {
      setConfirmLoading(false);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F8FA] flex items-center justify-center">
        <p className="text-sm text-[#64748B]">Loading WatchLedger…</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (loadingData || !profile) {
    return (
      <div className="min-h-screen bg-[#F6F8FA] flex">
        <div className="hidden lg:block w-64 bg-white border-r border-[#E2E8F0] p-6 space-y-4">
          <div className="h-6 w-32 bg-[#E2E8F0] rounded animate-pulse" />
          <div className="space-y-2 pt-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-9 w-full bg-[#F1F5F9] rounded animate-pulse" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-8 space-y-6">
          <div className="h-8 w-64 bg-[#E2E8F0] rounded animate-pulse" />
          <div className="h-28 w-full bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          <div className="h-72 w-full bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <>
      <AppShell
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onOpenNewShift={() => {
          setEditingShift(null);
          setShiftModalOpen(true);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onSignOut={() => signOutUser()}
        userEmail={user.email || ''}
        profile={profile}
        pendingCount={pendingShiftCount}
      >
        {activeSection === 'overview' && (
          <OverviewView
            profile={profile}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            guards={guards}
            shifts={shifts}
            reports={reports}
            onQuickShiftStatus={handleQuickShiftStatus}
            onNavigate={setActiveSection}
            onOpenNewShift={() => {
              setEditingShift(null);
              setShiftModalOpen(true);
            }}
            onLoadSampleData={handleLoadSampleData}
            seedingSample={seedingSample}
          />
        )}

        {activeSection === 'shifts' && (
          <ShiftsView
            profile={profile}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            shifts={shifts}
            sites={sites}
            onOpenNewShift={() => {
              setEditingShift(null);
              setShiftModalOpen(true);
            }}
            onEditShift={(shift) => {
              setEditingShift(shift);
              setShiftModalOpen(true);
            }}
            onDeleteShift={handleRequestDeleteShift}
            onUpdateShiftStatus={handleQuickShiftStatus}
            onBulkApprove={handleBulkApprove}
          />
        )}

        {activeSection === 'guards' && (
          <GuardsView
            profile={profile}
            selectedMonth={selectedMonth}
            guards={guards}
            shifts={shifts}
            rateHistory={rateHistory}
            onAddGuard={() => {
              setEditingGuard(null);
              setGuardModalOpen(true);
            }}
            onEditGuard={(guard) => {
              setEditingGuard(guard);
              setGuardModalOpen(true);
            }}
            onDeleteGuard={handleRequestDeleteGuard}
          />
        )}

        {activeSection === 'sites' && (
          <SitesView
            profile={profile}
            sites={sites}
            shifts={shifts}
            onAddSite={() => {
              setEditingSite(null);
              setSiteModalOpen(true);
            }}
            onEditSite={(site) => {
              setEditingSite(site);
              setSiteModalOpen(true);
            }}
            onDeleteSite={handleRequestDeleteSite}
          />
        )}

        {activeSection === 'payroll' && (
          <PayrollView
            uid={user.uid}
            profile={profile}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            guards={guards}
            shifts={shifts}
            reports={reports}
            onGenerateReport={handleGenerateReport}
            onFinalizeReport={handleFinalizeReport}
            onMarkReportPaid={handleMarkReportPaid}
            onMarkLinePaid={handleMarkLinePaid}
            onDeleteDraftReport={handleRequestDeleteDraftReport}
          />
        )}
      </AppShell>

      {/* Modals */}
      <ShiftModal
        open={shiftModalOpen}
        editingShift={editingShift}
        guards={guards}
        sites={sites}
        profile={profile}
        defaultMonthKey={selectedMonth}
        onClose={() => {
          setShiftModalOpen(false);
          setEditingShift(null);
        }}
        onSave={handleSaveShift}
        onJumpToGuards={() => {
          setActiveSection('guards');
          setEditingGuard(null);
          setGuardModalOpen(true);
        }}
        onJumpToSites={() => {
          setActiveSection('sites');
          setEditingSite(null);
          setSiteModalOpen(true);
        }}
      />

      <GuardModal
        open={guardModalOpen}
        editingGuard={editingGuard}
        currency={profile.currency}
        defaultHourlyRate={profile.defaultHourlyRate}
        onClose={() => {
          setGuardModalOpen(false);
          setEditingGuard(null);
        }}
        onSave={handleSaveGuard}
      />

      <SiteModal
        open={siteModalOpen}
        editingSite={editingSite}
        currency={profile.currency}
        defaultHourlyRate={profile.defaultHourlyRate}
        onClose={() => {
          setSiteModalOpen(false);
          setEditingSite(null);
        }}
        onSave={handleSaveSite}
      />

      <SettingsModal
        open={settingsOpen}
        profile={profile}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />

      <ConfirmDialog
        open={confirmState !== null}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        destructive={confirmState?.destructive}
        loading={confirmLoading}
        onConfirm={handleExecuteConfirm}
        onCancel={() => setConfirmState(null)}
      />

      {/* Quiet Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 text-sm font-medium text-white bg-[#0F172A] rounded-md shadow-lg no-print"
        >
          {toast}
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
