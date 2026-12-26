export type CurrencyCode = 'USD' | 'GBP' | 'EUR' | 'CAD' | 'AUD' | 'GHS' | 'NGN' | 'KES' | 'ZAR';

export type GuardRole =
  | 'Invigilator'
  | 'Senior Invigilator'
  | 'Lead Guard'
  | 'Night Guard'
  | 'Relief Guard';

export type GuardStatus = 'active' | 'inactive';
export type ShiftStatus = 'logged' | 'approved' | 'disputed';
export type PayrollReportStatus = 'draft' | 'finalized' | 'paid';
export type PaymentStatus = 'pending' | 'paid';

export type AppSection = 'overview' | 'shifts' | 'guards' | 'sites' | 'evaluations' | 'payroll';

export type EvaluationQuestionType = 'rating' | 'yes_no' | 'text';
export type EvaluationStatus = 'draft' | 'posted' | 'submitted' | 'reviewed';
export type YesNoValue = 'unset' | 'yes' | 'no';

export const CURRENCY_OPTIONS: { code: CurrencyCode; label: string; symbol: string }[] = [
  { code: 'USD', label: 'US Dollar ($)', symbol: '$' },
  { code: 'GBP', label: 'British Pound (£)', symbol: '£' },
  { code: 'EUR', label: 'Euro (€)', symbol: '€' },
  { code: 'CAD', label: 'Canadian Dollar (CA$)', symbol: 'CA$' },
  { code: 'AUD', label: 'Australian Dollar (A$)', symbol: 'A$' },
  { code: 'GHS', label: 'Ghanaian Cedi (GH₵)', symbol: 'GH₵' },
  { code: 'NGN', label: 'Nigerian Naira (₦)', symbol: '₦' },
  { code: 'KES', label: 'Kenyan Shilling (KSh)', symbol: 'KSh' },
  { code: 'ZAR', label: 'South African Rand (R)', symbol: 'R' },
];

export const GUARD_ROLES: GuardRole[] = [
  'Invigilator',
  'Senior Invigilator',
  'Lead Guard',
  'Night Guard',
  'Relief Guard',
];

/**
 * Validation constants synced verbatim with firebase-blueprint.json and firestore.rules
 */
export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 100,
  ORG_NAME_MAX: 120,
  ORG_MOTTO_MAX: 160,
  ORG_PHONES_MAX: 120,
  ORG_LOCATION_MAX: 200,
  ORG_ICON_MAX: 25000,
  SITE_NAME_MAX: 120,
  SITE_CODE_MAX: 24,
  SHIFT_SITES_MAX: 10,
  ADDRESS_MAX: 200,
  GUARD_NAME_MAX: 120,
  BADGE_MAX: 32,
  EMAIL_MAX: 160,
  PHONE_MAX: 40,
  NOTES_MAX: 500,
  REASON_MAX: 240,
  REPORT_TITLE_MAX: 120,
  HOURLY_RATE_MAX: 10000,
  BREAK_MINUTES_MAX: 480,
  HOURS_PER_SHIFT_MAX: 24,
  OT_THRESHOLD_MIN: 1,
  OT_THRESHOLD_MAX: 24,
  OT_MULTIPLIER_MIN: 1,
  OT_MULTIPLIER_MAX: 5,
  DATE_PATTERN: /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/,
  MONTH_PATTERN: /^[0-9]{4}-(0[1-9]|1[0-2])$/,
  TIME_PATTERN: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  EVAL_PROMPT_MAX: 300,
  EVAL_CATEGORY_MAX: 60,
  EVAL_TITLE_MAX: 140,
  EVAL_PERIOD_MAX: 60,
  EVAL_INSTRUCTIONS_MAX: 600,
  EVAL_ANSWER_MAX: 1000,
  EVAL_REVIEWER_NOTES_MAX: 600,
} as const;

