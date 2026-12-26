import React from 'react';
import { Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import type { WorkspaceProfile } from '../types/ledger';

interface OrgReportHeaderProps {
  profile: WorkspaceProfile;
  reportCategory: string;
}

/**
 * Shared printable letterhead displayed at the top of Payroll Statements
 * and Security Officer Evaluation reports (on screen and Print/PDF).
 */
export function OrgReportHeader({ profile, reportCategory }: OrgReportHeaderProps) {
  const motto = profile.organizationMotto?.trim() || '';
  const location = profile.organizationLocation?.trim() || '';
  const phones = profile.organizationPhones?.trim() || '';
  const email = profile.organizationEmail?.trim() || '';
  const icon = profile.organizationIcon?.trim() || '';

  return (
    <div className="pb-4 mb-4 border-b border-[#E2E8F0] flex items-start gap-3.5">
      {icon ? (
        <img
          src={icon}
          alt=""
          referrerPolicy="no-referrer"
          className="w-12 h-12 rounded-md border border-[#E2E8F0] object-contain bg-white p-0.5 shrink-0"
        />
      ) : (
        <div className="w-10 h-10 rounded-md bg-[#EEF2F6] border border-[#E2E8F0] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5 text-[#1E3A5F]" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <p className="font-display text-sm font-semibold text-[#0F172A] tracking-tight">
            {profile.organizationName}
          </p>
          <span className="text-[11px] font-medium text-[#64748B] whitespace-nowrap">
            {reportCategory}
          </span>
        </div>

        {motto && (
          <p className="text-xs italic text-[#475569] mt-0.5">
            &ldquo;{motto}&rdquo;
          </p>
        )}

        {(location || phones || email) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-[11px] text-[#64748B]">
            {location && (
              <span className="inline-flex items-center gap-1 min-w-0">
                <MapPin className="w-3 h-3 shrink-0 text-[#94A3B8]" />
                <span className="truncate">{location}</span>
              </span>
            )}
            {phones && (
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3 h-3 shrink-0 text-[#94A3B8]" />
                <span className="font-mono">{phones}</span>
              </span>
            )}
            {email && (
              <span className="inline-flex items-center gap-1">
                <Mail className="w-3 h-3 shrink-0 text-[#94A3B8]" />
                <span>{email}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
