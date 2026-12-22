import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Award,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Globe,
  GraduationCap,
  Lock,
  MapPin,
  MessageCircle,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  OUTREACH_APPLICATION_STATUSES,
  OfficialPage,
  OfficialPagePost,
  OutreachApplicationStatus,
  SchoolOutreachApplication,
  SchoolPartnershipCard,
  SchoolPartnershipInterest,
  UserProfile,
  YoungStarPage,
} from '../types';
import {
  approveAndPublishCloudOutreach,
  createCloudOutreachApplication,
  ensureCloudSchoolDoc,
  submitCloudPartnershipInterest,
  subscribeCloudSchoolOutreach,
  subscribeCloudSchoolPartnershipInterests,
  subscribeCloudSchoolPartnerships,
  updateCloudOutreachApplication,
} from '../services/firebaseCloud';
import { UserAvatar } from './MediaArtwork';
import { YoungStarCard } from './YoungStarCard';
import { BrandSummaryAttachmentCard } from './BrandSummaryAttachmentCard';

type SchoolShowcaseTab = 'posts' | 'partnerships' | 'talent' | 'alumni' | 'outreach';

const OPPORTUNITY_TYPES = [
  'Learnership',
  'Internship',
  'Bursary',
  'Graduate Hiring',
  'Sports & Tournament Sponsorship',
  'Equipment & Startup Grant',
  'Career Talk / Workshop',
];

