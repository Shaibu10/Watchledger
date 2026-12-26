import { format, addMonths, parse } from 'date-fns';
import type { CurrencyCode, Guard, GuardPayrollPreviewLine, Shift } from '../types/ledger';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sanitizeCode(value: string, maxLen: number): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maxLen);
}

export function getCurrentMonthKey(): string {
  return format(new Date(), 'yyyy-MM');
}

export function getTodayDateString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const parsed = parse(`${monthKey}-01`, 'yyyy-MM-dd', new Date());
  return format(addMonths(parsed, deltaMonths), 'yyyy-MM');
}

export function formatMonthLabel(monthKey: string): string {
  try {
    const parsed = parse(`${monthKey}-01`, 'yyyy-MM-dd', new Date());
    return format(parsed, 'MMMM yyyy');
  } catch {
    return monthKey;
  }
}

export function formatShortDate(dateStr: string): string {
  try {
    const parsed = parse(dateStr, 'yyyy-MM-dd', new Date());
    return format(parsed, 'MMM d, yyyy');
  } catch {
    return dateStr;
  }
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${round2(amount).toFixed(2)}`;
  }
}

export function formatHours(hours: number): string {
  return `${round2(hours).toFixed(2)} hrs`;
}

export function getShiftSiteIds(shift: Pick<Shift, 'siteId' | 'siteIds'>): string[] {
  const list =
    Array.isArray(shift.siteIds) && shift.siteIds.length > 0
      ? shift.siteIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
      : [shift.siteId];
  return Array.from(new Set(list));
}

export function getShiftSiteNames(shift: Pick<Shift, 'siteName' | 'siteNames'>): string[] {
  const list =
    Array.isArray(shift.siteNames) && shift.siteNames.length > 0
      ? shift.siteNames.filter((name) => typeof name === 'string' && name.trim().length > 0)
      : [shift.siteName];
  return list.length > 0 ? list : [shift.siteName];
}

export function formatShiftSitesLabel(shift: Pick<Shift, 'siteName' | 'siteNames'>): string {
  return getShiftSiteNames(shift).join(', ');
}

export function shiftMatchesSite(
  shift: Pick<Shift, 'siteId' | 'siteIds'>,
  siteId: string,
): boolean {
  return getShiftSiteIds(shift).includes(siteId);
}

export interface ShiftPayBreakdown {
  isOvernight: boolean;
  totalMinutes: number;
  workedHours: number;
  regularHours: number;
  overtimeHours: number;
  basePay: number;
  overtimePay: number;
  grossPay: number;
}

/**
 * Calculates shift duration and pay breakdown. Handles overnight shifts cleanly
 * (e.g., 22:00 to 06:00 = 8.00 hours).
 */
export function calculateShiftPay(
  startTime: string,
  endTime: string,
  breakMinutes: number,
  hourlyRate: number,
  overtimeThresholdHours: number,
  overtimeMultiplier: number,
): ShiftPayBreakdown {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);

  if (
    Number.isNaN(sh) ||
    Number.isNaN(sm) ||
    Number.isNaN(eh) ||
    Number.isNaN(em)
  ) {
    return {
      isOvernight: false,
      totalMinutes: 0,
      workedHours: 0,
      regularHours: 0,
      overtimeHours: 0,
      basePay: 0,
      overtimePay: 0,
      grossPay: 0,
    };
  }

  const startMins = sh * 60 + sm;
  let endMins = eh * 60 + em;
  const isOvernight = endMins <= startMins;
  if (isOvernight) {
    endMins += 24 * 60;
  }

  const safeBreak = Math.max(0, Math.min(480, Math.round(breakMinutes || 0)));
  const rawMinutes = Math.max(0, endMins - startMins);
  const netMinutes = Math.max(0, rawMinutes - safeBreak);
  const workedHours = round2(Math.min(24, netMinutes / 60));

  const safeThreshold = Math.max(1, Math.min(24, overtimeThresholdHours || 8));
  const safeMultiplier = Math.max(1, Math.min(5, overtimeMultiplier || 1.5));
  const safeRate = Math.max(0, Math.min(10000, hourlyRate || 0));

  const regularHours = round2(Math.min(workedHours, safeThreshold));
  const overtimeHours = round2(Math.max(0, workedHours - safeThreshold));
  const basePay = round2(regularHours * safeRate);
  const overtimePay = round2(overtimeHours * safeRate * safeMultiplier);
  const grossPay = round2(basePay + overtimePay);

  return {
    isOvernight,
    totalMinutes: rawMinutes,
    workedHours,
    regularHours,
    overtimeHours,
    basePay,
    overtimePay,
    grossPay,
  };
}

export function buildPayrollSummaryFromShifts(
  shifts: Shift[],
  guards: Guard[],
): {
  lines: GuardPayrollPreviewLine[];
  totalGuards: number;
  totalShifts: number;
  totalHours: number;
  totalRegularHours: number;
  totalOvertimeHours: number;
  totalBasePay: number;
  totalOvertimePay: number;
  totalGrossPay: number;
} {
  const guardMap = new Map(guards.map((g) => [g.id, g]));
  const buckets = new Map<
    string,
    {
      guardId: string;
      guardName: string;
      badgeNumber: string;
      shiftsCount: number;
      regularHours: number;
      overtimeHours: number;
      totalHours: number;
      basePay: number;
      overtimePay: number;
      grossPay: number;
      weightedRateSum: number;
    }
  >();

  for (const s of shifts) {
    const existing = buckets.get(s.guardId);
    const matchedGuard = guardMap.get(s.guardId);
    if (existing) {
      existing.shiftsCount += 1;
      existing.regularHours = round2(existing.regularHours + s.regularHours);
      existing.overtimeHours = round2(existing.overtimeHours + s.overtimeHours);
      existing.totalHours = round2(existing.totalHours + s.workedHours);
      existing.basePay = round2(existing.basePay + s.basePay);
      existing.overtimePay = round2(existing.overtimePay + s.overtimePay);
      existing.grossPay = round2(existing.grossPay + s.grossPay);
      existing.weightedRateSum += s.hourlyRate * s.workedHours;
    } else {
      buckets.set(s.guardId, {
        guardId: s.guardId,
        guardName: s.guardName || matchedGuard?.fullName || 'Unknown Guard',
        badgeNumber: matchedGuard?.badgeNumber || 'N-A',
        shiftsCount: 1,
        regularHours: round2(s.regularHours),
        overtimeHours: round2(s.overtimeHours),
        totalHours: round2(s.workedHours),
        basePay: round2(s.basePay),
        overtimePay: round2(s.overtimePay),
        grossPay: round2(s.grossPay),
        weightedRateSum: s.hourlyRate * s.workedHours,
      });
    }
  }

  const lines: GuardPayrollPreviewLine[] = Array.from(buckets.values())
    .map((b) => ({
      guardId: b.guardId,
      guardName: b.guardName,
      badgeNumber: b.badgeNumber,
      shiftsCount: b.shiftsCount,
      regularHours: b.regularHours,
      overtimeHours: b.overtimeHours,
      totalHours: b.totalHours,
      avgHourlyRate: b.totalHours > 0 ? round2(b.weightedRateSum / b.totalHours) : 0,
      basePay: b.basePay,
      overtimePay: b.overtimePay,
      grossPay: b.grossPay,
    }))
    .sort((a, b) => b.grossPay - a.grossPay);

  const totalShifts = shifts.length;
  const totalHours = round2(lines.reduce((acc, l) => acc + l.totalHours, 0));
  const totalRegularHours = round2(lines.reduce((acc, l) => acc + l.regularHours, 0));
  const totalOvertimeHours = round2(lines.reduce((acc, l) => acc + l.overtimeHours, 0));
  const totalBasePay = round2(lines.reduce((acc, l) => acc + l.basePay, 0));
  const totalOvertimePay = round2(lines.reduce((acc, l) => acc + l.overtimePay, 0));
  const totalGrossPay = round2(lines.reduce((acc, l) => acc + l.grossPay, 0));

  return {
    lines,
    totalGuards: lines.length,
    totalShifts,
    totalHours,
    totalRegularHours,
    totalOvertimeHours,
    totalBasePay,
    totalOvertimePay,
    totalGrossPay,
  };
}

/**
 * Escapes CSV cell safely and neutralizes spreadsheet formula injection.
 */
function escapeCsvCell(raw: string | number): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
