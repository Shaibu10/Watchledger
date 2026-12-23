import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  SCHEMA_LIMITS,
  type CurrencyCode,
  type WorkspaceProfile,
} from '../types/ledger';

interface SettingsModalProps {
  open: boolean;
  profile: WorkspaceProfile;
  onClose: () => void;
  onSave: (values: {
    displayName: string;
    organizationName: string;
    currency: CurrencyCode;
    overtimeThresholdHours: number;
    overtimeMultiplier: number;
    defaultHourlyRate: number;
  }) => Promise<void>;
}

export function SettingsModal({ open, profile, onClose, onSave }: SettingsModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [organizationName, setOrganizationName] = useState(profile.organizationName);
  const [currency, setCurrency] = useState<CurrencyCode>(profile.currency);
  const [overtimeThresholdHours, setOvertimeThresholdHours] = useState(
    String(profile.overtimeThresholdHours),
  );
  const [overtimeMultiplier, setOvertimeMultiplier] = useState(
    String(profile.overtimeMultiplier),
  );
  const [defaultHourlyRate, setDefaultHourlyRate] = useState(
    String(profile.defaultHourlyRate),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDisplayName(profile.displayName);
      setOrganizationName(profile.organizationName);
      setCurrency(profile.currency);
      setOvertimeThresholdHours(String(profile.overtimeThresholdHours));
      setOvertimeMultiplier(String(profile.overtimeMultiplier));
      setDefaultHourlyRate(String(profile.defaultHourlyRate));
      setError(null);
    }
  }, [open, profile]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const threshold = parseFloat(overtimeThresholdHours);
    const multiplier = parseFloat(overtimeMultiplier);
    const rate = parseFloat(defaultHourlyRate);

    if (!displayName.trim() || !organizationName.trim()) {
      setError('Display name and organization name are required.');
      return;
    }
    if (Number.isNaN(threshold) || threshold < 1 || threshold > 24) {
      setError('Overtime threshold must be between 1 and 24 hours per shift.');
      return;
    }
    if (Number.isNaN(multiplier) || multiplier < 1 || multiplier > 5) {
      setError('Overtime multiplier must be between 1.0 and 5.0.');
      return;
    }
    if (Number.isNaN(rate) || rate < 0 || rate > SCHEMA_LIMITS.HOURLY_RATE_MAX) {
      setError(`Default hourly rate must be between 0 and ${SCHEMA_LIMITS.HOURLY_RATE_MAX}.`);
      return;
    }

    setSaving(true);
    try {
      await onSave({
        displayName: displayName.trim(),
        organizationName: organizationName.trim(),
        currency,
        overtimeThresholdHours: threshold,
        overtimeMultiplier: multiplier,
        defaultHourlyRate: rate,
      });
      onClose();
    } catch {
      setError('Could not save payroll settings. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="bg-white border border-[#E2E8F0] rounded-lg max-w-lg w-full shadow-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <h2 id="settings-modal-title" className="font-display text-lg font-semibold text-[#0F172A]">
            Payroll Rules &amp; Workspace
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#64748B] hover:text-[#0F172A] p-1 rounded-md cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1.5">
              Organization Name
            </label>
            <input
              type="text"
              value={organizationName}
              maxLength={SCHEMA_LIMITS.ORG_NAME_MAX}
              onChange={(e) => setOrganizationName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Coordinator Name
              </label>
              <input
                type="text"
                value={displayName}
                maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Payroll Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#E2E8F0]">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Default Rate / hr
              </label>
              <input
                type="number"
                step="0.25"
                min="0"
                max={SCHEMA_LIMITS.HOURLY_RATE_MAX}
                value={defaultHourlyRate}
                onChange={(e) => setDefaultHourlyRate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                OT Threshold (hrs)
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="24"
                value={overtimeThresholdHours}
                onChange={(e) => setOvertimeThresholdHours(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                OT Multiplier (x)
              </label>
              <input
                type="number"
                step="0.1"
                min="1"
                max="5"
                value={overtimeMultiplier}
                onChange={(e) => setOvertimeMultiplier(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                required
              />
            </div>
          </div>

          <p className="text-xs text-[#64748B]">
            Updates apply to newly logged shifts. Existing logged shifts and generated payroll reports preserve their snapshotted rates.
          </p>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Rules'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
