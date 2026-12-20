import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallGuideModal } from './InstallGuideModal';

interface PWAInstallBannerProps {
  onToast?: (msg: string) => void;
}

const DISMISS_SESSION_KEY = 'schoolstage_install_banner_dismissed_v1';

export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({ onToast }) => {
  const pwaInstall = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(DISMISS_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [guideOpen, setGuideOpen] = useState(false);

  if (pwaInstall.isInstalled) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_SESSION_KEY, '1');
    } catch {
      // ignore storage quota errors
    }
  };

  const handleInstallClick = async () => {
    if (pwaInstall.canInstall) {
      const outcome = await pwaInstall.install();
      if (outcome === 'accepted') {
        onToast?.('SchoolStage installed on your home screen!');
        return;
      }
      if (outcome === 'dismissed') {
        onToast?.('You can install SchoolStage anytime from this banner or Settings.');
        return;
      }
    }
    setGuideOpen(true);
  };

  if (dismissed) {
    return (
      <InstallGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        isIOS={pwaInstall.isIOS}
      />
    );
  }

  return (
    <>
      <div
        role="region"
        aria-label="Install SchoolStage App"
        className="bg-gradient-to-r from-[#0E1F3D] via-[#132952] to-[#0E1F3D] text-white border-b border-[#D4AF37]/60 px-3 py-2"
      >
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icons/playstore-icon-512.png"
              alt="SchoolStage App Icon"
              className="w-9 h-9 rounded-xl object-cover border border-[#D4AF37] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-white leading-tight truncate flex items-center gap-1.5">
                <span>Install SchoolStage App</span>
              </p>
              <p className="text-[11px] text-slate-200 truncate">
                {pwaInstall.canInstall
                  ? 'One-tap phone install for instant launch & offline chats'
                  : pwaInstall.isIOS
                  ? 'Tap Safari Share (↑) then “Add to Home Screen”'
                  : 'Add to Home Screen for instant launch & offline chats'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="min-h-[44px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm"
            >
              {pwaInstall.canInstall ? (
                <>
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Install SchoolStage App</span>
                </>
              ) : pwaInstall.isIOS ? (
                <>
                  <Share className="w-3.5 h-3.5 shrink-0" />
                  <span>Install SchoolStage App</span>
                </>
              ) : (
                <>
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span>Install SchoolStage App</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss install banner"
              className="min-w-[38px] min-h-[38px] rounded-xl text-white/75 hover:text-white hover:bg-white/10 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <InstallGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        isIOS={pwaInstall.isIOS}
      />
    </>
  );
};
