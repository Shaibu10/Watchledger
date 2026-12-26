import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Download,
  Check,
  AlertCircle,
  Pencil,
  Trash2,
  CheckCheck,
  FileDown,
} from 'lucide-react';
import type { Shift, ShiftStatus, Site, WorkspaceProfile } from '../types/ledger';
import {
  downloadCsv,
  formatMonthLabel,
  formatMoney,
  formatShiftSitesLabel,
  formatShortDate,
  getShiftSiteNames,
  round2,
  shiftMatchesSite,
  shiftMonthKey,
} from '../lib/calculations';
import { ShiftPdfExportModal } from './ShiftPdfExportModal';

interface ShiftsViewProps {
  profile: WorkspaceProfile;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  shifts: Shift[];
  sites: Site[];
  onOpenNewShift: () => void;
  onEditShift: (shift: Shift) => void;
  onDeleteShift: (shift: Shift) => void;
  onUpdateShiftStatus: (shiftId: string, status: ShiftStatus) => Promise<void>;
  onBulkApprove: (shiftIds: string[]) => Promise<void>;
}

const STATUS_FILTERS: { id: 'all' | ShiftStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'logged', label: 'Logged' },
  { id: 'approved', label: 'Approved' },
  { id: 'disputed', label: 'Disputed' },
];

const STATUS_STYLE: Record<ShiftStatus, { text: string; label: string }> = {
  approved: { text: 'text-[#15803D]', label: 'Approved' },
  logged: { text: 'text-[#B45309]', label: 'Pending' },
  disputed: { text: 'text-[#B91C1C]', label: 'Disputed' },
};

