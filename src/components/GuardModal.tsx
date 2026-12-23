import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  GUARD_ROLES,
  SCHEMA_LIMITS,
  type CurrencyCode,
  type Guard,
  type GuardRole,
  type GuardStatus,
} from '../types/ledger';
import { formatMoney, getTodayDateString, round2 } from '../lib/calculations';

interface GuardModalProps {
  open: boolean;
  editingGuard: Guard | null;
  currency: CurrencyCode;
  defaultHourlyRate: number;
  onClose: () => void;
  onSave: (values: {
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
  }) => Promise<void>;
}

export function GuardModal({
  open,
  editingGuard,
  currency,
  defaultHourlyRate,
  onClose,
  onSave,
}: GuardModalProps) {
  const [fullName, setFullName] = useState('');
  const [badgeNumber, setBadgeNumber] = useState('');
  const [role, setRole] = useState<GuardRole>('Invigilator');
  const [hourlyRate, setHourlyRate] = useState(String(defaultHourlyRate));
  const [status, setStatus] = useState<GuardStatus>('active');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [rateChangeReason, setRateChangeReason] = useState('');
  const [rateEffectiveDate, setRateEffectiveDate] = useState(getTodayDateString());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (editingGuard) {
        setFullName(editingGuard.fullName);
        setBadgeNumber(editingGuard.badgeNumber);
        setRole(editingGuard.role);
        setHourlyRate(String(editingGuard.hourlyRate));
        setStatus(editingGuard.status);
        setEmail(editingGuard.email);
        setPhone(editingGuard.phone);
        setNotes(editingGuard.notes);
      } else {
        setFullName('');
        setBadgeNumber('');
        setRole('Invigilator');
        setHourlyRate(String(defaultHourlyRate));
        setStatus('active');
        setEmail('');
        setPhone('');
        setNotes('');
      }
      setRateChangeReason('');
      setRateEffectiveDate(getTodayDateString());
      setError(null);
    }
  }, [open, editingGuard, defaultHourlyRate]);

  if (!open) return null;

  const parsedRate = parseFloat(hourlyRate);
  const isRateChanged =
    editingGuard !== null &&
    !Number.isNaN(parsedRate) &&
    round2(parsedRate) !== round2(editingGuard.hourlyRate);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('Guard full name is required.');
      return;
    }
    if (!badgeNumber.trim()) {
      setError('Badge or staff ID is required.');
      return;
    }
    if (Number.isNaN(parsedRate) || parsedRate < 0 || parsedRate > SCHEMA_LIMITS.HOURLY_RATE_MAX) {
      setError(`Hourly rate must be between 0 and ${SCHEMA_LIMITS.HOURLY_RATE_MAX}.`);
      return;
    }

    setSaving(true);
    try {
      await onSave({
        fullName: fullName.trim(),
        badgeNumber: badgeNumber.trim(),
        role,
        hourlyRate: parsedRate,
        status,
        email: email.trim(),
        phone: phone.trim(),
        notes: notes.trim(),
        rateChangeReason: isRateChanged ? rateChangeReason.trim() || 'Hourly rate adjustment' : undefined,
        rateEffectiveDate: isRateChanged ? rateEffectiveDate : undefined,
      });
      onClose();
    } catch {
      setError('Unable to save guard record. Please check the fields and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guard-modal-title"
    >
      <div className="bg-white border border-[#E2E8F0] rounded-lg max-w-lg w-full shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between shrink-0">
          <h2 id="guard-modal-title" className="font-display text-lg font-semibold text-[#0F172A]">
            {editingGuard ? 'Edit Guard & Hourly Rate' : 'Add Security Guard'}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                maxLength={SCHEMA_LIMITS.GUARD_NAME_MAX}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Kofi Mensah"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Badge ID
              </label>
              <input
                type="text"
                value={badgeNumber}
                maxLength={SCHEMA_LIMITS.BADGE_MAX}
                onChange={(e) => setBadgeNumber(e.target.value)}
                placeholder="INV-104"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Assignment Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as GuardRole)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
              >
                {GUARD_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Hourly Rate ({currency})
              </label>
              <input
                type="number"
                step="0.25"
                min="0"
                max={SCHEMA_LIMITS.HOURLY_RATE_MAX}
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as GuardStatus)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {isRateChanged && editingGuard && (
            <div className="p-4 bg-[#F6F8FA] border border-[#E2E8F0] rounded-md space-y-3">
              <p className="text-xs font-medium text-[#0F172A]">
                Rate change audit record:{' '}
                <span className="font-mono tabular-nums text-[#64748B]">
                  {formatMoney(editingGuard.hourlyRate, currency)}
                </span>{' '}
                →{' '}
                <span className="font-mono tabular-nums text-[#1E3A5F]">
                  {formatMoney(parsedRate, currency)}
                </span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#64748B] mb-1">Effective Date</label>
                  <input
                    type="date"
                    value={rateEffectiveDate}
                    onChange={(e) => setRateEffectiveDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#64748B] mb-1">Reason</label>
                  <input
                    type="text"
                    value={rateChangeReason}
                    maxLength={SCHEMA_LIMITS.REASON_MAX}
                    onChange={(e) => setRateChangeReason(e.target.value)}
                    placeholder="e.g., Annual step increase"
                    className="w-full px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Phone Number
              </label>
              <input
                type="tel"
                value={phone}
                maxLength={SCHEMA_LIMITS.PHONE_MAX}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555-0142"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                maxLength={SCHEMA_LIMITS.EMAIL_MAX}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="guard@organization.com"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1.5">
              Notes
            </label>
            <textarea
              value={notes}
              rows={2}
              maxLength={SCHEMA_LIMITS.NOTES_MAX}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Certifications, preferred halls, or scheduling notes"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F] resize-none"
            />
          </div>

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
              {saving ? 'Saving…' : editingGuard ? 'Save Changes' : 'Add Guard'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
