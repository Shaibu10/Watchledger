import React, { useMemo } from 'react';
import { Plus, Pencil, Trash2, MapPin } from 'lucide-react';
import type { Shift, Site, WorkspaceProfile } from '../types/ledger';
import { formatMoney, round2 } from '../lib/calculations';

interface SitesViewProps {
  profile: WorkspaceProfile;
  sites: Site[];
  shifts: Shift[];
  onAddSite: () => void;
  onEditSite: (site: Site) => void;
  onDeleteSite: (site: Site) => void;
}

export function SitesView({
  profile,
  sites,
  shifts,
  onAddSite,
  onEditSite,
  onDeleteSite,
}: SitesViewProps) {
  const siteStats = useMemo(() => {
    const map = new Map<string, { shifts: number; hours: number; spend: number }>();
    for (const s of shifts) {
      const prev = map.get(s.siteId) || { shifts: 0, hours: 0, spend: 0 };
      map.set(s.siteId, {
        shifts: prev.shifts + 1,
        hours: round2(prev.hours + s.workedHours),
        spend: round2(prev.spend + s.grossPay),
      });
    }
    return map;
  }, [shifts]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Invigilation Sites
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Exam halls, reading rooms, and perimeter security posts
          </p>
        </div>
        <button
          type="button"
          onClick={onAddSite}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add Site</span>
        </button>
      </div>

      {sites.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-12 text-center">
          <p className="font-display text-base font-medium text-[#0F172A]">
            No sites added yet
          </p>
          <p className="text-sm text-[#64748B] mt-1 mb-5">
            Register the examination halls or facilities where guards are deployed.
          </p>
          <button
            type="button"
            onClick={onAddSite}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md cursor-pointer"
          >
            Add First Site
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-5 whitespace-nowrap">Code</th>
                  <th className="py-3 px-4 whitespace-nowrap">Site Name &amp; Address</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Post Rate</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total Shifts</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total Hours</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total Cost</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {sites.map((site) => {
                  const st = siteStats.get(site.id) || { shifts: 0, hours: 0, spend: 0 };
                  return (
                    <tr key={site.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3.5 px-5 font-mono text-xs text-[#475569] whitespace-nowrap">
                        {site.code}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-[#0F172A]">{site.name}</p>
                        {site.address && (
                          <p className="text-xs text-[#64748B] mt-0.5 flex items-center gap-1">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>{site.address}</span>
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                        {formatMoney(site.defaultHourlyRate, profile.currency)}/h
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {st.shifts}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {st.hours.toFixed(2)}h
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-medium tabular-nums text-[#0F172A]">
                        {formatMoney(st.spend, profile.currency)}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${
                          site.isActive ? 'text-[#15803D]' : 'text-[#64748B]'
                        }`}
                      >
                        {site.isActive ? 'Active' : 'Inactive'}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditSite(site)}
                            className="p-1.5 text-[#475569] hover:bg-[#EEF2F6] rounded-md cursor-pointer"
                            title="Edit site"
                            aria-label={`Edit ${site.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSite(site)}
                            className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                            title="Delete site"
                            aria-label={`Delete ${site.name}`}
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
        </div>
      )}
    </div>
  );
}
