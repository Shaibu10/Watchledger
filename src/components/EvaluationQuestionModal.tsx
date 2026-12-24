import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Gauge,
  CheckSquare,
  MessageSquareText,
  Minus,
  Plus,
  Check,
  Eye,
} from 'lucide-react';
import {
  SCHEMA_LIMITS,
  type EvaluationQuestion,
  type EvaluationQuestionType,
} from '../types/ledger';

interface EvaluationQuestionModalProps {
  open: boolean;
  editingQuestion: EvaluationQuestion | null;
  nextSortOrder: number;
  existingCategories?: string[];
  allowSaveAndAddAnother?: boolean;
  titleOverride?: string;
  hideActiveToggle?: boolean;
  onClose: () => void;
  onSave: (values: {
    prompt: string;
    category: string;
    type: EvaluationQuestionType;
    required: boolean;
    sortOrder: number;
    isActive: boolean;
  }) => Promise<void>;
}

const DEFAULT_CATEGORIES = [
  'Punctuality & Attendance',
  'Invigilation & Vigilance',
  'Appearance & Conduct',
  'Compliance',
  'Reporting',
  'Summary Feedback',
];

const FORMAT_OPTIONS: {
  value: EvaluationQuestionType;
  label: string;
  description: string;
  icon: typeof Gauge;
}[] = [
  {
    value: 'rating',
    label: '1–5 Rating',
    description: 'Score from Needs work to Excellent',
    icon: Gauge,
  },
  {
    value: 'yes_no',
    label: 'Yes / No',
    description: 'Quick compliance or protocol check',
    icon: CheckSquare,
  },
  {
    value: 'text',
    label: 'Written Response',
    description: 'Open-ended feedback or remarks',
    icon: MessageSquareText,
  },
];

const STARTER_PROMPTS: {
  category: string;
  type: EvaluationQuestionType;
  prompt: string;
}[] = [
  {
    category: 'Punctuality & Attendance',
    type: 'rating',
    prompt: 'Arrives on time, attends pre-shift briefing, and remains at assigned post.',
  },
  {
    category: 'Invigilation & Vigilance',
    type: 'rating',
    prompt: 'Actively monitors the hall and responds promptly to anomalies or candidate inquiries.',
  },
  {
    category: 'Compliance',
    type: 'yes_no',
    prompt: 'Followed all ID verification, access control, and handover sign-off procedures?',
  },
  {
    category: 'Summary Feedback',
    type: 'text',
    prompt: 'Note any commendations, concerns, or coaching suggestions for this officer.',
  },
];

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Below exp.',
  3: 'Meets exp.',
  4: 'Strong',
  5: 'Excellent',
};

