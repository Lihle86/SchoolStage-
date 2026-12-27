import {browserLocalPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  auth,
  db,
  ensureAnonymousFirebaseAuth,
  firebaseWebPushVapidKey,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
  PUSH_WEBHOOK_URL,
  storage,
} from '../firebase';
import {
  type SavedFriendRecord,
  sortSavedFriendsNewestFirst,
} from '../utils/savedFriends';
import {
  clearAllUserLocalStorage,
  detectAndWipeLegacyOrAnonymousCache,
  isLegacyPlaceholderName,
} from '../utils/deviceSession';
import {
  clearSwAuthSession,
  clearSwAuthSessionIfLegacyOrAnonymous,
} from '../utils/swAuthBridge';
import {
  buildSearchKeywords,
  normalizeSearchToken,
} from '../utils/searchKeywords';

export async function autoConnectUserCloudSync(localProfile?: {
  id?: string;
  name?: string;
  handle?: string;
  role?: string;
}) {
  if (!isFirebaseConfigured) return null;

  const firebaseUser: User | null = auth.currentUser;
  if (!firebaseUser || firebaseUser.isAnonymous) return null;

  const uid = firebaseUser.uid;

  if (!firebaseUser.isAnonymous) {
    try {
      const userRef = doc(db, 'users', uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const existingData = snap.data() as Record<string, unknown>;
        const patch: Record<string, unknown> = {};
        const nextName = localProfile?.name ? clampStr(localProfile.name, 80) : '';
        const nextHandle = localProfile?.handle ? clampStr(localProfile.handle, 80) : '';
        if (nextName && nextName !== existingData.name) {
          patch.name = nextName;
        }
        if (nextHandle && nextHandle !== existingData.handle) {
          patch.handle = nextHandle;
        }
        if (Object.keys(patch).length > 0) {
          const resolvedForKeywords = resolveNameParts(
            nextName ||
              String(existingData.fullName || existingData.name || existingData.displayName || ''),
            typeof existingData.firstName === 'string' ? existingData.firstName : undefined,
            typeof (existingData.surname ?? existingData.lastName) === 'string'
              ? String(existingData.surname ?? existingData.lastName)
              : undefined
          );
          const keywordUsername =
            nextHandle ||
            String(existingData.username || existingData.handle || uid.slice(0, 8)).trim();
          patch.searchKeywords = buildSearchKeywords(
            resolvedForKeywords.firstName,
            resolvedForKeywords.surname,
            keywordUsername
          );
          patch.updatedAt = serverTimestamp();
          await updateDoc(userRef, patch);
        }
      }
    } catch {
      // Skip profile auto-update when doc is missing or rules require verified fields
    }
  }

  try {
    const supported = await isSupported();
    if (
      supported &&
      firebaseWebPushVapidKey &&
      'Notification' in window &&
      'serviceWorker' in navigator
    ) {
      const permission = Notification.permission;
      if (permission === 'granted') {
        const registration = await navigator.serviceWorker.ready;
        const messaging = getMessaging();
        const fcmToken = await getToken(messaging, {
          vapidKey: firebaseWebPushVapidKey,
          serviceWorkerRegistration: registration,
        });

        if (fcmToken) {
          await saveCloudUserFcmTokenDetailed(fcmToken, localProfile);
        }
      }
    }
  } catch (err) {
    console.warn('Push token sync skipped or blocked by browser:', err);
  }

  return uid;
}

export function initAutoCloudSyncListener(
  getLocalProfile?: () =>
    | { id?: string; name?: string; handle?: string; role?: string }
    | undefined
) {
  if (!isFirebaseConfigured) return () => {};
  return onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    const savedProfile = getLocalProfile ? getLocalProfile() : undefined;
    if (savedProfile) {
      await autoConnectUserCloudSync(savedProfile);
    }
  });
}
import type {
  CallType,
  ChatMessage,
  ContactRequest,
  DiscoveryUser,
  EducationEntry,
  EducationLevel,
  MatchedSchoolStageContact,
  MessageDeliveryStatus,
  OfficialPage,
  OfficialPageCategory,
  OfficialPagePost,
  OpportunityPostTag,
  OrganizationType,
  OutreachApplicationStatus,
  PrivateChatThread,
  SchoolInstitutionCategory,
  SchoolAttendedEntry,
  SchoolOutreachApplication,
  SchoolPartnershipCard,
  SchoolPartnershipInterest,
  StatusUpdate,
  TypingActivityStatus,
  UserProfile,
  YoungStarCreatorRelation,
  YoungStarPage,
  YoungStarTalentCategory,
  YoungStarVerificationStatus,
} from '../types';
import {
  DUPLICATE_PHONE_CHANGE_ERROR,
  DUPLICATE_PHONE_SIGNUP_ERROR,
  normalizePhonePlus27,
  STRICT_SA_PHONE_REGEX,
} from '../utils/phone';
import {
  canonicalEmailKey,
  canonicalPhoneMatchKey,
  deduplicateCanonicalPeople,
} from '../utils/canonicalIdentity';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const E164_GENERAL_REGEX = /^\+[1-9][0-9]{7,14}$/;

export interface CloudAuthState {
  authReady: boolean;
  firebaseUser: User | null;
}

export interface CloudPublicProfile extends DiscoveryUser {
  firebaseUid: string;
  schoolStageId: string;
  nameLower: string;
  schoolLower: string;
  hideOnlineStatus: boolean;
}

export interface CloudCallSignal {
  id: string;
  fromUid: string;
  toUid: string;
  callId: string;
  callType: CallType;
  targetType: 'private' | 'group';
  targetId: string;
  signalType: 'offer' | 'answer' | 'ice' | 'reject' | 'hangup';
  fromName: string;
  fromAvatarKey: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export type CloudCallStatus = 'ringing' | 'connected' | 'declined' | 'ended' | 'missed';

export interface CloudCallSession {
  callId: string;
  callerUid: string;
  calleeUid: string;
  participantUids: string[];
  threadId: string;
  callType: CallType;
  status: CloudCallStatus;
  callerName: string;
  callerAvatarKey: string;
  offer: RTCSessionDescriptionInit;
  answer?: RTCSessionDescriptionInit;
  createdAtMs: number;
}

function sanitizeSafeId(raw: string, fallback = 'member'): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return SAFE_ID_REGEX.test(cleaned) ? cleaned : fallback;
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidStrictE164(phone: string): boolean {
  if (!E164_GENERAL_REGEX.test(phone)) return false;
  if (phone.startsWith('+27')) {
    return STRICT_SA_PHONE_REGEX.test(phone);
  }
  return true;
}

function toCloudRole(role?: string): 'Public / Parent / Elder' | 'Verified Learner' {
  return role === 'Verified Learner' ? 'Verified Learner' : 'Public / Parent / Elder';
}

function sanitizeAvatarKey(avatarKey?: string): string {
  const val = clampStr(avatarKey, 2048);
  if (!val) return 'avatar-parent';
  // Prevent oversized inline base64 strings from breaking 2048-char limit
  if (val.startsWith('data:') && val.length > 2000) {
    return 'avatar-parent';
  }
  return val;
}

const VALID_EDU_LEVELS = new Set<EducationLevel>([
  'Primary',
  'Primary School',
  'High School',
  'Special Needs',
  'TVET',
  'College',
  'University',
  'University / Graduates',
]);

function normalizeEduLevel(val?: string): EducationLevel | '' {
  if (val && VALID_EDU_LEVELS.has(val as EducationLevel)) {
    return val as EducationLevel;
  }
  return '';
}

function normalizeSchoolToken(raw?: string): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/['’.,]/g, '').replace(/\s+/g, ' ');
}

function sanitizeEducationHistory(list?: EducationEntry[]): EducationEntry[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((e) => e && typeof (e.schoolName || e.institutionName) === 'string' && (e.schoolName || e.institutionName || '').trim())
    .slice(0, 10)
    .map((e) => {
      const schoolName = clampStr(e.schoolName || e.institutionName || '', 120);
      const startYear = clampStr((e.startYear || '').replace(/\D/g, ''), 4);
      const endYear = clampStr((e.endYear || '').replace(/\D/g, ''), 4);
      const year = clampStr((e.year || '').replace(/\D/g, ''), 4) || endYear || startYear;
      const entry: EducationEntry = {
        level: normalizeEduLevel(e.level) || 'High School',
        schoolName,
        institutionName: schoolName,
        institutionLower: normalizeSchoolToken(schoolName).slice(0, 120),
        year,
      };
      if (startYear) entry.startYear = startYear;
      if (endYear || year) entry.endYear = endYear || year;
      return entry;
    });
}

function sanitizeSchoolsAttended(
  educationHistory: EducationEntry[],
  rawSchools?: SchoolAttendedEntry[],
  fallbackSchoolName?: string,
  fallbackLevel?: EducationLevel | '',
  fallbackYear?: string
): SchoolAttendedEntry[] {
  const source: Array<{
    schoolName?: string;
    schoolNameLower?: string;
    institutionName?: string;
    institutionLower?: string;
    level?: EducationLevel;
    startYear?: string;
    endYear?: string;
    year?: string;
  }> =
    Array.isArray(rawSchools) && rawSchools.length > 0
      ? rawSchools
      : educationHistory;
  const out: SchoolAttendedEntry[] = [];
  const seen = new Set<string>();
  for (const item of source.slice(0, 10)) {
    const cleanSchool = clampStr(item.schoolName || item.institutionName || '', 120);
    if (!cleanSchool) continue;
    const schoolNameLower = normalizeSchoolToken(
      item.schoolNameLower || item.institutionLower || cleanSchool
    ).slice(0, 120);
    if (!schoolNameLower) continue;
    const startYear = clampStr((item.startYear || '').replace(/\D/g, ''), 4);
    const endYear = clampStr((item.endYear || item.year || '').replace(/\D/g, ''), 4);
    const key = `${schoolNameLower}|${startYear}|${endYear}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      schoolName: cleanSchool,
      schoolNameLower,
      level: normalizeEduLevel(item.level) || 'High School',
      startYear,
      endYear,
    });
  }
  if (out.length === 0 && fallbackSchoolName && fallbackSchoolName.trim()) {
    const cleanSchool = clampStr(fallbackSchoolName, 120);
    const schoolNameLower = normalizeSchoolToken(cleanSchool).slice(0, 120);
    if (schoolNameLower) {
      out.push({
        schoolName: cleanSchool,
        schoolNameLower,
        level: normalizeEduLevel(fallbackLevel) || 'High School',
        startYear: '',
        endYear: clampStr((fallbackYear || '').replace(/\D/g, ''), 4),
      });
    }
  }
  return out.slice(0, 10);
}

function isEmailLike(value?: string | null): boolean {
  if (!value) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function resolveNameParts(
  rawName?: string,
  rawFirstName?: string,
  rawSurname?: string,
  fallbackDisplay?: string | null
) {
  const cleanRawName = clampStr(rawName, 80);
  const explicitFirst = clampStr(rawFirstName, 60);
  const explicitSurname = clampStr(rawSurname, 60);
  const safeExplicitFirst = explicitFirst && !isEmailLike(explicitFirst) ? explicitFirst : '';
  const safeExplicitSurname = explicitSurname && !isEmailLike(explicitSurname) ? explicitSurname : '';
  const combinedFromParts = [safeExplicitFirst, safeExplicitSurname].filter(Boolean).join(' ').trim();
  const cleanFallback = clampStr(fallbackDisplay, 80);

  const nonEmailCandidate = [combinedFromParts, cleanRawName, cleanFallback].find(
    (candidate) => candidate && !isEmailLike(candidate)
  );
  const fullName = clampStr(
    nonEmailCandidate || cleanRawName || combinedFromParts || cleanFallback || '',
    80
  );
  const parts = fullName.split(/\s+/).filter(Boolean);
  const firstName = clampStr(safeExplicitFirst || (!isEmailLike(parts[0]) ? parts[0] : '') || fullName, 60);
  const surname = clampStr(
    safeExplicitSurname || (parts.length > 1 ? parts.slice(1).join(' ') : ''),
    60
  );
  return {
    fullName,
    firstName,
    surname,
    searchName: fullName.toLowerCase().slice(0, 80),
    searchFirstName: firstName.toLowerCase().slice(0, 60),
    searchSurname: surname.toLowerCase().slice(0, 60),
  };
}

function buildInstitutionLowers(
  schoolName: string,
  educationHistory: EducationEntry[]
): string[] {
  const set = new Set<string>();
  const primaryNorm = normalizeSchoolToken(schoolName);
  if (primaryNorm) set.add(primaryNorm.slice(0, 120));
  for (const item of educationHistory) {
    const norm = normalizeSchoolToken(item.institutionLower || item.schoolName);
    if (norm) set.add(norm.slice(0, 120));
  }
  return Array.from(set).slice(0, 10);
}

function mapDocToCloudPublicProfile(
  id: string,
  data: Record<string, unknown>
): CloudPublicProfile {
  const firstRaw = typeof data.firstName === 'string' ? data.firstName.trim() : '';
  const surRaw = typeof (data.surname ?? data.lastName) === 'string'
    ? String(data.surname ?? data.lastName).trim()
    : '';
  const combinedParts = [firstRaw, surRaw].filter(Boolean).join(' ').trim();
  const nameCandidates = [
    combinedParts,
    typeof data.displayName === 'string' ? data.displayName.trim() : '',
    typeof data.fullName === 'string' ? data.fullName.trim() : '',
    typeof data.name === 'string' ? data.name.trim() : '',
  ].filter(Boolean);
  const rawName =
    nameCandidates.find((c) => !isEmailLike(c)) || nameCandidates[0] || '';
  const resolved = resolveNameParts(
    rawName,
    firstRaw || undefined,
    surRaw || undefined,
    typeof data.displayName === 'string' ? data.displayName : undefined
  );
  const eduHistory = sanitizeEducationHistory(data.educationHistory as EducationEntry[]);
  const schoolName = data.schoolName ? String(data.schoolName) : undefined;
  const schoolsAttended = sanitizeSchoolsAttended(
    eduHistory,
    data.schoolsAttended as SchoolAttendedEntry[],
    schoolName,
    typeof data.educationLevel === 'string' ? normalizeEduLevel(data.educationLevel) : '',
    data.graduationYear ? String(data.graduationYear) : ''
  );
  const institutionLowers = Array.isArray(data.institutionLowers)
    ? data.institutionLowers
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => normalizeSchoolToken(s))
    : Array.from(
        new Set([
          ...buildInstitutionLowers(schoolName || '', eduHistory),
          ...schoolsAttended.map((s) => s.schoolNameLower),
        ])
      ).slice(0, 10);
  const docUid = typeof data.uid === 'string' && data.uid.trim() ? data.uid.trim() : id;
  const photoUrl =
    typeof data.photoUrl === 'string' && data.photoUrl.trim()
      ? data.photoUrl.trim()
      : typeof data.photoURL === 'string' && data.photoURL.trim()
      ? data.photoURL.trim()
      : undefined;
  const avatarKey = String(data.avatarKey || photoUrl || 'avatar-parent');
  const rawPhone =
    typeof (data.phoneNumber ?? data.normalizedPhone ?? data.phone) === 'string'
      ? String(data.phoneNumber ?? data.normalizedPhone ?? data.phone).trim()
      : '';

  return {
    id: docUid,
    uid: docUid,
    firebaseUid: docUid,
    schoolStageId: String(data.schoolStageId || docUid),
    name: resolved.fullName,
    fullName: resolved.fullName,
    displayName:
      typeof data.displayName === 'string' && !isEmailLike(data.displayName)
        ? data.displayName
        : resolved.fullName,
    firstName: resolved.firstName,
    surname: resolved.surname,
    lastName: typeof data.lastName === 'string' ? data.lastName : resolved.surname,
    nameLower: String(data.nameLower || resolved.searchName),
    searchName: String(data.searchName || data.nameLower || resolved.searchName),
    searchFirstName: String(data.searchFirstName || resolved.searchFirstName),
    searchSurname: String(data.searchSurname || resolved.searchSurname),
    fullNameLowercase: String(
      data.fullNameLowercase || resolved.searchName || resolved.fullName.toLowerCase()
    ),
    username: String(data.username || docUid.slice(0, 8)),
    phone: rawPhone || undefined,
    accountKind: data.accountKind === 'org' ? 'org' : 'public',
    role: (data.role as DiscoveryUser['role']) || 'Public / Parent / Elder',
    schoolName,
    schoolLower: String(data.schoolLower || normalizeSchoolToken(schoolName || '')),
    institutionLowers,
    educationLevel: normalizeEduLevel(
      typeof data.educationLevel === 'string' ? data.educationLevel : undefined
    ) || undefined,
    graduationYear: data.graduationYear ? String(data.graduationYear) : undefined,
    educationHistory: eduHistory,
    schoolsAttended,
    avatarKey,
    photoUrl,
    isCloudUser: true,
    isOnline: Boolean(data.isOnline),
    lastSeen: String(data.lastSeen || 'Last seen recently'),
    hideOnlineStatus: Boolean(data.hideOnlineStatus),
    email:
      typeof data.email === 'string' && data.email.trim().includes('@')
        ? data.email.trim().toLowerCase()
        : typeof data.recoveryEmail === 'string' && data.recoveryEmail.trim().includes('@')
        ? data.recoveryEmail.trim().toLowerCase()
        : undefined,
    lastSeenMs: Math.max(
      extractTimestampMs(data.lastSeenAt),
      extractTimestampMs(data.lastSeenMs),
      extractTimestampMs(data.lastSeen)
    ),
    updatedAtMs: Math.max(
      extractTimestampMs(data.updatedAt),
      extractTimestampMs(data.updatedAtMs),
      extractTimestampMs(data.createdAt)
    ),
  };
}

function extractTimestampMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (val && typeof val === 'object') {
    const rec = val as { toMillis?: () => number; seconds?: number };
    if (typeof rec.toMillis === 'function') {
      try {
        const ms = rec.toMillis();
        if (Number.isFinite(ms) && ms > 0) return ms;
      } catch {
        // ignore
      }
    }
    if (typeof rec.seconds === 'number' && Number.isFinite(rec.seconds) && rec.seconds > 0) {
      return rec.seconds * 1000;
    }
  }
  return 0;
}

export function deduplicateSearchUsers<T extends DiscoveryUser>(
  users: T[],
  excludeUid?: string,
  excludeMeta?: { email?: string; phone?: string }
): T[] {
  const authUid = (auth.currentUser?.uid || '').trim();
  const authEmail = (auth.currentUser?.email || '').trim().toLowerCase();
  const authPhone = (auth.currentUser?.phoneNumber || '').trim();
  return deduplicateCanonicalPeople(users, {
    excludeSelf: {
      uid: authUid || excludeUid,
      id: excludeUid || authUid,
      email: excludeMeta?.email || authEmail,
      phone: excludeMeta?.phone || authPhone,
    },
    excludeIds: [excludeUid, authUid].filter((id): id is string => Boolean(id && id.trim())),
    matchByNameFallback: true,
  });
}

export function makeCloudThreadId(uid1: string, uid2: string): string {
  return buildSharedChatId(uid1, uid2);
}

export async function hashPhoneE164(e164: string): Promise<string> {
  const normalized = normalizePhonePlus27(e164) || e164.trim();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function subscribeCloudAuth(cb: (state: CloudAuthState) => void): Unsubscribe {
  detectAndWipeLegacyOrAnonymousCache();
  void clearSwAuthSessionIfLegacyOrAnonymous();
  if (!isFirebaseConfigured) {
    clearAllUserLocalStorage();
    void clearSwAuthSession();
    cb({ authReady: true, firebaseUser: null });
    return () => {};
  }
  return onAuthStateChanged(auth, (firebaseUser) => {
    cb({ authReady: true, firebaseUser });
  });
}

export async function signInGoogleCloudSync(): Promise<{
  ok: boolean;
  user?: User;
  error?: string;
}> {
  if (!isFirebaseConfigured) {
    return {
      ok: false,
      error: 'Firebase config is missing. Check firebase-applet-config.json or VITE_FIREBASE_* keys.',
    };
  }
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return { ok: true, user: cred.user };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Google Sign-In cancelled.';
    if (message.includes('popup-closed-by-user') || message.includes('cancelled-popup-request')) {
      return { ok: false, error: 'Google sign-in popup was closed before completing.' };
    }
    if (message.includes('popup-blocked')) {
      return {
        ok: false,
        error: 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.',
      };
    }
    return { ok: false, error: message };
  }
}

export async function signOutGoogleCloudSync(): Promise<void> {
  if (!isFirebaseConfigured) return;
  try {
    await signOut(auth);
  } catch {
    // ignore transient signOut error
  }
}

function inferAudioExt(mimeType: string): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) return 'm4a';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
}

export async function uploadVoiceNoteToFirebaseStorage(
  blob: Blob,
  threadId: string,
  messageId: string,
  mimeType?: string
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!isFirebaseConfigured || !uid || !auth.currentUser?.emailVerified) {
    throw new Error('Sign in with Google Cloud Sync to store voice notes in Firebase Storage.');
  }
  if (!blob || blob.size === 0) {
    throw new Error('Recorded voice note is empty.');
  }
  const resolvedMime = mimeType || blob.type || 'audio/webm';
  const cleanContentType = resolvedMime.split(';')[0].trim().toLowerCase() || 'audio/webm';
  const ext = inferAudioExt(cleanContentType);
  const safeThreadId = sanitizeSafeId(threadId || uid, 'thread');
  const safeMessageId = sanitizeSafeId(messageId || `vn_${Date.now()}`, `vn_${Date.now()}`);
  const objectRef = ref(storage, `voiceNotes/${safeThreadId}/${safeMessageId}.${ext}`);
  await uploadBytes(objectRef, blob, {
    contentType: cleanContentType,
  });
  return await getDownloadURL(objectRef);
}

export async function uploadMediaToFirebaseStorage(
  dataUrlOrBlob: string | Blob,
  mimeType: string,
  fileName: string,
  folderPath?: string
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!isFirebaseConfigured || !uid || !auth.currentUser?.emailVerified) {
    throw new Error('Sign in with Google Cloud Sync to store media in Firebase Storage.');
  }
  let blob: Blob;
  if (typeof dataUrlOrBlob === 'string') {
    const res = await fetch(dataUrlOrBlob);
    blob = await res.blob();
  } else {
    blob = dataUrlOrBlob;
  }
  if (!blob || blob.size === 0) {
    throw new Error('Selected media file is empty.');
  }
  const safeName = (fileName || 'upload.bin').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const baseFolder = folderPath
    ? folderPath.replace(/[^a-zA-Z0-9_/-]/g, '_').replace(/^\/+|\/+$/g, '')
    : `schoolstage_media/${uid}`;
  const objectRef = ref(storage, `${baseFolder}/${Date.now()}_${safeName}`);
  await uploadBytes(objectRef, blob, {
    contentType: mimeType || blob.type || 'application/octet-stream',
  });
  return await getDownloadURL(objectRef);
}

export interface CloudPhoneAvailabilityResult {
  checked: boolean;
  available: boolean;
  normalizedPhone: string;
  takenByUid?: string;
  takenBySchoolStageId?: string;
  error?: string;
}

/**
 * Checks Cloud Firestore (`phoneRegistry/{normalizedPhone}`, `users` where `normalizedPhone === inputNormalizedPhone`,
 * and verified `registeredPhones`/`phone_lookup`) to enforce one SchoolStage account per phone number.
 */
export async function checkCloudPhoneAvailability(
  rawPhone: string,
  excludeOwnerUid?: string | null,
  excludeSchoolStageId?: string | null
): Promise<CloudPhoneAvailabilityResult> {
  const normalizedPhone = normalizePhonePlus27(rawPhone) || rawPhone.trim();
  if (!normalizedPhone || !isValidStrictE164(normalizedPhone)) {
    return { checked: false, available: false, normalizedPhone: '' };
  }
  const currentFbUser = auth.currentUser;
  const matchesExcludedOwner = (ownerUid?: string, schoolStageId?: string): boolean => {
    if (excludeOwnerUid && ownerUid && ownerUid === excludeOwnerUid) return true;
    if (excludeSchoolStageId && schoolStageId && schoolStageId === excludeSchoolStageId) return true;
    return false;
  };
  // 1. Instant lookup in lightweight phoneRegistry/{normalizedPhone} (works signed-out or signed-in)
  if (isFirebaseConfigured) {
    try {
      const registrySnap = await getDoc(doc(db, 'phoneRegistry', normalizedPhone));
      if (registrySnap.exists()) {
        const data = registrySnap.data();
        const ownerUid = typeof data.uid === 'string' ? data.uid : '';
        if (!matchesExcludedOwner(ownerUid, ownerUid)) {
          return {
            checked: true,
            available: false,
            normalizedPhone,
            takenByUid: ownerUid || undefined,
            error: DUPLICATE_PHONE_SIGNUP_ERROR,
          };
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `phoneRegistry/${normalizedPhone}`);
    }
  }

  if (!isFirebaseConfigured || !currentFbUser) {
    return { checked: isFirebaseConfigured, available: true, normalizedPhone };
  }

  // 2. Query 'users' collection directly where normalizedPhone or phoneNumber === inputNormalizedPhone
  try {
    const [normSnap, phoneNumSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), where('normalizedPhone', '==', normalizedPhone), limit(5))),
      getDocs(query(collection(db, 'users'), where('phoneNumber', '==', normalizedPhone), limit(5))),
    ]);
    for (const userDoc of [...normSnap.docs, ...phoneNumSnap.docs]) {
      const data = userDoc.data();
      const ownerUid = typeof data.uid === 'string' && data.uid ? data.uid : userDoc.id;
      const schoolStageId = typeof data.schoolStageId === 'string' ? data.schoolStageId : '';
      if (!matchesExcludedOwner(ownerUid, schoolStageId)) {
        return {
          checked: true,
          available: false,
          normalizedPhone,
          takenByUid: ownerUid || undefined,
          takenBySchoolStageId: schoolStageId || undefined,
          error: DUPLICATE_PHONE_SIGNUP_ERROR,
        };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }

  // 3. Verified collections fallback (`registeredPhones` and `phone_lookup`)
  if (currentFbUser.emailVerified) {
    try {
      const regRef = doc(db, 'registeredPhones', normalizedPhone);
      const regSnap = await getDoc(regRef);
      if (regSnap.exists()) {
        const data = regSnap.data();
        const ownerUid = typeof data.ownerUid === 'string' ? data.ownerUid : '';
        const schoolStageId = typeof data.schoolStageId === 'string' ? data.schoolStageId : '';
        if (!matchesExcludedOwner(ownerUid, schoolStageId)) {
          return {
            checked: true,
            available: false,
            normalizedPhone,
            takenByUid: ownerUid || undefined,
            takenBySchoolStageId: schoolStageId || undefined,
            error: DUPLICATE_PHONE_SIGNUP_ERROR,
          };
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `registeredPhones/${normalizedPhone}`);
    }

    const phoneHash = await hashPhoneE164(normalizedPhone);
    try {
      const lookupSnap = await getDoc(doc(db, 'phone_lookup', phoneHash));
      if (lookupSnap.exists()) {
        const data = lookupSnap.data();
        const ownerUid = typeof data.uid === 'string' ? data.uid : '';
        const schoolStageId = typeof data.schoolStageId === 'string' ? data.schoolStageId : '';
        if (!matchesExcludedOwner(ownerUid, schoolStageId)) {
          return {
            checked: true,
            available: false,
            normalizedPhone,
            takenByUid: ownerUid || undefined,
            takenBySchoolStageId: schoolStageId || undefined,
            error: DUPLICATE_PHONE_SIGNUP_ERROR,
          };
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `phone_lookup/${phoneHash}`);
    }
  }

  return { checked: true, available: true, normalizedPhone };
}

export function buildSyntheticPhoneAuthEmail(rawPhone: string): string {
  const normalizedPhone = normalizePhonePlus27(rawPhone) || rawPhone.trim();
  return `${normalizedPhone}@schoolstages.org`.toLowerCase();
}

export function formatFirebaseEmailAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return DUPLICATE_PHONE_SIGNUP_ERROR;
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Phone number / email or password did not match. Try again or tap "Forgot Password?".';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Could not complete sign-in with cloud auth. Please try again.';
    default: {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not complete sign-in. Please try again.';
      return msg;
    }
  }
}

export interface CloudPhoneAuthLookup {
  exists: boolean;
  normalizedPhone: string;
  uid?: string;
  authEmail?: string;
  recoveryEmail?: string;
}

export async function lookupCloudPhoneAuthRecord(
  rawPhone: string
): Promise<CloudPhoneAuthLookup> {
  const normalizedPhone = normalizePhonePlus27(rawPhone) || rawPhone.trim();
  if (!normalizedPhone || !isValidStrictE164(normalizedPhone)) {
    return { exists: false, normalizedPhone: '' };
  }

  if (isFirebaseConfigured) {
    try {
      const snap = await getDoc(doc(db, 'phoneRegistry', normalizedPhone));
      if (snap.exists()) {
        const data = snap.data();
        const uid = typeof data.uid === 'string' ? data.uid : undefined;
        const recoveryEmail =
          typeof data.recoveryEmail === 'string' ? data.recoveryEmail.trim().toLowerCase() : '';
        const authEmail =
          typeof data.authEmail === 'string' && data.authEmail.trim()
            ? data.authEmail.trim().toLowerCase()
            : recoveryEmail || buildSyntheticPhoneAuthEmail(normalizedPhone);
        return {
          exists: true,
          normalizedPhone,
          uid,
          authEmail,
          recoveryEmail: recoveryEmail && !recoveryEmail.endsWith('@schoolstages.org') ? recoveryEmail : '',
        };
      }
    } catch {
      // Fall back to server lookup below if needed
    }

    if (auth.currentUser) {
      try {
        const [normSnap, phoneNumSnap] = await Promise.all([
          getDocs(query(collection(db, 'users'), where('normalizedPhone', '==', normalizedPhone), limit(3))),
          getDocs(query(collection(db, 'users'), where('phoneNumber', '==', normalizedPhone), limit(3))),
        ]);
        const found = [...normSnap.docs, ...phoneNumSnap.docs][0];
        if (found) {
          const data = found.data();
          const recoveryEmail =
            typeof data.recoveryEmail === 'string' && data.recoveryEmail.trim()
              ? data.recoveryEmail.trim().toLowerCase()
              : typeof data.email === 'string' && !data.email.endsWith('@schoolstages.org')
              ? data.email.trim().toLowerCase()
              : '';
          const authEmail =
            typeof data.authEmail === 'string' && data.authEmail.trim()
              ? data.authEmail.trim().toLowerCase()
              : recoveryEmail || buildSyntheticPhoneAuthEmail(normalizedPhone);
          return {
            exists: true,
            normalizedPhone,
            uid: typeof data.uid === 'string' ? data.uid : found.id,
            authEmail,
            recoveryEmail,
          };
        }
      } catch {
        // ignore and try server fallback
      }
    }
  }

  try {
    const res = await fetch(`/api/auth/lookup-phone?phone=${encodeURIComponent(normalizedPhone)}`);
    if (res.ok) {
      const data = (await res.json()) as {
        registered?: boolean;
        authEmail?: string;
        recoveryEmail?: string;
      };
      if (data.registered) {
        return {
          exists: true,
          normalizedPhone,
          authEmail: data.authEmail || buildSyntheticPhoneAuthEmail(normalizedPhone),
          recoveryEmail: data.recoveryEmail || '',
        };
      }
    }
  } catch {
    // ignore offline errors
  }

  return { exists: false, normalizedPhone };
}

const DUPLICATE_ACCOUNT_ERROR =
  'An account with these details already exists. Please log in.';
const REAL_NAME_WORD_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ]{2,}$/;

function isPlaceholderMemberValue(val: string | undefined | null): boolean {
  const clean = (val || '').trim().toLowerCase();
  return !clean || clean === 'member' || clean === 'schoolstage member' || clean === 'unknown';
}

function validateRealFullNameParts(
  firstName: string | undefined | null,
  surname: string | undefined | null
): { ok: boolean; error?: string } {
  const f = (firstName || '').trim();
  const s = (surname || '').trim();
  const combined = `${f} ${s}`.trim();
  const words = combined.split(/\s+/).filter(Boolean);
  if (
    isPlaceholderMemberValue(f) ||
    isPlaceholderMemberValue(s) ||
    words.length < 2 ||
    !words.every((w) => REAL_NAME_WORD_REGEX.test(w))
  ) {
    return {
      ok: false,
      error:
        'Please enter your real First Name and Surname (minimum 2 words, letters only, at least 2 letters each).',
    };
  }
  return { ok: true };
}

async function checkDuplicateAccountInUsers(
  normalizedPhone: string,
  realEmail: string,
  excludeUid?: string
): Promise<boolean> {
  const queries: Promise<{ docs: Array<{ id: string; data: () => Record<string, unknown> }> }>[] = [];
  if (normalizedPhone && isValidStrictE164(normalizedPhone)) {
    queries.push(
      getDocs(query(collection(db, 'users'), where('normalizedPhone', '==', normalizedPhone), limit(5))),
      getDocs(query(collection(db, 'users'), where('phoneNumber', '==', normalizedPhone), limit(5))),
      getDocs(query(collection(db, 'users'), where('phone', '==', normalizedPhone), limit(5)))
    );
  }
  if (realEmail) {
    const cleanEmail = realEmail.trim().toLowerCase();
    queries.push(
      getDocs(query(collection(db, 'users'), where('email', '==', cleanEmail), limit(5))),
      getDocs(query(collection(db, 'users'), where('recoveryEmail', '==', cleanEmail), limit(5))),
      getDocs(query(collection(db, 'users'), where('authEmail', '==', cleanEmail), limit(5)))
    );
  }
  if (queries.length === 0) return false;
  const settled = await Promise.allSettled(queries);
  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    for (const d of result.value.docs) {
      const data = d.data();
      const ownerUid = typeof data.uid === 'string' && data.uid ? data.uid : d.id;
      if (!excludeUid || ownerUid !== excludeUid) {
        return true;
      }
    }
  }
  return false;
}

const PENDING_PROFILE_KEY_PREFIX = 'schoolstage_pending_profile_';

function stripUndefinedFields<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out as T;
}

function mergeCloudProfileDocs(
  priv: Record<string, unknown> | null,
  pub: Record<string, unknown> | null,
  pending: UserProfile | null,
  fbUser: User,
  uid: string
): { profileData: Record<string, unknown> | null; hasSavedProfile: boolean } {
  const hasCloudDoc = Boolean(priv || pub);
  const pickStr = (...vals: unknown[]): string => {
    for (const v of vals) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  };
  const pickRealName = (...vals: unknown[]): string => {
    for (const v of vals) {
      if (typeof v === 'string') {
        const clean = v.trim();
        if (clean && !isEmailLike(clean) && !isPlaceholderMemberValue(clean)) {
          return clean;
        }
      }
    }
    return '';
  };
  const hasAuthDisplayName = Boolean(
    fbUser.displayName &&
      fbUser.displayName.trim() &&
      !isEmailLike(fbUser.displayName) &&
      !isPlaceholderMemberValue(fbUser.displayName)
  );

  if (!hasCloudDoc && !pending && !hasAuthDisplayName) {
    return { profileData: null, hasSavedProfile: false };
  }

  const base: Record<string, unknown> = {
    ...(pub || {}),
    ...(priv || {}),
  };
  const combinedFromParts = [
    pickRealName(priv?.firstName, pub?.firstName, pending?.firstName),
    pickRealName(priv?.surname, priv?.lastName, pub?.surname, pending?.surname),
  ]
    .filter(Boolean)
    .join(' ')
    .trim();
  const fullName =
    pickRealName(
      priv?.fullName,
      priv?.displayName,
      priv?.name,
      pub?.fullName,
      pub?.name,
      combinedFromParts,
      pending?.fullName,
      pending?.name,
      fbUser.displayName
    ) ||
    pickStr(
      priv?.fullName,
      priv?.name,
      pub?.fullName,
      pub?.name,
      pending?.fullName,
      pending?.name,
      fbUser.displayName
    );
  const nameParts = fullName && !isEmailLike(fullName) ? fullName.split(/\s+/).filter(Boolean) : [];
  const firstName =
    pickRealName(priv?.firstName, pub?.firstName, pending?.firstName) ||
    (nameParts.length > 0 ? nameParts[0] : '');
  const surname =
    pickRealName(priv?.surname, priv?.lastName, pub?.surname, pending?.surname) ||
    (nameParts.length > 1 ? nameParts.slice(1).join(' ') : '');

  const rawEduHistory =
    Array.isArray(priv?.educationHistory) && priv.educationHistory.length > 0
      ? priv.educationHistory
      : Array.isArray(pub?.educationHistory) && pub.educationHistory.length > 0
      ? pub.educationHistory
      : pending?.educationHistory || [];
  const rawSchoolsAttended =
    Array.isArray(priv?.schoolsAttended) && priv.schoolsAttended.length > 0
      ? priv.schoolsAttended
      : Array.isArray(pub?.schoolsAttended) && pub.schoolsAttended.length > 0
      ? pub.schoolsAttended
      : pending?.schoolsAttended || [];
  const schoolName = pickStr(priv?.schoolName, pub?.schoolName, pending?.schoolName);
  const educationLevel = pickStr(
    priv?.educationLevel,
    pub?.educationLevel,
    pending?.educationLevel
  );
  const graduationYear = pickStr(
    priv?.graduationYear,
    pub?.graduationYear,
    pending?.graduationYear
  );
  const phone = pickStr(
    priv?.normalizedPhone,
    priv?.phoneNumber,
    priv?.phone,
    pending?.normalizedPhone,
    pending?.phoneNumber,
    pending?.phone
  );
  const email = pickStr(priv?.recoveryEmail, priv?.email, pending?.recoveryEmail, pending?.email);
  const username = pickStr(priv?.username, pub?.username, pending?.username);
  const avatarKey = pickStr(priv?.photoUrl, pub?.photoUrl, priv?.avatarKey, pub?.avatarKey, pending?.avatarKey) || 'avatar-parent';
  const photoUrl = pickStr(priv?.photoUrl, pub?.photoUrl, pending?.photoUrl);
  const coverPhotoUrl = pickStr(priv?.coverPhotoUrl, pub?.coverPhotoUrl, pending?.coverPhotoUrl);
  const bio =
    typeof priv?.bio === 'string'
      ? priv.bio
      : typeof pub?.bio === 'string'
      ? pub.bio
      : typeof pending?.bio === 'string'
      ? pending.bio
      : '';

  const merged: Record<string, unknown> = {
    ...base,
    uid,
    firstName,
    surname,
    name: fullName || pickStr(base.name),
    fullName: fullName || pickStr(base.fullName, base.name),
    displayName: fullName || pickStr(base.displayName, base.name),
    schoolName,
    ...(educationLevel ? { educationLevel } : {}),
    ...(graduationYear ? { graduationYear } : {}),
    educationHistory: rawEduHistory,
    schoolsAttended: rawSchoolsAttended,
    phone,
    normalizedPhone: phone,
    phoneNumber: phone,
    email,
    ...(username ? { username } : {}),
    avatarKey,
    ...(photoUrl ? { photoUrl } : {}),
    ...(coverPhotoUrl ? { coverPhotoUrl } : {}),
    ...(bio ? { bio } : {}),
    verified: Boolean(fbUser.emailVerified || priv?.verified === true),
  };

  const hasSavedProfile = Boolean(hasCloudDoc || hasAuthDisplayName);
  return { profileData: merged, hasSavedProfile };
}

function savePendingCloudProfile(uid: string, profile: Partial<UserProfile>): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const clean = stripUndefinedFields(profile as Record<string, unknown>);
    window.localStorage.setItem(
      `${PENDING_PROFILE_KEY_PREFIX}${sanitizeSafeId(uid)}`,
      JSON.stringify(clean)
    );
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function readPendingCloudProfile(uid: string): UserProfile | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(
      `${PENDING_PROFILE_KEY_PREFIX}${sanitizeSafeId(uid)}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    if (!parsed || typeof parsed !== 'object') return null;
    const firstName = typeof parsed.firstName === 'string' ? parsed.firstName.trim() : '';
    const surname = typeof parsed.surname === 'string' ? parsed.surname.trim() : '';
    const fullName =
      typeof parsed.fullName === 'string' && parsed.fullName.trim()
        ? parsed.fullName.trim()
        : typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim()
        : `${firstName} ${surname}`.trim();
    return {
      id: typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id.trim() : uid,
      name: fullName,
      fullName,
      displayName: fullName,
      firstName,
      surname,
      username: typeof parsed.username === 'string' ? parsed.username.trim() : undefined,
      accountKind: parsed.accountKind === 'org' ? 'org' : 'public',
      role: parsed.role === 'Verified Learner' ? 'Verified Learner' : 'Public / Parent / Elder',
      phone: typeof parsed.phone === 'string' ? parsed.phone.trim() : '',
      normalizedPhone:
        typeof parsed.normalizedPhone === 'string' ? parsed.normalizedPhone.trim() : undefined,
      phoneNumber: typeof parsed.phoneNumber === 'string' ? parsed.phoneNumber.trim() : undefined,
      phoneVerified: Boolean(parsed.phoneVerified),
      verified: Boolean(parsed.verified),
      email: typeof parsed.email === 'string' ? parsed.email.trim() : undefined,
      authEmail: typeof parsed.authEmail === 'string' ? parsed.authEmail.trim() : undefined,
      recoveryEmail:
        typeof parsed.recoveryEmail === 'string' ? parsed.recoveryEmail.trim() : undefined,
      verifiedOrgEmail:
        typeof parsed.verifiedOrgEmail === 'string' ? parsed.verifiedOrgEmail.trim() : undefined,
      organizationCode:
        typeof parsed.organizationCode === 'string' ? parsed.organizationCode.trim() : undefined,
      organizationName:
        typeof parsed.organizationName === 'string' ? parsed.organizationName.trim() : undefined,
      organizationType: parsed.organizationType,
      schoolName: typeof parsed.schoolName === 'string' ? parsed.schoolName.trim() : '',
      educationLevel: normalizeEduLevel(parsed.educationLevel) || undefined,
      graduationYear:
        typeof parsed.graduationYear === 'string' ? parsed.graduationYear.trim() : undefined,
      educationHistory: sanitizeEducationHistory(parsed.educationHistory),
      schoolsAttended: sanitizeSchoolsAttended(
        sanitizeEducationHistory(parsed.educationHistory),
        parsed.schoolsAttended,
        typeof parsed.schoolName === 'string' ? parsed.schoolName : '',
        normalizeEduLevel(parsed.educationLevel) || '',
        typeof parsed.graduationYear === 'string' ? parsed.graduationYear : ''
      ),
      avatarKey: sanitizeAvatarKey(parsed.avatarKey),
      photoUrl: typeof parsed.photoUrl === 'string' ? parsed.photoUrl.trim() : undefined,
      coverPhotoUrl:
        typeof parsed.coverPhotoUrl === 'string' ? parsed.coverPhotoUrl.trim() : undefined,
      bio: typeof parsed.bio === 'string' ? parsed.bio : undefined,
      isOnline: parsed.isOnline !== false,
      lastSeen: typeof parsed.lastSeen === 'string' ? parsed.lastSeen : 'Online',
      hideOnlineStatus: Boolean(parsed.hideOnlineStatus),
      followedSchoolIds: Array.isArray(parsed.followedSchoolIds) ? parsed.followedSchoolIds : [],
      followedPartnerIds: Array.isArray(parsed.followedPartnerIds) ? parsed.followedPartnerIds : [],
      acceptedContactIds: Array.isArray(parsed.acceptedContactIds) ? parsed.acceptedContactIds : [],
      blockedUserIds: Array.isArray(parsed.blockedUserIds) ? parsed.blockedUserIds : [],
      inviteCode:
        typeof parsed.inviteCode === 'string' && parsed.inviteCode.trim()
          ? parsed.inviteCode.trim()
          : `SS-${(firstName || 'USER').toUpperCase().slice(0, 5)}`,
    };
  } catch {
    return null;
  }
}

function clearPendingCloudProfile(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(`${PENDING_PROFILE_KEY_PREFIX}${sanitizeSafeId(uid)}`);
  } catch {
    // Ignore storage removal errors
  }
}

