import React, { useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2, History } from 'lucide-react';
import type {
  Guard,
  GuardStatus,
  RateHistoryEntry,
  Shift,
  WorkspaceProfile,
} from '../types/ledger';
import { formatMonthLabel, formatMoney, formatShortDate, round2 } from '../lib/calculations';

interface GuardsViewProps {
  profile: WorkspaceProfile;
  selectedMonth: string;
  guards: Guard[];
  shifts: Shift[];
  rateHistory: RateHistoryEntry[];
  onAddGuard: () => void;
  onEditGuard: (guard: Guard) => void;
  onDeleteGuard: (guard: Guard) => void;
}

export function GuardsView({
  profile,
  selectedMonth,
  guards,
  shifts,
  rateHistory,
  onAddGuard,
  onEditGuard,
  onDeleteGuard,
}: GuardsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | GuardStatus>('all');
  const [showHistory, setShowHistory] = useState(false);

  const monthStatsByGuard = useMemo(() => {
    const map = new Map<string, { hours: number; gross: number; count: number }>();
    for (const s of shifts) {
      if (s.monthKey !== selectedMonth) continue;
      const prev = map.get(s.guardId) || { hours: 0, gross: 0, count: 0 };
      map.set(s.guardId, {
        hours: round2(prev.hours + s.workedHours),
        gross: round2(prev.gross + s.grossPay),
        count: prev.count + 1,
      });
    }
    return map;
  }, [shifts, selectedMonth]);

  const filteredGuards = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return guards.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (q) {
        const hay = `${g.fullName} ${g.badgeNumber} ${g.role} ${g.email} ${g.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [guards, searchTerm, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Guards &amp; Hourly Rates
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            {guards.filter((g) => g.status === 'active').length} active of {guards.length} registered · Totals reflect {formatMonthLabel(selectedMonth)}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium border rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              showHistory
                ? 'bg-[#EEF2F6] border-[#CBD5E1] text-[#1E3A5F]'
                : 'bg-white border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Rate History ({rateHistory.length})</span>
          </button>
          <button
            type="button"
            onClick={onAddGuard}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Guard</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 sm:flex-initial min-w-[240px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search name, badge ID, or role…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E3A5F]"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-md">
          {(['all', 'active', 'inactive'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer capitalize whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Guards Roster Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        {filteredGuards.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-display text-base font-medium text-[#0F172A]">
              {guards.length === 0 ? 'No guards registered yet' : 'No matching guards'}
            </p>
            <p className="text-sm text-[#64748B] mt-1 mb-5">
              {guards.length === 0
                ? 'Add each security guard or invigilator along with their hourly rate.'
                : 'Try adjusting your search or status filter.'}
            </p>
            {guards.length === 0 && (
              <button
                type="button"
                onClick={onAddGuard}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer"
              >
                Add First Guard
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-5 whitespace-nowrap">Badge</th>
                  <th className="py-3 px-4 whitespace-nowrap">Name &amp; Contact</th>
                  <th className="py-3 px-4 whitespace-nowrap">Role</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Hourly Rate</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Month Hrs</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Month Gross</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredGuards.map((guard) => {
                  const stat = monthStatsByGuard.get(guard.id) || { hours: 0, gross: 0, count: 0 };
                  return (
                    <tr key={guard.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3.5 px-5 font-mono text-xs text-[#475569] whitespace-nowrap">
                        {guard.badgeNumber}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-[#0F172A] whitespace-nowrap">
                          {guard.fullName}
                        </p>
                        {(guard.phone || guard.email) && (
                          <p className="text-xs text-[#64748B] mt-0.5 truncate max-w-[240px]">
                            {[guard.phone, guard.email].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#475569] whitespace-nowrap">
                        {guard.role}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-[#1E3A5F] whitespace-nowrap">
                        {formatMoney(guard.hourlyRate, profile.currency)}/h
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                        {stat.hours.toFixed(2)}h
                        <span className="text-[#94A3B8]"> ({stat.count})</span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-medium tabular-nums text-[#0F172A] whitespace-nowrap">
                        {formatMoney(stat.gross, profile.currency)}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${
                          guard.status === 'active' ? 'text-[#15803D]' : 'text-[#64748B]'
                        }`}
                      >
                        {guard.status === 'active' ? 'Active' : 'Inactive'}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditGuard(guard)}
                            className="p-1.5 text-[#475569] hover:bg-[#EEF2F6] rounded-md cursor-pointer"
                            title="Edit guard or hourly rate"
                            aria-label={`Edit ${guard.fullName}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteGuard(guard)}
                            className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                            title="Delete guard"
                            aria-label={`Delete ${guard.fullName}`}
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

      {/* Immutable Rate Change History Ledger */}
      {showHistory && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E8F0]">
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              Hourly Rate Audit History
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Append-only record of every hourly rate adjustment
            </p>
          </div>
          {rateHistory.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              No rate adjustments recorded yet. Updating a guard&apos;s hourly rate logs an entry here automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                    <th className="py-3 px-5">Effective Date</th>
                    <th className="py-3 px-4">Guard</th>
                    <th className="py-3 px-4 text-right">Previous Rate</th>
                    <th className="py-3 px-4 text-right">New Rate</th>
                    <th className="py-3 px-5">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {rateHistory.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-3 px-5 font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                        {formatShortDate(entry.effectiveDate)}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#0F172A]">
                        {entry.guardName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#64748B]">
                        {formatMoney(entry.previousRate, profile.currency)}/h
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-[#1E3A5F]">
                        {formatMoney(entry.newRate, profile.currency)}/h
                      </td>
                      <td className="py-3 px-5 text-xs text-[#475569]">
                        {entry.reason || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
