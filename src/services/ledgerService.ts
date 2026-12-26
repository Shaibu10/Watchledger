import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildPayrollSummaryFromShifts,
  calculateShiftPay,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayDateString,
  round2,
  sanitizeCode,
  shiftMonthKey,
} from '../lib/calculations';
import {
  SCHEMA_LIMITS,
  type CurrencyCode,
  type Guard,
  type GuardRole,
  type GuardStatus,
  type PayrollLine,
  type PayrollReport,
  type RateHistoryEntry,
  type Shift,
  type ShiftStatus,
  type Site,
  type WorkspaceProfile,
} from '../types/ledger';

function userPath(uid: string): string {
  return `users/${uid}`;
}

function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, SCHEMA_LIMITS.ID_MAX);
}

// ------------------------------------------------------------------
// Workspace Profile
// ------------------------------------------------------------------
export async function getOrCreateWorkspaceProfile(
  uid: string,
  displayName: string,
): Promise<WorkspaceProfile> {
  const path = userPath(uid);
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as WorkspaceProfile;
    }
    const cleanDisplay = clampStr(displayName || 'Coordinator', SCHEMA_LIMITS.DISPLAY_NAME_MAX) || 'Coordinator';
    const profilePayload = {
      ownerId: uid,
      displayName: cleanDisplay,
      organizationName: 'WatchLedger Security Ops',
      currency: 'USD' as CurrencyCode,
      overtimeThresholdHours: 8,
      overtimeMultiplier: 1.5,
      defaultHourlyRate: 22,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profilePayload);
    return {
      ownerId: uid,
      displayName: cleanDisplay,
      organizationName: 'WatchLedger Security Ops',
      currency: 'USD',
      overtimeThresholdHours: 8,
      overtimeMultiplier: 1.5,
      defaultHourlyRate: 22,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function sanitizeOrgIcon(raw?: string): string {
  const val = (raw || '').trim();
  if (!val) return '';
  if (val.length > SCHEMA_LIMITS.ORG_ICON_MAX) {
    throw new Error('Organization icon is too large. Please use a smaller image.');
  }
  const isDataImg = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val);
  const isHttps = /^https:\/\/[^\s]+$/.test(val);
  if (!isDataImg && !isHttps) {
    throw new Error('Organization icon must be an uploaded PNG/JPG/WebP image or an https:// URL.');
  }
  return val;
}

