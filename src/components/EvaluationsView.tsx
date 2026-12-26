import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Send,
  ArrowLeft,
  Printer,
  Download,
  Lock,
  Undo2,
  CheckCircle2,
  ListChecks,
  Link2,
  Copy,
  Check,
  RefreshCw,
  Link2Off,
  Users,
  LockOpen,
} from 'lucide-react';
import {
  SCHEMA_LIMITS,
  type EvaluationItem,
  type EvaluationQuestion,
  type EvaluationQuestionType,
  type EvaluationStatus,
  type EvaluationSubmissionWithAnswers,
  type Guard,
  type OfficerEvaluation,
  type Site,
  type WorkspaceProfile,
  type YesNoValue,
} from '../types/ledger';
import { downloadCsv, formatShortDate } from '../lib/calculations';
import { fetchEvaluationItems } from '../services/evaluationService';
import {
  buildShareableEvaluationUrl,
  fetchPrivateEvaluationSubmissions,
  syncAnonymousResponsesToWorkspace,
} from '../services/publicEvaluationService';
import { EvaluationQuestionModal } from './EvaluationQuestionModal';
import { SetEvaluationModal } from './SetEvaluationModal';
import { OrgReportHeader } from './OrgReportHeader';

interface EvaluationsViewProps {
  uid: string;
  profile: WorkspaceProfile;
  selectedMonth: string;
  guards: Guard[];
  sites: Site[];
  questions: EvaluationQuestion[];
  evaluations: OfficerEvaluation[];
  onLoadDefaultQuestions: () => Promise<void>;
  onCreateQuestion: (values: {
    prompt: string;
    category: string;
    type: EvaluationQuestionType;
    required: boolean;
    sortOrder: number;
    isActive: boolean;
  }) => Promise<void>;
  onUpdateQuestion: (
    questionId: string,
    values: {
      prompt: string;
      category: string;
      type: EvaluationQuestionType;
      required: boolean;
      sortOrder: number;
      isActive: boolean;
    },
  ) => Promise<void>;
  onDeleteQuestion: (question: EvaluationQuestion) => void;
  onCreateEvaluation: (payload: {
    guard: Guard;
    site: Site | null;
    title: string;
    periodLabel: string;
    dueDate: string;
    instructions: string;
    status: 'draft' | 'posted';
    questions: EvaluationQuestion[];
  }) => Promise<OfficerEvaluation>;
  onSetEvaluationStatus: (evaluationId: string, status: 'draft' | 'posted') => Promise<void>;
  onUpdateDraftItem: (
    evaluationId: string,
    itemId: string,
    input: {
      prompt: string;
      category: string;
      type: EvaluationQuestionType;
      required: boolean;
      sortOrder: number;
    },
  ) => Promise<void>;
  onSubmitResponse: (
    evaluation: OfficerEvaluation,
    respondentName: string,
    items: EvaluationItem[],
    existingSubmissions: EvaluationSubmissionWithAnswers[],
    closeAfterSubmit: boolean,
  ) => Promise<EvaluationSubmissionWithAnswers[]>;
  onReviewEvaluation: (evaluationId: string, reviewerNotes: string) => Promise<void>;
  onDeleteDraftEvaluation: (evaluation: OfficerEvaluation, itemIds: string[]) => void;
  onPublishShareLink: (evaluation: OfficerEvaluation, items: EvaluationItem[]) => Promise<string>;
  onRevokeShareLink: (evaluation: OfficerEvaluation, nextStatus: 'draft' | 'posted') => Promise<void>;
  onCloseForReview: (evaluation: OfficerEvaluation) => Promise<void>;
  onReopenForResponses: (evaluation: OfficerEvaluation) => Promise<void>;
  onSyncedAnonymousResponses: (
    evaluation: OfficerEvaluation,
    newlyImportedCount: number,
  ) => void;
  onJumpToGuards: () => void;
}

const STATUS_META: Record<EvaluationStatus, { text: string; label: string }> = {
  draft: { text: 'text-[#64748B]', label: 'Draft' },
  posted: { text: 'text-[#B45309]', label: 'Posted · Accepting Responses' },
  submitted: { text: 'text-[#1E3A5F]', label: 'Closed · Ready for Review' },
  reviewed: { text: 'text-[#15803D]', label: 'Reviewed · Locked' },
};

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Below exp.',
  3: 'Meets exp.',
  4: 'Strong',
  5: 'Excellent',
};

const TYPE_LABELS: Record<EvaluationQuestionType, string> = {
  rating: '1–5 Rating',
  yes_no: 'Yes / No',
  text: 'Written Response',
};

