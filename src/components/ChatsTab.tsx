import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Camera,
  Check,
  CheckCheck,
  Compass,
  Contact,
  Copy,
  Download,
  Film,
  Flag,
  GraduationCap,
  Image as ImageIcon,
  Lock,
  MapPin,
  Megaphone,
  MessageCircle,
  Mic,
  MoreVertical,
  Music,
  Navigation,
  Pause,
  Phone,
  PhoneMissed,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { MEETING_SPOT_PRESETS } from '../config/schoolStageData';
import { UiStrings } from '../i18n/translations';
import {
  CallType,
  ChatMessage,
  CommunityGroup,
  ContactRequest,
  DiscoveryUser,
  EducationEntry,
  EducationLevel,
  InviteContactCandidate,
  MatchedSchoolStageContact,
  MissedCallRecord,
  OfflineCatchUpSummary,
  PrivateChatThread,
  School,
  SharedLocation,
  TypingActivityStatus,
  UserProfile,
  VoiceNotePayload,
} from '../types';
import {
  INVITE_SHARE_MESSAGE,
  INVITE_URL,
  NormalizedDeviceContact,
  buildSmsInviteHref,
  buildWhatsAppInviteHref,
  hasCapacitorNativeContacts,
  normalizePhonePlus27,
  readCapacitorNativeContacts,
  validateStrictPhoneParts,
} from '../utils/phone';
import {
  addDismissedSuggestion,
  clearDismissedSuggestions,
  clearRecentFriendSearches,
  readCachedDeviceContacts,
  readDismissedSuggestions,
  readRecentFriendSearches,
  recordRecentFriendSearch,
  saveCachedDeviceContacts,
} from '../utils/deviceSession';
import { buildPeopleYouMayKnow } from '../utils/suggestedFriends';
import { auth } from '../firebase';
import {
  matchCloudContactsByPhone,
  searchCloudMembers,
  uploadMediaToFirebaseStorage,
  uploadVoiceNoteToFirebaseStorage,
} from '../services/firebaseCloud';
import { saveMediaToPhone } from '../utils/mediaSave';
import { UserAvatar } from './MediaArtwork';
import { StrictPhoneInput } from './StrictPhoneInput';
import { SuggestedFriendCard } from './SuggestedFriendCard';

interface ContactPickerEntry {
  name?: string[];
  tel?: string[];
  email?: string[];
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select?: (
      properties: Array<'name' | 'tel' | 'email'>,
      options?: { multiple?: boolean }
    ) => Promise<ContactPickerEntry[]>;
  };
}

interface ChatsTabProps {
  currentUser: UserProfile;
  directoryUsers: UserProfile[];
  suggestedFriends: DiscoveryUser[];
  privateChats: PrivateChatThread[];
  blockedUsers: DiscoveryUser[];
  groups: CommunityGroup[];
  contactRequests: ContactRequest[];
  authSessionToken: string | null;
  cloudConnected?: boolean;
  cloudUserEmail?: string | null;
  onConnectCloudSync?: () => Promise<void> | void;
  matchedPhoneContacts?: MatchedSchoolStageContact[];
  missedCalls?: MissedCallRecord[];
  offlineCatchUpSummary?: OfflineCatchUpSummary | null;
  onDismissOfflineCatchUp?: () => void;
  onOpenUpdates?: () => void;
  onClearMissedCallsForPeer?: (peerUserId: string) => void;
  onContactsMatched?: (
    contacts: NormalizedDeviceContact[],
    matched: MatchedSchoolStageContact[]
  ) => void;
  sectionMode?: 'chats' | 'find-friends' | 'people' | 'contacts' | 'same-school';
  isVisible?: boolean;
  chatResetSignal?: number;
  requestedChatId?: string | null;
  onClearRequestedChat?: () => void;
  onOpenChatThread?: (chatId: string | null) => void;
  onOpenSection?: (section: 'chats' | 'find-friends' | 'people' | 'contacts' | 'same-school') => void;
  schools?: School[];
  onUpdateSchoolName?: (schoolName: string) => Promise<void> | void;
  onUpdateEducation?: (education: {
    schoolName: string;
    educationLevel?: EducationLevel;
    graduationYear?: string;
    educationHistory: EducationEntry[];
  }) => Promise<void> | void;
  onDismissSuggestedFriend?: (targetUserId: string) => void;
  onResetDismissedSuggestions?: () => void;
  t: UiStrings;
  onSendPrivateMessage: (chatId: string, msg: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  onSendGroupMessage: (groupId: string, msg: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  onBroadcastTypingStatus?: (chatId: string, status: TypingActivityStatus) => void;
  onDeletePrivateMessage?: (
    chatId: string,
    messageId: string,
    mode: 'me' | 'everyone'
  ) => Promise<void> | void;
  onClearPrivateChat?: (chatId: string) => Promise<void> | void;
  onCreateGroup: (name: string, description: string, memberIds: string[]) => Promise<void> | void;
  onRespondContactRequest: (requestId: string, decision: 'accepted' | 'declined' | 'blocked') => void;
  onSendContactRequest: (toUserId: string) => void;
  onConnectDiscoveryUser: (user: DiscoveryUser, openChat?: boolean) => void;
  onBlockUser: (userId: string) => void;
  onUnblockUser: (userId: string) => void;
  onRemoveGroupMember: (groupId: string, memberId: string) => void;
  onToggleHideOnline: () => void;
  onReportItem: (targetType: 'chat' | 'group' | 'profile', targetId: string, targetTitle: string) => void;
  onStartCall: (
    callType: CallType,
    targetType: 'private' | 'group',
    targetId: string,
    peerUserId: string,
    peerName: string,
    peerAvatarKey: string
  ) => void;
  autoSaveMediaEnabled?: boolean;
  onToast: (msg: string) => void;
}

export const ChatsTab: React.FC<ChatsTabProps> = ({
  currentUser,
  directoryUsers,
  suggestedFriends,
  blockedUsers,
  privateChats,
  groups,
  contactRequests,
  authSessionToken,
  cloudConnected = false,
  matchedPhoneContacts = [],
  missedCalls = [],
  offlineCatchUpSummary = null,
  onDismissOfflineCatchUp,
  onOpenUpdates,
  onClearMissedCallsForPeer,
  onContactsMatched,
  sectionMode = 'chats',
  isVisible = true,
  chatResetSignal = 0,
  requestedChatId,
  onClearRequestedChat,
  onOpenChatThread,
  onOpenSection,
  schools = [],
  onUpdateSchoolName,
  onUpdateEducation,
  onDismissSuggestedFriend,
  onResetDismissedSuggestions,
  t,
  onSendPrivateMessage,
  onSendGroupMessage,
  onBroadcastTypingStatus,
  onDeletePrivateMessage,
  onClearPrivateChat,
  onCreateGroup,
  onRespondContactRequest,
  onSendContactRequest,
  onConnectDiscoveryUser,
  onBlockUser,
  onUnblockUser,
  onRemoveGroupMember,
  onToggleHideOnline,
  onReportItem,
  onStartCall,
  autoSaveMediaEnabled = false,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'private' | 'groups'>('private');
  const [peopleSubTab, setPeopleSubTab] = useState<'search' | 'contacts' | 'same-school'>('search');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [activeThreadMissedBanner, setActiveThreadMissedBanner] = useState<MissedCallRecord | null>(
    null
  );
  const [messageMenuTarget, setMessageMenuTarget] = useState<ChatMessage | null>(null);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [clearChatConfirmOpen, setClearChatConfirmOpen] = useState(false);
  const [deletingMessageBusy, setDeletingMessageBusy] = useState(false);
  const [activityClockTick, setActivityClockTick] = useState(0);
  const typingStatusSentRef = useRef<{ chatId: string | null; status: TypingActivityStatus }>({
    chatId: null,
    status: null,
  });
  const typingIdleTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const [blockedModalOpen, setBlockedModalOpen] = useState(false);
  const [groupMembersOpen, setGroupMembersOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);

  // Real-time Find Friends Search (2 Options: Name & Surname OR Phone Number + optional Year) & Contact Sync state
  const [searchMode, setSearchMode] = useState<'name' | 'phone'>('name');
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [searchYearFilter, setSearchYearFilter] = useState('');
  const [searchCountryCode, setSearchCountryCode] = useState('+27');
  const [searchPhoneDigits, setSearchPhoneDigits] = useState('');
  const [searchPhoneError, setSearchPhoneError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<DiscoveryUser[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [syncingContacts, setSyncingContacts] = useState(false);
  const [hasSyncedContacts, setHasSyncedContacts] = useState(matchedPhoneContacts.length > 0);
  const [friendsOnSchoolStage, setFriendsOnSchoolStage] = useState<MatchedSchoolStageContact[]>(
    matchedPhoneContacts
  );
  const [inviteToSchoolStage, setInviteToSchoolStage] = useState<InviteContactCandidate[]>([]);
  const [contactSyncError, setContactSyncError] = useState<string | null>(null);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [manualContactName, setManualContactName] = useState('');
  const [manualCountryCode, setManualCountryCode] = useState('+27');
  const [manualContactDigits, setManualContactDigits] = useState('');
  const [manualContactPhoneError, setManualContactPhoneError] = useState<string | null>(null);
  const [schoolDraft, setSchoolDraft] = useState(currentUser.schoolName || '');
  const [yearDraft, setYearDraft] = useState(currentUser.graduationYear || '');
  const [savingSchoolDraft, setSavingSchoolDraft] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    readRecentFriendSearches(currentUser.id)
  );
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<string[]>(() =>
    readDismissedSuggestions(currentUser.id)
  );
  const [suggestionFilter, setSuggestionFilter] = useState<
    'all' | 'classmate' | 'mutual' | 'contact' | 'recent-search' | 'nearby'
  >('all');
  const [chatListSearch, setChatListSearch] = useState('');
  const [newChatModalOpen, setNewChatModalOpen] = useState(false);
  const [newChatModalTab, setNewChatModalTab] = useState<'search' | 'contacts' | 'classmates'>('search');
  const vcfInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const prevSectionModeRef = useRef(sectionMode);
  const prevChatResetSignalRef = useRef(chatResetSignal);

  const supportsNativeCapacitorContacts = hasCapacitorNativeContacts();
  const supportsWebContactPicker =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as NavigatorWithContacts).contacts?.select);
  const supportsContactPicker = supportsNativeCapacitorContacts || supportsWebContactPicker;
  const supportsNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    setSchoolDraft(currentUser.schoolName || '');
    setYearDraft(currentUser.graduationYear || '');
  }, [currentUser.schoolName, currentUser.graduationYear]);

  useEffect(() => {
    setRecentSearches(readRecentFriendSearches(currentUser.id));
    setDismissedSuggestionIds(readDismissedSuggestions(currentUser.id));
  }, [currentUser.id]);

  useEffect(() => {
    if (matchedPhoneContacts.length > 0) {
      setFriendsOnSchoolStage((prev) => {
        const byId = new Map(prev.map((m) => [m.user.id, m]));
        for (const item of matchedPhoneContacts) {
          if (!byId.has(item.user.id)) byId.set(item.user.id, item);
        }
        return Array.from(byId.values());
      });
      setHasSyncedContacts(true);
    }
  }, [matchedPhoneContacts]);

  useEffect(() => {
    const resetChanged = chatResetSignal !== prevChatResetSignalRef.current;
    prevSectionModeRef.current = sectionMode;
    prevChatResetSignalRef.current = chatResetSignal;
    if (resetChanged && !requestedChatId) {
      setActiveChatId(null);
      setActiveGroupId(null);
    }
  }, [sectionMode, chatResetSignal, requestedChatId]);

  useEffect(() => {
    if (!requestedChatId) return;
    setSubTab('private');
    setActiveGroupId(null);
    setActiveChatId(requestedChatId);
    onClearRequestedChat?.();
  }, [requestedChatId, onClearRequestedChat]);

  useEffect(() => {
    onOpenChatThread?.(isVisible && sectionMode === 'chats' ? activeChatId : null);
  }, [activeChatId, isVisible, sectionMode, onOpenChatThread]);

  // Preserve a missed-call banner inside the opened thread while clearing the Chats list badge
  useEffect(() => {
    if (!activeChatId) {
      setActiveThreadMissedBanner(null);
      return;
    }
    const thread = privateChats.find((c) => c.id === activeChatId);
    const otherId = thread?.participantIds.find((pid) => pid !== currentUser.id);
    if (!otherId) return;
    const latestMissed = missedCalls.find((mc) => mc.peerUserId === otherId);
    if (latestMissed) {
      setActiveThreadMissedBanner(latestMissed);
      onClearMissedCallsForPeer?.(otherId);
    }
  }, [activeChatId, privateChats, currentUser.id, missedCalls, onClearMissedCallsForPeer]);