export async function registerCloudAccountWithPhoneAndPassword(input: {
  firstName: string;
  surname: string;
  username?: string;
  phone?: string;
  recoveryEmail?: string;
  password: string;
  schoolName: string;
  educationLevel?: EducationLevel;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
}): Promise<
  | {
      ok: true;
      user: User;
      idToken: string;
      normalizedPhone: string;
      authEmail: string;
      recoveryEmail: string;
      verificationEmailSent: boolean;
    }
  | {
      ok: false;
      alreadyRegistered?: boolean;
      errorCode?: string;
      error: string;
    }
> {
  if (!isFirebaseConfigured) {
    return {
      ok: false,
      errorCode: 'not-configured',
      error: 'Could not reach cloud sign-up.',
    };
  }

  const trimmedFirst = clampStr((input.firstName || '').trim(), 60);
  const trimmedSurname = clampStr((input.surname || '').trim(), 60);
  const trimmedSchool = clampStr((input.schoolName || '').trim(), 120);
  if (
    isPlaceholderMemberValue(trimmedFirst) ||
    isPlaceholderMemberValue(trimmedSurname) ||
    isPlaceholderMemberValue(trimmedSchool)
  ) {
    return {
      ok: false,
      error: 'Please enter your First Name, Surname, and School before signing up.',
    };
  }

  const nameValidation = validateRealFullNameParts(trimmedFirst, trimmedSurname);
  if (!nameValidation.ok) {
    return {
      ok: false,
      error: nameValidation.error || 'Please enter your real First Name and Surname (letters only).',
    };
  }

  const rawPhone = (input.phone || '').trim();
  const normalizedPhone = rawPhone ? normalizePhonePlus27(rawPhone) || rawPhone : '';
  const hasValidPhone = Boolean(normalizedPhone && isValidStrictE164(normalizedPhone));
  if (rawPhone && !hasValidPhone) {
    return {
      ok: false,
      error: 'Please enter a valid South African phone number (e.g. 0821234567 -> +27821234567).',
    };
  }

  const recoveryEmail = (input.recoveryEmail || '').trim().toLowerCase();
  const realRecoveryEmail =
    recoveryEmail && !recoveryEmail.endsWith('@schoolstages.org') ? recoveryEmail : '';
  if (!realRecoveryEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(realRecoveryEmail)) {
    return {
      ok: false,
      error: 'Please enter a valid email address.',
    };
  }

  const password = (input.password || '').trim();
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }

  const authEmail = realRecoveryEmail;

  // 1a. If already signed in, pre-check Firestore `users` collection directly before creating account
  if (auth.currentUser) {
    const duplicatePreCheck = await checkDuplicateAccountInUsers(
      hasValidPhone ? normalizedPhone : '',
      realRecoveryEmail
    );
    if (duplicatePreCheck) {
      return {
        ok: false,
        alreadyRegistered: true,
        error: DUPLICATE_ACCOUNT_ERROR,
      };
    }
  }

  // 1b. Pre-check phoneRegistry/{normalizedPhone} before creating Auth account if phone provided
  if (hasValidPhone) {
    const existingPhone = await lookupCloudPhoneAuthRecord(normalizedPhone);
    if (existingPhone.exists) {
      return {
        ok: false,
        alreadyRegistered: true,
        error: DUPLICATE_ACCOUNT_ERROR,
      };
    }
  }

  try {
    await setPersistence(auth, browserLocalPersistence).catch(() => {});
    const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
    const fbUser = cred.user;

    // 2. Now authenticated: enforce duplicate check on `users` for normalized +27 phone OR email
    try {
      const hasDuplicate = await checkDuplicateAccountInUsers(
        hasValidPhone ? normalizedPhone : '',
        realRecoveryEmail,
        fbUser.uid
      );
      if (hasDuplicate) {
        await deleteUser(fbUser).catch(() => signOut(auth).catch(() => {}));
        return {
          ok: false,
          alreadyRegistered: true,
          error: DUPLICATE_ACCOUNT_ERROR,
        };
      }
    } catch {
      // Proceed safely if query fails transiently
    }

    // 3. Save real name directly to Firebase Auth displayName
    const uid = sanitizeSafeId(fbUser.uid);
    const fullName = clampStr(`${trimmedFirst} ${trimmedSurname}`.trim(), 80);
    if (fullName) {
      await updateProfile(fbUser, { displayName: fullName }).catch(() => {});
    }

    // 4. Automatically trigger Firebase email verification for real emails
    let verificationEmailSent = false;
    if (realRecoveryEmail) {
      try {
        await sendEmailVerification(fbUser);
        verificationEmailSent = true;
      } catch {
        verificationEmailSent = false;
      }
    }

    // 5. Save pending profile locally first so nothing is lost if cloud write is retried
    const educationHistory = sanitizeEducationHistory(input.educationHistory);
    const primaryEdu = educationHistory[0];
    const educationLevel = normalizeEduLevel(input.educationLevel || primaryEdu?.level) || undefined;
    const graduationYear = clampStr(
      input.graduationYear || primaryEdu?.endYear || primaryEdu?.year || '',
      8
    );
    const schoolsAttended = sanitizeSchoolsAttended(
      educationHistory,
      undefined,
      trimmedSchool,
      educationLevel || '',
      graduationYear
    );
    const cleanUsername =
      input.username && input.username.trim()
        ? clampStr(input.username.trim(), 60)
        : clampStr(`${trimmedFirst}${trimmedSurname}`.replace(/[^a-zA-Z0-9]/g, '').toLowerCase(), 60) ||
          uid.slice(0, 12);

    const pendingProfile: UserProfile = {
      id: uid,
      firstName: trimmedFirst,
      surname: trimmedSurname,
      name: fullName,
      fullName,
      displayName: fullName,
      username: cleanUsername,
      accountKind: 'public',
      role: 'Public / Parent / Elder',
      phone: hasValidPhone ? normalizedPhone : '',
      normalizedPhone: hasValidPhone ? normalizedPhone : '',
      phoneNumber: hasValidPhone ? normalizedPhone : '',
      phoneVerified: false,
      verified: Boolean(fbUser.emailVerified),
      email: clampStr(realRecoveryEmail || authEmail, 120),
      authEmail: clampStr(authEmail, 160),
      recoveryEmail: clampStr(realRecoveryEmail, 160),
      schoolName: trimmedSchool,
      educationLevel,
      graduationYear: graduationYear || undefined,
      educationHistory,
      schoolsAttended,
      avatarKey: 'avatar-parent',
      isOnline: true,
      lastSeen: 'Online',
      hideOnlineStatus: false,
      followedSchoolIds: [],
      followedPartnerIds: [],
      acceptedContactIds: [],
      blockedUserIds: [],
      inviteCode: `SS-${(trimmedFirst || 'USER').toUpperCase().slice(0, 5)}`,
    };
    savePendingCloudProfile(uid, pendingProfile);

    // 6. Immediately persist the real profile to users/{uid} and public_profiles/{uid}
    const syncRes = await syncMemberProfileToCloud(pendingProfile, fbUser);
    if (!syncRes.error && !syncRes.phoneConflict && !syncRes.deferred && fbUser.emailVerified) {
      clearPendingCloudProfile(uid);
    }

    const idToken = await fbUser.getIdToken(true);
    return {
      ok: true,
      user: fbUser,
      idToken,
      normalizedPhone: hasValidPhone ? normalizedPhone : '',
      authEmail,
      recoveryEmail: realRecoveryEmail,
      verificationEmailSent,
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    return {
      ok: false,
      alreadyRegistered: code === 'auth/email-already-in-use',
      errorCode: code || 'unknown',
      error:
        code === 'auth/email-already-in-use'
          ? DUPLICATE_ACCOUNT_ERROR
          : formatFirebaseEmailAuthError(err),
    };
  }
}

export async function refreshCloudEmailVerificationStatus(): Promise<{
  ok: boolean;
  emailVerified: boolean;
  user?: User;
  idToken?: string;
  profileData?: Record<string, unknown> | null;
  error?: string;
}> {
  if (!isFirebaseConfigured || !auth.currentUser) {
    return {
      ok: false,
      emailVerified: false,
      error: 'Please sign in again to check your email verification status.',
    };
  }
  try {
    await auth.currentUser.reload();
    const fbUser = auth.currentUser;
    const idToken = await fbUser.getIdToken(true);
    const uid = sanitizeSafeId(fbUser.uid);
    let privData: Record<string, unknown> | null = null;
    let pubData: Record<string, unknown> | null = null;
    const pendingProfile = readPendingCloudProfile(uid);

    if (fbUser.emailVerified && !fbUser.isAnonymous) {
      const [initialPrivSnap, initialPubSnap] = await Promise.all([
        getDoc(doc(db, 'users', uid)).catch(() => null),
        getDoc(doc(db, 'public_profiles', uid)).catch(() => null),
      ]);
      privData = initialPrivSnap?.exists() ? (initialPrivSnap.data() as Record<string, unknown>) : null;
      pubData = initialPubSnap?.exists() ? (initialPubSnap.data() as Record<string, unknown>) : null;

      if (pendingProfile) {
        const shouldSyncPending =
          !privData ||
          !pubData ||
          (!String(privData.schoolName || '').trim() && Boolean(pendingProfile.schoolName)) ||
          pendingProfile.id === uid;
        if (shouldSyncPending) {
          const syncRes = await syncMemberProfileToCloud(
            { ...pendingProfile, verified: true },
            fbUser
          );
          if (!syncRes.error && !syncRes.phoneConflict && !syncRes.deferred) {
            clearPendingCloudProfile(uid);
          }
          const [refreshedPrivSnap, refreshedPubSnap] = await Promise.all([
            getDoc(doc(db, 'users', uid)).catch(() => null),
            getDoc(doc(db, 'public_profiles', uid)).catch(() => null),
          ]);
          if (refreshedPrivSnap?.exists()) {
            privData = refreshedPrivSnap.data() as Record<string, unknown>;
          }
          if (refreshedPubSnap?.exists()) {
            pubData = refreshedPubSnap.data() as Record<string, unknown>;
          }
        } else {
          clearPendingCloudProfile(uid);
        }
      } else if (privData && privData.verified !== true) {
        try {
          await updateDoc(doc(db, 'users', uid), {
            verified: true,
            updatedAt: serverTimestamp(),
          });
          privData = { ...privData, verified: true };
        } catch {
          // ignore if doc hasn't propagated yet; App sync effect will retry cleanly
        }
      }
    }

    const { profileData } = mergeCloudProfileDocs(privData, pubData, pendingProfile, fbUser, uid);
    return {
      ok: true,
      emailVerified: Boolean(fbUser.emailVerified),
      user: fbUser,
      idToken,
      profileData,
    };
  } catch {
    return {
      ok: false,
      emailVerified: false,
      error: 'Could not refresh verification status. Please check your connection and try again.',
    };
  }
}

export async function resendCloudVerificationEmail(): Promise<{ ok: boolean; message: string }> {
  if (!isFirebaseConfigured || !auth.currentUser) {
    return { ok: false, message: 'Please sign in first to resend the verification email.' };
  }
  const email = (auth.currentUser.email || '').trim().toLowerCase();
  if (!email || email.endsWith('@schoolstages.org')) {
    return { ok: false, message: 'No real email address is attached to this account.' };
  }
  try {
    await sendEmailVerification(auth.currentUser);
    return { ok: true, message: `Verification email resent to ${email}. Check your inbox and spam folder.` };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/too-many-requests') {
      return { ok: false, message: 'Too many requests. Please wait a minute before resending.' };
    }
    return { ok: false, message: 'Could not resend verification email. Please try again shortly.' };
  }
}

