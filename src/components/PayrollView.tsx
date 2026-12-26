import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  Printer,
  CheckCircle2,
  Lock,
  Trash2,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  Guard,
  PayrollLine,
  PayrollReport,
  PayrollReportStatus,
  Shift,
  WorkspaceProfile,
} from '../types/ledger';
import { OrgReportHeader } from './OrgReportHeader';
import {
  buildPayrollSummaryFromShifts,
  downloadCsv,
  formatMonthLabel,
  formatMoney,
  shiftMonthKey,
} from '../lib/calculations';
import { fetchPayrollLines } from '../services/ledgerService';

interface PayrollViewProps {
  uid: string;
  profile: WorkspaceProfile;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  guards: Guard[];
  shifts: Shift[];
  reports: PayrollReport[];
  onGenerateReport: (payload: {
    monthKey: string;
    reportTitle: string;
    notes: string;
    includedShifts: Shift[];
  }) => Promise<PayrollReport>;
  onFinalizeReport: (reportId: string, notes: string) => Promise<void>;
  onMarkReportPaid: (reportId: string, notes: string, pendingLineIds: string[]) => Promise<void>;
  onMarkLinePaid: (reportId: string, lineId: string) => Promise<void>;
  onDeleteDraftReport: (reportId: string, lineIds: string[]) => void;
}

const REPORT_STATUS_STYLE: Record<PayrollReportStatus, { text: string; label: string }> = {
  draft: { text: 'text-[#B45309]', label: 'Draft' },
  finalized: { text: 'text-[#1E3A5F]', label: 'Finalized' },
  paid: { text: 'text-[#15803D]', label: 'Paid · Locked' },
};

