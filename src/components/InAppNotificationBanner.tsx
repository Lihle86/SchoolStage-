import React from 'react';
import { BellRing, Calendar, MessageCircle, PhoneMissed, UserPlus, X } from 'lucide-react';

export interface InAppBannerItem {
  id: string;
  kind: 'message' | 'missed_call' | 'event' | 'page' | 'friend_request';
  title: string;
  body: string;
  threadId?: string;
  groupId?: string;
  pageId?: string;
  badgeLabel: string;
}

interface InAppNotificationBannerProps {
  banner: InAppBannerItem | null;
  onOpen: (banner: InAppBannerItem) => void;
  onDismiss: () => void;
}

export const InAppNotificationBanner: React.FC<InAppNotificationBannerProps> = ({
  banner,
  onOpen,
  onDismiss,
}) => {
  if (!banner) return null;

  const renderIcon = () => {
    switch (banner.kind) {
      case 'missed_call':
        return <PhoneMissed className="w-5 h-5 text-red-400" />;
      case 'event':
        return <Calendar className="w-5 h-5 text-[#D4AF37]" />;
      case 'page':
        return <BellRing className="w-5 h-5 text-[#D4AF37]" />;
      case 'friend_request':
        return <UserPlus className="w-5 h-5 text-[#D4AF37]" />;
      default:
        return <MessageCircle className="w-5 h-5 text-emerald-400" />;
    }
  };

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[80] w-[calc(100%-1.5rem)] max-w-md pointer-events-auto animate-in fade-in slide-in-from-top-3 duration-200">
      <div className="rounded-2xl bg-[#0E1F3D] text-white border border-[#D4AF37]/60 shadow-2xl p-3.5 flex items-center gap-3">
        <button
          type="button"
          onClick={() => onOpen(banner)}
          className="flex-1 min-w-0 flex items-center gap-3 text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
            {renderIcon()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                {banner.badgeLabel}
              </span>
            </div>
            <p className="text-sm font-bold text-white truncate">{banner.title}</p>
            <p className="text-xs text-slate-200 line-clamp-1">{banner.body}</p>
          </div>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss alert"
          className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-white/10 flex items-center justify-center text-slate-300 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