export async function updateCloudMemberNameFields(input: {
  firstName: string;
  surname: string;
  schoolName?: string;
}): Promise<{ ok: boolean; fullName?: string; error?: string }> {
  const trimmedFirst = clampStr((input.firstName || '').trim(), 60);
  const trimmedSurname = clampStr((input.surname || '').trim(), 60);
  const trimmedSchool = clampStr((input.schoolName || '').trim(), 120);
  const nameValidation = validateRealFullNameParts(trimmedFirst, trimmedSurname);
  if (!nameValidation.ok) {
    return {
      ok: false,
      error: nameValidation.error || 'Please enter your real First Name and Surname (letters only).',
    };
  }
  const fullName = clampStr(`${trimmedFirst} ${trimmedSurname}`.trim(), 80);
  if (!isFirebaseConfigured || !auth.currentUser) {
    return { ok: true, fullName };
  }
  try {
    await auth.currentUser.reload();
  } catch {
    // proceed with current auth state if reload fails transiently
  }
  const activeUser = auth.currentUser;
  const uid = sanitizeSafeId(activeUser.uid);

  // Always update local pending profile so Complete Your Profile succeeds cleanly before email verification
  const existingPending = readPendingCloudProfile(uid);
  const mergedPending: Partial<UserProfile> = {
    ...(existingPending || { id: uid, role: 'Public / Parent / Elder', phone: '' }),
    firstName: trimmedFirst,
    surname: trimmedSurname,
    name: fullName,
    fullName,
    displayName: fullName,
    ...(trimmedSchool ? { schoolName: trimmedSchool } : {}),
  };
  savePendingCloudProfile(uid, mergedPending);

  if (activeUser.isAnonymous) {
    return { ok: false, error: 'Please sign in with a real account to update your name.' };
  }

  // Keep Firebase Auth displayName synchronized with real First Name + Surname
  if (fullName) {
    await updateProfile(activeUser, { displayName: fullName }).catch(() => {});
  }

  const userRef = doc(db, 'users', uid);
  try {
    const existingSnap = await getDoc(userRef);
    const existingData = existingSnap.exists()
      ? (existingSnap.data() as Record<string, unknown>)
      : {};
    const existingUsername = String(
      existingData.username || existingData.handle || uid.slice(0, 8)
    ).trim();
    const searchKeywords = buildSearchKeywords(
      trimmedFirst,
      trimmedSurname,
      existingUsername
    );
    const namePatch: Record<string, unknown> = {
      firstName: trimmedFirst,
      surname: trimmedSurname,
      lastName: trimmedSurname,
      name: fullName,
      fullName,
      displayName: fullName,
      searchName: fullName.toLowerCase(),
      searchFirstName: trimmedFirst.toLowerCase(),
      searchSurname: trimmedSurname.toLowerCase(),
      fullNameLowercase: fullName.toLowerCase().slice(0, 120),
      searchKeywords,
      ...(trimmedSchool ? { schoolName: trimmedSchool } : {}),
      updatedAt: serverTimestamp(),
    };
    if (!existingSnap.exists()) {
      await setDoc(
        userRef,
        stripUndefinedFields({
          uid,
          schoolStageId: uid,
          email: clampStr(activeUser.email || '', 120),
          schoolName: trimmedSchool,
          phone: '',
          normalizedPhone: '',
          phoneNumber: '',
          phoneVerified: false,
          verified: true,
          avatarKey: 'avatar-parent',
          ...namePatch,
          createdAt: serverTimestamp(),
        })
      );
    } else {
      await setDoc(userRef, stripUndefinedFields(namePatch), { merge: true });
    }
    const pubRef = doc(db, 'public_profiles', uid);
    await setDoc(
      pubRef,
      stripUndefinedFields({
        uid,
        name: fullName,
        fullName,
        firstName: trimmedFirst,
        surname: trimmedSurname,
        nameLower: fullName.toLowerCase(),
        searchName: fullName.toLowerCase(),
        searchFirstName: trimmedFirst.toLowerCase(),
        searchSurname: trimmedSurname.toLowerCase(),
        ...(trimmedSchool
          ? {
              schoolName: trimmedSchool,
              schoolLower: normalizeSchoolToken(trimmedSchool).slice(0, 120),
            }
          : {}),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    ).catch(() => {});
    clearPendingCloudProfile(uid);
    return { ok: true, fullName };
  } catch {
    return { ok: false, error: 'Could not save your profile right now. Please try again.' };
  }
}

export async function signInCloudWithPhoneOrEmail(
  identifier: string,
  password: string
): Promise<
  | {
      ok: true;
      user: User;
      idToken: string;
      authEmail: string;
      normalizedPhone: string;
      profileData: Record<string, unknown> | null;
      hasSavedProfile?: boolean;
    }
  | {
      ok: false;
      errorCode?: string;
      error: string;
    }
> {
  if (!isFirebaseConfigured) {
    return {
      ok: false,
      errorCode: 'not-configured',
      error: 'Could not reach cloud sign-in.',
    };
  }
  const cleanId = (identifier || '').trim();
  const cleanPass = (password || '').trim();
  if (!cleanId || !cleanPass) {
    return { ok: false, error: 'Enter your phone number or email address and password.' };
  }

  let authEmail = '';
  let normalizedPhone = '';
  if (cleanId.includes('@')) {
    authEmail = cleanId.toLowerCase();
  } else {
    normalizedPhone = normalizePhonePlus27(cleanId) || '';
    if (!normalizedPhone || !isValidStrictE164(normalizedPhone)) {
      return {
        ok: false,
        error: 'Enter a valid South African phone number (e.g. 0821234567) or email address.',
      };
    }
    const lookup = await lookupCloudPhoneAuthRecord(normalizedPhone);
    authEmail = lookup.authEmail || buildSyntheticPhoneAuthEmail(normalizedPhone);
  }

  try {
    await setPersistence(auth, browserLocalPersistence).catch(() => {});
    const cred = await signInWithEmailAndPassword(auth, authEmail, cleanPass);
    let fbUser = cred.user;
    try {
      await fbUser.reload();
      fbUser = auth.currentUser || cred.user;
    } catch {
      // continue with existing user object
    }
    const idToken = await fbUser.getIdToken(true);
    const uid = sanitizeSafeId(fbUser.uid);
    const pendingProfile = readPendingCloudProfile(uid);
    let privData: Record<string, unknown> | null = null;
    let pubData: Record<string, unknown> | null = null;

    if (fbUser.emailVerified && !fbUser.isAnonymous) {
      // Read both users/{uid} and public_profiles/{uid} first so existing returning profiles are never overwritten
      const [userSnap, pubSnap] = await Promise.all([
        getDoc(doc(db, 'users', uid)).catch(() => null),
        getDoc(doc(db, 'public_profiles', uid)).catch(() => null),
      ]);
      privData = userSnap?.exists() ? (userSnap.data() as Record<string, unknown>) : null;
      pubData = pubSnap?.exists() ? (pubSnap.data() as Record<string, unknown>) : null;

      if (pendingProfile) {
        const shouldSyncPending =
          !privData ||
          !pubData ||
          (!String(privData.schoolName || '').trim() && Boolean(pendingProfile.schoolName));
        if (shouldSyncPending) {
          const syncRes = await syncMemberProfileToCloud(
            { ...pendingProfile, verified: true },
            fbUser
          );
          if (!syncRes.error && !syncRes.phoneConflict && !syncRes.deferred) {
            clearPendingCloudProfile(uid);
          }
          const [refreshedUserSnap, refreshedPubSnap] = await Promise.all([
            getDoc(doc(db, 'users', uid)).catch(() => null),
            getDoc(doc(db, 'public_profiles', uid)).catch(() => null),
          ]);
          if (refreshedUserSnap?.exists()) {
            privData = refreshedUserSnap.data() as Record<string, unknown>;
          }
          if (refreshedPubSnap?.exists()) {
            pubData = refreshedPubSnap.data() as Record<string, unknown>;
          }
        } else {
          // Existing verified cloud profile already present; discard stale local pending profile
          clearPendingCloudProfile(uid);
        }
      }
    }

    const { profileData, hasSavedProfile } = mergeCloudProfileDocs(
      privData,
      pubData,
      pendingProfile,
      fbUser,
      uid
    );
    if (!normalizedPhone && profileData) {
      const pRaw = String(
        profileData.normalizedPhone || profileData.phoneNumber || profileData.phone || ''
      );
      if (pRaw) {
        normalizedPhone = normalizePhonePlus27(pRaw) || pRaw;
      }
    }
    return {
      ok: true,
      user: fbUser,
      idToken,
      authEmail,
      normalizedPhone,
      profileData,
      hasSavedProfile,
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    return {
      ok: false,
      errorCode: code || 'unknown',
      error: formatFirebaseEmailAuthError(err),
    };
  }
}

export async function sendCloudFreePasswordReset(
  identifier: string
): Promise<{ ok: boolean; message: string; errorCode?: string; recoveryEmail?: string }> {
  if (!isFirebaseConfigured) {
    return { ok: false, message: 'Firebase Authentication is not configured on this app.' };
  }
  const cleanId = (identifier || '').trim();
  if (!cleanId) {
    return { ok: false, message: 'Please enter your registered email address.' };
  }

  let targetEmail = '';
  if (cleanId.includes('@')) {
    const lowerEmail = cleanId.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lowerEmail) || lowerEmail.endsWith('@schoolstages.org')) {
      return {
        ok: false,
        errorCode: 'auth/invalid-email',
        message: 'Please enter a valid email address (auth/invalid-email).',
      };
    }
    targetEmail = lowerEmail;
  } else {
    const normalizedPhone = normalizePhonePlus27(cleanId) || '';
    if (!normalizedPhone || !isValidStrictE164(normalizedPhone)) {
      return {
        ok: false,
        errorCode: 'auth/invalid-email',
        message: 'Please enter a valid email address or South African phone number (e.g. 0821234567).',
      };
    }
    const lookup = await lookupCloudPhoneAuthRecord(normalizedPhone);
    if (!lookup.exists) {
      return {
        ok: false,
        message: 'No account was found for that phone number. Please enter your registered email address instead.',
      };
    }
    const resolvedRecovery = (lookup.recoveryEmail || '').trim().toLowerCase();
    if (
      !resolvedRecovery ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resolvedRecovery) ||
      resolvedRecovery.endsWith('@schoolstages.org')
    ) {
      return {
        ok: false,
        message:
          'No valid recovery email is linked to this phone number. Please enter your email address directly.',
      };
    }
    targetEmail = resolvedRecovery;
  }

  try {
    await sendPasswordResetEmail(auth, targetEmail.trim());
    return {
      ok: true,
      recoveryEmail: targetEmail.trim(),
      message: `Password reset email sent to ${targetEmail.trim()}. Please check your Inbox and Spam/Junk folder.`,
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const rawMsg =
      err instanceof Error && err.message
        ? err.message
        : 'Could not send password reset email.';
    const friendly = code ? formatFirebaseEmailAuthError(err) : rawMsg;
    const messageWithCode =
      code && !friendly.includes(code) ? `${friendly} (${code})` : friendly;
    return {
      ok: false,
      errorCode: code || 'unknown',
      message: messageWithCode,
    };
  }
}

export async function hashPinOrPasswordForCloud(pinOrPassword: string): Promise<string> {
  const secret = (pinOrPassword || '').trim();
  const encoder = new TextEncoder();
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const toHex = (bytes: Uint8Array) =>
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  return `pbkdf2$100000$${toHex(saltBytes)}$${toHex(new Uint8Array(derivedBits))}`;
}

/**
 * Stores a salted PBKDF2-SHA256 pinOrPasswordHash in the strictly owner-only
 * `users/{uid}/security/credentials` subcollection so it is never readable by other users.
 */
export async function saveCloudSecurityPinHash(
  firebaseUser: User,
  pinOrPassword: string
): Promise<void> {
  if (!isFirebaseConfigured || !firebaseUser?.uid) return;
  const trimmed = (pinOrPassword || '').trim();
  if (trimmed.length < 4) return;
  const uid = sanitizeSafeId(firebaseUser.uid);
  const hash = await hashPinOrPasswordForCloud(trimmed);
  try {
    await setDoc(doc(db, 'users', uid, 'security', 'credentials'), {
      pinOrPasswordHash: hash,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/security/credentials`);
  }
}

/**
 * Syncs the active SchoolStage member profile, owner-only PII record, unique
 * `registeredPhones/{normalizedPhone}` claim, and hashed `+27XXXXXXXXX` lookup index
 * into Firestore in strict schema compliance.
 */
export async function syncMemberProfileToCloud(
  profile: UserProfile,
  firebaseUser: User
): Promise<{ phoneConflict?: boolean; deferred?: boolean; error?: string }> {
  if (!isFirebaseConfigured || !firebaseUser) return {};

  // Reload auth user so request.auth.token.email_verified is up to date before saving
  const prevEmailVerified = Boolean(firebaseUser.emailVerified);
  let activeAuthUser: User = auth.currentUser || firebaseUser;
  try {
    await activeAuthUser.reload();
    activeAuthUser = auth.currentUser || firebaseUser;
    if (activeAuthUser.emailVerified && !prevEmailVerified) {
      await activeAuthUser.getIdToken(true);
    }
  } catch {
    // Continue with existing auth state if reload fails transiently (e.g., offline)
  }

  // Never write member profiles or claim phoneRegistry under anonymous push-token sessions
  if (activeAuthUser.isAnonymous) return {};

  // Wait for email verification before writing users/{uid}, public_profiles/{uid}, or phoneRegistry
  if (!activeAuthUser.emailVerified) {
    savePendingCloudProfile(activeAuthUser.uid, profile);
    return { deferred: true };
  }

  const uid = sanitizeSafeId(activeAuthUser.uid);
  const nameMeta = resolveNameParts(
    profile.fullName || profile.displayName || profile.name,
    profile.firstName,
    profile.surname,
    activeAuthUser.displayName
  );
  const name = nameMeta.fullName;
  const nameLower = nameMeta.searchName;
  const username = clampStr(
    profile.username || name.toLowerCase().replace(/[^a-z0-9_]/g, '') || uid.slice(0, 12),
    60
  );
  const educationHistory = sanitizeEducationHistory(profile.educationHistory);
  const primaryEdu = educationHistory[0];
  const schoolName = clampStr(
    profile.schoolName || profile.organizationName || primaryEdu?.schoolName || '',
    120
  );
  const schoolLower = normalizeSchoolToken(schoolName).slice(0, 120);
  const educationLevel = normalizeEduLevel(profile.educationLevel || primaryEdu?.level) || '';
  const graduationYear = clampStr(profile.graduationYear || primaryEdu?.endYear || primaryEdu?.year || '', 8);
  const schoolsAttended = sanitizeSchoolsAttended(
    educationHistory,
    profile.schoolsAttended,
    schoolName,
    educationLevel,
    graduationYear
  );
  const institutionLowers = Array.from(
    new Set([
      ...buildInstitutionLowers(schoolName, educationHistory),
      ...schoolsAttended.map((s) => s.schoolNameLower),
    ])
  ).slice(0, 10);
  const avatarKey = sanitizeAvatarKey(profile.avatarKey);
  const sanitizedPhotoUrl =
    typeof profile.photoUrl === 'string' &&
    profile.photoUrl.trim() &&
    !(profile.photoUrl.trim().startsWith('data:') && profile.photoUrl.trim().length > 2000)
      ? clampStr(profile.photoUrl.trim(), 2048)
      : '';
  const sanitizedCoverPhotoUrl =
    typeof profile.coverPhotoUrl === 'string' &&
    profile.coverPhotoUrl.trim() &&
    !(profile.coverPhotoUrl.trim().startsWith('data:') && profile.coverPhotoUrl.trim().length > 2000)
      ? clampStr(profile.coverPhotoUrl.trim(), 2048)
      : '';
  const sanitizedBio = typeof profile.bio === 'string' ? clampStr(profile.bio, 1500) : undefined;
  const schoolStageId = sanitizeSafeId(profile.id || uid, uid);
  const rawOrgCode = clampStr(profile.organizationCode || '', 40);
  const rawOrgType = profile.organizationType;
  const validOrgType =
    rawOrgType === 'School' ||
    rawOrgType === 'Company' ||
    rawOrgType === 'University / College'
      ? rawOrgType
      : undefined;
  const rawOrgName = clampStr(profile.organizationName || '', 120);
  const rawOrgEmailDomain =
    typeof profile.verifiedOrgEmail === 'string' && profile.verifiedOrgEmail.includes('@')
      ? profile.verifiedOrgEmail.split('@').pop() || ''
      : '';
  const rawVerifiedDomain = clampStr(rawOrgEmailDomain.trim().toLowerCase(), 255);
  const authEmailLower = (activeAuthUser.email || '').trim().toLowerCase();
  const hasValidOrgFields = Boolean(
    rawOrgCode.length >= 3 &&
      validOrgType &&
      rawOrgName.length >= 1 &&
      /^[a-z0-9.-]{3,255}$/.test(rawVerifiedDomain) &&
      authEmailLower.endsWith(`@${rawVerifiedDomain}`)
  );
  const accountKind: 'public' | 'org' =
    profile.accountKind === 'org' && hasValidOrgFields ? 'org' : 'public';
  const cloudRole = toCloudRole(profile.role);
  const lastSeen =
    clampStr(
      profile.hideOnlineStatus
        ? 'Status hidden'
        : profile.isOnline
        ? 'Online'
        : profile.lastSeen || 'Online',
      60
    ) || 'Online';

  const publicRef = doc(db, 'public_profiles', uid);
  const privateRef = doc(db, 'users', uid);

  const canWritePublicProfile = !activeAuthUser.isAnonymous;
  const canWriteVerifiedCollections = Boolean(activeAuthUser.emailVerified);
  let existingPublic = false;
  let existingPublicData: Record<string, unknown> | null = null;
  if (canWritePublicProfile) {
    try {
      const snap = await getDoc(publicRef);
      existingPublic = snap.exists();
      if (snap.exists()) {
        existingPublicData = snap.data() as Record<string, unknown>;
      }
    } catch (error) {
      console.warn('Could not read public profile before sync:', error);
      return { error: 'Could not reach Cloud Firestore right now. Please try again.' };
    }
  }

  let existingPrivate = false;
  let existingPrivateData: Record<string, unknown> | null = null;
  let previousPhone = '';
  let existingPhoneVerified = false;
  let existingPhoneNumber = '';
  try {
    const snap = await getDoc(privateRef);
    existingPrivate = snap.exists();
    if (snap.exists()) {
      const prevData = snap.data() as Record<string, unknown>;
      existingPrivateData = prevData;
      const prevRaw = prevData?.phoneNumber || prevData?.normalizedPhone || prevData?.phone;
      if (typeof prevRaw === 'string') {
        previousPhone = normalizePhonePlus27(prevRaw) || prevRaw.trim();
      }
      existingPhoneVerified = Boolean(prevData?.phoneVerified);
      existingPhoneNumber =
        typeof prevData?.phoneNumber === 'string' ? prevData.phoneNumber.trim() : '';
    }
  } catch (error) {
    console.warn('Could not read private user profile before sync:', error);
    return { error: 'Could not reach Cloud Firestore right now. Please try again.' };
  }

  // Preserve existing saved cloud profile values if incoming fields are blank/placeholder
  // (prevents new-device sign-in from overwriting saved schools or names before hydration)
  const existingCombinedName =
    typeof existingPrivateData?.fullName === 'string' && existingPrivateData.fullName.trim()
      ? existingPrivateData.fullName.trim()
      : typeof existingPrivateData?.name === 'string' && existingPrivateData.name.trim()
      ? existingPrivateData.name.trim()
      : typeof existingPublicData?.fullName === 'string' && existingPublicData.fullName.trim()
      ? existingPublicData.fullName.trim()
      : typeof existingPublicData?.name === 'string' && existingPublicData.name.trim()
      ? existingPublicData.name.trim()
      : '';
  const effectiveNameMeta =
    isPlaceholderMemberValue(name) && existingCombinedName && !isPlaceholderMemberValue(existingCombinedName)
      ? resolveNameParts(
          existingCombinedName,
          typeof (existingPrivateData?.firstName ?? existingPublicData?.firstName) === 'string'
            ? String(existingPrivateData?.firstName ?? existingPublicData?.firstName)
            : undefined,
          typeof (existingPrivateData?.surname ?? existingPublicData?.surname) === 'string'
            ? String(existingPrivateData?.surname ?? existingPublicData?.surname)
            : undefined,
          activeAuthUser.displayName
        )
      : nameMeta;
  const effectiveName = effectiveNameMeta.fullName;
  const effectiveNameLower = effectiveNameMeta.searchName;
  const existingEduHistory = sanitizeEducationHistory(
    (existingPrivateData?.educationHistory || existingPublicData?.educationHistory) as
      | EducationEntry[]
      | undefined
  );
  const effectiveEducationHistory =
    educationHistory.length > 0 ? educationHistory : existingEduHistory;
  const effectivePrimaryEdu = effectiveEducationHistory[0];
  const existingSchoolName = clampStr(
    String(existingPrivateData?.schoolName || existingPublicData?.schoolName || ''),
    120
  );
  const effectiveSchoolName =
    schoolName ||
    existingSchoolName ||
    clampStr(effectivePrimaryEdu?.schoolName || '', 120);
  const effectiveSchoolLower = normalizeSchoolToken(effectiveSchoolName).slice(0, 120);
  const effectiveEducationLevel =
    educationLevel ||
    normalizeEduLevel(
      String(existingPrivateData?.educationLevel || existingPublicData?.educationLevel || effectivePrimaryEdu?.level || '')
    ) ||
    '';
  const effectiveGraduationYear =
    graduationYear ||
    clampStr(
      String(
        existingPrivateData?.graduationYear ||
          existingPublicData?.graduationYear ||
          effectivePrimaryEdu?.endYear ||
          effectivePrimaryEdu?.year ||
          ''
      ),
      8
    );
  const existingSchoolsAttended = sanitizeSchoolsAttended(
    existingEduHistory,
    (existingPrivateData?.schoolsAttended || existingPublicData?.schoolsAttended) as
      | SchoolAttendedEntry[]
      | undefined,
    existingSchoolName,
    effectiveEducationLevel,
    effectiveGraduationYear
  );
  const effectiveSchoolsAttended =
    schoolsAttended.length > 0 ? schoolsAttended : existingSchoolsAttended;
  const effectiveInstitutionLowers = Array.from(
    new Set([
      ...buildInstitutionLowers(effectiveSchoolName, effectiveEducationHistory),
      ...effectiveSchoolsAttended.map((s) => s.schoolNameLower),
    ])
  ).slice(0, 10);
  const effectiveUsername =
    clampStr(
      profile.username ||
        String(existingPrivateData?.username || existingPublicData?.username || '') ||
        effectiveName.toLowerCase().replace(/[^a-z0-9_]/g, '') ||
        uid.slice(0, 12),
      60
    ) || uid.slice(0, 12);
  const effectiveVerified = Boolean(
    profile.verified === true ||
      existingPrivateData?.verified === true ||
      activeAuthUser.emailVerified
  );
  const effectiveAvatarKey =
    profile.avatarKey && profile.avatarKey !== 'avatar-parent'
      ? avatarKey
      : sanitizeAvatarKey(
          typeof (existingPublicData?.avatarKey || existingPrivateData?.avatarKey) === 'string'
            ? String(existingPublicData?.avatarKey || existingPrivateData?.avatarKey)
            : avatarKey
        );

  const normalizedPhone = normalizePhonePlus27(
    profile.phone || profile.normalizedPhone || previousPhone || ''
  );
  const hasValidPhone = isValidStrictE164(normalizedPhone);
  const rawRecoveryVal = clampStr(
    profile.recoveryEmail ||
      (profile.email && !profile.email.endsWith('@schoolstages.org') ? profile.email : '') ||
      (typeof existingPrivateData?.recoveryEmail === 'string'
        ? existingPrivateData.recoveryEmail
        : '') ||
      '',
    160
  ).toLowerCase();
  const authEmailVal = clampStr(
    profile.authEmail ||
      activeAuthUser.email ||
      rawRecoveryVal ||
      (hasValidPhone ? buildSyntheticPhoneAuthEmail(normalizedPhone) : ''),
    160
  ).toLowerCase();
  const emailVal = clampStr(
    rawRecoveryVal || profile.verifiedOrgEmail || authEmailVal || '',
    120
  );

  const searchKeywords = buildSearchKeywords(
    effectiveNameMeta.firstName,
    effectiveNameMeta.surname,
    effectiveUsername
  );

  const batch = writeBatch(db);

  if (canWritePublicProfile) {
    batch.set(
      publicRef,
      stripUndefinedFields({
        uid,
        schoolStageId,
        name: effectiveName,
        fullName: effectiveNameMeta.fullName,
        firstName: effectiveNameMeta.firstName,
        surname: effectiveNameMeta.surname,
        nameLower: effectiveNameLower,
        searchName: effectiveNameMeta.searchName,
        searchFirstName: effectiveNameMeta.searchFirstName,
        searchSurname: effectiveNameMeta.searchSurname,
        username: effectiveUsername,
        schoolName: effectiveSchoolName,
        schoolLower: effectiveSchoolLower,
        institutionLowers: effectiveInstitutionLowers,
        educationLevel: effectiveEducationLevel,
        graduationYear: effectiveGraduationYear,
        educationHistory: effectiveEducationHistory,
        schoolsAttended: effectiveSchoolsAttended,
        avatarKey: effectiveAvatarKey,
        ...(sanitizedPhotoUrl ? { photoUrl: sanitizedPhotoUrl } : {}),
        ...(sanitizedCoverPhotoUrl ? { coverPhotoUrl: sanitizedCoverPhotoUrl } : {}),
        ...(sanitizedBio !== undefined ? { bio: sanitizedBio } : {}),
        role: cloudRole,
        accountKind,
        ...(accountKind === 'org'
          ? {
              organizationCode: rawOrgCode,
              organizationType: validOrgType,
              organizationName: rawOrgName,
              verifiedDomain: rawVerifiedDomain,
            }
          : {}),
        isOnline: Boolean(profile.isOnline),
        lastSeen,
        hideOnlineStatus: Boolean(profile.hideOnlineStatus),
        visibility: 'directory',
        updatedAt: serverTimestamp(),
        ...(!existingPublic ? { createdAt: serverTimestamp() } : {}),
      }),
      { merge: true }
    );
  }

  let phoneConflict = false;
  let syncedPrivateUser = false;

  if (hasValidPhone) {
    const phoneRegistryRef = doc(db, 'phoneRegistry', normalizedPhone);
    let existingRegistryExists = false;
    let existingRegistryOwnerUid = '';
    try {
      const regSnap = await getDoc(phoneRegistryRef);
      existingRegistryExists = regSnap.exists();
      if (regSnap.exists()) {
        existingRegistryOwnerUid = String(regSnap.data()?.uid || '');
      }
    } catch (error) {
      console.warn('Could not check phoneRegistry during sync:', error);
    }

    let ownedByOtherInUsers = false;
    try {
      const usersSnap = await getDocs(
        query(collection(db, 'users'), where('normalizedPhone', '==', normalizedPhone), limit(5))
      );
      for (const uDoc of usersSnap.docs) {
        const uData = uDoc.data();
        const uUid = typeof uData.uid === 'string' && uData.uid ? uData.uid : uDoc.id;
        const uSsId = typeof uData.schoolStageId === 'string' ? uData.schoolStageId : '';
        if (uUid !== uid && uSsId !== schoolStageId) {
          ownedByOtherInUsers = true;
          break;
        }
      }
    } catch (error) {
      console.warn('Could not verify phone uniqueness during sync:', error);
    }

    let existingRegExists = false;
    let existingRegOwnerUid = '';
    let existingLookupExists = false;
    let existingLookupOwnerUid = '';
    const phoneHash = canWriteVerifiedCollections ? await hashPhoneE164(normalizedPhone) : '';
    const lookupRef = phoneHash ? doc(db, 'phone_lookup', phoneHash) : null;
    const regPhoneRef = canWriteVerifiedCollections ? doc(db, 'registeredPhones', normalizedPhone) : null;

    if (canWriteVerifiedCollections && regPhoneRef && lookupRef) {
      try {
        const rSnap = await getDoc(regPhoneRef);
        existingRegExists = rSnap.exists();
        if (rSnap.exists()) {
          existingRegOwnerUid = String(rSnap.data()?.ownerUid || '');
        }
      } catch (error) {
        console.warn('Could not check registeredPhones during sync:', error);
      }

      try {
        const lSnap = await getDoc(lookupRef);
        existingLookupExists = lSnap.exists();
        if (lSnap.exists()) {
          existingLookupOwnerUid = String(lSnap.data()?.uid || '');
        }
      } catch (error) {
        console.warn('Could not check phone_lookup during sync:', error);
      }
    }

    const ownedByOtherInRegistry = existingRegistryExists && existingRegistryOwnerUid !== uid;
    const ownedByOtherInReg = existingRegExists && existingRegOwnerUid !== uid;
    const ownedByOtherInLookup = existingLookupExists && existingLookupOwnerUid !== uid;

    if (ownedByOtherInRegistry || ownedByOtherInUsers || ownedByOtherInReg || ownedByOtherInLookup) {
      phoneConflict = true;
    } else {
      syncedPrivateUser = true;
      const fbVerifiedPhone = normalizePhonePlus27(firebaseUser.phoneNumber || '') || '';
      const isPhoneVerifiedForDoc =
        Boolean(fbVerifiedPhone && fbVerifiedPhone === normalizedPhone) ||
        Boolean(existingPhoneVerified && existingPhoneNumber === normalizedPhone);
      if (!existingPrivate) {
        let initialFcmTokens: string[] = [];
        if (typeof window !== 'undefined') {
          try {
            const cachedToken = (window.localStorage.getItem('schoolstage_fcm_token_v1') || '').trim();
            if (cachedToken.length >= 20 && cachedToken.length <= 512) {
              initialFcmTokens = [cachedToken];
            }
          } catch {
            // ignore storage errors
          }
        }
        batch.set(
          privateRef,
          stripUndefinedFields({
            uid,
            schoolStageId,
            name: effectiveName,
            fullName: effectiveNameMeta.fullName,
            displayName: effectiveNameMeta.fullName,
            firstName: effectiveNameMeta.firstName,
            surname: effectiveNameMeta.surname,
            lastName: effectiveNameMeta.surname,
            searchName: effectiveNameMeta.searchName,
            searchFirstName: effectiveNameMeta.searchFirstName,
            searchSurname: effectiveNameMeta.searchSurname,
            fullNameLowercase: effectiveNameMeta.searchName.slice(0, 120),
            phone: normalizedPhone,
            normalizedPhone,
            phoneNumber: normalizedPhone,
            phoneVerified: isPhoneVerifiedForDoc,
            verified: effectiveVerified,
            email: emailVal,
            authEmail: authEmailVal,
            recoveryEmail: rawRecoveryVal,
            schoolName: effectiveSchoolName,
            educationLevel: effectiveEducationLevel,
            graduationYear: effectiveGraduationYear,
            educationHistory: effectiveEducationHistory,
            schoolsAttended: effectiveSchoolsAttended,
            avatarKey: effectiveAvatarKey,
            username: effectiveUsername,
            searchKeywords,
            ...(sanitizedPhotoUrl ? { photoUrl: sanitizedPhotoUrl } : {}),
            ...(sanitizedCoverPhotoUrl ? { coverPhotoUrl: sanitizedCoverPhotoUrl } : {}),
            ...(sanitizedBio !== undefined ? { bio: sanitizedBio } : {}),
            ...(initialFcmTokens.length > 0
              ? { fcmToken: initialFcmTokens[0], fcmTokens: initialFcmTokens }
              : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } else {
        batch.set(
          privateRef,
          stripUndefinedFields({
            name: effectiveName,
            fullName: effectiveNameMeta.fullName,
            displayName: effectiveNameMeta.fullName,
            firstName: effectiveNameMeta.firstName,
            surname: effectiveNameMeta.surname,
            lastName: effectiveNameMeta.surname,
            searchName: effectiveNameMeta.searchName,
            searchFirstName: effectiveNameMeta.searchFirstName,
            searchSurname: effectiveNameMeta.searchSurname,
            fullNameLowercase: effectiveNameMeta.searchName.slice(0, 120),
            phone: normalizedPhone,
            normalizedPhone,
            phoneNumber: normalizedPhone,
            phoneVerified: isPhoneVerifiedForDoc,
            verified: effectiveVerified,
            email: emailVal,
            authEmail: authEmailVal,
            recoveryEmail: rawRecoveryVal,
            schoolName: effectiveSchoolName,
            educationLevel: effectiveEducationLevel,
            graduationYear: effectiveGraduationYear,
            educationHistory: effectiveEducationHistory,
            schoolsAttended: effectiveSchoolsAttended,
            avatarKey: effectiveAvatarKey,
            username: effectiveUsername,
            searchKeywords,
            ...(sanitizedPhotoUrl ? { photoUrl: sanitizedPhotoUrl } : {}),
            ...(sanitizedCoverPhotoUrl ? { coverPhotoUrl: sanitizedCoverPhotoUrl } : {}),
            ...(sanitizedBio !== undefined ? { bio: sanitizedBio } : {}),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      }

      // Release old phoneRegistry and verified claims atomically if the user changed numbers
      if (previousPhone && previousPhone !== normalizedPhone && isValidStrictE164(previousPhone)) {
        const oldRegistryRef = doc(db, 'phoneRegistry', previousPhone);
        try {
          const oldRegistrySnap = await getDoc(oldRegistryRef);
          if (oldRegistrySnap.exists() && String(oldRegistrySnap.data()?.uid || '') === uid) {
            batch.delete(oldRegistryRef);
          }
        } catch {
          // Ignore transient check failure for old phoneRegistry claim
        }
        if (canWriteVerifiedCollections) {
          const oldRegRef = doc(db, 'registeredPhones', previousPhone);
          try {
            const oldRegSnap = await getDoc(oldRegRef);
            if (oldRegSnap.exists() && String(oldRegSnap.data()?.ownerUid || '') === uid) {
              batch.delete(oldRegRef);
            }
          } catch {
            // Ignore transient check failure for old claim
          }
          const oldPhoneHash = await hashPhoneE164(previousPhone);
          const oldLookupRef = doc(db, 'phone_lookup', oldPhoneHash);
          try {
            const oldLookupSnap = await getDoc(oldLookupRef);
            if (oldLookupSnap.exists() && String(oldLookupSnap.data()?.uid || '') === uid) {
              batch.delete(oldLookupRef);
            }
          } catch {
            // Ignore transient check failure for old lookup
          }
        }
      }

      if (!existingRegistryExists) {
        batch.set(
          phoneRegistryRef,
          stripUndefinedFields({
            uid,
            authEmail: authEmailVal,
            recoveryEmail: rawRecoveryVal,
            createdAt: serverTimestamp(),
          })
        );
      } else if (existingRegistryOwnerUid === uid) {
        batch.update(
          phoneRegistryRef,
          stripUndefinedFields({
            authEmail: authEmailVal,
            recoveryEmail: rawRecoveryVal,
          })
        );
      }

      if (canWriteVerifiedCollections && regPhoneRef && lookupRef) {
        if (!existingRegExists) {
          batch.set(
            regPhoneRef,
            stripUndefinedFields({
              ownerUid: uid,
              schoolStageId,
              claimed: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }

        if (!existingLookupExists) {
          batch.set(
            lookupRef,
            stripUndefinedFields({
              uid,
              schoolStageId,
              name: effectiveName,
              schoolName: effectiveSchoolName,
              avatarKey: effectiveAvatarKey,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        } else {
          batch.update(
            lookupRef,
            stripUndefinedFields({
              name: effectiveName,
              schoolName: effectiveSchoolName,
              avatarKey: effectiveAvatarKey,
              updatedAt: serverTimestamp(),
            })
          );
        }
      }
    }
  }

  // Always ensure the user exists in the `users` collection even before a phone number is added (or if phone conflicted, leave phone empty/unchanged)
  if (!syncedPrivateUser) {
    if (!existingPrivate) {
      batch.set(
        privateRef,
        stripUndefinedFields({
          uid,
          schoolStageId,
          name: effectiveName,
          fullName: effectiveNameMeta.fullName,
          displayName: effectiveNameMeta.fullName,
          firstName: effectiveNameMeta.firstName,
          surname: effectiveNameMeta.surname,
          lastName: effectiveNameMeta.surname,
          searchName: effectiveNameMeta.searchName,
          searchFirstName: effectiveNameMeta.searchFirstName,
          searchSurname: effectiveNameMeta.searchSurname,
          fullNameLowercase: effectiveNameMeta.searchName.slice(0, 120),
          phone: '',
          normalizedPhone: '',
          phoneNumber: '',
          phoneVerified: false,
          verified: effectiveVerified,
          email: emailVal,
          schoolName: effectiveSchoolName,
          educationLevel: effectiveEducationLevel,
          graduationYear: effectiveGraduationYear,
          educationHistory: effectiveEducationHistory,
          schoolsAttended: effectiveSchoolsAttended,
          avatarKey: effectiveAvatarKey,
          username: effectiveUsername,
          searchKeywords,
          ...(sanitizedPhotoUrl ? { photoUrl: sanitizedPhotoUrl } : {}),
          ...(sanitizedCoverPhotoUrl ? { coverPhotoUrl: sanitizedCoverPhotoUrl } : {}),
          ...(sanitizedBio !== undefined ? { bio: sanitizedBio } : {}),
          ...(typeof window !== 'undefined'
            ? (() => {
                try {
                  const cachedToken = (
                    window.localStorage.getItem('schoolstage_fcm_token_v1') || ''
                  ).trim();
                  if (cachedToken.length >= 20 && cachedToken.length <= 512) {
                    return { fcmToken: cachedToken, fcmTokens: [cachedToken] };
                  }
                } catch {
                  // ignore storage errors
                }
                return {};
              })()
            : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
    } else {
      batch.set(
        privateRef,
        stripUndefinedFields({
          name: effectiveName,
          fullName: effectiveNameMeta.fullName,
          displayName: effectiveNameMeta.fullName,
          firstName: effectiveNameMeta.firstName,
          surname: effectiveNameMeta.surname,
          lastName: effectiveNameMeta.surname,
          searchName: effectiveNameMeta.searchName,
          searchFirstName: effectiveNameMeta.searchFirstName,
          searchSurname: effectiveNameMeta.searchSurname,
          fullNameLowercase: effectiveNameMeta.searchName.slice(0, 120),
          verified: effectiveVerified,
          email: emailVal,
          schoolName: effectiveSchoolName,
          educationLevel: effectiveEducationLevel,
          graduationYear: effectiveGraduationYear,
          educationHistory: effectiveEducationHistory,
          schoolsAttended: effectiveSchoolsAttended,
          avatarKey: effectiveAvatarKey,
          username: effectiveUsername,
          searchKeywords,
          ...(sanitizedPhotoUrl ? { photoUrl: sanitizedPhotoUrl } : {}),
          ...(sanitizedCoverPhotoUrl ? { coverPhotoUrl: sanitizedCoverPhotoUrl } : {}),
          ...(sanitizedBio !== undefined ? { bio: sanitizedBio } : {}),
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
    }
  }

  try {
    await batch.commit();
    clearPendingCloudProfile(uid);
  } catch (error) {
    console.warn('Cloud profile sync deferred:', error);
    return {
      phoneConflict,
      error: 'Could not save your profile details to Cloud Firestore right now. Please try again.',
    };
  }

  return { phoneConflict };
}

/**
 * Validates uniqueness in Cloud Firestore (`phoneRegistry` & `users`) and atomically transfers the member's
 * registered phone number claim and lookup index when editing phone in Profile Settings.
 */
export async function updateCloudMemberPhoneNumber(
  newRawPhone: string,
  profile: UserProfile,
  firebaseUser: User
): Promise<{ ok: boolean; normalizedPhone?: string; conflict?: boolean; error?: string }> {
  const normalizedPhone = normalizePhonePlus27(newRawPhone) || newRawPhone.trim();
  if (!normalizedPhone || !isValidStrictE164(normalizedPhone)) {
    return {
      ok: false,
      error: 'Enter a valid phone number in +27XXXXXXXXX format (no leading 0).',
    };
  }
  if (!isFirebaseConfigured || !firebaseUser) {
    return { ok: true, normalizedPhone };
  }

  const uid = sanitizeSafeId(firebaseUser.uid);
  const availability = await checkCloudPhoneAvailability(normalizedPhone, uid, profile.id);
  if (availability.checked && !availability.available) {
    return {
      ok: false,
      conflict: true,
      normalizedPhone,
      error: DUPLICATE_PHONE_CHANGE_ERROR,
    };
  }

  const syncRes = await syncMemberProfileToCloud({ ...profile, phone: normalizedPhone, normalizedPhone }, firebaseUser);
  if (syncRes.phoneConflict) {
    return {
      ok: false,
      conflict: true,
      normalizedPhone,
      error: DUPLICATE_PHONE_CHANGE_ERROR,
    };
  }

  return { ok: true, normalizedPhone };
}

export async function updateCloudPresence(
  isOnline: boolean,
  hideOnlineStatus: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return;
  const uid = sanitizeSafeId(user.uid);
  const path = `public_profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'public_profiles', uid));
    if (!snap.exists()) return;
    await updateDoc(doc(db, 'public_profiles', uid), {
      isOnline,
      hideOnlineStatus,
      lastSeen: hideOnlineStatus ? 'Status hidden' : isOnline ? 'Online' : 'Last seen recently',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (!user.emailVerified && isFirestorePermissionError(error)) return;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface DirectCloudUsersResult {
  users: CloudPublicProfile[];
  permissionError: boolean;
  errorMessage: string | null;
}

export function formatFirestoreErrorMessage(err: unknown, context?: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').trim()
      : '';
  const rawMsg =
    err instanceof Error
      ? err.message.trim()
      : typeof err === 'string'
      ? err.trim()
      : '';
  const prefix = context ? `Firestore error (${context})` : 'Firestore error';
  if (code && rawMsg && !rawMsg.includes(code)) {
    return `${prefix}: [${code}] ${rawMsg}`;
  }
  if (code) return `${prefix}: [${code}]`;
  if (rawMsg) return `${prefix}: ${rawMsg}`;
  return `${prefix}: Unknown error`;
}

function isFirestorePermissionError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('permission-denied') ||
    msg.toLowerCase().includes('missing or insufficient permissions')
  );
}

/**
 * Fetches all registered user documents directly from Firestore `users` (and `public_profiles`)
 * without strict `.where()` filters so newly registered accounts on any phone always appear.
 */
export async function fetchAllCloudUsersDirect(): Promise<DirectCloudUsersResult> {
  if (!isFirebaseConfigured) {
    return { users: [], permissionError: false, errorMessage: null };
  }
  if (!auth.currentUser) {
    await ensureAnonymousFirebaseAuth().catch(() => {});
  }
  const myUid = auth.currentUser?.uid || '';
  const myEmail = (auth.currentUser?.email || '').trim().toLowerCase();
  const myPhoneNorm = auth.currentUser?.phoneNumber
    ? normalizePhonePlus27(auth.currentUser.phoneNumber)
    : '';
  const isSelfMapped = (mapped: CloudPublicProfile): boolean => {
    if (mapped.uid === myUid || mapped.id === myUid || mapped.firebaseUid === myUid) return true;
    const mappedEmail = (mapped.email || '').trim().toLowerCase();
    if (myEmail && mappedEmail && mappedEmail === myEmail) return true;
    if (myPhoneNorm && mapped.phone && normalizePhonePlus27(mapped.phone) === myPhoneNorm) {
      return true;
    }
    return false;
  };
  const merged = new Map<string, CloudPublicProfile>();
  let permissionError = false;
  let errorMessage: string | null = null;

  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    usersSnap.docs.forEach((d) => {
      const mapped = mapDocToCloudPublicProfile(d.id, d.data());
      if (!isSelfMapped(mapped)) {
        merged.set(mapped.id, mapped);
      }
    });
  } catch (err) {
    permissionError = isFirestorePermissionError(err);
    errorMessage = formatFirestoreErrorMessage(err, 'list users');
    console.error(errorMessage, err);
  }

  try {
    const publicSnap = await getDocs(collection(db, 'public_profiles'));
    publicSnap.docs.forEach((d) => {
      const mapped = mapDocToCloudPublicProfile(d.id, d.data());
      if (!isSelfMapped(mapped) && !merged.has(mapped.id)) {
        merged.set(mapped.id, mapped);
      }
    });
  } catch {
    // non-fatal if users already returned
  }

  return {
    users: deduplicateSearchUsers(Array.from(merged.values()), myUid),
    permissionError,
    errorMessage,
  };
}

export function subscribeAllCloudUsersDirect(
  onUsers: (users: CloudPublicProfile[]) => void,
  onPermissionError?: (message: string | null) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) {
    onPermissionError?.(null);
    return () => {};
  }
  const myUid = user.uid;
  const myEmail = (user.email || '').trim().toLowerCase();
  const myPhoneNorm = user.phoneNumber ? normalizePhonePlus27(user.phoneNumber) : '';
  try {
    return onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        onPermissionError?.(null);
        const list: CloudPublicProfile[] = [];
        snapshot.docs.forEach((d) => {
          const mapped = mapDocToCloudPublicProfile(d.id, d.data());
          const mappedEmail = (mapped.email || '').trim().toLowerCase();
          const mappedPhoneNorm = mapped.phone ? normalizePhonePlus27(mapped.phone) : '';
          if (
            mapped.uid !== myUid &&
            mapped.id !== myUid &&
            mapped.firebaseUid !== myUid &&
            !(myEmail && mappedEmail && mappedEmail === myEmail) &&
            !(myPhoneNorm && mappedPhoneNorm && mappedPhoneNorm === myPhoneNorm)
          ) {
            list.push(mapped);
          }
        });
        onUsers(deduplicateSearchUsers(list, myUid));
      },
      (err) => {
        const message = formatFirestoreErrorMessage(err, 'subscribe users');
        console.error(message, err);
        onPermissionError?.(message);
      }
    );
  } catch (err) {
    const message = formatFirestoreErrorMessage(err, 'subscribe users');
    console.error(message, err);
    onPermissionError?.(message);
    return () => {};
  }
}

export async function fetchCloudDirectoryProfiles(
  _maxCount = 60
): Promise<CloudPublicProfile[]> {
  if (!isFirebaseConfigured || !auth.currentUser) return [];
  const merged = new Map<string, CloudPublicProfile>();
  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    usersSnap.docs.forEach((d) => {
      const mapped = mapDocToCloudPublicProfile(d.id, d.data());
      merged.set(mapped.id, mapped);
    });
  } catch {
    // ignore and also read public_profiles
  }
  try {
    const snap = await getDocs(collection(db, 'public_profiles'));
    snap.docs.forEach((d) => {
      const mapped = mapDocToCloudPublicProfile(d.id, d.data());
      if (!merged.has(mapped.id)) {
        merged.set(mapped.id, mapped);
      }
    });
  } catch (error) {
    if (merged.size === 0) {
      handleFirestoreError(error, OperationType.LIST, 'public_profiles');
    }
  }
  return Array.from(merged.values());
}

export interface CloudOwnAccountProfile {
  uid: string;
  schoolStageId: string;
  name: string;
  fullName: string;
  firstName: string;
  surname: string;
  searchName: string;
  searchFirstName: string;
  searchSurname: string;
  username?: string;
  phone?: string;
  normalizedPhone?: string;
  phoneNumber?: string;
  phoneVerified?: boolean;
  email?: string;
  schoolName?: string;
  educationLevel?: EducationLevel;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
  schoolsAttended?: SchoolAttendedEntry[];
  avatarKey?: string;
  photoUrl?: string;
  coverPhotoUrl?: string;
  bio?: string;
  role?: UserProfile['role'];
  accountKind?: 'public' | 'org';
}

/**
 * Automatically backfills and synchronizes any account into public_profiles using setDoc(..., { merge: true }).
 * Can safely be called on app startup, session restore, or profile update.
 */
