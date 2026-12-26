import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import type { CurrencyCode, Shift, ShiftStatus, WorkspaceProfile } from '../types/ledger';
import { formatShiftSitesLabel, formatShortDate, round2 } from './calculations';

export interface ShiftPdfExportOptions {
  profile: WorkspaceProfile;
  shifts: Shift[];
  fromDate: string;
  toDate: string;
  statusFilter: 'all' | ShiftStatus;
  siteLabel: string;
  guardLabel: string;
  includeGuardSummary: boolean;
}

/**
 * Formats currency with WinAnsi-safe ASCII/Latin symbols so standard PDF fonts
 * never render missing-glyph boxes for symbols like GH₵ or ₦.
 */
function formatPdfMoney(amount: number, currency: CurrencyCode): string {
  const formatted = round2(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  switch (currency) {
    case 'USD':
      return `$${formatted}`;
    case 'GBP':
      return `£${formatted}`;
    case 'EUR':
      return `€${formatted}`;
    case 'CAD':
      return `CA$${formatted}`;
    case 'AUD':
      return `A$${formatted}`;
    case 'GHS':
      return `GHS ${formatted}`;
    case 'NGN':
      return `NGN ${formatted}`;
    case 'KES':
      return `KES ${formatted}`;
    case 'ZAR':
      return `ZAR ${formatted}`;
    default:
      return `${currency} ${formatted}`;
  }
}

function statusDisplay(status: ShiftStatus): string {
  if (status === 'approved') return 'Approved';
  if (status === 'disputed') return 'Disputed';
  return 'Pending';
}

async function resolveOrgIconForPdf(
  rawIcon?: string,
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' | 'WEBP' } | null> {
  const src = (rawIcon || '').trim();
  if (!src) return null;

  const dataMatch = /^data:image\/(png|jpeg|jpg|webp);base64,/i.exec(src);
  if (dataMatch) {
    const ext = dataMatch[1].toLowerCase();
    return {
      dataUrl: src,
      format: ext === 'png' ? 'PNG' : ext === 'webp' ? 'WEBP' : 'JPEG',
    };
  }

  if (/^https:\/\//i.test(src)) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        const timer = window.setTimeout(() => reject(new Error('timeout')), 3500);
        el.onload = () => {
          window.clearTimeout(timer);
          resolve(el);
        };
        el.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('load error'));
        };
        el.src = src;
      });
      const size = 128;
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { dataUrl: canvas.toDataURL('image/png'), format: 'PNG' };
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Draws the WatchLedger brand strip and full organization letterhead (icon, name,
 * motto, location, phone numbers, email) and returns the Y coordinate where the
 * report title block should begin.
 */