  // Composer state
  const [draftText, setDraftText] = useState('');
  const [draftMedia, setDraftMedia] = useState<{
    kind: 'image' | 'video' | 'audio';
    mediaUrl: string;
    fileName: string;
  } | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [savingMediaId, setSavingMediaId] = useState<string | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [lightboxFileName, setLightboxFileName] = useState<string | undefined>(undefined);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [customPlaceName, setCustomPlaceName] = useState('');
  const [customAddress, setCustomAddress] = useState('');
  const [directionsLocation, setDirectionsLocation] = useState<SharedLocation | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  // Voice note & inline music playback state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [draftVoice, setDraftVoice] = useState<VoiceNotePayload | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioProgress, setAudioProgress] = useState<{
    id: string;
    currentTime: number;
    duration: number;
  } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordSecondsRef = useRef<number>(0);
  const recordingCancelledRef = useRef<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoSavedMessageIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (sectionMode === 'contacts' || sectionMode === 'people') setPeopleSubTab('contacts');
    if (sectionMode === 'same-school') setPeopleSubTab('same-school');
    if (sectionMode === 'find-friends') setPeopleSubTab('search');
  }, [sectionMode]);

  const emitTypingTransition = (chatId: string | null, nextStatus: TypingActivityStatus) => {
    if (!chatId || !onBroadcastTypingStatus) return;
    if (
      typingStatusSentRef.current.chatId === chatId &&
      typingStatusSentRef.current.status === nextStatus
    ) {
      return;
    }
    typingStatusSentRef.current = { chatId, status: nextStatus };
    onBroadcastTypingStatus(chatId, nextStatus);
  };

  const clearOwnActivityStatus = (chatId?: string | null) => {
    if (typingIdleTimerRef.current) {
      window.clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }
    const targetId = chatId ?? typingStatusSentRef.current.chatId;
    if (targetId && typingStatusSentRef.current.status !== null) {
      emitTypingTransition(targetId, null);
    }
  };

  const handleComposerTextChange = (nextVal: string) => {
    setDraftText(nextVal);
    if (!activeChatId) return;
    if (typingIdleTimerRef.current) {
      window.clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }
    if (!nextVal.trim()) {
      emitTypingTransition(activeChatId, null);
      return;
    }
    emitTypingTransition(activeChatId, 'typing');
    const chatSnapshot = activeChatId;
    typingIdleTimerRef.current = window.setTimeout(() => {
      typingIdleTimerRef.current = null;
      emitTypingTransition(chatSnapshot, null);
    }, 2500);
  };

  useEffect(() => {
    const prevChatId = typingStatusSentRef.current.chatId;
    if (prevChatId && prevChatId !== activeChatId && typingStatusSentRef.current.status !== null) {
      clearOwnActivityStatus(prevChatId);
    }
    setChatMenuOpen(false);
    setMessageMenuTarget(null);
  }, [activeChatId]);

  useEffect(() => {
    const hasAnyPeerActivity = privateChats.some((c) => {
      const otherId = c.participantIds.find((id) => id !== currentUser.id);
      return Boolean(otherId && c.typingStatus?.[otherId]);
    });
    if (!hasAnyPeerActivity) return;
    const interval = window.setInterval(() => {
      setActivityClockTick((n) => n + 1);
    }, 2000);
    return () => window.clearInterval(interval);
  }, [privateChats, currentUser.id]);

  const getPartnerActivityStatus = (
    chat: PrivateChatThread | null | undefined,
    partnerId?: string
  ): TypingActivityStatus => {
    void activityClockTick;
    if (!chat || !partnerId) return null;
    const status = chat.typingStatus?.[partnerId];
    if (status !== 'typing' && status !== 'recording') return null;
    const updatedAt = chat.typingUpdatedAt?.[partnerId];
    const maxAgeMs = status === 'recording' ? 60000 : 8000;
    if (typeof updatedAt === 'number' && Date.now() - updatedAt > maxAgeMs) {
      return null;
    }
    return status;
  };

  useEffect(() => {
    return () => {
      clearOwnActivityStatus();
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      if (audioRef.current) audioRef.current.pause();
    };
  }, []);

  const getUser = (id: string) => directoryUsers.find((u) => u.id === id);

  const formatRoleLabel = (role?: string) =>
    !role || role === 'Public / Parent / Elder' ? 'Member' : role;

  const blobToDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Could not read file.'));
        }
      };
      reader.onerror = () => reject(new Error('Could not read selected file.'));
      reader.readAsDataURL(blob);
    });

  const uploadMediaToCloud = async (
    fileOrBlob: Blob | File,
    mimeType: string,
    fileName: string,
    threadId?: string
  ): Promise<string> => {
    const resolvedMime = mimeType || fileOrBlob.type || 'application/octet-stream';
    if (auth.currentUser?.emailVerified) {
      try {
        const folder = threadId ? `chatMedia/${threadId}` : undefined;
        return await uploadMediaToFirebaseStorage(fileOrBlob, resolvedMime, fileName, folder);
      } catch {
        // Fallback to Express media storage if Firebase Storage bucket/CORS is unavailable
      }
    }
    const dataUrl = await blobToDataUrl(fileOrBlob);
    if (!authSessionToken) {
      if (dataUrl.length <= 2048) return dataUrl;
      throw new Error('Connect Google Cloud Sync or sign in to upload media files.');
    }
    const res = await fetch('/api/media/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({ dataUrl, mimeType: resolvedMime, fileName }),
    });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Could not upload media to cloud storage.');
    }
    return data.url;
  };

  const uploadVoiceNoteBlob = async (
    blob: Blob,
    mimeType: string,
    threadId: string
  ): Promise<string> => {
    const msgId = `vn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (auth.currentUser?.emailVerified) {
      try {
        return await uploadVoiceNoteToFirebaseStorage(blob, threadId, msgId, mimeType);
      } catch {
        // Fallback to Express media endpoint if Firebase Storage fails
      }
    }
    const ext = mimeType.includes('mp4')
      ? 'm4a'
      : mimeType.includes('ogg')
      ? 'ogg'
      : 'webm';
    const dataUrl = await blobToDataUrl(blob);
    if (!authSessionToken) {
      throw new Error('Could not upload voice note. Please check your connection and try again.');
    }
    const res = await fetch('/api/media/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSessionToken}`,
      },
      body: JSON.stringify({
        dataUrl,
        mimeType,
        fileName: `${msgId}.${ext}`,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Could not upload voice note.');
    }
    return data.url;
  };

  const handleSaveMediaToPhone = async (
    id: string,
    url: string,
    kind: 'image' | 'video' | 'audio' | 'voice',
    fileName?: string
  ) => {
    setSavingMediaId(id);
    try {
      const res = await saveMediaToPhone({
        url,
        fileName,
        kind,
        preferNativeShare: true,
      });
      if (res.ok) {
        onToast(
          res.method === 'share'
            ? `Opened Save sheet for ${res.fileName || 'file'}.`
            : `Saved ${res.fileName || 'file'} to your phone Downloads / Gallery.`
        );
      } else if (res.error && res.error !== 'Save cancelled.') {
        onToast(res.error);
      }
    } finally {
      setSavingMediaId((curr) => (curr === id ? null : curr));
    }
  };

  // Mutual online visibility rule
  const isUserVisiblyOnline = (other?: UserProfile) => {
    if (!other) return false;
    if (currentUser.hideOnlineStatus) return false;
    if (other.hideOnlineStatus) return false;
    return other.isOnline;
  };

  // POPIA Child Safety rule check between two users
  const isPopiaBlockedDirect = (other?: UserProfile) => {
    if (!other) return false;
    const oneIsMinor = Boolean(currentUser.isUnder18 || other.isUnder18);
    if (!oneIsMinor) return false;

    const adult = currentUser.isUnder18 ? other : currentUser;
    const minor = currentUser.isUnder18 ? currentUser : other;

    if (adult.role === 'School Admin' || adult.role === 'Platform Moderator') return false;
    if (adult.parentOfLearnerIds?.includes(minor.id)) return false;
    if (currentUser.isUnder18 && other.isUnder18) return false;

    // Unverified adult or brand/scout partner cannot message or share location with under-18 learner
    return true;
  };

  const pendingIncomingRequests = contactRequests.filter(
    (r) => r.toUserId === currentUser.id && r.status === 'pending'
  );

  const visibleChats = privateChats
    .filter((c) => {
      if (!c.participantIds.includes(currentUser.id)) return false;
      const otherId = c.participantIds.find((id) => id !== currentUser.id);
      if (!otherId || currentUser.blockedUserIds.includes(otherId)) return false;
      return true;
    })
    .sort((a, b) => {
      const aTime =
        (typeof a.updatedAtMs === 'number' && a.updatedAtMs > 0
          ? a.updatedAtMs
          : a.messages[a.messages.length - 1]?.createdAtMs) || 0;
      const bTime =
        (typeof b.updatedAtMs === 'number' && b.updatedAtMs > 0
          ? b.updatedAtMs
          : b.messages[b.messages.length - 1]?.createdAtMs) || 0;
      return bTime - aTime;
    });

  const normalizedChatSearch = chatListSearch.trim().toLowerCase();
  const filteredVisibleChats = normalizedChatSearch
    ? visibleChats.filter((chat) => {
        const otherId = chat.participantIds.find((id) => id !== currentUser.id) || '';
        const other = getUser(otherId);
        const lastMsg = chat.messages[chat.messages.length - 1];
        const haystack = [
          other?.name || '',
          other?.schoolName || '',
          other?.phone || '',
          chat.lastMessageText || '',
          lastMsg?.text || '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(normalizedChatSearch);
      })
    : visibleChats;

  const visibleGroups = groups.filter(
    (g) =>
      g.memberIds.includes(currentUser.id) ||
      currentUser.role === 'School Admin' ||
      currentUser.role === 'Platform Moderator'
  );

  const filteredVisibleGroups = normalizedChatSearch
    ? visibleGroups.filter((g) =>
        `${g.name} ${g.description} ${g.schoolName || ''}`
          .toLowerCase()
          .includes(normalizedChatSearch)
      )
    : visibleGroups;

  const activeChat = visibleChats.find((c) => c.id === activeChatId) || null;
  const activeChatPartner = activeChat
    ? getUser(activeChat.participantIds.find((id) => id !== currentUser.id) || '')
    : undefined;

  const activeGroup = visibleGroups.find((g) => g.id === activeGroupId) || null;
  const totalUnreadMessages = visibleChats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  const visibleSuggestedFriends = buildPeopleYouMayKnow({
    currentUser,
    serverSuggestedFriends: suggestedFriends,
    directoryUsers,
    matchedPhoneContacts: friendsOnSchoolStage,
    cachedDeviceContacts: readCachedDeviceContacts(),
    privateChats,
    recentSearches,
    dismissedIds: dismissedSuggestionIds,
    schools,
  });

  const suggestionCounts = {
    all: visibleSuggestedFriends.length,
    classmate: visibleSuggestedFriends.filter((u) => u.suggestionReason === 'classmate').length,
    mutual: visibleSuggestedFriends.filter((u) => (u.mutualFriendsCount || 0) > 0).length,
    contact: visibleSuggestedFriends.filter((u) => u.suggestionReason === 'contact').length,
    'recent-search': visibleSuggestedFriends.filter((u) => u.suggestionReason === 'recent-search')
      .length,
    nearby: visibleSuggestedFriends.filter(
      (u) => u.suggestionReason === 'same-school' || u.suggestionReason === 'community'
    ).length,
  };

  const filteredSuggestedFriends = visibleSuggestedFriends.filter((person) => {
    if (suggestionFilter === 'all') return true;
    if (suggestionFilter === 'mutual') return (person.mutualFriendsCount || 0) > 0;
    if (suggestionFilter === 'nearby') {
      return person.suggestionReason === 'same-school' || person.suggestionReason === 'community';
    }
    return person.suggestionReason === suggestionFilter;
  });

  const handleDismissSuggestedPerson = (person: DiscoveryUser) => {
    const next = addDismissedSuggestion(currentUser.id, person.id);
    setDismissedSuggestionIds(next);
    onDismissSuggestedFriend?.(person.id);
    onToast(`Removed ${person.name} from People You May Know.`);
  };

  const handleRestoreDismissedSuggestions = () => {
    clearDismissedSuggestions(currentUser.id);
    setDismissedSuggestionIds([]);
    onResetDismissedSuggestions?.();
    onToast('Restored removed friend suggestions.');
  };

  const registeredMembers: DiscoveryUser[] = directoryUsers
    .filter((u) => u.id !== currentUser.id && !currentUser.blockedUserIds.includes(u.id))
    .map((u) => ({
      id: u.id,
      name: u.name,
      username: u.username || u.name.toLowerCase().replace(/\s+/g, ''),
      phone: u.phone,
      accountKind: u.accountKind || 'public',
      role: u.role,
      schoolName: u.schoolName,
      educationLevel: u.educationLevel,
      graduationYear: u.graduationYear,
      educationHistory: u.educationHistory,
      avatarKey: u.avatarKey,
      isUnder18: u.isUnder18,
      isVerifiedAdult: u.isVerifiedAdult,
      isOnline: u.isOnline,
      lastSeen: u.lastSeen || (u.isOnline ? 'Online' : 'Last seen recently'),
    }));

  useEffect(() => {
    if (activeChat || activeGroup) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeChat?.id, activeChat?.messages.length, activeGroup?.id, activeGroup?.messages.length]);

  // Check POPIA permissions for the currently open conversation
  const popiaDirectRestricted = activeChat ? isPopiaBlockedDirect(activeChatPartner) : false;
  const locationRestricted = activeChat
    ? Boolean(
        (currentUser.isUnder18 || activeChatPartner?.isUnder18) &&
          (!activeChatPartner?.isVerifiedAdult ||
            (!activeChatPartner?.parentOfLearnerIds?.includes(currentUser.id) &&
              !currentUser.parentOfLearnerIds?.includes(activeChatPartner.id) &&
              activeChatPartner.role !== 'School Admin'))
      )
    : activeGroup
    ? !activeGroup.isSchoolApprovedEventGroup && Boolean(currentUser.isUnder18)
    : false;

  useEffect(() => {
    if (!autoSaveMediaEnabled || !activeChat) return;
    const incomingMedia = activeChat.messages.filter(
      (m) =>
        m.senderId !== currentUser.id &&
        !m.deletedForEveryone &&
        (m.kind === 'image' || m.kind === 'video' || m.kind === 'audio') &&
        Boolean(m.mediaUrl) &&
        !autoSavedMessageIdsRef.current.has(m.id)
    );
    if (incomingMedia.length === 0) return;
    // Mark initial history as already seen on first open of this chat so old messages don't flood downloads
    if (autoSavedMessageIdsRef.current.size === 0 && activeChat.messages.length > 1) {
      activeChat.messages.forEach((m) => autoSavedMessageIdsRef.current.add(m.id));
      return;
    }
    incomingMedia.forEach((m) => {
      autoSavedMessageIdsRef.current.add(m.id);
      if (m.mediaUrl && (m.kind === 'image' || m.kind === 'video' || m.kind === 'audio')) {
        void saveMediaToPhone({
          url: m.mediaUrl,
          fileName: m.fileName,
          kind: m.kind,
          preferNativeShare: false,
        });
      }
    });
  }, [autoSaveMediaEnabled, activeChat, currentUser.id]);

  const detectSupportedVoiceMime = (): string => {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
      return '';
    }
    const candidates = [
      'audio/mp4',
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/ogg',
    ];
    for (const mime of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch {
        // continue checking next mime
      }
    }
    return '';
  };

  const formatAudioTime = (sec: number): string => {
    const safe = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
    const mins = Math.floor(safe / 60);
    const rem = safe % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  };

  const handleStartRecording = async () => {
    if (popiaDirectRestricted) {
      onToast('POPIA Child Protection: Direct messaging with under-18 learners is blocked.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onToast('Voice note recording is not supported in this browser. Please allow microphone access.');
      return;
    }

    setAttachMenuOpen(false);
    setDraftVoice(null);
    setDraftMedia(null);
    setUploadingVoice(false);
    recordingCancelledRef.current = false;
    recordSecondsRef.current = 0;
    setRecordSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const preferredMime = detectSupportedVoiceMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      const targetThreadId = activeChat?.id || activeGroup?.id || currentUser.id;
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recordingCancelledRef.current) {
          chunksRef.current = [];
          setUploadingVoice(false);
          return;
        }
        const resolvedType = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: resolvedType });
        chunksRef.current = [];
        const dur = Math.max(1, recordSecondsRef.current);

        if (!blob || blob.size === 0) {
          setUploadingVoice(false);
          onToast('No audio was captured. Speak closer to the microphone and try again.');
          return;
        }

        setUploadingVoice(true);
        try {
          const permanentUrl = await uploadVoiceNoteBlob(blob, resolvedType, targetThreadId);
          const waveform = Array.from({ length: 16 }, (_, idx) => 5 + ((idx * 7 + dur * 3) % 13));
          setDraftVoice({
            durationSec: dur,
            waveform,
            label: `${t.audioMessage} (${formatAudioTime(dur)})`,
            audioUrl: permanentUrl,
          });
        } catch (err) {
          onToast(
            err instanceof Error && err.message
              ? err.message
              : 'Could not upload voice note to cloud storage.'
          );
          setDraftVoice(null);
        } finally {
          setUploadingVoice(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);

      if (activeChatId) {
        if (typingIdleTimerRef.current) {
          window.clearTimeout(typingIdleTimerRef.current);
          typingIdleTimerRef.current = null;
        }
        emitTypingTransition(activeChatId, 'recording');
      }

      timerRef.current = window.setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
      }, 1000);
    } catch {
      setIsRecording(false);
      onToast('Microphone permission is required to record voice notes.');
    }
  };

  const handleStopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    if (activeChatId) {
      emitTypingTransition(activeChatId, null);
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      setUploadingVoice(true);
      try {
        mediaRecorderRef.current.requestData?.();
      } catch {
        // ignore if requestData is unsupported
      }
      mediaRecorderRef.current.stop();
    }
  };

  const handleCancelRecording = () => {
    recordingCancelledRef.current = true;
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    setUploadingVoice(false);
    setDraftVoice(null);
    if (activeChatId) emitTypingTransition(activeChatId, null);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      chunksRef.current = [];
      mediaRecorderRef.current.stop();
    }
  };

  const handleTogglePlayAudio = (id: string, audioUrl?: string, fallbackDurationSec = 0) => {
    if (playingId === id && audioRef.current) {
      audioRef.current.pause();
      setPlayingId(null);
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }

    if (!audioUrl || audioUrl.startsWith('blob:')) {
      onToast('Audio file is unavailable for playback.');
      setPlayingId(null);
      return;
    }

    const audio = new Audio();
    audio.src = audioUrl;
    audio.muted = false;
    audio.volume = 1.0;
    audio.preload = 'auto';
    audio.setAttribute('playsinline', 'true');
    (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    audioRef.current = audio;

    setPlayingId(id);
    setAudioProgress({
      id,
      currentTime: 0,
      duration: fallbackDurationSec || 0,
    });

    audio.onloadedmetadata = () => {
      if (audioRef.current !== audio) return;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallbackDurationSec;
      setAudioProgress({ id, currentTime: audio.currentTime, duration: dur });
    };

    audio.ontimeupdate = () => {
      if (audioRef.current !== audio) return;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallbackDurationSec;
      setAudioProgress({ id, currentTime: audio.currentTime, duration: dur });
    };

    audio.onended = () => {
      if (audioRef.current !== audio) return;
      setPlayingId(null);
      setAudioProgress(null);
    };

    audio.onerror = () => {
      if (audioRef.current !== audio) return;
      setPlayingId(null);
      setAudioProgress(null);
      onToast('Could not play audio on this device. Tap Save to Phone to open locally.');
    };

    // Trigger playback directly inside the user's tap gesture for loud mobile speaker playback
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setPlayingId(null);
        onToast('Tap Play again to enable loud speaker audio playback.');
      });
    }
  };

  const handleSeekAudio = (id: string, nextTime: number) => {
    if (audioRef.current && playingId === id) {
      audioRef.current.currentTime = nextTime;
      setAudioProgress((prev) => (prev && prev.id === id ? { ...prev, currentTime: nextTime } : prev));
    }
  };

  const handleTogglePlayVoice = (id: string, payload: VoiceNotePayload) => {
    handleTogglePlayAudio(id, payload.audioUrl, payload.durationSec);
  };

  const handlePickMediaFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachMenuOpen(false);
    if (!file) return;
    if (popiaDirectRestricted) {
      onToast('POPIA Child Protection: Sending media to under-18 learners is blocked.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      onToast('Please choose a photo, video, or music file smaller than 25 MB.');
      return;
    }
    const lowerName = file.name.toLowerCase();
    const isAudio =
      file.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg|flac)$/i.test(lowerName);
    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(lowerName);
    const resolvedMime =
      file.type || (isAudio ? 'audio/mpeg' : isVideo ? 'video/mp4' : 'image/jpeg');
    const targetThreadId = activeChat?.id || activeGroup?.id || currentUser.id;

    setUploadingMedia(true);
    try {
      const cloudUrl = await uploadMediaToCloud(file, resolvedMime, file.name, targetThreadId);
      setDraftVoice(null);
      setDraftMedia({
        kind: isAudio ? 'audio' : isVideo ? 'video' : 'image',
        mediaUrl: cloudUrl,
        fileName: file.name,
      });
    } catch (err) {
      onToast(
        err instanceof Error && err.message
          ? err.message
          : 'Could not upload media file.'
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSendTextOrVoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (popiaDirectRestricted) {
      onToast('POPIA Protection: This message cannot be sent.');
      return;
    }
    if (uploadingVoice || uploadingMedia) {
      onToast('Please wait a moment while your upload finishes…');
      return;
    }

    if (activeChat) {
      clearOwnActivityStatus(activeChat.id);
    }

    if (draftMedia) {
      const msg: Omit<ChatMessage, 'id' | 'timestamp'> = {
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatarKey: currentUser.avatarKey,
        kind: draftMedia.kind,
        mediaUrl: draftMedia.mediaUrl,
        mediaCaption: draftText.trim() || undefined,
        fileName: draftMedia.fileName,
      };
      if (activeChat) onSendPrivateMessage(activeChat.id, msg);
      if (activeGroup) onSendGroupMessage(activeGroup.id, msg);
      setDraftMedia(null);
      setDraftText('');
      return;
    }

    if (draftVoice) {
      if (!draftVoice.audioUrl || draftVoice.audioUrl.startsWith('blob:')) {
        onToast('Voice note audio is still preparing. Please wait a second and tap Send again.');
        return;
      }
      const msg: Omit<ChatMessage, 'id' | 'timestamp'> = {
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatarKey: currentUser.avatarKey,
        kind: 'voice',
        voiceNote: draftVoice,
      };
      if (activeChat) onSendPrivateMessage(activeChat.id, msg);
      if (activeGroup) onSendGroupMessage(activeGroup.id, msg);
      setDraftVoice(null);
      return;
    }

    if (!draftText.trim()) return;
    const msg: Omit<ChatMessage, 'id' | 'timestamp'> = {
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatarKey: currentUser.avatarKey,
      kind: 'text',
      text: draftText.trim(),
    };
    if (activeChat) onSendPrivateMessage(activeChat.id, msg);
    if (activeGroup) onSendGroupMessage(activeGroup.id, msg);
    setDraftText('');
  };

  const sendLocationCard = (loc: Omit<SharedLocation, 'timestamp'>) => {
    if (locationRestricted || popiaDirectRestricted) {
      onToast('POPIA Child Protection: Location sharing is disabled for this conversation.');
      return;
    }
    const payload: SharedLocation = {
      ...loc,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const msg: Omit<ChatMessage, 'id' | 'timestamp'> = {
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatarKey: currentUser.avatarKey,
      kind: 'location',
      location: payload,
    };
    if (activeChat) onSendPrivateMessage(activeChat.id, msg);
    if (activeGroup) onSendGroupMessage(activeGroup.id, msg);
    setLocationPickerOpen(false);
    setCustomPlaceName('');
    setCustomAddress('');
    onToast(`Shared location: ${loc.placeName}`);
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      onToast('GPS is unavailable on this browser. Choose a meeting spot or enter a custom address.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        sendLocationCard({
          placeName: 'My Current GPS Location',
          address: `GPS Pin (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
          lat: Number(pos.coords.latitude.toFixed(4)),
          lng: Number(pos.coords.longitude.toFixed(4)),
        });
      },
      () => {
        onToast('Could not detect GPS location. Choose a meeting spot or enter a custom address.');
      },
      { timeout: 4500 }
    );
  };

  const effectiveSearchQuery =
    searchMode === 'phone'
      ? (() => {
          const check = validateStrictPhoneParts(searchCountryCode, searchPhoneDigits, {
            allowPartialForSearch: true,
          });
          return check.valid ? check.e164 : '';
        })()
      : userSearchQuery.trim();

  const cleanYearFilter = searchYearFilter.replace(/\D/g, '').slice(0, 4);

  useEffect(() => {
    const rawQuery = effectiveSearchQuery.trim();
    if (!authSessionToken) {
      setSearchResults([]);
      setSearchingUsers(false);
      return;
    }
    if (searchMode === 'phone' && searchPhoneDigits.startsWith('0')) {
      setSearchResults([]);
      setSearchingUsers(false);
      return;
    }

    let cancelled = false;
    setSearchingUsers(true);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          mode: searchMode,
          q: rawQuery,
        });
        if (cleanYearFilter) {
          params.set('year', cleanYearFilter);
        }

        const [apiUsers, cloudUsers] = await Promise.all([
          fetch(`/api/users/search?${params.toString()}`, {
            headers: { Authorization: `Bearer ${authSessionToken}` },
          })
            .then(async (res) => {
              if (!res.ok) return [] as DiscoveryUser[];
              const data = (await res.json()) as { users?: DiscoveryUser[] };
              return Array.isArray(data.users) ? data.users : [];
            })
            .catch(() => [] as DiscoveryUser[]),
          (rawQuery || cleanYearFilter) && auth.currentUser?.emailVerified
            ? searchCloudMembers(searchMode, rawQuery)
                .then((list) =>
                  cleanYearFilter
                    ? list.filter(
                        (u) =>
                          u.graduationYear === cleanYearFilter ||
                          u.educationHistory?.some((e) => e.year === cleanYearFilter)
                      )
                    : list
                )
                .catch(() => [] as DiscoveryUser[])
            : Promise.resolve([] as DiscoveryUser[]),
        ]);

        if (!cancelled) {
          const merged: DiscoveryUser[] = [];
          const seenIds = new Set<string>();
          for (const u of [...cloudUsers, ...apiUsers]) {
            if (u.id === currentUser.id || currentUser.blockedUserIds.includes(u.id)) continue;
            if (seenIds.has(u.id)) continue;
            seenIds.add(u.id);
            merged.push(u);
          }
          setSearchResults(merged);
        }
      } catch {
        if (!cancelled) {
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingUsers(false);
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    effectiveSearchQuery,
    cleanYearFilter,
    searchMode,
    searchPhoneDigits,
    authSessionToken,
    cloudConnected,
    currentUser.id,
    currentUser.blockedUserIds.length,
    directoryUsers.length,
  ]);

  // Remember recent Name & Surname searches so matching members appear in People You May Know
  useEffect(() => {
    if (searchMode !== 'name') return;
    const trimmed = userSearchQuery.trim();
    if (trimmed.length < 2 || /^[+\d\s()-]+$/.test(trimmed)) return;
    const timer = window.setTimeout(() => {
      const updated = recordRecentFriendSearch(currentUser.id, trimmed);
      setRecentSearches(updated);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [userSearchQuery, searchMode, currentUser.id]);

  const isPopiaBlockedDiscovery = (user: DiscoveryUser) => {
    const existingProfile = getUser(user.id);
    if (existingProfile) return isPopiaBlockedDirect(existingProfile);
    const oneIsMinor = Boolean(currentUser.isUnder18 || user.isUnder18);
    if (!oneIsMinor) return false;
    if (currentUser.role === 'School Admin' || currentUser.role === 'Platform Moderator') return false;
    if (user.role === 'School Admin' || user.role === 'Platform Moderator') return false;
    if (currentUser.isUnder18 && user.isUnder18) return false;
    return true;
  };

  const hasPendingOutgoingRequest = (userId: string) =>
    contactRequests.some(
      (r) => r.fromUserId === currentUser.id && r.toUserId === userId && r.status === 'pending'
    );

  const matchFormattedContacts = async (
    formatted: NormalizedDeviceContact[],
    appendMode = false
  ) => {
    if (!authSessionToken) {
      throw new Error('Sign in first to compare contacts with SchoolStage.');
    }

    const [apiData, cloudMatches] = await Promise.all([
      fetch('/api/users/match-contacts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({ contacts: formatted }),
      }).then(async (res) => {
        if (!res.ok) {
          throw new Error('Could not compare contacts with SchoolStage directory.');
        }
        return (await res.json()) as {
          friendsOnSchoolStage?: MatchedSchoolStageContact[];
          inviteToSchoolStage?: InviteContactCandidate[];
        };
      }),
      auth.currentUser?.emailVerified
        ? matchCloudContactsByPhone(formatted).catch(() => [] as MatchedSchoolStageContact[])
        : Promise.resolve([] as MatchedSchoolStageContact[]),
    ]);

    const matchedById = new Map<string, MatchedSchoolStageContact>();
    for (const m of [...cloudMatches, ...(apiData.friendsOnSchoolStage || [])]) {
      if (!matchedById.has(m.user.id)) {
        matchedById.set(m.user.id, m);
      }
    }
    const nextMatched = Array.from(matchedById.values());
    const matchedPhones = new Set(
      nextMatched.map((m) => normalizePhonePlus27(m.user.phone || '')).filter(Boolean)
    );
    const nextInvite = (apiData.inviteToSchoolStage || []).filter((cand) => {
      const p = cand.phone ? normalizePhonePlus27(cand.phone) : '';
      return !p || !matchedPhones.has(p);
    });

    if (appendMode) {
      setFriendsOnSchoolStage((prev) => {
        const merged = [...prev];
        for (const item of nextMatched) {
          if (!merged.some((m) => m.user.id === item.user.id)) {
            merged.unshift(item);
          }
        }
        return merged;
      });
      setInviteToSchoolStage((prev) => {
        const merged = [...prev];
        for (const cand of nextInvite) {
          const key = `${cand.phone || ''}|${cand.name.toLowerCase()}`;
          if (!merged.some((m) => `${m.phone || ''}|${m.name.toLowerCase()}` === key)) {
            merged.unshift(cand);
          }
        }
        return merged;
      });
    } else {
      setFriendsOnSchoolStage(nextMatched);
      setInviteToSchoolStage(nextInvite);
      saveCachedDeviceContacts(
        formatted.map((c) => ({ name: c.name, tel: c.tel, email: c.email }))
      );
    }
    onContactsMatched?.(formatted, nextMatched);
    setHasSyncedContacts(true);
    return { nextMatched, nextInvite };
  };

  const handleSyncPickContacts = async (stayInCurrentView: boolean | React.MouseEvent = false) => {
    const shouldStay = stayInCurrentView === true;
    if (!shouldStay && sectionMode !== 'contacts') {
      onOpenSection?.('contacts');
    }
    setContactSyncError(null);

    if (supportsNativeCapacitorContacts) {
      setSyncingContacts(true);
      try {
        const formatted = await readCapacitorNativeContacts();
        if (formatted && formatted.length > 0) {
          const { nextMatched } = await matchFormattedContacts(formatted, false);
          onToast(
            `Synced ${formatted.length} device contact${formatted.length === 1 ? '' : 's'}: ${nextMatched.length} already on SchoolStage.`
          );
          return;
        }
      } catch (err) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Could not read Android phone contacts.';
        setContactSyncError(message);
        setSyncingContacts(false);
        return;
      } finally {
        setSyncingContacts(false);
      }
    }

    const nav = navigator as NavigatorWithContacts;
    if (!nav.contacts?.select) {
      setContactSyncError(
        'Direct phonebook permission is supported on Android / Chrome mobile. Here in this browser, you can import a phone contacts file (.vcf) or check any friend’s phone number below.'
      );
      return;
    }

    setSyncingContacts(true);
    try {
      const picked = await nav.contacts.select(['name', 'tel', 'email'], { multiple: true });
      if (!picked || picked.length === 0) {
        setSyncingContacts(false);
        return;
      }

      const formatted: NormalizedDeviceContact[] = picked.map((entry) => ({
        name: Array.isArray(entry.name) ? entry.name[0] || '' : '',
        tel: Array.isArray(entry.tel)
          ? entry.tel.map((t) => normalizePhonePlus27(t) || t).filter(Boolean)
          : [],
        email: Array.isArray(entry.email) ? entry.email : [],
      }));

      const { nextMatched } = await matchFormattedContacts(formatted, false);
      onToast(
        `Synced ${formatted.length} contact${formatted.length === 1 ? '' : 's'}: ${nextMatched.length} already on SchoolStage.`
      );
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? null
          : 'Contact selection was cancelled or could not be completed.';
      if (message) setContactSyncError(message);
    } finally {
      setSyncingContacts(false);
    }
  };

  const handleImportVcfContacts = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setContactSyncError(null);
    setSyncingContacts(true);
    try {
      const text = await file.text();
      const blocks = text.split(/BEGIN:VCARD/i).slice(1);
      const parsed: NormalizedDeviceContact[] = [];
      for (const block of blocks.slice(0, 250)) {
        const fnMatch = block.match(/^FN[^:]*:(.*)$/im);
        const telMatches = [...block.matchAll(/^TEL[^:]*:(.*)$/gim)];
        const emailMatches = [...block.matchAll(/^EMAIL[^:]*:(.*)$/gim)];
        const name = fnMatch?.[1]?.trim() || '';
        const tel = telMatches
          .map((m) => normalizePhonePlus27(m[1]?.trim() || '') || m[1]?.trim() || '')
          .filter(Boolean);
        const email = emailMatches.map((m) => m[1]?.trim() || '').filter(Boolean);
        if (tel.length > 0 || email.length > 0) {
          parsed.push({ name: name || tel[0] || email[0], tel, email });
        }
      }
      if (parsed.length === 0) {
        setContactSyncError('No phone numbers or emails were found inside that .vcf contacts file.');
        return;
      }
      const { nextMatched } = await matchFormattedContacts(parsed, false);
      onToast(
        `Checked ${parsed.length} phonebook contact${parsed.length === 1 ? '' : 's'}: ${nextMatched.length} on SchoolStage.`
      );
    } catch {
      setContactSyncError('Could not read the selected contacts file.');
    } finally {
      setSyncingContacts(false);
    }
  };

  const handleCheckManualContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactSyncError(null);
    const phoneCheck = validateStrictPhoneParts(manualCountryCode, manualContactDigits);
    if (!phoneCheck.valid || !phoneCheck.e164) {
      setManualContactPhoneError(phoneCheck.error);
      setContactSyncError(phoneCheck.error || 'Enter 9 digits without the leading 0 (e.g. 841234567).');
      return;
    }
    setManualContactPhoneError(null);
    const normalizedPhone = phoneCheck.e164;

    setSyncingContacts(true);
    try {
      const { nextMatched } = await matchFormattedContacts(
        [
          {
            name: manualContactName.trim() || normalizedPhone,
            tel: [normalizedPhone],
            email: [],
          },
        ],
        true
      );
      setManualContactName('');
      setManualContactDigits('');
      if (nextMatched.length > 0) {
        onToast(`${nextMatched[0].user.name} is already on SchoolStage!`);
      } else {
        onToast(`${normalizedPhone} is not on SchoolStage yet — added to Invite to SchoolStage.`);
      }
    } catch {
      setContactSyncError('Could not check number right now.');
    } finally {
      setSyncingContacts(false);
    }
  };

  const handleInviteContactCandidate = async (candidate: InviteContactCandidate) => {
    if (supportsNativeShare) {
      try {
        await navigator.share({
          title: 'Join SchoolStage',
          text: INVITE_SHARE_MESSAGE,
          url: INVITE_URL,
        });
        onToast(`Invite shared with ${candidate.name}!`);
        return;
      } catch {
        // Fallback link below
      }
    }
    const anchor = document.createElement('a');
    anchor.href = buildWhatsAppInviteHref(candidate.phone, candidate.name);
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  };

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(INVITE_SHARE_MESSAGE);
      setCopiedInviteLink(true);
      onToast(`Invite message copied: ${INVITE_URL}`);
      window.setTimeout(() => setCopiedInviteLink(false), 2500);
    } catch {
      onToast(INVITE_SHARE_MESSAGE);
    }
  };

  const handleShareInviteGroups = async () => {
    if (supportsNativeShare) {
      try {
        await navigator.share({
          title: 'Join SchoolStage',
          text: INVITE_SHARE_MESSAGE,
          url: INVITE_URL,
        });
        return;
      } catch {
        // User dismissed native share or unsupported; open WhatsApp group share
      }
    }
    const anchor = document.createElement('a');
    anchor.href = buildWhatsAppInviteHref();
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  };

  const renderMessageTicks = (
    msg: ChatMessage,
    partnerId?: string,
    isGroup?: boolean
  ) => {
    const isRead =
      msg.status === 'read' ||
      (partnerId ? Boolean(msg.readBy?.includes(partnerId)) : false) ||
      (isGroup ? (msg.readBy?.length || 0) > 1 : false);
    if (isRead) {
      return (
        <CheckCheck
          className="w-3.5 h-3.5 text-[#38BDF8] shrink-0"
          aria-label="Read"
        />
      );
    }
    if (msg.status === 'delivered') {
      return (
        <CheckCheck
          className="w-3.5 h-3.5 text-slate-400 shrink-0"
          aria-label="Delivered"
        />
      );
    }
    return (
      <Check
        className="w-3.5 h-3.5 text-slate-400 shrink-0"
        aria-label="Sent"
      />
    );
  };

  // Render an active conversation (Private Chat OR Community Group) when on the Chats tab
  if (sectionMode === 'chats' && (activeChat || activeGroup)) {
    const activePartnerActivity = activeChat
      ? getPartnerActivityStatus(activeChat, activeChatPartner?.id)
      : null;
    const clearedCutoff = activeChat?.clearedAtByUserId?.[currentUser.id] ?? 0;
    const rawMessages = activeChat ? activeChat.messages : activeGroup?.messages || [];
    const messages = activeChat
      ? rawMessages.filter((m) => {
          if (m.deletedForUserIds?.includes(currentUser.id)) return false;
          if (clearedCutoff > 0 && typeof m.createdAtMs === 'number' && m.createdAtMs <= clearedCutoff) {
            return false;
          }
          return true;
        })
      : rawMessages;
    const headerTitle = activeChat
      ? activeChatPartner?.name || 'Private Chat'
      : activeGroup?.name || 'Community Group';
    const isGroupAdminViewer =
      activeGroup &&
      (currentUser.id === activeGroup.adminUserId ||
        currentUser.role === 'School Admin' ||
        currentUser.role === 'Platform Moderator');

    return (
      <div className="max-w-4xl mx-auto flex flex-col h-[calc(100dvh-176px)] bg-[#F8FAFC]">
        {/* Conversation Header */}
        <div className="bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between gap-2 shrink-0 relative">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                clearOwnActivityStatus(activeChat?.id);
                setActiveChatId(null);
                setActiveGroupId(null);
              }}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 text-[#0E1F3D]"
              aria-label="Back to chats"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            {activeChat && activeChatPartner ? (
              <div className="relative shrink-0">
                <UserAvatar
                  avatarKey={activeChatPartner.avatarKey}
                  name={activeChatPartner.name}
                  size="sm"
                />
                {isUserVisiblyOnline(activeChatPartner) && (
                  <span
                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                    title="Online"
                  />
                )}
              </div>
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-sans font-bold text-sm text-[#0E1F3D] truncate">{headerTitle}</h2>
              {activeChat && activeChatPartner && (
                <p className="text-[11px] text-slate-500 truncate flex items-center gap-1.5">
                  {activePartnerActivity === 'typing' ? (
                    <span className="text-emerald-600 font-bold tracking-tight">typing...</span>
                  ) : activePartnerActivity === 'recording' ? (
                    <span className="text-emerald-600 font-bold tracking-tight inline-flex items-center gap-1">
                      <Mic className="w-3 h-3 shrink-0" />
                      <span>recording audio...</span>
                    </span>
                  ) : (
                    <>
                      {isUserVisiblyOnline(activeChatPartner) && (
                        <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block shrink-0" />
                      )}
                      <span
                        className={
                          isUserVisiblyOnline(activeChatPartner)
                            ? 'text-emerald-700 font-semibold'
                            : ''
                        }
                      >
                        {currentUser.hideOnlineStatus
                          ? 'Online status hidden'
                          : activeChatPartner.hideOnlineStatus
                          ? 'Status private'
                          : isUserVisiblyOnline(activeChatPartner)
                          ? 'Online'
                          : activeChatPartner.lastSeen || 'Last seen recently'}
                      </span>
                      <span>·</span>
                      <span className="truncate">{formatRoleLabel(activeChatPartner.role)}</span>
                    </>
                  )}
                </p>
              )}
              {activeGroup && (
                <p className="text-[11px] text-slate-500 truncate">
                  Group Admin: {activeGroup.adminName} · {activeGroup.memberIds.length} members
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={popiaDirectRestricted}
              onClick={() => {
                if (activeChat && activeChatPartner) {
                  onStartCall(
                    'audio',
                    'private',
                    activeChat.id,
                    activeChatPartner.id,
                    activeChatPartner.name,
                    activeChatPartner.avatarKey
                  );
                } else if (activeGroup) {
                  onStartCall(
                    'audio',
                    'group',
                    activeGroup.id,
                    activeGroup.adminUserId,
                    activeGroup.name,
                    'avatar-principal'
                  );
                }
              }}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-[#0E1F3D] hover:text-[#D4AF37] text-[#0E1F3D] disabled:opacity-40 transition-colors"
              aria-label={t.voiceCall}
              title={popiaDirectRestricted ? 'Blocked by POPIA Child Protection' : t.voiceCall}
            >
              <Phone className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={popiaDirectRestricted}
              onClick={() => {
                if (activeChat && activeChatPartner) {
                  onStartCall(
                    'video',
                    'private',
                    activeChat.id,
                    activeChatPartner.id,
                    activeChatPartner.name,
                    activeChatPartner.avatarKey
                  );
                } else if (activeGroup) {
                  onStartCall(
                    'video',
                    'group',
                    activeGroup.id,
                    activeGroup.adminUserId,
                    activeGroup.name,
                    'avatar-principal'
                  );
                }
              }}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0E1F3D] text-[#D4AF37] hover:bg-[#19335E] disabled:opacity-40 transition-colors"
              aria-label={t.videoCall}
              title={popiaDirectRestricted ? 'Blocked by POPIA Child Protection' : t.videoCall}
            >
              <Video className="w-4 h-4" />
            </button>

            {activeGroup && (
              <button
                type="button"
                onClick={() => setGroupMembersOpen(true)}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0E1F3D] text-xs font-bold"
              >
                {activeGroup.memberIds.length}
              </button>
            )}

            {activeChat && activeChatPartner ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setChatMenuOpen((v) => !v)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#0E1F3D] hover:bg-slate-100"
                  aria-label="Conversation options"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
                {chatMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-white border border-slate-200 shadow-xl py-1.5 z-40">
                    <button
                      type="button"
                      onClick={() => {
                        setChatMenuOpen(false);
                        setClearChatConfirmOpen(true);
                      }}
                      className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-[#0E1F3D] hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <Trash2 className="w-4 h-4 text-slate-500" />
                      <span>Clear chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChatMenuOpen(false);
                        onBlockUser(activeChatPartner.id);
                        setActiveChatId(null);
                      }}
                      className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-rose-700 hover:bg-rose-50 flex items-center gap-2.5"
                    >
                      <Ban className="w-4 h-4" />
                      <span>{t.block}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChatMenuOpen(false);
                        onReportItem('chat', activeChat.id, headerTitle);
                      }}
                      className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <Flag className="w-4 h-4 text-slate-500" />
                      <span>Report chat</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onReportItem('group', activeGroup?.id || '', headerTitle)
                }
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                aria-label="Report conversation"
              >
                <Flag className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Red Missed Call Banner inside Active Chat Thread */}
        {activeChat &&
          activeChatPartner &&
          activeThreadMissedBanner &&
          activeThreadMissedBanner.peerUserId === activeChatPartner.id && (
            <div className="bg-rose-50 border-b border-rose-200 px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <PhoneMissed className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-rose-900 truncate">
                    {activeThreadMissedBanner.callType === 'video'
                      ? 'Missed Video Call'
                      : 'Missed Voice Call'}
                  </p>
                  <p className="text-[11px] text-rose-700 truncate">
                    {activeChatPartner.name} tried calling at {activeThreadMissedBanner.timestamp}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={popiaDirectRestricted}
                  onClick={() => {
                    const callType = activeThreadMissedBanner.callType;
                    setActiveThreadMissedBanner(null);
                    onStartCall(
                      callType,
                      'private',
                      activeChat.id,
                      activeChatPartner.id,
                      activeChatPartner.name,
                      activeChatPartner.avatarKey
                    );
                  }}
                  className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {activeThreadMissedBanner.callType === 'video' ? (
                    <Video className="w-3.5 h-3.5" />
                  ) : (
                    <Phone className="w-3.5 h-3.5" />
                  )}
                  <span>Call Back</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveThreadMissedBanner(null)}
                  className="min-h-[40px] min-w-[40px] rounded-xl text-rose-700 hover:bg-rose-100 flex items-center justify-center shrink-0"
                  aria-label="Dismiss missed call banner"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

        {/* POPIA Safety Notice inside Chat */}
        {(popiaDirectRestricted || locationRestricted) && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex items-center gap-2 shrink-0">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {popiaDirectRestricted
                ? 'POPIA Child Protection Active: Unverified adults cannot message under-18 learners directly.'
                : 'POPIA Protection: Minor location sharing is disabled with unverified adults.'}
            </span>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
          {messages.length === 0 && (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-xs font-bold text-[#0E1F3D]">
                Permanent Cloud Chat History Active
              </p>
              <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                Messages, voice notes, photos, videos, and music stay saved permanently across your devices unless you delete them.
              </p>
            </div>
          )}
          {messages.map((msg) => {
            const isMine = msg.senderId === currentUser.id;
            const isGroupAdminSender = activeGroup && msg.senderId === activeGroup.adminUserId;
            const isTombstoned = Boolean(msg.deletedForEveryone);

            return (
              <div
                key={msg.id}
                className={`group flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                {!isMine && (
                  <UserAvatar avatarKey={msg.senderAvatarKey} name={msg.senderName} size="xs" />
                )}

                {activeChat && isMine && (
                  <button
                    type="button"
                    onClick={() => setMessageMenuTarget(msg)}
                    aria-label="Message actions"
                    title="Delete options"
                    className="min-h-[36px] min-w-[36px] rounded-xl text-slate-400 hover:text-[#0E1F3D] hover:bg-slate-200/70 flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                )}

                <div
                  onTouchStart={() => {
                    if (!activeChat) return;
                    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = window.setTimeout(() => {
                      setMessageMenuTarget(msg);
                    }, 480);
                  }}
                  onTouchEnd={() => {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onTouchMove={() => {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  className={`max-w-[80%] sm:max-w-[68%] rounded-2xl p-3 shadow-sm ${
                    isMine
                      ? 'bg-[#0E1F3D] text-white rounded-br-sm'
                      : 'bg-white text-[#0E1F3D] border border-slate-200 rounded-bl-sm'
                  }`}
                >
                  {!isMine && (
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-[11px] font-bold text-[#0E1F3D]">{msg.senderName}</span>
                      {isGroupAdminSender && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#D4AF37]/25 text-[#0E1F3D]">
                          Group Admin
                        </span>
                      )}
                    </div>
                  )}

                  {isTombstoned ? (
                    <p
                      className={`text-xs italic flex items-center gap-1.5 ${
                        isMine ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5 shrink-0" />
                      <span>This message was deleted</span>
                    </p>
                  ) : (
                    <>
                      {msg.kind === 'text' && (
                        <p className="text-sm leading-relaxed">{msg.text}</p>
                      )}

                  {msg.kind === 'image' && msg.mediaUrl && (
                    <div className="space-y-1.5 mt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setLightboxImageUrl(msg.mediaUrl!);
                          setLightboxFileName(msg.fileName);
                        }}
                        className="block rounded-xl overflow-hidden border border-white/15 focus:outline-none w-full"
                      >
                        <img
                          src={msg.mediaUrl}
                          alt={msg.mediaCaption || msg.fileName || 'Shared photo'}
                          className="max-h-64 w-full object-cover rounded-xl"
                        />
                      </button>
                      {msg.mediaCaption && (
                        <p className="text-sm leading-relaxed">{msg.mediaCaption}</p>
                      )}
                      <button
                        type="button"
                        disabled={savingMediaId === msg.id}
                        onClick={() =>
                          void handleSaveMediaToPhone(msg.id, msg.mediaUrl!, 'image', msg.fileName)
                        }
                        className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                          isMine
                            ? 'bg-white/15 hover:bg-white/25 text-white'
                            : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0E1F3D] border border-slate-200'
                        }`}
                      >
                        <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>{savingMediaId === msg.id ? 'Saving…' : 'Save to Phone'}</span>
                      </button>
                    </div>
                  )}

                  {msg.kind === 'video' && msg.mediaUrl && (
                    <div className="space-y-1.5 mt-0.5">
                      <div className="rounded-xl overflow-hidden bg-black border border-white/15">
                        <video
                          src={msg.mediaUrl}
                          controls
                          playsInline
                          preload="metadata"
                          className="max-h-64 w-full object-contain"
                        />
                      </div>
                      {msg.mediaCaption && (
                        <p className="text-sm leading-relaxed">{msg.mediaCaption}</p>
                      )}
                      <button
                        type="button"
                        disabled={savingMediaId === msg.id}
                        onClick={() =>
                          void handleSaveMediaToPhone(msg.id, msg.mediaUrl!, 'video', msg.fileName)
                        }
                        className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                          isMine
                            ? 'bg-white/15 hover:bg-white/25 text-white'
                            : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0E1F3D] border border-slate-200'
                        }`}
                      >
                        <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>{savingMediaId === msg.id ? 'Saving…' : 'Save to Phone'}</span>
                      </button>
                    </div>
                  )}

                  {msg.kind === 'location' && msg.location && (
                    <div className="rounded-xl overflow-hidden bg-[#F8FAFC] text-[#0E1F3D] border border-[#D4AF37]/60 mt-1">
                      {/* Interactive Map Preview Graphic */}
                      <div className="h-24 bg-[#0E1F3D] relative flex items-center justify-center overflow-hidden">
                        <svg viewBox="0 0 240 96" className="w-full h-full opacity-35" aria-hidden="true">
                          <path d="M0 30 L240 60 M60 0 L90 96 M160 0 L130 96 M0 72 L240 20" stroke="#D4AF37" strokeWidth="2" fill="none" />
                          <circle cx="120" cy="48" r="26" stroke="#FFFFFF" strokeDasharray="3 3" fill="none" />
                        </svg>
                        <div className="absolute flex flex-col items-center">
                          <MapPin className="w-7 h-7 text-[#D4AF37] fill-[#D4AF37]/30" />
                          <span className="text-[10px] font-mono-tabular text-white bg-black/50 px-1.5 rounded">
                            {msg.location.lat}, {msg.location.lng}
                          </span>
                        </div>
                      </div>
                      <div className="p-2.5 space-y-1.5">
                        <p className="font-bold text-xs text-[#0E1F3D]">{msg.location.placeName}</p>
                        <p className="text-[11px] text-slate-600">{msg.location.address}</p>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] text-slate-500 font-mono-tabular">
                            Pin · {msg.location.timestamp}
                          </span>
                          <button
                            type="button"
                            onClick={() => setDirectionsLocation(msg.location!)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#0E1F3D] text-white text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Navigation className="w-3 h-3 text-[#D4AF37]" />
                            <span>Get Directions</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {msg.kind === 'audio' && msg.mediaUrl && (() => {
                    const isPlayingSong = playingId === msg.id;
                    const prog = audioProgress?.id === msg.id ? audioProgress : null;
                    const durationVal = prog?.duration && prog.duration > 0 ? prog.duration : 0;
                    const currentVal = prog?.currentTime || 0;
                    return (
                      <div className="space-y-2 mt-0.5 min-w-[235px]">
                        <div
                          className={`rounded-xl p-2.5 space-y-2 border ${
                            isMine
                              ? 'bg-white/10 border-white/15 text-white'
                              : 'bg-[#F8FAFC] border-slate-200 text-[#0E1F3D]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => handleTogglePlayAudio(msg.id, msg.mediaUrl)}
                              className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center shrink-0 ${
                                isMine
                                  ? 'bg-[#D4AF37] text-[#0E1F3D]'
                                  : 'bg-[#0E1F3D] text-[#D4AF37]'
                              }`}
                              aria-label={isPlayingSong ? 'Pause song' : 'Play song'}
                            >
                              {isPlayingSong ? (
                                <Pause className="w-4 h-4" />
                              ) : (
                                <Play className="w-4 h-4 ml-0.5" />
                              )}
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <Music className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                                <p className="text-xs font-bold truncate">
                                  {msg.fileName || 'Shared Music Track'}
                                </p>
                              </div>
                              <p
                                className={`text-[10px] font-mono-tabular mt-0.5 ${
                                  isMine ? 'text-slate-300' : 'text-slate-500'
                                }`}
                              >
                                {isPlayingSong && durationVal > 0
                                  ? `${formatAudioTime(currentVal)} / ${formatAudioTime(durationVal)}`
                                  : 'Tap Play to listen · Music Track'}
                              </p>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={durationVal || 100}
                            step={0.1}
                            value={durationVal > 0 ? currentVal : 0}
                            disabled={!isPlayingSong || durationVal <= 0}
                            onChange={(e) => handleSeekAudio(msg.id, Number(e.target.value))}
                            aria-label="Seek music playback"
                            className="w-full accent-[#D4AF37] h-1.5 cursor-pointer disabled:opacity-40"
                          />
                        </div>
                        {msg.mediaCaption && (
                          <p className="text-sm leading-relaxed">{msg.mediaCaption}</p>
                        )}
                        <button
                          type="button"
                          disabled={savingMediaId === msg.id}
                          onClick={() =>
                            void handleSaveMediaToPhone(msg.id, msg.mediaUrl!, 'audio', msg.fileName)
                          }
                          className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                            isMine
                              ? 'bg-white/15 hover:bg-white/25 text-white'
                              : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0E1F3D] border border-slate-200'
                          }`}
                        >
                          <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                          <span>{savingMediaId === msg.id ? 'Saving…' : 'Save to Phone'}</span>
                        </button>
                      </div>
                    );
                  })()}

                  {msg.kind === 'voice' && msg.voiceNote && (() => {
                    const isPlayingVoice = playingId === msg.id;
                    const prog = audioProgress?.id === msg.id ? audioProgress : null;
                    const totalSec =
                      prog?.duration && prog.duration > 0
                        ? prog.duration
                        : msg.voiceNote.durationSec;
                    const pct =
                      isPlayingVoice && totalSec > 0
                        ? Math.min(100, ((prog?.currentTime || 0) / totalSec) * 100)
                        : 0;
                    return (
                      <div className="flex items-center gap-2.5 min-w-[220px]">
                        <button
                          type="button"
                          onClick={() => handleTogglePlayVoice(msg.id, msg.voiceNote!)}
                          className={`min-h-[42px] min-w-[42px] rounded-full flex items-center justify-center shrink-0 ${
                            isMine ? 'bg-[#D4AF37] text-[#0E1F3D]' : 'bg-[#0E1F3D] text-[#D4AF37]'
                          }`}
                          aria-label={isPlayingVoice ? 'Pause voice note' : 'Play voice note'}
                        >
                          {isPlayingVoice ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4 ml-0.5" />
                          )}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-end gap-0.5 h-5">
                            {msg.voiceNote.waveform.map((h, i) => {
                              const barPct = ((i + 1) / msg.voiceNote!.waveform.length) * 100;
                              const activeBar = isPlayingVoice && barPct <= pct + 8;
                              return (
                                <span
                                  key={i}
                                  className={`w-1 rounded-full transition-all ${
                                    activeBar
                                      ? 'bg-[#D4AF37]'
                                      : isMine
                                      ? 'bg-white/55'
                                      : 'bg-[#0E1F3D]/35'
                                  }`}
                                  style={{ height: `${Math.max(4, h)}px` }}
                                />
                              );
                            })}
                          </div>
                          <p
                            className={`text-[10px] font-mono-tabular mt-0.5 ${
                              isMine ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {isPlayingVoice
                              ? `${formatAudioTime(prog?.currentTime || 0)} / ${formatAudioTime(totalSec)}`
                              : `${t.audioMessage} · ${formatAudioTime(msg.voiceNote.durationSec)}`}
                          </p>
                        </div>
                        {msg.voiceNote.audioUrl && !msg.voiceNote.audioUrl.startsWith('blob:') && (
                          <button
                            type="button"
                            disabled={savingMediaId === msg.id}
                            onClick={() =>
                              void handleSaveMediaToPhone(
                                msg.id,
                                msg.voiceNote!.audioUrl!,
                                'voice',
                                `VoiceNote_${msg.id}.m4a`
                              )
                            }
                            aria-label="Save voice note to phone"
                            title="Save voice note to phone"
                            className={`min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center shrink-0 ${
                              isMine
                                ? 'bg-white/10 hover:bg-white/20 text-[#D4AF37]'
                                : 'bg-slate-100 hover:bg-slate-200 text-[#0E1F3D]'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })()}
                    </>
                  )}

                  <div
                    className={`flex items-center justify-end gap-1 mt-1 ${
                      isMine ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    <span className="text-[10px] font-mono-tabular">{msg.timestamp}</span>
                    {isMine &&
                      !isTombstoned &&
                      renderMessageTicks(
                        msg,
                        activeChatPartner?.id,
                        Boolean(activeGroup)
                      )}
                  </div>
                </div>

                {activeChat && !isMine && (
                  <button
                    type="button"
                    onClick={() => setMessageMenuTarget(msg)}
                    aria-label="Message actions"
                    title="Delete options"
                    className="min-h-[36px] min-w-[36px] rounded-xl text-slate-400 hover:text-[#0E1F3D] hover:bg-slate-200/70 flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* Draft Photo / Video / Music Attachment Preview */}
        {draftMedia && (
          <div className="bg-white border-t border-slate-200 px-3 py-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {draftMedia.kind === 'image' ? (
                <img
                  src={draftMedia.mediaUrl}
                  alt={draftMedia.fileName}
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                />
              ) : draftMedia.kind === 'video' ? (
                <video
                  src={draftMedia.mediaUrl}
                  className="w-12 h-12 rounded-xl object-cover bg-black border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
                  <Music className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0E1F3D] truncate">
                  {draftMedia.kind === 'audio'
                    ? 'Music / audio track ready to send'
                    : draftMedia.kind === 'video'
                    ? 'Video ready to send'
                    : 'Photo ready to send'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{draftMedia.fileName}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDraftMedia(null)}
              className="min-h-[38px] px-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1 shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          </div>
        )}

        {/* Draft Voice Note Preview */}
        {draftVoice && (
          <div className="bg-white border-t border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleTogglePlayVoice('draft-voice', draftVoice)}
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center"
                aria-label="Play draft voice note"
              >
                {playingId === 'draft-voice' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <div>
                <p className="text-xs font-bold text-[#0E1F3D]">{t.audioMessage} Ready</p>
                <p className="text-[11px] font-mono-tabular text-slate-500">
                  Duration: 0:{String(draftVoice.durationSec).padStart(2, '0')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDraftVoice(null);
                if (activeChatId) emitTypingTransition(activeChatId, null);
              }}
              className="min-h-[40px] px-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        )}

        {/* Recording Indicator */}
        {isRecording && (
          <div className="bg-[#0E1F3D] text-white px-4 py-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#D4AF37] font-mono-tabular flex items-center gap-2">
              <Mic className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                Recording {t.audioMessage}... {formatAudioTime(recordSeconds)}
              </span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelRecording}
                className="px-2.5 py-1.5 rounded-lg bg-white/15 text-slate-200 text-xs font-bold flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                onClick={handleStopRecording}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold flex items-center gap-1"
              >
                <Square className="w-3 h-3 fill-white" />
                <span>Stop</span>
              </button>
            </div>
          </div>
        )}

        {/* Cloud Media / Voice Upload Status */}
        {(uploadingMedia || uploadingVoice) && (
          <div className="bg-[#0E1F3D] text-white px-4 py-2 flex items-center gap-2 text-xs font-semibold shrink-0">
            <RefreshCw className="w-3.5 h-3.5 text-[#D4AF37] animate-spin shrink-0" />
            <span>
              {uploadingVoice
                ? 'Saving voice note audio to cloud storage…'
                : 'Uploading photo, video, or music to cloud storage…'}
            </span>
          </div>
        )}

        {/* Unified Attachment Popover Menu (+ / Paperclip) */}
        {attachMenuOpen && (
          <div className="bg-white border-t border-slate-200 px-3 py-3 shrink-0">
            <div className="grid grid-cols-5 gap-2">
              <button
                type="button"
                disabled={popiaDirectRestricted || uploadingMedia}
                onClick={() => photoInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] disabled:opacity-40"
              >
                <ImageIcon className="w-5 h-5 text-[#0E1F3D]" />
                <span className="text-[11px] font-bold">Photo</span>
              </button>
              <button
                type="button"
                disabled={popiaDirectRestricted || uploadingMedia}
                onClick={() => videoInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] disabled:opacity-40"
              >
                <Film className="w-5 h-5 text-[#0E1F3D]" />
                <span className="text-[11px] font-bold">Video</span>
              </button>
              <button
                type="button"
                disabled={popiaDirectRestricted || uploadingMedia}
                onClick={() => audioInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] disabled:opacity-40"
              >
                <Music className="w-5 h-5 text-[#D4AF37]" />
                <span className="text-[11px] font-bold">Music</span>
              </button>
              <button
                type="button"
                disabled={popiaDirectRestricted || uploadingMedia}
                onClick={() => cameraInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] disabled:opacity-40"
              >
                <Camera className="w-5 h-5 text-[#0E1F3D]" />
                <span className="text-[11px] font-bold">Camera</span>
              </button>
              <button
                type="button"
                disabled={popiaDirectRestricted || locationRestricted}
                onClick={() => {
                  setAttachMenuOpen(false);
                  setLocationPickerOpen(true);
                }}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] disabled:opacity-40"
              >
                <MapPin className="w-5 h-5 text-[#0E1F3D]" />
                <span className="text-[11px] font-bold">Location</span>
              </button>
            </div>
          </div>
        )}

        {/* Message Composer */}
        <form
          onSubmit={handleSendTextOrVoice}
          className="bg-white border-t border-slate-200 px-3 py-2.5 flex items-center gap-2 shrink-0"
        >
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handlePickMediaFile(e)}
            className="hidden"
          />
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            onChange={(e) => void handlePickMediaFile(e)}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*,video/*"
            capture="environment"
            onChange={(e) => void handlePickMediaFile(e)}
            className="hidden"
          />
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg"
            onChange={(e) => void handlePickMediaFile(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={popiaDirectRestricted || uploadingMedia || uploadingVoice}
            onClick={() => setAttachMenuOpen((prev) => !prev)}
            className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center disabled:opacity-40 shrink-0 transition-colors ${
              attachMenuOpen
                ? 'bg-[#0E1F3D] text-[#D4AF37] border-[#0E1F3D]'
                : 'bg-[#F8FAFC] text-[#0E1F3D] border-slate-200'
            }`}
            title="Attach Photo, Video, Music, Camera or Location"
            aria-label="Attach Photo, Video, Music, Camera or Location"
          >
            {attachMenuOpen ? <X className="w-4 h-4" /> : <Plus className="w-5 h-5" />}
          </button>

          <button
            type="button"
            disabled={popiaDirectRestricted || uploadingVoice}
            onClick={isRecording ? handleStopRecording : () => void handleStartRecording()}
            className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center disabled:opacity-40 shrink-0 ${
              isRecording
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-[#F8FAFC] text-[#0E1F3D] border-slate-200'
            }`}
            aria-label={isRecording ? 'Stop recording audio message' : 'Record audio message'}
            title={t.audioMessage}
          >
            <Mic className="w-4 h-4" />
          </button>

          <input
            type="text"
            disabled={popiaDirectRestricted || Boolean(draftVoice)}
            value={draftText}
            onChange={(e) => handleComposerTextChange(e.target.value)}
            placeholder={
              popiaDirectRestricted
                ? 'Blocked by POPIA Child Protection'
                : draftMedia
                ? 'Add a caption (optional)...'
                : draftVoice
                ? 'Tap Send to deliver audio message'
                : t.typeSafeMessage
            }
            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[#F8FAFC] border border-slate-200 text-sm focus:outline-none focus:border-[#0E1F3D] disabled:opacity-50"
          />

          <button
            type="submit"
            disabled={
              popiaDirectRestricted ||
              uploadingMedia ||
              uploadingVoice ||
              (!draftText.trim() && !draftVoice && !draftMedia)
            }
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center disabled:opacity-40 shrink-0"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        {/* Message Deletion Action Bottom Sheet */}
        {activeChat && messageMenuTarget && (
          <div
            className="fixed inset-0 z-50 bg-[#0E1F3D]/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => !deletingMessageBusy && setMessageMenuTarget(null)}
          >
            <div
              className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-3 shadow-2xl pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-1 sm:hidden" />
              <div>
                <h3 className="font-display font-bold text-base text-[#0E1F3D]">
                  Delete message?
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                  {messageMenuTarget.deletedForEveryone
                    ? 'Remove this deleted placeholder from your view.'
                    : messageMenuTarget.kind === 'text'
                    ? messageMenuTarget.text
                    : `Selected ${messageMenuTarget.kind} message`}
                </p>
              </div>
              <div className="space-y-2 pt-1">
                {messageMenuTarget.senderId === currentUser.id &&
                  !messageMenuTarget.deletedForEveryone && (
                    <button
                      type="button"
                      disabled={deletingMessageBusy}
                      onClick={async () => {
                        setDeletingMessageBusy(true);
                        try {
                          await onDeletePrivateMessage?.(
                            activeChat.id,
                            messageMenuTarget.id,
                            'everyone'
                          );
                          setMessageMenuTarget(null);
                        } finally {
                          setDeletingMessageBusy(false);
                        }
                      }}
                      className="w-full min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete for everyone</span>
                    </button>
                  )}
                <button
                  type="button"
                  disabled={deletingMessageBusy}
                  onClick={async () => {
                    setDeletingMessageBusy(true);
                    try {
                      await onDeletePrivateMessage?.(
                        activeChat.id,
                        messageMenuTarget.id,
                        'me'
                      );
                      setMessageMenuTarget(null);
                    } finally {
                      setDeletingMessageBusy(false);
                    }
                  }}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-sm font-bold flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete for me</span>
                </button>
                <button
                  type="button"
                  disabled={deletingMessageBusy}
                  onClick={() => setMessageMenuTarget(null)}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0E1F3D] text-sm font-bold"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Clear Chat Confirmation Modal */}
        {activeChat && clearChatConfirmOpen && (
          <div
            className="fixed inset-0 z-50 bg-[#0E1F3D]/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => !deletingMessageBusy && setClearChatConfirmOpen(false)}
          >
            <div
              className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-3 shadow-2xl pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-1 sm:hidden" />
              <h3 className="font-display font-bold text-lg text-[#0E1F3D]">Clear this chat?</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                This clears all past messages from your account across your devices. Messages stay saved for{' '}
                <strong>{activeChatPartner?.name || 'the other member'}</strong>.
              </p>
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={deletingMessageBusy}
                  onClick={async () => {
                    setDeletingMessageBusy(true);
                    try {
                      await onClearPrivateChat?.(activeChat.id);
                      setClearChatConfirmOpen(false);
                    } finally {
                      setDeletingMessageBusy(false);
                    }
                  }}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-bold"
                >
                  Clear chat for me
                </button>
                <button
                  type="button"
                  disabled={deletingMessageBusy}
                  onClick={() => setClearChatConfirmOpen(false)}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0E1F3D] text-sm font-bold"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Image Lightbox Modal */}
        {lightboxImageUrl && (
          <div
            className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4 gap-4"
            onClick={() => {
              setLightboxImageUrl(null);
              setLightboxFileName(undefined);
            }}
          >
            <div
              className="absolute top-4 right-4 flex items-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={savingMediaId === 'lightbox'}
                onClick={() =>
                  void handleSaveMediaToPhone('lightbox', lightboxImageUrl, 'image', lightboxFileName)
                }
                className="min-h-[44px] px-3.5 rounded-full bg-[#D4AF37] text-[#0E1F3D] font-bold text-xs flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>{savingMediaId === 'lightbox' ? 'Saving…' : 'Save to Phone'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxImageUrl(null);
                  setLightboxFileName(undefined);
                }}
                className="min-h-[44px] min-w-[44px] rounded-full bg-white/15 text-white flex items-center justify-center"
                aria-label="Close image preview"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            <img
              src={lightboxImageUrl}
              alt="Full size preview"
              className="max-w-full max-h-[82vh] rounded-2xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}

        {/* Send Location Modal */}
        {locationPickerOpen && (
          <div className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
              <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between">
                <h3 className="font-display font-bold text-lg">Send Safe Meeting Location</h3>
                <button
                  type="button"
                  onClick={() => setLocationPickerOpen(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
                <button
                  type="button"
                  onClick={handleUseCurrentGps}
                  className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] text-[#0E1F3D] font-bold text-sm flex items-center justify-center gap-2"
                >
                  <Compass className="w-4 h-4" />
                  <span>Use My Current Location (GPS)</span>
                </button>

                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                    Pick a Meeting Spot (Cape Town &amp; Khayelitsha)
                  </p>
                  <div className="space-y-2">
                    {MEETING_SPOT_PRESETS.map((spot) => (
                      <button
                        key={spot.placeName}
                        type="button"
                        onClick={() => sendLocationCard(spot)}
                        className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-[#0E1F3D] hover:bg-[#F8FAFC] transition-colors flex items-start gap-2.5"
                      >
                        <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-bold text-[#0E1F3D]">{spot.placeName}</p>
                          <p className="text-xs text-slate-600">{spot.address}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <p className="text-xs font-bold text-[#0E1F3D]">Custom Address</p>
                  <input
                    type="text"
                    value={customPlaceName}
                    onChange={(e) => setCustomPlaceName(e.target.value)}
                    placeholder="Place name (e.g. School Hall)"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    value={customAddress}
                    onChange={(e) => setCustomAddress(e.target.value)}
                    placeholder="Street address & suburb"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!customPlaceName.trim() || !customAddress.trim()) return;
                      sendLocationCard({
                        placeName: customPlaceName.trim(),
                        address: customAddress.trim(),
                        lat: -33.98,
                        lng: 18.55,
                      });
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-[#0E1F3D] text-white text-xs font-bold"
                  >
                    Send Custom Address Pin
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Get Directions Modal */}
        {directionsLocation && (
          <div className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-white rounded-3xl p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg text-[#0E1F3D]">Directions</h3>
                <button
                  type="button"
                  onClick={() => setDirectionsLocation(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-1">
                <p className="font-bold text-sm text-[#0E1F3D]">{directionsLocation.placeName}</p>
                <p className="text-xs text-slate-600">{directionsLocation.address}</p>
                <p className="text-[11px] font-mono-tabular text-slate-500">
                  Coordinates: {directionsLocation.lat}, {directionsLocation.lng}
                </p>
              </div>
              <p className="text-xs text-slate-600">
                Share pinned locations only with verified school, family, or trusted contacts.
              </p>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${directionsLocation.lat},${directionsLocation.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] rounded-xl bg-[#0E1F3D] text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                <Navigation className="w-4 h-4 text-[#D4AF37]" />
                <span>Open Route in Maps</span>
              </a>
            </div>
          </div>
        )}

        {/* Group Members & Group Admin Moderation Modal */}
        {activeGroup && groupMembersOpen && (
          <div className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl">
              <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-lg">Group Participants</h3>
                  <p className="text-xs text-[#D4AF37]">Admin-Moderated Safe Community Group</p>
                </div>
                <button
                  type="button"
                  onClick={() => setGroupMembersOpen(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 space-y-2.5 max-h-[70vh] overflow-y-auto">
                {activeGroup.memberIds.map((memberId) => {
                  const member = getUser(memberId);
                  if (!member) return null;
                  const isAdmin = member.id === activeGroup.adminUserId;

                  return (
                    <div
                      key={member.id}
                      className="p-3 rounded-2xl border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          <UserAvatar avatarKey={member.avatarKey} name={member.name} size="sm" />
                          {isUserVisiblyOnline(member) && (
                            <span
                              className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                              title="Online"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-bold text-[#0E1F3D] truncate">{member.name}</p>
                            {isAdmin && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#D4AF37]/25 text-[#0E1F3D]">
                                Group Admin
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {formatRoleLabel(member.role)} ·{' '}
                            {isUserVisiblyOnline(member)
                              ? 'Online'
                              : member.lastSeen || 'Last seen recently'}
                          </p>
                        </div>
                      </div>

                      {isGroupAdminViewer && !isAdmin && member.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => onRemoveGroupMember(activeGroup.id, member.id)}
                          className="min-h-[38px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold shrink-0"
                        >
                          Remove Member
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const displayedFindResults = effectiveSearchQuery || cleanYearFilter ? searchResults : registeredMembers;

  const openNewChatFinder = (prefillQuery?: string, initialTab: 'search' | 'contacts' | 'classmates' = 'search') => {
    setNewChatModalTab(initialTab);
    if (typeof prefillQuery === 'string' && prefillQuery.trim()) {
      const cleaned = prefillQuery.trim();
      const digitsOnly = cleaned.replace(/[\s()-]/g, '');
      if (/^(\+27|27|0)?[6-8]\d{4,}$/.test(digitsOnly)) {
        setSearchMode('phone');
        setSearchCountryCode('+27');
        const stripped = digitsOnly.replace(/^\+?27/, '').replace(/^0/, '').slice(0, 9);
        setSearchPhoneDigits(stripped);
        setSearchPhoneError(null);
      } else {
        setSearchMode('name');
        setUserSearchQuery(cleaned);
      }
    }
    setNewChatModalOpen(true);
  };

  const handleStartNewChatWithUser = (user: DiscoveryUser) => {
    setNewChatModalOpen(false);
    setChatListSearch('');
    onConnectDiscoveryUser(user, true);
  };

  // Main Screen Views routed by Bottom Navigation Bar
  return (
    <div className="pb-24 sm:pb-10">
      {/* POPIA Safety Banner */}
      <div className="bg-[#0E1F3D] text-white px-4 py-2.5 border-b border-[#D4AF37]/50">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2 text-xs font-semibold">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span className="truncate">{t.popiaBanner}</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300 shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>{currentUser.hideOnlineStatus ? 'Status Hidden' : 'Online'}</span>
          </span>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-3 sm:px-4 pt-4 space-y-4">
        {sectionMode === 'chats' && (
          <>
            {/* Quick Search Bar at the Top of Chats Screen */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={chatListSearch}
                  onChange={(e) => setChatListSearch(e.target.value)}
                  placeholder="Search chats, friends, or messages..."
                  aria-label="Search chats or friends"
                  className="w-full min-h-[44px] pl-10 pr-10 rounded-2xl bg-white border border-slate-200 focus:border-[#0E1F3D] focus:outline-none text-sm text-[#0E1F3D] placeholder:text-slate-400 shadow-sm"
                />
                {chatListSearch && (
                  <button
                    type="button"
                    onClick={() => setChatListSearch('')}
                    aria-label="Clear chat search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-slate-400 hover:text-[#0E1F3D]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => openNewChatFinder(chatListSearch)}
                className="min-h-[44px] px-3.5 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap shadow-sm"
              >
                <Plus className="w-4 h-4 text-[#D4AF37]" />
                <span>Add Friend</span>
              </button>
            </div>

            {/* Automatic Offline Catch-Up Summary ("While You Were Offline") */}
            {offlineCatchUpSummary &&
              (offlineCatchUpSummary.totalMessages > 0 ||
                offlineCatchUpSummary.totalMissedCalls > 0 ||
                offlineCatchUpSummary.totalFollowedPosts > 0) && (
                <section className="bg-white rounded-2xl border border-[#D4AF37] p-3.5 sm:p-4 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0 mt-0.5">
                        <RefreshCw className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D]">
                          While You Were Offline
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {[
                            offlineCatchUpSummary.totalMessages > 0
                              ? `${offlineCatchUpSummary.totalMessages} new ${
                                  offlineCatchUpSummary.totalMessages === 1 ? 'message' : 'messages'
                                }`
                              : null,
                            offlineCatchUpSummary.totalMissedCalls > 0
                              ? `${offlineCatchUpSummary.totalMissedCalls} missed ${
                                  offlineCatchUpSummary.totalMissedCalls === 1 ? 'call' : 'calls'
                                }`
                              : null,
                            offlineCatchUpSummary.totalFollowedPosts > 0
                              ? `${offlineCatchUpSummary.totalFollowedPosts} new ${
                                  offlineCatchUpSummary.totalFollowedPosts === 1 ? 'post' : 'posts'
                                } from followed pages`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}{' '}
                          <span className="font-mono-tabular text-slate-400">
                            (Synced {offlineCatchUpSummary.syncedAt})
                          </span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDismissOfflineCatchUp?.()}
                      className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center shrink-0"
                      aria-label="Dismiss offline catch-up summary"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    {offlineCatchUpSummary.missedCallItems.map((mc) => {
                      const peer = getUser(mc.peerUserId);
                      return (
                        <div
                          key={mc.id}
                          className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <PhoneMissed className="w-4 h-4 text-rose-600 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-rose-900 truncate">
                                {mc.callType === 'video'
                                  ? 'Missed Video Call'
                                  : 'Missed Voice Call'}{' '}
                                · {mc.peerName}
                              </p>
                              <p className="text-[11px] font-mono-tabular text-rose-700">
                                {mc.timestamp}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {mc.threadId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveThreadMissedBanner(mc);
                                  onClearMissedCallsForPeer?.(mc.peerUserId);
                                  setSubTab('private');
                                  setActiveChatId(mc.threadId!);
                                }}
                                className="min-h-[38px] px-2.5 rounded-lg bg-white border border-rose-200 text-rose-900 text-[11px] font-bold whitespace-nowrap shrink-0"
                              >
                                Chat
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                onClearMissedCallsForPeer?.(mc.peerUserId);
                                onStartCall(
                                  mc.callType,
                                  'private',
                                  mc.threadId || mc.peerUserId,
                                  mc.peerUserId,
                                  mc.peerName,
                                  peer?.avatarKey || 'avatar-parent'
                                );
                              }}
                              className="min-h-[38px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              {mc.callType === 'video' ? (
                                <Video className="w-3.5 h-3.5" />
                              ) : (
                                <Phone className="w-3.5 h-3.5" />
                              )}
                              <span>Call Back</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {offlineCatchUpSummary.messageItems.map((item) => (
                      <button
                        key={item.threadId}
                        type="button"
                        onClick={() => {
                          setSubTab('private');
                          setActiveChatId(item.threadId);
                        }}
                        className="w-full min-h-[44px] p-2.5 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 flex items-center justify-between gap-2 text-left transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <MessageCircle className="w-4 h-4 text-[#0E1F3D] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#0E1F3D] truncate">
                              {item.peerName}
                            </p>
                            <p className="text-[11px] text-slate-600 truncate">{item.preview}</p>
                          </div>
                        </div>
                        <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-mono-tabular font-bold flex items-center justify-center shrink-0">
                          {item.unreadCount}
                        </span>
                      </button>
                    ))}

                    {offlineCatchUpSummary.totalFollowedPosts > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onDismissOfflineCatchUp?.();
                          onOpenUpdates?.();
                        }}
                        className="w-full min-h-[44px] p-2.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white flex items-center justify-between gap-2 text-left transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Megaphone className="w-4 h-4 text-[#D4AF37] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">
                              {offlineCatchUpSummary.totalFollowedPosts} New{' '}
                              {offlineCatchUpSummary.totalFollowedPosts === 1 ? 'Post' : 'Posts'}{' '}
                              from Followed Pages
                            </p>
                            {offlineCatchUpSummary.pageItems[0] && (
                              <p className="text-[11px] text-slate-300 truncate">
                                {offlineCatchUpSummary.pageItems[0].organizationName}:{' '}
                                {offlineCatchUpSummary.pageItems[0].title}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded-lg bg-[#D4AF37] text-[#0E1F3D] text-[11px] font-bold whitespace-nowrap shrink-0">
                          View Updates
                        </span>
                      </button>
                    )}
                  </div>
                </section>
              )}

            {/* Top Quick Controls + Private Chats / Community Groups Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex-1 min-w-[220px] grid grid-cols-2 gap-1.5 p-1 bg-white border border-slate-200 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setSubTab('private')}
                  className={`min-h-[44px] px-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 truncate ${
                    subTab === 'private' ? 'bg-[#0E1F3D] text-white' : 'text-[#0E1F3D]'
                  }`}
                >
                  <span className="truncate">{t.privateChats} ({visibleChats.length})</span>
                  {totalUnreadMessages > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4AF37] text-[#0E1F3D] text-[10px] font-mono-tabular font-bold flex items-center justify-center shrink-0">
                      {totalUnreadMessages}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('groups')}
                  className={`min-h-[44px] px-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors truncate ${
                    subTab === 'groups' ? 'bg-[#0E1F3D] text-white' : 'text-[#0E1F3D]'
                  }`}
                >
                  {t.communityGroups} ({visibleGroups.length})
                </button>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onToggleHideOnline}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    currentUser.hideOnlineStatus
                      ? 'bg-[#0E1F3D]/10 border-[#0E1F3D] text-[#0E1F3D]'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {currentUser.hideOnlineStatus ? t.onlineHidden : t.hideOnline}
                </button>

                <button
                  type="button"
                  onClick={() => setBlockedModalOpen(true)}
                  className="min-h-[44px] px-3 rounded-xl bg-white border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>{t.blockedUsers} ({currentUser.blockedUserIds.length})</span>
                </button>
              </div>
            </div>

            {/* Incoming Contact Requests */}
            {pendingIncomingRequests.length > 0 && (
              <section className="bg-white rounded-2xl border border-[#D4AF37] p-4 space-y-3 shadow-sm">
                <h2 className="font-sans text-xs font-bold uppercase tracking-wider text-[#0E1F3D]">
                  Contact Requests ({pendingIncomingRequests.length})
                </h2>
                {pendingIncomingRequests.map((req) => {
                  const sender = getUser(req.fromUserId);
                  if (!sender) return null;
                  return (
                    <div
                      key={req.id}
                      className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <UserAvatar avatarKey={sender.avatarKey} name={sender.name} size="sm" />
                        <div>
                          <p className="text-sm font-bold text-[#0E1F3D]">{sender.name}</p>
                          <p className="text-xs text-slate-600">{req.message}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onRespondContactRequest(req.id, 'accepted')}
                          className="min-h-[40px] px-3 rounded-lg bg-[#0E1F3D] text-white text-xs font-bold flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5 text-[#D4AF37]" /> {t.accept}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRespondContactRequest(req.id, 'declined')}
                          className="min-h-[40px] px-3 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-bold"
                        >
                          {t.decline}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRespondContactRequest(req.id, 'blocked')}
                          className="min-h-[40px] px-3 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold"
                        >
                          {t.block}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            {subTab === 'private' ? (
              <div className="space-y-4">
                {/* Active Chats Section */}
                {filteredVisibleChats.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3 shadow-sm">
                    <MessageCircle className="w-8 h-8 text-[#D4AF37] mx-auto" />
                    <p className="font-bold text-[#0E1F3D]">
                      {normalizedChatSearch
                        ? `No existing chats matching "${chatListSearch.trim()}"`
                        : 'No conversations yet — tap New Chat to message a friend or classmate'}
                    </p>
                    <p className="text-xs text-slate-600 max-w-md mx-auto">
                      {normalizedChatSearch
                        ? 'Search all registered SchoolStage members by Name & Surname or +27 phone number to start a new conversation right away.'
                        : 'Start chatting with synced phone contacts, classmates from your school & graduation year, or search any registered member.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openNewChatFinder(chatListSearch, 'search')}
                        className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-4 h-4 text-[#D4AF37]" />
                        <span>
                          {normalizedChatSearch
                            ? `Find "${chatListSearch.trim()}" on SchoolStage`
                            : 'New Chat / Add Friend'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewChatFinder('', 'contacts')}
                        className="min-h-[44px] px-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Contact className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>Phone Contacts</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleShareInviteGroups}
                        className="min-h-[44px] px-3.5 rounded-xl bg-[#D4AF37] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Invite Friends</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2 px-1">
                      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {normalizedChatSearch
                          ? `Matching Conversations (${filteredVisibleChats.length})`
                          : `Chats (${filteredVisibleChats.length})`}
                      </h2>
                      {normalizedChatSearch && (
                        <button
                          type="button"
                          onClick={() => openNewChatFinder(chatListSearch, 'search')}
                          className="text-xs font-bold text-[#0E1F3D] underline"
                        >
                          Search new people for &ldquo;{chatListSearch.trim()}&rdquo;
                        </button>
                      )}
                    </div>
                    {filteredVisibleChats.map((chat) => {
                      const otherId = chat.participantIds.find((id) => id !== currentUser.id) || '';
                      const other: UserProfile = getUser(otherId) || {
                        id: otherId,
                        name:
                          chat.messages.find((m) => m.senderId !== currentUser.id)?.senderName ||
                          'SchoolStage Member',
                        role: 'Public / Parent / Elder',
                        phone: '',
                        avatarKey:
                          chat.messages.find((m) => m.senderId !== currentUser.id)?.senderAvatarKey ||
                          'avatar-parent',
                        isOnline: false,
                        lastSeen: 'Last seen recently',
                        hideOnlineStatus: false,
                        followedSchoolIds: [],
                        followedPartnerIds: [],
                        acceptedContactIds: [],
                        blockedUserIds: [],
                        inviteCode: '',
                      };
                      const clearedCutoff = chat.clearedAtByUserId?.[currentUser.id] ?? 0;
                      const visibleThreadMessages = chat.messages.filter((m) => {
                        if (m.deletedForUserIds?.includes(currentUser.id)) return false;
                        if (
                          clearedCutoff > 0 &&
                          typeof m.createdAtMs === 'number' &&
                          m.createdAtMs <= clearedCutoff
                        ) {
                          return false;
                        }
                        return true;
                      });
                      const lastMsg = visibleThreadMessages[visibleThreadMessages.length - 1];
                      const online = isUserVisiblyOnline(other);
                      const unread = chat.unreadCount || 0;
                      const peerMissedCalls = missedCalls.filter((mc) => mc.peerUserId === other.id);
                      const peerMissedCall = peerMissedCalls[0];
                      const peerActivity = getPartnerActivityStatus(chat, other.id);

                      return (
                        <div
                          key={chat.id}
                          className={`bg-white rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                            peerMissedCall
                              ? 'border-rose-300 bg-rose-50/40'
                              : unread > 0
                              ? 'border-[#D4AF37] bg-[#FFFDF7]'
                              : 'border-slate-200 hover:border-[#0E1F3D]/40'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (peerMissedCall) {
                                setActiveThreadMissedBanner(peerMissedCall);
                              }
                              onClearMissedCallsForPeer?.(other.id);
                              setActiveChatId(chat.id);
                            }}
                            className="flex-1 flex items-center gap-3 text-left min-w-0"
                          >
                            <div className="relative shrink-0">
                              <UserAvatar avatarKey={other.avatarKey} name={other.name} size="md" />
                              {online && (
                                <span
                                  className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white"
                                  title="Online"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="font-bold text-sm text-[#0E1F3D] truncate">{other.name}</p>
                                  {online ? (
                                    <span className="text-[10px] font-bold text-emerald-700 shrink-0">
                                      · Online
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-slate-400 truncate hidden sm:inline">
                                      · {other.lastSeen || 'Last seen recently'}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[11px] font-mono-tabular text-slate-400">
                                    {peerMissedCall?.timestamp ||
                                      lastMsg?.timestamp ||
                                      chat.lastMessageAt ||
                                      ''}
                                  </span>
                                  {peerMissedCalls.length > 0 && (
                                    <span
                                      aria-label={`${peerMissedCalls.length} missed calls`}
                                      className="min-w-[22px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-mono-tabular font-bold inline-flex items-center justify-center gap-0.5"
                                    >
                                      <PhoneMissed className="w-3 h-3" />
                                      <span>{peerMissedCalls.length}</span>
                                    </span>
                                  )}
                                  {unread > 0 && (
                                    <span
                                      aria-label={`${unread} unread messages`}
                                      className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#D4AF37] text-[#0E1F3D] text-[11px] font-mono-tabular font-bold flex items-center justify-center"
                                    >
                                      {unread}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {peerActivity === 'typing' ? (
                                <p className="text-xs font-bold text-emerald-600 mt-0.5 truncate">
                                  typing...
                                </p>
                              ) : peerActivity === 'recording' ? (
                                <p className="text-xs font-bold text-emerald-600 mt-0.5 flex items-center gap-1 truncate">
                                  <Mic className="w-3.5 h-3.5 shrink-0" />
                                  <span>recording audio...</span>
                                </p>
                              ) : peerMissedCall ? (
                                <p className="text-xs font-bold text-rose-700 mt-0.5 flex items-center gap-1.5 truncate">
                                  <PhoneMissed className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {peerMissedCall.callType === 'video'
                                      ? 'Missed Video Call'
                                      : 'Missed Voice Call'}{' '}
                                    · {peerMissedCall.timestamp}
                                  </span>
                                </p>
                              ) : (
                                <p
                                  className={`text-xs truncate mt-0.5 flex items-center gap-1 ${
                                    unread > 0 ? 'font-bold text-[#0E1F3D]' : 'text-slate-600'
                                  }`}
                                >
                                  {lastMsg &&
                                    !lastMsg.deletedForEveryone &&
                                    lastMsg.senderId === currentUser.id &&
                                    renderMessageTicks(lastMsg, other.id, false)}
                                  <span
                                    className={`truncate ${
                                      lastMsg?.deletedForEveryone ? 'italic text-slate-400' : ''
                                    }`}
                                  >
                                    {lastMsg?.deletedForEveryone
                                      ? 'This message was deleted'
                                      : lastMsg?.kind === 'location'
                                      ? `Shared Location: ${lastMsg.location?.placeName}`
                                      : lastMsg?.kind === 'voice'
                                      ? `${t.audioMessage} (0:${String(lastMsg.voiceNote?.durationSec || 5).padStart(2, '0')})`
                                      : lastMsg?.kind === 'audio'
                                      ? `Music: ${lastMsg.fileName || 'Audio track'}`
                                      : lastMsg?.kind === 'image'
                                      ? `Photo${lastMsg.mediaCaption ? `: ${lastMsg.mediaCaption}` : ''}`
                                      : lastMsg?.kind === 'video'
                                      ? `Video${lastMsg.mediaCaption ? `: ${lastMsg.mediaCaption}` : ''}`
                                      : lastMsg?.text ||
                                        (clearedCutoff > 0
                                          ? 'Chat cleared — tap to send a message'
                                          : chat.lastMessageText || 'Tap to open safe chat')}
                                  </span>
                                </p>
                              )}
                              {!online && (
                                <p className="text-[10px] text-slate-400 mt-0.5 sm:hidden truncate">
                                  {other.lastSeen || 'Last seen recently'}
                                </p>
                              )}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onBlockUser(other.id)}
                            className="min-h-[40px] px-2.5 rounded-xl text-xs font-bold text-rose-700 hover:bg-rose-50 shrink-0"
                          >
                            Block
                          </button>
                        </div>
                      );
                    })}
                  </section>
                )}

                {/* Automatic Contacts on SchoolStage Directly on Chats Screen */}
                {friendsOnSchoolStage.length > 0 && (
                  <section className="bg-white rounded-2xl border border-emerald-300 p-4 space-y-2.5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm sm:text-base font-bold text-[#0E1F3D] flex items-center gap-1.5">
                        <Contact className="w-4 h-4 text-emerald-600" />
                        <span>Contacts on SchoolStage ({friendsOnSchoolStage.length})</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => onOpenSection?.('contacts')}
                        className="text-xs font-bold text-[#0E1F3D] underline"
                      >
                        Manage
                      </button>
                    </div>
                    <div className="space-y-2">
                      {friendsOnSchoolStage.slice(0, 6).map((match) => (
                        <div
                          key={match.user.id}
                          className="p-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UserAvatar
                              avatarKey={match.user.avatarKey}
                              name={match.user.name}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-[#0E1F3D] truncate">
                                {match.user.name}
                              </p>
                              <p className="text-[11px] text-slate-600 truncate">
                                {match.user.schoolName || match.contactName}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onConnectDiscoveryUser(match.user, true)}
                            className="min-h-[36px] px-3 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                            <span>Chat</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Automatic Registered Members Directory Directly on Chats Screen */}
                <section className="bg-white rounded-2xl border border-[#D4AF37]/70 p-4 space-y-3 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base sm:text-lg font-bold text-[#0E1F3D]">
                        Registered Members on SchoolStage ({registeredMembers.length})
                      </h2>
                      <p className="text-xs text-slate-600">
                        Tap any member below to open a 1-on-1 chat immediately.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleShareInviteGroups}
                      className="min-h-[36px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Invite</span>
                    </button>
                  </div>

                  {registeredMembers.length === 0 ? (
                    <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 text-center space-y-2">
                      <p className="text-xs text-slate-600">
                        No other members have registered yet. Share your SchoolStage invite link so friends and classmates appear here automatically.
                      </p>
                      <button
                        type="button"
                        onClick={handleCopyInviteLink}
                        className="min-h-[36px] px-3.5 rounded-lg bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>{copiedInviteLink ? 'Invite Link Copied!' : 'Copy Invite Link'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {registeredMembers.map((member) => {
                        const restricted = isPopiaBlockedDiscovery(member);
                        const online = member.isOnline && !currentUser.hideOnlineStatus;
                        return (
                          <div
                            key={member.id}
                            className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 hover:border-[#0E1F3D]/40 transition-colors flex items-center justify-between gap-2.5"
                          >
                            <button
                              type="button"
                              disabled={restricted}
                              onClick={() => onConnectDiscoveryUser(member, true)}
                              className="flex-1 flex items-center gap-2.5 text-left min-w-0 disabled:cursor-default"
                            >
                              <div className="relative shrink-0">
                                <UserAvatar avatarKey={member.avatarKey} name={member.name} size="sm" />
                                {online && (
                                  <span
                                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                                    title="Online"
                                  />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-sm font-bold text-[#0E1F3D] truncate">{member.name}</p>
                                  <span
                                    className={`text-[10px] font-semibold shrink-0 ${
                                      online ? 'text-emerald-700' : 'text-slate-400'
                                    }`}
                                  >
                                    · {online ? 'Online' : member.lastSeen || 'Last seen recently'}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600 truncate flex items-center gap-1 mt-0.5">
                                  <GraduationCap className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                                  <span className="font-semibold text-[#0E1F3D] truncate">
                                    {member.schoolName || formatRoleLabel(member.role)}
                                  </span>
                                </p>
                              </div>
                            </button>

                            {restricted ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 shrink-0">
                                <Lock className="w-3 h-3" /> POPIA Protected
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onConnectDiscoveryUser(member, true)}
                                className="min-h-[38px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold shrink-0 flex items-center gap-1.5"
                              >
                                <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                                <span>Message</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-600">
                    Real-Time Community &amp; School Groups ({visibleGroups.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => setCreateGroupOpen(true)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Create Group</span>
                  </button>
                </div>
                {filteredVisibleGroups.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
                    <Users className="w-8 h-8 text-[#D4AF37] mx-auto" />
                    <p className="font-bold text-[#0E1F3D]">
                      {normalizedChatSearch
                        ? `No groups matching "${chatListSearch.trim()}"`
                        : 'No community groups yet'}
                    </p>
                    <p className="text-xs text-slate-600 max-w-md mx-auto">
                      Create a group with connected friends or classmates to chat together in real time.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCreateGroupOpen(true)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Users className="w-4 h-4 text-[#D4AF37]" />
                      <span>Create First Group</span>
                    </button>
                  </div>
                ) : (
                  filteredVisibleGroups.map((group) => {
                    const lastMsg = group.messages[group.messages.length - 1];
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => setActiveGroupId(group.id)}
                        className="w-full text-left bg-white rounded-2xl border border-slate-200 p-4 hover:border-[#0E1F3D]/40 transition-colors space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-bold text-sm text-[#0E1F3D]">{group.name}</h3>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#D4AF37]/25 text-[#0E1F3D]">
                                Group Admin: {group.adminName.split(' ').slice(-1)[0]}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5">{group.description}</p>
                          </div>
                          <span className="text-[11px] font-mono-tabular text-slate-500 shrink-0">
                            {group.memberIds.length} members
                          </span>
                        </div>
                        {lastMsg && (
                          <p className="text-xs text-slate-500 truncate pt-1 border-t border-slate-100">
                            <strong>{lastMsg.senderName}:</strong>{' '}
                            {lastMsg.kind === 'location'
                              ? `Pinned ${lastMsg.location?.placeName}`
                              : lastMsg.kind === 'voice'
                              ? `Sent an ${t.audioMessage.toLowerCase()}`
                              : lastMsg.kind === 'audio'
                              ? `Shared music: ${lastMsg.fileName || 'Audio track'}`
                              : lastMsg.kind === 'image'
                              ? 'Sent a photo'
                              : lastMsg.kind === 'video'
                              ? 'Sent a video'
                              : lastMsg.text}
                          </p>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </>
        )}

        {sectionMode !== 'chats' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-1.5 grid grid-cols-3 gap-1.5 shadow-sm">
            <button
              type="button"
              onClick={() => setPeopleSubTab('search')}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                peopleSubTab === 'search'
                  ? 'bg-[#0E1F3D] text-white'
                  : 'text-[#0E1F3D] hover:bg-slate-50'
              }`}
            >
              <Search className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span className="truncate">Name &amp; +27</span>
            </button>
            <button
              type="button"
              onClick={() => setPeopleSubTab('contacts')}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                peopleSubTab === 'contacts'
                  ? 'bg-[#0E1F3D] text-white'
                  : 'text-[#0E1F3D] hover:bg-slate-50'
              }`}
            >
              <Contact className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span className="truncate">Contacts ({friendsOnSchoolStage.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setPeopleSubTab('same-school')}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                peopleSubTab === 'same-school'
                  ? 'bg-[#0E1F3D] text-white'
                  : 'text-[#0E1F3D] hover:bg-slate-50'
              }`}
            >
              <Users className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span className="truncate">Suggested ({visibleSuggestedFriends.length})</span>
            </button>
          </div>
        )}

        {sectionMode !== 'chats' && peopleSubTab === 'search' && (
          <div className="space-y-4">
            {/* Find Friends: 2-Option Search (Name & Surname OR Phone Number) */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0E1F3D]">
                    Find Friends
                  </h2>
                  <p className="text-xs text-slate-600">
                    Search registered SchoolStage members by Name &amp; Surname or Phone Number.
                  </p>
                </div>

                <div className="inline-flex p-0.5 rounded-xl bg-[#F8FAFC] border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setSearchMode('name')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      searchMode === 'name'
                        ? 'bg-[#0E1F3D] text-[#D4AF37]'
                        : 'text-slate-600 hover:text-[#0E1F3D]'
                    }`}
                  >
                    1. Name &amp; Surname
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchMode('phone')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      searchMode === 'phone'
                        ? 'bg-[#0E1F3D] text-[#D4AF37]'
                        : 'text-slate-600 hover:text-[#0E1F3D]'
                    }`}
                  >
                    2. Phone Number
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-start gap-2">
                {searchMode === 'phone' ? (
                  <div className="flex-1 min-w-0">
                    <StrictPhoneInput
                      id="find-friends-phone"
                      countryCode={searchCountryCode}
                      onCountryCodeChange={setSearchCountryCode}
                      localDigits={searchPhoneDigits}
                      onLocalDigitsChange={(digits, liveErr) => {
                        setSearchPhoneDigits(digits);
                        setSearchPhoneError(liveErr);
                      }}
                      error={searchPhoneError}
                      allowClear
                      compact
                      ariaLabel="Search Friends by Phone Number (9 digits without leading 0)"
                    />
                  </div>
                ) : (
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={userSearchQuery}
                      onChange={(e) => setUserSearchQuery(e.target.value)}
                      placeholder="Search by First Name, Surname or School…"
                      aria-label="Search Friends by Name and Surname"
                      className="w-full min-h-[46px] pl-10 pr-10 rounded-xl bg-[#F8FAFC] border border-slate-200 focus:border-[#0E1F3D] focus:bg-white focus:outline-none text-sm font-medium text-[#0E1F3D]"
                    />
                    {userSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setUserSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-[#0E1F3D]"
                        aria-label="Clear search"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={searchYearFilter}
                  onChange={(e) =>
                    setSearchYearFilter(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="Year (e.g. 2015)"
                  aria-label="Optional Class or Graduation Year"
                  className="w-full sm:w-32 min-h-[46px] px-3 rounded-xl bg-[#F8FAFC] border border-slate-200 focus:border-[#0E1F3D] focus:bg-white focus:outline-none text-sm font-mono-tabular font-bold text-[#0E1F3D] shrink-0"
                />

                <button
                  type="button"
                  onClick={handleShareInviteGroups}
                  className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors shrink-0"
                  title={INVITE_SHARE_MESSAGE}
                >
                  <Share2 className="w-4 h-4" />
                  <span>Invite Friends</span>
                </button>
              </div>

              {searchMode === 'name' && recentSearches.length > 0 && !userSearchQuery.trim() && (
                <div className="flex items-center gap-2 flex-wrap pt-1">
                  <span className="text-[11px] font-bold text-slate-500">Recent searches:</span>
                  {recentSearches.slice(0, 5).map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => setUserSearchQuery(term)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#0E1F3D] whitespace-nowrap transition-colors"
                    >
                      {term}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      clearRecentFriendSearches(currentUser.id);
                      setRecentSearches([]);
                    }}
                    className="text-[11px] font-bold text-slate-500 hover:text-[#0E1F3D] underline ml-auto"
                  >
                    Clear
                  </button>
                </div>
              )}
            </section>

            {/* Facebook-Style People You May Know (Shown prominently when not actively filtering by search) */}
            {!effectiveSearchQuery && !cleanYearFilter && visibleSuggestedFriends.length > 0 && (
              <section className="bg-white rounded-2xl border border-[#D4AF37]/80 p-4 sm:p-5 space-y-3.5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#0E1F3D] flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#D4AF37]" />
                      <span>People You May Know ({visibleSuggestedFriends.length})</span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Same-School &amp; Same-Year classmates first, plus mutual friends, contacts,
                      recent searches &amp; nearby community.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPeopleSubTab('same-school')}
                    className="min-h-[40px] px-3 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-xs font-bold text-[#0E1F3D] whitespace-nowrap shrink-0"
                  >
                    See All ({visibleSuggestedFriends.length})
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleSuggestedFriends.slice(0, 6).map((person) => (
                    <SuggestedFriendCard
                      key={person.id}
                      person={person}
                      hideOnlineStatus={currentUser.hideOnlineStatus}
                      isPopiaRestricted={isPopiaBlockedDiscovery(person)}
                      onAddOrMessage={(target) => onConnectDiscoveryUser(target, true)}
                      onRemove={handleDismissSuggestedPerson}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Search Matches / Registered Members Results */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm sm:text-base font-bold text-[#0E1F3D]">
                  {searchingUsers
                    ? 'Searching registered SchoolStage members…'
                    : effectiveSearchQuery || cleanYearFilter
                    ? searchMode === 'phone'
                      ? `Phone Number Matches (${displayedFindResults.length})`
                      : `Name & Class Matches (${displayedFindResults.length})`
                    : `People on SchoolStage (${displayedFindResults.length})`}
                </h3>
                <span className="text-[11px] text-slate-500">Name · School · Year</span>
              </div>

              {displayedFindResults.length === 0 && !searchingUsers ? (
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-5 text-center space-y-2">
                  <p className="text-xs font-semibold text-slate-600">
                    {effectiveSearchQuery || cleanYearFilter
                      ? `No registered member matched “${[effectiveSearchQuery, cleanYearFilter].filter(Boolean).join(' · ')}”.`
                      : `No other members have registered yet. Share ${INVITE_URL} to invite friends!`}
                  </p>
                  <button
                    type="button"
                    onClick={handleShareInviteGroups}
                    className="min-h-[38px] px-3.5 rounded-lg bg-[#D4AF37] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Invite via WhatsApp / Share</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {displayedFindResults.map((person) => {
                    const restricted = isPopiaBlockedDiscovery(person);
                    return (
                      <div
                        key={person.id}
                        className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <UserAvatar avatarKey={person.avatarKey} name={person.name} size="sm" />
                            {person.isOnline && !currentUser.hideOnlineStatus && (
                              <span
                                className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                                title="Online"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-bold text-[#0E1F3D] truncate">{person.name}</p>
                              {person.graduationYear && (
                                <span className="px-1.5 py-0.5 rounded bg-[#D4AF37]/20 text-[#0E1F3D] text-[10px] font-bold">
                                  Class of {person.graduationYear}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-600 truncate">
                              <span className="font-semibold text-[#0E1F3D]">
                                {person.schoolName || formatRoleLabel(person.role)}
                              </span>
                              {person.educationLevel ? ` · ${person.educationLevel}` : ''}
                              {person.phone ? ` · ${person.phone}` : ` · @${person.username}`}
                            </p>
                            <p
                              className={`text-[10px] font-semibold ${
                                person.isOnline && !currentUser.hideOnlineStatus
                                  ? 'text-emerald-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {person.isOnline && !currentUser.hideOnlineStatus
                                ? 'Online'
                                : person.lastSeen || 'Last seen recently'}
                            </p>
                          </div>
                        </div>

                        {restricted ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 shrink-0">
                            <Lock className="w-3 h-3" /> POPIA Protected
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onConnectDiscoveryUser(person, true)}
                            className="min-h-[38px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold shrink-0 flex items-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                            <span>Message</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {sectionMode !== 'chats' && peopleSubTab === 'contacts' && (
          <div className="space-y-4">
            {/* Phone Contact Syncing ("Contacts on SchoolStage") */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0E1F3D]">
                    My Contacts · Sync Phonebook
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Allow permission to match saved phone numbers against registered SchoolStage accounts and see your <strong>Contacts on SchoolStage</strong>.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleShareInviteGroups}
                  className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold flex items-center justify-center gap-2 shrink-0"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share Invite Link</span>
                </button>
              </div>

              <input
                ref={vcfInputRef}
                type="file"
                accept=".vcf,text/vcard"
                onChange={handleImportVcfContacts}
                className="hidden"
              />

              {supportsContactPicker ? (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleSyncPickContacts}
                    disabled={syncingContacts}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                  >
                    {syncingContacts ? (
                      <RefreshCw className="w-4 h-4 text-[#D4AF37] animate-spin" />
                    ) : (
                      <Contact className="w-4 h-4 text-[#D4AF37]" />
                    )}
                    <span>
                      {syncingContacts
                        ? 'Matching Contacts Against SchoolStage…'
                        : hasSyncedContacts
                        ? 'Sync More Phone Contacts'
                        : 'Sync Phone Contacts'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#F8FAFC] border border-[#D4AF37]/60 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Smartphone className="w-5 h-5 text-[#0E1F3D] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs sm:text-sm font-bold text-[#0E1F3D]">
                        Sync Phonebook (.vcf) or Share Invite Link
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        On Android or Chrome Mobile, tap Sync Phone Contacts to grant contact access. In this desktop browser, you can import a phone contacts export (.vcf) or check any phone number below.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => vcfInputRef.current?.click()}
                      disabled={syncingContacts}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Contact className="w-4 h-4 text-[#D4AF37]" />
                      <span>Import Contacts (.vcf)</span>
                    </button>
                    <a
                      href={buildWhatsAppInviteHref()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4 text-[#D4AF37]" />
                      <span>Invite on WhatsApp</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Copy className="w-4 h-4" />
                      <span>{copiedInviteLink ? 'Copied!' : 'Copy Invite Link'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Check / Add Friend Number Form */}
              <form
                onSubmit={handleCheckManualContact}
                className="pt-3 border-t border-slate-200 space-y-2.5"
              >
                <p className="text-xs font-bold text-[#0E1F3D]">
                  Check a Contact Number Against SchoolStage
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                  <input
                    type="text"
                    value={manualContactName}
                    onChange={(e) => setManualContactName(e.target.value)}
                    placeholder="Friend Name (optional)"
                    className="sm:col-span-4 min-h-[42px] px-3 rounded-2xl bg-[#F8FAFC] border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs font-medium text-[#0E1F3D]"
                  />
                  <div className="sm:col-span-5">
                    <StrictPhoneInput
                      id="manual-contact-phone"
                      countryCode={manualCountryCode}
                      onCountryCodeChange={setManualCountryCode}
                      localDigits={manualContactDigits}
                      onLocalDigitsChange={(digits, liveErr) => {
                        setManualContactDigits(digits);
                        setManualContactPhoneError(liveErr);
                      }}
                      error={manualContactPhoneError}
                      required
                      compact
                      ariaLabel="Contact Phone Number (9 digits without leading 0)"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={syncingContacts}
                    className="sm:col-span-3 min-h-[42px] px-3 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold"
                  >
                    Check Number
                  </button>
                </div>
              </form>

              {contactSyncError && (
                <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  {contactSyncError}
                </p>
              )}
            </section>

            {/* Matched Synced Contacts Results */}
            {hasSyncedContacts && (
              <div className="space-y-4">
                <section className="bg-white rounded-2xl border border-emerald-200 p-4 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm sm:text-base font-bold text-[#0E1F3D]">
                      Contacts on SchoolStage ({friendsOnSchoolStage.length})
                    </h3>
                    <span className="text-[11px] font-bold text-emerald-700">
                      Tap Message to Chat
                    </span>
                  </div>

                  {friendsOnSchoolStage.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      None of the checked contacts are registered yet. Invite them below!
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {friendsOnSchoolStage.map((item) => {
                        const restricted = isPopiaBlockedDiscovery(item.user);
                        return (
                          <div
                            key={item.user.id}
                            className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="relative shrink-0">
                                <UserAvatar avatarKey={item.user.avatarKey} name={item.user.name} size="sm" />
                                {item.user.isOnline && !currentUser.hideOnlineStatus && (
                                  <span
                                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                                    title="Online"
                                  />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#0E1F3D] truncate">
                                  {item.user.name}
                                </p>
                                <p className="text-[11px] text-slate-600 truncate">
                                  <span className="font-semibold text-[#0E1F3D]">
                                    {item.user.schoolName || 'Member'}
                                  </span>
                                  {item.user.phone ? ` · ${item.user.phone}` : ''}
                                </p>
                              </div>
                            </div>

                            {restricted ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 shrink-0">
                                <Lock className="w-3 h-3" /> POPIA Protected
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onConnectDiscoveryUser(item.user, true)}
                                className="min-h-[38px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold shrink-0 flex items-center gap-1.5"
                              >
                                <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                                <span>Message</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm sm:text-base font-bold text-[#0E1F3D]">
                      Invite to SchoolStage ({inviteToSchoolStage.length})
                    </h3>
                    <span className="text-[11px] font-mono-tabular text-slate-500">
                      {INVITE_URL}
                    </span>
                  </div>

                  {inviteToSchoolStage.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      All synced contacts are already on SchoolStage!
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {inviteToSchoolStage.map((candidate) => (
                        <div
                          key={candidate.id}
                          className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#0E1F3D] truncate">
                              {candidate.name}
                            </p>
                            <p className="text-[11px] font-mono-tabular text-slate-500 truncate">
                              {candidate.phone || candidate.email || 'Phone contact'}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleInviteContactCandidate(candidate)}
                              className="min-h-[38px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold flex items-center gap-1.5"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              <span>Invite</span>
                            </button>
                            <a
                              href={buildWhatsAppInviteHref(candidate.phone, candidate.name)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[38px] px-2.5 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold flex items-center gap-1"
                              title="Invite via WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                              <span>WhatsApp</span>
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {sectionMode !== 'chats' && peopleSubTab === 'same-school' && (
          <div className="space-y-4">
            {/* People You May Know (Same-School & Same-Year Top Priority + Facebook-Style Discovery Signals) */}
            <section className="bg-white rounded-2xl border border-[#D4AF37] p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0E1F3D] flex items-center gap-2">
                    <GraduationCap className="w-5 h-5 text-[#D4AF37]" />
                    <span>People You May Know ({visibleSuggestedFriends.length})</span>
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Top priority for <strong>Same School &amp; Same Year</strong> classmates,
                    automatically combined with mutual friends, phonebook contacts, recent searches,
                    and your local community.
                  </p>
                </div>
                {currentUser.schoolName && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#0E1F3D]">
                      {currentUser.schoolName}
                      {currentUser.graduationYear ? ` · ${currentUser.graduationYear}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const yr = currentUser.graduationYear || 'old';
                        const msg = `Hey! Join me on SchoolStage to reconnect with our ${yr} classmates from ${currentUser.schoolName}! https://schoolstages.org`;
                        if (supportsNativeShare) {
                          try {
                            await navigator.share({
                              title: `Invite Ex-Classmates · ${currentUser.schoolName}`,
                              text: msg,
                              url: 'https://schoolstages.org',
                            });
                            return;
                          } catch {
                            // fall through
                          }
                        }
                        try {
                          await navigator.clipboard?.writeText(msg);
                          onToast('Classmate invite copied! Opening WhatsApp…');
                        } catch {
                          // ignore
                        }
                        const anchor = document.createElement('a');
                        anchor.href = buildWhatsAppInviteHref(undefined, undefined, msg);
                        anchor.target = '_blank';
                        anchor.rel = 'noopener noreferrer';
                        anchor.click();
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Invite Ex-Classmates</span>
                    </button>
                  </div>
                )}
              </div>

              {(onUpdateEducation || onUpdateSchoolName) && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const trimmedSchool = schoolDraft.trim();
                    const cleanYr = yearDraft.replace(/\D/g, '').slice(0, 4);
                    setSavingSchoolDraft(true);
                    try {
                      if (onUpdateEducation) {
                        const existingHistory = Array.isArray(currentUser.educationHistory)
                          ? [...currentUser.educationHistory]
                          : [];
                        const nextHistory = trimmedSchool
                          ? [
                              {
                                level: currentUser.educationLevel || 'High School',
                                schoolName: trimmedSchool,
                                year: cleanYr,
                              },
                              ...existingHistory.filter(
                                (item) =>
                                  item.schoolName.trim().toLowerCase() !==
                                    trimmedSchool.toLowerCase() || item.year !== cleanYr
                              ),
                            ].slice(0, 10)
                          : existingHistory;
                        await onUpdateEducation({
                          schoolName: trimmedSchool,
                          educationLevel: currentUser.educationLevel || 'High School',
                          graduationYear: cleanYr,
                          educationHistory: nextHistory,
                        });
                      } else if (onUpdateSchoolName) {
                        await onUpdateSchoolName(trimmedSchool);
                      }
                    } finally {
                      setSavingSchoolDraft(false);
                    }
                  }}
                  className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100"
                >
                  <input
                    type="text"
                    value={schoolDraft}
                    onChange={(e) => setSchoolDraft(e.target.value)}
                    placeholder="School, TVET College, or University (e.g. Luhlaza High School)"
                    aria-label="Your School Name"
                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#F8FAFC] border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs sm:text-sm font-medium text-[#0E1F3D]"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={yearDraft}
                    onChange={(e) => setYearDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="Year (e.g. 2015)"
                    aria-label="Class or Graduation Year"
                    className="w-full sm:w-32 min-h-[44px] px-3 rounded-xl bg-[#F8FAFC] border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs sm:text-sm font-mono-tabular font-bold text-[#0E1F3D] shrink-0"
                  />
                  <button
                    type="submit"
                    disabled={savingSchoolDraft}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold shrink-0 whitespace-nowrap"
                  >
                    {savingSchoolDraft ? 'Matching…' : 'Save & Match'}
                  </button>
                </form>
              )}

              {/* Interactive Signal Filter Bar */}
              {visibleSuggestedFriends.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {(
                    [
                      { id: 'all', label: `All (${suggestionCounts.all})` },
                      { id: 'classmate', label: `Classmates (${suggestionCounts.classmate})` },
                      { id: 'mutual', label: `Mutual (${suggestionCounts.mutual})` },
                      { id: 'contact', label: `Contacts (${suggestionCounts.contact})` },
                      { id: 'recent-search', label: `Searches (${suggestionCounts['recent-search']})` },
                      { id: 'nearby', label: `School & Area (${suggestionCounts.nearby})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSuggestionFilter(tab.id)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                        suggestionFilter === tab.id
                          ? 'bg-[#0E1F3D] text-[#D4AF37]'
                          : 'bg-[#F8FAFC] border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {visibleSuggestedFriends.length === 0 ? (
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-5 text-center space-y-3">
                  <p className="text-sm font-bold text-[#0E1F3D]">
                    {currentUser.schoolName
                      ? 'No new suggested friends available right now'
                      : 'Add your School & Year above to unlock Same-School Classmates'}
                  </p>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Sync your phone contacts, search friends by Name &amp; Surname, or invite your
                    former classmates from {currentUser.schoolName || 'your school'} to grow your
                    People You May Know list.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPeopleSubTab('contacts')}
                      className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Contact className="w-4 h-4 text-[#D4AF37]" />
                      <span>Sync Phone Contacts</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShareInviteGroups}
                      className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Invite Ex-Classmates</span>
                    </button>
                  </div>
                </div>
              ) : filteredSuggestedFriends.length === 0 ? (
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 text-center space-y-2">
                  <p className="text-xs text-slate-600">
                    No suggestions in this filter yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSuggestionFilter('all')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold"
                  >
                    Show All Suggestions ({visibleSuggestedFriends.length})
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredSuggestedFriends.map((person) => (
                    <SuggestedFriendCard
                      key={person.id}
                      person={person}
                      hideOnlineStatus={currentUser.hideOnlineStatus}
                      isPopiaRestricted={isPopiaBlockedDiscovery(person)}
                      onAddOrMessage={(target) => onConnectDiscoveryUser(target, true)}
                      onRemove={handleDismissSuggestedPerson}
                    />
                  ))}
                </div>
              )}

              {dismissedSuggestionIds.length > 0 && (
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {dismissedSuggestionIds.length} removed suggestion
                    {dismissedSuggestionIds.length === 1 ? '' : 's'} hidden
                  </span>
                  <button
                    type="button"
                    onClick={handleRestoreDismissedSuggestions}
                    className="min-h-[36px] px-2.5 rounded-lg font-bold text-[#0E1F3D] hover:bg-slate-100 underline"
                  >
                    Restore hidden suggestions
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Create Group Modal */}
      {createGroupOpen && (
        <div className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl">
            <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Create Community Group</h3>
              <button
                type="button"
                onClick={() => setCreateGroupOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newGroupName.trim()) return;
                await onCreateGroup(newGroupName.trim(), newGroupDesc.trim(), selectedGroupMemberIds);
                setNewGroupName('');
                setNewGroupDesc('');
                setSelectedGroupMemberIds([]);
                setCreateGroupOpen(false);
              }}
              className="p-5 space-y-4 max-h-[75vh] overflow-y-auto"
            >
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">Group Name</label>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Enter group name"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="Group purpose or topic"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#0E1F3D]">Add Registered Members</p>
                {directoryUsers.filter(
                  (u) => u.id !== currentUser.id && !currentUser.blockedUserIds.includes(u.id)
                ).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No other registered members found yet. You can create the group now and invite friends later.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {directoryUsers
                      .filter(
                        (u) => u.id !== currentUser.id && !currentUser.blockedUserIds.includes(u.id)
                      )
                      .map((u) => {
                        const checked = selectedGroupMemberIds.includes(u.id);
                        return (
                          <label
                            key={u.id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 cursor-pointer"
                          >
                            <span className="text-xs font-bold text-[#0E1F3D] truncate">{u.name}</span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedGroupMemberIds((prev) =>
                                  checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                                )
                              }
                            />
                          </label>
                        );
                      })}
                  </div>
                )}
              </div>
              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-[#0E1F3D] text-white text-sm font-bold"
              >
                Create Group
              </button>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp-Style Floating "New Chat / Add Friend" Action Button */}
      {sectionMode === 'chats' && !activeChat && !activeGroup && !newChatModalOpen && (
        <button
          type="button"
          onClick={() => openNewChatFinder('', 'search')}
          aria-label="New Chat or Add Friend"
          title="New Chat / Add Friend"
          className="fixed right-4 bottom-[86px] md:bottom-6 z-30 min-h-[56px] min-w-[56px] sm:px-5 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] active:scale-95 text-white border-2 border-[#D4AF37] shadow-xl shadow-[#0E1F3D]/30 flex items-center justify-center gap-2 transition-transform"
        >
          <Plus className="w-6 h-6 text-[#D4AF37] shrink-0" />
          <span className="hidden sm:inline text-sm font-bold whitespace-nowrap">New Chat</span>
        </button>
      )}

      {/* Unified "New Chat / Add Friend" Bottom Sheet & Modal */}
      {newChatModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNewChatModalOpen(false);
          }}
        >
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]">
            {/* Mobile Drag Handle */}
            <div className="bg-[#0E1F3D] pt-2 sm:hidden">
              <div className="w-10 h-1.5 bg-white/30 rounded-full mx-auto" />
            </div>

            {/* Header */}
            <div className="bg-[#0E1F3D] text-white px-5 py-3.5 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-lg truncate">New Chat / Add Friend</h3>
                <p className="text-[11px] text-[#D4AF37] font-semibold truncate">
                  Phone Contacts, Classmates, or Search by Name / +27 Number
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewChatModalOpen(false)}
                aria-label="Close New Chat finder"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 3-Tab Switcher: Search / Contacts / Classmates */}
            <div className="px-4 pt-3 pb-2 bg-[#F8FAFC] border-b border-slate-200 shrink-0">
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-white rounded-2xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setNewChatModalTab('search')}
                  className={`min-h-[44px] px-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                    newChatModalTab === 'search'
                      ? 'bg-[#0E1F3D] text-[#D4AF37]'
                      : 'text-[#0E1F3D] hover:bg-slate-50'
                  }`}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span>Search</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewChatModalTab('contacts')}
                  className={`min-h-[44px] px-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                    newChatModalTab === 'contacts'
                      ? 'bg-[#0E1F3D] text-[#D4AF37]'
                      : 'text-[#0E1F3D] hover:bg-slate-50'
                  }`}
                >
                  <Contact className="w-3.5 h-3.5 shrink-0" />
                  <span>Contacts ({friendsOnSchoolStage.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewChatModalTab('classmates')}
                  className={`min-h-[44px] px-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                    newChatModalTab === 'classmates'
                      ? 'bg-[#0E1F3D] text-[#D4AF37]'
                      : 'text-[#0E1F3D] hover:bg-slate-50'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                  <span>Suggested ({visibleSuggestedFriends.length})</span>
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              {newChatModalTab === 'search' && (
                <div className="space-y-3.5">
                  {/* Search Mode Toggle: Name & Surname vs Strict +27 Phone */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0E1F3D]">Search Registered Members</span>
                    <div className="inline-flex p-0.5 rounded-xl bg-[#F8FAFC] border border-slate-200 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSearchMode('name');
                          setSearchPhoneError(null);
                        }}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                          searchMode === 'name'
                            ? 'bg-[#0E1F3D] text-[#D4AF37]'
                            : 'text-slate-600'
                        }`}
                      >
                        Name &amp; Surname
                      </button>
                      <button
                        type="button"
                        onClick={() => setSearchMode('phone')}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                          searchMode === 'phone'
                            ? 'bg-[#0E1F3D] text-[#D4AF37]'
                            : 'text-slate-600'
                        }`}
                      >
                        +27 Phone
                      </button>
                    </div>
                  </div>

                  {searchMode === 'name' ? (
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={userSearchQuery}
                        onChange={(e) => setUserSearchQuery(e.target.value)}
                        placeholder="Type Name & Surname (e.g. Sipho Ndlovu)..."
                        autoFocus
                        className="w-full min-h-[44px] pl-10 pr-10 rounded-xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm"
                      />
                      {userSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setUserSearchQuery('')}
                          aria-label="Clear search query"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <StrictPhoneInput
                      id="new-chat-phone-search"
                      label="Search by Phone Number (+27 + 9 digits, no leading 0)"
                      countryCode={searchCountryCode}
                      localDigits={searchPhoneDigits}
                      onCountryCodeChange={setSearchCountryCode}
                      onLocalDigitsChange={(digits, liveErr) => {
                        setSearchPhoneDigits(digits);
                        setSearchPhoneError(liveErr);
                      }}
                      error={searchPhoneError}
                      allowClear
                      compact
                      ariaLabel="Search Friends by Phone Number (9 digits without leading 0)"
                    />
                  )}

                  {/* Quick-tap Synced Contacts & Suggested Classmates when query is empty */}
                  {!effectiveSearchQuery && friendsOnSchoolStage.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                          Synced Contacts on SchoolStage
                        </p>
                        <button
                          type="button"
                          onClick={() => setNewChatModalTab('contacts')}
                          className="text-[11px] font-bold text-[#0E1F3D] underline"
                        >
                          See all ({friendsOnSchoolStage.length})
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {friendsOnSchoolStage.slice(0, 3).map((match) => (
                          <button
                            key={match.user.id}
                            type="button"
                            onClick={() => handleStartNewChatWithUser(match.user)}
                            className="w-full min-h-[56px] p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200 hover:border-[#0E1F3D] flex items-center justify-between gap-2.5 text-left transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <UserAvatar avatarKey={match.user.avatarKey} name={match.user.name} size="sm" />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#0E1F3D] truncate">{match.user.name}</p>
                                <p className="text-xs text-slate-600 truncate">
                                  {match.user.schoolName || match.contactName}
                                </p>
                              </div>
                            </div>
                            <span className="min-h-[36px] px-3 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0">
                              <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                              <span>Chat</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!effectiveSearchQuery && visibleSuggestedFriends.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-[#0E1F3D]">
                          People You May Know
                        </p>
                        <button
                          type="button"
                          onClick={() => setNewChatModalTab('classmates')}
                          className="text-xs font-bold text-[#0E1F3D] underline"
                        >
                          See all ({visibleSuggestedFriends.length})
                        </button>
                      </div>
                      <div className="space-y-2">
                        {visibleSuggestedFriends.slice(0, 3).map((mate) => (
                          <SuggestedFriendCard
                            key={mate.id}
                            person={mate}
                            compact
                            hideOnlineStatus={currentUser.hideOnlineStatus}
                            isPopiaRestricted={isPopiaBlockedDiscovery(mate)}
                            onAddOrMessage={(target) => handleStartNewChatWithUser(target)}
                            onRemove={handleDismissSuggestedPerson}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Search Results or Registered Members */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {effectiveSearchQuery
                          ? `Search Results (${displayedFindResults.length})`
                          : `Registered Members (${registeredMembers.length})`}
                      </p>
                      {searchingUsers && (
                        <span className="text-[11px] font-semibold text-slate-500">Searching…</span>
                      )}
                    </div>

                    {displayedFindResults.length === 0 ? (
                      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 text-center space-y-2">
                        <p className="text-xs font-bold text-[#0E1F3D]">
                          {effectiveSearchQuery
                            ? 'No registered member found for that search yet.'
                            : 'No other registered members found yet.'}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          Try another spelling, enter their exact +27 + 9-digit number, or invite them to join SchoolStage.
                        </p>
                        <button
                          type="button"
                          onClick={handleShareInviteGroups}
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Invite Friend to SchoolStage</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {displayedFindResults.slice(0, 20).map((member) => {
                          const restricted = isPopiaBlockedDiscovery(member);
                          return (
                            <div
                              key={member.id}
                              className="min-h-[56px] p-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <UserAvatar avatarKey={member.avatarKey} name={member.name} size="sm" />
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-[#0E1F3D] truncate">{member.name}</p>
                                  <p className="text-xs text-slate-600 truncate">
                                    {member.schoolName || formatRoleLabel(member.role)}
                                    {member.graduationYear ? ` · ${member.graduationYear}` : ''}
                                  </p>
                                </div>
                              </div>
                              {restricted ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 shrink-0">
                                  <Lock className="w-3 h-3" /> POPIA
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleStartNewChatWithUser(member)}
                                  className="min-h-[40px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                                >
                                  <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                                  <span>Chat</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {newChatModalTab === 'contacts' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#0E1F3D]">Synced Phone Contacts</p>
                      <p className="text-xs text-slate-600">
                        Tap any contact already registered on SchoolStage to start chatting immediately.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={syncingContacts}
                      onClick={() => void handleSyncPickContacts(true)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-[#D4AF37] ${syncingContacts ? 'animate-spin' : ''}`} />
                      <span>{syncingContacts ? 'Syncing…' : 'Sync Contacts'}</span>
                    </button>
                  </div>

                  {contactSyncError && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                      <p>{contactSyncError}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setNewChatModalOpen(false);
                          onOpenSection?.('contacts');
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-[#0E1F3D] text-white text-xs font-bold"
                      >
                        Open Full Contacts &amp; .VCF Importer
                      </button>
                    </div>
                  )}

                  {friendsOnSchoolStage.length === 0 ? (
                    <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-5 text-center space-y-3">
                      <Smartphone className="w-7 h-7 text-[#D4AF37] mx-auto" />
                      <p className="text-sm font-bold text-[#0E1F3D]">No phone contacts matched yet</p>
                      <p className="text-xs text-slate-600">
                        Sync your phone contacts to automatically see which friends are already on SchoolStage.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSyncPickContacts(true)}
                          className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Contact className="w-4 h-4 text-[#D4AF37]" />
                          <span>Sync Phone Contacts</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNewChatModalOpen(false);
                            onOpenSection?.('contacts');
                          }}
                          className="min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-[#0E1F3D] text-xs font-bold"
                        >
                          Import .vcf File
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {friendsOnSchoolStage.map((match) => (
                        <div
                          key={match.user.id}
                          className="min-h-[58px] p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UserAvatar avatarKey={match.user.avatarKey} name={match.user.name} size="sm" />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#0E1F3D] truncate">{match.user.name}</p>
                              <p className="text-xs text-slate-600 truncate">
                                Saved as {match.contactName}
                                {match.user.schoolName ? ` · ${match.user.schoolName}` : ''}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleStartNewChatWithUser(match.user)}
                            className="min-h-[40px] px-3.5 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                            <span>Chat</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {newChatModalTab === 'classmates' && (
                <div className="space-y-3">
                  <div>
                    <p className="text-sm font-bold text-[#0E1F3D]">
                      People You May Know ({visibleSuggestedFriends.length})
                    </p>
                    <p className="text-xs text-slate-600">
                      Same-School &amp; Same-Year classmates first, plus mutual friends, synced
                      contacts, recent searches &amp; nearby community.
                    </p>
                  </div>

                  {visibleSuggestedFriends.length === 0 ? (
                    <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-5 text-center space-y-3">
                      <GraduationCap className="w-7 h-7 text-[#D4AF37] mx-auto" />
                      <p className="text-sm font-bold text-[#0E1F3D]">
                        {currentUser.schoolName
                          ? `No new suggested friends from ${currentUser.schoolName} yet`
                          : 'Add your school & year to find classmates automatically'}
                      </p>
                      <p className="text-xs text-slate-600">
                        {currentUser.schoolName
                          ? 'Invite your former schoolmates or search them by Name & Surname or +27 phone number.'
                          : 'Set your school & graduation year so SchoolStage can match you with classmates.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {!currentUser.schoolName ? (
                          <button
                            type="button"
                            onClick={() => {
                              setNewChatModalOpen(false);
                              onOpenSection?.('same-school');
                            }}
                            className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold"
                          >
                            Set My School &amp; Year
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleShareInviteGroups}
                            className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Invite Classmates</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNewChatModalTab('search')}
                          className="min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-[#0E1F3D] text-xs font-bold"
                        >
                          Search by Name / Phone
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {visibleSuggestedFriends.map((mate) => (
                        <SuggestedFriendCard
                          key={mate.id}
                          person={mate}
                          compact
                          hideOnlineStatus={currentUser.hideOnlineStatus}
                          isPopiaRestricted={isPopiaBlockedDiscovery(mate)}
                          onAddOrMessage={(target) => handleStartNewChatWithUser(target)}
                          onRemove={handleDismissSuggestedPerson}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Settings · Blocked Contacts Modal */}
      {blockedModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl">
            <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Settings · Blocked Contacts</h3>
              <button
                type="button"
                onClick={() => setBlockedModalOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[65vh] overflow-y-auto">
              {currentUser.blockedUserIds.length === 0 ? (
                <p className="text-sm text-slate-600 text-center py-4">
                  You have no blocked contacts.
                </p>
              ) : (
                currentUser.blockedUserIds.map((bid) => {
                  const bu = blockedUsers.find((b) => b.id === bid) || getUser(bid);
                  return (
                    <div
                      key={bid}
                      className="p-3 rounded-2xl border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar avatarKey={bu?.avatarKey || 'avatar-parent'} name={bu?.name || 'Blocked User'} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0E1F3D] truncate">
                            {bu?.name || 'Blocked SchoolStage User'}
                          </p>
                          <p className="text-xs text-slate-500">
                            Blocked from messaging, calling, and seeing your online status
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUnblockUser(bid)}
                        className="min-h-[38px] px-3 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold shrink-0"
                      >
                        Unblock
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
