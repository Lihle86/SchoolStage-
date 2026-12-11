import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  AtSign,
  Building2,
  Eye,
  EyeOff,
  Fingerprint,
  GraduationCap,
  KeyRound,
  Link2,
  LockKeyhole,
  Mail,
  MessageSquareHeart,
  Plus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { checkCloudPhoneAvailability } from '../services/firebaseCloud';
import type { EducationEntry, EducationLevel } from '../types';
import {
  DUPLICATE_PHONE_SIGNUP_ERROR,
  splitE164ToStrictParts,
  validateStrictPhoneParts,
} from '../utils/phone';
import {
  BIOMETRIC_CHROME_MESSAGE,
  fetchPreloadedAllowCredentials,
  formatWebAuthnError,
  isPlatformFingerprintAvailable,
  isWebAuthnFeatureAllowed,
  loginWithHardwareFingerprint,
} from '../utils/webauthn';
import { OrgAuthSessionPayload, PublicAuthSessionPayload } from './OrgAuthLayout';
import { FivePillarsSection, MissionHeroCard } from './MissionPillarsShowcase';
import { StrictPhoneInput } from './StrictPhoneInput';

interface LoginOrgPageProps {
  initialEmail?: string | null;
  magicEmail?: string | null;
  magicToken?: string | null;
  redirectedFromProtected?: boolean;
  savedRawIds?: string[];
  cloudConnected?: boolean;
  cloudUserEmail?: string | null;
  onConnectCloudSync?: () => Promise<void> | void;
  onNavigate: (path: string) => void;
  onAuthenticated: (payload: OrgAuthSessionPayload, targetTab?: 'chats' | 'pages') => void;
  onPublicAuthenticated: (payload: PublicAuthSessionPayload) => void;
  onToast: (msg: string) => void;
}

const EDUCATION_LEVELS: EducationLevel[] = [
  'Primary School',
  'High School',
  'College',
  'University / Graduates',
];