function getTodayYYYYMMDD(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addMonthsYYYYMMDD(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface SchoolShowcasePanelProps {
  page: OfficialPage;
  canManagePage: boolean;
  canSendOpportunity: boolean;
  currentUser: UserProfile;
  authSessionToken: string | null;
  cloudConnected: boolean;
  isFollowed: boolean;
  followingBusy: boolean;
  initialSubTab?: SchoolShowcaseTab;
  posts: OfficialPagePost[];
  youngStars: YoungStarPage[];
  directoryUsers: UserProfile[];
  canVerifyYoungStarAsSchool: boolean;
  starBusyAction: string | null;
  renderPostCard: (post: OfficialPagePost) => React.ReactNode;
  onBack: () => void;
  onToggleFollow: (page: OfficialPage, e?: React.MouseEvent) => void;
  onOpenPostComposer: () => void;
  onOpenSendOpportunity: (schoolId: string) => void;
  onNominateYoungStar: () => void;
  onToggleChampionYoungStar: (star: YoungStarPage) => Promise<void>;
  onRequestSchoolVerification: (star: YoungStarPage) => Promise<void>;
  onVerifyBySchool: (star: YoungStarPage) => Promise<void>;
  onEscalateToDoE: (star: YoungStarPage) => Promise<void>;
  onSendSafeYoungStarInquiry: (star: YoungStarPage, payload: any) => Promise<boolean>;
  onShareYoungStar: (star: YoungStarPage) => Promise<void>;
  onOpenSchoolRisingStars: (schoolId: string, schoolName: string) => void;
  onMessageAlumni?: (user: UserProfile) => void;
  onSchoolGroupUpdated?: (group: any) => void;
  onToast: (msg: string) => void;
}

export const SchoolShowcasePanel: React.FC<SchoolShowcasePanelProps> = ({
  page,
  canManagePage,
  canSendOpportunity,
  currentUser,
  authSessionToken,
  cloudConnected,
  isFollowed,
  followingBusy,
  initialSubTab = 'partnerships',
  posts,
  youngStars,
  directoryUsers,
  canVerifyYoungStarAsSchool,
  starBusyAction,
  renderPostCard,
  onBack,
  onToggleFollow,
  onOpenPostComposer,
  onOpenSendOpportunity,
  onNominateYoungStar,
  onToggleChampionYoungStar,
  onRequestSchoolVerification,
  onVerifyBySchool,
  onEscalateToDoE,
  onSendSafeYoungStarInquiry,
  onShareYoungStar,
  onOpenSchoolRisingStars,
  onMessageAlumni,
  onSchoolGroupUpdated,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<SchoolShowcaseTab>(initialSubTab);

  // Determine whether the signed-in user is a Verified School Coordinator for this school
  const isCoordinator = useMemo(() => {
    if (currentUser.role === 'Platform Moderator') return true;
    const isCreator =
      Boolean(page.createdByUid) && page.createdByUid === currentUser.id;
    if (isCreator) return true;

    const orgMatchByCode =
      Boolean(currentUser.organizationCode) &&
      currentUser.organizationCode?.trim().toUpperCase() ===
        page.organizationCode.trim().toUpperCase();
    const orgMatchByName =
      Boolean(currentUser.organizationName) &&
      (currentUser.organizationName!.trim().toLowerCase() === page.name.trim().toLowerCase() ||
        page.name.trim().toLowerCase().includes(currentUser.organizationName!.trim().toLowerCase()));

    if (
      currentUser.accountKind === 'org' &&
      Boolean(currentUser.verifiedOrgEmail) &&
      (orgMatchByCode || orgMatchByName)
    ) {
      return true;
    }
    if (currentUser.role === 'School Admin' && (orgMatchByCode || orgMatchByName || !currentUser.organizationName)) {
      return true;
    }
    return false;
  }, [currentUser, page]);

  // Showcase data state (Server + Cloud Firestore merged)
  const [serverPartnerships, setServerPartnerships] = useState<SchoolPartnershipCard[]>([]);
  const [cloudPartnerships, setCloudPartnerships] = useState<SchoolPartnershipCard[]>([]);
  const [serverOutreach, setServerOutreach] = useState<SchoolOutreachApplication[]>([]);
  const [cloudOutreach, setCloudOutreach] = useState<SchoolOutreachApplication[]>([]);
  const [serverInterests, setServerInterests] = useState<SchoolPartnershipInterest[]>([]);
  const [cloudInterests, setCloudInterests] = useState<SchoolPartnershipInterest[]>([]);
  const [loadingShowcase, setLoadingShowcase] = useState(true);

  // Coordinator Tracker UI state
  const [outreachStatusFilter, setOutreachStatusFilter] = useState<'All' | OutreachApplicationStatus>('All');
  const [showArchivedPartnerships, setShowArchivedPartnerships] = useState(false);

  // Express Interest / Parent Consent Modal state
  const [interestTarget, setInterestTarget] = useState<SchoolPartnershipCard | null>(null);
  const [learnerNameDraft, setLearnerNameDraft] = useState('');
  const [gradeDraft, setGradeDraft] = useState(currentUser.grade || 'Grade 11');
  const [guardianNameDraft, setGuardianNameDraft] = useState(currentUser.name);
  const [guardianPhoneDraft, setGuardianPhoneDraft] = useState(currentUser.phone || '');
  const [consentChecked, setConsentChecked] = useState(false);
  const [submittingInterest, setSubmittingInterest] = useState(false);
  const [submittedPartnershipIds, setSubmittedPartnershipIds] = useState<Record<string, boolean>>({});

  // "+ Log Approached Company" Modal state
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logCompanyName, setLogCompanyName] = useState('');
  const [logIndustry, setLogIndustry] = useState('');
  const [logContactPerson, setLogContactPerson] = useState('');
  const [logContactInfo, setLogContactInfo] = useState('');
  const [logOppType, setLogOppType] = useState(OPPORTUNITY_TYPES[0]);
  const [logTargetGrades, setLogTargetGrades] = useState('Grades 10–12');
  const [logDateApproached, setLogDateApproached] = useState(getTodayYYYYMMDD());
  const [logNotes, setLogNotes] = useState('');
  const [logStatus, setLogStatus] = useState<OutreachApplicationStatus>('Pending Response');
  const [savingLog, setSavingLog] = useState(false);

  // "Edit / Update Status" Modal state
  const [editingApp, setEditingApp] = useState<SchoolOutreachApplication | null>(null);
  const [editStatus, setEditStatus] = useState<OutreachApplicationStatus>('In Discussion');
  const [editContactPerson, setEditContactPerson] = useState('');
  const [editContactInfo, setEditContactInfo] = useState('');
  const [editOppType, setEditOppType] = useState('');
  const [editTargetGrades, setEditTargetGrades] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // "Approve & Publish to School" Modal state
  const [approvingApp, setApprovingApp] = useState<SchoolOutreachApplication | null>(null);
  const [approveSpots, setApproveSpots] = useState('20');
  const [approveStartDate, setApproveStartDate] = useState(getTodayYYYYMMDD());
  const [approveEndDate, setApproveEndDate] = useState(addMonthsYYYYMMDD(6));
  const [approvingSubmit, setApprovingSubmit] = useState(false);

  useEffect(() => {
    setActiveTab(initialSubTab);
  }, [page.id, initialSubTab]);

  useEffect(() => {
    if (!isCoordinator && activeTab === 'outreach') {
      setActiveTab('partnerships');
    }
  }, [isCoordinator, activeTab]);

  const fetchServerShowcase = async () => {
    setLoadingShowcase(true);
    try {
      const headers: Record<string, string> = {};
      if (authSessionToken) {
        headers.Authorization = `Bearer ${authSessionToken}`;
      }
      const res = await fetch(
        `/api/schools/${encodeURIComponent(page.id)}/showcase?coordinator=${isCoordinator ? '1' : '0'}`,
        { headers }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          partnerships?: SchoolPartnershipCard[];
          outreachApplications?: SchoolOutreachApplication[];
          interests?: SchoolPartnershipInterest[];
        };
        if (Array.isArray(data.partnerships)) setServerPartnerships(data.partnerships);
        if (Array.isArray(data.outreachApplications)) setServerOutreach(data.outreachApplications);
        if (Array.isArray(data.interests)) setServerInterests(data.interests);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingShowcase(false);
    }
  };

  useEffect(() => {
    void fetchServerShowcase();
  }, [page.id, isCoordinator, authSessionToken]);

  useEffect(() => {
    if (!cloudConnected) return;
    if (isCoordinator) {
      void ensureCloudSchoolDoc(page, true);
    }
    const unsubPart = subscribeCloudSchoolPartnerships(page.id, isCoordinator, setCloudPartnerships);
    const unsubOutreach = subscribeCloudSchoolOutreach(page.id, isCoordinator, setCloudOutreach);
    const unsubInt = subscribeCloudSchoolPartnershipInterests(
      page.id,
      isCoordinator,
      setCloudInterests
    );
    return () => {
      unsubPart();
      unsubOutreach();
      unsubInt();
    };
  }, [cloudConnected, page.id, isCoordinator]);

  const today = getTodayYYYYMMDD();

  const mergedPartnerships = useMemo(() => {
    const byId = new Map<string, SchoolPartnershipCard>();
    for (const p of [...cloudPartnerships, ...serverPartnerships]) {
      const isExpired = Boolean(p.endDate) && p.endDate < today;
      const effective: SchoolPartnershipCard = {
        ...p,
        status: p.status === 'archived' || isExpired ? 'archived' : 'active',
      };
      if (!byId.has(p.id)) {
        byId.set(p.id, effective);
      }
    }
    return Array.from(byId.values()).sort((a, b) =>
      (b.createdAtIso || b.createdAt || '').localeCompare(a.createdAtIso || a.createdAt || '')
    );
  }, [cloudPartnerships, serverPartnerships, today]);

  const activePartnerships = useMemo(
    () => mergedPartnerships.filter((p) => p.status === 'active' && (!p.endDate || p.endDate >= today)),
    [mergedPartnerships, today]
  );

  const archivedPartnerships = useMemo(
    () => mergedPartnerships.filter((p) => p.status === 'archived' || (Boolean(p.endDate) && p.endDate < today)),
    [mergedPartnerships, today]
  );

  const mergedOutreach = useMemo(() => {
    const byId = new Map<string, SchoolOutreachApplication>();
    for (const item of [...cloudOutreach, ...serverOutreach]) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
    return Array.from(byId.values()).sort((a, b) =>
      (b.updatedAtIso || b.updatedAt || '').localeCompare(a.updatedAtIso || a.updatedAt || '')
    );
  }, [cloudOutreach, serverOutreach]);

  const filteredOutreach = useMemo(() => {
    if (outreachStatusFilter === 'All') return mergedOutreach;
    return mergedOutreach.filter((item) => item.status === outreachStatusFilter);
  }, [mergedOutreach, outreachStatusFilter]);

  const mergedInterests = useMemo(() => {
    const byId = new Map<string, SchoolPartnershipInterest>();
    for (const item of [...cloudInterests, ...serverInterests]) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
    return Array.from(byId.values());
  }, [cloudInterests, serverInterests]);

  // Alumni grouped by Graduation Year
  const alumniGroups = useMemo(() => {
    const targetSchoolLower = page.name.trim().toLowerCase();
    const altInstLower = (page.institutionName || '').trim().toLowerCase();
    const matchesSchool = (val?: string) => {
      if (!val) return false;
      const lower = val.trim().toLowerCase();
      return (
        lower === targetSchoolLower ||
        lower.includes(targetSchoolLower) ||
        targetSchoolLower.includes(lower) ||
        (Boolean(altInstLower) && (lower === altInstLower || lower.includes(altInstLower)))
      );
    };

    const grouped = new Map<string, { year: string; members: UserProfile[] }>();
    for (const user of directoryUsers) {
      let matchedYear: string | null = null;
      if (Array.isArray(user.educationHistory)) {
        const hit = user.educationHistory.find((entry) => matchesSchool(entry.schoolName));
        if (hit) {
          matchedYear = (hit.year || '').trim() || 'Community Alumni';
        }
      }
      if (!matchedYear && matchesSchool(user.schoolName)) {
        matchedYear = (user.graduationYear || '').trim() || 'Community Alumni';
      }
      if (!matchedYear) continue;

      const bucket = grouped.get(matchedYear) || { year: matchedYear, members: [] };
      if (!bucket.members.some((m) => m.id === user.id)) {
        bucket.members.push(user);
      }
      grouped.set(matchedYear, bucket);
    }

    return Array.from(grouped.values()).sort((a, b) => {
      const aNum = /^\d{4}$/.test(a.year) ? Number(a.year) : -1;
      const bNum = /^\d{4}$/.test(b.year) ? Number(b.year) : -1;
      return bNum - aNum;
    });
  }, [directoryUsers, page.name, page.institutionName]);

  const handleSubmitInterest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interestTarget) return;
    if (!consentChecked) {
      onToast('Please confirm guardian/parent consent before submitting.');
      return;
    }
    setSubmittingInterest(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authSessionToken) headers.Authorization = `Bearer ${authSessionToken}`;
      const res = await fetch(
        `/api/schools/${encodeURIComponent(page.id)}/partnerships/${encodeURIComponent(interestTarget.id)}/interest`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            learnerName: learnerNameDraft.trim(),
            grade: gradeDraft.trim(),
            guardianName: guardianNameDraft.trim(),
            guardianPhone: guardianPhoneDraft.trim(),
            consentConfirmed: true,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        interest?: SchoolPartnershipInterest;
        error?: string;
      };
      if (!res.ok) {
        onToast(data.error || 'Could not submit parent consent.');
        return;
      }

      if (cloudConnected) {
        await submitCloudPartnershipInterest({
          id: data.interest?.id,
          schoolId: page.id,
          partnershipId: interestTarget.id,
          companyName: interestTarget.companyName,
          learnerName: learnerNameDraft.trim(),
          grade: gradeDraft.trim(),
          guardianName: guardianNameDraft.trim(),
          guardianPhone: guardianPhoneDraft.trim(),
        }).catch(() => null);
      }

      if (data.interest) {
        setServerInterests((prev) => [data.interest!, ...prev]);
      }
      setSubmittedPartnershipIds((prev) => ({ ...prev, [interestTarget.id]: true }));
      onToast(
        `Interest & parent consent submitted for ${interestTarget.companyName} (${interestTarget.opportunityType}).`
      );
      setInterestTarget(null);
      setLearnerNameDraft('');
      setConsentChecked(false);
    } catch {
      onToast('Network error submitting interest.');
    } finally {
      setSubmittingInterest(false);
    }
  };

  const handleCreateLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCoordinator) return;
    setSavingLog(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authSessionToken) headers.Authorization = `Bearer ${authSessionToken}`;
      const res = await fetch(`/api/schools/${encodeURIComponent(page.id)}/outreach`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          companyName: logCompanyName.trim(),
          industryType: logIndustry.trim() || 'Corporate Partner',
          contactPerson: logContactPerson.trim(),
          contactEmailOrPhone: logContactInfo.trim(),
          opportunityType: logOppType,
          targetGrades: logTargetGrades.trim() || 'Grades 10–12',
          dateApproached: logDateApproached,
          notes: logNotes.trim(),
          status: logStatus,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        application?: SchoolOutreachApplication;
        error?: string;
      };
      if (!res.ok || !data.application) {
        onToast(data.error || 'Could not save company outreach entry.');
        return;
      }

      if (cloudConnected) {
        await ensureCloudSchoolDoc(page, true);
        await createCloudOutreachApplication({
          id: data.application.id,
          schoolId: page.id,
          schoolName: page.name,
          companyName: data.application.companyName,
          industryType: data.application.industryType,
          contactPerson: data.application.contactPerson,
          contactEmailOrPhone: data.application.contactEmailOrPhone,
          opportunityType: data.application.opportunityType,
          targetGrades: data.application.targetGrades,
          dateApproached: data.application.dateApproached,
          notes: data.application.notes,
          status: data.application.status,
          source: 'coordinator_outreach',
        }).catch(() => null);
      }

      setServerOutreach((prev) => [data.application!, ...prev.filter((a) => a.id !== data.application!.id)]);
      setLogModalOpen(false);
      setLogCompanyName('');
      setLogIndustry('');
      setLogContactPerson('');
      setLogContactInfo('');
      setLogNotes('');
      onToast(`Logged outreach to ${data.application.companyName} in Coordinator Tracker.`);
    } catch {
      onToast('Network error logging outreach.');
    } finally {
      setSavingLog(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApp) return;
    setSavingEdit(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authSessionToken) headers.Authorization = `Bearer ${authSessionToken}`;
      const res = await fetch(
        `/api/schools/${encodeURIComponent(page.id)}/outreach/${encodeURIComponent(editingApp.id)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            status: editStatus,
            contactPerson: editContactPerson.trim(),
            contactEmailOrPhone: editContactInfo.trim(),
            opportunityType: editOppType.trim(),
            targetGrades: editTargetGrades.trim(),
            notes: editNotes.trim(),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        application?: SchoolOutreachApplication;
        error?: string;
      };
      if (!res.ok || !data.application) {
        onToast(data.error || 'Could not update outreach application.');
        return;
      }

      if (cloudConnected) {
        await updateCloudOutreachApplication(page.id, editingApp.id, {
          status: editStatus,
          contactPerson: editContactPerson.trim(),
          contactEmailOrPhone: editContactInfo.trim(),
          opportunityType: editOppType.trim(),
          targetGrades: editTargetGrades.trim(),
          notes: editNotes.trim(),
        }).catch(() => null);
      }

      setServerOutreach((prev) =>
        prev.map((item) => (item.id === editingApp.id ? data.application! : item))
      );
      setEditingApp(null);
      onToast(`Updated ${data.application.companyName} status to "${editStatus}".`);
    } catch {
      onToast('Network error updating outreach entry.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleApproveAndPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvingApp) return;
    if (approveEndDate < approveStartDate) {
      onToast('End Date must be on or after the Start Date.');
      return;
    }
    const spotsNum = Math.max(1, Math.min(10000, Math.trunc(Number(approveSpots) || 1)));
    setApprovingSubmit(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authSessionToken) headers.Authorization = `Bearer ${authSessionToken}`;
      const res = await fetch(
        `/api/schools/${encodeURIComponent(page.id)}/outreach/${encodeURIComponent(approvingApp.id)}/approve`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            learnerSpots: spotsNum,
            startDate: approveStartDate,
            endDate: approveEndDate,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        partnership?: SchoolPartnershipCard;
        application?: SchoolOutreachApplication;
        announcedGroup?: any;
        error?: string;
      };
      if (!res.ok || !data.partnership) {
        onToast(data.error || 'Could not approve and publish partnership.');
        return;
      }

      if (cloudConnected) {
        await ensureCloudSchoolDoc(page, true);
        await approveAndPublishCloudOutreach({
          schoolId: page.id,
          schoolName: page.name,
          application: approvingApp,
          learnerSpots: spotsNum,
          startDate: approveStartDate,
          endDate: approveEndDate,
          publishedByName: currentUser.name,
          partnershipId: data.partnership.id,
        }).catch(() => null);
      }

      if (data.application) {
        setServerOutreach((prev) =>
          prev.map((item) => (item.id === approvingApp.id ? data.application! : item))
        );
      }
      setServerPartnerships((prev) => [
        data.partnership!,
        ...prev.filter((p) => p.id !== data.partnership!.id),
      ]);
      if (data.announcedGroup && onSchoolGroupUpdated) {
        onSchoolGroupUpdated(data.announcedGroup);
      }

      onToast(
        `Approved & published ${data.partnership.companyName} to ${page.name} and announced in school chat!`
      );
      setApprovingApp(null);
      setActiveTab('partnerships');
    } catch {
      onToast('Network error approving partnership.');
    } finally {
      setApprovingSubmit(false);
    }
  };

  const categoryBadge = page.institutionCategory || (page.pageType === 'university_department' ? 'University' : 'High School');
  const countryLabel = page.country || 'South Africa';
  const provinceCityLabel = page.provinceCity || page.location || 'South Africa';
  const tournaments = page.tournaments || [];

  const isCompanyOrDepartment =
    page.category === 'Company' ||
    page.category === 'Department' ||
    page.pageType === 'company' ||
    page.pageType === 'university_department' ||
    page.type === 'Company' ||
    page.type === 'University / College';

  if (isCompanyOrDepartment) {
    const pageCategory =
      page.category ||
      (page.pageType === 'company' || page.type === 'Company' ? 'Company' : 'Department');
    return (
      <div className="space-y-4">
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div
            className="h-44 sm:h-60 bg-slate-200 bg-cover bg-center"
            style={page.coverUrl ? { backgroundImage: `url("${page.coverUrl}")` } : undefined}
            role="img"
            aria-label={`${page.name} cover photo`}
          />
          <div className="px-5 pb-5">
            <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex items-end gap-3">
                {page.logoUrl ? (
                  <img
                    src={page.logoUrl}
                    alt={`${page.name} logo`}
                    className="h-24 w-24 rounded-2xl border-4 border-white bg-white object-cover shadow"
                  />
                ) : (
                  <div className="h-24 w-24 rounded-2xl border-4 border-white bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shadow">
                    <Building2 className="h-9 w-9" />
                  </div>
                )}
                <div className="pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0E1F3D]">
                      {page.officialName || page.name}
                    </h1>
                    {page.verified && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-700">
                        <CheckCircle2 className="h-4 w-4" /> Verified
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-600">
                    {pageCategory} · {page.followersCount.toLocaleString()} followers
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={followingBusy}
                  onClick={(e) => onToggleFollow(page, e)}
                  className={`min-h-10 rounded-xl px-4 text-xs font-bold ${
                    isFollowed
                      ? 'border border-slate-200 bg-slate-100 text-slate-800'
                      : 'bg-[#0E1F3D] text-white'
                  }`}
                >
                  {isFollowed ? 'Following' : 'Follow'}
                </button>
                {canManagePage && (
                  <button
                    type="button"
                    onClick={onOpenPostComposer}
                    className="min-h-10 rounded-xl bg-[#0E1F3D] px-4 text-xs font-bold text-white"
                  >
                    Post Update
                  </button>
                )}
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-10 rounded-xl border border-slate-200 px-4 text-xs font-bold text-[#0E1F3D]"
                >
                  Back to Pages
                </button>
              </div>
            </div>
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h2 className="font-bold text-sm text-[#0E1F3D]">About</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">
                {page.description || page.tagline}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                {page.registrationOrEmisNumber || page.registrationId}
                {page.verifiedDomain ? ` · ${page.verifiedDomain}` : ''}
                {page.location ? ` · ${page.location}` : ''}
              </p>
            </div>
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="px-1 font-bold text-sm text-[#0E1F3D]">Posts</h2>
          {posts.length ? (
            posts.map((post) => renderPostCard(post))
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              No posts yet.
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Official School Header Card */}
      <section className="bg-white rounded-3xl border border-[#0E1F3D]/20 overflow-hidden shadow-sm">
        <div
          className="h-36 sm:h-48 bg-slate-200 bg-cover bg-center"
          style={page.coverUrl ? { backgroundImage: `url("${page.coverUrl}")` } : undefined}
          role="img"
          aria-label={`${page.name} cover photo`}
        />
        <div className="bg-[#0E1F3D] text-white p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Schools Feed</span>
            </button>

            <div className="flex items-center gap-2 flex-wrap">
              {canSendOpportunity && <button
                type="button"
                onClick={() => onOpenSendOpportunity(page.id)}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Building2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Send Opportunity</span>
              </button>}
              {canManagePage && (
                <button
                  type="button"
                  onClick={onOpenPostComposer}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Post Update</span>
                </button>
              )}
              <button
                type="button"
                disabled={followingBusy}
                onClick={(e) => onToggleFollow(page, e)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  isFollowed
                    ? 'bg-emerald-500 text-white'
                    : 'bg-white text-[#0E1F3D] hover:bg-slate-100'
                }`}
              >
                {isFollowed ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                <span>{isFollowed ? 'Following' : 'Follow'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-[#0E1F3D] text-[11px] font-bold uppercase tracking-wide">
                  {categoryBadge}
                </span>
                {page.verified && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-300/40 text-emerald-100 text-[11px] font-bold">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Verified School</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-slate-100 text-[11px] font-semibold">
                  <Globe className="w-3 h-3 text-[#D4AF37]" />
                  <span>{countryLabel}</span>
                </span>
              </div>

              <div className="flex items-center gap-3">
                {page.logoUrl && (
                  <img
                    src={page.logoUrl}
                    alt={`${page.name} logo`}
                    className="h-14 w-14 rounded-xl border-2 border-white bg-white object-cover"
                  />
                )}
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                  {page.officialName || page.name}
                </h1>
              </div>

              <div className="flex items-center gap-3 flex-wrap text-xs text-slate-200">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>{provinceCityLabel}</span>
                </span>
                {page.departmentName && <span>· {page.departmentName}</span>}
                <span className="inline-flex items-center gap-1 font-mono-tabular">
                  <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>{page.followersCount.toLocaleString()} followers</span>
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-200 max-w-3xl leading-relaxed">
                {page.description}
              </p>
            </div>
          </div>
        </div>

        {/* School Showcase Navigation Tabs */}
        <div className="px-4 py-3 bg-[#F8FAFC] border-t border-slate-200 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('posts')}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'posts'
                ? 'bg-[#0E1F3D] text-[#D4AF37]'
                : 'bg-white border border-slate-200 text-[#0E1F3D] hover:border-[#0E1F3D]'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Posts ({posts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('partnerships')}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'partnerships'
                ? 'bg-[#0E1F3D] text-[#D4AF37]'
                : 'bg-white border border-slate-200 text-[#0E1F3D] hover:border-[#0E1F3D]'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Approved Partnerships ({activePartnerships.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('talent')}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'talent'
                ? 'bg-[#0E1F3D] text-[#D4AF37]'
                : 'bg-white border border-slate-200 text-[#0E1F3D] hover:border-[#0E1F3D]'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>
              Student Talent &amp; Sports ({youngStars.length + tournaments.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('alumni')}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'alumni'
                ? 'bg-[#0E1F3D] text-[#D4AF37]'
                : 'bg-white border border-slate-200 text-[#0E1F3D] hover:border-[#0E1F3D]'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Alumni &amp; Heritage</span>
          </button>

          {isCoordinator && (
            <button
              type="button"
              onClick={() => setActiveTab('outreach')}
              className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === 'outreach'
                  ? 'bg-[#0E1F3D] text-[#D4AF37]'
                  : 'bg-amber-50 border border-[#D4AF37] text-[#0E1F3D] hover:bg-amber-100'
              }`}
            >
              <Lock className="w-3.5 h-3.5 text-[#9A7814]" />
              <span>Outreach &amp; Pending Deals ({mergedOutreach.length})</span>
            </button>
          )}
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
        <h2 className="font-display font-bold text-sm text-[#0E1F3D]">About</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-700">
          {page.description || page.tagline}
        </p>
        <p className="mt-2 text-xs text-slate-500">
          {page.registrationOrEmisNumber || page.registrationId}
          {page.verifiedDomain ? ` · ${page.verifiedDomain}` : ''}
          {page.location ? ` · ${page.location}` : ''}
        </p>
      </section>

      {activeTab === 'posts' && (
        <section className="space-y-3">
          {posts.length ? (
            posts.map((post) => renderPostCard(post))
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              No posts yet.
            </div>
          )}
        </section>
      )}

      {/* TAB 1: PUBLIC APPROVED PARTNERSHIPS (Active & Non-Expired Only) */}
      {activeTab === 'partnerships' && (
        <section className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div>
              <h2 className="font-display font-bold text-base sm:text-lg text-[#0E1F3D]">
                Official Approved Partnerships
              </h2>
              <p className="text-xs text-slate-600">
                Active corporate learnerships, bursaries, grants, and sponsorships approved by{' '}
                {page.name}. Expired deals automatically archive after their End Date.
              </p>
            </div>
            {canSendOpportunity && <button
              type="button"
              onClick={() => onOpenSendOpportunity(page.id)}
              className="min-h-[42px] px-4 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Company? Send Opportunity</span>
            </button>}
          </div>

          {loadingShowcase && activePartnerships.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-xs font-semibold text-slate-500">
              Loading approved partnerships…
            </div>
          ) : activePartnerships.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 shadow-sm">
              <Briefcase className="w-8 h-8 text-[#D4AF37] mx-auto" />
              <h3 className="font-display font-bold text-base text-[#0E1F3D]">
                No Active Partnerships Listed Right Now
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                Companies can send learnerships, bursaries, or equipment sponsorship offers directly
                to {page.name}&apos;s school coordinator for review and approval.
              </p>
              {canSendOpportunity && <button
                type="button"
                onClick={() => onOpenSendOpportunity(page.id)}
                className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Building2 className="w-4 h-4" />
                <span>Send Opportunity to {page.name}</span>
              </button>}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activePartnerships.map((card) => {
                const alreadySubmitted = Boolean(submittedPartnershipIds[card.id]);
                return (
                  <article
                    key={card.id}
                    className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#9A7814]">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Official School Partnership</span>
                          </span>
                          <h3 className="font-display font-bold text-lg text-[#0E1F3D] mt-0.5 leading-snug">
                            {card.companyName}
                          </h3>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-bold whitespace-nowrap shrink-0">
                          Valid Until {card.endDate}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 text-xs bg-[#F8FAFC] border border-slate-200 rounded-2xl p-3">
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">
                            Opportunity Type
                          </p>
                          <p className="font-bold text-[#0E1F3D] mt-0.5">{card.opportunityType}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">
                            Target Grades
                          </p>
                          <p className="font-bold text-[#0E1F3D] mt-0.5">{card.targetGrades}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">
                            Learner Spots
                          </p>
                          <p className="font-bold font-mono-tabular text-[#0E1F3D] mt-0.5">
                            {card.learnerSpots} spots
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">
                            Start Date
                          </p>
                          <p className="font-bold font-mono-tabular text-[#0E1F3D] mt-0.5">
                            {card.startDate}
                          </p>
                        </div>
                      </div>

                      {card.notes && (
                        <p className="text-xs text-slate-700 leading-relaxed">{card.notes}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setInterestTarget(card);
                        setGuardianNameDraft(currentUser.name);
                        setGuardianPhoneDraft(currentUser.phone || '');
                        setConsentChecked(false);
                      }}
                      className={`w-full min-h-[44px] px-4 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
                        alreadySubmitted
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                          : 'bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37]'
                      }`}
                    >
                      {alreadySubmitted ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>Interest Registered · Submit Another Learner</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>Express Interest / Parent Consent</span>
                        </>
                      )}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: PUBLIC STUDENT TALENT & SPORTS */}
      {activeTab === 'talent' && (
        <section className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div>
              <h2 className="font-display font-bold text-base sm:text-lg text-[#0E1F3D]">
                Student Talent, Rising Stars &amp; School Tournaments
              </h2>
              <p className="text-xs text-slate-600">
                Verified student highlights and upcoming inter-school competitions at {page.name}.
              </p>
            </div>
            <button
              type="button"
              onClick={onNominateYoungStar}
              className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nominate Young Star</span>
            </button>
          </div>

          {tournaments.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 px-1">
                Upcoming School Tournaments ({tournaments.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {tournaments.map((trn) => (
                  <article
                    key={trn.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A7814] inline-flex items-center gap-1">
                          <Trophy className="w-3.5 h-3.5" />
                          <span>{trn.sportOrDiscipline}</span>
                        </span>
                        <h4 className="font-display font-bold text-base text-[#0E1F3D] mt-0.5">
                          {trn.title}
                        </h4>
                      </div>
                      {trn.sponsorOrHost && (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold shrink-0">
                          {trn.sponsorOrHost}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 space-y-1">
                      <p className="flex items-center gap-1.5 font-semibold text-[#0E1F3D]">
                        <CalendarClock className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                        <span>{trn.eventDate}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{trn.venue}</span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Participating: {trn.participatingSchools}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {youngStars.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-7 text-center space-y-3 shadow-sm">
              <Sparkles className="w-8 h-8 text-[#D4AF37] mx-auto" />
              <h3 className="font-display font-bold text-base text-[#0E1F3D]">
                No Verified Student Highlights Yet
              </h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Parents, coaches, and teachers can showcase gifted athletes, coders, musicians, and
                scholars at {page.name}.
              </p>
              <button
                type="button"
                onClick={onNominateYoungStar}
                className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>+ Nominate Young Star</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {youngStars.map((star) => (
                <YoungStarCard
                  key={star.id}
                  star={star}
                  canVerifyAsSchool={canVerifyYoungStarAsSchool}
                  busyAction={starBusyAction}
                  onOpenSchoolPage={onOpenSchoolRisingStars}
                  onToggleChampion={onToggleChampionYoungStar}
                  onRequestSchoolVerification={onRequestSchoolVerification}
                  onVerifyBySchool={onVerifyBySchool}
                  onEscalateToDoE={onEscalateToDoE}
                  onSendSafeInquiry={onSendSafeYoungStarInquiry}
                  onShare={onShareYoungStar}
                />
              ))}
            </div>
          )}

        </section>
      )}

      {/* TAB 3: PUBLIC ALUMNI & HERITAGE */}
      {activeTab === 'alumni' && (
        <section className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-2 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9A7814]">
              <Award className="w-4 h-4" />
              <span>School Heritage &amp; Alumni Network</span>
            </div>
            <h2 className="font-display font-bold text-lg text-[#0E1F3D]">{page.name}</h2>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{page.description}</p>
            <div className="flex flex-wrap gap-2 pt-1 text-xs">
              <span className="px-3 py-1 rounded-xl bg-[#F8FAFC] border border-slate-200 font-semibold text-[#0E1F3D]">
                Category: {categoryBadge}
              </span>
              <span className="px-3 py-1 rounded-xl bg-[#F8FAFC] border border-slate-200 font-semibold text-[#0E1F3D]">
                Region: {provinceCityLabel}, {countryLabel}
              </span>
            </div>
          </div>

          {alumniGroups.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-2 shadow-sm">
              <GraduationCap className="w-8 h-8 text-[#D4AF37] mx-auto" />
              <h3 className="font-display font-bold text-base text-[#0E1F3D]">
                No Alumni Registered Under This School Yet
              </h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Members who add {page.name} and their Graduation Year in Profile Settings appear
                here automatically, grouped by Class Year.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {alumniGroups.map((grp) => (
                <div
                  key={grp.year}
                  className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <h3 className="font-display font-bold text-base text-[#0E1F3D]">
                      {/^\d{4}$/.test(grp.year) ? `Class of ${grp.year}` : grp.year}
                    </h3>
                    <span className="text-xs font-mono-tabular font-bold text-[#9A7814]">
                      {grp.members.length} {grp.members.length === 1 ? 'member' : 'members'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {grp.members.map((member) => (
                      <div
                        key={member.id}
                        className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            avatarKey={member.avatarKey}
                            name={member.name}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-[#0E1F3D] truncate">
                              {member.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {member.educationLevel || member.role}
                              {member.graduationYear ? ` · ${member.graduationYear}` : ''}
                            </p>
                          </div>
                        </div>
                        {onMessageAlumni && member.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() => onMessageAlumni(member)}
                            className="min-h-[38px] px-3 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1 shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Message</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: PRIVATE COORDINATOR TRACKER ("Outreach & Pending Deals") */}
      {activeTab === 'outreach' && isCoordinator && (
        <section className="space-y-4">
          {/* Coordinator Banner */}
          <div className="bg-white rounded-3xl border border-[#D4AF37] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9A7814]">
                <Lock className="w-3.5 h-3.5" />
                <span>Private School Coordinator Workspace</span>
              </div>
              <h2 className="font-display font-bold text-lg text-[#0E1F3D]">
                Company Outreach &amp; Pending Partnership Deals
              </h2>
              <p className="text-xs text-slate-600 max-w-2xl">
                Track every company your school approaches alongside incoming company offers. Approve
                confirmed partnerships to publish them publicly and notify the school chat.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLogModalOpen(true)}
              className="min-h-[44px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>+ Log Approached Company</span>
            </button>
          </div>

          {/* Official Brand & Company Summary Attachment Tool */}
          <BrandSummaryAttachmentCard page={page} onToast={onToast} />

          {/* Status Filter Pills */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center gap-1.5 overflow-x-auto">
            {(['All', ...OUTREACH_APPLICATION_STATUSES] as const).map((statusOpt) => {
              const count =
                statusOpt === 'All'
                  ? mergedOutreach.length
                  : mergedOutreach.filter((a) => a.status === statusOpt).length;
              return (
                <button
                  key={statusOpt}
                  type="button"
                  onClick={() => setOutreachStatusFilter(statusOpt)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                    outreachStatusFilter === statusOpt
                      ? 'bg-[#0E1F3D] text-[#D4AF37]'
                      : 'bg-[#F8FAFC] border border-slate-200 text-[#0E1F3D]'
                  }`}
                >
                  {statusOpt} ({count})
                </button>
              );
            })}
          </div>

          {/* Pending Applications & Outreach List */}
          {filteredOutreach.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3">
              <Building2 className="w-8 h-8 text-[#D4AF37] mx-auto" />
              <h3 className="font-display font-bold text-base text-[#0E1F3D]">
                No Company Outreach Records in This Status
              </h3>
              <button
                type="button"
                onClick={() => setLogModalOpen(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>+ Log Approached Company</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOutreach.map((app) => {
                const statusColors: Record<OutreachApplicationStatus, string> = {
                  'Pending Response': 'bg-amber-50 border-amber-300 text-amber-900',
                  'In Discussion': 'bg-sky-50 border-sky-300 text-sky-900',
                  Approved: 'bg-emerald-50 border-emerald-300 text-emerald-900',
                  Closed: 'bg-slate-100 border-slate-300 text-slate-700',
                };
                return (
                  <article
                    key={app.id}
                    className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-sm"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display font-bold text-base sm:text-lg text-[#0E1F3D]">
                            {app.companyName}
                          </h3>
                          <span
                            className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${statusColors[app.status]}`}
                          >
                            {app.status}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-[10px] font-bold text-slate-600">
                            {app.source === 'company_offer'
                              ? 'Incoming Company Offer'
                              : 'School Outreach'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          {app.industryType ? `${app.industryType} · ` : ''}
                          <strong>{app.opportunityType}</strong> · Target:{' '}
                          {app.targetGrades || 'All Grades'}
                        </p>
                      </div>

                      <span className="text-[11px] font-mono-tabular text-slate-500 shrink-0">
                        Date: {app.dateApproached}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-[#F8FAFC] border border-slate-200 rounded-2xl p-3">
                      <div>
                        <span className="font-bold text-[#0E1F3D]">Contact Person:</span>{' '}
                        {app.contactPerson}
                      </div>
                      <div>
                        <span className="font-bold text-[#0E1F3D]">Email / Phone:</span>{' '}
                        <span className="font-mono-tabular">{app.contactEmailOrPhone}</span>
                      </div>
                      {((app.learnerSpots ?? 0) > 0 || app.startDate || app.endDate) && (
                        <div className="sm:col-span-2 text-slate-700">
                          <span className="font-bold text-[#0E1F3D]">Proposed Terms:</span>{' '}
                          {(app.learnerSpots ?? 0) > 0 ? `${app.learnerSpots} spots` : 'Spots TBD'}
                          {app.startDate ? ` · Start ${app.startDate}` : ''}
                          {app.endDate ? ` · Valid Until ${app.endDate}` : ''}
                        </div>
                      )}
                    </div>

                    {app.notes && (
                      <p className="text-xs text-slate-700 leading-relaxed">{app.notes}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingApp(app);
                          setEditStatus(app.status);
                          setEditContactPerson(app.contactPerson);
                          setEditContactInfo(app.contactEmailOrPhone);
                          setEditOppType(app.opportunityType);
                          setEditTargetGrades(app.targetGrades);
                          setEditNotes(app.notes);
                        }}
                        className="min-h-[42px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0E1F3D] inline-flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit / Update Status</span>
                      </button>

                      {app.status !== 'Approved' && (
                        <button
                          type="button"
                          onClick={() => {
                            setApprovingApp(app);
                            setApproveSpots(
                              String((app.learnerSpots ?? 0) > 0 ? app.learnerSpots : 20)
                            );
                            setApproveStartDate(app.startDate || getTodayYYYYMMDD());
                            setApproveEndDate(app.endDate || addMonthsYYYYMMDD(6));
                          }}
                          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Approve &amp; Publish to School</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Parent Consent / Learner Interest Submissions */}
          {mergedInterests.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3">
              <h3 className="font-display font-bold text-sm sm:text-base text-[#0E1F3D]">
                Learner Interest &amp; Parent Consent Submissions ({mergedInterests.length})
              </h3>
              <div className="space-y-2">
                {mergedInterests.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#0E1F3D]">
                        {item.learnerName} ({item.grade}) → {item.companyName}
                      </p>
                      <p className="text-slate-600">
                        Guardian: {item.guardianName} ·{' '}
                        <span className="font-mono-tabular">{item.guardianPhone}</span>
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                      Consent Signed
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Collapsible Archived / Expired Partnerships */}
          {archivedPartnerships.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowArchivedPartnerships((v) => !v)}
                className="w-full min-h-[48px] px-5 py-3 flex items-center justify-between text-xs font-bold text-[#0E1F3D] hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2">
                  <Archive className="w-4 h-4 text-slate-500" />
                  <span>
                    Archived / Expired Partnerships ({archivedPartnerships.length})
                  </span>
                </span>
                {showArchivedPartnerships ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {showArchivedPartnerships && (
                <div className="px-5 pb-4 space-y-2 border-t border-slate-100 pt-3">
                  {archivedPartnerships.map((arch) => (
                    <div
                      key={arch.id}
                      className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-800">
                          {arch.companyName} — {arch.opportunityType}
                        </p>
                        <p className="text-slate-500">
                          {arch.targetGrades} · {arch.learnerSpots} spots · {arch.startDate} to{' '}
                          {arch.endDate}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-bold">
                        Archived (Ended {arch.endDate})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* MODAL: Express Interest / Parent Consent */}
      {interestTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Express Interest and Parent Consent"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  {interestTarget.companyName}
                </p>
                <h3 className="font-display font-bold text-base">
                  Express Interest / Parent Consent
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInterestTarget(null)}
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitInterest} className="p-5 space-y-3.5">
              <p className="text-xs text-slate-600">
                Applying for <strong>{interestTarget.opportunityType}</strong> ({interestTarget.targetGrades}) at{' '}
                <strong>{page.name}</strong>.
              </p>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Learner Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={learnerNameDraft}
                  onChange={(e) => setLearnerNameDraft(e.target.value)}
                  placeholder="Full name of learner"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Current Grade / Level *
                </label>
                <input
                  type="text"
                  required
                  value={gradeDraft}
                  onChange={(e) => setGradeDraft(e.target.value)}
                  placeholder="e.g. Grade 11"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Parent / Guardian Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={guardianNameDraft}
                  onChange={(e) => setGuardianNameDraft(e.target.value)}
                  placeholder="Parent or guardian name"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Guardian Contact Phone *
                </label>
                <input
                  type="tel"
                  required
                  value={guardianPhoneDraft}
                  onChange={(e) => setGuardianPhoneDraft(e.target.value)}
                  placeholder="+27 82 000 0000"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono-tabular focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0E1F3D]"
                />
                <span>
                  I confirm parent/guardian consent under POPIA for {page.name} to review this
                  learner&apos;s interest in the {interestTarget.companyName} opportunity.
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setInterestTarget(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingInterest}
                  className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold disabled:opacity-50"
                >
                  {submittingInterest ? 'Submitting…' : 'Confirm & Submit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: + Log Approached Company */}
      {logModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Log Approached Company"
        >
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base text-[#0E1F3D]">
                  + Log Approached Company
                </h3>
                <p className="text-xs text-slate-500">
                  Private to {page.name} school coordinators
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateLog} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={logCompanyName}
                    onChange={(e) => setLogCompanyName(e.target.value)}
                    placeholder="e.g. Sasol Foundation"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Industry / Type *
                  </label>
                  <input
                    type="text"
                    required
                    value={logIndustry}
                    onChange={(e) => setLogIndustry(e.target.value)}
                    placeholder="e.g. Energy & Engineering"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Contact Person *
                  </label>
                  <input
                    type="text"
                    required
                    value={logContactPerson}
                    onChange={(e) => setLogContactPerson(e.target.value)}
                    placeholder="Contact name"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Contact Email / Phone *
                  </label>
                  <input
                    type="text"
                    required
                    value={logContactInfo}
                    onChange={(e) => setLogContactInfo(e.target.value)}
                    placeholder="email@company.co.za or +27..."
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Opportunity Type *
                  </label>
                  <select
                    value={logOppType}
                    onChange={(e) => setLogOppType(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
                  >
                    {OPPORTUNITY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Target Grades *
                  </label>
                  <input
                    type="text"
                    required
                    value={logTargetGrades}
                    onChange={(e) => setLogTargetGrades(e.target.value)}
                    placeholder="e.g. Grades 10–12"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Date Approached *
                  </label>
                  <input
                    type="date"
                    required
                    value={logDateApproached}
                    onChange={(e) => setLogDateApproached(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Initial Status *
                  </label>
                  <select
                    value={logStatus}
                    onChange={(e) => setLogStatus(e.target.value as OutreachApplicationStatus)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
                  >
                    {OUTREACH_APPLICATION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">Notes</label>
                <textarea
                  rows={3}
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Meeting summary, follow-up dates, or required learner documents..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLogModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLog}
                  className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold disabled:opacity-50"
                >
                  {savingLog ? 'Saving…' : 'Save to Outreach Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Edit / Update Status */}
      {editingApp && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Outreach Application"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  Update Outreach Status
                </p>
                <h3 className="font-display font-bold text-base">{editingApp.companyName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingApp(null)}
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">Status *</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as OutreachApplicationStatus)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#0E1F3D]"
                >
                  {OUTREACH_APPLICATION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  required
                  value={editContactPerson}
                  onChange={(e) => setEditContactPerson(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Email / Phone
                </label>
                <input
                  type="text"
                  required
                  value={editContactInfo}
                  onChange={(e) => setEditContactInfo(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Opportunity Type
                  </label>
                  <input
                    type="text"
                    required
                    value={editOppType}
                    onChange={(e) => setEditOppType(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Target Grades
                  </label>
                  <input
                    type="text"
                    value={editTargetGrades}
                    onChange={(e) => setEditTargetGrades(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">Notes</label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingApp(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold disabled:opacity-50"
                >
                  {savingEdit ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Approve & Publish to School */}
      {approvingApp && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Approve and Publish Partnership to School"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-emerald-700 text-white px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-100">
                  Final Coordinator Sign-Off
                </p>
                <h3 className="font-display font-bold text-base">
                  Approve &amp; Publish: {approvingApp.companyName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setApprovingApp(null)}
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleApproveAndPublish} className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Confirm the final <strong>Learner Spots</strong>, <strong>Start Date</strong>, and{' '}
                <strong>Valid Until (End Date)</strong>. This will publish the official card to{' '}
                <strong>Approved Partnerships</strong> and announce it automatically in {page.name}
                &apos;s community chat feed.
              </p>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Final Learner Spots *
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={approveSpots}
                    onChange={(e) => setApproveSpots(e.target.value)}
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 text-sm font-mono-tabular font-bold text-[#0E1F3D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Start Date *
                  </label>
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="date"
                      required
                      value={approveStartDate}
                      onChange={(e) => setApproveStartDate(e.target.value)}
                      className="w-full min-h-[44px] pl-8 pr-2.5 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Valid Until (End Date) *
                  </label>
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="date"
                      required
                      value={approveEndDate}
                      onChange={(e) => setApproveEndDate(e.target.value)}
                      className="w-full min-h-[44px] pl-8 pr-2.5 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApprovingApp(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={approvingSubmit}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{approvingSubmit ? 'Publishing…' : 'Approve & Publish to School'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
