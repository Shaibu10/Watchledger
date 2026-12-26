import React, { useEffect, useMemo, useState } from 'react';
import { X, Moon } from 'lucide-react';
import {
  SCHEMA_LIMITS,
  type Guard,
  type Shift,
  type ShiftStatus,
  type Site,
  type WorkspaceProfile,
} from '../types/ledger';
import {
  calculateShiftPay,
  formatMoney,
  getShiftSiteIds,
  getTodayDateString,
} from '../lib/calculations';

interface ShiftModalProps {
  open: boolean;
  editingShift: Shift | null;
  guards: Guard[];
  sites: Site[];
  profile: WorkspaceProfile;
  defaultMonthKey: string;
  onClose: () => void;
  onSave: (values: {
    guardId: string;
    guardName: string;
    siteId: string;
    siteName: string;
    siteIds: string[];
    siteNames: string[];
    date: string;
    startTime: string;
    endTime: string;
    breakMinutes: number;
    hourlyRate: number;
    overtimeThresholdHours: number;
    overtimeMultiplier: number;
    status: ShiftStatus;
    notes: string;
  }) => Promise<void>;
  onJumpToGuards: () => void;
  onJumpToSites: () => void;
}

export function ShiftModal({
  open,
  editingShift,
  guards,
  sites,
  profile,
  defaultMonthKey,
  onClose,
  onSave,
  onJumpToGuards,
  onJumpToSites,
}: ShiftModalProps) {
  const activeGuards = useMemo(
    () => guards.filter((g) => g.status === 'active' || g.id === editingShift?.guardId),
    [guards, editingShift],
  );
  const editingSiteIds = useMemo(
    () => (editingShift ? getShiftSiteIds(editingShift) : []),
    [editingShift],
  );
  const activeSites = useMemo(
    () => sites.filter((s) => s.isActive || editingSiteIds.includes(s.id)),
    [sites, editingSiteIds],
  );

  const [guardId, setGuardId] = useState('');
  const [siteIds, setSiteIds] = useState<string[]>([]);
  const [date, setDate] = useState(getTodayDateString());
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('16:30');
  const [breakMinutes, setBreakMinutes] = useState('30');
  const [hourlyRate, setHourlyRate] = useState(String(profile.defaultHourlyRate));
  const [status, setStatus] = useState<ShiftStatus>('logged');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingShift) {
      setGuardId(editingShift.guardId);
      setSiteIds(getShiftSiteIds(editingShift));
      setDate(editingShift.date);
      setStartTime(editingShift.startTime);
      setEndTime(editingShift.endTime);
      setBreakMinutes(String(editingShift.breakMinutes));
      setHourlyRate(String(editingShift.hourlyRate));
      setStatus(editingShift.status);
      setNotes(editingShift.notes);
    } else {
      const firstGuard = activeGuards[0];
      const firstSite = activeSites[0];
      const today = getTodayDateString();
      setGuardId(firstGuard?.id || '');
      setSiteIds(firstSite ? [firstSite.id] : []);
      setDate(today.startsWith(defaultMonthKey) ? today : `${defaultMonthKey}-01`);
      setStartTime('08:00');
      setEndTime('16:30');
      setBreakMinutes('30');
      setHourlyRate(String(firstGuard?.hourlyRate ?? profile.defaultHourlyRate));
      setStatus('logged');
      setNotes('');
    }
  }, [open, editingShift, defaultMonthKey, profile.defaultHourlyRate]); // eslint-disable-line react-hooks/exhaustive-deps

  const preview = useMemo(() => {
    const rateNum = parseFloat(hourlyRate) || 0;
    const brkNum = parseInt(breakMinutes, 10) || 0;
    const mult = editingShift?.overtimeMultiplier ?? profile.overtimeMultiplier;
    return calculateShiftPay(
      startTime,
      endTime,
      brkNum,
      rateNum,
      profile.overtimeThresholdHours,
      mult,
    );
  }, [startTime, endTime, breakMinutes, hourlyRate, editingShift, profile]);

  if (!open) return null;

  const missingDeps = activeGuards.length === 0 || activeSites.length === 0;

  function handleGuardChange(newGuardId: string) {
    setGuardId(newGuardId);
    const selected = guards.find((g) => g.id === newGuardId);
    if (selected && !editingShift) {
      setHourlyRate(String(selected.hourlyRate));
    }
  }

  function handleToggleSite(toggledSiteId: string) {
    setError(null);
    setSiteIds((prev) => {
      if (prev.includes(toggledSiteId)) {
        return prev.filter((id) => id !== toggledSiteId);
      }
      if (prev.length >= SCHEMA_LIMITS.SHIFT_SITES_MAX) {
        setError(`You can assign up to ${SCHEMA_LIMITS.SHIFT_SITES_MAX} sites per shift.`);
        return prev;
      }
      return [...prev, toggledSiteId];
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const guard = guards.find((g) => g.id === guardId);
    const selectedSites = siteIds
      .map((id) => sites.find((s) => s.id === id))
      .filter((s): s is Site => Boolean(s));
    if (!guard || selectedSites.length === 0) {
      setError('Select a guard and at least one invigilation site.');
      return;
    }
    if (!SCHEMA_LIMITS.DATE_PATTERN.test(date)) {
      setError('Please select a valid shift date.');
      return;
    }
    if (!SCHEMA_LIMITS.TIME_PATTERN.test(startTime) || !SCHEMA_LIMITS.TIME_PATTERN.test(endTime)) {
      setError('Enter valid 24-hour start and end times.');
      return;
    }

    const rateNum = parseFloat(hourlyRate);
    const brkNum = parseInt(breakMinutes, 10) || 0;
    if (Number.isNaN(rateNum) || rateNum < 0 || rateNum > SCHEMA_LIMITS.HOURLY_RATE_MAX) {
      setError(`Hourly rate must be between 0 and ${SCHEMA_LIMITS.HOURLY_RATE_MAX}.`);
      return;
    }
    if (brkNum < 0 || brkNum > SCHEMA_LIMITS.BREAK_MINUTES_MAX) {
      setError(`Break minutes must be between 0 and ${SCHEMA_LIMITS.BREAK_MINUTES_MAX}.`);
      return;
    }
    if (preview.workedHours <= 0) {
      setError('Net worked hours must be greater than zero after breaks.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        guardId: guard.id,
        guardName: guard.fullName,
        siteId: selectedSites[0].id,
        siteName: selectedSites[0].name,
        siteIds: selectedSites.map((s) => s.id),
        siteNames: selectedSites.map((s) => s.name),
        date,
        startTime,
        endTime,
        breakMinutes: brkNum,
        hourlyRate: rateNum,
        overtimeThresholdHours: profile.overtimeThresholdHours,
        overtimeMultiplier: editingShift?.overtimeMultiplier ?? profile.overtimeMultiplier,
        status,
        notes: notes.trim(),
      });
      onClose();
    } catch {
      setError('Could not save this shift. Please verify the details and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shift-modal-title"
    >
      <div className="bg-white border border-[#E2E8F0] rounded-lg max-w-xl w-full shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between shrink-0">
          <h2 id="shift-modal-title" className="font-display text-lg font-semibold text-[#0F172A]">
            {editingShift ? 'Edit Shift Record' : 'Log Invigilation Shift'}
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

        {missingDeps ? (
          <div className="p-6 space-y-4">
            <p className="text-sm text-[#475569] leading-relaxed">
              Before logging a shift, make sure you have at least one active guard and one active invigilation site set up.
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
                  Add First Guard
                </button>
              )}
              {activeSites.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToSites();
                  }}
                  className="px-4 py-2 text-sm font-medium text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F6F8FA] rounded-md cursor-pointer"
                >
                  Add First Site
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
            {error && (
              <div className="p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                {error}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Security Guard / Invigilator
                </label>
                <select
                  value={guardId}
                  onChange={(e) => handleGuardChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
                  required
                >
                  {activeGuards.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.fullName} ({g.badgeNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-[#475569]">
                    Sites / Exam Halls ({siteIds.length} selected)
                  </label>
                  <span className="text-[11px] text-[#64748B]">
                    Assign one or more sites (max {SCHEMA_LIMITS.SHIFT_SITES_MAX})
                  </span>
                </div>
                <div className="border border-[#CBD5E1] rounded-md bg-white max-h-40 overflow-y-auto divide-y divide-[#E2E8F0]">
                  {activeSites.map((s) => {
                    const checked = siteIds.includes(s.id);
                    const isPrimary = siteIds[0] === s.id;
                    return (
                      <label
                        key={s.id}
                        className={`flex items-center justify-between gap-3 px-3 py-2 text-sm cursor-pointer transition-colors ${
                          checked ? 'bg-[#EEF2F6]/80' : 'hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleSite(s.id)}
                            className="w-4 h-4 accent-[#1E3A5F] shrink-0"
                          />
                          <span className="truncate font-medium text-[#0F172A]">
                            {s.name}
                          </span>
                          <span className="font-mono text-xs text-[#64748B] shrink-0">
                            {s.code}
                          </span>
                        </span>
                        <span className="text-[11px] shrink-0 flex items-center gap-2">
                          {isPrimary && (
                            <span className="font-medium text-[#1E3A5F]">Primary</span>
                          )}
                          <span className="font-mono tabular-nums text-[#64748B]">
                            {formatMoney(s.defaultHourlyRate, profile.currency)}/h
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                {siteIds.length === 0 && (
                  <p className="text-xs text-[#B91C1C] mt-1">
                    Select at least one site for this shift.
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-xs font-medium text-[#475569] mb-1.5">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">Start</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">End</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">Break (min)</label>
                <input
                  type="number"
                  min="0"
                  max={SCHEMA_LIMITS.BREAK_MINUTES_MAX}
                  step="5"
                  value={breakMinutes}
                  onChange={(e) => setBreakMinutes(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Hourly Rate Snapshot ({profile.currency}/hr)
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
                  Verification Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ShiftStatus)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
                >
                  <option value="logged">Logged (Pending Review)</option>
                  <option value="approved">Approved for Payroll</option>
                  <option value="disputed">Disputed</option>
                </select>
              </div>
            </div>

            {/* Live Calculation Summary */}
            <div className="bg-[#F6F8FA] border border-[#E2E8F0] rounded-md p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-[#475569]">
                  Calculated Shift Payout
                </span>
                {preview.isOvernight && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#1E3A5F] font-medium">
                    <Moon className="w-3.5 h-3.5" />
                    Overnight shift
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-[#64748B]">Regular</p>
                  <p className="font-mono text-sm font-medium tabular-nums text-[#0F172A] mt-0.5">
                    {preview.regularHours.toFixed(2)} hrs
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#64748B]">
                    Overtime ({editingShift?.overtimeMultiplier ?? profile.overtimeMultiplier}x)
                  </p>
                  <p className="font-mono text-sm font-medium tabular-nums text-[#0F172A] mt-0.5">
                    {preview.overtimeHours.toFixed(2)} hrs
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#64748B]">Base + OT Pay</p>
                  <p className="font-mono text-xs tabular-nums text-[#475569] mt-1">
                    {formatMoney(preview.basePay, profile.currency)} +{' '}
                    {formatMoney(preview.overtimePay, profile.currency)}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs text-[#64748B]">Gross Total</p>
                  <p className="font-mono text-base font-semibold tabular-nums text-[#1E3A5F] mt-0.5">
                    {formatMoney(preview.grossPay, profile.currency)}
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Shift Notes
              </label>
              <textarea
                value={notes}
                rows={2}
                maxLength={SCHEMA_LIMITS.NOTES_MAX}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Exam session details, incident handovers, or break notes"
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
                {saving ? 'Saving…' : editingShift ? 'Update Shift' : 'Save Shift'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