async function drawOrgPdfHeader(
  doc: jsPDF,
  profile: WorkspaceProfile,
  options: {
    marginX: number;
    pageWidth: number;
    reportTitle: string;
    subtitle: string;
    filterLine: string;
  },
): Promise<number> {
  const { marginX, pageWidth, reportTitle, subtitle, filterLine } = options;

  // Top brand accent strip
  doc.setFillColor(30, 58, 95); // #1E3A5F
  doc.rect(0, 0, pageWidth, 3.2, 'F');

  const icon = await resolveOrgIconForPdf(profile.organizationIcon);
  const topY = 9;
  const iconSize = 16;
  const rightMetaWidth = 44;
  const textX = icon ? marginX + iconSize + 4 : marginX;
  const maxTextWidth = pageWidth - marginX - rightMetaWidth - textX;

  if (icon) {
    try {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.roundedRect(marginX, topY - 0.5, iconSize, iconSize, 1.2, 1.2, 'S');
      doc.addImage(icon.dataUrl, icon.format, marginX + 0.6, topY + 0.1, iconSize - 1.2, iconSize - 1.2);
    } catch {
      // Skip icon gracefully if image decoding fails
    }
  }

  // Right-aligned WatchLedger tag + generated timestamp
  const generatedStr = `Generated ${format(new Date(), 'MMM d, yyyy · HH:mm')}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 58, 95);
  doc.text('WatchLedger', pageWidth - marginX, topY + 3.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(generatedStr, pageWidth - marginX, topY + 8, { align: 'right' });

  // Left-aligned Organization Name, Motto, Location, Phones, Email
  let curY = topY + 4.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  const nameLines = doc.splitTextToSize(profile.organizationName, maxTextWidth) as string[];
  doc.text(nameLines, textX, curY);
  curY += nameLines.length * 4.8;

  const motto = (profile.organizationMotto || '').trim();
  if (motto) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    const mottoLines = doc.splitTextToSize(`"${motto}"`, maxTextWidth) as string[];
    doc.text(mottoLines, textX, curY);
    curY += mottoLines.length * 3.6;
  }

  const location = (profile.organizationLocation || '').trim();
  const phones = (profile.organizationPhones || '').trim();
  const email = (profile.organizationEmail || '').trim();

  if (location) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const locLines = doc.splitTextToSize(location, maxTextWidth) as string[];
    doc.text(locLines, textX, curY);
    curY += locLines.length * 3.3;
  }

  const contactParts: string[] = [];
  if (phones) contactParts.push(`Tel: ${phones}`);
  if (email) contactParts.push(`Email: ${email}`);
  if (contactParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const contactLines = doc.splitTextToSize(contactParts.join('  |  '), maxTextWidth) as string[];
    doc.text(contactLines, textX, curY);
    curY += contactLines.length * 3.3;
  }

  const dividerY = Math.max(curY + 1, icon ? topY + iconSize + 2.5 : topY + 14);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(marginX, dividerY, pageWidth - marginX, dividerY);

  // Report Title Block
  const titleY = dividerY + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(reportTitle, marginX, titleY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, marginX, titleY + 5.5);

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(filterLine, marginX, titleY + 10);

  return titleY + 14.5;
}

export async function exportShiftLogsPdf({
  profile,
  shifts,
  fromDate,
  toDate,
  statusFilter,
  siteLabel,
  guardLabel,
  includeGuardSummary,
}: ShiftPdfExportOptions): Promise<void> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const sortedShifts = [...shifts].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = a.startTime.localeCompare(b.startTime);
    if (timeCmp !== 0) return timeCmp;
    return a.guardName.localeCompare(b.guardName);
  });

  const totalHours = round2(sortedShifts.reduce((acc, s) => acc + s.workedHours, 0));
  const totalRegular = round2(sortedShifts.reduce((acc, s) => acc + s.regularHours, 0));
  const totalOvertime = round2(sortedShifts.reduce((acc, s) => acc + s.overtimeHours, 0));
  const totalGross = round2(sortedShifts.reduce((acc, s) => acc + s.grossPay, 0));
  const weightedRateSum = sortedShifts.reduce((acc, s) => acc + s.hourlyRate * s.workedHours, 0);
  const avgRate = totalHours > 0 ? round2(weightedRateSum / totalHours) : 0;

  const rangeText = `${formatShortDate(fromDate)} – ${formatShortDate(toDate)}`;
  const statusText = statusFilter === 'all' ? 'All statuses' : statusDisplay(statusFilter);
  const kpiY = await drawOrgPdfHeader(doc, profile, {
    marginX,
    pageWidth,
    reportTitle: 'Shift Logs Report',
    subtitle: `Date range: ${rangeText}`,
    filterLine: `${siteLabel} · ${guardLabel} · ${statusText}`,
  });

  // Summary KPI Strip
  const kpiH = 16;
  const kpiCols = 4;
  const kpiW = contentWidth / kpiCols;

  doc.setDrawColor(226, 232, 240); // #E2E8F0
  doc.setFillColor(248, 250, 252); // #F8FAFC
  doc.roundedRect(marginX, kpiY, contentWidth, kpiH, 1.5, 1.5, 'FD');

  const kpis = [
    { label: 'TOTAL SHIFTS', value: String(sortedShifts.length) },
    {
      label: 'TOTAL HOURS (OT)',
      value: `${totalHours.toFixed(2)}h (${totalOvertime.toFixed(2)}h OT)`,
    },
    {
      label: 'AVG HOURLY RATE',
      value: `${formatPdfMoney(avgRate, profile.currency)}/h`,
    },
    {
      label: 'TOTAL GROSS PAY',
      value: formatPdfMoney(totalGross, profile.currency),
    },
  ];

  kpis.forEach((kpi, idx) => {
    const cellX = marginX + idx * kpiW;
    if (idx > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.line(cellX, kpiY + 3, cellX, kpiY + kpiH - 3);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, cellX + 4, kpiY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(idx === 3 ? 30 : 15, idx === 3 ? 58 : 23, idx === 3 ? 95 : 42);
    doc.text(kpi.value, cellX + 4, kpiY + 12);
  });

  // Main Shift Logs Table
  const tableRows = sortedShifts.map((s) => [
    formatShortDate(s.date),
    s.guardName,
    formatShiftSitesLabel(s),
    `${s.startTime}-${s.endTime}`,
    s.breakMinutes > 0 ? `${s.breakMinutes}m` : '—',
    `${s.regularHours.toFixed(2)}`,
    s.overtimeHours > 0 ? `${s.overtimeHours.toFixed(2)}` : '0.00',
    `${s.workedHours.toFixed(2)}`,
    formatPdfMoney(s.hourlyRate, profile.currency),
    formatPdfMoney(s.grossPay, profile.currency),
    statusDisplay(s.status),
    s.notes ? s.notes.replace(/\s+/g, ' ').trim() : '',
  ]);

  autoTable(doc, {
    startY: kpiY + kpiH + 6,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [
      [
        'Date',
        'Guard',
        'Site',
        'Window',
        'Break',
        'Reg h',
        'OT h',
        'Total h',
        'Rate/h',
        'Gross Pay',
        'Status',
        'Notes',
      ],
    ],
    body: tableRows,
    foot: [
      [
        'TOTAL',
        `${sortedShifts.length} shifts`,
        '',
        '',
        '',
        totalRegular.toFixed(2),
        totalOvertime.toFixed(2),
        totalHours.toFixed(2),
        '',
        formatPdfMoney(totalGross, profile.currency),
        '',
        '',
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 2.2 },
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [30, 58, 95],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 28, fontStyle: 'bold' },
      2: { cellWidth: 36 },
      3: { cellWidth: 20 },
      4: { cellWidth: 12, halign: 'right' },
      5: { cellWidth: 13, halign: 'right' },
      6: { cellWidth: 12, halign: 'right' },
      7: { cellWidth: 14, halign: 'right', fontStyle: 'bold' },
      8: { cellWidth: 22, halign: 'right' },
      9: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
      10: { cellWidth: 17 },
      11: { cellWidth: 'auto' },
    },
    didParseCell(hookData) {
      if (hookData.section === 'head' || hookData.section === 'foot') {
        if ([4, 5, 6, 7, 8, 9].includes(hookData.column.index)) {
          hookData.cell.styles.halign = 'right';
        }
      }
      if (hookData.section === 'body' && hookData.column.index === 10) {
        const val = String(hookData.cell.raw || '');
        if (val === 'Approved') {
          hookData.cell.styles.textColor = [21, 128, 61];
          hookData.cell.styles.fontStyle = 'bold';
        } else if (val === 'Disputed') {
          hookData.cell.styles.textColor = [185, 28, 28];
          hookData.cell.styles.fontStyle = 'bold';
        } else {
          hookData.cell.styles.textColor = [180, 83, 9];
          hookData.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  // Optional Per-Guard Summary Breakdown
  if (includeGuardSummary && sortedShifts.length > 0) {
    const guardBuckets = new Map<
      string,
      {
        guardName: string;
        shiftsCount: number;
        regularHours: number;
        overtimeHours: number;
        totalHours: number;
        grossPay: number;
      }
    >();

    for (const s of sortedShifts) {
      const existing = guardBuckets.get(s.guardId);
      if (existing) {
        existing.shiftsCount += 1;
        existing.regularHours = round2(existing.regularHours + s.regularHours);
        existing.overtimeHours = round2(existing.overtimeHours + s.overtimeHours);
        existing.totalHours = round2(existing.totalHours + s.workedHours);
        existing.grossPay = round2(existing.grossPay + s.grossPay);
      } else {
        guardBuckets.set(s.guardId, {
          guardName: s.guardName,
          shiftsCount: 1,
          regularHours: round2(s.regularHours),
          overtimeHours: round2(s.overtimeHours),
          totalHours: round2(s.workedHours),
          grossPay: round2(s.grossPay),
        });
      }
    }

    const guardSummaryRows = Array.from(guardBuckets.values())
      .sort((a, b) => b.grossPay - a.grossPay)
      .map((g) => [
        g.guardName,
        String(g.shiftsCount),
        g.regularHours.toFixed(2),
        g.overtimeHours.toFixed(2),
        g.totalHours.toFixed(2),
        formatPdfMoney(g.grossPay, profile.currency),
      ]);

    const finalY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 100;

    if (finalY + 34 > pageHeight - 16) {
      doc.addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text('Summary by Guard', marginX, 16);
      autoTable(doc, {
        startY: 20,
        margin: { left: marginX, right: marginX, bottom: 16 },
        tableWidth: 160,
        head: [['Guard', 'Shifts', 'Reg h', 'OT h', 'Total h', 'Gross Pay']],
        body: guardSummaryRows,
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 8,
          cellPadding: 2.4,
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          textColor: [15, 23, 42],
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
        },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right', fontStyle: 'bold' },
          5: { halign: 'right', fontStyle: 'bold' },
        },
        didParseCell(hookData) {
          if (hookData.section === 'head' && hookData.column.index >= 1) {
            hookData.cell.styles.halign = 'right';
          }
        },
      });
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text('Summary by Guard', marginX, finalY + 9);
      autoTable(doc, {
        startY: finalY + 12,
        margin: { left: marginX, right: marginX, bottom: 16 },
        tableWidth: 160,
        head: [['Guard', 'Shifts', 'Reg h', 'OT h', 'Total h', 'Gross Pay']],
        body: guardSummaryRows,
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 8,
          cellPadding: 2.4,
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          textColor: [15, 23, 42],
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
        },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right', fontStyle: 'bold' },
          5: { halign: 'right', fontStyle: 'bold' },
        },
        didParseCell(hookData) {
          if (hookData.section === 'head' && hookData.column.index >= 1) {
            hookData.cell.styles.halign = 'right';
          }
        },
      });
    }
  }

  // Footer with page numbers on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${profile.organizationName} · Shift Logs (${fromDate} to ${toDate})`,
      marginX,
      pageHeight - 5.5,
    );
    doc.text(`Page ${p} of ${pageCount}`, pageWidth - marginX, pageHeight - 5.5, {
      align: 'right',
    });
  }

  doc.save(`watchledger-shift-logs-${fromDate}-to-${toDate}.pdf`);
}

