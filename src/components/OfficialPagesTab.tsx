import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  BellRing,
  Briefcase,
  Building2,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Cpu,
  ExternalLink,
  GraduationCap,
  Heart,
  ImagePlus,
  MapPin,
  Megaphone,
  MessageSquarePlus,
  Plus,
  Rocket,
  Search,
  Send,
  Share2,
  Sparkles,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  OPPORTUNITY_POST_TAGS,
  OfficialPage,
  OfficialPageCategory,
  OfficialPageKind,
  OfficialPageNotification,
  OfficialPagePost,
  OpportunityPostTag,
  SCHOOL_INSTITUTION_CATEGORIES,
  SchoolInstitutionCategory,
  UserProfile,
  YOUNG_STAR_TALENT_CATEGORIES,
  YoungStarInquiryType,
  YoungStarPage,
  YoungStarTalentCategory,
  YoungStarVerificationStatus,
} from '../types';
import { ShowcaseMedia } from './MediaArtwork';
import { CreateYoungStarModal, CreateYoungStarPayload } from './CreateYoungStarModal';
import { SchoolShowcasePanel } from './SchoolShowcasePanel';
import { SendOpportunityModal } from './SendOpportunityModal';
import { YoungStarCard } from './YoungStarCard';
import { findOrganizationByCode } from '../config/organizations';
import {
  createCloudOfficialPage,
  createCloudYoungStarPage,
  escalateCloudYoungStarToDoE,
  incrementCloudYoungStarVerificationRequests,
  publishCloudOfficialPagePost,
  uploadMediaToFirebaseStorage,
  toggleCloudChampionYoungStar,
  toggleCloudFollowOfficialPage,
  toggleCloudLikeOfficialPagePost,
  verifyCloudYoungStarPage,
} from '../services/firebaseCloud';

interface OfficialPagesTabProps {
  currentUser: UserProfile;
  authSessionToken: string | null;
  pagesRefreshTick?: number;
  cloudConnected?: boolean;
  cloudPages?: OfficialPage[];
  cloudPosts?: OfficialPagePost[];
  cloudYoungStars?: YoungStarPage[];
  cloudFollowedPageIds?: string[];
  requestedPageId?: string | null;
  onClearRequestedPage?: () => void;
  directoryUsers?: UserProfile[];
  onMessageAlumni?: (user: UserProfile) => void;
  onSchoolGroupUpdated?: (group: any) => void;
  onNotificationsSync?: (notifications: OfficialPageNotification[]) => void;
  onNavigate: (path: string) => void;
  onToast: (msg: string) => void;
}

const PRESET_ORG_MEDIA: {
  key: string;
  label: string;
  mediaType: 'image' | 'video';
}[] = [
  { key: 'scene-music', label: 'Campus Stage & Choir Photo', mediaType: 'image' },
  { key: 'scene-woodwork', label: 'Innovation Lab & Workshop', mediaType: 'image' },
  { key: 'scene-spotlight-bus', label: 'School Event Showcase', mediaType: 'image' },
  { key: 'scene-sport', label: 'Campus Athletics Highlight Reel', mediaType: 'video' },
  { key: 'scene-spotlight-ccid', label: 'Partner Opportunity Briefing', mediaType: 'video' },
];

const SCHOOL_POST_CATEGORIES: OpportunityPostTag[] = [
  'School Events',
  'Upcoming Developments',
  'Approved Brand Partnerships',
];
const COMPANY_POST_CATEGORIES: OpportunityPostTag[] = [
  'Bursaries',
  'Learnerships',
  'Internships',
  'Grants',
  'Career Programs',
];

function pageKind(page: OfficialPage): OfficialPageKind {
  if (page.category) return page.category;
  if (page.pageType === 'company' || page.type === 'Company') return 'Company';
  return page.pageType === 'university_department' || page.type === 'University / College'
    ? 'Department'
    : 'School';
}

function getTagIcon(tag?: OpportunityPostTag) {
  switch (tag) {
    case 'Upcoming School Event / Celebrity Visit':
      return CalendarClock;
    case 'Student Achievement / Company Sponsorship':
      return Award;
    case 'Department Startup / Student-Led Venture':
      return Rocket;
    case 'Final-Year Graduate Hiring / Internships':
      return Briefcase;
    case 'Startup Equipment & Grant Support':
      return Cpu;
    default:
      return Megaphone;
  }
}

function getPageTypeLabel(
  page: Pick<OfficialPage, 'type'> &
    Partial<Pick<OfficialPage, 'pageType' | 'institutionCategory' | 'category'>>
): string {
  if ('category' in page && page.category) return page.category;
  if (page.institutionCategory) {
    return page.institutionCategory;
  }
  if (page.pageType === 'university_department' || page.type === 'University / College') {
    return 'University';
  }
  return 'High School';
}

function formatEventCountdown(eventDateTime: string | undefined, nowMs: number): {
  label: string;
  detail: string;
  state: 'upcoming' | 'live' | 'past';
} | null {
  if (!eventDateTime) return null;
  const parsed = Date.parse(eventDateTime);
  if (Number.isNaN(parsed)) return null;
  const dateObj = new Date(parsed);
  const formattedDate = dateObj.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const diffMs = parsed - nowMs;

  if (diffMs > 0) {
    const totalMinutes = Math.max(1, Math.floor(diffMs / 60000));
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const mins = totalMinutes % 60;
    const parts: string[] = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0 || days > 0) parts.push(`${hours}h`);
    parts.push(`${mins}m`);
    return {
      label: `Starts in ${parts.join(' ')}`,
      detail: formattedDate,
      state: 'upcoming',
    };
  }

  if (diffMs > -3 * 3600 * 1000) {
    return {
      label: 'Happening now',
      detail: formattedDate,
      state: 'live',
    };
  }

  return {
    label: 'Completed event',
    detail: formattedDate,
    state: 'past',
  };
}

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function parsePostTimeMs(post: OfficialPagePost): number {
  if (post.createdAtIso) {
    const t = Date.parse(post.createdAtIso);
    if (!Number.isNaN(t)) return t;
  }
  return 0;
}

