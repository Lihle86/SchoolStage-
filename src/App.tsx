import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Globe,
  GraduationCap,
  Info,
  LogOut,
  Megaphone,
  MessageCircle,
  MessageSquareHeart,
  QrCode,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  INITIAL_ALERTS,
  INITIAL_AUDIT_LOG,
  INITIAL_COMMUNITY_STATS,
  INITIAL_CONTACT_REQUESTS,
  INITIAL_DIRECTORY_USERS,
  INITIAL_GROUPS,
  INITIAL_HEADLINE_NEWS,
  INITIAL_POSTS,
  INITIAL_PRIVATE_CHATS,
  INITIAL_REPORTS,
  INITIAL_SCHOOLS,
  INITIAL_STATUSES,
  INITIAL_VERIFIED_PARTNERS,
} from './config/schoolStageData';
import {
  AppAlert,
  AuditLogEntry,
  CallSessionState,
  CallType,
  ChatMessage,
  CommunityGroup,
  CommunityStats,
  ContactRequest,
  DiscoveryUser,
  ForwardChatTarget,
  HeadlineNewsItem,
  MainTab,
  MatchedSchoolStageContact,
  MissedCallRecord,
  ModerationReport,
  OfflineCatchUpSummary,
  OfficialPage,
  OfficialPageNotification,
  OfficialPagePost,
  PrivateChatThread,
  School,
  StatusUpdate,
  TalentPost,
  TypingActivityStatus,
  UserProfile,
  UserRole,
  VerifiedPartner,
  YoungStarPage,
} from './types';
import { AlertsDrawer, ModerationModal, ReportModal } from './components/AlertsModals';
import { CallOverlay } from './components/CallOverlay';
import { ChatsTab } from './components/ChatsTab';
import { HeadlineWireModal, PublishHeadlineModal } from './components/HeadlineWireModal';
import {
  InAppBannerItem,
  InAppNotificationBanner,
} from './components/InAppNotificationBanner';
import { InstallGuideModal } from './components/InstallGuideModal';
import { JoinOrgPage } from './components/JoinOrgPage';
import { LanguagePickerModal } from './components/LanguagePickerModal';
import { LoginOrgPage } from './components/LoginOrgPage';
import { UserAvatar } from './components/MediaArtwork';
import { OfficialPagesTab } from './components/OfficialPagesTab';
import {
  OrgAuthLayout,
  OrgAuthSessionPayload,
  PublicAuthSessionPayload,
} from './components/OrgAuthLayout';
import { ProfileModal } from './components/ProfileModal';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { QrCodeModal } from './components/QrCodeModal';
import { RegisterOrgPage } from './components/RegisterOrgPage';
import { AboutSchoolStageModal } from './components/AboutSchoolStageModal';
import { SendOpportunityModal } from './components/SendOpportunityModal';
import { SmartUnlockScreen } from './components/SmartUnlockScreen';
import { StatusTab } from './components/StatusTab';
import { getTranslations } from './i18n/translations';
import { getLanguageByCode } from './i18n/worldLanguages';
import { onIdTokenChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth } from './firebase';
import { clearSwAuthSession, saveSwAuthSession } from './utils/swAuthBridge';
import {
  buildProfileFromRememberedDevice,
  clearRememberedDevice,
  clearRememberedDeviceFingerprint,
  getRememberedFirstName,
  hashAppLockPasswordLocal,
  readCachedDeviceContacts,
  readMissedCalls,
  readPersistedAuthToken,
  readProfileSnapshot,
  readRememberedDevice,
  RememberedDeviceSession,
  saveCachedDeviceContacts,
  saveMissedCalls,
  savePersistedAuthToken,
  saveProfileSnapshot,
  saveRememberedDevice,
  updateRememberedDeviceAppLock,
  updateRememberedDeviceFingerprint,
  verifyAppLockPasswordLocal,
} from './utils/deviceSession';
import {
  DUPLICATE_PHONE_CHANGE_ERROR,
  DUPLICATE_PHONE_SIGNUP_ERROR,
  hasCapacitorNativeContacts,
  normalizePhonePlus27,
  readCapacitorNativeContacts,
} from './utils/phone';
import {
  playMessageAlert,
  readSoundPrefs,
  saveSoundPrefs,
  silentUnlockAlertsAudio,
  startIncomingCallRingtone,
  stopIncomingCallRingtone,
  unlockAlertsAudioSession,
  unlockNotificationAudio,
} from './utils/soundAndVibration';
import {
  startOutgoingRingback,
  stopAllCallTones,
  unlockAudioManager,
} from './utils/audioManager.js';
import {
  clearAllSchoolStageNotifications,
  closeSchoolStageNotification,
  dispatchPushAlertViaBackend,
  dispatchSchoolStageNotification,
  ensurePushServiceWorker,
  getNotificationPermissionStatus,
  requestPushNotificationPermission,
  subscribeForegroundPushMessages,
  subscribeServiceWorkerNotificationActions,
  updateSchoolStageAppBadge,
} from './services/pushNotifications';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import {
  readAutoSaveMediaPref,
  saveAutoSaveMediaPref,
} from './utils/mediaSave';
import {
  clearOfflineChatCachesForUser,
  enqueueOfflineOutboxMessage,
  readCachedGroups,
  readCachedPrivateChats,
  readOfflineOutboxMessages,
  removeOfflineOutboxMessage,
  saveCachedGroups,
  saveCachedPrivateChats,
} from './utils/offlineMessageStore';
import {
  type SavedFriendRecord,
  addRemovedFriendId,
  clearRemovedFriendId,
  isPlaceholderFriendName,
  mergeSavedFriendsLists,
  readRemovedFriendIds,
  readSavedFriends,
  removeSavedFriend,
  upsertSavedFriend,
  writeRemovedFriendIds,
  writeSavedFriends,
} from './utils/savedFriends';
import {
  type CloudPublicProfile,
  addCloudCallIceCandidate,
  answerCloudCallSession,
  blockCloudUser,
  buildSharedChatId,
  checkCloudBlockRelationship,
  checkCloudPhoneAvailability,
  clearCloudPrivateThreadForMe,
  clearRemovedFriendFromCloud,
  cancelCloudFriendRequest,
  createCloudCallSession,
  createCloudStatus,
  deleteCloudCallSignal,
  cleanupCloudDuplicateFriendsAndRequests,
  deleteCloudMessageForEveryone,
  deleteCloudMessageForMe,
  deleteCloudStatus,
  ensureCloudPrivateThread,
  extractPeerUidFromChatId,
  fetchActiveIncomingCloudCall,
  fetchCloudCallSessionById,
  fetchCloudMissedCalls,
  fetchCloudOwnAccountProfile,
  fetchCloudPublicProfileByUid,
  isSharedCloudChatId,
  initAutoCloudSyncListener,
  initCloudFriendsSyncListener,
  markCloudMessagesDelivered,
  markCloudMessagesRead,
  markCloudThreadLatestDelivered,
  normalizeToCanonicalChatId,
  removeCloudFriend,
  removeStaleChatRowFromFirestore,
  repairCloudChatLink,
  resolveActiveFriendAccount,
  saveCloudSavedFriend,
  sendCloudCallSignal,
  sendCloudPrivateMessage,
  signInGoogleCloudSync,
  signOutGoogleCloudSync,
  subscribeCloudAcceptedFriends,
  subscribeCloudAuth,
  subscribeCloudBlockedUsers,
  subscribeCloudCallCandidates,
  subscribeCloudCallSession,
  subscribeCloudCallSignals,
  subscribeCloudContacts,
  subscribeCloudRemovedFriends,
  mapCloudFriendRequestToContactRequest,
  respondCloudFriendRequest,
  sendCloudFriendRequest,
  subscribeAllCloudUsersDirect,
  subscribeCloudFollowedPages,
  subscribeCloudFollowedSchoolPartnerships,
  subscribeCloudFriendRequests,
  subscribeCloudMissedCalls,
  subscribeCloudOfficialPagePosts,
  subscribeCloudOfficialPages,
  subscribeCloudPrivateThreads,
  subscribeCloudPublicDirectory,
  subscribeCloudStatuses,
  subscribeCloudThreadMessages,
  subscribeCloudYoungStarPages,
  subscribeIncomingCloudCalls,
  subscribeThreadPendingDeliveryReceipts,
  syncCloudContactEdge,
  syncMemberProfileToCloud,
  unblockCloudUser,
  updateCloudCallSessionStatus,
  updateCloudMemberPhoneNumber,
  updateCloudPresence,
  updateCloudTypingStatus,
  uploadCloudProfilePhoto,
} from './services/firebaseCloud';
import {
  canonicalEmailKey,
  canonicalPhoneMatchKey,
  isRealFirebaseUid,
} from './utils/canonicalIdentity';

function formatFirestoreUserError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown error');
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim();
    }
  } catch {
    // Not JSON-wrapped
  }
  if (raw.toLowerCase().includes('missing or insufficient permissions') || raw.includes('permission-denied')) {
    return 'Missing or insufficient Firestore permissions.';
  }
  if (raw.toLowerCase().includes('unauthenticated')) {
    return 'Please sign in again to continue.';
  }
  if (raw.toLowerCase().includes('quota exceeded')) {
    return 'Daily Firestore quota exceeded. Please try again tomorrow.';
  }
  return raw.slice(0, 140);
}

function isLegacyFriendOrThreadId(rawId?: string | null): boolean {
  const clean = (rawId || '').trim();
  if (!clean) return false;
  if (clean.startsWith('user-') || clean.startsWith('usr-') || clean.startsWith('local-') || clean.startsWith('temp-')) {
    return true;
  }
  if (clean.includes('_')) {
    const parts = clean.split(/__|_/).filter(Boolean);
    if (parts.some((p) => p.startsWith('user-') || p.startsWith('usr-') || p.startsWith('local-') || p.startsWith('temp-'))) {
      return true;
    }
  }
  return false;
}

const TAB_TO_PATH: Record<MainTab, string> = {
  chats: '/chats',
  updates: '/updates',
  'find-friends': '/find-friends',
  people: '/people',
  contacts: '/contacts',
  'same-school': '/same-school',
  profile: '/profile',
  status: '/status',
  pages: '/pages',
};

function pathToTab(pathname: string): MainTab | null {
  if (pathname.startsWith('/school/')) {
    return 'pages';
  }
  switch (pathname) {
    case '/chats':
    case '/dashboard':
    case '/':
      return 'chats';
    case '/updates':
      return 'updates';
    case '/find-friends':
      return 'find-friends';
    case '/people':
      return 'people';
    case '/contacts':
      return 'contacts';
    case '/same-school':
      return 'same-school';
    case '/profile':
      return 'profile';
    case '/status':
      return 'status';
    case '/pages':
      return 'pages';
    default:
      return null;
  }
}

function readLocationState() {
  const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search || '');
  const schoolMatch = pathname.match(/^\/school\/([^/]+)/i);
  const schoolPathId = schoolMatch?.[1] ? decodeURIComponent(schoolMatch[1]) : null;
  return {
    pathname,
    schoolPathId,
    orgParam: params.get('org'),
    inviteParam: params.get('invite'),
    pageParam: params.get('page') || params.get('school'),
    chatParam: params.get('chat') || params.get('chatId'),
    callParam: params.get('call'),
    emailParam: params.get('email'),
    magicEmailParam: params.get('magicEmail'),
    magicTokenParam: params.get('magicToken'),
  };
}

const GUEST_PLACEHOLDER_USER: UserProfile = {
  id: '',
  name: 'Guest',
  role: 'Public / Parent / Elder',
  phone: '',
  avatarKey: 'avatar-parent',
  isOnline: false,
  lastSeen: 'Offline',
  hideOnlineStatus: false,
  followedSchoolIds: [],
  followedPartnerIds: [],
  acceptedContactIds: [],
  blockedUserIds: [],
  inviteCode: '',
};

function buildSchoolsAttendedList(
  educationHistory?: UserProfile['educationHistory'],
  schoolName?: string,
  educationLevel?: UserProfile['educationLevel'],
  graduationYear?: string
): NonNullable<UserProfile['schoolsAttended']> {
  const list: NonNullable<UserProfile['schoolsAttended']> = [];
  const seen = new Set<string>();
  if (Array.isArray(educationHistory)) {
    for (const item of educationHistory.slice(0, 10)) {
      const cleanName = (item.institutionName || item.schoolName || '').trim().slice(0, 120);
      if (!cleanName) continue;
      const lower = (item.institutionLower || cleanName)
        .trim()
        .toLowerCase()
        .replace(/['’.,]/g, '')
        .replace(/\s+/g, ' ')
        .slice(0, 120);
      if (!lower) continue;
      const startYear = (item.startYear || '').replace(/\D/g, '').slice(0, 4);
      const endYear = (item.endYear || item.year || '').replace(/\D/g, '').slice(0, 4);
      const key = `${lower}|${startYear}|${endYear}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        schoolName: cleanName,
        schoolNameLower: lower,
        level: item.level || 'High School',
        startYear,
        endYear,
      });
    }
  }
  if (list.length === 0 && schoolName && schoolName.trim()) {
    const cleanName = schoolName.trim().slice(0, 120);
    const lower = cleanName.toLowerCase().replace(/['’.,]/g, '').replace(/\s+/g, ' ').slice(0, 120);
    if (lower) {
      list.push({
        schoolName: cleanName,
        schoolNameLower: lower,
        level: educationLevel || 'High School',
        startYear: '',
        endYear: (graduationYear || '').replace(/\D/g, '').slice(0, 4),
      });
    }
  }
  return list;
}

function discoveryToUserProfile(
  d: DiscoveryUser,
  existing: UserProfile | undefined,
  viewerId: string
): UserProfile {
  const parts = d.name.trim().split(/\s+/);
  const firstName = d.firstName || existing?.firstName || parts[0] || d.name;
  const surname = d.surname ?? existing?.surname ?? parts.slice(1).join(' ');
  const fullName = (d.fullName || d.name).trim();
  const isViewer = d.id === viewerId;
  const eduHistory = d.educationHistory ?? existing?.educationHistory;
  const schoolsAttended =
    d.schoolsAttended && d.schoolsAttended.length > 0
      ? d.schoolsAttended
      : existing?.schoolsAttended && existing.schoolsAttended.length > 0
      ? existing.schoolsAttended
      : buildSchoolsAttendedList(eduHistory, d.schoolName ?? existing?.schoolName, d.educationLevel ?? existing?.educationLevel, d.graduationYear ?? existing?.graduationYear);
  return {
    ...existing,
    id: d.id,
    name: fullName,
    fullName,
    username: d.username || existing?.username,
    firstName,
    surname,
    searchName: (d.searchName || fullName).toLowerCase(),
    searchFirstName: (d.searchFirstName || firstName).toLowerCase(),
    searchSurname: (d.searchSurname || surname).toLowerCase(),
    accountKind: d.accountKind,
    role: d.role,
    phone: d.phone ?? existing?.phone ?? '',
    email: existing?.email,
    verifiedOrgEmail: existing?.verifiedOrgEmail,
    organizationCode: existing?.organizationCode,
    organizationName: existing?.organizationName,
    organizationType: existing?.organizationType,
    avatarKey: d.avatarKey || existing?.avatarKey || 'avatar-parent',
    schoolId: existing?.schoolId,
    schoolName: d.schoolName ?? existing?.schoolName,
    educationLevel: d.educationLevel ?? existing?.educationLevel,
    graduationYear: d.graduationYear ?? existing?.graduationYear,
    educationHistory: eduHistory,
    schoolsAttended,
    isUnder18: Boolean(d.isUnder18),
    isVerifiedAdult: d.isVerifiedAdult ?? true,
    biometricEnabled: existing?.biometricEnabled,
    hasHardwareCredential: existing?.hasHardwareCredential,
    fingerprintRawId: existing?.fingerprintRawId,
    isOnline: Boolean(d.isOnline),
    lastSeen: d.lastSeen || (d.isOnline ? 'Online now' : 'Offline'),
    hideOnlineStatus: isViewer
      ? Boolean(existing?.hideOnlineStatus)
      : d.lastSeen === 'Status hidden' || Boolean(existing?.hideOnlineStatus),
    followedSchoolIds: existing?.followedSchoolIds ?? [],
    followedPartnerIds: existing?.followedPartnerIds ?? [],
    acceptedContactIds: existing?.acceptedContactIds ?? [],
    blockedUserIds: existing?.blockedUserIds ?? [],
    inviteCode:
      existing?.inviteCode || `SS-${(d.username || d.id).toUpperCase().slice(0, 8)}`,
    bio: existing?.bio,
  };
}

function getThreadSortTimestamp(thread: PrivateChatThread): number {
  if (typeof thread.updatedAtMs === 'number' && thread.updatedAtMs > 0) {
    return thread.updatedAtMs;
  }
  const lastMsg = thread.messages[thread.messages.length - 1];
  if (typeof lastMsg?.createdAtMs === 'number' && lastMsg.createdAtMs > 0) {
    return lastMsg.createdAtMs;
  }
  return 0;
}

function sortPrivateThreadsNewestFirst(threads: PrivateChatThread[]): PrivateChatThread[] {
  return [...threads].sort((a, b) => getThreadSortTimestamp(b) - getThreadSortTimestamp(a));
}

function readInstantLaunchBootstrap() {
  const remembered = readRememberedDevice();
  const rawSnapshot = readProfileSnapshot();
  const token = readPersistedAuthToken();
  const snapshot =
    rawSnapshot && rawSnapshot.id
      ? rawSnapshot
      : remembered
      ? buildProfileFromRememberedDevice(remembered)
      : null;
  const canOpenDirectlyToChats = Boolean(
    remembered && !remembered.appLockEnabled && snapshot && snapshot.id
  );
  return { remembered, snapshot, token, canOpenDirectlyToChats };
}

export default function App() {
  const initialBootstrapRef = useRef<ReturnType<typeof readInstantLaunchBootstrap> | null>(null);
  if (!initialBootstrapRef.current) {
    initialBootstrapRef.current = readInstantLaunchBootstrap();
  }
  const initialBootstrap = initialBootstrapRef.current;

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(
    initialBootstrap.canOpenDirectlyToChats
  );
  const [activeTab, setActiveTab] = useState<MainTab>(() => {
    if (initialBootstrap.canOpenDirectlyToChats) return 'chats';
    return pathToTab(readLocationState().pathname) || 'chats';
  });
  const [chatResetSignal, setChatResetSignal] = useState(0);
  const [focusFriendRequestsSignal, setFocusFriendRequestsSignal] = useState(0);
  const pwaInstall = usePWAInstall();
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [extrasMenuOpen, setExtrasMenuOpen] = useState(false);
  const [aboutSchoolStageOpen, setAboutSchoolStageOpen] = useState(false);
  const [proposalInquiryOpen, setProposalInquiryOpen] = useState(false);
  const [staleAccountPrompt, setStaleAccountPrompt] = useState<{
    peerId: string;
    chatId?: string;
    displayName: string;
  } | null>(null);
  const [removingStaleAccount, setRemovingStaleAccount] = useState(false);

  // Core live data state
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>(() => {
    if (initialBootstrap.canOpenDirectlyToChats && initialBootstrap.snapshot) {
      return [
        initialBootstrap.snapshot,
        ...INITIAL_DIRECTORY_USERS.filter((u) => u.id !== initialBootstrap.snapshot!.id),
      ];
    }
    return INITIAL_DIRECTORY_USERS;
  });
  const [blockedUsers, setBlockedUsers] = useState<DiscoveryUser[]>([]);
  const blockedUserIdsRef = useRef<Set<string>>(new Set());
  const [currentUserId, setCurrentUserId] = useState<string>(
    initialBootstrap.canOpenDirectlyToChats && initialBootstrap.snapshot
      ? initialBootstrap.snapshot.id
      : ''
  );
  const [schools, setSchools] = useState<School[]>(INITIAL_SCHOOLS);
  const [posts, setPosts] = useState<TalentPost[]>(INITIAL_POSTS);
  const [statuses, setStatuses] = useState<StatusUpdate[]>(INITIAL_STATUSES);
  const [privateChats, setPrivateChats] = useState<PrivateChatThread[]>(() => {
    if (initialBootstrap.canOpenDirectlyToChats && initialBootstrap.snapshot?.id) {
      const cached = readCachedPrivateChats(initialBootstrap.snapshot.id);
      if (cached.length > 0) return cached;
    }
    return INITIAL_PRIVATE_CHATS;
  });
  const [savedFriends, setSavedFriends] = useState<SavedFriendRecord[]>(() => {
    if (initialBootstrap.canOpenDirectlyToChats && initialBootstrap.snapshot?.id) {
      return readSavedFriends(initialBootstrap.snapshot.id);
    }
    return [];
  });
  const recordSavedFriendRef = useRef<
    ((entry: Partial<SavedFriendRecord> & { id: string }) => void) | null
  >(null);
  const updateExistingSavedFriendMetaRef = useRef<
    ((entry: Partial<SavedFriendRecord> & { id: string }) => void) | null
  >(null);
  const recentlyRemovedFriendIdsRef = useRef<Set<string>>(
    new Set(
      initialBootstrap.canOpenDirectlyToChats && initialBootstrap.snapshot?.id
        ? readRemovedFriendIds(initialBootstrap.snapshot.id)
        : []
    )
  );
  const [removedFriendIds, setRemovedFriendIds] = useState<string[]>(() =>
    initialBootstrap.canOpenDirectlyToChats && initialBootstrap.snapshot?.id
      ? readRemovedFriendIds(initialBootstrap.snapshot.id)
      : []
  );
  const [groups, setGroups] = useState<CommunityGroup[]>(() => {
    if (initialBootstrap.canOpenDirectlyToChats && initialBootstrap.snapshot?.id) {
      const cached = readCachedGroups(initialBootstrap.snapshot.id);
      if (cached.length > 0) return cached;
    }
    return INITIAL_GROUPS;
  });
  const [contactRequests, setContactRequests] = useState<ContactRequest[]>(INITIAL_CONTACT_REQUESTS);
  const [cloudFriendRequestsReady, setCloudFriendRequestsReady] = useState(false);
  const seenCloudFriendRequestIdsRef = useRef<Set<string>>(new Set());
  const friendRequestsInitializedRef = useRef(false);
  const cleanedDuplicateFriendsForUidRef = useRef<string | null>(null);
  const repairedLegacyFriendIdsRef = useRef<Set<string>>(new Set());
  const [reports, setReports] = useState<ModerationReport[]>(INITIAL_REPORTS);
  const [alerts, setAlerts] = useState<AppAlert[]>(INITIAL_ALERTS);
  const [headlineNews, setHeadlineNews] = useState<HeadlineNewsItem[]>(INITIAL_HEADLINE_NEWS);
  const [communityStats, setCommunityStats] = useState<CommunityStats>(INITIAL_COMMUNITY_STATS);
  const [verifiedPartners, setVerifiedPartners] = useState<VerifiedPartner[]>(
    INITIAL_VERIFIED_PARTNERS
  );
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOG);
  const [suggestedFriends, setSuggestedFriends] = useState<DiscoveryUser[]>([]);
  const [authSessionToken, setAuthSessionToken] = useState<string | null>(
    initialBootstrap.canOpenDirectlyToChats ? initialBootstrap.token : null
  );
  const authSessionTokenRef = useRef<string | null>(
    initialBootstrap.canOpenDirectlyToChats ? initialBootstrap.token : null
  );
  const currentUserIdRef = useRef<string>(
    initialBootstrap.canOpenDirectlyToChats && initialBootstrap.snapshot
      ? initialBootstrap.snapshot.id
      : ''
  );
  const groupsRef = useRef<CommunityGroup[]>(groups);
  groupsRef.current = groups;
  const openPrivateChatIdRef = useRef<string | null>(null);
  const openGroupChatIdRef = useRef<string | null>(null);
  const [cloudAuthState, setCloudAuthState] = useState<{
    authReady: boolean;
    firebaseUser: FirebaseUser | null;
  }>({ authReady: false, firebaseUser: null });
  const firebaseUidRef = useRef<string | null>(null);
  const cloudDirectoryIdsRef = useRef<Set<string>>(new Set());
  const requestedCloudPeerUidsRef = useRef<Set<string>>(new Set());
  const [openCloudThreadId, setOpenCloudThreadId] = useState<string | null>(null);
  const [pagesRefreshTick, setPagesRefreshTick] = useState(0);
  const [pageNotifications, setPageNotifications] = useState<OfficialPageNotification[]>([]);
  const [cloudOfficialPages, setCloudOfficialPages] = useState<OfficialPage[]>([]);
  const [cloudOfficialPosts, setCloudOfficialPosts] = useState<OfficialPagePost[]>([]);
  const [cloudYoungStars, setCloudYoungStars] = useState<YoungStarPage[]>([]);
  const [cloudFollowedPageIds, setCloudFollowedPageIds] = useState<string[]>([]);
  const cloudFollowedPageIdsRef = useRef<string[]>([]);
  const followedSchoolIdsRef = useRef<string[]>([]);
  const followedPartnerIdsRef = useRef<string[]>([]);
  const [seenCloudPagePostIds, setSeenCloudPagePostIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('schoolstage_seen_cloud_page_posts_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const activeTabRef = useRef<MainTab>(activeTab);
  activeTabRef.current = activeTab;
  const appLoadedAtMsRef = useRef<number>(Date.now());
  const lastNotifiedCloudMsgByThreadRef = useRef<Record<string, string>>({});
  const initialCloudThreadSyncDoneRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const unsubscribe = initAutoCloudSyncListener(() => {
      try {
        const raw = localStorage.getItem('schoolstage_user');
        if (raw) {
          const parsed = JSON.parse(raw) as {
            id?: string;
            name?: string;
            handle?: string;
            role?: string;
          };
          if (parsed && typeof parsed === 'object') return parsed;
        }
      } catch {
        // ignore corrupt localStorage entry
      }
      const activeId = currentUserIdRef.current;
      if (!activeId) return undefined;
      const activeProfile = directoryUsersRef.current.find((u) => u.id === activeId);
      if (!activeProfile) return undefined;
      return {
        id: activeProfile.id,
        name: activeProfile.fullName || activeProfile.name,
        handle: activeProfile.username || '',
        role: activeProfile.role,
      };
    });
    return () => unsubscribe();
  }, []);

  const recentNotifiedKeysRef = useRef<Map<string, number>>(new Map());
  const shouldProcessAlertKey = useCallback((key: string, ttlMs = 4500) => {
    if (!key) return true;
    const now = Date.now();
    const map = recentNotifiedKeysRef.current;
    if (map.size > 120) {
      for (const [k, ts] of map.entries()) {
        if (now - ts > ttlMs * 2) map.delete(k);
      }
    }
    const prevTs = map.get(key);
    if (typeof prevTs === 'number' && now - prevTs < ttlMs) {
      return false;
    }
    map.set(key, now);
    return true;
  }, []);
  const stampForegroundPushDedup = useCallback((key: string) => {
    if (!key) return;
    recentNotifiedKeysRef.current.set(key, Date.now());
  }, []);
  const isOnline = useOnlineStatus();
  const wasOfflineRef = useRef(false);
  const autoFollowedSchoolRef = useRef<string>('');
  const [routeState, setRouteState] = useState(() => readLocationState());
  const [redirectedFromProtected, setRedirectedFromProtected] = useState(false);
  const [requestedChatId, setRequestedChatId] = useState<string | null>(null);
  const [requestedGroupId, setRequestedGroupId] = useState<string | null>(null);
  const [requestedPageId, setRequestedPageId] = useState<string | null>(null);
  const [notificationPerm, setNotificationPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionStatus()
  );
  const [enablingAlerts, setEnablingAlerts] = useState(false);
  const [dismissedOsAlertPrompt, setDismissedOsAlertPrompt] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('schoolstage_dismissed_os_alert_prompt_v1') === '1';
    } catch {
      return false;
    }
  });
  const handledInitialChatParamRef = useRef<string | null>(null);
  const handledInitialSchoolPathRef = useRef<string | null>(null);
  const [recentFingerprintRawIds, setRecentFingerprintRawIds] = useState<string[]>([]);
  const [rememberedDevice, setRememberedDevice] = useState<RememberedDeviceSession | null>(
    () => initialBootstrap.remembered
  );
  const [restoringSession, setRestoringSession] = useState<boolean>(false);
  const backgroundSessionCheckedRef = useRef(false);
  const firebaseAutoRestoreAttemptedRef = useRef(false);

  // Modals & toast
  const [qrOpen, setQrOpen] = useState(false);
  const [qrMode, setQrMode] = useState<'share' | 'scan'>('share');
  const openQrModal = (mode: 'share' | 'scan' = 'share') => {
    setQrMode(mode);
    setQrOpen(true);
  };
  const handledInitialInviteRef = useRef<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [headlineWireOpen, setHeadlineWireOpen] = useState(false);
  const [publishHeadlineOpen, setPublishHeadlineOpen] = useState(false);
  const [moderationOpen, setModerationOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'post' | 'chat' | 'group' | 'profile' | 'media' | 'invitation';
    targetId: string;
    targetTitle: string;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [inAppBanner, setInAppBanner] = useState<InAppBannerItem | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const [matchedPhoneContacts, setMatchedPhoneContacts] = useState<MatchedSchoolStageContact[]>([]);
  const [missedCalls, setMissedCalls] = useState<MissedCallRecord[]>(() => readMissedCalls());
  const [offlineCatchUpSummary, setOfflineCatchUpSummary] = useState<OfflineCatchUpSummary | null>(
    null
  );
  const clearedMissedCallIdsRef = useRef<Set<string>>(
    (() => {
      if (typeof window === 'undefined') return new Set<string>();
      try {
        const raw = window.localStorage.getItem('schoolstage_cleared_missed_calls_v1');
        if (!raw) return new Set<string>();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
          ? new Set<string>(parsed.filter((x): x is string => typeof x === 'string'))
          : new Set<string>();
      } catch {
        return new Set<string>();
      }
    })()
  );
  const wentOfflineAtRef = useRef<number>(
    (() => {
      if (typeof window === 'undefined') return 0;
      try {
        const raw = window.localStorage.getItem('schoolstage_last_offline_at_v1');
        const num = raw ? Number(raw) : 0;
        return Number.isFinite(num) && num > 0 ? num : 0;
      } catch {
        return 0;
      }
    })()
  );
  const matchedSyncAttemptedRef = useRef(false);
  const autoRequestedNotifRef = useRef(false);
  const mediaReadinessRequestedForRef = useRef('');
  const [languageCode, setLanguageCode] = useState<string>('en');
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false);

  // Realtime WebSocket & WebRTC call state
  const [callSession, setCallSession] = useState<CallSessionState | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>('user');
  const [callMediaNotice, setCallMediaNotice] = useState<string | null>(null);
  const [autoSaveMedia, setAutoSaveMedia] = useState<boolean>(() => readAutoSaveMediaPref());

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const callSessionRef = useRef<CallSessionState | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const cloudCallUnsubsRef = useRef<Array<() => void>>([]);
  const activeCloudCallIdRef = useRef<string | null>(null);
  const activeCloudCallRoleRef = useRef<'caller' | 'callee' | null>(null);
  const callConnectedAtRef = useRef<number | null>(null);
  const outgoingRingTimeoutRef = useRef<number | null>(null);
  const loggedCallIdsRef = useRef<Set<string>>(new Set());
  const latestCloudThreadMsgsRef = useRef<{ threadId: string; msgs: ChatMessage[] } | null>(null);

  const currentUserRef = useRef<UserProfile>(GUEST_PLACEHOLDER_USER);
  const privateChatsRef = useRef(privateChats);
  privateChatsRef.current = privateChats;
  const missedCallsRef = useRef(missedCalls);
  missedCallsRef.current = missedCalls;
  const pageNotificationsRef = useRef(pageNotifications);
  pageNotificationsRef.current = pageNotifications;
  const cloudOfficialPostsRef = useRef(cloudOfficialPosts);
  cloudOfficialPostsRef.current = cloudOfficialPosts;
  const seenCloudPagePostIdsRef = useRef(seenCloudPagePostIds);
  seenCloudPagePostIdsRef.current = seenCloudPagePostIds;
  const directoryUsersRef = useRef(directoryUsers);
  directoryUsersRef.current = directoryUsers;
  const handleAcceptCallRef = useRef<((asType: CallType) => Promise<void>) | null>(null);
  const handleDeclineCallRef = useRef<(() => void) | null>(null);
  const pendingAutoAnswerCallIdRef = useRef<string | null>(null);
  const autoAnsweredCallIdsRef = useRef<Set<string>>(new Set());
  const tryOpenAndAnswerIncomingCallRef = useRef<
    ((callId?: string | null, autoAnswer?: boolean, fallbackCallType?: CallType) => Promise<void>) | null
  >(null);
  const logCallOutcomeInThreadRef = useRef<
    ((
      callId: string,
      threadId: string | undefined,
      callType: CallType,
      outcome: 'completed' | 'declined' | 'missed',
      durationSec?: number
    ) => Promise<void>) | null
  >(null);
  const subscribedIncomingCallIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    authSessionTokenRef.current = authSessionToken;
  }, [authSessionToken]);

  const t = getTranslations(languageCode);
  const activeLang = getLanguageByCode(languageCode);

  useEffect(() => {
    document.documentElement.lang = activeLang.code;
    document.documentElement.dir = activeLang.rtl ? 'rtl' : 'ltr';
  }, [activeLang.code, activeLang.rtl]);

  const navigate = (to: string, replace = false) => {
    const targetUrl = new URL(to, window.location.origin);
    const nextPathAndSearch = `${targetUrl.pathname}${targetUrl.search}`;
    const currentPathAndSearch = `${window.location.pathname}${window.location.search}`;
    if (nextPathAndSearch !== currentPathAndSearch) {
      if (replace) {
        window.history.replaceState({}, '', nextPathAndSearch);
      } else {
        window.history.pushState({}, '', nextPathAndSearch);
      }
    }
    const nextState = readLocationState();
    setRouteState(nextState);
    const nextTab = pathToTab(nextState.pathname);
    if (nextTab) {
      setActiveTab(nextTab);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onPopState = () => {
      const nextState = readLocationState();
      setRouteState(nextState);
      const nextTab = pathToTab(nextState.pathname);
      if (nextTab) {
        setActiveTab(nextTab);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
  };

  const showInAppBanner = useCallback((banner: InAppBannerItem) => {
    const prefs = readSoundPrefs();
    if (prefs.popUpBannersEnabled === false) return;
    const displayBanner: InAppBannerItem =
      prefs.showMessagePreview === false
        ? {
            ...banner,
            body:
              banner.kind === 'page' || banner.kind === 'event'
                ? 'New update — tap to view'
                : banner.kind === 'missed_call'
                ? 'Missed call — tap to view'
                : 'New message — tap to view',
          }
        : banner;
    setInAppBanner(displayBanner);
    if (bannerTimerRef.current) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setInAppBanner((prev) => (prev?.id === displayBanner.id ? null : prev));
    }, 6000);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  const currentUser =
    directoryUsers.find((u) => u.id === currentUserId) || GUEST_PLACEHOLDER_USER;
  currentUserRef.current = currentUser;

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
    followedSchoolIdsRef.current = currentUser.followedSchoolIds || [];
    followedPartnerIdsRef.current = currentUser.followedPartnerIds || [];
  }, [currentUserId, currentUser.followedSchoolIds, currentUser.followedPartnerIds]);

  const recordSavedFriend = useCallback(
    (entry: Partial<SavedFriendRecord> & { id: string }) => {
      const myId = currentUserIdRef.current || currentUser.id;
      const myFbUid = firebaseUidRef.current;
      const rawPeerId = (entry.id || '').trim();
      if (
        !myId ||
        !rawPeerId ||
        rawPeerId === myId ||
        (myFbUid && rawPeerId === myFbUid) ||
        recentlyRemovedFriendIdsRef.current.has(rawPeerId)
      ) {
        return;
      }
      const existingDir = directoryUsersRef.current.find((u) => u.id === rawPeerId);
      const isGoodName = (val?: string) =>
        Boolean(
          val &&
            val.trim() &&
            val !== 'SchoolStage Friend' &&
            val !== 'SchoolStage Member' &&
            !val.includes('@')
        );
      const resolvedName = isGoodName(entry.name)
        ? entry.name!.trim()
        : isGoodName(existingDir?.fullName)
        ? existingDir!.fullName!
        : isGoodName(existingDir?.name)
        ? existingDir!.name
        : (entry.name || existingDir?.fullName || existingDir?.name || 'SchoolStage Friend').trim();
      const resolvedSchool = (entry.school || existingDir?.schoolName || '').trim();
      const resolvedAvatar =
        entry.avatar && entry.avatar !== 'avatar-parent'
          ? entry.avatar
          : existingDir?.avatarKey || entry.avatar || 'avatar-parent';
      const resolvedTimestamp =
        typeof entry.lastTimestamp === 'number' && Number.isFinite(entry.lastTimestamp)
          ? Math.max(0, Math.floor(entry.lastTimestamp))
          : Date.now();
      const resolvedHandle = (entry.handle || existingDir?.username || '').trim();
      const nextList = upsertSavedFriend(myId, {
        id: rawPeerId,
        friendId: rawPeerId,
        name: resolvedName,
        ...(resolvedHandle ? { handle: resolvedHandle } : {}),
        school: resolvedSchool,
        avatar: resolvedAvatar,
        lastMessage: (entry.lastMessage || '').trim(),
        lastTimestamp: resolvedTimestamp,
        ...(entry.addedAt ? { addedAt: entry.addedAt } : {}),
      });
      setSavedFriends(nextList);
      const persistedRecord = nextList.find((item) => item.id === rawPeerId);
      if (persistedRecord) {
        void saveCloudSavedFriend(persistedRecord, {
          id: currentUser.id,
          name: currentUser.name,
          fullName: currentUser.fullName,
          displayName: currentUser.displayName,
          firstName: currentUser.firstName,
          surname: currentUser.surname,
          email: currentUser.email,
          schoolName: currentUser.schoolName,
          phone: currentUser.phone,
        });
      }
    },
    [
      currentUser.id,
      currentUser.name,
      currentUser.fullName,
      currentUser.displayName,
      currentUser.firstName,
      currentUser.surname,
      currentUser.email,
      currentUser.schoolName,
      currentUser.phone,
    ]
  );

  const updateExistingSavedFriendMeta = useCallback(
    (entry: Partial<SavedFriendRecord> & { id: string }) => {
      const myId = currentUserIdRef.current || currentUser.id;
      const myFbUid = firebaseUidRef.current;
      const rawPeerId = (entry.id || '').trim();
      if (
        !myId ||
        !rawPeerId ||
        rawPeerId === myId ||
        (myFbUid && rawPeerId === myFbUid) ||
        recentlyRemovedFriendIdsRef.current.has(rawPeerId)
      ) {
        return;
      }
      const existing = readSavedFriends(myId).find(
        (f) => f.id === rawPeerId || f.friendId === rawPeerId
      );
      // Only update metadata for friends that are ALREADY saved; never resurrect unfriended peers or non-friends.
      if (!existing) return;
      const existingDir = directoryUsersRef.current.find((u) => u.id === rawPeerId);
      const isGoodName = (val?: string) =>
        Boolean(
          val &&
            val.trim() &&
            val !== 'SchoolStage Friend' &&
            val !== 'SchoolStage Member' &&
            !val.includes('@')
        );
      const resolvedName = isGoodName(entry.name)
        ? entry.name!.trim()
        : isGoodName(existing.name)
        ? existing.name
        : isGoodName(existingDir?.fullName)
        ? existingDir!.fullName!
        : isGoodName(existingDir?.name)
        ? existingDir!.name
        : existing.name || 'SchoolStage Friend';
      const nextList = upsertSavedFriend(myId, {
        ...existing,
        id: rawPeerId,
        friendId: rawPeerId,
        name: resolvedName,
        school: (entry.school || existing.school || existingDir?.schoolName || '').trim(),
        avatar:
          entry.avatar && entry.avatar !== 'avatar-parent'
            ? entry.avatar
            : existing.avatar || existingDir?.avatarKey || 'avatar-parent',
        lastMessage: (entry.lastMessage ?? existing.lastMessage ?? '').trim(),
        lastTimestamp: Math.max(
          existing.lastTimestamp || 0,
          typeof entry.lastTimestamp === 'number' && Number.isFinite(entry.lastTimestamp)
            ? Math.max(0, Math.floor(entry.lastTimestamp))
            : 0
        ),
      });
      setSavedFriends(nextList);
    },
    [currentUser.id]
  );

  useEffect(() => {
    recordSavedFriendRef.current = recordSavedFriend;
    updateExistingSavedFriendMetaRef.current = updateExistingSavedFriendMeta;
  }, [recordSavedFriend, updateExistingSavedFriendMeta]);

  useEffect(() => {
    callSessionRef.current = callSession;
  }, [callSession]);

  const cleanupCallMedia = () => {
    stopAllCallTones();
    if (outgoingRingTimeoutRef.current) {
      window.clearTimeout(outgoingRingTimeoutRef.current);
      outgoingRingTimeoutRef.current = null;
    }
    cloudCallUnsubsRef.current.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // ignore unsubscribe failure
      }
    });
    cloudCallUnsubsRef.current = [];
    subscribedIncomingCallIdsRef.current.clear();
    activeCloudCallIdRef.current = null;
    activeCloudCallRoleRef.current = null;
    callConnectedAtRef.current = null;
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
    }
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setIsMuted(false);
    setIsCameraOff(false);
    setCameraFacingMode('user');
    setCallMediaNotice(null);
  };

  useEffect(() => {
    return () => {
      cleanupCallMedia();
    };
  }, []);

  const sendWsPayload = (payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const acquireUserMedia = async (
    wantVideo: boolean,
    facingMode: 'user' | 'environment' = 'user'
  ): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCallMediaNotice('Browser camera/microphone API unavailable — showing safe call stage.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: wantVideo ? { facingMode, width: { ideal: 640 }, height: { ideal: 480 } } : false,
      });
      setCallMediaNotice(null);
      return stream;
    } catch {
      if (wantVideo) {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          setIsCameraOff(true);
          setCallMediaNotice('Camera unavailable — continuing with live microphone audio.');
          return audioOnly;
        } catch {
          setIsCameraOff(true);
          setCallMediaNotice('Camera & microphone permissions blocked — preview mode active.');
          return null;
        }
      }
      setCallMediaNotice('Microphone permission blocked — preview mode active.');
      return null;
    }
  };

  const createPeerConnection = (
    callId: string,
    toUserId: string,
    targetType: 'private' | 'group',
    role: 'caller' | 'callee' = 'caller'
  ) => {
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
      ],
    });

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        const candJson = ev.candidate.toJSON();
        sendWsPayload({
          type: 'call:ice',
          eventId: `ice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          callId,
          toUserId,
          targetType,
          candidate: candJson,
        });
        if (activeCloudCallIdRef.current === callId && firebaseUidRef.current) {
          void addCloudCallIceCandidate(callId, role, candJson).catch(() => {});
        } else if (firebaseUidRef.current && cloudDirectoryIdsRef.current.has(toUserId)) {
          void sendCloudCallSignal({
            toUid: toUserId,
            callId,
            callType: callSessionRef.current?.callType || 'audio',
            targetType,
            targetId: callSessionRef.current?.targetId || callId,
            signalType: 'ice',
            fromName: currentUser.name,
            fromAvatarKey: currentUser.avatarKey,
            candidate: candJson,
          }).catch(() => {});
        }
      }
    };

    pc.ontrack = (ev) => {
      const [stream] = ev.streams;
      if (stream) {
        setRemoteStream(stream);
      } else if (ev.track) {
        setRemoteStream((prev) => {
          const next = prev ? new MediaStream(prev.getTracks()) : new MediaStream();
          if (!next.getTracks().some((t) => t.id === ev.track.id)) {
            next.addTrack(ev.track);
          }
          return next;
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        if (!callConnectedAtRef.current) {
          callConnectedAtRef.current = Date.now();
        }
        setCallSession((prev) => (prev ? { ...prev, status: 'connected' } : null));
      }
    };

    pcRef.current = pc;
    return pc;
  };
useEffect(() => {
  if (!currentUser?.id) return;
  const incomingPending = contactRequests.filter(
    (r) =>
      r.status === 'pending' &&
      (!r.fromUserId || r.fromUserId !== currentUser.id)
  );
  if (incomingPending.length === 0) return;

  setPageNotifications((prev) => {
    const existingIds = new Set(prev.map((n) => n.id));
    const additions: OfficialPageNotification[] = incomingPending
      .filter((r) => !existingIds.has(`freq_${r.id}`))
      .map((r) => ({
        id: `freq_${r.id}`,
        pageId: 'friend-requests',
        postId: r.id,
        organizationCode: '',
        organizationName: r.senderName || 'SchoolStage Member',
        organizationType: 'School',
        title: 'New Friend Request',
        previewText: `${r.senderName || 'Someone'} sent you a friend request`,
        mediaType: 'none',
        createdAt: r.createdAt || new Date().toISOString(),
        read: false,
      }));
    return additions.length > 0 ? [...additions, ...prev] : prev;
  });
}, [contactRequests, currentUser?.id]);


  const loadLiveSocialData = async (token: string, viewerId: string) => {
    if (!token || !viewerId) return;
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [chatsRes, statusRes, headlinesRes, pageNotifRes] = await Promise.all([
        fetch('/api/chats', { headers }),
        fetch('/api/statuses', { headers }),
        fetch('/api/headlines'),
        fetch('/api/pages/notifications', { headers }),
      ]);

      if (chatsRes.ok) {
        const chatsData = (await chatsRes.json()) as {
          threads?: PrivateChatThread[];
          groups?: CommunityGroup[];
          contactRequests?: ContactRequest[];
          directoryUsers?: DiscoveryUser[];
          suggestedFriends?: DiscoveryUser[];
          blockedUsers?: DiscoveryUser[];
          blockedUserIds?: string[];
          acceptedContactIds?: string[];
        };
        if (Array.isArray(chatsData.threads)) {
          setPrivateChats((prev) => {
            const byId = new Map<string, PrivateChatThread>();
            // Preserve Firestore cloud threads (uidA__uidB) and any locally queued offline messages
            const pendingByThread = new Map<string, ChatMessage[]>();
            for (const existingThread of prev) {
              const pending = existingThread.messages.filter((m) => m.pendingOffline);
              if (pending.length > 0) {
                pendingByThread.set(existingThread.id, pending);
              }
              if (isSharedCloudChatId(existingThread.id)) {
                byId.set(existingThread.id, existingThread);
              }
            }
            for (const st of chatsData.threads!) {
              const existing = byId.get(st.id);
              const base = existing ? { ...existing, ...st } : st;
              const pending = pendingByThread.get(st.id);
              if (pending && pending.length > 0) {
                const seenIds = new Set(base.messages.map((m) => m.id));
                const extra = pending.filter((p) => !seenIds.has(p.id));
                byId.set(st.id, extra.length > 0 ? { ...base, messages: [...base.messages, ...extra] } : base);
              } else {
                byId.set(st.id, base);
              }
            }
            return sortPrivateThreadsNewestFirst(Array.from(byId.values()));
          });
        }
        if (Array.isArray(chatsData.groups)) {
          setGroups((prev) => {
            const pendingByGroup = new Map<string, ChatMessage[]>();
            for (const g of prev) {
              const pending = g.messages.filter((m) => m.pendingOffline);
              if (pending.length > 0) pendingByGroup.set(g.id, pending);
            }
            return chatsData.groups!.map((g) => {
              const pending = pendingByGroup.get(g.id);
              if (!pending || pending.length === 0) return g;
              const seen = new Set(g.messages.map((m) => m.id));
              const extra = pending.filter((p) => !seen.has(p.id));
              return extra.length > 0 ? { ...g, messages: [...g.messages, ...extra] } : g;
            });
          });
        }
        if (Array.isArray(chatsData.contactRequests)) setContactRequests(chatsData.contactRequests);
        if (Array.isArray(chatsData.suggestedFriends)) setSuggestedFriends(chatsData.suggestedFriends);
        if (Array.isArray(chatsData.blockedUsers)) setBlockedUsers(chatsData.blockedUsers);

        const nextBlocked = Array.isArray(chatsData.blockedUserIds)
          ? chatsData.blockedUserIds
          : [];
        const nextAccepted = Array.isArray(chatsData.acceptedContactIds)
          ? chatsData.acceptedContactIds
          : [];
        const incomingDirectory = Array.isArray(chatsData.directoryUsers)
          ? chatsData.directoryUsers
          : [];

        setDirectoryUsers((prev) => {
          const prevMap = new Map<string, UserProfile>();
          prev.forEach((u) => prevMap.set(u.id, u));
          const merged: UserProfile[] = [];
          const seenIds = new Set<string>();

          for (const d of incomingDirectory) {
            if (d.id !== viewerId && nextBlocked.includes(d.id)) continue;
            const profile = discoveryToUserProfile(d, prevMap.get(d.id), viewerId);
            if (d.id === viewerId) {
              profile.acceptedContactIds = nextAccepted;
              profile.blockedUserIds = nextBlocked;
            }
            merged.push(profile);
            seenIds.add(d.id);
          }

          // Preserve already-loaded Firestore cloud directory profiles so cloud threads never lose peer names/avatars
          for (const prevUser of prev) {
            if (seenIds.has(prevUser.id)) continue;
            if (prevUser.id !== viewerId && nextBlocked.includes(prevUser.id)) continue;
            if (cloudDirectoryIdsRef.current.has(prevUser.id) || prevUser.id === viewerId) {
              merged.push(
                prevUser.id === viewerId
                  ? {
                      ...prevUser,
                      acceptedContactIds: nextAccepted,
                      blockedUserIds: nextBlocked,
                    }
                  : prevUser
              );
              seenIds.add(prevUser.id);
            }
          }

          return merged;
        });
      }

      if (statusRes.ok) {
        const statusData = (await statusRes.json()) as { statuses?: StatusUpdate[] };
        if (Array.isArray(statusData.statuses)) {
          setStatuses(statusData.statuses);
        }
      }

      if (headlinesRes.ok) {
        const headlinesData = (await headlinesRes.json()) as { headlines?: HeadlineNewsItem[] };
        if (Array.isArray(headlinesData.headlines)) {
          setHeadlineNews(headlinesData.headlines);
        }
      }

      if (pageNotifRes.ok) {
        const notifData = (await pageNotifRes.json()) as {
          notifications?: OfficialPageNotification[];
        };
        if (Array.isArray(notifData.notifications)) {
          setPageNotifications((prev) => {
            const serverIds = new Set(notifData.notifications!.map((n) => n.id));
            const cloudOnly = prev.filter(
              (n) => n.id.startsWith('cloud-post-') && !serverIds.has(n.id)
            );
            return [...cloudOnly, ...notifData.notifications!];
          });
        }
      }
    } catch {
      // keep current state on transient network failure
    }
  };

  const refreshSuggestedFriends = async (token: string) => {
    if (!token) return;
    try {
      const res = await fetch('/api/users/suggested', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { suggestedFriends?: DiscoveryUser[] };
      if (Array.isArray(data.suggestedFriends)) {
        setSuggestedFriends(data.suggestedFriends);
      }
    } catch {
      // ignore transient network errors
    }
  };

  const handleDismissSuggestedFriend = (targetUserId: string) => {
    setSuggestedFriends((prev) => prev.filter((u) => u.id !== targetUserId));
    if (!authSessionToken) return;
    fetch('/api/users/suggested/dismiss', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({ targetUserId }),
    }).catch(() => {});
  };

  const handleResetDismissedSuggestions = () => {
    if (!authSessionToken) return;
    fetch('/api/users/suggested/reset-dismissed', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { suggestedFriends?: DiscoveryUser[] } | null) => {
        if (data && Array.isArray(data.suggestedFriends)) {
          setSuggestedFriends(data.suggestedFriends);
        }
      })
      .catch(() => {});
  };

  // Connect WebSocket for realtime presence, chat messages, statuses, blocking & call signaling
  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        const token = authSessionTokenRef.current;
        if (token) {
          ws.send(JSON.stringify({ type: 'register', token }));
        }
      };

      ws.onmessage = async (ev) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(ev.data as string) as Record<string, unknown>;
        } catch {
          return;
        }

        const viewerId = currentUserIdRef.current;

        if (data.type === 'headlines:sync' && Array.isArray(data.headlines)) {
          const synced = data.headlines as HeadlineNewsItem[];
          setHeadlineNews(synced);
          return;
        }

        if (data.type === 'stats:sync' && data.stats) {
          setCommunityStats(data.stats as CommunityStats);
          return;
        }

        if (data.type === 'presence:update') {
          const targetId = typeof data.userId === 'string' ? data.userId : '';
          const incomingUser = data.user as DiscoveryUser | undefined;
          const isOnline = Boolean(data.isOnline);
          const lastSeen = typeof data.lastSeen === 'string' ? data.lastSeen : '';
          if (!targetId) return;

          setDirectoryUsers((prev) => {
            const exists = prev.some((u) => u.id === targetId);
            if (exists) {
              return prev.map((u) => {
                if (u.id !== targetId) return u;
                const nextProfile = incomingUser
                  ? discoveryToUserProfile(incomingUser, u, viewerId)
                  : { ...u };
                return {
                  ...nextProfile,
                  isOnline,
                  lastSeen: lastSeen || nextProfile.lastSeen,
                  hideOnlineStatus:
                    targetId === viewerId
                      ? u.hideOnlineStatus
                      : lastSeen === 'Status hidden',
                };
              });
            }
            if (!incomingUser) return prev;
            return [discoveryToUserProfile(incomingUser, undefined, viewerId), ...prev];
          });
          return;
        }

        if (data.type === 'directory:user-updated' && data.user) {
          const incomingUser = data.user as DiscoveryUser;
          setDirectoryUsers((prev) => {
            const existing = prev.find((u) => u.id === incomingUser.id);
            const nextProfile = discoveryToUserProfile(incomingUser, existing, viewerId);
            if (existing) {
              return prev.map((u) => (u.id === incomingUser.id ? nextProfile : u));
            }
            return [nextProfile, ...prev];
          });
          if (authSessionTokenRef.current) {
            void refreshSuggestedFriends(authSessionTokenRef.current);
          }
          return;
        }

        if (data.type === 'chat:thread' && data.thread) {
          const incomingThread = data.thread as PrivateChatThread;
          const peerUser = data.peerUser as DiscoveryUser | undefined;
          if (peerUser) {
            setDirectoryUsers((prev) => {
              const existing = prev.find((u) => u.id === peerUser.id);
              const nextProfile = discoveryToUserProfile(peerUser, existing, viewerId);
              return existing
                ? prev.map((u) => (u.id === peerUser.id ? nextProfile : u))
                : [nextProfile, ...prev];
            });
          }
          setPrivateChats((prev) =>
            prev.some((c) => c.id === incomingThread.id) ? prev : [incomingThread, ...prev]
          );
          return;
        }

        if (data.type === 'group:created' && data.group) {
          const incomingGroup = data.group as CommunityGroup;
          setGroups((prev) =>
            prev.some((g) => g.id === incomingGroup.id) ? prev : [incomingGroup, ...prev]
          );
          return;
        }

        if (data.type === 'group:updated' && data.group) {
          const updatedGroup = data.group as CommunityGroup;
          setGroups((prev) => {
            const exists = prev.some((g) => g.id === updatedGroup.id);
            return exists
              ? prev.map((g) => (g.id === updatedGroup.id ? updatedGroup : g))
              : [updatedGroup, ...prev];
          });
          return;
        }

        if (data.type === 'group:removed' && typeof data.groupId === 'string') {
          const removedGroupId = data.groupId;
          if (openGroupChatIdRef.current === removedGroupId) {
            openGroupChatIdRef.current = null;
          }
          setGroups((prev) => prev.filter((g) => g.id !== removedGroupId));
          showToast('Group membership updated by Group Admin.');
          return;
        }

        if (data.type === 'contact-request:new' && data.request) {
          const req = data.request as ContactRequest;
          const fromUser = data.fromUser as DiscoveryUser | undefined;
          if (fromUser) {
            setDirectoryUsers((prev) => {
              const existing = prev.find((u) => u.id === fromUser.id);
              const nextProfile = discoveryToUserProfile(fromUser, existing, viewerId);
              return existing
                ? prev.map((u) => (u.id === fromUser.id ? nextProfile : u))
                : [nextProfile, ...prev];
            });
          }
          setContactRequests((prev) =>
            prev.some((r) => r.id === req.id) ? prev : [req, ...prev]
          );
          if (fromUser && req.toUserId === viewerId) {
            showToast(`New connection request from ${fromUser.name}`);
          }
          return;
        }

        if (data.type === 'contact-request:updated' && data.request) {
          const updatedReq = data.request as ContactRequest;
          setContactRequests((prev) =>
            prev.map((r) => (r.id === updatedReq.id ? updatedReq : r))
          );
          if (updatedReq.status === 'accepted') {
            const partnerId =
              updatedReq.fromUserId === viewerId ? updatedReq.toUserId : updatedReq.fromUserId;
            setDirectoryUsers((prev) =>
              prev.map((u) =>
                u.id === viewerId
                  ? {
                      ...u,
                      acceptedContactIds: Array.from(
                        new Set([...u.acceptedContactIds, partnerId])
                      ),
                    }
                  : u
              )
            );
          }
          return;
        }

        if (data.type === 'status:new' && data.status) {
          const incomingStatus = data.status as StatusUpdate;
          setStatuses((prev) =>
            prev.some((s) => s.id === incomingStatus.id) ? prev : [incomingStatus, ...prev]
          );
          return;
        }

        if (data.type === 'status:delete' && typeof data.statusId === 'string') {
          const removedId = data.statusId;
          setStatuses((prev) => prev.filter((s) => s.id !== removedId));
          return;
        }

        if (data.type === 'user:blocked') {
          const blockerId = typeof data.blockerId === 'string' ? data.blockerId : '';
          const targetUserId = typeof data.targetUserId === 'string' ? data.targetUserId : '';
          const otherId = blockerId === viewerId ? targetUserId : blockerId;

          if (blockerId === viewerId && Array.isArray(data.blockedUserIds)) {
            const nextBlocked = data.blockedUserIds as string[];
            setDirectoryUsers((prev) =>
              prev.map((u) =>
                u.id === viewerId
                  ? {
                      ...u,
                      blockedUserIds: nextBlocked,
                      acceptedContactIds: u.acceptedContactIds.filter((id) => id !== targetUserId),
                    }
                  : u
              )
            );
          }

          if (otherId) {
            setDirectoryUsers((prev) => prev.filter((u) => u.id !== otherId));
            setPrivateChats((prev) => prev.filter((c) => !c.participantIds.includes(otherId)));
            setContactRequests((prev) =>
              prev.filter((r) => r.fromUserId !== otherId && r.toUserId !== otherId)
            );
            setStatuses((prev) => prev.filter((s) => s.ownerId !== otherId));
            if (callSessionRef.current?.peerUserId === otherId) {
              cleanupCallMedia();
              setCallSession(null);
            }
          }
          return;
        }

        if (data.type === 'user:unblocked') {
          const blockerId = typeof data.blockerId === 'string' ? data.blockerId : '';
          const targetUserId = typeof data.targetUserId === 'string' ? data.targetUserId : '';
          const unblockedUser = data.unblockedUser as DiscoveryUser | undefined;

          if (blockerId === viewerId && Array.isArray(data.blockedUserIds)) {
            const nextBlocked = data.blockedUserIds as string[];
            setDirectoryUsers((prev) =>
              prev.map((u) => (u.id === viewerId ? { ...u, blockedUserIds: nextBlocked } : u))
            );
            setBlockedUsers((prev) => prev.filter((b) => b.id !== targetUserId));
          }
          if (unblockedUser) {
            setDirectoryUsers((prev) => {
              const existing = prev.find((u) => u.id === unblockedUser.id);
              const nextProfile = discoveryToUserProfile(unblockedUser, existing, viewerId);
              return existing
                ? prev.map((u) => (u.id === unblockedUser.id ? nextProfile : u))
                : [nextProfile, ...prev];
            });
          }
          if (authSessionTokenRef.current && viewerId) {
            loadLiveSocialData(authSessionTokenRef.current, viewerId);
          }
          return;
        }

        if (data.type === 'headline:new' && data.headline) {
          const incoming = data.headline as HeadlineNewsItem;
          setHeadlineNews((prev) =>
            prev.some((h) => h.id === incoming.id) ? prev : [incoming, ...prev]
          );
          const alertPrefix =
            incoming.category === 'Government Partnership'
              ? 'GOV PARTNER'
              : incoming.category === 'SABC & Programs'
              ? 'SABC & PROGRAMS'
              : incoming.category === 'Big Brand & Private'
              ? 'BIG BRAND PARTNER'
              : incoming.category === 'Declined / Refused'
              ? 'PUBLIC NOTICE · REFUSED'
              : incoming.category.toUpperCase();
          setAlerts((prev) => [
            {
              id: `alert-hl-${incoming.id}`,
              kind: 'headline',
              title: `${alertPrefix} · HEADLINE NEWS`,
              body: incoming.headline,
              timestamp: incoming.createdAt || 'Just now',
              read: false,
              schoolId: incoming.schoolId,
            },
            ...prev,
          ]);
          showToast(`Headline News: ${incoming.headline}`);
          void playMessageAlert({ kind: 'event' });
          showInAppBanner({
            id: `banner-hl-${incoming.id}`,
            kind: 'event',
            title: `${alertPrefix} · School Event`,
            body: incoming.headline,
            pageId: incoming.schoolId,
            badgeLabel: 'School Event Alert',
          });
          void dispatchSchoolStageNotification({
            title: 'SchoolStage Event Alert',
            body: incoming.headline,
            kind: 'event',
            pageId: incoming.schoolId,
            tag: incoming.id,
          });
          return;
        }

        if (data.type === 'page:follower-updated') {
          setPagesRefreshTick((n) => n + 1);
          return;
        }

        if (data.type === 'page:post-published') {
          setPagesRefreshTick((n) => n + 1);
          const token = authSessionTokenRef.current;
          if (token) {
            fetch('/api/pages/notifications', {
              headers: { Authorization: `Bearer ${token}` },
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((nData: { notifications?: OfficialPageNotification[] } | null) => {
                if (nData && Array.isArray(nData.notifications)) {
                  setPageNotifications(nData.notifications);
                  const notif = data.notification as OfficialPageNotification | undefined;
                  if (notif && nData.notifications.some((item) => item.id === notif.id)) {
                    showToast(`Update · ${notif.organizationName}`);
                    void playMessageAlert({ kind: 'event' });
                    showInAppBanner({
                      id: `banner-page-${notif.id}`,
                      kind: 'page',
                      title: notif.organizationName,
                      body: notif.previewText || 'New Official Page announcement',
                      pageId: notif.pageId,
                      badgeLabel: notif.categoryTag || 'Official Page Update',
                    });
                    void dispatchSchoolStageNotification({
                      title: `${notif.organizationName} · ${notif.categoryTag || 'Update'}`,
                      body: notif.previewText || 'New announcement posted on SchoolStage',
                      kind: 'page',
                      pageId: notif.pageId,
                      tag: notif.id,
                    });
                  }
                }
              })
              .catch(() => {});
          }
          return;
        }

        if (data.type === 'chat:typing') {
          const threadId = data.threadId as string | undefined;
          const fromUserId = data.fromUserId as string | undefined;
          const status = (data.status === 'typing' || data.status === 'recording'
            ? data.status
            : null) as TypingActivityStatus;
          if (!threadId || !fromUserId || fromUserId === viewerId) return;
          setPrivateChats((prev) =>
            prev.map((c) => {
              if (c.id !== threadId) return c;
              return {
                ...c,
                typingStatus: {
                  ...(c.typingStatus || {}),
                  [fromUserId]: status,
                },
                typingUpdatedAt: {
                  ...(c.typingUpdatedAt || {}),
                  [fromUserId]: status ? Date.now() : 0,
                },
              };
            })
          );
          return;
        }

        if (data.type === 'chat:message-deleted') {
          const threadId = data.threadId as string | undefined;
          const messageId = data.messageId as string | undefined;
          const mode = data.mode as 'me' | 'everyone' | undefined;
          if (!threadId || !messageId || mode !== 'everyone') return;
          const deletedAt = typeof data.deletedAt === 'string' ? data.deletedAt : new Date().toISOString();
          setPrivateChats((prev) =>
            prev.map((c) =>
              c.id !== threadId
                ? c
                : {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id !== messageId
                        ? m
                        : {
                            ...m,
                            kind: 'text',
                            text: 'This message was deleted',
                            mediaUrl: undefined,
                            mediaCaption: undefined,
                            fileName: undefined,
                            location: undefined,
                            voiceNote: undefined,
                            deletedForEveryone: true,
                            deletedAt,
                          }
                    ),
                  }
            )
          );
          return;
        }

        if (data.type === 'chat:message') {
          const msg = data.message as ChatMessage | undefined;
          const scope = data.scope as 'private' | 'group' | undefined;
          const targetId = data.targetId as string | undefined;
          if (!msg || !targetId) return;

          const senderUser = data.senderUser as DiscoveryUser | undefined;
          if (senderUser) {
            setDirectoryUsers((prev) => {
              const existing = prev.find((u) => u.id === senderUser.id);
              const nextProfile = discoveryToUserProfile(senderUser, existing, viewerId);
              return existing
                ? prev.map((u) => (u.id === senderUser.id ? nextProfile : u))
                : [nextProfile, ...prev];
            });
          }

          if (scope === 'private') {
            const incomingThread = data.thread as PrivateChatThread | undefined;
            const isOpenCurrently = openPrivateChatIdRef.current === targetId;
            const isTabVisible =
              typeof document !== 'undefined' && document.visibilityState === 'visible';
            const isTabFocused =
              typeof document === 'undefined' || typeof document.hasFocus !== 'function'
                ? isTabVisible
                : document.hasFocus();
            const isActivelyViewing =
              isOpenCurrently &&
              activeTabRef.current === 'chats' &&
              isTabVisible &&
              isTabFocused;
            if (isActivelyViewing && msg.senderId !== viewerId && authSessionTokenRef.current) {
              fetch(`/api/chats/${encodeURIComponent(targetId)}/read`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${authSessionTokenRef.current}` },
              }).catch(() => {});
            } else if (msg.senderId !== viewerId && authSessionTokenRef.current) {
              fetch(`/api/chats/${encodeURIComponent(targetId)}/delivered`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${authSessionTokenRef.current}` },
              }).catch(() => {});
            }

            if (msg.senderId !== viewerId && shouldProcessAlertKey(`msg:${msg.id}`)) {
              const previewBody =
                msg.kind === 'image'
                  ? 'Sent a photo'
                  : msg.kind === 'video'
                  ? 'Sent a video'
                  : msg.kind === 'audio'
                  ? `Shared music: ${msg.fileName || 'Audio track'}`
                  : msg.kind === 'voice'
                  ? 'Sent a voice message'
                  : msg.kind === 'location'
                  ? `Shared location: ${msg.location?.placeName || 'Map pin'}`
                  : msg.text || 'New message on SchoolStage';
              const senderTitle = msg.senderName || 'SchoolStage Member';
              stampForegroundPushDedup(
                `msg-fg:message:${targetId}:${senderTitle}:${previewBody.slice(0, 60)}`
              );
              void playMessageAlert({ kind: 'message' });
              if (!isActivelyViewing) {
                if (isTabVisible) {
                  showInAppBanner({
                    id: `banner-msg-${msg.id}`,
                    kind: 'message',
                    title: senderTitle,
                    body: previewBody,
                    threadId: targetId,
                    badgeLabel: 'New Message',
                  });
                }
                void dispatchSchoolStageNotification({
                  title: msg.senderName || 'New Message',
                  body: previewBody,
                  kind: 'message',
                  threadId: targetId,
                  url: `/?chat=${encodeURIComponent(targetId)}`,
                  tag: `msg-${targetId}`,
                });
              }
            }

            if (msg.senderId !== viewerId) {
              const peerPreview =
                msg.kind === 'image'
                  ? 'Photo'
                  : msg.kind === 'video'
                  ? 'Video'
                  : msg.kind === 'audio'
                  ? `Music: ${msg.fileName || 'Audio track'}`
                  : msg.kind === 'voice'
                  ? 'Voice note'
                  : msg.kind === 'location'
                  ? `Location: ${msg.location?.placeName || 'Shared pin'}`
                  : msg.text || '';
              updateExistingSavedFriendMetaRef.current?.({
                id: msg.senderId,
                name: senderUser?.fullName || senderUser?.name || msg.senderName,
                school: senderUser?.schoolName || '',
                avatar: senderUser?.avatarKey || msg.senderAvatarKey || 'avatar-parent',
                lastMessage: peerPreview,
                lastTimestamp: msg.createdAtMs || Date.now(),
              });
            }

            setPrivateChats((prev) => {
              const existing = prev.find((c) => c.id === targetId);
              if (existing) {
                const hasMsg = existing.messages.some((m) => m.id === msg.id);
                const nextMessages = hasMsg
                  ? existing.messages.map((m) =>
                      m.id === msg.id && m.status !== 'read' ? { ...m, ...msg } : m
                    )
                  : [...existing.messages, msg];
                const nextUnread =
                  isOpenCurrently || msg.senderId === viewerId
                    ? 0
                    : typeof incomingThread?.unreadCount === 'number'
                    ? incomingThread.unreadCount
                    : existing.unreadCount + (hasMsg ? 0 : 1);
                const updatedChat: PrivateChatThread = {
                  ...existing,
                  messages: nextMessages,
                  unreadCount: nextUnread,
                };
                return [updatedChat, ...prev.filter((c) => c.id !== targetId)];
              }
              if (incomingThread) {
                const dedupedMessages = incomingThread.messages.some((m) => m.id === msg.id)
                  ? incomingThread.messages
                  : [...incomingThread.messages, msg];
                const nextUnread =
                  isOpenCurrently || msg.senderId === viewerId
                    ? 0
                    : typeof incomingThread.unreadCount === 'number'
                    ? incomingThread.unreadCount
                    : 1;
                return [
                  { ...incomingThread, messages: dedupedMessages, unreadCount: nextUnread },
                  ...prev,
                ];
              }
              return prev;
            });
          } else if (scope === 'group') {
            const matchedGroup = groupsRef.current.find((g) => g.id === targetId);
            const groupName = matchedGroup?.name || 'Group Chat';
            const isGroupOpenCurrently = openGroupChatIdRef.current === targetId;
            const isTabVisible =
              typeof document !== 'undefined' && document.visibilityState === 'visible';
            const isTabFocused =
              typeof document === 'undefined' || typeof document.hasFocus !== 'function'
                ? isTabVisible
                : document.hasFocus();
            const isGroupFocused =
              isGroupOpenCurrently &&
              activeTabRef.current === 'chats' &&
              isTabVisible &&
              isTabFocused;
            if (msg.senderId !== viewerId && shouldProcessAlertKey(`msg:${msg.id}`)) {
              const previewBody =
                msg.kind === 'audio'
                  ? `Shared music: ${msg.fileName || 'Audio track'}`
                  : msg.kind === 'image'
                  ? 'Sent a photo'
                  : msg.kind === 'video'
                  ? 'Sent a video'
                  : msg.kind === 'voice'
                  ? 'Sent a voice message'
                  : msg.kind === 'location'
                  ? `Shared location: ${msg.location?.placeName || 'Map pin'}`
                  : msg.text || 'New group message';
              stampForegroundPushDedup(
                `msg-fg:message:group-${targetId}:${msg.senderName} in ${groupName}:${previewBody.slice(0, 60)}`
              );
              void playMessageAlert({ kind: 'message' });
              if (!isGroupFocused) {
                if (isTabVisible) {
                  showInAppBanner({
                    id: `banner-grp-${msg.id}`,
                    kind: 'message',
                    title: `${msg.senderName} · ${groupName}`,
                    body: previewBody,
                    groupId: targetId,
                    badgeLabel: 'Group Message',
                  });
                }
                void dispatchSchoolStageNotification({
                  title: `${msg.senderName} in ${groupName}`,
                  body: previewBody,
                  kind: 'message',
                  tag: targetId,
                  url: '/chats',
                });
              }
            }
            setGroups((prev) =>
              prev.map((g) => {
                if (g.id !== targetId) return g;
                if (g.messages.some((m) => m.id === msg.id)) {
                  return {
                    ...g,
                    messages: g.messages.map((m) =>
                      m.id === msg.id && m.status !== 'read' ? { ...m, ...msg } : m
                    ),
                  };
                }
                return { ...g, messages: [...g.messages, msg] };
              })
            );
          }
          return;
        }

        if (data.type === 'chat:delivered') {
          const targetId = typeof data.targetId === 'string' ? data.targetId : '';
          const messageIds = Array.isArray(data.messageIds)
            ? data.messageIds.filter((id): id is string => typeof id === 'string')
            : [];
          if (!targetId || messageIds.length === 0) return;
          const idSet = new Set(messageIds);
          setPrivateChats((prev) =>
            prev.map((c) => {
              if (c.id !== targetId) return c;
              return {
                ...c,
                messages: c.messages.map((m) =>
                  idSet.has(m.id) && m.status !== 'read'
                    ? { ...m, status: 'delivered' }
                    : m
                ),
              };
            })
          );
          return;
        }

        if (data.type === 'chat:read') {
          const targetId = typeof data.targetId === 'string' ? data.targetId : '';
          const readerId = typeof data.readerId === 'string' ? data.readerId : '';
          const messageIds = Array.isArray(data.messageIds)
            ? data.messageIds.filter((id): id is string => typeof id === 'string')
            : [];
          if (!targetId || !readerId || messageIds.length === 0) return;
          const idSet = new Set(messageIds);
          setPrivateChats((prev) =>
            prev.map((c) => {
              if (c.id !== targetId) return c;
              return {
                ...c,
                messages: c.messages.map((m) => {
                  if (!idSet.has(m.id)) return m;
                  const readList = Array.isArray(m.readBy) ? m.readBy : [m.senderId];
                  const nextReadBy = readList.includes(readerId) ? readList : [...readList, readerId];
                  return { ...m, status: 'read', readBy: nextReadBy };
                }),
              };
            })
          );
          return;
        }

        if (data.type === 'call:offer') {
          const callId = String(data.callId || '');
          if (!callId || callSessionRef.current) return;
          setCallSession({
            callId,
            callType: (data.callType as CallType) || 'audio',
            targetType: (data.targetType as 'private' | 'group') || 'private',
            targetId: String(data.targetId || ''),
            peerUserId: String(data.fromUserId || ''),
            peerName: String(data.fromName || 'SchoolStage Contact'),
            peerAvatarKey: String(data.fromAvatarKey || 'avatar-parent'),
            direction: 'incoming',
            status: 'ringing',
            createdAtMs: Date.now(),
            remoteOffer: data.offer as RTCSessionDescriptionInit,
          });
          return;
        }

        if (data.type === 'call:answer') {
          const active = callSessionRef.current;
          if (!active || active.callId !== data.callId || !pcRef.current) return;
          try {
            await pcRef.current.setRemoteDescription(
              new RTCSessionDescription(data.answer as RTCSessionDescriptionInit)
            );
            for (const cand of pendingIceRef.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(cand));
            }
            pendingIceRef.current = [];
            setCallSession((prev) => (prev ? { ...prev, status: 'connected' } : null));
          } catch {
            // ignore SDP mismatch
          }
          return;
        }

        if (data.type === 'call:ice') {
          const active = callSessionRef.current;
          if (!active || active.callId !== data.callId || !data.candidate) return;
          const cand = data.candidate as RTCIceCandidateInit;
          if (pcRef.current?.remoteDescription) {
            pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          } else {
            pendingIceRef.current.push(cand);
          }
          return;
        }

        if (data.type === 'call:peer-unavailable') {
          const active = callSessionRef.current;
          if (!active || active.callId !== data.callId) return;
          setCallSession((prev) => (prev ? { ...prev, status: 'local-preview' } : null));
          return;
        }

        if (data.type === 'call:reject' || data.type === 'call:hangup') {
          const active = callSessionRef.current;
          if (!active || active.callId !== data.callId) return;
          stopAllCallTones();
          stopIncomingCallRingtone();
          cleanupCallMedia();
          setCallSession(null);
          showToast(data.type === 'call:reject' ? 'Call declined.' : 'Call ended.');
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  // Register authenticated WebSocket presence whenever session or user changes
  useEffect(() => {
    if (!authSessionToken) return;
    sendWsPayload({
      type: 'register',
      token: authSessionToken,
    });
  }, [authSessionToken, currentUser.id]);

  // Track real Online / Last Seen status when user hides, leaves, or returns to the app
  useEffect(() => {
    if (!isAuthenticated || !authSessionToken) return;

    const markOfflineBeacon = () => {
      const token = authSessionTokenRef.current;
      if (!token) return;
      const payload = JSON.stringify({ token });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          '/api/presence/offline',
          new Blob([payload], { type: 'application/json' })
        );
      } else {
        fetch('/api/presence/offline', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    };

    const handleVisibility = () => {
      const token = authSessionTokenRef.current;
      if (!token) return;
      if (document.visibilityState === 'hidden') {
        fetch('/api/presence/offline', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          keepalive: true,
        }).catch(() => {});
      } else if (document.visibilityState === 'visible') {
        fetch('/api/presence/online', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
        if (currentUserIdRef.current) {
          loadLiveSocialData(token, currentUserIdRef.current);
        }
      }
    };

    window.addEventListener('pagehide', markOfflineBeacon);
    window.addEventListener('beforeunload', markOfflineBeacon);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('pagehide', markOfflineBeacon);
      window.removeEventListener('beforeunload', markOfflineBeacon);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isAuthenticated, authSessionToken]);

  useEffect(() => {
    fetch('/api/community-stats')
      .then((res) => (res.ok ? res.json() : null))
      .then((stats) => {
        if (stats && typeof stats.registeredMembersCount === 'number') {
          setCommunityStats(stats as CommunityStats);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!authSessionToken) {
      setPageNotifications([]);
      return;
    }
    fetch('/api/pages/notifications', {
      headers: { Authorization: `Bearer ${authSessionToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { notifications?: OfficialPageNotification[] } | null) => {
        if (data && Array.isArray(data.notifications)) {
          setPageNotifications(data.notifications);
        }
      })
      .catch(() => {});
  }, [authSessionToken, currentUser.id]);

  const recordMissedCallAndNotify = useCallback(
    (record: MissedCallRecord, options?: { silent?: boolean }) => {
      if (!record.id || clearedMissedCallIdsRef.current.has(record.id)) return;
      const alreadyTracked = missedCallsRef.current.some((m) => m.id === record.id);
      setMissedCalls((prev) => {
        if (prev.some((m) => m.id === record.id)) return prev;
        const next = [record, ...prev].slice(0, 50);
        saveMissedCalls(next);
        return next;
      });
      if (alreadyTracked || options?.silent) return;
      void playMessageAlert({ kind: 'missed_call' });
      const label = record.callType === 'video' ? 'Missed Video Call' : 'Missed Voice Call';
      showInAppBanner({
        id: `missed-${record.id}`,
        kind: 'missed_call',
        title: record.peerName,
        body: `${label} at ${record.timestamp}`,
        threadId: record.threadId,
        badgeLabel: label,
      });
      void dispatchSchoolStageNotification({
        title: label,
        body: `${label} from ${record.peerName} at ${record.timestamp}`,
        kind: 'missed_call',
        callId: record.id,
        callType: record.callType,
        threadId: record.threadId,
        tag: record.id,
        url: '/chats',
        requireInteraction: true,
      });
    },
    [showInAppBanner]
  );
  const recordMissedCallAndNotifyRef = useRef(recordMissedCallAndNotify);
  recordMissedCallAndNotifyRef.current = recordMissedCallAndNotify;

  // Register push / FCM service worker, unlock mobile audio on first touch, and listen for foreground pushes & SW notification actions
  useEffect(() => {
    void ensurePushServiceWorker();
    const handleFirstGesture = () => {
      silentUnlockAlertsAudio();
      unlockAudioManager();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true, capture: true });
    window.addEventListener('touchstart', handleFirstGesture, { passive: true, capture: true });
    window.addEventListener('click', handleFirstGesture, { passive: true, capture: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true, capture: true });

    let unsub: (() => void) | undefined;
    void subscribeForegroundPushMessages((payload) => {
      const pushKind = payload.kind || 'message';
      if (pushKind === 'call') {
        const callId = payload.callId || `push-call-${Date.now()}`;
        const chatId = payload.chatId || payload.threadId || '';
        if (!callSessionRef.current) {
          setCallSession({
            callId,
            callType: payload.callType === 'video' ? 'video' : 'audio',
            targetType: 'private',
            targetId: chatId,
            peerUserId: payload.senderUid || '',
            peerName: payload.senderName || payload.title || 'SchoolStage Contact',
            peerAvatarKey: payload.senderAvatarKey || 'avatar-parent',
            direction: 'incoming',
            status: 'ringing',
          });
        }
        void startIncomingCallRingtone();
        return;
      }

      const dedupScope = payload.chatId || payload.threadId || payload.tag || '';
      const dedupKey = `msg-fg:${pushKind}:${dedupScope}:${payload.title}:${payload.body.slice(0, 60)}`;
      if (pushKind === 'message' && !shouldProcessAlertKey(dedupKey)) {
        return;
      }
      const isViewingSameThread =
        pushKind === 'message' &&
        Boolean(payload.chatId || payload.threadId) &&
        openPrivateChatIdRef.current === (payload.chatId || payload.threadId) &&
        activeTabRef.current === 'chats' &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        (typeof document.hasFocus !== 'function' || document.hasFocus());

      void playMessageAlert({
        kind:
          payload.kind === 'missed_call'
            ? 'missed_call'
            : payload.kind === 'event' || payload.kind === 'page'
            ? 'event'
            : 'message',
      });
      if (!isViewingSameThread) {
        showInAppBanner({
          id: `push-${Date.now()}`,
          kind:
            payload.kind === 'missed_call'
              ? 'missed_call'
              : payload.kind === 'friend_request'
              ? 'friend_request'
              : payload.kind === 'event'
              ? 'event'
              : payload.kind === 'page'
              ? 'page'
              : 'message',
          title: payload.title,
          body: payload.body,
          threadId: payload.chatId || payload.threadId,
          pageId: payload.pageId,
          badgeLabel:
            payload.kind === 'missed_call'
              ? 'Missed Call'
              : payload.kind === 'friend_request'
              ? 'Friend Request'
              : payload.kind === 'page'
              ? 'Official Page'
              : 'SchoolStage Alert',
        });
      }
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        void dispatchSchoolStageNotification(payload, { onlyWhenBackgrounded: true });
      }
    }).then((fn) => {
      unsub = fn;
    });

    const unsubSwActions = subscribeServiceWorkerNotificationActions((evt) => {
      const targetCallId = evt.incomingCallId || evt.callId || '';
      const isCallEvt = evt.kind === 'call' || Boolean(targetCallId);

      // Helper: zero out unread count & mark peer messages read locally + in Firestore immediately
      const clearThreadUnreadNow = (threadId: string) => {
        if (!threadId) return;
        const myId = currentUserRef.current.id;
        setPrivateChats((prev) =>
          prev.map((c) => {
            if (c.id !== threadId) return c;
            const nextMsgs = c.messages.map((m) =>
              m.senderId !== myId && m.status !== 'read'
                ? { ...m, status: 'read' as const, readBy: Array.from(new Set([...(m.readBy || []), myId])) }
                : m
            );
            return c.unreadCount === 0 && nextMsgs.every((m, idx) => m === c.messages[idx])
              ? c
              : { ...c, unreadCount: 0, messages: nextMsgs };
          })
        );
        const latest = latestCloudThreadMsgsRef.current;
        if (isSharedCloudChatId(threadId) && latest && latest.threadId === threadId) {
          void markCloudMessagesRead(threadId, latest.msgs);
        } else if (isSharedCloudChatId(threadId)) {
          const matchedChat = privateChatsRef.current.find((c) => c.id === threadId);
          if (matchedChat && matchedChat.messages.length > 0) {
            void markCloudMessagesRead(threadId, matchedChat.messages);
          }
        }
        void closeSchoolStageNotification(`msg-${threadId}`);
      };

      // Inline reply sent straight from the phone's top notification bar (stay in background!)
      if (evt.action === 'reply' && evt.threadId) {
        const threadId = evt.threadId;
        clearThreadUnreadNow(threadId);
        if (evt.replyFallback && evt.replyText) {
          const me = currentUserRef.current;
          void sendCloudPrivateMessage(
            threadId,
            {
              senderId: me.id,
              senderName: me.name || 'Member',
              senderAvatarKey: me.avatarKey || 'avatar-parent',
              kind: 'text',
              text: evt.replyText,
            },
            me
          ).then((sentId) => {
            if (sentId) {
              setPrivateChats((prev) =>
                prev.map((c) =>
                  c.id === threadId
                    ? { ...c, unreadCount: 0, lastMessageText: evt.replyText || c.lastMessageText }
                    : c
                )
              );
            }
          });
        }
        return;
      }

      // Mark-as-read tapped straight from the phone's top notification bar (stay in background!)
      if (evt.action === 'mark_read') {
        if (evt.threadId) {
          clearThreadUnreadNow(evt.threadId);
        }
        if (evt.kind === 'page' || evt.pageId) {
          setPageNotifications((prev) =>
            prev.map((n) => (!evt.pageId || n.pageId === evt.pageId ? { ...n, read: true } : n))
          );
        }
        return;
      }

      if (evt.action === 'decline' && isCallEvt) {
        const active = callSessionRef.current;
        if (active && active.direction === 'incoming') {
          handleDeclineCallRef.current?.();
        }
        return;
      }
      if (isCallEvt && (evt.action === 'answer' || evt.autoAnswer)) {
        void tryOpenAndAnswerIncomingCallRef.current?.(targetCallId || null, true, evt.callType);
        return;
      }
      if (
        evt.kind === 'page' ||
        Boolean(evt.pageId) ||
        evt.url?.startsWith('/school/') ||
        evt.url === '/updates' ||
        evt.url === '/pages'
      ) {
        let schoolId = evt.pageId || '';
        if (!schoolId && evt.url?.startsWith('/school/')) {
          schoolId = decodeURIComponent(evt.url.slice('/school/'.length).split(/[?#]/)[0] || '');
        }
        setPageNotifications((prev) =>
          prev.map((n) => (!schoolId || n.pageId === schoolId ? { ...n, read: true } : n))
        );
        if (schoolId) {
          setRequestedPageId(schoolId);
          setActiveTab('pages');
          navigate(`/school/${encodeURIComponent(schoolId)}`);
        } else {
          setActiveTab('updates');
          navigate('/updates');
        }
        return;
      }
      if (evt.kind === 'friend_request' || evt.url === '/find-friends') {
        setActiveTab('find-friends');
        navigate('/find-friends');
        return;
      }
      if (isCallEvt && targetCallId) {
        void tryOpenAndAnswerIncomingCallRef.current?.(targetCallId, Boolean(evt.autoAnswer), evt.callType);
        return;
      }
      let targetThreadId = evt.threadId || '';
      if (!targetThreadId && evt.url && (evt.url.includes('chat=') || evt.url.includes('chatId='))) {
        try {
          const parsedUrl = new URL(evt.url, window.location.origin);
          targetThreadId =
            parsedUrl.searchParams.get('chat') || parsedUrl.searchParams.get('chatId') || '';
        } catch {
          // ignore malformed url
        }
      }
      if (targetThreadId) {
        clearThreadUnreadNow(targetThreadId);
        setActiveTab('chats');
        setRequestedChatId(targetThreadId);
        navigate('/chats');
      }
    });

    const refreshNotifPerm = () => {
      setNotificationPerm(getNotificationPermissionStatus());
    };
    window.addEventListener('focus', refreshNotifPerm);
    document.addEventListener('visibilitychange', refreshNotifPerm);

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture, true);
      window.removeEventListener('touchstart', handleFirstGesture, true);
      window.removeEventListener('click', handleFirstGesture, true);
      window.removeEventListener('keydown', handleFirstGesture, true);
      window.removeEventListener('focus', refreshNotifPerm);
      document.removeEventListener('visibilitychange', refreshNotifPerm);
      unsub?.();
      unsubSwActions();
    };
  }, [showInAppBanner]);

  // Keep Service Worker IndexedDB auth session synced with Firebase ID token rotations
  // so inline notification replies & mark-as-read work even when the app is completely closed
  useEffect(() => {
    if (!auth) return;
    const unsub = onIdTokenChanged(auth, (fbUser) => {
      if (!fbUser) {
        void clearSwAuthSession();
        return;
      }
      void fbUser
        .getIdToken()
        .then((idToken) => {
          const me = currentUserRef.current;
          return saveSwAuthSession({
            uid: fbUser.uid,
            idToken,
            name: me.name || fbUser.displayName || 'Member',
            avatarKey: me.avatarKey || 'avatar-parent',
            email: me.email || fbUser.email || '',
            updatedAt: Date.now(),
          });
        })
        .catch(() => {});
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!isAuthenticated || !fbUser) return;
    void fbUser
      .getIdToken()
      .then((idToken) =>
        saveSwAuthSession({
          uid: fbUser.uid,
          idToken,
          name: currentUser.name || fbUser.displayName || 'Member',
          avatarKey: currentUser.avatarKey || 'avatar-parent',
          email: currentUser.email || fbUser.email || '',
          updatedAt: Date.now(),
        })
      )
      .catch(() => {});
  }, [isAuthenticated, cloudAuthState.firebaseUser, currentUser.name, currentUser.avatarKey, currentUser.email]);

  // Immediately request notification permission & save fcmToken to Firestore once signed in
  useEffect(() => {
    if (!isAuthenticated) {
      autoRequestedNotifRef.current = false;
      return;
    }
    const perm = getNotificationPermissionStatus();
    setNotificationPerm(perm);
    const pushProfile = {
      id: currentUser.id,
      name: currentUser.name,
      fullName: currentUser.fullName,
      displayName: currentUser.displayName,
      firstName: currentUser.firstName,
      surname: currentUser.surname,
      email: currentUser.email,
      schoolName: currentUser.schoolName,
      phone: currentUser.phone,
    };
    if (perm === 'granted') {
      void requestPushNotificationPermission({ authSessionToken, profile: pushProfile });
      return;
    }
    if (perm === 'default' && !autoRequestedNotifRef.current) {
      autoRequestedNotifRef.current = true;
      void requestPushNotificationPermission({ authSessionToken, profile: pushProfile }).then(
        (res) => {
          setNotificationPerm(res.permission);
        }
      );
    }
  }, [
    isAuthenticated,
    authSessionToken,
    cloudAuthState.firebaseUser?.uid,
    currentUser.id,
    currentUser.name,
    currentUser.fullName,
    currentUser.displayName,
    currentUser.firstName,
    currentUser.surname,
    currentUser.email,
    currentUser.schoolName,
    currentUser.phone,
  ]);

  // Persist seen followed-page post IDs and clear badge when viewing Updates / Pages
  const markAllFollowedPageUpdatesRead = useCallback(() => {
    const followedSet = new Set(cloudFollowedPageIdsRef.current);
    const followedPostIds = cloudOfficialPosts
      .filter((p) => followedSet.has(p.pageId))
      .map((p) => p.id);

    if (followedPostIds.length > 0) {
      setSeenCloudPagePostIds((prev) => {
        const merged = Array.from(new Set([...prev, ...followedPostIds])).slice(-400);
        try {
          window.localStorage.setItem('schoolstage_seen_cloud_page_posts_v1', JSON.stringify(merged));
        } catch {
          // ignore storage quota errors
        }
        return merged;
      });
    }

    setPageNotifications((prev) =>
      prev.some((n) => !n.read) ? prev.map((n) => ({ ...n, read: true })) : prev
    );

    if (authSessionTokenRef.current) {
      fetch('/api/pages/notifications/read', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionTokenRef.current}`,
        },
        body: JSON.stringify({}),
      }).catch(() => {});
    }
  }, [cloudOfficialPosts]);

  useEffect(() => {
    if (activeTab === 'updates' || activeTab === 'pages') {
      markAllFollowedPageUpdatesRead();
    }
  }, [activeTab, cloudOfficialPosts, cloudFollowedPageIds, markAllFollowedPageUpdatesRead]);

  // Automatic Offline Catch-Up Sync ("What You Missed While Offline") when device reconnects to Wi-Fi or mobile data
  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      const now = Date.now();
      wentOfflineAtRef.current = now;
      try {
        window.localStorage.setItem('schoolstage_last_offline_at_v1', String(now));
      } catch {
        // ignore storage quota errors
      }
      return;
    }

    const hadOfflineGap = wasOfflineRef.current || wentOfflineAtRef.current > 0;
    if (!hadOfflineGap || !isAuthenticated) return;

    const sinceMs = wentOfflineAtRef.current || Date.now() - 10 * 60_000;
    wasOfflineRef.current = false;
    wentOfflineAtRef.current = 0;
    try {
      window.localStorage.removeItem('schoolstage_last_offline_at_v1');
    } catch {
      // ignore
    }

    let cancelled = false;
    showToast('Back online — syncing missed calls, messages, and page updates...');

    const runCatchUpSync = async () => {
      if (currentUserIdRef.current) {
        await flushOfflineOutboxRef.current(currentUserIdRef.current).catch(() => {});
      }
      if (authSessionTokenRef.current && currentUserIdRef.current) {
        await loadLiveSocialData(authSessionTokenRef.current, currentUserIdRef.current).catch(
          () => {}
        );
      }

      const cloudMissed = await fetchCloudMissedCalls(Math.max(0, sinceMs - 60_000)).catch(
        () => []
      );
      if (cancelled) return;

      const freshMissedRecords: MissedCallRecord[] = [];
      for (const session of cloudMissed) {
        if (clearedMissedCallIdsRef.current.has(session.callId)) continue;
        const tsLabel = new Date(session.createdAtMs || Date.now()).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        const rec: MissedCallRecord = {
          id: session.callId,
          peerUserId: session.callerUid,
          peerName: session.callerName,
          callType: session.callType,
          timestamp: tsLabel,
          threadId: session.threadId,
          createdAtMs: session.createdAtMs,
        };
        freshMissedRecords.push(rec);
        recordMissedCallAndNotify(rec, { silent: true });
      }

      // Allow realtime Firestore threads/posts snapshots to flush before building summary
      await new Promise((resolve) => window.setTimeout(resolve, 1100));
      if (cancelled) return;

      const myId = currentUserIdRef.current;
      const blockedSet = new Set(
        directoryUsersRef.current.find((u) => u.id === myId)?.blockedUserIds || []
      );
      const userById = new Map(directoryUsersRef.current.map((u) => [u.id, u]));

      const messageItems: OfflineCatchUpSummary['messageItems'] = [];
      let totalMessages = 0;
      for (const chat of privateChatsRef.current) {
        if (!chat.participantIds.includes(myId)) continue;
        const otherId = chat.participantIds.find((pid) => pid !== myId) || '';
        if (!otherId || blockedSet.has(otherId)) continue;
        const unread = chat.unreadCount || 0;
        if (unread <= 0) continue;
        totalMessages += unread;
        const lastMsg = chat.messages[chat.messages.length - 1];
        const peerName =
          userById.get(otherId)?.name ||
          chat.messages.find((m) => m.senderId !== myId)?.senderName ||
          'SchoolStage Member';
        const preview =
          lastMsg?.kind === 'voice'
            ? 'Voice Note'
            : lastMsg?.kind === 'image'
            ? 'Photo'
            : lastMsg?.kind === 'video'
            ? 'Video'
            : lastMsg?.kind === 'audio'
            ? lastMsg.fileName || 'Audio Track'
            : lastMsg?.text || chat.lastMessageText || 'New message';
        messageItems.push({
          threadId: chat.id,
          peerName,
          unreadCount: unread,
          preview,
        });
      }

      const mergedMissedById = new Map<string, MissedCallRecord>();
      for (const m of [...freshMissedRecords, ...missedCallsRef.current]) {
        if (!clearedMissedCallIdsRef.current.has(m.id)) {
          mergedMissedById.set(m.id, m);
        }
      }
      const missedCallItems = Array.from(mergedMissedById.values()).slice(0, 10);
      const totalVoiceMissed = missedCallItems.filter((m) => m.callType === 'audio').length;
      const totalVideoMissed = missedCallItems.filter((m) => m.callType === 'video').length;

      const seenSet = new Set(seenCloudPagePostIdsRef.current);
      const followedSet = new Set(cloudFollowedPageIdsRef.current);
      const pageItemsMap = new Map<
        string,
        { pageId: string; organizationName: string; title: string }
      >();
      for (const n of pageNotificationsRef.current) {
        if (!n.read) {
          pageItemsMap.set(n.postId || n.id, {
            pageId: n.pageId,
            organizationName: n.organizationName,
            title: n.title || n.previewText || 'New update',
          });
        }
      }
      for (const post of cloudOfficialPostsRef.current) {
        if (followedSet.has(post.pageId) && !seenSet.has(post.id)) {
          pageItemsMap.set(post.id, {
            pageId: post.pageId,
            organizationName: post.organizationName,
            title: post.title || post.text.slice(0, 80) || 'New update',
          });
        }
      }
      const pageItems = Array.from(pageItemsMap.values());

      const totalMissedCalls = missedCallItems.length;
      const totalFollowedPosts = pageItems.length;
      if (totalMessages === 0 && totalMissedCalls === 0 && totalFollowedPosts === 0) {
        return;
      }

      const summary: OfflineCatchUpSummary = {
        totalMessages,
        totalMissedCalls,
        totalVoiceMissed,
        totalVideoMissed,
        totalFollowedPosts,
        syncedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        messageItems: messageItems.slice(0, 6),
        missedCallItems,
        pageItems: pageItems.slice(0, 6),
      };
      setOfflineCatchUpSummary(summary);

      const parts: string[] = [];
      if (totalMessages > 0) {
        parts.push(`${totalMessages} new ${totalMessages === 1 ? 'message' : 'messages'}`);
      }
      if (totalMissedCalls > 0) {
        const callLabel =
          totalVideoMissed > 0 && totalVoiceMissed === 0
            ? `${totalVideoMissed} missed video ${totalVideoMissed === 1 ? 'call' : 'calls'}`
            : totalVoiceMissed > 0 && totalVideoMissed === 0
            ? `${totalVoiceMissed} missed voice ${totalVoiceMissed === 1 ? 'call' : 'calls'}`
            : `${totalMissedCalls} missed ${totalMissedCalls === 1 ? 'call' : 'calls'}`;
        parts.push(callLabel);
      }
      if (totalFollowedPosts > 0) {
        parts.push(
          `${totalFollowedPosts} new ${totalFollowedPosts === 1 ? 'post' : 'posts'} from followed pages`
        );
      }
      const summaryText =
        parts.length > 1
          ? `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
          : parts[0];

      void playMessageAlert({ kind: totalMissedCalls > 0 ? 'missed_call' : 'message' });
      void dispatchSchoolStageNotification({
        title: 'While You Were Offline',
        body: summaryText,
        kind: 'catchup',
        tag: `catchup-${Date.now()}`,
        url: '/chats',
        requireInteraction: totalMissedCalls > 0,
      });
    };

    void runCatchUpSync();
    return () => {
      cancelled = true;
    };
  }, [isOnline, isAuthenticated, recordMissedCallAndNotify]);

  // Keep PWA home-screen icon badge and browser tab title synced with exact unread messages + missed calls + followed page posts
  useEffect(() => {
    if (!isAuthenticated) {
      updateSchoolStageAppBadge(0);
      return;
    }
    const blocked = new Set(currentUser.blockedUserIds);
    const unreadMsgs = privateChats
      .filter(
        (c) =>
          c.participantIds.includes(currentUser.id) &&
          !c.participantIds.some((pid) => blocked.has(pid))
      )
      .reduce((sum, c) => sum + (c.unreadCount || 0), 0);

    const unreadPageKeys = new Set<string>();
    for (const n of pageNotifications) {
      if (!n.read) unreadPageKeys.add(n.postId || n.id);
    }
    const seenSet = new Set(seenCloudPagePostIds);
    const followedSet = new Set(cloudFollowedPageIds);
    for (const post of cloudOfficialPosts) {
      if (followedSet.has(post.pageId) && !seenSet.has(post.id)) {
        unreadPageKeys.add(post.id);
      }
    }

    updateSchoolStageAppBadge(unreadMsgs + missedCalls.length + unreadPageKeys.size);
  }, [
    isAuthenticated,
    currentUser.id,
    currentUser.blockedUserIds,
    privateChats,
    missedCalls.length,
    pageNotifications,
    cloudOfficialPosts,
    cloudFollowedPageIds,
    seenCloudPagePostIds,
  ]);

  // Automatic WhatsApp-style permanent session restore when schoolstage_session_user exists and App Lock is OFF
  useEffect(() => {
    const shouldRun =
      restoringSession ||
      (!backgroundSessionCheckedRef.current &&
        Boolean(initialBootstrap.canOpenDirectlyToChats));
    if (!shouldRun) return;
    backgroundSessionCheckedRef.current = true;
    let cancelled = false;

    const persistedToken = readPersistedAuthToken();
    const remembered = readRememberedDevice();
    const snapshot =
      readProfileSnapshot() || (remembered ? buildProfileFromRememberedDevice(remembered) : null);

    if (initialBootstrap.canOpenDirectlyToChats && persistedToken && snapshot?.id) {
      // Immediately fetch live chats & friends without waiting for a splash screen
      void loadLiveSocialData(persistedToken, snapshot.id);
    }

    const applyPayload = (data: {
      authenticated?: boolean;
      accountKind?: 'public' | 'org';
      token?: string;
      user?: PublicAuthSessionPayload['user'] | OrgAuthSessionPayload['user'];
      stats?: CommunityStats;
    }) => {
      if (cancelled) return false;
      if (!data?.authenticated || !data.token || !data.user) return false;
      if (data.accountKind === 'org') {
        handleOrgAuthenticated(
          {
            token: data.token,
            user: data.user as OrgAuthSessionPayload['user'],
            stats: data.stats,
          },
          'chats'
        );
      } else {
        handlePublicAuthenticated({
          token: data.token,
          user: data.user as PublicAuthSessionPayload['user'],
          stats: data.stats,
        });
      }
      return true;
    };

    const restoreSession = async () => {
      try {
        const res = await fetch('/api/auth/session', {
          method: 'GET',
          credentials: 'include',
          headers: persistedToken ? { Authorization: `Bearer ${persistedToken}` } : undefined,
        });
        if (res.ok) {
          const data = (await res.json()) as {
            authenticated?: boolean;
            accountKind?: 'public' | 'org';
            token?: string;
            user?: PublicAuthSessionPayload['user'] | OrgAuthSessionPayload['user'];
            stats?: CommunityStats;
          };
          if (applyPayload(data)) {
            setRestoringSession(false);
            return;
          }
        }
      } catch {
        // Fall through to remembered device restore
      }

      if (remembered) {
        try {
          const restoreRes = await fetch('/api/auth/session/restore', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: remembered.userId,
              name: remembered.userName,
              firstName: remembered.firstName || snapshot?.firstName,
              surname: remembered.surname ?? snapshot?.surname,
              username: remembered.username,
              phone: remembered.phone || snapshot?.phone,
              email: snapshot?.email || snapshot?.verifiedOrgEmail,
              schoolName: remembered.schoolName || snapshot?.schoolName,
              educationLevel: remembered.educationLevel || snapshot?.educationLevel,
              graduationYear: remembered.graduationYear || snapshot?.graduationYear,
              educationHistory: remembered.educationHistory || snapshot?.educationHistory,
              avatarKey: remembered.avatarKey || snapshot?.avatarKey,
              accountKind: remembered.accountKind,
              role: remembered.role || snapshot?.role,
              organizationCode: remembered.organizationCode || snapshot?.organizationCode,
              appLockEnabled: Boolean(remembered.appLockEnabled),
            }),
          });
          if (restoreRes.ok) {
            const restoredData = (await restoreRes.json()) as {
              authenticated?: boolean;
              accountKind?: 'public' | 'org';
              token?: string;
              user?: PublicAuthSessionPayload['user'] | OrgAuthSessionPayload['user'];
              stats?: CommunityStats;
            };
            if (applyPayload(restoredData)) {
              setRestoringSession(false);
              return;
            }
          }
        } catch {
          // Preserve local session if network is temporarily unreachable
        }
      }

      if (!cancelled) {
        if (remembered && !remembered.appLockEnabled && snapshot) {
          if (persistedToken) {
            setAuthSessionToken(persistedToken);
            authSessionTokenRef.current = persistedToken;
          }
          currentUserIdRef.current = snapshot.id;
          setDirectoryUsers((prev) =>
            prev.some((u) => u.id === snapshot.id) ? prev : [snapshot, ...prev]
          );
          setCurrentUserId(snapshot.id);
          setIsAuthenticated(true);
          setActiveTab('chats');
          navigate('/chats', true);
          setRestoringSession(false);
          return;
        }
        if (remembered && remembered.appLockEnabled) {
          setIsAuthenticated(false);
          setRestoringSession(false);
          return;
        }
        setIsAuthenticated(false);
        setRestoringSession(false);
      }
    };

    void restoreSession();

    return () => {
      cancelled = true;
    };
  }, [restoringSession]);

  // Automatic silent phone contact matching on startup / sign-in (cached + native Capacitor READ_CONTACTS)
  useEffect(() => {
    if (!isAuthenticated || !authSessionToken || !currentUserId) return;
    if (matchedSyncAttemptedRef.current) return;
    matchedSyncAttemptedRef.current = true;

    const autoSyncContacts = async () => {
      const cached = readCachedDeviceContacts();
      let combined = [...cached];
      if (hasCapacitorNativeContacts()) {
        try {
          const nativeContacts = await readCapacitorNativeContacts();
          if (nativeContacts && nativeContacts.length > 0) {
            combined = nativeContacts;
            saveCachedDeviceContacts(nativeContacts);
          }
        } catch {
          // User may have declined permission or browser preview blocked native plugin
        }
      }
      if (combined.length === 0) return;

      try {
        const res = await fetch('/api/users/match-contacts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSessionToken}`,
          },
          body: JSON.stringify({ contacts: combined }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { matched?: MatchedSchoolStageContact[] };
        if (Array.isArray(data.matched)) {
          setMatchedPhoneContacts(data.matched);
        }
      } catch {
        // ignore transient network failure
      }
    };

    void autoSyncContacts();
  }, [isAuthenticated, authSessionToken, currentUserId]);

  const cloudConnected = Boolean(
    cloudAuthState.authReady && cloudAuthState.firebaseUser?.emailVerified
  );
  const cloudUserEmail = cloudAuthState.firebaseUser?.email || null;

  useEffect(() => {
    const unsub = subscribeCloudAuth((next) => {
      setCloudAuthState(next);
      firebaseUidRef.current =
        next.firebaseUser && !next.firebaseUser.isAnonymous ? next.firebaseUser.uid : null;
    });
    return unsub;
  }, []);

  // Track active calls so automatic service worker updates never interrupt a live call
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isCallActive = Boolean(callSession);
    window.__schoolstageActiveCall = isCallActive;
    if (!isCallActive && window.__schoolstagePendingReload) {
      window.__schoolstagePendingReload = false;
      window.location.reload();
    }
  }, [callSession]);

  const handleConnectCloudSync = async () => {
    const res = await signInGoogleCloudSync();
    if (!res.ok || !res.user) {
      showToast(res.error || 'Could not connect Google Cloud Sync.');
      return;
    }
    showToast(`Firebase Cloud Sync connected (${res.user.email || 'Verified'})!`);
  };

  // Case A fallback via Firebase Auth persistence: if localStorage keys were cleared
  // but Firebase Auth still holds a verified user session (never explicitly logged out),
  // restore their saved profile from Cloud Firestore and open directly to Chats.
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (
      isAuthenticated ||
      rememberedDevice ||
      !cloudAuthState.authReady ||
      !fbUser?.emailVerified ||
      firebaseAutoRestoreAttemptedRef.current
    ) {
      return;
    }
    firebaseAutoRestoreAttemptedRef.current = true;
    let cancelled = false;

    const restoreFromFirebasePersistence = async () => {
      const cloudProfile = await fetchCloudOwnAccountProfile(fbUser);
      if (cancelled || !cloudProfile) return;

      const resolvedId = cloudProfile.schoolStageId || fbUser.uid;
      try {
        const restoreRes = await fetch('/api/auth/session/restore', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: resolvedId,
            name: cloudProfile.name,
            firstName: cloudProfile.firstName,
            surname: cloudProfile.surname,
            username: cloudProfile.username,
            phone: cloudProfile.phone,
            email: cloudProfile.email,
            schoolName: cloudProfile.schoolName,
            educationLevel: cloudProfile.educationLevel,
            graduationYear: cloudProfile.graduationYear,
            educationHistory: cloudProfile.educationHistory,
            avatarKey: cloudProfile.photoUrl || cloudProfile.avatarKey,
            photoUrl: cloudProfile.photoUrl,
            coverPhotoUrl: cloudProfile.coverPhotoUrl,
            bio: cloudProfile.bio,
            accountKind: cloudProfile.accountKind || 'public',
            role: cloudProfile.role || 'Public / Parent / Elder',
            appLockEnabled: false,
          }),
        });
        if (!cancelled && restoreRes.ok) {
          const data = (await restoreRes.json()) as {
            authenticated?: boolean;
            accountKind?: 'public' | 'org';
            token?: string;
            user?: PublicAuthSessionPayload['user'] | OrgAuthSessionPayload['user'];
            stats?: CommunityStats;
          };
          if (data.authenticated && data.token && data.user) {
            if (data.accountKind === 'org') {
              handleOrgAuthenticated(
                {
                  token: data.token,
                  user: data.user as OrgAuthSessionPayload['user'],
                  stats: data.stats,
                },
                'chats'
              );
            } else {
              handlePublicAuthenticated({
                token: data.token,
                user: data.user as PublicAuthSessionPayload['user'],
                stats: data.stats,
              });
            }
            return;
          }
        }
      } catch {
        // Fall through to local cloud profile hydration if server restore failed
      }

      if (cancelled) return;
      const fallbackDevice: RememberedDeviceSession = {
        userId: resolvedId,
        userName: cloudProfile.name,
        firstName: cloudProfile.firstName,
        surname: cloudProfile.surname,
        username: cloudProfile.username,
        phone: cloudProfile.phone,
        accountKind: cloudProfile.accountKind === 'org' ? 'org' : 'public',
        role: cloudProfile.role || 'Public / Parent / Elder',
        schoolName: cloudProfile.schoolName,
        educationLevel: cloudProfile.educationLevel,
        graduationYear: cloudProfile.graduationYear,
        educationHistory: cloudProfile.educationHistory,
        avatarKey: cloudProfile.photoUrl || cloudProfile.avatarKey || 'avatar-parent',
        hasFingerprint: false,
        pinEnabled: true,
        appLockEnabled: false,
      };
      const localProfile: UserProfile = {
        ...buildProfileFromRememberedDevice(fallbackDevice),
        avatarKey: cloudProfile.photoUrl || cloudProfile.avatarKey || 'avatar-parent',
        photoUrl: cloudProfile.photoUrl,
        coverPhotoUrl: cloudProfile.coverPhotoUrl,
        bio: cloudProfile.bio,
      };
      saveRememberedDevice(fallbackDevice);
      saveProfileSnapshot(localProfile);
      setRememberedDevice(fallbackDevice);
      setDirectoryUsers((prev) =>
        prev.some((u) => u.id === localProfile.id) ? prev : [localProfile, ...prev]
      );
      currentUserIdRef.current = localProfile.id;
      setCurrentUserId(localProfile.id);
      setIsAuthenticated(true);
      setActiveTab('chats');
      navigate('/chats', true);
    };

    void restoreFromFirebasePersistence();

    return () => {
      cancelled = true;
    };
  }, [
    isAuthenticated,
    rememberedDevice,
    cloudAuthState.authReady,
    cloudAuthState.firebaseUser,
  ]);

  // Sync current SchoolStage profile to Firestore when signed in with Google Cloud Sync
  const currentEducationSignature = JSON.stringify(currentUser.educationHistory || []);
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (
      !cloudAuthState.authReady ||
      !fbUser ||
      fbUser.isAnonymous ||
      !fbUser.emailVerified ||
      !isAuthenticated ||
      !currentUser.id
    ) {
      return;
    }
    syncMemberProfileToCloud(currentUser, fbUser)
      .then((res) => {
        if (res.phoneConflict) {
          showToast(DUPLICATE_PHONE_SIGNUP_ERROR);
        } else if (res.error) {
          showToast(res.error);
        }
      })
      .catch(() => {
        showToast('Could not save your profile details to Cloud Firestore. Please try again.');
      });
  }, [
    cloudAuthState.authReady,
    cloudAuthState.firebaseUser,
    cloudAuthState.firebaseUser?.emailVerified,
    isAuthenticated,
    currentUser.id,
    currentUser.name,
    currentUser.firstName,
    currentUser.surname,
    currentUser.phone,
    currentUser.schoolName,
    currentUser.graduationYear,
    currentEducationSignature,
    currentUser.avatarKey,
    currentUser.photoUrl,
    currentUser.coverPhotoUrl,
    currentUser.bio,
    currentUser.username,
  ]);

  // Automatically publish live Online / Offline presence for every signed-in user on any phone
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (
      !cloudAuthState.authReady ||
      !fbUser ||
      fbUser.isAnonymous ||
      !isAuthenticated ||
      !currentUser.id
    ) {
      return;
    }
    const hideOnline = Boolean(currentUser.hideOnlineStatus);
    const publishPresence = (online: boolean) => {
      void updateCloudPresence(online && !hideOnline, hideOnline).catch(() => {});
    };

    const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
    const isNetOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    publishPresence(isVisible && isNetOnline);

    const handleVisibility = () => {
      publishPresence(
        document.visibilityState === 'visible' &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
      );
    };
    const handleOnline = () => {
      publishPresence(typeof document === 'undefined' || document.visibilityState === 'visible');
    };
    const handleOffline = () => {
      publishPresence(false);
    };
    const handleUnload = () => {
      publishPresence(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [
    cloudAuthState.authReady,
    cloudAuthState.firebaseUser,
    isAuthenticated,
    currentUser.id,
    currentUser.hideOnlineStatus,
  ]);

  // Live Firestore global users subscription (runs for any authenticated Firebase user)
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!cloudAuthState.authReady || !fbUser || !isAuthenticated || !currentUser.id) {
      return;
    }
    const myFbUid = fbUser.uid;
    const myLocalId = currentUser.id;
    const myEmailLower = (fbUser.email || currentUser.email || '').trim().toLowerCase();
    const myPhoneNorm = (currentUser.phone || fbUser.phoneNumber)
      ? normalizePhonePlus27(currentUser.phone || fbUser.phoneNumber || '')
      : '';
    const isSelfCloudProfile = (p: CloudPublicProfile) => {
      if (p.firebaseUid === myFbUid || p.id === myFbUid || p.uid === myFbUid || p.id === myLocalId) {
        return true;
      }
      const pEmail = (p.email || '').trim().toLowerCase();
      if (myEmailLower && pEmail && pEmail === myEmailLower) return true;
      if (myPhoneNorm && p.phone && normalizePhonePlus27(p.phone) === myPhoneNorm) return true;
      return false;
    };
    const mySchoolLower = (currentUser.schoolName || '').trim().toLowerCase();

    const unsubDirect = subscribeAllCloudUsersDirect((cloudProfiles) => {
      cloudProfiles.forEach((p) => {
        if (!isSelfCloudProfile(p)) cloudDirectoryIdsRef.current.add(p.firebaseUid);
      });
      setDirectoryUsers((prev) => {
        const prevMap = new Map(prev.map((u) => [u.id, u]));
        const next = [...prev];
        for (const p of cloudProfiles) {
          if (isSelfCloudProfile(p)) continue;
          if (currentUser.blockedUserIds.includes(p.firebaseUid)) continue;
          const mapped = discoveryToUserProfile(p, prevMap.get(p.firebaseUid), myLocalId);
          const idx = next.findIndex((u) => u.id === p.firebaseUid);
          if (idx >= 0) {
            next[idx] = mapped;
          } else {
            next.unshift(mapped);
          }
        }
        return next;
      });
      if (mySchoolLower) {
        const cloudSameSchool = cloudProfiles.filter(
          (p) =>
            p.firebaseUid !== myFbUid &&
            p.schoolLower &&
            p.schoolLower === mySchoolLower &&
            !currentUser.blockedUserIds.includes(p.firebaseUid)
        );
        if (cloudSameSchool.length > 0) {
          setSuggestedFriends((prev) => {
            const seen = new Set(prev.map((u) => u.id));
            const merged = [...prev];
            for (const item of cloudSameSchool) {
              if (!seen.has(item.id)) {
                merged.unshift(item);
              }
            }
            return merged;
          });
        }
      }
    });

    return () => {
      unsubDirect();
    };
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, isAuthenticated, currentUser.id, currentUser.schoolName]);

  // Live Firestore friendRequests subscription (real-time incoming & outgoing pending requests)
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!cloudAuthState.authReady || !fbUser || !isAuthenticated || !currentUser.id) {
      setCloudFriendRequestsReady(false);
      friendRequestsInitializedRef.current = false;
      seenCloudFriendRequestIdsRef.current.clear();
      return;
    }

    const myFbUid = fbUser.uid;
    if (!fbUser.isAnonymous && cleanedDuplicateFriendsForUidRef.current !== myFbUid) {
      cleanedDuplicateFriendsForUidRef.current = myFbUid;
      void cleanupCloudDuplicateFriendsAndRequests(myFbUid);
    }

    // Startup auto-repair for legacy `user-...` / `usr-...` / non-Firebase-UID friend & chat IDs
    if (!fbUser.isAnonymous) {
      const legacyCandidates = new Map<string, { oldId: string; email?: string; phone?: string; name?: string }>();
      const addIfLegacy = (rawId?: string | null, meta?: { email?: string; phone?: string; name?: string }) => {
        const oldId = (rawId || '').trim();
        if (!oldId || oldId === myFbUid || oldId === currentUser.id) return;
        if (recentlyRemovedFriendIdsRef.current.has(oldId)) return;
        if (!isLegacyFriendOrThreadId(oldId) && isRealFirebaseUid(oldId)) return;
        if (repairedLegacyFriendIdsRef.current.has(oldId)) return;
        if (!legacyCandidates.has(oldId)) {
          legacyCandidates.set(oldId, { oldId, ...meta });
        }
      };

      for (const sf of readSavedFriends(currentUser.id)) {
        const dir = directoryUsersRef.current.find((u) => u.id === sf.id || u.id === sf.friendId);
        addIfLegacy(sf.friendId || sf.id, {
          email: dir?.email,
          phone: dir?.phone,
          name: sf.name || dir?.fullName || dir?.name,
        });
      }
      for (const fid of currentUser.acceptedContactIds || []) {
        const dir = directoryUsersRef.current.find((u) => u.id === fid);
        addIfLegacy(fid, {
          email: dir?.email,
          phone: dir?.phone,
          name: dir?.fullName || dir?.name,
        });
      }
      for (const chat of privateChatsRef.current) {
        const peerId = chat.participantIds.find((p) => p !== currentUser.id && p !== myFbUid);
        if (peerId && (isLegacyFriendOrThreadId(peerId) || isLegacyFriendOrThreadId(chat.id) || !isRealFirebaseUid(peerId))) {
          const dir = directoryUsersRef.current.find((u) => u.id === peerId);
          addIfLegacy(peerId, {
            email: dir?.email,
            phone: dir?.phone,
            name: dir?.fullName || dir?.name,
          });
        }
      }

      const toRepair = Array.from(legacyCandidates.values()).slice(0, 10);
      if (toRepair.length > 0) {
        void (async () => {
          for (const item of toRepair) {
            repairedLegacyFriendIdsRef.current.add(item.oldId);
            try {
              const resolved = await resolveActiveFriendAccount({
                uid: item.oldId,
                email: item.email,
                phone: item.phone,
                displayName: item.name,
              });
              if (!resolved.matched || !resolved.uid || resolved.uid === item.oldId || !isRealFirebaseUid(resolved.uid)) {
                continue;
              }
              const activePeerUid = resolved.uid;
              const repairedChatId = await repairCloudChatLink({
                oldPeerId: item.oldId,
                activePeerUid,
                activeProfile: resolved.profile,
                localProfile: {
                  id: currentUserRef.current.id,
                  name: currentUserRef.current.name,
                  fullName: currentUserRef.current.fullName,
                  displayName: currentUserRef.current.displayName,
                  firstName: currentUserRef.current.firstName,
                  surname: currentUserRef.current.surname,
                  email: currentUserRef.current.email,
                  schoolName: currentUserRef.current.schoolName,
                  phone: currentUserRef.current.phone,
                },
              }).catch(() => null);
              const targetChatId = repairedChatId || buildSharedChatId(myFbUid, activePeerUid);
              const resolvedName =
                resolved.profile?.fullName ||
                resolved.profile?.displayName ||
                resolved.profile?.name ||
                item.name ||
                'SchoolStage Friend';

              setDirectoryUsers((prev) => {
                const withoutOld = prev.filter((u) => u.id !== item.oldId);
                const existing = withoutOld.find((u) => u.id === activePeerUid);
                const upgraded = discoveryToUserProfile(
                  {
                    id: activePeerUid,
                    uid: activePeerUid,
                    name: resolvedName,
                    fullName: resolvedName,
                    displayName: resolvedName,
                    username: resolved.profile?.username || existing?.username || '',
                    phone: resolved.profile?.phone || item.phone || existing?.phone || '',
                    schoolName: resolved.profile?.schoolName || existing?.schoolName || '',
                    avatarKey: resolved.profile?.photoUrl || resolved.profile?.avatarKey || existing?.avatarKey || 'avatar-parent',
                    role: existing?.role || 'Public / Parent / Elder',
                    isOnline: Boolean(resolved.profile?.isOnline ?? existing?.isOnline),
                    lastSeen: resolved.profile?.lastSeen || existing?.lastSeen || 'Online',
                    isUnder18: resolved.profile?.isUnder18 ?? existing?.isUnder18 ?? false,
                    isVerifiedAdult: resolved.profile?.isVerifiedAdult ?? existing?.isVerifiedAdult ?? false,
                    accountKind: existing?.accountKind || 'public',
                    isCloudUser: true,
                  },
                  existing,
                  currentUserRef.current.id
                );
                return existing
                  ? withoutOld.map((u) => (u.id === activePeerUid ? upgraded : u))
                  : [upgraded, ...withoutOld];
              });

              setSavedFriends((prev) => {
                const existingOld = prev.find((f) => f.id === item.oldId || f.friendId === item.oldId);
                const filtered = prev.filter((f) => f.id !== item.oldId && f.friendId !== item.oldId && f.id !== activePeerUid);
                const next = [
                  {
                    id: activePeerUid,
                    friendId: activePeerUid,
                    name: resolvedName,
                    handle: resolved.profile?.username || existingOld?.handle || '',
                    school: resolved.profile?.schoolName || existingOld?.school || '',
                    avatar: resolved.profile?.photoUrl || resolved.profile?.avatarKey || existingOld?.avatar || 'avatar-parent',
                    lastMessage: existingOld?.lastMessage || '',
                    lastTimestamp: existingOld?.lastTimestamp || Date.now(),
                  },
                  ...filtered,
                ];
                writeSavedFriends(currentUserRef.current.id, next);
                return next;
              });

              updateCurrentUser((u) => ({
                ...u,
                acceptedContactIds: Array.from(
                  new Set([
                    ...(u.acceptedContactIds || []).filter((id) => id !== item.oldId),
                    activePeerUid,
                  ])
                ),
                friends: Array.from(
                  new Set([
                    ...(u.friends || []).filter((id) => id !== item.oldId),
                    activePeerUid,
                  ])
                ),
              }));

              if (targetChatId) {
                setPrivateChats((prev) => {
                  const oldThread = prev.find(
                    (c) => c.participantIds.includes(item.oldId) || c.id === `chat-${item.oldId}` || isLegacyFriendOrThreadId(c.id)
                  );
                  const existingReal = prev.find((c) => c.id === targetChatId);
                  if (!oldThread && existingReal) return prev;
                  const mergedMessages = [
                    ...(existingReal?.messages || []),
                    ...(oldThread?.messages || []),
                  ];
                  const dedupedMsgs = Array.from(new Map(mergedMessages.map((m) => [m.id, m])).values());
                  const repairedThread: PrivateChatThread = {
                    id: targetChatId,
                    participantIds: [currentUserRef.current.id, activePeerUid],
                    messages: dedupedMsgs,
                    unreadCount: Math.max(existingReal?.unreadCount || 0, oldThread?.unreadCount || 0),
                    lastMessageText: existingReal?.lastMessageText || oldThread?.lastMessageText,
                    lastMessageAt: existingReal?.lastMessageAt || oldThread?.lastMessageAt,
                    updatedAtMs: Math.max(existingReal?.updatedAtMs || 0, oldThread?.updatedAtMs || Date.now()),
                  };
                  const rest = prev.filter(
                    (c) =>
                      c.id !== targetChatId &&
                      c.id !== oldThread?.id &&
                      !c.participantIds.includes(item.oldId)
                  );
                  const next = sortPrivateThreadsNewestFirst([repairedThread, ...rest]);
                  saveCachedPrivateChats(currentUserRef.current.id, next);
                  return next;
                });
              }
            } catch {
              // Non-fatal background migration error; will retry before chat/call open
            }
          }
        })();
      }
    }
    let latestIncoming: ContactRequest[] = [];
    let latestOutgoing: ContactRequest[] = [];
    let incomingLoaded = false;
    let outgoingLoaded = false;

    const mergeIntoContactRequests = () => {
      if (incomingLoaded && outgoingLoaded) {
        setCloudFriendRequestsReady(true);
      }
      setContactRequests((prev) => {
        const mergedMap = new Map<string, ContactRequest>();
        // Keep only non-pending server history or server-origin incoming requests when Firestore is authoritative
        for (const item of prev) {
          if (item.source === 'firestore') continue;
          const isOutgoingPending =
            item.status === 'pending' &&
            (item.fromUserId === currentUser.id || item.fromUserId === myFbUid);
          // Reset stuck outgoing "Request Sent" buttons if no pending Firestore doc exists
          if (isOutgoingPending && outgoingLoaded) {
            continue;
          }
          mergedMap.set(item.id, item);
        }
        for (const req of latestIncoming) {
          mergedMap.set(req.id, { ...req, toUserId: currentUser.id });
        }
        for (const req of latestOutgoing) {
          mergedMap.set(req.id, { ...req, fromUserId: currentUser.id });
        }
        return Array.from(mergedMap.values()).sort(
          (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
        );
      });
    };

    const unsubFriendReqs = subscribeCloudFriendRequests(myFbUid, {
      onIncoming: (docs) => {
        const mapped = docs.map(mapCloudFriendRequestToContactRequest);
        if (friendRequestsInitializedRef.current) {
          for (const docItem of docs) {
            if (!seenCloudFriendRequestIdsRef.current.has(docItem.id)) {
              seenCloudFriendRequestIdsRef.current.add(docItem.id);
              const bodyText = docItem.senderSchool
                ? `Sent you a friend request (${docItem.senderSchool})`
                : 'Sent you a friend request on SchoolStage';
              showInAppBanner({
                id: `freq-${docItem.id}`,
                title: docItem.senderName,
                body: bodyText,
                kind: 'friend_request',
                badgeLabel: 'Friend Request',
              });
              void playMessageAlert({ kind: 'message' });
              void dispatchSchoolStageNotification({
                title: docItem.senderName,
                body: bodyText,
                kind: 'friend_request',
                url: '/find-friends',
                tag: `friend-req-${docItem.id}`,
              });
              showToast(`${docItem.senderName} sent you a friend request!`);
            }
          }
        } else {
          docs.forEach((docItem) => seenCloudFriendRequestIdsRef.current.add(docItem.id));
          friendRequestsInitializedRef.current = true;
        }
        latestIncoming = mapped;
        incomingLoaded = true;
        mergeIntoContactRequests();
      },
      onOutgoing: (docs) => {
        latestOutgoing = docs.map(mapCloudFriendRequestToContactRequest);
        outgoingLoaded = true;
        mergeIntoContactRequests();
      },
    });

    let acceptedLoaded = false;
    let subFriendsLoaded = false;
    let arrFriendsLoaded = false;
    let latestAcceptedIds: string[] = [];
    let latestSubFriendIds: string[] = [];
    let latestArrFriendIds: string[] = [];
    const pruneCloudRemovedFriends = () => {
      if (!subFriendsLoaded || !arrFriendsLoaded) return;
      const myLocalId = currentUser.id;
      const liveSet = new Set<string>([
        ...(acceptedLoaded ? latestAcceptedIds : []),
        ...latestSubFriendIds,
        ...latestArrFriendIds,
      ]);
      recentlyRemovedFriendIdsRef.current.forEach((removedId) => liveSet.delete(removedId));
      const localList = readSavedFriends(myLocalId);
      const prunedLocal = localList.filter((f) => liveSet.has(f.id) || (f.friendId ? liveSet.has(f.friendId) : false));
      if (prunedLocal.length !== localList.length) {
        writeSavedFriends(myLocalId, prunedLocal);
        setSavedFriends(prunedLocal);
      }
      setDirectoryUsers((prev) =>
        prev.map((u) => {
          if (u.id !== myLocalId) return u;
          const blockedSet = new Set(u.blockedUserIds);
          const nextAccepted = Array.from(liveSet).filter(
            (id) => id && id !== myLocalId && id !== myFbUid && !blockedSet.has(id)
          );
          const prevAccepted = u.acceptedContactIds || [];
          const prevFriends = u.friends || [];
          const sameAccepted =
            nextAccepted.length === prevAccepted.length &&
            nextAccepted.every((id) => prevAccepted.includes(id));
          const sameFriends =
            nextAccepted.length === prevFriends.length &&
            nextAccepted.every((id) => prevFriends.includes(id));
          if (sameAccepted && sameFriends) return u;
          return {
            ...u,
            acceptedContactIds: nextAccepted,
            friends: nextAccepted,
          };
        })
      );
    };

    const unsubBlockedUsers = subscribeCloudBlockedUsers(myFbUid, (cloudBlockedUids) => {
      const myLocalId = currentUser.id;
      blockedUserIdsRef.current = new Set(cloudBlockedUids);
      setDirectoryUsers((prev) =>
        prev.map((u) => {
          if (u.id !== myLocalId) return u;
          const nextBlocked = Array.from(new Set(cloudBlockedUids));
          const blockedSet = new Set(nextBlocked);
          return {
            ...u,
            blockedUserIds: nextBlocked,
            acceptedContactIds: u.acceptedContactIds.filter((id) => !blockedSet.has(id)),
            friends: (u.friends || []).filter((id) => !blockedSet.has(id)),
          };
        })
      );
      setBlockedUsers((prev) => {
        const keep = prev.filter((b) => cloudBlockedUids.includes(b.id));
        const knownIds = new Set(keep.map((b) => b.id));
        for (const uid of cloudBlockedUids) {
          if (knownIds.has(uid)) continue;
          const match = directoryUsersRef.current.find((d) => d.id === uid);
          if (match) {
            keep.push({
              id: match.id,
              name: match.fullName || match.name,
              fullName: match.fullName || match.name,
              username: match.username || '',
              accountKind: 'public',
              role: match.role,
              schoolName: match.schoolName || '',
              avatarKey: match.avatarKey || 'avatar-parent',
              isOnline: false,
              lastSeen: '',
            });
            knownIds.add(uid);
          } else if (!requestedCloudPeerUidsRef.current.has(`blocked:${uid}`)) {
            requestedCloudPeerUidsRef.current.add(`blocked:${uid}`);
            void fetchCloudPublicProfileByUid(uid).then((profile) => {
              if (!profile) return;
              setBlockedUsers((curr) =>
                curr.some((x) => x.id === profile.firebaseUid)
                  ? curr
                  : [
                      ...curr,
                      {
                        id: profile.firebaseUid,
                        uid: profile.firebaseUid,
                        name: profile.fullName || profile.name,
                        fullName: profile.fullName || profile.name,
                        username: profile.username || '',
                        accountKind: 'public',
                        role: profile.role || 'Public / Parent / Elder',
                        schoolName: profile.schoolName || '',
                        avatarKey: profile.avatarKey || 'avatar-parent',
                        isOnline: false,
                        lastSeen: '',
                      },
                    ]
              );
            });
          }
        }
        return keep;
      });
    });

    // Hydrate persisted removed friend IDs from localStorage + real-time Firestore
    const initialLocalRemoved = readRemovedFriendIds(currentUser.id);
    if (initialLocalRemoved.length > 0) {
      initialLocalRemoved.forEach((id) => recentlyRemovedFriendIdsRef.current.add(id));
      setRemovedFriendIds((prev) => Array.from(new Set([...prev, ...initialLocalRemoved])));
    }
    const unsubRemovedFriends = subscribeCloudRemovedFriends(myFbUid, (cloudRemoved) => {
      const mergedRemoved = Array.from(
        new Set([
          ...readRemovedFriendIds(currentUser.id),
          ...Array.from(recentlyRemovedFriendIdsRef.current),
          ...cloudRemoved,
        ])
      );
      mergedRemoved.forEach((id) => recentlyRemovedFriendIdsRef.current.add(id));
      writeRemovedFriendIds(currentUser.id, mergedRemoved);
      setRemovedFriendIds(mergedRemoved);
      pruneCloudRemovedFriends();
    });

    const unsubAcceptedFriends = subscribeCloudAcceptedFriends(myFbUid, (acceptedList) => {
      acceptedLoaded = true;
      latestAcceptedIds = acceptedList
        .map((f) => f.peerUid)
        .filter((uid) => Boolean(uid) && !recentlyRemovedFriendIdsRef.current.has(uid));
      pruneCloudRemovedFriends();
      const filteredAccepted = acceptedList.filter(
        (f) => f.peerUid && f.peerUid !== currentUser.id && f.peerUid !== myFbUid && !recentlyRemovedFriendIdsRef.current.has(f.peerUid)
      );
      if (filteredAccepted.length === 0) return;
      const myLocalId = currentUser.id;
      const acceptedPeerIds = latestAcceptedIds;
      setDirectoryUsers((prev) => {
        const existingMap = new Map(prev.map((u) => [u.id, u]));
        let next = prev.map((u) => {
          if (u.id !== myLocalId) return u;
          const blockedSet = new Set(u.blockedUserIds);
          const mergedAccepted = Array.from(
            new Set([...u.acceptedContactIds, ...acceptedPeerIds])
          ).filter((id) => id && id !== myLocalId && !blockedSet.has(id));
          if (mergedAccepted.length === u.acceptedContactIds.length) return u;
          return {
            ...u,
            acceptedContactIds: mergedAccepted,
          };
        });
        const additions: UserProfile[] = [];
        for (const item of filteredAccepted) {
          if (
            !item.peerUid ||
            item.peerUid === myLocalId ||
            item.peerUid === myFbUid ||
            recentlyRemovedFriendIdsRef.current.has(item.peerUid)
          ) {
            continue;
          }
          if (!existingMap.has(item.peerUid) && !isPlaceholderFriendName(item.displayName)) {
            additions.push({
              id: item.peerUid,
              name: item.displayName!.trim(),
              fullName: item.displayName!.trim(),
              role: 'Public / Parent / Elder',
              phone: '',
              schoolName: item.schoolName || '',
              avatarKey: 'avatar-parent',
              isOnline: false,
              lastSeen: 'Friend on SchoolStage',
              hideOnlineStatus: false,
              followedSchoolIds: [],
              followedPartnerIds: [],
              acceptedContactIds: [],
              blockedUserIds: [],
              inviteCode: '',
            });
          }
        }
        if (additions.length > 0) {
          next = [...additions, ...next];
        }
        return next;
      });
      const existingSavedById = new Map(readSavedFriends(myLocalId).map((f) => [f.id, f]));
      for (const item of filteredAccepted) {
        if (recentlyRemovedFriendIdsRef.current.has(item.peerUid)) continue;
        const existingSaved = existingSavedById.get(item.peerUid);
        const hasRealSavedName = Boolean(
          existingSaved?.name && !isPlaceholderFriendName(existingSaved.name)
        );
        if (
          !isPlaceholderFriendName(item.displayName) &&
          (!existingSaved || !hasRealSavedName)
        ) {
          recordSavedFriendRef.current?.({
            id: item.peerUid,
            friendId: item.peerUid,
            name: item.displayName!.trim(),
            school: item.schoolName || '',
            lastTimestamp: item.acceptedAtMs || 0,
          });
        }
        if (!requestedCloudPeerUidsRef.current.has(item.peerUid)) {
          requestedCloudPeerUidsRef.current.add(item.peerUid);
          void fetchCloudPublicProfileByUid(item.peerUid).then((peerProfile) => {
            if (!peerProfile) return;
            cloudDirectoryIdsRef.current.add(peerProfile.firebaseUid);
            setDirectoryUsers((prev) => {
              const existing = prev.find((u) => u.id === peerProfile.firebaseUid);
              const mapped = discoveryToUserProfile(peerProfile, existing, myLocalId);
              return existing
                ? prev.map((u) => (u.id === peerProfile.firebaseUid ? mapped : u))
                : [mapped, ...prev];
            });
            const latestSaved = readSavedFriends(myLocalId).find(
              (f) => f.id === peerProfile.firebaseUid
            );
            const nextName = peerProfile.fullName || peerProfile.name;
            const nextAvatar = peerProfile.avatarKey || 'avatar-parent';
            if (
              !latestSaved ||
              latestSaved.name !== nextName ||
              latestSaved.school !== (peerProfile.schoolName || '') ||
              latestSaved.avatar !== nextAvatar ||
              (peerProfile.username && latestSaved.handle !== peerProfile.username)
            ) {
              recordSavedFriendRef.current?.({
                id: peerProfile.firebaseUid,
                friendId: peerProfile.firebaseUid,
                name: nextName,
                handle: peerProfile.username || '',
                school: peerProfile.schoolName || '',
                avatar: nextAvatar,
                lastTimestamp: item.acceptedAtMs || latestSaved?.lastTimestamp || 0,
              });
            }
          });
        }
      }
    });

    const unsubAutoCloudFriends = initCloudFriendsSyncListener(myFbUid, {
      onFriendsLoaded: (cloudList) => {
        subFriendsLoaded = true;
        const filteredCloudList = cloudList.filter(
          (f) =>
            f.id &&
            f.id !== currentUser.id &&
            f.id !== myFbUid &&
            !recentlyRemovedFriendIdsRef.current.has(f.id)
        );
        latestSubFriendIds = filteredCloudList.map((f) => f.id).filter(Boolean);
        const activeLocalId = currentUser.id;
        if (!activeLocalId) return;
        const localList = readSavedFriends(activeLocalId);
        const merged = mergeSavedFriendsLists(
          localList.filter(
            (f) =>
              !recentlyRemovedFriendIdsRef.current.has(f.id) &&
              (latestSubFriendIds.includes(f.id) || latestArrFriendIds.includes(f.id))
          ),
          filteredCloudList
        ).filter((f) => !recentlyRemovedFriendIdsRef.current.has(f.id));
        writeSavedFriends(activeLocalId, merged);
        setSavedFriends(merged);
        pruneCloudRemovedFriends();
        if (merged.length > 0) {
          const mergedPeerIds = merged
            .map((f) => f.id)
            .filter(
              (uid) =>
                uid &&
                uid !== activeLocalId &&
                uid !== myFbUid &&
                !recentlyRemovedFriendIdsRef.current.has(uid)
            );
          setDirectoryUsers((prev) => {
            const existingMap = new Map(prev.map((u) => [u.id, u]));
            let changed = false;
            let next = prev.map((u) => {
              if (u.id !== activeLocalId) return u;
              const blockedSet = new Set(u.blockedUserIds);
              const mergedAccepted = Array.from(
                new Set([...u.acceptedContactIds, ...mergedPeerIds])
              ).filter(
                (id) =>
                  id &&
                  id !== activeLocalId &&
                  !blockedSet.has(id) &&
                  !recentlyRemovedFriendIdsRef.current.has(id)
              );
              const mergedFriendsArr = Array.from(
                new Set([...(u.friends || []), ...mergedPeerIds])
              ).filter(
                (id) =>
                  id &&
                  id !== activeLocalId &&
                  !blockedSet.has(id) &&
                  !recentlyRemovedFriendIdsRef.current.has(id)
              );
              if (
                mergedAccepted.length === u.acceptedContactIds.length &&
                mergedFriendsArr.length === (u.friends || []).length
              ) {
                return u;
              }
              changed = true;
              return {
                ...u,
                acceptedContactIds: mergedAccepted,
                friends: mergedFriendsArr,
              };
            });
            const additions: UserProfile[] = [];
            for (const sf of merged) {
              if (
                !sf.id ||
                sf.id === activeLocalId ||
                sf.id === myFbUid ||
                recentlyRemovedFriendIdsRef.current.has(sf.id)
              ) {
                continue;
              }
              if (!existingMap.has(sf.id) && !isPlaceholderFriendName(sf.name)) {
                additions.push({
                  id: sf.id,
                  name: sf.name.trim(),
                  fullName: sf.name.trim(),
                  username: sf.handle || undefined,
                  role: 'Public / Parent / Elder',
                  phone: '',
                  schoolName: sf.school || '',
                  avatarKey: sf.avatar || 'avatar-parent',
                  isOnline: false,
                  lastSeen: 'Friend on SchoolStage',
                  hideOnlineStatus: false,
                  followedSchoolIds: [],
                  followedPartnerIds: [],
                  acceptedContactIds: [],
                  blockedUserIds: [],
                  inviteCode: '',
                });
              }
            }
            if (additions.length > 0) {
              changed = true;
              next = [...additions, ...next];
            }
            return changed ? next : prev;
          });
          for (const sf of merged) {
            if (
              !sf.id ||
              sf.id === activeLocalId ||
              sf.id === myFbUid ||
              recentlyRemovedFriendIdsRef.current.has(sf.id)
            ) {
              continue;
            }
            if (!requestedCloudPeerUidsRef.current.has(sf.id)) {
              requestedCloudPeerUidsRef.current.add(sf.id);
              void fetchCloudPublicProfileByUid(sf.id).then((peerProfile) => {
                if (!peerProfile) return;
                cloudDirectoryIdsRef.current.add(peerProfile.firebaseUid);
                setDirectoryUsers((prev) => {
                  const existing = prev.find((u) => u.id === peerProfile.firebaseUid);
                  const mapped = discoveryToUserProfile(peerProfile, existing, activeLocalId);
                  return existing
                    ? prev.map((u) => (u.id === peerProfile.firebaseUid ? mapped : u))
                    : [mapped, ...prev];
                });
              });
            }
          }
        }
      },
      onFriendUidsLoaded: (friendUids) => {
        arrFriendsLoaded = true;
        const myLocalId = currentUser.id;
        const cleanPeerUids = friendUids.filter(
          (uid) =>
            uid &&
            uid !== myLocalId &&
            uid !== myFbUid &&
            !recentlyRemovedFriendIdsRef.current.has(uid)
        );
        latestArrFriendIds = cleanPeerUids;
        pruneCloudRemovedFriends();
        if (cleanPeerUids.length === 0) return;
        setDirectoryUsers((prev) => {
          let changed = false;
          const next = prev.map((u) => {
            if (u.id !== myLocalId) return u;
            const blockedSet = new Set(u.blockedUserIds);
            const mergedAccepted = Array.from(
              new Set([...u.acceptedContactIds, ...cleanPeerUids])
            ).filter(
              (id) =>
                id &&
                id !== myLocalId &&
                !blockedSet.has(id) &&
                !recentlyRemovedFriendIdsRef.current.has(id)
            );
            const mergedFriends = Array.from(
              new Set([...(u.friends || []), ...cleanPeerUids])
            ).filter(
              (id) =>
                id &&
                id !== myLocalId &&
                !blockedSet.has(id) &&
                !recentlyRemovedFriendIdsRef.current.has(id)
            );
            if (
              mergedAccepted.length === u.acceptedContactIds.length &&
              mergedFriends.length === (u.friends || []).length
            ) {
              return u;
            }
            changed = true;
            return {
              ...u,
              acceptedContactIds: mergedAccepted,
              friends: mergedFriends,
            };
          });
          return changed ? next : prev;
        });
        let updatedLocal = false;
        for (const peerUid of cleanPeerUids) {
          if (!requestedCloudPeerUidsRef.current.has(peerUid)) {
            requestedCloudPeerUidsRef.current.add(peerUid);
            void fetchCloudPublicProfileByUid(peerUid).then((peerProfile) => {
              if (!peerProfile || recentlyRemovedFriendIdsRef.current.has(peerProfile.firebaseUid)) return;
              cloudDirectoryIdsRef.current.add(peerProfile.firebaseUid);
              setDirectoryUsers((prev) => {
                const existing = prev.find((u) => u.id === peerProfile.firebaseUid);
                const mapped = discoveryToUserProfile(peerProfile, existing, myLocalId);
                return existing
                  ? prev.map((u) => (u.id === peerProfile.firebaseUid ? mapped : u))
                  : [mapped, ...prev];
              });
              const latestSaved = readSavedFriends(myLocalId).find(
                (f) => f.id === peerProfile.firebaseUid
              );
              const nextName = peerProfile.fullName || peerProfile.name;
              const nextAvatar = peerProfile.avatarKey || 'avatar-parent';
              if (
                !latestSaved ||
                latestSaved.name !== nextName ||
                latestSaved.school !== (peerProfile.schoolName || '') ||
                latestSaved.avatar !== nextAvatar ||
                (peerProfile.username && latestSaved.handle !== peerProfile.username)
              ) {
                recordSavedFriendRef.current?.({
                  id: peerProfile.firebaseUid,
                  friendId: peerProfile.firebaseUid,
                  name: nextName,
                  handle: peerProfile.username || '',
                  school: peerProfile.schoolName || '',
                  avatar: nextAvatar,
                  lastTimestamp: latestSaved?.lastTimestamp || 0,
                });
              }
            });
          }
        }
        if (updatedLocal) {
          setSavedFriends(readSavedFriends(myLocalId));
        }
      },
    });

    return () => {
      unsubBlockedUsers();
      unsubRemovedFriends();
      unsubFriendReqs();
      unsubAcceptedFriends();
      unsubAutoCloudFriends();
    };
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, isAuthenticated, currentUser.id]);

  // Live Firestore chat threads & delivered-tick sync (firestore.rules allows any signed-in participant)
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (
      !cloudAuthState.authReady ||
      !fbUser ||
      fbUser.isAnonymous ||
      !isAuthenticated ||
      !currentUser.id
    ) {
      return;
    }
    const myFbUid = fbUser.uid;
    const myLocalId = currentUser.id;
    const statusRank = (st?: string) =>
      st === 'read' ? 3 : st === 'delivered' ? 2 : st === 'sent' ? 1 : 0;

    const deliveryUnsubs = new Map<string, () => void>();
    const trackedThreads = new Map<string, number>();

    const runReconnectDeliverySweep = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const openId = openPrivateChatIdRef.current;
      trackedThreads.forEach((clearedAtMs, threadId) => {
        if (threadId === openId) {
          if (
            activeTabRef.current === 'chats' &&
            (typeof document === 'undefined' || document.visibilityState === 'visible')
          ) {
            const latest = latestCloudThreadMsgsRef.current;
            if (latest && latest.threadId === openId) {
              void markCloudMessagesRead(openId, latest.msgs);
            }
          }
        } else {
          void markCloudThreadLatestDelivered(threadId, clearedAtMs);
        }
      });
      if (
        !callSessionRef.current &&
        !fbUser.isAnonymous &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'
      ) {
        void tryOpenAndAnswerIncomingCallRef.current?.(null, false);
      }
    };

    const handleVisibilitySweep = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        runReconnectDeliverySweep();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', runReconnectDeliverySweep);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilitySweep);
    }

    const unsubThreads = subscribeCloudPrivateThreads((cloudThreads) => {
      const activeIds = new Set<string>();
      for (const ct of cloudThreads) {
        activeIds.add(ct.id);
        const myClearedAt = Math.max(
          ct.clearedAtByUserId?.[myFbUid] || 0,
          ct.clearedAtByUserId?.[myLocalId] || 0
        );
        trackedThreads.set(ct.id, myClearedAt);
        if (!deliveryUnsubs.has(ct.id)) {
          const unsubPending = subscribeThreadPendingDeliveryReceipts(ct.id, {
            isChatCurrentlyReadVisible: () =>
              openPrivateChatIdRef.current === ct.id && activeTabRef.current === 'chats',
            isSenderBlocked: (senderUid) => blockedUserIdsRef.current.has(senderUid),
          });
          deliveryUnsubs.set(ct.id, unsubPending);
        }
      }
      deliveryUnsubs.forEach((unsubFn, tid) => {
        if (!activeIds.has(tid)) {
          unsubFn();
          deliveryUnsubs.delete(tid);
          trackedThreads.delete(tid);
        }
      });

      setPrivateChats((prev) => {
        const next = [...prev];
        for (const ct of cloudThreads) {
          const translatedParticipants = ct.participantIds.map((pid) =>
            pid === myFbUid ? myLocalId : pid
          ) as [string, string];

          const translatedTyping: Record<string, TypingActivityStatus> = {};
          if (ct.typingStatus) {
            for (const [uidKey, val] of Object.entries(ct.typingStatus)) {
              translatedTyping[uidKey === myFbUid ? myLocalId : uidKey] = val;
            }
          }
          const translatedTypingUpdatedAt: Record<string, number> = {};
          if (ct.typingUpdatedAt) {
            for (const [uidKey, val] of Object.entries(ct.typingUpdatedAt)) {
              if (typeof val === 'number') {
                translatedTypingUpdatedAt[uidKey === myFbUid ? myLocalId : uidKey] = val;
              }
            }
          }
          const translatedCleared: Record<string, number> = {};
          if (ct.clearedAtByUserId) {
            for (const [uidKey, val] of Object.entries(ct.clearedAtByUserId)) {
              if (typeof val === 'number') {
                translatedCleared[uidKey === myFbUid ? myLocalId : uidKey] = val;
              }
            }
          }

          const idx = next.findIndex((t) => t.id === ct.id);
          if (idx >= 0) {
            next[idx] = {
              ...next[idx],
              participantIds: translatedParticipants,
              lastMessageText: ct.lastMessageText || next[idx].lastMessageText,
              lastMessageAt: ct.lastMessageAt || next[idx].lastMessageAt,
              updatedAtMs: Math.max(ct.updatedAtMs || 0, next[idx].updatedAtMs || 0),
              typingStatus: { ...(next[idx].typingStatus || {}), ...translatedTyping },
              typingUpdatedAt: { ...(next[idx].typingUpdatedAt || {}), ...translatedTypingUpdatedAt },
              clearedAtByUserId: { ...(next[idx].clearedAtByUserId || {}), ...translatedCleared },
            };
          } else {
            next.push({
              id: ct.id,
              participantIds: translatedParticipants,
              messages: [],
              unreadCount: 0,
              lastMessageText: ct.lastMessageText,
              lastMessageAt: ct.lastMessageAt,
              updatedAtMs: ct.updatedAtMs || 0,
              typingStatus: translatedTyping,
              typingUpdatedAt: translatedTypingUpdatedAt,
              clearedAtByUserId: translatedCleared,
            });
          }
        }
        return sortPrivateThreadsNewestFirst(next);
      });

      for (const ct of cloudThreads) {
        const peerUid = ct.participantIds.find((pid) => pid !== myFbUid);
        if (peerUid) {
          updateExistingSavedFriendMetaRef.current?.({
            id: peerUid,
            lastMessage: ct.lastMessageText || '',
            lastTimestamp: ct.updatedAtMs || 0,
          });
        }
        if (peerUid && !requestedCloudPeerUidsRef.current.has(peerUid)) {
          requestedCloudPeerUidsRef.current.add(peerUid);
          void fetchCloudPublicProfileByUid(peerUid).then((peerProfile) => {
            if (!peerProfile) return;
            cloudDirectoryIdsRef.current.add(peerProfile.firebaseUid);
            setDirectoryUsers((prev) => {
              const existing = prev.find((u) => u.id === peerProfile.firebaseUid);
              const mapped = discoveryToUserProfile(peerProfile, existing, myLocalId);
              return existing
                ? prev.map((u) => (u.id === peerProfile.firebaseUid ? mapped : u))
                : [mapped, ...prev];
            });
            updateExistingSavedFriendMetaRef.current?.({
              id: peerProfile.firebaseUid,
              name: peerProfile.fullName || peerProfile.name,
              school: peerProfile.schoolName || '',
              avatar: peerProfile.avatarKey || 'avatar-parent',
              lastMessage: ct.lastMessageText || '',
              lastTimestamp: ct.updatedAtMs || 0,
            });
          });
        }

        if (ct.id !== openPrivateChatIdRef.current) {
          const myClearedAt = Math.max(
            ct.clearedAtByUserId?.[myFbUid] || 0,
            ct.clearedAtByUserId?.[myLocalId] || 0
          );
          void markCloudThreadLatestDelivered(ct.id, myClearedAt).then((summary) => {
            if (!summary) return;
            const translatedPreviewMsgs = summary.latestMessages.map((m) => ({
              ...m,
              senderId: m.senderId === myFbUid ? myLocalId : m.senderId,
            }));

            const latestIncoming = [...translatedPreviewMsgs]
              .reverse()
              .find((m) => m.senderId !== myLocalId && m.status !== 'read');
            const alreadyBootstrapped = initialCloudThreadSyncDoneRef.current.has(ct.id);
            initialCloudThreadSyncDoneRef.current.add(ct.id);
            if (latestIncoming) {
              const prevNotifiedId = lastNotifiedCloudMsgByThreadRef.current[ct.id];
              lastNotifiedCloudMsgByThreadRef.current[ct.id] = latestIncoming.id;
              const msgMs =
                typeof latestIncoming.createdAtMs === 'number' ? latestIncoming.createdAtMs : 0;
              const isNewSinceLoad = alreadyBootstrapped
                ? !msgMs || msgMs >= appLoadedAtMsRef.current - 2000
                : msgMs >= appLoadedAtMsRef.current;
              if (
                isNewSinceLoad &&
                prevNotifiedId !== latestIncoming.id &&
                !blockedUserIdsRef.current.has(latestIncoming.senderId) &&
                openPrivateChatIdRef.current !== ct.id &&
                shouldProcessAlertKey(`msg:${latestIncoming.id}`)
              ) {
                const bodyPreview =
                  latestIncoming.kind === 'voice'
                    ? '🎤 Voice note'
                    : latestIncoming.kind === 'image'
                    ? 'Sent a photo'
                    : latestIncoming.kind === 'video'
                    ? 'Sent a video'
                    : latestIncoming.kind === 'audio'
                    ? `Shared song: ${latestIncoming.fileName || 'Audio track'}`
                    : latestIncoming.text || 'New message';
                const senderTitle = latestIncoming.senderName || 'New Message';
                updateExistingSavedFriendMetaRef.current?.({
                  id: latestIncoming.senderId,
                  name: latestIncoming.senderName,
                  avatar: latestIncoming.senderAvatarKey || 'avatar-parent',
                  lastMessage: bodyPreview,
                  lastTimestamp: msgMs || Date.now(),
                });
                stampForegroundPushDedup(
                  `msg-fg:message:${ct.id}:${senderTitle}:${bodyPreview.slice(0, 60)}`
                );
                void playMessageAlert({ kind: 'message' });
                const isTabVisible =
                  typeof document === 'undefined' || document.visibilityState === 'visible';
                if (isTabVisible) {
                  showInAppBanner({
                    id: `banner-cloud-msg-${latestIncoming.id}`,
                    kind: 'message',
                    title: senderTitle,
                    body: bodyPreview.slice(0, 140),
                    threadId: ct.id,
                    badgeLabel: 'New Message',
                  });
                }
                void dispatchSchoolStageNotification({
                  title: latestIncoming.senderName || 'SchoolStage Message',
                  body: bodyPreview.slice(0, 160),
                  kind: 'message',
                  threadId: ct.id,
                  url: `/?chat=${encodeURIComponent(ct.id)}`,
                  tag: `msg-${ct.id}`,
                });
              }
            }

            setPrivateChats((prev) =>
              sortPrivateThreadsNewestFirst(
                prev.map((c) => {
                  if (c.id !== ct.id) return c;
                  const isNowOpen = openPrivateChatIdRef.current === ct.id;
                  let nextMessages = c.messages;
                  if (c.messages.length === 0) {
                    nextMessages = translatedPreviewMsgs;
                  } else if (translatedPreviewMsgs.length > 0) {
                    const previewById = new Map(translatedPreviewMsgs.map((m) => [m.id, m]));
                    const existingIds = new Set(c.messages.map((m) => m.id));
                    const updatedExisting = c.messages.map((m) => {
                      const fresh = previewById.get(m.id);
                      if (!fresh) return m;
                      const mergedStatus =
                        statusRank(fresh.status) > statusRank(m.status) ? fresh.status : m.status;
                      const mergedReadBy = Array.from(
                        new Set([...(m.readBy || []), ...(fresh.readBy || [])])
                      );
                      const mergedDeliveredAt =
                        Math.max(m.deliveredAt || 0, fresh.deliveredAt || 0) || undefined;
                      const mergedReadAt =
                        Math.max(m.readAt || 0, fresh.readAt || 0) || undefined;
                      return mergedStatus !== m.status ||
                        mergedReadBy.length !== (m.readBy?.length || 0) ||
                        mergedDeliveredAt !== m.deliveredAt ||
                        mergedReadAt !== m.readAt
                        ? {
                            ...m,
                            status: mergedStatus,
                            readBy: mergedReadBy,
                            deliveredAt: mergedDeliveredAt,
                            readAt: mergedReadAt,
                            pendingOffline: false,
                          }
                        : m;
                    });
                    const newcomers = translatedPreviewMsgs.filter((m) => !existingIds.has(m.id));
                    nextMessages =
                      newcomers.length > 0
                        ? [...updatedExisting, ...newcomers].sort(
                            (a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0)
                          )
                        : updatedExisting;
                  }
                  return {
                    ...c,
                    unreadCount: isNowOpen ? 0 : summary.unreadCount,
                    lastMessageText: summary.lastMessageText ?? c.lastMessageText,
                    lastMessageAt: summary.lastMessageAt ?? c.lastMessageAt,
                    updatedAtMs: Math.max(summary.updatedAtMs || 0, c.updatedAtMs || 0),
                    messages: nextMessages,
                  };
                })
              )
            );
          });
        }
      }
    });

    return () => {
      unsubThreads();
      deliveryUnsubs.forEach((unsubFn) => unsubFn());
      deliveryUnsubs.clear();
      trackedThreads.clear();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', runReconnectDeliverySweep);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilitySweep);
      }
    };
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, isAuthenticated, currentUser.id, showInAppBanner]);

  // Live Firestore subscriptions (strictly gated on authReady && emailVerified)
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!cloudAuthState.authReady || !fbUser?.emailVerified || !isAuthenticated || !currentUser.id) {
      return;
    }
    const myFbUid = fbUser.uid;
    const myLocalId = currentUser.id;
    const mySchoolLower = (currentUser.schoolName || '').trim().toLowerCase();

    // Hydrate saved Cloud Firestore profile details onto this device (crucial for new-phone login)
    void fetchCloudOwnAccountProfile(fbUser).then((cloudOwn) => {
      if (!cloudOwn) return;
      setDirectoryUsers((prev) =>
        prev.map((u) => {
          if (u.id !== myLocalId) return u;
          const merged: UserProfile = {
            ...u,
            name: cloudOwn.name || u.name,
            fullName: cloudOwn.fullName || u.fullName || u.name,
            firstName: cloudOwn.firstName || u.firstName,
            surname: cloudOwn.surname || u.surname,
            searchName: cloudOwn.searchName || u.searchName,
            searchFirstName: cloudOwn.searchFirstName || u.searchFirstName,
            searchSurname: cloudOwn.searchSurname || u.searchSurname,
            username: u.username || cloudOwn.username,
            phone: u.phone || cloudOwn.phone || '',
            normalizedPhone: u.normalizedPhone || cloudOwn.normalizedPhone || u.phone || '',
            email: u.email || cloudOwn.email,
            schoolName: u.schoolName || cloudOwn.schoolName,
            educationLevel: u.educationLevel || cloudOwn.educationLevel,
            graduationYear: u.graduationYear || cloudOwn.graduationYear,
            educationHistory:
              u.educationHistory && u.educationHistory.length > 0
                ? u.educationHistory
                : cloudOwn.educationHistory,
            schoolsAttended:
              u.schoolsAttended && u.schoolsAttended.length > 0
                ? u.schoolsAttended
                : cloudOwn.schoolsAttended,
            avatarKey:
              u.avatarKey && u.avatarKey !== 'avatar-parent'
                ? u.avatarKey
                : cloudOwn.photoUrl || cloudOwn.avatarKey || u.avatarKey || 'avatar-parent',
            photoUrl: u.photoUrl || cloudOwn.photoUrl,
            coverPhotoUrl: u.coverPhotoUrl || cloudOwn.coverPhotoUrl,
            bio: u.bio || cloudOwn.bio,
            verified: Boolean(u.verified || fbUser.emailVerified),
          };
          saveProfileSnapshot(merged);
          return merged;
        })
      );
      const existingDev = readRememberedDevice();
      if (existingDev && existingDev.userId === myLocalId) {
        const nextDev: RememberedDeviceSession = {
          ...existingDev,
          userName: existingDev.userName || cloudOwn.name,
          firstName: existingDev.firstName || cloudOwn.firstName,
          surname: existingDev.surname || cloudOwn.surname,
          phone: existingDev.phone || cloudOwn.phone,
          schoolName: existingDev.schoolName || cloudOwn.schoolName,
          educationLevel: existingDev.educationLevel || cloudOwn.educationLevel,
          graduationYear: existingDev.graduationYear || cloudOwn.graduationYear,
          educationHistory:
            existingDev.educationHistory && existingDev.educationHistory.length > 0
              ? existingDev.educationHistory
              : cloudOwn.educationHistory,
          avatarKey: existingDev.avatarKey || cloudOwn.avatarKey,
        };
        saveRememberedDevice(nextDev);
        setRememberedDevice(nextDev);
      }
    });

    const unsubContacts = subscribeCloudContacts((acceptedPeerUids, blockedPeerUids) => {
      const cleanAccepted = acceptedPeerUids.filter(
        (id) =>
          id &&
          id !== myLocalId &&
          id !== myFbUid &&
          !recentlyRemovedFriendIdsRef.current.has(id)
      );
      setDirectoryUsers((prev) =>
        prev.map((u) => {
          if (u.id !== myLocalId) return u;
          const blockedSet = new Set([...u.blockedUserIds, ...blockedPeerUids]);
          const mergedAccepted = Array.from(
            new Set([
              ...u.acceptedContactIds,
              ...cleanAccepted,
            ])
          ).filter(
            (id) =>
              id &&
              id !== myLocalId &&
              id !== myFbUid &&
              !blockedSet.has(id) &&
              !recentlyRemovedFriendIdsRef.current.has(id)
          );
          return {
            ...u,
            acceptedContactIds: mergedAccepted,
            blockedUserIds: Array.from(blockedSet),
          };
        })
      );
      for (const peerUid of cleanAccepted) {
        if (!requestedCloudPeerUidsRef.current.has(peerUid)) {
          requestedCloudPeerUidsRef.current.add(peerUid);
          void fetchCloudPublicProfileByUid(peerUid).then((peerProfile) => {
            if (!peerProfile) return;
            cloudDirectoryIdsRef.current.add(peerProfile.firebaseUid);
            setDirectoryUsers((prev) => {
              const existing = prev.find((u) => u.id === peerProfile.firebaseUid);
              const mapped = discoveryToUserProfile(peerProfile, existing, myLocalId);
              return existing
                ? prev.map((u) => (u.id === peerProfile.firebaseUid ? mapped : u))
                : [mapped, ...prev];
            });
          });
        }
      }
    });

    const myEmailLower = (fbUser.email || currentUser.email || '').trim().toLowerCase();
    const myPhoneNorm = (currentUser.phone || fbUser.phoneNumber)
      ? normalizePhonePlus27(currentUser.phone || fbUser.phoneNumber || '')
      : '';
    const isSelfCloudProfile = (p: CloudPublicProfile) => {
      if (p.firebaseUid === myFbUid || p.id === myFbUid || p.uid === myFbUid || p.id === myLocalId) {
        return true;
      }
      const pEmail = (p.email || '').trim().toLowerCase();
      if (myEmailLower && pEmail && pEmail === myEmailLower) return true;
      if (myPhoneNorm && p.phone && normalizePhonePlus27(p.phone) === myPhoneNorm) return true;
      return false;
    };

    const mergeCloudProfiles = (cloudProfiles: CloudPublicProfile[]) => {
      cloudProfiles.forEach((p) => {
        if (!isSelfCloudProfile(p)) cloudDirectoryIdsRef.current.add(p.firebaseUid);
      });

      setDirectoryUsers((prev) => {
        const prevMap = new Map(prev.map((u) => [u.id, u]));
        const next = [...prev];
        for (const p of cloudProfiles) {
          if (isSelfCloudProfile(p)) continue;
          if (currentUser.blockedUserIds.includes(p.firebaseUid)) continue;
          const mapped = discoveryToUserProfile(p, prevMap.get(p.firebaseUid), myLocalId);
          const idx = next.findIndex((u) => u.id === p.firebaseUid);
          if (idx >= 0) {
            next[idx] = mapped;
          } else {
            next.unshift(mapped);
          }
        }
        return next;
      });

      if (mySchoolLower) {
        const cloudSameSchool = cloudProfiles.filter(
          (p) =>
            !isSelfCloudProfile(p) &&
            p.schoolLower &&
            p.schoolLower === mySchoolLower &&
            !currentUser.blockedUserIds.includes(p.firebaseUid)
        );
        if (cloudSameSchool.length > 0) {
          setSuggestedFriends((prev) => {
            const seen = new Set(prev.map((u) => u.id));
            const merged = [...prev];
            for (const item of cloudSameSchool) {
              if (!seen.has(item.id)) {
                merged.unshift(item);
              }
            }
            return merged;
          });
        }
      }
    };

    const unsubDir = subscribeCloudPublicDirectory(mergeCloudProfiles);
    const unsubDirectUsers = subscribeAllCloudUsersDirect(mergeCloudProfiles);

    const unsubStatuses = subscribeCloudStatuses((cloudStatuses) => {
      setStatuses((prev) => {
        const byId = new Map(prev.map((s) => [s.id, s]));
        for (const st of cloudStatuses) {
          byId.set(st.id, {
            ...st,
            ownerId: st.ownerId === myFbUid ? myLocalId : st.ownerId,
          });
        }
        return Array.from(byId.values());
      });
    });

    const unsubYoungStars = subscribeCloudYoungStarPages((starsList) => {
      setCloudYoungStars(starsList);
    });

    return () => {
      unsubContacts();
      unsubDir();
      unsubDirectUsers();
      unsubStatuses();
      unsubYoungStars();
    };
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, isAuthenticated, currentUser.id, currentUser.schoolName]);

  // Live Cloud Firestore calling & missed-call listeners for ALL non-anonymous users
  // (including phone-auth / non-emailVerified accounts) so every phone receives calls & ringtones.
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!cloudAuthState.authReady || !fbUser || fbUser.isAnonymous || !isAuthenticated || !currentUser.id) {
      return;
    }

    const unsubCalls = subscribeCloudCallSignals(async (sig) => {
      await deleteCloudCallSignal(sig.id);
      if (sig.signalType === 'offer') {
        if (callSessionRef.current) return;
        setCallSession({
          callId: sig.callId,
          callType: sig.callType,
          targetType: sig.targetType,
          targetId: sig.targetId,
          peerUserId: sig.fromUid,
          peerName: sig.fromName,
          peerAvatarKey: sig.fromAvatarKey,
          direction: 'incoming',
          status: 'ringing',
          remoteOffer: sig.sdp,
          createdAtMs: Date.now(),
        });
      } else if (sig.signalType === 'answer') {
        const active = callSessionRef.current;
        if (!active || active.callId !== sig.callId || !pcRef.current || !sig.sdp) return;
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          for (const cand of pendingIceRef.current) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(cand));
          }
          pendingIceRef.current = [];
          setCallSession((prev) => (prev ? { ...prev, status: 'connected' } : null));
        } catch {
          // ignore SDP mismatch
        }
      } else if (sig.signalType === 'ice' && sig.candidate) {
        const active = callSessionRef.current;
        if (!active || active.callId !== sig.callId) return;
        if (pcRef.current?.remoteDescription) {
          pcRef.current.addIceCandidate(new RTCIceCandidate(sig.candidate)).catch(() => {});
        } else {
          pendingIceRef.current.push(sig.candidate);
        }
      } else if (sig.signalType === 'reject' || sig.signalType === 'hangup') {
        const active = callSessionRef.current;
        if (!active || active.callId !== sig.callId) return;
        stopAllCallTones();
        stopIncomingCallRingtone();
        cleanupCallMedia();
        setCallSession(null);
        showToast(sig.signalType === 'reject' ? 'Call declined.' : 'Call ended.');
      }
    });

    const unsubIncomingCloudCalls = subscribeIncomingCloudCalls((session) => {
      if (blockedUserIdsRef.current.has(session.callerUid)) {
        void updateCloudCallSessionStatus(session.callId, 'declined').catch(() => {});
        return true;
      }
      if (callSessionRef.current) return false;
      const nextSession: CallSessionState = {
        callId: session.callId,
        callType: session.callType,
        targetType: 'private',
        targetId: session.threadId,
        peerUserId: session.callerUid,
        peerName: session.callerName,
        peerAvatarKey: session.callerAvatarKey,
        direction: 'incoming',
        status: 'ringing',
        remoteOffer: session.offer,
        createdAtMs: session.createdAtMs,
      };
      activeCloudCallIdRef.current = session.callId;
      activeCloudCallRoleRef.current = 'callee';
      callSessionRef.current = nextSession;
      setCallSession(nextSession);

      const pendingId = pendingAutoAnswerCallIdRef.current;
      const shouldAutoAnswerNow =
        !autoAnsweredCallIdsRef.current.has(session.callId) &&
        (pendingId === '__any__' || pendingId === session.callId);

      if (shouldAutoAnswerNow) {
        pendingAutoAnswerCallIdRef.current = null;
        autoAnsweredCallIdsRef.current.add(session.callId);
        void handleAcceptCallRef.current?.(session.callType);
      } else {
        void startIncomingCallRingtone();
      }

      subscribedIncomingCallIdsRef.current.add(session.callId);
      const unsubSession = subscribeCloudCallSession(session.callId, (updated) => {
        const active = callSessionRef.current;
        if (!active || active.callId !== updated.callId) return;
        if (
          updated.status === 'ended' ||
          updated.status === 'declined' ||
          updated.status === 'missed'
        ) {
          const wasRingingUnanswered =
            updated.status === 'missed' ||
            (updated.status === 'ended' && active.status === 'ringing');
          stopAllCallTones();
          stopIncomingCallRingtone();
          void closeSchoolStageNotification(active.callId);
          void closeSchoolStageNotification('incoming-call');
          cleanupCallMedia();
          setCallSession(null);
          if (wasRingingUnanswered) {
            recordMissedCallAndNotify({
              id: active.callId,
              peerUserId: active.peerUserId,
              peerName: active.peerName,
              callType: active.callType,
              timestamp: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
              threadId: active.targetType === 'private' ? active.targetId : undefined,
              createdAtMs: Date.now(),
            });
          } else {
            showToast(updated.status === 'declined' ? 'Call declined.' : 'Call ended.');
          }
        }
      });

      const unsubCallerCands = subscribeCloudCallCandidates(
        session.callId,
        'caller',
        (candidate) => {
          const active = callSessionRef.current;
          if (!active || active.callId !== session.callId) return;
          if (pcRef.current?.remoteDescription) {
            pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            pendingIceRef.current.push(candidate);
          }
        }
      );

      cloudCallUnsubsRef.current.push(unsubSession, unsubCallerCands);
      return true;
    });

    const unsubCloudMissedCalls = subscribeCloudMissedCalls((cloudMissedList) => {
      const now = Date.now();
      const existingIds = new Set(missedCallsRef.current.map((m) => m.id));
      for (const session of cloudMissedList) {
        if (clearedMissedCallIdsRef.current.has(session.callId)) continue;
        const tsLabel = new Date(session.createdAtMs || now).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        const isRecent = now - (session.createdAtMs || 0) < 24 * 60 * 60 * 1000;
        recordMissedCallAndNotify(
          {
            id: session.callId,
            peerUserId: session.callerUid,
            peerName: session.callerName,
            callType: session.callType,
            timestamp: tsLabel,
            threadId: session.threadId,
            createdAtMs: session.createdAtMs,
          },
          { silent: existingIds.has(session.callId) || !isRecent }
        );
      }
    });

    return () => {
      unsubCalls();
      unsubIncomingCloudCalls();
      unsubCloudMissedCalls();
    };
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, isAuthenticated, currentUser.id, recordMissedCallAndNotify]);

  // Unified handler to open and optionally auto-answer an incoming call from push/URL/visibility events
  const tryOpenAndAnswerIncomingCall = useCallback(
    async (
      callId?: string | null,
      autoAnswer = true,
      fallbackCallType?: CallType
    ): Promise<void> => {
      const requestedId = (callId || '').trim();
      const active = callSessionRef.current;
      if (active && active.direction === 'incoming' && active.status === 'ringing') {
        if (!requestedId || active.callId === requestedId) {
          if (autoAnswer && !autoAnsweredCallIdsRef.current.has(active.callId)) {
            autoAnsweredCallIdsRef.current.add(active.callId);
            pendingAutoAnswerCallIdRef.current = null;
            await handleAcceptCallRef.current?.(fallbackCallType || active.callType);
          }
          return;
        }
      }
      if (autoAnswer) {
        pendingAutoAnswerCallIdRef.current = requestedId || '__any__';
      }
      const session = requestedId
        ? await fetchCloudCallSessionById(requestedId)
        : await fetchActiveIncomingCloudCall();
      if (!session || session.status !== 'ringing') return;

      const currentAfterFetch = callSessionRef.current;
      if (
        currentAfterFetch &&
        currentAfterFetch.callId === session.callId &&
        currentAfterFetch.status === 'connected'
      ) {
        return;
      }

      const nextSession: CallSessionState = {
        callId: session.callId,
        callType: fallbackCallType || session.callType,
        targetType: 'private',
        targetId: session.threadId,
        peerUserId: session.callerUid,
        peerName: session.callerName,
        peerAvatarKey: session.callerAvatarKey,
        direction: 'incoming',
        status: 'ringing',
        remoteOffer: session.offer,
        createdAtMs: session.createdAtMs,
      };
      activeCloudCallIdRef.current = session.callId;
      activeCloudCallRoleRef.current = 'callee';
      callSessionRef.current = nextSession;
      setCallSession(nextSession);
      setActiveTab('chats');

      if (!subscribedIncomingCallIdsRef.current.has(session.callId)) {
        subscribedIncomingCallIdsRef.current.add(session.callId);
        const unsubSession = subscribeCloudCallSession(session.callId, (updated) => {
          const cur = callSessionRef.current;
          if (!cur || cur.callId !== updated.callId) return;
          if (
            updated.status === 'ended' ||
            updated.status === 'declined' ||
            updated.status === 'missed'
          ) {
            stopAllCallTones();
            stopIncomingCallRingtone();
            void closeSchoolStageNotification(cur.callId);
            void closeSchoolStageNotification('incoming-call');
            cleanupCallMedia();
            setCallSession(null);
            showToast(updated.status === 'declined' ? 'Call declined.' : 'Call ended.');
          }
        });
        const unsubCallerCands = subscribeCloudCallCandidates(
          session.callId,
          'caller',
          (candidate) => {
            const cur = callSessionRef.current;
            if (!cur || cur.callId !== session.callId) return;
            if (pcRef.current?.remoteDescription) {
              pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            } else {
              pendingIceRef.current.push(candidate);
            }
          }
        );
        cloudCallUnsubsRef.current.push(unsubSession, unsubCallerCands);
      }

      if (autoAnswer && !autoAnsweredCallIdsRef.current.has(session.callId)) {
        autoAnsweredCallIdsRef.current.add(session.callId);
        pendingAutoAnswerCallIdRef.current = null;
        await handleAcceptCallRef.current?.(fallbackCallType || session.callType);
      } else {
        void startIncomingCallRingtone();
      }
    },
    []
  );
  tryOpenAndAnswerIncomingCallRef.current = tryOpenAndAnswerIncomingCall;

  // Open & auto-answer incoming call when launched/resumed via ?incomingCallId=...&autoAnswer=1 or ?call=...
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const inspectUrlForCall = () => {
      const params = new URLSearchParams(window.location.search);
      const callIdFromUrl = params.get('incomingCallId') || params.get('call');
      const shouldAnswer =
        params.get('autoAnswer') === '1' || params.get('action') === 'answer';
      const callTypeParam: CallType | undefined =
        params.get('callType') === 'video'
          ? 'video'
          : params.get('callType') === 'audio'
          ? 'audio'
          : undefined;
      if (callIdFromUrl || shouldAnswer) {
        if (shouldAnswer) {
          pendingAutoAnswerCallIdRef.current = callIdFromUrl || '__any__';
        }
        if (isAuthenticated && cloudAuthState.authReady && cloudAuthState.firebaseUser) {
          params.delete('incomingCallId');
          params.delete('autoAnswer');
          params.delete('call');
          params.delete('callType');
          params.delete('action');
          const cleanSearch = params.toString();
          window.history.replaceState(
            {},
            '',
            `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`
          );
          void tryOpenAndAnswerIncomingCall(callIdFromUrl, shouldAnswer, callTypeParam);
        }
        return;
      }
      if (
        isAuthenticated &&
        cloudAuthState.authReady &&
        cloudAuthState.firebaseUser &&
        pendingAutoAnswerCallIdRef.current
      ) {
        const pendingId =
          pendingAutoAnswerCallIdRef.current === '__any__'
            ? null
            : pendingAutoAnswerCallIdRef.current;
        void tryOpenAndAnswerIncomingCall(pendingId, true);
      }
    };

    inspectUrlForCall();
    const onVisOrFocus = () => {
      if (document.visibilityState === 'visible') {
        inspectUrlForCall();
      }
    };
    document.addEventListener('visibilitychange', onVisOrFocus);
    window.addEventListener('focus', onVisOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisOrFocus);
      window.removeEventListener('focus', onVisOrFocus);
    };
  }, [isAuthenticated, cloudAuthState.authReady, cloudAuthState.firebaseUser, tryOpenAndAnswerIncomingCall]);

  // Real-time Official Pages & Followed-Page Post Notifications (works for BOTH Phone Auth and Email-Verified users)
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!cloudAuthState.authReady || !fbUser || !isAuthenticated || !currentUser.id) {
      return;
    }

    const unsubOfficialPages = subscribeCloudOfficialPages((pagesList) => {
      setCloudOfficialPages(pagesList);
    });

    const unsubFollowedPages = subscribeCloudFollowedPages((ids) => {
      cloudFollowedPageIdsRef.current = ids;
      setCloudFollowedPageIds(ids);
    });

    const unsubOfficialPosts = subscribeCloudOfficialPagePosts(
      (postsList) => {
        setCloudOfficialPosts(postsList);
      },
      (newPost) => {
        const isFollowing =
          cloudFollowedPageIdsRef.current.includes(newPost.pageId) ||
          followedSchoolIdsRef.current.includes(newPost.pageId) ||
          followedPartnerIdsRef.current.includes(newPost.pageId);
        if (!isFollowing) return;
        const preview = newPost.title ? `${newPost.title} — ${newPost.text}` : newPost.text;
        const viewingUpdates =
          activeTabRef.current === 'updates' || activeTabRef.current === 'pages';

        if (viewingUpdates) {
          setSeenCloudPagePostIds((prev) => {
            if (prev.includes(newPost.id)) return prev;
            const next = [...prev, newPost.id].slice(-400);
            try {
              window.localStorage.setItem(
                'schoolstage_seen_cloud_page_posts_v1',
                JSON.stringify(next)
              );
            } catch {
              // ignore
            }
            return next;
          });
        }

        setPageNotifications((prev) => {
          if (prev.some((n) => n.postId === newPost.id)) return prev;
          const liveNotif: OfficialPageNotification = {
            id: `cloud-post-${newPost.id}`,
            pageId: newPost.pageId,
            postId: newPost.id,
            organizationCode: newPost.organizationCode || '',
            organizationName: newPost.organizationName,
            organizationType: newPost.organizationType,
            pageType: newPost.pageType,
            departmentName: newPost.departmentName,
            categoryTag: newPost.categoryTag,
            title: newPost.title || newPost.categoryTag || 'Official Update',
            previewText: preview.slice(0, 160),
            mediaType: newPost.mediaType,
            createdAt: newPost.createdAt || 'Just now',
            read: viewingUpdates,
          };
          return [liveNotif, ...prev];
        });

        const notificationTitle = `${newPost.organizationName} posted an update`;
        const targetSchoolUrl = `/school/${encodeURIComponent(newPost.pageId)}`;
        void playMessageAlert({ kind: 'event' });
        showInAppBanner({
          id: `banner-cloud-post-${newPost.id}`,
          kind: 'page',
          title: notificationTitle,
          body: preview.slice(0, 160),
          pageId: newPost.pageId,
          badgeLabel: newPost.categoryTag || 'Official Page Update',
        });
        void dispatchSchoolStageNotification({
          title: notificationTitle,
          body: preview.slice(0, 160),
          kind: 'page',
          pageId: newPost.pageId,
          url: targetSchoolUrl,
          tag: `school-post-${newPost.id}`,
        });
      }
    );

    return () => {
      unsubOfficialPages();
      unsubFollowedPages();
      unsubOfficialPosts();
    };
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, isAuthenticated, currentUser.id, showInAppBanner]);

  // Auto-follow the member's own school official page once per login session
  useEffect(() => {
    const school = (currentUser.schoolName || '').trim().toLowerCase();
    if (!isAuthenticated || !authSessionToken || !school) return;
    const key = `${currentUser.id}:${school}`;
    if (autoFollowedSchoolRef.current === key) return;
    autoFollowedSchoolRef.current = key;
    fetch('/api/pages', {
      headers: { Authorization: `Bearer ${authSessionToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { pages?: OfficialPage[] } | null) => {
        const list = data?.pages || [];
        const match = list.find(
          (pg) =>
            !pg.followedByCurrentUser &&
            (pg.name.trim().toLowerCase() === school ||
              pg.name.trim().toLowerCase().includes(school) ||
              school.includes(pg.name.trim().toLowerCase()))
        );
        if (match) {
          fetch(`/api/pages/${encodeURIComponent(match.id)}/follow`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${authSessionToken}` },
          })
            .then(() => setPagesRefreshTick((n) => n + 1))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [isAuthenticated, authSessionToken, currentUser.id, currentUser.schoolName]);

  // Live messages listener for the currently opened cloud private thread + read receipt sync
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (
      !cloudAuthState.authReady ||
      !fbUser ||
      fbUser.isAnonymous ||
      !openCloudThreadId ||
      !currentUser.id
    ) {
      return;
    }
    const myFbUid = fbUser.uid;
    const myLocalId = currentUser.id;
    return subscribeCloudThreadMessages(openCloudThreadId, (msgs) => {
      const translated = msgs
        .filter((m) => {
          const deletedList = m.deletedForUserIds || [];
          return !deletedList.includes(myFbUid) && !deletedList.includes(myLocalId);
        })
        .map((m) => ({
          ...m,
          senderId: m.senderId === myFbUid ? myLocalId : m.senderId,
        }));
      const isTabVisible =
        typeof document !== 'undefined' && document.visibilityState === 'visible';
      const isActivelyViewing =
        openPrivateChatIdRef.current === openCloudThreadId &&
        activeTabRef.current === 'chats' &&
        isTabVisible;

      const latestIncoming = [...translated]
        .reverse()
        .find((m) => m.senderId !== myLocalId && m.status !== 'read');
      const alreadyBootstrapped = initialCloudThreadSyncDoneRef.current.has(openCloudThreadId);
      initialCloudThreadSyncDoneRef.current.add(openCloudThreadId);

      let shouldNotifyNewIncoming = false;
      if (latestIncoming) {
        const prevNotifiedId = lastNotifiedCloudMsgByThreadRef.current[openCloudThreadId];
        lastNotifiedCloudMsgByThreadRef.current[openCloudThreadId] = latestIncoming.id;
        const msgMs =
          typeof latestIncoming.createdAtMs === 'number' ? latestIncoming.createdAtMs : 0;
        const isNewSinceLoad = alreadyBootstrapped
          ? !msgMs || msgMs >= appLoadedAtMsRef.current - 2000
          : msgMs >= appLoadedAtMsRef.current;
        shouldNotifyNewIncoming = isNewSinceLoad && prevNotifiedId !== latestIncoming.id;
      }

      setPrivateChats((prev) => {
        const exists = prev.some((c) => c.id === openCloudThreadId);
        if (!exists) {
          const peerUid = extractPeerUidFromChatId(openCloudThreadId, myFbUid) || myLocalId;
          const visible = translated;
          const lastMsg = visible[visible.length - 1];
          const created: PrivateChatThread = {
            id: openCloudThreadId,
            participantIds: [myLocalId, peerUid],
            messages: visible,
            unreadCount: isActivelyViewing ? 0 : shouldNotifyNewIncoming ? 1 : 0,
            lastMessageText: lastMsg?.text || '',
            lastMessageAt: lastMsg?.timestamp || '',
            updatedAtMs: lastMsg?.createdAtMs || Date.now(),
          };
          return sortPrivateThreadsNewestFirst([created, ...prev]);
        }
        return prev.map((c) => {
          if (c.id !== openCloudThreadId) return c;
          const clearedAt = Math.max(
            c.clearedAtByUserId?.[myLocalId] || 0,
            c.clearedAtByUserId?.[myFbUid] || 0
          );
          const visible = clearedAt
            ? translated.filter((m) => !m.createdAtMs || m.createdAtMs > clearedAt)
            : translated;
          const serverIds = new Set(visible.map((m) => m.id));
          const pendingLocal = c.messages.filter(
            (m) => (m.status === 'sending' || m.pendingOffline) && !serverIds.has(m.id)
          );
          const mergedMessages = pendingLocal.length > 0 ? [...visible, ...pendingLocal] : visible;
          const nextUnread = isActivelyViewing
            ? 0
            : shouldNotifyNewIncoming
            ? (c.unreadCount || 0) + 1
            : c.unreadCount;
          return { ...c, messages: mergedMessages, unreadCount: nextUnread };
        });
      });
      latestCloudThreadMsgsRef.current = { threadId: openCloudThreadId, msgs };

      if (
        latestIncoming &&
        shouldNotifyNewIncoming &&
        shouldProcessAlertKey(`msg:${latestIncoming.id}`)
      ) {
        const bodyPreview =
          latestIncoming.kind === 'voice'
            ? 'Sent a voice note'
            : latestIncoming.kind === 'image'
            ? 'Sent a photo'
            : latestIncoming.kind === 'video'
            ? 'Sent a video'
            : latestIncoming.kind === 'audio'
            ? `Shared song: ${latestIncoming.fileName || 'Audio track'}`
            : latestIncoming.text || 'New message';
        const senderTitle = latestIncoming.senderName || 'New Message';
        stampForegroundPushDedup(
          `msg-fg:message:${openCloudThreadId}:${senderTitle}:${bodyPreview.slice(0, 60)}`
        );
        void playMessageAlert({ kind: 'message' });
        if (!isActivelyViewing) {
          if (isTabVisible) {
            showInAppBanner({
              id: `banner-cloud-msg-${latestIncoming.id}`,
              kind: 'message',
              title: senderTitle,
              body: bodyPreview.slice(0, 140),
              threadId: openCloudThreadId,
              badgeLabel: 'New Message',
            });
          }
          void dispatchSchoolStageNotification({
            title: latestIncoming.senderName || 'SchoolStage Message',
            body: bodyPreview.slice(0, 160),
            kind: 'message',
            threadId: openCloudThreadId,
            chatId: openCloudThreadId,
            messageId: latestIncoming.id,
            senderUid: latestIncoming.senderId,
            senderName: latestIncoming.senderName || 'SchoolStage Message',
            url: `/?chat=${encodeURIComponent(openCloudThreadId)}`,
            tag: `msg-${openCloudThreadId}`,
          });
        }
      }

      if (isActivelyViewing) {
        setPrivateChats((prev) =>
          prev.map((c) => (c.id === openCloudThreadId && c.unreadCount > 0 ? { ...c, unreadCount: 0 } : c))
        );
        void markCloudMessagesRead(openCloudThreadId, msgs);
        void closeSchoolStageNotification(`msg-${openCloudThreadId}`);
      } else {
        void markCloudMessagesDelivered(openCloudThreadId, msgs);
      }
    });
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, openCloudThreadId, currentUser.id, showInAppBanner]);

  // Real-time listener for newly signed Brand Partnerships on any School Page followed by this user
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    const allFollowedIds = Array.from(
      new Set([
        ...cloudFollowedPageIds,
        ...(currentUser.followedSchoolIds || []),
        ...(currentUser.followedPartnerIds || []),
      ])
    ).filter(Boolean);
    if (
      !cloudAuthState.authReady ||
      !fbUser ||
      !isAuthenticated ||
      allFollowedIds.length === 0
    ) {
      return;
    }

    return subscribeCloudFollowedSchoolPartnerships(allFollowedIds, (partnership) => {
      const viewingUpdates =
        activeTabRef.current === 'updates' || activeTabRef.current === 'pages';
      const title = `${partnership.schoolName || 'Followed School'} posted an update`;
      const summary = `Signed Brand Partnership: ${partnership.companyName} · ${partnership.opportunityType}${
        partnership.targetGrades ? ` (${partnership.targetGrades})` : ''
      }`;
      const targetSchoolUrl = `/school/${encodeURIComponent(partnership.schoolId)}`;

      setPageNotifications((prev) => {
        if (prev.some((n) => n.id === `cloud-partner-${partnership.id}`)) return prev;
        const alertItem: OfficialPageNotification = {
          id: `cloud-partner-${partnership.id}`,
          pageId: partnership.schoolId,
          postId: `partner-${partnership.id}`,
          organizationCode: '',
          organizationName: partnership.schoolName || 'Followed School',
          organizationType: 'School',
          pageType: 'school',
          categoryTag: 'Student Achievement / Company Sponsorship',
          title: `Brand Partnership: ${partnership.companyName}`,
          previewText: summary.slice(0, 160),
          mediaType: 'none',
          createdAt: 'Just now',
          read: viewingUpdates,
        };
        return [alertItem, ...prev];
      });

      void playMessageAlert({ kind: 'event' });
      showInAppBanner({
        id: `banner-cloud-partner-${partnership.id}`,
        kind: 'page',
        title,
        body: summary.slice(0, 160),
        pageId: partnership.schoolId,
        badgeLabel: 'Brand Partnership',
      });
      void dispatchSchoolStageNotification({
        title,
        body: summary.slice(0, 160),
        kind: 'page',
        pageId: partnership.schoolId,
        url: targetSchoolUrl,
        tag: `school-partner-${partnership.id}`,
      });
    });
  }, [
    cloudAuthState.authReady,
    cloudAuthState.firebaseUser,
    isAuthenticated,
    cloudFollowedPageIds,
    currentUser.followedSchoolIds,
    currentUser.followedPartnerIds,
    showInAppBanner,
  ]);

  useEffect(() => {
    if (!isAuthenticated || !currentUser.id || !navigator.mediaDevices?.getUserMedia) return;
    if (mediaReadinessRequestedForRef.current === currentUser.id) return;
    mediaReadinessRequestedForRef.current = currentUser.id;
    let cancelled = false;
    void navigator.mediaDevices
      .getUserMedia({ audio: true, video: true })
      .then((stream) => stream.getTracks().forEach((track) => track.stop()))
      .catch((error: unknown) => {
        if (!cancelled) {
          console.warn('Microphone/camera readiness permission was not granted:', error);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, currentUser.id]);

  // Upgrade delivered -> read and clear thread status-bar notifications when an open chat regains focus
  useEffect(() => {
    const handleFocusOrVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const openId = openPrivateChatIdRef.current;
      if (!openId || activeTabRef.current !== 'chats') return;
      clearAllSchoolStageNotifications();
      void closeSchoolStageNotification(`msg-${openId}`);
      void closeSchoolStageNotification(openId);
      if (isSharedCloudChatId(openId)) {
        const latest = latestCloudThreadMsgsRef.current;
        if (latest && latest.threadId === openId) {
          void markCloudMessagesRead(openId, latest.msgs);
        }
      } else if (authSessionTokenRef.current) {
        fetch(`/api/chats/${encodeURIComponent(openId)}/read`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${authSessionTokenRef.current}` },
        }).catch(() => {});
      }
    };
    handleFocusOrVisible();
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    window.addEventListener('focus', handleFocusOrVisible);
    return () => {
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      window.removeEventListener('focus', handleFocusOrVisible);
    };
  }, []);

  // Mark incoming cloud thread messages delivered in background
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!cloudAuthState.authReady || !fbUser || !isAuthenticated) return;
    for (const chat of privateChats) {
      if (!isSharedCloudChatId(chat.id) || chat.id === openCloudThreadId) continue;
      if (chat.messages.some((m) => m.senderId !== currentUser.id && (!m.status || m.status === 'sent'))) {
        void markCloudMessagesDelivered(chat.id, chat.messages);
      }
    }
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, isAuthenticated, privateChats, openCloudThreadId, currentUser.id]);

  // Immediately upgrade messages to blue-tick Read when returning to the Chats tab with an open thread
  useEffect(() => {
    if (activeTab !== 'chats' || !openCloudThreadId) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    const latest = latestCloudThreadMsgsRef.current;
    if (latest && latest.threadId === openCloudThreadId) {
      void markCloudMessagesRead(openCloudThreadId, latest.msgs);
      void closeSchoolStageNotification(`msg-${openCloudThreadId}`);
    }
  }, [activeTab, openCloudThreadId]);

  // Call audio tones & 30-second unanswered call timeout:
  // - Receiver: loops incoming ringtone ONLY while status === 'ringing', listens to Firestore
  //   call status if not already subscribed, and clears tones/notifications on missed/ended/declined.
  // - Caller: loops outgoing ringback ONLY while status === 'ringing' and runs the single
  //   30-second (30000ms) unanswered call timeout, cleared immediately on Accept/Decline/cleanup.
  useEffect(() => {
    if (callSession?.direction === 'incoming' && callSession.status === 'ringing') {
      const activeCallId = callSession.callId;
      const peerUserId = callSession.peerUserId;
      const peerName = callSession.peerName;
      const callType = callSession.callType;
      const threadId = callSession.targetType === 'private' ? callSession.targetId : undefined;
      const timeoutMs = Math.max(
        0,
        30000 - (Date.now() - (callSession.createdAtMs || Date.now()))
      );

      void startIncomingCallRingtone();
      void dispatchSchoolStageNotification({
        title: `Incoming SchoolStage Call from ${peerName}`,
        body: `${callType === 'video' ? 'Video' : 'Voice'} call · Tap to Answer or Decline`,
        kind: 'call',
        callId: activeCallId,
        callType,
        threadId,
        tag: activeCallId,
        url: `/?incomingCallId=${encodeURIComponent(activeCallId)}&autoAnswer=1&callType=${encodeURIComponent(
          callType
        )}${threadId ? `&chat=${encodeURIComponent(threadId)}` : ''}`,
        requireInteraction: true,
      });

      let fallbackUnsub: (() => void) | null = null;
      const timerId = window.setTimeout(async () => {
        const active = callSessionRef.current;
        if (!active || active.callId !== activeCallId || active.status !== 'ringing') return;
        stopAllCallTones();
        stopIncomingCallRingtone();
        void closeSchoolStageNotification(activeCallId);
        void closeSchoolStageNotification('incoming-call');
        const markedMissed = await updateCloudCallSessionStatus(activeCallId, 'missed');
        if (!markedMissed && activeCloudCallIdRef.current === activeCallId) return;
        if (markedMissed && threadId) {
          await logCallOutcomeInThreadRef.current?.(
            activeCallId,
            threadId,
            callType,
            'missed',
            0
          );
        }
        cleanupCallMedia();
        setCallSession(null);
        recordMissedCallAndNotifyRef.current({
          id: activeCallId,
          peerUserId,
          peerName,
          callType,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          threadId,
          createdAtMs: Date.now(),
        });
      }, timeoutMs);
      if (
        !subscribedIncomingCallIdsRef.current.has(activeCallId) &&
        firebaseUidRef.current &&
        !activeCallId.startsWith('push-call-')
      ) {
        subscribedIncomingCallIdsRef.current.add(activeCallId);
        fallbackUnsub = subscribeCloudCallSession(activeCallId, (updated) => {
          const active = callSessionRef.current;
          if (!active || active.callId !== updated.callId) return;
          if (
            updated.status === 'ended' ||
            updated.status === 'declined' ||
            updated.status === 'missed'
          ) {
            const wasRingingUnanswered =
              updated.status === 'missed' ||
              (updated.status === 'ended' && active.status === 'ringing');
            stopAllCallTones();
            stopIncomingCallRingtone();
            void closeSchoolStageNotification(active.callId);
            void closeSchoolStageNotification('incoming-call');
            cleanupCallMedia();
            setCallSession(null);
            if (wasRingingUnanswered) {
              recordMissedCallAndNotifyRef.current({
                id: active.callId,
                peerUserId: active.peerUserId,
                peerName: active.peerName,
                callType: active.callType,
                timestamp: new Date().toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
                threadId: active.targetType === 'private' ? active.targetId : undefined,
                createdAtMs: Date.now(),
              });
            } else {
              showToast(updated.status === 'declined' ? 'Call declined.' : 'Call ended.');
            }
          }
        });
        cloudCallUnsubsRef.current.push(fallbackUnsub);
      }

      return () => {
        window.clearTimeout(timerId);
        stopAllCallTones();
        stopIncomingCallRingtone();
      };
    }

    if (callSession?.direction === 'outgoing' && callSession.status === 'ringing') {
      const activeCallId = callSession.callId;
      const peerName = callSession.peerName;
      if (readSoundPrefs().soundEnabled) {
        startOutgoingRingback();
      }

      if (outgoingRingTimeoutRef.current) {
        window.clearTimeout(outgoingRingTimeoutRef.current);
      }
      const timeoutMs = Math.max(
        0,
        30000 - (Date.now() - (callSession.createdAtMs || Date.now()))
      );
      const timerId = window.setTimeout(async () => {
        outgoingRingTimeoutRef.current = null;
        const active = callSessionRef.current;
        if (!active || active.callId !== activeCallId || active.status !== 'ringing') return;
        stopAllCallTones();
        const markedMissed = await updateCloudCallSessionStatus(activeCallId, 'missed');
        if (!markedMissed && activeCloudCallIdRef.current === activeCallId) return;
        if (
          active.targetType === 'private' &&
          (markedMissed || activeCloudCallIdRef.current !== activeCallId)
        ) {
          void logCallOutcomeInThreadRef.current?.(
            activeCallId,
            active.targetId,
            active.callType,
            'missed',
            0
          );
        }
        cleanupCallMedia();
        setCallSession(null);
        showToast(`No answer from ${peerName} — missed call recorded.`);
      }, timeoutMs);
      outgoingRingTimeoutRef.current = timerId;

      return () => {
        window.clearTimeout(timerId);
        if (outgoingRingTimeoutRef.current === timerId) {
          outgoingRingTimeoutRef.current = null;
        }
        stopAllCallTones();
      };
    }

    if (outgoingRingTimeoutRef.current) {
      window.clearTimeout(outgoingRingTimeoutRef.current);
      outgoingRingTimeoutRef.current = null;
    }
    stopAllCallTones();
    stopIncomingCallRingtone();
    return undefined;
  }, [
    callSession?.callId,
    callSession?.direction,
    callSession?.status,
    callSession?.callType,
    callSession?.peerName,
    callSession?.peerUserId,
    callSession?.targetId,
    callSession?.targetType,
  ]);

  const appendAudit = (action: string, target: string, actor?: { name: string; role: UserRole | 'System Guard' }) => {
    setAuditLog((prev) => [
      {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        action,
        actorName: actor?.name || currentUser.name,
        actorRole: actor?.role || currentUser.role,
        target,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
      ...prev,
    ]);
  };

  const updateCurrentUser = (updater: (u: UserProfile) => UserProfile) => {
    setDirectoryUsers((prev) =>
      prev.map((u) => (u.id === currentUser.id ? updater(u) : u))
    );
  };

  const handlePublicAuthenticated = (payload: PublicAuthSessionPayload) => {
    setAuthSessionToken(payload.token);
    authSessionTokenRef.current = payload.token;
    setRedirectedFromProtected(false);
    setRestoringSession(false);
    if (payload.user.fingerprintRawId) {
      setRecentFingerprintRawIds((prev) =>
        Array.from(new Set([payload.user.fingerprintRawId!, ...prev]))
      );
    }
    if (payload.stats) {
      setCommunityStats(payload.stats);
    }

    const normalizedPhone = normalizePhonePlus27(payload.user.phone) || payload.user.phone;
    const resolvedId = payload.user.id;
    currentUserIdRef.current = resolvedId;

    const combinedAuthName = `${payload.user.firstName || ''} ${payload.user.surname || ''}`.trim();
    const rawUserName = (payload.user.name || '').trim();
    const fullName =
      (combinedAuthName && !combinedAuthName.includes('@') ? combinedAuthName : '') ||
      (rawUserName && !rawUserName.includes('@') ? rawUserName : '') ||
      rawUserName ||
      'SchoolStage Member';
    const newProfile: UserProfile = {
      id: resolvedId,
      name: fullName,
      fullName,
      displayName: fullName,
      username: payload.user.username,
      firstName: payload.user.firstName,
      surname: payload.user.surname,
      searchName: fullName.toLowerCase(),
      searchFirstName: (payload.user.firstName || '').trim().toLowerCase(),
      searchSurname: (payload.user.surname || '').trim().toLowerCase(),
      accountKind: 'public',
      role: payload.user.role || 'Public / Parent / Elder',
      phone: normalizedPhone,
      normalizedPhone,
      phoneNumber: payload.user.phoneNumber || normalizedPhone,
      phoneVerified: Boolean(payload.user.phoneVerified),
      ...(typeof payload.user.verified === 'boolean' ? { verified: payload.user.verified } : {}),
      email: payload.user.email,
      authEmail: payload.user.authEmail,
      recoveryEmail: payload.user.recoveryEmail,
      schoolName: payload.user.schoolName,
      educationLevel: payload.user.educationLevel,
      graduationYear: payload.user.graduationYear,
      educationHistory: payload.user.educationHistory,
      schoolsAttended:
        payload.user.schoolsAttended && payload.user.schoolsAttended.length > 0
          ? payload.user.schoolsAttended
          : buildSchoolsAttendedList(
              payload.user.educationHistory,
              payload.user.schoolName,
              payload.user.educationLevel,
              payload.user.graduationYear
            ),
      avatarKey: payload.user.photoUrl || payload.user.avatarKey || 'avatar-parent',
      photoUrl: payload.user.photoUrl,
      coverPhotoUrl: payload.user.coverPhotoUrl,
      isUnder18: false,
      isVerifiedAdult: true,
      biometricEnabled: payload.user.biometricEnabled,
      hasHardwareCredential: Boolean(payload.user.hasHardwareCredential),
      fingerprintRawId: payload.user.fingerprintRawId,
      isOnline: true,
      lastSeen: 'Online now',
      hideOnlineStatus: false,
      followedSchoolIds: [],
      followedPartnerIds: [],
      acceptedContactIds: [],
      blockedUserIds: [],
      inviteCode: `SS-${(payload.user.firstName || fullName || 'USER').toUpperCase().slice(0, 5)}`,
      bio: payload.user.bio ?? 'SchoolStage Member · Chats, Calls & 24h Status.',
    };

    setDirectoryUsers((prev) => {
      const existing = prev.find((u) => u.id === resolvedId);
      if (existing) {
        return prev.map((u) =>
          u.id === resolvedId
            ? {
                ...u,
                ...newProfile,
                avatarKey:
                  newProfile.photoUrl ||
                  (newProfile.avatarKey && newProfile.avatarKey !== 'avatar-parent'
                    ? newProfile.avatarKey
                    : existing.avatarKey || newProfile.avatarKey),
                acceptedContactIds: existing.acceptedContactIds,
                blockedUserIds: existing.blockedUserIds,
              }
            : u
        );
      }
      return [newProfile, ...prev];
    });

    const existingDevice = readRememberedDevice();
    const isSameUserDevice = Boolean(existingDevice && existingDevice.userId === resolvedId);
    const keepAppLock = isSameUserDevice ? Boolean(existingDevice?.appLockEnabled) : false;
    const resolvedFingerprintRawId =
      payload.user.fingerprintRawId ||
      (isSameUserDevice ? existingDevice?.fingerprintRawId : undefined);
    const deviceSession: RememberedDeviceSession = {
      userId: resolvedId,
      userName: payload.user.name,
      firstName: payload.user.firstName,
      surname: payload.user.surname,
      username: payload.user.username,
      phone: normalizedPhone,
      accountKind: 'public',
      role: newProfile.role,
      schoolName: payload.user.schoolName,
      educationLevel: payload.user.educationLevel,
      graduationYear: payload.user.graduationYear,
      educationHistory: payload.user.educationHistory,
      avatarKey: newProfile.avatarKey,
      hasFingerprint: Boolean(
        payload.user.hasHardwareCredential ||
          payload.user.biometricEnabled ||
          resolvedFingerprintRawId ||
          (isSameUserDevice && existingDevice?.hasFingerprint)
      ),
      pinEnabled: true,
      appLockEnabled: keepAppLock,
      hasAppLockPassword: isSameUserDevice ? existingDevice?.hasAppLockPassword : false,
      appLockLocalSalt: isSameUserDevice ? existingDevice?.appLockLocalSalt : undefined,
      appLockLocalHash: isSameUserDevice ? existingDevice?.appLockLocalHash : undefined,
      fingerprintRawId: resolvedFingerprintRawId,
    };
    saveRememberedDevice(deviceSession);
    savePersistedAuthToken(payload.token);
    saveProfileSnapshot(newProfile);
    setRememberedDevice(deviceSession);

    const cachedThreads = readCachedPrivateChats(resolvedId);
    if (cachedThreads.length > 0) {
      setPrivateChats(cachedThreads);
    }
    setSavedFriends(readSavedFriends(resolvedId));
    const cachedGroups = readCachedGroups(resolvedId);
    if (cachedGroups.length > 0) {
      setGroups(cachedGroups);
    }
    const enteringFreshSession = !isAuthenticated || currentUserId !== resolvedId;
    setCurrentUserId(resolvedId);
    setIsAuthenticated(true);
    setActiveTab('chats');
    if (enteringFreshSession) {
      setProfileOpen(false);
      setExtrasMenuOpen(false);
      setAboutSchoolStageOpen(false);
      setRequestedChatId(null);
      setRequestedGroupId(null);
      setChatResetSignal((n) => n + 1);
    }
    navigate('/chats', true);
    void loadLiveSocialData(payload.token, resolvedId);
  };

  const handleOrgAuthenticated = (
    payload: OrgAuthSessionPayload,
    targetTab: 'chats' | 'pages' = 'chats'
  ) => {
    setAuthSessionToken(payload.token);
    authSessionTokenRef.current = payload.token;
    setRedirectedFromProtected(false);
    setRestoringSession(false);
    if (payload.user.fingerprintRawId) {
      setRecentFingerprintRawIds((prev) =>
        Array.from(new Set([payload.user.fingerprintRawId!, ...prev]))
      );
    }
    if (payload.stats) {
      setCommunityStats(payload.stats);
    }

    const resolvedId = payload.user.id;
    currentUserIdRef.current = resolvedId;

    const newProfile: UserProfile = {
      id: resolvedId,
      name: payload.user.fullName,
      username: payload.user.username,
      firstName: payload.user.firstName,
      surname: payload.user.surname,
      accountKind: 'org',
      role: payload.user.role,
      phone: '',
      email: payload.user.email,
      verifiedOrgEmail: payload.user.email,
      organizationCode: payload.user.organizationCode,
      organizationName: payload.user.organizationName,
      organizationType: payload.user.organizationType,
      avatarKey:
        payload.user.organizationType === 'School' ? 'avatar-principal' : 'avatar-brand',
      schoolName:
        payload.user.organizationType === 'School' ? payload.user.organizationName : undefined,
      isVerifiedAdult: true,
      biometricEnabled: Boolean(payload.user.biometricEnabled),
      hasHardwareCredential: Boolean(payload.user.hasHardwareCredential),
      fingerprintRawId: payload.user.fingerprintRawId,
      isOnline: true,
      lastSeen: 'Online now',
      hideOnlineStatus: false,
      followedSchoolIds: [],
      followedPartnerIds: [],
      acceptedContactIds: [],
      blockedUserIds: [],
      inviteCode: `SS-${payload.user.organizationCode}`,
      bio: `Verified ${payload.user.organizationType} Member · ${payload.user.organizationName}`,
    };

    setDirectoryUsers((prev) => {
      const existing = prev.find((u) => u.id === resolvedId);
      if (existing) {
        return prev.map((u) =>
          u.id === resolvedId
            ? {
                ...u,
                ...newProfile,
                avatarKey: existing.avatarKey || newProfile.avatarKey,
                acceptedContactIds: existing.acceptedContactIds,
                blockedUserIds: existing.blockedUserIds,
              }
            : u
        );
      }
      return [newProfile, ...prev];
    });

    const existingDevice = readRememberedDevice();
    const isSameUserDevice = Boolean(existingDevice && existingDevice.userId === resolvedId);
    const keepAppLock = isSameUserDevice ? Boolean(existingDevice?.appLockEnabled) : false;
    const resolvedFingerprintRawId =
      payload.user.fingerprintRawId ||
      (isSameUserDevice ? existingDevice?.fingerprintRawId : undefined);
    const deviceSession: RememberedDeviceSession = {
      userId: resolvedId,
      userName: payload.user.fullName,
      firstName: payload.user.firstName,
      surname: payload.user.surname,
      username: payload.user.username,
      accountKind: 'org',
      role: payload.user.role,
      organizationName: payload.user.organizationName,
      organizationCode: payload.user.organizationCode,
      organizationType: payload.user.organizationType,
      avatarKey: newProfile.avatarKey,
      hasFingerprint: Boolean(
        payload.user.hasHardwareCredential ||
          payload.user.biometricEnabled ||
          resolvedFingerprintRawId ||
          (isSameUserDevice && existingDevice?.hasFingerprint)
      ),
      pinEnabled: true,
      appLockEnabled: keepAppLock,
      hasAppLockPassword: isSameUserDevice ? existingDevice?.hasAppLockPassword : false,
      appLockLocalSalt: isSameUserDevice ? existingDevice?.appLockLocalSalt : undefined,
      appLockLocalHash: isSameUserDevice ? existingDevice?.appLockLocalHash : undefined,
      fingerprintRawId: resolvedFingerprintRawId,
    };
    saveRememberedDevice(deviceSession);
    savePersistedAuthToken(payload.token);
    saveProfileSnapshot(newProfile);
    setRememberedDevice(deviceSession);

    const cachedThreads = readCachedPrivateChats(resolvedId);
    if (cachedThreads.length > 0) {
      setPrivateChats(cachedThreads);
    }
    setSavedFriends(readSavedFriends(resolvedId));
    const cachedGroups = readCachedGroups(resolvedId);
    if (cachedGroups.length > 0) {
      setGroups(cachedGroups);
    }
    setCurrentUserId(resolvedId);

    fetch('/api/dashboard/overview', {
      headers: { Authorization: `Bearer ${payload.token}` },
    }).catch(() => {});

    const enteringFreshSession = !isAuthenticated || currentUserId !== resolvedId;
    setIsAuthenticated(true);
    setActiveTab('chats');
    if (enteringFreshSession) {
      setProfileOpen(false);
      setExtrasMenuOpen(false);
      setAboutSchoolStageOpen(false);
      setRequestedChatId(null);
      setRequestedGroupId(null);
      setChatResetSignal((n) => n + 1);
    }
    navigate('/chats', true);
    void loadLiveSocialData(payload.token, resolvedId);
  };

  const handleSignOut = () => {
    stopAllCallTones();
    stopIncomingCallRingtone();
    const token = authSessionTokenRef.current;
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'SchoolStage',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      keepalive: true,
    }).catch(() => {});
    // Only sign out local session state — never delete permanent Firestore or server chat history
    void signOutGoogleCloudSync();
    if (currentUserIdRef.current) {
      clearOfflineChatCachesForUser(currentUserIdRef.current);
    }
    clearRememberedDevice();
    setRememberedDevice(null);
    setRestoringSession(false);
    cleanupCallMedia();
    setCallSession(null);
    openPrivateChatIdRef.current = null;
    setOpenCloudThreadId(null);
    authSessionTokenRef.current = null;
    currentUserIdRef.current = '';
    matchedSyncAttemptedRef.current = false;
    requestedCloudPeerUidsRef.current.clear();
    cloudDirectoryIdsRef.current.clear();
    setAuthSessionToken(null);
    setIsAuthenticated(false);
    setRedirectedFromProtected(false);
    setProfileOpen(false);
    setExtrasMenuOpen(false);
    setAboutSchoolStageOpen(false);
    setRequestedChatId(null);
    setRequestedGroupId(null);
    setActiveTab('chats');
    setChatResetSignal((n) => n + 1);
    setCurrentUserId('');
    setDirectoryUsers([]);
    setSavedFriends([]);
    setSuggestedFriends([]);
    setMatchedPhoneContacts([]);
    setMissedCalls([]);
    setBlockedUsers([]);
    setPrivateChats([]);
    setGroups([]);
    setStatuses([]);
    setContactRequests([]);
    setPageNotifications([]);
    navigate('/login', true);
    showToast('Logged out. Your chat history stays saved safely for your next login.');
  };

  const ensureDeviceSessionRecord = (): RememberedDeviceSession => {
    const existing = readRememberedDevice();
    if (existing && existing.userId === currentUser.id) return existing;
    const created: RememberedDeviceSession = {
      userId: currentUser.id,
      userName: currentUser.name,
      firstName: currentUser.firstName || getRememberedFirstName({ userName: currentUser.name }),
      surname: currentUser.surname,
      username: currentUser.username,
      phone: currentUser.phone,
      accountKind: currentUser.accountKind === 'org' ? 'org' : 'public',
      role: currentUser.role,
      schoolName: currentUser.schoolName,
      educationLevel: currentUser.educationLevel,
      graduationYear: currentUser.graduationYear,
      educationHistory: currentUser.educationHistory,
      organizationName: currentUser.organizationName,
      organizationCode: currentUser.organizationCode,
      organizationType: currentUser.organizationType,
      avatarKey: currentUser.avatarKey,
      hasFingerprint: Boolean(currentUser.hasHardwareCredential || currentUser.fingerprintRawId),
      pinEnabled: true,
      appLockEnabled: false,
      registeredFingerprintId: currentUser.fingerprintRawId,
      fingerprintRawId: currentUser.fingerprintRawId,
    };
    saveRememberedDevice(created);
    return created;
  };

  const handleToggleAppLock = (enabled: boolean) => {
    ensureDeviceSessionRecord();
    const updated = updateRememberedDeviceAppLock(enabled);
    if (updated) {
      setRememberedDevice(updated);
    } else {
      setRememberedDevice((prev) => (prev ? { ...prev, appLockEnabled: enabled } : prev));
    }
    if (authSessionToken) {
      fetch('/api/auth/app-lock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({ enabled }),
      }).catch(() => {});
    }
    showToast(
      enabled
        ? 'App Lock turned ON — unlock with Fingerprint or your saved Password on app open.'
        : 'App Lock turned OFF — SchoolStage will open straight to Chats.'
    );
  };

  const handleSaveAppLockPassword = async (
    lockPassword: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const trimmed = lockPassword.trim();
    if (trimmed.length < 4 || trimmed.length > 64) {
      return {
        ok: false,
        error: 'App Lock password must be between 4 and 64 characters (numbers, letters, or mixed).',
      };
    }

    ensureDeviceSessionRecord();
    const localHashed = await hashAppLockPasswordLocal(trimmed);

    if (authSessionToken) {
      try {
        const res = await fetch('/api/auth/app-lock', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSessionToken}`,
          },
          body: JSON.stringify({ enabled: true, lockPassword: trimmed }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok) {
          return { ok: false, error: data.error || 'Could not save App Lock password.' };
        }
      } catch {
        // Proceed with local salted PBKDF2 verifier if offline
      }
    }

    const updated = updateRememberedDeviceAppLock(true, {
      hasAppLockPassword: true,
      appLockLocalSalt: localHashed?.salt,
      appLockLocalHash: localHashed?.hash,
    });
    if (updated) {
      setRememberedDevice(updated);
    }
    showToast('App Lock password saved securely and App Lock is now ON.');
    return { ok: true };
  };

  const handleResetHardwareFingerprint = async (
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const trimmed = password.trim();
    if (!trimmed) {
      return {
        ok: false,
        error: 'Please enter your saved App Lock or account password to reset your fingerprint.',
      };
    }

    let verified = false;
    if (authSessionToken) {
      try {
        const res = await fetch('/api/auth/webauthn/reset', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSessionToken}`,
          },
          body: JSON.stringify({ password: trimmed }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (res.ok && data.ok) {
          verified = true;
        } else if (res.status === 400 || res.status === 401 || res.status === 429) {
          return {
            ok: false,
            error:
              data.error ||
              'Incorrect password. Enter your saved App Lock or account password to reset your fingerprint.',
          };
        } else if (res.status !== 404) {
          return {
            ok: false,
            error: data.error || 'Could not reset fingerprint right now. Please try again.',
          };
        }
      } catch {
        // Network offline — fall through to local salted PBKDF2 password verification
      }
    }

    if (!verified) {
      const localSalt = rememberedDevice?.appLockLocalSalt;
      const localHash = rememberedDevice?.appLockLocalHash;
      if (localSalt && localHash) {
        const localOk = await verifyAppLockPasswordLocal(trimmed, localSalt, localHash);
        if (!localOk) {
          return {
            ok: false,
            error:
              'Incorrect password. Enter your saved App Lock password to reset your fingerprint.',
          };
        }
        verified = true;
      } else {
        return {
          ok: false,
          error:
            'Unable to verify your password offline. Connect to the internet or set an App Lock password first.',
        };
      }
    }

    updateCurrentUser((u) => {
      const updated = {
        ...u,
        biometricEnabled: false,
        hasHardwareCredential: false,
        fingerprintRawId: undefined,
      };
      saveProfileSnapshot(updated);
      return updated;
    });
    setRecentFingerprintRawIds([]);
    const cleared = clearRememberedDeviceFingerprint();
    if (cleared) {
      setRememberedDevice(cleared);
    } else {
      setRememberedDevice((prev) =>
        prev
          ? {
              ...prev,
              hasFingerprint: false,
              registeredFingerprintId: undefined,
              fingerprintRawId: undefined,
            }
          : prev
      );
    }
    showToast('Previous fingerprint removed. You can now scan 1 replacement finger.');
    return { ok: true };
  };

  const handleOfflineLocalUnlock = (): boolean => {
    const remembered = readRememberedDevice();
    if (!remembered) return false;
    const snapshot = readProfileSnapshot() || buildProfileFromRememberedDevice(remembered);
    const token = readPersistedAuthToken();
    const resolvedId = snapshot.id || remembered.userId;

    const cachedThreads = readCachedPrivateChats(resolvedId);
    if (cachedThreads.length > 0) {
      setPrivateChats(cachedThreads);
    }
    setSavedFriends(readSavedFriends(resolvedId));
    const cachedGroups = readCachedGroups(resolvedId);
    if (cachedGroups.length > 0) {
      setGroups(cachedGroups);
    }

    setDirectoryUsers((prev) =>
      prev.some((u) => u.id === resolvedId)
        ? prev.map((u) => (u.id === resolvedId ? snapshot : u))
        : [snapshot, ...prev]
    );
    if (token) {
      setAuthSessionToken(token);
      authSessionTokenRef.current = token;
      void loadLiveSocialData(token, resolvedId);
    }

    // Silently refresh backend session while keeping App Lock ON so live chats/contacts sync
    void fetch('/api/auth/session/restore', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: remembered.userId,
        name: remembered.userName,
        firstName: remembered.firstName || snapshot.firstName,
        surname: remembered.surname ?? snapshot.surname,
        username: remembered.username,
        phone: remembered.phone || snapshot.phone,
        email: snapshot.email || snapshot.verifiedOrgEmail,
        schoolName: remembered.schoolName || snapshot.schoolName,
        educationLevel: remembered.educationLevel || snapshot.educationLevel,
        graduationYear: remembered.graduationYear || snapshot.graduationYear,
        educationHistory: remembered.educationHistory || snapshot.educationHistory,
        avatarKey: remembered.avatarKey || snapshot.avatarKey,
        accountKind: remembered.accountKind,
        role: remembered.role || snapshot.role,
        organizationCode: remembered.organizationCode || snapshot.organizationCode,
        appLockEnabled: true,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            authenticated?: boolean;
            token?: string;
          } | null
        ) => {
          if (data?.authenticated && data.token) {
            savePersistedAuthToken(data.token);
            setAuthSessionToken(data.token);
            authSessionTokenRef.current = data.token;
            void loadLiveSocialData(data.token, resolvedId);
          }
        }
      )
      .catch(() => {});

    currentUserIdRef.current = resolvedId;
    setCurrentUserId(resolvedId);
    setIsAuthenticated(true);
    setProfileOpen(false);
    setExtrasMenuOpen(false);
    setAboutSchoolStageOpen(false);
    setRequestedChatId(null);
    setRequestedGroupId(null);
    setActiveTab('chats');
    setChatResetSignal((n) => n + 1);
    navigate('/chats', true);
    return true;
  };

  const handleUpdateSchoolName = async (schoolName: string) => {
    const trimmed = schoolName.trim();
    if (!authSessionToken) {
      updateCurrentUser((u) => ({ ...u, schoolName: trimmed || undefined }));
      showToast('School name updated.');
      return;
    }
    const res = await fetch('/api/users/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({ schoolName: trimmed }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      user?: { schoolName?: string };
    };
    if (!res.ok) {
      showToast(data.error || 'Could not save school name.');
      return;
    }
    const finalSchool = data.user?.schoolName || trimmed || undefined;
    updateCurrentUser((u) => {
      const updated = { ...u, schoolName: finalSchool };
      saveProfileSnapshot(updated);
      return updated;
    });
    const existingDevice = readRememberedDevice();
    if (existingDevice) {
      const nextDevice = { ...existingDevice, schoolName: finalSchool };
      saveRememberedDevice(nextDevice);
      setRememberedDevice(nextDevice);
    }
    void refreshSuggestedFriends(authSessionToken);
    showToast(
      trimmed
        ? `School "${trimmed}" saved to your SchoolStage profile!`
        : 'School name cleared from your profile.'
    );
  };

  const handleUpdateEducation = async (education: {
    schoolName: string;
    educationLevel?: UserProfile['educationLevel'];
    graduationYear?: string;
    educationHistory: NonNullable<UserProfile['educationHistory']>;
  }) => {
    const trimmedSchool = education.schoolName.trim();
    const cleanedHistory = education.educationHistory.filter((e) => e.schoolName.trim());
    const derivedSchoolsAttended = buildSchoolsAttendedList(
      cleanedHistory,
      trimmedSchool,
      education.educationLevel,
      education.graduationYear
    );
    if (!authSessionToken) {
      updateCurrentUser((u) => {
        const updated = {
          ...u,
          schoolName: trimmedSchool || undefined,
          educationLevel: education.educationLevel,
          graduationYear: education.graduationYear,
          educationHistory: cleanedHistory,
          schoolsAttended: derivedSchoolsAttended,
        };
        saveProfileSnapshot(updated);
        return updated;
      });
      showToast('Education history updated.');
      return;
    }

    const res = await fetch('/api/users/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({
        schoolName: trimmedSchool,
        educationLevel: education.educationLevel,
        graduationYear: education.graduationYear,
        educationHistory: cleanedHistory,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      user?: {
        schoolName?: string;
        educationLevel?: UserProfile['educationLevel'];
        graduationYear?: string;
        educationHistory?: NonNullable<UserProfile['educationHistory']>;
      };
    };
    if (!res.ok) {
      showToast(data.error || 'Could not save education history.');
      return;
    }

    const nextSchool = data.user?.schoolName || trimmedSchool || undefined;
    const nextLevel = data.user?.educationLevel || education.educationLevel;
    const nextYear = data.user?.graduationYear || education.graduationYear;
    const nextHistory = data.user?.educationHistory || cleanedHistory;
    const nextSchoolsAttended = buildSchoolsAttendedList(
      nextHistory,
      nextSchool,
      nextLevel,
      nextYear
    );

    updateCurrentUser((u) => {
      const updated = {
        ...u,
        schoolName: nextSchool,
        educationLevel: nextLevel,
        graduationYear: nextYear,
        educationHistory: nextHistory,
        schoolsAttended: nextSchoolsAttended,
      };
      saveProfileSnapshot(updated);
      return updated;
    });
    const existingDevice = readRememberedDevice();
    if (existingDevice) {
      const nextDevice: RememberedDeviceSession = {
        ...existingDevice,
        schoolName: nextSchool,
        educationLevel: nextLevel,
        graduationYear: nextYear,
        educationHistory: nextHistory,
      };
      saveRememberedDevice(nextDevice);
      setRememberedDevice(nextDevice);
    }
    void refreshSuggestedFriends(authSessionToken);
    showToast('Schools & graduation years saved! Matching classmates now.');
  };

  const handleUpdateProfileName = async (payload: {
    firstName: string;
    surname: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const firstName = payload.firstName.trim().slice(0, 60);
    const surname = payload.surname.trim().slice(0, 60);
    if (!firstName || !surname) {
      return { ok: false, error: 'Enter both your First Name and Surname.' };
    }
    const fullName = `${firstName} ${surname}`.trim().slice(0, 80);

    if (authSessionToken) {
      try {
        const res = await fetch('/api/users/profile', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSessionToken}`,
          },
          body: JSON.stringify({
            firstName,
            surname,
            name: fullName,
          }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          return { ok: false, error: data.error || 'Could not update your name.' };
        }
      } catch {
        // Continue updating local and Firestore profile when backend is offline
      }
    }

    updateCurrentUser((u) => {
      const updated: UserProfile = {
        ...u,
        name: fullName,
        fullName,
        displayName: fullName,
        firstName,
        surname,
        searchName: fullName.toLowerCase(),
        searchFirstName: firstName.toLowerCase(),
        searchSurname: surname.toLowerCase(),
      };
      saveProfileSnapshot(updated);
      return updated;
    });
    const existingDevice = readRememberedDevice();
    if (existingDevice) {
      const nextDevice: RememberedDeviceSession = {
        ...existingDevice,
        userName: fullName,
        firstName,
        surname,
      };
      saveRememberedDevice(nextDevice);
      setRememberedDevice(nextDevice);
    }
    showToast(`Profile updated for ${fullName}!`);
    return { ok: true };
  };

  const handleUpdatePhoneNumber = async (payload: {
    countryCode: string;
    localDigits: string;
    phone: string;
  }): Promise<{ ok: boolean; normalizedPhone?: string; error?: string }> => {
    const normalizedPhone = normalizePhonePlus27(payload.phone) || payload.phone.trim();
    const currentNormalized = normalizePhonePlus27(currentUser.phone || '');
    if (!normalizedPhone) {
      return {
        ok: false,
        error: 'Enter a valid phone number in +27XXXXXXXXX format (no leading 0).',
      };
    }
    if (currentNormalized && normalizedPhone === currentNormalized) {
      return {
        ok: false,
        error: 'This is already your current registered phone number.',
      };
    }

    const fbUser = cloudAuthState.firebaseUser;
    if (fbUser) {
      const availability = await checkCloudPhoneAvailability(
        normalizedPhone,
        fbUser.uid,
        currentUser.id
      );
      if (availability.checked && !availability.available) {
        return { ok: false, error: DUPLICATE_PHONE_CHANGE_ERROR };
      }
    }

    if (authSessionToken) {
      const res = await fetch('/api/users/profile', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({
          phone: normalizedPhone,
          countryCode: payload.countryCode,
          localDigits: payload.localDigits,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        alreadyRegistered?: boolean;
        token?: string;
        phone?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          error:
            data.error ||
            (res.status === 409 || data.alreadyRegistered
              ? DUPLICATE_PHONE_CHANGE_ERROR
              : 'Could not update phone number. Please try again.'),
        };
      }
      if (data.token) {
        setAuthSessionToken(data.token);
        savePersistedAuthToken(data.token);
      }
    }

    if (fbUser) {
      const cloudUpdate = await updateCloudMemberPhoneNumber(
        normalizedPhone,
        currentUser,
        fbUser
      );
      if (!cloudUpdate.ok) {
        return {
          ok: false,
          error: cloudUpdate.error || DUPLICATE_PHONE_CHANGE_ERROR,
        };
      }
    }

    updateCurrentUser((u) => {
      const updated = { ...u, phone: normalizedPhone };
      saveProfileSnapshot(updated);
      return updated;
    });
    const existingDevice = readRememberedDevice();
    if (existingDevice) {
      const nextDevice: RememberedDeviceSession = {
        ...existingDevice,
        phone: normalizedPhone,
      };
      saveRememberedDevice(nextDevice);
      setRememberedDevice(nextDevice);
    }
    showToast(`Phone number updated to ${normalizedPhone}!`);
    return { ok: true, normalizedPhone };
  };

  const handleClearMissedCallsForPeer = useCallback((peerUserId: string) => {
    if (!peerUserId) return;
    setMissedCalls((prev) => {
      const removed = prev.filter((m) => m.peerUserId === peerUserId);
      if (removed.length > 0) {
        removed.forEach((m) => {
          clearedMissedCallIdsRef.current.add(m.id);
          void closeSchoolStageNotification(m.id);
        });
        try {
          const compact = Array.from(clearedMissedCallIdsRef.current).slice(-200);
          window.localStorage.setItem('schoolstage_cleared_missed_calls_v1', JSON.stringify(compact));
        } catch {
          // ignore storage quota errors
        }
      }
      const next = prev.filter((m) => m.peerUserId !== peerUserId);
      saveMissedCalls(next);
      return next;
    });
    setOfflineCatchUpSummary((prev) => {
      if (!prev) return null;
      const nextMissed = prev.missedCallItems.filter((m) => m.peerUserId !== peerUserId);
      if (
        nextMissed.length === 0 &&
        prev.messageItems.length === 0 &&
        prev.pageItems.length === 0
      ) {
        return null;
      }
      return {
        ...prev,
        missedCallItems: nextMissed,
        totalMissedCalls: nextMissed.length,
        totalVoiceMissed: nextMissed.filter((m) => m.callType === 'audio').length,
        totalVideoMissed: nextMissed.filter((m) => m.callType === 'video').length,
      };
    });
  }, []);

  const handleFollowSchool = (schoolId: string) => {
    const school = schools.find((s) => s.id === schoolId);
    const already = currentUser.followedSchoolIds.includes(schoolId);

    updateCurrentUser((u) => ({
      ...u,
      followedSchoolIds: already
        ? u.followedSchoolIds.filter((id) => id !== schoolId)
        : [...u.followedSchoolIds, schoolId],
    }));

    setSchools((prev) =>
      prev.map((s) =>
        s.id === schoolId
          ? { ...s, followersCount: Math.max(0, s.followersCount + (already ? -1 : 1)) }
          : s
      )
    );

    if (school) {
      showToast(already ? `Unfollowed ${school.name}` : `Now following ${school.name}!`);
    }
  };

  const handleToggleLikeStatus = async (statusId: string) => {
    setStatuses((prev) =>
      prev.map((s) =>
        s.id === statusId
          ? {
              ...s,
              likedByCurrentUser: !s.likedByCurrentUser,
              likes: Math.max(0, s.likes + (s.likedByCurrentUser ? -1 : 1)),
            }
          : s
      )
    );
    if (!authSessionToken) return;
    try {
      const res = await fetch(`/api/statuses/${encodeURIComponent(statusId)}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authSessionToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { status?: StatusUpdate };
        if (data.status) {
          setStatuses((prev) =>
            prev.map((s) => (s.id === statusId ? data.status! : s))
          );
        }
      }
    } catch {
      // ignore network blip
    }
  };

  const publishLiveHeadline = (
    item: Omit<HeadlineNewsItem, 'id' | 'createdAt'>,
    silentToast = false
  ) => {
    const created: HeadlineNewsItem = {
      ...item,
      id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: 'Just now',
    };
    setHeadlineNews((prev) =>
      prev.some((h) => h.id === created.id) ? prev : [created, ...prev]
    );
    const alertPrefix =
      created.category === 'Government Partnership'
        ? 'GOV PARTNER'
        : created.category === 'SABC & Programs'
        ? 'SABC & PROGRAMS'
        : created.category === 'Big Brand & Private'
        ? 'BIG BRAND PARTNER'
        : created.category === 'Declined / Refused'
        ? 'PUBLIC NOTICE · REFUSED'
        : created.category.toUpperCase();
    setAlerts((prev) => [
      {
        id: `alert-${created.id}`,
        kind: 'headline',
        title: `${alertPrefix} · HEADLINE NEWS`,
        body: created.headline,
        timestamp: 'Just now',
        read: false,
        schoolId: created.schoolId,
      },
      ...prev,
    ]);

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'headline:publish',
          eventId: created.id,
          headline: created,
        })
      );
    } else {
      fetch('/api/headlines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(created),
      }).catch(() => {});
    }

    if (!silentToast) {
      showToast(`Headline News posted to everyone: "${created.headline}"`);
    }
  };

  const handleCreateStatus = async (
    newStatus: Omit<StatusUpdate, 'id' | 'createdAt' | 'likes' | 'shares'>
  ) => {
    if (!authSessionToken) {
      showToast('Please sign in first to publish a 24-hour status.');
      return;
    }
    try {
      const res = await fetch('/api/statuses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({
          kind: newStatus.kind,
          text: newStatus.text,
          mediaKey: newStatus.mediaKey,
          bgColor: newStatus.bgColor,
          visibility: newStatus.visibility,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: StatusUpdate;
        error?: string;
      };
      if (!res.ok || !data.status) {
        showToast(data.error || 'Could not publish status.');
        return;
      }
      setStatuses((prev) =>
        prev.some((s) => s.id === data.status!.id) ? prev : [data.status!, ...prev]
      );
      if (cloudConnected) {
        createCloudStatus(newStatus, currentUser).catch(() => {});
      }
      showToast(`24-Hour Status published (${data.status.visibility}).`);
    } catch {
      showToast('Network error while publishing status.');
    }
  };

  const handleShareStatus = async (status: StatusUpdate) => {
    setStatuses((prev) =>
      prev.map((s) => (s.id === status.id ? { ...s, shares: s.shares + 1 } : s))
    );
    showToast(`Shared ${status.ownerName}'s 24h status`);
    if (!authSessionToken) return;
    fetch(`/api/statuses/${encodeURIComponent(status.id)}/share`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authSessionToken}` },
    }).catch(() => {});
  };

  const handleDeleteStatus = async (statusId: string) => {
    if (cloudConnected) {
      deleteCloudStatus(statusId).catch(() => {});
    }
    if (!authSessionToken) {
      setStatuses((prev) => prev.filter((s) => s.id !== statusId));
      return;
    }
    const res = await fetch(`/api/statuses/${encodeURIComponent(statusId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authSessionToken}` },
    });
    if (!res.ok && !cloudConnected) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      showToast(data.error || 'Could not delete status.');
      return;
    }
    setStatuses((prev) => prev.filter((s) => s.id !== statusId));
    showToast('Status deleted.');
  };

  const handleMarkStatusSeen = (statusId: string) => {
    setStatuses((prev) =>
      prev.map((s) => (s.id === statusId ? { ...s, seen: true } : s))
    );
    if (!authSessionToken) return;
    fetch(`/api/statuses/${encodeURIComponent(statusId)}/seen`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authSessionToken}` },
    }).catch(() => {});
  };

  const handleApproveSchool = (schoolId: string) => {
    const school = schools.find((s) => s.id === schoolId);
    setSchools((prev) =>
      prev.map((s) => (s.id === schoolId ? { ...s, isVerified: true } : s))
    );
    fetch('/api/community-stats/school-verified', { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((stats) => {
        if (stats) setCommunityStats(stats as CommunityStats);
      })
      .catch(() => {});
    if (school) {
      appendAudit('SCHOOL VERIFIED (GOLD BADGE)', `${school.name} (${school.emisNumber})`);
    }
    showToast('School page verified!');
  };

  const handleApprovePartner = (partnerId: string) => {
    const partner = verifiedPartners.find((p) => p.id === partnerId);
    setVerifiedPartners((prev) =>
      prev.map((p) =>
        p.id === partnerId
          ? {
              ...p,
              verified: true,
              approvalStatus: 'Approved',
              partnershipStatus: 'Active Partner',
            }
          : p
      )
    );
    if (partner) {
      appendAudit('PARTNER APPROVED', `${partner.name} (${partner.category})`);
      showToast(`Approved Verified Partner: ${partner.name}`);
    }
  };

  const handleRemovePartnerPage = (partnerId: string) => {
    const partner = verifiedPartners.find((p) => p.id === partnerId);
    setVerifiedPartners((prev) => prev.filter((p) => p.id !== partnerId));
    if (partner) {
      appendAudit('FAKE / IMPERSONATED PARTNER REMOVED', `${partner.name}`);
      showToast(`Removed partner page: ${partner.name}`);
    }
  };

  const handleToggleSuspendUser = (userId: string) => {
    const target = directoryUsers.find((u) => u.id === userId);
    if (!target) return;
    const nextSuspended = !target.suspended;
    setDirectoryUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, suspended: nextSuspended } : u))
    );
    appendAudit(
      nextSuspended ? 'ACCOUNT SUSPENDED' : 'ACCOUNT REINSTATED',
      `${target.name} (${target.phone})`
    );
    showToast(
      nextSuspended
        ? `Suspended account: ${target.name}`
        : `Reinstated account: ${target.name}`
    );
  };

  const flushingOutboxRef = useRef(false);
  const flushOfflineOutbox = useCallback(
    async (ownerUserId: string) => {
      if (!ownerUserId || flushingOutboxRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const queued = await readOfflineOutboxMessages(ownerUserId);
      if (queued.length === 0) return;

      flushingOutboxRef.current = true;
      let flushedCount = 0;
      try {
        for (const item of queued) {
          if (typeof navigator !== 'undefined' && !navigator.onLine) break;

          if (item.scope === 'private') {
            if (isSharedCloudChatId(item.targetId)) {
              try {
                const { pendingOffline: _po, ...cleanMsg } = item.message;
                await sendCloudPrivateMessage(
                  item.targetId,
                  cleanMsg,
                  currentUser,
                  item.clientMsgId
                );
                await removeOfflineOutboxMessage(ownerUserId, item.clientMsgId);
                setPrivateChats((prev) =>
                  prev.map((c) =>
                    c.id === item.targetId
                      ? {
                          ...c,
                          messages: c.messages.map((m) =>
                            m.id === item.clientMsgId
                              ? {
                                  ...m,
                                  pendingOffline: false,
                                  status:
                                    m.status === 'read'
                                      ? 'read'
                                      : m.status === 'delivered'
                                      ? 'delivered'
                                      : 'sent',
                                }
                              : m
                          ),
                        }
                      : c
                  )
                );
                const peerFbUid = extractPeerUidFromChatId(
                  item.targetId,
                  firebaseUidRef.current || currentUser.id
                );
                const token = authSessionTokenRef.current;
                if (peerFbUid && token) {
                  const previewBody =
                    cleanMsg.kind === 'location'
                      ? `Location: ${cleanMsg.location?.placeName || 'Shared pin'}`
                      : cleanMsg.kind === 'voice'
                      ? 'Voice message'
                      : cleanMsg.kind === 'audio'
                      ? `Music: ${cleanMsg.fileName || 'Audio track'}`
                      : cleanMsg.kind === 'image'
                      ? 'Photo'
                      : cleanMsg.kind === 'video'
                      ? 'Video'
                      : cleanMsg.text || 'New message on SchoolStage';
                  void dispatchPushAlertViaBackend({
                    authSessionToken: token,
                    recipientUid: peerFbUid,
                    title: currentUser.name || 'SchoolStage Message',
                    body: previewBody,
                    kind: 'message',
                    threadId: item.targetId,
                    tag: `msg-${item.targetId}`,
                    url: `/?chat=${encodeURIComponent(item.targetId)}`,
                  });
                }
                flushedCount += 1;
                continue;
              } catch {
                break;
              }
            }

            const token = authSessionTokenRef.current;
            if (!token) break;
            try {
              const { pendingOffline: _po, ...payloadMsg } = item.message;
              const res = await fetch(`/api/chats/${encodeURIComponent(item.targetId)}/messages`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(payloadMsg),
              });
              if (res.ok) {
                const data = (await res.json().catch(() => ({}))) as { message?: ChatMessage };
                await removeOfflineOutboxMessage(ownerUserId, item.clientMsgId);
                setPrivateChats((prev) =>
                  prev.map((c) =>
                    c.id === item.targetId
                      ? {
                          ...c,
                          messages: c.messages.map((m) =>
                            m.id === item.clientMsgId
                              ? data.message
                                ? { ...data.message, pendingOffline: false }
                                : { ...m, pendingOffline: false }
                              : m
                          ),
                        }
                      : c
                  )
                );
                flushedCount += 1;
              } else if (res.status >= 400 && res.status < 500) {
                // Drop permanently invalid payload so it doesn't loop forever
                await removeOfflineOutboxMessage(ownerUserId, item.clientMsgId);
              } else {
                break;
              }
            } catch {
              break;
            }
          } else {
            const token = authSessionTokenRef.current;
            if (!token) break;
            try {
              const { pendingOffline: _po, ...payloadMsg } = item.message;
              const res = await fetch(`/api/groups/${encodeURIComponent(item.targetId)}/messages`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(payloadMsg),
              });
              if (res.ok) {
                const data = (await res.json().catch(() => ({}))) as { message?: ChatMessage };
                await removeOfflineOutboxMessage(ownerUserId, item.clientMsgId);
                setGroups((prev) =>
                  prev.map((g) =>
                    g.id === item.targetId
                      ? {
                          ...g,
                          messages: g.messages.map((m) =>
                            m.id === item.clientMsgId
                              ? data.message
                                ? { ...data.message, pendingOffline: false }
                                : { ...m, pendingOffline: false }
                              : m
                          ),
                        }
                      : g
                  )
                );
                flushedCount += 1;
              } else if (res.status >= 400 && res.status < 500) {
                await removeOfflineOutboxMessage(ownerUserId, item.clientMsgId);
              } else {
                break;
              }
            } catch {
              break;
            }
          }
        }
        if (flushedCount > 0) {
          showToast(
            `Sent ${flushedCount} offline queued ${flushedCount === 1 ? 'message' : 'messages'}!`
          );
        }
      } finally {
        flushingOutboxRef.current = false;
      }
    },
    [currentUser]
  );

  const flushOfflineOutboxRef = useRef(flushOfflineOutbox);
  flushOfflineOutboxRef.current = flushOfflineOutbox;

  // Keep offline chat history cache updated & merge any pending outbox messages on startup
  useEffect(() => {
    if (!isAuthenticated || !currentUserId) return;
    saveCachedPrivateChats(currentUserId, privateChats);
  }, [isAuthenticated, currentUserId, privateChats]);

  useEffect(() => {
    if (!isAuthenticated || !currentUserId) return;
    saveCachedGroups(currentUserId, groups);
  }, [isAuthenticated, currentUserId, groups]);

  useEffect(() => {
    if (!isAuthenticated || !currentUserId) return;
    let cancelled = false;
    void readOfflineOutboxMessages(currentUserId).then((queued) => {
      if (cancelled || queued.length === 0) return;
      const privQueued = queued.filter((q) => q.scope === 'private');
      const grpQueued = queued.filter((q) => q.scope === 'group');
      if (privQueued.length > 0) {
        setPrivateChats((prev) =>
          prev.map((c) => {
            const mine = privQueued.filter((q) => q.targetId === c.id);
            if (mine.length === 0) return c;
            const seen = new Set(c.messages.map((m) => m.id));
            const extra = mine.map((q) => q.message).filter((m) => !seen.has(m.id));
            return extra.length > 0 ? { ...c, messages: [...c.messages, ...extra] } : c;
          })
        );
      }
      if (grpQueued.length > 0) {
        setGroups((prev) =>
          prev.map((g) => {
            const mine = grpQueued.filter((q) => q.targetId === g.id);
            if (mine.length === 0) return g;
            const seen = new Set(g.messages.map((m) => m.id));
            const extra = mine.map((q) => q.message).filter((m) => !seen.has(m.id));
            return extra.length > 0 ? { ...g, messages: [...g.messages, ...extra] } : g;
          })
        );
      }
      if (isOnline && (authSessionTokenRef.current || cloudConnected)) {
        void flushOfflineOutboxRef.current(currentUserId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, currentUserId, isOnline, authSessionToken, cloudConnected]);

  const handleSendPrivateMessage = async (
    chatId: string,
    msg: Omit<ChatMessage, 'id' | 'timestamp'>
  ) => {
    const nowMs = Date.now();
    const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    const clientMsgId = `msg-${nowMs}-${Math.random().toString(36).slice(2, 6)}`;
    const nowTimeLabel = new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const optimisticMsg: ChatMessage = {
      ...msg,
      id: clientMsgId,
      status: 'sending',
      pendingOffline: offlineNow,
      createdAtMs: nowMs,
      readBy: [currentUser.id],
      timestamp: nowTimeLabel,
    };
    const previewText =
      msg.kind === 'location'
        ? `Location: ${msg.location?.placeName || 'Shared pin'}`
        : msg.kind === 'voice'
        ? 'Voice message'
        : msg.kind === 'audio'
        ? `Music: ${msg.fileName || 'Audio track'}`
        : msg.kind === 'image'
        ? 'Photo'
        : msg.kind === 'video'
        ? 'Video'
        : msg.text || '';

    const myCloudUid = cloudAuthState.firebaseUser?.uid || firebaseUidRef.current || currentUser.id;
    const targetThread = privateChats.find((c) => c.id === chatId);
    const peerIdForSave =
      targetThread?.participantIds.find(
        (id) => id !== currentUser.id && id !== firebaseUidRef.current && id !== myCloudUid
      ) ||
      (isSharedCloudChatId(chatId) ? extractPeerUidFromChatId(chatId, myCloudUid) : '') ||
      (chatId.startsWith('chat-') ? chatId.slice(5) : '');
    const peerDirForSave = peerIdForSave
      ? directoryUsersRef.current.find((u) => u.id === peerIdForSave)
      : undefined;
    const peerSavedForSave = peerIdForSave
      ? readSavedFriends(currentUser.id).find(
          (sf) => sf.id === peerIdForSave || sf.friendId === peerIdForSave
        )
      : undefined;

    if (
      peerIdForSave &&
      (peerIdForSave === currentUser.id ||
        (firebaseUidRef.current && peerIdForSave === firebaseUidRef.current) ||
        peerIdForSave === myCloudUid)
    ) {
      showToast('You cannot send messages to your own account.');
      return;
    }

    if (peerIdForSave) {
      if (currentUser.blockedUserIds.includes(peerIdForSave)) {
        showToast('You have blocked this member. Unblock them first to send messages.');
        return;
      }
      if (cloudAuthState.firebaseUser && !cloudAuthState.firebaseUser.isAnonymous) {
        const blockState = await checkCloudBlockRelationship(peerIdForSave);
        if (blockState.eitherBlocked) {
          showToast(
            blockState.iBlockedThem
              ? 'You have blocked this member. Unblock them first to send messages.'
              : 'You cannot send messages to this member right now.'
          );
          return;
        }
      }
    }

    setPrivateChats((prev) => {
      const target = prev.find((c) => c.id === chatId);
      const updated: PrivateChatThread = target
        ? {
            ...target,
            unreadCount: 0,
            lastMessageText: previewText,
            lastMessageAt: nowTimeLabel,
            updatedAtMs: nowMs,
            messages: [...target.messages, optimisticMsg],
          }
        : {
            id: chatId,
            participantIds: [currentUser.id, peerIdForSave || currentUser.id],
            unreadCount: 0,
            lastMessageText: previewText,
            lastMessageAt: nowTimeLabel,
            updatedAtMs: nowMs,
            messages: [optimisticMsg],
          };
      return sortPrivateThreadsNewestFirst([updated, ...prev.filter((c) => c.id !== chatId)]);
    });

    if (peerIdForSave) {
      updateExistingSavedFriendMeta({
        id: peerIdForSave,
        friendId: peerIdForSave,
        name:
          peerDirForSave?.fullName ||
          peerDirForSave?.name ||
          peerSavedForSave?.name ||
          'SchoolStage Friend',
        school: peerDirForSave?.schoolName || peerSavedForSave?.school || '',
        avatar: peerDirForSave?.avatarKey || peerSavedForSave?.avatar || 'avatar-parent',
        lastMessage: previewText,
        lastTimestamp: nowMs,
      });
    }

    if (offlineNow) {
      await enqueueOfflineOutboxMessage({
        clientMsgId,
        ownerUserId: currentUser.id,
        scope: 'private',
        targetId: chatId,
        message: optimisticMsg,
        queuedAtMs: nowMs,
      });
      showToast('You are offline — message queued and will send automatically when connected.');
      return;
    }

    let effectiveCloudChatId = isSharedCloudChatId(chatId)
      ? chatId
      : peerIdForSave && myCloudUid && peerIdForSave !== myCloudUid
      ? buildSharedChatId(myCloudUid, peerIdForSave)
      : '';

    // Auto-repair legacy `user-...` / `usr-...` / non-Firebase-UID peer IDs before sending to Firestore
    if (
      myCloudUid &&
      (isLegacyFriendOrThreadId(effectiveCloudChatId) ||
        isLegacyFriendOrThreadId(peerIdForSave) ||
        (peerIdForSave && !isRealFirebaseUid(peerIdForSave)))
    ) {
      try {
        const resolved = await resolveActiveFriendAccount({
          uid: peerIdForSave,
          email: peerDirForSave?.email,
          phone: peerDirForSave?.phone,
          displayName: peerDirForSave?.fullName || peerDirForSave?.name || peerSavedForSave?.name,
        });
        if (resolved.matched && resolved.uid && isRealFirebaseUid(resolved.uid) && resolved.uid !== myCloudUid) {
          const repairedId = await repairCloudChatLink({
            oldPeerId: peerIdForSave,
            activePeerUid: resolved.uid,
            activeProfile: resolved.profile,
            localProfile: {
              id: currentUser.id,
              name: currentUser.name,
              fullName: currentUser.fullName,
              displayName: currentUser.displayName,
              firstName: currentUser.firstName,
              surname: currentUser.surname,
              email: currentUser.email,
              schoolName: currentUser.schoolName,
              phone: currentUser.phone,
            },
          }).catch(() => null);
          effectiveCloudChatId = repairedId || buildSharedChatId(myCloudUid, resolved.uid);
        }
      } catch {
        // Proceed with existing ID and surface any Firestore error below
      }
    }

    const tryCloudSend = async (targetCloudChatId: string): Promise<boolean> => {
      const sentId = await sendCloudPrivateMessage(
        targetCloudChatId,
        msg,
        currentUser,
        clientMsgId
      );
      if (!sentId) return false;
      setPrivateChats((prev) =>
        prev.map((c) =>
          c.id === chatId || c.id === targetCloudChatId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === clientMsgId && m.status === 'sending'
                    ? { ...m, status: 'sent', pendingOffline: false }
                    : m
                ),
              }
            : c
        )
      );
      const peerFbUid = extractPeerUidFromChatId(targetCloudChatId, myCloudUid);
      if (peerFbUid && authSessionToken) {
        void dispatchPushAlertViaBackend({
          authSessionToken,
          recipientUid: peerFbUid,
          title: currentUser.name || 'SchoolStage Message',
          body: previewText || 'New message on SchoolStage',
          kind: 'message',
          threadId: targetCloudChatId,
          tag: `msg-${targetCloudChatId}`,
          url: `/?chat=${encodeURIComponent(targetCloudChatId)}`,
        });
      }
      return true;
    };

    const queueFailedCloudSend = async (toastMsg: string, removeFromStuckTick = false) => {
      const queuedMsg: ChatMessage = { ...optimisticMsg, status: 'sending', pendingOffline: true };
      setPrivateChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                messages: removeFromStuckTick
                  ? c.messages.filter((m) => m.id !== clientMsgId)
                  : c.messages.map((m) => (m.id === clientMsgId ? queuedMsg : m)),
              }
            : c
        )
      );
      if (!removeFromStuckTick) {
        await enqueueOfflineOutboxMessage({
          clientMsgId,
          ownerUserId: currentUser.id,
          scope: 'private',
          targetId: effectiveCloudChatId || chatId,
          message: queuedMsg,
          queuedAtMs: nowMs,
        });
      }
      showToast(toastMsg);
    };

    if (
      isSharedCloudChatId(chatId) ||
      (effectiveCloudChatId && Boolean(cloudAuthState.firebaseUser))
    ) {
      try {
        const sent = await tryCloudSend(effectiveCloudChatId || chatId);
        if (!sent) {
          await queueFailedCloudSend(
            'Message could not be sent to Firestore. Check your connection and try again.',
            true
          );
        }
      } catch (err) {
        const detail = formatFirestoreUserError(err);
        const isPermissionOrAuthError =
          detail.toLowerCase().includes('permission') ||
          detail.toLowerCase().includes('sign in') ||
          detail.toLowerCase().includes('quota');
        await queueFailedCloudSend(
          `Message failed to send: ${detail}`,
          isPermissionOrAuthError
        );
      }
      return;
    }

    if (!authSessionToken) {
      const queuedMsg: ChatMessage = { ...optimisticMsg, pendingOffline: true };
      setPrivateChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? { ...c, messages: c.messages.map((m) => (m.id === clientMsgId ? queuedMsg : m)) }
            : c
        )
      );
      await enqueueOfflineOutboxMessage({
        clientMsgId,
        ownerUserId: currentUser.id,
        scope: 'private',
        targetId: chatId,
        message: queuedMsg,
        queuedAtMs: nowMs,
      });
      return;
    }

    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({
          ...optimisticMsg,
          ...(peerIdForSave ? { peerId: peerIdForSave } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: ChatMessage;
      };
      if (!res.ok) {
        if (res.status >= 500) {
          const queuedMsg: ChatMessage = { ...optimisticMsg, pendingOffline: true };
          setPrivateChats((prev) =>
            prev.map((c) =>
              c.id === chatId
                ? { ...c, messages: c.messages.map((m) => (m.id === clientMsgId ? queuedMsg : m)) }
                : c
            )
          );
          await enqueueOfflineOutboxMessage({
            clientMsgId,
            ownerUserId: currentUser.id,
            scope: 'private',
            targetId: chatId,
            message: queuedMsg,
            queuedAtMs: nowMs,
          });
          showToast('Server busy — message queued and will retry automatically.');
          return;
        }
        if (
          res.status === 404 ||
          (data.error || '').toLowerCase().includes('chat thread not found')
        ) {
          if (effectiveCloudChatId) {
            try {
              const sent = await tryCloudSend(effectiveCloudChatId);
              if (sent) return;
            } catch {
              // Fall through to queue offline rather than dropping the message
            }
          }
          await queueFailedCloudSend('Message queued and will retry automatically.');
          return;
        }
        setPrivateChats((prev) =>
          prev.map((c) =>
            c.id === chatId
              ? { ...c, messages: c.messages.filter((m) => m.id !== clientMsgId) }
              : c
          )
        );
        showToast(data.error || 'Message could not be delivered.');
        return;
      }
      if (data.message) {
        setPrivateChats((prev) =>
          prev.map((c) =>
            c.id === chatId
              ? {
                  ...c,
                  messages: c.messages.map((m) => (m.id === clientMsgId ? data.message! : m)),
                }
              : c
          )
        );
      }
    } catch {
      const queuedMsg: ChatMessage = { ...optimisticMsg, pendingOffline: true };
      setPrivateChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? { ...c, messages: c.messages.map((m) => (m.id === clientMsgId ? queuedMsg : m)) }
            : c
        )
      );
      await enqueueOfflineOutboxMessage({
        clientMsgId,
        ownerUserId: currentUser.id,
        scope: 'private',
        targetId: chatId,
        message: queuedMsg,
        queuedAtMs: nowMs,
      });
      showToast('Connection lost — message queued offline and will send automatically.');
    }
  };

  const handleBroadcastTypingStatus = useCallback(
    (chatId: string, status: TypingActivityStatus) => {
      if (!chatId) return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'chat:typing', threadId: chatId, status }));
        } catch {
          // ignore transient socket error
        }
      }
      if (cloudConnected && isSharedCloudChatId(chatId)) {
        void updateCloudTypingStatus(chatId, status);
      }
    },
    [cloudConnected]
  );

  const handleDeletePrivateMessage = async (
    chatId: string,
    messageId: string,
    mode: 'me' | 'everyone'
  ) => {
    const deletedAt = new Date().toISOString();
    setPrivateChats((prev) =>
      prev.map((c) => {
        if (c.id !== chatId) return c;
        if (mode === 'me') {
          return {
            ...c,
            messages: c.messages.filter((m) => m.id !== messageId),
          };
        }
        return {
          ...c,
          messages: c.messages.map((m) =>
            m.id !== messageId
              ? m
              : {
                  ...m,
                  kind: 'text',
                  text: 'This message was deleted',
                  mediaUrl: undefined,
                  mediaCaption: undefined,
                  fileName: undefined,
                  location: undefined,
                  voiceNote: undefined,
                  deletedForEveryone: true,
                  deletedAt,
                }
          ),
        };
      })
    );

    if (cloudConnected && isSharedCloudChatId(chatId)) {
      try {
        if (mode === 'me') {
          await deleteCloudMessageForMe(chatId, messageId);
        } else {
          await deleteCloudMessageForEveryone(chatId, messageId);
        }
      } catch {
        showToast('Could not sync message deletion to cloud.');
      }
      return;
    }

    if (!authSessionToken) return;
    try {
      const res = await fetch(
        `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/delete`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSessionToken}`,
          },
          body: JSON.stringify({ mode }),
        }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(data.error || 'Could not delete message.');
      }
    } catch {
      showToast('Network error deleting message.');
    }
  };

  const handleClearPrivateChat = async (chatId: string) => {
    const clearedNow = Date.now();
    setPrivateChats((prev) =>
      prev.map((c) =>
        c.id !== chatId
          ? c
          : {
              ...c,
              messages: [],
              unreadCount: 0,
              clearedAtByUserId: {
                ...(c.clearedAtByUserId || {}),
                [currentUser.id]: clearedNow,
              },
            }
      )
    );

    if (cloudConnected && isSharedCloudChatId(chatId)) {
      try {
        await clearCloudPrivateThreadForMe(chatId);
      } catch {
        showToast('Could not clear cloud chat history.');
      }
      return;
    }

    if (!authSessionToken) return;
    try {
      await fetch(`/api/chats/${encodeURIComponent(chatId)}/clear`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authSessionToken}` },
      });
    } catch {
      showToast('Network error clearing chat.');
    }
  };

  const handleOpenChatThread = useCallback((chatId: string | null) => {
    const myFbUid = firebaseUidRef.current || '';
    const canonicalChatId =
      chatId && isSharedCloudChatId(chatId) && myFbUid
        ? normalizeToCanonicalChatId(chatId, myFbUid) || chatId
        : chatId;
    openPrivateChatIdRef.current = canonicalChatId;
    setOpenCloudThreadId(
      canonicalChatId && isSharedCloudChatId(canonicalChatId) ? canonicalChatId : null
    );
    if (!canonicalChatId) return;
    clearAllSchoolStageNotifications();
    void closeSchoolStageNotification(`msg-${canonicalChatId}`);
    void closeSchoolStageNotification(canonicalChatId);
    setPrivateChats((prev) => {
      const target = prev.find((c) => c.id === canonicalChatId || c.id === chatId);
      if (!target || target.unreadCount === 0) return prev;
      return prev.map((c) =>
        c.id === canonicalChatId || c.id === chatId ? { ...c, unreadCount: 0 } : c
      );
    });
    if (
      isSharedCloudChatId(canonicalChatId) &&
      (typeof document === 'undefined' || document.visibilityState === 'visible')
    ) {
      const latest = latestCloudThreadMsgsRef.current;
      if (latest && latest.threadId === canonicalChatId) {
        void markCloudMessagesRead(canonicalChatId, latest.msgs);
      }
    }
    const token = authSessionTokenRef.current;
    if (
      token &&
      !isSharedCloudChatId(canonicalChatId) &&
      (typeof document === 'undefined' || document.visibilityState === 'visible')
    ) {
      fetch(`/api/chats/${encodeURIComponent(canonicalChatId)}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  }, []);

  const handleOpenGroupThread = useCallback((groupId: string | null) => {
    openGroupChatIdRef.current = groupId;
    if (!groupId) return;
    clearAllSchoolStageNotifications();
  }, []);

  useEffect(() => {
    if (!isAuthenticated || activeTab !== 'chats') {
      openPrivateChatIdRef.current = null;
      openGroupChatIdRef.current = null;
    }
  }, [isAuthenticated, activeTab]);

  const handleSendGroupMessage = async (
    groupId: string,
    msg: Omit<ChatMessage, 'id' | 'timestamp'>
  ) => {
    const nowMs = Date.now();
    const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    const clientMsgId = `gmsg-${nowMs}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticMsg: ChatMessage = {
      ...msg,
      id: clientMsgId,
      status: 'sending',
      pendingOffline: offlineNow,
      createdAtMs: nowMs,
      timestamp: new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, messages: [...g.messages, optimisticMsg] } : g))
    );

    if (offlineNow || !authSessionToken) {
      await enqueueOfflineOutboxMessage({
        clientMsgId,
        ownerUserId: currentUser.id,
        scope: 'group',
        targetId: groupId,
        message: optimisticMsg,
        queuedAtMs: nowMs,
      });
      if (offlineNow) {
        showToast('You are offline — group message queued and will send automatically.');
      }
      return;
    }

    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(groupId)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify(optimisticMsg),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: ChatMessage;
      };
      if (!res.ok) {
        if (res.status >= 500) {
          const queuedMsg: ChatMessage = { ...optimisticMsg, pendingOffline: true };
          setGroups((prev) =>
            prev.map((g) =>
              g.id === groupId
                ? { ...g, messages: g.messages.map((m) => (m.id === clientMsgId ? queuedMsg : m)) }
                : g
            )
          );
          await enqueueOfflineOutboxMessage({
            clientMsgId,
            ownerUserId: currentUser.id,
            scope: 'group',
            targetId: groupId,
            message: queuedMsg,
            queuedAtMs: nowMs,
          });
          showToast('Server busy — group message queued to retry automatically.');
          return;
        }
        setGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? { ...g, messages: g.messages.filter((m) => m.id !== clientMsgId) }
              : g
          )
        );
        showToast(data.error || 'Group message could not be sent.');
        return;
      }
      if (data.message) {
        setGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  messages: g.messages.map((m) => (m.id === clientMsgId ? data.message! : m)),
                }
              : g
          )
        );
      }
    } catch {
      const queuedMsg: ChatMessage = { ...optimisticMsg, pendingOffline: true };
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? { ...g, messages: g.messages.map((m) => (m.id === clientMsgId ? queuedMsg : m)) }
            : g
        )
      );
      await enqueueOfflineOutboxMessage({
        clientMsgId,
        ownerUserId: currentUser.id,
        scope: 'group',
        targetId: groupId,
        message: queuedMsg,
        queuedAtMs: nowMs,
      });
      showToast('Connection lost — group message queued offline and will send automatically.');
    }
  };

  const handleForwardMessages = async (
    messagesToForward: ChatMessage[],
    targets: ForwardChatTarget[]
  ) => {
    if (!messagesToForward.length || !targets.length) return;
    let deliveredTargets = 0;

    for (const target of targets) {
      if (target.type === 'group' && target.groupId) {
        for (const orig of messagesToForward) {
          if (orig.deletedForEveryone) continue;
          const forwardedPayload: Omit<ChatMessage, 'id' | 'timestamp'> = {
            senderId: currentUser.id,
            senderName: currentUser.name,
            senderAvatarKey: currentUser.avatarKey,
            kind: orig.kind,
            isForwarded: true,
            forwardedFrom: orig.senderName,
            ...(orig.text ? { text: orig.text } : {}),
            ...(orig.location ? { location: orig.location } : {}),
            ...(orig.voiceNote ? { voiceNote: orig.voiceNote } : {}),
            ...(orig.mediaUrl ? { mediaUrl: orig.mediaUrl } : {}),
            ...(orig.mediaCaption ? { mediaCaption: orig.mediaCaption } : {}),
            ...(orig.fileName ? { fileName: orig.fileName } : {}),
          };
          await handleSendGroupMessage(target.groupId, forwardedPayload);
        }
        deliveredTargets += 1;
        continue;
      }

      if (target.type === 'private' && target.userId) {
        if (currentUser.blockedUserIds.includes(target.userId)) continue;
        let resolvedChatId = target.chatId || '';
        if (!resolvedChatId) {
          const existingThread = privateChats.find(
            (c) =>
              c.participantIds.includes(currentUser.id) &&
              c.participantIds.includes(target.userId!)
          );
          if (existingThread) {
            resolvedChatId = existingThread.id;
          }
        }

        if (!resolvedChatId && cloudConnected && cloudDirectoryIdsRef.current.has(target.userId)) {
          const peerDir = directoryUsersRef.current.find((u) => u.id === target.userId);
          const cloudThreadId = await ensureCloudPrivateThread(target.userId, {
            email: peerDir?.email,
            phone: peerDir?.phone,
          });
          if (cloudThreadId) {
            resolvedChatId = cloudThreadId;
            const resolvedPeerId =
              extractPeerUidFromChatId(cloudThreadId, firebaseUidRef.current || currentUser.id) ||
              target.userId;
            const cloudThread: PrivateChatThread = {
              id: cloudThreadId,
              participantIds: [currentUser.id, resolvedPeerId],
              messages: [],
              unreadCount: 0,
              updatedAtMs: Date.now(),
            };
            updateCurrentUser((u) => ({
              ...u,
              acceptedContactIds: Array.from(new Set([...u.acceptedContactIds, target.userId!])),
            }));
            syncCloudContactEdge(target.userId, 'accepted').catch(() => {});
            setPrivateChats((prev) =>
              prev.some((c) => c.id === cloudThreadId)
                ? prev
                : sortPrivateThreadsNewestFirst([cloudThread, ...prev])
            );
          }
        }

        if (!resolvedChatId && authSessionToken) {
          try {
            const res = await fetch('/api/chats/thread', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authSessionToken}`,
              },
              body: JSON.stringify({ peerUserId: target.userId }),
            });
            if (res.ok) {
              const data = (await res.json().catch(() => ({}))) as {
                thread?: PrivateChatThread;
              };
              if (data.thread?.id) {
                resolvedChatId = data.thread.id;
                setPrivateChats((prev) =>
                  prev.some((c) => c.id === data.thread!.id)
                    ? prev
                    : sortPrivateThreadsNewestFirst([data.thread!, ...prev])
                );
              }
            }
          } catch {
            // ignore network error; fallback handled below
          }
        }

        if (!resolvedChatId) continue;

        for (const orig of messagesToForward) {
          if (orig.deletedForEveryone) continue;
          const forwardedPayload: Omit<ChatMessage, 'id' | 'timestamp'> = {
            senderId: currentUser.id,
            senderName: currentUser.name,
            senderAvatarKey: currentUser.avatarKey,
            kind: orig.kind,
            isForwarded: true,
            forwardedFrom: orig.senderName,
            ...(orig.text ? { text: orig.text } : {}),
            ...(orig.location ? { location: orig.location } : {}),
            ...(orig.voiceNote ? { voiceNote: orig.voiceNote } : {}),
            ...(orig.mediaUrl ? { mediaUrl: orig.mediaUrl } : {}),
            ...(orig.mediaCaption ? { mediaCaption: orig.mediaCaption } : {}),
            ...(orig.fileName ? { fileName: orig.fileName } : {}),
          };
          await handleSendPrivateMessage(resolvedChatId, forwardedPayload);
        }
        deliveredTargets += 1;
      }
    }

    if (deliveredTargets > 0) {
      const msgWord = messagesToForward.length === 1 ? 'message' : 'messages';
      const chatWord = deliveredTargets === 1 ? 'chat' : 'chats';
      showToast(`Forwarded ${messagesToForward.length} ${msgWord} to ${deliveredTargets} ${chatWord}.`);
    } else {
      showToast('Could not forward to the selected contacts. Please check your connection.');
    }
  };

  const handleCreateGroup = async (
    name: string,
    description: string,
    memberIds: string[],
    photoUrl?: string
  ) => {
    if (!authSessionToken) {
      showToast('Please sign in first to create a group.');
      return;
    }
    const res = await fetch('/api/groups', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({ name, description, memberIds, ...(photoUrl ? { photoUrl } : {}) }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      group?: CommunityGroup;
      error?: string;
    };
    if (!res.ok || !data.group) {
      showToast(data.error || 'Could not create group.');
      return;
    }
    setGroups((prev) =>
      prev.some((g) => g.id === data.group!.id) ? prev : [data.group!, ...prev]
    );
    showToast(`Group "${data.group.name}" created! You are the Group Admin.`);
  };

  const logCallOutcomeInThread = async (
    callId: string,
    threadId: string | undefined,
    callType: CallType,
    outcome: 'completed' | 'declined' | 'missed',
    durationSec = 0
  ) => {
    if (!threadId || loggedCallIdsRef.current.has(callId)) return;
    loggedCallIdsRef.current.add(callId);
    const kindLabel = callType === 'video' ? 'Video call' : 'Voice call';
    const mins = String(Math.floor(durationSec / 60)).padStart(2, '0');
    const secs = String(durationSec % 60).padStart(2, '0');
    const summaryText =
      outcome === 'completed'
        ? `${kindLabel} · ${mins}:${secs}`
        : outcome === 'declined'
        ? `Declined ${kindLabel.toLowerCase()}`
        : `Missed ${kindLabel.toLowerCase()}`;
    await handleSendPrivateMessage(threadId, {
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatarKey: currentUser.avatarKey,
      kind: 'text',
      text: summaryText,
    });
  };
  logCallOutcomeInThreadRef.current = logCallOutcomeInThread;

  const handleToggleAutoSaveMedia = (enabled: boolean) => {
    setAutoSaveMedia(enabled);
    saveAutoSaveMediaPref(enabled);
    showToast(
      enabled
        ? 'Auto-Save Media enabled: received photos, videos & music will save automatically.'
        : 'Auto-Save Media turned off. You can still tap Save to Phone on any file.'
    );
  };

  const handleStartCall = async (
    callType: CallType,
    targetType: 'private' | 'group',
    targetId: string,
    peerUserId: string,
    peerName: string,
    peerAvatarKey: string
  ) => {
    // Unlock audio synchronously inside the tap gesture BEFORE any async check
    // so mobile Safari/Chrome never suspend the outgoing ringback AudioContext.
    unlockNotificationAudio();
    unlockAudioManager();

    let effectivePeerUserId = peerUserId;
    let effectiveTargetId = targetId;

    if (targetType === 'private' && effectivePeerUserId) {
      // Auto-repair legacy `user-...` / `usr-...` / non-Firebase-UID peer before placing a call
      if (
        firebaseUidRef.current &&
        (isLegacyFriendOrThreadId(effectivePeerUserId) ||
          isLegacyFriendOrThreadId(effectiveTargetId) ||
          !isRealFirebaseUid(effectivePeerUserId))
      ) {
        const peerDir = directoryUsersRef.current.find((u) => u.id === effectivePeerUserId);
        const savedMatch = readSavedFriends(currentUser.id).find(
          (f) => f.id === effectivePeerUserId || f.friendId === effectivePeerUserId
        );
        try {
          const resolved = await resolveActiveFriendAccount({
            uid: effectivePeerUserId,
            email: peerDir?.email,
            phone: peerDir?.phone,
            displayName: peerName || peerDir?.fullName || peerDir?.name || savedMatch?.name,
          });
          if (resolved.matched && resolved.uid && isRealFirebaseUid(resolved.uid)) {
            const repairedChatId = await repairCloudChatLink({
              oldPeerId: effectivePeerUserId,
              activePeerUid: resolved.uid,
              activeProfile: resolved.profile,
              localProfile: {
                id: currentUser.id,
                name: currentUser.name,
                fullName: currentUser.fullName,
                displayName: currentUser.displayName,
                firstName: currentUser.firstName,
                surname: currentUser.surname,
                email: currentUser.email,
                schoolName: currentUser.schoolName,
                phone: currentUser.phone,
              },
            }).catch(() => null);
            effectivePeerUserId = resolved.uid;
            effectiveTargetId =
              repairedChatId || buildSharedChatId(firebaseUidRef.current, resolved.uid) || effectiveTargetId;
          }
        } catch {
          // Proceed and surface Firestore error below if still unresolvable
        }
      }

      if (effectivePeerUserId === firebaseUidRef.current || effectivePeerUserId === currentUser.id) {
        stopAllCallTones();
        showToast('You cannot call yourself.');
        return;
      }
      if (currentUser.blockedUserIds.includes(effectivePeerUserId)) {
        stopAllCallTones();
        showToast('Calls are blocked. Unblock this member first to call them.');
        return;
      }
      if (cloudAuthState.firebaseUser && !cloudAuthState.firebaseUser.isAnonymous) {
        const blockState = await checkCloudBlockRelationship(effectivePeerUserId);
        if (blockState.eitherBlocked) {
          stopAllCallTones();
          showToast(
            blockState.iBlockedThem
              ? 'Calls are blocked. Unblock this member first to call them.'
              : 'You cannot call this member right now.'
          );
          return;
        }
      }
    }
    cleanupCallMedia();
    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const isCloudPeer = Boolean(
      firebaseUidRef.current &&
        targetType === 'private' &&
        effectivePeerUserId &&
        effectivePeerUserId !== firebaseUidRef.current &&
        (cloudDirectoryIdsRef.current.has(effectivePeerUserId) ||
          isRealFirebaseUid(effectivePeerUserId))
    );
    if (isCloudPeer) {
      activeCloudCallIdRef.current = callId;
      activeCloudCallRoleRef.current = 'caller';
    }
    setCameraFacingMode('user');
    setIsSpeakerOn(callType === 'video');
    setIsCameraOff(callType === 'audio');
    setCallSession({
      callId,
      callType,
      targetType,
      targetId: effectiveTargetId,
      peerUserId: effectivePeerUserId,
      peerName,
      peerAvatarKey,
      direction: 'outgoing',
      status: 'ringing',
      createdAtMs: Date.now(),
    });
    if (readSoundPrefs().soundEnabled) {
      startOutgoingRingback();
    }

    const stream = await acquireUserMedia(callType === 'video', 'user');
    localStreamRef.current = stream;
    setLocalStream(stream);

    const pc = createPeerConnection(callId, effectivePeerUserId, targetType, 'caller');
    if (stream) {
      stream.getTracks().forEach((tr) => pc.addTrack(tr, stream));
    }

    try {
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: callType === 'video',
      });
      await pc.setLocalDescription(offer);
      sendWsPayload({
        type: 'call:offer',
        eventId: `offer-${callId}`,
        callId,
        callType,
        targetType,
        targetId: effectiveTargetId,
        toUserId: effectivePeerUserId,
        fromUserId: currentUser.id,
        fromName: currentUser.name,
        fromAvatarKey: currentUser.avatarKey,
        offer,
      });

      if (isCloudPeer) {
        let created = false;
        try {
          created = await createCloudCallSession({
            callId,
            calleeUid: effectivePeerUserId,
            threadId: effectiveTargetId,
            callType,
            callerName: currentUser.name,
            callerAvatarKey: currentUser.avatarKey,
            offer,
          });
        } catch (callErr) {
          stopAllCallTones();
          cleanupCallMedia();
          setCallSession(null);
          showToast(`Could not place call: ${formatFirestoreUserError(callErr)}`);
          return;
        }

        if (!created) {
          stopAllCallTones();
          cleanupCallMedia();
          setCallSession(null);
          showToast('Could not place call. Please check your connection and try again.');
          return;
        }

        if (authSessionToken) {
          void dispatchPushAlertViaBackend({
            authSessionToken,
            recipientUid: effectivePeerUserId,
            title: `Incoming SchoolStage Call from ${currentUser.name}`,
            body: `${callType === 'video' ? 'Video' : 'Voice'} call · Tap to Answer or Decline`,
            kind: 'call',
            callId,
            callType,
            threadId: effectiveTargetId,
            tag: callId,
            url: `/?call=${encodeURIComponent(callId)}${
              effectiveTargetId ? `&chat=${encodeURIComponent(effectiveTargetId)}` : ''
            }`,
          });
        }

        if (created) {
          let appliedAnswer = false;
          const unsubSession = subscribeCloudCallSession(callId, async (updated) => {
            const active = callSessionRef.current;
            if (!active || active.callId !== callId) return;

            if (updated.answer && !appliedAnswer && pcRef.current) {
              appliedAnswer = true;
              try {
                await pcRef.current.setRemoteDescription(
                  new RTCSessionDescription(updated.answer)
                );
                for (const cand of pendingIceRef.current) {
                  await pcRef.current.addIceCandidate(new RTCIceCandidate(cand));
                }
                pendingIceRef.current = [];
                if (!callConnectedAtRef.current) {
                  callConnectedAtRef.current = Date.now();
                }
                stopAllCallTones();
                setCallSession((prev) =>
                  prev ? { ...prev, callType: updated.callType, status: 'connected' } : null
                );
              } catch {
                // ignore SDP answer mismatch
              }
            } else if (
              updated.status === 'connected' ||
              (updated.status as string) === 'answered'
            ) {
              if (!callConnectedAtRef.current) {
                callConnectedAtRef.current = Date.now();
              }
              stopAllCallTones();
              setCallSession((prev) =>
                prev && prev.status === 'ringing'
                  ? { ...prev, callType: updated.callType, status: 'connected' }
                  : prev
              );
            }

            if (
              updated.status === 'declined' ||
              updated.status === 'ended' ||
              updated.status === 'missed'
            ) {
              const durationSec = callConnectedAtRef.current
                ? Math.max(1, Math.round((Date.now() - callConnectedAtRef.current) / 1000))
                : 0;
              const outcome =
                updated.status === 'declined'
                  ? 'declined'
                  : durationSec > 0
                  ? 'completed'
                  : 'missed';
              if (active.targetType === 'private') {
                void logCallOutcomeInThread(
                  callId,
                  active.targetId,
                  active.callType,
                  outcome,
                  durationSec
                );
              }
              cleanupCallMedia();
              setCallSession(null);
              showToast(
                updated.status === 'declined'
                  ? `${peerName} declined the call.`
                  : updated.status === 'missed'
                  ? 'No answer.'
                  : 'Call ended.'
              );
            }
          });

          const unsubCalleeCands = subscribeCloudCallCandidates(callId, 'callee', (candidate) => {
            const active = callSessionRef.current;
            if (!active || active.callId !== callId) return;
            if (pcRef.current?.remoteDescription) {
              pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            } else {
              pendingIceRef.current.push(candidate);
            }
          });

          cloudCallUnsubsRef.current.push(unsubSession, unsubCalleeCands);
        }
      }
    } catch (err) {
      stopAllCallTones();
      cleanupCallMedia();
      setCallSession(null);
      showToast(`Could not start call: ${formatFirestoreUserError(err)}`);
    }
  };

  const handleAcceptCall = async (asType: CallType) => {
    unlockNotificationAudio();
    if (outgoingRingTimeoutRef.current) {
      window.clearTimeout(outgoingRingTimeoutRef.current);
      outgoingRingTimeoutRef.current = null;
    }
    stopAllCallTones();
    stopIncomingCallRingtone();
    const active = callSessionRef.current;
    if (!active) return;
    void closeSchoolStageNotification(active.callId);
    void closeSchoolStageNotification('incoming-call');

    setCameraFacingMode('user');
    setIsSpeakerOn(asType === 'video');
    setIsCameraOff(asType === 'audio');
    setCallSession({ ...active, callType: asType, status: 'connecting' });

    const stream = await acquireUserMedia(asType === 'video', 'user');
    localStreamRef.current = stream;
    setLocalStream(stream);

    const pc = createPeerConnection(active.callId, active.peerUserId, active.targetType, 'callee');
    if (stream) {
      stream.getTracks().forEach((tr) => pc.addTrack(tr, stream));
    }

    if (active.remoteOffer) {
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(active.remoteOffer));
        for (const cand of pendingIceRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        pendingIceRef.current = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendWsPayload({
          type: 'call:answer',
          eventId: `ans-${active.callId}`,
          callId: active.callId,
          toUserId: active.peerUserId,
          targetType: active.targetType,
          answer,
        });
        if (activeCloudCallIdRef.current === active.callId && firebaseUidRef.current) {
          await answerCloudCallSession(active.callId, answer, asType);
        } else if (firebaseUidRef.current && cloudDirectoryIdsRef.current.has(active.peerUserId)) {
          void sendCloudCallSignal({
            toUid: active.peerUserId,
            callId: active.callId,
            callType: asType,
            targetType: active.targetType,
            targetId: active.targetId,
            signalType: 'answer',
            fromName: currentUser.name,
            fromAvatarKey: currentUser.avatarKey,
            sdp: answer,
          }).catch(() => {});
        }
        callConnectedAtRef.current = Date.now();
        setCallSession((prev) => (prev ? { ...prev, status: 'connected' } : null));
      } catch {
        setCallSession((prev) => (prev ? { ...prev, status: 'local-preview' } : null));
      }
    }
  };

  const handleDeclineCall = () => {
    if (outgoingRingTimeoutRef.current) {
      window.clearTimeout(outgoingRingTimeoutRef.current);
      outgoingRingTimeoutRef.current = null;
    }
    stopAllCallTones();
    stopIncomingCallRingtone();
    const active = callSessionRef.current;
    if (active) {
      void closeSchoolStageNotification(active.callId);
      void closeSchoolStageNotification('incoming-call');
      sendWsPayload({
        type: 'call:reject',
        eventId: `rej-${active.callId}`,
        callId: active.callId,
        toUserId: active.peerUserId,
        targetType: active.targetType,
      });
      if (activeCloudCallIdRef.current === active.callId && firebaseUidRef.current) {
        void updateCloudCallSessionStatus(active.callId, 'declined');
      } else if (firebaseUidRef.current && cloudDirectoryIdsRef.current.has(active.peerUserId)) {
        void sendCloudCallSignal({
          toUid: active.peerUserId,
          callId: active.callId,
          callType: active.callType,
          targetType: active.targetType,
          targetId: active.targetId,
          signalType: 'reject',
          fromName: currentUser.name,
          fromAvatarKey: currentUser.avatarKey,
        }).catch(() => {});
      }
      if (active.targetType === 'private') {
        void logCallOutcomeInThread(active.callId, active.targetId, active.callType, 'declined');
      }
    }
    cleanupCallMedia();
    setCallSession(null);
  };

  handleAcceptCallRef.current = handleAcceptCall;
  handleDeclineCallRef.current = handleDeclineCall;

  const handleHangupCall = () => {
    if (outgoingRingTimeoutRef.current) {
      window.clearTimeout(outgoingRingTimeoutRef.current);
      outgoingRingTimeoutRef.current = null;
    }
    stopAllCallTones();
    stopIncomingCallRingtone();
    const active = callSessionRef.current;
    if (active) {
      void closeSchoolStageNotification(active.callId);
      void closeSchoolStageNotification('incoming-call');
      const durationSec = callConnectedAtRef.current
        ? Math.max(1, Math.round((Date.now() - callConnectedAtRef.current) / 1000))
        : 0;
      const wasConnected = active.status === 'connected' || durationSec > 0;
      sendWsPayload({
        type: 'call:hangup',
        eventId: `hang-${active.callId}-${Date.now()}`,
        callId: active.callId,
        toUserId: active.peerUserId,
        targetType: active.targetType,
      });
      if (activeCloudCallIdRef.current === active.callId && firebaseUidRef.current) {
        void updateCloudCallSessionStatus(active.callId, wasConnected ? 'ended' : 'missed');
      } else if (firebaseUidRef.current && cloudDirectoryIdsRef.current.has(active.peerUserId)) {
        void sendCloudCallSignal({
          toUid: active.peerUserId,
          callId: active.callId,
          callType: active.callType,
          targetType: active.targetType,
          targetId: active.targetId,
          signalType: 'hangup',
          fromName: currentUser.name,
          fromAvatarKey: currentUser.avatarKey,
        }).catch(() => {});
      }
      if (active.targetType === 'private') {
        void logCallOutcomeInThread(
          active.callId,
          active.targetId,
          active.callType,
          wasConnected ? 'completed' : 'missed',
          durationSec
        );
      }
    }
    cleanupCallMedia();
    setCallSession(null);
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    localStreamRef.current?.getAudioTracks().forEach((tr) => {
      tr.enabled = !nextMuted;
    });
  };

  const handleToggleSpeaker = () => {
    setIsSpeakerOn((prev) => !prev);
  };

  const handleSwitchCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia || isCameraOff) return;
    const nextFacing: 'user' | 'environment' =
      cameraFacingMode === 'user' ? 'environment' : 'user';
    try {
      const videoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      const newVideoTrack = videoStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const currentStream = localStreamRef.current;
      const audioTracks = currentStream ? currentStream.getAudioTracks() : [];
      if (currentStream) {
        currentStream.getVideoTracks().forEach((oldTr) => {
          oldTr.stop();
        });
      }

      const nextStream = new MediaStream([...audioTracks, newVideoTrack]);
      localStreamRef.current = nextStream;
      setLocalStream(nextStream);
      setCameraFacingMode(nextFacing);

      if (pcRef.current) {
        const videoSender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack);
        } else {
          pcRef.current.addTrack(newVideoTrack, nextStream);
        }
      }
    } catch {
      showToast('Could not switch camera on this device.');
    }
  };

  const handleToggleCamera = async () => {
    const nextOff = !isCameraOff;
    if (!nextOff) {
      const existingVideo = localStreamRef.current?.getVideoTracks() || [];
      if (existingVideo.length > 0) {
        existingVideo.forEach((tr) => {
          tr.enabled = true;
        });
        setIsCameraOff(false);
        return;
      }
      // Upgrade audio-only call to live video
      const stream = await acquireUserMedia(true, cameraFacingMode);
      if (stream) {
        localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        localStreamRef.current = stream;
        setLocalStream(stream);
        setIsCameraOff(false);
        setCallSession((prev) => (prev ? { ...prev, callType: 'video' } : null));
        if (pcRef.current) {
          const senders = pcRef.current.getSenders();
          stream.getTracks().forEach((tr) => {
            const match = senders.find((s) => s.track?.kind === tr.kind);
            if (match) {
              match.replaceTrack(tr).catch(() => {});
            } else {
              pcRef.current?.addTrack(tr, stream);
            }
          });
        }
      }
    } else {
      localStreamRef.current?.getVideoTracks().forEach((tr) => {
        tr.enabled = false;
      });
      setIsCameraOff(true);
    }
  };

  const handleRespondContactRequest = async (
    requestId: string,
    decision: 'accepted' | 'declined' | 'blocked'
  ) => {
    const req = contactRequests.find((r) => r.id === requestId);
    if (!req) return;

    const action =
      decision === 'accepted' ? 'accept' : decision === 'blocked' ? 'block' : 'decline';

    // Handle real-time Firestore friendRequests document
    if (req.source === 'firestore' && (decision === 'accepted' || decision === 'declined')) {
      const cloudRes = await respondCloudFriendRequest(requestId, decision);
      if (!cloudRes.ok) {
        showToast(cloudRes.error || 'Could not update friend request.');
        return;
      }
      setContactRequests((prev) => prev.filter((r) => r.id !== requestId));
      if (decision === 'accepted') {
        setDirectoryUsers((prev) => {
          const exists = prev.some((u) => u.id === req.fromUserId);
          const updated = prev.map((u) => {
            if (u.id !== currentUser.id) return u;
            return {
              ...u,
              acceptedContactIds: Array.from(new Set([...u.acceptedContactIds, req.fromUserId])),
              friends: Array.from(new Set([...(u.friends || []), req.fromUserId])),
            };
          });
          if (exists) return updated;
          return [
            {
              id: req.fromUserId,
              name: req.senderName || 'SchoolStage Friend',
              fullName: req.senderName || 'SchoolStage Friend',
              role: 'Public / Parent / Elder',
              phone: '',
              schoolName: req.senderSchool || '',
              avatarKey: 'avatar-parent',
              isOnline: false,
              lastSeen: 'Friend on SchoolStage',
              hideOnlineStatus: false,
              followedSchoolIds: [],
              followedPartnerIds: [],
              acceptedContactIds: [],
              blockedUserIds: [],
              inviteCode: '',
            },
            ...updated,
          ];
        });
        recentlyRemovedFriendIdsRef.current.delete(req.fromUserId);
        const nextRemovedAfterAccept = clearRemovedFriendId(currentUser.id, req.fromUserId);
        setRemovedFriendIds(nextRemovedAfterAccept);
        void clearRemovedFriendFromCloud(req.fromUserId);
        void fetchCloudPublicProfileByUid(req.fromUserId).then((peerProfile) => {
          if (!peerProfile) return;
          cloudDirectoryIdsRef.current.add(peerProfile.firebaseUid);
          setDirectoryUsers((prev) => {
            const existing = prev.find((u) => u.id === peerProfile.firebaseUid);
            const mapped = discoveryToUserProfile(peerProfile, existing, currentUser.id);
            return existing
              ? prev.map((u) => (u.id === peerProfile.firebaseUid ? mapped : u))
              : [mapped, ...prev];
          });
          recordSavedFriend({
            id: peerProfile.firebaseUid,
            friendId: peerProfile.firebaseUid,
            name: peerProfile.fullName || peerProfile.name,
            handle: peerProfile.username || '',
            school: peerProfile.schoolName || '',
            avatar: peerProfile.photoUrl || peerProfile.avatarKey || 'avatar-parent',
            lastTimestamp: Date.now(),
          });
        });
        const myCloudUid =
          cloudAuthState.firebaseUser?.uid || firebaseUidRef.current || currentUser.id;
        const acceptedChatId =
          buildSharedChatId(myCloudUid, req.fromUserId) || `chat-${req.fromUserId}`;
        setPrivateChats((prev) => {
          const exists = prev.some(
            (c) =>
              c.id === acceptedChatId ||
              (c.participantIds.includes(currentUser.id) &&
                c.participantIds.includes(req.fromUserId))
          );
          if (exists) return prev;
          const newThread: PrivateChatThread = {
            id: acceptedChatId,
            participantIds: [currentUser.id, req.fromUserId],
            messages: [],
            unreadCount: 0,
            updatedAtMs: Date.now(),
          };
          return sortPrivateThreadsNewestFirst([newThread, ...prev]);
        });
        void ensureCloudPrivateThread(req.fromUserId, {
          displayName: req.senderName || undefined,
        }).catch(() => {});
        if (cloudConnected) {
          syncCloudContactEdge(req.fromUserId, 'accepted').catch(() => {});
        }
        recordSavedFriend({
          id: req.fromUserId,
          friendId: req.fromUserId,
          name: req.senderName || 'SchoolStage Friend',
          school: req.senderSchool || '',
          lastTimestamp: Date.now(),
        });
        showToast(`You are now friends with ${req.senderName || 'this member'}!`);
      } else {
        showToast('Friend request declined.');
      }
      return;
    }

    if (authSessionToken) {
      const res = await fetch('/api/contact-requests/respond', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({ requestId, action }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        request?: ContactRequest;
        thread?: PrivateChatThread;
        peerUser?: DiscoveryUser;
        blockedUserIds?: string[];
      };
      if (!res.ok) {
        showToast(data.error || 'Could not update contact request.');
        return;
      }

      setContactRequests((prev) =>
        prev.map((r) => (r.id === requestId ? data.request || { ...r, status: decision } : r))
      );

      if (decision === 'accepted') {
        updateCurrentUser((u) => ({
          ...u,
          acceptedContactIds: Array.from(new Set([...u.acceptedContactIds, req.fromUserId])),
        }));
        if (cloudConnected && cloudDirectoryIdsRef.current.has(req.fromUserId)) {
          syncCloudContactEdge(req.fromUserId, 'accepted').catch(() => {});
        }
        if (data.peerUser) {
          setDirectoryUsers((prev) => {
            const existing = prev.find((u) => u.id === data.peerUser!.id);
            const nextProfile = discoveryToUserProfile(data.peerUser!, existing, currentUser.id);
            return existing
              ? prev.map((u) => (u.id === data.peerUser!.id ? nextProfile : u))
              : [nextProfile, ...prev];
          });
        }
        if (data.thread) {
          setPrivateChats((prev) =>
            prev.some((c) => c.id === data.thread!.id) ? prev : [data.thread!, ...prev]
          );
          setRequestedChatId(data.thread.id);
        }
        recordSavedFriend({
          id: data.peerUser?.id || req.fromUserId,
          name: data.peerUser?.fullName || data.peerUser?.name || req.senderName || 'SchoolStage Friend',
          school: data.peerUser?.schoolName || req.senderSchool || '',
          avatar: data.peerUser?.avatarKey || 'avatar-parent',
          lastTimestamp: Date.now(),
        });
        showToast('Contact accepted! Safe chat opened.');
      } else if (decision === 'blocked') {
        updateCurrentUser((u) => ({
          ...u,
          blockedUserIds: data.blockedUserIds || Array.from(new Set([...u.blockedUserIds, req.fromUserId])),
          acceptedContactIds: u.acceptedContactIds.filter((id) => id !== req.fromUserId),
        }));
        if (cloudConnected && cloudDirectoryIdsRef.current.has(req.fromUserId)) {
          syncCloudContactEdge(req.fromUserId, 'blocked').catch(() => {});
        }
        setDirectoryUsers((prev) => prev.filter((u) => u.id !== req.fromUserId));
        setPrivateChats((prev) =>
          prev.filter((c) => !c.participantIds.includes(req.fromUserId))
        );
        setStatuses((prev) => prev.filter((s) => s.ownerId !== req.fromUserId));
        fetch('/api/users/blocked', {
          headers: { Authorization: `Bearer ${authSessionToken}` },
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((bData: { blockedUsers?: DiscoveryUser[] } | null) => {
            if (bData && Array.isArray(bData.blockedUsers)) {
              setBlockedUsers(bData.blockedUsers);
            }
          })
          .catch(() => {});
        showToast('User blocked. They can no longer contact you or view your status.');
      } else {
        showToast('Contact request declined.');
      }
    }
  };

  const handleCancelFriendRequest = async (peerUid: string) => {
    const request = contactRequests.find(
      (item) =>
        item.source === 'firestore' &&
        item.status === 'pending' &&
        item.toUserId === peerUid &&
        (item.fromUserId === currentUser.id ||
          item.fromUserId === cloudAuthState.firebaseUser?.uid)
    );
    if (!request) return;
    const result = await cancelCloudFriendRequest(request.id);
    if (!result.ok) {
      showToast(result.error || 'Could not cancel friend request.');
      return;
    }
    setContactRequests((prev) => prev.filter((item) => item.id !== request.id));
    showToast('Friend request cancelled.');
  };

  const createLocalOrCloudPendingFriendRequest = (targetUser: {
    id: string;
    name: string;
    username?: string;
    schoolName?: string;
  }) => {
    const req: ContactRequest = {
      id: `freq-${currentUser.id}-${targetUser.id}-${Date.now()}`,
      fromUserId: currentUser.id,
      toUserId: targetUser.id,
      message: `Hi! ${currentUser.name} would like to add you as a friend on SchoolStage.`,
      status: 'pending',
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setContactRequests((prev) =>
      prev.some(
        (r) => r.fromUserId === currentUser.id && r.toUserId === targetUser.id && r.status === 'pending'
      )
        ? prev
        : [req, ...prev]
    );
    if (cloudConnected && cloudDirectoryIdsRef.current.has(targetUser.id)) {
      syncCloudContactEdge(targetUser.id, 'accepted').catch(() => {});
    }
    showToast(`Friend request sent to ${targetUser.name}!`);
  };

  const handleSendContactRequest = async (toUserId: string) => {
    const target = directoryUsers.find((u) => u.id === toUserId);
    if (!target) return;
    const myFbUid = cloudAuthState.firebaseUser?.uid || firebaseUidRef.current || '';
    if (toUserId === currentUser.id || (myFbUid && toUserId === myFbUid)) return;
    if (currentUser.blockedUserIds.includes(toUserId)) {
      showToast(`${target.name} is blocked. Unblock them first to send a friend request.`);
      return;
    }

    const targetEmailKey = canonicalEmailKey(target.email);
    const targetPhoneKey = canonicalPhoneMatchKey(target.phone);
    const matchesTargetIdentity = (candidateId?: string): boolean => {
      if (!candidateId) return false;
      if (candidateId === toUserId) return true;
      const cand = directoryUsersRef.current.find((u) => u.id === candidateId);
      if (!cand) return false;
      const candEmail = canonicalEmailKey(cand.email);
      const candPhone = canonicalPhoneMatchKey(cand.phone);
      return Boolean(
        (targetEmailKey && candEmail && candEmail === targetEmailKey) ||
          (targetPhoneKey && candPhone && candPhone === targetPhoneKey)
      );
    };

    const allKnownFriendIds = new Set<string>([
      ...currentUser.acceptedContactIds,
      ...(currentUser.friends || []),
      ...savedFriends.map((f) => f.friendId || f.id).filter(Boolean),
    ]);
    const isAlreadyFriend = Array.from(allKnownFriendIds).some(matchesTargetIdentity);
    if (isAlreadyFriend) {
      showToast(`You are already friends with ${target.name}.`);
      return;
    }

    const incomingPending = contactRequests.find(
      (r) =>
        matchesTargetIdentity(r.fromUserId) &&
        (r.toUserId === currentUser.id || (myFbUid && r.toUserId === myFbUid)) &&
        r.status === 'pending'
    );
    if (incomingPending) {
      await handleRespondContactRequest(incomingPending.id, 'accepted');
      return;
    }

    const alreadyPending = contactRequests.some(
      (r) =>
        (r.fromUserId === currentUser.id || (myFbUid && r.fromUserId === myFbUid)) &&
        matchesTargetIdentity(r.toUserId) &&
        r.status === 'pending' &&
        (r.source === 'firestore' || !cloudFriendRequestsReady)
    );
    if (alreadyPending) {
      showToast(`Friend request already sent to ${target.name}.`);
      return;
    }

    // Write real document to shared Firestore friendRequests collection when signed in to Firebase
    if (cloudAuthState.firebaseUser) {
      const cloudResult = await sendCloudFriendRequest({
        receiverId: toUserId,
        senderName: currentUser.name,
        senderSchool: currentUser.schoolName || '',
        receiverEmail: target.email || '',
        receiverPhone: target.phone || '',
      });
      if (cloudResult.ok) {
        const mapped = mapCloudFriendRequestToContactRequest(cloudResult.request);
        setContactRequests((prev) =>
          prev.some((r) => r.id === mapped.id)
            ? prev.map((r) => (r.id === mapped.id ? { ...mapped, fromUserId: currentUser.id } : r))
            : [{ ...mapped, fromUserId: currentUser.id }, ...prev]
        );
        showToast(`Friend request sent to ${target.name}!`);
        return;
      }
      if (cloudResult.reason === 'already_pending' && cloudResult.request) {
        const mapped = mapCloudFriendRequestToContactRequest(cloudResult.request);
        setContactRequests((prev) =>
          prev.some((r) => r.id === mapped.id)
            ? prev.map((r) => (r.id === mapped.id ? { ...mapped, fromUserId: currentUser.id } : r))
            : [{ ...mapped, fromUserId: currentUser.id }, ...prev]
        );
        showToast(`Friend request already sent to ${target.name}.`);
        return;
      }
      if (cloudResult.reason === 'incoming_pending' && cloudResult.request) {
        const mapped = mapCloudFriendRequestToContactRequest(cloudResult.request);
        setContactRequests((prev) =>
          prev.some((r) => r.id === mapped.id)
            ? prev
            : [{ ...mapped, toUserId: currentUser.id }, ...prev]
        );
        showToast(`${target.name} has already sent you a friend request!`);
        return;
      }
      if (cloudResult.reason === 'already_friends') {
        showToast(`You are already friends with ${target.name}.`);
        return;
      }
      showToast(cloudResult.error || `Could not send friend request to ${target.name}.`);
      return;
    }

    if (!authSessionToken) {
      showToast('Connect Cloud Sync in Profile to send real-time friend requests.');
      return;
    }

    const res = await fetch('/api/users/connect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({ toUserId }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      contactRequest?: ContactRequest;
    };
    if (!res.ok) {
      if (res.status === 404 && cloudConnected && cloudDirectoryIdsRef.current.has(toUserId)) {
        createLocalOrCloudPendingFriendRequest(target);
        return;
      }
      showToast(data.error || `Could not send invite to ${target.name}.`);
      return;
    }
    if (data.contactRequest) {
      setContactRequests((prev) =>
        prev.some((r) => r.id === data.contactRequest!.id) ? prev : [data.contactRequest!, ...prev]
      );
    }
    showToast(`Friend request sent to ${target.name}!`);
  };

  const handleConnectDiscoveryUser = async (user: DiscoveryUser, openChat = false) => {
    const myFbUid = cloudAuthState.firebaseUser?.uid || firebaseUidRef.current || '';
    const myEmailLower = (cloudAuthState.firebaseUser?.email || currentUser.email || '')
      .trim()
      .toLowerCase();
    const myPhoneNorm = (currentUser.phone || cloudAuthState.firebaseUser?.phoneNumber)
      ? normalizePhonePlus27(
          currentUser.phone || cloudAuthState.firebaseUser?.phoneNumber || ''
        )
      : '';
    if (
      user.id === currentUser.id ||
      (myFbUid && (user.id === myFbUid || user.uid === myFbUid)) ||
      (myEmailLower && user.email && user.email.trim().toLowerCase() === myEmailLower) ||
      (myPhoneNorm && user.phone && normalizePhonePlus27(user.phone) === myPhoneNorm)
    ) {
      return;
    }
    if (currentUser.blockedUserIds.includes(user.id)) {
      showToast(`${user.name} is currently blocked. Unblock them first to connect.`);
      return;
    }

    setDirectoryUsers((prev) => {
      const existing = prev.find((u) => u.id === user.id);
      const nextProfile = discoveryToUserProfile(user, existing, currentUser.id);
      return existing
        ? prev.map((u) => (u.id === user.id ? nextProfile : u))
        : [nextProfile, ...prev];
    });

    const oneIsMinor = Boolean(currentUser.isUnder18 || user.isUnder18);
    const isStaff =
      currentUser.role === 'School Admin' ||
      currentUser.role === 'Platform Moderator' ||
      user.role === 'School Admin' ||
      user.role === 'Platform Moderator';
    const sameMinorGroup = Boolean(currentUser.isUnder18 && user.isUnder18);
    const popiaBlocked = oneIsMinor && !isStaff && !sameMinorGroup;

    if (openChat && !popiaBlocked) {
      const peerDir = directoryUsersRef.current.find((d) => d.id === user.id);
      const savedMatch = readSavedFriends(currentUser.id).find(
        (sf) => sf.id === user.id || sf.friendId === user.id
      );
      const isRealLabel = (val?: string | null) => {
        const clean = (val || '').trim();
        return Boolean(
          clean &&
            clean !== 'SchoolStage Friend' &&
            clean !== 'SchoolStage Member' &&
            !clean.includes('@')
        );
      };
      const displayName =
        (isRealLabel(user.fullName) && user.fullName!.trim()) ||
        (isRealLabel(user.displayName) && user.displayName!.trim()) ||
        (isRealLabel(user.name) && user.name.trim()) ||
        (isRealLabel(peerDir?.fullName) && peerDir!.fullName!.trim()) ||
        (isRealLabel(peerDir?.name) && peerDir!.name.trim()) ||
        (isRealLabel(savedMatch?.name) && savedMatch!.name.trim()) ||
        user.fullName ||
        user.displayName ||
        user.name ||
        savedMatch?.name ||
        'SchoolStage Friend';
      const resolvedSchool = user.schoolName || peerDir?.schoolName || savedMatch?.school || '';
      const resolvedAvatar =
        (user.avatarKey && user.avatarKey !== 'avatar-parent' ? user.avatarKey : '') ||
        (peerDir?.avatarKey && peerDir.avatarKey !== 'avatar-parent' ? peerDir.avatarKey : '') ||
        savedMatch?.avatar ||
        user.avatarKey ||
        peerDir?.avatarKey ||
        'avatar-parent';
      const lookupEmail = peerDir?.email;
      const lookupPhone = user.phone || peerDir?.phone;

      // 1. Immediately open the deterministic 1-on-1 chat thread so mobile taps never hang or fail
      const myCloudUid = cloudAuthState.firebaseUser?.uid || currentUser.id;
      const existingLocalThread = privateChats.find(
        (c) => c.participantIds.includes(currentUser.id) && c.participantIds.includes(user.id)
      );
      const immediateChatId =
        existingLocalThread?.id || buildSharedChatId(myCloudUid, user.id) || `chat-${user.id}`;
      const immediateThread: PrivateChatThread = existingLocalThread || {
        id: immediateChatId,
        participantIds: [currentUser.id, user.id],
        messages: [],
        unreadCount: 0,
        updatedAtMs: Date.now(),
      };

      setDirectoryUsers((prev) => {
        const existing = prev.find((u) => u.id === user.id);
        const hydrated = discoveryToUserProfile(
          {
            ...user,
            name: displayName,
            fullName: displayName,
            displayName,
            schoolName: resolvedSchool,
            avatarKey: resolvedAvatar,
          },
          existing,
          currentUser.id
        );
        return existing
          ? prev.map((u) => (u.id === user.id ? hydrated : u))
          : [hydrated, ...prev];
      });

      setPrivateChats((prev) =>
        prev.some((c) => c.id === immediateChatId)
          ? prev
          : sortPrivateThreadsNewestFirst([immediateThread, ...prev])
      );
      openPrivateChatIdRef.current = immediateChatId;
      setOpenCloudThreadId(isSharedCloudChatId(immediateChatId) ? immediateChatId : null);
      setActiveTab('chats');
      setRequestedChatId(immediateChatId);
      navigate('/chats', true);

      // 2. Ensure/repair the Firestore thread & friend record in the background
      void (async () => {
        try {
          const resolved = await resolveActiveFriendAccount({
            uid: user.id,
            email: lookupEmail,
            phone: lookupPhone,
            displayName,
          });
          const activePeerUid = resolved.matched && resolved.uid ? resolved.uid : user.id;
          const activeProfile = resolved.matched ? resolved.profile : undefined;
          const cloudThreadId =
            (await repairCloudChatLink({
              oldPeerId: user.id,
              activePeerUid,
              activeProfile,
              localProfile: {
                id: currentUser.id,
                name: currentUser.name,
                fullName: currentUser.fullName,
                displayName: currentUser.displayName,
                firstName: currentUser.firstName,
                surname: currentUser.surname,
                email: currentUser.email,
                schoolName: currentUser.schoolName,
                phone: currentUser.phone,
              },
            }).catch(() => null)) ||
            (await ensureCloudPrivateThread(activePeerUid, {
              email: undefined,
              phone: activeProfile?.phone || lookupPhone,
            }).catch(() => null));

          const resolvedName =
            activeProfile?.fullName || activeProfile?.displayName || activeProfile?.name || displayName;
          const resolvedPeerAvatar =
            activeProfile?.photoUrl || activeProfile?.avatarKey || resolvedAvatar;

          if (resolved.matched && activePeerUid) {
            const repairedPeerProfile = discoveryToUserProfile(
              {
                ...user,
                id: activePeerUid,
                uid: activePeerUid,
                name: resolvedName,
                fullName: resolvedName,
                displayName: resolvedName,
                schoolName: activeProfile?.schoolName || resolvedSchool,
                avatarKey: resolvedPeerAvatar,
                phone: activeProfile?.phone || user.phone,
                isCloudUser: true,
              },
              directoryUsersRef.current.find((d) => d.id === activePeerUid) || peerDir,
              currentUser.id
            );

            setDirectoryUsers((prev) => {
              const withoutOld =
                activePeerUid !== user.id ? prev.filter((u) => u.id !== user.id) : prev;
              return withoutOld.some((u) => u.id === activePeerUid)
                ? withoutOld.map((u) => (u.id === activePeerUid ? repairedPeerProfile : u))
                : [repairedPeerProfile, ...withoutOld];
            });

            const wasAlreadyFriend =
              !recentlyRemovedFriendIdsRef.current.has(user.id) &&
              !recentlyRemovedFriendIdsRef.current.has(activePeerUid) &&
              (currentUser.acceptedContactIds.includes(user.id) ||
                currentUser.acceptedContactIds.includes(activePeerUid) ||
                (currentUser.friends || []).includes(user.id) ||
                (currentUser.friends || []).includes(activePeerUid) ||
                savedFriends.some(
                  (f) =>
                    f.id === user.id ||
                    f.friendId === user.id ||
                    f.id === activePeerUid ||
                    f.friendId === activePeerUid
                ));

            if (wasAlreadyFriend) {
              if (activePeerUid !== user.id) {
                setSavedFriends((prev) => {
                  const filtered = prev.filter((f) => f.id !== user.id && f.id !== activePeerUid);
                  const existingOld = prev.find((f) => f.id === user.id || f.id === activePeerUid);
                  const nextList = [
                    {
                      id: activePeerUid,
                      friendId: activePeerUid,
                      name: resolvedName,
                      handle: activeProfile?.username || existingOld?.handle || '',
                      school: activeProfile?.schoolName || existingOld?.school || resolvedSchool,
                      avatar: resolvedPeerAvatar,
                      lastMessage: existingOld?.lastMessage || '',
                      lastTimestamp: existingOld?.lastTimestamp || Date.now(),
                    },
                    ...filtered,
                  ];
                  writeSavedFriends(currentUser.id, nextList);
                  return nextList;
                });
              }

              updateCurrentUser((u) => ({
                ...u,
                acceptedContactIds: Array.from(
                  new Set([
                    ...u.acceptedContactIds.filter((id) => id !== user.id || id === activePeerUid),
                    activePeerUid,
                  ])
                ),
              }));
              recordSavedFriend({
                id: activePeerUid,
                friendId: activePeerUid,
                name: resolvedName,
                handle: activeProfile?.username || user.username || '',
                school: activeProfile?.schoolName || resolvedSchool,
                avatar: resolvedPeerAvatar,
                lastTimestamp: Date.now(),
              });
              syncCloudContactEdge(activePeerUid, 'accepted').catch(() => {});
            }
          }

          if (cloudThreadId && cloudThreadId !== immediateChatId) {
            const repairedThread: PrivateChatThread = {
              id: cloudThreadId,
              participantIds: [currentUser.id, activePeerUid],
              messages: [],
              unreadCount: 0,
              updatedAtMs: Date.now(),
            };
            setPrivateChats((prev) =>
              prev.some((c) => c.id === cloudThreadId)
                ? prev
                : sortPrivateThreadsNewestFirst([repairedThread, ...prev])
            );
            // Switch active view only if user is still viewing the initial thread we just opened
            if (openPrivateChatIdRef.current === immediateChatId) {
              openPrivateChatIdRef.current = cloudThreadId;
              setRequestedChatId(cloudThreadId);
              setOpenCloudThreadId(cloudThreadId);
            }
            return;
          }

          if (cloudThreadId && isSharedCloudChatId(cloudThreadId)) {
            setOpenCloudThreadId(cloudThreadId);
            return;
          }

          // Fallback to legacy server thread API only if cloud thread creation didn't succeed
          if (authSessionToken) {
            const res = await fetch('/api/chats/thread', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authSessionToken}`,
              },
              body: JSON.stringify({ peerUserId: activePeerUid }),
            });
            const data = (await res.json().catch(() => ({}))) as {
              thread?: PrivateChatThread;
            };
            if (res.ok && data.thread) {
              setPrivateChats((prev) =>
                prev.some((c) => c.id === data.thread!.id) ? prev : [data.thread!, ...prev]
              );
              if (openPrivateChatIdRef.current === immediateChatId) {
                openPrivateChatIdRef.current = data.thread.id;
                setRequestedChatId(data.thread.id);
              }
            }
          }
        } catch {
          // Chat is already open locally; ignore transient background sync errors
        }
      })();
      return;
    }

    const isAlreadyFriendDiscovery =
      currentUser.acceptedContactIds.includes(user.id) ||
      (currentUser.friends || []).includes(user.id) ||
      savedFriends.some((f) => f.id === user.id || f.friendId === user.id);

    const userEmailKey = canonicalEmailKey(user.email);
    const userPhoneKey = canonicalPhoneMatchKey(user.phone);
    const matchesUserIdentity = (candidateId?: string): boolean => {
      if (!candidateId) return false;
      if (candidateId === user.id || (user.uid && candidateId === user.uid)) return true;
      const cand = directoryUsersRef.current.find((u) => u.id === candidateId);
      if (!cand) return false;
      const candEmail = canonicalEmailKey(cand.email);
      const candPhone = canonicalPhoneMatchKey(cand.phone);
      return Boolean(
        (userEmailKey && candEmail && candEmail === userEmailKey) ||
          (userPhoneKey && candPhone && candPhone === userPhoneKey)
      );
    };

    const existingFriendByIdentity =
      isAlreadyFriendDiscovery ||
      Array.from(
        new Set<string>([
          ...currentUser.acceptedContactIds,
          ...(currentUser.friends || []),
          ...savedFriends.map((f) => f.friendId || f.id).filter(Boolean),
        ])
      ).some(matchesUserIdentity);

    if (existingFriendByIdentity) {
      const existingThread = privateChats.find(
        (c) =>
          c.participantIds.includes(currentUser.id) &&
          c.participantIds.some((pid) => pid !== currentUser.id && matchesUserIdentity(pid))
      );
      if (!popiaBlocked) {
        const canonicalTargetId =
          existingThread?.id ||
          buildSharedChatId(myFbUid || currentUser.id, user.uid || user.id) ||
          `chat-${user.id}`;
        setActiveTab('chats');
        setRequestedChatId(canonicalTargetId);
        navigate('/chats', true);
      } else {
        showToast(`You are already friends with ${user.name}.`);
      }
      return;
    }

    const incomingPending = contactRequests.find(
      (r) =>
        matchesUserIdentity(r.fromUserId) &&
        (r.toUserId === currentUser.id || (myFbUid && r.toUserId === myFbUid)) &&
        r.status === 'pending'
    );
    if (incomingPending) {
      await handleRespondContactRequest(incomingPending.id, 'accepted');
      return;
    }

    const outgoingPending = contactRequests.some(
      (r) =>
        (r.fromUserId === currentUser.id || (myFbUid && r.fromUserId === myFbUid)) &&
        matchesUserIdentity(r.toUserId) &&
        r.status === 'pending' &&
        (r.source === 'firestore' || !cloudFriendRequestsReady)
    );
    if (outgoingPending) {
      showToast(`Friend request already sent to ${user.name}.`);
      return;
    }

    // Write real document to shared Firestore friendRequests collection when signed in to Firebase
    if (cloudAuthState.firebaseUser) {
      const cloudResult = await sendCloudFriendRequest({
        receiverId: user.uid || user.id,
        senderName: currentUser.name,
        senderSchool: currentUser.schoolName || '',
        receiverEmail: user.email || '',
        receiverPhone: user.phone || '',
      });
      if (cloudResult.ok) {
        const mapped = mapCloudFriendRequestToContactRequest(cloudResult.request);
        setContactRequests((prev) =>
          prev.some((r) => r.id === mapped.id)
            ? prev.map((r) => (r.id === mapped.id ? { ...mapped, fromUserId: currentUser.id } : r))
            : [{ ...mapped, fromUserId: currentUser.id }, ...prev]
        );
        showToast(`Friend request sent to ${user.name}!`);
        return;
      }
      if (cloudResult.reason === 'already_pending' && cloudResult.request) {
        const mapped = mapCloudFriendRequestToContactRequest(cloudResult.request);
        setContactRequests((prev) =>
          prev.some((r) => r.id === mapped.id)
            ? prev.map((r) => (r.id === mapped.id ? { ...mapped, fromUserId: currentUser.id } : r))
            : [{ ...mapped, fromUserId: currentUser.id }, ...prev]
        );
        showToast(`Friend request already sent to ${user.name}.`);
        return;
      }
      if (cloudResult.reason === 'incoming_pending' && cloudResult.request) {
        const mapped = mapCloudFriendRequestToContactRequest(cloudResult.request);
        setContactRequests((prev) =>
          prev.some((r) => r.id === mapped.id)
            ? prev
            : [{ ...mapped, toUserId: currentUser.id }, ...prev]
        );
        showToast(`${user.name} has already sent you a friend request!`);
        return;
      }
      if (cloudResult.reason === 'already_friends') {
        showToast(`You are already friends with ${user.name}.`);
        return;
      }
      showToast(cloudResult.error || `Could not send friend request to ${user.name}.`);
      return;
    }

    if (!authSessionToken) {
      showToast('Connect Cloud Sync in Profile to send real-time friend requests.');
      return;
    }

    const res = await fetch('/api/users/connect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({ toUserId: user.id }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      contactRequest?: ContactRequest;
    };
    if (!res.ok) {
      if (
        res.status === 404 &&
        cloudConnected &&
        (user.isCloudUser || cloudDirectoryIdsRef.current.has(user.id))
      ) {
        createLocalOrCloudPendingFriendRequest(user);
        return;
      }
      showToast(data.error || `Could not connect with ${user.name}.`);
      return;
    }
    if (data.contactRequest) {
      setContactRequests((prev) =>
        prev.some((r) => r.id === data.contactRequest!.id)
          ? prev
          : [data.contactRequest!, ...prev]
      );
    }
    showToast(`Friend request sent to ${user.name}!`);
  };

  const handleRemoveFriend = async (userId: string) => {
    if (!userId || userId === currentUser.id) return;
    const friendProfile = directoryUsers.find((u) => u.id === userId);
    const friendName = friendProfile?.fullName || friendProfile?.name || 'Member';
    const myFbUid = cloudAuthState.firebaseUser?.uid || firebaseUidRef.current || '';

    // Persist immediately in ref, state, and localStorage so reloads never re-hydrate
    recentlyRemovedFriendIdsRef.current.add(userId);
    const nextRemovedIds = addRemovedFriendId(currentUser.id, userId);
    setRemovedFriendIds(nextRemovedIds);
    const updatedSaved = removeSavedFriend(currentUser.id, userId);
    setSavedFriends(updatedSaved);
    updateCurrentUser((u) => ({
      ...u,
      acceptedContactIds: u.acceptedContactIds.filter((id) => id !== userId),
      friends: (u.friends || []).filter((id) => id !== userId),
    }));
    setContactRequests((prev) =>
      prev.filter((r) => {
        if (r.status !== 'accepted') return true;
        const isMeFrom = r.fromUserId === currentUser.id || (Boolean(myFbUid) && r.fromUserId === myFbUid);
        const isMeTo = r.toUserId === currentUser.id || (Boolean(myFbUid) && r.toUserId === myFbUid);
        return !((isMeFrom && r.toUserId === userId) || (isMeTo && r.fromUserId === userId));
      })
    );

    if (cloudAuthState.firebaseUser && !cloudAuthState.firebaseUser.isAnonymous) {
      const res = await removeCloudFriend(userId);
      if (!res.ok) {
        showToast(res.error || 'Removed locally; could not finish syncing removal to cloud.');
        return;
      }
    }

    showToast(`${friendName} removed from your friends list. Chat history was kept.`);
  };

  const handleBlockUser = async (userId: string) => {
    if (!userId || userId === currentUser.id) return;
    const targetProfile = directoryUsers.find((u) => u.id === userId);
    let serverBlockedIds: string[] | undefined;
    let serverBlockedUsers: DiscoveryUser[] | undefined;

    if (cloudAuthState.firebaseUser && !cloudAuthState.firebaseUser.isAnonymous) {
      const cloudRes = await blockCloudUser(userId);
      if (!cloudRes.ok && !authSessionToken) {
        showToast(cloudRes.error || 'Could not block member.');
        return;
      }
    }

    if (authSessionToken) {
      const res = await fetch('/api/users/block', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({ targetUserId: userId }),
      }).catch(() => null);
      if (res) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          blockedUserIds?: string[];
          blockedUsers?: DiscoveryUser[];
        };
        if (res.ok) {
          serverBlockedIds = data.blockedUserIds;
          serverBlockedUsers = data.blockedUsers;
        } else if (!cloudAuthState.firebaseUser) {
          showToast(data.error || 'Could not block member.');
          return;
        }
      }
    }

    // End any active voice/video call with the blocked user immediately
    if (callSessionRef.current?.peerUserId === userId) {
      stopAllCallTones();
      stopIncomingCallRingtone();
      cleanupCallMedia();
      if (activeCloudCallIdRef.current) {
        void updateCloudCallSessionStatus(activeCloudCallIdRef.current, 'ended').catch(() => {});
      }
      setCallSession(null);
    }

    blockedUserIdsRef.current.add(userId);
    if (Array.isArray(serverBlockedUsers)) {
      setBlockedUsers(serverBlockedUsers);
    } else if (targetProfile) {
      setBlockedUsers((prev) =>
        prev.some((b) => b.id === userId)
          ? prev
          : [
              ...prev,
              {
                id: targetProfile.id,
                name: targetProfile.fullName || targetProfile.name,
                fullName: targetProfile.fullName || targetProfile.name,
                username: targetProfile.username || '',
                accountKind: 'public',
                role: targetProfile.role,
                schoolName: targetProfile.schoolName || '',
                avatarKey: targetProfile.avatarKey || 'avatar-parent',
                isOnline: false,
                lastSeen: '',
              },
            ]
      );
    }
    updateCurrentUser((u) => ({
      ...u,
      blockedUserIds: Array.from(
        new Set([...(serverBlockedIds || u.blockedUserIds), userId])
      ),
      acceptedContactIds: u.acceptedContactIds.filter((id) => id !== userId),
      friends: (u.friends || []).filter((id) => id !== userId),
    }));
    setContactRequests((prev) =>
      prev.filter((r) => r.fromUserId !== userId && r.toUserId !== userId)
    );
    setStatuses((prev) => prev.filter((s) => s.ownerId !== userId));
    showToast('Member blocked. Messages, calls, online status, and friend requests are disabled.');
  };

  const handleUnblockUser = async (userId: string) => {
    if (!userId) return;
    let serverBlockedIds: string[] | undefined;
    let serverBlockedUsers: DiscoveryUser[] | undefined;

    if (cloudAuthState.firebaseUser && !cloudAuthState.firebaseUser.isAnonymous) {
      const cloudRes = await unblockCloudUser(userId);
      if (!cloudRes.ok && !authSessionToken) {
        showToast(cloudRes.error || 'Could not unblock member.');
        return;
      }
    }

    if (authSessionToken) {
      const res = await fetch('/api/users/unblock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({ targetUserId: userId }),
      }).catch(() => null);
      if (res) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          blockedUserIds?: string[];
          blockedUsers?: DiscoveryUser[];
        };
        if (res.ok) {
          serverBlockedIds = data.blockedUserIds;
          serverBlockedUsers = data.blockedUsers;
        } else if (!cloudAuthState.firebaseUser) {
          showToast(data.error || 'Could not unblock member.');
          return;
        }
      }
    }

    blockedUserIdsRef.current.delete(userId);
    if (Array.isArray(serverBlockedUsers)) {
      setBlockedUsers(serverBlockedUsers);
    } else {
      setBlockedUsers((prev) => prev.filter((b) => b.id !== userId));
    }
    updateCurrentUser((u) => ({
      ...u,
      blockedUserIds: (serverBlockedIds || u.blockedUserIds).filter((id) => id !== userId),
    }));
    if (authSessionToken) {
      void loadLiveSocialData(authSessionToken, currentUser.id);
    }
    showToast('Member unblocked.');
  };

  const handleAddGroupMember = async (groupId: string, memberId: string) => {
    if (!authSessionToken) {
      showToast('Please sign in first to add members.');
      return;
    }
    const res = await fetch(`/api/groups/${encodeURIComponent(groupId)}/add-member`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({ memberId }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      group?: CommunityGroup;
      addedUser?: DiscoveryUser;
      error?: string;
    };
    if (!res.ok || !data.group) {
      showToast(data.error || 'Could not add member to group.');
      return;
    }
    if (data.addedUser) {
      const added = data.addedUser;
      setDirectoryUsers((prev) => {
        const existing = prev.find((u) => u.id === added.id);
        const nextProfile = discoveryToUserProfile(added, existing, currentUser.id);
        return existing
          ? prev.map((u) => (u.id === added.id ? nextProfile : u))
          : [nextProfile, ...prev];
      });
    }
    setGroups((prev) => prev.map((g) => (g.id === groupId ? data.group! : g)));
    showToast(`Added ${data.addedUser?.name || 'member'} to group.`);
  };

  const handleRemoveGroupMember = async (groupId: string, memberId: string) => {
    const member = directoryUsers.find((u) => u.id === memberId);
    if (authSessionToken) {
      const res = await fetch(`/api/groups/${encodeURIComponent(groupId)}/remove-member`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({ memberId }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(data.error || 'Could not remove member from group.');
        return;
      }
    }
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? { ...g, memberIds: g.memberIds.filter((id) => id !== memberId) }
          : g
      )
    );
    showToast(`Removed ${member?.name || 'member'} from group.`);
  };

  const handleToggleHideOnline = async () => {
    const next = !currentUser.hideOnlineStatus;
    updateCurrentUser((u) => ({ ...u, hideOnlineStatus: next }));
    if (cloudConnected) {
      updateCloudPresence(!next, next).catch(() => {});
    }
    if (authSessionToken) {
      fetch('/api/users/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({ hideOnlineStatus: next }),
      }).catch(() => {});
    }
    showToast(
      next
        ? 'Online status hidden. Others cannot see you online and you will not see theirs.'
        : 'Online status visible to accepted contacts.'
    );
  };

  const handleSubmitReport = (reason: string) => {
    if (!reportTarget) return;
    setReports((prev) => [
      {
        id: `rep-${Date.now()}`,
        targetType: reportTarget.targetType,
        targetId: reportTarget.targetId,
        targetTitle: reportTarget.targetTitle,
        reason,
        reportedBy: currentUser.name,
        createdAt: 'Just now',
        status: 'Pending Review',
      },
      ...prev,
    ]);
    setReportTarget(null);
    showToast('Report submitted to SchoolStage Moderators & School Admin.');
  };

  const handleApproveOriginalPost = (postId: string) => {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, isFlaggedForReview: false, isVerifiedOriginal: true } : p
      )
    );
    showToast('Approved and badged as Verified Original Content.');
  };

  const handleRejectPost = (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    showToast('Flagged fake/edited content permanently removed.');
  };

  const handleResolveReport = (
    reportId: string,
    resolution: 'Approved Original' | 'Removed / Resolved'
  ) => {
    setReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, status: resolution } : r))
    );
    showToast(`Report marked: ${resolution}`);
  };

  const hasSession = isAuthenticated && Boolean(authSessionToken || currentUserId);
  const isVerifiedOrgUser =
    currentUser.accountKind === 'org' && Boolean(currentUser.verifiedOrgEmail);

  const handleQrScannedResult = async (rawDecoded: string) => {
    const trimmed = (rawDecoded || '').trim();
    if (!trimmed) return;

    let inviteCode = '';
    let pageHint = '';
    let orgHint = '';
    let rawQuery = trimmed;

    try {
      const parsedUrl = new URL(
        trimmed.startsWith('http') ? trimmed : `https://schoolstages.org/${trimmed.replace(/^\/+/, '')}`
      );
      const qInvite = parsedUrl.searchParams.get('invite') || '';
      const qPage = parsedUrl.searchParams.get('page') || parsedUrl.searchParams.get('school') || '';
      const qOrg = parsedUrl.searchParams.get('org') || '';
      if (qInvite) inviteCode = qInvite.trim();
      if (qPage) pageHint = qPage.trim();
      if (qOrg) orgHint = qOrg.trim();
      const joinMatch = parsedUrl.pathname.match(/^\/join\/([^/]+)/i);
      if (joinMatch?.[1]) {
        inviteCode = decodeURIComponent(joinMatch[1]).trim();
      }
      if (
        parsedUrl.hostname.toLowerCase().includes('schoolstage') &&
        !inviteCode &&
        !pageHint &&
        !orgHint &&
        (parsedUrl.pathname === '/' || parsedUrl.pathname === '')
      ) {
        showToast('SchoolStage Official QR verified! Invite or add friends in Find Friends.');
        setActiveTab('find-friends');
        navigate('/find-friends');
        return;
      }
      rawQuery = inviteCode || pageHint || orgHint || trimmed;
    } catch {
      rawQuery = trimmed;
    }

    const lowered = rawQuery.toLowerCase();

    // 1. Check Official School / Organization Pages first
    const matchedCloudPage = cloudOfficialPages.find(
      (pg) =>
        pg.id.toLowerCase() === lowered ||
        pg.name.toLowerCase() === lowered ||
        pg.name.toLowerCase().includes(lowered)
    );
    const matchedSchool = schools.find(
      (s) =>
        s.id.toLowerCase() === lowered ||
        s.name.toLowerCase() === lowered ||
        s.name.toLowerCase().includes(lowered)
    );
    if (matchedCloudPage || matchedSchool || pageHint || orgHint) {
      setActiveTab('updates');
      markAllFollowedPageUpdatesRead();
      navigate('/updates');
      const label = matchedCloudPage?.name || matchedSchool?.name || pageHint || orgHint;
      showToast(`Opened Official Pages for ${label}.`);
      return;
    }

    // 2. Check registered members locally by inviteCode, id, username, or +27 phone
    const normalizedPhone = normalizePhonePlus27(rawQuery);
    const matchedMember = directoryUsers.find((u) => {
      if (u.id === currentUser.id) return false;
      if (u.inviteCode && u.inviteCode.toLowerCase() === lowered) return true;
      if (u.id.toLowerCase() === lowered) return true;
      if (u.username && u.username.toLowerCase() === lowered) return true;
      if (normalizedPhone && normalizePhonePlus27(u.phone) === normalizedPhone) return true;
      return false;
    });

    if (matchedMember) {
      await handleConnectDiscoveryUser(
        {
          id: matchedMember.id,
          name: matchedMember.name,
          username: matchedMember.username || '',
          accountKind: matchedMember.accountKind || 'public',
          role: matchedMember.role,
          phone: matchedMember.phone,
          schoolName: matchedMember.schoolName,
          educationLevel: matchedMember.educationLevel,
          graduationYear: matchedMember.graduationYear,
          educationHistory: matchedMember.educationHistory,
          avatarKey: matchedMember.avatarKey,
          isUnder18: Boolean(matchedMember.isUnder18),
          isVerifiedAdult: matchedMember.isVerifiedAdult ?? true,
          isOnline: matchedMember.isOnline,
          lastSeen: matchedMember.lastSeen || (matchedMember.isOnline ? 'Online now' : 'Offline'),
        },
        true
      );
      return;
    }

    // 3. Query server directory if online & authenticated
    if (authSessionToken) {
      try {
        const res = await fetch(
          `/api/users/search?q=${encodeURIComponent(normalizedPhone || rawQuery)}`,
          { headers: { Authorization: `Bearer ${authSessionToken}` } }
        );
        if (res.ok) {
          const data = (await res.json()) as { users?: DiscoveryUser[] };
          const hit = (data.users || []).find((u) => u.id !== currentUser.id);
          if (hit) {
            await handleConnectDiscoveryUser(hit, true);
            return;
          }
        }
      } catch {
        // ignore network error
      }
    }

    setActiveTab('find-friends');
    navigate('/find-friends');
    showToast(`QR code scanned: ${rawQuery}. Search or invite in Find Friends.`);
  };

  useEffect(() => {
    if (!hasSession) return;
    const chatParam = routeState.chatParam;
    if (chatParam && handledInitialChatParamRef.current !== chatParam) {
      handledInitialChatParamRef.current = chatParam;
      setActiveTab('chats');
      setRequestedChatId(chatParam);
      navigate('/chats', true);
      return;
    }
    const schoolPathId = routeState.schoolPathId;
    if (schoolPathId && handledInitialSchoolPathRef.current !== schoolPathId) {
      handledInitialSchoolPathRef.current = schoolPathId;
      setRequestedPageId(schoolPathId);
      setActiveTab('pages');
    }
  }, [hasSession, routeState.chatParam, routeState.schoolPathId]);

  useEffect(() => {
    if (!hasSession) return;
    const key = routeState.inviteParam || routeState.pageParam;
    if (!key || handledInitialInviteRef.current === key) return;
    handledInitialInviteRef.current = key;
    void handleQrScannedResult(
      routeState.inviteParam
        ? `?invite=${encodeURIComponent(routeState.inviteParam)}`
        : `?page=${encodeURIComponent(routeState.pageParam || '')}`
    );
  }, [hasSession, routeState.inviteParam, routeState.pageParam]);

  const isAuthPageRoute =
    routeState.pathname === '/join' ||
    routeState.pathname === '/register' ||
    routeState.pathname === '/login';

  // Enforce route guard:
  // - While auto-restoring schoolstage_session_user, hold briefly before redirecting
  // - Devices with Optional App Lock ON stay on SmartUnlockScreen
  // - Authenticated sessions on /, /dashboard, or /login go directly into Chats (/chats)
  useEffect(() => {
    if (restoringSession) return;
    if (!hasSession) {
      if (rememberedDevice?.appLockEnabled) {
        return;
      }
      if (!isAuthPageRoute) {
        if (routeState.orgParam) {
          navigate(`/join?org=${encodeURIComponent(routeState.orgParam)}`, true);
        } else {
          if (routeState.pathname !== '/') {
            setRedirectedFromProtected(true);
          }
          navigate('/login', true);
        }
      }
    } else if (
      routeState.pathname === '/' ||
      routeState.pathname === '/dashboard' ||
      routeState.pathname === '/login' ||
      routeState.pathname === '/join' ||
      routeState.pathname === '/register'
    ) {
      setActiveTab('chats');
      navigate('/chats', true);
    }
  }, [
    restoringSession,
    hasSession,
    rememberedDevice,
    routeState.pathname,
    routeState.orgParam,
    isAuthPageRoute,
  ]);

  if (restoringSession) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6 gap-3">
        <div className="w-10 h-10 rounded-full border-2 border-[#0E1F3D] border-t-[#D4AF37] animate-spin" />
        <p className="text-xs font-semibold text-[#0E1F3D]">Loading your Chats…</p>
      </div>
    );
  }

  if (!hasSession && rememberedDevice && rememberedDevice.appLockEnabled) {
    return (
      <>
        <PWAInstallBanner onToast={showToast} />
        <SmartUnlockScreen
          deviceSession={rememberedDevice}
          languageLabel={activeLang.nativeName}
          onOpenLanguagePicker={() => setLanguagePickerOpen(true)}
          onAuthenticated={handleOrgAuthenticated}
          onPublicAuthenticated={handlePublicAuthenticated}
          onOfflineLocalUnlock={handleOfflineLocalUnlock}
          onSwitchAccount={handleSignOut}
          onDeviceStale={() => {
            clearRememberedDevice();
            setRememberedDevice(null);
            navigate('/login', true);
          }}
          onDeviceSynced={(synced) => setRememberedDevice(synced)}
          onToast={showToast}
        />

        <LanguagePickerModal
          isOpen={languagePickerOpen}
          onClose={() => setLanguagePickerOpen(false)}
          currentLangCode={languageCode}
          onSelectLanguage={(code) => {
            setLanguageCode(code);
            const info = getLanguageByCode(code);
            showToast(`${t.chooseLanguage}: ${info.nativeName} (${info.englishName})`);
          }}
          t={t}
        />
        {toastMsg && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#0E1F3D] text-white border border-[#D4AF37] text-xs font-semibold shadow-xl max-w-[90vw] text-center">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  const shouldShowOrgAuthShell = !hasSession;

  if (shouldShowOrgAuthShell) {
    const activeAuthRoute: '/join' | '/register' | '/login' =
      routeState.pathname === '/join'
        ? '/join'
        : routeState.pathname === '/register'
        ? '/register'
        : '/login';

    return (
      <>
        <PWAInstallBanner onToast={showToast} />
        <OrgAuthLayout
          activeRoute={activeAuthRoute}
          currentOrgCode={routeState.orgParam || undefined}
          communityStats={communityStats}
          languageLabel={activeLang.nativeName}
          onOpenLanguagePicker={() => setLanguagePickerOpen(true)}
          onNavigate={(path) => navigate(path)}
        >
          {activeAuthRoute === '/join' && (
            <JoinOrgPage
              orgCodeParam={routeState.orgParam}
              onNavigate={(path) => navigate(path)}
            />
          )}

          {activeAuthRoute === '/register' && (
            <RegisterOrgPage
              orgCodeParam={routeState.orgParam}
              onNavigate={(path) => navigate(path)}
              onAuthenticated={handleOrgAuthenticated}
              onToast={showToast}
            />
          )}

          {activeAuthRoute === '/login' && (
            <LoginOrgPage
              initialEmail={routeState.emailParam}
              magicEmail={routeState.magicEmailParam}
              magicToken={routeState.magicTokenParam}
              redirectedFromProtected={redirectedFromProtected}
              savedRawIds={recentFingerprintRawIds}
              cloudConnected={cloudConnected}
              cloudUserEmail={cloudUserEmail}
              onConnectCloudSync={handleConnectCloudSync}
              onNavigate={(path) => navigate(path)}
              onAuthenticated={handleOrgAuthenticated}
              onPublicAuthenticated={handlePublicAuthenticated}
              onToast={showToast}
            />
          )}

          {hasSession && isAuthPageRoute && (
            <div className="bg-white rounded-2xl border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>
                  Signed in as {currentUser.name}{' '}
                  {currentUser.organizationName
                    ? `(${currentUser.organizationName})`
                    : '(Member)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('chats');
                  navigate('/chats');
                }}
                className="min-h-[38px] px-4 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold"
              >
                Continue to Chats
              </button>
            </div>
          )}
        </OrgAuthLayout>

        <LanguagePickerModal
          isOpen={languagePickerOpen}
          onClose={() => setLanguagePickerOpen(false)}
          currentLangCode={languageCode}
          onSelectLanguage={(code) => {
            setLanguageCode(code);
            const info = getLanguageByCode(code);
            showToast(`${t.chooseLanguage}: ${info.nativeName} (${info.englishName})`);
          }}
          t={t}
        />
        {toastMsg && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#0E1F3D] text-white border border-[#D4AF37] text-xs font-semibold shadow-xl max-w-[90vw] text-center">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  const followedPageAlerts: AppAlert[] = pageNotifications.map((n) => ({
    id: `followed-${n.id}`,
    kind: 'headline',
    title: `FOLLOWING ${n.organizationType.toUpperCase()} · ${n.organizationName}`,
    body: n.previewText,
    timestamp: n.createdAt,
    read: n.read,
    schoolId: n.pageId,
  }));

  const pendingIncomingFriendRequests = contactRequests.filter(
    (r) => r.toUserId === currentUser.id && r.status === 'pending'
  );
  const friendRequestAlerts: AppAlert[] = pendingIncomingFriendRequests.map((req) => {
    const sender = directoryUsers.find((u) => u.id === req.fromUserId);
    const displayName = req.senderName || sender?.name || 'SchoolStage Member';
    const displaySchool = req.senderSchool || sender?.schoolName || '';
    return {
      id: `freq-alert-${req.id}`,
      kind: 'invite',
      title: `${displayName} sent a friend request`,
      body: displaySchool
        ? `${displaySchool} · Open Find Friends to Accept or Decline.`
        : 'Open Find Friends to Accept or Decline.',
      timestamp: req.createdAt || 'Just now',
      read: false,
      actorUserId: req.fromUserId,
      requestId: req.id,
    };
  });

  const visibleAlerts = [
    ...friendRequestAlerts,
    ...followedPageAlerts,
    ...alerts.filter(
      (a) => !a.actorUserId || !currentUser.blockedUserIds.includes(a.actorUserId)
    ),
  ];
  const unreadAlertsCount = visibleAlerts.filter((a) => !a.read).length;
  const unreadPrivateChatsCount = privateChats
    .filter(
      (c) =>
        c.participantIds.includes(currentUser.id) &&
        !c.participantIds.some((pid) => currentUser.blockedUserIds.includes(pid))
    )
    .reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const flaggedPosts = posts.filter((p) => p.isFlaggedForReview);
  const pendingReportsCount =
    flaggedPosts.length + reports.filter((r) => r.status === 'Pending Review').length;

  const unreadPagePostKeySet = new Set<string>();
  for (const n of pageNotifications) {
    if (!n.read) {
      unreadPagePostKeySet.add(n.postId || n.id);
    }
  }
  const seenCloudPostSet = new Set(seenCloudPagePostIds);
  const followedCloudPageSet = new Set(cloudFollowedPageIds);
  for (const post of cloudOfficialPosts) {
    if (followedCloudPageSet.has(post.pageId) && !seenCloudPostSet.has(post.id)) {
      unreadPagePostKeySet.add(post.id);
    }
  }
  const unreadPageNotificationsCount = unreadPagePostKeySet.size;
  const unreadChatsAndMissedCount = unreadPrivateChatsCount + missedCalls.length;

  const headerSecondaryItems: {
    id: MainTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'chats', label: 'Chats', Icon: MessageSquareHeart },
    { id: 'updates', label: 'Updates / Pages', Icon: Megaphone },
    { id: 'find-friends', label: 'Find Friends', Icon: Search },
    { id: 'status', label: 'Status', Icon: Clock },
  ];

  const bottomNavItems: {
    id: MainTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'chats', label: 'Chats', Icon: MessageCircle },
    { id: 'updates', label: 'Updates', Icon: Megaphone },
    { id: 'find-friends', label: 'Find Friends', Icon: Search },
    { id: 'profile', label: 'Profile', Icon: User },
  ];

  const isChatsSectionTab =
    activeTab === 'chats' ||
    activeTab === 'find-friends' ||
    activeTab === 'people' ||
    activeTab === 'contacts' ||
    activeTab === 'same-school';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <PWAInstallBanner onToast={showToast} />
      {/* Compact Sticky Top Header Bar (54px) */}
      <header className="sticky top-0 z-40 h-[54px] bg-[#0E1F3D] text-white border-b border-[#D4AF37]/40 px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/icons/playstore-icon-512.png"
            alt="SchoolStage badge"
            className="w-9 h-9 rounded-xl object-cover border border-[#D4AF37] shrink-0"
          />
          <div className="min-w-0">
            <span className="font-display font-bold text-base sm:text-lg leading-none block truncate">
              SchoolStage
            </span>
            <span className="text-[9px] sm:text-[10px] font-bold tracking-widest text-[#D4AF37] block leading-none mt-1 truncate">
              {t.subtitle}
            </span>
          </div>
        </div>

        {/* Desktop Secondary Nav: Chats, Updates / Pages, Find Friends, Status */}
        <nav className="hidden md:flex items-center gap-5 text-sm font-semibold">
          {headerSecondaryItems.map((item) => {
            const isItemActive =
              activeTab === item.id ||
              (item.id === 'updates' && activeTab === 'pages') ||
              (item.id === 'find-friends' &&
                (activeTab === 'people' ||
                  activeTab === 'contacts' ||
                  activeTab === 'same-school'));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const alreadyOnChats = activeTab === 'chats' && item.id === 'chats';
                  setActiveTab(item.id);
                  if (alreadyOnChats) {
                    setChatResetSignal((n) => n + 1);
                  }
                  if (item.id === 'updates') {
                    markAllFollowedPageUpdatesRead();
                  }
                  navigate(TAB_TO_PATH[item.id]);
                }}
                className={`py-1.5 px-1 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isItemActive
                    ? 'text-[#D4AF37] border-b-2 border-[#D4AF37]'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                <item.Icon className="w-4 h-4" />
                <span>{item.label}</span>
                {item.id === 'chats' && unreadChatsAndMissedCount > 0 && (
                  <span
                    className={`min-w-[18px] h-[18px] px-1 rounded-md text-white text-[10px] font-bold flex items-center justify-center ${
                      missedCalls.length > 0 ? 'bg-rose-600' : 'bg-emerald-600'
                    }`}
                  >
                    {unreadChatsAndMissedCount > 99 ? '99+' : unreadChatsAndMissedCount}
                  </span>
                )}
                {item.id === 'updates' && unreadPageNotificationsCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-md bg-rose-600 text-white border border-[#D4AF37] text-[10px] font-bold flex items-center justify-center">
                    {unreadPageNotificationsCount > 99 ? '99+' : unreadPageNotificationsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Header Right Actions: Language, Bell, QR Code, Profile, Log Out */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setLanguagePickerOpen(true)}
            className="min-h-[40px] px-2 rounded-xl hover:bg-white/10 border border-white/15 flex items-center gap-1 text-xs font-bold text-white"
            aria-label="Choose World Language"
            title={t.allWorldLanguages}
          >
            <Globe className="w-4 h-4 text-[#D4AF37]" />
            <span className="uppercase">{activeLang.code}</span>
          </button>

          {(currentUser.role === 'School Admin' || currentUser.role === 'Platform Moderator') && (
            <button
              type="button"
              onClick={() => setModerationOpen(true)}
              className="relative min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl hover:bg-white/10"
              aria-label="Moderation Queue"
              title="Media Integrity & Safety Queue"
            >
              <ShieldAlert className="w-5 h-5 text-amber-300" />
              {pendingReportsCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-[#0E1F3D] text-[10px] font-bold flex items-center justify-center">
                  {pendingReportsCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setAlertsOpen(true)}
            className="relative min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl hover:bg-white/10"
            aria-label="Headline News and Front Page Alerts"
          >
            <Bell className="w-5 h-5 text-[#D4AF37]" />
            {unreadAlertsCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D4AF37] text-[#0E1F3D] text-[10px] font-bold flex items-center justify-center">
                {unreadAlertsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openQrModal('scan')}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl hover:bg-white/10"
            aria-label="Scan QR Code"
            title="Scan QR Code"
          >
            <ScanLine className="w-5 h-5 text-[#D4AF37]" />
          </button>

          <button
            type="button"
            onClick={() => openQrModal('share')}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl hover:bg-white/10"
            aria-label="Share App via QR Code"
            title="Share App via QR Code"
          >
            <QrCode className="w-5 h-5 text-white" />
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('profile');
              navigate('/profile');
            }}
            className="relative min-h-[42px] pl-1 pr-1.5 flex items-center gap-1.5 rounded-xl hover:bg-white/10"
            aria-label="Open User Profile & Settings"
          >
            <UserAvatar avatarKey={currentUser.avatarKey} name={currentUser.name} size="xs" />
            {!currentUser.hideOnlineStatus && (
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[#0E1F3D] -ml-3 mt-4" />
            )}
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="min-h-[38px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-bold text-white inline-flex items-center gap-1 shrink-0"
            aria-label="Log Out"
            title="Log Out & Return to /login"
          >
            <LogOut className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Log Out</span>
          </button>
        </div>
      </header>

      {/* Clean Identity, Status & Official Pages Strip */}
      <div className="bg-white border-b border-slate-200 px-3 py-2">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            {isVerifiedOrgUser ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0E1F3D] text-white text-[11px] font-bold">
                {currentUser.organizationType === 'Company' ? (
                  <Building2 className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                ) : (
                  <GraduationCap className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                )}
                <span className="truncate">
                  Verified {currentUser.organizationType || 'Organization'} ·{' '}
                  {currentUser.organizationName}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[#0E1F3D] text-[11px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                <span>
                  {(() => {
                    const combined = `${currentUser.firstName || ''} ${currentUser.surname || ''}`.trim();
                    const candidates = [
                      currentUser.fullName,
                      currentUser.displayName,
                      combined,
                      currentUser.name,
                    ];
                    const realName =
                      candidates
                        .map((v) => (typeof v === 'string' ? v.trim() : ''))
                        .find(
                          (v) =>
                            v &&
                            !v.includes('@') &&
                            v.toLowerCase() !== 'member' &&
                            v.toLowerCase() !== 'schoolstage member'
                        ) || 'Member';
                    return `Signed in as ${realName}${
                      currentUser.schoolName ? ` • ${currentUser.schoolName}` : ''
                    }`;
                  })()}
                </span>
              </span>
            )}

            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
              <span
                className={`w-2 h-2 rounded-full ${
                  currentUser.hideOnlineStatus ? 'bg-slate-400' : 'bg-emerald-500'
                }`}
              />
              <span>{currentUser.hideOnlineStatus ? 'Hidden' : 'Online'}</span>
            </span>

            {currentUser.verifiedOrgEmail && (
              <span className="hidden sm:inline font-mono-tabular text-[11px] text-slate-600 truncate">
                ✓ {currentUser.verifiedOrgEmail}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {!pwaInstall.isInstalled && (
              <button
                type="button"
                onClick={async () => {
                  if (pwaInstall.canInstall) {
                    const outcome = await pwaInstall.install();
                    if (outcome === 'accepted') {
                      showToast('SchoolStage installed on your home screen!');
                      return;
                    }
                    if (outcome === 'dismissed') {
                      showToast('You can install SchoolStage anytime from here or Profile.');
                      return;
                    }
                  }
                  setInstallGuideOpen(true);
                }}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                <Download className="w-3 h-3 shrink-0" />
                <span className="hidden sm:inline">Install SchoolStage App</span>
                <span className="sm:hidden">Install App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setActiveTab('status');
                navigate('/status');
              }}
              className={`md:hidden min-h-[36px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 ${
                activeTab === 'status'
                  ? 'bg-[#0E1F3D] border-[#0E1F3D] text-[#D4AF37]'
                  : 'border-slate-200 text-[#0E1F3D]'
              }`}
            >
              <Clock className="w-3 h-3" />
              <span>Status</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setExtrasMenuOpen((v) => !v)}
                aria-expanded={extrasMenuOpen}
                aria-haspopup="menu"
                className="min-h-[36px] px-3 rounded-lg border border-[#D4AF37]/70 bg-amber-50/70 hover:bg-amber-100/70 text-[11px] font-bold text-[#0E1F3D] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                <Info className="w-3.5 h-3.5 text-[#9A7814]" />
                <span>Extras</span>
                <ChevronDown className="w-3 h-3 text-[#0E1F3D]" />
              </button>
              {extrasMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-60 rounded-2xl bg-white border border-slate-200 shadow-xl py-1.5 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExtrasMenuOpen(false);
                      setAboutSchoolStageOpen(true);
                    }}
                    className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-[#0E1F3D] hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <Info className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    <span>About SchoolStage</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExtrasMenuOpen(false);
                      setProposalInquiryOpen(true);
                    }}
                    className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-[#0E1F3D] hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <Building2 className="w-4 h-4 text-[#9A7814] shrink-0" />
                    <span>Request Partnership Proposal</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExtrasMenuOpen(false);
                      setLanguagePickerOpen(true);
                    }}
                    className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-[#0E1F3D] hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <Globe className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Choose Language ({activeLang.code.toUpperCase()})</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[36px] px-3 rounded-lg border border-slate-200 hover:border-[#0E1F3D] text-[11px] font-bold text-[#0E1F3D] inline-flex items-center gap-1.5 shrink-0"
            >
              <LogOut className="w-3 h-3" />
              <span className="hidden sm:inline">Log Out / Switch Account</span>
              <span className="sm:hidden">Switch</span>
            </button>
          </div>
        </div>
      </div>

      {/* Offline Queue Indicator (only visible when disconnected) */}
      {!isOnline && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-2 text-amber-900">
          <div className="max-w-5xl mx-auto flex items-center justify-center gap-2 text-xs font-semibold">
            <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              You are offline — new messages are queued safely and will sync automatically when you
              reconnect.
            </span>
          </div>
        </div>
      )}

      {/* Notification Permission Prompt (immediately shown after login if permission is not yet granted) */}
      {notificationPerm === 'default' && !dismissedOsAlertPrompt && (
        <div className="bg-[#0E1F3D] text-white border-b border-[#D4AF37]/40 px-3 py-2.5">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <p className="text-[11px] sm:text-xs font-medium text-slate-100 leading-snug">
                Allow notifications so you never miss messages or calls
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={enablingAlerts}
                onClick={async () => {
                  setEnablingAlerts(true);
                  try {
                    await unlockAlertsAudioSession();
                    const res = await requestPushNotificationPermission({
                      authSessionToken,
                      profile: {
                        id: currentUser.id,
                        name: currentUser.name,
                        fullName: currentUser.fullName,
                        displayName: currentUser.displayName,
                        firstName: currentUser.firstName,
                        surname: currentUser.surname,
                        email: currentUser.email,
                        schoolName: currentUser.schoolName,
                        phone: currentUser.phone,
                      },
                    });
                    setNotificationPerm(res.permission);
                    if (res.granted || res.permission === 'unsupported') {
                      showToast(
                        res.fcmToken
                          ? 'Background phone alerts enabled!'
                          : 'Notifications enabled!'
                      );
                    } else if (res.permission === 'denied') {
                      showToast('You can allow notifications anytime in browser site settings.');
                    }
                  } finally {
                    setEnablingAlerts(false);
                  }
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#D4AF37] hover:bg-[#c59f2a] disabled:opacity-60 text-[#0E1F3D] text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span>{enablingAlerts ? 'Allowing…' : 'Allow'}</span>
              </button>
              <button
                type="button"
                aria-label="Dismiss alert prompt"
                onClick={() => {
                  setDismissedOsAlertPrompt(true);
                  try {
                    window.localStorage.setItem('schoolstage_dismissed_os_alert_prompt_v1', '1');
                  } catch {
                    // ignore
                  }
                }}
                className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white/10 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area: Chats stays mounted so members never exit an open chat while browsing Updates, Find Friends, or Profile */}
      <main className="flex-1 pb-[76px]">
        <div className={isChatsSectionTab ? '' : 'hidden'}>
          <ChatsTab
            currentUser={currentUser}
            directoryUsers={directoryUsers}
            suggestedFriends={suggestedFriends}
            blockedUsers={blockedUsers}
            privateChats={privateChats}
            groups={groups}
            contactRequests={contactRequests}
            savedFriends={savedFriends}
            cloudFriendRequestsReady={cloudFriendRequestsReady}
            authSessionToken={authSessionToken}
            cloudConnected={cloudConnected}
            cloudUserEmail={cloudUserEmail}
            onConnectCloudSync={handleConnectCloudSync}
            matchedPhoneContacts={matchedPhoneContacts}
            missedCalls={missedCalls}
            offlineCatchUpSummary={offlineCatchUpSummary}
            onDismissOfflineCatchUp={() => setOfflineCatchUpSummary(null)}
            onOpenUpdates={() => {
              setActiveTab('updates');
              markAllFollowedPageUpdatesRead();
              navigate('/updates');
            }}
            onClearMissedCallsForPeer={handleClearMissedCallsForPeer}
            onContactsMatched={(contacts, matched) => {
              saveCachedDeviceContacts(contacts);
              setMatchedPhoneContacts(matched);
            }}
            sectionMode={
              isChatsSectionTab
                ? (activeTab as 'chats' | 'find-friends' | 'people' | 'contacts' | 'same-school')
                : 'chats'
            }
            isVisible={isChatsSectionTab}
            chatResetSignal={chatResetSignal}
            focusFriendRequestsSignal={focusFriendRequestsSignal}
            requestedChatId={requestedChatId}
            onClearRequestedChat={() => setRequestedChatId(null)}
            requestedGroupId={requestedGroupId}
            onClearRequestedGroup={() => setRequestedGroupId(null)}
            onOpenChatThread={handleOpenChatThread}
            onOpenGroupThread={handleOpenGroupThread}
            onOpenSection={(section) => {
              setActiveTab(section);
              navigate(TAB_TO_PATH[section]);
            }}
            schools={schools}
            onUpdateSchoolName={handleUpdateSchoolName}
            onUpdateEducation={handleUpdateEducation}
            onDismissSuggestedFriend={handleDismissSuggestedFriend}
            onResetDismissedSuggestions={handleResetDismissedSuggestions}
            t={t}
            onSendPrivateMessage={handleSendPrivateMessage}
            onSendGroupMessage={handleSendGroupMessage}
            onForwardMessages={handleForwardMessages}
            onBroadcastTypingStatus={handleBroadcastTypingStatus}
            onDeletePrivateMessage={handleDeletePrivateMessage}
            onClearPrivateChat={handleClearPrivateChat}
            onCreateGroup={handleCreateGroup}
            onRespondContactRequest={handleRespondContactRequest}
            onSendContactRequest={handleSendContactRequest}
            onCancelFriendRequest={handleCancelFriendRequest}
            onConnectDiscoveryUser={handleConnectDiscoveryUser}
            onBlockUser={handleBlockUser}
            onUnblockUser={handleUnblockUser}
            onRemoveFriend={handleRemoveFriend}
            removedFriendIds={removedFriendIds}
            onAddGroupMember={handleAddGroupMember}
            onRemoveGroupMember={handleRemoveGroupMember}
            onToggleHideOnline={handleToggleHideOnline}
            onReportItem={(targetType, targetId, targetTitle) =>
              setReportTarget({ targetType, targetId, targetTitle })
            }
            onStartCall={handleStartCall}
            autoSaveMediaEnabled={autoSaveMedia}
            onOpenQr={(mode = 'share') => openQrModal(mode)}
            onToast={showToast}
          />
        </div>

        {activeTab === 'profile' && (
          <ProfileModal
            isOpen
            inline
            onClose={() => {
              setActiveTab('chats');
              navigate('/chats');
            }}
            currentUser={currentUser}
            communityStats={communityStats}
            schools={schools}
            verifiedPartners={verifiedPartners}
            statuses={statuses}
            directoryUsers={directoryUsers}
            blockedUsers={blockedUsers}
            pendingModerationCount={pendingReportsCount}
            authSessionToken={authSessionToken}
            cloudConnected={cloudConnected}
            cloudUserEmail={cloudUserEmail}
            onConnectCloudSync={handleConnectCloudSync}
            appLockEnabled={Boolean(rememberedDevice?.appLockEnabled)}
            hasAppLockPassword={Boolean(
              rememberedDevice?.hasAppLockPassword || rememberedDevice?.appLockLocalHash
            )}
            registeredFingerprintId={
              rememberedDevice?.registeredFingerprintId ||
              rememberedDevice?.fingerprintRawId ||
              currentUser.fingerprintRawId
            }
            autoSaveMediaEnabled={autoSaveMedia}
            languageCode={languageCode}
            t={t}
            onOpenLanguagePicker={() => setLanguagePickerOpen(true)}
            onUpdateAvatar={async (newKey) => {
              let photoUrl = newKey;
              if (cloudAuthState.firebaseUser) {
                try {
                  photoUrl = await uploadCloudProfilePhoto(newKey, 'profile');
                } catch (error) {
                  showToast(error instanceof Error ? error.message : 'Could not save profile photo.');
                  return;
                }
              }
              updateCurrentUser((u) => {
                const updated = { ...u, avatarKey: photoUrl, photoUrl };
                saveProfileSnapshot(updated);
                return updated;
              });
              if (authSessionToken) {
                fetch('/api/users/profile', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${authSessionToken}`,
                  },
                  body: JSON.stringify({ avatarKey: photoUrl, photoUrl }),
                }).catch(() => {});
              }
              showToast('Profile picture updated across chats & status!');
            }}
            onUpdateCoverPhoto={async (newKey) => {
              if (!cloudAuthState.firebaseUser) {
                showToast('Sign in to Cloud Sync to save a cover photo across devices.');
                return;
              }
              try {
                const coverPhotoUrl = await uploadCloudProfilePhoto(newKey, 'cover');
                updateCurrentUser((u) => {
                  const updated = { ...u, coverPhotoUrl };
                  saveProfileSnapshot(updated);
                  return updated;
                });
              } catch (error) {
                showToast(error instanceof Error ? error.message : 'Could not save cover photo.');
              }
            }}
            onUpdateSchoolName={handleUpdateSchoolName}
            onUpdateEducation={handleUpdateEducation}
            onUpdatePhoneNumber={handleUpdatePhoneNumber}
            onToggleAppLock={handleToggleAppLock}
            onSaveAppLockPassword={handleSaveAppLockPassword}
            onToggleAutoSaveMedia={handleToggleAutoSaveMedia}
            onHardwareFingerprintEnabled={(rawIdBase64) => {
              updateCurrentUser((u) => {
                const updated = {
                  ...u,
                  biometricEnabled: true,
                  hasHardwareCredential: true,
                  fingerprintRawId: rawIdBase64,
                };
                saveProfileSnapshot(updated);
                return updated;
              });
              setRecentFingerprintRawIds([rawIdBase64]);
              updateRememberedDeviceFingerprint(rawIdBase64);
              setRememberedDevice((prev) =>
                prev
                  ? {
                      ...prev,
                      hasFingerprint: true,
                      registeredFingerprintId: rawIdBase64,
                      fingerprintRawId: rawIdBase64,
                    }
                  : prev
              );
            }}
            onResetHardwareFingerprint={handleResetHardwareFingerprint}
            onToggleHideOnline={handleToggleHideOnline}
            onUnblockUser={handleUnblockUser}
            onDeleteStatus={handleDeleteStatus}
            onOpenQr={() => openQrModal('share')}
            onOpenSchool={() => {
              setActiveTab('pages');
              navigate('/pages');
            }}
            onOpenModeration={() => setModerationOpen(true)}
            onOpenAboutSchoolStage={() => setAboutSchoolStageOpen(true)}
            onSignOut={handleSignOut}
            onToast={showToast}
          />
        )}

        {activeTab === 'status' && (
          <StatusTab
            currentUser={currentUser}
            directoryUsers={directoryUsers}
            statuses={statuses}
            authSessionToken={authSessionToken}
            t={t}
            onCreateStatus={handleCreateStatus}
            onToggleLikeStatus={handleToggleLikeStatus}
            onShareStatus={handleShareStatus}
            onDeleteStatus={handleDeleteStatus}
            onMarkSeen={handleMarkStatusSeen}
            onReportStatus={(st) =>
              setReportTarget({
                targetType: 'post',
                targetId: st.id,
                targetTitle: `Status by ${st.ownerName}`,
              })
            }
          />
        )}

        {(activeTab === 'updates' || activeTab === 'pages') && (
          <OfficialPagesTab
            currentUser={currentUser}
            authSessionToken={authSessionToken}
            pagesRefreshTick={pagesRefreshTick}
            cloudConnected={cloudConnected}
            cloudPages={cloudOfficialPages}
            cloudPosts={cloudOfficialPosts}
            cloudYoungStars={cloudYoungStars}
            cloudFollowedPageIds={cloudFollowedPageIds}
            requestedPageId={requestedPageId}
            onClearRequestedPage={() => setRequestedPageId(null)}
            directoryUsers={directoryUsers}
            onMessageAlumni={(alumnus) => {
              void handleConnectDiscoveryUser(
                {
                  id: alumnus.id,
                  name: alumnus.name,
                  username: alumnus.username || alumnus.id,
                  accountKind: alumnus.accountKind || 'public',
                  role: alumnus.role,
                  avatarKey: alumnus.avatarKey || 'avatar-parent',
                  schoolName: alumnus.schoolName,
                  educationLevel: alumnus.educationLevel,
                  graduationYear: alumnus.graduationYear,
                  educationHistory: alumnus.educationHistory,
                  isUnder18: Boolean(alumnus.isUnder18),
                  isVerifiedAdult: alumnus.isVerifiedAdult ?? true,
                  isOnline: Boolean(alumnus.isOnline),
                  lastSeen: alumnus.lastSeen || 'Offline',
                  phone: alumnus.phone,
                },
                true
              );
            }}
            onSchoolGroupUpdated={(updatedGroup) => {
              if (!updatedGroup || !updatedGroup.id) return;
              const typedGroup = updatedGroup as CommunityGroup;
              setGroups((prev) =>
                prev.some((g) => g.id === typedGroup.id)
                  ? prev.map((g) => (g.id === typedGroup.id ? typedGroup : g))
                  : [typedGroup, ...prev]
              );
            }}
            onNotificationsSync={setPageNotifications}
            onNavigate={(path) => navigate(path)}
            onToast={showToast}
          />
        )}
      </main>

      {/* Fixed 4-Tab Bottom Navigation Bar (Chats, Updates / Pages, Find Friends, Profile) */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-40 h-[64px] pb-safe bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_16px_rgba(14,31,61,0.06)]"
      >
        <div className="max-w-5xl mx-auto h-full grid grid-cols-4 items-center">
          {bottomNavItems.map(({ id, label, Icon }) => {
            const active =
              activeTab === id ||
              (id === 'updates' && activeTab === 'pages') ||
              (id === 'find-friends' &&
                (activeTab === 'people' ||
                  activeTab === 'contacts' ||
                  activeTab === 'same-school'));
            return (
              <button
                key={id}
                type="button"
                aria-label={id === 'updates' ? 'Updates and Official Pages' : label}
                onClick={() => {
                  const alreadyOnChats = activeTab === 'chats' && id === 'chats';
                  setActiveTab(id);
                  if (alreadyOnChats) {
                    setChatResetSignal((n) => n + 1);
                  }
                  if (id === 'updates') {
                    markAllFollowedPageUpdatesRead();
                  }
                  navigate(TAB_TO_PATH[id]);
                }}
                className={`h-full min-h-[48px] flex flex-col items-center justify-center px-1 transition-transform duration-100 active:scale-95 ${
                  active ? 'text-[#0E1F3D]' : 'text-slate-500 hover:text-[#0E1F3D]'
                }`}
              >
                <div
                  className={`relative px-3.5 py-1 rounded-full transition-colors ${
                    active ? 'bg-[#0E1F3D] text-[#D4AF37]' : ''
                  }`}
                >
                  <Icon className="w-[20px] h-[20px]" />
                  {id === 'chats' && unreadChatsAndMissedCount > 0 && (
                    <span
                      className={`absolute -top-1 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10px] font-bold flex items-center justify-center border border-white shadow-sm ${
                        missedCalls.length > 0 ? 'bg-rose-600' : 'bg-emerald-600'
                      }`}
                    >
                      {unreadChatsAndMissedCount > 99 ? '99+' : unreadChatsAndMissedCount}
                    </span>
                  )}
                  {id === 'updates' && unreadPageNotificationsCount > 0 && (
                    <span className="absolute -top-1 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center border border-[#D4AF37] shadow-sm">
                      {unreadPageNotificationsCount > 99 ? '99+' : unreadPageNotificationsCount}
                    </span>
                  )}
                </div>
                <span
                  className={`text-[10px] sm:text-[11px] mt-0.5 tracking-tight whitespace-nowrap truncate max-w-full ${
                    active ? 'font-bold text-[#0E1F3D]' : 'font-medium text-slate-600'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <QrCodeModal
        isOpen={qrOpen}
        initialMode={qrMode}
        onClose={() => setQrOpen(false)}
        user={currentUser}
        onScanResult={(decoded) => {
          void handleQrScannedResult(decoded);
        }}
        onToast={showToast}
      />

      <ProfileModal
        isOpen={profileOpen}
        onClose={() => setProfileOpen(false)}
        currentUser={currentUser}
        communityStats={communityStats}
        schools={schools}
        verifiedPartners={verifiedPartners}
        statuses={statuses}
        directoryUsers={directoryUsers}
        blockedUsers={blockedUsers}
        pendingModerationCount={pendingReportsCount}
        authSessionToken={authSessionToken}
        cloudConnected={cloudConnected}
        cloudUserEmail={cloudUserEmail}
        onConnectCloudSync={handleConnectCloudSync}
        appLockEnabled={Boolean(rememberedDevice?.appLockEnabled)}
        hasAppLockPassword={Boolean(
          rememberedDevice?.hasAppLockPassword || rememberedDevice?.appLockLocalHash
        )}
        registeredFingerprintId={
          rememberedDevice?.registeredFingerprintId ||
          rememberedDevice?.fingerprintRawId ||
          currentUser.fingerprintRawId
        }
        autoSaveMediaEnabled={autoSaveMedia}
        languageCode={languageCode}
        t={t}
        onOpenLanguagePicker={() => setLanguagePickerOpen(true)}
        onUpdateAvatar={async (newKey) => {
          let photoUrl = newKey;
          if (cloudAuthState.firebaseUser) {
            try {
              photoUrl = await uploadCloudProfilePhoto(newKey, 'profile');
            } catch (error) {
              showToast(error instanceof Error ? error.message : 'Could not save profile photo.');
              return;
            }
          }
          updateCurrentUser((u) => {
            const updated = { ...u, avatarKey: photoUrl, photoUrl };
            saveProfileSnapshot(updated);
            return updated;
          });
          if (authSessionToken) {
            fetch('/api/users/profile', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authSessionToken}`,
              },
              body: JSON.stringify({ avatarKey: photoUrl, photoUrl }),
            }).catch(() => {});
          }
          showToast('Profile picture updated across chats & status!');
        }}
        onUpdateCoverPhoto={async (newKey) => {
          if (!cloudAuthState.firebaseUser) {
            showToast('Sign in to Cloud Sync to save a cover photo across devices.');
            return;
          }
          try {
            const coverPhotoUrl = await uploadCloudProfilePhoto(newKey, 'cover');
            updateCurrentUser((u) => {
              const updated = { ...u, coverPhotoUrl };
              saveProfileSnapshot(updated);
              return updated;
            });
          } catch (error) {
            showToast(error instanceof Error ? error.message : 'Could not save cover photo.');
          }
        }}
        onUpdateProfileName={handleUpdateProfileName}
        onUpdateSchoolName={handleUpdateSchoolName}
        onUpdateEducation={handleUpdateEducation}
        onUpdatePhoneNumber={handleUpdatePhoneNumber}
        onToggleAppLock={handleToggleAppLock}
        onSaveAppLockPassword={handleSaveAppLockPassword}
        onToggleAutoSaveMedia={handleToggleAutoSaveMedia}
        onHardwareFingerprintEnabled={(rawIdBase64) => {
          updateCurrentUser((u) => {
            const updated = {
              ...u,
              biometricEnabled: true,
              hasHardwareCredential: true,
              fingerprintRawId: rawIdBase64,
            };
            saveProfileSnapshot(updated);
            return updated;
          });
          setRecentFingerprintRawIds([rawIdBase64]);
          updateRememberedDeviceFingerprint(rawIdBase64);
          setRememberedDevice((prev) =>
            prev
              ? {
                  ...prev,
                  hasFingerprint: true,
                  registeredFingerprintId: rawIdBase64,
                  fingerprintRawId: rawIdBase64,
                }
              : prev
          );
        }}
        onResetHardwareFingerprint={handleResetHardwareFingerprint}
        onToggleHideOnline={handleToggleHideOnline}
        onUnblockUser={handleUnblockUser}
        onDeleteStatus={handleDeleteStatus}
        onOpenQr={() => openQrModal('share')}
        onOpenSchool={() => {
          setActiveTab('pages');
          navigate('/pages');
        }}
        onOpenModeration={() => setModerationOpen(true)}
        onOpenAboutSchoolStage={() => setAboutSchoolStageOpen(true)}
        onSignOut={handleSignOut}
        onToast={showToast}
      />

      <AboutSchoolStageModal
        isOpen={aboutSchoolStageOpen}
        onClose={() => setAboutSchoolStageOpen(false)}
        onRequestProposal={() => setProposalInquiryOpen(true)}
      />

      <SendOpportunityModal
        isOpen={proposalInquiryOpen}
        onClose={() => setProposalInquiryOpen(false)}
        schools={cloudOfficialPages.filter((p) => p.pageType !== 'company')}
        cloudConnected={cloudConnected}
        onToast={showToast}
      />

      <LanguagePickerModal
        isOpen={languagePickerOpen}
        onClose={() => setLanguagePickerOpen(false)}
        currentLangCode={languageCode}
        onSelectLanguage={(code) => {
          setLanguageCode(code);
          const info = getLanguageByCode(code);
          showToast(`${t.chooseLanguage}: ${info.nativeName} (${info.englishName})`);
        }}
        t={t}
      />

      <AlertsDrawer
        isOpen={alertsOpen}
        onClose={() => setAlertsOpen(false)}
        alerts={visibleAlerts}
        headlines={headlineNews}
        canPublishHeadline={
          currentUser.role === 'School Admin' ||
          currentUser.role === 'Brand / Scout Partner' ||
          currentUser.role === 'Platform Moderator'
        }
        onOpenPublishHeadline={() => setPublishHeadlineOpen(true)}
        onMarkAllRead={() => {
          setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
          setPageNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
          if (unreadPrivateChatsCount + missedCalls.length === 0) {
            clearAllSchoolStageNotifications();
            updateSchoolStageAppBadge(0);
          }
          if (authSessionToken) {
            fetch('/api/pages/notifications/read', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authSessionToken}`,
              },
              body: JSON.stringify({}),
            }).catch(() => {});
          }
          showToast('All alerts marked as read.');
        }}
        onOpenSchool={(schoolId) => {
          setRequestedPageId(schoolId || null);
          setActiveTab('pages');
          navigate(schoolId ? `/school/${encodeURIComponent(schoolId)}` : '/pages');
        }}
        onOpenFriendRequests={() => {
          setAlertsOpen(false);
          setActiveTab('find-friends');
          navigate('/find-friends');
          setFocusFriendRequestsSignal((n) => n + 1);
        }}
        onRespondFriendRequest={async (requestId, decision) => {
          await handleRespondContactRequest(requestId, decision);
        }}
      />

      <HeadlineWireModal
        isOpen={headlineWireOpen}
        onClose={() => setHeadlineWireOpen(false)}
        headlines={headlineNews}
        currentUser={currentUser}
        t={t}
        canPublish={
          currentUser.role === 'School Admin' ||
          currentUser.role === 'Brand / Scout Partner' ||
          currentUser.role === 'Platform Moderator'
        }
        onOpenPublish={() => setPublishHeadlineOpen(true)}
        onFollowSchool={handleFollowSchool}
        onOpenSchool={() => {
          setActiveTab('pages');
          navigate('/pages');
        }}
      />

      <PublishHeadlineModal
        isOpen={publishHeadlineOpen}
        onClose={() => setPublishHeadlineOpen(false)}
        schools={schools}
        currentUser={currentUser}
        t={t}
        onPublish={(item) => publishLiveHeadline(item)}
      />

      <ModerationModal
        isOpen={moderationOpen}
        onClose={() => setModerationOpen(false)}
        currentUser={currentUser}
        communityStats={communityStats}
        schools={schools}
        verifiedPartners={verifiedPartners}
        directoryUsers={directoryUsers}
        auditLog={auditLog}
        flaggedPosts={flaggedPosts}
        reports={reports}
        onApproveOriginalPost={handleApproveOriginalPost}
        onRejectPost={handleRejectPost}
        onResolveReport={handleResolveReport}
        onApprovePartner={handleApprovePartner}
        onRemovePartnerPage={handleRemovePartnerPage}
        onToggleSuspendUser={handleToggleSuspendUser}
        onApproveSchool={handleApproveSchool}
      />

      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmitReport={handleSubmitReport}
      />

      <CallOverlay
        session={callSession}
        localStream={localStream}
        remoteStream={remoteStream}
        isMuted={isMuted}
        isSpeakerOn={isSpeakerOn}
        isCameraOff={isCameraOff}
        cameraFacingMode={cameraFacingMode}
        mediaNotice={callMediaNotice}
        t={t}
        onAcceptCall={handleAcceptCall}
        onDeclineCall={handleDeclineCall}
        onHangup={handleHangupCall}
        onToggleMute={handleToggleMute}
        onToggleSpeaker={handleToggleSpeaker}
        onToggleCamera={handleToggleCamera}
        onSwitchCamera={handleSwitchCamera}
      />

      <InAppNotificationBanner
        banner={inAppBanner}
        onOpen={(banner) => {
          setInAppBanner(null);
          if (banner.groupId) {
            setActiveTab('chats');
            setRequestedGroupId(banner.groupId);
            navigate('/chats');
          } else if (banner.threadId) {
            setActiveTab('chats');
            setRequestedChatId(banner.threadId);
            navigate('/chats');
          } else if (banner.pageId) {
            setRequestedPageId(banner.pageId);
            setActiveTab('pages');
            navigate(`/school/${encodeURIComponent(banner.pageId)}`);
          } else if (banner.kind === 'friend_request') {
            setActiveTab('find-friends');
            navigate('/find-friends');
          } else if (banner.kind === 'page' || banner.kind === 'event') {
            setActiveTab('updates');
            navigate('/updates');
          } else {
            setActiveTab('chats');
            navigate('/chats');
          }
        }}
        onDismiss={() => setInAppBanner(null)}
      />

      <InstallGuideModal
        isOpen={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
        isIOS={pwaInstall.isIOS}
      />

      {staleAccountPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="stale-account-dialog-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h2
                id="stale-account-dialog-title"
                className="text-base font-bold text-[#0E1F3D]"
              >
                This old test account no longer exists. Remove from list?
              </h2>
              <p className="text-xs text-slate-500">
                {staleAccountPrompt.displayName} could not be matched to an active SchoolStage
                account by ID, email, phone, or display name.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={removingStaleAccount}
                onClick={() => setStaleAccountPrompt(null)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removingStaleAccount}
                onClick={async () => {
                  const target = staleAccountPrompt;
                  if (!target) return;
                  setRemovingStaleAccount(true);
                  try {
                    await removeStaleChatRowFromFirestore({
                      peerId: target.peerId,
                      chatId: target.chatId,
                    });
                    setSavedFriends((prev) => {
                      const next = prev.filter((f) => f.id !== target.peerId);
                      writeSavedFriends(currentUser.id, next);
                      return next;
                    });
                    setPrivateChats((prev) => {
                      const next = prev.filter(
                        (c) =>
                          c.id !== target.chatId && !c.participantIds.includes(target.peerId)
                      );
                      saveCachedPrivateChats(currentUser.id, next);
                      return next;
                    });
                    updateCurrentUser((u) => ({
                      ...u,
                      acceptedContactIds: u.acceptedContactIds.filter((id) => id !== target.peerId),
                    }));
                    setStaleAccountPrompt(null);
                    showToast('Removed stale account from your list.');
                  } finally {
                    setRemovingStaleAccount(false);
                  }
                }}
                className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors disabled:opacity-60"
              >
                {removingStaleAccount ? 'Removing…' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#0E1F3D] text-white border border-[#D4AF37] text-xs font-semibold shadow-xl max-w-[90vw] text-center"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
