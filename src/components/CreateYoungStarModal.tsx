import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  GraduationCap,
  ImagePlus,
  MapPin,
  ShieldCheck,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import {
  OfficialPage,
  YOUNG_STAR_CREATOR_RELATIONS,
  YOUNG_STAR_TALENT_CATEGORIES,
  YoungStarCreatorRelation,
  YoungStarTalentCategory,
} from '../types';
import { SA_PROVINCES } from '../config/schoolStageData';

export interface CreateYoungStarPayload {
  learnerName: string;
  ageOrGrade: string;
  talentCategory: YoungStarTalentCategory;
  headline: string;
  bio: string;
  achievements?: string;
  mediaType: 'none' | 'image' | 'video';
  mediaUrl?: string;
  mediaCaption?: string;
  schoolId?: string;
  schoolName: string;
  province: string;
  areaOrTownship: string;
  creatorRelation: YoungStarCreatorRelation;
  guardianSchoolConsentConfirmed: boolean;
}

interface CreateYoungStarModalProps {
  isOpen: boolean;
  onClose: () => void;
  schoolPages: OfficialPage[];
  defaultSchool?: OfficialPage | null;
  defaultUserSchoolName?: string;
  saving?: boolean;
  onSubmit: (payload: CreateYoungStarPayload) => Promise<boolean>;
  onToast: (msg: string) => void;
}

const PRESET_STAR_MEDIA: {
  key: string;
  label: string;
  mediaType: 'image' | 'video';
}[] = [
  { key: 'scene-sport', label: 'Sports & Football Field', mediaType: 'image' },
  { key: 'scene-music', label: 'Stage, Choir & Drama', mediaType: 'image' },
  { key: 'scene-woodwork', label: 'Coding, Science & Lab', mediaType: 'image' },
  { key: 'scene-spotlight-bus', label: 'School Showcase Clip', mediaType: 'video' },
];

function inferProvinceFromLocation(location?: string): string {
  if (!location) return '';
  const lower = location.toLowerCase();
  const match = SA_PROVINCES.find((prov) => lower.includes(prov.toLowerCase()));
  if (match) return match;
  if (lower.includes('cape town') || lower.includes('khayelitsha') || lower.includes('langa')) {
    return 'Western Cape';
  }
  if (lower.includes('soweto') || lower.includes('johannesburg') || lower.includes('pretoria')) {
    return 'Gauteng';
  }
  if (lower.includes('durban') || lower.includes('umlazi')) {
    return 'KwaZulu-Natal';
  }
  return '';
}

function inferAreaFromLocation(location?: string): string {
  if (!location) return '';
  const firstPart = location.split(',')[0]?.trim() || '';
  return firstPart;
}