export interface WorkspaceProfile {
  ownerId: string;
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
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Site {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  address: string;
  defaultHourlyRate: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Guard {
  id: string;
  ownerId: string;
  fullName: string;
  badgeNumber: string;
  role: GuardRole;
  hourlyRate: number;
  status: GuardStatus;
  email: string;
  phone: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Shift {
  id: string;
  ownerId: string;
  guardId: string;
  guardName: string;
  siteId: string;
  siteName: string;
  siteIds?: string[];
  siteNames?: string[];
  date: string;
  monthKey: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  workedHours: number;
  regularHours: number;
  overtimeHours: number;
  hourlyRate: number;
  overtimeMultiplier: number;
  basePay: number;
  overtimePay: number;
  grossPay: number;
  status: ShiftStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayrollReport {
  id: string;
  ownerId: string;
  monthKey: string;
  reportTitle: string;
  status: PayrollReportStatus;
  currency: CurrencyCode;
  totalGuards: number;
  totalShifts: number;
  totalHours: number;
  totalRegularHours: number;
  totalOvertimeHours: number;
  totalBasePay: number;
  totalOvertimePay: number;
  totalGrossPay: number;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayrollLine {
  id: string;
  ownerId: string;
  reportId: string;
  guardId: string;
  guardName: string;
  badgeNumber: string;
  shiftsCount: number;
  regularHours: number;
  overtimeHours: number;
  totalHours: number;
  avgHourlyRate: number;
  basePay: number;
  overtimePay: number;
  grossPay: number;
  paymentStatus: PaymentStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RateHistoryEntry {
  id: string;
  ownerId: string;
  guardId: string;
  guardName: string;
  previousRate: number;
  newRate: number;
  reason: string;
  effectiveDate: string;
  createdAt?: unknown;
}

export interface GuardPayrollPreviewLine {
  guardId: string;
  guardName: string;
  badgeNumber: string;
  shiftsCount: number;
  regularHours: number;
  overtimeHours: number;
  totalHours: number;
  avgHourlyRate: number;
  basePay: number;
  overtimePay: number;
  grossPay: number;
}

export interface EvaluationQuestion {
  id: string;
  ownerId: string;
  prompt: string;
  category: string;
  type: EvaluationQuestionType;
  required: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OfficerEvaluation {
  id: string;
  ownerId: string;
  guardId: string;
  guardName: string;
  badgeNumber: string;
  siteId: string;
  siteName: string;
  title: string;
  periodLabel: string;
  dueDate: string;
  instructions: string;
  status: EvaluationStatus;
  totalQuestions: number;
  answeredCount: number;
  averageRating: number;
  ratingCount: number;
  respondentName: string;
  submittedDate: string;
  reviewerNotes: string;
  shareToken?: string;
  responseCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvaluationItem {
  id: string;
  ownerId: string;
  evaluationId: string;
  questionId: string;
  prompt: string;
  category: string;
  type: EvaluationQuestionType;
  required: boolean;
  sortOrder: number;
  ratingValue: number;
  yesNoValue: YesNoValue;
  textValue: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type EvaluationSubmissionSource = 'anonymous_link' | 'in_app';

export interface EvaluationSubmission {
  id: string;
  ownerId: string;
  evaluationId: string;
  source: EvaluationSubmissionSource;
  respondentName: string;
  answeredCount: number;
  ratingCount: number;
  averageRating: number;
  submittedDate: string;
  createdAt?: unknown;
}

export interface EvaluationSubmissionAnswer {
  id: string;
  ownerId: string;
  evaluationId: string;
  submissionId: string;
  sourceItemId: string;
  ratingValue: number;
  yesNoValue: YesNoValue;
  textValue: string;
  createdAt?: unknown;
}

export interface EvaluationSubmissionWithAnswers extends EvaluationSubmission {
  answers: Record<string, EvaluationSubmissionAnswer>;
}

export type PublicEvaluationStatus = 'open' | 'submitted' | 'closed';

export interface PublicEvaluation {
  ownerId: string;
  shareToken: string;
  organizationName: string;
  title: string;
  guardName: string;
  badgeNumber: string;
  siteName: string;
  periodLabel: string;
  dueDate: string;
  instructions: string;
  status: PublicEvaluationStatus;
  totalQuestions: number;
  answeredCount: number;
  averageRating: number;
  ratingCount: number;
  submittedDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicEvaluationItem {
  id: string;
  ownerId: string;
  shareToken: string;
  sourceItemId: string;
  prompt: string;
  category: string;
  type: EvaluationQuestionType;
  required: boolean;
  sortOrder: number;
  ratingValue: number;
  yesNoValue: YesNoValue;
  textValue: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicEvaluationSubmission {
  id: string;
  ownerId: string;
  shareToken: string;
  answeredCount: number;
  ratingCount: number;
  averageRating: number;
  submittedDate: string;
  createdAt?: unknown;
}

export interface PublicEvaluationSubmissionAnswer {
  id: string;
  ownerId: string;
  shareToken: string;
  submissionId: string;
  sourceItemId: string;
  ratingValue: number;
  yesNoValue: YesNoValue;
  textValue: string;
  createdAt?: unknown;
}
