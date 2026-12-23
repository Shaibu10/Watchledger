import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { SCHEMA_LIMITS, type CurrencyCode, type Site } from '../types/ledger';

interface SiteModalProps {
  open: boolean;
  editingSite: Site | null;
  currency: CurrencyCode;
  defaultHourlyRate: number;
  onClose: () => void;
  onSave: (values: {
    name: string;
    code: string;
    address: string;
    defaultHourlyRate: number;
    isActive: boolean;
  }) => Promise<void>;
}

export function SiteModal({
  open,
  editingSite,
  currency,
  defaultHourlyRate,
  onClose,
  onSave,
}: SiteModalProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [rate, setRate] = useState(String(defaultHourlyRate));
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (editingSite) {
        setName(editingSite.name);
        setCode(editingSite.code);
        setAddress(editingSite.address);
        setRate(String(editingSite.defaultHourlyRate));
        setIsActive(editingSite.isActive);
      } else {
        setName('');
        setCode('');
        setAddress('');
        setRate(String(defaultHourlyRate));
        setIsActive(true);
      }
      setError(null);
    }
  }, [open, editingSite, defaultHourlyRate]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsedRate = parseFloat(rate);

    if (!name.trim() || !code.trim()) {
      setError('Site name and short code are required.');
      return;
    }
    if (Number.isNaN(parsedRate) || parsedRate < 0 || parsedRate > SCHEMA_LIMITS.HOURLY_RATE_MAX) {
      setError(`Default hourly rate must be between 0 and ${SCHEMA_LIMITS.HOURLY_RATE_MAX}.`);
      return;
    }

    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        code: code.trim(),
        address: address.trim(),
        defaultHourlyRate: parsedRate,
        isActive,
      });
      onClose();
    } catch {
      setError('Unable to save site. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-modal-title"
    >
      <div className="bg-white border border-[#E2E8F0] rounded-lg max-w-md w-full shadow-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <h2 id="site-modal-title" className="font-display text-lg font-semibold text-[#0F172A]">
            {editingSite ? 'Edit Invigilation Site' : 'Add Invigilation Site'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#64748B] hover:text-[#0F172A] p-1 rounded-md cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1.5">
              Site / Exam Hall Name
            </label>
            <input
              type="text"
              value={name}
              maxLength={SCHEMA_LIMITS.SITE_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., North Examination Hall"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Site Code
              </label>
              <input
                type="text"
                value={code}
                maxLength={SCHEMA_LIMITS.SITE_CODE_MAX}
                onChange={(e) => setCode(e.target.value)}
                placeholder="NEH-01"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Post Rate ({currency}/hr)
              </label>
              <input
                type="number"
                step="0.25"
                min="0"
                max={SCHEMA_LIMITS.HOURLY_RATE_MAX}
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1.5">
              Address or Building Wing
            </label>
            <input
              type="text"
              value={address}
              maxLength={SCHEMA_LIMITS.ADDRESS_MAX}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="120 Campus Way, Block A"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#1E3A5F]"
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 accent-[#1E3A5F] rounded"
            />
            <span className="text-sm text-[#0F172A]">Active post available for shift scheduling</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md cursor-pointer"
            >
              {saving ? 'Saving…' : editingSite ? 'Save Changes' : 'Add Site'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
