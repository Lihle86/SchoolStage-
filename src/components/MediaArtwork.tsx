import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Compass,
  GraduationCap,
  Hammer,
  Lock,
  Music,
  Palette,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Trophy,
  Bus,
} from 'lucide-react';

interface AvatarProps {
  avatarKey: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const AVATAR_PALETTES: Record<string, { bg: string; accent: string; initialsBg: string }> = {
  'avatar-elder': { bg: '#0E1F3D', accent: '#D4AF37', initialsBg: '#1B3664' },
  'avatar-learner-boy': { bg: '#152C52', accent: '#E5C158', initialsBg: '#0E1F3D' },
  'avatar-learner-girl': { bg: '#1F3B6D', accent: '#D4AF37', initialsBg: '#0E1F3D' },
  'avatar-principal': { bg: '#0A162D', accent: '#D4AF37', initialsBg: '#162C52' },
  'avatar-brand': { bg: '#263859', accent: '#D4AF37', initialsBg: '#0E1F3D' },
  'avatar-mod': { bg: '#102544', accent: '#D4AF37', initialsBg: '#1E3E6E' },
  'avatar-parent': { bg: '#1B345E', accent: '#D4AF37', initialsBg: '#0E1F3D' },
  'avatar-stranger': { bg: '#475569', accent: '#CBD5E1', initialsBg: '#334155' },
};

export const UserAvatar: React.FC<AvatarProps> = ({
  avatarKey,
  name,
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const isImageUrl =
    avatarKey.startsWith('data:') ||
    avatarKey.startsWith('blob:') ||
    avatarKey.startsWith('/') ||
    avatarKey.startsWith('http');

  const isCrest = avatarKey.startsWith('crest-');
  const sizeClass = SIZE_CLASSES[size];

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  if (isImageUrl && !imgError) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden shrink-0 border border-[#D4AF37]/50 bg-[#0E1F3D] ${className}`}
      >
        <img
          src={avatarKey}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  if (isCrest) {
    return (
      <div
        className={`${sizeClass} rounded-full shrink-0 flex items-center justify-center bg-[#0E1F3D] border-2 border-[#D4AF37] text-[#D4AF37] shadow-sm ${className}`}
        aria-label={name}
      >
        <GraduationCap className="w-1/2 h-1/2" />
      </div>
    );
  }

  const palette = AVATAR_PALETTES[avatarKey] || AVATAR_PALETTES['avatar-elder'];

  return (
    <div
      className={`${sizeClass} rounded-full shrink-0 flex items-center justify-center font-semibold tracking-wide select-none border border-[#D4AF37]/60 shadow-sm relative overflow-hidden ${className}`}
      style={{ backgroundColor: palette.bg, color: '#FFFFFF' }}
      aria-label={name}
    >
      <svg
        viewBox="0 0 40 40"
        className="absolute inset-0 w-full h-full opacity-25"
        aria-hidden="true"
      >
        <circle cx="20" cy="14" r="7" fill={palette.accent} />
        <path d="M6 38c1.5-8 7.5-12 14-12s12.5 4 14 12" fill={palette.accent} />
      </svg>
      <span className="relative z-10 font-bold" style={{ color: '#FFFFFF' }}>
        {initials || 'SS'}
      </span>
    </div>
  );
};

export const SchoolCrestBadge: React.FC<{ schoolName: string; crestKey?: string; size?: 'sm' | 'md' | 'lg' }> = ({
  schoolName,
  size = 'md',
}) => {
  const dims =
    size === 'lg' ? 'w-16 h-16' : size === 'sm' ? 'w-9 h-9' : 'w-12 h-12';
  const abbr = schoolName
    .split(' ')
    .filter((w) => w.length > 2 || w === 'SA')
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase())
    .join('');

  return (
    <div
      className={`${dims} rounded-2xl bg-[#0E1F3D] border-2 border-[#D4AF37] flex flex-col items-center justify-center shrink-0 shadow-sm relative overflow-hidden`}
      aria-label={`${schoolName} crest`}
    >
      <div className="absolute inset-x-0 top-0 h-1 bg-[#D4AF37]" />
      <GraduationCap className="w-4 h-4 text-[#D4AF37] mb-0.5" />
      <span className="text-[10px] font-bold tracking-wider text-white leading-none">
        {abbr || 'SCH'}
      </span>
    </div>
  );
};

interface ShowcaseMediaProps {
  mediaKey: string;
  mediaType?: 'photo' | 'video';
  title: string;
  schoolName?: string;
  category?: string;
  isLockedArchive?: boolean;
  className?: string;
}

export const ShowcaseMedia: React.FC<ShowcaseMediaProps> = ({
  mediaKey,
  mediaType = 'photo',
  title,
  schoolName,
  category,
  isLockedArchive = false,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);

  useEffect(() => {
    if (!isPlayingPreview) return;
    const timer = window.setInterval(() => {
      setPlayProgress((prev) => {
        if (prev >= 100) {
          setIsPlayingPreview(false);
          return 0;
        }
        return prev + 4;
      });
    }, 350);
    return () => window.clearInterval(timer);
  }, [isPlayingPreview]);

  const isUploadedPhoto =
    (mediaKey.startsWith('data:image') || mediaKey.startsWith('blob:') || mediaKey.startsWith('/')) &&
    !failed;
  const isUploadedVideo =
    mediaKey.startsWith('data:video') ||
    (mediaType === 'video' && mediaKey.startsWith('blob:'));

  if (isUploadedVideo) {
    return (
      <div className={`relative w-full aspect-[16/10] bg-[#0E1F3D] rounded-xl overflow-hidden ${className}`}>
        <video
          src={mediaKey}
          controls
          playsInline
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  if (isUploadedPhoto) {
    return (
      <div className={`relative w-full aspect-[16/10] bg-[#0E1F3D] rounded-xl overflow-hidden ${className}`}>
        <img
          src={mediaKey}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0E1F3D]/80 to-transparent pointer-events-none" />
      </div>
    );
  }

  const sceneConfig: Record<
    string,
    { gradient: string; accent: string; label: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    'scene-woodwork': {
      gradient: 'from-[#0E1F3D] via-[#1B335C] to-[#2B2118]',
      accent: '#D4AF37',
      label: 'Workshop Craft · Uniformed Practical',
      Icon: Hammer,
    },
    'scene-music': {
      gradient: 'from-[#0E1F3D] via-[#19345E] to-[#3B2A0C]',
      accent: '#D4AF37',
      label: 'School Choir & Marimba Stage',
      Icon: Music,
    },
    'scene-dance': {
      gradient: 'from-[#16284C] via-[#0E1F3D] to-[#422D0D]',
      accent: '#E5C158',
      label: 'Heritage Cultural Performance',
      Icon: Sparkles,
    },
    'scene-art': {
      gradient: 'from-[#0E1F3D] via-[#223B66] to-[#1F2937]',
      accent: '#D4AF37',
      label: 'Visual Arts Studio Showcase',
      Icon: Palette,
    },
    'scene-sport': {
      gradient: 'from-[#0E1F3D] via-[#13325B] to-[#184434]',
      accent: '#D4AF37',
      label: 'Inter-Schools Track & Athletics',
      Icon: Trophy,
    },
    'scene-academics': {
      gradient: 'from-[#0E1F3D] via-[#1B3664] to-[#0F2B46]',
      accent: '#D4AF37',
      label: 'STEM & Academic Excellence',
      Icon: BookOpen,
    },
    'scene-spotlight-bus': {
      gradient: 'from-[#0E1F3D] via-[#1E3A6D] to-[#4A3810]',
      accent: '#D4AF37',
      label: 'Golden Arrow Fleet Wrap Spotlight',
      Icon: Bus,
    },
    'scene-spotlight-ccid': {
      gradient: 'from-[#0E1F3D] via-[#152B51] to-[#3D2E0E]',
      accent: '#D4AF37',
      label: 'CCID Civic Pride Campaign',
      Icon: Award,
    },
    'scene-archive-matric': {
      gradient: 'from-[#0A162B] via-[#0E1F3D] to-[#2C2412]',
      accent: '#D4AF37',
      label: 'Matric Valedictory Archive',
      Icon: GraduationCap,
    },
    'scene-archive-grade7': {
      gradient: 'from-[#0E1F3D] via-[#182F59] to-[#2A2414]',
      accent: '#D4AF37',
      label: 'Grade 7 Heritage Record',
      Icon: ShieldCheck,
    },
    'scene-archive-preschool': {
      gradient: 'from-[#0E1F3D] via-[#1E3B6B] to-[#382C11]',
      accent: '#D4AF37',
      label: 'Preschool Graduation Archive',
      Icon: Compass,
    },
  };

  const cfg = sceneConfig[mediaKey] || sceneConfig['scene-academics'];
  const Icon = cfg.Icon;
  const elapsedSec = Math.round((playProgress / 100) * 38);

  return (
    <div
      className={`relative w-full aspect-[16/10] rounded-xl overflow-hidden bg-gradient-to-br ${cfg.gradient} border border-[#D4AF37]/25 select-none ${className}`}
    >
      {/* Subtle architectural stage beams */}
      <svg
        viewBox="0 0 400 250"
        className="absolute inset-0 w-full h-full pointer-events-none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`beam-${mediaKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D4AF37" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#D4AF37" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points="80,0 130,0 210,250 10,250" fill={`url(#beam-${mediaKey})`} />
        <polygon points="270,0 320,0 390,250 190,250" fill={`url(#beam-${mediaKey})`} />
        <circle cx="200" cy="118" r="56" fill="none" stroke="#D4AF37" strokeOpacity="0.24" strokeWidth="1.5" />
        <circle cx="200" cy="118" r="76" fill="none" stroke="#FFFFFF" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="4 4" />
      </svg>

      {/* Center focal emblem */}
      <div className="relative z-10 h-full flex flex-col items-center justify-center p-4 text-center">
        {mediaType === 'video' ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsPlayingPreview((prev) => !prev);
            }}
            className="w-14 h-14 rounded-2xl bg-[#0E1F3D]/85 hover:bg-[#0E1F3D] border border-[#D4AF37] flex items-center justify-center shadow-lg mb-2.5 transition-transform active:scale-95"
            aria-label={isPlayingPreview ? 'Pause video' : 'Play video'}
          >
            {isPlayingPreview ? (
              <Pause className="w-6 h-6 text-[#D4AF37]" />
            ) : (
              <Play className="w-6 h-6 text-[#D4AF37] fill-[#D4AF37]/25 ml-0.5" />
            )}
          </button>
        ) : (
          <div className="w-14 h-14 rounded-2xl bg-[#0E1F3D]/80 border border-[#D4AF37]/70 flex items-center justify-center shadow-lg mb-2.5">
            <Icon className="w-6 h-6 text-[#D4AF37]" />
          </div>
        )}
        <p className="text-xs font-semibold tracking-wider uppercase text-[#D4AF37]">
          {isPlayingPreview ? 'Playing Verified Stage Video' : category || cfg.label}
        </p>
        <p className="text-sm sm:text-base font-display font-bold text-white max-w-xs line-clamp-2 mt-1">
          {title}
        </p>
        {schoolName && (
          <p className="text-[11px] text-slate-200/90 mt-1 font-medium">
            {schoolName} · Official Media
          </p>
        )}
      </div>

      {/* Bottom dark scrim for archive badge if locked */}
      {isLockedArchive && (
        <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0E1F3D]/90 border border-[#D4AF37] text-[#D4AF37] text-[11px] font-semibold">
          <Lock className="w-3.5 h-3.5" />
          <span>Locked Official School Record</span>
        </div>
      )}

      {mediaType === 'video' && !isLockedArchive && (
        <>
          <div className="absolute top-3 right-3 z-20 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/55 text-white text-[11px] font-mono-tabular font-medium">
            {isPlayingPreview ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-white" />}
            <span>0:{String(elapsedSec).padStart(2, '0')} / 0:38</span>
          </div>
          {(isPlayingPreview || playProgress > 0) && (
            <div className="absolute inset-x-3 bottom-3 z-20 h-1.5 rounded-full bg-white/25 overflow-hidden">
              <div
                className="h-full bg-[#D4AF37] transition-all duration-300"
                style={{ width: `${playProgress}%` }}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
};
