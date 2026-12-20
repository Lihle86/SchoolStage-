import React from 'react';
import { MoreVertical, Share, Smartphone, X } from 'lucide-react';

interface InstallGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  isIOS?: boolean;
}

export const InstallGuideModal: React.FC<InstallGuideModalProps> = ({
  isOpen,
  onClose,
  isIOS = false,
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-guide-title"
      className="fixed inset-0 z-[70] bg-[#0E1F3D]/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl border border-slate-200 pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icons/playstore-icon-512.png"
              alt="SchoolStage App"
              className="w-10 h-10 rounded-xl object-cover border border-[#D4AF37] shrink-0"
            />
            <div className="min-w-0">
              <h3 id="install-guide-title" className="font-display font-bold text-base sm:text-lg truncate">
                Install SchoolStage on Your Phone
              </h3>
              <p className="text-[11px] text-[#D4AF37] truncate">
                Add to your Home Screen for instant full-screen access
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto">
          <div
            className={`rounded-2xl p-4 border space-y-2 ${
              isIOS
                ? 'bg-[#FFFDF7] border-[#D4AF37]'
                : 'bg-[#F8FAFC] border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
                <Share className="w-4 h-4" />
              </div>
              <p className="text-sm font-bold text-[#0E1F3D]">On iPhone (Safari)</p>
            </div>
            <ol className="text-xs text-slate-700 leading-relaxed space-y-1.5 list-decimal list-inside">
              <li>
                Tap the <strong className="text-[#0E1F3D]">Share</strong> icon{' '}
                <span className="font-semibold text-[#0E1F3D]">(↑)</span> at the bottom of Safari.
              </li>
              <li>
                Scroll down and tap{' '}
                <strong className="text-[#0E1F3D]">&ldquo;Add to Home Screen&rdquo;</strong>.
              </li>
              <li>
                Tap <strong className="text-[#0E1F3D]">Add</strong> in the top corner to install.
              </li>
            </ol>
          </div>

          <div
            className={`rounded-2xl p-4 border space-y-2 ${
              !isIOS
                ? 'bg-[#FFFDF7] border-[#D4AF37]'
                : 'bg-[#F8FAFC] border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
                <MoreVertical className="w-4 h-4" />
              </div>
              <p className="text-sm font-bold text-[#0E1F3D]">On Android (Chrome)</p>
            </div>
            <ol className="text-xs text-slate-700 leading-relaxed space-y-1.5 list-decimal list-inside">
              <li>
                Tap the <strong className="text-[#0E1F3D]">3 dots (⋮)</strong> at the top right of Chrome.
              </li>
              <li>
                Tap <strong className="text-[#0E1F3D]">&ldquo;Install app&rdquo;</strong> or{' '}
                <strong className="text-[#0E1F3D]">&ldquo;Add to Home screen&rdquo;</strong>.
              </li>
              <li>
                Confirm <strong className="text-[#0E1F3D]">Install</strong> to add SchoolStage to your phone.
              </li>
            </ol>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 px-1">
            <Smartphone className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span>
              If you opened this link inside WhatsApp or Instagram, open it in Safari or Chrome first.
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[46px] rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37] text-sm font-bold transition-colors"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