export function EvaluationQuestionModal({
  open,
  editingQuestion,
  nextSortOrder,
  existingCategories = [],
  allowSaveAndAddAnother = false,
  titleOverride,
  hideActiveToggle = false,
  onClose,
  onSave,
}: EvaluationQuestionModalProps) {
  const [prompt, setPrompt] = useState('');
  const [category, setCategory] = useState('Invigilation & Vigilance');
  const [type, setType] = useState<EvaluationQuestionType>('rating');
  const [required, setRequired] = useState(true);
  const [sortOrder, setSortOrder] = useState(String(nextSortOrder));
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingAction, setSavingAction] = useState<'close' | 'another' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const promptRef = useRef<HTMLTextAreaElement | null>(null);

  const categoryChoices = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of [...existingCategories, ...DEFAULT_CATEGORIES]) {
      const trimmed = c.trim();
      const key = trimmed.toLowerCase();
      if (!trimmed || seen.has(key)) continue;
      seen.add(key);
      list.push(trimmed);
    }
    return list.slice(0, 8);
  }, [existingCategories]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPromptError(null);
    setCategoryError(null);
    setSavedBanner(null);
    setSavingAction(null);

    if (editingQuestion) {
      setPrompt(editingQuestion.prompt);
      setCategory(editingQuestion.category);
      setType(editingQuestion.type);
      setRequired(editingQuestion.required);
      setSortOrder(String(editingQuestion.sortOrder));
      setIsActive(editingQuestion.isActive);
    } else {
      setPrompt('');
      setCategory(existingCategories[0]?.trim() || 'Invigilation & Vigilance');
      setType('rating');
      setRequired(true);
      setSortOrder(String(nextSortOrder));
      setIsActive(true);
    }

    const timer = window.setTimeout(() => {
      promptRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
    // Intentionally initialize only when modal opens or edited question changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingQuestion]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const parsedOrder = parseInt(sortOrder, 10);
  const displayOrderNumber = Number.isNaN(parsedOrder) ? 0 : Math.max(0, Math.min(1000, parsedOrder));
  const promptRemaining = SCHEMA_LIMITS.EVAL_PROMPT_MAX - prompt.length;

  function stepSortOrder(delta: number) {
    const base = Number.isNaN(parsedOrder) ? 0 : parsedOrder;
    const next = Math.max(0, Math.min(1000, base + delta));
    setSortOrder(String(next));
  }

  function applyStarter(starter: {
    category: string;
    type: EvaluationQuestionType;
    prompt: string;
  }) {
    setCategory(starter.category);
    setType(starter.type);
    setPrompt(starter.prompt);
    setPromptError(null);
    setCategoryError(null);
    promptRef.current?.focus();
  }

  async function saveQuestion(mode: 'close' | 'another') {
    setError(null);
    setPromptError(null);
    setCategoryError(null);
    setSavedBanner(null);

    let invalid = false;
    if (!prompt.trim()) {
      setPromptError('Enter the question officers or supervisors will answer.');
      invalid = true;
    }
    if (!category.trim()) {
      setCategoryError('Enter or select a category name.');
      invalid = true;
    }
    const orderNum = parseInt(sortOrder, 10);
    if (Number.isNaN(orderNum) || orderNum < 0 || orderNum > 1000) {
      setError('Display order must be a whole number between 0 and 1000.');
      invalid = true;
    }
    if (invalid) return;

    setSaving(true);
    setSavingAction(mode);
    try {
      await onSave({
        prompt: prompt.trim(),
        category: category.trim(),
        type,
        required,
        sortOrder: orderNum,
        isActive,
      });

      if (mode === 'another') {
        setPrompt('');
        setSortOrder(String(Math.min(1000, orderNum + 1)));
        setSavedBanner('Question saved. Ready to add the next one.');
        window.setTimeout(() => promptRef.current?.focus(), 20);
      } else {
        onClose();
      }
    } catch {
      setError('Could not save question. Please check your connection and try again.');
    } finally {
      setSaving(false);
      setSavingAction(null);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void saveQuestion('close');
  }

  const isCreating = !editingQuestion;
  const showAddAnother = isCreating && allowSaveAndAddAnother;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="eval-q-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="bg-white border border-[#E2E8F0] rounded-lg max-w-2xl w-full max-h-[90vh] shadow-xl flex flex-col overflow-hidden">
        {/* Sticky Header */}
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2
              id="eval-q-modal-title"
              className="font-display text-lg font-semibold text-[#0F172A]"
            >
              {titleOverride ||
                (editingQuestion ? 'Edit Evaluation Question' : 'Add Evaluation Question')}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {editingQuestion
                ? 'Updates apply to future evaluations without altering past responses.'
                : 'Define the question, choose how responders answer, and preview it before saving.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] p-1.5 rounded-md cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          {/* Scrollable Body */}
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {error && (
              <div className="p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                {error}
              </div>
            )}

            {savedBanner && (
              <div className="p-3 text-xs text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-md flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{savedBanner}</span>
              </div>
            )}

            {/* Response Format Selector */}
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-[#0F172A]">Response Format</legend>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {FORMAT_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = type === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setType(opt.value)}
                      className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1E3A5F] bg-[#F1F5F9]'
                          : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                          <Icon
                            className={`w-3.5 h-3.5 ${active ? 'text-[#1E3A5F]' : 'text-[#64748B]'}`}
                          />
                          <span>{opt.label}</span>
                        </span>
                        <span
                          className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                            active ? 'border-[#1E3A5F] bg-[#1E3A5F]' : 'border-[#CBD5E1]'
                          }`}
                        >
                          {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] leading-snug">{opt.description}</p>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Question Prompt */}
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <label
                  htmlFor="eval-q-prompt"
                  className="text-xs font-semibold text-[#0F172A]"
                >
                  Question Prompt
                </label>
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    promptRemaining < 40 ? 'text-[#B45309]' : 'text-[#64748B]'
                  }`}
                >
                  {prompt.length} / {SCHEMA_LIMITS.EVAL_PROMPT_MAX}
                </span>
              </div>
              <textarea
                id="eval-q-prompt"
                ref={promptRef}
                value={prompt}
                rows={3}
                maxLength={SCHEMA_LIMITS.EVAL_PROMPT_MAX}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  if (promptError) setPromptError(null);
                  if (savedBanner) setSavedBanner(null);
                }}
                placeholder="Write a clear, observable question for evaluating the security officer."
                className={`w-full px-3 py-2.5 text-sm border rounded-md focus:outline-none resize-y leading-relaxed ${
                  promptError
                    ? 'border-[#DC2626] focus:border-[#DC2626]'
                    : 'border-[#CBD5E1] focus:border-[#1E3A5F]'
                }`}
              />
              {promptError && <p className="text-xs text-[#B91C1C]">{promptError}</p>}

              {isCreating && !prompt.trim() && (
                <div className="pt-1.5 space-y-1.5">
                  <p className="text-[11px] font-medium text-[#64748B]">Quick starter prompts:</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {STARTER_PROMPTS.map((st) => (
                      <button
                        key={st.prompt}
                        type="button"
                        onClick={() => applyStarter(st)}
                        className="text-left px-2.5 py-2 text-[11px] text-[#334155] bg-[#F8FAFC] hover:bg-[#EEF2F6] border border-[#E2E8F0] rounded-md transition-colors cursor-pointer leading-snug"
                      >
                        <span className="font-medium text-[#1E3A5F] block mb-0.5">
                          {st.category} ·{' '}
                          {st.type === 'rating'
                            ? '1–5 Rating'
                            : st.type === 'yes_no'
                              ? 'Yes / No'
                              : 'Written'}
                        </span>
                        <span className="line-clamp-2">{st.prompt}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Category & Display Order */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="eval-q-category"
                  className="text-xs font-semibold text-[#0F172A] block"
                >
                  Category
                </label>
                <input
                  id="eval-q-category"
                  type="text"
                  value={category}
                  maxLength={SCHEMA_LIMITS.EVAL_CATEGORY_MAX}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    if (categoryError) setCategoryError(null);
                  }}
                  placeholder="e.g., Punctuality & Attendance"
                  className={`w-full px-3 py-2 text-sm border rounded-md focus:outline-none ${
                    categoryError
                      ? 'border-[#DC2626] focus:border-[#DC2626]'
                      : 'border-[#CBD5E1] focus:border-[#1E3A5F]'
                  }`}
                />
                {categoryError && <p className="text-xs text-[#B91C1C]">{categoryError}</p>}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {categoryChoices.map((choice) => {
                    const selected = category.trim().toLowerCase() === choice.toLowerCase();
                    return (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => {
                          setCategory(choice);
                          setCategoryError(null);
                        }}
                        className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#1E3A5F] border-[#1E3A5F] text-white'
                            : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
                        }`}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="eval-q-order"
                  className="text-xs font-semibold text-[#0F172A] block"
                >
                  Display Order
                </label>
                <div className="flex items-stretch">
                  <button
                    type="button"
                    onClick={() => stepSortOrder(-1)}
                    className="px-2.5 border border-r-0 border-[#CBD5E1] rounded-l-md bg-[#F8FAFC] hover:bg-[#EEF2F6] text-[#475569] cursor-pointer"
                    aria-label="Decrease display order"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    id="eval-q-order"
                    type="number"
                    min="0"
                    max="1000"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="w-full px-2 py-2 text-center text-sm font-mono tabular-nums border border-[#CBD5E1] focus:outline-none focus:border-[#1E3A5F]"
                  />
                  <button
                    type="button"
                    onClick={() => stepSortOrder(1)}
                    className="px-2.5 border border-l-0 border-[#CBD5E1] rounded-r-md bg-[#F8FAFC] hover:bg-[#EEF2F6] text-[#475569] cursor-pointer"
                    aria-label="Increase display order"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Lower numbers appear first on the form.
                </p>
              </div>
            </div>

            {/* Settings */}
            <div
              className={`grid grid-cols-1 ${!hideActiveToggle ? 'sm:grid-cols-2' : ''} gap-3`}
            >
              <label className="flex items-start gap-2.5 p-3 border border-[#E2E8F0] rounded-md hover:bg-[#F8FAFC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={required}
                  onChange={(e) => setRequired(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#1E3A5F] shrink-0"
                />
                <span>
                  <span className="block text-xs font-semibold text-[#0F172A]">
                    Required question
                  </span>
                  <span className="block text-[11px] text-[#64748B] mt-0.5">
                    Responders must answer before submitting.
                  </span>
                </span>
              </label>

              {!hideActiveToggle && (
                <label className="flex items-start gap-2.5 p-3 border border-[#E2E8F0] rounded-md hover:bg-[#F8FAFC] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-[#1E3A5F] shrink-0"
                  />
                  <span>
                    <span className="block text-xs font-semibold text-[#0F172A]">
                      Active in question bank
                    </span>
                    <span className="block text-[11px] text-[#64748B] mt-0.5">
                      Pre-selected when creating new evaluations.
                    </span>
                  </span>
                </label>
              )}
            </div>

            {/* Live Responder Preview */}
            <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
              <div className="px-4 py-2 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                <Eye className="w-3.5 h-3.5" />
                <span>Responder Preview</span>
              </div>
              <div className="p-4 space-y-2.5 bg-white">
                <p className="text-xs text-[#64748B]">
                  {String(displayOrderNumber).padStart(2, '0')}.{' '}
                  {category.trim() || 'Category'} · {required ? 'Required' : 'Optional'}
                </p>
                <p className="text-sm font-medium text-[#0F172A] leading-relaxed">
                  {prompt.trim() || 'Your question prompt will appear here.'}
                </p>

                {type === 'rating' && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[1, 2, 3, 4, 5].map((score) => (
                      <span
                        key={score}
                        className="px-2.5 py-1.5 text-[11px] font-medium text-[#475569] bg-[#F8FAFC] border border-[#CBD5E1] rounded"
                      >
                        <span className="font-mono mr-1">{score}</span>
                        {RATING_LABELS[score]}
                      </span>
                    ))}
                  </div>
                )}

                {type === 'yes_no' && (
                  <div className="inline-flex items-center gap-2 pt-1">
                    <span className="px-4 py-1.5 text-[11px] font-medium uppercase text-[#475569] bg-[#F8FAFC] border border-[#CBD5E1] rounded">
                      Yes
                    </span>
                    <span className="px-4 py-1.5 text-[11px] font-medium uppercase text-[#475569] bg-[#F8FAFC] border border-[#CBD5E1] rounded">
                      No
                    </span>
                  </div>
                )}

                {type === 'text' && (
                  <div className="pt-1">
                    <div className="h-14 w-full border border-[#CBD5E1] rounded-md bg-[#F8FAFC] px-3 py-2 text-xs text-[#94A3B8]">
                      Write your feedback here…
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {showAddAnother && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveQuestion('another')}
                  className="px-4 py-2 text-sm font-medium text-[#1E3A5F] bg-white border border-[#CBD5E1] hover:bg-[#EEF2F6] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                >
                  {savingAction === 'another' ? 'Saving…' : 'Save & Add Another'}
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
              >
                {savingAction === 'close'
                  ? 'Saving…'
                  : editingQuestion
                    ? 'Save Changes'
                    : 'Add Question'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
