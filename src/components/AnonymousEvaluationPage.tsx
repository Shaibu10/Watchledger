import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, AlertTriangle } from 'lucide-react';
import {
  SCHEMA_LIMITS,
  type PublicEvaluation,
  type PublicEvaluationItem,
  type YesNoValue,
} from '../types/ledger';
import { formatShortDate } from '../lib/calculations';
import {
  fetchPublicEvaluationBundle,
  submitAnonymousEvaluationResponse,
} from '../services/publicEvaluationService';

interface AnonymousEvaluationPageProps {
  token: string;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Below exp.',
  3: 'Meets exp.',
  4: 'Strong',
  5: 'Excellent',
};

export function AnonymousEvaluationPage({ token }: AnonymousEvaluationPageProps) {
  const [loading, setLoading] = useState(true);
  const [evaluation, setEvaluation] = useState<PublicEvaluation | null>(null);
  const [items, setItems] = useState<PublicEvaluationItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedNow, setSubmittedNow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const bundle = await fetchPublicEvaluationBundle(token);
        if (cancelled) return;
        if (!bundle) {
          setLoadError('This evaluation link is invalid, expired, or has been revoked.');
          return;
        }
        setEvaluation(bundle.evaluation);
        setItems(bundle.items);
      } catch {
        if (!cancelled) {
          setLoadError('Unable to load this evaluation right now. Please check your connection and try again.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  function updateItem(
    itemId: string,
    patch: Partial<Pick<PublicEvaluationItem, 'ratingValue' | 'yesNoValue' | 'textValue'>>,
  ) {
    setItems((prev) => prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!evaluation) return;
    setFormError(null);

    for (const item of items) {
      if (!item.required) continue;
      if (item.type === 'rating' && (item.ratingValue < 1 || item.ratingValue > 5)) {
        setFormError(`Please select a rating (1–5) for: "${item.prompt}"`);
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
      await submitAnonymousEvaluationResponse(token, evaluation.ownerId, items);
      setSubmittedNow(true);
    } catch {
      setFormError(
        'Could not submit your response. This evaluation link may have been closed.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleStartAnotherResponse() {
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        ratingValue: 0,
        yesNoValue: 'unset',
        textValue: '',
      })),
    );
    setFormError(null);
    setSubmittedNow(false);
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F8FA] flex items-center justify-center p-6">
        <p className="text-sm text-[#64748B]">Loading evaluation form…</p>
      </div>
    );
  }

  if (loadError || !evaluation) {
    return (
      <div className="min-h-screen bg-[#F6F8FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-lg p-8 text-center">
          <AlertTriangle className="w-6 h-6 text-[#B45309] mx-auto mb-3" />
          <h1 className="font-display text-lg font-semibold text-[#0F172A] mb-2">
            Link unavailable
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed">
            {loadError || 'This evaluation link could not be found.'}
          </p>
        </div>
      </div>
    );
  }

  if (submittedNow) {
    return (
      <div className="min-h-screen bg-[#F6F8FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-lg p-8 text-center">
          <CheckCircle2 className="w-8 h-8 text-[#15803D] mx-auto mb-3" />
          <h1 className="font-display text-xl font-semibold text-[#0F172A] mb-2">
            Anonymous response submitted
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed mb-4">
            Your anonymous evaluation for {evaluation.guardName} has been recorded securely. No name, email, or account information was collected, and other responders cannot view your answers.
          </p>
          <p className="text-xs text-[#64748B] mb-6">
            {evaluation.organizationName} · {evaluation.periodLabel}
          </p>
          <button
            type="button"
            onClick={handleStartAnotherResponse}
            className="inline-flex items-center justify-center px-4 py-2 text-xs font-medium text-[#1E3A5F] bg-[#EEF2F6] hover:bg-[#E2E8F0] rounded-md cursor-pointer"
          >
            Submit another response
          </button>
        </div>
      </div>
    );
  }

  if (evaluation.status === 'submitted') {
    return (
      <div className="min-h-screen bg-[#F6F8FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-lg p-8 text-center">
          <CheckCircle2 className="w-8 h-8 text-[#15803D] mx-auto mb-3" />
          <h1 className="font-display text-xl font-semibold text-[#0F172A] mb-2">
            Link closed
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed mb-4">
            This evaluation link is no longer accepting new responses.
          </p>
          <p className="text-xs text-[#64748B]">
            {evaluation.organizationName} · {evaluation.periodLabel}
          </p>
        </div>
      </div>
    );
  }

  if (evaluation.status === 'closed') {
    return (
      <div className="min-h-screen bg-[#F6F8FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-lg p-8 text-center">
          <Lock className="w-7 h-7 text-[#64748B] mx-auto mb-3" />
          <h1 className="font-display text-lg font-semibold text-[#0F172A] mb-2">
            Evaluation closed
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed">
            This evaluation form is no longer accepting responses. Contact your coordinator if you believe this is a mistake.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F8FA] py-8 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Minimal Brand Header */}
        <div className="flex items-center justify-between px-1">
          <span className="font-display text-base font-bold tracking-tight text-[#0F172A]">
            {evaluation.organizationName}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1E3A5F]" />
            <span>Anonymous submission</span>
          </span>
        </div>

        {/* Form Card */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden"
        >
          <div className="p-6 sm:p-8 border-b border-[#E2E8F0]">
            <p className="text-xs font-medium text-[#64748B] mb-1">
              Security Officer Evaluation · {evaluation.periodLabel}
            </p>
            <h1 className="font-display text-2xl font-semibold text-[#0F172A] [text-wrap:balance]">
              {evaluation.title}
            </h1>
            <p className="text-sm text-[#475569] mt-2">
              Evaluating: <span className="font-medium text-[#0F172A]">{evaluation.guardName}</span>{' '}
              <span className="font-mono text-xs text-[#64748B]">({evaluation.badgeNumber})</span>
              {evaluation.siteName ? ` · ${evaluation.siteName}` : ''}
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              Due by {formatShortDate(evaluation.dueDate)} · Your identity is not requested or stored.
            </p>
            {evaluation.instructions && (
              <p className="text-sm text-[#475569] leading-relaxed mt-4 pt-4 border-t border-[#E2E8F0]">
                {evaluation.instructions}
              </p>
            )}
          </div>

          {formError && (
            <div className="mx-6 sm:mx-8 mt-6 p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
              {formError}
            </div>
          )}

          <div className="divide-y divide-[#E2E8F0]">
            {items.map((item, idx) => (
              <div key={item.id} className="p-6 sm:px-8 space-y-3">
                <div>
                  <p className="text-xs text-[#64748B]">
                    {String(idx + 1).padStart(2, '0')}. {item.category}
                    {item.required ? ' · Required' : ' · Optional'}
                  </p>
                  <p className="text-sm font-medium text-[#0F172A] leading-relaxed mt-1">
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
                          onClick={() => updateItem(item.id, { ratingValue: score })}
                          className={`px-3.5 py-2.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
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
                          onClick={() => updateItem(item.id, { yesNoValue: val })}
                          className={`px-5 py-2.5 text-xs font-medium rounded-md border transition-colors cursor-pointer uppercase ${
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
                      onChange={(e) => updateItem(item.id, { textValue: e.target.value })}
                      placeholder="Write your feedback here…"
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F] resize-y"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="p-6 sm:px-8 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <p className="text-xs text-[#64748B]">
              Submitting anonymously — no login, name, or email required. Other responders cannot see your answers.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{submitting ? 'Submitting…' : 'Submit Anonymous Response'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