export function ShiftsView({
  profile,
  selectedMonth,
  onChangeMonth,
  shifts,
  sites,
  onOpenNewShift,
  onEditShift,
  onDeleteShift,
  onUpdateShiftStatus,
  onBulkApprove,
}: ShiftsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ShiftStatus>('all');
  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [approvingBulk, setApprovingBulk] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  const monthShifts = useMemo(
    () => shifts.filter((s) => s.monthKey === selectedMonth),
    [shifts, selectedMonth],
  );

  const filteredShifts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return monthShifts.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (siteFilter !== 'all' && !shiftMatchesSite(s, siteFilter)) return false;
      if (q) {
        const hay = `${s.guardName} ${formatShiftSitesLabel(s)} ${s.notes} ${s.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthShifts, searchTerm, statusFilter, siteFilter]);

  const loggedVisibleIds = useMemo(
    () => filteredShifts.filter((s) => s.status === 'logged').map((s) => s.id),
    [filteredShifts],
  );

  const totals = useMemo(() => {
    return {
      hours: round2(filteredShifts.reduce((acc, s) => acc + s.workedHours, 0)),
      otHours: round2(filteredShifts.reduce((acc, s) => acc + s.overtimeHours, 0)),
      gross: round2(filteredShifts.reduce((acc, s) => acc + s.grossPay, 0)),
    };
  }, [filteredShifts]);

  async function handleBulkApprove() {
    if (loggedVisibleIds.length === 0) return;
    setApprovingBulk(true);
    try {
      await onBulkApprove(loggedVisibleIds);
    } finally {
      setApprovingBulk(false);
    }
  }

  function handleExportCsv() {
    downloadCsv(
      `watchledger-shifts-${selectedMonth}.csv`,
      [
        'Date',
        'Guard',
        'Site',
        'Start',
        'End',
        'Break (min)',
        'Regular Hrs',
        'Overtime Hrs',
        'Total Hrs',
        `Hourly Rate (${profile.currency})`,
        'OT Multiplier',
        `Base Pay (${profile.currency})`,
        `OT Pay (${profile.currency})`,
        `Gross Pay (${profile.currency})`,
        'Status',
        'Notes',
      ],
      filteredShifts.map((s) => [
        s.date,
        s.guardName,
        formatShiftSitesLabel(s),
        s.startTime,
        s.endTime,
        s.breakMinutes,
        s.regularHours.toFixed(2),
        s.overtimeHours.toFixed(2),
        s.workedHours.toFixed(2),
        s.hourlyRate.toFixed(2),
        s.overtimeMultiplier.toFixed(2),
        s.basePay.toFixed(2),
        s.overtimePay.toFixed(2),
        s.grossPay.toFixed(2),
        s.status,
        s.notes,
      ]),
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Shift Log
          </h1>
          <p className="text-sm text-[#64748B] mt-1 tabular-nums">
            {filteredShifts.length} shifts · {totals.hours.toFixed(2)} hrs ·{' '}
            {formatMoney(totals.gross, profile.currency)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center bg-white border border-[#E2E8F0] rounded-md">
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

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredShifts.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F6F8FA] disabled:opacity-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setPdfModalOpen(true)}
            disabled={shifts.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-initial min-w-[220px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search guard, site, or note…"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E3A5F]"
            />
          </div>

          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E3A5F]"
            aria-label="Filter by site"
          >
            <option value="all">All Sites</option>
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-md">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === f.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loggedVisibleIds.length > 0 && (
          <button
            type="button"
            onClick={handleBulkApprove}
            disabled={approvingBulk}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#15803D] bg-white border border-[#BBF7D0] hover:bg-[#F0FDF4] rounded-md cursor-pointer whitespace-nowrap self-start lg:self-auto"
          >
            <CheckCheck className="w-4 h-4" />
            <span>
              {approvingBulk
                ? 'Approving…'
                : `Approve ${loggedVisibleIds.length} Pending`}
            </span>
          </button>
        )}
      </div>

      {/* High-Density Data Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        {filteredShifts.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-display text-base font-medium text-[#0F172A]">
              No shifts match your view
            </p>
            <p className="text-sm text-[#64748B] mt-1 mb-5">
              {monthShifts.length === 0
                ? `Log your first invigilation shift for ${formatMonthLabel(selectedMonth)}.`
                : 'Try adjusting the search query or status filter.'}
            </p>
            {monthShifts.length === 0 && (
              <button
                type="button"
                onClick={onOpenNewShift}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer"
              >
                Log First Shift
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-5 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Guard</th>
                  <th className="py-3 px-4 whitespace-nowrap">Site</th>
                  <th className="py-3 px-4 whitespace-nowrap">Window</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Hours</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Rate</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Gross Pay</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredShifts.map((shift) => {
                  const st = STATUS_STYLE[shift.status];
                  return (
                    <tr key={shift.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3 px-5 font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                        {formatShortDate(shift.date)}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#0F172A] whitespace-nowrap">
                        {shift.guardName}
                      </td>
                      <td className="py-3 px-4 text-[#475569] max-w-[230px]">
                        {(() => {
                          const names = getShiftSiteNames(shift);
                          const allLabel = names.join(', ');
                          return (
                            <div title={allLabel} className="min-w-0">
                              <span className="block truncate">{names[0]}</span>
                              {names.length > 1 && (
                                <span className="block text-[11px] text-[#64748B] truncate">
                                  {names.slice(1).join(' · ')}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                        {shift.startTime}–{shift.endTime}
                        {shift.breakMinutes > 0 && (
                          <span className="text-[#94A3B8]"> · {shift.breakMinutes}m</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#0F172A] whitespace-nowrap">
                        {shift.workedHours.toFixed(2)}h
                        {shift.overtimeHours > 0 && (
                          <span className="block text-[11px] text-[#B45309]">
                            +{shift.overtimeHours.toFixed(2)}h OT
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                        {formatMoney(shift.hourlyRate, profile.currency)}/h
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#0F172A] whitespace-nowrap">
                        {formatMoney(shift.grossPay, profile.currency)}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${st.text}`}>
                        {st.label}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {shift.status !== 'approved' && (
                            <button
                              type="button"
                              onClick={() => onUpdateShiftStatus(shift.id, 'approved')}
                              className="p-1.5 text-[#15803D] hover:bg-[#F0FDF4] rounded-md cursor-pointer"
                              title="Approve shift"
                              aria-label="Approve shift"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          )}
                          {shift.status !== 'disputed' && (
                            <button
                              type="button"
                              onClick={() => onUpdateShiftStatus(shift.id, 'disputed')}
                              className="p-1.5 text-[#B45309] hover:bg-[#FFFBEB] rounded-md cursor-pointer"
                              title="Mark disputed"
                              aria-label="Mark disputed"
                            >
                              <AlertCircle className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditShift(shift)}
                            className="p-1.5 text-[#475569] hover:bg-[#EEF2F6] rounded-md cursor-pointer"
                            title="Edit shift"
                            aria-label="Edit shift"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteShift(shift)}
                            className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                            title="Delete shift"
                            aria-label="Delete shift"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ShiftPdfExportModal
        open={pdfModalOpen}
        profile={profile}
        selectedMonth={selectedMonth}
        shifts={shifts}
        sites={sites}
        defaultStatusFilter={statusFilter}
        defaultSiteFilter={siteFilter}
        onClose={() => setPdfModalOpen(false)}
      />
    </div>
  );
}
