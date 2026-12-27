import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Camera,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Compass,
  Contact,
  Copy,
  Download,
  Film,
  Flag,
  Forward,
  GraduationCap,
  Image as ImageIcon,
  Loader2,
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
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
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
  ForwardChatTarget,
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
import { onAuthStateChanged } from 'firebase/auth';
import { deleteDoc, doc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  buildSharedChatId,
  fetchAllCloudUsersDirect,
  fetchCloudSameSchoolProfiles,
  formatFirestoreErrorMessage,
  matchCloudContactsByPhone,
  deduplicateSearchUsers,
  removeStaleChatRowFromFirestore,
  repairCloudChatLink,
  resolveActiveFriendAccount,
  searchCloudMembers,
  subscribeAllCloudUsersDirect,
  subscribeCloudUserBlockState,
  uploadMediaToFirebaseStorage,
  uploadVoiceNoteToFirebaseStorage,
} from '../services/firebaseCloud';
import { normalizeSearchToken } from '../utils/searchKeywords';
import { saveMediaToPhone } from '../utils/mediaSave';
import { readCachedPrivateChats, saveCachedPrivateChats } from '../utils/offlineMessageStore';
import {
  type SavedFriendRecord,
  isPlaceholderFriendName,
  readSavedFriends,
  writeSavedFriends,
} from '../utils/savedFriends';
import {
  canonicalEmailKey,
  canonicalPhoneMatchKey,
  deduplicateCanonicalChats,
  deduplicateCanonicalPeople,
  isRealFirebaseUid,
} from '../utils/canonicalIdentity';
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
  savedFriends?: SavedFriendRecord[];
  removedFriendIds?: string[];
  cloudFriendRequestsReady?: boolean;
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
  focusFriendRequestsSignal?: number;
  requestedChatId?: string | null;
  onClearRequestedChat?: () => void;
  requestedGroupId?: string | null;
  onClearRequestedGroup?: () => void;
  onOpenChatThread?: (chatId: string | null) => void;
  onOpenGroupThread?: (groupId: string | null) => void;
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
  onForwardMessages?: (messages: ChatMessage[], targets: ForwardChatTarget[]) => Promise<void> | void;
  onBroadcastTypingStatus?: (chatId: string, status: TypingActivityStatus) => void;
  onDeletePrivateMessage?: (
    chatId: string,
    messageId: string,
    mode: 'me' | 'everyone'
  ) => Promise<void> | void;
  onClearPrivateChat?: (chatId: string) => Promise<void> | void;
  onCreateGroup: (
    name: string,
    description: string,
    memberIds: string[],
    photoUrl?: string
  ) => Promise<void> | void;
  onRespondContactRequest: (
    requestId: string,
    decision: 'accepted' | 'declined' | 'blocked'
  ) => Promise<void> | void;
  onSendContactRequest: (toUserId: string) => Promise<void> | void;
  onCancelFriendRequest: (userId: string) => Promise<void> | void;
  onConnectDiscoveryUser: (user: DiscoveryUser, openChat?: boolean) => Promise<void> | void;
  onBlockUser: (userId: string) => Promise<void> | void;
  onUnblockUser: (userId: string) => Promise<void> | void;
  onRemoveFriend?: (userId: string) => Promise<void> | void;
  onAddGroupMember?: (groupId: string, memberId: string) => Promise<void> | void;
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
  onOpenQr?: (mode?: 'share' | 'scan') => void;
  onToast: (msg: string) => void;
}

interface VoiceNoteInlinePlayerProps {
  id: string;
  voiceNote: VoiceNotePayload;
  isMine: boolean;
  isPlaying: boolean;
  audioLabel: string;
  formatAudioTime: (sec: number) => string;
  onActivatePlay: (id: string, audioEl: HTMLAudioElement) => void;
  onPausePlay: (id: string) => void;
  onRegisterAudio: (id: string, audioEl: HTMLAudioElement | null) => void;
  onToast: (msg: string) => void;
  compact?: boolean;
}