export const LoginOrgPage: React.FC<LoginOrgPageProps> = ({
  initialEmail,
  magicEmail,
  magicToken,
  redirectedFromProtected,
  savedRawIds,
  onNavigate,
  onAuthenticated,
  onPublicAuthenticated,
  onToast,
}) => {
  // Top track: Public Member (Social Chat & Status) vs Verified Organization (Official Pages)
  const [accountTrack, setAccountTrack] = useState<'public' | 'org'>(
    initialEmail || magicEmail ? 'org' : 'public'
  );

  // Public Member state
  const [publicMode, setPublicMode] = useState<'signin' | 'signup'>('signin');
  const [pubFirstName, setPubFirstName] = useState('');
  const [pubSurname, setPubSurname] = useState('');
  const [pubUsername, setPubUsername] = useState('');
  const [pubCountryCode, setPubCountryCode] = useState('+27');
  const [pubPhoneDigits, setPubPhoneDigits] = useState('');
  const [pubPhoneError, setPubPhoneError] = useState<string | null>(null);
  const [pubEducationLevel, setPubEducationLevel] = useState<EducationLevel>('High School');
  const [pubSchoolName, setPubSchoolName] = useState('');
  const [pubGraduationYear, setPubGraduationYear] = useState('');
  const [pubEducationHistory, setPubEducationHistory] = useState<EducationEntry[]>([]);
  const [pubEmail, setPubEmail] = useState('');
  const [pubPin, setPubPin] = useState('');
  const [showPublicPassword, setShowPublicPassword] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [preloadedRawIds, setPreloadedRawIds] = useState<string[]>([]);

  // Verified Organization state
  const [mode, setMode] = useState<'password' | 'magic'>('password');
  const [email, setEmail] = useState(initialEmail || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [magicSent, setMagicSent] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [previewMagicToken, setPreviewMagicToken] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicatePhoneConflict, setDuplicatePhoneConflict] = useState<{
    normalizedPhone: string;
    countryCode: string;
    localDigits: string;
  } | null>(null);
  const pubPinInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    isPlatformFingerprintAvailable()
      .then(setBiometricSupported)
      .catch(() => setBiometricSupported(false));
  }, []);

  useEffect(() => {
    if (!isWebAuthnFeatureAllowed()) {
      setPreloadedRawIds([]);
      return;
    }
    let cancelled = false;
    const phoneCheck = validateStrictPhoneParts(pubCountryCode, pubPhoneDigits);
    const normalized = phoneCheck.valid && phoneCheck.e164 ? phoneCheck.e164 : undefined;
    fetchPreloadedAllowCredentials(normalized)
      .then((ids) => {
        if (!cancelled) {
          setPreloadedRawIds(ids);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreloadedRawIds([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pubCountryCode, pubPhoneDigits]);

  useEffect(() => {
    if (initialEmail) {
      setAccountTrack('org');
      setEmail(initialEmail);
    }
  }, [initialEmail]);

  useEffect(() => {
    if (!magicEmail || !magicToken) return;
    let cancelled = false;
    setAccountTrack('org');
    setMode('magic');
    setEmail(magicEmail);
    setSubmitting(true);
    setErrorMsg(null);

    fetch('/api/org-auth/login/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: magicEmail, magicToken }),
    })
      .then(async (res) => {
        const data = (await res.json()) as OrgAuthSessionPayload & { error?: string };
        if (cancelled) return;
        if (!res.ok || !data.token || !data.user) {
          setErrorMsg(data.error || 'Magic link expired or invalid.');
          return;
        }
        onToast(`Signed in via Magic Link (${data.user.organizationName})`);
        onAuthenticated(data);
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Network error verifying magic link.');
      })
      .finally(() => {
        if (!cancelled) setSubmitting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [magicEmail, magicToken]);

  const handleGoToLoginWithPrefilledPhone = () => {
    if (duplicatePhoneConflict) {
      const parts = splitE164ToStrictParts(duplicatePhoneConflict.normalizedPhone);
      setPubCountryCode(duplicatePhoneConflict.countryCode || parts.countryCode);
      setPubPhoneDigits(duplicatePhoneConflict.localDigits || parts.localDigits);
    }
    setAccountTrack('public');
    setPublicMode('signin');
    setPubPhoneError(null);
    setErrorMsg(null);
    setDuplicatePhoneConflict(null);
    onToast('Phone number pre-filled — enter your PIN or password to log in.');
    window.setTimeout(() => {
      pubPinInputRef.current?.focus();
    }, 60);
  };

  const handlePublicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setDuplicatePhoneConflict(null);
    const phoneCheck = validateStrictPhoneParts(pubCountryCode, pubPhoneDigits);
    if (!phoneCheck.valid || !phoneCheck.e164) {
      setPubPhoneError(phoneCheck.error);
      setErrorMsg(phoneCheck.error || 'Enter a valid phone number.');
      return;
    }
    setPubPhoneError(null);
    const mergedHistory: EducationEntry[] = [...pubEducationHistory];
    const draftSchool = pubSchoolName.trim();
    const draftYear = pubGraduationYear.replace(/\D/g, '').slice(0, 4);
    if (draftSchool) {
      const exists = mergedHistory.some(
        (item) =>
          item.level === pubEducationLevel &&
          item.schoolName.trim().toLowerCase() === draftSchool.toLowerCase() &&
          item.year === draftYear
      );
      if (!exists) {
        mergedHistory.unshift({
          level: pubEducationLevel,
          schoolName: draftSchool,
          year: draftYear,
        });
      }
    }

    if (publicMode === 'signup' && mergedHistory.length === 0) {
      setErrorMsg('Please enter your School / College Name so we can match classmates.');
      return;
    }
    const primaryEdu = mergedHistory[0];
    setSubmitting(true);

    try {
      const normalizedPhone = phoneCheck.e164;

      // Enforce one-account-per-phone-number in Cloud Firestore before creating the account
      if (publicMode === 'signup') {
        const cloudAvailability = await checkCloudPhoneAvailability(normalizedPhone);
        if (cloudAvailability.checked && !cloudAvailability.available) {
          setDuplicatePhoneConflict({
            normalizedPhone,
            countryCode: pubCountryCode,
            localDigits: phoneCheck.cleanDigits,
          });
          setErrorMsg(DUPLICATE_PHONE_SIGNUP_ERROR);
          return;
        }
      }

      const endpoint = publicMode === 'signup' ? '/api/auth/register' : '/api/auth/login';
      const bodyPayload =
        publicMode === 'signup'
          ? {
              firstName: pubFirstName.trim(),
              surname: pubSurname.trim(),
              username: pubUsername.trim() || undefined,
              countryCode: pubCountryCode,
              localDigits: phoneCheck.cleanDigits,
              phone: normalizedPhone,
              schoolName: primaryEdu?.schoolName || undefined,
              educationLevel: primaryEdu?.level || undefined,
              graduationYear: primaryEdu?.year || undefined,
              educationHistory: mergedHistory,
              email: pubEmail.trim() || undefined,
              pin: pubPin.trim(),
              password: pubPin.trim(),
            }
          : {
              countryCode: pubCountryCode,
              localDigits: phoneCheck.cleanDigits,
              phone: normalizedPhone,
              pin: pubPin.trim(),
              password: pubPin.trim(),
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await res.json()) as PublicAuthSessionPayload & {
        error?: string;
        alreadyRegistered?: boolean;
        normalizedPhone?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        if (publicMode === 'signup' && (res.status === 409 || data.alreadyRegistered)) {
          const conflictPhone = data.normalizedPhone || normalizedPhone;
          const parts = splitE164ToStrictParts(conflictPhone);
          setDuplicatePhoneConflict({
            normalizedPhone: conflictPhone,
            countryCode: pubCountryCode || parts.countryCode,
            localDigits: phoneCheck.cleanDigits || parts.localDigits,
          });
          setErrorMsg(data.error || DUPLICATE_PHONE_SIGNUP_ERROR);
          return;
        }
        setErrorMsg(
          data.error || 'Could not complete sign in. Check your phone number and password/PIN.'
        );
        return;
      }
      onToast(
        publicMode === 'signup'
          ? `Welcome ${data.user.name}! Account ready for Chats & Status.`
          : `Welcome back, ${data.user.name}!`
      );
      onPublicAuthenticated(data);
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemoLogin = async (role: 'public' | 'school_admin') => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        accountKind?: 'public' | 'org';
        token?: string;
        user?: PublicAuthSessionPayload['user'] | OrgAuthSessionPayload['user'];
        stats?: PublicAuthSessionPayload['stats'];
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Could not start demo session. Please try again.');
        return;
      }
      if (data.accountKind === 'org') {
        const orgPayload: OrgAuthSessionPayload = {
          token: data.token,
          user: data.user as OrgAuthSessionPayload['user'],
          stats: data.stats,
        };
        onToast(`Entered as Verified School Admin (${orgPayload.user.organizationName})`);
        onAuthenticated(orgPayload, 'chats');
      } else {
        const pubPayload: PublicAuthSessionPayload = {
          token: data.token,
          user: data.user as PublicAuthSessionPayload['user'],
          stats: data.stats,
        };
        onToast(`Entered as Member (${pubPayload.user.name})`);
        onPublicAuthenticated(pubPayload);
      }
    } catch {
      setErrorMsg('Network error starting preview session. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlockWithFingerprint = async () => {
    setErrorMsg(null);
    if (!isWebAuthnFeatureAllowed()) {
      setErrorMsg(`${BIOMETRIC_CHROME_MESSAGE}. Sign in with your 4-digit PIN or Quick Demo below.`);
      return;
    }
    setSubmitting(true);
    try {
      const mergedRawIds = Array.from(
        new Set([...(preloadedRawIds || []), ...(savedRawIds || [])].filter(Boolean))
      );
      const result = await loginWithHardwareFingerprint(mergedRawIds);
      if (!result.ok) {
        setErrorMsg(result.error);
        return;
      }
      if (result.accountKind === 'org') {
        onToast(
          `Hardware fingerprint verified — signed in as ${result.payload.user.fullName}`
        );
        onAuthenticated(result.payload);
      } else {
        onToast(
          `Hardware fingerprint verified — signed in as ${result.payload.user.name}`
        );
        onPublicAuthenticated(result.payload);
      }
    } catch (err) {
      setErrorMsg(formatWebAuthnError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/org-auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      const data = (await res.json()) as OrgAuthSessionPayload & { error?: string };
      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Invalid official email or password.');
        return;
      }
      onToast(`Signed in as ${data.user.fullName} (${data.user.organizationName})`);
      onAuthenticated(data);
    } catch {
      setErrorMsg('Network error signing in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestMagicOrOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/org-auth/login/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = (await res.json()) as {
        sent?: boolean;
        maskedEmail?: string;
        previewOtp?: string;
        previewMagicToken?: string;
        error?: string;
      };
      if (!res.ok || !data.sent) {
        setErrorMsg(data.error || 'Unable to send magic link / OTP.');
        return;
      }
      setMagicSent(true);
      setMaskedEmail(data.maskedEmail || email.trim().toLowerCase());
      setPreviewOtp(data.previewOtp || null);
      setPreviewMagicToken(data.previewMagicToken || null);
      onToast(`Sign-in OTP & Magic Link sent to ${data.maskedEmail || email}`);
    } catch {
      setErrorMsg('Network error requesting sign-in link.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMagicOrOtp = async (useMagicToken?: string) => {
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/org-auth/login/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: useMagicToken ? undefined : otpInput.trim(),
          magicToken: useMagicToken || undefined,
        }),
      });
      const data = (await res.json()) as OrgAuthSessionPayload & { error?: string };
      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Invalid or expired sign-in OTP / magic link.');
        return;
      }
      onToast(`Verified sign-in for ${data.user.organizationName}`);
      onAuthenticated(data);
    } catch {
      setErrorMsg('Network error verifying sign-in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Main Dual-Track Sign In Card */}
        <section
          id="schoolstage-auth-portal"
          className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col"
        >
        <div className="bg-[#0E1F3D] text-white p-5 sm:p-6 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
            SchoolStage Access Portal
          </p>
          <h1 className="font-display text-2xl font-bold text-white">
            Sign In or Join SchoolStage
          </h1>
          <p className="text-xs text-slate-200">
            Choose <strong>Member</strong> for open Social Chats, Calls &amp; 24h Status, or{' '}
            <strong>Verified School / Company</strong> to manage Official Pages.
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {redirectedFromProtected && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Please sign in as a Member (for Chats &amp; Status) or Verified School/Company
                account to continue.
              </span>
            </div>
          )}

          {/* Account Track Selector */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F8FAFC] border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setAccountTrack('public');
                setErrorMsg(null);
                setDuplicatePhoneConflict(null);
              }}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                accountTrack === 'public'
                  ? 'bg-[#0E1F3D] text-[#D4AF37]'
                  : 'text-slate-600 hover:text-[#0E1F3D]'
              }`}
            >
              <MessageSquareHeart className="w-4 h-4 shrink-0" />
              <span>Member</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAccountTrack('org');
                setErrorMsg(null);
                setDuplicatePhoneConflict(null);
              }}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                accountTrack === 'org'
                  ? 'bg-[#0E1F3D] text-[#D4AF37]'
                  : 'text-slate-600 hover:text-[#0E1F3D]'
              }`}
            >
              <Building2 className="w-4 h-4 shrink-0" />
              <span>School / Company</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-3 text-xs sm:text-sm text-rose-950"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span className="font-semibold leading-relaxed">{errorMsg}</span>
              </div>
              {duplicatePhoneConflict && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-200/80">
                  <span className="text-[11px] font-mono-tabular font-bold text-rose-800">
                    {duplicatePhoneConflict.normalizedPhone}
                  </span>
                  <button
                    type="button"
                    onClick={handleGoToLoginWithPrefilledPhone}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Go to Login</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#D4AF37]" />
                  </button>
                </div>
              )}
            </div>
          )}

          {accountTrack === 'public' ? (
            <div className="space-y-4">
              {/* Public Sign In vs One-Time Sign Up Tabs */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setPublicMode('signin');
                    setErrorMsg(null);
                    setDuplicatePhoneConflict(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    publicMode === 'signin'
                      ? 'bg-[#0E1F3D] text-white'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Sign In (Existing)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPublicMode('signup');
                    setErrorMsg(null);
                    setDuplicatePhoneConflict(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    publicMode === 'signup'
                      ? 'bg-[#0E1F3D] text-white'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Sign Up (New User)</span>
                </button>
              </div>

              <form onSubmit={handlePublicSubmit} className="space-y-3.5">
                {publicMode === 'signup' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        First Name
                      </label>
                      <input
                        type="text"
                        required
                        value={pubFirstName}
                        onChange={(e) => setPubFirstName(e.target.value)}
                        placeholder="First name"
                        className="w-full min-h-[46px] px-3.5 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Surname
                      </label>
                      <input
                        type="text"
                        required
                        value={pubSurname}
                        onChange={(e) => setPubSurname(e.target.value)}
                        placeholder="Surname"
                        className="w-full min-h-[46px] px-3.5 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm"
                      />
                    </div>
                  </div>
                )}

                <StrictPhoneInput
                  id="public-phone-digits"
                  label="Phone Number"
                  countryCode={pubCountryCode}
                  onCountryCodeChange={(code) => {
                    setPubCountryCode(code);
                    if (duplicatePhoneConflict) {
                      setDuplicatePhoneConflict(null);
                      setErrorMsg(null);
                    }
                  }}
                  localDigits={pubPhoneDigits}
                  onLocalDigitsChange={(digits, liveErr) => {
                    setPubPhoneDigits(digits);
                    setPubPhoneError(liveErr);
                    if (duplicatePhoneConflict) {
                      setDuplicatePhoneConflict(null);
                      setErrorMsg(null);
                    }
                  }}
                  error={pubPhoneError}
                  required
                  ariaLabel="Member Phone Number (9 digits without leading 0)"
                />

                {publicMode === 'signup' && (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D] flex items-center gap-1.5">
                          <GraduationCap className="w-4 h-4 text-[#D4AF37]" />
                          <span>Education &amp; School / Class Year</span>
                        </label>
                        <span className="text-[11px] font-semibold text-slate-500">
                          Add 1 or more
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <select
                          aria-label="Education Level"
                          value={pubEducationLevel}
                          onChange={(e) => setPubEducationLevel(e.target.value as EducationLevel)}
                          className="sm:col-span-4 min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs font-bold text-[#0E1F3D]"
                        >
                          {EDUCATION_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </select>

                        <input
                          type="text"
                          value={pubSchoolName}
                          onChange={(e) => setPubSchoolName(e.target.value)}
                          placeholder="School / College Name (e.g. Orlando High)"
                          className="sm:col-span-5 min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                        />

                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={pubGraduationYear}
                          onChange={(e) =>
                            setPubGraduationYear(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          placeholder="Year (e.g. 2015)"
                          aria-label="Graduation or Attendance Year"
                          className="sm:col-span-3 min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-mono-tabular font-bold text-[#0E1F3D]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-500">
                          Add your primary, high school, college, or university to reconnect with ex-classmates.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            const name = pubSchoolName.trim();
                            if (!name) {
                              setErrorMsg('Enter a School / College Name before adding.');
                              return;
                            }
                            const year = pubGraduationYear.replace(/\D/g, '').slice(0, 4);
                            setPubEducationHistory((prev) => [
                              ...prev,
                              { level: pubEducationLevel, schoolName: name, year },
                            ]);
                            setPubSchoolName('');
                            setPubGraduationYear('');
                            setErrorMsg(null);
                          }}
                          className="min-h-[34px] px-3 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Another School</span>
                        </button>
                      </div>

                      {pubEducationHistory.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {pubEducationHistory.map((item, idx) => (
                            <div
                              key={`${item.level}-${item.schoolName}-${idx}`}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-[#D4AF37]/60 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-[#0E1F3D]">{item.schoolName}</span>
                                <span className="text-slate-500 ml-1.5">
                                  · {item.level}
                                  {item.year ? ` (${item.year})` : ''}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setPubEducationHistory((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg shrink-0"
                                aria-label="Remove school entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Username <span className="font-normal text-slate-400">(optional)</span>
                        </label>
                        <div className="relative">
                          <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={pubUsername}
                            onChange={(e) => setPubUsername(e.target.value)}
                            placeholder="Choose a username"
                            className="w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Email <span className="font-normal text-slate-400">(optional)</span>
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="email"
                            value={pubEmail}
                            onChange={(e) => setPubEmail(e.target.value)}
                            placeholder="For friend contact sync"
                            className="w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Password / 4-Digit PIN
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={pubPinInputRef}
                      type={showPublicPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={pubPin}
                      onChange={(e) => setPubPin(e.target.value)}
                      placeholder="Enter password or 4-digit PIN (min 4 chars)"
                      className="w-full min-h-[48px] pl-10 pr-12 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPublicPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-[#0E1F3D]"
                      aria-label={showPublicPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPublicPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {publicMode === 'signup' && (
                  <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#F8FAFC] border border-[#D4AF37]/60 text-xs text-[#0E1F3D]">
                    <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                    <span>
                      Direct sign-up enabled (no SMS/OTP required for testing). Your profile,
                      friends, and chats sync across all your devices when you log in with your phone
                      number &amp; password.
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <span>
                    {submitting
                      ? 'Please wait…'
                      : publicMode === 'signup'
                      ? 'Create Account & Open Chats'
                      : 'Sign In to Chats & Status'}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                </button>
              </form>

              {biometricSupported && isWebAuthnFeatureAllowed() && (
                <div className="pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleUnlockWithFingerprint}
                    className="w-full min-h-[44px] px-3 rounded-2xl border-2 border-[#D4AF37] bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-xs font-bold text-[#0E1F3D] flex items-center justify-center gap-1.5"
                  >
                    <Fingerprint className="w-4 h-4 text-[#0E1F3D]" />
                    <span>Unlock with Fingerprint</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Org Auth Sub-Mode Toggle */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setMode('password');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    mode === 'password'
                      ? 'bg-[#0E1F3D] text-[#D4AF37]'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  <LockKeyhole className="w-3.5 h-3.5" />
                  <span>Email &amp; Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('magic');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    mode === 'magic'
                      ? 'bg-[#0E1F3D] text-[#D4AF37]'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Magic Link / OTP</span>
                </button>
              </div>

              {mode === 'password' ? (
                <form onSubmit={handlePasswordLogin} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      Verified Organizational Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@school.edu.za or name@company.co.za"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <LockKeyhole className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full min-h-[48px] pl-10 pr-12 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-[#0E1F3D]"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>{submitting ? 'Signing In…' : 'Sign In as Verified Organization'}</span>
                    <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                  </button>
                </form>
              ) : !magicSent ? (
                <form onSubmit={handleRequestMagicOrOtp} className="space-y-4">
                  <div>
                    <label
                      htmlFor="magic-email"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      Verified Organizational Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="magic-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@school.edu.za"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                    <span>{submitting ? 'Sending Magic Link & OTP…' : 'Send Magic Link & 6-Digit OTP'}</span>
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-2">
                    <p className="text-xs font-bold text-[#0E1F3D]">
                      Magic Link &amp; OTP sent to <span className="font-mono-tabular">{maskedEmail}</span>
                    </p>
                    {previewOtp && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                              Sandbox Inbox Preview OTP
                            </p>
                            <p className="font-mono-tabular text-base font-bold text-[#0E1F3D]">
                              {previewOtp}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setOtpInput(previewOtp)}
                            className="min-h-[36px] px-3 rounded-lg bg-white border border-amber-300 text-xs font-bold text-[#0E1F3D]"
                          >
                            Fill OTP
                          </button>
                        </div>
                        {previewMagicToken && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleVerifyMagicOrOtp(previewMagicToken)}
                            className="w-full min-h-[40px] px-3 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Click Verified Magic Link to Sign In</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="magic-otp"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      Or Enter 6-Digit Sign-In OTP
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="magic-otp"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                        placeholder="6-digit OTP"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none font-mono-tabular text-base font-bold tracking-widest text-[#0E1F3D]"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMagicSent(false);
                        setOtpInput('');
                        setErrorMsg(null);
                      }}
                      className="min-h-[46px] px-4 rounded-2xl border border-slate-300 bg-white text-slate-700 text-xs font-bold"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleVerifyMagicOrOtp()}
                      className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <span>{submitting ? 'Verifying…' : 'Verify OTP & Sign In'}</span>
                      <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">New staff member with a building QR code?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/join')}
                  className="font-bold text-[#0E1F3D] underline hover:text-[#9A7814] inline-flex items-center gap-1"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Scan /join QR</span>
                </button>
              </div>
            </>
          )}

          {/* Instant One-Click Test Login Buttons (For Preview Testing) */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Preview &amp; Role Testing Shortcuts
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleQuickDemoLogin('public')}
                className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-300 text-[#0E1F3D] text-xs font-bold flex items-center justify-center gap-1.5 text-center transition-colors disabled:opacity-60"
              >
                <MessageSquareHeart className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <span>Quick Demo: Enter as Member</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleQuickDemoLogin('school_admin')}
                className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#0E1F3D]/5 hover:bg-[#0E1F3D]/10 border border-[#D4AF37] text-[#0E1F3D] text-xs font-bold flex items-center justify-center gap-1.5 text-center transition-colors disabled:opacity-60"
              >
                <GraduationCap className="w-4 h-4 text-[#0E1F3D] shrink-0" />
                <span>Quick Demo: Enter as Verified School Admin</span>
              </button>
            </div>
          </div>
        </div>
      </section>

        {/* Right Column: Circular SchoolStage Talent Incubator Emblem & Core Mission Statement */}
        <div className="lg:col-span-6">
          <MissionHeroCard
            onStartMemberSignUp={() => {
              setAccountTrack('public');
              setPublicMode('signup');
              setErrorMsg(null);
              document
                .getElementById('schoolstage-auth-portal')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            onNavigateJoin={() => onNavigate('/join')}
          />
        </div>
      </div>

      {/* Full-Width 5 Foundational Pillars Showcase */}
      <FivePillarsSection />
    </div>
  );
};
