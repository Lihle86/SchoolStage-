import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  KeyRound,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { CommunityStats } from '../types';
import {
  getRememberedFirstName,
  RememberedDeviceSession,
  saveRememberedDevice,
  verifyAppLockPasswordLocal,
} from '../utils/deviceSession';
import {
  BIOMETRIC_CHROME_MESSAGE,
  fetchPreloadedAllowCredentials,
  formatWebAuthnError,
  isPlatformFingerprintAvailable,
  isWebAuthnFeatureAllowed,
  loginWithHardwareFingerprint,
  triggerFailureVibration,
  triggerSuccessVibration,
  verifyLocalHardwareFingerprint,
} from '../utils/webauthn';
import { OrgAuthSessionPayload, PublicAuthSessionPayload } from './OrgAuthLayout';

interface SmartUnlockScreenProps {
  deviceSession: RememberedDeviceSession;
  languageLabel: string;
  onOpenLanguagePicker: () => void;
  onAuthenticated: (payload: OrgAuthSessionPayload) => void;
  onPublicAuthenticated: (payload: PublicAuthSessionPayload) => void;
  onOfflineLocalUnlock?: () => boolean;
  onSwitchAccount: () => void;
  onDeviceStale: () => void;
  onDeviceSynced: (updated: RememberedDeviceSession) => void;
  onToast: (msg: string) => void;
}