export function EvaluationsView({
  uid,
  profile,
  selectedMonth,
  guards,
  sites,
  questions,
  evaluations,
  onLoadDefaultQuestions,
  onCreateQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onCreateEvaluation,
  onSetEvaluationStatus,
  onUpdateDraftItem,
  onSubmitResponse,
  onReviewEvaluation,
  onDeleteDraftEvaluation,
  onPublishShareLink,
  onRevokeShareLink,
  onCloseForReview,
  onReopenForResponses,
  onSyncedAnonymousResponses,
  onJumpToGuards,
}: EvaluationsViewProps) {
  const [subTab, setSubTab] = useState<'evaluations' | 'questions'>('evaluations');
  const [statusFilter, setStatusFilter] = useState<'all' | EvaluationStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<EvaluationQuestion | null>(null);
  const [editingDraftItem, setEditingDraftItem] = useState<EvaluationItem | null>(null);

  const [setEvalOpen, setSetEvalOpen] = useState(false);
  const [loadingDefaults, setLoadingDefaults] = useState(false);

  // Active Evaluation Detail / Response State
  const [activeEvalId, setActiveEvalId] = useState<string | null>(null);
  const [activeItems, setActiveItems] = useState<EvaluationItem[]>([]);
  const [activeSubmissions, setActiveSubmissions] = useState<EvaluationSubmissionWithAnswers[]>([]);
  const [detailTab, setDetailTab] = useState<'summary' | 'responses' | 'respond'>('summary');
  const [loadingItems, setLoadingItems] = useState(false);
  const [respondentName, setRespondentName] = useState('');
  const [submitAnonymously, setSubmitAnonymously] = useState(false);
  const [closeAfterSubmit, setCloseAfterSubmit] = useState(false);
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Shareable Anonymous Link State
  const [sharingLink, setSharingLink] = useState(false);
  const [revokingLink, setRevokingLink] = useState(false);
  const [checkingSync, setCheckingSync] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const activeEval = useMemo(
    () => evaluations.find((ev) => ev.id === activeEvalId) || null,
    [evaluations, activeEvalId],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!activeEvalId) {
        setActiveItems([]);
        setActiveSubmissions([]);
        return;
      }
      setLoadingItems(true);
      setFormError(null);
      setSyncNotice(null);
      setCopiedLink(false);
      setSubmitAnonymously(false);
      setCloseAfterSubmit(false);
      try {
        const [items, privateSubs] = await Promise.all([
          fetchEvaluationItems(uid, activeEvalId),
          fetchPrivateEvaluationSubmissions(uid, activeEvalId),
        ]);
        if (cancelled) return;
        setActiveItems(items);
        setActiveSubmissions(privateSubs);

        const targetEval = evaluations.find((ev) => ev.id === activeEvalId);
        if (targetEval?.status === 'posted' && privateSubs.length === 0) {
          setDetailTab('summary');
        } else {
          setDetailTab('summary');
        }

        if (targetEval && targetEval.shareToken && targetEval.status !== 'reviewed') {
          const result = await syncAnonymousResponsesToWorkspace(
            uid,
            targetEval,
            items,
            privateSubs,
          );
          if (!cancelled) {
            setActiveSubmissions(result.submissions);
            if (result.newlyImportedCount > 0 && result.updatedEvaluation) {
              onSyncedAnonymousResponses(result.updatedEvaluation, result.newlyImportedCount);
              setSyncNotice(
                `Imported ${result.newlyImportedCount} new anonymous ${result.newlyImportedCount === 1 ? 'response' : 'responses'}.`,
              );
            }
          }
        }
      } catch {
        // Keep loaded items visible if background sync fails
      } finally {
        if (!cancelled) setLoadingItems(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
    // Only re-run when opening a different evaluation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, activeEvalId]);

  useEffect(() => {
    if (activeEval) {
      setRespondentName(profile.displayName);
      setReviewerNotes(activeEval.reviewerNotes || '');
    }
  }, [activeEval, profile.displayName]);

  const filteredEvaluations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return evaluations.filter((ev) => {
      if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
      if (q) {
        const hay = `${ev.guardName} ${ev.badgeNumber} ${ev.title} ${ev.periodLabel} ${ev.siteName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [evaluations, statusFilter, searchTerm]);

  const summaryCounts = useMemo(() => {
    const posted = evaluations.filter((e) => e.status === 'posted').length;
    const submitted = evaluations.filter((e) => e.status === 'submitted').length;
    const rated = evaluations.filter((e) => e.ratingCount > 0);
    const avgScore =
      rated.length > 0
        ? rated.reduce((acc, e) => acc + e.averageRating, 0) / rated.length
        : 0;
    return { posted, submitted, avgScore, ratedCount: rated.length };
  }, [evaluations]);

  function updateItemAnswer(
    itemId: string,
    patch: Partial<Pick<EvaluationItem, 'ratingValue' | 'yesNoValue' | 'textValue'>>,
  ) {
    setActiveItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
    );
  }

  async function handleSubmitResponse(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEval) return;
    setFormError(null);

    const finalRespondentName = submitAnonymously ? 'Anonymous' : respondentName.trim();
    if (!finalRespondentName) {
      setFormError('Enter the name of the person completing this evaluation, or choose anonymous.');
      return;
    }

    for (const item of activeItems) {
      if (!item.required) continue;
      if (item.type === 'rating' && (item.ratingValue < 1 || item.ratingValue > 5)) {
        setFormError(`Please select a 1–5 rating for: "${item.prompt}"`);
        return;
      }
      if (item.type === 'yes_no' && item.yesNoValue === 'unset') {
        setFormError(`Please choose Yes or No for: "${item.prompt}"`);
        return;
      }
      if (item.type === 'text' && !item.textValue.trim()) {
        setFormError(`Please enter a response for: "${item.prompt}"`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const updatedSubs = await onSubmitResponse(
        activeEval,
        finalRespondentName,
        activeItems,
        activeSubmissions,
        closeAfterSubmit,
      );
      setActiveSubmissions(updatedSubs);
      // Clear form inputs for the next in-app submission
      setActiveItems((prev) =>
        prev.map((it) => ({
          ...it,
          ratingValue: 0,
          yesNoValue: 'unset',
          textValue: '',
        })),
      );
      setCloseAfterSubmit(false);
      setDetailTab('summary');
    } catch {
      setFormError('Unable to submit evaluation response. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateShareLink() {
    if (!activeEval || activeItems.length === 0) return;
    setFormError(null);
    setSyncNotice(null);
    setSharingLink(true);
    try {
      await onPublishShareLink(activeEval, activeItems);
    } catch {
      setFormError('Could not create a shareable anonymous link. Please try again.');
    } finally {
      setSharingLink(false);
    }
  }

  async function handleCopyShareLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setFormError('Unable to copy automatically. Select the link text and copy it.');
    }
  }

  async function handleRefreshAnonymousResponses() {
    if (!activeEval || !activeEval.shareToken) return;
    setFormError(null);
    setSyncNotice(null);
    setCheckingSync(true);
    try {
      const result = await syncAnonymousResponsesToWorkspace(
        uid,
        activeEval,
        activeItems,
        activeSubmissions,
      );
      setActiveSubmissions(result.submissions);
      if (result.newlyImportedCount > 0 && result.updatedEvaluation) {
        onSyncedAnonymousResponses(result.updatedEvaluation, result.newlyImportedCount);
        setSyncNotice(
          `Imported ${result.newlyImportedCount} new anonymous ${result.newlyImportedCount === 1 ? 'response' : 'responses'}.`,
        );
      } else {
        setSyncNotice(
          result.submissions.length === 0
            ? 'No responses submitted yet.'
            : `Up to date · ${result.submissions.length} ${result.submissions.length === 1 ? 'response' : 'responses'} collected.`,
        );
      }
    } catch {
      setFormError('Could not check for new anonymous responses. Please try again.');
    } finally {
      setCheckingSync(false);
    }
  }

  async function handleRevokeLink(nextStatus: 'draft' | 'posted') {
    if (!activeEval || !activeEval.shareToken) return;
    setFormError(null);
    setSyncNotice(null);
    setRevokingLink(true);
    try {
      await onRevokeShareLink(activeEval, nextStatus);
      setCopiedLink(false);
    } catch {
      setFormError('Unable to revoke the shareable link. Please try again.');
    } finally {
      setRevokingLink(false);
    }
  }

  async function handleCloseResponses() {
    if (!activeEval) return;
    setFormError(null);
    setSyncNotice(null);
    setTogglingStatus(true);
    try {
      await onCloseForReview(activeEval);
      setDetailTab('summary');
    } catch {
      setFormError('Unable to close responses right now. Please try again.');
    } finally {
      setTogglingStatus(false);
    }
  }

  async function handleReopenResponses() {
    if (!activeEval) return;
    setFormError(null);
    setSyncNotice(null);
    setTogglingStatus(true);
    try {
      await onReopenForResponses(activeEval);
    } catch {
      setFormError('Unable to reopen responses right now. Please try again.');
    } finally {
      setTogglingStatus(false);
    }
  }

  async function handleReviewSubmit() {
    if (!activeEval) return;
    setSubmitting(true);
    try {
      await onReviewEvaluation(activeEval.id, reviewerNotes.trim());
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLoadDefaults() {
    setLoadingDefaults(true);
    try {
      await onLoadDefaultQuestions();
    } finally {
      setLoadingDefaults(false);
    }
  }

  function handleExportSummaryCsv() {
    downloadCsv(
      'watchledger-evaluations.csv',
      [
        'Officer',
        'Badge',
        'Evaluation Title',
        'Period',
        'Site',
        'Due Date',
        'Status',
        'Responses',
        'Average Rating (5)',
        'Latest Respondent',
        'Latest Submitted Date',
        'Reviewer Notes',
      ],
      filteredEvaluations.map((ev) => [
        ev.guardName,
        ev.badgeNumber,
        ev.title,
        ev.periodLabel,
        ev.siteName || 'All sites',
        ev.dueDate,
        ev.status,
        ev.responseCount ?? (ev.answeredCount > 0 ? 1 : 0),
        ev.ratingCount > 0 ? ev.averageRating.toFixed(2) : '',
        ev.respondentName,
        ev.submittedDate,
        ev.reviewerNotes,
      ]),
    );
  }

  function handleExportSingleEvaluationCsv(
    ev: OfficerEvaluation,
    items: EvaluationItem[],
    submissions: EvaluationSubmissionWithAnswers[],
  ) {
    if (submissions.length > 0) {
      downloadCsv(
        `evaluation-responses-${ev.badgeNumber.toLowerCase()}-${ev.dueDate}.csv`,
        [
          'Response #',
          'Responder',
          'Source',
          'Submitted Date',
          'Avg Rating (5)',
          ...items.map((it) => `Q${it.sortOrder}: ${it.prompt}`),
        ],
        submissions.map((sub, idx) => [
          idx + 1,
          sub.respondentName,
          sub.source === 'anonymous_link' ? 'Shareable Link' : 'In-App',
          sub.submittedDate,
          sub.ratingCount > 0 ? sub.averageRating.toFixed(2) : '',
          ...items.map((it) => {
            const ans = sub.answers[it.id];
            if (!ans) return '';
            if (it.type === 'rating') return ans.ratingValue > 0 ? `${ans.ratingValue}/5` : '';
            if (it.type === 'yes_no') return ans.yesNoValue === 'unset' ? '' : ans.yesNoValue.toUpperCase();
            return ans.textValue;
          }),
        ]),
      );
      return;
    }

    downloadCsv(
      `evaluation-${ev.badgeNumber.toLowerCase()}-${ev.dueDate}.csv`,
      ['Order', 'Category', 'Question', 'Type', 'Answer'],
      items.map((it) => {
        let answer = '';
        if (it.type === 'rating') answer = it.ratingValue > 0 ? `${it.ratingValue}/5` : '';
        else if (it.type === 'yes_no') answer = it.yesNoValue === 'unset' ? '' : it.yesNoValue.toUpperCase();
        else answer = it.textValue;
        return [it.sortOrder, it.category, it.prompt, TYPE_LABELS[it.type], answer];
      }),
    );
  }

  // ------------------------------------------------------------------
  // Detailed Evaluation View (Draft Edit / Posted Response / Review)
  // ------------------------------------------------------------------
  if (activeEval) {
    const st = STATUS_META[activeEval.status];
    const isDraft = activeEval.status === 'draft';
    const isPosted = activeEval.status === 'posted';
    const isSubmitted = activeEval.status === 'submitted';
    const isReviewed = activeEval.status === 'reviewed';
    const totalResponses =
      activeSubmissions.length > 0
        ? activeSubmissions.length
        : activeEval.responseCount ?? (activeEval.answeredCount > 0 ? 1 : 0);

    return (
      <div className="space-y-6 print-full">
        {/* Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
          <button
            type="button"
            onClick={() => setActiveEvalId(null)}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer self-start"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to evaluations</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleExportSingleEvaluationCsv(activeEval, activeItems, activeSubmissions)
              }
              disabled={activeItems.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F6F8FA] rounded-md cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F6F8FA] rounded-md cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>

            {isDraft && (
              <>
                <button
                  type="button"
                  onClick={() => onSetEvaluationStatus(activeEval.id, 'posted')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Post for Response</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteDraftEvaluation(
                      activeEval,
                      activeItems.map((i) => i.id),
                    );
                    setActiveEvalId(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Draft</span>
                </button>
              </>
            )}

            {isPosted && totalResponses > 0 && (
              <button
                type="button"
                disabled={togglingStatus}
                onClick={handleCloseResponses}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{togglingStatus ? 'Closing…' : 'Close & Review'}</span>
              </button>
            )}

            {isPosted && totalResponses === 0 && (
              <button
                type="button"
                disabled={revokingLink}
                onClick={() => {
                  if (activeEval.shareToken) {
                    void handleRevokeLink('draft');
                  } else {
                    void onSetEvaluationStatus(activeEval.id, 'draft');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#475569] bg-white border border-[#E2E8F0] hover:bg-[#F6F8FA] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>{revokingLink ? 'Returning…' : 'Return to Draft'}</span>
              </button>
            )}

            {isSubmitted && (
              <button
                type="button"
                disabled={togglingStatus}
                onClick={handleReopenResponses}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F6F8FA] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
              >
                <LockOpen className="w-3.5 h-3.5" />
                <span>{togglingStatus ? 'Reopening…' : 'Reopen Responses'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Evaluation Sheet */}
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden print-full">
          <div className="p-6 sm:p-8 border-b border-[#E2E8F0]">
            <OrgReportHeader
              profile={profile}
              reportCategory="Security Officer Evaluation"
            />
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
                  {activeEval.title}
                </h1>
                <p className="text-sm text-[#475569] mt-1">
                  {activeEval.guardName} ({activeEval.badgeNumber}) · {activeEval.periodLabel}
                  {activeEval.siteName ? ` · ${activeEval.siteName}` : ''}
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  Due {formatShortDate(activeEval.dueDate)}
                  {activeEval.submittedDate
                    ? ` · Latest response ${formatShortDate(activeEval.submittedDate)}`
                    : ''}
                </p>
                {activeEval.instructions && (
                  <p className="text-sm text-[#475569] mt-3 max-w-2xl leading-relaxed">
                    {activeEval.instructions}
                  </p>
                )}
              </div>

              <div className="sm:text-right shrink-0">
                <p className={`text-xs font-semibold ${st.text}`}>{st.label}</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-1">
                  {activeEval.ratingCount > 0 ? `${activeEval.averageRating.toFixed(2)} / 5` : '—'}
                </p>
                <p className="text-xs text-[#64748B] mt-0.5 tabular-nums flex sm:justify-end items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    {totalResponses} {totalResponses === 1 ? 'response' : 'responses'}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {/* Anonymous Shareable Link Panel */}
          {isPosted && (
            <div className="px-6 sm:px-8 py-4 bg-[#F8FAFC] border-b border-[#E2E8F0] no-print">
              {!activeEval.shareToken ? (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-[#1E3A5F]" />
                      <span>Anonymous Shareable Link</span>
                    </p>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Generate a link multiple officers or external supervisors can fill out anonymously without signing in.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCreateShareLink}
                    disabled={sharingLink || loadingItems || activeItems.length === 0}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{sharingLink ? 'Creating…' : 'Create Shareable Link'}</span>
                  </button>
                </div>
              ) : (
                (() => {
                  const shareUrl = buildShareableEvaluationUrl(activeEval.shareToken);
                  return (
                    <div className="space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <p className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                          <Link2 className="w-3.5 h-3.5 text-[#15803D]" />
                          <span>Anonymous Shareable Link · Open</span>
                        </p>
                        <p className="text-xs text-[#64748B]">
                          Accepts multiple anonymous responses · Responses are private to you
                        </p>
                      </div>
                      <div className="flex flex-col lg:flex-row lg:items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={shareUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          aria-label="Anonymous shareable evaluation link"
                          className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-white border border-[#CBD5E1] text-[#0F172A] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                        />
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyShareLink(shareUrl)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer whitespace-nowrap"
                          >
                            {copiedLink ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy Link</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={handleRefreshAnonymousResponses}
                            disabled={checkingSync}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${checkingSync ? 'animate-spin' : ''}`} />
                            <span>{checkingSync ? 'Checking…' : 'Refresh Responses'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeLink('posted')}
                            disabled={revokingLink}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <Link2Off className="w-3.5 h-3.5" />
                            <span>{revokingLink ? 'Revoking…' : 'Revoke Link'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          )}

          {/* Detail Sub-tabs for Posted / Submitted / Reviewed */}
          {!isDraft && !loadingItems && (
            <div className="px-6 sm:px-8 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 no-print">
              <div className="inline-flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-md">
                <button
                  type="button"
                  onClick={() => setDetailTab('summary')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    detailTab === 'summary'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Summary
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('responses')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    detailTab === 'responses'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Individual Responses ({activeSubmissions.length})
                </button>
                {isPosted && (
                  <button
                    type="button"
                    onClick={() => setDetailTab('respond')}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      detailTab === 'respond'
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Add Response
                  </button>
                )}
              </div>

              {syncNotice && (
                <p className="text-xs text-[#475569]">{syncNotice}</p>
              )}
            </div>
          )}

          {loadingItems ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              Loading evaluation…
            </div>
          ) : isDraft ? (
            <div className="divide-y divide-[#E2E8F0]">
              {activeItems.map((item, index) => (
                <div key={item.id} className="p-6 sm:px-8 space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs text-[#64748B]">
                        {String(index + 1).padStart(2, '0')}. {item.category} · {TYPE_LABELS[item.type]}
                        {item.required ? ' · Required' : ' · Optional'}
                      </p>
                      <p className="text-sm font-medium text-[#0F172A] leading-relaxed">
                        {item.prompt}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingDraftItem(item)}
                      className="p-1.5 text-[#475569] hover:bg-[#EEF2F6] rounded-md cursor-pointer shrink-0 no-print"
                      title="Edit question for this draft"
                      aria-label="Edit draft question"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-[#64748B]">
                    {item.type === 'rating'
                      ? 'Scale: 1 (Needs work) to 5 (Excellent)'
                      : item.type === 'yes_no'
                        ? 'Response format: Yes / No'
                        : 'Response format: Written answer'}
                  </p>
                </div>
              ))}
            </div>
          ) : detailTab === 'respond' && isPosted ? (
            <form onSubmit={handleSubmitResponse}>
              {formError && (
                <div className="mx-6 sm:mx-8 mt-6 p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md no-print">
                  {formError}
                </div>
              )}

              <div className="divide-y divide-[#E2E8F0]">
                {activeItems.map((item, index) => (
                  <div key={item.id} className="p-6 sm:px-8 space-y-3">
                    <div className="space-y-1">
                      <p className="text-xs text-[#64748B]">
                        {String(index + 1).padStart(2, '0')}. {item.category} · {TYPE_LABELS[item.type]}
                        {item.required ? ' · Required' : ' · Optional'}
                      </p>
                      <p className="text-sm font-medium text-[#0F172A] leading-relaxed">
                        {item.prompt}
                      </p>
                    </div>

                    {item.type === 'rating' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {[1, 2, 3, 4, 5].map((score) => {
                          const selected = item.ratingValue === score;
                          return (
                            <button
                              key={score}
                              type="button"
                              onClick={() => updateItemAnswer(item.id, { ratingValue: score })}
                              className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                                selected
                                  ? 'bg-[#1E3A5F] border-[#1E3A5F] text-white'
                                  : 'bg-white border-[#CBD5E1] text-[#0F172A] hover:bg-[#F6F8FA]'
                              }`}
                            >
                              <span className="font-mono mr-1.5">{score}</span>
                              <span>{RATING_LABELS[score]}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {item.type === 'yes_no' && (
                      <div className="inline-flex items-center gap-2 pt-1">
                        {(['yes', 'no'] as YesNoValue[]).map((val) => {
                          const selected = item.yesNoValue === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() => updateItemAnswer(item.id, { yesNoValue: val })}
                              className={`px-4 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer uppercase ${
                                selected
                                  ? val === 'yes'
                                    ? 'bg-[#15803D] border-[#15803D] text-white'
                                    : 'bg-[#B91C1C] border-[#B91C1C] text-white'
                                  : 'bg-white border-[#CBD5E1] text-[#0F172A] hover:bg-[#F6F8FA]'
                              }`}
                            >
                              {val}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {item.type === 'text' && (
                      <div className="pt-1">
                        <textarea
                          rows={3}
                          maxLength={SCHEMA_LIMITS.EVAL_ANSWER_MAX}
                          value={item.textValue}
                          onChange={(e) => updateItemAnswer(item.id, { textValue: e.target.value })}
                          placeholder="Write your response…"
                          className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F] resize-y"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="p-6 sm:px-8 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
                <div className="w-full sm:max-w-sm space-y-2.5">
                  <div>
                    <label className="block text-xs font-medium text-[#475569] mb-1.5">
                      Responder Name
                    </label>
                    <input
                      type="text"
                      value={submitAnonymously ? 'Anonymous' : respondentName}
                      maxLength={SCHEMA_LIMITS.GUARD_NAME_MAX}
                      onChange={(e) => setRespondentName(e.target.value)}
                      disabled={submitAnonymously}
                      placeholder="Supervisor or evaluating officer"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F] disabled:bg-[#F1F5F9] disabled:text-[#64748B]"
                      required={!submitAnonymously}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={submitAnonymously}
                      onChange={(e) => setSubmitAnonymously(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-[#CBD5E1] accent-[#1E3A5F]"
                    />
                    <span>Submit anonymously (do not record responder name)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={closeAfterSubmit}
                      onChange={(e) => setCloseAfterSubmit(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-[#CBD5E1] accent-[#1E3A5F]"
                    />
                    <span>Close evaluation for review after submitting</span>
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{submitting ? 'Submitting…' : 'Submit Response'}</span>
                </button>
              </div>
            </form>
          ) : detailTab === 'responses' ? (
            <div>
              {formError && (
                <div className="mx-6 sm:mx-8 mt-6 p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md no-print">
                  {formError}
                </div>
              )}
              {activeSubmissions.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-sm font-medium text-[#0F172A]">No responses received yet</p>
                  <p className="text-xs text-[#64748B] mt-1">
                    Share the anonymous link or click Add Response to record feedback.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {activeSubmissions.map((sub, subIdx) => (
                    <div key={sub.id} className="p-6 sm:px-8 space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#0F172A]">
                            {sub.respondentName === 'Anonymous'
                              ? `Anonymous Response #${activeSubmissions.length - subIdx}`
                              : sub.respondentName}
                          </p>
                          <p className="text-xs text-[#64748B] mt-0.5">
                            {formatShortDate(sub.submittedDate)} ·{' '}
                            {sub.source === 'anonymous_link' ? 'Shareable link' : 'In-app'}
                          </p>
                        </div>
                        <p className="font-mono text-sm font-semibold tabular-nums text-[#0F172A]">
                          {sub.ratingCount > 0 ? `${sub.averageRating.toFixed(2)} / 5` : '—'}
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 pt-1">
                        {activeItems.map((it, qIdx) => {
                          const ans = sub.answers[it.id];
                          let display = '—';
                          if (ans) {
                            if (it.type === 'rating' && ans.ratingValue > 0) {
                              display = `${ans.ratingValue} / 5 · ${RATING_LABELS[ans.ratingValue]}`;
                            } else if (it.type === 'yes_no' && ans.yesNoValue !== 'unset') {
                              display = ans.yesNoValue === 'yes' ? 'Yes' : 'No';
                            } else if (it.type === 'text' && ans.textValue.trim()) {
                              display = ans.textValue;
                            }
                          }
                          return (
                            <div
                              key={it.id}
                              className="pl-3 border-l border-[#E2E8F0] space-y-0.5"
                            >
                              <p className="text-xs text-[#64748B]">
                                {String(qIdx + 1).padStart(2, '0')}. {it.prompt}
                              </p>
                              <p className="text-sm text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                                {display}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Aggregated Summary View */
            <div>
              {formError && (
                <div className="mx-6 sm:mx-8 mt-6 p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md no-print">
                  {formError}
                </div>
              )}

              <div className="divide-y divide-[#E2E8F0]">
                {activeItems.map((item, index) => {
                  const itemAnswers = activeSubmissions
                    .map((s) => ({
                      sub: s,
                      ans: s.answers[item.id],
                    }))
                    .filter((x) => Boolean(x.ans));

                  return (
                    <div key={item.id} className="p-6 sm:px-8 space-y-3">
                      <div className="space-y-1">
                        <p className="text-xs text-[#64748B]">
                          {String(index + 1).padStart(2, '0')}. {item.category} · {TYPE_LABELS[item.type]}
                          {item.required ? ' · Required' : ' · Optional'}
                        </p>
                        <p className="text-sm font-medium text-[#0F172A] leading-relaxed">
                          {item.prompt}
                        </p>
                      </div>

                      {item.type === 'rating' && (() => {
                        const ratings = itemAnswers
                          .map((x) => x.ans.ratingValue)
                          .filter((v) => v >= 1 && v <= 5);
                        if (ratings.length === 0) {
                          return (
                            <p className="text-xs text-[#64748B]">
                              {item.ratingValue > 0
                                ? `${item.ratingValue} / 5 · ${RATING_LABELS[item.ratingValue]}`
                                : 'No ratings recorded yet'}
                            </p>
                          );
                        }
                        const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
                        return (
                          <div className="space-y-2 pt-1 max-w-lg">
                            <p className="font-mono text-sm font-semibold tabular-nums text-[#0F172A]">
                              {avg.toFixed(2)} / 5
                              <span className="ml-2 font-sans text-xs font-normal text-[#64748B]">
                                across {ratings.length} {ratings.length === 1 ? 'rating' : 'ratings'}
                              </span>
                            </p>
                            <div className="space-y-1">
                              {[5, 4, 3, 2, 1].map((score) => {
                                const count = ratings.filter((v) => v === score).length;
                                const pct = Math.round((count / ratings.length) * 100);
                                return (
                                  <div key={score} className="flex items-center gap-3 text-xs">
                                    <span className="w-4 font-mono tabular-nums text-[#475569]">
                                      {score}
                                    </span>
                                    <div className="flex-1 h-2 bg-[#EEF2F6] rounded overflow-hidden">
                                      <div
                                        className="h-full bg-[#1E3A5F]"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                    <span className="w-12 text-right font-mono tabular-nums text-[#64748B]">
                                      {count} ({pct}%)
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      {item.type === 'yes_no' && (() => {
                        const yesCount = itemAnswers.filter((x) => x.ans.yesNoValue === 'yes').length;
                        const noCount = itemAnswers.filter((x) => x.ans.yesNoValue === 'no').length;
                        const total = yesCount + noCount;
                        if (total === 0) {
                          return (
                            <p className="text-xs text-[#64748B]">
                              {item.yesNoValue === 'yes'
                                ? 'Yes'
                                : item.yesNoValue === 'no'
                                  ? 'No'
                                  : 'No answers recorded yet'}
                            </p>
                          );
                        }
                        const yesPct = Math.round((yesCount / total) * 100);
                        const noPct = 100 - yesPct;
                        return (
                          <div className="space-y-2 pt-1 max-w-lg">
                            <div className="flex items-center gap-4 text-xs font-medium">
                              <span className="text-[#15803D] font-mono tabular-nums">
                                Yes: {yesCount} ({yesPct}%)
                              </span>
                              <span className="text-[#B91C1C] font-mono tabular-nums">
                                No: {noCount} ({noPct}%)
                              </span>
                            </div>
                            <div className="h-2 bg-[#EEF2F6] rounded overflow-hidden flex">
                              <div className="h-full bg-[#15803D]" style={{ width: `${yesPct}%` }} />
                              <div className="h-full bg-[#B91C1C]" style={{ width: `${noPct}%` }} />
                            </div>
                          </div>
                        );
                      })()}

                      {item.type === 'text' && (() => {
                        const texts = itemAnswers.filter((x) => x.ans.textValue.trim().length > 0);
                        if (texts.length === 0) {
                          return (
                            <p className="text-xs text-[#64748B]">
                              {item.textValue || 'No written responses yet.'}
                            </p>
                          );
                        }
                        return (
                          <div className="space-y-2 pt-1">
                            {texts.map(({ sub, ans }) => (
                              <div
                                key={sub.id}
                                className="pl-3 border-l border-[#CBD5E1] py-0.5"
                              >
                                <p className="text-sm text-[#0F172A] leading-relaxed whitespace-pre-wrap">
                                  {ans.textValue}
                                </p>
                                <p className="text-xs text-[#64748B] mt-0.5">
                                  {sub.respondentName} · {formatShortDate(sub.submittedDate)}
                                </p>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>

              {/* Coordinator Review / Locked Record Section */}
              {(isSubmitted || isReviewed) && (
                <div className="p-6 sm:px-8 bg-[#F8FAFC] border-t border-[#E2E8F0] space-y-4">
                  <h2 className="font-display text-sm font-semibold text-[#0F172A]">
                    Coordinator Review Notes
                  </h2>
                  {isSubmitted ? (
                    <>
                      <textarea
                        rows={2}
                        maxLength={SCHEMA_LIMITS.EVAL_REVIEWER_NOTES_MAX}
                        value={reviewerNotes}
                        onChange={(e) => setReviewerNotes(e.target.value)}
                        placeholder="Add sign-off notes, follow-up action, or commendation before locking."
                        className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F] resize-none no-print"
                      />
                      <div className="flex justify-end no-print">
                        <button
                          type="button"
                          onClick={handleReviewSubmit}
                          disabled={submitting}
                          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-md cursor-pointer"
                        >
                          <Lock className="w-4 h-4" />
                          <span>{submitting ? 'Locking…' : 'Mark Reviewed & Lock'}</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-[#475569] leading-relaxed whitespace-pre-wrap">
                      {activeEval.reviewerNotes || 'Reviewed and filed with no additional remarks.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Edit Snapshotted Draft Question Modal */}
        <EvaluationQuestionModal
          open={editingDraftItem !== null}
          editingQuestion={
            editingDraftItem
              ? {
                  id: editingDraftItem.id,
                  ownerId: editingDraftItem.ownerId,
                  prompt: editingDraftItem.prompt,
                  category: editingDraftItem.category,
                  type: editingDraftItem.type,
                  required: editingDraftItem.required,
                  sortOrder: editingDraftItem.sortOrder,
                  isActive: true,
                }
              : null
          }
          nextSortOrder={activeItems.length + 1}
          titleOverride="Edit Draft Evaluation Question"
          hideActiveToggle
          onClose={() => setEditingDraftItem(null)}
          onSave={async (vals) => {
            if (!editingDraftItem) return;
            await onUpdateDraftItem(activeEval.id, editingDraftItem.id, {
              prompt: vals.prompt,
              category: vals.category,
              type: vals.type,
              required: vals.required,
              sortOrder: vals.sortOrder,
            });
            setActiveItems((prev) =>
              prev
                .map((it) =>
                  it.id === editingDraftItem.id
                    ? {
                        ...it,
                        prompt: vals.prompt,
                        category: vals.category,
                        type: vals.type,
                        required: vals.required,
                        sortOrder: vals.sortOrder,
                      }
                    : it,
                )
                .sort((a, b) => a.sortOrder - b.sortOrder),
            );
          }}
        />
      </div>
    );
  }

  // ------------------------------------------------------------------
  // Main Evaluations & Question Bank Workspace
  // ------------------------------------------------------------------
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Officer Evaluations
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Edit evaluation questions, post assessments for response, and record reviewed feedback
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-md">
            <button
              type="button"
              onClick={() => setSubTab('evaluations')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'evaluations'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Evaluations ({evaluations.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('questions')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'questions'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Question Bank ({questions.length})
            </button>
          </div>

          {subTab === 'evaluations' ? (
            <button
              type="button"
              onClick={() => setSetEvalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Set Evaluation</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingQuestion(null);
                setQuestionModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Question</span>
            </button>
          )}
        </div>
      </div>

      {subTab === 'evaluations' ? (
        <>
          {/* Compact KPI Strip */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
            <div className="p-5">
              <p className="text-xs font-medium text-[#64748B]">Posted · Awaiting Response</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#B45309] mt-1.5">
                {summaryCounts.posted}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#64748B]">Submitted · Needs Review</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#1E3A5F] mt-1.5">
                {summaryCounts.submitted}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#64748B]">Average Rating Score</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-1.5">
                {summaryCounts.ratedCount > 0
                  ? `${summaryCounts.avgScore.toFixed(2)} / 5`
                  : '—'}
              </p>
            </div>
          </div>

          {/* Search & Status Filter */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 sm:flex-initial min-w-[230px]">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search officer, period, or title…"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-md overflow-x-auto">
                {(['all', 'draft', 'posted', 'submitted', 'reviewed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer capitalize whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportSummaryCsv}
              disabled={filteredEvaluations.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F6F8FA] disabled:opacity-50 rounded-md cursor-pointer self-start lg:self-auto whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          </div>

          {/* Evaluations Table */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            {filteredEvaluations.length === 0 ? (
              <div className="p-12 text-center">
                <p className="font-display text-base font-medium text-[#0F172A]">
                  {evaluations.length === 0 ? 'No officer evaluations yet' : 'No matching evaluations'}
                </p>
                <p className="text-sm text-[#64748B] mt-1 mb-5">
                  {evaluations.length === 0
                    ? 'Configure your evaluation questions, then set and post an evaluation for any security officer.'
                    : 'Try adjusting your search or status filter.'}
                </p>
                {evaluations.length === 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSubTab('questions')}
                      className="px-4 py-2 text-sm font-medium text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F6F8FA] rounded-md cursor-pointer"
                    >
                      Edit Question Bank
                    </button>
                    <button
                      type="button"
                      onClick={() => setSetEvalOpen(true)}
                      className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer"
                    >
                      Set First Evaluation
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                      <th className="py-3 px-6 whitespace-nowrap">Officer</th>
                      <th className="py-3 px-4 whitespace-nowrap">Evaluation</th>
                      <th className="py-3 px-4 whitespace-nowrap">Due Date</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Responses</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Avg Rating</th>
                      <th className="py-3 px-4 whitespace-nowrap">Status</th>
                      <th className="py-3 px-6 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredEvaluations.map((ev) => {
                      const st = STATUS_META[ev.status];
                      const count =
                        ev.responseCount ?? (ev.answeredCount > 0 ? 1 : 0);
                      return (
                        <tr
                          key={ev.id}
                          onClick={() => setActiveEvalId(ev.id)}
                          className="hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-6 whitespace-nowrap">
                            <span className="font-medium text-[#0F172A]">{ev.guardName}</span>
                            <span className="ml-2 font-mono text-xs text-[#64748B]">
                              {ev.badgeNumber}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-[#0F172A]">{ev.title}</p>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              {ev.periodLabel}
                              {ev.siteName ? ` · ${ev.siteName}` : ''}
                              {ev.status === 'posted' && ev.shareToken ? ' · Share link open' : ''}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                            {formatShortDate(ev.dueDate)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                            {count} {count === 1 ? 'response' : 'responses'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold tabular-nums text-[#0F172A] whitespace-nowrap">
                            {ev.ratingCount > 0 ? `${ev.averageRating.toFixed(2)} / 5` : '—'}
                          </td>
                          <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${st.text}`}>
                            {st.label}
                          </td>
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            <span className="text-xs font-medium text-[#1E3A5F]">
                              {ev.status === 'posted' ? 'Open' : ev.status === 'submitted' ? 'Review' : 'Open'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Editable Question Bank */
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Evaluation Question Bank
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Update, reorder, activate, or remove questions. Changes apply to new evaluations without altering past submitted records.
              </p>
            </div>
            {questions.length === 0 && (
              <button
                type="button"
                onClick={handleLoadDefaults}
                disabled={loadingDefaults}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1E3A5F] bg-[#EEF2F6] hover:bg-[#E2E8F0] rounded-md cursor-pointer whitespace-nowrap self-start sm:self-auto"
              >
                <ListChecks className="w-4 h-4" />
                <span>{loadingDefaults ? 'Loading…' : 'Load Default Questions'}</span>
              </button>
            )}
          </div>

          {questions.length === 0 ? (
            <div className="p-12 text-center">
              <p className="font-display text-base font-medium text-[#0F172A]">
                No evaluation questions yet
              </p>
              <p className="text-sm text-[#64748B] mt-1 mb-5">
                Add your own evaluation criteria or load 6 standard security officer questions to edit.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleLoadDefaults}
                  disabled={loadingDefaults}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer"
                >
                  {loadingDefaults ? 'Loading…' : 'Load Default Questions'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuestion(null);
                    setQuestionModalOpen(true);
                  }}
                  className="px-4 py-2 text-sm font-medium text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F6F8FA] rounded-md cursor-pointer"
                >
                  Create Custom Question
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                    <th className="py-3 px-5 w-16">#</th>
                    <th className="py-3 px-4">Category &amp; Prompt</th>
                    <th className="py-3 px-4 whitespace-nowrap">Format</th>
                    <th className="py-3 px-4 whitespace-nowrap">Required</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {questions.map((q) => (
                    <tr key={q.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3.5 px-5 font-mono text-xs tabular-nums text-[#64748B]">
                        {q.sortOrder}
                      </td>
                      <td className="py-3.5 px-4 max-w-xl">
                        <p className="text-xs text-[#64748B] mb-0.5">{q.category}</p>
                        <p className="text-sm text-[#0F172A] leading-snug">{q.prompt}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#475569] whitespace-nowrap">
                        {TYPE_LABELS[q.type]}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#475569] whitespace-nowrap">
                        {q.required ? 'Yes' : 'Optional'}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${
                          q.isActive ? 'text-[#15803D]' : 'text-[#64748B]'
                        }`}
                      >
                        {q.isActive ? 'Active' : 'Inactive'}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuestion(q);
                              setQuestionModalOpen(true);
                            }}
                            className="p-1.5 text-[#475569] hover:bg-[#EEF2F6] rounded-md cursor-pointer"
                            title="Edit question"
                            aria-label="Edit question"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteQuestion(q)}
                            className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                            title="Delete question"
                            aria-label="Delete question"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Question Template Create/Edit Modal */}
      <EvaluationQuestionModal
        open={questionModalOpen}
        editingQuestion={editingQuestion}
        nextSortOrder={
          questions.length > 0 ? Math.max(...questions.map((q) => q.sortOrder)) + 1 : 1
        }
        existingCategories={Array.from(new Set(questions.map((q) => q.category)))}
        allowSaveAndAddAnother
        onClose={() => {
          setQuestionModalOpen(false);
          setEditingQuestion(null);
        }}
        onSave={async (vals) => {
          if (editingQuestion) {
            await onUpdateQuestion(editingQuestion.id, vals);
          } else {
            await onCreateQuestion(vals);
          }
        }}
      />

      {/* Set & Post Evaluation Modal */}
      <SetEvaluationModal
        open={setEvalOpen}
        guards={guards}
        sites={sites}
        questions={questions}
        selectedMonth={selectedMonth}
        onClose={() => setSetEvalOpen(false)}
        onCreate={async (payload) => {
          const created = await onCreateEvaluation(payload);
          setActiveEvalId(created.id);
        }}
        onJumpToQuestions={() => setSubTab('questions')}
        onJumpToGuards={onJumpToGuards}
      />
    </div>
  );
}
