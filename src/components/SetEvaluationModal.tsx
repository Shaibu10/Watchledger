import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { format, addDays } from 'date-fns';
import {
  SCHEMA_LIMITS,
  type EvaluationQuestion,
  type Guard,
  type Site,
} from '../types/ledger';
import { formatMonthLabel, getCurrentMonthKey } from '../lib/calculations';

interface SetEvaluationModalProps {
  open: boolean;
  guards: Guard[];
  sites: Site[];
  questions: EvaluationQuestion[];
  selectedMonth: string;
  onClose: () => void;
  onCreate: (payload: {
    guard: Guard;
    site: Site | null;
    title: string;
    periodLabel: string;
    dueDate: string;
    instructions: string;
    status: 'draft' | 'posted';
    questions: EvaluationQuestion[];
  }) => Promise<void>;
  onJumpToQuestions: () => void;
  onJumpToGuards: () => void;
}

export function SetEvaluationModal({
  open,
  guards,
  sites,
  questions,
  selectedMonth,
  onClose,
  onCreate,
  onJumpToQuestions,
  onJumpToGuards,
}: SetEvaluationModalProps) {
  const activeGuards = useMemo(() => guards.filter((g) => g.status === 'active'), [guards]);
  const activeSites = useMemo(() => sites.filter((s) => s.isActive), [sites]);
  const activeQuestions = useMemo(
    () => questions.filter((q) => q.isActive),
    [questions],
  );

  const [guardId, setGuardId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [title, setTitle] = useState('');
  const [periodLabel, setPeriodLabel] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [instructions, setInstructions] = useState('');
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const defaultPeriod = formatMonthLabel(selectedMonth || getCurrentMonthKey());
    setGuardId(activeGuards[0]?.id || '');
    setSiteId('');
    setPeriodLabel(defaultPeriod);
    setTitle(`${defaultPeriod} Officer Evaluation`);
    setDueDate(format(addDays(new Date(), 7), 'yyyy-MM-dd'));
    setInstructions(
      'Review performance across assigned invigilation shifts and provide factual, constructive feedback.',
    );
    setSelectedQuestionIds(activeQuestions.map((q) => q.id));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const missingPrereqs = activeGuards.length === 0 || activeQuestions.length === 0;

  function toggleQuestion(id: string) {
    setSelectedQuestionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function submitWithStatus(status: 'draft' | 'posted') {
    setError(null);
    const guard = guards.find((g) => g.id === guardId);
    if (!guard) {
      setError('Select a security officer to evaluate.');
      return;
    }
    if (!title.trim() || !periodLabel.trim()) {
      setError('Enter both an evaluation title and review period.');
      return;
    }
    if (!SCHEMA_LIMITS.DATE_PATTERN.test(dueDate)) {
      setError('Choose a valid response due date.');
      return;
    }
    const chosenQuestions = activeQuestions.filter((q) => selectedQuestionIds.includes(q.id));
    if (chosenQuestions.length === 0) {
      setError('Select at least one evaluation question.');
      return;
    }

    const site = siteId ? sites.find((s) => s.id === siteId) || null : null;

    setSaving(true);
    try {
      await onCreate({
        guard,
        site,
        title: title.trim(),
        periodLabel: periodLabel.trim(),
        dueDate,
        instructions: instructions.trim(),
        status,
        questions: chosenQuestions,
      });
      onClose();
    } catch {
      setError('Could not save this evaluation. Please verify the details and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="set-eval-modal-title"
    >
      <div className="bg-white border border-[#E2E8F0] rounded-lg max-w-2xl w-full shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between shrink-0">
          <h2 id="set-eval-modal-title" className="font-display text-lg font-semibold text-[#0F172A]">
            Set Officer Evaluation
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#64748B] hover:text-[#0F172A] p-1 rounded-md cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {missingPrereqs ? (
          <div className="p-6 space-y-4">
            <p className="text-sm text-[#475569] leading-relaxed">
              Before setting an evaluation, ensure you have at least one active security guard and at least one active evaluation question in your question bank.
            </p>
            <div className="flex flex-wrap gap-3">
              {activeGuards.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToGuards();
                  }}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer"
                >
                  Add Active Guard
                </button>
              )}
              {activeQuestions.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToQuestions();
                  }}
                  className="px-4 py-2 text-sm font-medium text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F6F8FA] rounded-md cursor-pointer"
                >
                  Configure Evaluation Questions
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-5 overflow-y-auto">
            {error && (
              <div className="p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Security Officer
                </label>
                <select
                  value={guardId}
                  onChange={(e) => setGuardId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
                >
                  {activeGuards.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.fullName} ({g.badgeNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Site / Post (Optional)
                </label>
                <select
                  value={siteId}
                  onChange={(e) => setSiteId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
                >
                  <option value="">All assigned sites</option>
                  {activeSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Evaluation Title
                </label>
                <input
                  type="text"
                  value={title}
                  maxLength={SCHEMA_LIMITS.EVAL_TITLE_MAX}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Response Due Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Review Period
                </label>
                <input
                  type="text"
                  value={periodLabel}
                  maxLength={SCHEMA_LIMITS.EVAL_PERIOD_MAX}
                  onChange={(e) => setPeriodLabel(e.target.value)}
                  placeholder="e.g., December 2026 or Q4 2026"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Instructions for Responder
                </label>
                <input
                  type="text"
                  value={instructions}
                  maxLength={SCHEMA_LIMITS.EVAL_INSTRUCTIONS_MAX}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                />
              </div>
            </div>

            {/* Question Selection Snapshot */}
            <div className="border-t border-[#E2E8F0] pt-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-medium text-[#0F172A]">
                    Included Questions ({selectedQuestionIds.length} of {activeQuestions.length})
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Questions are snapshotted onto this evaluation so later edits do not alter history.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedQuestionIds(
                      selectedQuestionIds.length === activeQuestions.length
                        ? []
                        : activeQuestions.map((q) => q.id),
                    )
                  }
                  className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {selectedQuestionIds.length === activeQuestions.length ? 'Clear all' : 'Select all'}
                </button>
              </div>

              <div className="border border-[#E2E8F0] rounded-md divide-y divide-[#E2E8F0] max-h-60 overflow-y-auto">
                {activeQuestions.map((q) => {
                  const checked = selectedQuestionIds.includes(q.id);
                  const typeLabel =
                    q.type === 'rating' ? '1–5 rating' : q.type === 'yes_no' ? 'Yes / No' : 'Text';
                  return (
                    <label
                      key={q.id}
                      className="flex items-start gap-3 px-4 py-3 hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleQuestion(q.id)}
                        className="mt-0.5 w-4 h-4 accent-[#1E3A5F] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-[#0F172A] leading-snug">{q.prompt}</p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          {q.category} · {typeLabel}
                          {q.required ? ' · Required' : ' · Optional'}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {!missingPrereqs && (
          <div className="px-6 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] bg-white rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => submitWithStatus('draft')}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#0F172A] border border-[#CBD5E1] bg-white hover:bg-[#F6F8FA] disabled:opacity-60 rounded-md cursor-pointer"
            >
              Save as Draft
            </button>
            <button
              type="button"
              onClick={() => submitWithStatus('posted')}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer"
            >
              {saving ? 'Posting…' : 'Post for Response'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
