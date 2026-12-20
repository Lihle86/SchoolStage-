import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  LockKeyhole,
  Mail,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import { validateEmailAgainstOrganization } from '../config/organizations';
import { VerifiedOrganization } from '../types';
import { OrgAuthSessionPayload } from './OrgAuthLayout';

interface RegisterOrgPageProps {
  orgCodeParam: string | null;
  onNavigate: (path: string) => void;
  onAuthenticated: (payload: OrgAuthSessionPayload) => void;
  onToast: (msg: string) => void;
}

export const RegisterOrgPage: React.FC<RegisterOrgPageProps> = ({
  orgCodeParam,
  onNavigate,
  onAuthenticated,
  onToast,
}) => {
  const [loadingOrg, setLoadingOrg] = useState(true);
  const [organization, setOrganization] = useState<VerifiedOrganization | null>(null);
  const [orgError, setOrgError] = useState<string | null>(null);

  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [otpInput, setOtpInput] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);

  useEffect(() => {
    const trimmed = (orgCodeParam || '').trim();
    setStep('details');
    setFormError(null);
    setAlreadyRegistered(false);
    setPreviewOtp(null);
    setOtpInput('');

    if (!trimmed) {
      setOrganization(null);
      setOrgError('Invalid or Missing Organization QR Code');
      setLoadingOrg(false);
      return;
    }

    let cancelled = false;
    setLoadingOrg(true);
    setOrgError(null);

    fetch(`/api/org/lookup?org=${encodeURIComponent(trimmed)}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          organization?: VerifiedOrganization;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !data.organization) {
          setOrganization(null);
          setOrgError(data.error || 'Invalid or Missing Organization QR Code');
        } else {
          setOrganization(data.organization);
          setOrgError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOrganization(null);
          setOrgError('Invalid or Missing Organization QR Code');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingOrg(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orgCodeParam]);

  if (loadingOrg) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-[#0E1F3D] text-[#D4AF37] mx-auto flex items-center justify-center">
          <QrCode className="w-6 h-6" />
        </div>
        <h1 className="font-display text-xl font-bold text-[#0E1F3D]">
          Validating Organization QR Gate…
        </h1>
        <p className="text-sm text-slate-600">
          Confirming authorized domain rules before opening registration.
        </p>
      </div>
    );
  }

  if (!organization || orgError) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#0E1F3D] text-white p-6 flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-300/40 text-rose-200 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              Registration Blocked
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white mt-1">
              {orgError || 'Invalid or Missing Organization QR Code'}
            </h1>
          </div>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">
            Direct access to <span className="font-mono-tabular font-bold">/register</span> without
            a valid physical organization QR parameter is disabled to prevent scammers and fake
            accounts.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('/join')}
              className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <QrCode className="w-4 h-4 text-[#D4AF37]" />
              <span>Go to QR Landing (/join)</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="flex-1 min-h-[46px] px-4 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0E1F3D] font-bold text-sm flex items-center justify-center gap-2"
            >
              <LockKeyhole className="w-4 h-4 text-[#9A7814]" />
              <span>Log In</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const liveDomainCheck =
    email.trim().length > 3 && email.includes('@')
      ? validateEmailAgainstOrganization(email, organization)
      : null;

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setAlreadyRegistered(false);

    if (fullName.trim().length < 2) {
      setFormError('Please enter your full name.');
      return;
    }

    const domainValidation = validateEmailAgainstOrganization(email, organization);
    if (!domainValidation.valid) {
      setFormError(domainValidation.error);
      return;
    }

    if (password.length < 8) {
      setFormError('Please create a password with at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/org-auth/register/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgCode: organization.code,
          fullName: fullName.trim(),
          email: domainValidation.normalizedEmail,
          password,
        }),
      });
      const data = (await res.json()) as {
        sent?: boolean;
        maskedEmail?: string;
        previewOtp?: string;
        alreadyRegistered?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setAlreadyRegistered(Boolean(data.alreadyRegistered));
        setFormError(data.error || 'Could not send verification OTP.');
        return;
      }

      setMaskedEmail(data.maskedEmail || domainValidation.normalizedEmail);
      setPreviewOtp(data.previewOtp || null);
      setStep('otp');
      onToast(`6-digit OTP sent to ${data.maskedEmail || domainValidation.normalizedEmail}`);
    } catch {
      setFormError('Network error while contacting SchoolStage verification server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedOtp = otpInput.trim();
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setFormError('Please enter the 6-digit OTP sent to your official email inbox.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/org-auth/register/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgCode: organization.code,
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          otp: trimmedOtp,
        }),
      });
      const data = (await res.json()) as OrgAuthSessionPayload & {
        alreadyRegistered?: boolean;
        error?: string;
      };

      if (!res.ok || !data.token || !data.user) {
        setAlreadyRegistered(Boolean(data.alreadyRegistered));
        setFormError(data.error || 'OTP verification failed.');
        return;
      }

      onToast(`Email verified! Welcome to ${organization.name}.`);
      onAuthenticated(data);
    } catch {
      setFormError('Network error while verifying OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Registration Card */}
      <section className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#0E1F3D] text-white p-5 sm:p-6 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              {organization.type === 'School' ? (
                <GraduationCap className="w-4 h-4" />
              ) : (
                <Building2 className="w-4 h-4" />
              )}
              <span>One-Time Organization Registration</span>
            </span>
            <span className="font-mono-tabular text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white/10 text-white">
              {organization.code}
            </span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
            {organization.name}
          </h1>
          <p className="text-xs text-slate-200">
            Required Official Domain:{' '}
            <span className="font-mono-tabular font-bold text-[#D4AF37]">
              {organization.allowedDomains.map((d) => `@${d}`).join(' or ')}
            </span>
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Progress Stepper */}
          <div className="grid grid-cols-2 gap-2 text-xs font-bold">
            <div
              className={`px-3 py-2.5 rounded-xl border flex items-center gap-2 ${
                step === 'details'
                  ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                  : 'bg-emerald-50 text-emerald-900 border-emerald-200'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[11px]">
                {step === 'otp' ? '✓' : '1'}
              </span>
              <span>Official Email &amp; Details</span>
            </div>
            <div
              className={`px-3 py-2.5 rounded-xl border flex items-center gap-2 ${
                step === 'otp'
                  ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                  : 'bg-[#F8FAFC] text-slate-500 border-slate-200'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-black/10 flex items-center justify-center text-[11px]">
                2
              </span>
              <span>Inbox OTP Verification</span>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 border border-rose-200 p-4 space-y-2.5"
            >
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-rose-950">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span className="font-semibold">{formError}</span>
              </div>
              {alreadyRegistered && (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(`/login?email=${encodeURIComponent(email.trim().toLowerCase())}`)
                  }
                  className="min-h-[40px] px-4 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <LockKeyhole className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Go to Login Page (/login)</span>
                </button>
              )}
            </div>
          )}

          {step === 'details' ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-emerald-950 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  100% Free Forever for Schools &amp; Students — Connect your learners directly to
                  verified brands, scouts, and community projects with full principal and parental
                  consent control.
                </span>
              </div>

              <div>
                <label
                  htmlFor="reg-fullname"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Official {organization.type} Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setFormError(null);
                      setAlreadyRegistered(false);
                    }}
                    placeholder={`name@${organization.allowedDomains[0]}`}
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                  />
                </div>
                {liveDomainCheck && (
                  <p
                    className={`text-xs mt-1.5 font-medium flex items-center gap-1.5 ${
                      liveDomainCheck.valid ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {liveDomainCheck.valid ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Domain @{liveDomainCheck.domain} matches {organization.name}.</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{liveDomainCheck.error}</span>
                      </>
                    )}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Create Password (min. 8 characters)
                </label>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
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
                <span>{submitting ? 'Sending Official Email OTP…' : 'Send Official Email OTP'}</span>
                <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-2">
                <p className="text-xs font-bold text-[#0E1F3D]">
                  Verification OTP sent to <span className="font-mono-tabular">{maskedEmail}</span>
                </p>
                <p className="text-xs text-slate-600">
                  Enter the 6-digit code from your official {organization.name} inbox to prove
                  ownership and complete your one-time registration.
                </p>
                {previewOtp && (
                  <div className="mt-2 p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                        Sandbox Inbox Preview Code
                      </p>
                      <p className="font-mono-tabular text-base font-bold text-[#0E1F3D]">
                        {previewOtp}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOtpInput(previewOtp)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#0E1F3D] text-white text-xs font-bold"
                    >
                      Auto-fill Code
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="reg-otp"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  6-Digit Email OTP
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="6-digit code"
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none font-mono-tabular text-base font-bold tracking-widest text-[#0E1F3D]"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setStep('details');
                    setFormError(null);
                  }}
                  className="min-h-[46px] px-4 rounded-2xl border border-slate-300 bg-white text-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Edit Email</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
                  <span>{submitting ? 'Verifying & Creating Account…' : 'Verify OTP & Complete Registration'}</span>
                </button>
              </div>
            </form>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-600">Already registered your official email?</span>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="font-bold text-[#0E1F3D] underline hover:text-[#9A7814]"
            >
              Sign in at /login
            </button>
          </div>
        </div>
      </section>

      {/* Right Column: Registration Security Rules */}
      <aside className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#0E1F3D]">
          Verification Rules for {organization.code}
        </h2>
        <ul className="space-y-3 text-xs text-slate-700">
          <li className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <strong>Strict Domain Check:</strong> Only{' '}
              <span className="font-mono-tabular font-bold">
                {organization.allowedDomains.map((d) => `@${d}`).join(', ')}
              </span>{' '}
              addresses are allowed. Public domains (@gmail.com, @yahoo.com, etc.) are blocked.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <strong>One-Time Registration:</strong> Each official email can only register once.
              Duplicate attempts automatically redirect you to sign in.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <strong>Inbox OTP Proof:</strong> A 6-digit one-time password confirms you control
              the official mailbox before granting dashboard access.
            </span>
          </li>
        </ul>

        <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 text-xs text-slate-600 leading-relaxed">
          All accounts registered through this gate are verified against{' '}
          <strong>{organization.name}</strong> ({organization.registrationId}) before access is
          granted to Official Pages.
        </div>
      </aside>
    </div>
  );
};
