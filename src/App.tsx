import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Globe,
  GraduationCap,
  LogOut,
  Megaphone,
  MessageCircle,
  MessageSquareHeart,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  WifiOff,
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
import { QrCodeModal } from './components/QrCodeModal';
import { RegisterOrgPage } from './components/RegisterOrgPage';
import { SmartUnlockScreen } from './components/SmartUnlockScreen';
import { StatusTab } from './components/StatusTab';
import { getTranslations } from './i18n/translations';
import { getLanguageByCode } from './i18n/worldLanguages';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  clearRememberedDevice,
  clearRememberedDeviceFingerprint,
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
  hasCapacitorNativeContacts,
  normalizePhonePlus27,
  readCapacitorNativeContacts,
} from './utils/phone';
import {
  playMessageAlert,
  startIncomingCallRingtone,
  stopIncomingCallRingtone,
  unlockNotificationAudio,
} from './utils/soundAndVibration';
import {
  closeSchoolStageNotification,
  dispatchSchoolStageNotification,
  ensurePushServiceWorker,
  subscribeForegroundPushMessages,
  subscribeServiceWorkerNotificationActions,
  updateSchoolStageAppBadge,
} from './services/pushNotifications';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  readAutoSaveMediaPref,
  saveAutoSaveMediaPref,
} from './utils/mediaSave';
import {
  addCloudCallIceCandidate,
  answerCloudCallSession,
  checkCloudPhoneAvailability,
  clearCloudPrivateThreadForMe,
  createCloudCallSession,
  createCloudStatus,
  deleteCloudCallSignal,
  deleteCloudMessageForEveryone,
  deleteCloudMessageForMe,
  deleteCloudStatus,
  ensureCloudPrivateThread,
  fetchCloudMissedCalls,
  fetchCloudPublicProfileByUid,
  markCloudMessagesDelivered,
  markCloudMessagesRead,
  markCloudThreadLatestDelivered,
  sendCloudCallSignal,
  sendCloudPrivateMessage,
  signInGoogleCloudSync,
  signOutGoogleCloudSync,
  subscribeCloudAuth,
  subscribeCloudCallCandidates,
  subscribeCloudCallSession,
  subscribeCloudCallSignals,
  subscribeCloudFollowedPages,
  subscribeCloudMissedCalls,
  subscribeCloudOfficialPagePosts,
  subscribeCloudOfficialPages,
  subscribeCloudPrivateThreads,
  subscribeCloudPublicDirectory,
  subscribeCloudStatuses,
  subscribeCloudThreadMessages,
  subscribeCloudYoungStarPages,
  subscribeIncomingCloudCalls,
  syncMemberProfileToCloud,
  updateCloudCallSessionStatus,
  updateCloudMemberPhoneNumber,
  updateCloudPresence,
  updateCloudTypingStatus,
} from './services/firebaseCloud';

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
      return 'updates';
    default:
      return null;
  }
}