export const OfficialPagesTab: React.FC<OfficialPagesTabProps> = ({
  currentUser,
  authSessionToken,
  pagesRefreshTick = 0,
  cloudConnected = false,
  cloudPages = [],
  cloudPosts = [],
  cloudYoungStars = [],
  cloudFollowedPageIds = [],
  requestedPageId = null,
  onClearRequestedPage,
  directoryUsers = [],
  onMessageAlumni,
  onSchoolGroupUpdated,
  onNotificationsSync,
  onToast,
}) => {
  const [serverPages, setServerPages] = useState<OfficialPage[]>([]);
  const [serverYoungStars, setServerYoungStars] = useState<YoungStarPage[]>([]);
  const [notifications, setNotifications] = useState<OfficialPageNotification[]>([]);
  const [notifPanelOpen, setNotifPanelOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Feed filters
  const [feedMode, setFeedMode] = useState<'all' | 'following' | 'rising-stars' | 'directory'>('all');
  const [categoryFilter, setCategoryFilter] = useState<
    'all' | SchoolInstitutionCategory
  >('all');
  const [tagFilter, setTagFilter] = useState<'all' | OpportunityPostTag>('all');
  const [starCategoryFilter, setStarCategoryFilter] = useState<'all' | YoungStarTalentCategory>('all');
  const [starStatusFilter, setStarStatusFilter] = useState<'all' | YoungStarVerificationStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedPageId, setFocusedPageId] = useState<string | null>(null);
  const [focusedSchoolSubTab, setFocusedSchoolSubTab] = useState<
    'partnerships' | 'talent' | 'alumni' | 'outreach'
  >('partnerships');

  // Lightweight Send Opportunity Modal state (replaces Company Profile Pages)
  const [sendOpportunityOpen, setSendOpportunityOpen] = useState(false);
  const [sendOpportunitySchoolId, setSendOpportunitySchoolId] = useState<string | null>(null);

  // Create Page Studio modal state
  const [createPageOpen, setCreatePageOpen] = useState(false);
  const [createYoungStarOpen, setCreateYoungStarOpen] = useState(false);
  const [youngStarDefaultSchool, setYoungStarDefaultSchool] = useState<OfficialPage | null>(null);
  const [savingYoungStar, setSavingYoungStar] = useState(false);
  const [starBusyAction, setStarBusyAction] = useState<string | null>(null);
  const [localCloudChampioned, setLocalCloudChampioned] = useState<Record<string, boolean>>({});
  const [localCloudRequested, setLocalCloudRequested] = useState<Record<string, boolean>>({});
  const [newPageCategory, setNewPageCategory] = useState<OfficialPageKind>(
    currentUser.organizationType === 'Company'
      ? 'Company'
      : currentUser.organizationType === 'University / College'
      ? 'Department'
      : 'School'
  );
  const [newPageInstitutionCategory, setNewPageInstitutionCategory] =
    useState<SchoolInstitutionCategory>('High School');
  const [newPageCountry, setNewPageCountry] = useState('South Africa');
  const [newPageProvinceCity, setNewPageProvinceCity] = useState('');
  const [newPageName, setNewPageName] = useState(
    currentUser.organizationType === 'University / College' ? '' : currentUser.organizationName || ''
  );
  const [newPageInstitution, setNewPageInstitution] = useState(
    currentUser.organizationType === 'University / College' ? currentUser.organizationName || '' : ''
  );
  const [newPageDepartment, setNewPageDepartment] = useState('');
  const [newPageLocation, setNewPageLocation] = useState('');
  const [newPageTagline, setNewPageTagline] = useState('');
  const [newPageDescription, setNewPageDescription] = useState('');
  const [newPageRegistration, setNewPageRegistration] = useState(
    findOrganizationByCode(currentUser.organizationCode)?.registrationId || ''
  );
  const [newPageLogoUrl, setNewPageLogoUrl] = useState('');
  const [newPageCoverUrl, setNewPageCoverUrl] = useState('');
  const [savingPage, setSavingPage] = useState(false);

  // Publish Update modal state
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerPageId, setComposerPageId] = useState('');
  const [composerTag, setComposerTag] = useState<OpportunityPostTag>(SCHOOL_POST_CATEGORIES[0]);
  const [composerTitle, setComposerTitle] = useState('');
  const [composerBody, setComposerBody] = useState('');
  const [composerEventDateTime, setComposerEventDateTime] = useState('');
  const [composerLocation, setComposerLocation] = useState('');
  const [composerTargetDept, setComposerTargetDept] = useState('');
  const [composerAppUrl, setComposerAppUrl] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaCaption, setMediaCaption] = useState('');
  const [publishingPost, setPublishingPost] = useState(false);

  // Interaction state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingPostId, setReplyingPostId] = useState<string | null>(null);
  const [likingPostId, setLikingPostId] = useState<string | null>(null);
  const [followingPageId, setFollowingPageId] = useState<string | null>(null);
  const [localCloudLikes, setLocalCloudLikes] = useState<Record<string, boolean>>({});

  const isVerifiedOrg =
    currentUser.accountKind === 'org' &&
    Boolean(currentUser.verifiedOrgEmail) &&
    Boolean(currentUser.organizationCode);
  const canCreateOfficialPage =
    isVerifiedOrg &&
    Boolean(currentUser.organizationName?.trim()) &&
    (currentUser.organizationType === 'School' ||
      currentUser.organizationType === 'Company' ||
      currentUser.organizationType === 'University / College');
  const canSendOpportunity =
    isVerifiedOrg && currentUser.organizationType === 'Company';
  const verifiedDomain =
    currentUser.verifiedOrgEmail?.trim().toLowerCase().split('@')[1] || '';
  const canManagePage = (page: OfficialPage) =>
    canCreateOfficialPage &&
    page.source === 'cloud' &&
    page.organizationCode.trim().toUpperCase() ===
      currentUser.organizationCode?.trim().toUpperCase() &&
    ((pageKind(page) === 'School' && currentUser.organizationType === 'School') ||
      (pageKind(page) === 'Company' && currentUser.organizationType === 'Company') ||
      (pageKind(page) === 'Department' &&
        currentUser.organizationType === 'University / College'));

  const canVerifyYoungStarAsSchool =
    (isVerifiedOrg && currentUser.organizationType === 'School') ||
    currentUser.role === 'School Admin' ||
    currentUser.role === 'Platform Moderator';

  // Tick countdown clock every 30 seconds
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const fetchPagesAndNotifications = async () => {
    try {
      const headers: Record<string, string> = {};
      if (authSessionToken) {
        headers.Authorization = `Bearer ${authSessionToken}`;
      }
      const [pagesRes, starsRes, notifRes] = await Promise.all([
        fetch('/api/pages', { headers }),
        fetch('/api/young-stars', { headers }),
        authSessionToken ? fetch('/api/pages/notifications', { headers }) : Promise.resolve(null),
      ]);

      if (pagesRes.ok) {
        const data = (await pagesRes.json()) as { pages?: OfficialPage[] };
        if (Array.isArray(data.pages)) {
          setServerPages(data.pages);
        }
      }

      if (starsRes.ok) {
        const sData = (await starsRes.json()) as { youngStars?: YoungStarPage[] };
        if (Array.isArray(sData.youngStars)) {
          setServerYoungStars(sData.youngStars);
        }
      }

      if (notifRes && notifRes.ok) {
        const nData = (await notifRes.json()) as { notifications?: OfficialPageNotification[] };
        if (Array.isArray(nData.notifications)) {
          setNotifications(nData.notifications);
          onNotificationsSync?.(nData.notifications);
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchPagesAndNotifications();
  }, [authSessionToken, currentUser.id, pagesRefreshTick]);

  // Deep-link to a specific School Page when arriving from a notification or /school/<id>
  useEffect(() => {
    if (!requestedPageId) return;
    setFeedMode('all');
    setFocusedPageId(requestedPageId);
    setFocusedSchoolSubTab('partnerships');
    onClearRequestedPage?.();
  }, [requestedPageId, onClearRequestedPage]);

  // Merge legacy server pages with the Firestore Official Pages directory.
  const allPages = useMemo<OfficialPage[]>(() => {
    const cloudFollowSet = new Set(cloudFollowedPageIds);
    const byId = new Map<string, OfficialPage>();
    const seenNameLower = new Set<string>();

    for (const sp of serverPages) {
      const pageType: OfficialPageCategory =
        sp.pageType === 'university_department' || sp.type === 'University / College'
          ? 'university_department'
          : 'school';
      byId.set(sp.id, {
        ...sp,
        pageType,
        institutionCategory:
          sp.institutionCategory ||
          (pageType === 'university_department' ? 'University' : 'High School'),
        country: sp.country || 'South Africa',
        provinceCity: sp.provinceCity || sp.location || 'South Africa',
        source: 'server',
        followedByCurrentUser: Boolean(sp.followedByCurrentUser) || cloudFollowSet.has(sp.id),
      });
      seenNameLower.add(sp.name.trim().toLowerCase());
    }

    for (const cp of cloudPages) {
      if (byId.has(cp.id)) continue;
      const nameKey = cp.name.trim().toLowerCase();
      if (seenNameLower.has(nameKey)) {
        const match = Array.from(byId.values()).find(
          (p) => p.name.trim().toLowerCase() === nameKey
        );
        if (match && cloudFollowSet.has(cp.id)) {
          match.followedByCurrentUser = true;
        }
        continue;
      }
      byId.set(cp.id, {
        ...cp,
        source: 'cloud',
        followedByCurrentUser: cloudFollowSet.has(cp.id),
        posts: cloudPosts.filter((post) => post.pageId === cp.id),
      });
    }

    return Array.from(byId.values());
  }, [serverPages, cloudPages, cloudPosts, cloudFollowedPageIds]);

  // Set default composer page when opening composer
  useEffect(() => {
    if (!composerPageId && allPages.length > 0) {
      const ownPage = allPages.find(
        (page) => page.organizationCode === currentUser.organizationCode
      );
      const ownSchool = currentUser.schoolName
        ? allPages.find(
            (p) =>
              p.name.toLowerCase().includes(currentUser.schoolName!.toLowerCase()) ||
              currentUser.schoolName!.toLowerCase().includes(p.name.toLowerCase())
          )
        : undefined;
      const defaultPage = ownPage || ownSchool || allPages[0];
      setComposerPageId(defaultPage.id);
      setComposerTag(
        pageKind(defaultPage) === 'School' ? SCHOOL_POST_CATEGORIES[0] : COMPANY_POST_CATEGORIES[0]
      );
    }
  }, [allPages, composerPageId, currentUser.schoolName, currentUser.organizationCode]);

  const pageById = useMemo(() => {
    const map = new Map<string, OfficialPage>();
    for (const p of allPages) map.set(p.id, p);
    for (const cp of cloudPages) {
      if (!map.has(cp.id)) map.set(cp.id, cp);
    }
    return map;
  }, [allPages, cloudPages]);

  const followedPages = useMemo(
    () => allPages.filter((p) => Boolean(p.followedByCurrentUser)),
    [allPages]
  );

  const followedPageIdSet = useMemo(() => {
    const set = new Set<string>(cloudFollowedPageIds);
    for (const p of followedPages) set.add(p.id);
    return set;
  }, [followedPages, cloudFollowedPageIds]);

  // Unified chronological feed of all posts across server + cloud, newest first
  const unifiedPosts = useMemo<OfficialPagePost[]>(() => {
    const byId = new Map<string, OfficialPagePost>();
    const dedupeFingerprints = new Set<string>();

    for (const pg of serverPages) {
      if (pg.pageType === 'company' || pg.type === 'Company') continue;
      for (const post of pg.posts || []) {
        const normalized: OfficialPagePost = {
          ...post,
          pageType:
            post.pageType === 'university_department' || pg.type === 'University / College'
              ? 'university_department'
              : 'school',
          departmentName: post.departmentName || pg.departmentName,
          source: 'server',
        };
        byId.set(post.id, normalized);
        dedupeFingerprints.add(
          `${(post.organizationName || '').trim().toLowerCase()}|${(post.title || '').trim().toLowerCase()}|${post.text.trim().slice(0, 60).toLowerCase()}`
        );
      }
    }

    for (const cp of cloudPosts) {
      if (cp.pageType === 'company' || cp.organizationType === 'Company') continue;
      const fp = `${(cp.organizationName || '').trim().toLowerCase()}|${(cp.title || '').trim().toLowerCase()}|${cp.text.trim().slice(0, 60).toLowerCase()}`;
      if (byId.has(cp.id) || dedupeFingerprints.has(fp)) continue;
      byId.set(cp.id, {
        ...cp,
        likedByCurrentUser: Boolean(localCloudLikes[cp.id]),
        source: 'cloud',
      });
      dedupeFingerprints.add(fp);
    }

    return Array.from(byId.values()).sort((a, b) => parsePostTimeMs(b) - parsePostTimeMs(a));
  }, [serverPages, cloudPosts, localCloudLikes]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedPosts.filter((post) => {
      if (focusedPageId && post.pageId !== focusedPageId) {
        const focused = pageById.get(focusedPageId);
        if (
          !focused ||
          post.organizationName.trim().toLowerCase() !== focused.name.trim().toLowerCase()
        ) {
          return false;
        }
      }
      if (!focusedPageId && feedMode === 'following') {
        const pageMatch = pageById.get(post.pageId);
        const isFollowing =
          followedPageIdSet.has(post.pageId) || Boolean(pageMatch?.followedByCurrentUser);
        if (!isFollowing) return false;
      }
      if (categoryFilter !== 'all') {
        const pageMatch = pageById.get(post.pageId);
        if (
          (pageMatch && pageKind(pageMatch) !== 'School') ||
          (!pageMatch && post.pageType === 'company')
        ) {
          return false;
        }
        const cat =
          pageMatch?.institutionCategory ||
          (post.pageType === 'university_department' ? 'University' : 'High School');
        if (cat !== categoryFilter) return false;
      }
      if (tagFilter !== 'all' && post.categoryTag !== tagFilter) {
        return false;
      }
      if (q) {
        const hay = [
          post.organizationName,
          post.title,
          post.text,
          post.categoryTag,
          post.departmentName,
          post.targetDepartment,
          post.location,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    unifiedPosts,
    focusedPageId,
    feedMode,
    categoryFilter,
    tagFilter,
    searchQuery,
    followedPageIdSet,
    pageById,
  ]);

  const filteredDirectoryPages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPages.filter((pg) => {
      if (categoryFilter !== 'all') {
        if (pageKind(pg) !== 'School') return false;
        const cat =
          pg.institutionCategory ||
          (pg.pageType === 'university_department' ? 'University' : 'High School');
        if (cat !== categoryFilter) return false;
      }
      if (q) {
        const hay = [
          pg.name,
          pg.officialName,
          pg.institutionCategory,
          pg.country,
          pg.provinceCity,
          pg.institutionName,
          pg.departmentName,
          pg.location,
          pg.tagline,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allPages, categoryFilter, searchQuery]);

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;
  const focusedPage = focusedPageId ? pageById.get(focusedPageId) || null : null;
  const composerPage = pageById.get(composerPageId);
  const composerCategories =
    composerPage && pageKind(composerPage) !== 'School'
      ? COMPANY_POST_CATEGORIES
      : SCHOOL_POST_CATEGORIES;
  const composerDetailsMatch = composerPage
    ? [
        composerPage.registrationOrEmisNumber || composerPage.registrationId,
        composerPage.verifiedDomain,
      ]
        .map((value) => value?.trim().toLowerCase())
        .filter((value): value is string => Boolean(value && value.length >= 4))
        .some((value) =>
          [composerTitle, composerBody, mediaCaption].join(' ').toLowerCase().includes(value)
        )
    : false;
  const composerRequiresVerification =
    Boolean(composerPage) && pageKind(composerPage!) !== 'School';
  const openPostComposerForPage = (page: OfficialPage) => {
    setComposerPageId(page.id);
    setComposerTag(
      pageKind(page) === 'School' ? SCHOOL_POST_CATEGORIES[0] : COMPANY_POST_CATEGORIES[0]
    );
    setComposerOpen(true);
  };

  const schoolPages = useMemo(
    () => allPages.filter((page) => pageKind(page) === 'School'),
    [allPages]
  );

  // Merge Server + Cloud Firestore Young Star Talent Pages (deduplicated)
  const allYoungStars = useMemo<YoungStarPage[]>(() => {
    const byId = new Map<string, YoungStarPage>();
    const fingerprints = new Set<string>();

    for (const s of serverYoungStars) {
      byId.set(s.id, { ...s, source: 'server' });
      fingerprints.add(
        `${s.learnerName.trim().toLowerCase()}|${s.schoolName.trim().toLowerCase()}`
      );
    }

    for (const cs of cloudYoungStars) {
      const fp = `${cs.learnerName.trim().toLowerCase()}|${cs.schoolName.trim().toLowerCase()}`;
      if (byId.has(cs.id) || fingerprints.has(fp)) continue;
      byId.set(cs.id, {
        ...cs,
        championedByCurrentUser: Boolean(localCloudChampioned[cs.id]),
        verificationRequestedByCurrentUser: Boolean(localCloudRequested[cs.id]),
        source: 'cloud',
      });
      fingerprints.add(fp);
    }

    return Array.from(byId.values()).sort((a, b) =>
      (b.createdAtIso || '').localeCompare(a.createdAtIso || '')
    );
  }, [serverYoungStars, cloudYoungStars, localCloudChampioned, localCloudRequested]);

  const filteredYoungStars = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allYoungStars.filter((star) => {
      if (starCategoryFilter !== 'all' && star.talentCategory !== starCategoryFilter) {
        return false;
      }
      if (starStatusFilter !== 'all' && star.verificationStatus !== starStatusFilter) {
        return false;
      }
      if (q) {
        const hay = [
          star.learnerName,
          star.ageOrGrade,
          star.talentCategory,
          star.schoolName,
          star.province,
          star.areaOrTownship,
          star.headline,
          star.bio,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allYoungStars, starCategoryFilter, starStatusFilter, searchQuery]);

  const getStarsForSchool = (school: OfficialPage): YoungStarPage[] => {
    const targetName = school.name.trim().toLowerCase();
    return allYoungStars.filter(
      (s) => s.schoolId === school.id || s.schoolName.trim().toLowerCase() === targetName
    );
  };

  const focusedSchoolStars = useMemo(() => {
    if (!focusedPage) return [];
    const targetName = focusedPage.name.trim().toLowerCase();
    return allYoungStars.filter(
      (s) => s.schoolId === focusedPage.id || s.schoolName.trim().toLowerCase() === targetName
    );
  }, [focusedPage, allYoungStars]);

  const openSchoolRisingStars = (schoolId: string, schoolName: string) => {
    const target =
      pageById.get(schoolId) ||
      allPages.find((p) => p.name.trim().toLowerCase() === schoolName.trim().toLowerCase());
    if (target) {
      setFocusedPageId(target.id);
      setFocusedSchoolSubTab('talent');
      setFeedMode('all');
    } else {
      onToast(`Showing rising stars linked to ${schoolName}.`);
      setSearchQuery(schoolName);
      setFeedMode('rising-stars');
    }
  };

  const handleCreateYoungStar = async (payload: CreateYoungStarPayload): Promise<boolean> => {
    setSavingYoungStar(true);
    try {
      let createdServerStar: YoungStarPage | null = null;
      let resolvedSchoolId = payload.schoolId || 'school-linked';

      if (authSessionToken) {
        const res = await fetch('/api/young-stars', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSessionToken}`,
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as {
          youngStar?: YoungStarPage;
          linkedSchool?: OfficialPage;
          error?: string;
        };
        if (!res.ok) {
          onToast(data.error || 'Could not publish Young Star Page.');
          return false;
        }
        if (data.linkedSchool) {
          resolvedSchoolId = data.linkedSchool.id;
          setServerPages((prev) => {
            const exists = prev.some((p) => p.id === data.linkedSchool!.id);
            return exists
              ? prev.map((p) => (p.id === data.linkedSchool!.id ? data.linkedSchool! : p))
              : [data.linkedSchool!, ...prev];
          });
        }
        if (data.youngStar) {
          createdServerStar = data.youngStar;
          resolvedSchoolId = data.youngStar.schoolId;
          setServerYoungStars((prev) => [
            data.youngStar!,
            ...prev.filter((s) => s.id !== data.youngStar!.id),
          ]);
        }
      }

      let createdCloudId: string | null = null;
      if (cloudConnected) {
        createdCloudId = await createCloudYoungStarPage({
          learnerName: payload.learnerName,
          ageOrGrade: payload.ageOrGrade,
          talentCategory: payload.talentCategory,
          headline: payload.headline,
          bio: payload.bio,
          achievements: payload.achievements,
          mediaType: payload.mediaType,
          mediaUrl: payload.mediaUrl,
          schoolId: resolvedSchoolId,
          schoolName: payload.schoolName,
          province: payload.province,
          areaOrTownship: payload.areaOrTownship,
          creatorName: currentUser.name,
          creatorRelation: payload.creatorRelation,
        }).catch(() => null);
      }

      if (!createdServerStar && !createdCloudId) {
        onToast('Could not save Young Star Page. Please check your connection.');
        return false;
      }

      setFocusedPageId(null);
      setFeedMode('rising-stars');
      onToast(
        `${payload.learnerName}'s Young Star Page is live and linked to ${payload.schoolName} (⏳ Awaiting School Verification).`
      );
      return true;
    } catch {
      onToast('Network error publishing Young Star Page.');
      return false;
    } finally {
      setSavingYoungStar(false);
    }
  };

  const handleToggleChampionYoungStar = async (star: YoungStarPage) => {
    setStarBusyAction(`champion:${star.id}`);
    try {
      if (star.source === 'cloud') {
        const wasChampioned = Boolean(localCloudChampioned[star.id]);
        const nextCount = Math.max(0, star.championsCount + (wasChampioned ? -1 : 1));
        setLocalCloudChampioned((prev) => ({ ...prev, [star.id]: !wasChampioned }));
        await toggleCloudChampionYoungStar(star.id, nextCount);
        return;
      }
      if (!authSessionToken) {
        onToast('Please sign in to champion this Young Star.');
        return;
      }
      const res = await fetch(`/api/young-stars/${encodeURIComponent(star.id)}/champion`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authSessionToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        youngStar?: YoungStarPage;
        error?: string;
      };
      if (!res.ok || !data.youngStar) {
        onToast(data.error || 'Could not update Champion counter.');
        return;
      }
      setServerYoungStars((prev) =>
        prev.map((item) => (item.id === star.id ? data.youngStar! : item))
      );
    } catch {
      onToast('Network error updating Champion counter.');
    } finally {
      setStarBusyAction(null);
    }
  };

  const handleRequestSchoolVerification = async (star: YoungStarPage) => {
    setStarBusyAction(`nudge:${star.id}`);
    try {
      if (star.source === 'cloud') {
        if (localCloudRequested[star.id]) {
          onToast(`You already requested ${star.schoolName} to verify ${star.learnerName}.`);
          return;
        }
        setLocalCloudRequested((prev) => ({ ...prev, [star.id]: true }));
        await incrementCloudYoungStarVerificationRequests(
          star.id,
          star.verificationRequestsCount + 1
        );
        onToast(`Verification request sent to ${star.schoolName} for ${star.learnerName}.`);
        return;
      }
      if (!authSessionToken) {
        onToast('Please sign in to request school verification.');
        return;
      }
      const res = await fetch(
        `/api/young-stars/${encodeURIComponent(star.id)}/request-verification`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${authSessionToken}` },
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        alreadyRequested?: boolean;
        youngStar?: YoungStarPage;
        error?: string;
      };
      if (!res.ok || !data.youngStar) {
        onToast(data.error || 'Could not send school verification request.');
        return;
      }
      setServerYoungStars((prev) =>
        prev.map((item) => (item.id === star.id ? data.youngStar! : item))
      );
      onToast(
        data.alreadyRequested
          ? `Your verification nudge for ${star.schoolName} is already counted.`
          : `Community nudge recorded! ${data.youngStar.verificationRequestsCount} members are waiting for ${star.schoolName} to verify ${star.learnerName}.`
      );
    } catch {
      onToast('Network error requesting school verification.');
    } finally {
      setStarBusyAction(null);
    }
  };

  const handleVerifyYoungStarBySchool = async (star: YoungStarPage) => {
    setStarBusyAction(`verify:${star.id}`);
    try {
      if (star.source === 'cloud') {
        await verifyCloudYoungStarPage(
          star.id,
          currentUser.name,
          currentUser.organizationName
            ? `School Coordinator · ${currentUser.organizationName}`
            : `Verified School Official · ${star.schoolName}`
        );
        onToast(`✅ ${star.learnerName} is now officially verified by ${star.schoolName}!`);
        return;
      }
      if (!authSessionToken) return;
      const res = await fetch(`/api/young-stars/${encodeURIComponent(star.id)}/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authSessionToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        youngStar?: YoungStarPage;
        error?: string;
      };
      if (!res.ok || !data.youngStar) {
        onToast(data.error || 'Could not verify Young Star.');
        return;
      }
      setServerYoungStars((prev) =>
        prev.map((item) => (item.id === star.id ? data.youngStar! : item))
      );
      onToast(`✅ ${star.learnerName} is now officially verified by ${star.schoolName}!`);
    } catch {
      onToast('Network error verifying Young Star.');
    } finally {
      setStarBusyAction(null);
    }
  };

  const handleEscalateYoungStarToDoE = async (star: YoungStarPage) => {
    setStarBusyAction(`escalate:${star.id}`);
    try {
      if (star.source === 'cloud') {
        const refNum = `DBE-YS-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
        await escalateCloudYoungStarToDoE(
          star.id,
          refNum,
          `${star.province} Dept. of Education · ${star.areaOrTownship} District`
        );
        onToast(`🏛️ ${star.learnerName} escalated to Department of Education (${refNum}).`);
        return;
      }
      if (!authSessionToken) return;
      const res = await fetch(`/api/young-stars/${encodeURIComponent(star.id)}/escalate-doe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        youngStar?: YoungStarPage;
        error?: string;
      };
      if (!res.ok || !data.youngStar) {
        onToast(data.error || 'Could not escalate to Department of Education.');
        return;
      }
      setServerYoungStars((prev) =>
        prev.map((item) => (item.id === star.id ? data.youngStar! : item))
      );
      onToast(
        `🏛️ ${star.learnerName} escalated to ${data.youngStar.doeDistrictOrProvince || 'Department of Education'} (Ref ${data.youngStar.doeReferenceNumber}).`
      );
    } catch {
      onToast('Network error escalating to Department of Education.');
    } finally {
      setStarBusyAction(null);
    }
  };

  const handleSendSafeYoungStarInquiry = async (
    star: YoungStarPage,
    payload: {
      inquiryType: YoungStarInquiryType;
      senderOrganization?: string;
      message: string;
    }
  ): Promise<boolean> => {
    if (!authSessionToken) {
      onToast('Please sign in to send a safe inquiry.');
      return false;
    }
    try {
      const res = await fetch(`/api/young-stars/${encodeURIComponent(star.id)}/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        youngStar?: YoungStarPage;
        error?: string;
      };
      if (!res.ok) {
        onToast(data.error || 'Could not route safe inquiry.');
        return false;
      }
      if (data.youngStar) {
        setServerYoungStars((prev) =>
          prev.map((item) => (item.id === star.id ? data.youngStar! : item))
        );
      }
      onToast(
        `Safe ${payload.inquiryType} inquiry routed to Verified School Coordinator (${star.schoolName}) & Parent/Guardian.`
      );
      return true;
    } catch {
      onToast('Network error routing safe inquiry.');
      return false;
    }
  };

  const handleShareYoungStar = async (star: YoungStarPage) => {
    const statusText =
      star.verificationStatus === 'verified_by_school'
        ? `Verified by ${star.schoolName}`
        : star.verificationStatus === 'escalated_to_doe'
        ? 'Escalated to Department of Education'
        : `Awaiting verification from ${star.schoolName}`;
    const shareText = `Rising Star on SchoolStage 🇿🇦\n${star.learnerName} (${star.ageOrGrade}) — ${star.talentCategory}\nSchool: ${star.schoolName} (${star.areaOrTownship}, ${star.province})\nStatus: ${statusText}\nhttps://schoolstages.org`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${star.learnerName} — Young Star Talent Page`,
          text: shareText,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard?.writeText(shareText);
      onToast('Young Star showcase copied to clipboard.');
    } catch {
      onToast('Ready to share Young Star showcase.');
    }
  };

  const handleToggleFollow = async (page: OfficialPage, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const isCurrentlyFollowed =
      Boolean(page.followedByCurrentUser) || followedPageIdSet.has(page.id);
    setFollowingPageId(page.id);
    try {
      if (page.source === 'cloud') {
        await toggleCloudFollowOfficialPage(page, isCurrentlyFollowed);
        onToast(
          isCurrentlyFollowed
            ? `Unfollowed ${page.name}.`
            : `Following ${page.name}. You will receive live alerts when they post.`
        );
        return;
      }

      if (!authSessionToken) {
        onToast('Please sign in to follow Official Pages.');
        return;
      }

      const res = await fetch(`/api/pages/${encodeURIComponent(page.id)}/follow`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authSessionToken}`,
        },
      });
      const data = (await res.json()) as {
        followed?: boolean;
        followedByCurrentUser?: boolean;
        followersCount?: number;
        page?: OfficialPage;
        error?: string;
      };
      if (!res.ok) {
        onToast(data.error || 'Could not update follow status.');
        return;
      }

      const isNowFollowed =
        typeof data.followedByCurrentUser === 'boolean'
          ? data.followedByCurrentUser
          : Boolean(data.followed);

      setServerPages((prev) =>
        prev.map((pg) =>
          pg.id !== page.id
            ? pg
            : data.page
            ? data.page
            : {
                ...pg,
                followedByCurrentUser: isNowFollowed,
                followersCount:
                  typeof data.followersCount === 'number' ? data.followersCount : pg.followersCount,
              }
        )
      );

      // Mirror to cloud if a matching cloud page exists
      if (cloudConnected) {
        const matchingCloud = cloudPages.find(
          (cp) => cp.id === page.id || cp.name.trim().toLowerCase() === page.name.trim().toLowerCase()
        );
        if (matchingCloud) {
          void toggleCloudFollowOfficialPage(
            matchingCloud,
            cloudFollowedPageIds.includes(matchingCloud.id)
          ).catch(() => {});
        }
      }

      onToast(
        isNowFollowed
          ? `Following ${page.name}. You will get instant alerts for new posts.`
          : `Unfollowed ${page.name}.`
      );
    } catch {
      onToast('Network error updating follow status.');
    } finally {
      setFollowingPageId(null);
    }
  };

  const handleMarkNotificationsRead = async (notificationId?: string) => {
    if (!authSessionToken) return;
    try {
      const res = await fetch('/api/pages/notifications/read', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({ notificationId }),
      });
      if (res.ok) {
        setNotifications((prev) => {
          const next = prev.map((n) =>
            !notificationId || n.id === notificationId ? { ...n, read: true } : n
          );
          onNotificationsSync?.(next);
          return next;
        });
      }
    } catch {
      // ignore transient error
    }
  };

  const handleToggleLike = async (post: OfficialPagePost) => {
    setLikingPostId(post.id);
    try {
      if (post.source === 'cloud') {
        const wasLiked = Boolean(localCloudLikes[post.id]);
        const nextCount = Math.max(0, post.likesCount + (wasLiked ? -1 : 1));
        setLocalCloudLikes((prev) => ({ ...prev, [post.id]: !wasLiked }));
        await toggleCloudLikeOfficialPagePost(post.pageId, post.id, nextCount);
        return;
      }

      if (!authSessionToken) {
        onToast('Please sign in to like updates.');
        return;
      }

      const res = await fetch(
        `/api/pages/${encodeURIComponent(post.pageId)}/posts/${encodeURIComponent(post.id)}/like`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${authSessionToken}` },
        }
      );
      const data = (await res.json()) as {
        likesCount?: number;
        likedByCurrentUser?: boolean;
        liked?: boolean;
        page?: OfficialPage;
        error?: string;
      };
      if (!res.ok) {
        onToast(data.error || 'Could not update like.');
        return;
      }
      const resolvedLiked =
        typeof data.likedByCurrentUser === 'boolean'
          ? data.likedByCurrentUser
          : Boolean(data.liked);
      setServerPages((prev) =>
        prev.map((pg) =>
          pg.id !== post.pageId
            ? pg
            : data.page
            ? data.page
            : {
                ...pg,
                posts: pg.posts.map((item) =>
                  item.id !== post.id
                    ? item
                    : {
                        ...item,
                        likesCount:
                          typeof data.likesCount === 'number' ? data.likesCount : item.likesCount,
                        likedByCurrentUser: resolvedLiked,
                      }
                ),
              }
        )
      );
    } catch {
      onToast('Network error updating like.');
    } finally {
      setLikingPostId(null);
    }
  };

  const handleCreateOfficialPage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateOfficialPage || !cloudConnected) {
      onToast('Only verified institutional accounts can create Official Pages.');
      return;
    }
    const trimmedName = newPageName.trim();
    if (!trimmedName) {
      onToast('Please enter an official organization name.');
      return;
    }
    const verifiedOrganizationName = currentUser.organizationName?.trim() || '';
    if (
      (newPageCategory !== 'Department' &&
        trimmedName !== verifiedOrganizationName) ||
      (newPageCategory === 'Department' &&
        newPageInstitution.trim() !== verifiedOrganizationName)
    ) {
      onToast('Use the organization name tied to your verified institutional account.');
      return;
    }
    const registrationOrEmisNumber = newPageRegistration.trim();
    if (!registrationOrEmisNumber || !verifiedDomain) {
      onToast('A verified institutional registration number and email domain are required.');
      return;
    }
    setSavingPage(true);
    try {
      const pageId = await createCloudOfficialPage({
        name: trimmedName,
        category: newPageCategory,
        organizationCode: currentUser.organizationCode || '',
        registrationOrEmisNumber,
        verifiedDomain,
        institutionCategory: newPageInstitutionCategory,
        country: newPageCountry.trim() || 'South Africa',
        provinceCity: newPageProvinceCity.trim() || newPageLocation.trim() || 'South Africa',
        institutionName: newPageInstitution.trim() || trimmedName,
        departmentName: newPageCategory === 'Department' ? newPageDepartment.trim() : undefined,
        location: newPageProvinceCity.trim() || newPageLocation.trim() || 'South Africa',
        tagline: newPageTagline.trim() || undefined,
        description: newPageDescription.trim() || undefined,
        logoUrl: newPageLogoUrl.trim() || undefined,
        coverUrl: newPageCoverUrl.trim() || undefined,
      });
      if (!pageId) {
        onToast('Could not create Official Page. Confirm your institutional verification and try again.');
        return;
      }

      setComposerPageId(pageId);
      setNewPageName(
        newPageCategory === 'Department' ? '' : currentUser.organizationName || ''
      );
      setNewPageInstitution(
        newPageCategory === 'Department' ? currentUser.organizationName || '' : ''
      );
      setNewPageDepartment('');
      setNewPageLocation('');
      setNewPageProvinceCity('');
      setNewPageTagline('');
      setNewPageDescription('');
      setNewPageRegistration('');
      setNewPageLogoUrl('');
      setNewPageCoverUrl('');
      setCreatePageOpen(false);
      onToast(`Verified ${newPageCategory} Page created for ${trimmedName}. Members can now follow it.`);
    } catch (error) {
      console.error('Official Page creation failed', error);
      onToast('Could not create Official Page. Please check your connection and verification details.');
    } finally {
      setSavingPage(false);
    }
  };

  const handleUploadMediaFile = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const handlePublishUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPage = pageById.get(composerPageId) || allPages[0];
    if (!targetPage) {
      onToast('Create or select a Page first.');
      return;
    }
    if (!canManagePage(targetPage)) {
      onToast('Only the verified institutional account for this Page can publish updates.');
      return;
    }
    if (!composerTitle.trim() && !composerBody.trim()) {
      onToast('Please enter a headline and announcement message.');
      return;
    }

    const targetKind = pageKind(targetPage);
    let verifiedLocation: { latitude: number; longitude: number; timestamp: string } | undefined;
    if (targetKind === 'Company' || targetKind === 'Department') {
      const identityText = [
        composerTitle,
        composerBody,
        mediaCaption,
      ].join(' ').toLowerCase();
      const identityMatches = [
        targetPage.registrationOrEmisNumber || targetPage.registrationId,
        targetPage.verifiedDomain,
      ]
        .map((value) => value?.trim().toLowerCase())
        .filter((value): value is string => Boolean(value && value.length >= 4));
      if (!identityMatches.some((value) => identityText.includes(value))) {
        onToast(
          'Red Scam-Protection Warning: No matching official company/department letterhead or registration details found on this post'
        );
        return;
      }
      if (!navigator.geolocation) {
        onToast('Enable device location services to publish Company or Department posts.');
        return;
      }
      try {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 15000,
          });
        });
        verifiedLocation = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          timestamp: new Date(position.timestamp || Date.now()).toISOString(),
        };
      } catch {
        onToast('Location is required to publish. Enable location services and allow this site to access your device GPS.');
        return;
      }
    }

    const eventIso = composerEventDateTime
      ? new Date(composerEventDateTime).toISOString()
      : undefined;

    setPublishingPost(true);
    try {
      if (!cloudConnected) {
        onToast('Connect to the official page service before publishing.');
        return;
      }
      let persistedMediaUrl = mediaType === 'none' ? undefined : mediaUrl;
      if (persistedMediaUrl?.startsWith('data:')) {
        const mimeType = persistedMediaUrl.match(/^data:([^;,]+)/)?.[1] || 'application/octet-stream';
        persistedMediaUrl = await uploadMediaToFirebaseStorage(
          persistedMediaUrl,
          mimeType,
          mediaCaption || `official-page-${Date.now()}`
        );
      }
      const cloudPostId = await publishCloudOfficialPagePost({
        page: targetPage,
        categoryTag: composerTag,
        title: composerTitle.trim() || `${targetPage.name} Update`,
        body: composerBody.trim() || composerTitle.trim(),
        eventDateTime: eventIso,
        location: composerLocation.trim() || targetPage.location,
        targetDepartment: composerTargetDept.trim() || targetPage.departmentName,
        applicationUrl: composerAppUrl.trim() || undefined,
        mediaType,
        mediaUrl: persistedMediaUrl,
        mediaCaption: mediaCaption.trim() || undefined,
        authorName: currentUser.name,
        verifiedLocation,
      });
      if (!cloudPostId) {
        onToast('Could not publish update. Please try again.');
        return;
      }

      setComposerTitle('');
      setComposerBody('');
      setComposerEventDateTime('');
      setComposerLocation('');
      setComposerTargetDept('');
      setComposerAppUrl('');
      setMediaType('none');
      setMediaUrl('');
      setMediaCaption('');
      setComposerOpen(false);
      onToast(`Update published on ${targetPage.name}. Followers have been notified.`);
    } catch (error) {
      console.error('Official Page post publishing failed', error);
      onToast('Could not publish update. Check your connection, GPS permission, and media upload.');
    } finally {
      setPublishingPost(false);
    }
  };

  const handleSubmitOfficialReply = async (post: OfficialPagePost) => {
    if (!isVerifiedOrg || !authSessionToken || post.source === 'cloud') return;
    const text = (replyDrafts[post.id] || '').trim();
    if (!text) return;
    setReplyingPostId(post.id);
    try {
      const res = await fetch(
        `/api/pages/${encodeURIComponent(post.pageId)}/posts/${encodeURIComponent(post.id)}/reply`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSessionToken}`,
          },
          body: JSON.stringify({ text }),
        }
      );
      const data = (await res.json()) as {
        reply?: OfficialPagePost['replies'][number];
        page?: OfficialPage;
        error?: string;
      };
      if (!res.ok || (!data.reply && !data.page)) {
        onToast(data.error || 'Could not send official reply.');
        return;
      }
      setServerPages((prev) =>
        prev.map((pg) =>
          pg.id !== post.pageId
            ? pg
            : data.page
            ? data.page
            : {
                ...pg,
                posts: pg.posts.map((item) =>
                  item.id !== post.id
                    ? item
                    : { ...item, replies: [...item.replies, data.reply!] }
                ),
              }
        )
      );
      setReplyDrafts((prev) => ({ ...prev, [post.id]: '' }));
      onToast(`Official reply posted as ${currentUser.organizationName}`);
    } catch {
      onToast('Network error posting official reply.');
    } finally {
      setReplyingPostId(null);
    }
  };

  const handleSharePost = async (post: OfficialPagePost) => {
    const shareText = `${post.organizationName}${post.title ? ` — ${post.title}` : ''}\n${post.text}\nShared via SchoolStage`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: post.title || `${post.organizationName} Update`,
          text: shareText,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard?.writeText(shareText);
      onToast('Announcement copied to clipboard.');
    } catch {
      onToast('Ready to share announcement.');
    }
  };

  const renderPostMedia = (post: OfficialPagePost) => {
    if (!post.mediaType || post.mediaType === 'none' || !post.mediaUrl) return null;
    if (post.mediaUrl.startsWith('data:') || post.mediaUrl.startsWith('http')) {
      if (post.mediaType === 'video') {
        return (
          <video
            src={post.mediaUrl}
            controls
            playsInline
            className="w-full max-h-[340px] rounded-2xl bg-black object-cover border border-slate-200"
          />
        );
      }
      return (
        <img
          src={post.mediaUrl}
          alt={post.mediaCaption || post.title || post.organizationName}
          className="w-full max-h-[360px] rounded-2xl object-cover border border-slate-200"
        />
      );
    }
    return (
      <ShowcaseMedia
        mediaKey={post.mediaUrl}
        mediaType={post.mediaType === 'video' ? 'video' : 'photo'}
        title={post.mediaCaption || post.title || post.organizationName}
        schoolName={post.organizationName}
      />
    );
  };

  const renderPostCard = (post: OfficialPagePost) => {
    const parentPage =
      pageById.get(post.pageId) ||
      allPages.find(
        (p) => p.name.trim().toLowerCase() === post.organizationName.trim().toLowerCase()
      );
    const isFollowed = parentPage
      ? Boolean(parentPage.followedByCurrentUser) || followedPageIdSet.has(parentPage.id)
      : followedPageIdSet.has(post.pageId);
    const TagIcon = getTagIcon(post.categoryTag);
    const countdown = formatEventCountdown(post.eventDateTime, nowMs);
    const pageCategoryLabel = getPageTypeLabel({
      type: post.organizationType,
      pageType: post.pageType,
      category:
        parentPage?.category ||
        (post.pageType === 'company'
          ? 'Company'
          : post.pageType === 'university_department'
          ? 'Department'
          : 'School'),
    });
    const metadataBits = [
      pageCategoryLabel,
      post.departmentName || post.targetDepartment,
      post.location,
      post.createdAt,
    ].filter(Boolean);

    return (
      <article
        key={post.id}
        className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3.5 shadow-sm"
      >
        {/* Top Row: Page Identity & Follow Toggle */}
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (parentPage) setFocusedPageId(parentPage.id);
            }}
            className="flex items-start gap-3 text-left min-w-0 group"
          >
            <div className="w-10 h-10 rounded-2xl bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-display font-bold text-sm sm:text-[15px] text-[#0E1F3D] group-hover:underline truncate">
                  {post.organizationName}
                </span>
                <CheckCircle2
                  className="w-4 h-4 text-[#D4AF37] shrink-0"
                  aria-label="Verified Page"
                />
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">
                {metadataBits.join(' · ')}
              </p>
            </div>
          </button>

          {parentPage && (
            <button
              type="button"
              disabled={followingPageId === parentPage.id}
              onClick={(e) => handleToggleFollow(parentPage, e)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                isFollowed
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-[#0E1F3D] text-[#D4AF37] hover:bg-[#17305c]'
              }`}
            >
              {isFollowed ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Following</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Follow</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Opportunity / Event Kicker */}
        {post.categoryTag && (
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9A7814]">
            <TagIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{post.categoryTag}</span>
          </div>
        )}

        {/* Headline + Body */}
        <div className="space-y-1.5">
          {post.title && (
            <h3 className="font-display font-bold text-base sm:text-lg text-[#0E1F3D] leading-snug">
              {post.title}
            </h3>
          )}
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{post.text}</p>
        </div>

        {/* Live Upcoming Event Countdown Strip */}
        {countdown && (
          <div
            className={`rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap border ${
              countdown.state === 'upcoming' || countdown.state === 'live'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <CalendarClock
                className={`w-4 h-4 shrink-0 ${
                  countdown.state === 'upcoming' || countdown.state === 'live'
                    ? 'text-emerald-700'
                    : 'text-slate-500'
                }`}
              />
              <span className="text-xs font-bold font-mono-tabular">{countdown.label}</span>
            </div>
            <span className="text-xs font-medium text-slate-600">{countdown.detail}</span>
          </div>
        )}

        {/* Optional Target Department & Application Action */}
        {(post.targetDepartment || isSafeExternalUrl(post.applicationUrl)) && (
          <div className="flex items-center justify-between gap-3 flex-wrap pt-0.5">
            {post.targetDepartment ? (
              <p className="text-xs text-slate-600">
                <span className="font-semibold text-[#0E1F3D]">Department / Track:</span>{' '}
                {post.targetDepartment}
              </p>
            ) : (
              <span />
            )}
            {isSafeExternalUrl(post.applicationUrl) && (
              <a
                href={post.applicationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <span>Apply / Details</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        {renderPostMedia(post)}

        {/* Official Replies (if any) */}
        {post.replies.length > 0 && (
          <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Official Replies ({post.replies.length})
            </p>
            {post.replies.map((rep) => (
              <div key={rep.id} className="bg-white rounded-xl border border-slate-200 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-[#0E1F3D]">
                    {rep.authorName} · {rep.organizationName}
                  </span>
                  <span className="text-[10px] font-mono-tabular text-slate-400">
                    {rep.createdAt}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{rep.text}</p>
              </div>
            ))}
          </div>
        )}

        {/* Action Bar */}
        <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={likingPostId === post.id}
                onClick={() => handleToggleLike(post)}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  post.likedByCurrentUser
                    ? 'bg-[#0E1F3D] text-[#D4AF37]'
                    : 'bg-[#F8FAFC] border border-slate-200 text-[#0E1F3D] hover:border-[#0E1F3D]'
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${post.likedByCurrentUser ? 'fill-[#D4AF37]' : ''}`}
                />
                <span>
                  {post.likedByCurrentUser ? 'Liked' : 'Like'} ({post.likesCount})
                </span>
              </button>

              {isVerifiedOrg && <button
                type="button"
                onClick={() => handleSharePost(post)}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 hover:border-[#0E1F3D] text-xs font-bold text-[#0E1F3D] inline-flex items-center gap-1.5 transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </button>}
            </div>

            {parentPage && !focusedPageId && (
              <button
                type="button"
                onClick={() => setFocusedPageId(parentPage.id)}
                className="min-h-[38px] px-3 rounded-xl text-xs font-bold text-[#0E1F3D] hover:bg-slate-100 transition-colors"
              >
                View Page
              </button>
            )}
          </div>

          {isVerifiedOrg && post.source !== 'cloud' && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={replyDrafts[post.id] || ''}
                onChange={(e) =>
                  setReplyDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                }
                placeholder={`Reply officially as ${currentUser.organizationName}...`}
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 focus:border-[#0E1F3D] focus:outline-none text-xs"
              />
              <button
                type="button"
                disabled={replyingPostId === post.id || !(replyDrafts[post.id] || '').trim()}
                onClick={() => handleSubmitOfficialReply(post)}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 shrink-0"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>Reply</span>
              </button>
            </div>
          )}
        </div>
      </article>
    );
  };

  const renderPageDirectoryCard = (pg: OfficialPage) => {
    const isFollowed = Boolean(pg.followedByCurrentUser) || followedPageIdSet.has(pg.id);
    const isSelected = focusedPageId === pg.id;
    const meta = [getPageTypeLabel(pg), pg.departmentName, pg.location].filter(Boolean).join(' · ');
    return (
      <div
        key={pg.id}
        className={`rounded-2xl border p-3.5 transition-colors space-y-2.5 ${
          isSelected
            ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
            : 'bg-white text-[#0E1F3D] border-slate-200 hover:border-[#0E1F3D]/50'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              setFocusedPageId(pg.id);
              setFeedMode('all');
            }}
            className="text-left min-w-0 flex-1"
          >
            <div className="flex items-center gap-1.5">
              <p className="font-display font-bold text-sm leading-snug truncate">{pg.name}</p>
              <CheckCircle2 className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
            </div>
            <p className={`text-[11px] mt-0.5 truncate ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
              {meta}
            </p>
          </button>

          <button
            type="button"
            disabled={followingPageId === pg.id}
            onClick={(e) => handleToggleFollow(pg, e)}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 shrink-0 transition-colors ${
              isFollowed
                ? isSelected
                  ? 'bg-[#D4AF37] text-[#0E1F3D]'
                  : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : isSelected
                ? 'bg-white/15 text-white border border-white/25'
                : 'bg-[#0E1F3D] text-[#D4AF37]'
            }`}
          >
            {isFollowed ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
            <span>{isFollowed ? 'Following' : 'Follow'}</span>
          </button>
        </div>

        <p className={`text-xs line-clamp-2 ${isSelected ? 'text-slate-200' : 'text-slate-600'}`}>
          {pg.tagline}
        </p>

        <div className="flex items-center justify-between text-[11px] gap-2 flex-wrap">
          <span className={`inline-flex items-center gap-1 font-mono-tabular ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
            <Users className="w-3 h-3" />
            {pg.followersCount.toLocaleString()} followers
            {(pg.pageType === 'school' || pg.type === 'School') && getStarsForSchool(pg).length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{getStarsForSchool(pg).length} Rising {getStarsForSchool(pg).length === 1 ? 'Star' : 'Stars'}</span>
              </>
            )}
          </span>
          {canManagePage(pg) && (
            <button
              type="button"
              onClick={() => openPostComposerForPage(pg)}
              className={`font-bold underline underline-offset-2 ${
                isSelected ? 'text-[#D4AF37]' : 'text-[#0E1F3D]'
              }`}
            >
              Post Update
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-5 py-4 sm:py-6 space-y-4">
      {/* Header Banner */}
      <section className="rounded-3xl bg-[#0E1F3D] text-white p-4 sm:p-5 border border-[#D4AF37]/40 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Real-Time Official Pages &amp; Opportunity Feed</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
            Official Pages, Opportunities &amp; Rising Stars
          </h1>
          <p className="text-xs sm:text-sm text-slate-200 max-w-2xl">
            Follow verified Schools, Companies, and Departments for announcements, opportunities, and student programs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canSendOpportunity && <button
            type="button"
            onClick={() => {
              setSendOpportunitySchoolId(focusedPage?.id || null);
              setSendOpportunityOpen(true);
            }}
            className="min-h-[44px] px-4 rounded-2xl bg-white text-[#0E1F3D] hover:bg-slate-100 font-bold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Building2 className="w-4 h-4 text-[#9A7814]" />
            <span>Send Opportunity to Schools</span>
          </button>}

          <button
            type="button"
            onClick={() => {
              setYoungStarDefaultSchool(null);
              setCreateYoungStarOpen(true);
            }}
            className="min-h-[44px] px-4 rounded-2xl bg-[#D4AF37] hover:bg-[#e2be4a] text-[#0E1F3D] font-bold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>+ Create Young Star Page</span>
          </button>

          {canCreateOfficialPage && (
          <button
            type="button"
            onClick={() => setCreatePageOpen(true)}
            className="min-h-[44px] px-4 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#D4AF37]" />
            <span>Page Studio</span>
          </button>
          )}

          {(Boolean(focusedPage && canManagePage(focusedPage)) || allPages.some(canManagePage)) && (
          <button
            type="button"
            onClick={() => {
              const page = focusedPage || allPages.find(canManagePage);
              if (page) openPostComposerForPage(page);
            }}
            className="min-h-[44px] px-3.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Send className="w-4 h-4 text-[#D4AF37]" />
            <span>Post Update</span>
          </button>
          )}

          <button
            type="button"
            onClick={() => setNotifPanelOpen((v) => !v)}
            className="relative min-h-[44px] px-3.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
            aria-label="Followed page alerts"
          >
            <Bell className="w-4 h-4 text-[#D4AF37]" />
            <span className="hidden sm:inline">Alerts</span>
            {unreadNotificationsCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4AF37] text-[#0E1F3D] text-[10px] font-bold inline-flex items-center justify-center">
                {unreadNotificationsCount}
              </span>
            )}
          </button>
        </div>
      </section>

      {/* Followed Alerts Drawer */}
      {notifPanelOpen && (
        <section className="bg-white rounded-3xl border border-[#D4AF37] p-4 sm:p-5 space-y-3 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#9A7814]" />
              <h2 className="font-display font-bold text-sm sm:text-base text-[#0E1F3D]">
                Instant Alerts from Pages You Follow
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {unreadNotificationsCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleMarkNotificationsRead()}
                  className="text-xs font-bold text-[#0E1F3D] underline underline-offset-2"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setNotifPanelOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center"
                aria-label="Close alerts"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-slate-600 py-2">
              No followed-page alerts yet. Tap <strong>Follow</strong> on any verified school or university department to receive instant alerts whenever they publish.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {notifications.map((notif) => (
                <button
                  key={notif.id}
                  type="button"
                  onClick={() => {
                    void handleMarkNotificationsRead(notif.id);
                    setFocusedPageId(notif.pageId);
                    setFeedMode('all');
                    setNotifPanelOpen(false);
                  }}
                  className={`w-full text-left p-3 rounded-2xl border transition-colors flex items-start justify-between gap-3 ${
                    notif.read
                      ? 'bg-[#F8FAFC] border-slate-200'
                      : 'bg-amber-50/70 border-[#D4AF37]'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      {!notif.read && (
                        <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                      )}
                      <span className="text-xs font-bold text-[#0E1F3D]">
                        {notif.organizationName}
                      </span>
                      {notif.categoryTag && (
                        <span className="text-[10px] font-bold text-[#9A7814]">
                          · {notif.categoryTag}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 line-clamp-2">{notif.previewText}</p>
                  </div>
                  <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                    {notif.createdAt}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Primary Controls: Welcome Banner + Feed Mode Toggle + Search + Category & Opportunity Filters */}
      <section className="bg-white rounded-3xl border border-slate-200 p-3.5 sm:p-4 space-y-3 shadow-sm">
        {/* Welcome Banner above Search Your Favorite School */}
        <div className="rounded-2xl bg-[#F8FAFC] border border-[#D4AF37]/40 px-3.5 py-2.5 text-xs text-[#0E1F3D] leading-relaxed">
          Welcome to SchoolStage — The Flag of the Student. Search and follow your favorite school,
          college, or university to stay updated on verified brand partnerships, weekend student
          jobs, sports scouting, and community opportunities.
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'all', label: 'All Official Updates' },
                { id: 'rising-stars', label: `Rising Stars (${allYoungStars.length})` },
                { id: 'following', label: `Following (${followedPages.length})` },
                { id: 'directory', label: `Pages Directory (${allPages.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFocusedPageId(null);
                  setFeedMode(tab.id);
                }}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                  !focusedPageId && feedMode === tab.id
                    ? 'bg-[#0E1F3D] text-[#D4AF37]'
                    : 'bg-[#F8FAFC] border border-slate-200 text-[#0E1F3D] hover:border-[#0E1F3D]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search Your Favorite School"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                feedMode === 'rising-stars'
                  ? 'Search learners, schools, townships...'
                  : 'Search Your Favorite School...'
              }
              className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs text-[#0E1F3D] focus:border-[#0E1F3D] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Category + Opportunity Tag Filters OR Rising Stars Filters */}
        {feedMode === 'rising-stars' && !focusedPage ? (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setStarCategoryFilter('all')}
                className={`min-h-[36px] px-3 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                  starCategoryFilter === 'all'
                    ? 'bg-[#D4AF37] text-[#0E1F3D]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                All Talents
              </button>
              {YOUNG_STAR_TALENT_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setStarCategoryFilter(cat)}
                  className={`min-h-[36px] px-3 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                    starCategoryFilter === cat
                      ? 'bg-[#D4AF37] text-[#0E1F3D]'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="young-star-status-filter"
                className="text-[11px] font-bold text-slate-500 whitespace-nowrap"
              >
                School Status:
              </label>
              <select
                id="young-star-status-filter"
                value={starStatusFilter}
                onChange={(e) =>
                  setStarStatusFilter(e.target.value as 'all' | YoungStarVerificationStatus)
                }
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
              >
                <option value="all">All Verification Statuses</option>
                <option value="awaiting_school_verification">
                  ⏳ Awaiting School Verification
                </option>
                <option value="verified_by_school">✅ Verified by School</option>
                <option value="escalated_to_doe">🏛️ Escalated to Dept. of Education</option>
              </select>
            </div>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[36px] px-3 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                  categoryFilter === 'all'
                    ? 'bg-[#D4AF37] text-[#0E1F3D]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                All Schools
              </button>
              {SCHOOL_INSTITUTION_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[36px] px-3 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-[#D4AF37] text-[#0E1F3D]'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {feedMode !== 'directory' && (
              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="opportunity-tag-filter"
                  className="text-[11px] font-bold text-slate-500 whitespace-nowrap"
                >
                  Opportunity Type:
                </label>
                <select
                  id="opportunity-tag-filter"
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value as 'all' | OpportunityPostTag)}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none max-w-[260px]"
                >
                  <option value="all">All Opportunity &amp; Event Tags</option>
                  {OPPORTUNITY_POST_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Main Responsive Content Grid */}
      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-sm font-semibold text-slate-500">
          Loading real-time School &amp; Opportunity Updates…
        </div>
      ) : feedMode === 'rising-stars' && !focusedPage ? (
        <section className="space-y-4">
          {/* Rising Stars Accountability Banner + Prominent "+ Create Young Star Page" Button */}
          <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
            <div className="space-y-1 min-w-0">
              <h2 className="font-display font-bold text-lg text-[#0E1F3D]">
                Rising Stars · School-Linked Talent &amp; Public Accountability
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
                Any parent, teacher, coach, neighbor, alumni, or student can create a Young Star Page linked directly to the learner&apos;s school. Tap <strong>Request School Verification</strong> to nudge schools to verify their gifted learners.
              </p>
              <p className="text-xs text-slate-500 font-mono-tabular pt-0.5">
                {allYoungStars.filter((s) => s.verificationStatus === 'verified_by_school').length}{' '}
                School Verified ·{' '}
                {
                  allYoungStars.filter(
                    (s) => s.verificationStatus === 'awaiting_school_verification'
                  ).length
                }{' '}
                Awaiting Verification ·{' '}
                {allYoungStars.filter((s) => s.verificationStatus === 'escalated_to_doe').length}{' '}
                Escalated to Dept. of Education
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setYoungStarDefaultSchool(null);
                setCreateYoungStarOpen(true);
              }}
              className="min-h-[46px] px-5 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305c] text-[#D4AF37] font-bold text-xs inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>+ Create Young Star Page</span>
            </button>
          </div>

          {filteredYoungStars.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 shadow-sm">
              <Sparkles className="w-8 h-8 text-[#D4AF37] mx-auto" />
              <h3 className="font-display font-bold text-base text-[#0E1F3D]">
                No Young Star Pages match this filter yet
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                Know a gifted learner in sport, music, coding, art, or academics? Create their Young Star Page and link it to their school for public verification.
              </p>
              <button
                type="button"
                onClick={() => {
                  setYoungStarDefaultSchool(null);
                  setCreateYoungStarOpen(true);
                }}
                className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Young Star Page</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {filteredYoungStars.map((star) => (
                <YoungStarCard
                  key={star.id}
                  star={star}
                  canVerifyAsSchool={canVerifyYoungStarAsSchool}
                  busyAction={starBusyAction}
                  onOpenSchoolPage={openSchoolRisingStars}
                  onToggleChampion={handleToggleChampionYoungStar}
                  onRequestSchoolVerification={handleRequestSchoolVerification}
                  onVerifyBySchool={handleVerifyYoungStarBySchool}
                  onEscalateToDoE={handleEscalateYoungStarToDoE}
                  onSendSafeInquiry={handleSendSafeYoungStarInquiry}
                  onShare={handleShareYoungStar}
                />
              ))}
            </div>
          )}
        </section>
      ) : feedMode === 'directory' && !focusedPage ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1 flex-wrap gap-2">
            <h2 className="font-display font-bold text-base text-[#0E1F3D]">
              Verified Official Pages ({filteredDirectoryPages.length})
            </h2>
            {canSendOpportunity && <button
              type="button"
              onClick={() => {
                setSendOpportunitySchoolId(null);
                setSendOpportunityOpen(true);
              }}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Companies: Send Opportunity to Schools</span>
            </button>}
          </div>
          {filteredDirectoryPages.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3">
              <GraduationCap className="w-8 h-8 text-[#D4AF37] mx-auto" />
              <p className="font-display font-bold text-base text-[#0E1F3D]">
                No matching Official Pages yet
              </p>
              {canCreateOfficialPage && (
              <button
                type="button"
                onClick={() => setCreatePageOpen(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Create Official School Page</span>
              </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredDirectoryPages.map((pg) => renderPageDirectoryCard(pg))}
            </div>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Primary Live Feed OR Focused Official School Showcase (8 cols on desktop) */}
          <div className="lg:col-span-8 space-y-4">
            {focusedPage ? (
              <SchoolShowcasePanel
                page={focusedPage}
                currentUser={currentUser}
                authSessionToken={authSessionToken}
                cloudConnected={cloudConnected}
                isFollowed={
                  Boolean(focusedPage.followedByCurrentUser) ||
                  followedPageIdSet.has(focusedPage.id)
                }
                followingBusy={followingPageId === focusedPage.id}
                initialSubTab={focusedSchoolSubTab}
                posts={filteredPosts}
                youngStars={focusedSchoolStars}
                directoryUsers={directoryUsers}
                canVerifyYoungStarAsSchool={canVerifyYoungStarAsSchool}
                starBusyAction={starBusyAction}
                renderPostCard={renderPostCard}
                onBack={() => setFocusedPageId(null)}
                onToggleFollow={handleToggleFollow}
                canManagePage={canManagePage(focusedPage)}
                canSendOpportunity={canSendOpportunity}
                onOpenPostComposer={() => {
                  if (!canManagePage(focusedPage)) return;
                  openPostComposerForPage(focusedPage);
                }}
                onOpenSendOpportunity={(sid) => {
                  setSendOpportunitySchoolId(sid);
                  setSendOpportunityOpen(true);
                }}
                onNominateYoungStar={() => {
                  setYoungStarDefaultSchool(focusedPage);
                  setCreateYoungStarOpen(true);
                }}
                onToggleChampionYoungStar={handleToggleChampionYoungStar}
                onRequestSchoolVerification={handleRequestSchoolVerification}
                onVerifyBySchool={handleVerifyYoungStarBySchool}
                onEscalateToDoE={handleEscalateYoungStarToDoE}
                onSendSafeYoungStarInquiry={handleSendSafeYoungStarInquiry}
                onShareYoungStar={handleShareYoungStar}
                onOpenSchoolRisingStars={openSchoolRisingStars}
                onMessageAlumni={onMessageAlumni}
                onSchoolGroupUpdated={onSchoolGroupUpdated}
                onToast={onToast}
              />
            ) : filteredPosts.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 shadow-sm">
                <BellRing className="w-8 h-8 text-[#D4AF37] mx-auto" />
                <h2 className="font-display font-bold text-base text-[#0E1F3D]">
                  {feedMode === 'following'
                    ? 'No updates from your followed schools yet'
                    : 'No matching announcements right now'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                  {feedMode === 'following'
                    ? 'Follow verified schools or university departments in the directory to receive instant updates here.'
                    : 'Try clearing your filters or publish a new school event, tournament, or partnership announcement.'}
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                  {feedMode === 'following' && (
                    <button
                      type="button"
                      onClick={() => setFeedMode('all')}
                      className="min-h-[42px] px-4 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold"
                    >
                      View All Official Updates
                    </button>
                  )}
                  {allPages.some(canManagePage) && (
                  <button
                    type="button"
                    onClick={() => {
                      const page = allPages.find(canManagePage);
                      if (page) openPostComposerForPage(page);
                    }}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-200 hover:border-[#0E1F3D] text-xs font-bold text-[#0E1F3D]"
                  >
                    Post First Update
                  </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredPosts.map((post) => renderPostCard(post))}
              </div>
            )}
          </div>

          {/* Right Sidebar: Official Pages to Follow (4 cols on desktop) */}
          <aside className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display font-bold text-sm uppercase tracking-wider text-slate-600">
                Official Pages ({filteredDirectoryPages.length})
              </h2>
              {canCreateOfficialPage && (
              <button
                type="button"
                onClick={() => setCreatePageOpen(true)}
                className="text-xs font-bold text-[#0E1F3D] hover:underline"
              >
                + New Page
              </button>
              )}
            </div>
            <div className="space-y-2.5">
              {filteredDirectoryPages.map((pg) => renderPageDirectoryCard(pg))}
            </div>
          </aside>
        </div>
      )}

      {/* Create Official Page Modal */}
      {createPageOpen && canCreateOfficialPage && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-base text-[#0E1F3D]">
                  Page Studio
                </h2>
                <p className="text-xs text-slate-500">
                  Create a Young Star Talent Page or an Official Verified School / Department Page
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreatePageOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Prominent Young Star Talent Page Option inside Page Studio (Open to All Members) */}
            <div className="px-5 pt-4">
              <div className="rounded-2xl bg-[#0E1F3D] text-white p-4 border border-[#D4AF37]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-bold text-[#D4AF37] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Open to All Members</span>
                  </p>
                  <p className="font-display font-bold text-sm text-white">
                    Young Star Talent Page
                  </p>
                  <p className="text-[11px] text-slate-200 leading-snug">
                    Parents, teachers, coaches, neighbors, alumni, or students can showcase a gifted learner linked to their school for verification.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCreatePageOpen(false);
                    setYoungStarDefaultSchool(null);
                    setCreateYoungStarOpen(true);
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e2be4a] text-[#0E1F3D] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Young Star Page</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleCreateOfficialPage} className="p-5 space-y-4">
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-emerald-950 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  100% Free Forever for Schools &amp; Students — Connect your learners directly to
                  verified brands, scouts, and community projects with full principal and parental
                  consent control.
                </span>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
                <p className="text-xs text-slate-600">Official Page category</p>
                <p className="font-bold text-sm text-[#0E1F3D]">{newPageCategory}</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Page category is assigned from your verified institutional account.
                </p>
              </div>

              {newPageCategory === 'School' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Institution Category *
                  </label>
                  <select
                    value={newPageInstitutionCategory}
                    onChange={(e) =>
                      setNewPageInstitutionCategory(e.target.value as SchoolInstitutionCategory)
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
                  >
                    {SCHOOL_INSTITUTION_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Country *
                  </label>
                  <input
                    type="text"
                    required
                    value={newPageCountry}
                    onChange={(e) => setNewPageCountry(e.target.value)}
                    placeholder="e.g. South Africa"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  School / Department Name *
                </label>
                <input
                  type="text"
                  required
                  value={newPageName}
                  onChange={(e) => setNewPageName(e.target.value)}
                  placeholder={
                    newPageCategory === 'Department'
                      ? 'e.g. UCT Computer Science'
                      : newPageCategory === 'Company'
                      ? 'e.g. Example Group Ltd'
                      : 'e.g. Orlando High School'
                  }
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              {newPageCategory === 'Department' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                      University / College
                    </label>
                    <input
                      type="text"
                      value={newPageInstitution}
                      onChange={(e) => setNewPageInstitution(e.target.value)}
                      placeholder="e.g. University of Cape Town"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                      Department
                    </label>
                    <input
                      type="text"
                      value={newPageDepartment}
                      onChange={(e) => setNewPageDepartment(e.target.value)}
                      placeholder="Engineering, IT, Business, Media..."
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Province / City *
                </label>
                <input
                  type="text"
                  required
                  value={newPageProvinceCity}
                  onChange={(e) => {
                    setNewPageProvinceCity(e.target.value);
                    setNewPageLocation(e.target.value);
                  }}
                  placeholder="e.g. Gauteng · Soweto, Johannesburg"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Registration / EMIS number *
                  </label>
                  <input
                    type="text"
                    required
                    value={newPageRegistration}
                    onChange={(e) => setNewPageRegistration(e.target.value)}
                    placeholder="Official institutional identifier"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Verified institutional domain
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={verifiedDomain}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Organization logo URL (optional)
                  </label>
                  <input
                    type="url"
                    value={newPageLogoUrl}
                    onChange={(e) => setNewPageLogoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Cover photo URL (optional)
                  </label>
                  <input
                    type="url"
                    value={newPageCoverUrl}
                    onChange={(e) => setNewPageCoverUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Short Tagline
                </label>
                <input
                  type="text"
                  value={newPageTagline}
                  onChange={(e) => setNewPageTagline(e.target.value)}
                  placeholder="e.g. Student startups, bursaries & campus events"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  About this Page
                </label>
                <textarea
                  rows={3}
                  value={newPageDescription}
                  onChange={(e) => setNewPageDescription(e.target.value)}
                  placeholder="Share what followers will receive alerts for..."
                  className="w-full p-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreatePageOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPage}
                  className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold disabled:opacity-50"
                >
                  {savingPage ? 'Creating…' : 'Create Official Page'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Publish Update / Opportunity Composer Modal */}
      {composerOpen && composerPage && canManagePage(composerPage) && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-base text-[#0E1F3D]">
                  Publish Real-Time Update
                </h2>
                <p className="text-xs text-slate-500">
                  Followers get an instant banner alert &amp; countdown immediately
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
                aria-label="Close composer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePublishUpdate} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Publishing Page *
                  </label>
                  <select
                    value={composerPageId}
                    onChange={(e) => {
                      const selectedPage = pageById.get(e.target.value);
                      setComposerPageId(e.target.value);
                      if (selectedPage) {
                        const tags =
                          pageKind(selectedPage) === 'School'
                            ? SCHOOL_POST_CATEGORIES
                            : COMPANY_POST_CATEGORIES;
                        setComposerTag(tags[0]);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
                  >
                    {allPages.map((pg) => (
                      <option key={pg.id} value={pg.id}>
                        {pg.name} ({getPageTypeLabel(pg)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Opportunity / Event Tag *
                  </label>
                  <select
                    value={composerTag}
                    onChange={(e) => setComposerTag(e.target.value as OpportunityPostTag)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
                  >
                    {composerCategories.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {composerRequiresVerification && !composerDetailsMatch && (
                <div
                  role="alert"
                  className="rounded-xl border-2 border-red-600 bg-red-50 px-4 py-3 text-sm font-bold text-red-800"
                >
                  Red Scam-Protection Warning: No matching official company/department letterhead or registration details found on this post
                  <p className="mt-1 text-xs font-medium">
                    Add the registered organization name, identifier, or verified domain to the post text or uploaded letterhead file name before publishing.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Headline *
                </label>
                <input
                  type="text"
                  required
                  value={composerTitle}
                  onChange={(e) => setComposerTitle(e.target.value)}
                  placeholder="e.g. Celebrity Mentor Visit or 2026 Graduate Engineering Intake"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Announcement Details *
                </label>
                <textarea
                  rows={4}
                  required
                  value={composerBody}
                  onChange={(e) => setComposerBody(e.target.value)}
                  placeholder="Share event time, requirements, sponsorship support, or how students can participate..."
                  className="w-full p-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Event Start Date &amp; Time (optional countdown)
                  </label>
                  <input
                    type="datetime-local"
                    value={composerEventDateTime}
                    onChange={(e) => setComposerEventDateTime(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Target Department / Faculty (optional)
                  </label>
                  <input
                    type="text"
                    value={composerTargetDept}
                    onChange={(e) => setComposerTargetDept(e.target.value)}
                    placeholder="e.g. Final-Year IT & Engineering"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Venue / Location (optional)
                  </label>
                  <div className="relative">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={composerLocation}
                      onChange={(e) => setComposerLocation(e.target.value)}
                      placeholder="e.g. Main Hall / Sandton Hub"
                      className="w-full min-h-[44px] pl-8 pr-3 rounded-xl border border-slate-200 text-xs focus:border-[#0E1F3D] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                    Application / Registration Link (optional)
                  </label>
                  <input
                    type="url"
                    value={composerAppUrl}
                    onChange={(e) => setComposerAppUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>

              {/* Media Attachment */}
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-[#0E1F3D]">
                    Attach Photo or Video (optional)
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 hover:border-[#0E1F3D] text-xs font-bold text-[#0E1F3D] inline-flex items-center gap-1.5 cursor-pointer">
                      <Camera className="w-3.5 h-3.5" />
                      <span>Upload File</span>
                      <input
                        type="file"
                        accept="image/*,video/*"
                        onChange={handleUploadMediaFile}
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
                        className="min-h-[36px] px-2.5 rounded-xl text-xs font-bold text-rose-700 hover:bg-rose-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PRESET_ORG_MEDIA.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => {
                        setMediaType(preset.mediaType);
                        setMediaUrl(preset.key);
                        setMediaCaption(preset.label);
                      }}
                      className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border ${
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

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    publishingPost ||
                    (composerRequiresVerification && !composerDetailsMatch) ||
                    !canManagePage(composerPage!)
                  }
                  className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{publishingPost ? 'Publishing…' : 'Publish & Alert Followers'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Create Young Star Talent Page Modal (Open to All Registered Members) */}
      <CreateYoungStarModal
        isOpen={createYoungStarOpen}
        onClose={() => {
          setCreateYoungStarOpen(false);
          setYoungStarDefaultSchool(null);
        }}
        schoolPages={schoolPages}
        defaultSchool={youngStarDefaultSchool}
        defaultUserSchoolName={currentUser.schoolName}
        saving={savingYoungStar}
        onSubmit={handleCreateYoungStar}
        onToast={onToast}
      />

      {/* Lightweight Send Opportunity to Schools Modal (No Company Profile Created) */}
      <SendOpportunityModal
        isOpen={sendOpportunityOpen}
        onClose={() => {
          setSendOpportunityOpen(false);
          setSendOpportunitySchoolId(null);
        }}
        schools={allPages}
        preselectedSchoolId={sendOpportunitySchoolId}
        cloudConnected={cloudConnected}
        onSubmitted={() => {
          void fetchPagesAndNotifications();
        }}
        onToast={onToast}
      />
    </div>
  );
};
