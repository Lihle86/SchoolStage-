import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ShieldCheck,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { UiStrings } from '../i18n/translations';
import { CallSessionState, CallType } from '../types';
import { UserAvatar } from './MediaArtwork';

interface CallOverlayProps {
  session: CallSessionState | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isSpeakerOn: boolean;
  isCameraOff: boolean;
  cameraFacingMode?: 'user' | 'environment';
  mediaNotice: string | null;
  t: UiStrings;
  onAcceptCall: (asType: CallType) => void;
  onDeclineCall: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
  onToggleCamera: () => void;
  onSwitchCamera?: () => void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  session,
  localStream,
  remoteStream,
  isMuted,
  isSpeakerOn,
  isCameraOff,
  cameraFacingMode = 'user',
  mediaNotice,
  t,
  onAcceptCall,
  onDeclineCall,
  onHangup,
  onToggleMute,
  onToggleSpeaker,
  onToggleCamera,
  onSwitchCamera,
}) => {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [expandedIncoming, setExpandedIncoming] = useState(true);

  useEffect(() => {
    if (session?.direction === 'incoming' && session?.status === 'ringing') {
      setExpandedIncoming(true);
    } else {
      setExpandedIncoming(false);
    }
  }, [session?.callId, session?.direction, session?.status]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream || null;
      if (localStream) {
        localVideoRef.current.play().catch(() => {});
      }
    }
  }, [localStream, session?.callType, isCameraOff, cameraFacingMode]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream || null;
      remoteVideoRef.current.muted = false;
      remoteVideoRef.current.volume = isSpeakerOn ? 1.0 : 0.4;
      if (remoteStream) {
        remoteVideoRef.current.play().catch(() => {});
      }
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream || null;
      remoteAudioRef.current.muted = false;
      remoteAudioRef.current.volume = isSpeakerOn ? 1.0 : 0.4;
      if (remoteStream) {
        remoteAudioRef.current.play().catch(() => {});
      }
    }
  }, [remoteStream, isSpeakerOn]);

  useEffect(() => {
    if (!session) {
      setElapsedSec(0);
      return;
    }
    if (session.status !== 'connected' && session.status !== 'local-preview') {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session?.callId, session?.status]);

  if (!session) return null;

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  const hasRemoteVideo = Boolean(
    remoteStream && remoteStream.getVideoTracks().some((tr) => tr.enabled)
  );
  const hasLocalVideo = Boolean(
    !isCameraOff && localStream && localStream.getVideoTracks().some((tr) => tr.enabled)
  );

  // Incoming Call: WhatsApp/Facebook-style Top-of-Screen Heads-Up Banner (with full-screen expand option)
  if (session.direction === 'incoming' && session.status === 'ringing') {
    if (!expandedIncoming) {
      return (
        <div
          className="fixed top-2 left-2 right-2 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-[60] pointer-events-auto"
          role="dialog"
          aria-live="assertive"
          aria-label={t.incomingCall}
        >
          <div className="rounded-3xl bg-[#0E1F3D] text-white border-2 border-[#D4AF37] shadow-[0_14px_40px_rgba(8,19,38,0.45)] p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setExpandedIncoming(true)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left"
              >
                <div className="p-0.5 rounded-full border-2 border-[#D4AF37] shrink-0">
                  <UserAvatar avatarKey={session.peerAvatarKey} name={session.peerName} size="md" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#D4AF37] flex items-center gap-1 truncate">
                    {session.callType === 'video' ? (
                      <Video className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">
                      Incoming {session.callType === 'video' ? 'Video Call' : 'Voice Call'} · SchoolStage
                    </span>
                  </p>
                  <h3 className="font-display font-bold text-base sm:text-lg text-white truncate">
                    {session.peerName}
                  </h3>
                  <p className="text-[11px] text-slate-300 truncate">
                    Ringing now · Tap to expand
                  </p>
                </div>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onDeclineCall}
                className="min-h-[48px] px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md whitespace-nowrap"
              >
                <PhoneOff className="w-4 h-4 shrink-0" />
                <span>Decline</span>
              </button>

              <button
                type="button"
                onClick={() => onAcceptCall(session.callType)}
                className="min-h-[48px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md whitespace-nowrap"
              >
                {session.callType === 'video' ? (
                  <Video className="w-4 h-4 shrink-0" />
                ) : (
                  <Phone className="w-4 h-4 shrink-0" />
                )}
                <span>Answer</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        className="fixed inset-0 z-[70] bg-gradient-to-b from-[#0E1F3D] via-[#0B1933] to-[#081326] text-white flex flex-col items-center justify-between p-5 sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-label={t.incomingCall}
      >
        <div className="w-full max-w-md flex items-center justify-between pt-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D4AF37]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Incoming {session.callType === 'video' ? 'Video' : 'Voice'} Call · SchoolStage
            </span>
          </span>
          <button
            type="button"
            onClick={() => setExpandedIncoming(false)}
            className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-200 whitespace-nowrap"
          >
            Minimize
          </button>
        </div>

        <div className="flex flex-col items-center text-center gap-5 my-auto max-w-sm">
          <div className="relative">
            <div className="absolute -inset-4 rounded-full border-2 border-[#D4AF37]/35 animate-ping" />
            <div className="relative p-1.5 rounded-full border-2 border-[#D4AF37] bg-[#0E1F3D] shadow-[0_0_40px_rgba(212,175,55,0.3)]">
              <UserAvatar avatarKey={session.peerAvatarKey} name={session.peerName} size="xl" />
            </div>
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display font-bold text-3xl text-white">{session.peerName}</h2>
            <p className="text-sm text-[#D4AF37] font-bold">
              {session.callType === 'video' ? t.videoCall : t.voiceCall}
            </p>
            <p className="text-xs text-slate-300">
              Ringing on SchoolStage · Encrypted WebRTC Call
            </p>
          </div>
        </div>

        <div className="w-full max-w-md pb-4 space-y-2.5">
          <div className="grid grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={onDeclineCall}
              className="flex flex-col items-center gap-1.5 min-h-[76px] rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white justify-center p-3 font-bold text-sm shadow-lg transition-all"
            >
              <PhoneOff className="w-6 h-6" />
              <span>Decline</span>
            </button>

            <button
              type="button"
              onClick={() => onAcceptCall(session.callType)}
              className="flex flex-col items-center gap-1.5 min-h-[76px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white justify-center p-3 font-bold text-sm border-2 border-[#D4AF37] shadow-lg transition-all"
            >
              {session.callType === 'video' ? (
                <Video className="w-6 h-6" />
              ) : (
                <Phone className="w-6 h-6" />
              )}
              <span>Answer</span>
            </button>
          </div>

          {session.callType === 'video' && (
            <button
              type="button"
              onClick={() => onAcceptCall('audio')}
              className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Phone className="w-4 h-4 text-emerald-400" />
              <span>Answer with Voice Only</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#081326] text-white flex flex-col justify-between"
      role="dialog"
      aria-modal="true"
      aria-label={session.callType === 'video' ? t.videoCall : t.voiceCall}
    >
      {/* Hidden audio output element for remote voice tracks */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Call Bar */}
      <div className="relative z-20 px-4 pt-4 pb-3 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0E1F3D]/90 border border-[#D4AF37]/60 text-[11px] font-bold text-[#D4AF37]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>POPIA Safe Call</span>
          </span>
        </div>

        <div className="text-right">
          <p className="text-xs font-mono-tabular text-slate-200">
            {session.status === 'ringing' && 'Calling...'}
            {session.status === 'connecting' && 'Connecting...'}
            {session.status === 'connected' && `${mins}:${secs}`}
            {session.status === 'local-preview' && `Live Preview · ${mins}:${secs}`}
          </p>
        </div>
      </div>

      {/* Center Stage: Remote Video or Dignified Audio Call Stage */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden px-4">
        {hasRemoteVideo ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="relative z-10 flex flex-col items-center text-center max-w-sm space-y-4">
            <div className="relative">
              <div className="absolute -inset-3 rounded-full border border-[#D4AF37]/30 animate-ping" />
              <div className="relative p-1.5 rounded-full border-2 border-[#D4AF37] bg-[#0E1F3D]">
                <UserAvatar avatarKey={session.peerAvatarKey} name={session.peerName} size="xl" />
              </div>
            </div>
            <div>
              <h2 className="font-display font-bold text-2xl text-white">{session.peerName}</h2>
              <p className="text-sm text-[#D4AF37] font-semibold mt-1">
                {session.callType === 'video' ? t.videoCall : t.voiceCall}
              </p>
              <p className="text-xs text-slate-300 mt-1.5">
                {session.status === 'ringing' && 'Waiting for answer...'}
                {session.status === 'connecting' && 'Establishing encrypted WebRTC media...'}
                {session.status === 'connected' && 'Connected · End-to-end WebRTC audio/video'}
                {session.status === 'local-preview' &&
                  'No second device online — live camera & microphone preview active'}
              </p>
            </div>
          </div>
        )}

        {/* Local Camera Picture-in-Picture (live video feed) */}
        {hasLocalVideo && (
          <div className="absolute bottom-4 right-4 z-20 w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden border-2 border-[#D4AF37] bg-[#0E1F3D] shadow-2xl">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-cover ${cameraFacingMode === 'user' ? 'scale-x-[-1]' : ''}`}
            />
            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/60 text-[10px] font-bold text-white">
              You
            </span>
          </div>
        )}
      </div>

      {/* Notice banner if mic/camera fallback triggered */}
      {mediaNotice && (
        <div className="relative z-20 mx-auto mb-2 px-4 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-100 text-xs text-center max-w-md">
          {mediaNotice}
        </div>
      )}

      {/* Bottom Controls: Mute, Speaker, Camera, Switch Camera, End Call */}
      <div className="relative z-20 px-3 sm:px-6 pb-8 pt-4 bg-gradient-to-t from-black/85 to-transparent">
        <div className="max-w-md mx-auto flex items-center justify-center gap-3 sm:gap-4 flex-wrap">
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center transition-colors border ${
                isMuted
                  ? 'bg-white text-[#0E1F3D] border-white'
                  : 'bg-white/15 text-white border-white/25 hover:bg-white/25'
              }`}
              aria-label={isMuted ? t.unmuteMic : t.muteMic}
              title={isMuted ? t.unmuteMic : t.muteMic}
            >
              {isMuted ? <MicOff className="w-5 h-5 sm:w-6 sm:h-6" /> : <Mic className="w-5 h-5 sm:w-6 sm:h-6" />}
            </button>
            <span className="text-[10px] font-semibold text-slate-200">
              {isMuted ? 'Unmute' : 'Mute'}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleSpeaker}
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center transition-colors border ${
                isSpeakerOn
                  ? 'bg-[#D4AF37] text-[#0E1F3D] border-[#D4AF37]'
                  : 'bg-white/15 text-white border-white/25 hover:bg-white/25'
              }`}
              aria-label={isSpeakerOn ? 'Turn speaker off' : 'Turn speaker on'}
              title={isSpeakerOn ? 'Speaker On' : 'Earpiece / Low Volume'}
            >
              {isSpeakerOn ? (
                <Volume2 className="w-5 h-5 sm:w-6 sm:h-6" />
              ) : (
                <VolumeX className="w-5 h-5 sm:w-6 sm:h-6" />
              )}
            </button>
            <span className="text-[10px] font-semibold text-slate-200">
              {isSpeakerOn ? 'Speaker On' : 'Speaker'}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCamera}
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center transition-colors border ${
                isCameraOff
                  ? 'bg-white/15 text-white border-white/25 hover:bg-white/25'
                  : 'bg-[#D4AF37] text-[#0E1F3D] border-[#D4AF37]'
              }`}
              aria-label={isCameraOff ? t.cameraOn : t.cameraOff}
              title={isCameraOff ? t.cameraOn : t.cameraOff}
            >
              {isCameraOff ? (
                <VideoOff className="w-5 h-5 sm:w-6 sm:h-6" />
              ) : (
                <Video className="w-5 h-5 sm:w-6 sm:h-6" />
              )}
            </button>
            <span className="text-[10px] font-semibold text-slate-200">
              {isCameraOff ? 'Cam Off' : 'Camera'}
            </span>
          </div>

          {!isCameraOff && onSwitchCamera && (
            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={onSwitchCamera}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center justify-center transition-colors"
                aria-label="Switch front and back camera"
                title="Switch Camera"
              >
                <SwitchCamera className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
              <span className="text-[10px] font-semibold text-slate-200">
                Flip
              </span>
            </div>
          )}

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={onHangup}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-xl border-2 border-rose-400/50"
              aria-label={t.endCall}
              title={t.endCall}
            >
              <PhoneOff className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>
            <span className="text-[10px] font-semibold text-rose-200">End</span>
          </div>
        </div>
      </div>
    </div>
  );
};
