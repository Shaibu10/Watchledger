import React, { useEffect, useMemo, useState } from 'react';
import { X, FileDown, Calendar } from 'lucide-react';
import {
  endOfMonth,
  format,
  parse,
  startOfMonth,
  startOfYear,
  subDays,
  subMonths,
} from 'date-fns';
import type { Shift, ShiftStatus, Site, WorkspaceProfile } from '../types/ledger';
import { formatMoney, round2, shiftMatchesSite } from '../lib/calculations';
import { exportShiftLogsPdf, exportShiftSignOffPdf } from '../lib/shiftPdfExport';

type PdfExportFormat = 'payroll_log' | 'signoff_sheet';

interface ShiftPdfExportModalProps {
  open: boolean;
  profile: WorkspaceProfile;
  selectedMonth: string;
  shifts: Shift[];
  sites: Site[];
  defaultStatusFilter: 'all' | ShiftStatus;
  defaultSiteFilter: string;
  onClose: () => void;
}

type PresetId = 'selected_month' | 'last_month' | 'last_7' | 'last_30' | 'this_year' | 'all';

export function ShiftPdfExportModal({
  open,
  profile,
  selectedMonth,
  shifts,
  sites,
  defaultStatusFilter,
  defaultSiteFilter,
  onClose,
}: ShiftPdfExportModalProps) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ShiftStatus>('all');
  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [guardFilter, setGuardFilter] = useState<string>('all');
  const [pdfFormat, setPdfFormat] = useState<PdfExportFormat>('payroll_log');
  const [includeGuardSummary, setIncludeGuardSummary] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const uniqueGuards = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of shifts) {
      if (!map.has(s.guardId)) {
        map.set(s.guardId, s.guardName);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [shifts]);

  function applyPreset(preset: PresetId) {
    setError(null);
    const today = new Date();
    if (preset === 'selected_month') {
      const base = parse(`${selectedMonth}-01`, 'yyyy-MM-dd', today);
      setFromDate(format(startOfMonth(base), 'yyyy-MM-dd'));
      setToDate(format(endOfMonth(base), 'yyyy-MM-dd'));
    } else if (preset === 'last_month') {
      const prev = subMonths(today, 1);
      setFromDate(format(startOfMonth(prev), 'yyyy-MM-dd'));
      setToDate(format(endOfMonth(prev), 'yyyy-MM-dd'));
    } else if (preset === 'last_7') {
      setFromDate(format(subDays(today, 6), 'yyyy-MM-dd'));
      setToDate(format(today, 'yyyy-MM-dd'));
    } else if (preset === 'last_30') {
      setFromDate(format(subDays(today, 29), 'yyyy-MM-dd'));
      setToDate(format(today, 'yyyy-MM-dd'));
    } else if (preset === 'this_year') {
      setFromDate(format(startOfYear(today), 'yyyy-MM-dd'));
      setToDate(format(today, 'yyyy-MM-dd'));
    } else if (preset === 'all') {
      if (shifts.length > 0) {
        const dates = shifts.map((s) => s.date).sort();
        setFromDate(dates[0]);
        setToDate(dates[dates.length - 1]);
      } else {
        setFromDate(format(startOfMonth(today), 'yyyy-MM-dd'));
        setToDate(format(endOfMonth(today), 'yyyy-MM-dd'));
      }
    }
  }

  useEffect(() => {
    if (!open) return;
    setError(null);
    setStatusFilter(defaultStatusFilter);
    setSiteFilter(defaultSiteFilter);
    setGuardFilter('all');
    setPdfFormat('payroll_log');
    setIncludeGuardSummary(true);

    const base = parse(`${selectedMonth}-01`, 'yyyy-MM-dd', new Date());
    setFromDate(format(startOfMonth(base), 'yyyy-MM-dd'));
    setToDate(format(endOfMonth(base), 'yyyy-MM-dd'));
  }, [open, selectedMonth, defaultStatusFilter, defaultSiteFilter]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !exporting) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, exporting, onClose]);

  const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);

  const matchingShifts = useMemo(() => {
    if (!fromDate || !toDate || fromDate > toDate) return [];
    return shifts.filter((s) => {
      if (s.date < fromDate || s.date > toDate) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (siteFilter !== 'all' && !shiftMatchesSite(s, siteFilter)) return false;
      if (guardFilter !== 'all' && s.guardId !== guardFilter) return false;
      return true;
    });
  }, [shifts, fromDate, toDate, statusFilter, siteFilter, guardFilter]);

  const previewTotals = useMemo(
    () => ({
      count: matchingShifts.length,
      officers: new Set(matchingShifts.map((s) => s.guardId)).size,
      hours: round2(matchingShifts.reduce((acc, s) => acc + s.workedHours, 0)),
      overtime: round2(matchingShifts.reduce((acc, s) => acc + s.overtimeHours, 0)),
      gross: round2(matchingShifts.reduce((acc, s) => acc + s.grossPay, 0)),
    }),
    [matchingShifts],
  );

  if (!open) return null;

  async function handleExport(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!fromDate || !toDate) {
      setError('Choose both a start date and an end date.');
      return;
    }
    if (fromDate > toDate) {
      setError('Start date must be on or before the end date.');
      return;
    }
    if (matchingShifts.length === 0) {
      setError('No shifts found in this date range with the selected filters.');
      return;
    }

    const siteLabel =
      siteFilter === 'all'
        ? 'All sites'
        : sites.find((st) => st.id === siteFilter)?.name || 'Selected site';
    const guardLabel =
      guardFilter === 'all'
        ? 'All guards'
        : uniqueGuards.find((g) => g.id === guardFilter)?.name || 'Selected guard';

    setExporting(true);
    try {
      if (pdfFormat === 'signoff_sheet') {
        await exportShiftSignOffPdf({
          profile,
          shifts: matchingShifts,
          fromDate,
          toDate,
          statusFilter,
          siteLabel,
          guardLabel,
        });
      } else {
        await exportShiftLogsPdf({
          profile,
          shifts: matchingShifts,
          fromDate,
          toDate,
          statusFilter,
          siteLabel,
          guardLabel,
          includeGuardSummary,
        });
      }
      onClose();
    } catch {
      setError('Could not generate the PDF report. Please try again.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shift-pdf-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !exporting) {
          onClose();
        }
      }}
    >
      <div className="bg-white border border-[#E2E8F0] rounded-lg max-w-lg w-full max-h-[90vh] shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2
              id="shift-pdf-modal-title"
              className="font-display text-lg font-semibold text-[#0F172A]"
            >
              Export Shift Logs as PDF
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Select a date range and optional filters to download a printable report.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            className="text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] p-1.5 rounded-md cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleExport} className="flex flex-col flex-1 min-h-0">
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {error && (
              <div className="p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                {error}
              </div>
            )}

            {/* Report Format Selector */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#0F172A]">PDF Format</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPdfFormat('payroll_log')}
                  className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                    pdfFormat === 'payroll_log'
                      ? 'border-[#1E3A5F] bg-[#EEF2F6]/60'
                      : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                  }`}
                >
                  <span className="block text-xs font-semibold text-[#0F172A]">
                    Full Payroll Log
                  </span>
                  <span className="block text-[11px] text-[#64748B] mt-0.5">
                    Landscape · Rates, OT, pay &amp; totals
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPdfFormat('signoff_sheet')}
                  className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                    pdfFormat === 'signoff_sheet'
                      ? 'border-[#1E3A5F] bg-[#EEF2F6]/60'
                      : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                  }`}
                >
                  <span className="block text-xs font-semibold text-[#0F172A]">
                    Officer Sign-Off Sheet
                  </span>
                  <span className="block text-[11px] text-[#64748B] mt-0.5">
                    Portrait · Officer, site, hours, date &amp; signature
                  </span>
                </button>
              </div>
            </div>

            {/* Quick Presets */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#0F172A]">Quick Date Ranges</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'selected_month', label: 'Current View Month' },
                  { id: 'last_month', label: 'Last Month' },
                  { id: 'last_7', label: 'Last 7 Days' },
                  { id: 'last_30', label: 'Last 30 Days' },
                  { id: 'this_year', label: 'This Year' },
                  { id: 'all', label: 'All Dates' },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id as PresetId)}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-[#334155] bg-[#F8FAFC] hover:bg-[#EEF2F6] border border-[#E2E8F0] rounded cursor-pointer transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* From / To Date Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="pdf-from-date"
                  className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>From Date</span>
                </label>
                <input
                  id="pdf-from-date"
                  type="date"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pdf-to-date"
                  className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>To Date</span>
                </label>
                <input
                  id="pdf-to-date"
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                  required
                />
              </div>
            </div>

            {invalidRange && (
              <p className="text-xs text-[#B91C1C]">
                Start date must be on or before the end date.
              </p>
            )}

            {/* Optional Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="pdf-site-filter" className="text-xs font-medium text-[#475569] block">
                  Site
                </label>
                <select
                  id="pdf-site-filter"
                  value={siteFilter}
                  onChange={(e) => setSiteFilter(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                >
                  <option value="all">All Sites</option>
                  {sites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pdf-guard-filter" className="text-xs font-medium text-[#475569] block">
                  Guard
                </label>
                <select
                  id="pdf-guard-filter"
                  value={guardFilter}
                  onChange={(e) => setGuardFilter(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                >
                  <option value="all">All Guards</option>
                  {uniqueGuards.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pdf-status-filter" className="text-xs font-medium text-[#475569] block">
                  Status
                </label>
                <select
                  id="pdf-status-filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | ShiftStatus)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                >
                  <option value="all">All Statuses</option>
                  <option value="approved">Approved Only</option>
                  <option value="logged">Pending Only</option>
                  <option value="disputed">Disputed Only</option>
                </select>
              </div>
            </div>

            {pdfFormat === 'payroll_log' ? (
              <label className="flex items-start gap-2.5 p-3 border border-[#E2E8F0] rounded-md hover:bg-[#F8FAFC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeGuardSummary}
                  onChange={(e) => setIncludeGuardSummary(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#1E3A5F] shrink-0"
                />
                <span>
                  <span className="block text-xs font-semibold text-[#0F172A]">
                    Include per-guard summary totals
                  </span>
                  <span className="block text-[11px] text-[#64748B] mt-0.5">
                    Adds a summary table with shifts, regular hours, overtime, and gross pay by guard.
                  </span>
                </span>
              </label>
            ) : (
              <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-[11px] text-[#475569] leading-relaxed">
                Includes <span className="font-semibold text-[#0F172A]">Date</span>,{' '}
                <span className="font-semibold text-[#0F172A]">Officer Name</span>,{' '}
                <span className="font-semibold text-[#0F172A]">Site Posted</span>,{' '}
                <span className="font-semibold text-[#0F172A]">Hours</span>, and a blank{' '}
                <span className="font-semibold text-[#0F172A]">Officer Signature</span> box per
                shift, plus a supervisor sign-off footer. Pay rates are omitted.
              </div>
            )}

            {/* Live Match Summary */}
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-4 grid grid-cols-3 gap-3 divide-x divide-[#E2E8F0]">
              <div>
                <p className="text-[11px] text-[#64748B]">Matching Shifts</p>
                <p className="font-mono text-base font-semibold tabular-nums text-[#0F172A] mt-0.5">
                  {previewTotals.count}
                </p>
              </div>
              <div className="pl-3">
                <p className="text-[11px] text-[#64748B]">Total Hours</p>
                <p className="font-mono text-base font-semibold tabular-nums text-[#0F172A] mt-0.5">
                  {previewTotals.hours.toFixed(2)}h
                </p>
                {pdfFormat === 'payroll_log' && previewTotals.overtime > 0 && (
                  <p className="text-[10px] font-mono tabular-nums text-[#B45309]">
                    +{previewTotals.overtime.toFixed(2)}h OT
                  </p>
                )}
              </div>
              <div className="pl-3">
                {pdfFormat === 'payroll_log' ? (
                  <>
                    <p className="text-[11px] text-[#64748B]">Gross Pay</p>
                    <p className="font-mono text-base font-semibold tabular-nums text-[#1E3A5F] mt-0.5">
                      {formatMoney(previewTotals.gross, profile.currency)}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[11px] text-[#64748B]">Officers</p>
                    <p className="font-mono text-base font-semibold tabular-nums text-[#1E3A5F] mt-0.5">
                      {previewTotals.officers}
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={exporting || invalidRange || matchingShifts.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-50 rounded-md cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-4 h-4" />
              <span>
                {exporting
                  ? 'Generating…'
                  : pdfFormat === 'signoff_sheet'
                    ? 'Download Sign-Off PDF'
                    : 'Download PDF'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