export async function syncPublicProfile(
  uid: string,
  profileData?: Partial<CloudPublicProfile | CloudOwnAccountProfile> | Record<string, unknown> | null
): Promise<void> {
  const cleanUid = sanitizeSafeId(uid);
  if (!isFirebaseConfigured || !cleanUid) return;

  await ensureAnonymousFirebaseAuth().catch(() => {});
  const currentFbUser = auth.currentUser;
  if (!currentFbUser || currentFbUser.uid !== cleanUid) {
    return;
  }

  try {
    const raw = (profileData || {}) as Record<string, unknown>;
    const rawName = String(
      raw.fullName || raw.name || raw.displayName || currentFbUser.displayName || (currentFbUser.email ? currentFbUser.email.split('@')[0] : '') || ''
    ).trim();
    const resolvedName = resolveNameParts(
      rawName || 'Member',
      typeof raw.firstName === 'string' ? raw.firstName : undefined,
      typeof (raw.surname ?? raw.lastName) === 'string' ? String(raw.surname ?? raw.lastName) : undefined,
      typeof raw.displayName === 'string' ? raw.displayName : undefined
    );

    const schoolName = String(raw.schoolName || raw.school || '').trim();
    const eduHistory = sanitizeEducationHistory(raw.educationHistory as EducationEntry[]);
    const eduLevel = normalizeEduLevel(typeof raw.educationLevel === 'string' ? raw.educationLevel : undefined) || '';
    const gradYear = raw.graduationYear ? String(raw.graduationYear) : '';
    const schoolsAttended = sanitizeSchoolsAttended(
      eduHistory,
      raw.schoolsAttended as SchoolAttendedEntry[],
      schoolName,
      eduLevel,
      gradYear
    );
    const institutionLowers = Array.isArray(raw.institutionLowers) && raw.institutionLowers.length > 0
      ? (raw.institutionLowers as string[]).map((s) => normalizeSchoolToken(s))
      : Array.from(
          new Set([
            ...buildInstitutionLowers(schoolName, eduHistory),
            ...schoolsAttended.map((s) => s.schoolNameLower),
          ])
        ).slice(0, 10);

    const pubPayload: Record<string, unknown> = {
      uid: cleanUid,
      schoolStageId: String(raw.schoolStageId || cleanUid),
      name: resolvedName.fullName,
      fullName: resolvedName.fullName,
      firstName: resolvedName.firstName,
      surname: resolvedName.surname,
      nameLower: resolvedName.searchName,
      searchName: resolvedName.searchName,
      searchFirstName: resolvedName.searchFirstName,
      searchSurname: resolvedName.searchSurname,
      username: clampStr(
        String(raw.username || resolvedName.fullName.toLowerCase().replace(/[^a-z0-9_]/g, '') || cleanUid.slice(0, 12)),
        60
      ) || cleanUid.slice(0, 12),
      schoolName,
      schoolLower: normalizeSchoolToken(schoolName),
      institutionLowers,
      educationLevel: eduLevel,
      graduationYear: gradYear,
      educationHistory: eduHistory,
      schoolsAttended,
      avatarKey: sanitizeAvatarKey(String(raw.avatarKey || 'avatar-parent')),
      role: toCloudRole(typeof raw.role === 'string' ? raw.role : undefined),
      accountKind: raw.accountKind === 'org' ? 'org' : 'public',
      isOnline: Boolean(raw.isOnline !== false),
      lastSeen: String(raw.lastSeen || 'Online'),
      hideOnlineStatus: Boolean(raw.hideOnlineStatus),
      visibility: 'directory',
      updatedAt: serverTimestamp(),
    };

    if (raw.photoUrl && typeof raw.photoUrl === 'string') {
      pubPayload.photoUrl = raw.photoUrl;
    }
    if (raw.coverPhotoUrl && typeof raw.coverPhotoUrl === 'string') {
      pubPayload.coverPhotoUrl = raw.coverPhotoUrl;
    }
    if (raw.bio && typeof raw.bio === 'string') {
      pubPayload.bio = raw.bio;
    }

    await setDoc(doc(db, 'public_profiles', cleanUid), stripUndefinedFields(pubPayload), {
      merge: true,
    });
  } catch (err) {
    console.warn('syncPublicProfile background note:', err);
  }
}

export const syncAccountToPublicProfile = syncPublicProfile;

export async function fetchCloudOwnAccountProfile(
  firebaseUser?: User | null
): Promise<CloudOwnAccountProfile | null> {
  const user = firebaseUser || auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return null;
  const uid = sanitizeSafeId(user.uid);
  try {
    const [privateSnap, publicSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)).catch(() => null),
      getDoc(doc(db, 'public_profiles', uid)).catch(() => null),
    ]);
    const priv = privateSnap?.exists() ? privateSnap.data() : null;
    const pub = publicSnap?.exists() ? publicSnap.data() : null;
    if (!priv && !pub) return null;

    const resolvedName = resolveNameParts(
      String(priv?.fullName || priv?.name || pub?.fullName || pub?.name || user.displayName || (user.email ? user.email.split('@')[0] : '')),
      typeof (priv?.firstName ?? pub?.firstName) === 'string'
        ? String(priv?.firstName ?? pub?.firstName)
        : undefined,
      typeof (priv?.surname ?? pub?.surname) === 'string'
        ? String(priv?.surname ?? pub?.surname)
        : undefined,
      user.displayName
    );
    const rawPhone =
      typeof (priv?.phoneNumber ?? priv?.normalizedPhone ?? priv?.phone) === 'string'
        ? String(priv?.phoneNumber ?? priv?.normalizedPhone ?? priv?.phone)
        : '';
    const normalizedPhone = normalizePhonePlus27(rawPhone) || rawPhone || undefined;
    const resolvedSchoolName = priv?.schoolName
      ? String(priv.schoolName)
      : pub?.schoolName
      ? String(pub.schoolName)
      : undefined;
    const resolvedHistory = sanitizeEducationHistory(
      (priv?.educationHistory || pub?.educationHistory) as EducationEntry[]
    );
    const resolvedLevel =
      normalizeEduLevel((priv?.educationLevel || pub?.educationLevel) as string) || undefined;
    const resolvedGradYear =
      (priv?.graduationYear || pub?.graduationYear)
        ? String(priv?.graduationYear || pub?.graduationYear)
        : undefined;
    const resolvedSchoolsAttended = sanitizeSchoolsAttended(
      resolvedHistory,
      (priv?.schoolsAttended || pub?.schoolsAttended) as SchoolAttendedEntry[],
      resolvedSchoolName,
      resolvedLevel,
      resolvedGradYear
    );

    // Always sync every account to public_profiles automatically so existing accounts are backfilled
    void syncAccountToPublicProfile(uid, {
      uid,
      schoolStageId: String(priv?.schoolStageId || pub?.schoolStageId || uid),
      name: resolvedName.fullName,
      fullName: resolvedName.fullName,
      firstName: resolvedName.firstName,
      surname: resolvedName.surname,
      username: pub?.username ? String(pub.username) : undefined,
      schoolName: resolvedSchoolName,
      educationLevel: resolvedLevel,
      graduationYear: resolvedGradYear,
      educationHistory: resolvedHistory,
      schoolsAttended: resolvedSchoolsAttended,
      avatarKey: pub?.avatarKey ? String(pub.avatarKey) : priv?.avatarKey ? String(priv.avatarKey) : 'avatar-parent',
      role: pub?.role ? String(pub.role) : priv?.role ? String(priv.role) : undefined,
      accountKind: pub?.accountKind === 'org' || priv?.accountKind === 'org' ? 'org' : 'public',
      hideOnlineStatus: Boolean(pub?.hideOnlineStatus ?? priv?.hideOnlineStatus),
      isOnline: true,
      lastSeen: 'Online',
    });

    // Silent background migration for existing users missing searchName/searchFirstName/searchSurname/normalizedPhone/schoolsAttended/institutionLowers
    const needsPublicMigration =
      Boolean(pub) &&
      (!pub?.searchName ||
        !pub?.searchFirstName ||
        !('searchSurname' in (pub || {})) ||
        !pub?.fullName ||
        !pub?.firstName ||
        !('surname' in (pub || {})) ||
        !Array.isArray(pub?.institutionLowers) ||
        !Array.isArray(pub?.schoolsAttended));
    const needsPrivateMigration =
      Boolean(priv) &&
      (!priv?.searchName ||
        !priv?.searchFirstName ||
        !('searchSurname' in (priv || {})) ||
        !priv?.fullName ||
        !priv?.firstName ||
        !('surname' in (priv || {})) ||
        !Array.isArray(priv?.schoolsAttended) ||
        !Array.isArray(priv?.searchKeywords) ||
        (Array.isArray(priv?.searchKeywords) && priv.searchKeywords.length === 0) ||
        (Boolean(normalizedPhone) && !priv?.normalizedPhone));

    if (needsPublicMigration || needsPrivateMigration) {
      const migrateBatch = writeBatch(db);
      if (needsPublicMigration && publicSnap?.exists()) {
        migrateBatch.set(
          doc(db, 'public_profiles', uid),
          stripUndefinedFields({
            name: resolvedName.fullName,
            fullName: resolvedName.fullName,
            firstName: resolvedName.firstName,
            surname: resolvedName.surname,
            nameLower: resolvedName.searchName,
            searchName: resolvedName.searchName,
            searchFirstName: resolvedName.searchFirstName,
            searchSurname: resolvedName.searchSurname,
            institutionLowers: Array.from(
              new Set([
                ...buildInstitutionLowers(resolvedSchoolName || '', resolvedHistory),
                ...resolvedSchoolsAttended.map((s) => s.schoolNameLower),
              ])
            ).slice(0, 10),
            educationHistory: resolvedHistory,
            schoolsAttended: resolvedSchoolsAttended,
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      }
      if (needsPrivateMigration && privateSnap?.exists()) {
        const privPatch: Record<string, unknown> = {
          name: resolvedName.fullName,
          fullName: resolvedName.fullName,
          firstName: resolvedName.firstName,
          surname: resolvedName.surname,
          searchName: resolvedName.searchName,
          searchFirstName: resolvedName.searchFirstName,
          searchSurname: resolvedName.searchSurname,
          searchKeywords: buildSearchKeywords(
            resolvedName.firstName,
            resolvedName.surname,
            pub?.username ? String(pub.username) : priv?.username ? String(priv.username) : undefined
          ),
          educationHistory: resolvedHistory,
          schoolsAttended: resolvedSchoolsAttended,
          updatedAt: serverTimestamp(),
        };
        if (normalizedPhone && isValidStrictE164(normalizedPhone)) {
          privPatch.normalizedPhone = normalizedPhone;
        }
        migrateBatch.set(doc(db, 'users', uid), privPatch, { merge: true });
      }
      void migrateBatch.commit().catch(() => {});
    }

    return {
      uid,
      schoolStageId: String(priv?.schoolStageId || pub?.schoolStageId || uid),
      name: resolvedName.fullName,
      fullName: resolvedName.fullName,
      firstName: resolvedName.firstName,
      surname: resolvedName.surname,
      searchName: resolvedName.searchName,
      searchFirstName: resolvedName.searchFirstName,
      searchSurname: resolvedName.searchSurname,
      username: pub?.username ? String(pub.username) : undefined,
      phone: normalizedPhone,
      normalizedPhone,
      phoneNumber: normalizedPhone,
      phoneVerified: Boolean(priv?.phoneVerified),
      email: priv?.email ? String(priv.email) : user.email || undefined,
      schoolName: resolvedSchoolName,
      educationLevel: resolvedLevel,
      graduationYear: resolvedGradYear,
      educationHistory: resolvedHistory,
      schoolsAttended: resolvedSchoolsAttended,
      avatarKey: pub?.avatarKey ? String(pub.avatarKey) : 'avatar-parent',
      photoUrl:
        typeof (priv?.photoUrl ?? pub?.photoUrl) === 'string' &&
        String(priv?.photoUrl ?? pub?.photoUrl).trim()
          ? String(priv?.photoUrl ?? pub?.photoUrl).trim()
          : undefined,
      coverPhotoUrl:
        typeof (priv?.coverPhotoUrl ?? pub?.coverPhotoUrl) === 'string' &&
        String(priv?.coverPhotoUrl ?? pub?.coverPhotoUrl).trim()
          ? String(priv?.coverPhotoUrl ?? pub?.coverPhotoUrl).trim()
          : undefined,
      bio:
        typeof (priv?.bio ?? pub?.bio) === 'string'
          ? String(priv?.bio ?? pub?.bio).trim()
          : undefined,
      role: (pub?.role as UserProfile['role']) || 'Public / Parent / Elder',
      accountKind: pub?.accountKind === 'org' ? 'org' : 'public',
    };
  } catch {
    return null;
  }
}

export async function syncCloudContactEdge(
  peerUid: string,
  relation: 'accepted' | 'blocked'
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !peerUid) return;
  const uid = sanitizeSafeId(user.uid);
  const safePeerUid = sanitizeSafeId(peerUid);
  if (!safePeerUid || safePeerUid === uid) return;
  const edgePath = `users/${uid}/contacts/${safePeerUid}`;
  try {
    const edgeRef = doc(db, 'users', uid, 'contacts', safePeerUid);
    const existing = await getDoc(edgeRef);
    if (existing.exists()) {
      await updateDoc(edgeRef, {
        relation,
        updatedAt: serverTimestamp(),
      });
    } else {
      const [peerUserSnap, peerPublicSnap] = await Promise.all([
        getDoc(doc(db, 'users', safePeerUid)).catch(() => null),
        getDoc(doc(db, 'public_profiles', safePeerUid)).catch(() => null),
      ]);
      if (!peerUserSnap?.exists() && !peerPublicSnap?.exists()) return;
      await setDoc(edgeRef, {
        ownerUid: uid,
        peerUid: safePeerUid,
        relation,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, edgePath);
  }
}

export function subscribeCloudContacts(
  onContacts: (acceptedPeerUids: string[], blockedPeerUids: string[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
  const uid = sanitizeSafeId(user.uid);
  const path = `users/${uid}/contacts`;
  const q = query(collection(db, path), where('ownerUid', '==', uid), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const accepted: string[] = [];
      const blocked: string[] = [];
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const peerUid = String(data.peerUid || d.id);
        if (!peerUid) return;
        if (data.relation === 'blocked') {
          blocked.push(peerUid);
        } else if (data.relation === 'accepted') {
          accepted.push(peerUid);
        }
      });
      onContacts(accepted, blocked);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function fetchCloudPublicProfileByUid(
  targetUid: string
): Promise<CloudPublicProfile | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || !targetUid) return null;
  const safeUid = sanitizeSafeId(targetUid);
  try {
    const userSnap = await getDoc(doc(db, 'users', safeUid));
    if (userSnap.exists()) {
      return mapDocToCloudPublicProfile(userSnap.id, userSnap.data());
    }
  } catch {
    // fallback to public_profiles
  }
  try {
    const snap = await getDoc(doc(db, 'public_profiles', safeUid));
    if (!snap.exists()) return null;
    return mapDocToCloudPublicProfile(snap.id, snap.data());
  } catch {
    return null;
  }
}

export async function fetchCloudSameSchoolProfiles(
  schoolNames: string[],
  maxCount = 80
): Promise<CloudPublicProfile[]> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return [];
  const normalizedSchools = Array.from(
    new Set(
      schoolNames
        .map((s) => normalizeSchoolToken(s))
        .filter((s) => s.length >= 2)
    )
  );
  if (normalizedSchools.length === 0) return [];

  const directory = await fetchCloudDirectoryProfiles(Math.max(maxCount, 120));
  return directory.filter((entry) => {
    if (entry.firebaseUid === user.uid) return false;
    const candidateSchools: string[] = [];
    if (entry.schoolName) {
      candidateSchools.push(normalizeSchoolToken(entry.schoolName));
    }
    if (Array.isArray(entry.institutionLowers)) {
      for (const low of entry.institutionLowers) {
        const clean = normalizeSchoolToken(low);
        if (clean) candidateSchools.push(clean);
      }
    }
    if (Array.isArray(entry.educationHistory)) {
      for (const edu of entry.educationHistory) {
        const nameVal = edu.institutionLower || edu.institutionName || edu.schoolName;
        if (nameVal) {
          candidateSchools.push(normalizeSchoolToken(nameVal));
        }
      }
    }
    if (Array.isArray(entry.schoolsAttended)) {
      for (const sa of entry.schoolsAttended) {
        const nameVal = sa.schoolNameLower || sa.schoolName;
        if (nameVal) {
          candidateSchools.push(normalizeSchoolToken(nameVal));
        }
      }
    }
    return candidateSchools.some((cs) =>
      normalizedSchools.some(
        (vs) =>
          cs === vs ||
          (cs.length >= 4 && vs.length >= 4 && (cs.includes(vs) || vs.includes(cs)))
      )
    );
  });
}

export async function searchCloudMembers(
  mode: 'name' | 'phone',
  rawQuery: string,
  options?: { savedFriendIds?: Set<string> }
): Promise<CloudPublicProfile[]> {
  if (!isFirebaseConfigured) return [];
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  // 1. Silent background session auth whenever auth.currentUser is null
  await ensureAnonymousFirebaseAuth().catch(() => {});
  const user = auth.currentUser;
  const myUid = (user?.uid || '').trim();
  const myEmailLower = (user?.email || '').trim().toLowerCase();
  const myPhoneNorm = user?.phoneNumber ? normalizePhonePlus27(user.phoneNumber) : '';

  if (mode === 'phone') {
    if (!user || !user.emailVerified) return [];
    const e164 = normalizePhonePlus27(trimmed);
    if (!e164 || !isValidStrictE164(e164)) return [];
    const phoneHash = await hashPhoneE164(e164);
    const lookupPath = `phone_lookup/${phoneHash}`;
    try {
      const lookupSnap = await getDoc(doc(db, 'phone_lookup', phoneHash));
      if (!lookupSnap.exists()) return [];
      const data = lookupSnap.data();
      const targetUid = String(data.uid || '');
      if (!targetUid || targetUid === myUid) return [];
      const profileSnap = await getDoc(doc(db, 'public_profiles', targetUid));
      if (profileSnap.exists()) {
        const mapped = mapDocToCloudPublicProfile(profileSnap.id, profileSnap.data());
        return [{ ...mapped, phone: e164 }];
      }
      const fallbackName = resolveNameParts(String(data.name || ''));
      return [
        {
          id: targetUid,
          firebaseUid: targetUid,
          schoolStageId: String(data.schoolStageId || targetUid),
          name: fallbackName.fullName,
          fullName: fallbackName.fullName,
          firstName: fallbackName.firstName,
          surname: fallbackName.surname,
          nameLower: fallbackName.searchName,
          searchName: fallbackName.searchName,
          searchFirstName: fallbackName.searchFirstName,
          searchSurname: fallbackName.searchSurname,
          username: targetUid.slice(0, 8),
          phone: e164,
          accountKind: 'public',
          role: 'Public / Parent / Elder',
          schoolName: data.schoolName ? String(data.schoolName) : undefined,
          schoolLower: normalizeSchoolToken(String(data.schoolName || '')),
          avatarKey: String(data.avatarKey || 'avatar-parent'),
          isOnline: true,
          lastSeen: 'Online',
          hideOnlineStatus: false,
        },
      ];
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, lookupPath);
    }
    return [];
  }

  // 2. Facebook-Style People Search on `users` collection via searchKeywords
  const normQuery = normalizeSearchToken(trimmed);
  if (!normQuery) return [];

  const words = normQuery.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const firstWordLowercase = words[0].slice(0, 20);
  const remainingWords = words.slice(1).map((w) => w.slice(0, 20));
  const fullRemainingWords = words.slice(1);

  // Query users collection with searchKeywords array-contains.
  // Use extra headroom when filtering multiple words client-side or excluding self/duplicates.
  // Note: Firestore errors (like permission-denied) are thrown directly
  // so the caller can display the real Firestore error code/message on screen.
  const fetchLimit = remainingWords.length > 0 ? 100 : 35;
  const usersQuery = query(
    collection(db, 'users'),
    where('searchKeywords', 'array-contains', firstWordLowercase),
    limit(fetchLimit)
  );

  const usersSnap = await getDocs(usersQuery);

  const matchedProfiles: CloudPublicProfile[] = [];

  for (const docSnap of usersSnap.docs) {
    const rawData = docSnap.data();
    const targetUid = String(rawData.uid || rawData.id || docSnap.id).trim();
    if (!targetUid) continue;

    // Never show the signed-in user in their own results
    if (myUid && (targetUid === myUid || docSnap.id === myUid)) {
      continue;
    }
    const entryEmail = typeof rawData.email === 'string' ? rawData.email.trim().toLowerCase() : '';
    if (myEmailLower && entryEmail && entryEmail === myEmailLower) {
      continue;
    }
    const entryPhone = typeof (rawData.phoneNumber ?? rawData.normalizedPhone ?? rawData.phone) === 'string'
      ? String(rawData.phoneNumber ?? rawData.normalizedPhone ?? rawData.phone).trim()
      : '';
    if (myPhoneNorm && entryPhone && normalizePhonePlus27(entryPhone) === myPhoneNorm) {
      continue;
    }

    // If more than one word typed, filter remaining words on client so every word must match
    const docKeywords: string[] = Array.isArray(rawData.searchKeywords)
      ? (rawData.searchKeywords as string[])
      : [];

    if (remainingWords.length > 0) {
      const normalizedFields = normalizeSearchToken(
        [
          rawData.firstName,
          rawData.surname,
          rawData.lastName,
          rawData.fullName,
          rawData.displayName,
          rawData.name,
          rawData.username,
          rawData.handle,
        ]
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .join(' ')
      );
      const fieldWords = normalizedFields.split(/[\s\-_.@,+/]+/).filter(Boolean);

      const allRemainingMatch = remainingWords.every((rw, idx) => {
        const fullRw = fullRemainingWords[idx] || rw;
        if (docKeywords.includes(rw)) return true;
        return fieldWords.some((fw) => fw.startsWith(fullRw)) || normalizedFields.includes(fullRw);
      });
      if (!allRemainingMatch) continue;
    }

    const mapped = mapDocToCloudPublicProfile(docSnap.id, rawData);

    // CRITICAL: Strip private email and phone fields
    const sanitized: CloudPublicProfile = {
      ...mapped,
      email: undefined,
      phone: undefined,
    };

    if (isLegacyPlaceholderName(sanitized.name) || isLegacyPlaceholderName(sanitized.fullName)) {
      continue;
    }

    matchedProfiles.push(sanitized);
  }

  // Deduplicate first so duplicate records don't crowd out unique results before capping at 30
  const uniqueProfiles = deduplicateSearchUsers(
    matchedProfiles,
    myUid,
    { email: myEmailLower, phone: myPhoneNorm }
  );

  // Sort: Show friends first, then relevance, then alphabetical
  const savedFriendIds = options?.savedFriendIds;
  uniqueProfiles.sort((a, b) => {
    const isFriendA = Boolean(
      savedFriendIds && (savedFriendIds.has(a.id) || (a.firebaseUid && savedFriendIds.has(a.firebaseUid)))
    );
    const isFriendB = Boolean(
      savedFriendIds && (savedFriendIds.has(b.id) || (b.firebaseUid && savedFriendIds.has(b.firebaseUid)))
    );
    if (isFriendA && !isFriendB) return -1;
    if (!isFriendA && isFriendB) return 1;

    const normA = normalizeSearchToken(a.fullName || a.name);
    const normB = normalizeSearchToken(b.fullName || b.name);
    if (normA === normQuery && normB !== normQuery) return -1;
    if (normA !== normQuery && normB === normQuery) return 1;

    if (normA.startsWith(normQuery) && !normB.startsWith(normQuery)) return -1;
    if (!normA.startsWith(normQuery) && normB.startsWith(normQuery)) return 1;

    return (a.fullName || a.name || '').localeCompare(b.fullName || b.name || '');
  });

  return uniqueProfiles.slice(0, 30);
}

/**
 * Admin One-Time Migration:
 * Loops over all registered users in the `users` collection and adds or refreshes `searchKeywords`.
 * Safe to run repeatedly (only updates documents that need keyword generation/updates).
 */
export async function migrateAllUsersSearchKeywords(): Promise<{
  ok: boolean;
  total: number;
  updated: number;
  error?: string;
}> {
  if (!isFirebaseConfigured) {
    return { ok: false, total: 0, updated: 0, error: 'Firebase not configured' };
  }
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, total: 0, updated: 0, error: 'Not authenticated with Firebase' };
  }

  try {
    const snap = await getDocs(collection(db, 'users'));
    let updated = 0;
    const total = snap.docs.length;
    let batch = writeBatch(db);
    let batchCount = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const existingKeywords: string[] = Array.isArray(data.searchKeywords)
        ? (data.searchKeywords as string[])
        : [];

      const rawFullName = String(data.fullName || data.name || data.displayName || '').trim();
      const resolved = resolveNameParts(
        rawFullName,
        typeof data.firstName === 'string' ? data.firstName : undefined,
        typeof (data.surname ?? data.lastName) === 'string'
          ? String(data.surname ?? data.lastName)
          : undefined
      );

      const username = String(data.username || data.handle || docSnap.id.slice(0, 8)).trim();
      const newKeywords = buildSearchKeywords(resolved.firstName, resolved.surname, username);

      // Safe to run more than once: only write if keywords changed or are missing
      const isSame =
        existingKeywords.length === newKeywords.length &&
        existingKeywords.every((kw, idx) => kw === newKeywords[idx]);

      if (!isSame) {
        batch.update(docSnap.ref, {
          searchKeywords: newKeywords,
          updatedAt: serverTimestamp(),
        });
        updated++;
        batchCount++;

        if (batchCount >= 450) {
          await batch.commit();
          batch = writeBatch(db);
          batchCount = 0;
        }
      }
    }

    if (batchCount > 0) {
      await batch.commit();
    }

    return { ok: true, total, updated };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : err instanceof Error
        ? err.message
        : 'unknown-error';
    return { ok: false, total: 0, updated: 0, error: code };
  }
}