const VoiceNoteInlinePlayer: React.FC<VoiceNoteInlinePlayerProps> = ({
  id,
  voiceNote,
  isMine,
  isPlaying,
  audioLabel,
  formatAudioTime,
  onActivatePlay,
  onPausePlay,
  onRegisterAudio,
  onToast,
  compact = false,
}) => {
  const localAudioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [measuredDuration, setMeasuredDuration] = useState(0);

  const hasPlayableUrl = Boolean(voiceNote.audioUrl && !voiceNote.audioUrl.startsWith('blob:'));
  const totalSec =
    measuredDuration > 0 && Number.isFinite(measuredDuration)
      ? measuredDuration
      : voiceNote.durationSec;
  const pct = totalSec > 0 ? Math.min(100, Math.max(0, (currentTime / totalSec) * 100)) : 0;

  useEffect(() => {
    const el = localAudioRef.current;
    if (el) {
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    }
    onRegisterAudio(id, el);
    return () => {
      if (el) {
        el.pause();
      }
      onRegisterAudio(id, null);
    };
  }, [id, onRegisterAudio]);

  const handleToggle = () => {
    const el = localAudioRef.current;
    if (!hasPlayableUrl || !el) {
      onToast('Voice note audio is unavailable for playback.');
      return;
    }
    if (isPlaying && !el.paused) {
      el.pause();
      onPausePlay(id);
      return;
    }
    el.muted = false;
    el.volume = 1.0;
    onActivatePlay(id, el);
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        onPausePlay(id);
        onToast('Tap Play again to listen inline.');
      });
    }
  };

  const handleSeekBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = localAudioRef.current;
    if (!el || totalSec <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const nextSec = ratio * totalSec;
    el.currentTime = nextSec;
    setCurrentTime(nextSec);
  };

  return (
    <div className={`flex items-center gap-2.5 ${compact ? 'min-w-[200px]' : 'min-w-[225px]'}`}>
      <audio
        ref={localAudioRef}
        src={hasPlayableUrl ? voiceNote.audioUrl : undefined}
        preload="metadata"
        className="hidden"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setMeasuredDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime || 0);
        }}
        onEnded={() => {
          setCurrentTime(0);
          onPausePlay(id);
        }}
        onPause={() => {
          if (isPlaying) {
            onPausePlay(id);
          }
        }}
        onError={() => {
          onPausePlay(id);
          onToast('Could not play this voice note on this device.');
        }}
      />

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleToggle();
        }}
        className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
          isMine ? 'bg-[#D4AF37] text-[#0E1F3D]' : 'bg-[#0E1F3D] text-[#D4AF37]'
        }`}
        aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
      >
        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-end gap-0.5 h-5">
          {voiceNote.waveform.map((h, i) => {
            const barPct = ((i + 1) / voiceNote.waveform.length) * 100;
            const activeBar = (isPlaying || currentTime > 0) && barPct <= pct + 4;
            return (
              <span
                key={i}
                className={`w-1 rounded-full transition-colors duration-150 ${
                  activeBar
                    ? 'bg-[#D4AF37]'
                    : isMine
                    ? 'bg-white/45'
                    : 'bg-[#0E1F3D]/30'
                }`}
                style={{ height: `${Math.max(4, h)}px` }}
              />
            );
          })}
        </div>

        <div
          role="progressbar"
          aria-label="Voice note progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(totalSec || 0)}
          aria-valuenow={Math.round(currentTime)}
          onClick={handleSeekBarClick}
          className={`h-1.5 w-full rounded-full overflow-hidden cursor-pointer ${
            isMine ? 'bg-white/25' : 'bg-slate-200'
          }`}
        >
          <div
            className="h-full rounded-full bg-[#D4AF37] transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>

        <p
          className={`text-[10px] font-mono-tabular leading-tight ${
            isMine ? 'text-slate-200' : 'text-slate-500'
          }`}
        >
          {isPlaying || currentTime > 0
            ? `${formatAudioTime(currentTime)} / ${formatAudioTime(totalSec)}`
            : `${audioLabel} · ${formatAudioTime(totalSec)}`}
        </p>
      </div>
    </div>
  );
};

interface SwipeableChatListRowProps {
  rowKey: string;
  isSwipedOpen: boolean;
  onSetSwipedOpen: (key: string | null) => void;
  onOpen: () => void;
  onRequestDelete: () => void;
  children: React.ReactNode;
}

const SWIPE_REVEAL_THRESHOLD = 70;
const SWIPE_OPEN_WIDTH = 84;
const LONG_PRESS_DURATION_MS = 600;

const SwipeableChatListRow: React.FC<SwipeableChatListRowProps> = ({
  rowKey,
  isSwipedOpen,
  onSetSwipedOpen,
  onOpen,
  onRequestDelete,
  children,
}) => {
  const [dragOffsetX, setDragOffsetX] = useState<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const startOffsetRef = useRef<number>(0);
  const lastDeltaXRef = useRef<number>(0);
  const horizontalLockedRef = useRef<boolean>(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef<boolean>(false);
  const didSwipeRef = useRef<boolean>(false);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };
  }, []);

  const translateX = dragOffsetX !== null ? dragOffsetX : isSwipedOpen ? -SWIPE_OPEN_WIDTH : 0;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
    startOffsetRef.current = isSwipedOpen ? -SWIPE_OPEN_WIDTH : 0;
    lastDeltaXRef.current = 0;
    horizontalLockedRef.current = false;
    longPressFiredRef.current = false;
    didSwipeRef.current = false;

    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = true;
      onSetSwipedOpen(null);
      setDragOffsetX(null);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(30);
        } catch {
          // ignore vibrate failures
        }
      }
      onRequestDelete();
    }, LONG_PRESS_DURATION_MS);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    if (e.touches.length !== 1) {
      clearLongPressTimer();
      return;
    }
    const touch = e.touches[0];
    const deltaX = touch.clientX - touchStartXRef.current;
    const deltaY = touch.clientY - touchStartYRef.current;

    if (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10) {
      clearLongPressTimer();
    }

    if (!horizontalLockedRef.current) {
      if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 10) {
        touchStartXRef.current = null;
        touchStartYRef.current = null;
        setDragOffsetX(null);
        return;
      }
      if (Math.abs(deltaX) > 10) {
        horizontalLockedRef.current = true;
      } else {
        return;
      }
    }

    didSwipeRef.current = true;
    lastDeltaXRef.current = deltaX;
    const nextOffset = Math.max(-96, Math.min(0, startOffsetRef.current + deltaX));
    setDragOffsetX(nextOffset);
  };

  const handleTouchEnd = () => {
    clearLongPressTimer();
    const hadHorizontalSwipe = horizontalLockedRef.current;
    const deltaX = lastDeltaXRef.current;
    const startOffset = startOffsetRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    horizontalLockedRef.current = false;
    setDragOffsetX(null);

    if (!hadHorizontalSwipe) {
      didSwipeRef.current = false;
      return;
    }

    if (startOffset === 0) {
      if (deltaX < -SWIPE_REVEAL_THRESHOLD) {
        onSetSwipedOpen(rowKey);
      } else {
        onSetSwipedOpen(null);
      }
    } else if (deltaX > 24) {
      onSetSwipedOpen(null);
    } else {
      onSetSwipedOpen(rowKey);
    }
  };

  const handleTouchCancel = () => {
    clearLongPressTimer();
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    horizontalLockedRef.current = false;
    didSwipeRef.current = false;
    setDragOffsetX(null);
  };

  const handleRowClick = () => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    if (isSwipedOpen) {
      onSetSwipedOpen(null);
      return;
    }
    onOpen();
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    clearLongPressTimer();
    onSetSwipedOpen(null);
    setDragOffsetX(null);
    onRequestDelete();
  };

  return (
    <div className="relative overflow-hidden bg-rose-600 select-none">
      {/* Revealed Delete Action on Right */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRequestDelete();
        }}
        aria-label="Delete chat"
        className="absolute inset-y-0 right-0 w-[84px] bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white text-xs font-bold flex flex-col items-center justify-center gap-1 transition-colors"
      >
        <Trash2 className="w-4 h-4" />
        <span>Delete</span>
      </button>

      {/* Sliding Chat Row Foreground */}
      <div
        role="button"
        tabIndex={0}
        onClick={handleRowClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleRowClick();
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onContextMenu={handleContextMenu}
        style={{
          transform: `translate3d(${translateX}px, 0, 0)`,
          transition: dragOffsetX !== null ? 'none' : 'transform 180ms ease-out',
        }}
        className="relative z-10 w-full bg-white px-3.5 py-3 flex items-center gap-3 text-left hover:bg-slate-50 active:bg-slate-100 cursor-pointer touch-manipulation pointer-events-auto"
      >
        {children}
      </div>
    </div>
  );
};

export const ChatsTab: React.FC<ChatsTabProps> = ({
  currentUser,
  directoryUsers,
  suggestedFriends,
  blockedUsers,
  privateChats,
  groups,
  contactRequests,
  savedFriends = [],
  removedFriendIds = [],
  cloudFriendRequestsReady = false,
  authSessionToken,
  cloudConnected = false,
  onConnectCloudSync,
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
  focusFriendRequestsSignal = 0,
  requestedChatId,
  onClearRequestedChat,
  requestedGroupId,
  onClearRequestedGroup,
  onOpenChatThread,
  onOpenGroupThread,
  onOpenSection,
  schools = [],
  onUpdateSchoolName,
  onUpdateEducation,
  onDismissSuggestedFriend,
  onResetDismissedSuggestions,
  t,
  onSendPrivateMessage,
  onSendGroupMessage,
  onForwardMessages,
  onBroadcastTypingStatus,
  onDeletePrivateMessage,
  onClearPrivateChat,
  onCreateGroup,
  onRespondContactRequest,
  onSendContactRequest,
  onCancelFriendRequest,
  onConnectDiscoveryUser,
  onBlockUser,
  onUnblockUser,
  onRemoveFriend,
  onAddGroupMember,
  onRemoveGroupMember,
  onToggleHideOnline,
  onReportItem,
  onStartCall,
  autoSaveMediaEnabled = false,
  onOpenQr,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'private' | 'groups'>('private');
  const [cloudBannerDismissed, setCloudBannerDismissed] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [pendingActiveChatFallback, setPendingActiveChatFallback] = useState<{
    chatId: string;
    peer: UserProfile;
  } | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [activeThreadMissedBanner, setActiveThreadMissedBanner] = useState<MissedCallRecord | null>(
    null
  );
  const [messageMenuTarget, setMessageMenuTarget] = useState<ChatMessage | null>(null);
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [forwardModalOpen, setForwardModalOpen] = useState(false);
  const [forwardingMessages, setForwardingMessages] = useState<ChatMessage[]>([]);
  const [forwardSearchQuery, setForwardSearchQuery] = useState('');
  const [selectedForwardKeys, setSelectedForwardKeys] = useState<string[]>([]);
  const [forwardingBusy, setForwardingBusy] = useState(false);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [clearChatConfirmOpen, setClearChatConfirmOpen] = useState(false);
  const [removeFriendConfirmTarget, setRemoveFriendConfirmTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [removingFriendBusy, setRemovingFriendBusy] = useState(false);
  const [memberMenuTarget, setMemberMenuTarget] = useState<{
    id: string;
    name: string;
    schoolName?: string;
    avatarKey?: string;
    isFriend: boolean;
  } | null>(null);
  const [isActivePeerBlockingMe, setIsActivePeerBlockingMe] = useState(false);
  const [deletingMessageBusy, setDeletingMessageBusy] = useState(false);
  const [activityClockTick, setActivityClockTick] = useState(0);
  const typingStatusSentRef = useRef<{ chatId: string | null; status: TypingActivityStatus }>({
    chatId: null,
    status: null,
  });
  const typingIdleTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const [blockedModalOpen, setBlockedModalOpen] = useState(false);
  const [groupMembersOpen, setGroupMembersOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupPhotoUrl, setNewGroupPhotoUrl] = useState('');
  const [uploadingGroupPhoto, setUploadingGroupPhoto] = useState(false);
  const groupPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [groupAddMemberQuery, setGroupAddMemberQuery] = useState('');
  const [addingGroupMemberId, setAddingGroupMemberId] = useState<string | null>(null);
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);

  // Real-time Find Friends Search (Name & Surname) & Friend Suggestions state
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [friendsFeedTab, setFriendsFeedTab] = useState<'suggestions' | 'invite'>('suggestions');
  const [searchResults, setSearchResults] = useState<DiscoveryUser[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [liveFirebaseUid, setLiveFirebaseUid] = useState<string | null>(
    () => auth.currentUser?.uid || null
  );
  const [directCloudUsers, setDirectCloudUsers] = useState<DiscoveryUser[]>([]);
  const [loadingDirectUsers, setLoadingDirectUsers] = useState(false);
  const [usersPermissionError, setUsersPermissionError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const combinedSearchError = searchError || usersPermissionError;
  const [sendingFriendIds, setSendingFriendIds] = useState<Record<string, boolean>>({});
  const [respondingRequestIds, setRespondingRequestIds] = useState<
    Record<string, 'accepted' | 'declined'>
  >({});
  const [highlightIncomingRequests, setHighlightIncomingRequests] = useState(false);
  const incomingRequestsSectionRef = useRef<HTMLElement | null>(null);
  const [syncingContacts, setSyncingContacts] = useState(false);
  const [hasSyncedContacts, setHasSyncedContacts] = useState(matchedPhoneContacts.length > 0);
  const [friendsOnSchoolStage, setFriendsOnSchoolStage] = useState<MatchedSchoolStageContact[]>(
    matchedPhoneContacts
  );
  const [inviteToSchoolStage, setInviteToSchoolStage] = useState<InviteContactCandidate[]>([]);
  const [showManualContactFallback, setShowManualContactFallback] = useState(false);
  const [cloudSameSchoolProfiles, setCloudSameSchoolProfiles] = useState<DiscoveryUser[]>([]);
  const [contactSyncError, setContactSyncError] = useState<string | null>(null);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [manualContactName, setManualContactName] = useState('');
  const [manualCountryCode, setManualCountryCode] = useState('+27');
  const [manualContactDigits, setManualContactDigits] = useState('');
  const [manualContactPhoneError, setManualContactPhoneError] = useState<string | null>(null);
  const [schoolDraft, setSchoolDraft] = useState(currentUser.schoolName || '');
  const [startYearDraft, setStartYearDraft] = useState(
    currentUser.schoolsAttended?.[0]?.startYear ||
      currentUser.educationHistory?.[0]?.startYear ||
      ''
  );
  const [yearDraft, setYearDraft] = useState(currentUser.graduationYear || '');
  const [savingSchoolDraft, setSavingSchoolDraft] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    readRecentFriendSearches(currentUser.id)
  );
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<string[]>(() =>
    readDismissedSuggestions(currentUser.id)
  );
  const [chatListSearch, setChatListSearch] = useState('');
  const [swipedChatRowKey, setSwipedChatRowKey] = useState<string | null>(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    rowKey: string;
    kind: 'thread' | 'friend';
    id: string;
    peerId: string;
    displayName: string;
  } | null>(null);
  const [deletingChatRow, setDeletingChatRow] = useState(false);
  const [deletedChatKeys, setDeletedChatKeys] = useState<Set<string>>(() => new Set());
  const [chatsBarFriendMatches, setChatsBarFriendMatches] = useState<DiscoveryUser[]>([]);
  const [searchingChatsBarFriends, setSearchingChatsBarFriends] = useState(false);
  const [newChatModalOpen, setNewChatModalOpen] = useState(false);
  const [newChatModalTab, setNewChatModalTab] = useState<'search' | 'contacts' | 'classmates'>('search');
  const contactsSectionRef = useRef<HTMLElement | null>(null);
  const searchSectionRef = useRef<HTMLElement | null>(null);
  const sameSchoolSectionRef = useRef<HTMLDivElement | null>(null);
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
    setStartYearDraft(
      currentUser.schoolsAttended?.[0]?.startYear ||
        currentUser.educationHistory?.[0]?.startYear ||
        ''
    );
    setYearDraft(currentUser.graduationYear || '');
  }, [
    currentUser.schoolName,
    currentUser.graduationYear,
    currentUser.schoolsAttended,
    currentUser.educationHistory,
  ]);

  useEffect(() => {
    setRecentSearches(readRecentFriendSearches(currentUser.id));
    setDismissedSuggestionIds(readDismissedSuggestions(currentUser.id));
  }, [currentUser.id]);

  useEffect(() => {
    setLiveFirebaseUid(auth.currentUser?.uid || null);
    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      setLiveFirebaseUid(fbUser?.uid || null);
    });
    return unsubAuth;
  }, []);

  useEffect(() => {
    if (!liveFirebaseUid) {
      setUsersPermissionError(null);
      return;
    }
    let cancelled = false;
    setLoadingDirectUsers(true);

    void fetchAllCloudUsersDirect()
      .then((res) => {
        if (cancelled) return;
        if (res.errorMessage) {
          setUsersPermissionError(res.errorMessage);
        } else {
          setUsersPermissionError(null);
          if (res.users.length > 0) {
            setDirectCloudUsers(res.users);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDirectUsers(false);
      });

    const unsub = subscribeAllCloudUsersDirect(
      (users) => {
        if (cancelled) return;
        setUsersPermissionError(null);
        setDirectCloudUsers(users);
        setLoadingDirectUsers(false);
      },
      (permErr) => {
        if (cancelled) return;
        if (permErr) {
          setUsersPermissionError(permErr);
        }
        setLoadingDirectUsers(false);
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [liveFirebaseUid, cloudConnected, sectionMode, newChatModalOpen]);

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
    if (resetChanged && !requestedChatId && !requestedGroupId) {
      setActiveChatId(null);
      setActiveGroupId(null);
    }
    if (sectionMode === 'contacts') {
      window.setTimeout(() => contactsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } else if (sectionMode === 'same-school') {
      window.setTimeout(() => sameSchoolSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  }, [sectionMode, chatResetSignal, requestedChatId, requestedGroupId]);

  useEffect(() => {
    if (!focusFriendRequestsSignal || !isVisible) return;
    setHighlightIncomingRequests(true);
    const scrollTimer = window.setTimeout(() => {
      const target =
        incomingRequestsSectionRef.current ||
        document.getElementById('incoming-friend-requests-section');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    const clearTimer = window.setTimeout(() => {
      setHighlightIncomingRequests(false);
    }, 2600);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusFriendRequestsSignal, isVisible, sectionMode]);

  useEffect(() => {
    if (!requestedChatId) return;
    setSubTab('private');
    setActiveGroupId(null);
    setActiveChatId(requestedChatId);
    onClearRequestedChat?.();
  }, [requestedChatId, onClearRequestedChat]);

  useEffect(() => {
    if (!requestedGroupId) return;
    setSubTab('groups');
    setActiveChatId(null);
    setActiveGroupId(requestedGroupId);
    onClearRequestedGroup?.();
  }, [requestedGroupId, onClearRequestedGroup]);

  useEffect(() => {
    onOpenChatThread?.(isVisible && sectionMode === 'chats' ? activeChatId : null);
  }, [activeChatId, isVisible, sectionMode, onOpenChatThread]);

  useEffect(() => {
    onOpenGroupThread?.(isVisible && sectionMode === 'chats' ? activeGroupId : null);
  }, [activeGroupId, isVisible, sectionMode, onOpenGroupThread]);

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
  const [isRecordingLocked, setIsRecordingLocked] = useState(false);
  const [lockDragOffsetY, setLockDragOffsetY] = useState(0);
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
  const autoSendVoiceOnUploadRef = useRef<boolean>(false);
  const micPointerStartYRef = useRef<number | null>(null);
  const micPointerIdRef = useRef<number | null>(null);
  const micPressStartMsRef = useRef<number>(0);
  const micMaxDragYRef = useRef<number>(0);
  const micLockedRef = useRef<boolean>(false);
  const micHoldingRef = useRef<boolean>(false);
  const micReleasedBeforeStartRef = useRef<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceAudioRefs = useRef<Record<string, HTMLAudioElement | null>>({});
  const autoSavedMessageIdsRef = useRef<Set<string>>(new Set());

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
    setSelectedMessageIds([]);
    setForwardModalOpen(false);
    setForwardingMessages([]);
    setSelectedForwardKeys([]);
    setBulkDeleteConfirmOpen(false);
  }, [activeChatId, activeGroupId]);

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
    const maxOfflineBytes = 1.8 * 1024 * 1024;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (fileOrBlob.size <= maxOfflineBytes) {
        return await blobToDataUrl(fileOrBlob);
      }
      throw new Error(
        'You are offline. Photos and songs under 1.8 MB can queue offline; larger files require data or Wi-Fi.'
      );
    }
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
      if (fileOrBlob.size <= maxOfflineBytes) return dataUrl;
      throw new Error('Connect Google Cloud Sync or sign in to upload media files.');
    }
    try {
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
        if (fileOrBlob.size <= maxOfflineBytes) return dataUrl;
        throw new Error(data.error || 'Could not upload media to cloud storage.');
      }
      return data.url;
    } catch (err) {
      if (fileOrBlob.size <= maxOfflineBytes) {
        return dataUrl;
      }
      throw err instanceof Error ? err : new Error('Could not upload media to cloud storage.');
    }
  };

  const uploadVoiceNoteBlob = async (
    blob: Blob,
    mimeType: string,
    threadId: string
  ): Promise<string> => {
    const cleanMime = (mimeType || blob.type || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm';
    const msgId = `vn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (auth.currentUser?.emailVerified) {
      try {
        return await uploadVoiceNoteToFirebaseStorage(blob, threadId, msgId, cleanMime);
      } catch {
        // Fallback to Express media endpoint if Firebase Storage fails
      }
    }
    const ext = cleanMime.includes('mp4') || cleanMime.includes('aac')
      ? 'm4a'
      : cleanMime.includes('ogg')
      ? 'ogg'
      : 'webm';
    const dataUrl = await blobToDataUrl(blob);
    if (!authSessionToken) {
      if (blob.size <= 1.8 * 1024 * 1024) return dataUrl;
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
        mimeType: cleanMime,
        fileName: `${msgId}.${ext}`,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      if (blob.size <= 1.8 * 1024 * 1024) return dataUrl;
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
    if (currentUser.blockedUserIds.includes(other.id)) return false;
    if (activeChatPartnerId === other.id && isActivePeerBlockingMe) return false;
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

  const removedFriendIdSet = new Set(removedFriendIds);

  const myNormalizedPhone = canonicalPhoneMatchKey(currentUser.phone);
  const myNormalizedEmail = canonicalEmailKey(currentUser.email || auth.currentUser?.email || '');
  const myFbUidForSelf = liveFirebaseUid || auth.currentUser?.uid || '';
  const myNormalizedDisplayNames = new Set(
    [
      currentUser.fullName,
      currentUser.name,
      currentUser.displayName,
      auth.currentUser?.displayName,
    ]
      .map((v) => (v || '').trim().toLowerCase())
      .filter((v) => Boolean(v) && !isPlaceholderFriendName(v))
  );
  const isSelfUser = (
    uidCandidate?: string,
    idCandidate?: string,
    phoneCandidate?: string,
    emailCandidate?: string,
    nameCandidate?: string
  ) => {
    if (idCandidate && idCandidate === currentUser.id) return true;
    if (uidCandidate && uidCandidate === currentUser.id) return true;
    if (myFbUidForSelf && (uidCandidate === myFbUidForSelf || idCandidate === myFbUidForSelf)) {
      return true;
    }
    const candEmail = canonicalEmailKey(emailCandidate);
    if (myNormalizedEmail && candEmail && candEmail === myNormalizedEmail) {
      return true;
    }
    const candPhone = canonicalPhoneMatchKey(phoneCandidate);
    if (myNormalizedPhone && candPhone && candPhone === myNormalizedPhone) {
      return true;
    }
    const nameNorm = (nameCandidate || '').trim().toLowerCase();
    if (nameNorm && !isPlaceholderFriendName(nameNorm) && myNormalizedDisplayNames.has(nameNorm)) {
      return true;
    }
    return false;
  };

  const visibleChats = deduplicateCanonicalChats(
    privateChats.filter((c) => {
      if (!c.participantIds.includes(currentUser.id)) return false;
      const otherId = c.participantIds.find((id) => id !== currentUser.id);
      if (!otherId || currentUser.blockedUserIds.includes(otherId)) return false;
      if (isSelfUser(undefined, otherId)) return false;
      const otherProfile = getUser(otherId);
      const displayCandidate =
        otherProfile?.fullName ||
        otherProfile?.name ||
        c.messages.find((m) => m.senderId !== currentUser.id)?.senderName ||
        '';
      if (isSelfUser(undefined, otherId, otherProfile?.phone, otherProfile?.email, displayCandidate)) {
        return false;
      }
      if (displayCandidate && isPlaceholderFriendName(displayCandidate) && c.messages.length === 0) {
        return false;
      }
      return true;
    }),
    currentUser.id,
    (peerId) => getUser(peerId)
  ).sort((a, b) => {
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

  const visibleGroups = groups.filter((g) => g.memberIds.includes(currentUser.id));

  const filteredVisibleGroups = normalizedChatSearch
    ? visibleGroups.filter((g) =>
        `${g.name} ${g.description} ${g.schoolName || ''}`
          .toLowerCase()
          .includes(normalizedChatSearch)
      )
    : visibleGroups;

  const isRealDisplayLabel = (val?: string | null) => {
    const clean = (val || '').trim();
    return Boolean(
      clean &&
        clean !== 'SchoolStage Friend' &&
        clean !== 'SchoolStage Member' &&
        !clean.includes('@')
    );
  };

  const resolvePeerProfile = (peerId: string, thread?: PrivateChatThread | null): UserProfile | undefined => {
    if (!peerId) return undefined;
    const dirProfile = getUser(peerId);
    const saved = savedFriends.find((sf) => sf.id === peerId || sf.friendId === peerId);
    const msgSender = thread?.messages.find((m) => m.senderId !== currentUser.id);
    const pendingPeer =
      pendingActiveChatFallback && pendingActiveChatFallback.peer.id === peerId
        ? pendingActiveChatFallback.peer
        : undefined;

    if (!dirProfile && !saved && !msgSender && !pendingPeer) return undefined;

    const resolvedName =
      (isRealDisplayLabel(dirProfile?.fullName) && dirProfile!.fullName!.trim()) ||
      (isRealDisplayLabel(dirProfile?.name) && dirProfile!.name.trim()) ||
      (isRealDisplayLabel(saved?.name) && saved!.name.trim()) ||
      (isRealDisplayLabel(pendingPeer?.fullName) && pendingPeer!.fullName!.trim()) ||
      (isRealDisplayLabel(pendingPeer?.name) && pendingPeer!.name.trim()) ||
      (isRealDisplayLabel(msgSender?.senderName) && msgSender!.senderName!.trim()) ||
      dirProfile?.fullName ||
      dirProfile?.name ||
      saved?.name ||
      pendingPeer?.name ||
      msgSender?.senderName ||
      'SchoolStage Friend';

    const resolvedAvatar =
      (dirProfile?.avatarKey && dirProfile.avatarKey !== 'avatar-parent' ? dirProfile.avatarKey : '') ||
      (pendingPeer?.avatarKey && pendingPeer.avatarKey !== 'avatar-parent' ? pendingPeer.avatarKey : '') ||
      saved?.avatar ||
      msgSender?.senderAvatarKey ||
      dirProfile?.avatarKey ||
      pendingPeer?.avatarKey ||
      'avatar-parent';

    const base: UserProfile = dirProfile ||
      pendingPeer || {
        id: peerId,
        name: resolvedName,
        fullName: resolvedName,
        role: 'Public / Parent / Elder',
        phone: '',
        schoolName: saved?.school || '',
        avatarKey: resolvedAvatar,
        isOnline: false,
        lastSeen: 'Friend on SchoolStage',
        hideOnlineStatus: false,
        followedSchoolIds: [],
        followedPartnerIds: [],
        acceptedContactIds: [],
        blockedUserIds: [],
        inviteCode: '',
      };

    return {
      ...base,
      id: base.id || peerId,
      name: resolvedName,
      fullName: resolvedName,
      username: base.username || saved?.handle || '',
      schoolName: base.schoolName || saved?.school || '',
      avatarKey: resolvedAvatar,
    };
  };

  const matchedExistingActiveChat = activeChatId
    ? visibleChats.find((c) => c.id === activeChatId) ||
      privateChats.find((c) => c.id === activeChatId) ||
      null
    : null;
  const activeChat: PrivateChatThread | null =
    matchedExistingActiveChat ||
    (activeChatId && pendingActiveChatFallback?.chatId === activeChatId
      ? {
          id: activeChatId,
          participantIds: [currentUser.id, pendingActiveChatFallback.peer.id],
          messages: [],
          unreadCount: 0,
          updatedAtMs: Date.now(),
        }
      : null);
  const activeChatPartnerId = activeChat
    ? activeChat.participantIds.find((id) => id !== currentUser.id) ||
      pendingActiveChatFallback?.peer.id ||
      ''
    : '';
  const activeChatPartner = activeChat
    ? resolvePeerProfile(activeChatPartnerId, activeChat)
    : undefined;

  const activeGroup = visibleGroups.find((g) => g.id === activeGroupId) || null;
  const totalUnreadMessages = visibleChats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  const normalizeSchoolKey = (raw?: string) =>
    typeof raw === 'string'
      ? raw.trim().toLowerCase().replace(/['’.,]/g, '').replace(/\s+/g, ' ')
      : '';

  const currentUserSchoolEntries = (() => {
    const list: Array<{ norm: string; name: string; startYear: string; endYear: string; year: string }> = [];
    const seen = new Set<string>();
    const pushSchool = (displayName: string, rawNorm?: string, rawStart?: string, rawEnd?: string) => {
      const cleanDisplay = displayName.trim();
      const norm = normalizeSchoolKey(rawNorm || cleanDisplay);
      if (norm.length < 2) return;
      const startYear = (rawStart || '').replace(/\D/g, '').slice(0, 4);
      const endYear = (rawEnd || '').replace(/\D/g, '').slice(0, 4);
      const year = endYear || startYear;
      const key = `${norm}|${startYear}|${endYear}`;
      if (seen.has(key)) return;
      seen.add(key);
      list.push({
        norm,
        name: cleanDisplay,
        startYear,
        endYear,
        year,
      });
    };
    if (Array.isArray(currentUser.schoolsAttended)) {
      for (const sa of currentUser.schoolsAttended) {
        pushSchool(sa.schoolName, sa.schoolNameLower, sa.startYear, sa.endYear);
      }
    }
    if (Array.isArray(currentUser.educationHistory)) {
      for (const item of currentUser.educationHistory) {
        pushSchool(
          item.institutionName || item.schoolName || '',
          item.institutionLower,
          item.startYear,
          item.endYear || item.year
        );
      }
    }
    const primaryNorm = normalizeSchoolKey(currentUser.schoolName);
    const primaryYear = (currentUser.graduationYear || '').replace(/\D/g, '').slice(0, 4);
    if (
      primaryNorm.length >= 2 &&
      !list.some((entry) => entry.norm === primaryNorm && entry.year === primaryYear)
    ) {
      pushSchool(currentUser.schoolName || '', primaryNorm, '', primaryYear);
    }
    return list;
  })();

  const currentUserSchoolsSignature = currentUserSchoolEntries
    .map((s) => `${s.norm}:${s.startYear}:${s.year}`)
    .join('|');

  useEffect(() => {
    if (sectionMode === 'chats' && !newChatModalOpen) return;
    if (!auth.currentUser?.emailVerified || currentUserSchoolEntries.length === 0) {
      setCloudSameSchoolProfiles([]);
      return;
    }
    let cancelled = false;
    fetchCloudSameSchoolProfiles(currentUserSchoolEntries.map((s) => s.name))
      .then((profiles) => {
        if (!cancelled) {
          setCloudSameSchoolProfiles(profiles);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sectionMode, newChatModalOpen, cloudConnected, currentUserSchoolsSignature]);

  const visibleSuggestedFriends = buildPeopleYouMayKnow({
    currentUser,
    currentUserFirebaseUid: liveFirebaseUid || auth.currentUser?.uid || '',
    serverSuggestedFriends: [...suggestedFriends, ...cloudSameSchoolProfiles, ...directCloudUsers],
    directoryUsers,
    matchedPhoneContacts: friendsOnSchoolStage,
    cachedDeviceContacts: readCachedDeviceContacts(),
    privateChats,
    recentSearches,
    dismissedIds: dismissedSuggestionIds,
    schools,
  });

  const isExistingFriendOrChatted = (userId: string) =>
    currentUser.acceptedContactIds.includes(userId) ||
    privateChats.some(
      (c) => c.participantIds.includes(currentUser.id) && c.participantIds.includes(userId)
    );

  const formatSchoolYearRange = (startYear?: string, endYear?: string) => {
    const s = (startYear || '').replace(/\D/g, '').slice(0, 4);
    const e = (endYear || '').replace(/\D/g, '').slice(0, 4);
    if (s && e && s !== e) return `${s}–${e}`;
    return e || s;
  };

  const sameSchoolSuggestions = visibleSuggestedFriends
    .filter((u) => {
      if (u.id === currentUser.id || currentUser.blockedUserIds.includes(u.id)) return false;
      if (isExistingFriendOrChatted(u.id)) return false;
      if (u.suggestionReason === 'classmate' || u.suggestionReason === 'same-school') {
        return true;
      }
      if (currentUserSchoolEntries.length === 0) return false;
      const candSchools: string[] = [];
      if (u.schoolName) candSchools.push(normalizeSchoolKey(u.schoolName));
      if (Array.isArray(u.schoolsAttended)) {
        u.schoolsAttended.forEach((sa) => {
          const k = normalizeSchoolKey(sa.schoolNameLower || sa.schoolName);
          if (k) candSchools.push(k);
        });
      }
      if (Array.isArray(u.educationHistory)) {
        u.educationHistory.forEach((e) => {
          const k = normalizeSchoolKey(e.institutionLower || e.institutionName || e.schoolName);
          if (k) candSchools.push(k);
        });
      }
      return candSchools.some((cs) =>
        currentUserSchoolEntries.some(
          (vs) =>
            cs === vs.norm ||
            (cs.length >= 4 && vs.norm.length >= 4 && (cs.includes(vs.norm) || vs.norm.includes(cs)))
        )
      );
    })
    .map((person) => {
      const candEntries: Array<{ norm: string; name: string; startYear: string; endYear: string; year: string }> = [];
      const seenCand = new Set<string>();
      const pushCand = (display: string, rawNorm?: string, rawStart?: string, rawEnd?: string) => {
        const displayName = display.trim();
        const norm = normalizeSchoolKey(rawNorm || displayName);
        if (norm.length < 2) return;
        const startY = (rawStart || '').replace(/\D/g, '').slice(0, 4);
        const endY = (rawEnd || '').replace(/\D/g, '').slice(0, 4);
        const key = `${norm}|${startY}|${endY}`;
        if (seenCand.has(key)) return;
        seenCand.add(key);
        candEntries.push({
          norm,
          name: displayName,
          startYear: startY,
          endYear: endY,
          year: endY || startY,
        });
      };
      if (Array.isArray(person.schoolsAttended)) {
        for (const sa of person.schoolsAttended) {
          pushCand(sa.schoolName, sa.schoolNameLower, sa.startYear, sa.endYear);
        }
      }
      if (Array.isArray(person.educationHistory)) {
        for (const e of person.educationHistory) {
          pushCand(
            e.institutionName || e.schoolName || '',
            e.institutionLower,
            e.startYear,
            e.endYear || e.year
          );
        }
      }
      const pNorm = normalizeSchoolKey(person.schoolName);
      const pYear = (person.graduationYear || '').replace(/\D/g, '').slice(0, 4);
      if (pNorm.length >= 2 && !candEntries.some((c) => c.norm === pNorm && c.year === pYear)) {
        pushCand(person.schoolName || '', pNorm, '', pYear);
      }

      let bestSchool = person.schoolName || '';
      let bestYear = pYear;
      let isSameYear = false;
      for (const vs of currentUserSchoolEntries) {
        for (const cs of candEntries) {
          const matches =
            vs.norm === cs.norm ||
            (vs.norm.length >= 4 &&
              cs.norm.length >= 4 &&
              (vs.norm.includes(cs.norm) || cs.norm.includes(vs.norm)));
          if (!matches) continue;

          const vStart = Number(vs.startYear || vs.year || 0);
          const vEnd = Number(vs.endYear || vs.year || vs.startYear || 0);
          const cStart = Number(cs.startYear || cs.year || 0);
          const cEnd = Number(cs.endYear || cs.year || cs.startYear || 0);
          const exactYear = Boolean(vs.year && cs.year && vs.year === cs.year);
          const overlappingRange = Boolean(
            vStart >= 1950 &&
              vEnd >= vStart &&
              cStart >= 1950 &&
              cEnd >= cStart &&
              Math.max(vStart, cStart) <= Math.min(vEnd, cEnd)
          );
          if (exactYear || overlappingRange || !bestSchool) {
            bestSchool = cs.name || vs.name;
            bestYear =
              formatSchoolYearRange(cs.startYear, cs.endYear) ||
              formatSchoolYearRange(vs.startYear, vs.endYear) ||
              cs.year ||
              vs.year ||
              pYear;
            if (exactYear || overlappingRange) isSameYear = true;
          }
        }
      }
      const sameYearClassmate = isSameYear || person.suggestionReason === 'classmate';
      const badge = bestSchool
        ? `Same School • ${bestSchool}`
        : person.matchBadge || 'Same School';

      return {
        ...person,
        sharedSchoolDisplay: bestSchool || person.schoolName || 'Same School',
        sharedYearDisplay: bestYear,
        isSameYearClassmate: sameYearClassmate,
        attendedBadge: badge,
      };
    })
    .sort(
      (a, b) =>
        Number(b.isSameYearClassmate) - Number(a.isSameYearClassmate) ||
        (b.suggestionScore || 0) - (a.suggestionScore || 0) ||
        a.name.localeCompare(b.name)
    );

  const handleDismissSuggestedPerson = (person: DiscoveryUser) => {
    const next = addDismissedSuggestion(currentUser.id, person.id);
    setDismissedSuggestionIds(next);
    onDismissSuggestedFriend?.(person.id);
    onToast(`Removed ${person.name} from Old Friends suggestions.`);
  };

  const handleRestoreDismissedSuggestions = () => {
    clearDismissedSuggestions(currentUser.id);
    setDismissedSuggestionIds([]);
    onResetDismissedSuggestions?.();
    onToast('Restored hidden friend suggestions.');
  };

  const matchesUniversalNameFilter = (user: DiscoveryUser, queryText: string): boolean => {
    const words = normalizeSearchToken(queryText).split(/\s+/).filter(Boolean);
    if (words.length === 0) return true;
    const personName = normalizeSearchToken(
      `${user.firstName || ''} ${user.surname || ''} ${user.lastName || ''} ${user.fullName || ''} ${user.fullNameLowercase || ''} ${user.displayName || ''} ${user.name || ''} ${user.username || ''} ${user.schoolName || ''}`
    );
    return words.every((word) => personName.includes(word));
  };

  const registeredMembers: DiscoveryUser[] = (() => {
    const candidates: DiscoveryUser[] = [];

    for (const u of directoryUsers) {
      const fullName = (u.fullName || u.name || '').trim();
      const parts = fullName.split(/\s+/).filter(Boolean);
      const firstName = (u.firstName || parts[0] || '').trim();
      const surname = (u.surname || (parts.length > 1 ? parts.slice(1).join(' ') : '')).trim();
      candidates.push({
        id: u.id,
        uid: u.id,
        name: fullName || u.name,
        fullName: fullName || u.name,
        displayName: fullName || u.name,
        firstName: firstName || undefined,
        surname: surname || undefined,
        lastName: surname || undefined,
        searchName: (u.searchName || fullName || u.name).toLowerCase(),
        searchFirstName: (u.searchFirstName || firstName).toLowerCase() || undefined,
        searchSurname: (u.searchSurname || surname).toLowerCase() || undefined,
        username: u.username || u.name.toLowerCase().replace(/\s+/g, ''),
        phone: u.phone,
        email: u.email,
        accountKind: u.accountKind || 'public',
        role: u.role,
        schoolName: u.schoolName,
        educationLevel: u.educationLevel,
        graduationYear: u.graduationYear,
        educationHistory: u.educationHistory,
        schoolsAttended: u.schoolsAttended,
        avatarKey: u.avatarKey,
        isUnder18: u.isUnder18,
        isVerifiedAdult: u.isVerifiedAdult,
        isOnline: u.isOnline,
        lastSeen: u.lastSeen || (u.isOnline ? 'Online' : 'Last seen recently'),
      });
    }
    for (const d of directCloudUsers) {
      const targetId = d.uid || d.id;
      if (!targetId) continue;
      candidates.push({
        ...d,
        id: targetId,
        uid: targetId,
        isCloudUser: true,
        name: d.fullName || d.displayName || d.name || '',
        fullName: d.fullName || d.displayName || d.name,
        displayName: d.displayName || d.fullName || d.name,
        avatarKey: d.photoUrl || d.avatarKey || 'avatar-parent',
      });
    }
    for (const c of cloudSameSchoolProfiles) {
      candidates.push({ ...c, isCloudUser: true });
    }

    return deduplicateCanonicalPeople(candidates, {
      excludeSelf: {
        uid: myFbUidForSelf,
        id: currentUser.id,
        email: myNormalizedEmail,
        phone: currentUser.phone,
        displayNames: Array.from(myNormalizedDisplayNames),
      },
      excludeIds: currentUser.blockedUserIds,
      excludePlaceholders: true,
      matchByNameFallback: true,
    });
  })();

  // Unified permanently saved cloud friends list (deduplicated by canonical uid/email/SA phone, excluding self, blocked & removed users)
  const myFriendsList: UserProfile[] = (() => {
    const isRealName = (val?: string) =>
      Boolean(val && val.trim() && !isPlaceholderFriendName(val) && !val.includes('@'));
    const savedById = new Map<string, SavedFriendRecord>();
    savedFriends.forEach((sf) => {
      const fid = (sf.friendId || sf.id || '').trim();
      if (fid && !isSelfUser(undefined, fid)) {
        savedById.set(fid, sf);
      }
    });
    const allIds = new Set<string>([
      ...(currentUser.friends || []),
      ...(currentUser.acceptedContactIds || []),
    ]);
    savedFriends.forEach((sf) => {
      const fid = (sf.friendId || sf.id || '').trim();
      if (fid) allIds.add(fid);
    });
    const myIds = new Set<string>(
      [currentUser.id, liveFirebaseUid].filter((v): v is string => Boolean(v && v.trim()))
    );
    contactRequests.forEach((r) => {
      if (r.status !== 'accepted') return;
      if (myIds.has(r.fromUserId) && r.toUserId) allIds.add(r.toUserId);
      if (myIds.has(r.toUserId) && r.fromUserId) allIds.add(r.fromUserId);
    });

    const candidates: UserProfile[] = [];
    allIds.forEach((friendId) => {
      if (!friendId || currentUser.blockedUserIds.includes(friendId) || removedFriendIdSet.has(friendId)) {
        return;
      }
      const saved = savedById.get(friendId);
      const dirProfile = getUser(friendId);
      if (dirProfile) {
        const resolvedName = isRealName(dirProfile.fullName)
          ? dirProfile.fullName!
          : isRealName(dirProfile.name)
          ? dirProfile.name
          : isRealName(saved?.name)
          ? saved!.name
          : dirProfile.fullName || dirProfile.name || saved?.name || '';
        if (isPlaceholderFriendName(resolvedName)) return;
        candidates.push({
          ...dirProfile,
          name: resolvedName,
          fullName: resolvedName,
          username: dirProfile.username || saved?.handle || '',
          schoolName: dirProfile.schoolName || saved?.school || '',
          avatarKey:
            dirProfile.avatarKey && dirProfile.avatarKey !== 'avatar-parent'
              ? dirProfile.avatarKey
              : saved?.avatar || dirProfile.avatarKey || 'avatar-parent',
        });
      } else if (saved && !isPlaceholderFriendName(saved.name)) {
        candidates.push({
          id: friendId,
          name: saved.name,
          fullName: saved.name,
          username: saved.handle || '',
          role: 'Public / Parent / Elder',
          phone: '',
          schoolName: saved.school || '',
          avatarKey: saved.avatar || 'avatar-parent',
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
    });

    return deduplicateCanonicalPeople(candidates, {
      excludeSelf: {
        uid: myFbUidForSelf,
        id: currentUser.id,
        email: myNormalizedEmail,
        phone: currentUser.phone,
        displayNames: Array.from(myNormalizedDisplayNames),
      },
      excludeIds: [...currentUser.blockedUserIds, ...removedFriendIds],
      excludePlaceholders: true,
    }).sort((a, b) => {
      const aOnline = isUserVisiblyOnline(a) ? 1 : 0;
      const bOnline = isUserVisiblyOnline(b) ? 1 : 0;
      if (bOnline !== aOnline) return bOnline - aOnline;
      return (a.fullName || a.name || '').localeCompare(b.fullName || b.name || '');
    });
  })();

  const openFriendDirectChat = (friend: UserProfile, explicitChatId?: string) => {
    const resolvedFriend = resolvePeerProfile(friend.id) || friend;
    if (isSelfUser(resolvedFriend.id, resolvedFriend.id, resolvedFriend.phone, resolvedFriend.email)) {
      return;
    }
    const displayName = resolvedFriend.fullName || resolvedFriend.name || 'SchoolStage Friend';
    const myCloudUid = auth.currentUser?.uid || currentUser.id;
    const existingThread = privateChats.find(
      (c) =>
        (explicitChatId && c.id === explicitChatId) ||
        (c.participantIds.includes(currentUser.id) && c.participantIds.includes(resolvedFriend.id))
    );
    const targetChatId =
      explicitChatId ||
      existingThread?.id ||
      buildSharedChatId(myCloudUid, resolvedFriend.id) ||
      `chat-${resolvedFriend.id}`;

    onClearMissedCallsForPeer?.(resolvedFriend.id);
    setSubTab('private');
    setActiveGroupId(null);
    setPendingActiveChatFallback({
      chatId: targetChatId,
      peer: {
        ...resolvedFriend,
        name: displayName,
        fullName: displayName,
      },
    });
    setActiveChatId(targetChatId);
    onOpenChatThread?.(targetChatId);

    const needsRepair =
      resolvedFriend.id.startsWith('user-') ||
      resolvedFriend.id.startsWith('usr-') ||
      targetChatId.includes('user-') ||
      targetChatId.includes('usr-') ||
      !isRealFirebaseUid(resolvedFriend.id);

    if (needsRepair && myCloudUid) {
      void (async () => {
        try {
          const resolved = await resolveActiveFriendAccount({
            uid: resolvedFriend.id,
            email: resolvedFriend.email,
            phone: resolvedFriend.phone,
            displayName,
          });
          if (resolved.matched && resolved.uid && isRealFirebaseUid(resolved.uid) && resolved.uid !== myCloudUid) {
            const repairedChatId = await repairCloudChatLink({
              oldPeerId: resolvedFriend.id,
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
            const finalChatId = repairedChatId || buildSharedChatId(myCloudUid, resolved.uid);
            const repairedName =
              resolved.profile?.fullName || resolved.profile?.displayName || resolved.profile?.name || displayName;
            if (finalChatId) {
              setPendingActiveChatFallback({
                chatId: finalChatId,
                peer: {
                  ...resolvedFriend,
                  id: resolved.uid,
                  name: repairedName,
                  fullName: repairedName,
                  phone: resolved.profile?.phone || resolvedFriend.phone,
                  schoolName: resolved.profile?.schoolName || resolvedFriend.schoolName,
                  avatarKey: resolved.profile?.photoUrl || resolved.profile?.avatarKey || resolvedFriend.avatarKey,
                },
              });
              setActiveChatId(finalChatId);
              onOpenChatThread?.(finalChatId);
            }
          }
        } catch {
          // Non-fatal fallback: onConnectDiscoveryUser below also attempts resolution
        }
      })();
    }

    onConnectDiscoveryUser(
      {
        id: resolvedFriend.id,
        uid: resolvedFriend.id,
        name: displayName,
        fullName: displayName,
        displayName,
        username: resolvedFriend.username || '',
        phone: resolvedFriend.phone || '',
        avatarKey: resolvedFriend.avatarKey || 'avatar-parent',
        role: resolvedFriend.role,
        schoolName: resolvedFriend.schoolName || '',
        isOnline: resolvedFriend.isOnline,
        lastSeen: resolvedFriend.lastSeen || 'Friend on SchoolStage',
        isUnder18: resolvedFriend.isUnder18,
        isVerifiedAdult: resolvedFriend.isVerifiedAdult,
        accountKind: resolvedFriend.accountKind || 'public',
      },
      true
    );
  };

  // Strictly online friends (deduplicated by canonical uid/email/SA phone, excluding self, blocked & removed users)
  const onlineFriendsList: DiscoveryUser[] = (() => {
    if (currentUser.hideOnlineStatus) return [];
    const candidates: DiscoveryUser[] = [];

    for (const chat of visibleChats) {
      const otherId = chat.participantIds.find((id) => id !== currentUser.id);
      if (!otherId) continue;
      const p = getUser(otherId);
      if (p && isUserVisiblyOnline(p)) {
        candidates.push({
          id: p.id,
          uid: p.id,
          name: p.fullName || p.name,
          fullName: p.fullName || p.name,
          displayName: p.fullName || p.name,
          email: p.email,
          phone: p.phone,
          avatarKey: p.avatarKey,
          role: p.role,
          schoolName: p.schoolName,
          isOnline: p.isOnline,
          lastSeen: p.lastSeen || 'Online',
          isUnder18: p.isUnder18,
          isVerifiedAdult: p.isVerifiedAdult,
          accountKind: p.accountKind || 'public',
          username: p.username || '',
        });
      }
    }
    for (const member of registeredMembers) {
      if (!member.isOnline) continue;
      const profile = getUser(member.id) || (member.uid ? getUser(member.uid) : undefined);
      if (profile?.hideOnlineStatus) continue;
      if (
        isExistingFriendOrChatted(member.id) ||
        friendsOnSchoolStage.some((m) => m.user.id === member.id)
      ) {
        candidates.push(member);
      }
    }

    return deduplicateCanonicalPeople(candidates, {
      excludeSelf: {
        uid: myFbUidForSelf,
        id: currentUser.id,
        email: myNormalizedEmail,
        phone: currentUser.phone,
        displayNames: Array.from(myNormalizedDisplayNames),
      },
      excludeIds: [...currentUser.blockedUserIds, ...removedFriendIds],
      excludePlaceholders: true,
    });
  })();

  useEffect(() => {
    if (activeChat || activeGroup) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeChat?.id, activeChat?.messages.length, activeGroup?.id, activeGroup?.messages.length]);

  useEffect(() => {
    if (!activeChat || !activeChatPartnerId) {
      setIsActivePeerBlockingMe(false);
      return;
    }
    return subscribeCloudUserBlockState(activeChatPartnerId, setIsActivePeerBlockingMe);
  }, [activeChat?.id, activeChatPartnerId]);

  const isActivePeerBlockedByMe = Boolean(
    activeChatPartner && currentUser.blockedUserIds.includes(activeChatPartner.id)
  );
  const isChatBlocked = Boolean(activeChat && (isActivePeerBlockedByMe || isActivePeerBlockingMe));

  // Check POPIA permissions for the currently open conversation
  const popiaDirectRestricted = activeChat ? isPopiaBlockedDirect(activeChatPartner) : false;
  const composerDisabled = popiaDirectRestricted || isChatBlocked;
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
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isAppleSafari =
      /iPad|iPhone|iPod/i.test(ua) ||
      (/Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Android|Edg/i.test(ua));
    const candidates = isAppleSafari
      ? [
          'audio/mp4',
          'audio/aac',
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/ogg;codecs=opus',
          'audio/ogg',
        ]
      : [
          'audio/webm;codecs=opus',
          'audio/ogg;codecs=opus',
          'audio/webm',
          'audio/ogg',
          'audio/mp4',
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

  const resetMicGestureState = () => {
    setIsRecordingLocked(false);
    setLockDragOffsetY(0);
    micLockedRef.current = false;
    micHoldingRef.current = false;
    micPointerStartYRef.current = null;
    micPointerIdRef.current = null;
    micMaxDragYRef.current = 0;
    micReleasedBeforeStartRef.current = false;
  };

  const handleStartRecording = async (options?: { fromPointerHold?: boolean }) => {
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
    autoSendVoiceOnUploadRef.current = false;
    micLockedRef.current = false;
    setIsRecordingLocked(false);
    setLockDragOffsetY(0);
    recordSecondsRef.current = 0;
    setRecordSeconds(0);

    const capturedPrivateChatId = activeChat?.id || null;
    const capturedGroupId = activeGroup?.id || null;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (options?.fromPointerHold && micReleasedBeforeStartRef.current && !micLockedRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        resetMicGestureState();
        return;
      }
      const preferredMime = detectSupportedVoiceMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      const targetThreadId = capturedPrivateChatId || capturedGroupId || currentUser.id;
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const shouldAutoSend = autoSendVoiceOnUploadRef.current;
        autoSendVoiceOnUploadRef.current = false;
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
          const voicePayload: VoiceNotePayload = {
            durationSec: dur,
            waveform,
            label: `${t.audioMessage} (${formatAudioTime(dur)})`,
            audioUrl: permanentUrl,
          };
          if (shouldAutoSend && (capturedPrivateChatId || capturedGroupId)) {
            const msg: Omit<ChatMessage, 'id' | 'timestamp'> = {
              senderId: currentUser.id,
              senderName: currentUser.name,
              senderAvatarKey: currentUser.avatarKey,
              kind: 'voice',
              voiceNote: voicePayload,
            };
            if (capturedPrivateChatId) {
              onSendPrivateMessage(capturedPrivateChatId, msg);
            } else if (capturedGroupId) {
              onSendGroupMessage(capturedGroupId, msg);
            }
            setDraftVoice(null);
          } else {
            setDraftVoice(voicePayload);
          }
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
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(20);
        } catch {
          // ignore unsupported vibrate
        }
      }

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
      resetMicGestureState();
      onToast('Microphone permission is required to record voice notes.');
    }
  };

  const handleStopRecording = (opts?: { autoSend?: boolean }) => {
    if (opts?.autoSend) {
      autoSendVoiceOnUploadRef.current = true;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    resetMicGestureState();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(20);
      } catch {
        // ignore unsupported vibrate
      }
    }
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

  const handleSendLockedRecording = () => {
    handleStopRecording({ autoSend: true });
  };

  const handleCancelRecording = () => {
    recordingCancelledRef.current = true;
    autoSendVoiceOnUploadRef.current = false;
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    resetMicGestureState();
    setUploadingVoice(false);
    setDraftVoice(null);
    if (activeChatId) emitTypingTransition(activeChatId, null);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      chunksRef.current = [];
      mediaRecorderRef.current.stop();
    }
  };

  const handleMicPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (popiaDirectRestricted || uploadingVoice) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore unsupported capture
    }
    micPointerIdRef.current = e.pointerId;
    micPointerStartYRef.current = e.clientY;
    micPressStartMsRef.current = Date.now();
    micMaxDragYRef.current = 0;
    micHoldingRef.current = true;
    micReleasedBeforeStartRef.current = false;

    if (!isRecording) {
      void handleStartRecording({ fromPointerHold: true });
    } else if (isRecordingLocked) {
      handleSendLockedRecording();
    }
  };

  const handleMicPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!micHoldingRef.current || micPointerIdRef.current !== e.pointerId) return;
    if (micPointerStartYRef.current === null || micLockedRef.current) return;
    const rawDeltaY = micPointerStartYRef.current - e.clientY;
    const clamped = Math.max(0, Math.min(72, rawDeltaY));
    if (clamped > micMaxDragYRef.current) {
      micMaxDragYRef.current = clamped;
    }
    setLockDragOffsetY(clamped);

    if (rawDeltaY >= 56 && !micLockedRef.current) {
      micLockedRef.current = true;
      setIsRecordingLocked(true);
      setLockDragOffsetY(0);
      try {
        navigator.vibrate?.([35]);
      } catch {
        // ignore unsupported vibrate
      }
    }
  };

  const handleMicPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (micPointerIdRef.current !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const elapsedMs = Date.now() - micPressStartMsRef.current;
    const maxDrag = micMaxDragYRef.current;
    const wasLocked = micLockedRef.current;
    micHoldingRef.current = false;
    micPointerIdRef.current = null;
    micPointerStartYRef.current = null;
    setLockDragOffsetY(0);

    if (wasLocked) {
      // Keep recording hands-free until user taps Send or Delete
      return;
    }
    if (elapsedMs < 300 && maxDrag < 12) {
      // Quick tap locks recording hands-free so both tap & slide-to-lock feel effortless
      micLockedRef.current = true;
      setIsRecordingLocked(true);
      return;
    }
    if (isRecording) {
      handleStopRecording({ autoSend: recordSecondsRef.current >= 1 });
    } else {
      micReleasedBeforeStartRef.current = true;
    }
  };

  const handleMicPointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (micPointerIdRef.current !== e.pointerId) return;
    micHoldingRef.current = false;
    micPointerIdRef.current = null;
    micPointerStartYRef.current = null;
    setLockDragOffsetY(0);
    if (!micLockedRef.current && isRecording) {
      handleCancelRecording();
    }
  };

  const pauseAllOtherAudio = React.useCallback((activeId: string | null) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    Object.entries(voiceAudioRefs.current).forEach(([vid, el]) => {
      if (el && vid !== activeId && !el.paused) {
        el.pause();
      }
    });
  }, []);

  const handleRegisterVoiceAudio = React.useCallback(
    (id: string, audioEl: HTMLAudioElement | null) => {
      if (audioEl) {
        voiceAudioRefs.current[id] = audioEl;
      } else {
        delete voiceAudioRefs.current[id];
      }
    },
    []
  );

  const handleActivateVoicePlay = React.useCallback(
    (id: string) => {
      pauseAllOtherAudio(id);
      setAudioProgress(null);
      setPlayingId(id);
    },
    [pauseAllOtherAudio]
  );

  const handlePauseVoicePlay = React.useCallback((id: string) => {
    setPlayingId((prev) => (prev === id ? null : prev));
  }, []);

  const handleTogglePlayAudio = (id: string, audioUrl?: string, fallbackDurationSec = 0) => {
    if (playingId === id && audioRef.current) {
      audioRef.current.pause();
      setPlayingId(null);
      return;
    }

    pauseAllOtherAudio(null);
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
    audio.preload = 'metadata';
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
      onToast('Could not play audio on this device.');
    };

    // Trigger playback directly inside the user's tap gesture for loud mobile speaker playback
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setPlayingId(null);
        onToast('Tap Play again to enable audio playback.');
      });
    }
  };

  const handleSeekAudio = (id: string, nextTime: number) => {
    if (audioRef.current && playingId === id) {
      audioRef.current.currentTime = nextTime;
      setAudioProgress((prev) => (prev && prev.id === id ? { ...prev, currentTime: nextTime } : prev));
    }
  };

  const handlePickMediaFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    options?: { immediateSend?: boolean }
  ) => {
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
    const mediaKind: 'audio' | 'video' | 'image' = isAudio ? 'audio' : isVideo ? 'video' : 'image';

    setUploadingMedia(true);
    try {
      const cloudUrl = await uploadMediaToCloud(file, resolvedMime, file.name, targetThreadId);
      setDraftVoice(null);
      if (options?.immediateSend && (activeChat || activeGroup)) {
        const msg: Omit<ChatMessage, 'id' | 'timestamp'> = {
          senderId: currentUser.id,
          senderName: currentUser.name,
          senderAvatarKey: currentUser.avatarKey,
          kind: mediaKind,
          mediaUrl: cloudUrl,
          mediaCaption: draftText.trim() || undefined,
          fileName: file.name,
        };
        if (activeChat) onSendPrivateMessage(activeChat.id, msg);
        if (activeGroup) onSendGroupMessage(activeGroup.id, msg);
        setDraftMedia(null);
        setDraftText('');
        return;
      }
      setDraftMedia({
        kind: mediaKind,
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
    if (isChatBlocked) {
      onToast(
        isActivePeerBlockedByMe
          ? 'Unblock this member to send messages.'
          : 'You cannot send messages to this member right now.'
      );
      return;
    }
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

    const vibrateSend = () => {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(20);
        } catch {
          // ignore unsupported vibrate
        }
      }
    };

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
      vibrateSend();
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
      vibrateSend();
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
    vibrateSend();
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

  const effectiveSearchQuery = userSearchQuery.trim();

  const buildActiveFriendIdSet = (): Set<string> => {
    const ids = new Set<string>();
    const addId = (fid?: string) => {
      const clean = (fid || '').trim();
      if (!clean || removedFriendIdSet.has(clean) || currentUser.blockedUserIds.includes(clean)) {
        return;
      }
      ids.add(clean);
    };
    (currentUser.friends || []).forEach(addId);
    (currentUser.acceptedContactIds || []).forEach(addId);
    savedFriends.forEach((f) => addId(f.friendId || f.id));
    const myIds = new Set<string>(
      [currentUser.id, liveFirebaseUid].filter((v): v is string => Boolean(v && v.trim()))
    );
    contactRequests.forEach((r) => {
      if (r.status !== 'accepted') return;
      if (myIds.has(r.fromUserId) && r.toUserId) addId(r.toUserId);
      if (myIds.has(r.toUserId) && r.fromUserId) addId(r.fromUserId);
    });
    return ids;
  };

  const sortSearchResultsFriendsFirst = (
    list: DiscoveryUser[],
    queryText: string,
    friendIds: Set<string>
  ): DiscoveryUser[] => {
    const qNorm = normalizeSearchToken(queryText);
    const tokens = qNorm.split(/\s+/).filter(Boolean);
    const isFriendMatch = (u: DiscoveryUser): boolean =>
      friendIds.has(u.id) || Boolean(u.uid && friendIds.has(u.uid));
    const scoreResult = (u: DiscoveryUser): number => {
      const full = normalizeSearchToken(u.searchName || u.fullName || u.name || '');
      const first = normalizeSearchToken(u.searchFirstName || u.firstName || '');
      const sur = normalizeSearchToken(u.searchSurname || u.surname || '');
      if (full === qNorm) return 100;
      if (first === qNorm || sur === qNorm) return 90;
      if (full.startsWith(qNorm)) return 80;
      if (first.startsWith(qNorm) || sur.startsWith(qNorm)) return 75;
      if (tokens.length >= 2 && tokens.every((t) => first.includes(t) || sur.includes(t))) return 70;
      if (tokens.every((t) => full.includes(t))) return 60;
      return 20;
    };
    return [...list].sort((a, b) => {
      const fa = isFriendMatch(a);
      const fb = isFriendMatch(b);
      if (fa && !fb) return -1;
      if (!fa && fb) return 1;
      if (qNorm) {
        const scoreDiff = scoreResult(b) - scoreResult(a);
        if (scoreDiff !== 0) return scoreDiff;
      }
      return (a.fullName || a.name || '').localeCompare(b.fullName || b.name || '');
    });
  };

  useEffect(() => {
    const rawQuery = effectiveSearchQuery.trim();
    if (!authSessionToken && !auth.currentUser) {
      setSearchResults([]);
      setSearchError(null);
      setSearchingUsers(false);
      return;
    }

    if (!rawQuery) {
      setSearchResults([]);
      setSearchError(null);
      setSearchingUsers(false);
      return;
    }

    let cancelled = false;
    setSearchingUsers(true);
    setSearchError(null);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          mode: 'name',
          q: rawQuery,
        });
        const savedFriendIds = buildActiveFriendIdSet();
        let cloudSearchErr: string | null = null;

        const [apiUsers, cloudUsers] = await Promise.all([
          authSessionToken
            ? fetch(`/api/users/search?${params.toString()}`, {
                headers: { Authorization: `Bearer ${authSessionToken}` },
              })
                .then(async (res) => {
                  if (!res.ok) return [] as DiscoveryUser[];
                  const data = (await res.json()) as { users?: DiscoveryUser[] };
                  return Array.isArray(data.users) ? data.users : [];
                })
                .catch(() => [] as DiscoveryUser[])
            : Promise.resolve([] as DiscoveryUser[]),
          searchCloudMembers('name', rawQuery, { savedFriendIds }).catch((err: unknown) => {
            cloudSearchErr = formatFirestoreErrorMessage(err, 'search users');
            console.error(cloudSearchErr, err);
            return [] as DiscoveryUser[];
          }),
        ]);

        if (!cancelled) {
          setSearchError(cloudSearchErr);
          const candidates = [...cloudUsers, ...apiUsers].filter(
            (u) =>
              !isSelfUser(u.uid, u.id, u.phone, u.email) &&
              !currentUser.blockedUserIds.includes(u.id) &&
              matchesUniversalNameFilter(u, rawQuery)
          );
          const deduped = deduplicateSearchUsers(
            candidates,
            auth.currentUser?.uid || currentUser.id,
            {
              email: currentUser.email,
              phone: currentUser.phone,
            }
          );
          setSearchResults(sortSearchResultsFriendsFirst(deduped, rawQuery, savedFriendIds).slice(0, 30));
        }
      } catch (err) {
        if (!cancelled) {
          const msg = formatFirestoreErrorMessage(err, 'search users');
          console.error(msg, err);
          setSearchError(msg);
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingUsers(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    effectiveSearchQuery,
    authSessionToken,
    cloudConnected,
    currentUser.id,
    currentUser.blockedUserIds.length,
    directoryUsers.length,
    directCloudUsers.length,
    savedFriends.length,
    contactRequests.length,
  ]);

  // Remember recent Name & Surname searches so matching members appear in Friend Suggestions
  useEffect(() => {
    const trimmed = userSearchQuery.trim();
    if (trimmed.length < 2 || /^[+\d\s()-]+$/.test(trimmed)) return;
    const timer = window.setTimeout(() => {
      const updated = recordRecentFriendSearch(currentUser.id, trimmed);
      setRecentSearches(updated);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [userSearchQuery, currentUser.id]);

  // Live Facebook-Style Name & Surname friend search directly from the main Chats search bar
  useEffect(() => {
    if (sectionMode !== 'chats') return;
    const raw = chatListSearch.trim();
    if (!raw) {
      setChatsBarFriendMatches([]);
      setSearchError(null);
      setSearchingChatsBarFriends(false);
      return;
    }

    let cancelled = false;
    setSearchingChatsBarFriends(true);
    setSearchError(null);

    const savedFriendIds = buildActiveFriendIdSet();
    const localMatches = sortSearchResultsFriendsFirst(
      deduplicateSearchUsers(
        registeredMembers.filter(
          (u) => !isSelfUser(u.uid, u.id, u.phone, u.email) && matchesUniversalNameFilter(u, raw)
        ),
        auth.currentUser?.uid || currentUser.id,
        { email: currentUser.email, phone: currentUser.phone }
      ),
      raw,
      savedFriendIds
    ).slice(0, 30);
    setChatsBarFriendMatches(localMatches);

    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ mode: 'name', q: raw });
        let cloudSearchErr: string | null = null;
        const [apiUsers, cloudUsers] = await Promise.all([
          authSessionToken
            ? fetch(`/api/users/search?${params.toString()}`, {
                headers: { Authorization: `Bearer ${authSessionToken}` },
              })
                .then(async (res) => {
                  if (!res.ok) return [] as DiscoveryUser[];
                  const data = (await res.json()) as { users?: DiscoveryUser[] };
                  return Array.isArray(data.users) ? data.users : [];
                })
                .catch(() => [] as DiscoveryUser[])
            : Promise.resolve([] as DiscoveryUser[]),
          auth.currentUser
            ? searchCloudMembers('name', raw, { savedFriendIds }).catch((err: unknown) => {
                cloudSearchErr = formatFirestoreErrorMessage(err, 'search users');
                console.error(cloudSearchErr, err);
                return [] as DiscoveryUser[];
              })
            : Promise.resolve([] as DiscoveryUser[]),
        ]);

        if (!cancelled) {
          setSearchError(cloudSearchErr);
          const candidates = [...cloudUsers, ...apiUsers, ...localMatches].filter(
            (u) =>
              !isSelfUser(u.uid, u.id, u.phone, u.email) &&
              !currentUser.blockedUserIds.includes(u.id) &&
              matchesUniversalNameFilter(u, raw)
          );
          const deduped = deduplicateSearchUsers(
            candidates,
            auth.currentUser?.uid || currentUser.id,
            {
              email: currentUser.email,
              phone: currentUser.phone,
            }
          );
          setChatsBarFriendMatches(
            sortSearchResultsFriendsFirst(deduped, raw, savedFriendIds).slice(0, 30)
          );
          if (raw.length >= 2 && !/^[+\d\s()-]+$/.test(raw)) {
            const updated = recordRecentFriendSearch(currentUser.id, raw);
            setRecentSearches(updated);
          }
        }
      } catch (err) {
        if (!cancelled) {
          const msg = formatFirestoreErrorMessage(err, 'search users');
          console.error(msg, err);
          setSearchError(msg);
        }
      } finally {
        if (!cancelled) {
          setSearchingChatsBarFriends(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    chatListSearch,
    sectionMode,
    authSessionToken,
    cloudConnected,
    currentUser.id,
    currentUser.blockedUserIds.length,
    directoryUsers.length,
    directCloudUsers,
    liveFirebaseUid,
    savedFriends.length,
    contactRequests.length,
  ]);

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

  const triggerHaptic = (ms = 20) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(ms);
      } catch {
        // ignore unsupported vibrate
      }
    }
  };

  const handleAddFriendTap = async (person: DiscoveryUser) => {
    if (!person?.id || sendingFriendIds[person.id]) return;
    triggerHaptic(30);
    setSendingFriendIds((prev) => ({ ...prev, [person.id]: true }));
    try {
      await onConnectDiscoveryUser(person, false);
    } finally {
      setSendingFriendIds((prev) => {
        if (!prev[person.id]) return prev;
        const next = { ...prev };
        delete next[person.id];
        return next;
      });
    }
  };

  const handleRespondRequestTap = async (
    requestId: string,
    decision: 'accepted' | 'declined'
  ) => {
    if (!requestId || respondingRequestIds[requestId]) return;
    triggerHaptic(20);
    setRespondingRequestIds((prev) => ({ ...prev, [requestId]: decision }));
    try {
      await onRespondContactRequest(requestId, decision);
    } finally {
      setRespondingRequestIds((prev) => {
        if (!prev[requestId]) return prev;
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
    }
  };

  const handleAcceptRequestTap = async (requestId: string) => {
    await handleRespondRequestTap(requestId, 'accepted');
  };

  const getPeerIdentityKeys = (target: string | DiscoveryUser | UserProfile) => {
    const ids = new Set<string>();
    const emails = new Set<string>();
    const phones = new Set<string>();
    const addProfile = (p?: Partial<DiscoveryUser & UserProfile> | null) => {
      if (!p) return;
      if (p.id && p.id.trim()) ids.add(p.id.trim());
      if (p.uid && p.uid.trim()) ids.add(p.uid.trim());
      const em = canonicalEmailKey(p.email);
      if (em) emails.add(em);
      const ph = canonicalPhoneMatchKey(p.phone);
      if (ph) phones.add(ph);
    };
    if (typeof target === 'string') {
      const clean = target.trim();
      if (clean) ids.add(clean);
      const dir = getUser(clean);
      addProfile(dir);
    } else {
      addProfile(target);
      if (target.id) addProfile(getUser(target.id));
      if ('uid' in target && target.uid) addProfile(getUser(target.uid));
    }
    return { ids, emails, phones };
  };

  const friendIdentityIndex = (() => {
    const ids = new Set<string>();
    const emails = new Set<string>();
    const phones = new Set<string>();
    const addFriendId = (fid?: string) => {
      const clean = (fid || '').trim();
      if (!clean || removedFriendIdSet.has(clean) || currentUser.blockedUserIds.includes(clean)) {
        return;
      }
      ids.add(clean);
      const dir = getUser(clean);
      if (dir) {
        const em = canonicalEmailKey(dir.email);
        if (em) emails.add(em);
        const ph = canonicalPhoneMatchKey(dir.phone);
        if (ph) phones.add(ph);
      }
    };
    (currentUser.friends || []).forEach(addFriendId);
    (currentUser.acceptedContactIds || []).forEach(addFriendId);
    savedFriends.forEach((f) => addFriendId(f.friendId || f.id));
    const myIds = new Set<string>(
      [currentUser.id, liveFirebaseUid].filter((v): v is string => Boolean(v && v.trim()))
    );
    contactRequests.forEach((r) => {
      if (r.status !== 'accepted') return;
      if (myIds.has(r.fromUserId) && r.toUserId) addFriendId(r.toUserId);
      if (myIds.has(r.toUserId) && r.fromUserId) addFriendId(r.fromUserId);
    });
    return { ids, emails, phones };
  })();

  const isExistingFriend = (userOrId: string | DiscoveryUser | UserProfile) => {
    const keys = getPeerIdentityKeys(userOrId);
    for (const id of keys.ids) {
      if (friendIdentityIndex.ids.has(id)) return true;
    }
    for (const em of keys.emails) {
      if (friendIdentityIndex.emails.has(em)) return true;
    }
    for (const ph of keys.phones) {
      if (friendIdentityIndex.phones.has(ph)) return true;
    }
    return false;
  };

  const matchesPeerRequestUserId = (
    reqPeerId: string,
    keys: { ids: Set<string>; emails: Set<string>; phones: Set<string> }
  ) => {
    if (!reqPeerId) return false;
    if (keys.ids.has(reqPeerId)) return true;
    const peerDir = getUser(reqPeerId);
    if (!peerDir) return false;
    const em = canonicalEmailKey(peerDir.email);
    if (em && keys.emails.has(em)) return true;
    const ph = canonicalPhoneMatchKey(peerDir.phone);
    if (ph && keys.phones.has(ph)) return true;
    return false;
  };

  // Show "Request Sent" for any pending outgoing request backed by Firestore (or local pre-load state)
  const hasPendingOutgoingRequest = (userOrId: string | DiscoveryUser | UserProfile) => {
    if (!cloudFriendRequestsReady && contactRequests.length === 0) return false;
    const keys = getPeerIdentityKeys(userOrId);
    return contactRequests.some(
      (r) =>
        (r.fromUserId === currentUser.id || (liveFirebaseUid && r.fromUserId === liveFirebaseUid)) &&
        r.status === 'pending' &&
        (r.source === 'firestore' || !cloudFriendRequestsReady) &&
        matchesPeerRequestUserId(r.toUserId, keys)
    );
  };

  const getIncomingPendingRequest = (userOrId: string | DiscoveryUser | UserProfile) => {
    const keys = getPeerIdentityKeys(userOrId);
    return contactRequests.find(
      (r) =>
        (r.toUserId === currentUser.id || (liveFirebaseUid && r.toUserId === liveFirebaseUid)) &&
        r.status === 'pending' &&
        matchesPeerRequestUserId(r.fromUserId, keys)
    );
  };

  const getPersonSchoolsSummary = (person: DiscoveryUser): string[] => {
    const labels: string[] = [];
    const seen = new Set<string>();
    const primarySchool = (person.schoolName || '').trim();
    const primaryYear = (person.graduationYear || '').replace(/\D/g, '').slice(0, 4);
    const matchesPrimary = (school: string) =>
      Boolean(primarySchool && school.toLowerCase() === primarySchool.toLowerCase());

    if (Array.isArray(person.schoolsAttended)) {
      for (const sa of person.schoolsAttended) {
        const cleanSchool = (sa.schoolName || '').trim();
        if (!cleanSchool) continue;
        const yrText = formatSchoolYearRange(
          sa.startYear,
          sa.endYear || (matchesPrimary(cleanSchool) ? primaryYear : '')
        );
        const key = `${cleanSchool.toLowerCase()}|${yrText}`;
        if (!seen.has(key)) {
          seen.add(key);
          labels.push(yrText ? `${cleanSchool} (${yrText})` : cleanSchool);
        }
      }
    }
    if (Array.isArray(person.educationHistory)) {
      for (const entry of person.educationHistory) {
        const cleanSchool = (entry.institutionName || entry.schoolName || '').trim();
        if (!cleanSchool) continue;
        const yrText = formatSchoolYearRange(
          entry.startYear,
          entry.endYear || entry.year || (matchesPrimary(cleanSchool) ? primaryYear : '')
        );
        const key = `${cleanSchool.toLowerCase()}|${yrText}`;
        if (!seen.has(key)) {
          seen.add(key);
          labels.push(yrText ? `${cleanSchool} (${yrText})` : cleanSchool);
        }
      }
    }
    if (primarySchool) {
      const lowerPrimary = primarySchool.toLowerCase();
      const alreadyListed = Array.from(seen).some((k) => k.startsWith(`${lowerPrimary}|`));
      if (!alreadyListed) {
        labels.unshift(primaryYear ? `${primarySchool} (${primaryYear})` : primarySchool);
      }
    } else if (primaryYear && labels.length === 0) {
      labels.push(`Class of ${primaryYear}`);
    }
    return labels;
  };

  const getPersonSchoolAndYearLabel = (person: DiscoveryUser): string => {
    const lines = getPersonSchoolsSummary(person);
    if (lines.length > 0) return lines.join(' · ');
    const school = (person.schoolName || '').trim();
    const year = (person.graduationYear || '').replace(/\D/g, '').slice(0, 4);
    if (school && year) return `${school} (${year})`;
    if (school) return school;
    if (year) return `Class of ${year}`;
    return '';
  };

  const matchFormattedContacts = async (
    formatted: NormalizedDeviceContact[],
    appendMode = false
  ) => {
    const localPhoneMap = new Map<string, DiscoveryUser>();
    for (const member of registeredMembers) {
      if (member.phone) {
        const norm = normalizePhonePlus27(member.phone);
        if (norm) localPhoneMap.set(norm, member);
      }
    }

    const [apiData, cloudMatches] = await Promise.all([
      authSessionToken
        ? fetch('/api/users/match-contacts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authSessionToken}`,
            },
            body: JSON.stringify({ contacts: formatted }),
          })
            .then(async (res) => {
              if (!res.ok) {
                return {
                  friendsOnSchoolStage: [] as MatchedSchoolStageContact[],
                  inviteToSchoolStage: [] as InviteContactCandidate[],
                };
              }
              return (await res.json()) as {
                friendsOnSchoolStage?: MatchedSchoolStageContact[];
                inviteToSchoolStage?: InviteContactCandidate[];
              };
            })
            .catch(() => ({
              friendsOnSchoolStage: [] as MatchedSchoolStageContact[],
              inviteToSchoolStage: [] as InviteContactCandidate[],
            }))
        : Promise.resolve({
            friendsOnSchoolStage: [] as MatchedSchoolStageContact[],
            inviteToSchoolStage: [] as InviteContactCandidate[],
          }),
      auth.currentUser
        ? matchCloudContactsByPhone(formatted).catch(() => [] as MatchedSchoolStageContact[])
        : Promise.resolve([] as MatchedSchoolStageContact[]),
    ]);

    const localMatched: MatchedSchoolStageContact[] = [];
    const localInvites: InviteContactCandidate[] = [];
    const localMatchedPhones = new Set<string>();

    formatted.forEach((contact, index) => {
      const normalizedTels = (contact.tel || [])
        .map((t) => normalizePhonePlus27(t) || t.trim())
        .filter(Boolean);
      const matchedTel = normalizedTels.find((t) => localPhoneMap.has(t));
      if (matchedTel) {
        const user = localPhoneMap.get(matchedTel)!;
        localMatchedPhones.add(matchedTel);
        localMatched.push({
          contactName: contact.name || user.name,
          matchedBy: 'phone',
          user,
        });
      } else if (normalizedTels[0] || contact.name) {
        localInvites.push({
          id: `inv-local-${index}-${(normalizedTels[0] || contact.name).replace(/\W/g, '').slice(0, 12)}`,
          name: contact.name || normalizedTels[0] || 'Phone Contact',
          phone: normalizedTels[0],
          email: contact.email?.[0],
        });
      }
    });

    const matchedById = new Map<string, MatchedSchoolStageContact>();
    for (const m of [...cloudMatches, ...(apiData.friendsOnSchoolStage || []), ...localMatched]) {
      if (
        isSelfUser(m.user.uid, m.user.id, m.user.phone, m.user.email) ||
        currentUser.blockedUserIds.includes(m.user.id)
      ) {
        continue;
      }
      if (!matchedById.has(m.user.id)) {
        matchedById.set(m.user.id, m);
      }
    }
    const nextMatched = Array.from(matchedById.values());
    const matchedPhones = new Set<string>(localMatchedPhones);
    if (myNormalizedPhone) matchedPhones.add(myNormalizedPhone);
    nextMatched.forEach((m) => {
      const p = m.user.phone ? normalizePhonePlus27(m.user.phone) : '';
      if (p) matchedPhones.add(p);
    });

    const rawInvites =
      apiData.inviteToSchoolStage && apiData.inviteToSchoolStage.length > 0
        ? apiData.inviteToSchoolStage
        : localInvites;
    const seenInviteKeys = new Set<string>();
    const nextInvite = rawInvites.filter((cand) => {
      const p = cand.phone ? normalizePhonePlus27(cand.phone) : '';
      if (p && matchedPhones.has(p)) return false;
      const key = `${p || cand.phone || ''}|${cand.name.toLowerCase()}`;
      if (seenInviteKeys.has(key)) return false;
      seenInviteKeys.add(key);
      return true;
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

  const handleSyncPickContacts = async (stayInCurrentView: boolean | React.MouseEvent = true) => {
    const shouldStay = stayInCurrentView !== false;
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
          setShowManualContactFallback(false);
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
        setShowManualContactFallback(true);
        setSyncingContacts(false);
        return;
      } finally {
        setSyncingContacts(false);
      }
    }

    const nav = navigator as NavigatorWithContacts;
    if (!nav.contacts?.select) {
      setShowManualContactFallback(true);
      setContactSyncError(
        'Phonebook Contact Picker works on Android & Chrome Mobile. On this browser, you can import a phone contacts file (.vcf) or check any friend’s +27 / 0XX phone number below.'
      );
      contactsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    setSyncingContacts(true);
    try {
      const picked = await nav.contacts.select(['name', 'tel'], { multiple: true });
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
      setShowManualContactFallback(false);
      onToast(
        `Synced ${formatted.length} contact${formatted.length === 1 ? '' : 's'}: ${nextMatched.length} already on SchoolStage.`
      );
      contactsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? null
          : 'Contact selection was cancelled or is unavailable on this browser. You can check any +27 number or import a .vcf file below.';
      if (message) {
        setContactSyncError(message);
        setShowManualContactFallback(true);
      }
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
    if (msg.pendingOffline) {
      return (
        <Clock
          className="w-3.5 h-3.5 text-amber-300 shrink-0"
          aria-label="Queued offline"
        />
      );
    }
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
          className="w-3.5 h-3.5 text-[#9ca3af] shrink-0"
          aria-label="Delivered"
        />
      );
    }
    return (
      <Check
        className="w-3.5 h-3.5 text-[#9ca3af] shrink-0"
        aria-label={msg.status === 'sending' ? 'Sending' : 'Sent'}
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
    const isGroupAdminViewer = Boolean(
      activeGroup && currentUser.id === activeGroup.adminUserId
    );
    const selectedMessages = messages.filter(
      (m) => selectedMessageIds.includes(m.id) && !m.deletedForEveryone
    );
    const isSelectionMode = selectedMessages.length > 0;

    const toggleSelectMessage = (msgId: string) => {
      setSelectedMessageIds((prev) =>
        prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId]
      );
    };

    const openForwardModal = (msgsToForward: ChatMessage[]) => {
      const valid = msgsToForward.filter((m) => !m.deletedForEveryone);
      if (!valid.length) return;
      setForwardingMessages(valid);
      setForwardSearchQuery('');
      setSelectedForwardKeys([]);
      setForwardModalOpen(true);
    };

    const formatMessagesForCopy = (msgsToCopy: ChatMessage[]): string =>
      msgsToCopy
        .filter((m) => !m.deletedForEveryone)
        .map((m) => {
          if (m.kind === 'text') return m.text || '';
          if (m.kind === 'location' && m.location) {
            return `${m.location.placeName} — ${m.location.address} (${m.location.lat}, ${m.location.lng})`;
          }
          if (m.kind === 'voice' && m.voiceNote) {
            return `${t.audioMessage} (${formatAudioTime(m.voiceNote.durationSec)})`;
          }
          if (m.kind === 'audio') {
            return [m.fileName || 'Shared Music Track', m.mediaCaption].filter(Boolean).join(' — ');
          }
          return [m.mediaCaption || m.fileName || (m.kind === 'video' ? 'Video' : 'Photo'), m.mediaUrl]
            .filter(Boolean)
            .join('\n');
        })
        .filter(Boolean)
        .join('\n\n');

    const handleCopyMessages = async (msgsToCopy: ChatMessage[]) => {
      const textToCopy = formatMessagesForCopy(msgsToCopy);
      if (!textToCopy) {
        onToast('Nothing to copy from selected message.');
        return;
      }
      try {
        await navigator.clipboard.writeText(textToCopy);
        onToast(
          msgsToCopy.length > 1
            ? `Copied ${msgsToCopy.length} messages to clipboard.`
            : 'Message copied to clipboard.'
        );
      } catch {
        onToast('Could not access clipboard.');
      }
      setSelectedMessageIds([]);
    };

    return (
      <div className="max-w-4xl mx-auto flex flex-col h-[calc(100dvh-176px)] bg-[#F8FAFC]">
        {/* Conversation Header OR Multi-Select Top Action Bar */}
        {isSelectionMode ? (
          <div className="bg-[#0E1F3D] text-white border-b border-[#D4AF37]/50 px-3 py-2.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedMessageIds([])}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-white/10 text-white shrink-0"
                aria-label="Cancel message selection"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="font-sans font-bold text-sm text-white truncate">
                {selectedMessages.length} selected
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openForwardModal(selectedMessages)}
                className="min-h-[40px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Forward className="w-3.5 h-3.5 shrink-0" />
                <span>Forward</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyMessages(selectedMessages)}
                className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span>Copy</span>
              </button>
              {activeChat && (
                <button
                  type="button"
                  onClick={() => setBulkDeleteConfirmOpen(true)}
                  className="min-h-[40px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>
        ) : (
        <div className="bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between gap-2 shrink-0 relative">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                clearOwnActivityStatus(activeChat?.id);
                setSelectedMessageIds([]);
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
            ) : activeGroup?.photoUrl ? (
              <img
                src={activeGroup.photoUrl}
                alt={activeGroup.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-[#D4AF37]/60 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="font-sans font-bold text-sm text-[#0E1F3D] truncate">{headerTitle}</h2>
                {isGroupAdminViewer && (
                  <span className="px-1.5 py-0.5 rounded bg-[#D4AF37]/25 text-[#0E1F3D] text-[10px] font-bold shrink-0">
                    Admin
                  </span>
                )}
              </div>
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
                        {isChatBlocked
                          ? isActivePeerBlockedByMe
                            ? 'Blocked member'
                            : 'Unavailable'
                          : currentUser.hideOnlineStatus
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
                  Admin: {activeGroup.adminName} · {activeGroup.memberIds.length} members
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={composerDisabled}
              onClick={() => {
                triggerHaptic(20);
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
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-[#0E1F3D] hover:text-[#D4AF37] text-[#0E1F3D] disabled:opacity-40 transition-transform duration-100 active:scale-95"
              aria-label={t.voiceCall}
              title={
                isChatBlocked
                  ? 'Calls are disabled while blocked'
                  : popiaDirectRestricted
                  ? 'Blocked by POPIA Child Protection'
                  : t.voiceCall
              }
            >
              <Phone className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={composerDisabled}
              onClick={() => {
                triggerHaptic(20);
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
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0E1F3D] text-[#D4AF37] hover:bg-[#19335E] disabled:opacity-40 transition-transform duration-100 active:scale-95"
              aria-label={t.videoCall}
              title={
                isChatBlocked
                  ? 'Calls are disabled while blocked'
                  : popiaDirectRestricted
                  ? 'Blocked by POPIA Child Protection'
                  : t.videoCall
              }
            >
              <Video className="w-4 h-4" />
            </button>

            {activeGroup && (
              <button
                type="button"
                onClick={() => {
                  setGroupAddMemberQuery('');
                  setGroupMembersOpen(true);
                }}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                title={isGroupAdminViewer ? 'Manage Group Members (Admin)' : 'View Group Members'}
              >
                <Users className="w-3.5 h-3.5 text-[#0E1F3D]" />
                <span>
                  {activeGroup.memberIds.length}
                  {isGroupAdminViewer ? ' · Manage' : ''}
                </span>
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
                    {onRemoveFriend && isExistingFriend(activeChatPartner.id) && (
                      <button
                        type="button"
                        onClick={() => {
                          setChatMenuOpen(false);
                          setRemoveFriendConfirmTarget({
                            id: activeChatPartner.id,
                            name: activeChatPartner.fullName || activeChatPartner.name,
                          });
                        }}
                        className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-amber-800 hover:bg-amber-50 flex items-center gap-2.5"
                      >
                        <UserMinus className="w-4 h-4 text-amber-700" />
                        <span>Remove Friend</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setChatMenuOpen(false);
                        if (isActivePeerBlockedByMe) {
                          void onUnblockUser(activeChatPartner.id);
                        } else {
                          void onBlockUser(activeChatPartner.id);
                        }
                      }}
                      className={`w-full min-h-[44px] px-3.5 text-left text-xs font-bold flex items-center gap-2.5 ${
                        isActivePeerBlockedByMe
                          ? 'text-emerald-700 hover:bg-emerald-50'
                          : 'text-rose-700 hover:bg-rose-50'
                      }`}
                    >
                      <Ban className="w-4 h-4" />
                      <span>{isActivePeerBlockedByMe ? 'Unblock Member' : 'Block Member'}</span>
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
        )}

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
                    triggerHaptic(20);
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
                  className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-transform duration-100 active:scale-95"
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
            const isSelected = !isTombstoned && selectedMessageIds.includes(msg.id);

            const startLongPress = () => {
              if (isTombstoned) return;
              longPressTriggeredRef.current = false;
              if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
              longPressTimerRef.current = window.setTimeout(() => {
                longPressTriggeredRef.current = true;
                setSelectedMessageIds((prev) =>
                  prev.includes(msg.id) ? prev : [...prev, msg.id]
                );
              }, 450);
            };

            const cancelLongPress = () => {
              if (longPressTimerRef.current) {
                window.clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
            };

            return (
              <div
                key={msg.id}
                onClick={() => {
                  if (longPressTriggeredRef.current) {
                    longPressTriggeredRef.current = false;
                    return;
                  }
                  if (isSelectionMode && !isTombstoned) {
                    toggleSelectMessage(msg.id);
                  }
                }}
                className={`group flex items-end gap-2 rounded-2xl px-1 py-0.5 transition-colors ${
                  isMine ? 'justify-end' : 'justify-start'
                } ${
                  isSelected
                    ? 'bg-[#D4AF37]/15'
                    : isSelectionMode && !isTombstoned
                    ? 'cursor-pointer hover:bg-slate-200/50'
                    : ''
                }`}
              >
                {isSelectionMode && !isTombstoned && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectMessage(msg.id);
                    }}
                    aria-label={isSelected ? 'Deselect message' : 'Select message'}
                    className={`min-h-[32px] min-w-[32px] self-center rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-[#0E1F3D] border-[#0E1F3D] text-[#D4AF37]'
                        : 'bg-white border-slate-300 text-transparent'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                  </button>
                )}

                {!isMine && (
                  <UserAvatar avatarKey={msg.senderAvatarKey} name={msg.senderName} size="xs" />
                )}

                {!isSelectionMode && isMine && (!isTombstoned || activeChat) && (
                  <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                    {!isTombstoned && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openForwardModal([msg]);
                        }}
                        aria-label="Forward message"
                        title="Forward message"
                        className="min-h-[34px] min-w-[34px] rounded-xl text-slate-400 hover:text-[#0E1F3D] hover:bg-slate-200/70 flex items-center justify-center shrink-0"
                      >
                        <Forward className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMessageMenuTarget(msg);
                      }}
                      aria-label="Message actions"
                      title="Message options"
                      className="min-h-[34px] min-w-[34px] rounded-xl text-slate-400 hover:text-[#0E1F3D] hover:bg-slate-200/70 flex items-center justify-center shrink-0"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div
                  onTouchStart={startLongPress}
                  onTouchEnd={cancelLongPress}
                  onTouchMove={cancelLongPress}
                  onMouseDown={startLongPress}
                  onMouseUp={cancelLongPress}
                  onMouseLeave={cancelLongPress}
                  className={`max-w-[78%] sm:max-w-[68%] rounded-2xl p-3 shadow-sm select-none sm:select-text ${
                    isMine
                      ? 'bg-[#0E1F3D] text-white rounded-br-sm'
                      : 'bg-white text-[#0E1F3D] border border-slate-200 rounded-bl-sm'
                  } ${isSelected ? 'ring-2 ring-[#D4AF37]' : ''}`}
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

                  {!isTombstoned && msg.isForwarded && (
                    <div
                      className={`flex items-center gap-1 text-[10px] italic font-medium mb-1 ${
                        isMine ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      <Forward className="w-3 h-3 shrink-0" />
                      <span>Forwarded</span>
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
                      {/* Clickable Google Maps Pin Card */}
                      <a
                        href={`https://www.google.com/maps?q=${msg.location.lat},${msg.location.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-24 bg-[#0E1F3D] relative flex items-center justify-center overflow-hidden group"
                        aria-label={`Open ${msg.location.placeName} in Google Maps`}
                      >
                        <svg viewBox="0 0 240 96" className="w-full h-full opacity-35" aria-hidden="true">
                          <path d="M0 30 L240 60 M60 0 L90 96 M160 0 L130 96 M0 72 L240 20" stroke="#D4AF37" strokeWidth="2" fill="none" />
                          <circle cx="120" cy="48" r="26" stroke="#FFFFFF" strokeDasharray="3 3" fill="none" />
                        </svg>
                        <div className="absolute flex flex-col items-center">
                          <MapPin className="w-7 h-7 text-[#D4AF37] fill-[#D4AF37]/30 group-hover:scale-110 transition-transform" />
                          <span className="text-[10px] font-mono-tabular text-white bg-black/55 px-1.5 rounded">
                            {msg.location.lat}, {msg.location.lng}
                          </span>
                        </div>
                      </a>
                      <div className="p-2.5 space-y-1.5">
                        <p className="font-bold text-xs text-[#0E1F3D]">{msg.location.placeName}</p>
                        <p className="text-[11px] text-slate-600">{msg.location.address}</p>
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                          <a
                            href={`https://www.google.com/maps?q=${msg.location.lat},${msg.location.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#0E1F3D] text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>Open in Google Maps</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => setDirectionsLocation(msg.location!)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#0E1F3D] text-white text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Navigation className="w-3 h-3 text-[#D4AF37]" />
                            <span>Directions</span>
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

                  {msg.kind === 'voice' && msg.voiceNote && (
                    <VoiceNoteInlinePlayer
                      id={msg.id}
                      voiceNote={msg.voiceNote}
                      isMine={isMine}
                      isPlaying={playingId === msg.id}
                      audioLabel={t.audioMessage}
                      formatAudioTime={formatAudioTime}
                      onActivatePlay={handleActivateVoicePlay}
                      onPausePlay={handlePauseVoicePlay}
                      onRegisterAudio={handleRegisterVoiceAudio}
                      onToast={onToast}
                    />
                  )}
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

                {!isSelectionMode && !isMine && (!isTombstoned || activeChat) && (
                  <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                    {!isTombstoned && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openForwardModal([msg]);
                        }}
                        aria-label="Forward message"
                        title="Forward message"
                        className="min-h-[34px] min-w-[34px] rounded-xl text-slate-400 hover:text-[#0E1F3D] hover:bg-slate-200/70 flex items-center justify-center shrink-0"
                      >
                        <Forward className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMessageMenuTarget(msg);
                      }}
                      aria-label="Message actions"
                      title="Message options"
                      className="min-h-[34px] min-w-[34px] rounded-xl text-slate-400 hover:text-[#0E1F3D] hover:bg-slate-200/70 flex items-center justify-center shrink-0"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  </div>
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
            <VoiceNoteInlinePlayer
              id="draft-voice"
              voiceNote={draftVoice}
              isMine={false}
              isPlaying={playingId === 'draft-voice'}
              audioLabel={`${t.audioMessage} Ready`}
              formatAudioTime={formatAudioTime}
              onActivatePlay={handleActivateVoicePlay}
              onPausePlay={handlePauseVoicePlay}
              onRegisterAudio={handleRegisterVoiceAudio}
              onToast={onToast}
              compact
            />
            <button
              type="button"
              onClick={() => {
                setDraftVoice(null);
                if (activeChatId) emitTypingTransition(activeChatId, null);
              }}
              className="min-h-[40px] px-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1 shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        )}

        {/* Recording Indicator (Holding & Hands-Free Locked Mode) */}
        {isRecording && isRecordingLocked && (
          <div className="bg-[#0E1F3D] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 border-t border-[#D4AF37]/40 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <span className="text-sm font-bold text-white font-mono-tabular">
                {formatAudioTime(recordSeconds)}
              </span>
              <span className="text-[11px] font-semibold text-slate-300 truncate inline-flex items-center gap-1">
                <Lock className="w-3 h-3 text-[#D4AF37] shrink-0" />
                <span>Hands-free</span>
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCancelRecording}
                className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-rose-600/80 text-white text-xs font-bold flex items-center gap-1.5 transition-transform duration-100 active:scale-95"
                aria-label="Delete recording"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                onClick={handleSendLockedRecording}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold flex items-center gap-1.5 transition-transform duration-100 active:scale-95"
                aria-label="Send voice note"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </div>
          </div>
        )}

        {isRecording && !isRecordingLocked && (
          <div className="bg-[#0E1F3D] text-white px-4 py-2.5 flex items-center justify-between gap-2 border-t border-[#D4AF37]/40 shrink-0">
            <span className="text-xs font-bold text-white font-mono-tabular flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <span>{formatAudioTime(recordSeconds)}</span>
            </span>
            <span className="text-[11px] font-semibold text-[#D4AF37] flex items-center gap-1">
              <ChevronUp className="w-3.5 h-3.5 animate-bounce" />
              <span>Slide up to lock hands-free</span>
            </span>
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

        {/* Unified Attachment Popover Menu (+) */}
        {attachMenuOpen && (
          <div className="bg-white border-t border-slate-200 px-3 py-3 shrink-0">
            <div className="grid grid-cols-5 gap-2">
              <button
                type="button"
                disabled={popiaDirectRestricted || uploadingMedia}
                onClick={() => cameraInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] disabled:opacity-40"
              >
                <Camera className="w-5 h-5 text-[#0E1F3D]" />
                <span className="text-[11px] font-bold leading-tight text-center">Take Photo</span>
              </button>
              <button
                type="button"
                disabled={popiaDirectRestricted || uploadingMedia}
                onClick={() => photoInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] disabled:opacity-40"
              >
                <ImageIcon className="w-5 h-5 text-[#0E1F3D]" />
                <span className="text-[11px] font-bold leading-tight text-center">Gallery</span>
              </button>
              <button
                type="button"
                disabled={popiaDirectRestricted || uploadingMedia}
                onClick={() => videoInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] disabled:opacity-40"
              >
                <Film className="w-5 h-5 text-[#0E1F3D]" />
                <span className="text-[11px] font-bold leading-tight text-center">Video</span>
              </button>
              <button
                type="button"
                disabled={popiaDirectRestricted || uploadingMedia}
                onClick={() => audioInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] disabled:opacity-40"
              >
                <Music className="w-5 h-5 text-[#D4AF37]" />
                <span className="text-[11px] font-bold leading-tight text-center">Share Song</span>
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
                <span className="text-[11px] font-bold leading-tight text-center">Location</span>
              </button>
            </div>
          </div>
        )}

        {/* Blocked Member Banner */}
        {activeChat && activeChatPartner && isChatBlocked && (
          <div className="bg-rose-50 border-t border-rose-200 px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Ban className="w-4 h-4 text-rose-600 shrink-0" />
              <p className="text-xs font-semibold text-rose-900 truncate">
                {isActivePeerBlockedByMe
                  ? `You blocked ${activeChatPartner.fullName || activeChatPartner.name}. Messages, calls, and status are disabled.`
                  : 'You cannot send messages or call this member right now.'}
              </p>
            </div>
            {isActivePeerBlockedByMe && (
              <button
                type="button"
                onClick={() => void onUnblockUser(activeChatPartner.id)}
                className="min-h-[34px] px-3 rounded-lg bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold shrink-0"
              >
                Unblock Member
              </button>
            )}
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
            accept="image/*,video/*"
            onChange={(e) => void handlePickMediaFile(e)}
            className="hidden"
          />
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            capture="environment"
            onChange={(e) => void handlePickMediaFile(e)}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handlePickMediaFile(e, { immediateSend: true })}
            className="hidden"
          />
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg,.flac"
            onChange={(e) => void handlePickMediaFile(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={composerDisabled || uploadingMedia || uploadingVoice}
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

          <div className="relative shrink-0">
            {isRecording && !isRecordingLocked && (
              <div
                aria-hidden="true"
                style={{
                  transform: `translate(-50%, ${Math.round(-lockDragOffsetY * 0.35)}px)`,
                }}
                className={`absolute left-1/2 bottom-[calc(100%+12px)] z-30 flex flex-col items-center gap-1 px-2 py-2.5 rounded-full border shadow-xl pointer-events-none transition-colors ${
                  lockDragOffsetY >= 40
                    ? 'bg-[#D4AF37] text-[#0E1F3D] border-[#D4AF37]'
                    : 'bg-[#0E1F3D] text-white border-[#D4AF37]/60'
                }`}
              >
                <Lock className="w-4 h-4" />
                <ChevronUp className="w-3.5 h-3.5 animate-bounce" />
              </div>
            )}
            <button
              type="button"
              disabled={composerDisabled || uploadingVoice}
              onPointerDown={handleMicPointerDown}
              onPointerMove={handleMicPointerMove}
              onPointerUp={handleMicPointerUp}
              onPointerCancel={handleMicPointerCancel}
              onContextMenu={(e) => e.preventDefault()}
              className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center disabled:opacity-40 shrink-0 touch-none select-none transition-transform duration-100 active:scale-95 ${
                isRecording
                  ? isRecordingLocked
                    ? 'bg-[#D4AF37] text-[#0E1F3D] border-[#D4AF37]'
                    : 'bg-rose-600 text-white border-rose-600 scale-105'
                  : 'bg-[#F8FAFC] text-[#0E1F3D] border-slate-200'
              }`}
              aria-label={
                isRecording
                  ? isRecordingLocked
                    ? 'Send locked voice note'
                    : 'Recording — slide up to lock hands-free'
                  : 'Hold to record voice note, slide up to lock'
              }
              title="Hold to record, slide up to lock"
            >
              {isRecording && isRecordingLocked ? (
                <Lock className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
          </div>

          <input
            type="text"
            disabled={composerDisabled || Boolean(draftVoice)}
            value={draftText}
            onChange={(e) => handleComposerTextChange(e.target.value)}
            placeholder={
              isChatBlocked
                ? isActivePeerBlockedByMe
                  ? 'You blocked this member — unblock to message'
                  : 'Messaging is unavailable for this member'
                : popiaDirectRestricted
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
              composerDisabled ||
              uploadingMedia ||
              uploadingVoice ||
              (!draftText.trim() && !draftVoice && !draftMedia)
            }
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center disabled:opacity-40 shrink-0 transition-transform duration-100 active:scale-95"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        {/* Message Actions Bottom Sheet (Forward, Select, Copy & Delete) */}
        {messageMenuTarget && (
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
                  Message Options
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
                {!messageMenuTarget.deletedForEveryone && (
                  <>
                    <button
                      type="button"
                      disabled={deletingMessageBusy}
                      onClick={() => {
                        const target = messageMenuTarget;
                        setMessageMenuTarget(null);
                        openForwardModal([target]);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37] text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <Forward className="w-4 h-4" />
                      <span>Forward</span>
                    </button>
                    <button
                      type="button"
                      disabled={deletingMessageBusy}
                      onClick={() => {
                        const id = messageMenuTarget.id;
                        setMessageMenuTarget(null);
                        setSelectedMessageIds((prev) =>
                          prev.includes(id) ? prev : [...prev, id]
                        );
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <Check className="w-4 h-4 text-[#0E1F3D]" />
                      <span>Select multiple</span>
                    </button>
                    <button
                      type="button"
                      disabled={deletingMessageBusy}
                      onClick={() => {
                        const target = messageMenuTarget;
                        setMessageMenuTarget(null);
                        void handleCopyMessages([target]);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <Copy className="w-4 h-4 text-[#0E1F3D]" />
                      <span>Copy</span>
                    </button>
                  </>
                )}
                {activeChat &&
                  messageMenuTarget.senderId === currentUser.id &&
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
                      className="w-full min-h-[46px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete for everyone</span>
                    </button>
                  )}
                {activeChat && (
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
                    className="w-full min-h-[46px] px-4 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete for me</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={deletingMessageBusy}
                  onClick={() => setMessageMenuTarget(null)}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0E1F3D] text-sm font-bold"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bulk Delete Selected Messages Modal */}
        {activeChat && bulkDeleteConfirmOpen && selectedMessages.length > 0 && (() => {
          const allSelectedMine = selectedMessages.every(
            (m) => m.senderId === currentUser.id && !m.deletedForEveryone
          );
          return (
            <div
              className="fixed inset-0 z-50 bg-[#0E1F3D]/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
              onClick={() => !deletingMessageBusy && setBulkDeleteConfirmOpen(false)}
            >
              <div
                className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-3 shadow-2xl pb-safe"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-1 sm:hidden" />
                <h3 className="font-display font-bold text-base text-[#0E1F3D]">
                  Delete {selectedMessages.length}{' '}
                  {selectedMessages.length === 1 ? 'message' : 'messages'}?
                </h3>
                <div className="space-y-2 pt-1">
                  {allSelectedMine && (
                    <button
                      type="button"
                      disabled={deletingMessageBusy}
                      onClick={async () => {
                        setDeletingMessageBusy(true);
                        try {
                          for (const m of selectedMessages) {
                            await onDeletePrivateMessage?.(activeChat.id, m.id, 'everyone');
                          }
                          setBulkDeleteConfirmOpen(false);
                          setSelectedMessageIds([]);
                        } finally {
                          setDeletingMessageBusy(false);
                        }
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2"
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
                        for (const m of selectedMessages) {
                          await onDeletePrivateMessage?.(activeChat.id, m.id, 'me');
                        }
                        setBulkDeleteConfirmOpen(false);
                        setSelectedMessageIds([]);
                      } finally {
                        setDeletingMessageBusy(false);
                      }
                    }}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete for me</span>
                  </button>
                  <button
                    type="button"
                    disabled={deletingMessageBusy}
                    onClick={() => setBulkDeleteConfirmOpen(false)}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0E1F3D] text-sm font-bold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Forward to... Modal (Chats, Groups & SchoolStage Friends) */}
        {forwardModalOpen && forwardingMessages.length > 0 && (() => {
          const q = forwardSearchQuery.trim().toLowerCase();
          const chatPeerIds = new Set<string>();
          const chatEntries: Array<{
            key: string;
            label: string;
            subtitle: string;
            avatarKey?: string;
            isGroup?: boolean;
            target: ForwardChatTarget;
          }> = [];

          for (const thread of privateChats) {
            const peerId = thread.participantIds.find((id) => id !== currentUser.id);
            if (!peerId || currentUser.blockedUserIds.includes(peerId)) continue;
            const peer = getUser(peerId);
            if (!peer || isPopiaBlockedDirect(peer)) continue;
            chatPeerIds.add(peer.id);
            const entry = {
              key: `private:${peer.id}:${thread.id}`,
              label: peer.name,
              subtitle: peer.schoolName || formatRoleLabel(peer.role),
              avatarKey: peer.avatarKey,
              target: {
                type: 'private' as const,
                userId: peer.id,
                chatId: thread.id,
                name: peer.name,
              },
            };
            if (
              !q ||
              entry.label.toLowerCase().includes(q) ||
              entry.subtitle.toLowerCase().includes(q)
            ) {
              chatEntries.push(entry);
            }
          }

          for (const grp of groups) {
            const entry = {
              key: `group:${grp.id}`,
              label: grp.name,
              subtitle: `${grp.memberIds.length} members · Group`,
              isGroup: true,
              target: {
                type: 'group' as const,
                groupId: grp.id,
                name: grp.name,
              },
            };
            if (
              !q ||
              entry.label.toLowerCase().includes(q) ||
              entry.subtitle.toLowerCase().includes(q)
            ) {
              chatEntries.push(entry);
            }
          }

          const friendEntries = registeredMembers
            .filter((friend) => !chatPeerIds.has(friend.id) && !isPopiaBlockedDiscovery(friend))
            .map((friend) => ({
              key: `friend:${friend.id}`,
              label: friend.name,
              subtitle: friend.schoolName || formatRoleLabel(friend.role),
              avatarKey: friend.avatarKey,
              target: {
                type: 'private' as const,
                userId: friend.id,
                name: friend.name,
              },
            }))
            .filter(
              (entry) =>
                !q ||
                entry.label.toLowerCase().includes(q) ||
                entry.subtitle.toLowerCase().includes(q)
            );

          const allEntries = [...chatEntries, ...friendEntries];
          const toggleTargetKey = (key: string) => {
            setSelectedForwardKeys((prev) =>
              prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
            );
          };

          const handleConfirmForward = async () => {
            if (selectedForwardKeys.length === 0 || forwardingBusy) return;
            const chosenTargets = allEntries
              .filter((e) => selectedForwardKeys.includes(e.key))
              .map((e) => e.target);
            if (!chosenTargets.length) return;
            setForwardingBusy(true);
            try {
              await onForwardMessages?.(forwardingMessages, chosenTargets);
              setForwardModalOpen(false);
              setForwardingMessages([]);
              setSelectedForwardKeys([]);
              setSelectedMessageIds([]);
            } finally {
              setForwardingBusy(false);
            }
          };

          return (
            <div
              className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
              onClick={() => !forwardingBusy && setForwardModalOpen(false)}
            >
              <div
                className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh] pb-safe"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-base sm:text-lg truncate">
                      Forward to...
                    </h3>
                    <p className="text-[11px] text-[#D4AF37] truncate">
                      {forwardingMessages.length}{' '}
                      {forwardingMessages.length === 1 ? 'message selected' : 'messages selected'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={forwardingBusy}
                    onClick={() => setForwardModalOpen(false)}
                    aria-label="Close forward modal"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10 shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-4 border-b border-slate-200 shrink-0">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={forwardSearchQuery}
                      onChange={(e) => setForwardSearchQuery(e.target.value)}
                      placeholder="Search chats, groups, or friends..."
                      className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#F8FAFC] border border-slate-200 focus:border-[#0E1F3D] focus:outline-none text-xs text-[#0E1F3D]"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {chatEntries.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                        Chats &amp; Groups
                      </p>
                      {chatEntries.map((entry) => {
                        const checked = selectedForwardKeys.includes(entry.key);
                        return (
                          <button
                            key={entry.key}
                            type="button"
                            onClick={() => toggleTargetKey(entry.key)}
                            className={`w-full p-2.5 rounded-2xl border text-left flex items-center justify-between gap-2.5 transition-colors ${
                              checked
                                ? 'bg-[#FFFDF7] border-[#D4AF37]'
                                : 'bg-white border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {entry.isGroup ? (
                                <div className="w-9 h-9 rounded-full bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
                                  <Users className="w-4 h-4" />
                                </div>
                              ) : (
                                <UserAvatar
                                  avatarKey={entry.avatarKey || 'avatar-parent'}
                                  name={entry.label}
                                  size="sm"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#0E1F3D] truncate">
                                  {entry.label}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {entry.subtitle}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                checked
                                  ? 'bg-[#0E1F3D] border-[#0E1F3D] text-[#D4AF37]'
                                  : 'border-slate-300 text-transparent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {friendEntries.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                        SchoolStage Friends
                      </p>
                      {friendEntries.map((entry) => {
                        const checked = selectedForwardKeys.includes(entry.key);
                        return (
                          <button
                            key={entry.key}
                            type="button"
                            onClick={() => toggleTargetKey(entry.key)}
                            className={`w-full p-2.5 rounded-2xl border text-left flex items-center justify-between gap-2.5 transition-colors ${
                              checked
                                ? 'bg-[#FFFDF7] border-[#D4AF37]'
                                : 'bg-white border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <UserAvatar
                                avatarKey={entry.avatarKey || 'avatar-parent'}
                                name={entry.label}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#0E1F3D] truncate">
                                  {entry.label}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {entry.subtitle}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                checked
                                  ? 'bg-[#0E1F3D] border-[#0E1F3D] text-[#D4AF37]'
                                  : 'border-slate-300 text-transparent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {allEntries.length === 0 && (
                    <p className="text-xs text-slate-500 text-center py-6">
                      No matching chats or SchoolStage friends found.
                    </p>
                  )}
                </div>

                <div className="p-4 border-t border-slate-200 bg-white shrink-0">
                  <button
                    type="button"
                    disabled={selectedForwardKeys.length === 0 || forwardingBusy}
                    onClick={() => void handleConfirmForward()}
                    className="w-full min-h-[46px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-40 text-[#D4AF37] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {forwardingBusy
                        ? 'Forwarding...'
                        : selectedForwardKeys.length > 0
                        ? `Forward to ${selectedForwardKeys.length} ${
                            selectedForwardKeys.length === 1 ? 'chat' : 'chats'
                          }`
                        : 'Select a chat or friend'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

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

        {/* Group Members & Single Creator Group Admin Modal */}
        {activeGroup && groupMembersOpen && (() => {
          const addCandidates = isGroupAdminViewer
            ? registeredMembers.filter((u) => {
                if (activeGroup.memberIds.includes(u.id)) return false;
                if (!groupAddMemberQuery.trim()) return true;
                const q = groupAddMemberQuery.trim().toLowerCase();
                return (
                  u.name.toLowerCase().includes(q) ||
                  (u.schoolName || '').toLowerCase().includes(q)
                );
              })
            : [];

          return (
            <div className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
              <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl">
                <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {activeGroup.photoUrl ? (
                      <img
                        src={activeGroup.photoUrl}
                        alt={activeGroup.name}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-[#D4AF37]/60 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-white/10 text-[#D4AF37] flex items-center justify-center shrink-0">
                        <Users className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-base sm:text-lg truncate">
                        {activeGroup.name}
                      </h3>
                      <p className="text-xs text-[#D4AF37] truncate">
                        {activeGroup.memberIds.length} Participants · Admin: {activeGroup.adminName}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGroupMembersOpen(false)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10 shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
                  {!isGroupAdminViewer && (
                    <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2 text-xs text-slate-600 flex items-center gap-2">
                      <Lock className="w-3.5 h-3.5 text-[#0E1F3D] shrink-0" />
                      <span>
                        Only <strong className="text-[#0E1F3D]">{activeGroup.adminName}</strong> (Admin) can add or remove group members.
                      </span>
                    </div>
                  )}

                  {isGroupAdminViewer && onAddGroupMember && (
                    <div className="rounded-2xl bg-[#FFFDF7] border border-[#D4AF37] p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#0E1F3D] flex items-center gap-1.5">
                          <UserPlus className="w-4 h-4 text-[#D4AF37]" />
                          <span>Add Members (Group Admin)</span>
                        </p>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#0E1F3D] text-[#D4AF37]">
                          Admin Only
                        </span>
                      </div>
                      <input
                        type="text"
                        value={groupAddMemberQuery}
                        onChange={(e) => setGroupAddMemberQuery(e.target.value)}
                        placeholder="Search member by Name & Surname to add..."
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs text-[#0E1F3D]"
                      />
                      {addCandidates.length === 0 ? (
                        <p className="text-[11px] text-slate-600">
                          {groupAddMemberQuery.trim()
                            ? `No available members matched "${groupAddMemberQuery.trim()}".`
                            : 'All visible registered members are already in this group.'}
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {addCandidates.slice(0, 12).map((candidate) => (
                            <div
                              key={candidate.id}
                              className="p-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <UserAvatar
                                  avatarKey={candidate.avatarKey}
                                  name={candidate.name}
                                  size="xs"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-[#0E1F3D] truncate">
                                    {candidate.name}
                                  </p>
                                  {candidate.schoolName && (
                                    <p className="text-[10px] text-slate-500 truncate">
                                      {candidate.schoolName}
                                      {candidate.graduationYear ? ` (${candidate.graduationYear})` : ''}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={addingGroupMemberId === candidate.id}
                                onClick={async () => {
                                  setAddingGroupMemberId(candidate.id);
                                  try {
                                    await onAddGroupMember(activeGroup.id, candidate.id);
                                  } finally {
                                    setAddingGroupMemberId(null);
                                  }
                                }}
                                className="min-h-[36px] px-3 rounded-lg bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5 text-[#D4AF37]" />
                                <span>
                                  {addingGroupMemberId === candidate.id ? 'Adding…' : 'Add'}
                                </span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Current Members ({activeGroup.memberIds.length})
                    </p>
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
                                    Admin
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
                              Remove
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  const localFilteredMembers = (() => {
    const raw = effectiveSearchQuery.trim();
    if (!raw) return registeredMembers;
    return registeredMembers.filter((u) => matchesUniversalNameFilter(u, raw));
  })();

  const displayedFindResults = (() => {
    if (!effectiveSearchQuery) return registeredMembers;
    const merged = new Map<string, DiscoveryUser>();
    for (const u of searchResults) {
      if (!isSelfUser(u.uid, u.id, u.phone, u.email) && !currentUser.blockedUserIds.includes(u.id)) {
        merged.set(u.id, u);
      }
    }
    for (const u of localFilteredMembers) {
      if (!merged.has(u.id)) {
        merged.set(u.id, u);
      }
    }
    const deduped = deduplicateSearchUsers(
      Array.from(merged.values()),
      auth.currentUser?.uid || currentUser.id,
      {
        email: currentUser.email,
        phone: currentUser.phone,
      }
    );
    return sortSearchResultsFriendsFirst(
      deduped,
      effectiveSearchQuery,
      friendIdentityIndex.ids
    ).slice(0, 30);
  })();

  const openNewChatFinder = (prefillQuery?: string, initialTab: 'search' | 'contacts' | 'classmates' = 'search') => {
    setNewChatModalTab(initialTab);
    if (typeof prefillQuery === 'string' && prefillQuery.trim()) {
      setUserSearchQuery(prefillQuery.trim());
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
      <div className="max-w-5xl mx-auto px-3 sm:px-4 pt-3 sm:pt-4 space-y-3 sm:space-y-4">
        {sectionMode === 'chats' && (
          <div className="space-y-3">
            {/* Minimal Name & Surname Search Bar */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={chatListSearch}
                onChange={(e) => setChatListSearch(e.target.value)}
                placeholder="Search by Name and Surname..."
                aria-label="Search by Name and Surname"
                className="w-full min-h-[44px] pl-10 pr-10 rounded-full bg-white border border-slate-200 focus:border-[#0E1F3D] focus:outline-none text-sm text-[#0E1F3D] placeholder:text-slate-400 shadow-sm"
              />
              {chatListSearch && (
                <button
                  type="button"
                  onClick={() => setChatListSearch('')}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-slate-400 hover:text-[#0E1F3D]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Live Search Results (Name & Surname Only) */}
            {normalizedChatSearch ? (
              <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 shadow-sm overflow-hidden">
                {combinedSearchError && (
                  <div
                    role="alert"
                    className="bg-red-50 text-red-800 px-4 py-2.5 text-xs font-bold flex items-center gap-2"
                  >
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                    <span className="break-words">{combinedSearchError}</span>
                  </div>
                )}

                {searchingChatsBarFriends || loadingDirectUsers ? (
                  <p className="px-4 py-5 text-xs text-slate-500 text-center">
                    Searching for &ldquo;{chatListSearch.trim()}&rdquo;…
                  </p>
                ) : chatsBarFriendMatches.length === 0 ? (
                  combinedSearchError ? null : (
                    <div className="px-4 py-5 text-center space-y-2.5">
                      <p className="text-xs font-semibold text-slate-600">
                        No registered member matched &ldquo;{chatListSearch.trim()}&rdquo;.
                      </p>
                      <button
                        type="button"
                        onClick={handleShareInviteGroups}
                        className="min-h-[40px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Invite Friend via WhatsApp</span>
                      </button>
                    </div>
                  )
                ) : (
                  chatsBarFriendMatches.map((person) => {
                    const restricted = isPopiaBlockedDiscovery(person);
                    const fullName = person.fullName || person.displayName || person.name;
                    return (
                      <div
                        key={person.id}
                        className="px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <UserAvatar
                              avatarKey={person.photoUrl || person.avatarKey}
                              name={fullName}
                              size="md"
                            />
                            {person.isOnline && !currentUser.hideOnlineStatus && (
                              <span
                                className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                                title="Online"
                              />
                            )}
                          </div>
                          <p className="text-sm font-bold text-[#0E1F3D] truncate">{fullName}</p>
                        </div>

                        {restricted ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 shrink-0">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Protected</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setChatListSearch('');
                              onConnectDiscoveryUser(person, true);
                            }}
                            className="min-h-[38px] px-4 rounded-full bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                            <span>Message</span>
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </section>
            ) : (
              <>
                {/* Online Friends Strip (Strictly excluding the current user) */}
                <section aria-label="Online Friends" className="bg-white rounded-2xl border border-slate-200 px-3.5 py-3 shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>Online Friends ({onlineFriendsList.length})</span>
                    </h2>
                  </div>

                  {onlineFriendsList.length === 0 ? (
                    <p className="text-xs text-slate-400 py-1">No friends online right now.</p>
                  ) : (
                    <div className="flex items-start gap-3 overflow-x-auto pb-1">
                      {onlineFriendsList.map((friend) => {
                        const displayName = friend.fullName || friend.displayName || friend.name;
                        const firstName = (friend.firstName || displayName.split(/\s+/)[0] || displayName).trim();
                        return (
                          <button
                            key={friend.id}
                            type="button"
                            onClick={() => onConnectDiscoveryUser(friend, true)}
                            className="flex flex-col items-center gap-1 w-16 shrink-0 group"
                          >
                            <div className="relative">
                              <UserAvatar
                                avatarKey={friend.photoUrl || friend.avatarKey}
                                name={displayName}
                                size="md"
                              />
                              <span
                                className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white"
                                title="Online"
                              />
                            </div>
                            <span className="text-[11px] font-semibold text-[#0E1F3D] truncate w-full text-center group-hover:underline">
                              {firstName}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Dedicated My Friends list (Cloud Firestore synced — one-tap direct chat) */}
                {myFriendsList.length > 0 && (
                  <section
                    aria-label="My Friends"
                    className="bg-white rounded-2xl border border-slate-200 px-3.5 py-3 shadow-sm"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>My Friends ({myFriendsList.length})</span>
                      </h2>
                    </div>

                    <div className="flex items-start gap-2.5 overflow-x-auto pb-1">
                      {myFriendsList.map((friend) => {
                        const displayName = friend.fullName || friend.name;
                        const online = isUserVisiblyOnline(friend);
                        return (
                          <button
                            key={`my-friend-strip-${friend.id}`}
                            type="button"
                            onClick={() => openFriendDirectChat(friend)}
                            className="flex flex-col items-center gap-1 w-16 shrink-0 group transition-transform duration-100 active:scale-95 touch-manipulation cursor-pointer"
                            title={`Chat with ${displayName}`}
                          >
                            <div className="relative pointer-events-none">
                              <UserAvatar
                                avatarKey={friend.avatarKey}
                                name={displayName}
                                size="md"
                              />
                              <span
                                className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white pointer-events-none ${
                                  online ? 'bg-emerald-500' : 'bg-slate-300'
                                }`}
                                title={online ? 'Online' : 'Offline'}
                              />
                            </div>
                            <span className="text-[11px] font-semibold text-[#0E1F3D] truncate w-full text-center group-hover:underline pointer-events-none">
                              {displayName.split(/\s+/)[0] || displayName}
                            </span>
                            <span
                              className={`text-[9px] font-semibold leading-none pointer-events-none ${
                                online ? 'text-emerald-600' : 'text-[#1877F2]'
                              }`}
                            >
                              {online ? 'Online' : 'Chat'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Clean Vertical List of Recent Conversations & All Permanently Saved Friends */}
                {(() => {
                  const savedFriendsById = new Map<string, SavedFriendRecord>();
                  savedFriends.forEach((sf) => {
                    const fid = (sf.friendId || sf.id || '').trim();
                    if (fid && !isSelfUser(undefined, fid)) {
                      savedFriendsById.set(fid, sf);
                    }
                  });
                  const chattedPeerIds = new Set<string>();
                  const chattedEmails = new Set<string>();
                  const chattedPhones = new Set<string>();
                  visibleChats.forEach((chat) => {
                    const otherId = chat.participantIds.find((id) => id !== currentUser.id);
                    if (!otherId) return;
                    chattedPeerIds.add(otherId);
                    const p = getUser(otherId);
                    const em = canonicalEmailKey(p?.email);
                    if (em) chattedEmails.add(em);
                    const ph = canonicalPhoneMatchKey(p?.phone);
                    if (ph) chattedPhones.add(ph);
                  });
                  const myIdsForRow = new Set<string>(
                    [currentUser.id, liveFirebaseUid].filter((v): v is string => Boolean(v && v.trim()))
                  );
                  const acceptedIdSet = new Set<string>([
                    ...(currentUser.friends || []),
                    ...(currentUser.acceptedContactIds || []),
                  ]);
                  savedFriends.forEach((sf) => {
                    const fid = (sf.friendId || sf.id || '').trim();
                    if (fid) acceptedIdSet.add(fid);
                  });
                  contactRequests.forEach((r) => {
                    if (r.status !== 'accepted') return;
                    if (myIdsForRow.has(r.fromUserId) && r.toUserId) {
                      acceptedIdSet.add(r.toUserId);
                    } else if (myIdsForRow.has(r.toUserId) && r.fromUserId) {
                      acceptedIdSet.add(r.fromUserId);
                    }
                  });
                  const friendsWithoutChat: Array<{
                    profile: UserProfile;
                    lastMessage: string;
                    lastTimestamp: number;
                  }> = [];
                  const seenFriendRowEmails = new Set<string>();
                  const seenFriendRowPhones = new Set<string>();
                  acceptedIdSet.forEach((friendId) => {
                    if (
                      !friendId ||
                      currentUser.blockedUserIds.includes(friendId) ||
                      removedFriendIdSet.has(friendId)
                    ) {
                      return;
                    }
                    if (chattedPeerIds.has(friendId)) return;
                    const saved = savedFriendsById.get(friendId);
                    const dirProfile = getUser(friendId);
                    const checkName = dirProfile?.fullName || dirProfile?.name || saved?.name || '';
                    if (
                      isPlaceholderFriendName(checkName) ||
                      isSelfUser(undefined, friendId, dirProfile?.phone, dirProfile?.email, checkName)
                    ) {
                      return;
                    }
                    const rowEmail = canonicalEmailKey(dirProfile?.email);
                    const rowPhone = canonicalPhoneMatchKey(dirProfile?.phone);
                    if (rowEmail && (chattedEmails.has(rowEmail) || seenFriendRowEmails.has(rowEmail))) {
                      return;
                    }
                    if (rowPhone && (chattedPhones.has(rowPhone) || seenFriendRowPhones.has(rowPhone))) {
                      return;
                    }
                    if (rowEmail) seenFriendRowEmails.add(rowEmail);
                    if (rowPhone) seenFriendRowPhones.add(rowPhone);
                    const isRealName = (val?: string) =>
                      Boolean(
                        val &&
                          val.trim() &&
                          !isPlaceholderFriendName(val) &&
                          !val.includes('@')
                      );
                    const resolvedProfile: UserProfile | null = dirProfile
                      ? {
                          ...dirProfile,
                          name: isRealName(dirProfile.name)
                            ? dirProfile.name
                            : saved?.name || dirProfile.name,
                          fullName: isRealName(dirProfile.fullName)
                            ? dirProfile.fullName
                            : isRealName(saved?.name)
                            ? saved?.name
                            : dirProfile.fullName || dirProfile.name,
                          schoolName: dirProfile.schoolName || saved?.school || '',
                          avatarKey:
                            dirProfile.avatarKey && dirProfile.avatarKey !== 'avatar-parent'
                              ? dirProfile.avatarKey
                              : saved?.avatar || dirProfile.avatarKey || 'avatar-parent',
                        }
                      : saved && !isPlaceholderFriendName(saved.name)
                      ? {
                          id: saved.id,
                          name: saved.name,
                          fullName: saved.name,
                          role: 'Public / Parent / Elder',
                          phone: '',
                          schoolName: saved.school || '',
                          avatarKey: saved.avatar || 'avatar-parent',
                          isOnline: false,
                          lastSeen: 'Friend on SchoolStage',
                          hideOnlineStatus: false,
                          followedSchoolIds: [],
                          followedPartnerIds: [],
                          acceptedContactIds: [],
                          blockedUserIds: [],
                          inviteCode: '',
                        }
                      : null;
                    if (resolvedProfile) {
                      friendsWithoutChat.push({
                        profile: resolvedProfile,
                        lastMessage: saved?.lastMessage || '',
                        lastTimestamp: saved?.lastTimestamp || 0,
                      });
                    }
                  });
                  friendsWithoutChat.sort((a, b) => {
                    if (b.lastTimestamp !== a.lastTimestamp) {
                      return b.lastTimestamp - a.lastTimestamp;
                    }
                    const aOn = isUserVisiblyOnline(a.profile) ? 1 : 0;
                    const bOn = isUserVisiblyOnline(b.profile) ? 1 : 0;
                    if (bOn !== aOn) return bOn - aOn;
                    const aName = (a.profile.fullName || a.profile.name || '').toLowerCase();
                    const bName = (b.profile.fullName || b.profile.name || '').toLowerCase();
                    return aName.localeCompare(bName);
                  });

                  const visibleChatRows = visibleChats.filter(
                    (chat) => !deletedChatKeys.has(`thread:${chat.id}`)
                  );
                  const visibleFriendRows = friendsWithoutChat.filter(
                    ({ profile: friend }) => !deletedChatKeys.has(`friend:${friend.id}`)
                  );
                  const totalEntries = visibleChatRows.length + visibleFriendRows.length;
                  if (totalEntries === 0) {
                    return (
                      <section className="bg-white rounded-2xl border border-slate-200 px-6 py-10 text-center space-y-3 shadow-sm">
                        <MessageCircle className="w-9 h-9 text-[#D4AF37] mx-auto" />
                        <p className="text-sm font-bold text-[#0E1F3D]">No chats yet</p>
                        <p className="text-xs text-slate-500 max-w-xs mx-auto">
                          Search by Name and Surname above or open Contacts to message a friend.
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenSection?.('contacts')}
                          className="min-h-[42px] px-5 rounded-full bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Contact className="w-4 h-4 text-[#D4AF37]" />
                          <span>Open Contacts</span>
                        </button>
                      </section>
                    );
                  }

                  return (
                    <section
                      aria-label="Recent conversations and accepted friends"
                      className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 shadow-sm overflow-hidden"
                    >
                      {visibleChatRows.map((chat) => {
                        const otherId = chat.participantIds.find((id) => id !== currentUser.id) || '';
                        if (!otherId || isSelfUser(undefined, otherId)) return null;
                        const rowKey = `thread:${chat.id}`;
                        const other: UserProfile =
                          resolvePeerProfile(otherId, chat) || {
                            id: otherId,
                            name:
                              chat.messages.find((m) => m.senderId !== currentUser.id)?.senderName ||
                              savedFriendsById.get(otherId)?.name ||
                              'Member',
                            role: 'Public / Parent / Elder',
                            phone: '',
                            avatarKey:
                              chat.messages.find((m) => m.senderId !== currentUser.id)?.senderAvatarKey ||
                              savedFriendsById.get(otherId)?.avatar ||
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
                        const peerActivity = getPartnerActivityStatus(chat, other.id);
                        const displayName = other.fullName || other.name;
                        const timestamp = lastMsg?.timestamp || chat.lastMessageAt || '';

                        return (
                          <SwipeableChatListRow
                            key={chat.id}
                            rowKey={rowKey}
                            isSwipedOpen={swipedChatRowKey === rowKey}
                            onSetSwipedOpen={setSwipedChatRowKey}
                            onOpen={() => {
                              openFriendDirectChat(other, chat.id);
                            }}
                            onRequestDelete={() => {
                              setDeleteConfirmTarget({
                                rowKey,
                                kind: 'thread',
                                id: chat.id,
                                peerId: other.id,
                                displayName,
                              });
                            }}
                          >
                            <div className="relative shrink-0 pointer-events-none">
                              <UserAvatar avatarKey={other.avatarKey} name={displayName} size="md" />
                              {online && (
                                <span
                                  className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white pointer-events-none"
                                  title="Online"
                                />
                              )}
                            </div>

                            <div className="min-w-0 flex-1 pointer-events-none">
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-bold text-sm text-[#0E1F3D] truncate">
                                  {displayName}
                                </p>
                                <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                                  {timestamp}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-2 mt-0.5">
                                {peerActivity === 'typing' ? (
                                  <p className="text-xs font-bold text-emerald-600 truncate">
                                    typing...
                                  </p>
                                ) : peerActivity === 'recording' ? (
                                  <p className="text-xs font-bold text-emerald-600 flex items-center gap-1 truncate">
                                    <Mic className="w-3.5 h-3.5 shrink-0" />
                                    <span>recording audio...</span>
                                  </p>
                                ) : (
                                  <p
                                    className={`text-xs truncate flex items-center gap-1 min-w-0 ${
                                      unread > 0 ? 'font-bold text-[#0E1F3D]' : 'text-slate-500'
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
                                        ? `Location: ${lastMsg.location?.placeName}`
                                        : lastMsg?.kind === 'voice'
                                        ? '🎤 Voice note'
                                        : lastMsg?.kind === 'audio'
                                        ? `Audio: ${lastMsg.fileName || 'Track'}`
                                        : lastMsg?.kind === 'image'
                                        ? `Photo${lastMsg.mediaCaption ? `: ${lastMsg.mediaCaption}` : ''}`
                                        : lastMsg?.kind === 'video'
                                        ? `Video${lastMsg.mediaCaption ? `: ${lastMsg.mediaCaption}` : ''}`
                                        : lastMsg?.text ||
                                          (clearedCutoff > 0
                                            ? 'Chat cleared'
                                            : chat.lastMessageText || 'Tap to start chatting')}
                                    </span>
                                  </p>
                                )}

                                {unread > 0 && (
                                  <span
                                    aria-label={`${unread} unread messages`}
                                    className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#D4AF37] text-[#0E1F3D] text-[11px] font-mono-tabular font-bold flex items-center justify-center shrink-0"
                                  >
                                    {unread}
                                  </span>
                                )}
                              </div>
                            </div>
                          </SwipeableChatListRow>
                        );
                      })}

                      {visibleFriendRows.map(({ profile: friend, lastMessage, lastTimestamp }) => {
                        const rowKey = `friend:${friend.id}`;
                        const displayName = friend.fullName || friend.name;
                        const online = isUserVisiblyOnline(friend);
                        const formattedSavedTime =
                          lastTimestamp > 0
                            ? new Date(lastTimestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '';
                        const discoveryPayload: DiscoveryUser = {
                          id: friend.id,
                          name: friend.name,
                          fullName: friend.fullName || friend.name,
                          displayName: friend.fullName || friend.name,
                          firstName: friend.firstName,
                          surname: friend.surname,
                          username: friend.username || '',
                          accountKind: 'public',
                          role: friend.role,
                          schoolName: friend.schoolName,
                          educationLevel: friend.educationLevel,
                          graduationYear: friend.graduationYear,
                          avatarKey: friend.avatarKey,
                          isOnline: friend.isOnline,
                          lastSeen: friend.lastSeen || 'Friend on SchoolStage',
                          isUnder18: friend.isUnder18,
                          phone: friend.phone,
                        };
                        return (
                          <SwipeableChatListRow
                            key={`friend-row-${friend.id}`}
                            rowKey={rowKey}
                            isSwipedOpen={swipedChatRowKey === rowKey}
                            onSetSwipedOpen={setSwipedChatRowKey}
                            onOpen={() => {
                              openFriendDirectChat(friend);
                            }}
                            onRequestDelete={() => {
                              setDeleteConfirmTarget({
                                rowKey,
                                kind: 'friend',
                                id: friend.id,
                                peerId: friend.id,
                                displayName,
                              });
                            }}
                          >
                            <div className="relative shrink-0 pointer-events-none">
                              <UserAvatar
                                avatarKey={friend.avatarKey}
                                name={displayName}
                                size="md"
                              />
                              <span
                                className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white pointer-events-none ${
                                  online ? 'bg-emerald-500' : 'bg-slate-300'
                                }`}
                                title={online ? 'Online' : 'Offline'}
                              />
                            </div>

                            <div className="min-w-0 flex-1 pointer-events-none">
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-bold text-sm text-[#0E1F3D] truncate">
                                  {displayName}
                                </p>
                                {formattedSavedTime ? (
                                  <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                                    {formattedSavedTime}
                                  </span>
                                ) : (
                                  friend.schoolName && (
                                    <span className="text-[11px] font-medium text-slate-400 truncate max-w-[40%] shrink-0">
                                      {friend.schoolName}
                                    </span>
                                  )
                                )}
                              </div>
                              <p
                                className={`text-xs truncate mt-0.5 ${
                                  lastMessage ? 'text-slate-500' : 'text-[#1877F2] font-medium'
                                }`}
                              >
                                {lastMessage || 'Tap to start chatting'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMemberMenuTarget({
                                  id: friend.id,
                                  name: displayName,
                                  schoolName: friend.schoolName,
                                  avatarKey: friend.avatarKey,
                                  isFriend: true,
                                });
                              }}
                              aria-label={`Options for ${displayName}`}
                              className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-[#0E1F3D] hover:bg-slate-100 flex items-center justify-center shrink-0"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                          </SwipeableChatListRow>
                        );
                      })}
                    </section>
                  );
                })()}
              </>
            )}
          </div>
        )}

        {sectionMode !== 'chats' && (() => {
          const isSearchingNow = Boolean(effectiveSearchQuery);

          const renderFriendActionButton = (person: DiscoveryUser, showMessageShortcut = true) => {
            const restricted = isPopiaBlockedDiscovery(person);
            if (restricted) {
              return (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 shrink-0">
                  <Lock className="w-3.5 h-3.5" />
                  <span>POPIA Protected</span>
                </span>
              );
            }
            const friend = isExistingFriend(person);
            const sent = hasPendingOutgoingRequest(person);
            const sending = Boolean(sendingFriendIds[person.id]);
            const incoming = getIncomingPendingRequest(person);
            const accepting = Boolean(incoming && respondingRequestIds[incoming.id]);

            return (
              <div className="flex items-center gap-1.5 shrink-0">
                {friend ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(20);
                      onConnectDiscoveryUser(person, true);
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-emerald-100 transition-transform duration-100 active:scale-95"
                  >
                    <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Friends ✓</span>
                  </button>
                ) : incoming ? (
                  <button
                    type="button"
                    disabled={accepting}
                    onClick={() => void handleAcceptRequestTap(incoming.id)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] disabled:opacity-60 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-transform duration-100 active:scale-95"
                  >
                    {accepting ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <UserCheck className="w-4 h-4 shrink-0" />
                    )}
                    <span>{accepting ? 'Accepting...' : 'Accept Request'}</span>
                  </button>
                ) : sending ? (
                  <button
                    type="button"
                    disabled
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-wait opacity-80"
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0E1F3D] shrink-0" />
                    <span>Sending...</span>
                  </button>
                ) : sent ? (
                  <button
                    type="button"
                    disabled
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-default"
                  >
                    <Check className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Request Sent ✓</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleAddFriendTap(person)}
                    className="min-h-[44px] px-4 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm transition-transform duration-100 active:scale-95"
                  >
                    <UserPlus className="w-4 h-4 shrink-0" />
                    <span>Add Friend</span>
                  </button>
                )}

                {showMessageShortcut && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(20);
                      onConnectDiscoveryUser(person, true);
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-transform duration-100 active:scale-95"
                    aria-label={`Message ${person.name}`}
                  >
                    <MessageCircle className="w-4 h-4 text-[#0E1F3D] shrink-0" />
                    <span>Message</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setMemberMenuTarget({
                      id: person.id,
                      name: person.fullName || person.name,
                      schoolName: person.schoolName,
                      avatarKey: person.photoUrl || person.avatarKey,
                      isFriend: friend,
                    })
                  }
                  aria-label={`More options for ${person.name}`}
                  className="min-h-[44px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-600 flex items-center justify-center shrink-0"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            );
          };

          const searchPeopleSection = (
            <section
              ref={searchSectionRef}
              id="friends-search-section"
              className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0E1F3D]">
                    {searchingUsers || loadingDirectUsers
                      ? 'Searching SchoolStage Members…'
                      : isSearchingNow
                      ? `Global Search Results (${displayedFindResults.length})`
                      : `${registeredMembers.length} registered members on SchoolStage`}
                  </h2>
                  <p className="text-xs text-slate-600">
                    {isSearchingNow
                      ? `Showing all registered SchoolStage users matching “${effectiveSearchQuery}” — across all schools, provinces, and countries.`
                      : 'Browse everyone registered on SchoolStage or search above by Name and Surname.'}
                  </p>
                </div>
              </div>

              {combinedSearchError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border-2 border-red-400 text-red-800 px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-2.5 shadow-sm"
                >
                  <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
                  <span className="break-words">{combinedSearchError}</span>
                </div>
              )}

              {displayedFindResults.length === 0 && !searchingUsers && !loadingDirectUsers ? (
                combinedSearchError ? null : (
                  <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-5 text-center space-y-2.5">
                    <p className="text-xs sm:text-sm font-semibold text-slate-700">
                      {isSearchingNow
                        ? `No registered member matched “${effectiveSearchQuery}”.`
                        : `No other members have registered yet. Share ${INVITE_URL} to invite old friends!`}
                    </p>
                    <button
                      type="button"
                      onClick={handleShareInviteGroups}
                      className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Invite Friend via WhatsApp</span>
                    </button>
                  </div>
                )
              ) : (
                <div className="space-y-2.5">
                  {displayedFindResults.map((person) => {
                    const displayFullName = person.fullName || person.displayName || person.name;
                    const subtitleText = getPersonSchoolAndYearLabel(person);
                    return (
                      <article
                        key={person.id}
                        className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-slate-300 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <UserAvatar
                              avatarKey={person.photoUrl || person.avatarKey}
                              name={displayFullName}
                              size="md"
                            />
                            {person.isOnline && !currentUser.hideOnlineStatus && (
                              <span
                                className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                                title="Online"
                              />
                            )}
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm sm:text-base font-bold text-[#0E1F3D] leading-snug truncate">
                              {displayFullName}
                            </p>
                            <p className="text-xs text-slate-600 flex items-center gap-1 truncate">
                              <GraduationCap className="w-3.5 h-3.5 text-[#1877F2] shrink-0" />
                              <span className="truncate font-medium">{subtitleText}</span>
                            </p>
                          </div>
                        </div>

                        {renderFriendActionButton(person, true)}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );

          const phoneContactIdsSet = new Set<string>();
          const phoneContactEmailsSet = new Set<string>();
          const phoneContactPhonesSet = new Set<string>();
          friendsOnSchoolStage.forEach((m) => {
            if (m.user.id) phoneContactIdsSet.add(m.user.id);
            if (m.user.uid) phoneContactIdsSet.add(m.user.uid);
            const em = canonicalEmailKey(m.user.email);
            if (em) phoneContactEmailsSet.add(em);
            const ph = canonicalPhoneMatchKey(m.user.phone);
            if (ph) phoneContactPhonesSet.add(ph);
          });
          const dedupedSameSchoolSuggestions = deduplicateCanonicalPeople(
            sameSchoolSuggestions.filter((s) => {
              if (phoneContactIdsSet.has(s.id) || (s.uid && phoneContactIdsSet.has(s.uid))) return false;
              const em = canonicalEmailKey(s.email);
              if (em && phoneContactEmailsSet.has(em)) return false;
              const ph = canonicalPhoneMatchKey(s.phone);
              if (ph && phoneContactPhonesSet.has(ph)) return false;
              return true;
            }),
            {
              excludeSelf: {
                uid: myFbUidForSelf,
                id: currentUser.id,
                email: myNormalizedEmail,
                phone: currentUser.phone,
                displayNames: Array.from(myNormalizedDisplayNames),
              },
              excludeIds: currentUser.blockedUserIds,
              excludePlaceholders: true,
              matchByNameFallback: true,
            }
          );
          const totalSuggestionsCount =
            friendsOnSchoolStage.length + dedupedSameSchoolSuggestions.length;

          const friendSuggestionsFeedSection = (
            <div className="space-y-4">
              {/* Hidden file input for .vcf contacts */}
              <input
                ref={vcfInputRef}
                type="file"
                accept=".vcf,text/vcard"
                onChange={handleImportVcfContacts}
                className="hidden"
              />

              {/* Unified Friend Suggestions Feed: Phone Contacts + Same School (Any Year) */}
              <section
                ref={contactsSectionRef}
                id="friends-suggestions-section"
                className="bg-white rounded-2xl border border-[#D4AF37] p-4 sm:p-5 space-y-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <h2 className="font-display text-base sm:text-lg font-bold text-[#0E1F3D] flex items-center gap-2">
                      <Users className="w-5 h-5 text-[#D4AF37] shrink-0" />
                      <span>Friend Suggestions ({totalSuggestionsCount})</span>
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      People from your phone contacts and anyone from your school (any year).
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSyncPickContacts(true)}
                      disabled={syncingContacts}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-[#D4AF37] ${syncingContacts ? 'animate-spin' : ''}`}
                      />
                      <span>{hasSyncedContacts ? 'Re-sync Contacts' : 'Sync Phone Contacts'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowManualContactFallback((v) => !v)}
                      className="min-h-[44px] px-3 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-xs font-bold text-[#0E1F3D] whitespace-nowrap"
                    >
                      {showManualContactFallback ? 'Hide Options' : 'More Options'}
                    </button>
                  </div>
                </div>

                {contactSyncError && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-medium text-amber-900 flex items-start gap-2">
                    <Smartphone className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>{contactSyncError}</span>
                  </div>
                )}

                {(showManualContactFallback || !supportsContactPicker) && (
                  <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 sm:p-4 space-y-3">
                    {!supportsContactPicker && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200">
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Android Chrome supports direct phonebook sync. On this browser, you can also import a <strong className="text-[#0E1F3D]">.vcf</strong> contacts file or check a friend’s <strong className="text-[#0E1F3D]">+27</strong> number.
                        </p>
                        <button
                          type="button"
                          onClick={() => vcfInputRef.current?.click()}
                          disabled={syncingContacts}
                          className="min-h-[44px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                        >
                          <Contact className="w-4 h-4 text-[#D4AF37]" />
                          <span>Import Contacts (.vcf)</span>
                        </button>
                      </div>
                    )}

                    <form onSubmit={handleCheckManualContact} className="space-y-2">
                      <p className="text-xs font-bold text-[#0E1F3D]">
                        Check a Friend’s Phone Number Against SchoolStage
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                        <input
                          type="text"
                          value={manualContactName}
                          onChange={(e) => setManualContactName(e.target.value)}
                          placeholder="Friend Name (optional)"
                          className="sm:col-span-4 min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs font-medium text-[#0E1F3D]"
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
                          className="sm:col-span-3 min-h-[44px] px-3 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold"
                        >
                          Check Number
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* Suggested Friends (On SchoolStage) */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                    <Contact className="w-4 h-4 shrink-0" />
                    <span>Suggested Friends (On SchoolStage) ({friendsOnSchoolStage.length})</span>
                  </h3>

                  {friendsOnSchoolStage.length === 0 ? (
                    <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 text-center">
                      <p className="text-xs font-semibold text-slate-700">
                        {hasSyncedContacts
                          ? 'None of your synced phone contacts are on SchoolStage yet.'
                          : 'Tap "Sync Phone Contacts" above to find friends from your phone already on SchoolStage.'}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {friendsOnSchoolStage.map((item) => {
                        const restricted = isPopiaBlockedDiscovery(item.user);
                        const friend = isExistingFriend(item.user);
                        const sent = hasPendingOutgoingRequest(item.user);
                        const incoming = getIncomingPendingRequest(item.user);
                        const primarySchool = getPersonSchoolsSummary(item.user)[0];
                        return (
                          <article
                            key={item.user.id}
                            className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-emerald-200 flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="relative shrink-0">
                                <UserAvatar avatarKey={item.user.photoUrl || item.user.avatarKey} name={item.user.fullName || item.user.name} size="md" />
                                {item.user.isOnline && !currentUser.hideOnlineStatus && (
                                  <span
                                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                                    title="Online"
                                  />
                                )}
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                                  <Contact className="w-3.5 h-3.5 shrink-0" />
                                  <span>On SchoolStage</span>
                                </p>
                                <p className="text-sm font-bold text-[#0E1F3D] truncate">
                                  {item.user.fullName || item.user.name}
                                </p>
                                {(primarySchool || item.user.schoolName) && (
                                  <p className="text-xs font-medium text-slate-600 truncate">
                                    {primarySchool || item.user.schoolName}
                                  </p>
                                )}
                              </div>
                            </div>

                            {restricted ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800">
                                <Lock className="w-3.5 h-3.5" /> POPIA Protected
                              </span>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic(20);
                                    onConnectDiscoveryUser(item.user, true);
                                  }}
                                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform duration-100 active:scale-95"
                                >
                                  <MessageCircle className="w-4 h-4 text-[#D4AF37] shrink-0" />
                                  <span>Message</span>
                                </button>
                                {!friend && (
                                  incoming ? (
                                    <button
                                      type="button"
                                      disabled={Boolean(respondingRequestIds[incoming.id])}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleAcceptRequestTap(incoming.id);
                                      }}
                                      className="relative z-20 pointer-events-auto touch-manipulation cursor-pointer min-h-[44px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] disabled:opacity-60 text-[#0E1F3D] text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-transform duration-100 active:scale-95"
                                    >
                                      {respondingRequestIds[incoming.id] ? (
                                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                      ) : (
                                        <UserCheck className="w-4 h-4 shrink-0" />
                                      )}
                                      <span>
                                        {respondingRequestIds[incoming.id]
                                          ? 'Accepting...'
                                          : 'Accept Request'}
                                      </span>
                                    </button>
                                  ) : sendingFriendIds[item.user.id] ? (
                                    <button
                                      type="button"
                                      disabled
                                      className="min-h-[44px] px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-wait opacity-80"
                                    >
                                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                      <span>Sending...</span>
                                    </button>
                                  ) : sent ? (
                                    <span className="min-h-[44px] px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap">
                                      <Check className="w-3.5 h-3.5 shrink-0" />
                                      <span>Request Sent ✓</span>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => void handleAddFriendTap(item.user)}
                                      className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-transform duration-100 active:scale-95"
                                    >
                                      <UserPlus className="w-4 h-4 text-[#0E1F3D] shrink-0" />
                                      <span>Add Friend</span>
                                    </button>
                                  )
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* People From Your School (Any Year) */}
                <div ref={sameSchoolSectionRef} className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D] flex items-center gap-1.5">
                      <GraduationCap className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>People From Your School ({dedupedSameSchoolSuggestions.length})</span>
                    </h3>
                    {currentUser.schoolName && (
                      <button
                        type="button"
                        onClick={async () => {
                          const msg = `Hey! Join me on SchoolStage to reconnect with friends from ${currentUser.schoolName}! ${INVITE_URL}`;
                          if (supportsNativeShare) {
                            try {
                              await navigator.share({
                                title: `Invite Friends · ${currentUser.schoolName}`,
                                text: msg,
                                url: INVITE_URL,
                              });
                              return;
                            } catch {
                              // fall through
                            }
                          }
                          try {
                            await navigator.clipboard?.writeText(msg);
                            onToast('School invite copied! Opening WhatsApp…');
                          } catch {
                            // ignore
                          }
                          const anchor = document.createElement('a');
                          anchor.href = buildWhatsAppInviteHref(undefined, undefined, msg);
                          anchor.target = '_blank';
                          anchor.rel = 'noopener noreferrer';
                          anchor.click();
                        }}
                        className="min-h-[36px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Invite Schoolmates</span>
                      </button>
                    )}
                  </div>

                  {currentUserSchoolEntries.length === 0 && (onUpdateEducation || onUpdateSchoolName) && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const trimmedSchool = schoolDraft.trim();
                        if (!trimmedSchool) return;
                        setSavingSchoolDraft(true);
                        try {
                          if (onUpdateEducation) {
                            const existingHistory = Array.isArray(currentUser.educationHistory)
                              ? [...currentUser.educationHistory]
                              : [];
                            const lowerSchool = trimmedSchool.toLowerCase();
                            const nextHistory = [
                              {
                                level: currentUser.educationLevel || 'High School',
                                schoolName: trimmedSchool,
                                institutionName: trimmedSchool,
                                institutionLower: lowerSchool,
                                year: currentUser.graduationYear || '',
                              },
                              ...existingHistory.filter(
                                (item) =>
                                  (item.institutionName || item.schoolName || '')
                                    .trim()
                                    .toLowerCase() !== lowerSchool
                              ),
                            ].slice(0, 10);
                            await onUpdateEducation({
                              schoolName: trimmedSchool,
                              educationLevel: currentUser.educationLevel || 'High School',
                              graduationYear: currentUser.graduationYear || '',
                              educationHistory: nextHistory,
                            });
                          } else if (onUpdateSchoolName) {
                            await onUpdateSchoolName(trimmedSchool);
                          }
                        } finally {
                          setSavingSchoolDraft(false);
                        }
                      }}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="text"
                        value={schoolDraft}
                        onChange={(e) => setSchoolDraft(e.target.value)}
                        placeholder="Add your School, College, or University to see schoolmates..."
                        aria-label="Your School Name"
                        className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#F8FAFC] border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs sm:text-sm font-medium text-[#0E1F3D]"
                      />
                      <button
                        type="submit"
                        disabled={savingSchoolDraft || !schoolDraft.trim()}
                        className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs font-bold shrink-0 whitespace-nowrap"
                      >
                        {savingSchoolDraft ? 'Saving…' : 'Save School'}
                      </button>
                    </form>
                  )}

                  {dedupedSameSchoolSuggestions.length === 0 ? (
                    <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 text-center space-y-1.5">
                      <p className="text-xs sm:text-sm font-bold text-[#0E1F3D]">
                        {currentUserSchoolEntries.length > 0
                          ? `No new schoolmate suggestions yet for ${currentUserSchoolEntries[0].name}`
                          : 'Add your school above or in your Profile to see people from your school'}
                      </p>
                      <p className="text-xs text-slate-600 max-w-md mx-auto">
                        Anyone who attended the same school from any year will appear here automatically.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {dedupedSameSchoolSuggestions.map((person) => {
                        const restricted = isPopiaBlockedDiscovery(person);
                        const sent = hasPendingOutgoingRequest(person);
                        const incoming = getIncomingPendingRequest(person);
                        const friend = isExistingFriend(person);

                        return (
                          <article
                            key={person.id}
                            className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-3 min-w-0">
                                <div className="relative shrink-0">
                                  <UserAvatar avatarKey={person.avatarKey} name={person.name} size="md" />
                                  {person.isOnline && !currentUser.hideOnlineStatus && (
                                    <span
                                      className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                                      title="Online"
                                    />
                                  )}
                                </div>
                                <div className="min-w-0 space-y-1">
                                  <h4 className="font-display text-sm sm:text-base font-bold text-[#0E1F3D] leading-snug truncate">
                                    {person.fullName || person.name}
                                  </h4>
                                  <p className="text-xs font-bold leading-snug flex items-start gap-1 text-[#0E1F3D]">
                                    <GraduationCap className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
                                    <span className="break-words">{person.attendedBadge}</span>
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMemberMenuTarget({
                                      id: person.id,
                                      name: person.fullName || person.name,
                                      schoolName: person.schoolName,
                                      avatarKey: person.avatarKey,
                                      isFriend: friend,
                                    })
                                  }
                                  aria-label={`Options for ${person.name}`}
                                  className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:text-[#0E1F3D] hover:bg-slate-200/60 shrink-0"
                                >
                                  <MoreVertical className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDismissSuggestedPerson(person)}
                                  aria-label={`Remove ${person.name} from Friend Suggestions`}
                                  className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:text-[#0E1F3D] hover:bg-slate-200/60 shrink-0"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {restricted ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 pt-1">
                                <Lock className="w-3.5 h-3.5" /> POPIA Protected
                              </span>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                {friend ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      triggerHaptic(20);
                                      onConnectDiscoveryUser(person, true);
                                    }}
                                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform duration-100 active:scale-95"
                                  >
                                    <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                                    <span>Friends ✓</span>
                                  </button>
                                ) : incoming ? (
                                  <button
                                    type="button"
                                    disabled={Boolean(respondingRequestIds[incoming.id])}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleAcceptRequestTap(incoming.id);
                                    }}
                                    className="relative z-20 pointer-events-auto touch-manipulation cursor-pointer flex-1 min-h-[44px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] disabled:opacity-60 text-[#0E1F3D] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform duration-100 active:scale-95"
                                  >
                                    {respondingRequestIds[incoming.id] ? (
                                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                    ) : (
                                      <UserCheck className="w-4 h-4 shrink-0" />
                                    )}
                                    <span>
                                      {respondingRequestIds[incoming.id]
                                        ? 'Accepting...'
                                        : 'Accept Request'}
                                    </span>
                                  </button>
                                ) : sendingFriendIds[person.id] ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled
                                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold flex items-center justify-center gap-1.5 cursor-wait opacity-80 whitespace-nowrap"
                                    >
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0E1F3D] shrink-0" />
                                      <span>Sending...</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic(20);
                                        onConnectDiscoveryUser(person, true);
                                      }}
                                      className="min-h-[44px] px-3 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap transition-transform duration-100 active:scale-95"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                                      <span>Message</span>
                                    </button>
                                  </>
                                ) : sent ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled
                                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold flex items-center justify-center gap-1.5 cursor-default whitespace-nowrap"
                                    >
                                      <Check className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                      <span>Request Sent ✓</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic(20);
                                        onConnectDiscoveryUser(person, true);
                                      }}
                                      className="min-h-[44px] px-3 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap transition-transform duration-100 active:scale-95"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                                      <span>Message</span>
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void handleAddFriendTap(person)}
                                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-transform duration-100 active:scale-95 whitespace-nowrap"
                                    >
                                      <UserPlus className="w-4 h-4 text-[#D4AF37] shrink-0" />
                                      <span>Add Friend</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic(20);
                                        onConnectDiscoveryUser(person, true);
                                      }}
                                      className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1 transition-transform duration-100 active:scale-95 whitespace-nowrap"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5 text-[#0E1F3D] shrink-0" />
                                      <span>Message</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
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
                </div>
              </section>
            </div>
          );

          const inviteUnregisteredSection = (
            <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0E1F3D] flex items-center gap-2">
                    <Share2 className="w-5 h-5 text-[#D4AF37] shrink-0" />
                    <span>Invite to SchoolStage ({inviteToSchoolStage.length})</span>
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Contacts from your phonebook who have not registered on SchoolStage yet.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSyncPickContacts(true)}
                  disabled={syncingContacts}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#D4AF37] ${syncingContacts ? 'animate-spin' : ''}`}
                  />
                  <span>{hasSyncedContacts ? 'Re-sync Contacts' : 'Sync Phone Contacts'}</span>
                </button>
              </div>

              {inviteToSchoolStage.length === 0 ? (
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-5 text-center space-y-2.5">
                  <p className="text-xs sm:text-sm font-semibold text-slate-700">
                    {hasSyncedContacts
                      ? 'All your synced phone contacts are already on SchoolStage!'
                      : 'Tap "Sync Phone Contacts" to find contacts you can invite to SchoolStage.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleShareInviteGroups}
                    className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share Invite Link</span>
                  </button>
                </div>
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

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const inviteText = candidate.name
                              ? `Hi ${candidate.name}, ${INVITE_SHARE_MESSAGE}`
                              : INVITE_SHARE_MESSAGE;
                            if (supportsNativeShare) {
                              try {
                                await navigator.share({
                                  title: 'Join SchoolStage',
                                  text: inviteText,
                                  url: INVITE_URL,
                                });
                                return;
                              } catch {
                                // User cancelled or share failed — fall through to WhatsApp
                              }
                            }
                            const anchor = document.createElement('a');
                            anchor.href = buildWhatsAppInviteHref(candidate.phone, candidate.name);
                            anchor.target = '_blank';
                            anchor.rel = 'noopener noreferrer';
                            anchor.click();
                          }}
                          className="min-h-[44px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Share2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                          <span>Invite</span>
                        </button>
                        <a
                          href={buildSmsInviteHref(candidate.phone, candidate.name)}
                          className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                          title="Invite via SMS"
                        >
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>SMS</span>
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );

          const incomingFriendRequestsSection =
            pendingIncomingRequests.length > 0 ? (
              <section
                id="incoming-friend-requests-section"
                ref={incomingRequestsSectionRef}
                className={`relative z-20 pointer-events-auto scroll-mt-20 bg-white rounded-2xl border-2 p-4 sm:p-5 shadow-sm space-y-3 transition-all duration-300 ${
                  highlightIncomingRequests
                    ? 'border-[#D4AF37] ring-4 ring-[#D4AF37]/40 bg-amber-50/30'
                    : 'border-[#D4AF37]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
                      <UserPlus className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-[#0E1F3D] truncate">
                        Incoming Friend Requests ({pendingIncomingRequests.length})
                      </h2>
                      <p className="text-[11px] text-slate-600">
                        Accept or decline requests from SchoolStage members.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {pendingIncomingRequests.map((req) => {
                    const sender = registeredMembers.find((u) => u.id === req.fromUserId);
                    const senderDisplayName =
                      req.senderName || sender?.name || 'Member';
                    const senderDisplaySchool = req.senderSchool || sender?.schoolName || '';
                    const activeDecision = respondingRequestIds[req.id];
                    return (
                      <div
                        key={req.id}
                        className="relative z-10 py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar
                            avatarKey={sender?.photoUrl || sender?.avatarKey || 'gold'}
                            name={senderDisplayName}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#0E1F3D] truncate">
                              {senderDisplayName}
                            </p>
                            <p className="text-xs text-slate-600 truncate">
                              {senderDisplaySchool || 'Member'}
                              {req.createdAt ? ` · ${req.createdAt}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="relative z-30 pointer-events-auto flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(activeDecision)}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRespondRequestTap(req.id, 'accepted');
                            }}
                            className="relative z-30 pointer-events-auto touch-manipulation cursor-pointer flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 disabled:cursor-wait text-[#D4AF37] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform duration-100 active:scale-95"
                          >
                            {activeDecision === 'accepted' ? (
                              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            ) : (
                              <UserCheck className="w-4 h-4 shrink-0" />
                            )}
                            <span>{activeDecision === 'accepted' ? 'Accepting...' : 'Accept'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(activeDecision)}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRespondRequestTap(req.id, 'declined');
                            }}
                            className="relative z-30 pointer-events-auto touch-manipulation cursor-pointer flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 disabled:cursor-wait border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform duration-100 active:scale-95"
                          >
                            {activeDecision === 'declined' ? (
                              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            ) : (
                              <X className="w-4 h-4 shrink-0" />
                            )}
                            <span>{activeDecision === 'declined' ? 'Declining...' : 'Decline'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null;

          return (
            <div className="space-y-4">
              {incomingFriendRequestsSection}

              {/* Clean Friends Search Bar (Name & Surname Only) */}
              <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h1 className="font-display text-lg sm:text-xl font-bold text-[#0E1F3D]">
                      Friends
                    </h1>
                    <p className="text-xs text-slate-600">
                      Search registered members by Name and Surname or connect from Friend Suggestions.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {onOpenQr && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenQr('share')}
                          className="min-h-[44px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                        >
                          <QrCode className="w-4 h-4 shrink-0" />
                          <span>Share App QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenQr('scan')}
                          className="min-h-[44px] px-3.5 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                        >
                          <ScanLine className="w-4 h-4 text-[#0E1F3D] shrink-0" />
                          <span>Scan QR</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSyncPickContacts(true)}
                      disabled={syncingContacts}
                      className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 shadow-sm transition-colors whitespace-nowrap"
                    >
                      {syncingContacts ? (
                        <RefreshCw className="w-4 h-4 text-[#D4AF37] animate-spin shrink-0" />
                      ) : (
                        <Contact className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      )}
                      <span>
                        {syncingContacts ? 'Syncing Contacts…' : 'Sync Phone Contacts'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Global All-Users Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder="Search by Name and Surname..."
                    aria-label="Search by Name and Surname"
                    className="w-full min-h-[48px] pl-11 pr-11 rounded-full bg-[#F0F2F5] border border-slate-200 focus:border-[#1877F2] focus:bg-white focus:outline-none text-sm font-medium text-[#0E1F3D] shadow-inner"
                  />
                  {userSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setUserSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full text-slate-400 hover:text-[#0E1F3D]"
                      aria-label="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {combinedSearchError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-red-50 border-2 border-red-400 text-red-800 px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-2.5 shadow-sm"
                  >
                    <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
                    <span className="break-words">{combinedSearchError}</span>
                  </div>
                )}

                {!userSearchQuery.trim() && (
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#1877F2] bg-blue-50/70 border border-blue-200 rounded-xl px-3.5 py-2">
                    <span>
                      {loadingDirectUsers
                        ? 'Loading registered members on SchoolStage…'
                        : `${registeredMembers.length} registered members on SchoolStage`}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-600">
                      Live Firestore Directory
                    </span>
                  </div>
                )}

                {/* Recent Searches */}
                {recentSearches.length > 0 && !userSearchQuery.trim() && (
                  <div className="flex items-center gap-2 flex-wrap">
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

                {/* Secondary Tab Switch: Only visible when search bar is empty */}
                {!isSearchingNow && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-xl bg-[#F8FAFC] border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setFriendsFeedTab('suggestions')}
                      className={`min-h-[44px] px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        friendsFeedTab === 'suggestions'
                          ? 'bg-[#0E1F3D] text-[#D4AF37]'
                          : 'text-[#0E1F3D] hover:bg-white'
                      }`}
                    >
                      <Users className="w-4 h-4 shrink-0" />
                      <span>Friend Suggestions ({totalSuggestionsCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFriendsFeedTab('invite')}
                      className={`min-h-[44px] px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        friendsFeedTab === 'invite'
                          ? 'bg-[#0E1F3D] text-[#D4AF37]'
                          : 'text-[#0E1F3D] hover:bg-white'
                      }`}
                    >
                      <Share2 className="w-4 h-4 shrink-0" />
                      <span>Invite to SchoolStage ({inviteToSchoolStage.length})</span>
                    </button>
                  </div>
                )}
              </section>

              {isSearchingNow ? (
                searchPeopleSection
              ) : friendsFeedTab === 'invite' ? (
                inviteUnregisteredSection
              ) : (
                <>
                  {friendSuggestionsFeedSection}
                  {inviteUnregisteredSection}
                  {searchPeopleSection}
                </>
              )}
            </div>
          );
        })()}
      </div>

      {/* Create Group Modal */}
      {createGroupOpen && (
        <div className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl">
            <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-lg">Create Group Chat</h3>
                <p className="text-[11px] text-[#D4AF37]">You will be the sole Group Admin</p>
              </div>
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
                if (!newGroupName.trim() || uploadingGroupPhoto) return;
                await onCreateGroup(
                  newGroupName.trim(),
                  newGroupDesc.trim(),
                  selectedGroupMemberIds,
                  newGroupPhotoUrl || undefined
                );
                setNewGroupName('');
                setNewGroupDesc('');
                setNewGroupPhotoUrl('');
                setSelectedGroupMemberIds([]);
                setCreateGroupOpen(false);
                setSubTab('groups');
              }}
              className="p-5 space-y-4 max-h-[75vh] overflow-y-auto"
            >
              {/* Group Photo Uploader */}
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                <input
                  ref={groupPhotoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    if (file.size > 8 * 1024 * 1024) {
                      onToast('Group photo must be under 8 MB.');
                      return;
                    }
                    setUploadingGroupPhoto(true);
                    try {
                      const uploaded = await uploadMediaToCloud(
                        file,
                        file.type || 'image/jpeg',
                        file.name || 'group-photo.jpg'
                      );
                      setNewGroupPhotoUrl(uploaded);
                    } catch (err) {
                      onToast(
                        err instanceof Error ? err.message : 'Could not upload group photo.'
                      );
                    } finally {
                      setUploadingGroupPhoto(false);
                    }
                  }}
                />
                {newGroupPhotoUrl ? (
                  <img
                    src={newGroupPhotoUrl}
                    alt="Group preview"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-full object-cover border-2 border-[#D4AF37] shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-[#0E1F3D] text-[#D4AF37] flex items-center justify-center shrink-0">
                    <Camera className="w-6 h-6" />
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-xs font-bold text-[#0E1F3D]">Group Photo</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={uploadingGroupPhoto}
                      onClick={() => groupPhotoInputRef.current?.click()}
                      className="min-h-[36px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-[#0E1F3D]"
                    >
                      {uploadingGroupPhoto
                        ? 'Uploading…'
                        : newGroupPhotoUrl
                        ? 'Change Photo'
                        : 'Upload Group Photo'}
                    </button>
                    {newGroupPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setNewGroupPhotoUrl('')}
                        className="text-xs font-bold text-rose-700 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">Group Name</label>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Enter group name (e.g. Class of 2016 Reunion)"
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
                <p className="text-xs font-bold text-[#0E1F3D]">Select Initial Members</p>
                {registeredMembers.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No other registered members found yet. You can create the group now and add members later as Group Admin.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {registeredMembers.map((u) => {
                      const checked = selectedGroupMemberIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <UserAvatar avatarKey={u.avatarKey} name={u.name} size="xs" />
                            <span className="text-xs font-bold text-[#0E1F3D] truncate">{u.name}</span>
                          </div>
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
              <p className="text-[11px] text-slate-600 bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2">
                Only you (the group creator) are the <strong>Admin</strong> and can add or remove members.
              </p>
              <button
                type="submit"
                disabled={uploadingGroupPhoto}
                className="w-full min-h-[46px] rounded-xl bg-[#0E1F3D] text-white text-sm font-bold disabled:opacity-50"
              >
                {uploadingGroupPhoto ? 'Uploading Group Photo…' : 'Create Group'}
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
                  Search by Name and Surname, or sync Phone Contacts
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0E1F3D]">Search Registered Members</span>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={userSearchQuery}
                      onChange={(e) => setUserSearchQuery(e.target.value)}
                      placeholder="Search anyone by Name and Surname..."
                      aria-label="Search anyone by Name and Surname"
                      autoFocus
                      className="w-full min-h-[46px] pl-11 pr-10 rounded-full border border-slate-300 bg-[#F0F2F5] focus:bg-white focus:border-[#1877F2] focus:outline-none text-sm"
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
                    {combinedSearchError && (
                      <div
                        role="alert"
                        className="rounded-xl bg-red-50 border-2 border-red-400 text-red-800 px-3 py-2.5 text-xs font-bold flex items-center gap-2"
                      >
                        <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                        <span className="break-words">{combinedSearchError}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {effectiveSearchQuery
                          ? `Global Search Results (${displayedFindResults.length})`
                          : `${registeredMembers.length} registered members on SchoolStage`}
                      </p>
                      {(searchingUsers || loadingDirectUsers) && (
                        <span className="text-[11px] font-semibold text-slate-500">Searching…</span>
                      )}
                    </div>

                    {displayedFindResults.length === 0 ? (
                      combinedSearchError ? null : (
                        <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 text-center space-y-2">
                          <p className="text-xs font-bold text-[#0E1F3D]">
                            {effectiveSearchQuery
                              ? `No registered member matched “${effectiveSearchQuery}”.`
                              : 'No other registered members found yet.'}
                          </p>
                          <p className="text-[11px] text-slate-600">
                            Try another spelling, or invite them to join SchoolStage.
                          </p>
                          <button
                            type="button"
                            onClick={handleShareInviteGroups}
                            className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Invite Friend via WhatsApp</span>
                          </button>
                        </div>
                      )
                    ) : (
                      <div className="space-y-1.5">
                        {displayedFindResults.slice(0, 30).map((member) => {
                          const restricted = isPopiaBlockedDiscovery(member);
                          const displayFullName = member.fullName || member.displayName || member.name;
                          const schoolSubtitle = getPersonSchoolAndYearLabel(member);
                          const sent = hasPendingOutgoingRequest(member);
                          const friend = isExistingFriend(member);
                          return (
                            <div
                              key={member.id}
                              className="min-h-[56px] p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <UserAvatar
                                  avatarKey={member.photoUrl || member.avatarKey}
                                  name={displayFullName}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-[#0E1F3D] truncate">{displayFullName}</p>
                                  <p className="text-xs text-slate-600 truncate">{schoolSubtitle}</p>
                                </div>
                              </div>
                              {restricted ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 shrink-0">
                                  <Lock className="w-3 h-3" /> POPIA
                                </span>
                              ) : (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {friend ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic(20);
                                        handleStartNewChatWithUser(member);
                                      }}
                                      className="min-h-[38px] px-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold inline-flex items-center gap-1 transition-transform duration-100 active:scale-95"
                                    >
                                      <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                                      <span>Friends ✓</span>
                                    </button>
                                  ) : sendingFriendIds[member.id] ? (
                                    <button
                                      type="button"
                                      disabled
                                      className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold inline-flex items-center gap-1 cursor-wait opacity-80"
                                    >
                                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                      <span>Sending...</span>
                                    </button>
                                  ) : sent ? (
                                    <span className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold inline-flex items-center gap-1">
                                      <Check className="w-3.5 h-3.5 shrink-0" />
                                      <span>Request Sent ✓</span>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => void handleAddFriendTap(member)}
                                      className="min-h-[38px] px-2.5 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold inline-flex items-center gap-1 transition-transform duration-100 active:scale-95"
                                    >
                                      <UserPlus className="w-3.5 h-3.5" />
                                      <span>Add Friend</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      triggerHaptic(20);
                                      handleStartNewChatWithUser(member);
                                    }}
                                    className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1 transition-transform duration-100 active:scale-95"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    <span>Message</span>
                                  </button>
                                </div>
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
                  {myFriendsList.length > 0 && (
                    <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-[#F8FAFC] flex items-center justify-between">
                        <p className="text-xs font-bold text-[#0E1F3D] flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                          <span>My Friends ({myFriendsList.length})</span>
                        </p>
                      </div>
                      {myFriendsList.map((friend) => {
                        const displayName = friend.fullName || friend.name;
                        const online = isUserVisiblyOnline(friend);
                        return (
                          <button
                            key={`modal-my-friend-${friend.id}`}
                            type="button"
                            onClick={() => {
                              setNewChatModalOpen(false);
                              openFriendDirectChat(friend);
                            }}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-transform duration-100 active:scale-[0.99] touch-manipulation cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 pointer-events-none">
                              <div className="relative shrink-0">
                                <UserAvatar
                                  avatarKey={friend.avatarKey}
                                  name={displayName}
                                  size="sm"
                                />
                                <span
                                  className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white pointer-events-none ${
                                    online ? 'bg-emerald-500' : 'bg-slate-300'
                                  }`}
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#0E1F3D] truncate">
                                  {displayName}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {online ? 'Online' : friend.schoolName || 'Tap to chat'}
                                </p>
                              </div>
                            </div>
                            <span className="min-h-[34px] px-3 rounded-full bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 pointer-events-none">
                              <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                              <span>Chat</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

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
              <h3 className="font-display font-bold text-lg">Settings · Blocked Members</h3>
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
      {/* Delete Chat Confirmation Popup */}
      {deleteConfirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-chat-dialog-title"
          onClick={() => {
            if (!deletingChatRow) setDeleteConfirmTarget(null);
          }}
          className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-white rounded-3xl overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="p-5 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                <Trash2 className="w-5 h-5" />
              </div>
              <h3 id="delete-chat-dialog-title" className="font-display font-bold text-base text-[#0E1F3D]">
                Delete this chat?
              </h3>
              <p className="text-xs text-slate-500 leading-snug">
                Remove your conversation with{' '}
                <span className="font-semibold text-[#0E1F3D]">{deleteConfirmTarget.displayName}</span>
                ? This removes it directly from your chat list.
              </p>
            </div>
            <div className="px-4 pb-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={deletingChatRow}
                onClick={() => {
                  setDeleteConfirmTarget(null);
                  setSwipedChatRowKey(null);
                }}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingChatRow}
                onClick={async () => {
                  const target = deleteConfirmTarget;
                  if (!target) return;
                  setDeletingChatRow(true);
                  try {
                    const activeAuthUid = auth.currentUser?.uid || '';
                    if (target.kind === 'thread') {
                      if (activeAuthUid) {
                        await removeStaleChatRowFromFirestore({
                          chatId: target.id,
                          peerId: target.peerId && target.peerId !== activeAuthUid ? target.peerId : '',
                        });
                      }
                      if (currentUser.id) {
                        const cached = readCachedPrivateChats(currentUser.id);
                        saveCachedPrivateChats(
                          currentUser.id,
                          cached.filter((c) => c.id !== target.id)
                        );
                        if (target.peerId) {
                          const saved = readSavedFriends(currentUser.id);
                          writeSavedFriends(
                            currentUser.id,
                            saved.filter((f) => f.id !== target.peerId)
                          );
                        }
                      }
                      if (activeChatId === target.id) {
                        setActiveChatId(null);
                      }
                    } else {
                      if (activeAuthUid && target.peerId && target.peerId !== activeAuthUid) {
                        try {
                          await deleteDoc(doc(db, 'users', activeAuthUid, 'friends', target.peerId));
                        } catch (err) {
                          console.error('Failed to delete saved friend doc:', target.peerId, err);
                        }
                      }
                      if (currentUser.id && target.peerId) {
                        const saved = readSavedFriends(currentUser.id);
                        writeSavedFriends(
                          currentUser.id,
                          saved.filter((f) => f.id !== target.peerId)
                        );
                      }
                    }

                    setDeletedChatKeys((prev) => {
                      const next = new Set(prev);
                      next.add(target.rowKey);
                      if (target.peerId) {
                        next.add(`friend:${target.peerId}`);
                      }
                      return next;
                    });
                    setSwipedChatRowKey(null);
                    setDeleteConfirmTarget(null);
                    onToast('Chat deleted.');
                  } finally {
                    setDeletingChatRow(false);
                  }
                }}
                className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors disabled:opacity-60"
              >
                {deletingChatRow ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Member / Friend Options Sheet (Remove Friend / Block / Unblock) */}
      {memberMenuTarget && (() => {
        const isTargetBlocked = currentUser.blockedUserIds.includes(memberMenuTarget.id);
        return (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setMemberMenuTarget(null)}
            className="fixed inset-0 z-50 bg-[#0E1F3D]/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-xs bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl border border-slate-200 pb-safe"
            >
              <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center gap-3">
                <UserAvatar
                  avatarKey={memberMenuTarget.avatarKey || 'avatar-parent'}
                  name={memberMenuTarget.name}
                  size="sm"
                />
                <div className="min-w-0">
                  <h3 className="font-display font-bold text-sm text-[#0E1F3D] truncate">
                    {memberMenuTarget.name}
                  </h3>
                  {memberMenuTarget.schoolName && (
                    <p className="text-[11px] text-slate-500 truncate">
                      {memberMenuTarget.schoolName}
                    </p>
                  )}
                </div>
              </div>
              <div className="p-3 space-y-1.5">
                {onRemoveFriend && memberMenuTarget.isFriend && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = memberMenuTarget;
                      setMemberMenuTarget(null);
                      setRemoveFriendConfirmTarget({ id: target.id, name: target.name });
                    }}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold flex items-center gap-2.5"
                  >
                    <UserMinus className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Remove Friend</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const targetId = memberMenuTarget.id;
                    setMemberMenuTarget(null);
                    if (isTargetBlocked) {
                      void onUnblockUser(targetId);
                    } else {
                      void onBlockUser(targetId);
                    }
                  }}
                  className={`w-full min-h-[46px] px-4 rounded-xl text-xs font-bold flex items-center gap-2.5 ${
                    isTargetBlocked
                      ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                      : 'bg-rose-50 hover:bg-rose-100 text-rose-700'
                  }`}
                >
                  <Ban className="w-4 h-4 shrink-0" />
                  <span>{isTargetBlocked ? 'Unblock Member' : 'Block Member'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMemberMenuTarget(null)}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Remove Friend Confirmation Dialog */}
      {removeFriendConfirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-friend-dialog-title"
          onClick={() => {
            if (!removingFriendBusy) setRemoveFriendConfirmTarget(null);
          }}
          className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-white rounded-3xl overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="p-5 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                <UserMinus className="w-5 h-5" />
              </div>
              <h3
                id="remove-friend-dialog-title"
                className="font-display font-bold text-base text-[#0E1F3D]"
              >
                Remove friend?
              </h3>
              <p className="text-xs text-slate-500 leading-snug">
                Remove{' '}
                <span className="font-semibold text-[#0E1F3D]">
                  {removeFriendConfirmTarget.name}
                </span>{' '}
                from both of your friends lists? Your past chat history will be kept.
              </p>
            </div>
            <div className="px-4 pb-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={removingFriendBusy}
                onClick={() => setRemoveFriendConfirmTarget(null)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removingFriendBusy}
                onClick={async () => {
                  const target = removeFriendConfirmTarget;
                  if (!target || !onRemoveFriend) return;
                  setRemovingFriendBusy(true);
                  try {
                    await onRemoveFriend(target.id);
                    setRemoveFriendConfirmTarget(null);
                  } finally {
                    setRemovingFriendBusy(false);
                  }
                }}
                className="min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors disabled:opacity-60"
              >
                {removingFriendBusy ? 'Removing…' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
