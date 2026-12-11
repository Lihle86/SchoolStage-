import React from 'react';
import { Award, CheckCircle2, GraduationCap, ShieldCheck, Users } from 'lucide-react';
import { CommunityStats } from '../types';

interface CommunityCounterBadgeProps {
  stats: CommunityStats;
  compact?: boolean;
}

export const CommunityCounterBadge: React.FC<CommunityCounterBadgeProps> = ({
  stats,
  compact = false,
}) => {
  return (
    <section
      aria-label="Live SchoolStage Community Counter"
      className={`rounded-2xl bg-[#0E1F3D] text-white border-2 border-[#D4AF37] shadow-sm ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#D4AF37] text-[#0E1F3D] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37] leading-snug">
              Live SchoolStage Community Counter — Verified by SchoolStage
            </p>
            <p className="text-[11px] text-slate-200 mt-0.5 truncate">
              Official Domain: <span className="font-semibold text-white">{stats.officialDomain}</span>
              {' · '}
              Founder/Admin: <span className="font-semibold text-white">{stats.founderEmail}</span>
            </p>
          </div>
        </div>
        <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
      </div>

      <div className="grid grid-cols-2 gap-2.5 mt-3">
        <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#D4AF37] font-semibold">
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Registered Members</span>
          </div>
          <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-white mt-0.5">
            {stats.registeredMembersCount.toLocaleString()}
          </p>
        </div>

        <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#D4AF37] font-semibold">
            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            <span>Verified Schools</span>
          </div>
          <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-white mt-0.5">
            {stats.verifiedSchoolsCount.toLocaleString()}
          </p>
        </div>
      </div>

      {!compact && (
        <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center gap-1.5 text-[11px] text-slate-200">
          <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
          <span>
            Verified community proof for government departments, broadcasters, sponsors, and partners.
          </span>
        </div>
      )}
    </section>
  );
};
