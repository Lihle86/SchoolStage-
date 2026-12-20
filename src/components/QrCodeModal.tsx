import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  MessageCircle,
  QrCode,
  RefreshCw,
  ScanLine,
  Share2,
  X,
} from 'lucide-react';
import { UserProfile } from '../types';
import { INVITE_URL, buildWhatsAppInviteHref } from '../utils/phone';
import { QrMatrixSvg, exportQrCardPngDataUrl } from './QrMatrixSvg';

interface QrCodeModalProps {
  isOpen: boolean;
  initialMode?: 'share' | 'scan';
  onClose: () => void;
  user: UserProfile;
  onScanResult?: (decodedText: string) => void;
  onToast: (msg: string) => void;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue?: string }>>;
}

export const QrCodeModal: React.FC<QrCodeModalProps> = ({
  isOpen,
  initialMode = 'share',
  onClose,
  user,
  onScanResult,
  onToast,
}) => {
  const [mode, setMode] = useState<'share' | 'scan'>(initialMode);
  const [qrScope, setQrScope] = useState<'app' | 'invite'>('app');
  const [copied, setCopied] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [lastScanned, setLastScanned] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const handledScanRef = useRef(false);
  const photoScanInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setLastScanned(null);
      handledScanRef.current = false;
    }
  }, [isOpen, initialMode]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const handleDecodedValue = useCallback(
    (rawValue: string) => {
      const trimmed = rawValue.trim();
      if (!trimmed || handledScanRef.current) return;
      handledScanRef.current = true;
      setLastScanned(trimmed);
      stopCamera();
      if (onScanResult) {
        onScanResult(trimmed);
      } else {
        onToast(`Scanned QR: ${trimmed}`);
      }
      onClose();
    },
    [onClose, onScanResult, onToast, stopCamera]
  );

  useEffect(() => {
    if (!isOpen || mode !== 'scan') {
      stopCamera();
      return;
    }

    let cancelled = false;
    handledScanRef.current = false;
    setCameraError(null);

    const startScanner = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Live camera scanner unavailable on this browser. Upload a QR photo or paste a link below.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 720 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);

        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;
        const nativeDetector = DetectorCtor
          ? new DetectorCtor({ formats: ['qr_code'] })
          : null;

        let lastScanAttempt = 0;
        const scanFrame = async (ts: number) => {
          if (cancelled || handledScanRef.current) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2 && ts - lastScanAttempt >= 140) {
            lastScanAttempt = ts;
            const w = video.videoWidth || 480;
            const h = video.videoHeight || 480;
            if (w > 0 && h > 0) {
              if (!canvasRef.current) {
                canvasRef.current = document.createElement('canvas');
              }
              const canvas = canvasRef.current;
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, w, h);
                if (nativeDetector) {
                  try {
                    const barcodes = await nativeDetector.detect(canvas);
                    const found = barcodes.find((b) => b.rawValue)?.rawValue;
                    if (found) {
                      handleDecodedValue(found);
                      return;
                    }
                  } catch {
                    // fall back to jsQR
                  }
                }
                const imageData = ctx.getImageData(0, 0, w, h);
                const code = jsQR(imageData.data, w, h, {
                  inversionAttempts: 'attemptBoth',
                });
                if (code?.data) {
                  handleDecodedValue(code.data);
                  return;
                }
              }
            }
          }
          rafRef.current = window.requestAnimationFrame((nextTs) => {
            void scanFrame(nextTs);
          });
        };

        rafRef.current = window.requestAnimationFrame((ts) => {
          void scanFrame(ts);
        });
      } catch {
        if (!cancelled) {
          setCameraError(
            'Camera permission declined or unavailable. Allow camera access or upload a QR photo below.'
          );
          setCameraActive(false);
        }
      }
    };

    void startScanner();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, mode, handleDecodedValue, stopCamera]);

  if (!isOpen) return null;

  const personalInviteUrl = `${INVITE_URL}/?invite=${encodeURIComponent(user.inviteCode)}`;
  const activeUrl = qrScope === 'app' ? INVITE_URL : personalInviteUrl;
  const whatsappHref = buildWhatsAppInviteHref(
    undefined,
    undefined,
    `Join me on SchoolStage — The Flag of the Student! Download or open here: ${activeUrl}`
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeUrl);
      setCopied(true);
      onToast('Link copied! Ready to paste on WhatsApp or SMS.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(true);
      onToast(`Link: ${activeUrl}`);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadQrPng = async () => {
    setDownloadingQr(true);
    try {
      const pngDataUrl = await exportQrCardPngDataUrl(
        activeUrl,
        'SchoolStage',
        qrScope === 'app' ? 'Scan to open SchoolStage' : `Invite from ${user.name}`
      );
      const anchor = document.createElement('a');
      anchor.href = pngDataUrl;
      anchor.download =
        qrScope === 'app' ? 'schoolstage-app-qr.png' : `schoolstage-${user.inviteCode}-qr.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      onToast('QR Code image saved!');
    } catch {
      onToast('Could not generate QR PNG image.');
    } finally {
      setDownloadingQr(false);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join SchoolStage — The Flag of the Student',
          text: `Your Presence at School is Your Future. Join ${user.name} on SchoolStage:`,
          url: activeUrl,
        });
        onToast('Invite shared!');
        return;
      } catch {
        // fallback to copy
      }
    }
    void handleCopy();
  };

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const bitmapUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imageData.data, canvas.width, canvas.height, {
              inversionAttempts: 'attemptBoth',
            });
            if (decoded?.data) {
              handleDecodedValue(decoded.data);
            } else {
              onToast('No QR code detected in that image. Try a clearer photo.');
            }
          }
        } finally {
          URL.revokeObjectURL(bitmapUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(bitmapUrl);
        onToast('Could not read the selected image.');
      };
      img.src = bitmapUrl;
    } catch {
      onToast('Could not scan image.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0E1F3D]/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share or Scan SchoolStage QR Code"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#0E1F3D] px-5 py-4 flex items-center justify-between text-white shrink-0">
          <div className="flex items-center gap-3">
            <img
              src="/icons/playstore-icon-512.png"
              alt="SchoolStage badge"
              className="w-10 h-10 rounded-xl object-cover border border-[#D4AF37]"
            />
            <div>
              <h2 className="font-display font-bold text-lg leading-tight">
                {mode === 'share' ? 'Share App QR Code' : 'Scan QR Code'}
              </h2>
              <p className="text-[11px] font-semibold tracking-wider text-[#D4AF37]">
                THE FLAG OF THE STUDENT
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close QR Code modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-4 pt-3 pb-2 bg-[#F8FAFC] border-b border-slate-200 grid grid-cols-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMode('share')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              mode === 'share'
                ? 'bg-[#0E1F3D] text-[#D4AF37] shadow-sm'
                : 'bg-white border border-slate-200 text-[#0E1F3D]'
            }`}
          >
            <QrCode className="w-4 h-4 shrink-0" />
            <span>Share App QR</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('scan')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              mode === 'scan'
                ? 'bg-[#0E1F3D] text-[#D4AF37] shadow-sm'
                : 'bg-white border border-slate-200 text-[#0E1F3D]'
            }`}
          >
            <ScanLine className="w-4 h-4 shrink-0" />
            <span>Scan QR Code</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {mode === 'share' ? (
            <div className="text-center space-y-4">
              {/* Toggle between App Link QR (https://schoolstages.org) & Personal Invite QR */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F8FAFC] border border-slate-200">
                <button
                  type="button"
                  onClick={() => setQrScope('app')}
                  className={`min-h-[38px] px-2 rounded-lg text-xs font-bold transition-colors ${
                    qrScope === 'app'
                      ? 'bg-[#0E1F3D] text-white'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  schoolstages.org
                </button>
                <button
                  type="button"
                  onClick={() => setQrScope('invite')}
                  className={`min-h-[38px] px-2 rounded-lg text-xs font-bold transition-colors ${
                    qrScope === 'invite'
                      ? 'bg-[#0E1F3D] text-white'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  My Invite ({user.inviteCode})
                </button>
              </div>

              <p className="text-xs sm:text-sm text-slate-600">
                Point any phone camera at this QR code to open{' '}
                <span className="font-semibold text-[#0E1F3D]">SchoolStage</span> instantly.
              </p>

              {/* Scannable QR Frame */}
              <div className="inline-flex flex-col items-center p-4 rounded-2xl bg-[#F8FAFC] border-2 border-[#D4AF37]/70 shadow-inner">
                <QrMatrixSvg
                  seed={activeUrl}
                  ariaLabel={`Scannable QR Code for ${activeUrl}`}
                />
                <p className="mt-2.5 text-xs font-bold text-[#0E1F3D]">
                  {qrScope === 'app' ? 'SchoolStage Official App' : user.name}
                </p>
                <p className="text-[11px] text-slate-500">
                  {qrScope === 'app' ? 'https://schoolstages.org' : user.role}
                </p>
              </div>

              {/* Copyable URL */}
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-left">
                <span className="font-mono-tabular text-xs text-[#0E1F3D] truncate">
                  {activeUrl}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="shrink-0 min-h-[38px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#0E1F3D] hover:bg-slate-50 flex items-center gap-1"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              {/* Download PNG & WhatsApp Share */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={downloadingQr}
                  onClick={() => void handleDownloadQrPng()}
                  className="min-h-[48px] px-3 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  {downloadingQr ? (
                    <RefreshCw className="w-4 h-4 animate-spin text-[#0E1F3D]" />
                  ) : (
                    <Download className="w-4 h-4 text-[#0E1F3D]" />
                  )}
                  <span>Download QR Image</span>
                </button>

                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Share to WhatsApp</span>
                </a>
              </div>

              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="w-full min-h-[46px] rounded-xl bg-[#0E1F3D] hover:bg-[#162D54] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Share2 className="w-4 h-4 text-[#D4AF37]" />
                <span>Share Link via Other Apps</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 text-center">
                Point your camera at a friend&apos;s{' '}
                <strong className="text-[#0E1F3D]">SchoolStage QR code</strong> or verified school
                QR poster to connect immediately.
              </p>

              {/* Live Camera Viewport */}
              <div className="relative rounded-2xl overflow-hidden bg-[#081326] border-2 border-[#D4AF37]/70 aspect-square max-h-[290px] w-full mx-auto flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
                {cameraActive && (
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="w-48 h-48 rounded-2xl border-2 border-[#D4AF37] shadow-[0_0_0_9999px_rgba(8,19,38,0.42)]" />
                  </div>
                )}
                {!cameraActive && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white p-4 text-center">
                    <Camera className="w-8 h-8 text-[#D4AF37] animate-pulse" />
                    <p className="text-xs font-semibold">Starting phone camera…</p>
                  </div>
                )}
                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white p-5 text-center bg-[#081326]/95">
                    <Camera className="w-8 h-8 text-[#D4AF37]" />
                    <p className="text-xs text-slate-200 leading-relaxed">{cameraError}</p>
                  </div>
                )}
              </div>

              {/* Upload QR Photo + Manual Paste Fallback */}
              <input
                ref={photoScanInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleScanImageFile(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => photoScanInputRef.current?.click()}
                className="w-full min-h-[46px] rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] text-xs font-bold flex items-center justify-center gap-2"
              >
                <ImageIcon className="w-4 h-4 text-[#D4AF37]" />
                <span>Scan QR from Saved Photo / Screenshot</span>
              </button>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!manualInput.trim()) return;
                  handleDecodedValue(manualInput.trim());
                }}
                className="flex items-center gap-2 pt-1 border-t border-slate-200"
              >
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Or paste invite code / schoolstages.org link..."
                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold shrink-0"
                >
                  Open
                </button>
              </form>

              {lastScanned && (
                <p className="text-[11px] font-mono-tabular text-emerald-700 text-center truncate">
                  Detected: {lastScanned}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