export interface ShiftSignOffPdfOptions {
  profile: WorkspaceProfile;
  shifts: Shift[];
  fromDate: string;
  toDate: string;
  statusFilter: 'all' | ShiftStatus;
  siteLabel: string;
  guardLabel: string;
}

/**
 * Generates a printable portrait A4 attendance & sign-off sheet PDF containing
 * Date, Officer Name, Site Posted, Hours, and a blank pen-ready signature space
 * for each shift (with hourly rates and pay totals intentionally omitted).
 */
export async function exportShiftSignOffPdf({
  profile,
  shifts,
  fromDate,
  toDate,
  statusFilter,
  siteLabel,
  guardLabel,
}: ShiftSignOffPdfOptions): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 182mm on A4 portrait

  const sortedShifts = [...shifts].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = a.startTime.localeCompare(b.startTime);
    if (timeCmp !== 0) return timeCmp;
    return a.guardName.localeCompare(b.guardName);
  });

  const totalHours = round2(sortedShifts.reduce((acc, s) => acc + s.workedHours, 0));
  const uniqueOfficers = new Set(sortedShifts.map((s) => s.guardId)).size;

  const rangeText = `${formatShortDate(fromDate)} – ${formatShortDate(toDate)}`;
  const statusText = statusFilter === 'all' ? 'All statuses' : statusDisplay(statusFilter);
  const kpiY = await drawOrgPdfHeader(doc, profile, {
    marginX,
    pageWidth,
    reportTitle: 'Shift Attendance & Sign-Off Sheet',
    subtitle: `Date range: ${rangeText}`,
    filterLine: `${siteLabel} · ${guardLabel} · ${statusText}`,
  });

  // Compact summary strip (no pay/rates shown)
  const kpiH = 14;
  const kpiCols = 3;
  const kpiW = contentWidth / kpiCols;

  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, kpiY, contentWidth, kpiH, 1.5, 1.5, 'FD');

  const kpis = [
    { label: 'TOTAL SHIFTS', value: String(sortedShifts.length) },
    { label: 'OFFICERS LISTED', value: String(uniqueOfficers) },
    { label: 'TOTAL HOURS', value: `${totalHours.toFixed(2)} hrs` },
  ];

  kpis.forEach((kpi, idx) => {
    const cellX = marginX + idx * kpiW;
    if (idx > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.line(cellX, kpiY + 2.5, cellX, kpiY + kpiH - 2.5);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, cellX + 4, kpiY + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(idx === 2 ? 30 : 15, idx === 2 ? 58 : 23, idx === 2 ? 95 : 42);
    doc.text(kpi.value, cellX + 4, kpiY + 11);
  });

  // Attendance & Signature Table
  const tableRows = sortedShifts.map((s) => [
    formatShortDate(s.date),
    s.guardName,
    formatShiftSitesLabel(s),
    `${s.workedHours.toFixed(2)}h`,
    '', // Blank space reserved for handwritten officer signature
  ]);

  autoTable(doc, {
    startY: kpiY + kpiH + 6,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head: [['Date', 'Officer Name', 'Site Posted', 'Hours', 'Officer Signature']],
    body: tableRows,
    foot: [
      [
        'TOTAL',
        `${sortedShifts.length} ${sortedShifts.length === 1 ? 'shift' : 'shifts'}`,
        '',
        `${totalHours.toFixed(2)}h`,
        '',
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 3.5, right: 3, bottom: 3.5, left: 3 },
      lineColor: [203, 213, 225], // #CBD5E1 crisp printable borders
      lineWidth: 0.25,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
      valign: 'middle',
      minCellHeight: 13.5, // Comfortable physical height for pen signatures
    },
    headStyles: {
      fillColor: [30, 58, 95],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      minCellHeight: 9,
      valign: 'middle',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.5,
      minCellHeight: 9,
    },
    alternateRowStyles: {
      fillColor: [250, 252, 255],
    },
    columnStyles: {
      0: { cellWidth: 25 },
      1: { cellWidth: 38, fontStyle: 'bold' },
      2: { cellWidth: 51 },
      3: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
      4: { cellWidth: 50 },
    },
    didParseCell(hookData) {
      if ((hookData.section === 'head' || hookData.section === 'foot') && hookData.column.index === 3) {
        hookData.cell.styles.halign = 'right';
      }
    },
    didDrawCell(hookData) {
      // Draw a subtle pen baseline inside each body signature cell
      if (hookData.section === 'body' && hookData.column.index === 4) {
        const lineY = hookData.cell.y + hookData.cell.height - 3.2;
        const startX = hookData.cell.x + 3.5;
        const endX = hookData.cell.x + hookData.cell.width - 3.5;
        doc.setDrawColor(148, 163, 184); // #94A3B8
        doc.setLineWidth(0.25);
        doc.line(startX, lineY, endX, lineY);
      }
    },
  });

  // Optional Supervisor Verification Sign-off Block at the bottom
  const lastTableEnd =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120;
  const sigBlockHeight = 26;
  let blockY = lastTableEnd + 10;

  if (blockY + sigBlockHeight > pageHeight - 16) {
    doc.addPage();
    blockY = 20;
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, blockY, contentWidth, sigBlockHeight, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('SUPERVISOR VERIFICATION', marginX + 4, blockY + 6);

  const lineBaseY = blockY + 19;
  doc.setDrawColor(148, 163, 184);
  // Supervisor name
  doc.line(marginX + 4, lineBaseY, marginX + 68, lineBaseY);
  // Supervisor signature
  doc.line(marginX + 76, lineBaseY, marginX + 140, lineBaseY);
  // Date verified
  doc.line(marginX + 148, lineBaseY, marginX + contentWidth - 4, lineBaseY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Name / Title', marginX + 4, lineBaseY + 4);
  doc.text('Signature', marginX + 76, lineBaseY + 4);
  doc.text('Date', marginX + 148, lineBaseY + 4);

  // Page footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${profile.organizationName} · Shift Sign-Off Sheet (${fromDate} to ${toDate})`,
      marginX,
      pageHeight - 5.5,
    );
    doc.text(`Page ${p} of ${pageCount}`, pageWidth - marginX, pageHeight - 5.5, {
      align: 'right',
    });
  }

  doc.save(`watchledger-signoff-sheet-${fromDate}-to-${toDate}.pdf`);
}
