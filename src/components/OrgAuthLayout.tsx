import React from 'react';
import { Globe, LockKeyhole, QrCode, ShieldCheck, UserCheck } from 'lucide-react';
import { CommunityStats, EducationEntry, EducationLevel, SchoolAttendedEntry } from '../types';
import { CommunityCounterBadge } from './CommunityCounterBadge';
import { CircularTalentEmblem } from './MissionPillarsShowcase';

export interface OrgAuthSessionPayload {
  token: string;
  user: {
    id: string;
    fullName: string;
    firstName: string;
    surname: string;
    username?: string;
    email: string;
    organizationCode: string;
    organizationName: string;
    organizationType: 'School' | 'Company';
    emailVerified: boolean;
    role:
      | 'Public / Parent / Elder'
      | 'Verified Learner'
      | 'School Admin'
      | 'Brand / Scout Partner'
      | 'Platform Moderator';
    biometricEnabled?: boolean;
    hasHardwareCredential?: boolean;
    fingerprintRawId?: string;
    createdAt: string;
  };
  stats?: CommunityStats;
}

export interface PublicAuthSessionPayload {
  token: string;
  user: {
    id: string;
    accountKind?: 'public';
    firstName: string;
    surname: string;
    name: string;
    fullName?: string;
    username?: string;
    phone: string;
    phoneNumber?: string;
    phoneVerified?: boolean;
    verified?: boolean;
    email?: string;
    authEmail?: string;
    recoveryEmail?: string;
    schoolName?: string;
    educationLevel?: EducationLevel;
    graduationYear?: string;
    educationHistory?: EducationEntry[];
    schoolsAttended?: SchoolAttendedEntry[];
    avatarKey?: string;
    photoUrl?: string;
    coverPhotoUrl?: string;
    bio?: string;
    biometricEnabled: boolean;
    hasHardwareCredential?: boolean;
    fingerprintRawId?: string;
    role:
      | 'Public / Parent / Elder'
      | 'Verified Learner'
      | 'School Admin'
      | 'Brand / Scout Partner'
      | 'Platform Moderator';
  };
  stats?: CommunityStats;
}

interface OrgAuthLayoutProps {
  activeRoute: '/join' | '/register' | '/login';
  currentOrgCode?: string;
  communityStats: CommunityStats;
  languageLabel: string;
  onOpenLanguagePicker: () => void;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export const OrgAuthLayout: React.FC<OrgAuthLayoutProps> = ({
  activeRoute,
  currentOrgCode,
  communityStats,
  languageLabel,
  onOpenLanguagePicker,
  onNavigate,
  children,
}) => {
  const registerHref = currentOrgCode
    ? `/register?org=${encodeURIComponent(currentOrgCode)}`
    : '/register';
  const joinHref = currentOrgCode
    ? `/join?org=${encodeURIComponent(currentOrgCode)}`
    : '/join';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0E1F3D] flex flex-col">
      {/* Top SchoolStage Header */}
      <header className="sticky top-0 z-30 h-[56px] bg-[#0E1F3D] text-white border-b border-[#D4AF37]/40 px-4 sm:px-6 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('/login')}
          className="flex items-center gap-2.5 text-left min-w-0"
        >
          <CircularTalentEmblem sizeClass="w-10 h-10" className="border" />
          <span className="font-display font-bold text-base sm:text-lg leading-none whitespace-nowrap shrink-0">
            SchoolStage
          </span>
        </button>

        {/* Multi-page Route Switcher */}
        <nav
          aria-label="Account and verification navigation"
          className="hidden sm:flex items-center gap-2"
        >
          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
              activeRoute === '/login'
                ? 'bg-[#D4AF37] text-[#0E1F3D]'
                : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <LockKeyhole className="w-3.5 h-3.5" />
            <span>Sign In (/login)</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(joinHref)}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
              activeRoute === '/join'
                ? 'bg-[#D4AF37] text-[#0E1F3D]'
                : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Org QR (/join)</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(registerHref)}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
              activeRoute === '/register'
                ? 'bg-[#D4AF37] text-[#0E1F3D]'
                : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Org Register (/register)</span>
          </button>
        </nav>

        <button
          type="button"
          onClick={onOpenLanguagePicker}
          className="min-h-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center gap-1.5 text-xs font-bold text-white shrink-0"
          aria-label="Choose language"
        >
          <Globe className="w-4 h-4 text-[#D4AF37]" />
          <span className="max-w-[90px] truncate">{languageLabel}</span>
        </button>
      </header>

      {/* Mobile Route Bar */}
      <div className="sm:hidden bg-white border-b border-slate-200 px-3 py-2 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => onNavigate('/login')}
          className={`min-h-[40px] px-2 rounded-xl text-[11px] font-bold whitespace-nowrap flex items-center justify-center gap-1 ${
            activeRoute === '/login'
              ? 'bg-[#0E1F3D] text-[#D4AF37]'
              : 'bg-[#F8FAFC] text-[#0E1F3D] border border-slate-200'
          }`}
        >
          <LockKeyhole className="w-3.5 h-3.5" />
          <span>/login</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate(joinHref)}
          className={`min-h-[40px] px-2 rounded-xl text-[11px] font-bold whitespace-nowrap flex items-center justify-center gap-1 ${
            activeRoute === '/join'
              ? 'bg-[#0E1F3D] text-[#D4AF37]'
              : 'bg-[#F8FAFC] text-[#0E1F3D] border border-slate-200'
          }`}
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>/join</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate(registerHref)}
          className={`min-h-[40px] px-2 rounded-xl text-[11px] font-bold whitespace-nowrap flex items-center justify-center gap-1 ${
            activeRoute === '/register'
              ? 'bg-[#0E1F3D] text-[#D4AF37]'
              : 'bg-[#F8FAFC] text-[#0E1F3D] border border-slate-200'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>/register</span>
        </button>
      </div>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {children}

        {/* Verified Security & Community Footer */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch pt-2">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center gap-2 text-[#0E1F3D]">
              <ShieldCheck className="w-5 h-5 text-[#D4AF37] shrink-0" />
              <h3 className="font-display font-bold text-sm">
                Open Social Chats &amp; Secured Official Pages
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Public members can register in seconds using their cellphone number for Social Chats,
              Voice/Video Calls, and Permanent Updates. Physical Organization QR + official domain email
              verification protects Official School Pages (/pages) while companies send offers
              directly to school coordinators without public company profiles.
            </p>
          </div>
          <CommunityCounterBadge stats={communityStats} compact />
        </div>
      </main>
    </div>
  );
};
