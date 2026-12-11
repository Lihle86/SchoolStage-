import { signInWithPopup, signOut, onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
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
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
  storage,
} from '../firebase';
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
  PrivateChatThread,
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
  normalizePhonePlus27,
  STRICT_SA_PHONE_REGEX,
} from '../utils/phone';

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
  'Primary School',
  'High School',
  'College',
  'University / Graduates',
]);

function normalizeEduLevel(val?: string): EducationLevel | '' {
  if (val && VALID_EDU_LEVELS.has(val as EducationLevel)) {
    return val as EducationLevel;
  }
  return '';
}

function sanitizeEducationHistory(list?: EducationEntry[]): EducationEntry[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((e) => e && typeof e.schoolName === 'string' && e.schoolName.trim())
    .slice(0, 10)
    .map((e) => ({
      level: normalizeEduLevel(e.level) || 'High School',
      schoolName: clampStr(e.schoolName, 120),
      year: clampStr(e.year || '', 8),
    }));
}

export function makeCloudThreadId(uid1: string, uid2: string): string {
  const sorted = [sanitizeSafeId(uid1), sanitizeSafeId(uid2)].sort();
  return `${sorted[0]}__${sorted[1]}`.slice(0, 128);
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
  if (!isFirebaseConfigured) {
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
  if (!isFirebaseConfigured || !auth.currentUser) return;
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
  const ext = inferAudioExt(resolvedMime);
  const safeThreadId = sanitizeSafeId(threadId || uid, 'thread');
  const safeMessageId = sanitizeSafeId(messageId || `vn_${Date.now()}`, `vn_${Date.now()}`);
  const objectRef = ref(storage, `voiceNotes/${safeThreadId}/${safeMessageId}.${ext}`);
  await uploadBytes(objectRef, blob, {
    contentType: resolvedMime,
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
}

/**
 * Checks Cloud Firestore (`registeredPhones/{normalizedPhone}` and `phone_lookup/{phoneHash}`)
 * to enforce one SchoolStage account per normalized E.164 phone number (+27XXXXXXXXX).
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
  if (!isFirebaseConfigured || !currentFbUser?.emailVerified) {
    return { checked: false, available: true, normalizedPhone };
  }

  const matchesExcludedOwner = (ownerUid?: string, schoolStageId?: string): boolean => {
    if (excludeOwnerUid && ownerUid && ownerUid === excludeOwnerUid) return true;
    if (excludeSchoolStageId && schoolStageId && schoolStageId === excludeSchoolStageId) return true;
    return false;
  };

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
        };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `phone_lookup/${phoneHash}`);
  }

  return { checked: true, available: true, normalizedPhone };
}

/**
 * Syncs the active SchoolStage member profile, owner-only PII record, unique
 * `registeredPhones/{normalizedPhone}` claim, and hashed `+27XXXXXXXXX` lookup index
 * into Firestore in strict schema compliance.
 */
export async function syncMemberProfileToCloud(
  profile: UserProfile,
  firebaseUser: User
): Promise<{ phoneConflict?: boolean }> {
  if (!isFirebaseConfigured || !firebaseUser?.emailVerified) return {};
  const uid = sanitizeSafeId(firebaseUser.uid);
  const name = clampStr(profile.name || firebaseUser.displayName || 'SchoolStage Member', 80);
  const nameLower = name.toLowerCase().slice(0, 80);
  const username = clampStr(
    profile.username || name.toLowerCase().replace(/[^a-z0-9_]/g, '') || uid.slice(0, 12),
    60
  );
  const schoolName = clampStr(profile.schoolName || profile.organizationName || '', 120);
  const schoolLower = schoolName.toLowerCase().slice(0, 120);
  const avatarKey = sanitizeAvatarKey(profile.avatarKey);
  const schoolStageId = sanitizeSafeId(profile.id || uid, uid);
  const accountKind = profile.accountKind === 'org' ? 'org' : 'public';
  const cloudRole = toCloudRole(profile.role);
  const lastSeen = clampStr(
    profile.hideOnlineStatus ? 'Status hidden' : profile.isOnline ? 'Online' : profile.lastSeen || 'Online',
    60
  );

  const publicPath = `public_profiles/${uid}`;
  const publicRef = doc(db, 'public_profiles', uid);
  const privatePath = `users/${uid}`;
  const privateRef = doc(db, 'users', uid);

  let existingPublic = false;
  try {
    const snap = await getDoc(publicRef);
    existingPublic = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, publicPath);
  }

  let existingPrivate = false;
  let previousPhone = '';
  try {
    const snap = await getDoc(privateRef);
    existingPrivate = snap.exists();
    if (snap.exists()) {
      const prevRaw = snap.data()?.phone;
      if (typeof prevRaw === 'string') {
        previousPhone = normalizePhonePlus27(prevRaw) || prevRaw.trim();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privatePath);
  }

  const normalizedPhone = normalizePhonePlus27(profile.phone || '');
  const hasValidPhone = isValidStrictE164(normalizedPhone);
  const emailVal = clampStr(profile.email || profile.verifiedOrgEmail || firebaseUser.email || '', 120);
  const educationHistory = sanitizeEducationHistory(profile.educationHistory);
  const primaryEdu = educationHistory[0];
  const educationLevel = normalizeEduLevel(profile.educationLevel || primaryEdu?.level) || '';
  const graduationYear = clampStr(profile.graduationYear || primaryEdu?.year || '', 8);

  const batch = writeBatch(db);

  if (!existingPublic) {
    batch.set(publicRef, {
      uid,
      schoolStageId,
      name,
      nameLower,
      username,
      schoolName,
      schoolLower,
      educationLevel,
      graduationYear,
      educationHistory,
      avatarKey,
      role: cloudRole,
      accountKind,
      isOnline: Boolean(profile.isOnline),
      lastSeen,
      hideOnlineStatus: Boolean(profile.hideOnlineStatus),
      visibility: 'directory',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(publicRef, {
      name,
      nameLower,
      username,
      schoolName,
      schoolLower,
      educationLevel,
      graduationYear,
      educationHistory,
      avatarKey,
      updatedAt: serverTimestamp(),
    });
  }

  let phoneConflict = false;

  if (hasValidPhone) {
    const phoneHash = await hashPhoneE164(normalizedPhone);
    const lookupRef = doc(db, 'phone_lookup', phoneHash);
    const regPhoneRef = doc(db, 'registeredPhones', normalizedPhone);

    let existingRegExists = false;
    let existingRegOwnerUid = '';
    try {
      const rSnap = await getDoc(regPhoneRef);
      existingRegExists = rSnap.exists();
      if (rSnap.exists()) {
        existingRegOwnerUid = String(rSnap.data()?.ownerUid || '');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `registeredPhones/${normalizedPhone}`);
    }

    let existingLookupExists = false;
    let existingLookupOwnerUid = '';
    try {
      const lSnap = await getDoc(lookupRef);
      existingLookupExists = lSnap.exists();
      if (lSnap.exists()) {
        existingLookupOwnerUid = String(lSnap.data()?.uid || '');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `phone_lookup/${phoneHash}`);
    }

    const ownedByOtherInReg = existingRegExists && existingRegOwnerUid !== uid;
    const ownedByOtherInLookup = existingLookupExists && existingLookupOwnerUid !== uid;

    if (ownedByOtherInReg || ownedByOtherInLookup) {
      phoneConflict = true;
    } else {
      if (!existingPrivate) {
        batch.set(privateRef, {
          uid,
          schoolStageId,
          name,
          phone: normalizedPhone,
          email: emailVal,
          schoolName,
          educationLevel,
          graduationYear,
          educationHistory,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(privateRef, {
          name,
          phone: normalizedPhone,
          email: emailVal,
          schoolName,
          educationLevel,
          graduationYear,
          educationHistory,
          updatedAt: serverTimestamp(),
        });
      }

      // Release old phone claim and lookup index atomically if the user changed numbers
      if (previousPhone && previousPhone !== normalizedPhone && isValidStrictE164(previousPhone)) {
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

      if (!existingRegExists) {
        batch.set(regPhoneRef, {
          ownerUid: uid,
          schoolStageId,
          claimed: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!existingLookupExists) {
        batch.set(lookupRef, {
          uid,
          schoolStageId,
          name,
          schoolName,
          avatarKey,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(lookupRef, {
          name,
          schoolName,
          avatarKey,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  return { phoneConflict };
}

/**
 * Validates uniqueness in Cloud Firestore and atomically transfers the member's
 * registered phone number claim and phone lookup index when editing phone in Profile Settings.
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
  if (!isFirebaseConfigured || !firebaseUser?.emailVerified) {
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

  const syncRes = await syncMemberProfileToCloud({ ...profile, phone: normalizedPhone }, firebaseUser);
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
  if (!isFirebaseConfigured || !user?.emailVerified) return;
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
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCloudDirectoryProfiles(
  maxCount = 60
): Promise<CloudPublicProfile[]> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return [];
  const path = 'public_profiles';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'directory'),
      limit(Math.min(maxCount, 100))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        firebaseUid: d.id,
        schoolStageId: String(data.schoolStageId || d.id),
        name: String(data.name || 'SchoolStage Member'),
        nameLower: String(data.nameLower || ''),
        username: String(data.username || d.id.slice(0, 8)),
        accountKind: data.accountKind === 'org' ? 'org' : 'public',
        role: (data.role as DiscoveryUser['role']) || 'Public / Parent / Elder',
        schoolName: data.schoolName ? String(data.schoolName) : undefined,
        educationLevel: normalizeEduLevel(data.educationLevel) || undefined,
        graduationYear: data.graduationYear ? String(data.graduationYear) : undefined,
        educationHistory: sanitizeEducationHistory(data.educationHistory as EducationEntry[]),
        schoolLower: String(data.schoolLower || ''),
        avatarKey: String(data.avatarKey || 'avatar-parent'),
        isOnline: Boolean(data.isOnline),
        lastSeen: String(data.lastSeen || 'Online'),
        hideOnlineStatus: Boolean(data.hideOnlineStatus),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCloudPublicProfileByUid(
  targetUid: string
): Promise<CloudPublicProfile | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !targetUid) return null;
  const safeUid = sanitizeSafeId(targetUid);
  try {
    const snap = await getDoc(doc(db, 'public_profiles', safeUid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      firebaseUid: snap.id,
      schoolStageId: String(data.schoolStageId || snap.id),
      name: String(data.name || 'SchoolStage Member'),
      nameLower: String(data.nameLower || ''),
      username: String(data.username || snap.id.slice(0, 8)),
      accountKind: data.accountKind === 'org' ? 'org' : 'public',
      role: (data.role as DiscoveryUser['role']) || 'Public / Parent / Elder',
      schoolName: data.schoolName ? String(data.schoolName) : undefined,
      educationLevel: normalizeEduLevel(data.educationLevel) || undefined,
      graduationYear: data.graduationYear ? String(data.graduationYear) : undefined,
      educationHistory: sanitizeEducationHistory(data.educationHistory as EducationEntry[]),
      schoolLower: String(data.schoolLower || ''),
      avatarKey: String(data.avatarKey || 'avatar-parent'),
      isOnline: Boolean(data.isOnline),
      lastSeen: String(data.lastSeen || 'Last seen recently'),
      hideOnlineStatus: Boolean(data.hideOnlineStatus),
    };
  } catch {
    return null;
  }
}

export async function searchCloudMembers(
  mode: 'name' | 'phone',
  rawQuery: string
): Promise<CloudPublicProfile[]> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return [];
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  if (mode === 'phone') {
    const e164 = normalizePhonePlus27(trimmed);
    if (!e164 || !isValidStrictE164(e164)) return [];
    const phoneHash = await hashPhoneE164(e164);
    const lookupPath = `phone_lookup/${phoneHash}`;
    try {
      const lookupSnap = await getDoc(doc(db, 'phone_lookup', phoneHash));
      if (!lookupSnap.exists()) return [];
      const data = lookupSnap.data();
      const targetUid = String(data.uid || '');
      if (!targetUid || targetUid === user.uid) return [];
      const profileSnap = await getDoc(doc(db, 'public_profiles', targetUid));
      if (profileSnap.exists()) {
        const p = profileSnap.data();
        return [
          {
            id: profileSnap.id,
            firebaseUid: profileSnap.id,
            schoolStageId: String(p.schoolStageId || profileSnap.id),
            name: String(p.name || data.name || 'SchoolStage Member'),
            nameLower: String(p.nameLower || ''),
            username: String(p.username || profileSnap.id.slice(0, 8)),
            phone: e164,
            accountKind: p.accountKind === 'org' ? 'org' : 'public',
            role: (p.role as DiscoveryUser['role']) || 'Public / Parent / Elder',
            schoolName: p.schoolName ? String(p.schoolName) : undefined,
            schoolLower: String(p.schoolLower || ''),
            avatarKey: String(p.avatarKey || 'avatar-parent'),
            isOnline: Boolean(p.isOnline),
            lastSeen: String(p.lastSeen || 'Online'),
            hideOnlineStatus: Boolean(p.hideOnlineStatus),
          },
        ];
      }
      return [
        {
          id: targetUid,
          firebaseUid: targetUid,
          schoolStageId: String(data.schoolStageId || targetUid),
          name: String(data.name || 'SchoolStage Member'),
          nameLower: String(data.name || '').toLowerCase(),
          username: targetUid.slice(0, 8),
          phone: e164,
          accountKind: 'public',
          role: 'Public / Parent / Elder',
          schoolName: data.schoolName ? String(data.schoolName) : undefined,
          schoolLower: String(data.schoolName || '').toLowerCase(),
          avatarKey: String(data.avatarKey || 'avatar-parent'),
          isOnline: true,
          lastSeen: 'Online',
          hideOnlineStatus: false,
        },
      ];
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, lookupPath);
    }
  }

  const qLower = trimmed.toLowerCase();
  const directory = await fetchCloudDirectoryProfiles(80);
  return directory.filter(
    (entry) =>
      entry.firebaseUid !== user.uid &&
      (entry.nameLower.includes(qLower) ||
        entry.username.toLowerCase().includes(qLower) ||
        entry.schoolLower.includes(qLower))
  );
}

export async function matchCloudContactsByPhone(
  contacts: Array<{ name: string; tel: string[] }>
): Promise<MatchedSchoolStageContact[]> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return [];
  const matches: MatchedSchoolStageContact[] = [];
  const seenUids = new Set<string>([user.uid]);

  for (const contact of contacts.slice(0, 50)) {
    for (const rawTel of contact.tel.slice(0, 3)) {
      const e164 = normalizePhonePlus27(rawTel);
      if (!e164 || !isValidStrictE164(e164)) continue;
      const phoneHash = await hashPhoneE164(e164);
      const path = `phone_lookup/${phoneHash}`;
      try {
        const snap = await getDoc(doc(db, 'phone_lookup', phoneHash));
        if (!snap.exists()) continue;
        const data = snap.data();
        const targetUid = String(data.uid || '');
        if (!targetUid || seenUids.has(targetUid)) continue;
        seenUids.add(targetUid);
        matches.push({
          contactName: contact.name || e164,
          matchedBy: 'phone',
          user: {
            id: targetUid,
            name: String(data.name || contact.name || 'SchoolStage Member'),
            username: targetUid.slice(0, 8),
            phone: e164,
            accountKind: 'public',
            role: 'Public / Parent / Elder',
            schoolName: data.schoolName ? String(data.schoolName) : undefined,
            avatarKey: String(data.avatarKey || 'avatar-parent'),
            isOnline: true,
            lastSeen: 'Online',
          },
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
  if (!isFirebaseConfigured || !user?.emailVerified) {
    return () => {};
  }
  const path = 'public_profiles';
  const q = query(collection(db, path), where('visibility', '==', 'directory'), limit(80));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CloudPublicProfile[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          firebaseUid: d.id,
          schoolStageId: String(data.schoolStageId || d.id),
          name: String(data.name || 'SchoolStage Member'),
          nameLower: String(data.nameLower || ''),
          username: String(data.username || d.id.slice(0, 8)),
          accountKind: data.accountKind === 'org' ? 'org' : 'public',
          role: (data.role as DiscoveryUser['role']) || 'Public / Parent / Elder',
          schoolName: data.schoolName ? String(data.schoolName) : undefined,
          educationLevel: normalizeEduLevel(data.educationLevel) || undefined,
          graduationYear: data.graduationYear ? String(data.graduationYear) : undefined,
          educationHistory: sanitizeEducationHistory(data.educationHistory as EducationEntry[]),
          schoolLower: String(data.schoolLower || ''),
          avatarKey: String(data.avatarKey || 'avatar-parent'),
          isOnline: Boolean(data.isOnline),
          lastSeen: String(data.lastSeen || 'Online'),
          hideOnlineStatus: Boolean(data.hideOnlineStatus),
        };
      });
      onProfiles(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function ensureCloudPrivateThread(peerUid: string): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return null;
  const myUid = sanitizeSafeId(user.uid);
  const otherUid = sanitizeSafeId(peerUid);
  if (!otherUid || myUid === otherUid) return null;

  const [uidA, uidB] = [myUid, otherUid].sort();
  const threadId = `${uidA}__${uidB}`.slice(0, 128);
  const path = `privateThreads/${threadId}`;
  const threadRef = doc(db, 'privateThreads', threadId);

  try {
    const existing = await getDoc(threadRef);
    if (!existing.exists()) {
      await setDoc(threadRef, {
        uidA,
        uidB,
        participantUids: [uidA, uidB],
        lastMessageText: '',
        lastMessageAt: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return threadId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendCloudPrivateMessage(
  threadId: string,
  msg: Omit<ChatMessage, 'id' | 'timestamp'>,
  senderProfile: UserProfile
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return;
  const myUid = sanitizeSafeId(user.uid);
  const safeThreadId = sanitizeSafeId(threadId);
  const messagesPath = `privateThreads/${safeThreadId}/messages`;
  const nowMs = Date.now();

  const payload: Record<string, unknown> = {
    senderUid: myUid,
    senderName: clampStr(senderProfile.name || user.displayName || 'Member', 80),
    senderAvatarKey: sanitizeAvatarKey(senderProfile.avatarKey),
    kind: msg.kind,
    status: 'sent',
    timestampLabel: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    readByPeer: false,
    deletedForEveryone: false,
    deletedForUids: [],
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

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
    await addDoc(collection(db, 'privateThreads', safeThreadId, 'messages'), payload);
    const preview =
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
        : clampStr(msg.text || '', 500);
    await updateDoc(doc(db, 'privateThreads', safeThreadId), {
      lastMessageText: clampStr(preview, 500),
      lastMessageAt: clampStr(String(payload.timestampLabel), 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, messagesPath);
  }
}

export async function updateCloudTypingStatus(
  threadId: string,
  status: TypingActivityStatus
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !threadId) return;
  const myUid = sanitizeSafeId(user.uid);
  const safeThreadId = sanitizeSafeId(threadId);
  try {
    await updateDoc(doc(db, 'privateThreads', safeThreadId), {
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
  if (!isFirebaseConfigured || !user?.emailVerified || !threadId || !messageId) return;
  const myUid = sanitizeSafeId(user.uid);
  const safeThreadId = sanitizeSafeId(threadId);
  const safeMessageId = sanitizeSafeId(messageId);
  const path = `privateThreads/${safeThreadId}/messages/${safeMessageId}`;
  try {
    await updateDoc(doc(db, 'privateThreads', safeThreadId, 'messages', safeMessageId), {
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
  if (!isFirebaseConfigured || !user?.emailVerified || !threadId || !messageId) return;
  const safeThreadId = sanitizeSafeId(threadId);
  const safeMessageId = sanitizeSafeId(messageId);
  const path = `privateThreads/${safeThreadId}/messages/${safeMessageId}`;
  try {
    await updateDoc(doc(db, 'privateThreads', safeThreadId, 'messages', safeMessageId), {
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
  if (!isFirebaseConfigured || !user?.emailVerified || !threadId) return;
  const myUid = sanitizeSafeId(user.uid);
  const safeThreadId = sanitizeSafeId(threadId);
  const path = `privateThreads/${safeThreadId}`;
  try {
    await updateDoc(doc(db, 'privateThreads', safeThreadId), {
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
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
  const myUid = user.uid;
  const path = 'privateThreads';
  const q = query(
    collection(db, path),
    where('participantUids', 'array-contains', myUid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const threads: PrivateChatThread[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const uidA = String(data.uidA || '');
          const uidB = String(data.uidB || '');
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
          return {
            id: d.id,
            participantIds: [uidA, uidB] as [string, string],
            messages: [],
            unreadCount: 0,
            lastMessageText: typeof data.lastMessageText === 'string' ? data.lastMessageText : '',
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
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function mapCloudMessageDoc(
  d: { id: string; data: () => Record<string, unknown> },
  viewerUid: string
): ChatMessage {
  const data = d.data();
  const senderUid = String(data.senderUid || '');
  const resolvedStatus: MessageDeliveryStatus = data.readByPeer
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
    readBy: data.readByPeer ? [senderUid, viewerUid] : [senderUid],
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
  if (!isFirebaseConfigured || !user?.emailVerified || !threadId) return () => {};
  const safeThreadId = sanitizeSafeId(threadId);
  const path = `privateThreads/${safeThreadId}/messages`;
  // Permanent chat history: query newest 500 messages in desc order and reverse for chronological display
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const msgs: ChatMessage[] = snapshot.docs
        .map((d) => mapCloudMessageDoc(d, user.uid))
        .reverse();
      onMessages(msgs);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function markCloudMessagesDelivered(
  threadId: string,
  messages: ChatMessage[]
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !threadId) return;
  const safeThreadId = sanitizeSafeId(threadId);
  const candidates = messages.filter(
    (m) => m.senderId !== user.uid && (!m.status || m.status === 'sent') && !m.readBy?.includes(user.uid)
  );
  for (const m of candidates.slice(-15)) {
    try {
      await updateDoc(doc(db, 'privateThreads', safeThreadId, 'messages', sanitizeSafeId(m.id)), {
        status: 'delivered',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore if already updated or permission mismatch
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
  if (!isFirebaseConfigured || !user?.emailVerified || !threadId) return null;
  const safeThreadId = sanitizeSafeId(threadId);
  const path = `privateThreads/${safeThreadId}/messages`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(25));
    const snap = await getDocs(q);
    let unreadCount = 0;
    const latestMessages: ChatMessage[] = [];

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
          try {
            await updateDoc(doc(db, 'privateThreads', safeThreadId, 'messages', d.id), {
              status: 'delivered',
              updatedAt: serverTimestamp(),
            });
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

export async function markCloudMessagesRead(
  threadId: string,
  messages: ChatMessage[]
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !threadId) return;
  // Strictly refuse to send blue-tick Read receipts unless the screen/tab is actively visible
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return;
  }
  const safeThreadId = sanitizeSafeId(threadId);
  const candidates = messages.filter(
    (m) => m.senderId !== user.uid && m.status !== 'read' && !m.readBy?.includes(user.uid)
  );
  for (const m of candidates.slice(-25)) {
    try {
      await updateDoc(doc(db, 'privateThreads', safeThreadId, 'messages', sanitizeSafeId(m.id)), {
        status: 'read',
        readByPeer: true,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore if already marked read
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
          ownerName: String(data.ownerName || 'SchoolStage Member'),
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
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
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
  if (!isFirebaseConfigured || !user?.emailVerified) return;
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
  if (!isFirebaseConfigured || !user?.emailVerified || !signalId) return;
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
  if (!isFirebaseConfigured || !user?.emailVerified) return false;
  const callerUid = sanitizeSafeId(user.uid);
  const calleeUid = sanitizeSafeId(params.calleeUid);
  if (!calleeUid || calleeUid === callerUid) return false;
  if (!params.offer?.sdp) return false;

  const safeCallId = sanitizeSafeId(params.callId, `call_${Date.now()}`);
  const safeThreadId = sanitizeSafeId(params.threadId || makeCloudThreadId(callerUid, calleeUid));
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
  if (!isFirebaseConfigured || !user?.emailVerified || !callId || !answer?.sdp) return false;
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
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !callId) return;
  const safeCallId = sanitizeSafeId(callId);
  try {
    await updateDoc(doc(db, 'calls', safeCallId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore if call already reached a terminal state
  }
}

export async function addCloudCallIceCandidate(
  callId: string,
  role: 'caller' | 'callee',
  candidate: RTCIceCandidateInit
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !callId || !candidate?.candidate) return;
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
  onIncomingCall: (session: CloudCallSession) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
  const path = 'calls';
  const q = query(collection(db, path), where('calleeUid', '==', user.uid), limit(25));
  const seenCallIds = new Set<string>();
  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      snapshot.docs.forEach((d) => {
        const data = d.data();
        if (data.status !== 'ringing') return;
        if (seenCallIds.has(d.id)) return;
        const session = mapCloudCallSession(d.id, data);
        if (!session) return;
        // Ignore stale ringing docs older than 2 minutes
        if (now - session.createdAtMs > 120_000) return;
        seenCallIds.add(d.id);
        onIncomingCall(session);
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
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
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
  if (!isFirebaseConfigured || !user?.emailVerified) return [];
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

export function subscribeCloudCallSession(
  callId: string,
  onUpdate: (session: CloudCallSession) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified || !callId) return () => {};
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
  if (!isFirebaseConfigured || !user?.emailVerified || !callId) return () => {};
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

function pageTypeToOrgType(pageType: OfficialPageCategory): OrganizationType {
  if (pageType === 'university_department') return 'University / College';
  if (pageType === 'company') return 'Company';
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
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
  const path = 'officialPages';
  const q = query(collection(db, path), where('visibility', '==', 'public'), limit(60));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: OfficialPage[] = snapshot.docs.map((d) => {
        const data = d.data();
        const pageType: OfficialPageCategory =
          data.pageType === 'university_department' || data.pageType === 'company'
            ? data.pageType
            : 'school';
        return {
          id: d.id,
          organizationCode: d.id.toUpperCase().slice(0, 14),
          name: String(data.name || 'Official Page'),
          type: pageTypeToOrgType(pageType),
          pageType,
          institutionName: data.institutionName ? String(data.institutionName) : undefined,
          departmentName: data.departmentName ? String(data.departmentName) : undefined,
          location: String(data.location || 'South Africa'),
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
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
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
  if (!isFirebaseConfigured || !user?.emailVerified) return () => {};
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
          data.pageType === 'university_department' || data.pageType === 'company'
            ? data.pageType
            : 'school';
        const formatted = formatCloudPostTime(data.createdAt as Timestamp | null);
        return {
          id: d.id,
          pageId: String(data.pageId || ''),
          organizationCode: String(data.pageId || '').toUpperCase().slice(0, 14),
          organizationName: String(data.pageName || 'Official Page'),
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
        .map(mapDoc)
        .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
      onPosts(posts);

      if (initialized && onNewPostAdded) {
        snapshot.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const data = change.doc.data();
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
  pageType: OfficialPageCategory;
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
  try {
    const docRef = await addDoc(collection(db, path), {
      name: clampStr(input.name, 120) || 'SchoolStage Page',
      pageType: input.pageType,
      institutionName: clampStr(input.institutionName || input.name, 120),
      departmentName: clampStr(input.departmentName || '', 120),
      location: clampStr(input.location || 'South Africa', 120),
      tagline: clampStr(input.tagline || 'Official Updates & Opportunities', 200),
      description: clampStr(input.description || 'Real-time updates on SchoolStage.', 600),
      verified: true,
      followersCount: 0,
      visibility: 'public',
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCloudFollowOfficialPage(
  page: OfficialPage,
  currentlyFollowing: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return;
  const uid = sanitizeSafeId(user.uid);
  const safePageId = sanitizeSafeId(page.id);
  const edgeRef = doc(db, 'users', uid, 'followedPages', safePageId);
  const pageRef = doc(db, 'officialPages', safePageId);

  try {
    const pageSnap = await getDoc(pageRef);
    if (!pageSnap.exists()) return;
    const currentCount = Number(pageSnap.data().followersCount) || 0;
    const batch = writeBatch(db);
    if (currentlyFollowing) {
      batch.delete(edgeRef);
      batch.update(pageRef, {
        followersCount: Math.max(0, currentCount - 1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(edgeRef, {
        ownerUid: uid,
        pageId: safePageId,
        pageName: clampStr(page.name, 120) || 'Official Page',
        pageType: page.pageType || 'school',
        createdAt: serverTimestamp(),
      });
      batch.update(pageRef, {
        followersCount: currentCount + 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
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
  authorName: string;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user?.emailVerified) return null;
  const uid = sanitizeSafeId(user.uid);
  const safePageId = sanitizeSafeId(input.page.id);
  const path = 'officialPagePosts';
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
  postId: string,
  nextLikesCount: number
): Promise<void> {
  const user = auth.currentUser;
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
            creatorName: String(data.creatorName || 'SchoolStage Member'),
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
  const safeCreatorName = clampStr(input.creatorName || user.displayName || 'SchoolStage Member', 80) || 'SchoolStage Member';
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
