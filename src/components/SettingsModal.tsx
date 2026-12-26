import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  SCHEMA_LIMITS,
  type CurrencyCode,
  type WorkspaceProfile,
} from '../types/ledger';
import { formatMoney, round2 } from '../lib/calculations';

interface SettingsModalProps {
  open: boolean;
  profile: WorkspaceProfile;
  onClose: () => void;
  onSave: (values: {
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
  }) => Promise<void>;
}

type SettingsTab = 'organization' | 'payout';

const OT_THRESHOLD_PRESETS = [7.5, 8, 10, 12];
const OT_MULTIPLIER_PRESETS = [1.25, 1.5, 2];

/**
 * Compresses an uploaded logo/icon image on the client into a compact data URL
 * so it stays well under Firestore's 25 KB cap and embeds reliably in jsPDF
 * exports without CORS issues.
 */
async function compressIconToDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
    throw new Error('Choose a PNG, JPG, or WebP image file.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const attempts: { size: number; mime: string; quality?: number }[] = [
      { size: 128, mime: file.type === 'image/png' ? 'image/png' : 'image/jpeg', quality: 0.85 },
      { size: 96, mime: 'image/png' },
      { size: 96, mime: 'image/jpeg', quality: 0.82 },
      { size: 72, mime: 'image/jpeg', quality: 0.72 },
      { size: 56, mime: 'image/jpeg', quality: 0.65 },
    ];

    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.size / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not process image in this browser.');
      }
      if (attempt.mime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL(attempt.mime, attempt.quality);
      if (dataUrl.length <= SCHEMA_LIMITS.ORG_ICON_MAX) {
        return dataUrl;
      }
    }

    throw new Error('Image is too detailed to fit inside the 25 KB logo limit. Try a simpler icon.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function SettingsModal({ open, profile, onClose, onSave }: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('organization');

  // Organization & Letterhead fields
  const [organizationName, setOrganizationName] = useState(profile.organizationName);
  const [organizationMotto, setOrganizationMotto] = useState(profile.organizationMotto || '');
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [organizationPhones, setOrganizationPhones] = useState(profile.organizationPhones || '');
  const [organizationEmail, setOrganizationEmail] = useState(profile.organizationEmail || '');
  const [organizationLocation, setOrganizationLocation] = useState(
    profile.organizationLocation || '',
  );
  const [organizationIcon, setOrganizationIcon] = useState(profile.organizationIcon || '');
  const [iconBusy, setIconBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Payout Rules fields
  const [currency, setCurrency] = useState<CurrencyCode>(profile.currency);
  const [overtimeThresholdHours, setOvertimeThresholdHours] = useState(
    String(profile.overtimeThresholdHours),
  );
  const [overtimeMultiplier, setOvertimeMultiplier] = useState(
    String(profile.overtimeMultiplier),
  );
  const [defaultHourlyRate, setDefaultHourlyRate] = useState(String(profile.defaultHourlyRate));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab('organization');
    setOrganizationName(profile.organizationName);
    setOrganizationMotto(profile.organizationMotto || '');
    setDisplayName(profile.displayName);
    setOrganizationPhones(profile.organizationPhones || '');
    setOrganizationEmail(profile.organizationEmail || '');
    setOrganizationLocation(profile.organizationLocation || '');
    setOrganizationIcon(profile.organizationIcon || '');
    setCurrency(profile.currency);
    setOvertimeThresholdHours(String(profile.overtimeThresholdHours));
    setOvertimeMultiplier(String(profile.overtimeMultiplier));
    setDefaultHourlyRate(String(profile.defaultHourlyRate));
    setError(null);
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  const currencySymbol = useMemo(
    () => CURRENCY_OPTIONS.find((c) => c.code === currency)?.symbol || '$',
    [currency],
  );

  // Live 10-hour sample shift breakdown for Payout Rules tab
  const sampleShift = useMemo(() => {
    const sampleHours = 10;
    const rate = Math.max(0, parseFloat(defaultHourlyRate) || 0);
    const threshold = Math.max(1, Math.min(24, parseFloat(overtimeThresholdHours) || 8));
    const mult = Math.max(1, Math.min(5, parseFloat(overtimeMultiplier) || 1.5));
    const regHours = round2(Math.min(sampleHours, threshold));
    const otHours = round2(Math.max(0, sampleHours - threshold));
    const regPay = round2(regHours * rate);
    const otPay = round2(otHours * rate * mult);
    return {
      sampleHours,
      regHours,
      otHours,
      regPay,
      otPay,
      totalPay: round2(regPay + otPay),
    };
  }, [defaultHourlyRate, overtimeThresholdHours, overtimeMultiplier]);

  if (!open) return null;

  async function handleIconUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setIconBusy(true);
    try {
      const dataUrl = await compressIconToDataUrl(file);
      setOrganizationIcon(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load organization icon.');
    } finally {
      setIconBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!organizationName.trim() || !displayName.trim()) {
      setActiveTab('organization');
      setError('Organization name and coordinator name are required.');
      return;
    }

    const trimmedEmail = organizationEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setActiveTab('organization');
      setError('Enter a valid organization email address or leave it blank.');
      return;
    }

    const trimmedIcon = organizationIcon.trim();
    if (trimmedIcon) {
      const isDataImg = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmedIcon);
      const isHttps = /^https:\/\/[^\s]+$/.test(trimmedIcon);
      if (trimmedIcon.length > SCHEMA_LIMITS.ORG_ICON_MAX) {
        setActiveTab('organization');
        setError('Organization icon exceeds the 25 KB size limit. Upload a smaller icon.');
        return;
      }
      if (!isDataImg && !isHttps) {
        setActiveTab('organization');
        setError('Icon must be an uploaded PNG/JPG/WebP image or an https:// URL.');
        return;
      }
    }

    const threshold = parseFloat(overtimeThresholdHours);
    const multiplier = parseFloat(overtimeMultiplier);
    const rate = parseFloat(defaultHourlyRate);

    if (Number.isNaN(threshold) || threshold < 1 || threshold > 24) {
      setActiveTab('payout');
      setError('Overtime threshold must be between 1 and 24 hours per shift.');
      return;
    }
    if (Number.isNaN(multiplier) || multiplier < 1 || multiplier > 5) {
      setActiveTab('payout');
      setError('Overtime multiplier must be between 1.0 and 5.0.');
      return;
    }
    if (Number.isNaN(rate) || rate < 0 || rate > SCHEMA_LIMITS.HOURLY_RATE_MAX) {
      setActiveTab('payout');
      setError(`Default hourly rate must be between 0 and ${SCHEMA_LIMITS.HOURLY_RATE_MAX}.`);
      return;
    }

    setSaving(true);
    try {
      await onSave({
        displayName: displayName.trim(),
        organizationName: organizationName.trim(),
        organizationMotto: organizationMotto.trim(),
        organizationEmail: trimmedEmail,
        organizationPhones: organizationPhones.trim(),
        organizationLocation: organizationLocation.trim(),
        organizationIcon: trimmedIcon,
        currency,
        overtimeThresholdHours: threshold,
        overtimeMultiplier: multiplier,
        defaultHourlyRate: rate,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save settings. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="bg-white border border-[#E2E8F0] rounded-lg max-w-2xl w-full max-h-[90vh] shadow-xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2
              id="settings-modal-title"
              className="font-display text-lg font-semibold text-[#0F172A]"
            >
              Organization &amp; Payout Rules
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Details shown on every exported PDF header and defaults for new shifts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] p-1.5 rounded-md cursor-pointer shrink-0"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-6 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center gap-6 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('organization')}
            className={`py-3 text-xs font-semibold inline-flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'organization'
                ? 'border-[#1E3A5F] text-[#1E3A5F]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Organization &amp; Letterhead</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('payout')}
            className={`py-3 text-xs font-semibold inline-flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'payout'
                ? 'border-[#1E3A5F] text-[#1E3A5F]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Payout Rules</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {error && (
              <div className="p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                {error}
              </div>
            )}

            {activeTab === 'organization' ? (
              <>
                {/* Icon / Logo Upload Row */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 border border-[#E2E8F0] rounded-md bg-[#F8FAFC]">
                  {organizationIcon ? (
                    <img
                      src={organizationIcon}
                      alt="Organization icon preview"
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-md border border-[#CBD5E1] bg-white object-contain p-1 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-md border border-dashed border-[#CBD5E1] bg-white flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-7 h-7 text-[#94A3B8]" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleIconUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={iconBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#EEF2F6] disabled:opacity-60 rounded-md cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{iconBusy ? 'Processing…' : 'Upload Icon'}</span>
                      </button>
                      {organizationIcon && (
                        <button
                          type="button"
                          onClick={() => setOrganizationIcon('')}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="url"
                      value={organizationIcon.startsWith('data:') ? '' : organizationIcon}
                      onChange={(e) => setOrganizationIcon(e.target.value)}
                      placeholder={
                        organizationIcon.startsWith('data:')
                          ? 'Uploaded icon stored (enter an https:// URL to replace)'
                          : 'Or paste an https:// logo URL'
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                    />
                    <p className="text-[11px] text-[#64748B]">
                      PNG, JPG, or WebP. Uploaded icons are automatically resized for sharp PDF headers.
                    </p>
                  </div>
                </div>

                {/* Name & Motto */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="org-name-input"
                      className="block text-xs font-semibold text-[#0F172A] mb-1.5"
                    >
                      Organization Name
                    </label>
                    <input
                      id="org-name-input"
                      type="text"
                      value={organizationName}
                      maxLength={SCHEMA_LIMITS.ORG_NAME_MAX}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder="e.g., Meridian Security & Invigilation Services"
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="org-motto-input"
                      className="block text-xs font-semibold text-[#0F172A] mb-1.5"
                    >
                      Organization Motto
                    </label>
                    <input
                      id="org-motto-input"
                      type="text"
                      value={organizationMotto}
                      maxLength={SCHEMA_LIMITS.ORG_MOTTO_MAX}
                      onChange={(e) => setOrganizationMotto(e.target.value)}
                      placeholder="e.g., Vigilance, Integrity, Precision"
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="coord-name-input"
                      className="block text-xs font-semibold text-[#0F172A] mb-1.5"
                    >
                      Coordinator Name
                    </label>
                    <input
                      id="coord-name-input"
                      type="text"
                      value={displayName}
                      maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                      required
                    />
                  </div>
                </div>

                {/* Contact Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E2E8F0]">
                  <div>
                    <label
                      htmlFor="org-phones-input"
                      className="text-xs font-semibold text-[#0F172A] mb-1.5 flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Phone Numbers</span>
                    </label>
                    <input
                      id="org-phones-input"
                      type="text"
                      value={organizationPhones}
                      maxLength={SCHEMA_LIMITS.ORG_PHONES_MAX}
                      onChange={(e) => setOrganizationPhones(e.target.value)}
                      placeholder="+233 24 000 0000 / +233 30 000 0000"
                      className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                    />
                    <p className="text-[11px] text-[#64748B] mt-1">
                      Separate multiple numbers with / or commas.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="org-email-input"
                      className="text-xs font-semibold text-[#0F172A] mb-1.5 flex items-center gap-1.5"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Email Address</span>
                    </label>
                    <input
                      id="org-email-input"
                      type="email"
                      value={organizationEmail}
                      maxLength={SCHEMA_LIMITS.EMAIL_MAX}
                      onChange={(e) => setOrganizationEmail(e.target.value)}
                      placeholder="operations@yourorg.com"
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="org-location-input"
                      className="text-xs font-semibold text-[#0F172A] mb-1.5 flex items-center gap-1.5"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Location / Address</span>
                    </label>
                    <input
                      id="org-location-input"
                      type="text"
                      value={organizationLocation}
                      maxLength={SCHEMA_LIMITS.ORG_LOCATION_MAX}
                      onChange={(e) => setOrganizationLocation(e.target.value)}
                      placeholder="14 Independence Ave, Accra, Ghana"
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                    />
                  </div>
                </div>

                {/* Live PDF Header Preview */}
                <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
                  <div className="px-3.5 py-1.5 bg-[#F1F5F9] border-b border-[#E2E8F0] flex items-center justify-between">
                    <span className="text-[10px] font-semibold tracking-wider text-[#64748B] uppercase">
                      PDF Header Preview
                    </span>
                    <span className="text-[10px] text-[#64748B]">Shown on all exported reports</span>
                  </div>
                  <div className="bg-white border-t-[3px] border-t-[#1E3A5F] px-4 py-3 flex items-start gap-3">
                    {organizationIcon ? (
                      <img
                        src={organizationIcon}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded border border-[#E2E8F0] object-contain p-0.5 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded bg-[#EEF2F6] flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4 text-[#1E3A5F]" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#0F172A] truncate">
                        {organizationName.trim() || 'Organization Name'}
                      </p>
                      {organizationMotto.trim() && (
                        <p className="text-[10px] italic text-[#475569] truncate">
                          &ldquo;{organizationMotto.trim()}&rdquo;
                        </p>
                      )}
                      <p className="text-[10px] text-[#64748B] mt-0.5 truncate">
                        {[
                          organizationLocation.trim(),
                          organizationPhones.trim(),
                          organizationEmail.trim(),
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Location, phone numbers, and email will appear here'}
                      </p>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Currency & Default Rate */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 border border-[#E2E8F0] rounded-md bg-white space-y-2">
                    <label
                      htmlFor="payroll-currency-select"
                      className="block text-xs font-semibold text-[#0F172A]"
                    >
                      Payroll Currency
                    </label>
                    <select
                      id="payroll-currency-select"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#1E3A5F]"
                    >
                      {CURRENCY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-[#64748B]">
                      Used across shift logs, payroll summaries, and PDF reports.
                    </p>
                  </div>

                  <div className="p-4 border border-[#E2E8F0] rounded-md bg-white space-y-2">
                    <label
                      htmlFor="default-rate-input"
                      className="block text-xs font-semibold text-[#0F172A]"
                    >
                      Default Hourly Rate
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[#64748B] pointer-events-none">
                        {currencySymbol}
                      </span>
                      <input
                        id="default-rate-input"
                        type="number"
                        step="0.25"
                        min="0"
                        max={SCHEMA_LIMITS.HOURLY_RATE_MAX}
                        value={defaultHourlyRate}
                        onChange={(e) => setDefaultHourlyRate(e.target.value)}
                        className="w-full pl-11 pr-10 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                        required
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#64748B] pointer-events-none">
                        / hr
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B]">
                      Pre-filled when adding new officers or invigilation sites.
                    </p>
                  </div>
                </div>

                {/* Overtime Rules */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 border border-[#E2E8F0] rounded-md bg-white space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <label
                        htmlFor="ot-threshold-input"
                        className="block text-xs font-semibold text-[#0F172A]"
                      >
                        Overtime Threshold
                      </label>
                      <span className="text-[11px] text-[#64748B]">hrs / shift</span>
                    </div>
                    <input
                      id="ot-threshold-input"
                      type="number"
                      step="0.5"
                      min="1"
                      max="24"
                      value={overtimeThresholdHours}
                      onChange={(e) => setOvertimeThresholdHours(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                      required
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {OT_THRESHOLD_PRESETS.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setOvertimeThresholdHours(String(val))}
                          className={`px-2 py-1 text-[11px] font-mono rounded border cursor-pointer transition-colors ${
                            Number(overtimeThresholdHours) === val
                              ? 'border-[#1E3A5F] bg-[#EEF2F6] text-[#1E3A5F] font-semibold'
                              : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#EEF2F6]'
                          }`}
                        >
                          {val}h
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 border border-[#E2E8F0] rounded-md bg-white space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <label
                        htmlFor="ot-multiplier-input"
                        className="block text-xs font-semibold text-[#0F172A]"
                      >
                        Overtime Multiplier
                      </label>
                      <span className="text-[11px] text-[#64748B]">rate factor</span>
                    </div>
                    <input
                      id="ot-multiplier-input"
                      type="number"
                      step="0.05"
                      min="1"
                      max="5"
                      value={overtimeMultiplier}
                      onChange={(e) => setOvertimeMultiplier(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                      required
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {OT_MULTIPLIER_PRESETS.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setOvertimeMultiplier(String(val))}
                          className={`px-2 py-1 text-[11px] font-mono rounded border cursor-pointer transition-colors ${
                            Number(overtimeMultiplier) === val
                              ? 'border-[#1E3A5F] bg-[#EEF2F6] text-[#1E3A5F] font-semibold'
                              : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#EEF2F6]'
                          }`}
                        >
                          {val}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Live Calculation Example */}
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A]">
                      Sample 10-Hour Shift Preview
                    </span>
                    <span className="text-[11px] font-mono text-[#64748B]">
                      {formatMoney(parseFloat(defaultHourlyRate) || 0, currency)}/hr base
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-3 divide-x divide-[#E2E8F0]">
                    <div>
                      <p className="text-[11px] text-[#64748B]">
                        Regular ({sampleShift.regHours.toFixed(2)}h)
                      </p>
                      <p className="font-mono text-sm font-semibold tabular-nums text-[#0F172A] mt-0.5">
                        {formatMoney(sampleShift.regPay, currency)}
                      </p>
                    </div>
                    <div className="pl-3">
                      <p className="text-[11px] text-[#64748B]">
                        Overtime ({sampleShift.otHours.toFixed(2)}h)
                      </p>
                      <p className="font-mono text-sm font-semibold tabular-nums text-[#B45309] mt-0.5">
                        {formatMoney(sampleShift.otPay, currency)}
                      </p>
                    </div>
                    <div className="pl-3">
                      <p className="text-[11px] text-[#64748B]">Total Gross</p>
                      <p className="font-mono text-base font-semibold tabular-nums text-[#1E3A5F] mt-0.5">
                        {formatMoney(sampleShift.totalPay, currency)}
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#64748B] leading-relaxed">
                  Changes apply to newly logged shifts. Existing shift records and generated payroll reports preserve their snapshotted hourly rates and overtime multipliers.
                </p>
              </>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] bg-white border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || iconBusy}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
