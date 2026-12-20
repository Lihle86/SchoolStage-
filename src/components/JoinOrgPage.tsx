import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  GraduationCap,
  LockKeyhole,
  MailCheck,
  MapPin,
  QrCode,
  ShieldAlert,
} from 'lucide-react';
import { VERIFIED_ORGANIZATIONS } from '../config/organizations';
import { VerifiedOrganization } from '../types';
import { QrMatrixSvg } from './QrMatrixSvg';

interface JoinOrgPageProps {
  orgCodeParam: string | null;
  onNavigate: (path: string) => void;
}

export const JoinOrgPage: React.FC<JoinOrgPageProps> = ({
  orgCodeParam,
  onNavigate,
}) => {
  const [loading, setLoading] = useState(Boolean(orgCodeParam));
  const [organization, setOrganization] = useState<VerifiedOrganization | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = (orgCodeParam || '').trim();
    if (!trimmed) {
      setOrganization(null);
      setErrorMessage('Invalid or Missing Organization QR Code');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    fetch(`/api/org/lookup?org=${encodeURIComponent(trimmed)}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          organization?: VerifiedOrganization;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !data.organization) {
          setOrganization(null);
          setErrorMessage(data.error || 'Invalid or Missing Organization QR Code');
        } else {
          setOrganization(data.organization);
          setErrorMessage(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOrganization(null);
          setErrorMessage('Invalid or Missing Organization QR Code');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orgCodeParam]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main QR Verification Card */}
      <section className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#0E1F3D] text-[#D4AF37] mx-auto flex items-center justify-center">
              <QrCode className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#0E1F3D]">
              Verifying Organization QR Code…
            </h1>
            <p className="text-sm text-slate-600">
              Checking campus &amp; partner registry for code{' '}
              <span className="font-mono-tabular font-bold">{orgCodeParam}</span>.
            </p>
          </div>
        ) : organization ? (
          <div>
            {/* Verified Org Navy Header */}
            <div className="bg-[#0E1F3D] text-white p-6 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Verified {organization.type} QR Code</span>
                </div>
                <span className="font-mono-tabular text-xs font-bold px-2.5 py-1 rounded-lg bg-white/10 text-white border border-white/15">
                  {organization.code}
                </span>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-[#D4AF37] text-[#0E1F3D] flex items-center justify-center shrink-0">
                  {organization.type === 'School' ? (
                    <GraduationCap className="w-6 h-6" />
                  ) : (
                    <Building2 className="w-6 h-6" />
                  )}
                </div>
                <div className="min-w-0">
                  <h1 className="font-display text-2xl font-bold text-white leading-tight">
                    {organization.name}
                  </h1>
                  <p className="text-xs text-slate-200 mt-1 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    <span>
                      {organization.location} · {organization.registrationId}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            {/* Verified Details & Next Step */}
            <div className="p-6 space-y-5">
              <p className="text-sm text-slate-700 leading-relaxed">{organization.description}</p>

              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                  <MailCheck className="w-4 h-4 text-[#0E1F3D]" />
                  <span>Approved Official Email Domains</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {organization.allowedDomains.map((domain) => (
                    <span
                      key={domain}
                      className="font-mono-tabular text-xs font-bold px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[#0E1F3D]"
                    >
                      @{domain}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-slate-600 pt-1">
                  Personal domains such as @gmail.com, @yahoo.com, or @outlook.com are automatically
                  blocked during registration.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(`/register?org=${encodeURIComponent(organization.code)}`)
                  }
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
                >
                  <span>Proceed to One-Time Registration</span>
                  <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="w-full min-h-[46px] px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-300 text-[#0E1F3D] font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <LockKeyhole className="w-4 h-4 text-[#9A7814]" />
                  <span>Already Registered? Sign In</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Blocked State: Invalid or Missing Organization QR Code */
          <div>
            <div className="bg-[#0E1F3D] text-white p-6 flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-300/40 text-rose-200 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                  Access Blocked · QR Gate Required
                </p>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-white mt-1">
                  {errorMessage || 'Invalid or Missing Organization QR Code'}
                </h1>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-rose-950 space-y-1">
                  <p className="font-bold">Registration cannot proceed without a valid campus or office QR code.</p>
                  <p className="text-rose-900">
                    To protect learners and educators, new school coordinator accounts can only be
                    opened after scanning an official QR code posted inside a verified school (e.g.,{' '}
                    <span className="font-mono-tabular font-bold">/join?org=SCHOOL123</span>).
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <LockKeyhole className="w-4 h-4 text-[#D4AF37]" />
                  <span>Log In with Existing Account</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Right Column: Sample Physical QR Codes for Immediate Flow Testing */}
      <aside className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-[#9A7814]">
            Interactive Testing QR Posters
          </p>
          <h2 className="font-display text-lg font-bold text-[#0E1F3D]">
            Simulate Building QR Scans
          </h2>
          <p className="text-xs text-slate-600">
            Select either verified sample organization below to simulate scanning its physical wall QR
            poster, or test an invalid QR code block.
          </p>
        </div>

        <div className="space-y-3">
          {VERIFIED_ORGANIZATIONS.map((org) => {
            const isSelected = orgCodeParam?.trim().toUpperCase() === org.code;
            return (
              <div
                key={org.code}
                className={`rounded-2xl border p-3.5 transition-colors ${
                  isSelected
                    ? 'border-[#D4AF37] bg-amber-50/40'
                    : 'border-slate-200 bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="shrink-0">
                    <QrMatrixSvg
                      seed={`schoolstage:/join?org=${org.code}`}
                      sizeClass="w-16 h-16"
                      ariaLabel={`${org.name} QR code`}
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A7814]">
                        {org.type}
                      </span>
                      <span className="font-mono-tabular text-[11px] font-bold text-[#0E1F3D]">
                        {org.code}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-[#0E1F3D] truncate">{org.name}</p>
                    <p className="text-[11px] font-mono-tabular text-slate-600 truncate">
                      {org.allowedDomains.map((d) => `@${d}`).join(' · ')}
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/join?org=${encodeURIComponent(org.code)}`)}
                      className="mt-1.5 w-full min-h-[38px] px-3 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Scan {org.code} QR</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-2 border-t border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/join?org=INVALID999')}
              className="min-h-[40px] px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-900 text-xs font-bold"
            >
              Test Invalid QR
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/register')}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold"
            >
              Test /register Without QR
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