function readLocationState() {
  const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search || '');
  return {
    pathname,
    orgParam: params.get('org'),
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

function discoveryToUserProfile(
  d: DiscoveryUser,
  existing: UserProfile | undefined,
  viewerId: string
): UserProfile {
  const parts = d.name.trim().split(/\s+/);
  const firstName = existing?.firstName || parts[0] || d.name;
  const surname = existing?.surname || parts.slice(1).join(' ');
  const isViewer = d.id === viewerId;
  return {
    ...existing,
    id: d.id,
    name: d.name,
    username: d.username || existing?.username,
    firstName,
    surname,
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
    educationHistory: d.educationHistory ?? existing?.educationHistory,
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
  const snapshot = readProfileSnapshot();
  const token = readPersistedAuthToken();
  const canOpenDirectlyToChats = Boolean(
    remembered && !remembered.appLockEnabled && snapshot && snapshot.id && token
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
  const [currentUserId, setCurrentUserId] = useState<string>(
    initialBootstrap.canOpenDirectlyToChats && initialBootstrap.snapshot
      ? initialBootstrap.snapshot.id
      : ''
  );
  const [schools, setSchools] = useState<School[]>(INITIAL_SCHOOLS);
  const [posts, setPosts] = useState<TalentPost[]>(INITIAL_POSTS);
  const [statuses, setStatuses] = useState<StatusUpdate[]>(INITIAL_STATUSES);
  const [privateChats, setPrivateChats] = useState<PrivateChatThread[]>(INITIAL_PRIVATE_CHATS);
  const [groups, setGroups] = useState<CommunityGroup[]>(INITIAL_GROUPS);
  const [contactRequests, setContactRequests] = useState<ContactRequest[]>(INITIAL_CONTACT_REQUESTS);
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
  const openPrivateChatIdRef = useRef<string | null>(null);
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
  const lastNotifiedCloudMsgByThreadRef = useRef<Record<string, string>>({});
  const initialCloudThreadSyncDoneRef = useRef<Set<string>>(new Set());
  const isOnline = useOnlineStatus();
  const wasOfflineRef = useRef(false);
  const autoFollowedSchoolRef = useRef<string>('');
  const [routeState, setRouteState] = useState(() => readLocationState());
  const [redirectedFromProtected, setRedirectedFromProtected] = useState(false);
  const [requestedChatId, setRequestedChatId] = useState<string | null>(null);
  const [recentFingerprintRawIds, setRecentFingerprintRawIds] = useState<string[]>([]);
  const [rememberedDevice, setRememberedDevice] = useState<RememberedDeviceSession | null>(
    () => initialBootstrap.remembered
  );
  const [restoringSession, setRestoringSession] = useState<boolean>(() => {
    // Never block on a splash screen when we already have a cached session snapshot —
    // open straight to Chats immediately while refreshing live threads in the background.
    return Boolean(
      initialBootstrap.remembered &&
        !initialBootstrap.remembered.appLockEnabled &&
        !initialBootstrap.canOpenDirectlyToChats
    );
  });
  const backgroundSessionCheckedRef = useRef(false);

  // Modals & toast
  const [qrOpen, setQrOpen] = useState(false);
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
    setInAppBanner(banner);
    if (bannerTimerRef.current) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setInAppBanner((prev) => (prev?.id === banner.id ? null : prev));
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

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    callSessionRef.current = callSession;
  }, [callSession]);

  const cleanupCallMedia = () => {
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
            // Preserve Firestore cloud threads (uidA__uidB) while merging server threads
            const cloudThreads = prev.filter((t) => t.id.includes('__'));
            const byId = new Map<string, PrivateChatThread>();
            for (const ct of cloudThreads) {
              byId.set(ct.id, ct);
            }
            for (const st of chatsData.threads!) {
              const existing = byId.get(st.id);
              byId.set(st.id, existing ? { ...existing, ...st } : st);
            }
            return sortPrivateThreadsNewestFirst(Array.from(byId.values()));
          });
        }
        if (Array.isArray(chatsData.groups)) setGroups(chatsData.groups);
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
            const isActivelyViewing =
              isOpenCurrently &&
              typeof document !== 'undefined' &&
              document.visibilityState === 'visible';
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

            if (msg.senderId !== viewerId && (!isOpenCurrently || document.visibilityState === 'hidden')) {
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
              void playMessageAlert({ kind: 'message' });
              showInAppBanner({
                id: `banner-msg-${msg.id}`,
                kind: 'message',
                title: msg.senderName || 'SchoolStage Member',
                body: previewBody,
                threadId: targetId,
                badgeLabel: 'New Message',
              });
              void dispatchSchoolStageNotification(
                {
                  title: msg.senderName || 'New Message',
                  body: previewBody,
                  kind: 'message',
                  threadId: targetId,
                  tag: targetId,
                },
                { onlyWhenBackgrounded: isOpenCurrently }
              );
            }

            setPrivateChats((prev) => {
              const existing = prev.find((c) => c.id === targetId);
              if (existing) {
                const hasMsg = existing.messages.some((m) => m.id === msg.id);
                const nextMessages = hasMsg ? existing.messages : [...existing.messages, msg];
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
            if (msg.senderId !== viewerId) {
              const previewBody =
                msg.kind === 'audio'
                  ? `Shared music: ${msg.fileName || 'Audio track'}`
                  : msg.kind === 'image'
                  ? 'Sent a photo'
                  : msg.kind === 'video'
                  ? 'Sent a video'
                  : msg.text || 'New group message';
              void playMessageAlert({ kind: 'message' });
              if (document.visibilityState === 'hidden') {
                void dispatchSchoolStageNotification({
                  title: `${msg.senderName} in Group`,
                  body: previewBody,
                  kind: 'message',
                  tag: targetId,
                });
              }
            }
            setGroups((prev) =>
              prev.map((g) => {
                if (g.id !== targetId) return g;
                if (g.messages.some((m) => m.id === msg.id)) return g;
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

  // Register push / FCM service worker, unlock mobile audio on first touch, and listen for foreground pushes & SW notification actions
  useEffect(() => {
    void ensurePushServiceWorker();
    const handleFirstGesture = () => {
      unlockNotificationAudio();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });

    let unsub: (() => void) | undefined;
    void subscribeForegroundPushMessages((payload) => {
      void playMessageAlert({
        kind:
          payload.kind === 'missed_call'
            ? 'missed_call'
            : payload.kind === 'event' || payload.kind === 'page'
            ? 'event'
            : 'message',
      });
      showInAppBanner({
        id: `push-${Date.now()}`,
        kind:
          payload.kind === 'missed_call'
            ? 'missed_call'
            : payload.kind === 'event'
            ? 'event'
            : payload.kind === 'page'
            ? 'page'
            : 'message',
        title: payload.title,
        body: payload.body,
        threadId: payload.threadId,
        pageId: payload.pageId,
        badgeLabel:
          payload.kind === 'missed_call'
            ? 'Missed Call'
            : payload.kind === 'page'
            ? 'Official Page'
            : 'SchoolStage Alert',
      });
    }).then((fn) => {
      unsub = fn;
    });

    const unsubSwActions = subscribeServiceWorkerNotificationActions((evt) => {
      if (evt.action === 'answer') {
        const active = callSessionRef.current;
        if (active && active.direction === 'incoming' && active.status === 'ringing') {
          void handleAcceptCallRef.current?.(evt.callType || active.callType);
          return;
        }
      }
      if (evt.action === 'decline') {
        const active = callSessionRef.current;
        if (active && active.direction === 'incoming') {
          handleDeclineCallRef.current?.();
          return;
        }
      }
      if (evt.kind === 'page' || evt.url === '/updates' || evt.url === '/pages') {
        setActiveTab('updates');
        navigate('/updates');
        return;
      }
      if (evt.threadId) {
        setActiveTab('chats');
        setRequestedChatId(evt.threadId);
        navigate('/chats');
      }
    });

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      unsub?.();
      unsubSwActions();
    };
  }, [showInAppBanner]);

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
    const snapshot = readProfileSnapshot();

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
        if (remembered && snapshot && persistedToken) {
          setAuthSessionToken(persistedToken);
          authSessionTokenRef.current = persistedToken;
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
        clearRememberedDevice();
        setRememberedDevice(null);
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
      firebaseUidRef.current = next.firebaseUser?.emailVerified ? next.firebaseUser.uid : null;
    });
    return unsub;
  }, []);

  const handleConnectCloudSync = async () => {
    const res = await signInGoogleCloudSync();
    if (!res.ok || !res.user) {
      showToast(res.error || 'Could not connect Google Cloud Sync.');
      return;
    }
    showToast(`Firebase Cloud Sync connected (${res.user.email || 'Verified'})!`);
  };

  // Sync current SchoolStage profile to Firestore when signed in with Google Cloud Sync
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!cloudAuthState.authReady || !fbUser?.emailVerified || !isAuthenticated || !currentUser.id) {
      return;
    }
    syncMemberProfileToCloud(currentUser, fbUser).catch(() => {});
  }, [
    cloudAuthState.authReady,
    cloudAuthState.firebaseUser,
    isAuthenticated,
    currentUser.id,
    currentUser.name,
    currentUser.phone,
    currentUser.schoolName,
    currentUser.avatarKey,
  ]);

  // Live Firestore subscriptions (strictly gated on authReady && emailVerified)
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!cloudAuthState.authReady || !fbUser?.emailVerified || !isAuthenticated || !currentUser.id) {
      return;
    }
    const myFbUid = fbUser.uid;
    const myLocalId = currentUser.id;
    const mySchoolLower = (currentUser.schoolName || '').trim().toLowerCase();

    const unsubDir = subscribeCloudPublicDirectory((cloudProfiles) => {
      const idSet = new Set<string>();
      cloudProfiles.forEach((p) => {
        if (p.firebaseUid !== myFbUid) idSet.add(p.firebaseUid);
      });
      cloudDirectoryIdsRef.current = idSet;

      setDirectoryUsers((prev) => {
        const prevMap = new Map(prev.map((u) => [u.id, u]));
        const next = [...prev];
        for (const p of cloudProfiles) {
          if (p.firebaseUid === myFbUid) continue;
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

    const unsubThreads = subscribeCloudPrivateThreads((cloudThreads) => {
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

      // Ensure every peer in a cloud conversation has their profile photo & name hydrated
      for (const ct of cloudThreads) {
        const peerUid = ct.participantIds.find((pid) => pid !== myFbUid);
        if (peerUid && !requestedCloudPeerUidsRef.current.has(peerUid)) {
          requestedCloudPeerUidsRef.current.add(peerUid);
          void fetchCloudPublicProfileByUid(peerUid).then((peerProfile) => {
            if (!peerProfile) return;
            cloudDirectoryIdsRef.current.add(peerProfile.firebaseUid);
            setDirectoryUsers((prev) => {
              const existing = prev.find((u) => u.id === peerProfile.firebaseUid);
              const mapped = discoveryToUserProfile(peerProfile, existing, myLocalId);
              if (existing) {
                return prev.map((u) => (u.id === peerProfile.firebaseUid ? mapped : u));
              }
              return [mapped, ...prev];
            });
          });
        }

        // Immediately mark incoming messages on closed cloud threads as delivered (2 grey ticks)
        // and sync exact unread badge count + preview without marking them read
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

            // Detect brand-new incoming cloud message on a closed thread to play custom tone & push alert
            const latestIncoming = [...translatedPreviewMsgs]
              .reverse()
              .find((m) => m.senderId !== myLocalId && m.status !== 'read');
            const alreadyBootstrapped = initialCloudThreadSyncDoneRef.current.has(ct.id);
            initialCloudThreadSyncDoneRef.current.add(ct.id);
            if (latestIncoming) {
              const prevNotifiedId = lastNotifiedCloudMsgByThreadRef.current[ct.id];
              lastNotifiedCloudMsgByThreadRef.current[ct.id] = latestIncoming.id;
              if (
                alreadyBootstrapped &&
                prevNotifiedId !== latestIncoming.id &&
                openPrivateChatIdRef.current !== ct.id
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
                void playMessageAlert({ kind: 'message' });
                showInAppBanner({
                  id: `banner-cloud-msg-${latestIncoming.id}`,
                  kind: 'message',
                  title: latestIncoming.senderName || 'New Message',
                  body: bodyPreview.slice(0, 140),
                  threadId: ct.id,
                  badgeLabel: 'New Message',
                });
                void dispatchSchoolStageNotification(
                  {
                    title: latestIncoming.senderName || 'SchoolStage Message',
                    body: bodyPreview.slice(0, 160),
                    kind: 'message',
                    threadId: ct.id,
                    url: '/chats',
                    tag: `msg-${ct.id}`,
                  },
                  { onlyWhenBackgrounded: true }
                );
              }
            }

            setPrivateChats((prev) =>
              sortPrivateThreadsNewestFirst(
                prev.map((c) => {
                  if (c.id !== ct.id) return c;
                  const isNowOpen = openPrivateChatIdRef.current === ct.id;
                  return {
                    ...c,
                    unreadCount: isNowOpen ? 0 : summary.unreadCount,
                    lastMessageText: summary.lastMessageText ?? c.lastMessageText,
                    lastMessageAt: summary.lastMessageAt ?? c.lastMessageAt,
                    updatedAtMs: Math.max(summary.updatedAtMs || 0, c.updatedAtMs || 0),
                    messages: c.messages.length > 0 ? c.messages : translatedPreviewMsgs,
                  };
                })
              )
            );
          });
        }
      }
    });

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

    const unsubOfficialPages = subscribeCloudOfficialPages((pagesList) => {
      setCloudOfficialPages(pagesList);
    });

    const unsubYoungStars = subscribeCloudYoungStarPages((starsList) => {
      setCloudYoungStars(starsList);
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
        const isFollowing = cloudFollowedPageIdsRef.current.includes(newPost.pageId);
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
        } else {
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
              read: false,
            };
            return [liveNotif, ...prev];
          });
        }

        void playMessageAlert({ kind: 'event' });
        showInAppBanner({
          id: `banner-cloud-post-${newPost.id}`,
          kind: 'page',
          title: newPost.organizationName,
          body: preview.slice(0, 160),
          pageId: newPost.pageId,
          badgeLabel: newPost.categoryTag || 'Official Update',
        });
        void dispatchSchoolStageNotification({
          title: `${newPost.organizationName} · ${newPost.categoryTag || 'New Update'}`,
          body: preview.slice(0, 160),
          kind: 'page',
          pageId: newPost.pageId,
          url: '/updates',
          tag: newPost.id,
        });
      }
    );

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
        stopIncomingCallRingtone();
        cleanupCallMedia();
        setCallSession(null);
        showToast(sig.signalType === 'reject' ? 'Call declined.' : 'Call ended.');
      }
    });

    const unsubIncomingCloudCalls = subscribeIncomingCloudCalls((session) => {
      if (callSessionRef.current) return;
      activeCloudCallIdRef.current = session.callId;
      activeCloudCallRoleRef.current = 'callee';
      setCallSession({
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
      });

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
          stopIncomingCallRingtone();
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
            void closeSchoolStageNotification(active.callId);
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
      unsubDir();
      unsubThreads();
      unsubStatuses();
      unsubOfficialPages();
      unsubYoungStars();
      unsubFollowedPages();
      unsubOfficialPosts();
      unsubCalls();
      unsubIncomingCloudCalls();
      unsubCloudMissedCalls();
    };
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, isAuthenticated, currentUser.id, currentUser.schoolName, recordMissedCallAndNotify]);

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
    if (!cloudAuthState.authReady || !fbUser?.emailVerified || !openCloudThreadId || !currentUser.id) {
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
      setPrivateChats((prev) =>
        prev.map((c) => {
          if (c.id !== openCloudThreadId) return c;
          const clearedAt = Math.max(
            c.clearedAtByUserId?.[myLocalId] || 0,
            c.clearedAtByUserId?.[myFbUid] || 0
          );
          const visible = clearedAt
            ? translated.filter((m) => !m.createdAtMs || m.createdAtMs > clearedAt)
            : translated;
          return { ...c, messages: visible };
        })
      );
      latestCloudThreadMsgsRef.current = { threadId: openCloudThreadId, msgs };
      const isActivelyViewing =
        openPrivateChatIdRef.current === openCloudThreadId &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible';
      if (isActivelyViewing) {
        void markCloudMessagesRead(openCloudThreadId, msgs);
      } else {
        void markCloudMessagesDelivered(openCloudThreadId, msgs);
      }
    });
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, openCloudThreadId, currentUser.id]);

  // Upgrade delivered -> read ONLY when user brings an open chat back into visible focus
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const openId = openPrivateChatIdRef.current;
      if (!openId) return;
      if (openId.includes('__')) {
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
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  // Mark incoming cloud thread messages delivered in background
  useEffect(() => {
    const fbUser = cloudAuthState.firebaseUser;
    if (!cloudAuthState.authReady || !fbUser?.emailVerified || !isAuthenticated) return;
    for (const chat of privateChats) {
      if (!chat.id.includes('__') || chat.id === openCloudThreadId) continue;
      if (chat.messages.some((m) => m.senderId !== currentUser.id && (!m.status || m.status === 'sent'))) {
        void markCloudMessagesDelivered(chat.id, chat.messages);
      }
    }
  }, [cloudAuthState.authReady, cloudAuthState.firebaseUser, isAuthenticated, privateChats, openCloudThreadId, currentUser.id]);

  // Incoming call continuous ringing + 30-second missed call tracking
  useEffect(() => {
    if (callSession?.direction === 'incoming' && callSession.status === 'ringing') {
      void startIncomingCallRingtone();
      void dispatchSchoolStageNotification({
        title: `Incoming ${callSession.callType === 'video' ? 'Video' : 'Voice'} Call`,
        body: `${callSession.peerName} is calling you on SchoolStage`,
        kind: 'call',
        callId: callSession.callId,
        callType: callSession.callType,
        threadId: callSession.targetId,
        tag: callSession.callId,
        url: '/chats',
        requireInteraction: true,
      });

      const activeCallId = callSession.callId;
      const peerUserId = callSession.peerUserId;
      const peerName = callSession.peerName;
      const callType = callSession.callType;
      const threadId = callSession.targetType === 'private' ? callSession.targetId : undefined;

      const missedTimer = window.setTimeout(() => {
        const current = callSessionRef.current;
        if (!current || current.callId !== activeCallId || current.status !== 'ringing') return;
        stopIncomingCallRingtone();
        if (activeCloudCallIdRef.current === activeCallId) {
          void updateCloudCallSessionStatus(activeCallId, 'missed');
        }
        if (threadId) {
          void logCallOutcomeInThread(activeCallId, threadId, callType, 'missed');
        }
        cleanupCallMedia();
        setCallSession(null);

        recordMissedCallAndNotify({
          id: activeCallId,
          peerUserId,
          peerName,
          callType,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          threadId,
          createdAtMs: Date.now(),
        });
      }, 30000);

      return () => {
        window.clearTimeout(missedTimer);
      };
    }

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
    recordMissedCallAndNotify,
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

    const newProfile: UserProfile = {
      id: resolvedId,
      name: payload.user.name,
      username: payload.user.username,
      firstName: payload.user.firstName,
      surname: payload.user.surname,
      accountKind: 'public',
      role: payload.user.role || 'Public / Parent / Elder',
      phone: normalizedPhone,
      email: payload.user.email,
      schoolName: payload.user.schoolName,
      educationLevel: payload.user.educationLevel,
      graduationYear: payload.user.graduationYear,
      educationHistory: payload.user.educationHistory,
      avatarKey: 'avatar-parent',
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
      inviteCode: `SS-${payload.user.firstName.toUpperCase().slice(0, 5)}`,
      bio: 'SchoolStage Member · Chats, Calls & 24h Status.',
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
      userName: payload.user.name,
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

    setCurrentUserId(resolvedId);
    setIsAuthenticated(true);
    setActiveTab('chats');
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

    setCurrentUserId(resolvedId);

    fetch('/api/dashboard/overview', {
      headers: { Authorization: `Bearer ${payload.token}` },
    }).catch(() => {});

    setIsAuthenticated(true);
    setActiveTab('chats');
    navigate('/chats', true);
    void loadLiveSocialData(payload.token, resolvedId);
  };

  const handleSignOut = () => {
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
    setCurrentUserId('');
    setDirectoryUsers([]);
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
      username: currentUser.username,
      phone: currentUser.phone,
      accountKind: currentUser.accountKind === 'org' ? 'org' : 'public',
      role: currentUser.role,
      schoolName: currentUser.schoolName,
      avatarKey: currentUser.avatarKey,
      hasFingerprint: Boolean(currentUser.hasHardwareCredential || currentUser.fingerprintRawId),
      pinEnabled: true,
      appLockEnabled: false,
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
    const snapshot = readProfileSnapshot();
    const token = readPersistedAuthToken();
    const remembered = readRememberedDevice();
    if (!remembered) return false;
    const resolvedId = snapshot?.id || remembered.userId;
    if (snapshot) {
      setDirectoryUsers((prev) =>
        prev.some((u) => u.id === snapshot.id)
          ? prev.map((u) => (u.id === snapshot.id ? snapshot : u))
          : [snapshot, ...prev]
      );
    }
    if (token) {
      setAuthSessionToken(token);
      authSessionTokenRef.current = token;
      void loadLiveSocialData(token, resolvedId);
    }
    currentUserIdRef.current = resolvedId;
    setCurrentUserId(resolvedId);
    setIsAuthenticated(true);
    setActiveTab('chats');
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
    if (!authSessionToken) {
      updateCurrentUser((u) => ({
        ...u,
        schoolName: trimmedSchool || undefined,
        educationLevel: education.educationLevel,
        graduationYear: education.graduationYear,
        educationHistory: cleanedHistory,
      }));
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

    updateCurrentUser((u) => {
      const updated = {
        ...u,
        schoolName: nextSchool,
        educationLevel: nextLevel,
        graduationYear: nextYear,
        educationHistory: nextHistory,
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
    if (fbUser?.emailVerified) {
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

    if (fbUser?.emailVerified) {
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

  const handleSendPrivateMessage = async (
    chatId: string,
    msg: Omit<ChatMessage, 'id' | 'timestamp'>
  ) => {
    const nowMs = Date.now();
    const clientMsgId = `msg-${nowMs}-${Math.random().toString(36).slice(2, 6)}`;
    const nowTimeLabel = new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const optimisticMsg: ChatMessage = {
      ...msg,
      id: clientMsgId,
      status: 'sent',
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

    setPrivateChats((prev) => {
      const target = prev.find((c) => c.id === chatId);
      if (!target) return prev;
      const updated: PrivateChatThread = {
        ...target,
        unreadCount: 0,
        lastMessageText: previewText,
        lastMessageAt: nowTimeLabel,
        updatedAtMs: nowMs,
        messages: [...target.messages, optimisticMsg],
      };
      return sortPrivateThreadsNewestFirst([updated, ...prev.filter((c) => c.id !== chatId)]);
    });

    if (cloudConnected && chatId.includes('__')) {
      try {
        await sendCloudPrivateMessage(chatId, msg, currentUser);
      } catch {
        showToast('Could not deliver cloud message.');
      }
      return;
    }

    if (!authSessionToken) return;
    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/messages`, {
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
      showToast('Network error sending message.');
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
      if (cloudConnected && chatId.includes('__')) {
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

    if (cloudConnected && chatId.includes('__')) {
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

    if (cloudConnected && chatId.includes('__')) {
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
    openPrivateChatIdRef.current = chatId;
    setOpenCloudThreadId(chatId && chatId.includes('__') ? chatId : null);
    if (!chatId) return;
    setPrivateChats((prev) => {
      const target = prev.find((c) => c.id === chatId);
      if (!target || target.unreadCount === 0) return prev;
      return prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c));
    });
    const token = authSessionTokenRef.current;
    if (
      token &&
      !chatId.includes('__') &&
      (typeof document === 'undefined' || document.visibilityState === 'visible')
    ) {
      fetch(`/api/chats/${encodeURIComponent(chatId)}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || activeTab !== 'chats') {
      openPrivateChatIdRef.current = null;
    }
  }, [isAuthenticated, activeTab]);

  const handleSendGroupMessage = async (
    groupId: string,
    msg: Omit<ChatMessage, 'id' | 'timestamp'>
  ) => {
    const clientMsgId = `gmsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticMsg: ChatMessage = {
      ...msg,
      id: clientMsgId,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, messages: [...g.messages, optimisticMsg] } : g))
    );

    if (!authSessionToken) return;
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
      showToast('Network error sending group message.');
    }
  };

  const handleCreateGroup = async (
    name: string,
    description: string,
    memberIds: string[]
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
      body: JSON.stringify({ name, description, memberIds }),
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
    showToast(`Group "${data.group.name}" created!`);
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
    cleanupCallMedia();
    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const isCloudPeer = Boolean(
      firebaseUidRef.current &&
        targetType === 'private' &&
        (cloudDirectoryIdsRef.current.has(peerUserId) || targetId.includes('__'))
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
      targetId,
      peerUserId,
      peerName,
      peerAvatarKey,
      direction: 'outgoing',
      status: 'ringing',
    });

    const stream = await acquireUserMedia(callType === 'video', 'user');
    localStreamRef.current = stream;
    setLocalStream(stream);

    const pc = createPeerConnection(callId, peerUserId, targetType, 'caller');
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
        targetId,
        toUserId: peerUserId,
        fromUserId: currentUser.id,
        fromName: currentUser.name,
        fromAvatarKey: currentUser.avatarKey,
        offer,
      });

      if (isCloudPeer) {
        const created = await createCloudCallSession({
          callId,
          calleeUid: peerUserId,
          threadId: targetId,
          callType,
          callerName: currentUser.name,
          callerAvatarKey: currentUser.avatarKey,
          offer,
        });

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
                setCallSession((prev) =>
                  prev ? { ...prev, callType: updated.callType, status: 'connected' } : null
                );
              } catch {
                // ignore SDP answer mismatch
              }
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

          // Caller-side 32-second unanswered timeout so missed calls are recorded in Firestore even when the callee phone is offline
          outgoingRingTimeoutRef.current = window.setTimeout(() => {
            const active = callSessionRef.current;
            if (!active || active.callId !== callId || active.status !== 'ringing') return;
            void updateCloudCallSessionStatus(callId, 'missed');
            if (active.targetType === 'private') {
              void logCallOutcomeInThread(callId, active.targetId, active.callType, 'missed', 0);
            }
            cleanupCallMedia();
            setCallSession(null);
            showToast(`No answer from ${peerName} — missed call recorded.`);
          }, 32000);
        }
      }
    } catch {
      setCallSession((prev) => (prev ? { ...prev, status: 'local-preview' } : null));
    }
  };

  const handleAcceptCall = async (asType: CallType) => {
    stopIncomingCallRingtone();
    const active = callSessionRef.current;
    if (!active) return;
    void closeSchoolStageNotification(active.callId);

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
    stopIncomingCallRingtone();
    const active = callSessionRef.current;
    if (active) {
      void closeSchoolStageNotification(active.callId);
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
    stopIncomingCallRingtone();
    const active = callSessionRef.current;
    if (active) {
      void closeSchoolStageNotification(active.callId);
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
        showToast('Contact accepted! Safe chat opened.');
      } else if (decision === 'blocked') {
        updateCurrentUser((u) => ({
          ...u,
          blockedUserIds: data.blockedUserIds || Array.from(new Set([...u.blockedUserIds, req.fromUserId])),
          acceptedContactIds: u.acceptedContactIds.filter((id) => id !== req.fromUserId),
        }));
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

  const handleSendContactRequest = async (toUserId: string) => {
    const target = directoryUsers.find((u) => u.id === toUserId);
    if (!target || !authSessionToken) return;

    const alreadyPending = contactRequests.some(
      (r) => r.fromUserId === currentUser.id && r.toUserId === toUserId && r.status === 'pending'
    );
    if (alreadyPending) {
      showToast(`Connection invite already sent to ${target.name}.`);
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
      showToast(data.error || `Could not send invite to ${target.name}.`);
      return;
    }
    if (data.contactRequest) {
      setContactRequests((prev) =>
        prev.some((r) => r.id === data.contactRequest!.id) ? prev : [data.contactRequest!, ...prev]
      );
    }
    showToast(`Chat invite sent to ${target.name}. They must Accept before chatting.`);
  };

  const handleConnectDiscoveryUser = async (user: DiscoveryUser, openChat = false) => {
    if (user.id === currentUser.id) return;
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
      if (cloudConnected && cloudDirectoryIdsRef.current.has(user.id)) {
        const cloudThreadId = await ensureCloudPrivateThread(user.id);
        if (!cloudThreadId) {
          showToast('Could not open Firebase cloud chat thread.');
          return;
        }
        const cloudThread: PrivateChatThread = {
          id: cloudThreadId,
          participantIds: [currentUser.id, user.id],
          messages: [],
          unreadCount: 0,
          updatedAtMs: Date.now(),
        };
        updateCurrentUser((u) => ({
          ...u,
          acceptedContactIds: Array.from(new Set([...u.acceptedContactIds, user.id])),
        }));
        setPrivateChats((prev) =>
          prev.some((c) => c.id === cloudThreadId)
            ? prev
            : sortPrivateThreadsNewestFirst([cloudThread, ...prev])
        );
        setActiveTab('chats');
        setRequestedChatId(cloudThreadId);
        setOpenCloudThreadId(cloudThreadId);
        navigate('/chats', true);
        showToast(`Connected with ${user.name}! Cloud chat ready.`);
        return;
      }

      if (!authSessionToken) {
        showToast('Please sign in first to start a chat.');
        return;
      }
      const res = await fetch('/api/chats/thread', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({ peerUserId: user.id }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        thread?: PrivateChatThread;
      };
      if (!res.ok || !data.thread) {
        showToast(data.error || 'Could not open chat.');
        return;
      }

      updateCurrentUser((u) => ({
        ...u,
        acceptedContactIds: Array.from(new Set([...u.acceptedContactIds, user.id])),
      }));
      setPrivateChats((prev) =>
        prev.some((c) => c.id === data.thread!.id) ? prev : [data.thread!, ...prev]
      );
      setActiveTab('chats');
      setRequestedChatId(data.thread.id);
      navigate('/chats', true);
      showToast(`Connected with ${user.name}! Direct chat ready.`);
      return;
    }

    if (currentUser.acceptedContactIds.includes(user.id)) {
      const existingThread = privateChats.find(
        (c) => c.participantIds.includes(currentUser.id) && c.participantIds.includes(user.id)
      );
      if (existingThread && !popiaBlocked) {
        setActiveTab('chats');
        setRequestedChatId(existingThread.id);
        navigate('/chats', true);
      } else {
        showToast(`Already connected with ${user.name}.`);
      }
      return;
    }

    const incomingPending = contactRequests.find(
      (r) => r.fromUserId === user.id && r.toUserId === currentUser.id && r.status === 'pending'
    );
    if (incomingPending) {
      await handleRespondContactRequest(incomingPending.id, 'accepted');
      return;
    }

    const outgoingPending = contactRequests.some(
      (r) => r.fromUserId === currentUser.id && r.toUserId === user.id && r.status === 'pending'
    );
    if (outgoingPending) {
      showToast(`Connection invite already sent to ${user.name} (@${user.username}).`);
      return;
    }

    if (!authSessionToken) {
      showToast('Please sign in first to send a connection invite.');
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
    showToast(`Connection invite sent to ${user.name} (@${user.username})!`);
  };

  const handleBlockUser = async (userId: string) => {
    if (!authSessionToken) return;
    const res = await fetch('/api/users/block', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({ targetUserId: userId }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      blockedUserIds?: string[];
      blockedUsers?: DiscoveryUser[];
    };
    if (!res.ok) {
      showToast(data.error || 'Could not block user.');
      return;
    }

    if (Array.isArray(data.blockedUsers)) {
      setBlockedUsers(data.blockedUsers);
    }
    updateCurrentUser((u) => ({
      ...u,
      blockedUserIds: data.blockedUserIds || Array.from(new Set([...u.blockedUserIds, userId])),
      acceptedContactIds: u.acceptedContactIds.filter((id) => id !== userId),
    }));
    setDirectoryUsers((prev) => prev.filter((u) => u.id !== userId));
    setPrivateChats((prev) => prev.filter((c) => !c.participantIds.includes(userId)));
    setContactRequests((prev) =>
      prev.filter((r) => r.fromUserId !== userId && r.toUserId !== userId)
    );
    setStatuses((prev) => prev.filter((s) => s.ownerId !== userId));
    showToast('User blocked. Their messages, calls, and online status are now hidden.');
  };

  const handleUnblockUser = async (userId: string) => {
    if (!authSessionToken) return;
    const res = await fetch('/api/users/unblock', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({ targetUserId: userId }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      blockedUserIds?: string[];
      blockedUsers?: DiscoveryUser[];
    };
    if (!res.ok) {
      showToast(data.error || 'Could not unblock user.');
      return;
    }

    if (Array.isArray(data.blockedUsers)) {
      setBlockedUsers(data.blockedUsers);
    } else {
      setBlockedUsers((prev) => prev.filter((b) => b.id !== userId));
    }
    updateCurrentUser((u) => ({
      ...u,
      blockedUserIds: data.blockedUserIds || u.blockedUserIds.filter((id) => id !== userId),
    }));
    void loadLiveSocialData(authSessionToken, currentUser.id);
    showToast('User unblocked.');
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

  const hasSession = isAuthenticated && Boolean(authSessionToken);
  const isVerifiedOrgUser =
    currentUser.accountKind === 'org' && Boolean(currentUser.verifiedOrgEmail);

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

  const visibleAlerts = [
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
            onClick={() => setQrOpen(true)}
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
                  Signed in as Member
                  {currentUser.schoolName ? ` · ${currentUser.schoolName}` : ''}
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

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('status');
                navigate('/status');
              }}
              className={`md:hidden min-h-[34px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 ${
                activeTab === 'status'
                  ? 'bg-[#0E1F3D] border-[#0E1F3D] text-[#D4AF37]'
                  : 'border-slate-200 text-[#0E1F3D]'
              }`}
            >
              <Clock className="w-3 h-3" />
              <span>Status</span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[34px] px-3 rounded-lg border border-slate-200 hover:border-[#0E1F3D] text-[11px] font-bold text-[#0E1F3D] inline-flex items-center gap-1.5 shrink-0"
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
            requestedChatId={requestedChatId}
            onClearRequestedChat={() => setRequestedChatId(null)}
            onOpenChatThread={handleOpenChatThread}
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
            onBroadcastTypingStatus={handleBroadcastTypingStatus}
            onDeletePrivateMessage={handleDeletePrivateMessage}
            onClearPrivateChat={handleClearPrivateChat}
            onCreateGroup={handleCreateGroup}
            onRespondContactRequest={handleRespondContactRequest}
            onSendContactRequest={handleSendContactRequest}
            onConnectDiscoveryUser={handleConnectDiscoveryUser}
            onBlockUser={handleBlockUser}
            onUnblockUser={handleUnblockUser}
            onRemoveGroupMember={handleRemoveGroupMember}
            onToggleHideOnline={handleToggleHideOnline}
            onReportItem={(targetType, targetId, targetTitle) =>
              setReportTarget({ targetType, targetId, targetTitle })
            }
            onStartCall={handleStartCall}
            autoSaveMediaEnabled={autoSaveMedia}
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
            onUpdateAvatar={(newKey) => {
              updateCurrentUser((u) => {
                const updated = { ...u, avatarKey: newKey };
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
                  body: JSON.stringify({ avatarKey: newKey }),
                }).catch(() => {});
              }
              showToast('Profile picture updated across chats & status!');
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
            onOpenQr={() => setQrOpen(true)}
            onOpenSchool={() => {
              setActiveTab('pages');
              navigate('/pages');
            }}
            onOpenModeration={() => setModerationOpen(true)}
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
                className={`h-full min-h-[48px] flex flex-col items-center justify-center px-1 transition-colors ${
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
        onClose={() => setQrOpen(false)}
        user={currentUser}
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
        onUpdateAvatar={(newKey) => {
          updateCurrentUser((u) => {
            const updated = { ...u, avatarKey: newKey };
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
              body: JSON.stringify({ avatarKey: newKey }),
            }).catch(() => {});
          }
          showToast('Profile picture updated across chats & status!');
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
        onOpenQr={() => setQrOpen(true)}
        onOpenSchool={() => {
          setActiveTab('pages');
          navigate('/pages');
        }}
        onOpenModeration={() => setModerationOpen(true)}
        onSignOut={handleSignOut}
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
        onOpenSchool={() => {
          setActiveTab('pages');
          navigate('/pages');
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
          if (banner.threadId) {
            setActiveTab('chats');
            setRequestedChatId(banner.threadId);
            navigate('/chats');
          } else if (banner.kind === 'page' || banner.kind === 'event' || banner.pageId) {
            setActiveTab('updates');
            navigate('/updates');
          } else {
            setActiveTab('chats');
            navigate('/chats');
          }
        }}
        onDismiss={() => setInAppBanner(null)}
      />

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
