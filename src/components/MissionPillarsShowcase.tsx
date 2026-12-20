import React, { useState } from 'react';
import { ArrowUpRight, GraduationCap, QrCode, ShieldCheck } from 'lucide-react';
import talentIncubatorEmblem from '../assets/images/schoolstage_talent_incubator_emblem_1796659804926.jpg';

export interface MissionPillarItem {
  index: string;
  title: string;
  subtitle: string;
  description: string;
  spanClass: string;
}

export const SCHOOLSTAGE_FIVE_PILLARS: MissionPillarItem[] = [
  {
    index: '01.',
    title: 'Direct-from-School Hiring (Zero Middlemen)',
    subtitle: 'From rural villages to urban townships',
    description:
      'Connecting learners and graduates straight from verified school campuses to employers—removing third-party recruiters and geographic barriers.',
    spanClass: 'md:col-span-3',
  },
  {
    index: '02.',
    title: 'Classrooms to Problem-Solving Teams & Student Startups',
    subtitle: 'TVET & University departments',
    description:
      'Final-year TVET and University departments tackle real industry challenges directly from partner companies and receive startup equipment and launch grants.',
    spanClass: 'md:col-span-3',
  },
  {
    index: '03.',
    title: 'Rural & Township Sports Scouting & Multi-School Tournaments',
    subtitle: 'Sponsors, broadcasters & PSL scouts',
    description:
      'Connecting multi-school clusters with beverage sponsors, television broadcasters, and PSL/professional sports scouts for nationwide grassroots discovery.',
    spanClass: 'md:col-span-2',
  },
  {
    index: '04.',
    title: 'Full Inclusion & Guardian Protection',
    subtitle: 'Equal visibility for every learner',
    description:
      'Dedicated guardian-protected visibility for Special Needs & Disability Schools and Second-Chance Education Centers so no learner is left behind.',
    spanClass: 'md:col-span-2',
  },
  {
    index: '05.',
    title: 'Reconnecting Generations of Alumni',
    subtitle: 'Matched by School & Graduation Year',
    description:
      'Reuniting former classmates across decades by School and Graduation Year to mentor learners, share job leads, and strengthen school communities.',
    spanClass: 'md:col-span-2',
  },
];

export const CircularTalentEmblem: React.FC<{
  sizeClass?: string;
  className?: string;
}> = ({ sizeClass = 'w-32 h-32 sm:w-36 sm:h-36', className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className={`relative rounded-full overflow-hidden border-2 border-[#D4AF37] bg-[#0E1F3D] shadow-lg shrink-0 flex items-center justify-center ${sizeClass} ${className}`}
    >
      {!imgFailed ? (
        <img
          src={talentIncubatorEmblem}
          alt="SchoolStage Talent Incubator circular emblem"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover scale-[1.03]"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-center p-3 bg-[#0E1F3D] text-[#D4AF37]">
          <GraduationCap className="w-8 h-8 mb-1" />
          <span className="font-display text-[10px] font-bold tracking-wider uppercase leading-tight">
            SchoolStage
          </span>
          <span className="text-[8px] font-semibold tracking-widest uppercase text-slate-200 mt-0.5">
            Talent Incubator
          </span>
        </div>
      )}
    </div>
  );
};

interface MissionHeroCardProps {
  onStartMemberSignUp?: () => void;
  onNavigateJoin?: () => void;
}

export const MissionHeroCard: React.FC<MissionHeroCardProps> = ({
  onStartMemberSignUp,
  onNavigateJoin,
}) => {
  return (
    <aside className="bg-[#0E1F3D] text-white rounded-3xl border border-[#D4AF37]/40 p-6 sm:p-7 flex flex-col justify-between gap-6 h-full">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
          <CircularTalentEmblem sizeClass="w-28 h-28 sm:w-32 sm:h-32" />
          <div className="space-y-2 text-center sm:text-left min-w-0">
            <p className="text-xs font-semibold tracking-wide text-[#D4AF37]">
              SchoolStage Talent Incubator · Official Charter
            </p>
            <h2
              className="font-display text-2xl sm:text-[26px] font-bold text-white leading-tight tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Every School Is a Launchpad for Careers, Startups &amp; Legacy
            </h2>
          </div>
        </div>

        <div className="pt-4 border-t border-white/15 space-y-3">
          <p className="text-xs font-semibold text-[#D4AF37]">Core Mission Statement</p>
          <p className="text-sm sm:text-[15px] text-slate-100 leading-relaxed">
            SchoolStage builds a direct, verified bridge from rural village schools, township
            classrooms, TVET colleges, universities, and inclusive learning centers straight to
            employers, sponsors, broadcasters, scouts, and generations of alumni—eliminating
            middlemen so every learner&apos;s skill is discovered, equipped, and rewarded.
          </p>
        </div>

        <div className="pt-4 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 space-y-1">
            <p className="font-bold text-white">Open Member Access</p>
            <p className="text-slate-300 leading-relaxed">
              Instant phone-number sign-up for Chats, Voice/Video Calls, Updates &amp; Classmate
              Alumni matching.
            </p>
          </div>
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-white">
              <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span>Verified Official Pages</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              Building QR + official domain checks keep Verified School Pages authentic while
              companies send offers straight to school coordinators.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2">
        {onStartMemberSignUp && (
          <button
            type="button"
            onClick={onStartMemberSignUp}
            className="flex-1 min-h-[44px] px-4 rounded-2xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <span>Join as Member</span>
            <ArrowUpRight className="w-4 h-4 shrink-0" />
          </button>
        )}
        {onNavigateJoin && (
          <button
            type="button"
            onClick={onNavigateJoin}
            className="flex-1 min-h-[44px] px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <QrCode className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span>Register Verified School</span>
          </button>
        )}
      </div>
    </aside>
  );
};

export const FivePillarsSection: React.FC = () => {
  return (
    <section
      aria-labelledby="schoolstage-pillars-heading"
      className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#9A7814]">
            SchoolStage Talent Incubator · Five Foundational Pillars
          </p>
          <h2
            id="schoolstage-pillars-heading"
            className="font-display text-xl sm:text-2xl font-bold text-[#0E1F3D] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            Built to Lift Every Learner, Campus &amp; Generation
          </h2>
        </div>
        <p className="text-xs text-slate-500 max-w-sm">
          Direct hiring · Student startups · Grassroots sports · Inclusive protection · Alumni
          networks
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
        {SCHOOLSTAGE_FIVE_PILLARS.map((pillar) => (
          <article
            key={pillar.index}
            className={`${pillar.spanClass} rounded-2xl bg-[#F8FAFC] border border-slate-200 p-5 flex flex-col justify-between gap-3 transition-colors hover:border-[#0E1F3D]/35`}
          >
            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="font-mono-tabular text-sm font-bold text-[#9A7814] shrink-0">
                  {pillar.index}
                </span>
                <h3 className="font-display text-base font-bold text-[#0E1F3D] leading-snug">
                  {pillar.title}
                </h3>
              </div>
              <p className="text-xs font-medium text-slate-500">{pillar.subtitle}</p>
              <p className="text-sm text-slate-700 leading-relaxed">{pillar.description}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
