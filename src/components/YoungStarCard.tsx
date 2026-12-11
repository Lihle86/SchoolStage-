import React, { useState } from 'react';
import {
  Award,
  BellRing,
  CheckCircle2,
  Clock,
  GraduationCap,
  Heart,
  Landmark,
  Mail,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { YoungStarInquiryType, YoungStarPage } from '../types';
import { ShowcaseMedia } from './MediaArtwork';

interface YoungStarCardProps {
  star: YoungStarPage;
  canVerifyAsSchool: boolean;
  busyAction?: string | null;
  onOpenSchoolPage: (schoolId: string, schoolName: string) => void;
  onToggleChampion: (star: YoungStarPage) => void;
  onRequestSchoolVerification: (star: YoungStarPage) => void;
  onVerifyBySchool: (star: YoungStarPage) => void;
  onEscalateToDoE: (star: YoungStarPage) => void;
  onSendSafeInquiry: (
    star: YoungStarPage,
    payload: {
      inquiryType: YoungStarInquiryType;
      senderOrganization?: string;
      message: string;
    }
  ) => Promise<boolean>;
  onShare?: (star: YoungStarPage) => void;
}

const INQUIRY_TYPES: YoungStarInquiryType[] = [
  'Sponsorship',
  'Scouting / Trials',
  'Mentorship',
  'Equipment / Bursary',
];

export const YoungStarCard: React.FC<YoungStarCardProps> = ({
  star,
  canVerifyAsSchool,
  busyAction = null,
  onOpenSchoolPage,
  onToggleChampion,
  onRequestSchoolVerification,
  onVerifyBySchool,
  onEscalateToDoE,
  onSendSafeInquiry,
  onShare,
}) => {
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const [inquiryType, setInquiryType] = useState<YoungStarInquiryType>('Sponsorship');
  const [senderOrg, setSenderOrg] = useState('');
  const [inquiryMessage, setInquiryMessage] = useState('');
  const [sendingInquiry, setSendingInquiry] = useState(false);

  const isAwaiting = star.verificationStatus === 'awaiting_school_verification';
  const isVerified = star.verificationStatus === 'verified_by_school';
  const isEscalated = star.verificationStatus === 'escalated_to_doe';

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inquiryMessage.trim().length < 8) return;
    setSendingInquiry(true);
    try {
      const ok = await onSendSafeInquiry(star, {
        inquiryType,
        senderOrganization: senderOrg.trim() || undefined,
        message: inquiryMessage.trim(),
      });
      if (ok) {
        setInquiryMessage('');
        setSenderOrg('');
        setInquiryOpen(false);
      }
    } finally {
      setSendingInquiry(false);
    }
  };

  const renderMedia = () => {
    if (!star.mediaType || star.mediaType === 'none' || !star.mediaUrl) return null;
    if (star.mediaUrl.startsWith('data:') || star.mediaUrl.startsWith('http')) {
      if (star.mediaType === 'video') {
        return (
          <video
            src={star.mediaUrl}
            controls
            playsInline
            className="w-full max-h-[320px] rounded-2xl bg-black object-cover border border-slate-200"
          />
        );
      }
      return (
        <img
          src={star.mediaUrl}
          alt={star.mediaCaption || `${star.learnerName} — ${star.talentCategory}`}
          referrerPolicy="no-referrer"
          className="w-full max-h-[340px] rounded-2xl object-cover border border-slate-200"
        />
      );
    }
    return (
      <ShowcaseMedia
        mediaKey={star.mediaUrl}
        mediaType={star.mediaType === 'video' ? 'video' : 'photo'}
        title={star.mediaCaption || star.headline}
        schoolName={star.schoolName}
      />
    );
  };

  return (
    <>
      <article className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3.5 shadow-sm">
        {/* Top Prominent Linked School Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 flex-wrap">
          <button
            type="button"
            onClick={() => onOpenSchoolPage(star.schoolId, star.schoolName)}
            className="flex items-center gap-2.5 text-left min-w-0 group"
          >
            <div className="w-9 h-9 rounded-xl bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-xs sm:text-sm text-[#0E1F3D] group-hover:underline truncate">
                {star.schoolName}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {star.areaOrTownship} · {star.province} · View school&apos;s Rising Stars
              </p>
            </div>
          </button>

          <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
            {star.createdAt}
          </span>
        </div>

        {/* Live Verification & Public Accountability Status Banner */}
        {isAwaiting && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300/90 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <Clock className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-950">
                  ⏳ Awaiting School Verification
                </p>
                <p className="text-[11px] text-amber-900/90 leading-snug mt-0.5">
                  Notified {star.schoolName} principal &amp; coordinator ·{' '}
                  <strong className="font-mono-tabular">{star.verificationRequestsCount}</strong>{' '}
                  {star.verificationRequestsCount === 1
                    ? 'community member waiting'
                    : 'community members waiting'}{' '}
                  for the school to verify this learner
                </p>
              </div>
            </div>
          </div>
        )}

        {isVerified && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-300/90 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-950">
                  ✅ Verified by {star.schoolName}
                </p>
                <p className="text-[11px] text-emerald-900/90 leading-snug mt-0.5">
                  Enrollment &amp; talent confirmed by {star.verifiedByName || 'Verified School Principal'}
                  {star.verifiedAt ? ` · ${star.verifiedAt}` : ''}
                </p>
              </div>
            </div>
          </div>
        )}

        {isEscalated && (
          <div className="rounded-2xl bg-[#0E1F3D] border border-[#D4AF37]/60 px-3.5 py-2.5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <Landmark className="w-4 h-4 text-[#D4AF37] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#D4AF37]">
                  🏛️ Escalated to Department of Education
                </p>
                <p className="text-[11px] text-slate-200 leading-snug mt-0.5">
                  {star.doeDistrictOrProvince || `${star.province} Dept. of Education`}
                  {star.doeReferenceNumber ? ` · Ref ${star.doeReferenceNumber}` : ''}
                  {star.verifiedByName ? ` · Verified by ${star.verifiedByName}` : ''}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Learner Identity & Talent Copy */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <h3 className="font-display font-bold text-lg text-[#0E1F3D] leading-snug">
              {star.learnerName}
            </h3>
            <span className="text-xs font-bold text-[#9A7814]">{star.talentCategory}</span>
          </div>

          <p className="text-xs text-slate-500">
            {star.ageOrGrade} · Nominated by {star.creatorName} ({star.creatorRelation})
          </p>

          <p className="font-display font-semibold text-sm sm:text-[15px] text-[#0E1F3D] pt-1">
            {star.headline}
          </p>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{star.bio}</p>

          {star.achievements && (
            <p className="text-xs text-slate-600 pt-1 flex items-start gap-1.5">
              <Award className="w-3.5 h-3.5 text-[#9A7814] mt-0.5 shrink-0" />
              <span>
                <strong className="text-[#0E1F3D]">Highlights:</strong> {star.achievements}
              </span>
            </p>
          )}
        </div>

        {renderMedia()}

        {/* Child Protection & Safe Routing Notice */}
        <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/90 px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <p className="text-[11px] text-slate-600 leading-snug">
              Child-safe routing: sponsorship, scouting &amp; mentorship go strictly through{' '}
              <strong className="text-[#0E1F3D]">
                {star.schoolName} Coordinator &amp; Parent/Guardian
              </strong>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={() => setInquiryOpen(true)}
            className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 hover:border-[#0E1F3D] text-[11px] font-bold text-[#0E1F3D] inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
          >
            <Mail className="w-3.5 h-3.5 text-[#9A7814]" />
            <span>
              Sponsor / Scout Inquiry
              {star.inquiriesCount ? ` (${star.inquiriesCount})` : ''}
            </span>
          </button>
        </div>

        {/* Community Action Bar: Champion This Star + Request School Verification + Share */}
        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={busyAction === `champion:${star.id}`}
              onClick={() => onToggleChampion(star)}
              className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                star.championedByCurrentUser
                  ? 'bg-[#0E1F3D] text-[#D4AF37]'
                  : 'bg-[#F8FAFC] border border-slate-200 text-[#0E1F3D] hover:border-[#0E1F3D]'
              }`}
            >
              <Heart
                className={`w-4 h-4 ${star.championedByCurrentUser ? 'fill-[#D4AF37]' : ''}`}
              />
              <span>Champion This Star 🇿🇦</span>
              <span className="font-mono-tabular">({star.championsCount})</span>
            </button>

            {isAwaiting && (
              <button
                type="button"
                disabled={
                  busyAction === `nudge:${star.id}` ||
                  Boolean(star.verificationRequestedByCurrentUser)
                }
                onClick={() => onRequestSchoolVerification(star)}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  star.verificationRequestedByCurrentUser
                    ? 'bg-amber-100 border border-amber-300 text-amber-950'
                    : 'bg-amber-500 hover:bg-amber-600 text-white'
                }`}
              >
                <BellRing className="w-4 h-4" />
                <span>
                  {star.verificationRequestedByCurrentUser
                    ? 'Verification Requested'
                    : 'Request School Verification'}
                </span>
                <span className="font-mono-tabular">({star.verificationRequestsCount})</span>
              </button>
            )}

            {onShare && (
              <button
                type="button"
                onClick={() => onShare(star)}
                className="min-h-[44px] px-3 rounded-xl bg-[#F8FAFC] border border-slate-200 hover:border-[#0E1F3D] text-xs font-bold text-[#0E1F3D] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </button>
            )}
          </div>

          {/* School Principal / Coordinator Official Actions */}
          {canVerifyAsSchool && isAwaiting && (
            <button
              type="button"
              disabled={busyAction === `verify:${star.id}`}
              onClick={() => onVerifyBySchool(star)}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {busyAction === `verify:${star.id}` ? 'Verifying…' : 'Verify Enrollment & Talent'}
              </span>
            </button>
          )}

          {canVerifyAsSchool && isVerified && (
            <button
              type="button"
              disabled={busyAction === `escalate:${star.id}`}
              onClick={() => onEscalateToDoE(star)}
              className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305c] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Landmark className="w-4 h-4" />
              <span>
                {busyAction === `escalate:${star.id}`
                  ? 'Escalating…'
                  : 'Escalate to Dept. of Education'}
              </span>
            </button>
          )}
        </div>
      </article>

      {/* Safe Routed Sponsorship / Scouting / Mentorship Inquiry Modal */}
      {inquiryOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Safe inquiry for ${star.learnerName}`}
        >
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base text-[#0E1F3D] truncate">
                  Safe Inquiry for {star.learnerName}
                </h3>
                <p className="text-xs text-slate-500 truncate">
                  Routed to {star.schoolName} Coordinator &amp; Parent/Guardian
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInquiryOpen(false)}
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
                aria-label="Close inquiry modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleInquirySubmit} className="p-5 space-y-4">
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                <p className="text-xs text-emerald-950 leading-relaxed">
                  To protect minors, direct messages to learners are disabled. Your inquiry is delivered exclusively to the{' '}
                  <strong>Verified School Coordinator at {star.schoolName}</strong> and the learner&apos;s{' '}
                  <strong>Parent/Guardian</strong>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1.5">
                  Inquiry Type *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {INQUIRY_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setInquiryType(type)}
                      className={`min-h-[42px] px-3 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                        inquiryType === type
                          ? 'bg-[#0E1F3D] text-[#D4AF37] border-[#0E1F3D]'
                          : 'bg-[#F8FAFC] text-[#0E1F3D] border-slate-200'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Club, Company, Foundation or Department (optional)
                </label>
                <input
                  type="text"
                  value={senderOrg}
                  onChange={(e) => setSenderOrg(e.target.value)}
                  placeholder="e.g. Western Cape Youth Academy / Mzansi Bursary Trust"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Offer / Support Details *
                </label>
                <textarea
                  rows={4}
                  required
                  value={inquiryMessage}
                  onChange={(e) => setInquiryMessage(e.target.value)}
                  placeholder="Describe the trial invitation, equipment donation, mentorship program, or bursary details for the school principal and parent/guardian..."
                  className="w-full p-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setInquiryOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingInquiry || inquiryMessage.trim().length < 8}
                  className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{sendingInquiry ? 'Routing Safely…' : 'Send to School & Guardian'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
