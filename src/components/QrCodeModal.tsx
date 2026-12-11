import React, { useState } from 'react';
import { Check, Copy, Share2, X } from 'lucide-react';
import { UserProfile } from '../types';
import { QrMatrixSvg } from './QrMatrixSvg';

interface QrCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile;
  onToast: (msg: string) => void;
}

export const QrCodeModal: React.FC<QrCodeModalProps> = ({ isOpen, onClose, user, onToast }) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const inviteUrl = `https://schoolstage.co.za/join/${user.inviteCode}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      onToast('Invite link copied! Ready to paste on WhatsApp or SMS.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(true);
      onToast(`Invite link: ${inviteUrl}`);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join SchoolStage — The Flag of the Student',
          text: `Your Presence at School is Your Future. Join ${user.name} on SchoolStage:`,
          url: inviteUrl,
        });
        onToast('Invite shared!');
        return;
      } catch {
        // fallback to copy
      }
    }
    handleCopy();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0E1F3D]/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share SchoolStage via QR Code"
    >
      <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in duration-200">
        {/* Header */}
        <div className="bg-[#0E1F3D] px-5 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-3">
            <img
              src="/icons/playstore-icon-512.png"
              alt="SchoolStage badge"
              className="w-10 h-10 rounded-xl object-cover border border-[#D4AF37]"
            />
            <div>
              <h2 className="font-display font-bold text-lg leading-tight">SchoolStage</h2>
              <p className="text-[11px] font-semibold tracking-wider text-[#D4AF37]">
                THE FLAG OF THE STUDENT
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close QR Code modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 text-center space-y-4">
          <p className="text-sm text-slate-600">
            Parents, elders, principals, and friends can scan this QR code with their phone camera to join{' '}
            <span className="font-semibold text-[#0E1F3D]">SchoolStage</span> instantly.
          </p>

          {/* QR Frame */}
          <div className="inline-flex flex-col items-center p-4 rounded-2xl bg-[#F8FAFC] border-2 border-[#D4AF37]/60 shadow-inner">
            <QrMatrixSvg seed={inviteUrl} ariaLabel={`QR Code for ${inviteUrl}`} />
            <p className="mt-2.5 text-xs font-semibold text-[#0E1F3D]">{user.name}</p>
            <p className="text-[11px] text-slate-500">{user.role}</p>
          </div>

          {/* Personal Invite Link */}
          <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-left">
            <span className="font-mono-tabular text-xs text-[#0E1F3D] truncate">{inviteUrl}</span>
            <button
              onClick={handleCopy}
              className="shrink-0 min-h-[36px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#0E1F3D] hover:bg-slate-50 flex items-center gap-1"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {/* Large Primary Share Button (Elder-friendly) */}
          <button
            onClick={handleNativeShare}
            className="w-full min-h-[48px] rounded-xl bg-[#0E1F3D] hover:bg-[#162D54] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <Share2 className="w-4 h-4 text-[#D4AF37]" />
            <span>Share / Copy Invite Link</span>
          </button>
        </div>
      </div>
    </div>
  );
};