export async function updateWorkspaceProfile(
  uid: string,
  updates: {
    displayName: string;
    organizationName: string;
    organizationMotto?: string;
    organizationEmail?: string;
    organizationPhones?: string;
    organizationLocation?: string;
    organizationIcon?: string;
    currency: CurrencyCode;
    overtimeThresholdHours: number;
    overtimeMultiplier: number;
    defaultHourlyRate: number;
  },
): Promise<void> {
  const path = userPath(uid);
  const cleanIcon = sanitizeOrgIcon(updates.organizationIcon);
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampStr(updates.displayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX) || 'Coordinator',
      organizationName: clampStr(updates.organizationName, SCHEMA_LIMITS.ORG_NAME_MAX) || 'Security Ops',
      organizationMotto: clampStr(updates.organizationMotto || '', SCHEMA_LIMITS.ORG_MOTTO_MAX),
      organizationEmail: clampStr(updates.organizationEmail || '', SCHEMA_LIMITS.EMAIL_MAX),
      organizationPhones: clampStr(updates.organizationPhones || '', SCHEMA_LIMITS.ORG_PHONES_MAX),
      organizationLocation: clampStr(updates.organizationLocation || '', SCHEMA_LIMITS.ORG_LOCATION_MAX),
      organizationIcon: cleanIcon,
      currency: updates.currency,
      overtimeThresholdHours: Math.max(
        SCHEMA_LIMITS.OT_THRESHOLD_MIN,
        Math.min(SCHEMA_LIMITS.OT_THRESHOLD_MAX, round2(updates.overtimeThresholdHours)),
      ),
      overtimeMultiplier: Math.max(
        SCHEMA_LIMITS.OT_MULTIPLIER_MIN,
        Math.min(SCHEMA_LIMITS.OT_MULTIPLIER_MAX, round2(updates.overtimeMultiplier)),
      ),
      defaultHourlyRate: Math.max(
        0,
        Math.min(SCHEMA_LIMITS.HOURLY_RATE_MAX, round2(updates.defaultHourlyRate)),
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ------------------------------------------------------------------
// Sites / Exam Halls
// ------------------------------------------------------------------
export async function fetchSites(uid: string): Promise<Site[]> {
  const path = `users/${uid}/sites`;
  try {
    const q = query(collection(db, 'users', uid, 'sites'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Site, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSite(
  uid: string,
  input: {
    name: string;
    code: string;
    address: string;
    defaultHourlyRate: number;
    isActive: boolean;
  },
): Promise<Site> {
  const id = makeDocId('site');
  const path = `users/${uid}/sites/${id}`;
  const cleanCode = sanitizeCode(input.code, SCHEMA_LIMITS.SITE_CODE_MAX) || sanitizeCode(id, 10);
  const data = {
    ownerId: uid,
    name: clampStr(input.name, SCHEMA_LIMITS.SITE_NAME_MAX),
    code: cleanCode,
    address: clampStr(input.address, SCHEMA_LIMITS.ADDRESS_MAX),
    defaultHourlyRate: Math.max(0, Math.min(SCHEMA_LIMITS.HOURLY_RATE_MAX, round2(input.defaultHourlyRate))),
    isActive: Boolean(input.isActive),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'sites', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...data };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSite(
  uid: string,
  siteId: string,
  input: {
    name: string;
    code: string;
    address: string;
    defaultHourlyRate: number;
    isActive: boolean;
  },
): Promise<void> {
  const path = `users/${uid}/sites/${siteId}`;
  const cleanCode = sanitizeCode(input.code, SCHEMA_LIMITS.SITE_CODE_MAX) || 'SITE';
  try {
    await updateDoc(doc(db, 'users', uid, 'sites', siteId), {
      name: clampStr(input.name, SCHEMA_LIMITS.SITE_NAME_MAX),
      code: cleanCode,
      address: clampStr(input.address, SCHEMA_LIMITS.ADDRESS_MAX),
      defaultHourlyRate: Math.max(0, Math.min(SCHEMA_LIMITS.HOURLY_RATE_MAX, round2(input.defaultHourlyRate))),
      isActive: Boolean(input.isActive),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSite(uid: string, siteId: string): Promise<void> {
  const path = `users/${uid}/sites/${siteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'sites', siteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Guards / Invigilators Roster
// ------------------------------------------------------------------
export async function fetchGuards(uid: string): Promise<Guard[]> {
  const path = `users/${uid}/guards`;
  try {
    const q = query(collection(db, 'users', uid, 'guards'), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Guard, 'id'>) }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createGuard(
  uid: string,
  input: {
    fullName: string;
    badgeNumber: string;
    role: GuardRole;
    hourlyRate: number;
    status: GuardStatus;
    email: string;
    phone: string;
    notes: string;
  },
): Promise<Guard> {
  const id = makeDocId('grd');
  const path = `users/${uid}/guards/${id}`;
  const cleanBadge = sanitizeCode(input.badgeNumber, SCHEMA_LIMITS.BADGE_MAX) || sanitizeCode(id, 10);
  const data = {
    ownerId: uid,
    fullName: clampStr(input.fullName, SCHEMA_LIMITS.GUARD_NAME_MAX),
    badgeNumber: cleanBadge,
    role: input.role,
    hourlyRate: Math.max(0, Math.min(SCHEMA_LIMITS.HOURLY_RATE_MAX, round2(input.hourlyRate))),
    status: input.status,
    email: clampStr(input.email, SCHEMA_LIMITS.EMAIL_MAX),
    phone: clampStr(input.phone, SCHEMA_LIMITS.PHONE_MAX),
    notes: clampStr(input.notes, SCHEMA_LIMITS.NOTES_MAX),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'guards', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...data };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGuard(
  uid: string,
  guard: Guard,
  input: {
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
  },
): Promise<void> {
  const path = `users/${uid}/guards/${guard.id}`;
  const cleanRate = Math.max(0, Math.min(SCHEMA_LIMITS.HOURLY_RATE_MAX, round2(input.hourlyRate)));
  const cleanBadge = sanitizeCode(input.badgeNumber, SCHEMA_LIMITS.BADGE_MAX) || guard.badgeNumber;
  const cleanName = clampStr(input.fullName, SCHEMA_LIMITS.GUARD_NAME_MAX);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'guards', guard.id), {
      fullName: cleanName,
      badgeNumber: cleanBadge,
      role: input.role,
      hourlyRate: cleanRate,
      status: input.status,
      email: clampStr(input.email, SCHEMA_LIMITS.EMAIL_MAX),
      phone: clampStr(input.phone, SCHEMA_LIMITS.PHONE_MAX),
      notes: clampStr(input.notes, SCHEMA_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });

    if (round2(guard.hourlyRate) !== cleanRate) {
      const historyId = makeDocId('rh');
      const effDate =
        input.rateEffectiveDate && SCHEMA_LIMITS.DATE_PATTERN.test(input.rateEffectiveDate)
          ? input.rateEffectiveDate
          : getTodayDateString();
      batch.set(doc(db, 'users', uid, 'rateHistory', historyId), {
        ownerId: uid,
        guardId: guard.id,
        guardName: cleanName,
        previousRate: round2(guard.hourlyRate),
        newRate: cleanRate,
        reason: clampStr(input.rateChangeReason || 'Hourly rate adjustment', SCHEMA_LIMITS.REASON_MAX),
        effectiveDate: effDate,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteGuard(uid: string, guardId: string): Promise<void> {
  const path = `users/${uid}/guards/${guardId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'guards', guardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Rate History
// ------------------------------------------------------------------
export async function fetchRateHistory(uid: string): Promise<RateHistoryEntry[]> {
  const path = `users/${uid}/rateHistory`;
  try {
    const q = query(collection(db, 'users', uid, 'rateHistory'), where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<RateHistoryEntry, 'id'>) }))
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ------------------------------------------------------------------
// Shifts
// ------------------------------------------------------------------
export async function fetchShifts(uid: string): Promise<Shift[]> {
  const path = `users/${uid}/shifts`;
  try {
    const q = query(collection(db, 'users', uid, 'shifts'), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Shift, 'id'>) }))
      .sort((a, b) => {
        const dCmp = b.date.localeCompare(a.date);
        return dCmp !== 0 ? dCmp : b.startTime.localeCompare(a.startTime);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function normalizeShiftSites(input: {
  siteId: string;
  siteName: string;
  siteIds?: string[];
  siteNames?: string[];
}): {
  siteId: string;
  siteName: string;
  siteIds: string[];
  siteNames: string[];
} {
  const rawIds =
    Array.isArray(input.siteIds) && input.siteIds.length > 0 ? input.siteIds : [input.siteId];
  const rawNames =
    Array.isArray(input.siteNames) && input.siteNames.length === rawIds.length
      ? input.siteNames
      : [input.siteName];

  const seen = new Set<string>();
  const siteIds: string[] = [];
  const siteNames: string[] = [];

  for (let i = 0; i < rawIds.length; i += 1) {
    const id = (rawIds[i] || '').trim();
    const name = clampStr(rawNames[i] || input.siteName || '', SCHEMA_LIMITS.SITE_NAME_MAX);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    siteIds.push(id);
    siteNames.push(name);
    if (siteIds.length >= SCHEMA_LIMITS.SHIFT_SITES_MAX) break;
  }

  if (siteIds.length === 0) {
    const fallbackName = clampStr(input.siteName, SCHEMA_LIMITS.SITE_NAME_MAX);
    return {
      siteId: input.siteId,
      siteName: fallbackName,
      siteIds: [input.siteId],
      siteNames: [fallbackName],
    };
  }

  return {
    siteId: siteIds[0],
    siteName: siteNames[0],
    siteIds,
    siteNames,
  };
}

export async function createShift(
  uid: string,
  input: {
    guardId: string;
    guardName: string;
    siteId: string;
    siteName: string;
    siteIds?: string[];
    siteNames?: string[];
    date: string;
    startTime: string;
    endTime: string;
    breakMinutes: number;
    hourlyRate: number;
    overtimeThresholdHours: number;
    overtimeMultiplier: number;
    status: ShiftStatus;
    notes: string;
  },
): Promise<Shift> {
  const id = makeDocId('shf');
  const path = `users/${uid}/shifts/${id}`;
  const monthKey = input.date.slice(0, 7);
  const sitesNorm = normalizeShiftSites(input);
  const calc = calculateShiftPay(
    input.startTime,
    input.endTime,
    input.breakMinutes,
    input.hourlyRate,
    input.overtimeThresholdHours,
    input.overtimeMultiplier,
  );
  const data = {
    ownerId: uid,
    guardId: input.guardId,
    guardName: clampStr(input.guardName, SCHEMA_LIMITS.GUARD_NAME_MAX),
    siteId: sitesNorm.siteId,
    siteName: sitesNorm.siteName,
    siteIds: sitesNorm.siteIds,
    siteNames: sitesNorm.siteNames,
    date: input.date,
    monthKey,
    startTime: input.startTime,
    endTime: input.endTime,
    breakMinutes: Math.max(0, Math.min(SCHEMA_LIMITS.BREAK_MINUTES_MAX, Math.round(input.breakMinutes || 0))),
    workedHours: calc.workedHours,
    regularHours: calc.regularHours,
    overtimeHours: calc.overtimeHours,
    hourlyRate: Math.max(0, Math.min(SCHEMA_LIMITS.HOURLY_RATE_MAX, round2(input.hourlyRate))),
    overtimeMultiplier: Math.max(
      SCHEMA_LIMITS.OT_MULTIPLIER_MIN,
      Math.min(SCHEMA_LIMITS.OT_MULTIPLIER_MAX, round2(input.overtimeMultiplier)),
    ),
    basePay: calc.basePay,
    overtimePay: calc.overtimePay,
    grossPay: calc.grossPay,
    status: input.status,
    notes: clampStr(input.notes, SCHEMA_LIMITS.NOTES_MAX),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'shifts', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...data };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateShift(
  uid: string,
  shiftId: string,
  input: {
    guardId: string;
    guardName: string;
    siteId: string;
    siteName: string;
    siteIds?: string[];
    siteNames?: string[];
    date: string;
    startTime: string;
    endTime: string;
    breakMinutes: number;
    hourlyRate: number;
    overtimeThresholdHours: number;
    overtimeMultiplier: number;
    status: ShiftStatus;
    notes: string;
  },
): Promise<void> {
  const path = `users/${uid}/shifts/${shiftId}`;
  const monthKey = input.date.slice(0, 7);
  const sitesNorm = normalizeShiftSites(input);
  const calc = calculateShiftPay(
    input.startTime,
    input.endTime,
    input.breakMinutes,
    input.hourlyRate,
    input.overtimeThresholdHours,
    input.overtimeMultiplier,
  );
  try {
    await updateDoc(doc(db, 'users', uid, 'shifts', shiftId), {
      guardId: input.guardId,
      guardName: clampStr(input.guardName, SCHEMA_LIMITS.GUARD_NAME_MAX),
      siteId: sitesNorm.siteId,
      siteName: sitesNorm.siteName,
      siteIds: sitesNorm.siteIds,
      siteNames: sitesNorm.siteNames,
      date: input.date,
      monthKey,
      startTime: input.startTime,
      endTime: input.endTime,
      breakMinutes: Math.max(0, Math.min(SCHEMA_LIMITS.BREAK_MINUTES_MAX, Math.round(input.breakMinutes || 0))),
      workedHours: calc.workedHours,
      regularHours: calc.regularHours,
      overtimeHours: calc.overtimeHours,
      hourlyRate: Math.max(0, Math.min(SCHEMA_LIMITS.HOURLY_RATE_MAX, round2(input.hourlyRate))),
      overtimeMultiplier: Math.max(
        SCHEMA_LIMITS.OT_MULTIPLIER_MIN,
        Math.min(SCHEMA_LIMITS.OT_MULTIPLIER_MAX, round2(input.overtimeMultiplier)),
      ),
      basePay: calc.basePay,
      overtimePay: calc.overtimePay,
      grossPay: calc.grossPay,
      status: input.status,
      notes: clampStr(input.notes, SCHEMA_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateShiftStatus(
  uid: string,
  shiftId: string,
  status: ShiftStatus,
  notes?: string,
): Promise<void> {
  const path = `users/${uid}/shifts/${shiftId}`;
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (notes !== undefined) {
      payload.notes = clampStr(notes, SCHEMA_LIMITS.NOTES_MAX);
    }
    await updateDoc(doc(db, 'users', uid, 'shifts', shiftId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkApproveShifts(uid: string, shiftIds: string[]): Promise<void> {
  if (shiftIds.length === 0) return;
  const path = `users/${uid}/shifts`;
  try {
    const batch = writeBatch(db);
    for (const id of shiftIds.slice(0, 450)) {
      batch.update(doc(db, 'users', uid, 'shifts', id), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteShift(uid: string, shiftId: string): Promise<void> {
  const path = `users/${uid}/shifts/${shiftId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'shifts', shiftId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Monthly Payroll Reports & Guard Lines Subcollection
// ------------------------------------------------------------------
export async function fetchPayrollReports(uid: string): Promise<PayrollReport[]> {
  const path = `users/${uid}/payrollReports`;
  try {
    const q = query(collection(db, 'users', uid, 'payrollReports'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PayrollReport, 'id'>) }))
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPayrollLines(uid: string, reportId: string): Promise<PayrollLine[]> {
  const path = `users/${uid}/payrollReports/${reportId}/lines`;
  try {
    const q = query(
      collection(db, 'users', uid, 'payrollReports', reportId, 'lines'),
      where('ownerId', '==', uid),
      limit(300),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PayrollLine, 'id'>) }))
      .sort((a, b) => b.grossPay - a.grossPay);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function generatePayrollReport(
  uid: string,
  input: {
    monthKey: string;
    reportTitle: string;
    currency: CurrencyCode;
    notes: string;
    includedShifts: Shift[];
    guards: Guard[];
  },
): Promise<{ report: PayrollReport; lines: PayrollLine[] }> {
  const reportId = makeDocId('pay');
  const path = `users/${uid}/payrollReports/${reportId}`;
  const summary = buildPayrollSummaryFromShifts(input.includedShifts, input.guards);
  const title =
    clampStr(input.reportTitle, SCHEMA_LIMITS.REPORT_TITLE_MAX) ||
    `${formatMonthLabel(input.monthKey)} Payroll`;

  const reportData = {
    ownerId: uid,
    monthKey: input.monthKey,
    reportTitle: title,
    status: 'draft' as const,
    currency: input.currency,
    totalGuards: summary.totalGuards,
    totalShifts: summary.totalShifts,
    totalHours: summary.totalHours,
    totalRegularHours: summary.totalRegularHours,
    totalOvertimeHours: summary.totalOvertimeHours,
    totalBasePay: summary.totalBasePay,
    totalOvertimePay: summary.totalOvertimePay,
    totalGrossPay: summary.totalGrossPay,
    notes: clampStr(input.notes, SCHEMA_LIMITS.NOTES_MAX),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'payrollReports', reportId), {
      ...reportData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const createdLines: PayrollLine[] = [];
    for (const line of summary.lines) {
      const lineId = makeDocId('ln');
      const lineData = {
        ownerId: uid,
        reportId,
        guardId: line.guardId,
        guardName: clampStr(line.guardName, SCHEMA_LIMITS.GUARD_NAME_MAX),
        badgeNumber: sanitizeCode(line.badgeNumber, SCHEMA_LIMITS.BADGE_MAX) || 'N-A',
        shiftsCount: line.shiftsCount,
        regularHours: line.regularHours,
        overtimeHours: line.overtimeHours,
        totalHours: line.totalHours,
        avgHourlyRate: line.avgHourlyRate,
        basePay: line.basePay,
        overtimePay: line.overtimePay,
        grossPay: line.grossPay,
        paymentStatus: 'pending' as const,
      };
      batch.set(doc(db, 'users', uid, 'payrollReports', reportId, 'lines', lineId), {
        ...lineData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdLines.push({ id: lineId, ...lineData });
    }

    await batch.commit();
    return { report: { id: reportId, ...reportData }, lines: createdLines };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function finalizePayrollReport(
  uid: string,
  reportId: string,
  notes: string,
): Promise<void> {
  const path = `users/${uid}/payrollReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'payrollReports', reportId), {
      status: 'finalized',
      notes: clampStr(notes, SCHEMA_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markPayrollLinePaid(
  uid: string,
  reportId: string,
  lineId: string,
): Promise<void> {
  const path = `users/${uid}/payrollReports/${reportId}/lines/${lineId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'payrollReports', reportId, 'lines', lineId), {
      paymentStatus: 'paid',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markPayrollReportPaid(
  uid: string,
  reportId: string,
  notes: string,
  pendingLineIds: string[],
): Promise<void> {
  const path = `users/${uid}/payrollReports/${reportId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'payrollReports', reportId), {
      status: 'paid',
      notes: clampStr(notes, SCHEMA_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
    for (const lineId of pendingLineIds) {
      batch.update(doc(db, 'users', uid, 'payrollReports', reportId, 'lines', lineId), {
        paymentStatus: 'paid',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDraftPayrollReport(
  uid: string,
  reportId: string,
  lineIds: string[],
): Promise<void> {
  const path = `users/${uid}/payrollReports/${reportId}`;
  try {
    const batch = writeBatch(db);
    for (const lineId of lineIds) {
      batch.delete(doc(db, 'users', uid, 'payrollReports', reportId, 'lines', lineId));
    }
    batch.delete(doc(db, 'users', uid, 'payrollReports', reportId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Explicit User-Initiated Sample Data Loader (<= 10 shifts, 1 batch)
// ------------------------------------------------------------------
export async function loadSampleDataset(
  uid: string,
  profile: WorkspaceProfile,
): Promise<void> {
  const path = `users/${uid}`;
  const currentMonth = getCurrentMonthKey();
  const prevMonth = shiftMonthKey(currentMonth, -1);

  const sampleSites = [
    { id: 'site_north_hall', name: 'North Examination Hall', code: 'NEH-01', address: '120 Campus Way, Block A', defaultHourlyRate: 24 },
    { id: 'site_library_wing', name: 'Central Library Annex', code: 'CLA-02', address: '45 Scholar Crescent', defaultHourlyRate: 22 },
    { id: 'site_south_gate', name: 'South Gatehouse & Testing Wing', code: 'SGT-03', address: '88 Meridian Avenue', defaultHourlyRate: 26 },
  ];

  const sampleGuards: {
    id: string;
    fullName: string;
    badgeNumber: string;
    role: GuardRole;
    hourlyRate: number;
    email: string;
    phone: string;
  }[] = [
    { id: 'grd_kofi_mensah', fullName: 'Kofi Mensah', badgeNumber: 'INV-104', role: 'Senior Invigilator', hourlyRate: 26.5, email: 'k.mensah@watchledger.example', phone: '+1 555-0142' },
    { id: 'grd_elena_rostova', fullName: 'Elena Rostova', badgeNumber: 'INV-109', role: 'Lead Guard', hourlyRate: 28, email: 'e.rostova@watchledger.example', phone: '+1 555-0188' },
    { id: 'grd_david_okafor', fullName: 'David Okafor', badgeNumber: 'INV-112', role: 'Invigilator', hourlyRate: 22, email: 'd.okafor@watchledger.example', phone: '+1 555-0194' },
    { id: 'grd_hannah_park', fullName: 'Hannah Park', badgeNumber: 'INV-117', role: 'Night Guard', hourlyRate: 25, email: 'h.park@watchledger.example', phone: '+1 555-0163' },
  ];

  const rawShifts: {
    id: string;
    guard: (typeof sampleGuards)[number];
    site: (typeof sampleSites)[number];
    date: string;
    startTime: string;
    endTime: string;
    breakMinutes: number;
    status: ShiftStatus;
    notes: string;
  }[] = [
    { id: 'shf_sample_01', guard: sampleGuards[0], site: sampleSites[0], date: `${currentMonth}-03`, startTime: '08:00', endTime: '17:00', breakMinutes: 30, status: 'approved', notes: 'Morning & afternoon written papers' },
    { id: 'shf_sample_02', guard: sampleGuards[1], site: sampleSites[2], date: `${currentMonth}-05`, startTime: '07:30', endTime: '16:30', breakMinutes: 30, status: 'approved', notes: 'ID verification & room seal' },
    { id: 'shf_sample_03', guard: sampleGuards[2], site: sampleSites[1], date: `${currentMonth}-07`, startTime: '09:00', endTime: '15:00', breakMinutes: 0, status: 'approved', notes: 'Standard quiet reading room watch' },
    { id: 'shf_sample_04', guard: sampleGuards[3], site: sampleSites[2], date: `${currentMonth}-09`, startTime: '22:00', endTime: '06:00', breakMinutes: 30, status: 'approved', notes: 'Overnight exam script vault security' },
    { id: 'shf_sample_05', guard: sampleGuards[0], site: sampleSites[0], date: `${currentMonth}-12`, startTime: '08:00', endTime: '18:30', breakMinutes: 30, status: 'logged', notes: 'Extended practical assessment window' },
    { id: 'shf_sample_06', guard: sampleGuards[1], site: sampleSites[1], date: `${currentMonth}-14`, startTime: '13:00', endTime: '21:00', breakMinutes: 30, status: 'logged', notes: 'Evening retake cohort invigilation' },
    { id: 'shf_sample_07', guard: sampleGuards[2], site: sampleSites[0], date: `${currentMonth}-16`, startTime: '08:30', endTime: '16:30', breakMinutes: 30, status: 'disputed', notes: 'Break duration to be verified with supervisor' },
    { id: 'shf_sample_08', guard: sampleGuards[0], site: sampleSites[2], date: `${prevMonth}-18`, startTime: '08:00', endTime: '16:30', breakMinutes: 30, status: 'approved', notes: 'Midterm hall supervision' },
    { id: 'shf_sample_09', guard: sampleGuards[1], site: sampleSites[0], date: `${prevMonth}-21`, startTime: '08:00', endTime: '17:00', breakMinutes: 30, status: 'approved', notes: 'Senior floor supervisor' },
    { id: 'shf_sample_10', guard: sampleGuards[3], site: sampleSites[2], date: `${prevMonth}-24`, startTime: '22:00', endTime: '06:00', breakMinutes: 30, status: 'approved', notes: 'Overnight vault perimeter check' },
  ];

  try {
    const batch1 = writeBatch(db);
    for (const s of sampleSites) {
      batch1.set(doc(db, 'users', uid, 'sites', s.id), {
        ownerId: uid,
        name: s.name,
        code: s.code,
        address: s.address,
        defaultHourlyRate: s.defaultHourlyRate,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const g of sampleGuards) {
      batch1.set(doc(db, 'users', uid, 'guards', g.id), {
        ownerId: uid,
        fullName: g.fullName,
        badgeNumber: g.badgeNumber,
        role: g.role,
        hourlyRate: g.hourlyRate,
        status: 'active',
        email: g.email,
        phone: g.phone,
        notes: 'Cleared for examination hall supervision',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch1.commit();

    // Commit shifts in a second batch so parent guards & sites already exist for exists() rules
    const batch2 = writeBatch(db);
    for (const r of rawShifts) {
      const calc = calculateShiftPay(
        r.startTime,
        r.endTime,
        r.breakMinutes,
        r.guard.hourlyRate,
        profile.overtimeThresholdHours,
        profile.overtimeMultiplier,
      );
      batch2.set(doc(db, 'users', uid, 'shifts', r.id), {
        ownerId: uid,
        guardId: r.guard.id,
        guardName: r.guard.fullName,
        siteId: r.site.id,
        siteName: r.site.name,
        siteIds: [r.site.id],
        siteNames: [r.site.name],
        date: r.date,
        monthKey: r.date.slice(0, 7),
        startTime: r.startTime,
        endTime: r.endTime,
        breakMinutes: r.breakMinutes,
        workedHours: calc.workedHours,
        regularHours: calc.regularHours,
        overtimeHours: calc.overtimeHours,
        hourlyRate: r.guard.hourlyRate,
        overtimeMultiplier: profile.overtimeMultiplier,
        basePay: calc.basePay,
        overtimePay: calc.overtimePay,
        grossPay: calc.grossPay,
        status: r.status,
        notes: r.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