export const CreateYoungStarModal: React.FC<CreateYoungStarModalProps> = ({
  isOpen,
  onClose,
  schoolPages,
  defaultSchool = null,
  defaultUserSchoolName,
  saving = false,
  onSubmit,
  onToast,
}) => {
  const [learnerName, setLearnerName] = useState('');
  const [ageOrGrade, setAgeOrGrade] = useState('');
  const [talentCategory, setTalentCategory] =
    useState<YoungStarTalentCategory>('Sports & Football');
  const [creatorRelation, setCreatorRelation] =
    useState<YoungStarCreatorRelation>('Parent / Guardian');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [schoolName, setSchoolName] = useState('');
  const [province, setProvince] = useState('Western Cape');
  const [areaOrTownship, setAreaOrTownship] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [achievements, setAchievements] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaCaption, setMediaCaption] = useState('');
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    if (defaultSchool) {
      setSelectedSchoolId(defaultSchool.id);
      setSchoolName(defaultSchool.name);
      const inferredProv = inferProvinceFromLocation(defaultSchool.location);
      if (inferredProv) setProvince(inferredProv);
      const inferredArea = inferAreaFromLocation(defaultSchool.location);
      if (inferredArea) setAreaOrTownship(inferredArea);
    } else if (defaultUserSchoolName && !schoolName) {
      const match = schoolPages.find(
        (s) => s.name.trim().toLowerCase() === defaultUserSchoolName.trim().toLowerCase()
      );
      if (match) {
        setSelectedSchoolId(match.id);
        setSchoolName(match.name);
        const inferredProv = inferProvinceFromLocation(match.location);
        if (inferredProv) setProvince(inferredProv);
        const inferredArea = inferAreaFromLocation(match.location);
        if (inferredArea) setAreaOrTownship(inferredArea);
      } else {
        setSchoolName(defaultUserSchoolName);
      }
    }
  }, [isOpen, defaultSchool, defaultUserSchoolName, schoolPages]);

  if (!isOpen) return null;

  const handleSelectExistingSchool = (id: string) => {
    setSelectedSchoolId(id);
    if (!id) return;
    const found = schoolPages.find((s) => s.id === id);
    if (found) {
      setSchoolName(found.name);
      const inferredProv = inferProvinceFromLocation(found.location);
      if (inferredProv) setProvince(inferredProv);
      const inferredArea = inferAreaFromLocation(found.location);
      if (inferredArea) setAreaOrTownship(inferredArea);
    }
  };

  const handleUploadMedia = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      onToast('Please choose an image or video smaller than 12 MB.');
      return;
    }
    const isVideo = file.type.startsWith('video/');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setMediaType(isVideo ? 'video' : 'image');
        setMediaUrl(reader.result);
        setMediaCaption(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (learnerName.trim().length < 2) {
      setFormError("Please enter the learner's full name.");
      return;
    }
    if (!ageOrGrade.trim()) {
      setFormError("Please enter the learner's Age or Grade (e.g. Age 14 · Grade 9).");
      return;
    }
    if (schoolName.trim().length < 2) {
      setFormError('Mandatory School Link: please enter the exact School Name the learner attends.');
      return;
    }
    if (!province.trim()) {
      setFormError('Please select the Province where the school is located.');
      return;
    }
    if (areaOrTownship.trim().length < 2) {
      setFormError('Please enter the Area or Township where the school is located.');
      return;
    }
    if (!consentConfirmed) {
      setFormError(
        'Please confirm parent/guardian or school awareness before publishing this Young Star Page.'
      );
      return;
    }

    const ok = await onSubmit({
      learnerName: learnerName.trim(),
      ageOrGrade: ageOrGrade.trim(),
      talentCategory,
      headline: headline.trim() || `${learnerName.trim()} — ${talentCategory} Rising Star`,
      bio:
        bio.trim() ||
        `${learnerName.trim()} (${ageOrGrade.trim()}) is a talented ${talentCategory} learner at ${schoolName.trim()} in ${areaOrTownship.trim()}, ${province.trim()}.`,
      achievements: achievements.trim() || undefined,
      mediaType,
      mediaUrl: mediaType === 'none' ? undefined : mediaUrl,
      mediaCaption: mediaCaption.trim() || undefined,
      schoolId: selectedSchoolId || undefined,
      schoolName: schoolName.trim(),
      province: province.trim(),
      areaOrTownship: areaOrTownship.trim(),
      creatorRelation,
      guardianSchoolConsentConfirmed: true,
    });

    if (ok) {
      setLearnerName('');
      setAgeOrGrade('');
      setHeadline('');
      setBio('');
      setAchievements('');
      setMediaType('none');
      setMediaUrl('');
      setMediaCaption('');
      setConsentConfirmed(false);
      setFormError(null);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-young-star-title"
    >
      <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#9A7814]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Open to All SchoolStage Members</span>
            </div>
            <h2
              id="create-young-star-title"
              className="font-display font-bold text-base sm:text-lg text-[#0E1F3D] leading-snug"
            >
              Create Young Star Talent Page
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Parents, teachers, coaches, neighbors, alumni, or students themselves can showcase a gifted learner here. Every page links directly to the learner&apos;s school for public verification and child-safe opportunity routing.
          </p>

          {formError && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-800"
            >
              {formError}
            </div>
          )}

          {/* Section 1: Learner Details */}
          <div className="space-y-3">
            <h3 className="font-display font-bold text-sm text-[#0E1F3D]">
              1. Learner Details &amp; Talent Category
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Learner&apos;s Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={learnerName}
                  onChange={(e) => setLearnerName(e.target.value)}
                  placeholder="e.g. Lethabo Mokoena"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Age / Grade *
                </label>
                <input
                  type="text"
                  required
                  value={ageOrGrade}
                  onChange={(e) => setAgeOrGrade(e.target.value)}
                  placeholder="e.g. Age 14 · Grade 9"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0E1F3D] mb-1.5">
                Talent Category *
              </label>
              <div className="flex flex-wrap gap-2">
                {YOUNG_STAR_TALENT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTalentCategory(cat)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                      talentCategory === cat
                        ? 'bg-[#0E1F3D] text-[#D4AF37] border-[#0E1F3D]'
                        : 'bg-[#F8FAFC] text-[#0E1F3D] border-slate-200 hover:border-[#0E1F3D]/50'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                Your Relationship to the Learner *
              </label>
              <select
                value={creatorRelation}
                onChange={(e) =>
                  setCreatorRelation(e.target.value as YoungStarCreatorRelation)
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
              >
                {YOUNG_STAR_CREATOR_RELATIONS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section 2: Mandatory School Link */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#9A7814] shrink-0" />
              <h3 className="font-display font-bold text-sm text-[#0E1F3D]">
                2. Mandatory School Link (For Official Verification)
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              Links this Young Star directly to their school&apos;s SchoolStage page under <strong>Our Rising Stars</strong> and notifies the school principal/coordinator.
            </p>

            {schoolPages.length > 0 && (
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Quick-Link Existing SchoolStage School (optional)
                </label>
                <select
                  value={selectedSchoolId}
                  onChange={(e) => handleSelectExistingSchool(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
                >
                  <option value="">Type a school below or pick an existing school…</option>
                  {schoolPages.map((pg) => (
                    <option key={pg.id} value={pg.id}>
                      {pg.name} ({pg.location})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                Exact School Name *
              </label>
              <input
                type="text"
                required
                value={schoolName}
                onChange={(e) => {
                  setSchoolName(e.target.value);
                  const matched = schoolPages.find(
                    (s) => s.name.trim().toLowerCase() === e.target.value.trim().toLowerCase()
                  );
                  setSelectedSchoolId(matched ? matched.id : '');
                }}
                placeholder="e.g. Khayelitsha High School"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Province *
                </label>
                <select
                  required
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
                >
                  {SA_PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Area / Township *
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={areaOrTownship}
                    onChange={(e) => setAreaOrTownship(e.target.value)}
                    placeholder="e.g. Khayelitsha, Soweto, Umlazi"
                    className="w-full min-h-[44px] pl-9 pr-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 3: Showcase Story & Media */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <h3 className="font-display font-bold text-sm text-[#0E1F3D]">
              3. Talent Showcase Story &amp; Highlights
            </h3>

            <div>
              <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                Talent Headline
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="e.g. U15 Midfielder & District Athletics Champion"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                About the Learner&apos;s Gift
              </label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Share their talent, dedication, community impact, and support they need (equipment, trials, mentorship, bursary)..."
                className="w-full p-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                Awards, Trials or Milestones (optional)
              </label>
              <input
                type="text"
                value={achievements}
                onChange={(e) => setAchievements(e.target.value)}
                placeholder="e.g. District Science Expo Gold · Top Goalscorer 2026"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
              />
            </div>

            {/* Optional Media */}
            <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-[#0E1F3D]">
                  Showcase Photo or Highlight Clip (optional)
                </span>
                <div className="flex items-center gap-2">
                  <label className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 hover:border-[#0E1F3D] text-xs font-bold text-[#0E1F3D] inline-flex items-center gap-1.5 cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    <span>Upload File</span>
                    <input
                      type="file"
                      accept="image/*,video/*"
                      onChange={handleUploadMedia}
                      className="sr-only"
                    />
                  </label>
                  {mediaType !== 'none' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMediaType('none');
                        setMediaUrl('');
                        setMediaCaption('');
                      }}
                      className="min-h-[38px] px-2.5 rounded-xl text-xs font-bold text-rose-700 hover:bg-rose-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {PRESET_STAR_MEDIA.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => {
                      setMediaType(preset.mediaType);
                      setMediaUrl(preset.key);
                      setMediaCaption(preset.label);
                    }}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border ${
                      mediaUrl === preset.key
                        ? 'bg-[#0E1F3D] text-[#D4AF37] border-[#0E1F3D]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {preset.mediaType === 'video' ? (
                      <Video className="w-3 h-3" />
                    ) : (
                      <ImagePlus className="w-3 h-3" />
                    )}
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Section 4: Mandatory Guardian / School Consent Confirmation */}
          <div className="pt-4 border-t border-slate-100">
            <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={consentConfirmed}
                onChange={(e) => setConsentConfirmed(e.target.checked)}
                className="mt-0.5 w-5 h-5 rounded border-amber-400 text-[#0E1F3D] focus:ring-[#0E1F3D] shrink-0"
              />
              <span className="text-xs text-slate-800 leading-relaxed">
                <strong className="text-[#0E1F3D] block mb-0.5">
                  Guardian / School Consent Confirmation *
                </strong>
                I confirm that the learner&apos;s parent/guardian or school is aware of this Young Star Talent Page before publishing. All sponsorship, scouting, and mentorship inquiries will be routed safely through the Verified School Coordinator and Parent/Guardian to protect minors.
              </span>
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Starts as ⏳ Awaiting School Verification</span>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !consentConfirmed}
                className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? 'Publishing…' : 'Publish Young Star Page'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