export async function matchCloudContactsByPhone(
  contacts: Array<{ name: string; tel: string[] }>
): Promise<MatchedSchoolStageContact[]> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) return [];
  const matches: MatchedSchoolStageContact[] = [];
  const seenUids = new Set<string>([user.uid]);
  const myPhoneNorm = user.phoneNumber ? normalizePhonePlus27(user.phoneNumber) : '';

  // 1. Direct match against Firestore 'users' collection (works for Phone Auth & Email-verified accounts)
  const phoneToUser = new Map<string, CloudPublicProfile>();
  try {
    const directRes = await fetchAllCloudUsersDirect();
    for (const entry of directRes.users) {
      if (!entry.phone) continue;
      if (entry.uid === user.uid || entry.firebaseUid === user.uid || entry.id === user.uid) {
        continue;
      }
      const norm = normalizePhonePlus27(entry.phone);
      if (norm && norm !== myPhoneNorm) {
        phoneToUser.set(norm, entry);
      }
    }
  } catch {
    // Fall through to phone_lookup if available
  }

  for (const contact of contacts.slice(0, 120)) {
    for (const rawTel of contact.tel.slice(0, 4)) {
      const e164 = normalizePhonePlus27(rawTel);
      if (!e164 || !isValidStrictE164(e164) || (myPhoneNorm && e164 === myPhoneNorm)) continue;
      const directMatch = phoneToUser.get(e164);
      if (directMatch) {
        const targetUid = directMatch.uid || directMatch.id;
        if (targetUid && !seenUids.has(targetUid)) {
          seenUids.add(targetUid);
          matches.push({
            contactName: contact.name || e164,
            matchedBy: 'phone',
            user: {
              ...directMatch,
              phone: e164,
              isPhoneContact: true,
            },
          });
        }
        continue;
      }

      if (!user.emailVerified) continue;
      const phoneHash = await hashPhoneE164(e164);
      const path = `phone_lookup/${phoneHash}`;
      try {
        const snap = await getDoc(doc(db, 'phone_lookup', phoneHash));
        if (!snap.exists()) continue;
        const data = snap.data();
        const targetUid = String(data.uid || '');
        if (!targetUid || seenUids.has(targetUid)) continue;
        seenUids.add(targetUid);
        const publicProfile = await fetchCloudPublicProfileByUid(targetUid);
        const userRecord: DiscoveryUser = publicProfile
          ? {
              ...publicProfile,
              phone: e164,
              isPhoneContact: true,
            }
          : {
              id: targetUid,
              name: String(data.name || contact.name || e164),
              username: targetUid.slice(0, 8),
              phone: e164,
              accountKind: 'public',
              role: 'Public / Parent / Elder',
              schoolName: data.schoolName ? String(data.schoolName) : undefined,
              avatarKey: String(data.avatarKey || 'avatar-parent'),
              isPhoneContact: true,
              isOnline: true,
              lastSeen: 'Online',
            };
        matches.push({
          contactName: contact.name || e164,
          matchedBy: 'phone',
          user: userRecord,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  }
  return matches;
}

export function subscribeCloudPublicDirectory(
  onProfiles: (profiles: CloudPublicProfile[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) {
    return () => {};
  }
  const path = 'public_profiles';
  const myUid = user.uid;
  const myEmail = (user.email || '').trim().toLowerCase();
  const myPhoneNorm = user.phoneNumber ? normalizePhonePlus27(user.phoneNumber) : '';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list: CloudPublicProfile[] = snapshot.docs
        .map((d) => mapDocToCloudPublicProfile(d.id, d.data()))
        .filter((mapped) => {
          if (mapped.uid === myUid || mapped.id === myUid || mapped.firebaseUid === myUid) {
            return false;
          }
          const mappedEmail = (mapped.email || '').trim().toLowerCase();
          if (myEmail && mappedEmail && mappedEmail === myEmail) return false;
          const mappedPhoneNorm = mapped.phone ? normalizePhonePlus27(mapped.phone) : '';
          if (myPhoneNorm && mappedPhoneNorm && mappedPhoneNorm === myPhoneNorm) return false;
          return true;
        });
      onProfiles(list);
    },
    () => {
      // ignore if public_profiles listener is unavailable; direct users listener runs alongside
    }
  );
}

export function buildSharedChatId(uidA: string, uidB: string): string {
  const a = sanitizeSafeId(uidA);
  const b = sanitizeSafeId(uidB);
  if (!a || !b) return '';
  return [a, b].sort().join('_').slice(0, 128);
}

export function isSharedCloudChatId(chatId: string | null | undefined): boolean {
  if (!chatId) return false;
  return chatId.includes('__') || (chatId.includes('_') && !chatId.startsWith('chat-'));
}

export function extractPeerUidFromChatId(chatId: string, myUid: string): string {
  const cleanId = (chatId || '').trim();
  const cleanMy = (myUid || '').trim();
  if (!cleanId) return '';
  if (cleanId.includes('__')) {
    if (cleanMy && cleanId.startsWith(`${cleanMy}__`)) {
      return cleanId.slice(cleanMy.length + 2);
    }
    if (cleanMy && cleanId.endsWith(`__${cleanMy}`)) {
      return cleanId.slice(0, -(cleanMy.length + 2));
    }
    return cleanId.split('__').find((part) => part && part !== cleanMy) || '';
  }
  if (cleanMy && cleanId.startsWith(`${cleanMy}_`)) {
    return cleanId.slice(cleanMy.length + 1);
  }
  if (cleanMy && cleanId.endsWith(`_${cleanMy}`)) {
    return cleanId.slice(0, -(cleanMy.length + 1));
  }
  return cleanId.split('_').find((part) => part && part !== cleanMy) || '';
}

export function normalizeToCanonicalChatId(rawThreadId: string, myUid: string): string {
  const safe = sanitizeSafeId(rawThreadId);
  if (!safe) return '';
  if (safe.startsWith('chat-')) {
    const stripped = sanitizeSafeId(safe.slice(5));
    if (stripped && stripped !== myUid) {
      return buildSharedChatId(myUid, stripped);
    }
  }
  if (safe.includes('__')) {
    const peer = extractPeerUidFromChatId(safe, myUid);
    if (myUid && peer && peer !== myUid) return buildSharedChatId(myUid, peer);
    const parts = safe.split('__').filter(Boolean);
    if (parts.length === 2) return buildSharedChatId(parts[0], parts[1]);
  }
  if (safe.includes('_')) {
    const peer = extractPeerUidFromChatId(safe, myUid);
    if (myUid && peer && peer !== myUid) {
      return buildSharedChatId(myUid, peer);
    }
    return safe;
  }
  return buildSharedChatId(myUid, safe);
}

export interface ResolvedActiveFriendAccount {
  uid: string;
  matched: boolean;
  profile?: CloudPublicProfile;
}

export async function resolveActiveFriendAccount(friend: {
  uid?: string;
  email?: string;
  phone?: string;
  displayName?: string;
}): Promise<ResolvedActiveFriendAccount> {
  const candidateUid = friend.uid ? sanitizeSafeId(friend.uid) : '';
  if (!isFirebaseConfigured) {
    return { uid: candidateUid, matched: false };
  }
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return { uid: candidateUid, matched: false };
  const myUid = sanitizeSafeId(user.uid);

  const toResolved = (snapId: string, data: Record<string, unknown>): ResolvedActiveFriendAccount => ({
    uid: snapId,
    matched: true,
    profile: mapDocToCloudPublicProfile(snapId, data),
  });

  // 1. Verify recipient uid exists directly in Firestore users or public_profiles collection
  if (candidateUid) {
    try {
      const userSnap = await getDoc(doc(db, 'users', candidateUid));
      if (userSnap.exists()) {
        return toResolved(userSnap.id, userSnap.data() as Record<string, unknown>);
      }
    } catch {
      // Fall through to public_profiles / email / phone / display name lookup
    }
    try {
      const pubSnap = await getDoc(doc(db, 'public_profiles', candidateUid));
      if (pubSnap.exists()) {
        return toResolved(pubSnap.id, pubSnap.data() as Record<string, unknown>);
      }
    } catch {
      // Fall through to email / phone / display name lookup
    }
  }

  // 2. Fallback lookup by email
  const cleanEmail = (friend.email || '').trim().toLowerCase();
  if (cleanEmail && cleanEmail.includes('@')) {
    try {
      const byEmail = await getDocs(
        query(collection(db, 'users'), where('email', '==', cleanEmail), limit(5))
      );
      const hit = byEmail.docs.find((d) => d.id !== myUid);
      if (hit) {
        return toResolved(hit.id, hit.data() as Record<string, unknown>);
      }
    } catch {
      // Fall through to phone lookup
    }
  }

  // 3. Fallback lookup by normalized phone or raw phone
  const rawPhone = (friend.phone || '').trim();
  if (rawPhone) {
    const normalizedPhone = normalizePhonePlus27(rawPhone) || rawPhone;
    const phoneQueries: Array<[string, string]> = [
      ['normalizedPhone', normalizedPhone],
      ['phone', normalizedPhone],
      ['phoneNumber', normalizedPhone],
      ['phone', rawPhone],
    ];
    for (const [field, val] of phoneQueries) {
      if (!val) continue;
      try {
        const byPhone = await getDocs(
          query(collection(db, 'users'), where(field, '==', val), limit(5))
        );
        const hit = byPhone.docs.find((d) => d.id !== myUid);
        if (hit) {
          return toResolved(hit.id, hit.data() as Record<string, unknown>);
        }
      } catch {
        // Continue trying next phone field
      }
    }
  }

    // 4. Fallback lookup by matching display name in public_profiles (directory-readable) & users
  const rawName = (friend.displayName || '').trim();
  const cleanNameLower = rawName.toLowerCase();
  if (
    cleanNameLower &&
    cleanNameLower.length >= 2 &&
    cleanNameLower !== 'schoolstage member' &&
    cleanNameLower !== 'schoolstage friend' &&
    cleanNameLower !== 'member'
  ) {
    const nameQueries: Array<[string, string]> = [
      ['nameLower', cleanNameLower],
      ['searchName', cleanNameLower],
      ['fullNameLowercase', cleanNameLower],
      ['fullName', rawName],
      ['displayName', rawName],
      ['name', rawName],
    ];
    for (const colName of ['public_profiles', 'users'] as const) {
      for (const [field, val] of nameQueries) {
        try {
          const byName = await getDocs(
            query(collection(db, colName), where(field, '==', val), limit(5))
          );
          const hit = byName.docs.find((d) => d.id !== myUid);
          if (hit) {
            return toResolved(hit.id, hit.data() as Record<string, unknown>);
          }
        } catch {
          // Continue trying next field/collection
        }
      }
    }

    // Bounded case-insensitive fallback scan on public_profiles
    for (const colName of ['public_profiles', 'users'] as const) {
      try {
        const scanSnap = await getDocs(query(collection(db, colName), limit(100)));
        const normalizedTarget = cleanNameLower.replace(/\s+/g, ' ');
        const matchedDoc = scanSnap.docs.find((d) => {
          if (d.id === myUid) return false;
          const data = d.data() as Record<string, unknown>;
          const candidates = [
            typeof data.fullName === 'string' ? data.fullName : '',
            typeof data.displayName === 'string' ? data.displayName : '',
            typeof data.name === 'string' ? data.name : '',
            [
              typeof data.firstName === 'string' ? data.firstName : '',
              typeof (data.surname ?? data.lastName) === 'string'
                ? String(data.surname ?? data.lastName)
                : '',
            ]
              .filter(Boolean)
              .join(' '),
          ]
            .map((s) => s.trim().toLowerCase().replace(/\s+/g, ' '))
            .filter(Boolean);
          return candidates.includes(normalizedTarget);
        });
        if (matchedDoc) {
          return toResolved(matchedDoc.id, matchedDoc.data() as Record<string, unknown>);
        }
      } catch {
        // Ignore scan failure
      }
    }
  }

  return { uid: '', matched: false };
}

  

export async function resolveActiveFriendUid(friend: {
  uid?: string;
  email?: string;
  phone?: string;
  displayName?: string;
}): Promise<string> {
  const candidateUid = friend.uid ? sanitizeSafeId(friend.uid) : '';
  const resolved = await resolveActiveFriendAccount(friend);
  return resolved.matched ? resolved.uid : candidateUid;
}

export async function repairCloudChatLink(params: {
  oldPeerId: string;
  activePeerUid: string;
  activeProfile?: CloudPublicProfile;
  localProfile?: PushTokenProfileMeta;
}): Promise<string | null> {
  if (!isFirebaseConfigured || !params.activePeerUid) return null;
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return null;
  const myUid = sanitizeSafeId(user.uid);
  const activePeerUid = sanitizeSafeId(params.activePeerUid);
  const oldPeerId = sanitizeSafeId(params.oldPeerId || '');
  if (!myUid || !activePeerUid || myUid === activePeerUid) return null;

  const chatId = await ensureCloudPrivateThread(activePeerUid, {
    email: undefined,
    phone: params.activeProfile?.phone,
  });

  if (oldPeerId && oldPeerId !== activePeerUid) {
    // Save repaired friend edge with active UID and remove stale old friend edge
    if (params.activeProfile) {
      await saveCloudSavedFriend(
        {
          id: activePeerUid,
          name:
            params.activeProfile.fullName ||
            params.activeProfile.displayName ||
            params.activeProfile.name ||
            'SchoolStage Friend',
          school: params.activeProfile.schoolName || '',
          avatar: params.activeProfile.photoUrl || params.activeProfile.avatarKey || 'avatar-parent',
          lastMessage: '',
          lastTimestamp: Date.now(),
        },
        params.localProfile
      ).catch(() => false);
    }
    try {
      await deleteDoc(doc(db, 'users', myUid, 'friends', oldPeerId));
    } catch {
      // Old friend doc may not exist
    }
  }

  return chatId;
}

export async function removeStaleChatRowFromFirestore(params: {
  peerId: string;
  chatId?: string;
}): Promise<void> {
  if (!isFirebaseConfigured) return;
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return;
  const myUid = sanitizeSafeId(user.uid);
  const peerId = params.peerId ? sanitizeSafeId(params.peerId) : '';
  const chatId = params.chatId ? sanitizeSafeId(params.chatId) : '';

  if (peerId && peerId !== myUid) {
    try {
      await deleteDoc(doc(db, 'users', myUid, 'friends', peerId));
    } catch {
      // Ignore missing friend doc
    }
  }
  if (chatId) {
    try {
      await deleteDoc(doc(db, 'chats', chatId));
    } catch {
      // Ignore missing chat doc
    }
    if (chatId.includes('__')) {
      try {
        await deleteDoc(doc(db, 'privateThreads', chatId));
      } catch {
        // Ignore missing legacy thread doc
      }
    }
  }
}

export async function ensureCloudPrivateThread(
  peerUid: string,
  peerLookup?: { email?: string; phone?: string; displayName?: string }
): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return null;
  const myUid = sanitizeSafeId(user.uid);
  const resolved = await resolveActiveFriendAccount({
    uid: peerUid,
    email: peerLookup?.email,
    phone: peerLookup?.phone,
    displayName: peerLookup?.displayName,
  });
  const resolvedPeerUid = sanitizeSafeId(resolved.matched ? resolved.uid : peerUid);
  if (!resolvedPeerUid || myUid === resolvedPeerUid) return null;

  const participants = [myUid, resolvedPeerUid].sort();
  const chatId = buildSharedChatId(myUid, resolvedPeerUid);
  const path = `chats/${chatId}`;
  const chatRef = doc(db, 'chats', chatId);

  try {
    let exists = false;
    try {
      const existing = await getDoc(chatRef);
      exists = existing.exists();
    } catch {
      exists = false;
    }
    if (!exists) {
      await setDoc(
        chatRef,
        {
          participants,
          lastMessage: '',
          lastMessageAt: '',
          unreadCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
    return chatId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendCloudPrivateMessage(
  threadId: string,
  msg: Omit<ChatMessage, 'id' | 'timestamp'>,
  senderProfile: UserProfile,
  clientMessageId?: string
): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return null;
  const myUid = sanitizeSafeId(user.uid);
  const safeChatId = normalizeToCanonicalChatId(threadId, myUid);
  if (!safeChatId) return null;
  const messagesPath = `chats/${safeChatId}/messages`;
  const nowMs = Date.now();
  const peerUid = extractPeerUidFromChatId(safeChatId, myUid);
  const participants = peerUid ? [myUid, peerUid].sort() : [myUid];

  const payload: Record<string, unknown> = {
    senderUid: myUid,
    senderName: clampStr(senderProfile.name || user.displayName || 'Member', 80) || 'Member',
    senderAvatarKey: sanitizeAvatarKey(senderProfile.avatarKey) || 'avatar-parent',
    kind: msg.kind,
    status: 'sent',
    deliveredAt: null,
    readAt: null,
    timestampLabel:
      clampStr(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 40) ||
      'Now',
    readByPeer: false,
    deletedForEveryone: false,
    deletedForUids: [],
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (peerUid) {
    payload.receiverId = sanitizeSafeId(peerUid);
  }

  if (msg.isForwarded) {
    payload.isForwarded = true;
    if (typeof msg.forwardedFrom === 'string' && msg.forwardedFrom.trim()) {
      payload.forwardedFrom = clampStr(msg.forwardedFrom, 80);
    }
  }
  if (typeof msg.text === 'string') {
    payload.text = clampStr(msg.text, 2000);
  }
  if (
    typeof msg.mediaUrl === 'string' &&
    msg.mediaUrl.length > 0 &&
    msg.mediaUrl.length <= 2048 &&
    !msg.mediaUrl.startsWith('blob:')
  ) {
    payload.mediaUrl = clampStr(msg.mediaUrl, 2048);
  }
  if (typeof msg.mediaCaption === 'string') {
    payload.mediaCaption = clampStr(msg.mediaCaption, 500);
  }
  if (typeof msg.fileName === 'string') {
    payload.fileName = clampStr(msg.fileName, 200);
  }
  if (msg.location) {
    payload.location = {
      placeName: clampStr(msg.location.placeName, 120) || 'Pinned Location',
      address: clampStr(msg.location.address, 240) || 'Location',
      lat: Number(msg.location.lat) || 0,
      lng: Number(msg.location.lng) || 0,
      timestamp: clampStr(msg.location.timestamp, 40) || 'Now',
    };
  }
  if (msg.voiceNote) {
    const cleanAudioUrl =
      typeof msg.voiceNote.audioUrl === 'string' &&
      msg.voiceNote.audioUrl.length > 0 &&
      msg.voiceNote.audioUrl.length <= 2048 &&
      !msg.voiceNote.audioUrl.startsWith('blob:')
        ? clampStr(msg.voiceNote.audioUrl, 2048)
        : undefined;
    payload.voiceNote = {
      durationSec: Math.min(600, Math.max(0, Number(msg.voiceNote.durationSec) || 0)),
      waveform: (msg.voiceNote.waveform || []).slice(0, 64).map((n) => Number(n) || 0),
      label: clampStr(msg.voiceNote.label, 80) || 'Audio message',
      ...(cleanAudioUrl ? { audioUrl: cleanAudioUrl } : {}),
    };
  }

  try {
    if (peerUid && !user.isAnonymous) {
      const blockState = await checkCloudBlockRelationship(peerUid);
      if (blockState.eitherBlocked) {
        return null;
      }
    }
    const chatRef = doc(db, 'chats', safeChatId);
    const preview =
      msg.kind === 'location'
        ? `Location: ${msg.location?.placeName || 'Shared pin'}`
        : msg.kind === 'voice'
        ? '🎤 Voice note'
        : msg.kind === 'audio'
        ? `Music: ${msg.fileName || 'Audio track'}`
        : msg.kind === 'image'
        ? 'Photo'
        : msg.kind === 'video'
        ? 'Video'
        : clampStr(msg.text || '', 500);
    const safeMsgRef = clientMessageId
      ? doc(db, 'chats', safeChatId, 'messages', sanitizeSafeId(clientMessageId))
      : doc(collection(db, 'chats', safeChatId, 'messages'));

    let chatExists = false;
    try {
      const existingChat = await getDoc(chatRef);
      chatExists = existingChat.exists();
    } catch {
      // Allow get can throw permission-denied when the chat doc does not exist yet
      chatExists = false;
    }
    if (!chatExists && participants.length === 2) {
      try {
        await setDoc(
          chatRef,
          {
            participants,
            lastMessage: clampStr(preview, 500),
            lastMessageAt: clampStr(String(payload.timestampLabel), 64),
            unreadCount: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch {
        // Doc may have been created concurrently by the peer; proceed to update after sending
        chatExists = true;
      }
    }
    await setDoc(safeMsgRef, payload);
    if (chatExists) {
      await updateDoc(chatRef, {
        lastMessage: clampStr(preview, 500),
        lastMessageAt: clampStr(String(payload.timestampLabel), 64),
        unreadCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    if (peerUid) {
      void sendPushNotification(
        peerUid,
        clampStr(senderProfile.name || user.displayName || 'SchoolStage Message', 80),
        clampStr(preview || 'New message on SchoolStage', 200),
        safeChatId,
        'message'
      );
    }
    return safeMsgRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, messagesPath);
  }
}

export async function updateCloudTypingStatus(
  threadId: string,
  status: TypingActivityStatus
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || !threadId) return;
  const myUid = sanitizeSafeId(user.uid);
  const safeChatId = normalizeToCanonicalChatId(threadId, myUid);
  if (!safeChatId) return;
  try {
    await updateDoc(doc(db, 'chats', safeChatId), {
      [`typingStatus.${myUid}`]: status,
      [`typingUpdatedAt.${myUid}`]: status ? Date.now() : null,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore transient typing broadcast errors (e.g. thread not yet provisioned in cloud)
  }
}

export async function deleteCloudMessageForMe(
  threadId: string,
  messageId: string
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || !threadId || !messageId) return;
  const myUid = sanitizeSafeId(user.uid);
  const safeChatId = normalizeToCanonicalChatId(threadId, myUid);
  const safeMessageId = sanitizeSafeId(messageId);
  const path = `chats/${safeChatId}/messages/${safeMessageId}`;
  try {
    await updateDoc(doc(db, 'chats', safeChatId, 'messages', safeMessageId), {
      deletedForUids: arrayUnion(myUid),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudMessageForEveryone(
  threadId: string,
  messageId: string
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || !threadId || !messageId) return;
  const safeChatId = normalizeToCanonicalChatId(threadId, sanitizeSafeId(user.uid));
  const safeMessageId = sanitizeSafeId(messageId);
  const path = `chats/${safeChatId}/messages/${safeMessageId}`;
  try {
    await updateDoc(doc(db, 'chats', safeChatId, 'messages', safeMessageId), {
      kind: 'text',
      text: 'This message was deleted',
      mediaUrl: '',
      mediaCaption: '',
      fileName: '',
      location: deleteField(),
      voiceNote: deleteField(),
      deletedForEveryone: true,
      deletedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearCloudPrivateThreadForMe(threadId: string): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || !threadId) return;
  const myUid = sanitizeSafeId(user.uid);
  const safeChatId = normalizeToCanonicalChatId(threadId, myUid);
  const path = `chats/${safeChatId}`;
  try {
    await updateDoc(doc(db, 'chats', safeChatId), {
      [`clearedAtByUid.${myUid}`]: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeCloudPrivateThreads(
  onThreads: (threads: PrivateChatThread[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return () => {};
  const myUid = user.uid;
  const path = 'chats';
  const q = query(
    collection(db, path),
    where('participants', 'array-contains', myUid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const threads: PrivateChatThread[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const participants = Array.isArray(data.participants)
            ? data.participants.filter((id): id is string => typeof id === 'string')
            : [];
          const uidA = participants[0] || String(data.uidA || '');
          const uidB = participants[1] || String(data.uidB || '');
          const rawTyping =
            data.typingStatus && typeof data.typingStatus === 'object'
              ? (data.typingStatus as Record<string, TypingActivityStatus>)
              : undefined;
          const rawTypingUpdatedAt =
            data.typingUpdatedAt && typeof data.typingUpdatedAt === 'object'
              ? (data.typingUpdatedAt as Record<string, number>)
              : undefined;
          const rawCleared =
            data.clearedAtByUid && typeof data.clearedAtByUid === 'object'
              ? (data.clearedAtByUid as Record<string, number>)
              : undefined;
          const updatedAtMs =
            data.updatedAt instanceof Timestamp
              ? data.updatedAt.toMillis()
              : data.createdAt instanceof Timestamp
              ? data.createdAt.toMillis()
              : 0;
          const unreadCount =
            typeof data.unreadCount === 'number' && Number.isFinite(data.unreadCount)
              ? Math.max(0, Math.floor(data.unreadCount))
              : 0;
          return {
            id: d.id,
            participantIds: [uidA, uidB] as [string, string],
            messages: [],
            unreadCount,
            lastMessageText:
              typeof data.lastMessage === 'string'
                ? data.lastMessage
                : typeof data.lastMessageText === 'string'
                ? data.lastMessageText
                : '',
            lastMessageAt: typeof data.lastMessageAt === 'string' ? data.lastMessageAt : '',
            updatedAtMs,
            typingStatus: rawTyping,
            typingUpdatedAt: rawTypingUpdatedAt,
            clearedAtByUserId: rawCleared,
          };
        })
        .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onThreads(threads);
    },
    (error) => {
      if (user.isAnonymous || (!user.emailVerified && isFirestorePermissionError(error))) {
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function mapCloudMessageDoc(
  d: { id: string; data: () => Record<string, unknown>; metadata?: { hasPendingWrites?: boolean } },
  viewerUid: string
): ChatMessage {
  const data = d.data();
  const senderUid = String(data.senderUid || '');
  const hasPendingWrites = Boolean(d.metadata?.hasPendingWrites);
  const resolvedStatus: MessageDeliveryStatus =
    senderUid === viewerUid && hasPendingWrites
      ? 'sending'
      : data.readByPeer || data.status === 'read'
      ? 'read'
      : data.status === 'delivered'
      ? 'delivered'
      : 'sent';
  const createdMs =
    typeof data.createdAtMs === 'number'
      ? data.createdAtMs
      : data.createdAt instanceof Timestamp
      ? data.createdAt.toMillis()
      : 0;
  const deletedForUserIds = Array.isArray(data.deletedForUids)
    ? data.deletedForUids.filter((id): id is string => typeof id === 'string')
    : [];
  return {
    id: d.id,
    senderId: senderUid,
    senderName: String(data.senderName || 'Member'),
    senderAvatarKey: String(data.senderAvatarKey || 'avatar-parent'),
    kind: (data.kind as ChatMessage['kind']) || 'text',
    status: resolvedStatus,
    isForwarded: Boolean(data.isForwarded),
    forwardedFrom:
      typeof data.forwardedFrom === 'string' && data.forwardedFrom
        ? data.forwardedFrom
        : undefined,
    text: typeof data.text === 'string' ? data.text : undefined,
    mediaUrl: typeof data.mediaUrl === 'string' && data.mediaUrl ? data.mediaUrl : undefined,
    mediaCaption:
      typeof data.mediaCaption === 'string' && data.mediaCaption
        ? data.mediaCaption
        : undefined,
    fileName: typeof data.fileName === 'string' && data.fileName ? data.fileName : undefined,
    location: data.location as ChatMessage['location'],
    voiceNote: data.voiceNote as ChatMessage['voiceNote'],
    timestamp: String(data.timestampLabel || 'Now'),
    createdAtMs: createdMs,
    deliveredAt:
      data.deliveredAt instanceof Timestamp ? data.deliveredAt.toMillis() : undefined,
    readAt: data.readAt instanceof Timestamp ? data.readAt.toMillis() : undefined,
    readBy: data.readByPeer || data.status === 'read' ? [senderUid, viewerUid] : [senderUid],
    deletedForUserIds,
    deletedForEveryone: Boolean(data.deletedForEveryone),
    deletedAt: typeof data.deletedAt === 'string' ? data.deletedAt : undefined,
  };
}

export function subscribeCloudThreadMessages(
  threadId: string,
  onMessages: (messages: ChatMessage[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !threadId) return () => {};
  const safeChatId = normalizeToCanonicalChatId(threadId, sanitizeSafeId(user.uid));
  if (!safeChatId) return () => {};
  const path = `chats/${safeChatId}/messages`;
  // Ordered chronologically by createdAt (newest 500 messages kept in sync in real time)
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limitToLast(500));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const msgs: ChatMessage[] = snapshot.docs.map((d) => mapCloudMessageDoc(d, user.uid));
      onMessages(msgs);
    },
    (error) => {
      if (user.isAnonymous || (!user.emailVerified && isFirestorePermissionError(error))) {
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function markCloudMessagesDelivered(
  threadId: string,
  messages: ChatMessage[]
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !threadId) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const safeChatId = normalizeToCanonicalChatId(threadId, sanitizeSafeId(user.uid));
  const candidates = messages
    .filter(
      (m) =>
        m.senderId !== user.uid &&
        m.status !== 'sending' &&
        !m.pendingOffline &&
        (!m.status || m.status === 'sent') &&
        !m.readBy?.includes(user.uid)
    )
    .slice(-50);
  if (candidates.length === 0) return;

  try {
    const batch = writeBatch(db);
    for (const m of candidates) {
      batch.update(doc(db, 'chats', safeChatId, 'messages', sanitizeSafeId(m.id)), {
        status: 'delivered',
        deliveredAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch {
    for (const m of candidates) {
      try {
        await updateDoc(doc(db, 'chats', safeChatId, 'messages', sanitizeSafeId(m.id)), {
          status: 'delivered',
          deliveredAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore if already updated or permission mismatch
      }
    }
  }
}

export interface CloudThreadSummarySync {
  unreadCount: number;
  lastMessageText?: string;
  lastMessageAt?: string;
  updatedAtMs?: number;
  latestMessages: ChatMessage[];
}

export async function markCloudThreadLatestDelivered(
  threadId: string,
  clearedAtMs = 0
): Promise<CloudThreadSummarySync | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !threadId) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const safeChatId = normalizeToCanonicalChatId(threadId, sanitizeSafeId(user.uid));
  const path = `chats/${safeChatId}/messages`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    let unreadCount = 0;
    const latestMessages: ChatMessage[] = [];
    const toDeliver: Array<{ id: string; mapped: ChatMessage }> = [];

    for (const d of snap.docs) {
      const data = d.data();
      const mapped = mapCloudMessageDoc(d, user.uid);
      const isHiddenForMe =
        Boolean(mapped.deletedForUserIds?.includes(user.uid)) ||
        (clearedAtMs > 0 && typeof mapped.createdAtMs === 'number' && mapped.createdAtMs <= clearedAtMs);
      if (!isHiddenForMe) {
        latestMessages.push(mapped);
      }

      const senderUid = String(data.senderUid || '');
      if (senderUid && senderUid !== user.uid && !data.readByPeer && !isHiddenForMe) {
        unreadCount += 1;
        if (!data.status || data.status === 'sent') {
          toDeliver.push({ id: d.id, mapped });
        }
      }
    }

    if (toDeliver.length > 0) {
      const nowMs = Date.now();
      try {
        const batch = writeBatch(db);
        for (const item of toDeliver.slice(0, 50)) {
          batch.update(doc(db, 'chats', safeChatId, 'messages', item.id), {
            status: 'delivered',
            deliveredAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        for (const item of toDeliver.slice(0, 50)) {
          item.mapped.status = 'delivered';
          item.mapped.deliveredAt = nowMs;
        }
      } catch {
        for (const item of toDeliver.slice(0, 50)) {
          try {
            await updateDoc(doc(db, 'chats', safeChatId, 'messages', item.id), {
              status: 'delivered',
              deliveredAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            item.mapped.status = 'delivered';
            item.mapped.deliveredAt = nowMs;
          } catch {
            // ignore if already delivered/read
          }
        }
      }
    }

    latestMessages.reverse();
    const lastVisible = latestMessages[latestMessages.length - 1];
    const lastMessageText = lastVisible
      ? lastVisible.deletedForEveryone
        ? 'This message was deleted'
        : lastVisible.kind === 'location'
        ? `Location: ${lastVisible.location?.placeName || 'Shared pin'}`
        : lastVisible.kind === 'voice'
        ? 'Voice message'
        : lastVisible.kind === 'audio'
        ? `Music: ${lastVisible.fileName || 'Audio track'}`
        : lastVisible.kind === 'image'
        ? 'Photo'
        : lastVisible.kind === 'video'
        ? 'Video'
        : lastVisible.text || ''
      : undefined;

    return {
      unreadCount,
      lastMessageText,
      lastMessageAt: lastVisible?.timestamp,
      updatedAtMs: lastVisible?.createdAtMs,
      latestMessages,
    };
  } catch {
    return null;
  }
}

/**
 * Listens in real time for any incoming message with `status == 'sent'` in a chat thread
 * (using a single equality filter so no composite index is required) and immediately
 * batch-updates it to `delivered` + `deliveredAt: serverTimestamp()` while the receiver is
 * online — even before they open that specific chat.
 */
export function subscribeThreadPendingDeliveryReceipts(
  threadId: string,
  options?: {
    isChatCurrentlyReadVisible?: () => boolean;
    isSenderBlocked?: (senderUid: string) => boolean;
  }
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !threadId) return () => {};
  const myUid = sanitizeSafeId(user.uid);
  const safeChatId = normalizeToCanonicalChatId(threadId, myUid);
  if (!safeChatId) return () => {};
  const path = `chats/${safeChatId}/messages`;
  const q = query(collection(db, path), where('status', '==', 'sent'), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const incomingIds: string[] = [];
      for (const d of snapshot.docs) {
        const data = d.data();
        const senderUid = String(data.senderUid || '');
        if (!senderUid || senderUid === myUid) continue;
        if (options?.isSenderBlocked?.(senderUid)) continue;
        if (!data.readByPeer && data.status === 'sent') {
          incomingIds.push(d.id);
        }
      }
      if (incomingIds.length === 0) return;

      const markAsReadNow = Boolean(
        options?.isChatCurrentlyReadVisible?.() &&
          (typeof document === 'undefined' || document.visibilityState === 'visible')
      );
      if (markAsReadNow) {
        const batch = writeBatch(db);
        for (const msgId of incomingIds.slice(0, 50)) {
          batch.update(doc(db, 'chats', safeChatId, 'messages', msgId), {
            status: 'read',
            readByPeer: true,
            deliveredAt: serverTimestamp(),
            readAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'chats', safeChatId), {
          unreadCount: 0,
          updatedAt: serverTimestamp(),
        });
        void batch.commit().catch(() => {
          for (const msgId of incomingIds.slice(0, 50)) {
            void updateDoc(doc(db, 'chats', safeChatId, 'messages', msgId), {
              status: 'read',
              readByPeer: true,
              deliveredAt: serverTimestamp(),
              readAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        });
        return;
      }

      const batch = writeBatch(db);
      for (const msgId of incomingIds.slice(0, 50)) {
        batch.update(doc(db, 'chats', safeChatId, 'messages', msgId), {
          status: 'delivered',
          deliveredAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      void batch.commit().catch(() => {
        for (const msgId of incomingIds.slice(0, 50)) {
          void updateDoc(doc(db, 'chats', safeChatId, 'messages', msgId), {
            status: 'delivered',
            deliveredAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      });
    },
    () => {
      // ignore transient offline/permission listener errors
    }
  );
}

export async function markCloudMessagesRead(
  threadId: string,
  messages: ChatMessage[]
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !threadId) return;
  // Strictly refuse to send blue-tick Read receipts unless the screen/tab is actively visible
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return;
  }
  const safeChatId = normalizeToCanonicalChatId(threadId, sanitizeSafeId(user.uid));
  const candidates = messages
    .filter(
      (m) =>
        m.senderId !== user.uid &&
        m.status !== 'read' &&
        m.status !== 'sending' &&
        !m.pendingOffline &&
        !m.readBy?.includes(user.uid)
    )
    .slice(-50);
  if (candidates.length === 0) return;

  try {
    const batch = writeBatch(db);
    for (const m of candidates) {
      const updatePayload: Record<string, unknown> = {
        status: 'read',
        readByPeer: true,
        readAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (!m.deliveredAt) {
        updatePayload.deliveredAt = serverTimestamp();
      }
      batch.update(doc(db, 'chats', safeChatId, 'messages', sanitizeSafeId(m.id)), updatePayload);
    }
    batch.update(doc(db, 'chats', safeChatId), {
      unreadCount: 0,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch {
    for (const m of candidates) {
      try {
        const updatePayload: Record<string, unknown> = {
          status: 'read',
          readByPeer: true,
          readAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!m.deliveredAt) {
          updatePayload.deliveredAt = serverTimestamp();
        }
        await updateDoc(doc(db, 'chats', safeChatId, 'messages', sanitizeSafeId(m.id)), updatePayload);
      } catch {
        // ignore if already marked read
      }
    }
    try {
      await updateDoc(doc(db, 'chats', safeChatId), {
        unreadCount: 0,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore parent reset error
    }
  }
}

export function subscribeCloudStatuses(
  onStatuses: (statuses: StatusUpdate[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
  const path = 'statuses';
  const q = query(collection(db, path), where('visibility', '==', 'Public'), limit(40));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: StatusUpdate[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date();
        return {
          id: d.id,
          ownerId: String(data.ownerUid || ''),
          ownerType: data.ownerType === 'school' ? 'school' : 'user',
          ownerName: String(data.ownerName || 'Member'),
          ownerAvatarKey: String(data.ownerAvatarKey || 'avatar-parent'),
          schoolName: data.schoolName ? String(data.schoolName) : undefined,
          kind: (data.kind as StatusUpdate['kind']) || 'text',
          text: String(data.text || ''),
          mediaKey: data.mediaKey ? String(data.mediaKey) : undefined,
          bgColor: data.bgColor ? String(data.bgColor) : undefined,
          visibility: data.visibility === 'Friends only' ? 'Friends only' : 'Public',
          createdAt: ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          expiresAtLabel: '24h Cloud Status',
          likes: Number(data.likesCount) || 0,
          shares: Number(data.sharesCount) || 0,
        };
      });
      onStatuses(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createCloudStatus(
  status: Omit<StatusUpdate, 'id' | 'createdAt' | 'likes' | 'shares'>,
  ownerProfile: UserProfile
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return;
  const path = 'statuses';
  try {
    await addDoc(collection(db, path), {
      ownerUid: sanitizeSafeId(user.uid),
      ownerType: status.ownerType === 'school' ? 'school' : 'user',
      ownerName: clampStr(ownerProfile.name || status.ownerName, 80) || 'Member',
      ownerAvatarKey: sanitizeAvatarKey(ownerProfile.avatarKey || status.ownerAvatarKey),
      schoolName: clampStr(ownerProfile.schoolName || status.schoolName || '', 120),
      kind: status.kind,
      text: clampStr(status.text || 'Update on SchoolStage', 1000),
      mediaKey: clampStr(status.mediaKey || '', 2048),
      bgColor: clampStr(status.bgColor || '', 24),
      visibility: status.visibility === 'Friends only' ? 'Friends only' : 'Public',
      likesCount: 0,
      sharesCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudStatus(statusId: string): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return;
  const safeId = sanitizeSafeId(statusId);
  const path = `statuses/${safeId}`;
  try {
    await deleteDoc(doc(db, 'statuses', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudContactRequests(
  onRequests: (requests: ContactRequest[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
  const path = 'contactRequests';
  const q = query(collection(db, path), where('toUid', '==', user.uid), limit(30));
  return onSnapshot(
    q,
    (snapshot) => {
      const reqs: ContactRequest[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date();
        return {
          id: d.id,
          fromUserId: String(data.fromUid || ''),
          toUserId: String(data.toUid || ''),
          message: String(data.message || 'Connect on SchoolStage'),
          createdAt: ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          status: (data.status as ContactRequest['status']) || 'pending',
        };
      });
      onRequests(reqs);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudCallSignals(
  onSignal: (signal: CloudCallSignal) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return () => {};
  const path = 'callSignals';
  const q = query(collection(db, path), where('toUid', '==', user.uid), limit(25));
  return onSnapshot(
    q,
    (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type !== 'added') return;
        const data = change.doc.data();
        onSignal({
          id: change.doc.id,
          fromUid: String(data.fromUid || ''),
          toUid: String(data.toUid || ''),
          callId: String(data.callId || ''),
          callType: data.callType === 'video' ? 'video' : 'audio',
          targetType: data.targetType === 'group' ? 'group' : 'private',
          targetId: String(data.targetId || ''),
          signalType: (data.signalType as CloudCallSignal['signalType']) || 'offer',
          fromName: String(data.fromName || 'SchoolStage Contact'),
          fromAvatarKey: String(data.fromAvatarKey || 'avatar-parent'),
          sdp: data.sdp as RTCSessionDescriptionInit | undefined,
          candidate: data.candidate as RTCIceCandidateInit | undefined,
        });
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function sendCloudCallSignal(params: {
  toUid: string;
  callId: string;
  callType: CallType;
  targetType: 'private' | 'group';
  targetId: string;
  signalType: 'offer' | 'answer' | 'ice' | 'reject' | 'hangup';
  fromName: string;
  fromAvatarKey: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return;
  const toUid = sanitizeSafeId(params.toUid);
  if (!toUid || toUid === user.uid) return;
  const path = 'callSignals';

  const payload: Record<string, unknown> = {
    fromUid: sanitizeSafeId(user.uid),
    toUid,
    callId: sanitizeSafeId(params.callId),
    callType: params.callType,
    targetType: params.targetType,
    targetId: sanitizeSafeId(params.targetId || params.callId),
    signalType: params.signalType,
    fromName: clampStr(params.fromName, 80) || 'Member',
    fromAvatarKey: sanitizeAvatarKey(params.fromAvatarKey),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.sdp && params.sdp.sdp && (params.sdp.type === 'offer' || params.sdp.type === 'answer')) {
    payload.sdp = {
      type: params.sdp.type,
      sdp: clampStr(params.sdp.sdp, 16000),
    };
  }
  if (params.candidate && params.candidate.candidate) {
    payload.candidate = {
      candidate: clampStr(params.candidate.candidate, 1024),
      sdpMid: clampStr(params.candidate.sdpMid ?? '0', 64),
      sdpMLineIndex: Math.min(32, Math.max(0, Math.trunc(Number(params.candidate.sdpMLineIndex) || 0))),
    };
  }

  try {
    await addDoc(collection(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudCallSignal(signalId: string): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !signalId) return;
  const safeId = sanitizeSafeId(signalId);
  try {
    await deleteDoc(doc(db, 'callSignals', safeId));
  } catch {
    // ignore cleanup error if already deleted
  }
}

// ============================================================================
// Live WebRTC Calls via Firestore calls/{callId} + ICE Candidate Subcollections
// ============================================================================

export async function createCloudCallSession(params: {
  callId: string;
  calleeUid: string;
  threadId: string;
  callType: CallType;
  callerName: string;
  callerAvatarKey: string;
  offer: RTCSessionDescriptionInit;
}): Promise<boolean> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return false;
  const callerUid = sanitizeSafeId(user.uid);
  const calleeUid = sanitizeSafeId(params.calleeUid);
  if (!calleeUid || calleeUid === callerUid) return false;
  if (!params.offer?.sdp) return false;

  const safeCallId = sanitizeSafeId(params.callId, `call_${Date.now()}`);
  const safeThreadId = normalizeToCanonicalChatId(
    params.threadId || makeCloudThreadId(callerUid, calleeUid),
    callerUid
  );
  const path = `calls/${safeCallId}`;

  try {
    await setDoc(doc(db, 'calls', safeCallId), {
      callerUid,
      calleeUid,
      participantUids: [callerUid, calleeUid],
      threadId: safeThreadId,
      callType: params.callType === 'video' ? 'video' : 'audio',
      status: 'ringing',
      callerName: clampStr(params.callerName, 80) || 'SchoolStage Contact',
      callerAvatarKey: sanitizeAvatarKey(params.callerAvatarKey),
      offer: {
        type: 'offer',
        sdp: clampStr(params.offer.sdp, 16000),
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    void sendPushNotification(
      calleeUid,
      clampStr(params.callerName, 80) || 'SchoolStage Contact',
      params.callType === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call',
      safeThreadId,
      params.callType === 'video' ? 'video_call' : 'voice_call',
      {
        callId: safeCallId,
        callType: params.callType === 'video' ? 'video' : 'audio',
        tag: safeCallId,
      }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return false;
  }
}

export async function answerCloudCallSession(
  callId: string,
  answer: RTCSessionDescriptionInit,
  callType: CallType
): Promise<boolean> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !callId || !answer?.sdp) return false;
  const safeCallId = sanitizeSafeId(callId);
  const path = `calls/${safeCallId}`;
  try {
    await updateDoc(doc(db, 'calls', safeCallId), {
      answer: {
        type: 'answer',
        sdp: clampStr(answer.sdp, 16000),
      },
      status: 'connected',
      callType: callType === 'video' ? 'video' : 'audio',
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return false;
  }
}

export async function updateCloudCallSessionStatus(
  callId: string,
  status: 'declined' | 'ended' | 'missed'
): Promise<boolean> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !callId) return false;
  const safeCallId = sanitizeSafeId(callId);
  try {
    await updateDoc(doc(db, 'calls', safeCallId), {
      status,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch {
    // ignore if call already reached a terminal state
    return false;
  }
}

export async function addCloudCallIceCandidate(
  callId: string,
  role: 'caller' | 'callee',
  candidate: RTCIceCandidateInit
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !callId || !candidate?.candidate) return;
  const safeCallId = sanitizeSafeId(callId);
  const sub = role === 'caller' ? 'callerCandidates' : 'calleeCandidates';
  try {
    await addDoc(collection(db, 'calls', safeCallId, sub), {
      senderUid: sanitizeSafeId(user.uid),
      candidate: clampStr(candidate.candidate, 2000),
      sdpMid: clampStr(candidate.sdpMid ?? '0', 128),
      sdpMLineIndex: Math.min(32, Math.max(0, Math.trunc(Number(candidate.sdpMLineIndex) || 0))),
      createdAt: serverTimestamp(),
    });
  } catch {
    // ignore transient candidate trickle failure if call ended
  }
}

function mapCloudCallSession(id: string, data: Record<string, unknown>): CloudCallSession | null {
  const offer = data.offer as RTCSessionDescriptionInit | undefined;
  if (!offer?.sdp) return null;
  const answer = data.answer as RTCSessionDescriptionInit | undefined;
  const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
  return {
    callId: id,
    callerUid: String(data.callerUid || ''),
    calleeUid: String(data.calleeUid || ''),
    participantUids: Array.isArray(data.participantUids)
      ? data.participantUids.map((u) => String(u))
      : [],
    threadId: String(data.threadId || ''),
    callType: data.callType === 'video' ? 'video' : 'audio',
    status: (data.status as CloudCallStatus) || 'ringing',
    callerName: String(data.callerName || 'SchoolStage Contact'),
    callerAvatarKey: String(data.callerAvatarKey || 'avatar-parent'),
    offer,
    answer: answer?.sdp ? answer : undefined,
    createdAtMs: createdTs,
  };
}

export function subscribeIncomingCloudCalls(
  onIncomingCall: (session: CloudCallSession) => boolean | void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return () => {};
  const path = 'calls';
  const q = query(collection(db, path), where('calleeUid', '==', user.uid), limit(100));
  const seenCallIds = new Set<string>();
  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      snapshot.docs.forEach((d) => {
        const data = d.data();
        if (data.status !== 'ringing') {
          seenCallIds.delete(d.id);
          return;
        }
        if (seenCallIds.has(d.id)) return;
        const session = mapCloudCallSession(d.id, data);
        if (!session) return;
        // Ignore stale ringing docs older than 2 minutes
        if (now - session.createdAtMs > 120_000) return;
        const accepted = onIncomingCall(session);
        if (accepted !== false) {
          seenCallIds.add(d.id);
        }
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudMissedCalls(
  onMissedCalls: (missed: CloudCallSession[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return () => {};
  const path = 'calls';
  const q = query(collection(db, path), where('calleeUid', '==', user.uid), limit(40));
  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const missedList: CloudCallSession[] = [];
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const session = mapCloudCallSession(d.id, data);
        if (!session) return;
        const isExplicitMissed = session.status === 'missed';
        // Treat stale unanswered ringing calls older than 45s (while callee was offline) as missed
        const isStaleUnanswered =
          session.status === 'ringing' && now - session.createdAtMs > 45_000 && now - session.createdAtMs < 7 * 86_400_000;
        if (isExplicitMissed || isStaleUnanswered) {
          missedList.push(session);
          if (isStaleUnanswered) {
            void updateCloudCallSessionStatus(session.callId, 'missed');
          }
        }
      });
      missedList.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onMissedCalls(missedList);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function fetchCloudMissedCalls(sinceMs = 0): Promise<CloudCallSession[]> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return [];
  const path = 'calls';
  try {
    const q = query(collection(db, path), where('calleeUid', '==', user.uid), limit(40));
    const snap = await getDocs(q);
    const now = Date.now();
    const list: CloudCallSession[] = [];
    for (const d of snap.docs) {
      const session = mapCloudCallSession(d.id, d.data());
      if (!session) continue;
      if (sinceMs > 0 && session.createdAtMs < sinceMs) continue;
      const isExplicitMissed = session.status === 'missed';
      const isStaleUnanswered =
        session.status === 'ringing' && now - session.createdAtMs > 45_000;
      if (isExplicitMissed || isStaleUnanswered) {
        list.push(session);
        if (isStaleUnanswered) {
          void updateCloudCallSessionStatus(session.callId, 'missed');
        }
      }
    }
    list.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export async function fetchCloudCallSessionById(callId: string): Promise<CloudCallSession | null> {
  const user = auth.currentUser;
  const safeCallId = sanitizeSafeId(callId);
  if (!isFirebaseConfigured || !user || !safeCallId) return null;
  try {
    const snap = await getDoc(doc(db, 'calls', safeCallId));
    if (!snap.exists()) return null;
    return mapCloudCallSession(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function fetchActiveIncomingCloudCall(): Promise<CloudCallSession | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous) return null;
  try {
    const q = query(collection(db, 'calls'), where('calleeUid', '==', user.uid), limit(100));
    const snap = await getDocs(q);
    const now = Date.now();
    const ringing: CloudCallSession[] = [];
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      if (data.status !== 'ringing') continue;
      const session = mapCloudCallSession(d.id, data);
      if (!session) continue;
      if (now - session.createdAtMs > 120_000) continue;
      ringing.push(session);
    }
    ringing.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    return ringing[0] || null;
  } catch {
    return null;
  }
}

export function subscribeCloudCallSession(
  callId: string,
  onUpdate: (session: CloudCallSession) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !callId) return () => {};
  const safeCallId = sanitizeSafeId(callId);
  const path = `calls/${safeCallId}`;
  return onSnapshot(
    doc(db, 'calls', safeCallId),
    (snap) => {
      if (!snap.exists()) return;
      const session = mapCloudCallSession(snap.id, snap.data());
      if (session) onUpdate(session);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeCloudCallCandidates(
  callId: string,
  remoteRole: 'caller' | 'callee',
  onCandidate: (candidate: RTCIceCandidateInit) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user || user.isAnonymous || !callId) return () => {};
  const safeCallId = sanitizeSafeId(callId);
  const sub = remoteRole === 'caller' ? 'callerCandidates' : 'calleeCandidates';
  const path = `calls/${safeCallId}/${sub}`;
  return onSnapshot(
    collection(db, 'calls', safeCallId, sub),
    (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type !== 'added') return;
        const data = change.doc.data();
        if (typeof data.candidate !== 'string' || !data.candidate) return;
        onCandidate({
          candidate: data.candidate,
          sdpMid: typeof data.sdpMid === 'string' ? data.sdpMid : '0',
          sdpMLineIndex: typeof data.sdpMLineIndex === 'number' ? data.sdpMLineIndex : 0,
        });
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function normalizeSchoolInstitutionCategory(
  raw: unknown,
  pageType: OfficialPageCategory
): SchoolInstitutionCategory {
  const valid: SchoolInstitutionCategory[] = [
    'Primary',
    'High School',
    'Special Needs',
    'TVET',
    'University',
    'Second-Chance',
  ];
  if (typeof raw === 'string' && (valid as string[]).includes(raw)) {
    return raw as SchoolInstitutionCategory;
  }
  return pageType === 'university_department' ? 'University' : 'High School';
}

function pageTypeToOrgType(pageType: OfficialPageCategory): OrganizationType {
  if (pageType === 'university_department') return 'University / College';
  return 'School';
}

function formatCloudPostTime(ts?: Timestamp | null): { label: string; iso: string } {
  const date = ts instanceof Timestamp ? ts.toDate() : new Date();
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return { label: 'Just now', iso: date.toISOString() };
  if (diffSec < 3600) return { label: `${Math.floor(diffSec / 60)}m ago`, iso: date.toISOString() };
  if (diffSec < 86400) return { label: `${Math.floor(diffSec / 3600)}h ago`, iso: date.toISOString() };
  return {
    label: date.toLocaleDateString([], { month: 'short', day: 'numeric' }),
    iso: date.toISOString(),
  };
}

export function subscribeCloudOfficialPages(
  onPages: (pages: OfficialPage[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) return () => {};
  const path = 'officialPages';
  const q = query(collection(db, path), where('visibility', '==', 'public'), limit(60));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: OfficialPage[] = snapshot.docs
        .filter((d) => d.data().pageType !== 'company')
        .map((d) => {
          const data = d.data();
          const pageType: OfficialPageCategory =
            data.pageType === 'university_department' ? 'university_department' : 'school';
          const location = String(data.location || 'South Africa');
          const provinceCity = data.provinceCity ? String(data.provinceCity) : location;
          const country = data.country ? String(data.country) : 'South Africa';
          const institutionCategory = normalizeSchoolInstitutionCategory(
            data.institutionCategory,
            pageType
          );
          return {
            id: d.id,
            organizationCode: d.id.toUpperCase().slice(0, 14),
            name: String(data.name || 'Official School Page'),
            type: pageTypeToOrgType(pageType),
            pageType,
            institutionCategory,
            country,
            provinceCity,
            institutionName: data.institutionName ? String(data.institutionName) : undefined,
            departmentName: data.departmentName ? String(data.departmentName) : undefined,
            location,
            registrationId: 'CLOUD-VERIFIED',
            allowedDomains: [],
            tagline: String(data.tagline || 'Official SchoolStage Page'),
            description: String(data.description || ''),
            followersCount: Number(data.followersCount) || 0,
            verified: Boolean(data.verified),
            createdByUid: String(data.createdByUid || ''),
            source: 'cloud',
            posts: [],
          };
        });
      onPages(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudFollowedPages(
  onFollowedIds: (ids: string[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) return () => {};
  const uid = sanitizeSafeId(user.uid);
  const path = `users/${uid}/followedPages`;
  const q = query(collection(db, path), where('ownerUid', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      onFollowedIds(snapshot.docs.map((d) => String(d.data().pageId || d.id)));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudOfficialPagePosts(
  onPosts: (posts: OfficialPagePost[]) => void,
  onNewPostAdded?: (post: OfficialPagePost) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) return () => {};
  const path = 'officialPagePosts';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'public'),
    limit(60)
  );
  let initialized = false;
  return onSnapshot(
    q,
    (snapshot) => {
      const mapDoc = (d: { id: string; data: () => Record<string, unknown> }): OfficialPagePost => {
        const data = d.data();
        const pageType: OfficialPageCategory =
          data.pageType === 'university_department' ? 'university_department' : 'school';
        const formatted = formatCloudPostTime(data.createdAt as Timestamp | null);
        return {
          id: d.id,
          pageId: String(data.pageId || ''),
          organizationCode: String(data.pageId || '').toUpperCase().slice(0, 14),
          organizationName: String(data.pageName || 'Official School Page'),
          organizationType: pageTypeToOrgType(pageType),
          pageType,
          departmentName: data.departmentName ? String(data.departmentName) : undefined,
          categoryTag: data.categoryTag as OpportunityPostTag | undefined,
          title: data.title ? String(data.title) : undefined,
          authorName: String(data.authorName || 'Official Admin'),
          authorEmail: '',
          text: String(data.body || ''),
          eventDateTime: data.eventDateTime ? String(data.eventDateTime) : undefined,
          location: data.location ? String(data.location) : undefined,
          targetDepartment: data.targetDepartment ? String(data.targetDepartment) : undefined,
          applicationUrl: data.applicationUrl ? String(data.applicationUrl) : undefined,
          mediaType:
            data.mediaType === 'image' || data.mediaType === 'video' ? data.mediaType : 'none',
          mediaUrl: data.mediaUrl ? String(data.mediaUrl) : undefined,
          likesCount: Number(data.likesCount) || 0,
          likedByCurrentUser: false,
          replies: [],
          createdAt: formatted.label,
          createdAtIso: formatted.iso,
          source: 'cloud',
        };
      };

      const posts = snapshot.docs
        .filter((d) => d.data().pageType !== 'company')
        .map(mapDoc)
        .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
      onPosts(posts);

      if (initialized && onNewPostAdded) {
        snapshot.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const data = change.doc.data();
          if (data.pageType === 'company') return;
          if (String(data.authorUid || '') === user.uid) return;
          onNewPostAdded(mapDoc(change.doc));
        });
      }
      initialized = true;
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createCloudOfficialPage(input: {
  name: string;
  pageType?: OfficialPageCategory;
  category?: 'School' | 'Company' | 'Department';
  organizationCode?: string;
  registrationOrEmisNumber?: string;
  verifiedDomain?: string;
  logoUrl?: string;
  coverUrl?: string;
  institutionCategory?: SchoolInstitutionCategory;
  country?: string;
  provinceCity?: string;
  institutionName?: string;
  departmentName?: string;
  location?: string;
  tagline?: string;
  description?: string;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return null;
  const uid = sanitizeSafeId(user.uid);
  const path = 'officialPages';
  const safePageType: OfficialPageCategory =
    input.pageType === 'university_department' || input.category === 'Department'
      ? 'university_department'
      : 'school';
  const institutionCategory = normalizeSchoolInstitutionCategory(
    input.institutionCategory,
    safePageType
  );
  const country = clampStr(input.country || 'South Africa', 80) || 'South Africa';
  const provinceCity =
    clampStr(input.provinceCity || input.location || 'South Africa', 120) || 'South Africa';
  const schoolName = clampStr(input.name, 120) || 'SchoolStage School';

  try {
    const docRef = await addDoc(collection(db, path), {
      name: schoolName,
      pageType: safePageType,
      ...(input.category ? { category: input.category } : {}),
      ...(input.organizationCode ? { organizationCode: clampStr(input.organizationCode, 64) } : {}),
      ...(input.registrationOrEmisNumber
        ? { registrationOrEmisNumber: clampStr(input.registrationOrEmisNumber, 80) }
        : {}),
      ...(input.verifiedDomain ? { verifiedDomain: clampStr(input.verifiedDomain, 160) } : {}),
      ...(input.logoUrl ? { logoUrl: clampStr(input.logoUrl, 2048) } : {}),
      ...(input.coverUrl ? { coverUrl: clampStr(input.coverUrl, 2048) } : {}),
      institutionCategory,
      country,
      provinceCity,
      institutionName: clampStr(input.institutionName || schoolName, 120),
      departmentName: clampStr(input.departmentName || '', 120),
      location: clampStr(input.location || provinceCity, 120),
      tagline: clampStr(input.tagline || 'Official Updates & Opportunities', 200),
      description: clampStr(input.description || 'Official verified school showcase on SchoolStage.', 600),
      verified: true,
      followersCount: 0,
      visibility: 'public',
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'schools', docRef.id), {
      name: schoolName,
      institutionCategory,
      country,
      provinceCity,
      verified: true,
      coordinatorUids: [uid],
      createdByUid: uid,
      visibility: 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return null;
  }
}

export async function toggleCloudFollowOfficialPage(
  page: OfficialPage,
  currentlyFollowing: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) return;
  const uid = sanitizeSafeId(user.uid);
  const safePageId = sanitizeSafeId(page.id);
  const edgeRef = doc(db, 'users', uid, 'followedPages', safePageId);
  const pageRef = doc(db, 'officialPages', safePageId);
  const followerRef = doc(db, 'officialPages', safePageId, 'followers', uid);

  try {
    const [privateProfileSnap, publicProfileSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)).catch(() => null),
      getDoc(doc(db, 'public_profiles', uid)).catch(() => null),
    ]);
    const privateProfile = privateProfileSnap?.data() || {};
    const publicProfile = publicProfileSnap?.data() || {};
    const follower = {
      ownerUid: uid,
      pageId: safePageId,
      displayName: clampStr(
        String(
          privateProfile.fullName ||
            privateProfile.displayName ||
            privateProfile.name ||
            publicProfile.fullName ||
            publicProfile.name ||
            user.displayName ||
            (user.email ? user.email.split('@')[0] : 'Member')
        ),
        80
      ),
      handle: clampStr(
        String(privateProfile.username || privateProfile.handle || publicProfile.username || ''),
        80
      ),
      photoUrl: clampStr(
        String(
          privateProfile.photoUrl ||
            privateProfile.avatarKey ||
            publicProfile.photoUrl ||
            publicProfile.avatarKey ||
            user.photoURL ||
            ''
        ),
        2048
      ),
      createdAt: serverTimestamp(),
    };
    const shouldFollow = !currentlyFollowing;

    await runTransaction(db, async (transaction) => {
      const [pageSnap, edgeSnap, followerSnap] = await Promise.all([
        transaction.get(pageRef),
        transaction.get(edgeRef),
        transaction.get(followerRef),
      ]);
      if (!pageSnap.exists()) return;

      const isFollowing = edgeSnap.exists();
      if (isFollowing !== shouldFollow) {
        if (shouldFollow) {
          transaction.set(edgeRef, {
            ownerUid: uid,
            pageId: safePageId,
            pageName: clampStr(page.name, 120) || 'Official Page',
            pageType: page.pageType || 'school',
            createdAt: serverTimestamp(),
          });
          if (!followerSnap.exists()) {
            transaction.set(followerRef, follower);
          }
        } else {
          transaction.delete(edgeRef);
          if (followerSnap.exists()) {
            transaction.delete(followerRef);
          }
        }

        const currentCount = Number(pageSnap.data().followersCount) || 0;
        transaction.update(pageRef, {
          followersCount: currentCount + (shouldFollow ? 1 : -1),
          updatedAt: serverTimestamp(),
        });
      } else if (shouldFollow && !followerSnap.exists()) {
        transaction.set(followerRef, follower);
      } else if (!shouldFollow && followerSnap.exists()) {
        transaction.delete(followerRef);
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `officialPages/${safePageId}`);
  }
}

export async function publishCloudOfficialPagePost(input: {
  page: OfficialPage;
  categoryTag: OpportunityPostTag;
  title: string;
  body: string;
  eventDateTime?: string;
  location?: string;
  targetDepartment?: string;
  applicationUrl?: string;
  mediaType?: 'none' | 'image' | 'video';
  mediaUrl?: string;
  mediaCaption?: string;
  verifiedLocation?: { latitude: number; longitude: number; timestamp: string };
  authorName: string;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return null;
  const uid = sanitizeSafeId(user.uid);
  const safePageId = sanitizeSafeId(input.page.id);
  const path = 'officialPagePosts';
  const cleanVerifiedLocation =
    input.verifiedLocation &&
    Number.isFinite(input.verifiedLocation.latitude) &&
    Number.isFinite(input.verifiedLocation.longitude) &&
    typeof input.verifiedLocation.timestamp === 'string' &&
    input.verifiedLocation.timestamp.length >= 20 &&
    input.verifiedLocation.timestamp.length <= 40
      ? {
          latitude: Math.max(-90, Math.min(90, input.verifiedLocation.latitude)),
          longitude: Math.max(-180, Math.min(180, input.verifiedLocation.longitude)),
          timestamp: input.verifiedLocation.timestamp,
        }
      : undefined;
  try {
    const docRef = await addDoc(collection(db, path), {
      pageId: safePageId,
      pageName: clampStr(input.page.name, 120) || 'Official Page',
      pageType: input.page.pageType || 'school',
      departmentName: clampStr(input.page.departmentName || input.targetDepartment || '', 120),
      categoryTag: input.categoryTag,
      title: clampStr(input.title, 160) || 'Official Announcement',
      body: clampStr(input.body, 2000),
      eventDateTime: clampStr(input.eventDateTime || '', 64),
      location: clampStr(input.location || input.page.location || '', 140),
      targetDepartment: clampStr(input.targetDepartment || input.page.departmentName || '', 120),
      applicationUrl: clampStr(input.applicationUrl || '', 500),
      mediaUrl: clampStr(input.mediaUrl || '', 2048),
      mediaType: input.mediaType === 'image' || input.mediaType === 'video' ? input.mediaType : 'none',
      ...(input.mediaCaption ? { mediaCaption: clampStr(input.mediaCaption, 300) } : {}),
      ...(cleanVerifiedLocation ? { verifiedLocation: cleanVerifiedLocation } : {}),
      authorUid: uid,
      authorName: clampStr(input.authorName || user.displayName || 'Official Admin', 80),
      likesCount: 0,
      visibility: 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCloudLikeOfficialPagePost(
  pageIdOrPostId: string,
  postIdOrLikesCount: string | number,
  maybeNextLikesCount?: number
): Promise<void> {
  const user = auth.currentUser;
  const postId = typeof postIdOrLikesCount === 'string' ? postIdOrLikesCount : pageIdOrPostId;
  const nextLikesCount =
    typeof maybeNextLikesCount === 'number'
      ? maybeNextLikesCount
      : typeof postIdOrLikesCount === 'number'
      ? postIdOrLikesCount
      : 0;
  if (!isFirebaseConfigured || !user?.emailVerified || !postId) return;
  const safeId = sanitizeSafeId(postId);
  const path = `officialPagePosts/${safeId}`;
  try {
    await updateDoc(doc(db, 'officialPagePosts', safeId), {
      likesCount: Math.max(0, Math.trunc(nextLikesCount)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeCloudYoungStarPages(
  onStars: (stars: YoungStarPage[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
  const path = 'youngStarPages';
  const q = query(collection(db, path), where('visibility', '==', 'public'), limit(60));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: YoungStarPage[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const formatted = formatCloudPostTime(data.createdAt as Timestamp | null);
          const status: YoungStarVerificationStatus =
            data.verificationStatus === 'verified_by_school' ||
            data.verificationStatus === 'escalated_to_doe'
              ? data.verificationStatus
              : 'awaiting_school_verification';
          return {
            id: d.id,
            learnerName: String(data.learnerName || 'Young Star'),
            ageOrGrade: String(data.ageOrGrade || ''),
            talentCategory: (data.talentCategory ||
              'Sports & Football') as YoungStarTalentCategory,
            headline: String(data.headline || ''),
            bio: String(data.bio || ''),
            achievements: data.achievements ? String(data.achievements) : undefined,
            mediaType:
              data.mediaType === 'image' || data.mediaType === 'video' ? data.mediaType : 'none',
            mediaUrl: data.mediaUrl ? String(data.mediaUrl) : undefined,
            schoolId: String(data.schoolId || ''),
            schoolName: String(data.schoolName || ''),
            province: String(data.province || ''),
            areaOrTownship: String(data.areaOrTownship || ''),
            creatorUid: String(data.creatorUid || ''),
            creatorName: String(data.creatorName || 'Member'),
            creatorRelation: (data.creatorRelation ||
              'Parent / Guardian') as YoungStarCreatorRelation,
            guardianSchoolConsentConfirmed: Boolean(data.guardianSchoolConsentConfirmed),
            verificationStatus: status,
            verifiedByName: data.verifiedByName ? String(data.verifiedByName) : undefined,
            verifiedByRole: data.verifiedByRole ? String(data.verifiedByRole) : undefined,
            verifiedAt: data.verifiedAt ? String(data.verifiedAt) : undefined,
            doeReferenceNumber: data.doeReferenceNumber
              ? String(data.doeReferenceNumber)
              : undefined,
            doeEscalatedAt: data.doeEscalatedAt ? String(data.doeEscalatedAt) : undefined,
            doeDistrictOrProvince: data.doeDistrictOrProvince
              ? String(data.doeDistrictOrProvince)
              : undefined,
            championsCount: Number(data.championsCount) || 0,
            verificationRequestsCount: Math.max(1, Number(data.verificationRequestsCount) || 1),
            createdAt: formatted.label,
            createdAtIso: formatted.iso,
            source: 'cloud' as const,
          };
        })
        .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
      onStars(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createCloudYoungStarPage(input: {
  learnerName: string;
  ageOrGrade: string;
  talentCategory: YoungStarTalentCategory;
  headline: string;
  bio: string;
  achievements?: string;
  mediaType?: 'none' | 'image' | 'video';
  mediaUrl?: string;
  schoolId: string;
  schoolName: string;
  province: string;
  areaOrTownship: string;
  creatorName: string;
  creatorRelation: YoungStarCreatorRelation;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return null;
  const uid = sanitizeSafeId(user.uid);
  const safeSchoolId = sanitizeSafeId(input.schoolId || 'school-linked');
  const safeMediaUrl =
    input.mediaType && input.mediaType !== 'none' && (input.mediaUrl || '').length <= 2048
      ? clampStr(input.mediaUrl || '', 2048)
      : '';
  const safeLearnerName = clampStr(input.learnerName, 100);
  const safeAgeOrGrade = clampStr(input.ageOrGrade, 40) || 'Learner';
  const safeSchoolName = clampStr(input.schoolName, 120);
  const safeProvince = clampStr(input.province, 60);
  const safeArea = clampStr(input.areaOrTownship, 100);
  const safeCreatorName = clampStr(input.creatorName || user.displayName || 'Member', 80) || 'Member';
  if (safeLearnerName.length < 2 || safeSchoolName.length < 2) return null;
  const path = 'youngStarPages';
  try {
    const docRef = await addDoc(collection(db, path), {
      learnerName: safeLearnerName,
      ageOrGrade: safeAgeOrGrade,
      talentCategory: input.talentCategory,
      headline: clampStr(input.headline || `${safeLearnerName} — ${input.talentCategory}`, 160) || `${safeLearnerName} — ${input.talentCategory}`,
      bio: clampStr(input.bio || `${safeLearnerName} at ${safeSchoolName}`, 1500) || `${safeLearnerName} at ${safeSchoolName}`,
      achievements: clampStr(input.achievements || '', 600),
      mediaUrl: safeMediaUrl,
      mediaType: safeMediaUrl && (input.mediaType === 'image' || input.mediaType === 'video') ? input.mediaType : 'none',
      schoolId: safeSchoolId,
      schoolName: safeSchoolName,
      province: safeProvince.length >= 2 ? safeProvince : 'South Africa',
      areaOrTownship: safeArea.length >= 2 ? safeArea : 'Local Area',
      creatorUid: uid,
      creatorName: safeCreatorName,
      creatorRelation: input.creatorRelation,
      guardianSchoolConsentConfirmed: true,
      verificationStatus: 'awaiting_school_verification',
      championsCount: 0,
      verificationRequestsCount: 1,
      visibility: 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCloudChampionYoungStar(
  starId: string,
  nextChampionsCount: number
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !starId) return;
  const safeId = sanitizeSafeId(starId);
  const path = `youngStarPages/${safeId}`;
  try {
    await updateDoc(doc(db, 'youngStarPages', safeId), {
      championsCount: Math.max(0, Math.trunc(nextChampionsCount)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementCloudYoungStarVerificationRequests(
  starId: string,
  nextCount: number
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !starId) return;
  const safeId = sanitizeSafeId(starId);
  const path = `youngStarPages/${safeId}`;
  try {
    await updateDoc(doc(db, 'youngStarPages', safeId), {
      verificationRequestsCount: Math.max(1, Math.trunc(nextCount)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function verifyCloudYoungStarPage(
  starId: string,
  verifiedByName: string,
  verifiedByRole: string
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !starId) return;
  const safeId = sanitizeSafeId(starId);
  const path = `youngStarPages/${safeId}`;
  try {
    await updateDoc(doc(db, 'youngStarPages', safeId), {
      verificationStatus: 'verified_by_school',
      verifiedByName: clampStr(verifiedByName, 80),
      verifiedByRole: clampStr(verifiedByRole, 60),
      verifiedAt: 'Just now',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function escalateCloudYoungStarToDoE(
  starId: string,
  doeReferenceNumber: string,
  doeDistrictOrProvince: string
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !starId) return;
  const safeId = sanitizeSafeId(starId);
  const path = `youngStarPages/${safeId}`;
  try {
    await updateDoc(doc(db, 'youngStarPages', safeId), {
      verificationStatus: 'escalated_to_doe',
      doeReferenceNumber: clampStr(doeReferenceNumber, 64),
      doeEscalatedAt: 'Just now',
      doeDistrictOrProvince: clampStr(doeDistrictOrProvince, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// School Showcase, Private Coordinator Outreach & Time-Bound Partnerships
// ---------------------------------------------------------------------------

function todayYYYYMMDD(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function ensureCloudSchoolDoc(
  page: OfficialPage,
  isCoordinator: boolean
): Promise<boolean> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !page.id) return false;
  const safeSchoolId = sanitizeSafeId(page.id);
  const uid = sanitizeSafeId(user.uid);
  const schoolRef = doc(db, 'schools', safeSchoolId);
  const path = `schools/${safeSchoolId}`;

  try {
    const snap = await getDoc(schoolRef);
    const category = normalizeSchoolInstitutionCategory(
      page.institutionCategory,
      page.pageType || 'school'
    );
    if (!snap.exists()) {
      if (!isCoordinator) return false;
      await setDoc(schoolRef, {
        name: clampStr(page.name, 120) || 'Verified School',
        institutionCategory: category,
        country: clampStr(page.country || 'South Africa', 80) || 'South Africa',
        provinceCity: clampStr(page.provinceCity || page.location || 'South Africa', 120) || 'South Africa',
        verified: Boolean(page.verified),
        coordinatorUids: [uid],
        createdByUid: uid,
        visibility: 'public',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return true;
    }

    if (isCoordinator) {
      const existingCoords = Array.isArray(snap.data().coordinatorUids)
        ? snap.data().coordinatorUids.map(String)
        : [];
      if (!existingCoords.includes(uid)) {
        await updateDoc(schoolRef, {
          coordinatorUids: arrayUnion(uid),
          updatedAt: serverTimestamp(),
        });
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function archiveExpiredCloudPartnership(
  schoolId: string,
  partnershipId: string
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !schoolId || !partnershipId) return;
  const safeSchoolId = sanitizeSafeId(schoolId);
  const safePid = sanitizeSafeId(partnershipId);
  try {
    await updateDoc(doc(db, 'schools', safeSchoolId, 'partnerships', safePid), {
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Coordinator-only auto-archive; ignore if member without permission
  }
}

export function subscribeCloudSchoolPartnerships(
  schoolId: string,
  isCoordinator: boolean,
  onPartnerships: (partnerships: SchoolPartnershipCard[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !schoolId) return () => {};
  const safeSchoolId = sanitizeSafeId(schoolId);
  const path = `schools/${safeSchoolId}/partnerships`;
  // Non-coordinators MUST query status == 'active' to satisfy Firestore allow list
  const q = isCoordinator
    ? query(collection(db, path), limit(80))
    : query(collection(db, path), where('status', '==', 'active'), limit(60));

  return onSnapshot(
    q,
    (snapshot) => {
      const today = todayYYYYMMDD();
      const list: SchoolPartnershipCard[] = snapshot.docs.map((d) => {
        const data = d.data();
        const endDate = String(data.endDate || '');
        const rawStatus = data.status === 'archived' ? 'archived' : 'active';
        const isExpired = Boolean(endDate) && endDate < today;
        if (isCoordinator && rawStatus === 'active' && isExpired) {
          void archiveExpiredCloudPartnership(safeSchoolId, d.id);
        }
        const effectiveStatus: 'active' | 'archived' =
          rawStatus === 'archived' || isExpired ? 'archived' : 'active';

        const createdIso =
          data.createdAt instanceof Timestamp
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString();

        return {
          id: d.id,
          schoolId: String(data.schoolId || safeSchoolId),
          schoolName: String(data.schoolName || ''),
          companyName: String(data.companyName || ''),
          opportunityType: String(data.opportunityType || 'Learnership'),
          targetGrades: String(data.targetGrades || ''),
          learnerSpots: Math.max(1, Number(data.learnerSpots) || 1),
          startDate: String(data.startDate || ''),
          endDate,
          notes: String(data.notes || ''),
          status: effectiveStatus,
          applicationId: data.applicationId ? String(data.applicationId) : undefined,
          publishedByUid: String(data.publishedByUid || ''),
          publishedByName: String(data.publishedByName || 'School Coordinator'),
          createdAt: createdIso,
          createdAtIso: createdIso,
        };
      });
      list.sort((a, b) => (b.createdAtIso || b.createdAt || '').localeCompare(a.createdAtIso || a.createdAt || ''));
      onPartnerships(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudFollowedSchoolPartnerships(
  schoolIds: string[],
  onNewPartnership: (partnership: SchoolPartnershipCard) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) return () => {};
  const uniqueIds = Array.from(
    new Set(schoolIds.map((id) => sanitizeSafeId(id)).filter(Boolean))
  ).slice(0, 20);
  if (uniqueIds.length === 0) return () => {};

  const seenIds = new Set<string>();
  const unsubs: Unsubscribe[] = [];

  for (const safeSchoolId of uniqueIds) {
    const path = `schools/${safeSchoolId}/partnerships`;
    const q = query(collection(db, path), where('status', '==', 'active'), limit(25));
    let initialized = false;
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        if (!initialized) {
          snapshot.docs.forEach((d) => seenIds.add(`${safeSchoolId}:${d.id}`));
          initialized = true;
          return;
        }
        const today = todayYYYYMMDD();
        for (const change of snapshot.docChanges()) {
          if (change.type !== 'added') continue;
          const d = change.doc;
          const seenKey = `${safeSchoolId}:${d.id}`;
          if (seenIds.has(seenKey)) continue;
          seenIds.add(seenKey);

          const data = d.data();
          const publishedByUid = String(data.publishedByUid || '');
          if (publishedByUid && publishedByUid === user.uid) continue;

          const endDate = String(data.endDate || '');
          if (endDate && endDate < today) continue;

          const createdIso =
            data.createdAt instanceof Timestamp
              ? data.createdAt.toDate().toISOString()
              : new Date().toISOString();

          onNewPartnership({
            id: d.id,
            schoolId: String(data.schoolId || safeSchoolId),
            schoolName: String(data.schoolName || 'Followed School'),
            companyName: String(data.companyName || 'Verified Partner'),
            opportunityType: String(data.opportunityType || 'Brand Partnership'),
            targetGrades: String(data.targetGrades || ''),
            learnerSpots: Math.max(1, Number(data.learnerSpots) || 1),
            startDate: String(data.startDate || ''),
            endDate,
            notes: String(data.notes || ''),
            status: 'active',
            applicationId: data.applicationId ? String(data.applicationId) : undefined,
            publishedByUid,
            publishedByName: String(data.publishedByName || 'School Coordinator'),
            createdAt: createdIso,
            createdAtIso: createdIso,
          });
        }
      },
      () => {
        // Ignore transient or permission errors for uninitialized school subcollections
      }
    );
    unsubs.push(unsub);
  }

  return () => {
    unsubs.forEach((u) => u());
  };
}

export function subscribeCloudSchoolOutreach(
  schoolId: string,
  isCoordinator: boolean,
  onApps: (apps: SchoolOutreachApplication[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !schoolId || !isCoordinator) {
    return () => {};
  }
  const safeSchoolId = sanitizeSafeId(schoolId);
  const path = `schools/${safeSchoolId}/outreachApplications`;
  const q = query(collection(db, path), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: SchoolOutreachApplication[] = snapshot.docs.map((d) => {
        const data = d.data();
        const validStatuses: OutreachApplicationStatus[] = [
          'Pending Response',
          'In Discussion',
          'Approved',
          'Closed',
        ];
        const status: OutreachApplicationStatus = validStatuses.includes(
          data.status as OutreachApplicationStatus
        )
          ? (data.status as OutreachApplicationStatus)
          : 'Pending Response';
        const createdIso =
          data.createdAt instanceof Timestamp
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString();
        const updatedIso =
          data.updatedAt instanceof Timestamp
            ? data.updatedAt.toDate().toISOString()
            : createdIso;
        return {
          id: d.id,
          schoolId: String(data.schoolId || safeSchoolId),
          schoolName: String(data.schoolName || ''),
          companyName: String(data.companyName || ''),
          industryType: String(data.industryType || ''),
          contactPerson: String(data.contactPerson || ''),
          contactEmailOrPhone: String(data.contactEmailOrPhone || ''),
          opportunityType: String(data.opportunityType || 'Learnership'),
          targetGrades: String(data.targetGrades || ''),
          dateApproached: String(data.dateApproached || todayYYYYMMDD()),
          learnerSpots: Number.isFinite(Number(data.learnerSpots)) ? Number(data.learnerSpots) : 0,
          startDate: String(data.startDate || ''),
          endDate: String(data.endDate || ''),
          notes: String(data.notes || ''),
          status,
          source: data.source === 'company_offer' ? 'company_offer' : 'coordinator_outreach',
          submittedByUid: String(data.submittedByUid || ''),
          createdAt: createdIso,
          updatedAt: updatedIso,
          createdAtIso: createdIso,
          updatedAtIso: updatedIso,
        };
      });
      list.sort((a, b) => (b.updatedAtIso || b.updatedAt || '').localeCompare(a.updatedAtIso || a.updatedAt || ''));
      onApps(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudSchoolPartnershipInterests(
  schoolId: string,
  isCoordinator: boolean,
  onInterests: (items: SchoolPartnershipInterest[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !schoolId) return () => {};
  const safeSchoolId = sanitizeSafeId(schoolId);
  const uid = sanitizeSafeId(user.uid);
  const path = `schools/${safeSchoolId}/partnershipInterests`;
  const q = isCoordinator
    ? query(collection(db, path), limit(100))
    : query(collection(db, path), where('submittedByUid', '==', uid), limit(40));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: SchoolPartnershipInterest[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdIso =
          data.createdAt instanceof Timestamp
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString();
        return {
          id: d.id,
          schoolId: String(data.schoolId || safeSchoolId),
          partnershipId: String(data.partnershipId || ''),
          companyName: String(data.companyName || ''),
          learnerName: String(data.learnerName || ''),
          grade: String(data.grade || ''),
          guardianName: String(data.guardianName || ''),
          guardianPhone: String(data.contactPhone || ''),
          consentConfirmed: Boolean(data.consentConfirmed),
          submittedByUid: String(data.submittedByUid || ''),
          createdAt: createdIso,
          createdAtIso: createdIso,
        };
      });
      list.sort((a, b) => (b.createdAtIso || b.createdAt || '').localeCompare(a.createdAtIso || a.createdAt || ''));
      onInterests(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createCloudOutreachApplication(input: {
  id?: string;
  schoolId: string;
  schoolName: string;
  companyName: string;
  industryType: string;
  contactPerson: string;
  contactEmailOrPhone: string;
  opportunityType: string;
  targetGrades: string;
  dateApproached?: string;
  learnerSpots?: number;
  startDate?: string;
  endDate?: string;
  notes?: string;
  status?: OutreachApplicationStatus;
  source: 'coordinator_outreach' | 'company_offer';
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !input.schoolId) return null;
  const uid = sanitizeSafeId(user.uid);
  const safeSchoolId = sanitizeSafeId(input.schoolId);
  const safeAppId = sanitizeSafeId(
    input.id || `outreach_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `schools/${safeSchoolId}/outreachApplications/${safeAppId}`;

  const allowedStatuses: OutreachApplicationStatus[] = [
    'Pending Response',
    'In Discussion',
    'Approved',
    'Closed',
  ];
  const finalStatus: OutreachApplicationStatus =
    input.source === 'company_offer'
      ? 'Pending Response'
      : input.status && allowedStatuses.includes(input.status)
        ? input.status
        : 'Pending Response';

  try {
    const schoolSnap = await getDoc(doc(db, 'schools', safeSchoolId));
    if (!schoolSnap.exists()) return null;

    await setDoc(doc(db, 'schools', safeSchoolId, 'outreachApplications', safeAppId), {
      schoolId: safeSchoolId,
      schoolName: clampStr(input.schoolName, 120) || 'Verified School',
      companyName: clampStr(input.companyName, 120) || 'Partner Company',
      industryType: clampStr(input.industryType || '', 80),
      contactPerson: clampStr(input.contactPerson, 100) || 'Contact Person',
      contactEmailOrPhone: clampStr(input.contactEmailOrPhone, 140) || 'Pending contact',
      opportunityType: clampStr(input.opportunityType, 80) || 'Learnership',
      targetGrades: clampStr(input.targetGrades || '', 80),
      dateApproached: clampStr(input.dateApproached || todayYYYYMMDD(), 32),
      learnerSpots: Math.min(10000, Math.max(0, Math.trunc(Number(input.learnerSpots) || 0))),
      startDate: clampStr(input.startDate || '', 32),
      endDate: clampStr(input.endDate || '', 32),
      notes: clampStr(input.notes || '', 2000),
      status: finalStatus,
      source: input.source,
      submittedByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeAppId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return null;
  }
}

export async function updateCloudOutreachApplication(
  schoolId: string,
  applicationId: string,
  updates: Partial<{
    companyName: string;
    industryType: string;
    contactPerson: string;
    contactEmailOrPhone: string;
    opportunityType: string;
    targetGrades: string;
    dateApproached: string;
    learnerSpots: number;
    startDate: string;
    endDate: string;
    notes: string;
    status: OutreachApplicationStatus;
  }>
): Promise<boolean> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !schoolId || !applicationId) return false;
  const safeSchoolId = sanitizeSafeId(schoolId);
  const safeAppId = sanitizeSafeId(applicationId);
  const refDoc = doc(db, 'schools', safeSchoolId, 'outreachApplications', safeAppId);
  const path = `schools/${safeSchoolId}/outreachApplications/${safeAppId}`;

  try {
    const snap = await getDoc(refDoc);
    if (!snap.exists()) return false;
    const existing = snap.data();
    await updateDoc(refDoc, {
      schoolId: existing.schoolId,
      schoolName: existing.schoolName,
      companyName:
        updates.companyName !== undefined
          ? clampStr(updates.companyName, 120) || existing.companyName
          : existing.companyName,
      industryType:
        updates.industryType !== undefined
          ? clampStr(updates.industryType, 80)
          : existing.industryType,
      contactPerson:
        updates.contactPerson !== undefined
          ? clampStr(updates.contactPerson, 100) || existing.contactPerson
          : existing.contactPerson,
      contactEmailOrPhone:
        updates.contactEmailOrPhone !== undefined
          ? clampStr(updates.contactEmailOrPhone, 140) || existing.contactEmailOrPhone
          : existing.contactEmailOrPhone,
      opportunityType:
        updates.opportunityType !== undefined
          ? clampStr(updates.opportunityType, 80) || existing.opportunityType
          : existing.opportunityType,
      targetGrades:
        updates.targetGrades !== undefined
          ? clampStr(updates.targetGrades, 80)
          : existing.targetGrades,
      dateApproached:
        updates.dateApproached !== undefined
          ? clampStr(updates.dateApproached, 32)
          : existing.dateApproached,
      learnerSpots:
        updates.learnerSpots !== undefined
          ? Math.min(10000, Math.max(0, Math.trunc(Number(updates.learnerSpots) || 0)))
          : existing.learnerSpots,
      startDate:
        updates.startDate !== undefined ? clampStr(updates.startDate, 32) : existing.startDate,
      endDate: updates.endDate !== undefined ? clampStr(updates.endDate, 32) : existing.endDate,
      notes: updates.notes !== undefined ? clampStr(updates.notes, 2000) : existing.notes,
      status: updates.status !== undefined ? updates.status : existing.status,
      source: existing.source,
      submittedByUid: existing.submittedByUid,
      createdAt: existing.createdAt,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return false;
  }
}

export async function approveAndPublishCloudOutreach(input: {
  schoolId: string;
  schoolName: string;
  application: SchoolOutreachApplication;
  learnerSpots: number;
  startDate: string;
  endDate: string;
  publishedByName: string;
  partnershipId?: string;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return null;
  const uid = sanitizeSafeId(user.uid);
  const safeSchoolId = sanitizeSafeId(input.schoolId);
  const safeAppId = sanitizeSafeId(input.application.id);
  const safePartnershipId = sanitizeSafeId(
    input.partnershipId || `part_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `schools/${safeSchoolId}/partnerships/${safePartnershipId}`;

  try {
    const appRef = doc(db, 'schools', safeSchoolId, 'outreachApplications', safeAppId);
    const appSnap = await getDoc(appRef);
    const batch = writeBatch(db);
    const spots = Math.min(10000, Math.max(1, Math.trunc(Number(input.learnerSpots) || 1)));

    if (appSnap.exists()) {
      batch.update(appRef, {
        status: 'Approved',
        learnerSpots: spots,
        startDate: clampStr(input.startDate, 32),
        endDate: clampStr(input.endDate, 32),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'schools', safeSchoolId, 'partnerships', safePartnershipId), {
      schoolId: safeSchoolId,
      schoolName: clampStr(input.schoolName || input.application.schoolName, 120) || 'Verified School',
      companyName: clampStr(input.application.companyName, 120) || 'Partner Company',
      opportunityType: clampStr(input.application.opportunityType, 80) || 'Learnership',
      targetGrades: clampStr(input.application.targetGrades || 'All Grades', 80) || 'All Grades',
      learnerSpots: spots,
      startDate: clampStr(input.startDate, 32) || todayYYYYMMDD(),
      endDate: clampStr(input.endDate, 32) || todayYYYYMMDD(),
      notes: clampStr(input.application.notes || '', 1000),
      status: 'active',
      applicationId: safeAppId,
      publishedByUid: uid,
      publishedByName: clampStr(input.publishedByName || user.displayName || 'School Coordinator', 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return safePartnershipId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return null;
  }
}

export async function submitCloudPartnershipInterest(input: {
  id?: string;
  schoolId: string;
  partnershipId: string;
  companyName: string;
  learnerName: string;
  grade: string;
  guardianName: string;
  guardianPhone: string;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return null;
  const uid = sanitizeSafeId(user.uid);
  const safeSchoolId = sanitizeSafeId(input.schoolId);
  const safePid = sanitizeSafeId(input.partnershipId);
  const safeInterestId = sanitizeSafeId(
    input.id || `int_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `schools/${safeSchoolId}/partnershipInterests/${safeInterestId}`;

  try {
    await setDoc(doc(db, 'schools', safeSchoolId, 'partnershipInterests', safeInterestId), {
      schoolId: safeSchoolId,
      partnershipId: safePid,
      companyName: clampStr(input.companyName, 120) || 'Partner Company',
      learnerName: clampStr(input.learnerName, 100),
      grade: clampStr(input.grade, 40),
      guardianName: clampStr(input.guardianName, 100),
      contactPhone: clampStr(input.guardianPhone, 40),
      consentConfirmed: true,
      submittedByUid: uid,
      createdAt: serverTimestamp(),
    });
    return safeInterestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return null;
  }
}

export async function getCloudFirebaseIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export interface PushTokenProfileMeta {
  id?: string;
  name?: string;
  fullName?: string;
  displayName?: string;
  firstName?: string;
  surname?: string;
  email?: string;
  schoolName?: string;
  phone?: string;
}

function buildValidTokenOwnerDoc(
  uid: string,
  cleanToken: string,
  localProfile?: PushTokenProfileMeta
): Record<string, unknown> {
  const safeSchoolStageId = sanitizeSafeId(localProfile?.id || uid, uid);
  const nameMeta = resolveNameParts(
    localProfile?.fullName || localProfile?.displayName || localProfile?.name,
    localProfile?.firstName,
    localProfile?.surname,
    auth.currentUser?.displayName
  );
  const emailVal = clampStr(localProfile?.email || auth.currentUser?.email || '', 120);
  const schoolName = clampStr(localProfile?.schoolName || '', 120);
  const rawNormPhone = localProfile?.phone ? normalizePhonePlus27(localProfile.phone) || '' : '';
  const normalizedPhone = isValidStrictE164(rawNormPhone) ? rawNormPhone : '';

  const docPayload: Record<string, unknown> = {
    uid,
    schoolStageId: safeSchoolStageId,
    name: nameMeta.fullName,
    fullName: nameMeta.fullName,
    displayName: nameMeta.fullName,
    firstName: nameMeta.firstName,
    surname: nameMeta.surname,
    lastName: nameMeta.surname,
    searchName: nameMeta.searchName,
    searchFirstName: nameMeta.searchFirstName,
    searchSurname: nameMeta.searchSurname,
    fullNameLowercase: nameMeta.searchName.slice(0, 120),
    phone: normalizedPhone,
    normalizedPhone,
    phoneNumber: normalizedPhone,
    phoneVerified: false,
    email: emailVal,
    schoolName,
    searchKeywords: buildSearchKeywords(nameMeta.firstName, nameMeta.surname, uid.slice(0, 8)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanToken && cleanToken.length >= 20 && cleanToken.length <= 512) {
    docPayload.fcmToken = cleanToken;
    docPayload.fcmTokens = [cleanToken];
  }
  return docPayload;
}

export async function saveCloudUserFcmTokenDetailed(
  fcmToken: string,
  localProfile?: PushTokenProfileMeta
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured) {
    return { ok: false, error: 'Firebase is not configured in this build.' };
  }
  const cleanToken = (fcmToken || '').trim();
  if (cleanToken.length < 20 || cleanToken.length > 512) {
    return { ok: false, error: 'Generated FCM push token was empty or invalid.' };
  }

  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
    return {
      ok: false,
      error: 'Please sign in to enable background push notifications.',
    };
  }

  const uid = sanitizeSafeId(user.uid);
  const privateRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(privateRef);
    if (!snap.exists()) {
      await setDoc(privateRef, buildValidTokenOwnerDoc(uid, cleanToken, localProfile), {
        merge: true,
      });
    } else {
      const existingData = snap.data();
      const currentTokens = Array.isArray(existingData?.fcmTokens)
        ? existingData.fcmTokens.filter(
            (t): t is string => typeof t === 'string' && t.length >= 20 && t.length <= 512
          )
        : [];

      if (!currentTokens.includes(cleanToken) || existingData?.fcmToken !== cleanToken) {
        const deduped = [...currentTokens.filter((t) => t !== cleanToken).slice(-9), cleanToken];
        await updateDoc(privateRef, {
          fcmToken: cleanToken,
          fcmTokens: deduped,
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Best-effort mirror to users/{localProfile.id} when distinct from auth UID
    const safeLocalId = localProfile?.id ? sanitizeSafeId(localProfile.id) : '';
    if (safeLocalId && safeLocalId !== uid) {
      try {
        const localRef = doc(db, 'users', safeLocalId);
        const localSnap = await getDoc(localRef);
        if (localSnap.exists()) {
          const localData = localSnap.data();
          const localTokens = Array.isArray(localData?.fcmTokens)
            ? localData.fcmTokens.filter(
                (t): t is string => typeof t === 'string' && t.length >= 20 && t.length <= 512
              )
            : [];
          const dedupedLocal = [...localTokens.filter((t) => t !== cleanToken).slice(-9), cleanToken];
          await updateDoc(localRef, {
            fcmToken: cleanToken,
            fcmTokens: dedupedLocal,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Owner-only rules keep users/{uid} isolated; primary token is already saved on users/{uid}.
      }
    }

    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { ok: false, error: msg };
  }
}

export async function saveCloudUserFcmToken(
  fcmToken: string,
  localProfile?: PushTokenProfileMeta
): Promise<boolean> {
  const res = await saveCloudUserFcmTokenDetailed(fcmToken, localProfile);
  return res.ok;
}

export async function hasCloudFcmTokenSaved(localProfileId?: string): Promise<{
  saved: boolean;
  token?: string;
  error?: string;
}> {
  if (!isFirebaseConfigured) {
    return { saved: false, error: 'Firebase is not configured.' };
  }
  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
    return { saved: false, error: 'Please sign in first.' };
  }
  const uid = sanitizeSafeId(user.uid);
  const candidateIds = [uid];
  const safeLocalId = localProfileId ? sanitizeSafeId(localProfileId) : '';
  if (safeLocalId && safeLocalId !== uid) {
    candidateIds.push(safeLocalId);
  }
  try {
    for (const candidateId of candidateIds) {
      const snap = await getDoc(doc(db, 'users', candidateId));
      if (!snap.exists()) continue;
      const data = snap.data();
      const singular =
        typeof data?.fcmToken === 'string' &&
        data.fcmToken.length >= 20 &&
        data.fcmToken.length <= 512
          ? data.fcmToken
          : '';
      const arrayTokens = Array.isArray(data?.fcmTokens)
        ? data.fcmTokens.filter(
            (t): t is string => typeof t === 'string' && t.length >= 20 && t.length <= 512
          )
        : [];
      const activeToken = singular || arrayTokens[arrayTokens.length - 1] || '';
      if (activeToken) {
        return { saved: true, token: activeToken };
      }
    }
    return { saved: false };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { saved: false, error: msg };
  }
}

export async function getCloudUserFcmTokens(recipientUid: string): Promise<string[]> {
  const user = auth.currentUser;
  const safeUid = sanitizeSafeId(recipientUid);
  if (!isFirebaseConfigured || !user || !safeUid) {
    return [];
  }
  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    if (!snap.exists()) return [];
    const data = snap.data();
    const collected = new Set<string>();
    if (
      typeof data?.fcmToken === 'string' &&
      data.fcmToken.length >= 20 &&
      data.fcmToken.length <= 512
    ) {
      collected.add(data.fcmToken);
    }
    if (Array.isArray(data?.fcmTokens)) {
      data.fcmTokens.forEach((t) => {
        if (typeof t === 'string' && t.length >= 20 && t.length <= 512) {
          collected.add(t);
        }
      });
    }
    return Array.from(collected);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export type SchoolStagePushType =
  | 'message'
  | 'call'
  | 'voice_call'
  | 'video_call'
  | 'missed_call'
  | 'page';

/**
 * Reads the recipient's saved `fcmTokens` from Firestore and posts a background
 * push payload to the configurable `PUSH_WEBHOOK_URL` (e.g., a free Cloudflare
 * Worker or OneSignal relay — zero Firebase Blaze Cloud Functions needed).
 */
export async function sendPushNotification(
  recipientUid: string,
  title: string,
  body: string,
  chatId: string,
  type: SchoolStagePushType = 'message',
  options?: {
    callId?: string;
    callType?: 'audio' | 'video';
    tag?: string;
    url?: string;
    senderName?: string;
    senderAvatarKey?: string;
  }
): Promise<boolean> {
  const safeRecipientUid = sanitizeSafeId(recipientUid);
  if (!safeRecipientUid || !isFirebaseConfigured || !auth.currentUser) {
    return false;
  }

  let fcmTokens: string[] = [];
  try {
    fcmTokens = await getCloudUserFcmTokens(safeRecipientUid);
  } catch {
    fcmTokens = [];
  }

  const webhookUrl = (PUSH_WEBHOOK_URL || '').trim();
  if (!webhookUrl) {
    return false;
  }

  const normalizedKind =
    type === 'call' || type === 'voice_call' || type === 'video_call' ? 'call' : type;
  const resolvedCallType: 'audio' | 'video' =
    options?.callType === 'video' || type === 'video_call' ? 'video' : 'audio';
  const resolvedUrl =
    options?.url ||
    (normalizedKind === 'call' && options?.callId
      ? `/?call=${encodeURIComponent(options.callId)}${
          chatId ? `&chat=${encodeURIComponent(chatId)}` : ''
        }`
      : chatId
      ? `/?chat=${encodeURIComponent(chatId)}`
      : '/chats');

  if (fcmTokens.length === 0) {
    return false;
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        recipientUid: safeRecipientUid,
        fcmTokens,
        tokens: fcmTokens,
        title: clampStr(title || 'SchoolStage', 120),
        body: clampStr(body || 'New activity on SchoolStage', 240),
        chatId: clampStr(chatId || '', 128),
        threadId: clampStr(chatId || '', 128),
        type,
        kind: normalizedKind,
        callId: options?.callId || '',
        callType: resolvedCallType,
        tag: options?.tag || options?.callId || (chatId ? `msg-${chatId}` : 'schoolstage-alert'),
        url: resolvedUrl,
        icon: '/icon-192.png',
        senderName: options?.senderName || title,
        senderAvatarKey: options?.senderAvatarKey || '',
        vibrate: normalizedKind === 'call' ? [500, 200, 500, 200, 500] : [200, 100, 200],
        requireInteraction: normalizedKind === 'call' || normalizedKind === 'missed_call',
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// =============================================================================
// Shared Real-Time Friend Requests (Firestore `friendRequests` collection)
// =============================================================================

export interface CloudFriendRequestDoc {
  id: string;
  senderId: string;
  senderName: string;
  senderSchool: string;
  receiverId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  createdAtMs: number;
}

export function buildFriendRequestDocId(senderId: string, receiverId: string): string {
  const safeSender = clampStr(senderId.replace(/[^a-zA-Z0-9_-]/g, ''), 56);
  const safeReceiver = clampStr(receiverId.replace(/[^a-zA-Z0-9_-]/g, ''), 56);
  return `${safeSender}_${safeReceiver}`;
}

export function mapCloudFriendRequestToContactRequest(req: CloudFriendRequestDoc): ContactRequest {
  return {
    id: req.id,
    fromUserId: req.senderId,
    toUserId: req.receiverId,
    senderName: req.senderName,
    senderSchool: req.senderSchool,
    message: `${req.senderName} sent you a friend request on SchoolStage.`,
    createdAt: req.createdAt,
    createdAtMs: req.createdAtMs,
    status: req.status,
    source: 'firestore',
  };
}

function parseCloudFriendRequestSnap(
  docId: string,
  data: Record<string, unknown>
): CloudFriendRequestDoc | null {
  const senderId =
    typeof data.senderId === 'string' && data.senderId
      ? data.senderId
      : typeof data.fromUid === 'string'
      ? data.fromUid
      : '';
  const receiverId =
    typeof data.receiverId === 'string' && data.receiverId
      ? data.receiverId
      : typeof data.toUid === 'string'
      ? data.toUid
      : '';
  const status = data.status;
  if (
    !senderId ||
    !receiverId ||
    (status !== 'pending' && status !== 'accepted' && status !== 'declined')
  ) {
    return null;
  }
  const ts = data.createdAt;
  const createdAtMs =
    ts instanceof Timestamp
      ? ts.toMillis()
      : typeof ts === 'object' && ts !== null && 'seconds' in ts
      ? Number((ts as { seconds: number }).seconds) * 1000
      : Date.now();
  return {
    id: docId,
    senderId,
    senderName: clampStr(typeof data.senderName === 'string' ? data.senderName : 'Member', 100) || 'Member',
    senderSchool: clampStr(typeof data.senderSchool === 'string' ? data.senderSchool : '', 140),
    receiverId,
    status,
    createdAtMs,
    createdAt: new Date(createdAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

const FRIEND_REQUESTS_COLLECTION = 'friend_requests';

export async function sendCloudFriendRequest(input: {
  receiverId: string;
  senderName: string;
  senderSchool?: string;
  receiverEmail?: string;
  receiverPhone?: string;
}): Promise<
  | { ok: true; request: CloudFriendRequestDoc }
  | {
      ok: false;
      error: string;
      reason?: 'already_friends' | 'already_pending' | 'incoming_pending';
      request?: CloudFriendRequestDoc;
    }
> {
  const fbUser = auth.currentUser;
  if (!isFirebaseConfigured || !fbUser) {
    return {
      ok: false,
      error: 'Connect Cloud Sync in Profile to send real-time friend requests.',
    };
  }
  const senderId = fbUser.uid;
  const receiverId = (input.receiverId || '').trim();
  if (!receiverId || !SAFE_ID_REGEX.test(receiverId)) {
    return { ok: false, error: 'Invalid recipient ID.' };
  }
  if (senderId === receiverId) {
    return { ok: false, error: 'You cannot send a friend request to yourself.' };
  }
  const targetEmailKey = canonicalEmailKey(input.receiverEmail);
  const targetPhoneKey = canonicalPhoneMatchKey(input.receiverPhone);
  const targetPhoneE164 = input.receiverPhone ? normalizePhonePlus27(input.receiverPhone) : '';
  const senderName = clampStr(input.senderName || fbUser.displayName || 'Member', 100) || 'Member';
  const senderSchool = clampStr(input.senderSchool || '', 140);
  const requestId = buildFriendRequestDocId(senderId, receiverId);
  const reverseRequestId = buildFriendRequestDocId(receiverId, senderId);
  const path = `${FRIEND_REQUESTS_COLLECTION}/${requestId}`;
  const reqRef = doc(db, FRIEND_REQUESTS_COLLECTION, requestId);
  const reverseReqRef = doc(db, FRIEND_REQUESTS_COLLECTION, reverseRequestId);

  try {
    const blockState = await checkCloudBlockRelationship(receiverId);
    if (blockState.eitherBlocked) {
      return {
        ok: false,
        error: blockState.iBlockedThem
          ? 'You have blocked this member. Unblock them first to send a friend request.'
          : 'You cannot send a friend request to this member right now.',
      };
    }

    // Collect all candidate UIDs representing the same person (receiverId + any duplicate account matching email/phone)
    const candidatePeerIds = new Set<string>([receiverId]);
    if (targetEmailKey || targetPhoneKey) {
      const lookupPromises: Array<Promise<{ docs: Array<{ id: string; data: () => Record<string, unknown> }> }>> = [];
      if (targetEmailKey) {
        lookupPromises.push(
          getDocs(query(collection(db, 'users'), where('email', '==', targetEmailKey), limit(5))).catch(() => ({
            docs: [],
          })) as Promise<{ docs: Array<{ id: string; data: () => Record<string, unknown> }> }>
        );
      }
      if (targetPhoneE164) {
        lookupPromises.push(
          getDocs(query(collection(db, 'users'), where('normalizedPhone', '==', targetPhoneE164), limit(5))).catch(
            () => ({ docs: [] })
          ) as Promise<{ docs: Array<{ id: string; data: () => Record<string, unknown> }> }>
        );
      }
      const lookupSnaps = await Promise.all(lookupPromises);
      for (const snap of lookupSnaps) {
        for (const d of snap.docs) {
          if (d.id && d.id !== senderId) {
            candidatePeerIds.add(d.id);
          }
        }
      }
    }

    const [friendEdgeSnap, myUserSnap, existing, reverseExisting, outPendingSnap, inPendingSnap] =
      await Promise.all([
        getDoc(doc(db, 'users', senderId, 'friends', receiverId)).catch(() => null),
        getDoc(doc(db, 'users', senderId)).catch(() => null),
        getDoc(reqRef).catch(() => null),
        getDoc(reverseReqRef).catch(() => null),
        candidatePeerIds.size > 1
          ? getDocs(
              query(
                collection(db, FRIEND_REQUESTS_COLLECTION),
                where('senderId', '==', senderId),
                limit(100)
              )
            ).catch(() => null)
          : Promise.resolve(null),
        candidatePeerIds.size > 1
          ? getDocs(
              query(
                collection(db, FRIEND_REQUESTS_COLLECTION),
                where('receiverId', '==', senderId),
                limit(100)
              )
            ).catch(() => null)
          : Promise.resolve(null),
      ]);

    const myFriendsArr =
      myUserSnap?.exists() && Array.isArray(myUserSnap.data()?.friends)
        ? (myUserSnap.data()?.friends as unknown[]).filter((v): v is string => typeof v === 'string')
        : [];
    const hasFriendByAlias = Array.from(candidatePeerIds).some((cid) => myFriendsArr.includes(cid));
    if (friendEdgeSnap?.exists() || hasFriendByAlias) {
      return {
        ok: false,
        reason: 'already_friends',
        error: 'You are already friends with this member.',
      };
    }

    // Check alias docs across friend_requests matching any UID for the same email/phone
    if (outPendingSnap) {
      for (const d of outPendingSnap.docs) {
        const data = d.data() as Record<string, unknown>;
        const recId = String(data.receiverId || '');
        if (!candidatePeerIds.has(recId)) continue;
        const parsed = parseCloudFriendRequestSnap(d.id, data);
        if (data.status === 'accepted') {
          return {
            ok: false,
            reason: 'already_friends',
            error: 'You are already friends with this member.',
          };
        }
        if (data.status === 'pending') {
          return {
            ok: false,
            reason: 'already_pending',
            request: parsed || undefined,
            error: 'Friend request already sent.',
          };
        }
      }
    }
    if (inPendingSnap) {
      for (const d of inPendingSnap.docs) {
        const data = d.data() as Record<string, unknown>;
        const sndId = String(data.senderId || '');
        if (!candidatePeerIds.has(sndId)) continue;
        const parsed = parseCloudFriendRequestSnap(d.id, data);
        if (data.status === 'accepted') {
          return {
            ok: false,
            reason: 'already_friends',
            error: 'You are already friends with this member.',
          };
        }
        if (data.status === 'pending') {
          return {
            ok: false,
            reason: 'incoming_pending',
            request: parsed || undefined,
            error: 'This member has already sent you a friend request.',
          };
        }
      }
    }

    if (reverseExisting?.exists()) {
      const revData = reverseExisting.data() as Record<string, unknown>;
      const revParsed = parseCloudFriendRequestSnap(reverseExisting.id, revData);
      if (revData.status === 'accepted') {
        return {
          ok: false,
          reason: 'already_friends',
          error: 'You are already friends with this member.',
        };
      }
      if (revData.status === 'pending') {
        return {
          ok: false,
          reason: 'incoming_pending',
          request: revParsed || undefined,
          error: 'This member has already sent you a friend request.',
        };
      }
    }

    if (existing?.exists()) {
      const existingData = existing.data() as Record<string, unknown>;
      const existingStatus = existingData?.status;
      const parsed = parseCloudFriendRequestSnap(existing.id, existingData);
      if (existingStatus === 'accepted') {
        return {
          ok: false,
          reason: 'already_friends',
          error: 'You are already friends with this member.',
        };
      }
      if (existingStatus === 'pending') {
        return {
          ok: false,
          reason: 'already_pending',
          request: parsed || undefined,
          error: 'Friend request already sent.',
        };
      }
      if (existingStatus === 'declined') {
        await updateDoc(reqRef, {
          status: 'pending',
          senderName,
          senderSchool,
          updatedAt: serverTimestamp(),
        });
      } else if (parsed) {
        return {
          ok: false,
          reason: 'already_pending',
          request: parsed,
          error: 'Friend request already sent.',
        };
      }
    } else {
      await setDoc(reqRef, {
        senderId,
        senderName,
        senderSchool,
        receiverId,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
    }

    // Clear any prior unfriend tombstone on the sender's doc so re-adding starts cleanly
    void updateDoc(doc(db, 'users', senderId), {
      removedFriendIds: arrayRemove(receiverId),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    const nowMs = Date.now();
    const request: CloudFriendRequestDoc = {
      id: requestId,
      senderId,
      senderName,
      senderSchool,
      receiverId,
      status: 'pending',
      createdAtMs: nowMs,
      createdAt: new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    void sendPushNotification(
      receiverId,
      senderName,
      'Sent you a friend request on SchoolStage',
      '',
      'message',
      {
        url: '/find-friends',
        tag: `friend-req-${requestId}`,
        senderName,
      }
    ).catch(() => {});

    return { ok: true, request };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch {
      // swallow after structured logging
    }
    return {
      ok: false,
      error: 'Could not send friend request right now. Please try again.',
    };
  }
}

export async function respondCloudFriendRequest(
  requestId: string,
  status: 'accepted' | 'declined'
): Promise<{ ok: boolean; error?: string }> {
  const fbUser = auth.currentUser;
  if (!isFirebaseConfigured || !fbUser) {
    return { ok: false, error: 'Connect Cloud Sync in Profile to respond to friend requests.' };
  }
  const safeId = (requestId || '').trim();
  if (!safeId || !SAFE_ID_REGEX.test(safeId)) {
    return { ok: false, error: 'Invalid request ID.' };
  }
  const path = `${FRIEND_REQUESTS_COLLECTION}/${safeId}`;
  const reqRef = doc(db, FRIEND_REQUESTS_COLLECTION, safeId);
  try {
    if (status === 'accepted') {
      const reqSnap = await getDoc(reqRef);
      if (!reqSnap.exists()) {
        return { ok: false, error: 'Friend request not found.' };
      }
      const reqData = reqSnap.data() as Record<string, unknown>;
      if (reqData.status === 'accepted') {
        return { ok: true };
      }
      const senderId =
        typeof reqData.senderId === 'string' && reqData.senderId
          ? reqData.senderId
          : typeof reqData.fromUid === 'string'
          ? reqData.fromUid
          : '';
      const receiverId =
        typeof reqData.receiverId === 'string' && reqData.receiverId
          ? reqData.receiverId
          : typeof reqData.toUid === 'string'
          ? reqData.toUid
          : fbUser.uid;

      const [receiverSnap, senderSnap] = await Promise.all([
        getDoc(doc(db, 'users', receiverId)).catch(() => null),
        senderId ? getDoc(doc(db, 'users', senderId)).catch(() => null) : Promise.resolve(null),
      ]);

      const nowMs = Date.now();
      const senderData = senderSnap?.exists()
        ? (senderSnap.data() as Record<string, unknown>)
        : {};
      const receiverData = receiverSnap?.exists()
        ? (receiverSnap.data() as Record<string, unknown>)
        : {};

      const senderDisplayName = clampStr(
        String(
          senderData.fullName ||
            senderData.displayName ||
            senderData.name ||
            reqData.senderName ||
            'SchoolStage Friend'
        ).trim(),
        80
      );
      const senderHandle = clampStr(
        String(senderData.username || senderData.handle || '').trim(),
        80
      );
      const senderAvatar = clampStr(
        String(senderData.photoUrl || senderData.avatarKey || 'avatar-parent').trim(),
        2048
      );
      const senderSchool = clampStr(
        String(senderData.schoolName || reqData.senderSchool || '').trim(),
        120
      );

      const receiverDisplayName = clampStr(
        String(
          receiverData.fullName ||
            receiverData.displayName ||
            receiverData.name ||
            fbUser.displayName ||
            'SchoolStage Friend'
        ).trim(),
        80
      );
      const receiverHandle = clampStr(
        String(receiverData.username || receiverData.handle || '').trim(),
        80
      );
      const receiverAvatar = clampStr(
        String(receiverData.photoUrl || receiverData.avatarKey || 'avatar-parent').trim(),
        2048
      );
      const receiverSchool = clampStr(
        String(receiverData.schoolName || '').trim(),
        120
      );

      const batch = writeBatch(db);
      batch.update(reqRef, {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      if (receiverSnap?.exists() && senderId && senderId !== receiverId) {
        const receiverRemoved = Array.isArray(receiverData.removedFriendIds)
          ? (receiverData.removedFriendIds as unknown[]).filter((v): v is string => typeof v === 'string')
          : [];
        const receiverUpdate: Record<string, unknown> = {
          friends: arrayUnion(senderId),
          updatedAt: serverTimestamp(),
        };
        if (receiverRemoved.includes(senderId)) {
          receiverUpdate.removedFriendIds = arrayRemove(senderId);
        }
        batch.update(doc(db, 'users', receiverId), receiverUpdate);
        batch.set(
          doc(db, 'users', receiverId, 'friends', senderId),
          {
            id: senderId,
            friendId: senderId,
            name: senderDisplayName || 'SchoolStage Friend',
            handle: senderHandle,
            school: senderSchool,
            avatar: senderAvatar || 'avatar-parent',
            lastMessage: '',
            lastTimestamp: nowMs,
            addedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      if (senderSnap?.exists() && senderId && senderId !== receiverId) {
        const senderRemoved = Array.isArray(senderData.removedFriendIds)
          ? (senderData.removedFriendIds as unknown[]).filter((v): v is string => typeof v === 'string')
          : [];
        const senderUpdate: Record<string, unknown> = {
          friends: arrayUnion(receiverId),
          updatedAt: serverTimestamp(),
        };
        if (senderRemoved.includes(receiverId)) {
          senderUpdate.removedFriendIds = arrayRemove(receiverId);
        }
        batch.update(doc(db, 'users', senderId), senderUpdate);
        batch.set(
          doc(db, 'users', senderId, 'friends', receiverId),
          {
            id: receiverId,
            friendId: receiverId,
            name: receiverDisplayName || 'SchoolStage Friend',
            handle: receiverHandle,
            school: receiverSchool,
            avatar: receiverAvatar || 'avatar-parent',
            lastMessage: '',
            lastTimestamp: nowMs,
            addedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      try {
        await batch.commit();
        return { ok: true };
      } catch {
        // Fallback if the cross-user sender document update failed security rule validation
        await updateDoc(reqRef, {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        if (receiverSnap?.exists() && senderId && senderId !== receiverId) {
          await Promise.allSettled([
            updateDoc(doc(db, 'users', receiverId), {
              friends: arrayUnion(senderId),
              removedFriendIds: arrayRemove(senderId),
              updatedAt: serverTimestamp(),
            }),
            setDoc(
              doc(db, 'users', receiverId, 'friends', senderId),
              {
                id: senderId,
                friendId: senderId,
                name: senderDisplayName || 'SchoolStage Friend',
                handle: senderHandle,
                school: senderSchool,
                avatar: senderAvatar || 'avatar-parent',
                lastMessage: '',
                lastTimestamp: nowMs,
                addedAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            ),
          ]);
        }
        return { ok: true };
      }
    }

    await updateDoc(reqRef, {
      status,
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } catch {
      // swallow after structured logging
    }
    return { ok: false, error: 'Could not update friend request status.' };
  }
}

export function subscribeCloudFriendRequests(
  userUid: string,
  handlers: {
    onIncoming: (requests: CloudFriendRequestDoc[]) => void;
    onOutgoing: (requests: CloudFriendRequestDoc[]) => void;
    onError?: (err: unknown) => void;
  }
): Unsubscribe {
  if (!isFirebaseConfigured || !userUid || !SAFE_ID_REGEX.test(userUid)) {
    return () => {};
  }

  const incomingQuery = query(
    collection(db, FRIEND_REQUESTS_COLLECTION),
    where('receiverId', '==', userUid),
    where('status', '==', 'pending'),
    limit(100)
  );
  const outgoingQuery = query(
    collection(db, FRIEND_REQUESTS_COLLECTION),
    where('senderId', '==', userUid),
    where('status', '==', 'pending'),
    limit(100)
  );

  const unsubIncoming = onSnapshot(
    incomingQuery,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => parseCloudFriendRequestSnap(d.id, d.data() as Record<string, unknown>))
        .filter((item): item is CloudFriendRequestDoc => Boolean(item))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      handlers.onIncoming(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, FRIEND_REQUESTS_COLLECTION);
      } catch {
        // swallow after structured logging
      }
      handlers.onError?.(err);
    }
  );

  const unsubOutgoing = onSnapshot(
    outgoingQuery,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => parseCloudFriendRequestSnap(d.id, d.data() as Record<string, unknown>))
        .filter((item): item is CloudFriendRequestDoc => Boolean(item))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      handlers.onOutgoing(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, FRIEND_REQUESTS_COLLECTION);
      } catch {
        // swallow after structured logging
      }
      handlers.onError?.(err);
    }
  );

  return () => {
    unsubIncoming();
    unsubOutgoing();
  };
}

export interface AcceptedFriendSummary {
  peerUid: string;
  displayName?: string;
  schoolName?: string;
  acceptedAtMs: number;
}

/**
 * Listens in real time to all accepted friend relationships in Firestore's
 * `friend_requests` collection (both directions: sent or received) so every
 * accepted friend immediately appears on the main Chats screen even before
 * the first message is sent.
 */
export function subscribeCloudAcceptedFriends(
  userUid: string,
  onAccepted: (friends: AcceptedFriendSummary[]) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !userUid || !SAFE_ID_REGEX.test(userUid)) {
    return () => {};
  }

  let fromReceived: AcceptedFriendSummary[] = [];
  let fromSent: AcceptedFriendSummary[] = [];

  const emitMerged = () => {
    const map = new Map<string, AcceptedFriendSummary>();
    for (const item of [...fromReceived, ...fromSent]) {
      if (!item.peerUid || item.peerUid === userUid) continue;
      const existing = map.get(item.peerUid);
      if (!existing || item.acceptedAtMs >= existing.acceptedAtMs) {
        map.set(item.peerUid, {
          peerUid: item.peerUid,
          displayName: item.displayName || existing?.displayName,
          schoolName: item.schoolName || existing?.schoolName,
          acceptedAtMs: Math.max(item.acceptedAtMs, existing?.acceptedAtMs || 0),
        });
      }
    }
    onAccepted(Array.from(map.values()).sort((a, b) => b.acceptedAtMs - a.acceptedAtMs));
  };

  const receivedAcceptedQuery = query(
    collection(db, FRIEND_REQUESTS_COLLECTION),
    where('receiverId', '==', userUid),
    where('status', '==', 'accepted'),
    limit(200)
  );
  const sentAcceptedQuery = query(
    collection(db, FRIEND_REQUESTS_COLLECTION),
    where('senderId', '==', userUid),
    where('status', '==', 'accepted'),
    limit(200)
  );

  const unsubReceived = onSnapshot(
    receivedAcceptedQuery,
    (snapshot) => {
      fromReceived = snapshot.docs
        .map((d) => parseCloudFriendRequestSnap(d.id, d.data() as Record<string, unknown>))
        .filter((item): item is CloudFriendRequestDoc => Boolean(item))
        .map((item) => ({
          peerUid: item.senderId,
          displayName: item.senderName,
          schoolName: item.senderSchool,
          acceptedAtMs: item.createdAtMs,
        }));
      emitMerged();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, FRIEND_REQUESTS_COLLECTION);
      } catch {
        // swallow after structured logging
      }
    }
  );

  const unsubSent = onSnapshot(
    sentAcceptedQuery,
    (snapshot) => {
      fromSent = snapshot.docs
        .map((d) => parseCloudFriendRequestSnap(d.id, d.data() as Record<string, unknown>))
        .filter((item): item is CloudFriendRequestDoc => Boolean(item))
        .map((item) => ({
          peerUid: item.receiverId,
          acceptedAtMs: item.createdAtMs,
        }));
      emitMerged();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, FRIEND_REQUESTS_COLLECTION);
      } catch {
        // swallow after structured logging
      }
    }
  );

  return () => {
    unsubReceived();
    unsubSent();
  };
}

/**
 * Listens in real time to `users/{userUid}.friends` array so mutual friend UIDs
 * written with `arrayUnion` immediately surface in the Chats list.
 */
export function subscribeCloudUserFriendsArray(
  userUid: string,
  onFriendUids: (friendUids: string[]) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !userUid || !SAFE_ID_REGEX.test(userUid)) {
    return () => {};
  }
  const safeUid = sanitizeSafeId(userUid);
  return onSnapshot(
    doc(db, 'users', safeUid),
    (snap) => {
      if (!snap.exists()) {
        onFriendUids([]);
        return;
      }
      const raw = snap.data()?.friends;
      if (!Array.isArray(raw)) {
        onFriendUids([]);
        return;
      }
      const uids = Array.from(
        new Set(
          raw
            .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
            .map((v) => v.trim())
            .filter((v) => v !== safeUid)
        )
      );
      onFriendUids(uids);
    },
    () => {
      // ignore transient listener error
    }
  );
}

export async function saveCloudSavedFriend(
  friend: SavedFriendRecord,
  localProfile?: PushTokenProfileMeta
): Promise<boolean> {
  if (!isFirebaseConfigured || !friend?.id) return false;

  const user = auth.currentUser;
  if (!user || user.isAnonymous) return false;

  const uid = sanitizeSafeId(user.uid);
  const safeFriendId = sanitizeSafeId(friend.id);
  if (!uid || !safeFriendId || safeFriendId === uid) return false;

  try {

    const ownerRef = doc(db, 'users', uid);
    const ownerSnap = await getDoc(ownerRef);
    if (!ownerSnap.exists()) {
      await setDoc(ownerRef, buildValidTokenOwnerDoc(uid, '', localProfile), { merge: true });
    }
    const cleanName = clampStr((friend.name || '').trim() || 'SchoolStage Friend', 80);
    const cleanHandle = clampStr((friend.handle || '').trim(), 80);
    const cleanSchool = clampStr((friend.school || '').trim(), 120);
    const cleanAvatar = clampStr((friend.avatar || '').trim() || 'avatar-parent', 2048);
    const cleanLastMessage = clampStr((friend.lastMessage || '').trim(), 500);
    const cleanLastTimestamp =
      typeof friend.lastTimestamp === 'number' && Number.isFinite(friend.lastTimestamp)
        ? Math.max(0, Math.floor(friend.lastTimestamp))
        : 0;

    await setDoc(
      doc(db, 'users', uid, 'friends', safeFriendId),
      {
        id: safeFriendId,
        friendId: safeFriendId,
        name: cleanName,
        handle: cleanHandle,
        school: cleanSchool,
        avatar: cleanAvatar,
        lastMessage: cleanLastMessage,
        lastTimestamp: cleanLastTimestamp,
        addedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    const ownerData = ownerSnap.exists() ? (ownerSnap.data() as Record<string, unknown>) : null;
    const existingFriendsArr = Array.isArray(ownerData?.friends) ? ownerData.friends : [];
    if (!existingFriendsArr.includes(safeFriendId)) {
      await updateDoc(ownerRef, {
        friends: arrayUnion(safeFriendId),
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // ignore if user doc is not ready yet for friends array update
      });
    }
    return true;
  } catch {
    return false;
  }
}

export function subscribeCloudSavedFriends(
  onFriends: (friends: SavedFriendRecord[]) => void,
  explicitUid?: string
): () => void {
  const user = auth.currentUser;
  const resolvedUid = sanitizeSafeId(explicitUid || user?.uid || '');
  if (!isFirebaseConfigured || !user || !resolvedUid) {
    return () => {};
  }
  const friendsQuery = query(collection(db, 'users', resolvedUid, 'friends'), limit(200));


  return onSnapshot(
    friendsQuery,
    (snapshot) => {
      const items: SavedFriendRecord[] = [];
      snapshot.docs.forEach((snapDoc) => {
        const data = snapDoc.data() as Record<string, unknown>;
        const id =
          typeof data.friendId === 'string' && data.friendId.trim()
            ? data.friendId.trim()
            : typeof data.id === 'string' && data.id.trim()
            ? data.id.trim()
            : snapDoc.id;
        if (!id || id === resolvedUid) return;
        const addedAtMs =
          data.addedAt instanceof Timestamp
            ? data.addedAt.toMillis()
            : typeof data.addedAt === 'number' && Number.isFinite(data.addedAt)
            ? Math.max(0, Math.floor(data.addedAt))
            : undefined;
        const handle = typeof data.handle === 'string' ? data.handle.trim().slice(0, 80) : '';
        items.push({
          id,
          friendId: id,
          name:
            typeof data.name === 'string' && data.name.trim()
              ? data.name.trim().slice(0, 80)
              : 'SchoolStage Friend',
          ...(handle ? { handle } : {}),
          school: typeof data.school === 'string' ? data.school.trim().slice(0, 120) : '',
          avatar:
            typeof data.avatar === 'string' && data.avatar.trim()
              ? data.avatar.trim().slice(0, 2048)
              : 'avatar-parent',
          lastMessage:
            typeof data.lastMessage === 'string' ? data.lastMessage.trim().slice(0, 500) : '',
          lastTimestamp:
            typeof data.lastTimestamp === 'number' && Number.isFinite(data.lastTimestamp)
              ? Math.max(0, Math.floor(data.lastTimestamp))
              : addedAtMs || 0,
          ...(addedAtMs ? { addedAt: addedAtMs } : {}),
        });
      });
      onFriends(sortSavedFriendsNewestFirst(items));
    },
    () => {
      // Ignore transient offline/permission listener errors so local saved friends remain visible
    }
  );
}

/**
 * Attaches real-time Cloud Firestore listeners to users/{currentUserId}/friends
 * and users/{currentUserId} (friends array) so saved friends auto-restore on
 * login, session restore, or any new device.
 */
export function initCloudFriendsSyncListener(
  currentUserId: string,
  callbacks: {
    onFriendsLoaded: (cloudFriends: SavedFriendRecord[]) => void;
    onFriendUidsLoaded?: (friendUids: string[]) => void;
  }
): () => void {
  const safeUid = sanitizeSafeId(currentUserId);
  if (!isFirebaseConfigured || !auth.currentUser || !safeUid) {
    return () => {};
  }
  const unsubSubcollection = subscribeCloudSavedFriends((cloudFriends) => {
    callbacks.onFriendsLoaded(cloudFriends);
  }, safeUid);
  const unsubArray = callbacks.onFriendUidsLoaded
    ? subscribeCloudUserFriendsArray(safeUid, callbacks.onFriendUidsLoaded)
    : () => {};
  return () => {
    unsubSubcollection();
    unsubArray();
  };
}

export async function cancelCloudFriendRequest(
  requestId: string
): Promise<{ ok: boolean; error?: string }> {
  const fbUser = auth.currentUser;
  if (!isFirebaseConfigured || !fbUser) {
    return { ok: false, error: 'Connect Cloud Sync in Profile to cancel friend requests.' };
  }
  const safeId = (requestId || '').trim();
  if (!safeId || !SAFE_ID_REGEX.test(safeId)) {
    return { ok: false, error: 'Invalid request ID.' };
  }
  const path = `${FRIEND_REQUESTS_COLLECTION}/${safeId}`;
  try {
    await deleteDoc(doc(db, FRIEND_REQUESTS_COLLECTION, safeId));
    return { ok: true };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, path);
    } catch {
      // swallow after structured logging
    }
    return { ok: false, error: 'Could not cancel friend request.' };
  }
}

export async function uploadCloudProfilePhoto(
  dataUrlOrKey: string,
  kind: 'profile' | 'cover' = 'profile'
): Promise<string> {
  const fbUser = auth.currentUser;
  if (!isFirebaseConfigured || !fbUser?.uid) {
    throw new Error('Sign in to Cloud Sync to save your photo.');
  }
  const raw = (dataUrlOrKey || '').trim();
  if (!raw) {
    throw new Error('No photo was provided.');
  }

  let resolvedUrl = raw;
  if (raw.startsWith('data:')) {
    if (!raw.startsWith('data:image/')) {
      throw new Error('Only image files can be uploaded as a photo.');
    }
    const res = await fetch(raw);
    const blob = await res.blob();
    if (!blob || blob.size === 0) {
      throw new Error('Selected photo is empty.');
    }
    if (blob.size > 5 * 1024 * 1024) {
      throw new Error('Please select an image smaller than 5 MB.');
    }
    const mimeType = (blob.type || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const ext =
      mimeType === 'image/png'
        ? 'png'
        : mimeType === 'image/webp'
        ? 'webp'
        : mimeType === 'image/gif'
        ? 'gif'
        : 'jpg';
    const folder = kind === 'cover' ? 'coverPhotos' : 'profilePhotos';
    const objectRef = ref(storage, `${folder}/${fbUser.uid}/${kind}_${Date.now()}.${ext}`);
    await uploadBytes(objectRef, blob, { contentType: mimeType });
    resolvedUrl = await getDownloadURL(objectRef);
  }

  resolvedUrl = resolvedUrl.trim();
  if (resolvedUrl.length > 2048) {
    throw new Error('Photo URL is too long to save.');
  }

  const updatePayload =
    kind === 'cover'
      ? { coverPhotoUrl: resolvedUrl, updatedAt: serverTimestamp() }
      : { avatarKey: resolvedUrl, photoUrl: resolvedUrl, updatedAt: serverTimestamp() };

  const userRef = doc(db, 'users', fbUser.uid);
  const publicRef = doc(db, 'public_profiles', fbUser.uid);
  const [userSnap, publicSnap] = await Promise.all([
    getDoc(userRef).catch(() => null),
    getDoc(publicRef).catch(() => null),
  ]);

  const tasks: Promise<unknown>[] = [];
  if (userSnap?.exists()) {
    tasks.push(
      updateDoc(userRef, updatePayload).catch((err) => {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `users/${fbUser.uid}`);
        } catch {
          // swallow after structured logging
        }
      })
    );
  }
  if (publicSnap?.exists()) {
    tasks.push(
      updateDoc(publicRef, updatePayload).catch((err) => {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `public_profiles/${fbUser.uid}`);
        } catch {
          // swallow after structured logging
        }
      })
    );
  }
  await Promise.all(tasks);

  return resolvedUrl;
}

export async function saveCloudUserBiometricCredential(params: {
  userId: string;
  credentialId: string;
  publicKeySpkiBase64: string;
  algorithm: number;
  rpId: string;
  transports?: string[];
}): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!isFirebaseConfigured || !fbUser?.uid) {
    return false;
  }
  const ownerUid = fbUser.uid.trim();
  const accountUserId = (params.userId || '').trim();
  const credentialId = (params.credentialId || '').trim();
  const publicKeySpkiBase64 = (params.publicKeySpkiBase64 || '').trim();
  const algorithm = Math.trunc(params.algorithm);
  const rpId = (params.rpId || '').trim().slice(0, 253);
  const transports = Array.isArray(params.transports)
    ? params.transports
        .filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
        .map((t) => t.trim())
        .slice(0, 5)
    : ['internal'];

  if (
    !SAFE_ID_REGEX.test(ownerUid) ||
    !SAFE_ID_REGEX.test(accountUserId) ||
    !SAFE_ID_REGEX.test(credentialId) ||
    credentialId.length > 128 ||
    publicKeySpkiBase64.length < 32 ||
    publicKeySpkiBase64.length > 2048 ||
    (algorithm !== -7 && algorithm !== -257) ||
    rpId.length < 1
  ) {
    return false;
  }

  const path = `users/${ownerUid}/biometricCredentials/${credentialId}`;
  try {
    await setDoc(doc(db, 'users', ownerUid, 'biometricCredentials', credentialId), {
      ownerUid,
      accountUserId,
      credentialId,
      publicKeySpkiBase64,
      algorithm,
      rpId,
      transports,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, path);
    } catch {
      // swallow after structured logging
    }
    return false;
  }
}

export interface CloudBlockRelationship {
  iBlockedThem: boolean;
  theyBlockedMe: boolean;
  eitherBlocked: boolean;
}

/**
 * Checks whether either the current user or the target peer has blocked the other
 * via `users/{uid}.blockedUsers` in Firestore.
 */
export async function checkCloudBlockRelationship(
  targetUid: string
): Promise<CloudBlockRelationship> {
  const user = auth.currentUser;
  const safeTarget = sanitizeSafeId(targetUid || '');
  if (!isFirebaseConfigured || !user || user.isAnonymous || !safeTarget || safeTarget === user.uid) {
    return { iBlockedThem: false, theyBlockedMe: false, eitherBlocked: false };
  }
  const myUid = sanitizeSafeId(user.uid);
  try {
    const [mySnap, targetSnap] = await Promise.all([
      getDoc(doc(db, 'users', myUid)).catch(() => null),
      getDoc(doc(db, 'users', safeTarget)).catch(() => null),
    ]);
    const myBlocked = Array.isArray(mySnap?.data()?.blockedUsers)
      ? (mySnap!.data()!.blockedUsers as unknown[]).filter((v): v is string => typeof v === 'string')
      : [];
    const targetBlocked = Array.isArray(targetSnap?.data()?.blockedUsers)
      ? (targetSnap!.data()!.blockedUsers as unknown[]).filter((v): v is string => typeof v === 'string')
      : [];
    const iBlockedThem = myBlocked.includes(safeTarget);
    const theyBlockedMe = targetBlocked.includes(myUid);
    return {
      iBlockedThem,
      theyBlockedMe,
      eitherBlocked: iBlockedThem || theyBlockedMe,
    };
  } catch {
    return { iBlockedThem: false, theyBlockedMe: false, eitherBlocked: false };
  }
}

/**
 * Persists a blocked member UID under `users/{myUid}.blockedUsers` (and `contacts/{peerUid}`
 * when email-verified) so blocks sync across all devices in real time.
 */
export async function blockCloudUser(
  targetUid: string
): Promise<{ ok: boolean; error?: string }> {
  const user = auth.currentUser;
  const safeTarget = sanitizeSafeId(targetUid || '');
  if (!isFirebaseConfigured || !user || user.isAnonymous) {
    return { ok: false, error: 'Please sign in to block members.' };
  }
  const myUid = sanitizeSafeId(user.uid);
  if (!safeTarget || safeTarget === myUid) {
    return { ok: false, error: 'Invalid member ID.' };
  }
  try {
    await updateDoc(doc(db, 'users', myUid), {
      blockedUsers: arrayUnion(safeTarget),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not update blocked list.';
    return { ok: false, error: msg };
  }
  if (user.emailVerified) {
    syncCloudContactEdge(safeTarget, 'blocked').catch(() => {});
  }
  return { ok: true };
}

/**
 * Removes a member UID from `users/{myUid}.blockedUsers` (and clears any blocked contact edge)
 * across all devices in real time.
 */
export async function unblockCloudUser(
  targetUid: string
): Promise<{ ok: boolean; error?: string }> {
  const user = auth.currentUser;
  const safeTarget = sanitizeSafeId(targetUid || '');
  if (!isFirebaseConfigured || !user || user.isAnonymous) {
    return { ok: false, error: 'Please sign in to unblock members.' };
  }
  const myUid = sanitizeSafeId(user.uid);
  if (!safeTarget || safeTarget === myUid) {
    return { ok: false, error: 'Invalid member ID.' };
  }
  try {
    await updateDoc(doc(db, 'users', myUid), {
      blockedUsers: arrayRemove(safeTarget),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not update blocked list.';
    return { ok: false, error: msg };
  }
  if (user.emailVerified) {
    const edgeRef = doc(db, 'users', myUid, 'contacts', safeTarget);
    getDoc(edgeRef)
      .then((snap) => {
        if (snap.exists() && snap.data()?.relation === 'blocked') {
          return deleteDoc(edgeRef);
        }
        return undefined;
      })
      .catch(() => {});
  }
  return { ok: true };
}

/**
 * Subscribes in real time to `users/{userUid}.blockedUsers` so blocking/unblocking on one
 * device immediately reflects on every other signed-in device.
 */
export function subscribeCloudBlockedUsers(
  userUid: string,
  onBlockedUids: (blockedUids: string[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  const safeUid = sanitizeSafeId(userUid || '');
  if (!isFirebaseConfigured || !user || user.isAnonymous || !safeUid) {
    return () => {};
  }
  return onSnapshot(
    doc(db, 'users', safeUid),
    (snap) => {
      if (!snap.exists()) return;
      const raw = snap.data()?.blockedUsers;
      if (!Array.isArray(raw)) {
        onBlockedUids([]);
        return;
      }
      const uids = Array.from(
        new Set(
          raw
            .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
            .map((v) => v.trim())
            .filter((v) => v !== safeUid)
        )
      );
      onBlockedUids(uids);
    },
    () => {
      // ignore transient listener error
    }
  );
}

/**
 * Subscribes in real time to whether `peerUid` currently has `myUid` in their `blockedUsers`
 * array so an open chat screen immediately disables messaging/calling and hides online status.
 */
export function subscribeCloudUserBlockState(
  peerUid: string,
  onPeerBlockingMe: (isBlockingMe: boolean) => void
): Unsubscribe {
  const user = auth.currentUser;
  const safePeer = sanitizeSafeId(peerUid || '');
  if (!isFirebaseConfigured || !user || user.isAnonymous || !safePeer || safePeer === user.uid) {
    onPeerBlockingMe(false);
    return () => {};
  }
  const myUid = sanitizeSafeId(user.uid);
  return onSnapshot(
    doc(db, 'users', safePeer),
    (snap) => {
      if (!snap.exists()) {
        onPeerBlockingMe(false);
        return;
      }
      const raw = snap.data()?.blockedUsers;
      const list = Array.isArray(raw)
        ? raw.filter((v): v is string => typeof v === 'string')
        : [];
      onPeerBlockingMe(list.includes(myUid));
    },
    () => {
      onPeerBlockingMe(false);
    }
  );
}

/**
 * Subscribes in real time to `users/{userUid}.removedFriendIds` so unfriended peers
 * never re-sync onto MY FRIENDS or Chats across refreshes or other devices.
 */
export function subscribeCloudRemovedFriends(
  userUid: string,
  onRemovedUids: (removedUids: string[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  const safeUid = sanitizeSafeId(userUid || '');
  if (!isFirebaseConfigured || !user || user.isAnonymous || !safeUid) {
    return () => {};
  }
  return onSnapshot(
    doc(db, 'users', safeUid),
    (snap) => {
      if (!snap.exists()) {
        onRemovedUids([]);
        return;
      }
      const raw = snap.data()?.removedFriendIds;
      if (!Array.isArray(raw)) {
        onRemovedUids([]);
        return;
      }
      const uids = Array.from(
        new Set(
          raw
            .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
            .map((v) => v.trim())
            .filter((v) => v !== safeUid)
        )
      );
      onRemovedUids(uids);
    },
    () => {
      // ignore transient listener error
    }
  );
}

/**
 * Removes a UID from `users/{myUid}.removedFriendIds` when a brand-new friend request
 * is explicitly accepted later.
 */
export async function clearRemovedFriendFromCloud(friendUid: string): Promise<void> {
  const user = auth.currentUser;
  const safeFriend = sanitizeSafeId(friendUid || '');
  if (!isFirebaseConfigured || !user || user.isAnonymous || !safeFriend || safeFriend === user.uid) {
    return;
  }
  try {
    await updateDoc(doc(db, 'users', sanitizeSafeId(user.uid)), {
      removedFriendIds: arrayRemove(safeFriend),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore if doc does not exist yet
  }
}

/**
 * Removes a friendship permanently from BOTH users' Firestore friend lists
 * (`users/{uid}/friends/{peer}`, `users/{uid}.friends`, `users/{uid}/contacts/{peer}`,
 * matching `friend_requests` AND legacy `contactRequests` docs in either direction)
 * and persists the ID in `users/{myUid}.removedFriendIds` so cloud sync never
 * re-adds a deleted friend on page refresh unless a brand-new request is accepted.
 */
export async function removeCloudFriend(
  friendUid: string
): Promise<{ ok: boolean; error?: string }> {
  const user = auth.currentUser;
  const safeFriend = sanitizeSafeId(friendUid || '');
  if (!isFirebaseConfigured || !user || user.isAnonymous) {
    return { ok: false, error: 'Please sign in to remove friends.' };
  }
  const myUid = sanitizeSafeId(user.uid);
  if (!safeFriend || safeFriend === myUid) {
    return { ok: false, error: 'Invalid friend ID.' };
  }

  const deleteMatchingQueries = async (
    colName: string,
    fieldA: string,
    fieldB: string
  ): Promise<void> => {
    const q1 = query(
      collection(db, colName),
      where(fieldA, '==', myUid),
      where(fieldB, '==', safeFriend),
      limit(50)
    );
    const q2 = query(
      collection(db, colName),
      where(fieldA, '==', safeFriend),
      where(fieldB, '==', myUid),
      limit(50)
    );
    const snaps = await Promise.allSettled([getDocs(q1), getDocs(q2)]);
    const deletes: Promise<unknown>[] = [];
    for (const s of snaps) {
      if (s.status !== 'fulfilled') continue;
      s.value.docs.forEach((d) => {
        deletes.push(deleteDoc(d.ref));
      });
    }
    if (deletes.length > 0) {
      await Promise.allSettled(deletes);
    }
  };

  const ops: Promise<unknown>[] = [
    deleteDoc(doc(db, 'users', myUid, 'friends', safeFriend)),
    updateDoc(doc(db, 'users', myUid), {
      friends: arrayRemove(safeFriend),
      removedFriendIds: arrayUnion(safeFriend),
      updatedAt: serverTimestamp(),
    }),
    // Peer-side cleanup (allowed by firestore.rules when request.auth.uid == friendId / removing own UID)
    deleteDoc(doc(db, 'users', safeFriend, 'friends', myUid)),
    updateDoc(doc(db, 'users', safeFriend), {
      friends: arrayRemove(myUid),
      updatedAt: serverTimestamp(),
    }),
    // Remove deterministic friend_requests in either direction
    deleteDoc(doc(db, FRIEND_REQUESTS_COLLECTION, buildFriendRequestDocId(myUid, safeFriend))),
    deleteDoc(doc(db, FRIEND_REQUESTS_COLLECTION, buildFriendRequestDocId(safeFriend, myUid))),
    // Remove own contacts subcollection edge (accepted) for all non-anonymous users
    deleteDoc(doc(db, 'users', myUid, 'contacts', safeFriend)),
    // Remove any legacy/non-standard friend_requests, friendRequests, and contactRequests docs between both users
    deleteMatchingQueries(FRIEND_REQUESTS_COLLECTION, 'senderId', 'receiverId'),
    deleteMatchingQueries('friendRequests', 'senderId', 'receiverId'),
    deleteMatchingQueries('contactRequests', 'fromUid', 'toUid'),
  ];

  const results = await Promise.allSettled(ops);
  // At least our own side (deleteDoc on own friends edge or arrayRemove+removedFriendIds on own doc) should succeed
  const mySideSucceeded =
    results[0].status === 'fulfilled' || results[1].status === 'fulfilled';
  if (!mySideSucceeded) {
    return { ok: false, error: 'Could not remove friend from Cloud Firestore.' };
  }
  return { ok: true };
}

/**
 * Deduplicates the signed-in user's Cloud Firestore `friends` array,
 * `friend_requests` documents, and legacy `contactRequests` documents so
 * duplicate entries are permanently cleaned up across all devices.
 * Only writes/deletes when actual duplicates exist (zero no-op writes).
 */
export async function cleanupCloudDuplicateFriendsAndRequests(
  explicitUid?: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!isFirebaseConfigured || !fbUser || fbUser.isAnonymous) return;
  const myUid = (explicitUid || fbUser.uid || '').trim();
  if (!myUid || myUid !== fbUser.uid || !SAFE_ID_REGEX.test(myUid)) return;

  const statusRank = (s: unknown): number => {
    if (s === 'accepted') return 3;
    if (s === 'pending') return 2;
    if (s === 'declined') return 1;
    return 0;
  };

  try {
    const userRef = doc(db, 'users', myUid);
    const [userSnap, outReqSnap, inReqSnap, outLegacySnap, inLegacySnap] = await Promise.all([
      getDoc(userRef).catch(() => null),
      getDocs(
        query(collection(db, FRIEND_REQUESTS_COLLECTION), where('senderId', '==', myUid), limit(100))
      ).catch(() => null),
      getDocs(
        query(collection(db, FRIEND_REQUESTS_COLLECTION), where('receiverId', '==', myUid), limit(100))
      ).catch(() => null),
      getDocs(
        query(collection(db, 'contactRequests'), where('fromUid', '==', myUid), limit(50))
      ).catch(() => null),
      getDocs(
        query(collection(db, 'contactRequests'), where('toUid', '==', myUid), limit(50))
      ).catch(() => null),
    ]);

    const ops: Array<Promise<unknown>> = [];

    // 1. Deduplicate `users/{uid}.friends` array (remove duplicates, self UID, and removedFriendIds)
    if (userSnap?.exists()) {
      const data = userSnap.data() as Record<string, unknown>;
      const rawFriends = Array.isArray(data.friends) ? data.friends : [];
      const removedSet = new Set<string>(
        Array.isArray(data.removedFriendIds)
          ? data.removedFriendIds.filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
          : []
      );
      const dedupedFriends: string[] = [];
      const seenFriendIds = new Set<string>();
      for (const raw of rawFriends) {
        if (typeof raw !== 'string') continue;
        const clean = raw.trim();
        if (!clean || clean === myUid || removedSet.has(clean) || seenFriendIds.has(clean)) continue;
        seenFriendIds.add(clean);
        dedupedFriends.push(clean);
      }
      if (dedupedFriends.length !== rawFriends.length) {
        ops.push(
          updateDoc(userRef, {
            friends: dedupedFriends,
            updatedAt: serverTimestamp(),
          }).catch(() => {})
        );
      }
    }

    // 2. Deduplicate `friend_requests` docs pointing to the same peer UID across both directions
    const bestReqByPeer = new Map<
      string,
      { id: string; rank: number; ts: number; isCanonical: boolean }
    >();
    const toDeleteFriendReqIds = new Set<string>();

    const inspectFriendReqDoc = (id: string, data: Record<string, unknown>) => {
      const senderId = String(data.senderId || '').trim();
      const receiverId = String(data.receiverId || '').trim();
      if (!senderId || !receiverId) return;
      if (senderId === receiverId) {
        toDeleteFriendReqIds.add(id);
        return;
      }
      const peerId = senderId === myUid ? receiverId : senderId;
      const rank = statusRank(data.status);
      const ts =
        data.createdAt instanceof Timestamp
          ? data.createdAt.toMillis()
          : typeof data.updatedAt === 'number'
          ? data.updatedAt
          : 0;
      const isCanonical = id === buildFriendRequestDocId(senderId, receiverId);

      const current = bestReqByPeer.get(peerId);
      if (!current) {
        bestReqByPeer.set(peerId, { id, rank, ts, isCanonical });
        return;
      }
      const newWins =
        rank > current.rank ||
        (rank === current.rank && isCanonical && !current.isCanonical) ||
        (rank === current.rank && isCanonical === current.isCanonical && ts > current.ts);
      if (newWins) {
        toDeleteFriendReqIds.add(current.id);
        bestReqByPeer.set(peerId, { id, rank, ts, isCanonical });
      } else {
        toDeleteFriendReqIds.add(id);
      }
    };

    outReqSnap?.docs.forEach((d) =>
      inspectFriendReqDoc(d.id, d.data() as Record<string, unknown>)
    );
    inReqSnap?.docs.forEach((d) =>
      inspectFriendReqDoc(d.id, d.data() as Record<string, unknown>)
    );

    toDeleteFriendReqIds.forEach((dupId) => {
      ops.push(deleteDoc(doc(db, FRIEND_REQUESTS_COLLECTION, dupId)).catch(() => {}));
    });

    // 3. Deduplicate legacy `contactRequests` docs for the same peer UID
    const bestLegacyByPeer = new Map<string, { id: string; rank: number; ts: number }>();
    const toDeleteLegacyIds = new Set<string>();
    const inspectLegacyDoc = (id: string, data: Record<string, unknown>) => {
      const fromUid = String(data.fromUid || '').trim();
      const toUid = String(data.toUid || '').trim();
      if (!fromUid || !toUid) return;
      if (fromUid === toUid) {
        toDeleteLegacyIds.add(id);
        return;
      }
      const peerId = fromUid === myUid ? toUid : fromUid;
      const rank = statusRank(data.status);
      const ts = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
      const current = bestLegacyByPeer.get(peerId);
      if (!current) {
        bestLegacyByPeer.set(peerId, { id, rank, ts });
        return;
      }
      if (rank > current.rank || (rank === current.rank && ts > current.ts)) {
        toDeleteLegacyIds.add(current.id);
        bestLegacyByPeer.set(peerId, { id, rank, ts });
      } else {
        toDeleteLegacyIds.add(id);
      }
    };

    outLegacySnap?.docs.forEach((d) =>
      inspectLegacyDoc(d.id, d.data() as Record<string, unknown>)
    );
    inLegacySnap?.docs.forEach((d) =>
      inspectLegacyDoc(d.id, d.data() as Record<string, unknown>)
    );

    toDeleteLegacyIds.forEach((dupId) => {
      ops.push(deleteDoc(doc(db, 'contactRequests', dupId)).catch(() => {}));
    });

    if (ops.length > 0) {
      await Promise.allSettled(ops);
    }
  } catch {
    // non-fatal cleanup failure
  }
}
