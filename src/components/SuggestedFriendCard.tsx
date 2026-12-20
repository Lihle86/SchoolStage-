import React from 'react';
import {
  Contact,
  GraduationCap,
  Lock,
  MapPin,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { DiscoveryUser } from '../types';
import { UserAvatar } from './MediaArtwork';

interface SuggestedFriendCardProps {
  person: DiscoveryUser;
  hideOnlineStatus?: boolean;
  isPopiaRestricted?: boolean;
  compact?: boolean;
  onAddOrMessage: (person: DiscoveryUser) => void;
  onRemove: (person: DiscoveryUser) => void;
}

function getReasonVisuals(person: DiscoveryUser) {
  switch (person.suggestionReason) {
    case 'contact':
      return {
        Icon: Contact,
        labelClass: 'text-emerald-700',
        iconClass: 'text-emerald-600',
        cardBorder: 'border-emerald-300 bg-emerald-50/30',
      };
    case 'classmate':
      return {
        Icon: GraduationCap,
        labelClass: 'text-[#8C6A08]',
        iconClass: 'text-[#D4AF37]',
        cardBorder: 'border-[#D4AF37]/80 bg-[#FFFDF7]',
      };
    case 'mutual':
      return {
        Icon: Users,
        labelClass: 'text-[#0E1F3D]',
        iconClass: 'text-[#0E1F3D]',
        cardBorder: 'border-slate-200 bg-white',
      };
    case 'recent-search':
      return {
        Icon: Search,
        labelClass: 'text-sky-800',
        iconClass: 'text-sky-700',
        cardBorder: 'border-slate-200 bg-white',
      };
    case 'same-school':
      return {
        Icon: GraduationCap,
        labelClass: 'text-[#0E1F3D]',
        iconClass: 'text-[#D4AF37]',
        cardBorder: 'border-slate-200 bg-white',
      };
    case 'community':
    default:
      return {
        Icon: MapPin,
        labelClass: 'text-slate-700',
        iconClass: 'text-slate-600',
        cardBorder: 'border-slate-200 bg-white',
      };
  }
}

export const SuggestedFriendCard: React.FC<SuggestedFriendCardProps> = ({
  person,
  hideOnlineStatus = false,
  isPopiaRestricted = false,
  compact = false,
  onAddOrMessage,
  onRemove,
}) => {
  const visuals = getReasonVisuals(person);
  const ReasonIcon = visuals.Icon;
  const reasonText =
    person.matchBadge ||
    (person.mutualFriendsCount && person.mutualFriendsCount > 0
      ? `${person.mutualFriendsCount} mutual friend${person.mutualFriendsCount === 1 ? '' : 's'}`
      : person.schoolName
      ? `Alumni / Schoolmate • ${person.schoolName}`
      : 'Suggested on SchoolStage');

  const metaParts: string[] = [];
  if (person.secondaryReason) {
    metaParts.push(person.secondaryReason);
  }
  if (
    person.schoolName &&
    !reasonText.toLowerCase().includes(person.schoolName.toLowerCase()) &&
    !(person.secondaryReason || '').toLowerCase().includes(person.schoolName.toLowerCase())
  ) {
    metaParts.push(
      person.graduationYear ? `${person.schoolName} · ${person.graduationYear}` : person.schoolName
    );
  }
  if (
    person.mutualFriendNames &&
    person.mutualFriendNames.length > 0 &&
    person.suggestionReason === 'mutual'
  ) {
    metaParts.push(`Including ${person.mutualFriendNames.join(', ')}`);
  }

  return (
    <article
      className={`rounded-2xl border ${visuals.cardBorder} ${
        compact ? 'p-3.5' : 'p-4'
      } flex flex-col justify-between gap-3 transition-colors`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="relative shrink-0">
          <UserAvatar
            avatarKey={person.avatarKey}
            name={person.name}
            size={compact ? 'md' : 'lg'}
          />
          {person.isOnline && !hideOnlineStatus && (
            <span
              className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white"
              title="Online"
            />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="font-display text-sm sm:text-base font-bold text-[#0E1F3D] leading-snug truncate">
            {person.name}
          </h3>

          <div
            className={`inline-flex items-center gap-1.5 text-xs font-bold leading-snug max-w-full ${visuals.labelClass}`}
          >
            <ReasonIcon className={`w-3.5 h-3.5 shrink-0 ${visuals.iconClass}`} />
            <span className="truncate">{reasonText}</span>
          </div>

          {metaParts.length > 0 ? (
            <p className="text-xs text-slate-600 leading-snug line-clamp-2">
              {metaParts.join(' · ')}
            </p>
          ) : (
            <p className="text-xs text-slate-500 truncate">
              {person.community && person.province
                ? `${person.community} · ${person.province}`
                : person.phone
                ? person.phone
                : `@${person.username}`}
            </p>
          )}
        </div>
      </div>

      {isPopiaRestricted ? (
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>POPIA Protected</span>
          </span>
          <button
            type="button"
            onClick={() => onRemove(person)}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
          >
            Remove
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onAddOrMessage(person)}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <UserPlus className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span>{person.suggestionReason === 'contact' ? 'Message' : 'Connect / Message'}</span>
          </button>
          <button
            type="button"
            onClick={() => onRemove(person)}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            aria-label={`Remove ${person.name} from suggested friends`}
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span>Remove</span>
          </button>
        </div>
      )}
    </article>
  );
};
