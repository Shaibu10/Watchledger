import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signOutUser } from './lib/firebase';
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
import {
  createEvaluation,
  createEvaluationQuestion,
  deleteDraftEvaluation,
  deleteEvaluationQuestion,
  fetchEvaluationQuestions,
  fetchEvaluations,
  loadDefaultEvaluationQuestions,
  reviewEvaluation,
  setEvaluationStatus,
  updateDraftEvaluationItem,
  updateEvaluationQuestion,
} from './services/evaluationService';
import {
  closeEvaluationForReview,
  publishAnonymousShareLink,
  recordInAppEvaluationSubmission,
  reopenEvaluationForResponses,
  revokeAnonymousShareLink,
} from './services/publicEvaluationService';
import type {
  AppSection,
  CurrencyCode,
  EvaluationItem,
  EvaluationQuestion,
  EvaluationQuestionType,
  EvaluationSubmissionWithAnswers,
  Guard,
  GuardRole,
  GuardStatus,
  OfficerEvaluation,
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
import { EvaluationsView } from './components/EvaluationsView';
import { AnonymousEvaluationPage } from './components/AnonymousEvaluationPage';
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
  const [evalQuestions, setEvalQuestions] = useState<EvaluationQuestion[]>([]);
  const [evaluations, setEvaluations] = useState<OfficerEvaluation[]>([]);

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
      const [
        sitesRes,
        guardsRes,
        shiftsRes,
        reportsRes,
        historyRes,
        evalQuestionsRes,
        evaluationsRes,
      ] = await Promise.all([
        fetchSites(currentUser.uid),
        fetchGuards(currentUser.uid),
        fetchShifts(currentUser.uid),
        fetchPayrollReports(currentUser.uid),
        fetchRateHistory(currentUser.uid),
        fetchEvaluationQuestions(currentUser.uid),
        fetchEvaluations(currentUser.uid),
      ]);
      setProfile(wsProfile);
      setSites(sitesRes);
      setGuards(guardsRes);
      setShifts(shiftsRes);
      setReports(reportsRes);
      setRateHistory(historyRes);
      setEvalQuestions(evalQuestionsRes);
      setEvaluations(evaluationsRes);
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
      setEvalQuestions([]);
      setEvaluations([]);
      return;
    }
    loadWorkspaceData(user);
  }, [authReady, user, loadWorkspaceData]);

  const pendingShiftCount = useMemo(
    () => shifts.filter((s) => s.status === 'logged' || s.status === 'disputed').length,
    [shifts],
  );

  const pendingEvaluationCount = useMemo(
    () => evaluations.filter((ev) => ev.status === 'posted').length,
    [evaluations],
  );

  // ----------------------------------------------------------------
  // Handlers
  // ----------------------------------------------------------------
  async function handleSaveSettings(values: {
    displayName: string;
    organizationName: string;
    organizationMotto?: string;
    organizationEmail?: string;
    organizationPhones?: string;
    organizationLocation?: string;
    organizationIcon?: string;
    currency: CurrencyCode;
    overtimeThresholdHours: number;
    overtimeMultiplier: number;
    defaultHourlyRate: number;
  }) {
    if (!user) return;
    await updateWorkspaceProfile(user.uid, values);
    setProfile((prev) => (prev ? { ...prev, ...values } : prev));
    showToast('Organization & payout rules updated');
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
    siteIds?: string[];
    siteNames?: string[];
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

  // ----------------------------------------------------------------
  // Officer Evaluation Handlers
  // ----------------------------------------------------------------
  async function handleLoadDefaultQuestions() {
    if (!user) return;
    const created = await loadDefaultEvaluationQuestions(user.uid);
    setEvalQuestions(created.sort((a, b) => a.sortOrder - b.sortOrder));
    showToast('Default evaluation questions loaded');
  }

  async function handleCreateEvalQuestion(values: {
    prompt: string;
    category: string;
    type: EvaluationQuestionType;
    required: boolean;
    sortOrder: number;
    isActive: boolean;
  }) {
    if (!user) return;
    const created = await createEvaluationQuestion(user.uid, values);
    setEvalQuestions((prev) =>
      [...prev, created].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.category.localeCompare(b.category),
      ),
    );
    showToast('Evaluation question added');
  }

  async function handleUpdateEvalQuestion(
    questionId: string,
    values: {
      prompt: string;
      category: string;
      type: EvaluationQuestionType;
      required: boolean;
      sortOrder: number;
      isActive: boolean;
    },
  ) {
    if (!user) return;
    await updateEvaluationQuestion(user.uid, questionId, values);
    setEvalQuestions((prev) =>
      prev
        .map((q) => (q.id === questionId ? { ...q, ...values } : q))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.category.localeCompare(b.category)),
    );
    showToast('Evaluation question updated');
  }

  function handleRequestDeleteEvalQuestion(question: EvaluationQuestion) {
    if (!user) return;
    setConfirmState({
      title: 'Delete evaluation question?',
      description:
        'Removing this question deletes it from your template bank. Existing posted or submitted evaluations keep their own snapshotted copy.',
      confirmLabel: 'Delete Question',
      destructive: true,
      onConfirm: async () => {
        await deleteEvaluationQuestion(user.uid, question.id);
        setEvalQuestions((prev) => prev.filter((q) => q.id !== question.id));
        showToast('Question removed');
      },
    });
  }

  async function handleCreateEvaluation(payload: {
    guard: Guard;
    site: Site | null;
    title: string;
    periodLabel: string;
    dueDate: string;
    instructions: string;
    status: 'draft' | 'posted';
    questions: EvaluationQuestion[];
  }): Promise<OfficerEvaluation> {
    if (!user) throw new Error('Workspace not ready');
    const created = await createEvaluation(user.uid, payload);
    setEvaluations((prev) =>
      [created, ...prev].sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
    );
    showToast(
      payload.status === 'posted'
        ? `Evaluation posted for ${payload.guard.fullName}`
        : 'Draft evaluation saved',
    );
    return created;
  }

  async function handleSetEvaluationStatus(evaluationId: string, status: 'draft' | 'posted') {
    if (!user) return;
    await setEvaluationStatus(user.uid, evaluationId, status);
    setEvaluations((prev) =>
      prev.map((ev) => (ev.id === evaluationId ? { ...ev, status } : ev)),
    );
    showToast(status === 'posted' ? 'Evaluation posted for response' : 'Returned to draft');
  }

  async function handleUpdateDraftEvalItem(
    evaluationId: string,
    itemId: string,
    input: {
      prompt: string;
      category: string;
      type: EvaluationQuestionType;
      required: boolean;
      sortOrder: number;
    },
  ) {
    if (!user) return;
    await updateDraftEvaluationItem(user.uid, evaluationId, itemId, input);
    showToast('Draft question updated');
  }

  async function handleSubmitEvaluationResponse(
    evaluation: OfficerEvaluation,
    respondentName: string,
    items: EvaluationItem[],
    existingSubmissions: EvaluationSubmissionWithAnswers[],
    closeAfterSubmit: boolean,
  ): Promise<EvaluationSubmissionWithAnswers[]> {
    if (!user) throw new Error('Workspace not ready');
    const result = await recordInAppEvaluationSubmission(
      user.uid,
      evaluation,
      respondentName,
      items,
      existingSubmissions,
      closeAfterSubmit,
    );
    setEvaluations((prev) =>
      prev.map((ev) => (ev.id === evaluation.id ? result.updatedEvaluation : ev)),
    );
    showToast(
      closeAfterSubmit
        ? 'Response submitted and evaluation closed for review'
        : 'Evaluation response recorded',
    );
    return result.allSubmissions;
  }

  async function handleReviewEvaluation(evaluationId: string, reviewerNotes: string) {
    if (!user) return;
    await reviewEvaluation(user.uid, evaluationId, reviewerNotes);
    setEvaluations((prev) =>
      prev.map((ev) =>
        ev.id === evaluationId ? { ...ev, status: 'reviewed', reviewerNotes } : ev,
      ),
    );
    showToast('Evaluation marked reviewed and locked');
  }

  function handleRequestDeleteDraftEvaluation(evaluation: OfficerEvaluation, itemIds: string[]) {
    if (!user) return;
    setConfirmState({
      title: 'Delete draft evaluation?',
      description: `Delete the draft evaluation "${evaluation.title}" for ${evaluation.guardName}?`,
      confirmLabel: 'Delete Draft',
      destructive: true,
      onConfirm: async () => {
        await deleteDraftEvaluation(user.uid, evaluation.id, itemIds);
        setEvaluations((prev) => prev.filter((ev) => ev.id !== evaluation.id));
        showToast('Draft evaluation deleted');
      },
    });
  }

  async function handlePublishShareLink(
    evaluation: OfficerEvaluation,
    items: EvaluationItem[],
  ): Promise<string> {
    if (!user || !profile) throw new Error('Workspace not ready');
    const token = await publishAnonymousShareLink(
      user.uid,
      profile.organizationName,
      evaluation,
      items,
    );
    setEvaluations((prev) =>
      prev.map((ev) => (ev.id === evaluation.id ? { ...ev, status: 'posted', shareToken: token } : ev)),
    );
    showToast('Shareable anonymous link created');
    return token;
  }

  async function handleRevokeShareLink(
    evaluation: OfficerEvaluation,
    nextStatus: 'draft' | 'posted',
  ) {
    if (!user || !evaluation.shareToken) return;
    await revokeAnonymousShareLink(user.uid, evaluation.id, evaluation.shareToken, nextStatus);
    setEvaluations((prev) =>
      prev.map((ev) =>
        ev.id === evaluation.id ? { ...ev, status: nextStatus, shareToken: '' } : ev,
      ),
    );
    showToast(
      nextStatus === 'draft'
        ? 'Share link revoked and evaluation returned to draft'
        : 'Shareable link revoked',
    );
  }

  async function handleCloseEvaluationForReview(evaluation: OfficerEvaluation) {
    if (!user) return;
    await closeEvaluationForReview(user.uid, evaluation);
    setEvaluations((prev) =>
      prev.map((ev) => (ev.id === evaluation.id ? { ...ev, status: 'submitted' } : ev)),
    );
    showToast('Responses closed — ready for coordinator review');
  }

  async function handleReopenEvaluationForResponses(evaluation: OfficerEvaluation) {
    if (!user) return;
    await reopenEvaluationForResponses(user.uid, evaluation);
    setEvaluations((prev) =>
      prev.map((ev) => (ev.id === evaluation.id ? { ...ev, status: 'posted' } : ev)),
    );
    showToast('Evaluation reopened for more responses');
  }

  function handleSyncedAnonymousResponses(
    updatedEvaluation: OfficerEvaluation,
    newlyImportedCount: number,
  ) {
    setEvaluations((prev) =>
      prev.map((ev) => (ev.id === updatedEvaluation.id ? updatedEvaluation : ev)),
    );
    if (newlyImportedCount > 0) {
      showToast(
        `${newlyImportedCount} new anonymous ${newlyImportedCount === 1 ? 'response' : 'responses'} received`,
      );
    }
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
        pendingEvaluationCount={pendingEvaluationCount}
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

        {activeSection === 'evaluations' && (
          <EvaluationsView
            uid={user.uid}
            profile={profile}
            selectedMonth={selectedMonth}
            guards={guards}
            sites={sites}
            questions={evalQuestions}
            evaluations={evaluations}
            onLoadDefaultQuestions={handleLoadDefaultQuestions}
            onCreateQuestion={handleCreateEvalQuestion}
            onUpdateQuestion={handleUpdateEvalQuestion}
            onDeleteQuestion={handleRequestDeleteEvalQuestion}
            onCreateEvaluation={handleCreateEvaluation}
            onSetEvaluationStatus={handleSetEvaluationStatus}
            onUpdateDraftItem={handleUpdateDraftEvalItem}
            onSubmitResponse={handleSubmitEvaluationResponse}
            onReviewEvaluation={handleReviewEvaluation}
            onDeleteDraftEvaluation={handleRequestDeleteDraftEvaluation}
            onPublishShareLink={handlePublishShareLink}
            onRevokeShareLink={handleRevokeShareLink}
            onCloseForReview={handleCloseEvaluationForReview}
            onReopenForResponses={handleReopenEvaluationForResponses}
            onSyncedAnonymousResponses={handleSyncedAnonymousResponses}
            onJumpToGuards={() => {
              setActiveSection('guards');
              setEditingGuard(null);
              setGuardModalOpen(true);
            }}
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
  const respondToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('respond')?.trim() || ''
      : '';

  if (respondToken) {
    return (
      <ErrorBoundary>
        <AnonymousEvaluationPage token={respondToken} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