export const SmartUnlockScreen: React.FC<SmartUnlockScreenProps> = ({
  deviceSession,
  languageLabel,
  onOpenLanguagePicker,
  onAuthenticated,
  onPublicAuthenticated,
  onOfflineLocalUnlock,
  onSwitchAccount,
  onDeviceStale,
  onDeviceSynced,
  onToast,
}) => {
  const [registeredFingerprintId, setRegisteredFingerprintId] = useState<string>(
    deviceSession.registeredFingerprintId || deviceSession.fingerprintRawId || ''
  );
  const [hasFingerprint, setHasFingerprint] = useState(
    Boolean(
      deviceSession.hasFingerprint &&
        (deviceSession.registeredFingerprintId || deviceSession.fingerprintRawId)
    )
  );
  const [biometricAllowedHere, setBiometricAllowedHere] = useState(() =>
    isWebAuthnFeatureAllowed()
  );
  const canUseFingerprintUnlock =
    hasFingerprint && Boolean(registeredFingerprintId) && biometricAllowedHere;
  const [unlockMethod, setUnlockMethod] = useState<'fingerprint' | 'password'>(
    deviceSession.hasFingerprint &&
      Boolean(deviceSession.registeredFingerprintId || deviceSession.fingerprintRawId) &&
      isWebAuthnFeatureAllowed()
      ? 'fingerprint'
      : 'password'
  );
  const [secretInput, setSecretInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const autoTriggeredFingerprintRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    isPlatformFingerprintAvailable()
      .then((available) => {
        if (cancelled) return;
        setBiometricAllowedHere(available);
        if (!available) {
          setUnlockMethod('password');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBiometricAllowedHere(false);
          setUnlockMethod('password');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync device status with backend and resolve the single active registeredFingerprintId
  useEffect(() => {
    let cancelled = false;

    fetch(`/api/auth/device-status?userId=${encodeURIComponent(deviceSession.userId)}`, {
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            exists?: boolean;
            accountKind?: 'public' | 'org';
            hasFingerprint?: boolean;
            fingerprintRawId?: string;
            registeredFingerprintId?: string;
            pinEnabled?: boolean;
            hasAppLockPassword?: boolean;
          } | null
        ) => {
          if (cancelled || !data) return;
          if (data.exists === false) {
            // Keep the remembered Name, Surname & +27 phone profile on this device so the
            // member only needs their password or fingerprint to unlock back into Chats.
            return;
          }
          const singleCredentialId =
            data.hasFingerprint === false
              ? undefined
              : data.registeredFingerprintId ||
                data.fingerprintRawId ||
                deviceSession.registeredFingerprintId ||
                deviceSession.fingerprintRawId;
          const synced: RememberedDeviceSession = {
            ...deviceSession,
            userId: deviceSession.userId,
            userName: deviceSession.userName,
            firstName: deviceSession.firstName,
            surname: deviceSession.surname,
            phone: deviceSession.phone,
            hasFingerprint: Boolean(singleCredentialId && (data.hasFingerprint ?? deviceSession.hasFingerprint)),
            pinEnabled: data.pinEnabled ?? true,
            hasAppLockPassword: Boolean(
              data.hasAppLockPassword ||
                deviceSession.hasAppLockPassword ||
                deviceSession.appLockLocalHash
            ),
            accountKind: data.accountKind || deviceSession.accountKind,
            registeredFingerprintId: singleCredentialId,
            fingerprintRawId: singleCredentialId,
          };
          saveRememberedDevice(synced);
          onDeviceSynced(synced);
          setHasFingerprint(synced.hasFingerprint);
          setRegisteredFingerprintId(singleCredentialId || '');
          if (!singleCredentialId) {
            setUnlockMethod('password');
          }
        }
      )
      .catch(() => {});

    fetchPreloadedAllowCredentials(undefined, deviceSession.userId)
      .then((ids) => {
        if (!cancelled && ids.length > 0) {
          const singleId = ids[0];
          setRegisteredFingerprintId((prev) => prev || singleId);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [deviceSession.userId]);

  const handleFingerprintUnlock = useCallback(
    async (overrideCredentialId?: string, isAutoTrigger = false) => {
      setErrorMsg(null);
      if (!isWebAuthnFeatureAllowed()) {
        setUnlockMethod('password');
        if (!isAutoTrigger) {
          setErrorMsg(`${BIOMETRIC_CHROME_MESSAGE}. Enter your App Lock password below.`);
        }
        return;
      }

      const targetCredentialId = (
        overrideCredentialId ||
        registeredFingerprintId ||
        deviceSession.registeredFingerprintId ||
        deviceSession.fingerprintRawId ||
        ''
      ).trim();

      if (!targetCredentialId) {
        setUnlockMethod('password');
        if (!isAutoTrigger) {
          setErrorMsg(
            'No registered fingerprint credential found on this device. Unlock with your password below.'
          );
        }
        return;
      }

      setUnlocking(true);
      try {
        // Strictly lock navigator.credentials.get allowCredentials to the single registered credential ID
        const result = await loginWithHardwareFingerprint(targetCredentialId);
        if (result.ok) {
          if (result.accountKind === 'org') {
            onToast(`Welcome back, ${result.payload.user.fullName}`);
            onAuthenticated(result.payload);
          } else {
            onToast(`Welcome back, ${result.payload.user.name}`);
            onPublicAuthenticated(result.payload);
          }
          return;
        }

        // If server verification failed while offline/cached, fall back to local hardware WebAuthn verification
        if (
          onOfflineLocalUnlock &&
          result.error !== BIOMETRIC_CHROME_MESSAGE &&
          !/cancel|abort/i.test(result.error)
        ) {
          const localRes = await verifyLocalHardwareFingerprint(targetCredentialId);
          if (localRes.ok && onOfflineLocalUnlock()) {
            onToast(`Welcome back, ${deviceSession.userName}`);
            return;
          }
        }

        if (!isAutoTrigger) {
          setErrorMsg(result.error);
        }
        if (result.error === BIOMETRIC_CHROME_MESSAGE) {
          setUnlockMethod('password');
        }
      } catch (err) {
        if (!isAutoTrigger) {
          setErrorMsg(formatWebAuthnError(err));
        }
        setUnlockMethod('password');
      } finally {
        setUnlocking(false);
      }
    },
    [
      deviceSession.fingerprintRawId,
      deviceSession.registeredFingerprintId,
      deviceSession.userName,
      onAuthenticated,
      onOfflineLocalUnlock,
      onPublicAuthenticated,
      onToast,
      registeredFingerprintId,
    ]
  );

  // Automatically trigger the phone's native Fingerprint Scanner when App Lock opens on a supported device
  useEffect(() => {
    if (
      canUseFingerprintUnlock &&
      unlockMethod === 'fingerprint' &&
      !autoTriggeredFingerprintRef.current
    ) {
      autoTriggeredFingerprintRef.current = true;
      const timer = window.setTimeout(() => {
        void handleFingerprintUnlock(undefined, true);
      }, 250);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [canUseFingerprintUnlock, unlockMethod, handleFingerprintUnlock]);

  const handlePasswordUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = secretInput.trim();
    if (!trimmed) {
      setErrorMsg('Please enter your App Lock password.');
      return;
    }
    setErrorMsg(null);
    setUnlocking(true);

    try {
      const res = await fetch('/api/auth/device-unlock', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: deviceSession.userId,
          secret: trimmed,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        accountKind?: 'public' | 'org';
        token?: string;
        user?: PublicAuthSessionPayload['user'] | OrgAuthSessionPayload['user'];
        stats?: CommunityStats;
        error?: string;
        notFound?: boolean;
      };

      if (res.ok && data.token && data.user) {
        triggerSuccessVibration();
        if (data.accountKind === 'org') {
          const orgPayload: OrgAuthSessionPayload = {
            token: data.token,
            user: data.user as OrgAuthSessionPayload['user'],
            stats: data.stats,
          };
          onToast(`Welcome back, ${orgPayload.user.fullName}`);
          onAuthenticated(orgPayload);
        } else {
          const pubPayload: PublicAuthSessionPayload = {
            token: data.token,
            user: data.user as PublicAuthSessionPayload['user'],
            stats: data.stats,
          };
          onToast(`Welcome back, ${pubPayload.user.name}`);
          onPublicAuthenticated(pubPayload);
        }
        return;
      }

      // If the account isn't on the backend (e.g. offline or server restart), verify against saved PBKDF2 local lock hash
      if (
        (res.status === 404 || data.notFound) &&
        deviceSession.appLockLocalSalt &&
        deviceSession.appLockLocalHash &&
        onOfflineLocalUnlock
      ) {
        const localOk = await verifyAppLockPasswordLocal(
          trimmed,
          deviceSession.appLockLocalSalt,
          deviceSession.appLockLocalHash
        );
        if (localOk && onOfflineLocalUnlock()) {
          triggerSuccessVibration();
          onToast(`Welcome Back, ${getRememberedFirstName(deviceSession)}`);
          return;
        }
      }

      triggerFailureVibration();
      setErrorMsg(data.error || 'Incorrect App Lock password. Please try again.');
      if (data.notFound && !deviceSession.appLockLocalHash && !canUseFingerprintUnlock) {
        onDeviceStale();
      }
    } catch {
      // Offline fallback: verify locally against PBKDF2-SHA256 hash stored on this device
      if (
        deviceSession.appLockLocalSalt &&
        deviceSession.appLockLocalHash &&
        onOfflineLocalUnlock
      ) {
        const localOk = await verifyAppLockPasswordLocal(
          trimmed,
          deviceSession.appLockLocalSalt,
          deviceSession.appLockLocalHash
        );
        if (localOk && onOfflineLocalUnlock()) {
          triggerSuccessVibration();
          onToast(`Welcome back, ${deviceSession.userName}`);
          return;
        }
        triggerFailureVibration();
        setErrorMsg('Incorrect App Lock password. Please try again.');
      } else {
        triggerFailureVibration();
        setErrorMsg('Offline or network error unlocking SchoolStage. Please try again.');
      }
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0E1F3D] flex flex-col">
      {/* Compact Sticky Brand Header */}
      <header className="sticky top-0 z-30 h-[56px] bg-[#0E1F3D] text-white border-b border-[#D4AF37]/40 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/icons/playstore-icon-512.png"
            alt="SchoolStage badge"
            className="w-9 h-9 rounded-xl object-cover border border-[#D4AF37] shrink-0"
          />
          <span className="font-display font-bold text-lg text-white whitespace-nowrap shrink-0">
            SchoolStage
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenLanguagePicker}
          className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center gap-1.5 text-xs font-bold text-white whitespace-nowrap shrink-0"
          aria-label="Choose language"
        >
          <Globe className="w-4 h-4 text-[#D4AF37]" />
          <span className="max-w-[96px] truncate">{languageLabel}</span>
        </button>
      </header>

      {/* Centered Mobile-First Dual Unlock Screen (Fingerprint OR Flexible Password) */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <section
          aria-label="App Lock"
          className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden"
        >
          <div className="bg-[#0E1F3D] text-white px-6 py-6 text-center space-y-2.5">
            <div className="w-14 h-14 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37] mx-auto flex items-center justify-center">
              <ShieldCheck className="w-7 h-7 text-[#D4AF37]" />
            </div>
            <h1 className="font-display text-2xl font-bold text-white leading-snug">
              Welcome Back, {getRememberedFirstName(deviceSession)}
            </h1>
            <div className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-xs text-[#D4AF37] font-semibold">
              <span>{deviceSession.userName}</span>
              {deviceSession.phone ? (
                <>
                  <span aria-hidden="true" className="text-white/40">·</span>
                  <span className="font-mono-tabular text-white/90">{deviceSession.phone}</span>
                </>
              ) : deviceSession.organizationName ? (
                <>
                  <span aria-hidden="true" className="text-white/40">·</span>
                  <span className="text-white/90">{deviceSession.organizationName}</span>
                </>
              ) : null}
            </div>
            <p className="text-xs text-slate-200">
              {canUseFingerprintUnlock && unlockMethod === 'fingerprint'
                ? 'Scan your registered fingerprint or unlock with your password'
                : 'Enter your saved App Lock password (numbers, letters, or mixed) to open Chats'}
            </p>
          </div>

          <div className="p-6 space-y-5">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-rose-950"
              >
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span className="font-semibold break-words">{errorMsg}</span>
              </div>
            )}

            {canUseFingerprintUnlock && unlockMethod === 'fingerprint' ? (
              <div className="space-y-3.5 text-center">
                <button
                  type="button"
                  disabled={unlocking}
                  onClick={() => void handleFingerprintUnlock()}
                  className="w-full py-5 px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-70 text-white flex flex-col items-center justify-center gap-3 transition-colors shadow-sm"
                >
                  <span className="w-16 h-16 rounded-full bg-[#D4AF37] text-[#0E1F3D] flex items-center justify-center shadow">
                    <Fingerprint className="w-8 h-8" />
                  </span>
                  <span className="text-sm font-bold text-white">
                    {unlocking ? 'Touch Fingerprint Sensor…' : 'Unlock with Fingerprint'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setUnlockMethod('password');
                  }}
                  className="w-full min-h-[48px] px-4 rounded-2xl border border-slate-300 bg-[#F8FAFC] hover:bg-slate-100 text-xs sm:text-sm font-bold text-[#0E1F3D] flex items-center justify-center gap-2 transition-colors"
                >
                  <KeyRound className="w-4 h-4 text-[#0E1F3D]" />
                  <span>Unlock with Password</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handlePasswordUnlock} className="space-y-4">
                <div>
                  <label
                    htmlFor="smart-unlock-secret"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                  >
                    App Lock Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="smart-unlock-secret"
                      type={showSecret ? 'text' : 'password'}
                      autoComplete="current-password"
                      autoFocus
                      required
                      value={secretInput}
                      onChange={(e) => setSecretInput(e.target.value)}
                      placeholder="Enter numbers, letters, or mixed password"
                      className="w-full min-h-[48px] pl-10 pr-12 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-base font-medium text-[#0E1F3D]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((v) => !v)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-[#0E1F3D]"
                      aria-label={showSecret ? 'Hide password' : 'Show password'}
                    >
                      {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={unlocking}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{unlocking ? 'Unlocking…' : 'Unlock & Open Chats'}</span>
                  <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                </button>

                {canUseFingerprintUnlock && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setUnlockMethod('fingerprint');
                      void handleFingerprintUnlock();
                    }}
                    className="w-full min-h-[48px] px-4 rounded-2xl border border-[#D4AF37] bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-xs sm:text-sm font-bold text-[#0E1F3D] flex items-center justify-center gap-2 transition-colors"
                  >
                    <Fingerprint className="w-4 h-4 text-[#0E1F3D]" />
                    <span>Unlock with Fingerprint</span>
                  </button>
                )}
              </form>
            )}

            <div className="pt-3 border-t border-slate-200 flex justify-center">
              <button
                type="button"
                onClick={onSwitchAccount}
                className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-slate-500 hover:text-[#0E1F3D] inline-flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out / Switch Account</span>
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
