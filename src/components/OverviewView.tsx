import React, { useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Check,
  AlertCircle,
  ArrowRight,
  Database,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AppSection,
  Guard,
  PayrollReport,
  Shift,
  ShiftStatus,
  WorkspaceProfile,
} from '../types/ledger';
import {
  buildPayrollSummaryFromShifts,
  formatMonthLabel,
  formatMoney,
  formatShiftSitesLabel,
  formatShortDate,
  round2,
  shiftMonthKey,
} from '../lib/calculations';

interface OverviewViewProps {
  profile: WorkspaceProfile;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  guards: Guard[];
  shifts: Shift[];
  reports: PayrollReport[];
  onQuickShiftStatus: (shiftId: string, status: ShiftStatus) => Promise<void>;
  onNavigate: (section: AppSection) => void;
  onOpenNewShift: () => void;
  onLoadSampleData: () => Promise<void>;
  seedingSample: boolean;
}

export function OverviewView({
  profile,
  selectedMonth,
  onChangeMonth,
  guards,
  shifts,
  reports,
  onQuickShiftStatus,
  onNavigate,
  onOpenNewShift,
  onLoadSampleData,
  seedingSample,
}: OverviewViewProps) {
  const monthShifts = useMemo(
    () => shifts.filter((s) => s.monthKey === selectedMonth),
    [shifts, selectedMonth],
  );

  const monthStats = useMemo(() => {
    const approved = monthShifts.filter((s) => s.status === 'approved');
    const pending = monthShifts.filter((s) => s.status === 'logged');
    const disputed = monthShifts.filter((s) => s.status === 'disputed');
    const totalHours = round2(monthShifts.reduce((acc, s) => acc + s.workedHours, 0));
    const totalOtHours = round2(monthShifts.reduce((acc, s) => acc + s.overtimeHours, 0));
    const totalGross = round2(monthShifts.reduce((acc, s) => acc + s.grossPay, 0));
    const approvedGross = round2(approved.reduce((acc, s) => acc + s.grossPay, 0));
    const activeGuardsCount = guards.filter((g) => g.status === 'active').length;
    return {
      approvedCount: approved.length,
      pendingCount: pending.length,
      disputedCount: disputed.length,
      totalHours,
      totalOtHours,
      totalGross,
      approvedGross,
      activeGuardsCount,
    };
  }, [monthShifts, guards]);

  const topEarners = useMemo(() => {
    const summary = buildPayrollSummaryFromShifts(monthShifts, guards);
    return summary.lines.slice(0, 6);
  }, [monthShifts, guards]);

  const pendingQueue = useMemo(
    () =>
      monthShifts
        .filter((s) => s.status === 'logged' || s.status === 'disputed')
        .slice(0, 5),
    [monthShifts],
  );

  const chartData = useMemo(() => {
    const months = [-5, -4, -3, -2, -1, 0].map((d) => shiftMonthKey(selectedMonth, d));
    return months.map((mk) => {
      const mShifts = shifts.filter((s) => s.monthKey === mk);
      const approvedPay = round2(
        mShifts.filter((s) => s.status === 'approved').reduce((acc, s) => acc + s.grossPay, 0),
      );
      const pendingPay = round2(
        mShifts.filter((s) => s.status !== 'approved').reduce((acc, s) => acc + s.grossPay, 0),
      );
      const label = formatMonthLabel(mk).split(' ')[0].slice(0, 3);
      return {
        monthKey: mk,
        label,
        approvedPay,
        pendingPay,
        hours: round2(mShifts.reduce((acc, s) => acc + s.workedHours, 0)),
      };
    });
  }, [selectedMonth, shifts]);

  const currentMonthReport = useMemo(
    () => reports.find((r) => r.monthKey === selectedMonth),
    [reports, selectedMonth],
  );

  const hasAnyData = guards.length > 0 || shifts.length > 0;

  return (
    <div className="space-y-8">
      {/* Workspace Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            {formatMonthLabel(selectedMonth)} Summary
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            {currentMonthReport
              ? `Payroll report: ${currentMonthReport.reportTitle} · ${currentMonthReport.status.charAt(0).toUpperCase() + currentMonthReport.status.slice(1)}`
              : `No payroll report generated yet for ${formatMonthLabel(selectedMonth)}`}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex items-center bg-white border border-[#E2E8F0] rounded-md">
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonthKey(selectedMonth, -1))}
              className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#F6F8FA] rounded-l-md transition-colors cursor-pointer"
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
              className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#F6F8FA] rounded-r-md transition-colors cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty Workspace Onboarding Banner */}
      {!hasAnyData && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="font-display text-lg font-semibold text-[#0F172A] mb-1.5">
              Set up your invigilation roster
            </h2>
            <p className="text-sm text-[#475569] leading-relaxed">
              Add your security guards, hourly rates, and exam hall sites to start tracking shifts and generating monthly payroll reports—or load a sample dataset to explore the ledger right away.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onLoadSampleData}
              disabled={seedingSample}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
            >
              <Database className="w-4 h-4" />
              <span>{seedingSample ? 'Loading Sample Data…' : 'Load Sample Dataset'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('guards')}
              className="px-4 py-2 text-sm font-medium text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F6F8FA] rounded-md cursor-pointer whitespace-nowrap"
            >
              Add Guard Manually
            </button>
          </div>
        </div>
      )}

      {/* Flat Hairline-Divided 4-Column KPI Strip */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
        <div className="p-6">
          <p className="text-xs font-medium text-[#64748B]">Gross Payroll ({selectedMonth})</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-2">
            {formatMoney(monthStats.totalGross, profile.currency)}
          </p>
          <p className="text-xs text-[#64748B] mt-2 tabular-nums">
            {formatMoney(monthStats.approvedGross, profile.currency)} approved
          </p>
        </div>

        <div className="p-6">
          <p className="text-xs font-medium text-[#64748B]">Total Hours Logged</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-2">
            {monthStats.totalHours.toFixed(2)} hrs
          </p>
          <p className="text-xs text-[#64748B] mt-2 tabular-nums">
            {monthStats.totalOtHours.toFixed(2)} hrs overtime
          </p>
        </div>

        <div className="p-6">
          <p className="text-xs font-medium text-[#64748B]">Shift Verification</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-2">
            {monthStats.approvedCount} / {monthShifts.length}
          </p>
          <p className="text-xs text-[#64748B] mt-2">
            {monthStats.pendingCount} pending · {monthStats.disputedCount} disputed
          </p>
        </div>

        <div className="p-6">
          <p className="text-xs font-medium text-[#64748B]">Active Roster</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-2">
            {monthStats.activeGuardsCount}
          </p>
          <p className="text-xs text-[#64748B] mt-2">
            {guards.length} total guards registered
          </p>
        </div>
      </div>

      {/* Main Split: Payroll Trend Chart + Pending Approval Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Six-Month Payroll Trend
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Approved payout vs unverified logged shifts ({profile.currency})
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#475569]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#1E3A5F] rounded-[2px]" />
                Approved
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#CBD5E1] rounded-[2px]" />
                Pending / Disputed
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  width={56}
                />
                <Tooltip
                  cursor={{ fill: '#F1F5F9' }}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                  formatter={(val: unknown, name: unknown) => [
                    formatMoney(Number(val) || 0, profile.currency),
                    name === 'approvedPay' ? 'Approved' : 'Pending / Disputed',
                  ]}
                />
                <Bar dataKey="approvedPay" stackId="a" fill="#1E3A5F" radius={[0, 0, 0, 0]} maxBarSize={42} />
                <Bar dataKey="pendingPay" stackId="a" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Pending Verification Queue */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg flex flex-col">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              Shifts Awaiting Review
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('shifts')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>All shifts</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingQueue.length === 0 ? (
            <div className="p-8 text-center my-auto">
              <p className="text-sm font-medium text-[#0F172A]">All caught up</p>
              <p className="text-xs text-[#64748B] mt-1 mb-4">
                No logged or disputed shifts remain for {formatMonthLabel(selectedMonth)}.
              </p>
              <button
                type="button"
                onClick={onOpenNewShift}
                className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer"
              >
                Log another shift
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#E2E8F0]">
              {pendingQueue.map((shift) => (
                <li key={shift.id} className="px-6 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0F172A] truncate">
                      {shift.guardName}
                    </p>
                    <p className="text-xs text-[#64748B] truncate mt-0.5" title={formatShiftSitesLabel(shift)}>
                      {formatShortDate(shift.date)} · {formatShiftSitesLabel(shift)} ·{' '}
                      <span className="font-mono tabular-nums">
                        {shift.workedHours.toFixed(2)}h
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-xs font-medium tabular-nums text-[#0F172A] mr-1">
                      {formatMoney(shift.grossPay, profile.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onQuickShiftStatus(shift.id, 'approved')}
                      className="p-1.5 text-[#15803D] hover:bg-[#F0FDF4] rounded-md transition-colors cursor-pointer"
                      title="Approve shift"
                      aria-label={`Approve shift for ${shift.guardName}`}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    {shift.status !== 'disputed' && (
                      <button
                        type="button"
                        onClick={() => onQuickShiftStatus(shift.id, 'disputed')}
                        className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                        title="Flag as disputed"
                        aria-label={`Dispute shift for ${shift.guardName}`}
                      >
                        <AlertCircle className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Month Guard Breakdown Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              Guard Earnings Breakdown
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              All logged shifts in {formatMonthLabel(selectedMonth)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('payroll')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] border border-[#CBD5E1] hover:bg-[#F6F8FA] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Open Payroll Reports</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {topEarners.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-[#475569]">
              No shifts logged for {formatMonthLabel(selectedMonth)}.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-6">Guard</th>
                  <th className="py-3 px-4 text-right">Shifts</th>
                  <th className="py-3 px-4 text-right">Regular</th>
                  <th className="py-3 px-4 text-right">Overtime</th>
                  <th className="py-3 px-4 text-right">Avg Rate</th>
                  <th className="py-3 px-6 text-right">Gross Pay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {topEarners.map((line) => (
                  <tr key={line.guardId} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3 px-6">
                      <span className="font-medium text-[#0F172A]">{line.guardName}</span>
                      <span className="ml-2 font-mono text-xs text-[#64748B]">
                        {line.badgeNumber}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                      {line.shiftsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                      {line.regularHours.toFixed(2)}h
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                      {line.overtimeHours.toFixed(2)}h
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                      {formatMoney(line.avgHourlyRate, profile.currency)}/h
                    </td>
                    <td className="py-3 px-6 text-right font-mono font-semibold tabular-nums text-[#0F172A]">
                      {formatMoney(line.grossPay, profile.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
