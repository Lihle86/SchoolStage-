import React, { useState } from 'react';
import {
  Ban,
  Briefcase,
  Calendar,
  Landmark,
  Megaphone,
  Plus,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { UiStrings } from '../i18n/translations';
import { HeadlineNewsCategory, HeadlineNewsItem, School, UserProfile } from '../types';

interface HeadlineWireModalProps {
  isOpen: boolean;
  onClose: () => void;
  headlines: HeadlineNewsItem[];
  currentUser: UserProfile;
  t: UiStrings;
  canPublish: boolean;
  onOpenPublish: () => void;
  onFollowSchool: (schoolId: string) => void;
  onOpenSchool: (schoolId: string) => void;
}

export const HeadlineWireModal: React.FC<HeadlineWireModalProps> = ({
  isOpen,
  onClose,
  headlines,
  currentUser,
  t,
  canPublish,
  onOpenPublish,
  onFollowSchool,
  onOpenSchool,
}) => {
  const [filter, setFilter] = useState<'All' | HeadlineNewsCategory>('All');

  if (!isOpen) return null;

  const visible =
    filter === 'All' ? headlines : headlines.filter((h) => h.category === filter);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.headlineWireTitle}
    >
      <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37] text-[#0E1F3D] flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg">{t.headlineWireTitle}</h2>
              <p className="text-xs text-[#D4AF37]">
                Live updates for everyone on SchoolStage
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
            aria-label="Close headline wire"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'All', label: t.catAll },
                { id: 'Celebrity Visit', label: t.celebVisit },
                { id: 'Government Partnership', label: t.govPartnership },
                { id: 'SABC & Programs', label: t.sabcPrograms },
                { id: 'Big Brand & Private', label: t.bigBrandPartner },
                { id: 'Declined / Refused', label: t.declinedRefused },
                { id: 'School Activity', label: t.schoolActivity },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border ${
                  filter === opt.id
                    ? opt.id === 'Declined / Refused'
                      ? 'bg-rose-700 text-white border-rose-700'
                      : 'bg-[#0E1F3D] text-[#D4AF37] border-[#0E1F3D]'
                    : 'bg-white text-[#0E1F3D] border-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {canPublish && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPublish();
              }}
              className="min-h-[36px] px-3 rounded-xl bg-[#D4AF37] text-[#0E1F3D] text-xs font-bold flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.postHeadlineBtn}</span>
            </button>
          )}
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {visible.map((item) => {
            const isFollowing = item.schoolId
              ? currentUser.followedSchoolIds.includes(item.schoolId)
              : false;

            return (
              <article
                key={item.id}
                className={`p-4 rounded-2xl border shadow-sm space-y-2.5 ${
                  item.category === 'Declined / Refused'
                    ? 'border-rose-300 bg-rose-50/40'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                        item.category === 'Declined / Refused'
                          ? 'bg-rose-700 text-white'
                          : 'bg-[#0E1F3D] text-[#D4AF37]'
                      }`}
                    >
                      {item.category === 'Celebrity Visit' ? (
                        <Star className="w-3.5 h-3.5 fill-[#D4AF37]" />
                      ) : item.category === 'Government Partnership' ? (
                        <Landmark className="w-3.5 h-3.5" />
                      ) : item.category === 'SABC & Programs' ? (
                        <Tv className="w-3.5 h-3.5" />
                      ) : item.category === 'Big Brand & Private' ? (
                        <Briefcase className="w-3.5 h-3.5" />
                      ) : item.category === 'Declined / Refused' ? (
                        <Ban className="w-3.5 h-3.5" />
                      ) : (
                        <Calendar className="w-3.5 h-3.5" />
                      )}
                      <span>{item.category}</span>
                    </span>
                    {item.entityKind && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {item.entityKind}
                      </span>
                    )}
                    {item.responseStatus === 'refused-publication' && (
                      <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                        Refused Publication
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono-tabular text-slate-500">
                    {item.createdAt}
                  </span>
                </div>

                <h3 className="font-display font-bold text-base text-[#0E1F3D] leading-snug">
                  {item.headline}
                </h3>
                {item.details && (
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {item.details}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="text-[11px] text-slate-500 space-y-0.5">
                    {item.partnerOrGuest && (
                      <p className="font-semibold text-[#0E1F3D]">
                        Featuring: {item.partnerOrGuest}
                      </p>
                    )}
                    <p>
                      {item.eventDate ? `${item.eventDate} · ` : ''}
                      Posted by {item.postedBy}
                    </p>
                  </div>

                  {item.schoolId && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onFollowSchool(item.schoolId!)}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-bold ${
                          isFollowing
                            ? 'bg-slate-100 text-[#0E1F3D]'
                            : 'bg-[#D4AF37]/25 text-[#0E1F3D]'
                        }`}
                      >
                        {isFollowing ? t.following : t.followSchool}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSchool(item.schoolId!);
                        }}
                        className="min-h-[36px] px-3 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold"
                      >
                        {t.openSchoolPage}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface PublishHeadlineModalProps {
  isOpen: boolean;
  onClose: () => void;
  schools: School[];
  currentUser: UserProfile;
  t: UiStrings;
  onPublish: (item: Omit<HeadlineNewsItem, 'id' | 'createdAt'>) => void;
}

export const PublishHeadlineModal: React.FC<PublishHeadlineModalProps> = ({
  isOpen,
  onClose,
  schools,
  currentUser,
  t,
  onPublish,
}) => {
  const [category, setCategory] = useState<HeadlineNewsCategory>('Celebrity Visit');
  const [entityKind, setEntityKind] = useState<
    NonNullable<HeadlineNewsItem['entityKind']>
  >('Government Department');
  const [responseStatus, setResponseStatus] = useState<
    NonNullable<HeadlineNewsItem['responseStatus']>
  >('refused-publication');
  const [schoolId, setSchoolId] = useState<string>(schools[0]?.id || '');
  const [partnerOrGuest, setPartnerOrGuest] = useState('');
  const [eventDate, setEventDate] = useState('This Friday · 13:00');
  const [headline, setHeadline] = useState('');
  const [details, setDetails] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!headline.trim()) return;
    const school = schools.find((s) => s.id === schoolId);
    onPublish({
      category,
      headline: headline.trim(),
      details: details.trim(),
      schoolId: school?.id,
      schoolName: school?.name,
      partnerOrGuest: partnerOrGuest.trim() || undefined,
      entityKind: category === 'Declined / Refused' ? entityKind : undefined,
      responseStatus:
        category === 'Declined / Refused' ? responseStatus : 'agreed',
      eventDate: eventDate.trim() || undefined,
      postedBy: currentUser.name,
      isLivePinned: true,
    });
    setHeadline('');
    setDetails('');
    setPartnerOrGuest('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Broadcast Live Headline News"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display font-bold text-lg">Post Live Headline News</h2>
            <p className="text-xs text-[#D4AF37]">
              Immediately updates everyone using SchoolStage
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          <div>
            <span className="block text-xs font-bold text-[#0E1F3D] mb-1.5">
              Headline Category
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                [
                  'Celebrity Visit',
                  'Government Partnership',
                  'SABC & Programs',
                  'Big Brand & Private',
                  'Declined / Refused',
                  'School Activity',
                ] as const
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[42px] px-2 rounded-xl border text-[11px] font-bold transition-colors ${
                    category === cat
                      ? cat === 'Declined / Refused'
                        ? 'bg-rose-700 text-white border-rose-700'
                        : 'bg-[#0E1F3D] text-[#D4AF37] border-[#0E1F3D]'
                      : 'bg-white text-[#0E1F3D] border-slate-200'
                  }`}
                >
                  {cat === 'Celebrity Visit'
                    ? t.celebVisit
                    : cat === 'Government Partnership'
                    ? t.govPartnership
                    : cat === 'SABC & Programs'
                    ? t.sabcPrograms
                    : cat === 'Big Brand & Private'
                    ? t.bigBrandPartner
                    : cat === 'Declined / Refused'
                    ? t.declinedRefused
                    : t.schoolActivity}
                </button>
              ))}
            </div>
          </div>

          {category === 'Declined / Refused' && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-rose-900 mb-1">
                  Who Declined / Refused?
                </label>
                <select
                  value={entityKind}
                  onChange={(e) =>
                    setEntityKind(e.target.value as NonNullable<HeadlineNewsItem['entityKind']>)
                  }
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-rose-200 text-xs bg-white text-[#0E1F3D] font-semibold"
                >
                  <option value="Government Department">Government Department</option>
                  <option value="Celebrity">Celebrity / Artist</option>
                  <option value="Big Brand">Big Brand</option>
                  <option value="Private Company">Private Company</option>
                  <option value="SABC / Media">SABC / Broadcaster</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-rose-900 mb-1">
                  Public Transparency Reason
                </label>
                <select
                  value={responseStatus}
                  onChange={(e) =>
                    setResponseStatus(
                      e.target.value as NonNullable<HeadlineNewsItem['responseStatus']>
                    )
                  }
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-rose-200 text-xs bg-white text-[#0E1F3D] font-semibold"
                >
                  <option value="refused-publication">Refused Answer to Be Published</option>
                  <option value="declined">Negative Response / Declined</option>
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                Featured School (Optional)
              </label>
              <select
                value={schoolId}
                onChange={(e) => setSchoolId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="">All SchoolStage Schools</option>
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                Date / Schedule
              </label>
              <input
                type="text"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                placeholder="e.g. Friday 13:00"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
              {category === 'Celebrity Visit'
                ? 'Visiting Celebrity / Artist / Sports Star'
                : category === 'Government Partnership'
                ? 'Government Department / Ministry'
                : category === 'SABC & Programs'
                ? 'SABC Channel / Program'
                : category === 'Big Brand & Private'
                ? 'Big Brand / Private Company'
                : category === 'Declined / Refused'
                ? 'Department, Celebrity, Big Brand or Private Company Name'
                : 'School Activity / Organiser'}
            </label>
            <input
              type="text"
              value={partnerOrGuest}
              onChange={(e) => setPartnerOrGuest(e.target.value)}
              placeholder={
                category === 'Celebrity Visit'
                  ? 'e.g. Kabza De Small / Springbok Women Captains'
                  : category === 'Government Partnership'
                  ? 'e.g. Dept. of Basic Education / WCED / Dept. of Health'
                  : category === 'SABC & Programs'
                  ? 'e.g. SABC 1 / SABC Education / YoTV / Morning Live'
                  : category === 'Big Brand & Private'
                  ? 'e.g. Vodacom / Shoprite Checkers / Woolworths'
                  : category === 'Declined / Refused'
                  ? 'e.g. Dept. of Transport / Invited Artist / Private Co.'
                  : 'e.g. Annual Marimba & Cultural Assembly'
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
              Breaking Headline Summary
            </label>
            <input
              type="text"
              required
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g. Top SA Artist visiting Khayelitsha High this Friday!"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
              Full Details for Everyone on SchoolStage
            </label>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share event time, uniform requirements, or how the company partnership supports learners..."
              className="w-full p-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Megaphone className="w-4 h-4 text-[#D4AF37]" />
            <span>Broadcast Live Headline Now</span>
          </button>
        </form>
      </div>
    </div>
  );
};