export function PayrollView({
  uid,
  profile,
  selectedMonth,
  onChangeMonth,
  guards,
  shifts,
  reports,
  onGenerateReport,
  onFinalizeReport,
  onMarkReportPaid,
  onMarkLinePaid,
  onDeleteDraftReport,
}: PayrollViewProps) {
  const [includeLogged, setIncludeLogged] = useState(false);
  const [reportTitle, setReportTitle] = useState('');
  const [reportNotes, setReportNotes] = useState('');
  const [generating, setGenerating] = useState(false);
  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [activeLines, setActiveLines] = useState<PayrollLine[]>([]);
  const [loadingLines, setLoadingLines] = useState(false);
  const [mutatingReport, setMutatingReport] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReportTitle(`${formatMonthLabel(selectedMonth)} Invigilation Payroll`);
  }, [selectedMonth]);

  const activeReport = useMemo(
    () => reports.find((r) => r.id === activeReportId) || null,
    [reports, activeReportId],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!activeReportId) {
        setActiveLines([]);
        return;
      }
      setLoadingLines(true);
      try {
        const lines = await fetchPayrollLines(uid, activeReportId);
        if (!cancelled) setActiveLines(lines);
      } finally {
        if (!cancelled) setLoadingLines(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [uid, activeReportId]);

  const candidateShifts = useMemo(() => {
    return shifts.filter((s) => {
      if (s.monthKey !== selectedMonth) return false;
      if (s.status === 'approved') return true;
      if (includeLogged && s.status === 'logged') return true;
      return false;
    });
  }, [shifts, selectedMonth, includeLogged]);

  const previewSummary = useMemo(
    () => buildPayrollSummaryFromShifts(candidateShifts, guards),
    [candidateShifts, guards],
  );

  const monthPendingCount = useMemo(
    () => shifts.filter((s) => s.monthKey === selectedMonth && s.status === 'logged').length,
    [shifts, selectedMonth],
  );

  const monthDisputedCount = useMemo(
    () => shifts.filter((s) => s.monthKey === selectedMonth && s.status === 'disputed').length,
    [shifts, selectedMonth],
  );

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (candidateShifts.length === 0) {
      setError('No eligible shifts found for this month. Approve shifts first or include logged shifts.');
      return;
    }
    setGenerating(true);
    try {
      const created = await onGenerateReport({
        monthKey: selectedMonth,
        reportTitle: reportTitle.trim() || `${formatMonthLabel(selectedMonth)} Payroll`,
        notes: reportNotes.trim(),
        includedShifts: candidateShifts,
      });
      setReportNotes('');
      setActiveReportId(created.id);
    } catch {
      setError('Could not generate payroll report. Please try again.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleFinalize() {
    if (!activeReport) return;
    setMutatingReport(true);
    try {
      await onFinalizeReport(activeReport.id, activeReport.notes);
    } finally {
      setMutatingReport(false);
    }
  }

  async function handleMarkAllPaid() {
    if (!activeReport) return;
    const pendingIds = activeLines.filter((l) => l.paymentStatus !== 'paid').map((l) => l.id);
    setMutatingReport(true);
    try {
      await onMarkReportPaid(activeReport.id, activeReport.notes, pendingIds);
      setActiveLines((prev) => prev.map((l) => ({ ...l, paymentStatus: 'paid' })));
    } finally {
      setMutatingReport(false);
    }
  }

  async function handlePaySingleLine(lineId: string) {
    if (!activeReport) return;
    await onMarkLinePaid(activeReport.id, lineId);
    setActiveLines((prev) =>
      prev.map((l) => (l.id === lineId ? { ...l, paymentStatus: 'paid' } : l)),
    );
  }

  function handleExportReportCsv(report: PayrollReport, lines: PayrollLine[]) {
    downloadCsv(
      `watchledger-payroll-${report.monthKey}.csv`,
      [
        'Guard Name',
        'Badge Number',
        'Shifts',
        'Regular Hours',
        'Overtime Hours',
        'Total Hours',
        `Avg Hourly Rate (${report.currency})`,
        `Base Pay (${report.currency})`,
        `Overtime Pay (${report.currency})`,
        `Gross Pay (${report.currency})`,
        'Payment Status',
      ],
      lines.map((l) => [
        l.guardName,
        l.badgeNumber,
        l.shiftsCount,
        l.regularHours.toFixed(2),
        l.overtimeHours.toFixed(2),
        l.totalHours.toFixed(2),
        l.avgHourlyRate.toFixed(2),
        l.basePay.toFixed(2),
        l.overtimePay.toFixed(2),
        l.grossPay.toFixed(2),
        l.paymentStatus,
      ]),
    );
  }

  // Printable Report Detail View
  if (activeReport) {
    const st = REPORT_STATUS_STYLE[activeReport.status];
    const paidCount = activeLines.filter((l) => l.paymentStatus === 'paid').length;

    return (
      <div className="space-y-6 print-full">
        {/* Controls (hidden on print) */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
          <button
            type="button"
            onClick={() => setActiveReportId(null)}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer self-start"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to all payroll reports</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExportReportCsv(activeReport, activeLines)}
              disabled={activeLines.length === 0}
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
            {activeReport.status === 'draft' && (
              <>
                <button
                  type="button"
                  onClick={handleFinalize}
                  disabled={mutatingReport}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Finalize Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteDraftReport(
                      activeReport.id,
                      activeLines.map((l) => l.id),
                    );
                    setActiveReportId(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Draft</span>
                </button>
              </>
            )}
            {activeReport.status === 'finalized' && (
              <button
                type="button"
                onClick={handleMarkAllPaid}
                disabled={mutatingReport}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Mark All Paid &amp; Lock</span>
              </button>
            )}
          </div>
        </div>

        {/* Printable Payroll Sheet */}
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden print-full">
          <div className="p-6 sm:p-8 border-b border-[#E2E8F0]">
            <OrgReportHeader
              profile={profile}
              reportCategory="Monthly Payroll Statement"
            />
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
                  {activeReport.reportTitle}
                </h1>
                <p className="text-sm text-[#475569] mt-1">
                  Pay period: {formatMonthLabel(activeReport.monthKey)} · Prepared by {profile.displayName}
                </p>
                {activeReport.notes && (
                  <p className="text-xs text-[#64748B] mt-2 max-w-2xl">{activeReport.notes}</p>
                )}
              </div>
              <div className="sm:text-right shrink-0">
                <p className={`text-xs font-semibold ${st.text}`}>{st.label}</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-1">
                  {formatMoney(activeReport.totalGrossPay, activeReport.currency)}
                </p>
                <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                  {paidCount} of {activeLines.length} guards marked paid
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[#E2E8F0] border-b border-[#E2E8F0] bg-[#F8FAFC]">
            <div className="p-4 sm:px-6">
              <p className="text-xs text-[#64748B]">Guards Paid</p>
              <p className="font-mono text-base font-semibold tabular-nums text-[#0F172A] mt-0.5">
                {activeReport.totalGuards}
              </p>
            </div>
            <div className="p-4 sm:px-6">
              <p className="text-xs text-[#64748B]">Shifts Included</p>
              <p className="font-mono text-base font-semibold tabular-nums text-[#0F172A] mt-0.5">
                {activeReport.totalShifts}
              </p>
            </div>
            <div className="p-4 sm:px-6">
              <p className="text-xs text-[#64748B]">Regular / Overtime</p>
              <p className="font-mono text-base font-semibold tabular-nums text-[#0F172A] mt-0.5">
                {activeReport.totalRegularHours.toFixed(1)}h / {activeReport.totalOvertimeHours.toFixed(1)}h
              </p>
            </div>
            <div className="p-4 sm:px-6">
              <p className="text-xs text-[#64748B]">Base + OT Pay</p>
              <p className="font-mono text-xs font-medium tabular-nums text-[#0F172A] mt-1.5">
                {formatMoney(activeReport.totalBasePay, activeReport.currency)} +{' '}
                {formatMoney(activeReport.totalOvertimePay, activeReport.currency)}
              </p>
            </div>
          </div>

          {loadingLines ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              Loading payroll lines…
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                    <th className="py-3 px-6">Guard</th>
                    <th className="py-3 px-4">Badge</th>
                    <th className="py-3 px-4 text-right">Shifts</th>
                    <th className="py-3 px-4 text-right">Reg Hrs</th>
                    <th className="py-3 px-4 text-right">OT Hrs</th>
                    <th className="py-3 px-4 text-right">Avg Rate</th>
                    <th className="py-3 px-4 text-right">Base Pay</th>
                    <th className="py-3 px-4 text-right">OT Pay</th>
                    <th className="py-3 px-4 text-right">Total Gross</th>
                    <th className="py-3 px-6 text-right no-print">Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {activeLines.map((line) => (
                    <tr key={line.id}>
                      <td className="py-3.5 px-6 font-medium text-[#0F172A] whitespace-nowrap">
                        {line.guardName}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#64748B] whitespace-nowrap">
                        {line.badgeNumber}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {line.shiftsCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {line.regularHours.toFixed(2)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {line.overtimeHours.toFixed(2)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {formatMoney(line.avgHourlyRate, activeReport.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {formatMoney(line.basePay, activeReport.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {formatMoney(line.overtimePay, activeReport.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-[#0F172A]">
                        {formatMoney(line.grossPay, activeReport.currency)}
                      </td>
                      <td className="py-3.5 px-6 text-right no-print whitespace-nowrap">
                        {line.paymentStatus === 'paid' ? (
                          <span className="text-xs font-medium text-[#15803D]">Paid</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handlePaySingleLine(line.id)}
                            className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer"
                          >
                            Mark paid
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#0F172A]/15 bg-[#F8FAFC] font-semibold">
                    <td colSpan={3} className="py-3.5 px-6 text-xs text-[#0F172A]">
                      Total Payroll ({activeReport.totalShifts} shifts)
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#0F172A]">
                      {activeReport.totalRegularHours.toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#0F172A]">
                      {activeReport.totalOvertimeHours.toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4" />
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#0F172A]">
                      {formatMoney(activeReport.totalBasePay, activeReport.currency)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#0F172A]">
                      {formatMoney(activeReport.totalOvertimePay, activeReport.currency)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-sm tabular-nums text-[#0F172A]">
                      {formatMoney(activeReport.totalGrossPay, activeReport.currency)}
                    </td>
                    <td className="no-print" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Print signature footer */}
          <div className="hidden print:grid grid-cols-2 gap-12 px-8 py-10 border-t border-[#E2E8F0] text-xs text-[#475569]">
            <div>
              <div className="border-b border-[#94A3B8] h-8 mb-2" />
              <p>Prepared by · {profile.displayName}</p>
            </div>
            <div>
              <div className="border-b border-[#94A3B8] h-8 mb-2" />
              <p>Authorized by · Date</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Monthly Payroll Reports
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Compile verified shifts into immutable monthly payout statements
          </p>
        </div>

        <div className="inline-flex items-center bg-white border border-[#E2E8F0] rounded-md self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(selectedMonth, -1))}
            className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#F6F8FA] rounded-l-md cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-3 text-sm font-medium text-[#0F172A] whitespace-nowrap min-w-[138px] text-center">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(selectedMonth, 1))}
            className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#F6F8FA] rounded-r-md cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Report Generator Panel */}
      <form
        onSubmit={handleGenerate}
        className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              Generate Report for {formatMonthLabel(selectedMonth)}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Snapshot approved guard shifts into a draft payroll run for review, export, and payment tracking.
              {(monthPendingCount > 0 || monthDisputedCount > 0) && (
                <span className="text-[#B45309]">
                  {' '}
                  · {monthPendingCount} pending, {monthDisputedCount} disputed in this month
                </span>
              )}
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#475569] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={includeLogged}
              onChange={(e) => setIncludeLogged(e.target.checked)}
              className="w-4 h-4 accent-[#1E3A5F]"
            />
            <span>Include unapproved logged shifts</span>
          </label>
        </div>

        {error && (
          <div className="p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1.5">
              Report Title
            </label>
            <input
              type="text"
              value={reportTitle}
              maxLength={120}
              onChange={(e) => setReportTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1.5">
              Reference / Payout Notes
            </label>
            <input
              type="text"
              value={reportNotes}
              maxLength={500}
              onChange={(e) => setReportNotes(e.target.value)}
              placeholder="e.g., Bank batch scheduled for the 28th"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
            />
          </div>
        </div>

        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
            <div>
              <p className="text-xs text-[#64748B]">Guards</p>
              <p className="font-mono text-sm font-semibold tabular-nums text-[#0F172A] mt-0.5">
                {previewSummary.totalGuards}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Shifts</p>
              <p className="font-mono text-sm font-semibold tabular-nums text-[#0F172A] mt-0.5">
                {previewSummary.totalShifts}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Total Hours</p>
              <p className="font-mono text-sm font-semibold tabular-nums text-[#0F172A] mt-0.5">
                {previewSummary.totalHours.toFixed(2)}h
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Estimated Payout</p>
              <p className="font-mono text-sm font-semibold tabular-nums text-[#1E3A5F] mt-0.5">
                {formatMoney(previewSummary.totalGrossPay, profile.currency)}
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={generating || candidateShifts.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-50 rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{generating ? 'Generating…' : 'Generate Monthly Report'}</span>
          </button>
        </div>
      </form>

      {/* Saved Reports Ledger */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0]">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">
            Generated Reports Archive
          </h2>
        </div>

        {reports.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#64748B]">
            No payroll reports saved yet. Generate your first monthly statement above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-6">Month</th>
                  <th className="py-3 px-4">Report Title</th>
                  <th className="py-3 px-4 text-right">Guards</th>
                  <th className="py-3 px-4 text-right">Shifts</th>
                  <th className="py-3 px-4 text-right">Total Hours</th>
                  <th className="py-3 px-4 text-right">Gross Total</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {reports.map((report) => {
                  const st = REPORT_STATUS_STYLE[report.status];
                  return (
                    <tr
                      key={report.id}
                      onClick={() => setActiveReportId(report.id)}
                      className="hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-6 font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                        {formatMonthLabel(report.monthKey)}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-[#0F172A]">
                        {report.reportTitle}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {report.totalGuards}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {report.totalShifts}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {report.totalHours.toFixed(2)}h
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-[#0F172A]">
                        {formatMoney(report.totalGrossPay, report.currency)}
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${st.text}`}>
                        {st.label}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <span className="text-xs font-medium text-[#1E3A5F]">Open</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
