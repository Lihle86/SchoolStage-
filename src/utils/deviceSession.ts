import type {
  EducationEntry,
  EducationLevel,
  MissedCallRecord,
  OrganizationType,
  UserProfile,
} from '../types';

export interface RememberedDeviceSession {
  userId: string;
  userName: string;
  firstName?: string;
  surname?: string;
  username?: string;
  phone?: string;
  accountKind: 'public' | 'org';
  role?: string;
  schoolName?: string;
  educationLevel?: EducationLevel;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
  organizationName?: string;
  organizationCode?: string;
  organizationType?: OrganizationType;
  avatarKey?: string;
  hasFingerprint: boolean;
  pinEnabled: boolean;
  appLockEnabled: boolean;
  hasAppLockPassword?: boolean;
  appLockLocalSalt?: string;
  appLockLocalHash?: string;
  registeredFingerprintId?: string;
  fingerprintRawId?: string;
}

export interface CachedDeviceContact {
  name: string;
  tel: string[];
  email?: string[];
}

export const DEVICE_STORAGE_KEYS = {
  sessionUser: 'schoolstage_session_user',
  authToken: 'schoolstage_auth_token',
  profileSnapshot: 'schoolstage_profile_snapshot',
  cachedContacts: 'schoolstage_cached_contacts',
  missedCalls: 'schoolstage_missed_calls',
  localAccounts: 'schoolstage_local_accounts',
  recentSearchesPrefix: 'schoolstage_recent_searches_',
  dismissedSuggestionsPrefix: 'schoolstage_dismissed_suggestions_',
  // Legacy keys cleaned up on logout
  legacyUserId: 'schoolstage_device_user_id',
  legacyUserName: 'schoolstage_user_name',
  legacyHasFingerprint: 'schoolstage_has_fingerprint',
  legacyPinEnabled: 'schoolstage_pin_enabled',
  legacyAccountKind: 'schoolstage_account_kind',
  legacyFingerprintRawId: 'schoolstage_fingerprint_raw_id',
} as const;

function splitNameParts(fullName: string): { firstName: string; surname: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || fullName.trim() || 'Member',
    surname: parts.slice(1).join(' '),
  };
}

export function getRememberedFirstName(session: Pick<RememberedDeviceSession, 'firstName' | 'userName'>): string {
  const explicit = typeof session.firstName === 'string' ? session.firstName.trim() : '';
  if (explicit) return explicit;
  return splitNameParts(session.userName).firstName;
}

export function buildProfileFromRememberedDevice(device: RememberedDeviceSession): UserProfile {
  const parts = splitNameParts(device.userName);
  const firstName = device.firstName?.trim() || parts.firstName;
  const surname = device.surname?.trim() ?? parts.surname;
  const isOrg = device.accountKind === 'org';
  return {
    id: device.userId,
    name: device.userName,
    username: device.username,
    firstName,
    surname,
    accountKind: isOrg ? 'org' : 'public',
    role: (device.role as UserProfile['role']) || (isOrg ? 'School Admin' : 'Public / Parent / Elder'),
    phone: device.phone || '',
    schoolName: device.schoolName,
    educationLevel: device.educationLevel,
    graduationYear: device.graduationYear,
    educationHistory: device.educationHistory,
    organizationCode: device.organizationCode,
    organizationName: device.organizationName,
    organizationType: device.organizationType,
    avatarKey: device.avatarKey || (isOrg ? 'avatar-principal' : 'avatar-parent'),
    isUnder18: false,
    isVerifiedAdult: true,
    biometricEnabled: Boolean(device.hasFingerprint),
    hasHardwareCredential: Boolean(device.hasFingerprint && (device.registeredFingerprintId || device.fingerprintRawId)),
    fingerprintRawId: device.registeredFingerprintId || device.fingerprintRawId,
    isOnline: true,
    lastSeen: 'Online now',
    hideOnlineStatus: false,
    followedSchoolIds: [],
    followedPartnerIds: [],
    acceptedContactIds: [],
    blockedUserIds: [],
    inviteCode: `SS-${firstName.toUpperCase().slice(0, 5)}`,
    bio: isOrg
      ? `Verified ${device.organizationType || 'School'} Member · ${device.organizationName || ''}`
      : 'SchoolStage Member · Chats, Calls & 24h Status.',
  };
}

export function readRememberedDevice(): RememberedDeviceSession | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const rawJson = window.localStorage.getItem(DEVICE_STORAGE_KEYS.sessionUser);
    if (rawJson) {
      const parsed = JSON.parse(rawJson) as Partial<RememberedDeviceSession>;
      const userId = typeof parsed.userId === 'string' ? parsed.userId.trim() : '';
      const userName = typeof parsed.userName === 'string' ? parsed.userName.trim() : '';
      if (userId && userName) {
        const nameParts = splitNameParts(userName);
        return {
          userId,
          userName,
          firstName:
            typeof parsed.firstName === 'string' && parsed.firstName.trim()
              ? parsed.firstName.trim()
              : nameParts.firstName,
          surname:
            typeof parsed.surname === 'string' ? parsed.surname.trim() : nameParts.surname,
          username: typeof parsed.username === 'string' ? parsed.username : undefined,
          phone: typeof parsed.phone === 'string' ? parsed.phone : undefined,
          accountKind: parsed.accountKind === 'org' ? 'org' : 'public',
          role: typeof parsed.role === 'string' ? parsed.role : undefined,
          schoolName: typeof parsed.schoolName === 'string' ? parsed.schoolName : undefined,
          educationLevel: parsed.educationLevel,
          graduationYear:
            typeof parsed.graduationYear === 'string' ? parsed.graduationYear : undefined,
          educationHistory: Array.isArray(parsed.educationHistory)
            ? parsed.educationHistory
            : undefined,
          organizationName:
            typeof parsed.organizationName === 'string' ? parsed.organizationName : undefined,
          organizationCode:
            typeof parsed.organizationCode === 'string' ? parsed.organizationCode : undefined,
          organizationType:
            parsed.organizationType === 'School' ||
            parsed.organizationType === 'University / College' ||
            parsed.organizationType === 'Company'
              ? parsed.organizationType
              : undefined,
          avatarKey: typeof parsed.avatarKey === 'string' ? parsed.avatarKey : undefined,
          hasFingerprint: Boolean(parsed.hasFingerprint),
          pinEnabled: parsed.pinEnabled !== false,
          appLockEnabled: Boolean(parsed.appLockEnabled),
          hasAppLockPassword: Boolean(parsed.hasAppLockPassword || parsed.appLockLocalHash),
          appLockLocalSalt:
            typeof parsed.appLockLocalSalt === 'string' && parsed.appLockLocalSalt.trim()
              ? parsed.appLockLocalSalt.trim()
              : undefined,
          appLockLocalHash:
            typeof parsed.appLockLocalHash === 'string' && parsed.appLockLocalHash.trim()
              ? parsed.appLockLocalHash.trim()
              : undefined,
          registeredFingerprintId:
            typeof parsed.registeredFingerprintId === 'string' &&
            parsed.registeredFingerprintId.trim()
              ? parsed.registeredFingerprintId.trim()
              : typeof parsed.fingerprintRawId === 'string' && parsed.fingerprintRawId.trim()
              ? parsed.fingerprintRawId.trim()
              : undefined,
          fingerprintRawId:
            typeof parsed.registeredFingerprintId === 'string' &&
            parsed.registeredFingerprintId.trim()
              ? parsed.registeredFingerprintId.trim()
              : typeof parsed.fingerprintRawId === 'string' && parsed.fingerprintRawId.trim()
              ? parsed.fingerprintRawId.trim()
              : undefined,
        };
      }
    }

    // Migrate non-secret legacy device keys cleanly if present (appLockEnabled stays false by default)
    const legacyId = (window.localStorage.getItem(DEVICE_STORAGE_KEYS.legacyUserId) || '').trim();
    const legacyName = (
      window.localStorage.getItem(DEVICE_STORAGE_KEYS.legacyUserName) || ''
    ).trim();
    if (!legacyId || !legacyName) return null;

    const legacyParts = splitNameParts(legacyName);
    const legacyRawId =
      (window.localStorage.getItem(DEVICE_STORAGE_KEYS.legacyFingerprintRawId) || '').trim() ||
      undefined;
    const migrated: RememberedDeviceSession = {
      userId: legacyId,
      userName: legacyName,
      firstName: legacyParts.firstName,
      surname: legacyParts.surname,
      accountKind:
        window.localStorage.getItem(DEVICE_STORAGE_KEYS.legacyAccountKind) === 'org'
          ? 'org'
          : 'public',
      hasFingerprint:
        window.localStorage.getItem(DEVICE_STORAGE_KEYS.legacyHasFingerprint) === 'true',
      pinEnabled: window.localStorage.getItem(DEVICE_STORAGE_KEYS.legacyPinEnabled) !== 'false',
      appLockEnabled: false,
      registeredFingerprintId: legacyRawId,
      fingerprintRawId: legacyRawId,
    };
    saveRememberedDevice(migrated);
    return migrated;
  } catch {
    return null;
  }
}

export function saveRememberedDevice(session: RememberedDeviceSession): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const parts = splitNameParts(session.userName);
    const sanitized: RememberedDeviceSession = {
      userId: session.userId,
      userName: session.userName,
      firstName: session.firstName?.trim() || parts.firstName,
      surname: session.surname?.trim() ?? parts.surname,
      username: session.username,
      phone: session.phone,
      accountKind: session.accountKind,
      role: session.role,
      schoolName: session.schoolName,
      educationLevel: session.educationLevel,
      graduationYear: session.graduationYear,
      educationHistory: Array.isArray(session.educationHistory)
        ? session.educationHistory.slice(0, 10)
        : undefined,
      organizationName: session.organizationName,
      organizationCode: session.organizationCode,
      organizationType: session.organizationType,
      avatarKey: session.avatarKey,
      hasFingerprint: Boolean(session.hasFingerprint),
      pinEnabled: session.pinEnabled !== false,
      appLockEnabled: Boolean(session.appLockEnabled),
      hasAppLockPassword: Boolean(session.hasAppLockPassword || session.appLockLocalHash),
      appLockLocalSalt: session.appLockLocalSalt,
      appLockLocalHash: session.appLockLocalHash,
      registeredFingerprintId: session.registeredFingerprintId || session.fingerprintRawId,
      fingerprintRawId: session.registeredFingerprintId || session.fingerprintRawId,
    };
    window.localStorage.setItem(DEVICE_STORAGE_KEYS.sessionUser, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function savePersistedAuthToken(token: string | null | undefined): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (token && token.trim()) {
      window.localStorage.setItem(DEVICE_STORAGE_KEYS.authToken, token.trim());
    } else {
      window.localStorage.removeItem(DEVICE_STORAGE_KEYS.authToken);
    }
  } catch {
    // ignore storage errors
  }
}

export function readPersistedAuthToken(): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const t = window.localStorage.getItem(DEVICE_STORAGE_KEYS.authToken);
    return t && t.trim() ? t.trim() : null;
  } catch {
    return null;
  }
}

export function saveProfileSnapshot(profile: UserProfile): void {
  if (typeof window === 'undefined' || !window.localStorage || !profile?.id) return;
  try {
    window.localStorage.setItem(DEVICE_STORAGE_KEYS.profileSnapshot, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function readProfileSnapshot(): UserProfile | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(DEVICE_STORAGE_KEYS.profileSnapshot);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    return parsed && parsed.id ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCachedDeviceContacts(contacts: CachedDeviceContact[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      DEVICE_STORAGE_KEYS.cachedContacts,
      JSON.stringify(contacts.slice(0, 200))
    );
  } catch {
    // ignore storage errors
  }
}

export function readCachedDeviceContacts(): CachedDeviceContact[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(DEVICE_STORAGE_KEYS.cachedContacts);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CachedDeviceContact[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function readMissedCalls(): MissedCallRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(DEVICE_STORAGE_KEYS.missedCalls);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MissedCallRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMissedCalls(calls: MissedCallRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      DEVICE_STORAGE_KEYS.missedCalls,
      JSON.stringify(calls.slice(0, 50))
    );
  } catch {
    // ignore storage errors
  }
}

export function readRecentFriendSearches(userId: string): string[] {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return [];
  try {
    const raw = window.localStorage.getItem(
      `${DEVICE_STORAGE_KEYS.recentSearchesPrefix}${userId}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((q): q is string => typeof q === 'string' && q.trim().length >= 2).slice(0, 20)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentFriendSearch(userId: string, query: string): string[] {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return [];
  const clean = query.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (clean.length < 2 || /^[+\d\s()-]+$/.test(clean)) {
    return readRecentFriendSearches(userId);
  }
  const existing = readRecentFriendSearches(userId);
  const lower = clean.toLowerCase();
  const next = [clean, ...existing.filter((item) => item.toLowerCase() !== lower)].slice(0, 20);
  try {
    window.localStorage.setItem(
      `${DEVICE_STORAGE_KEYS.recentSearchesPrefix}${userId}`,
      JSON.stringify(next)
    );
  } catch {
    // ignore storage errors
  }
  return next;
}

export function clearRecentFriendSearches(userId: string): void {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return;
  try {
    window.localStorage.removeItem(`${DEVICE_STORAGE_KEYS.recentSearchesPrefix}${userId}`);
  } catch {
    // ignore storage errors
  }
}

export function readDismissedSuggestions(userId: string): string[] {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return [];
  try {
    const raw = window.localStorage.getItem(
      `${DEVICE_STORAGE_KEYS.dismissedSuggestionsPrefix}${userId}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 200)
      : [];
  } catch {
    return [];
  }
}

export function addDismissedSuggestion(userId: string, targetUserId: string): string[] {
  if (typeof window === 'undefined' || !window.localStorage || !userId || !targetUserId) {
    return readDismissedSuggestions(userId);
  }
  const existing = readDismissedSuggestions(userId);
  if (existing.includes(targetUserId)) return existing;
  const next = [targetUserId, ...existing].slice(0, 200);
  try {
    window.localStorage.setItem(
      `${DEVICE_STORAGE_KEYS.dismissedSuggestionsPrefix}${userId}`,
      JSON.stringify(next)
    );
  } catch {
    // ignore storage errors
  }
  return next;
}

export function clearDismissedSuggestions(userId: string): void {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return;
  try {
    window.localStorage.removeItem(`${DEVICE_STORAGE_KEYS.dismissedSuggestionsPrefix}${userId}`);
  } catch {
    // ignore storage errors
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function hashAppLockPasswordLocal(
  password: string,
  existingSaltHex?: string
): Promise<{ salt: string; hash: string } | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  const trimmed = password.trim();
  if (!trimmed) return null;
  const saltBytes = existingSaltHex
    ? hexToBytes(existingSaltHex)
    : window.crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(trimmed),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return {
    salt: bytesToHex(saltBytes),
    hash: bytesToHex(new Uint8Array(derivedBits)),
  };
}

export async function verifyAppLockPasswordLocal(
  password: string,
  saltHex: string,
  expectedHashHex: string
): Promise<boolean> {
  if (!saltHex || !expectedHashHex) return false;
  const derived = await hashAppLockPasswordLocal(password, saltHex);
  if (!derived || derived.hash.length !== expectedHashHex.length) return false;
  let diff = 0;
  for (let i = 0; i < derived.hash.length; i += 1) {
    diff |= derived.hash.charCodeAt(i) ^ expectedHashHex.charCodeAt(i);
  }
  return diff === 0;
}

export function updateRememberedDeviceAppLock(
  appLockEnabled: boolean,
  credential?: {
    hasAppLockPassword?: boolean;
    appLockLocalSalt?: string;
    appLockLocalHash?: string;
  }
): RememberedDeviceSession | null {
  const existing = readRememberedDevice();
  if (!existing) return null;
  const updated: RememberedDeviceSession = {
    ...existing,
    appLockEnabled,
    hasAppLockPassword:
      credential?.hasAppLockPassword ??
      Boolean(credential?.appLockLocalHash || existing.hasAppLockPassword || existing.appLockLocalHash),
    appLockLocalSalt: credential?.appLockLocalSalt ?? existing.appLockLocalSalt,
    appLockLocalHash: credential?.appLockLocalHash ?? existing.appLockLocalHash,
  };
  saveRememberedDevice(updated);
  return updated;
}

export function updateRememberedDeviceFingerprint(rawIdBase64?: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const existing = readRememberedDevice();
    if (!existing) return;
    const singleId =
      rawIdBase64 && rawIdBase64.trim()
        ? rawIdBase64.trim()
        : existing.registeredFingerprintId || existing.fingerprintRawId;
    const updated: RememberedDeviceSession = {
      ...existing,
      hasFingerprint: Boolean(singleId),
      registeredFingerprintId: singleId,
      fingerprintRawId: singleId,
    };
    saveRememberedDevice(updated);
  } catch {
    // Ignore storage errors
  }
}

export function clearRememberedDeviceFingerprint(): RememberedDeviceSession | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const existing = readRememberedDevice();
    if (!existing) return null;
    const updated: RememberedDeviceSession = {
      ...existing,
      hasFingerprint: false,
      registeredFingerprintId: undefined,
      fingerprintRawId: undefined,
    };
    saveRememberedDevice(updated);
    return updated;
  } catch {
    return null;
  }
}

export function clearRememberedDevice(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.sessionUser);
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.authToken);
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.profileSnapshot);
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.missedCalls);
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.legacyUserId);
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.legacyUserName);
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.legacyHasFingerprint);
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.legacyPinEnabled);
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.legacyAccountKind);
    window.localStorage.removeItem(DEVICE_STORAGE_KEYS.legacyFingerprintRawId);
  } catch {
    // Ignore storage errors
  }
}

const LEGACY_PLACEHOLDER_NAMES = new Set([
  'schoolstage member',
  'schoolstage friend',
  'guest',
  'anonymous',
]);

const USER_SCOPED_STORAGE_KEYS = [
  'schoolstage_user',
  DEVICE_STORAGE_KEYS.cachedContacts,
  'schoolstage_seen_cloud_page_posts_v1',
  'schoolstage_cleared_missed_calls_v1',
  'schoolstage_last_offline_at_v1',
  'schoolstage_fcm_token_v1',
  'schoolstage_pending_push_token_v1',
];

const USER_SCOPED_STORAGE_PREFIXES = [
  'schoolstage_cached_chats_v1_',
  'schoolstage_cached_groups_v1_',
  'schoolstage_offline_outbox_v1_',
  'schoolstage_saved_friends_',
  'schoolstage_removed_friends_',
  'schoolstage_pending_profile_',
  DEVICE_STORAGE_KEYS.recentSearchesPrefix,
  DEVICE_STORAGE_KEYS.dismissedSuggestionsPrefix,
];

export function isLegacyPlaceholderName(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  const normalized = name.trim().toLowerCase();
  return LEGACY_PLACEHOLDER_NAMES.has(normalized);
}

export function isLegacyPlaceholderOrAnonymousProfile(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (obj.isAnonymous === true) return true;
  if (typeof obj.userId === 'string' && obj.userId.trim().toLowerCase().startsWith('anon-')) {
    return true;
  }
  if (typeof obj.id === 'string' && obj.id.trim().toLowerCase().startsWith('anon-')) {
    return true;
  }
  const candidates = [obj.name, obj.fullName, obj.displayName, obj.userName];
  return candidates.some((val) => isLegacyPlaceholderName(val));
}

/**
 * Clears all user-specific session, profile, chat cache, friend cache, and push token
 * keys from localStorage while leaving device-level UI preferences (language/sound/auto-save) intact.
 */
export function clearAllUserLocalStorage(explicitUserId?: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    clearRememberedDevice();
    for (const key of USER_SCOPED_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (USER_SCOPED_STORAGE_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        keysToRemove.push(k);
      } else if (explicitUserId && k.includes(explicitUserId) && k.startsWith('schoolstage_')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Inspects cached localStorage profile/session keys on startup and wipes all user-specific
 * localStorage data if any legacy "SchoolStage Member" / "SchoolStage Friend" or anonymous
 * profile is detected.
 */
export function detectAndWipeLegacyOrAnonymousCache(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  let foundLegacy = false;
  try {
    const legacyName = window.localStorage.getItem(DEVICE_STORAGE_KEYS.legacyUserName);
    if (isLegacyPlaceholderName(legacyName)) {
      foundLegacy = true;
    }

    const keysToInspect = [
      DEVICE_STORAGE_KEYS.sessionUser,
      DEVICE_STORAGE_KEYS.profileSnapshot,
      'schoolstage_user',
    ];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('schoolstage_pending_profile_')) {
        keysToInspect.push(k);
      }
    }

    for (const key of keysToInspect) {
      if (foundLegacy) break;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (isLegacyPlaceholderOrAnonymousProfile(parsed)) {
          foundLegacy = true;
        }
      } catch {
        // Ignore malformed JSON entries
      }
    }

    const localAccountsRaw = window.localStorage.getItem(DEVICE_STORAGE_KEYS.localAccounts);
    if (localAccountsRaw) {
      try {
        const parsed = JSON.parse(localAccountsRaw) as unknown;
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter((item) => !isLegacyPlaceholderOrAnonymousProfile(item));
          if (cleaned.length !== parsed.length) {
            foundLegacy = true;
            if (cleaned.length > 0) {
              window.localStorage.setItem(
                DEVICE_STORAGE_KEYS.localAccounts,
                JSON.stringify(cleaned)
              );
            } else {
              window.localStorage.removeItem(DEVICE_STORAGE_KEYS.localAccounts);
            }
          }
        }
      } catch {
        // Ignore malformed local accounts JSON
      }
    }

    if (foundLegacy) {
      clearAllUserLocalStorage();
    }
  } catch {
    // Ignore storage errors
  }
  return foundLegacy;
}

export interface LocalMemberAccountRecord {
  id: string;
  firstName: string;
  surname: string;
  name: string;
  displayName?: string;
  username?: string;
  phone: string;
  phoneNumber?: string;
  email?: string;
  authEmail?: string;
  recoveryEmail?: string;
  schoolName?: string;
  educationLevel?: EducationLevel;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
  role?: string;
  passwordSalt?: string;
  passwordHash?: string;
  updatedAt: string;
}

function readAllLocalMemberAccounts(): LocalMemberAccountRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(DEVICE_STORAGE_KEYS.localAccounts);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as LocalMemberAccountRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveLocalMemberAccount(
  user: Omit<LocalMemberAccountRecord, 'passwordSalt' | 'passwordHash' | 'updatedAt'>,
  password?: string
): Promise<LocalMemberAccountRecord> {
  const existingList = readAllLocalMemberAccounts();
  const normalizedPhone = (user.phone || user.phoneNumber || '').trim();
  const emailLower = (user.email || user.recoveryEmail || '').trim().toLowerCase();
  const existing = existingList.find(
    (item) =>
      item.id === user.id ||
      (normalizedPhone && item.phone === normalizedPhone) ||
      (emailLower && (item.recoveryEmail || item.email || '').toLowerCase() === emailLower)
  );

  let passwordSalt = existing?.passwordSalt;
  let passwordHash = existing?.passwordHash;
  if (password && password.trim()) {
    const hashed = await hashAppLockPasswordLocal(password.trim());
    if (hashed) {
      passwordSalt = hashed.salt;
      passwordHash = hashed.hash;
    }
  }

  const record: LocalMemberAccountRecord = {
    id: user.id,
    firstName: user.firstName,
    surname: user.surname,
    name: user.name,
    displayName: (user.displayName || user.name || `${user.firstName} ${user.surname}`).trim(),
    username: user.username,
    phone: normalizedPhone,
    phoneNumber: user.phoneNumber || normalizedPhone,
    email: user.email,
    authEmail: user.authEmail,
    recoveryEmail: user.recoveryEmail,
    schoolName: user.schoolName,
    educationLevel: user.educationLevel,
    graduationYear: user.graduationYear,
    educationHistory: Array.isArray(user.educationHistory)
      ? user.educationHistory.slice(0, 10)
      : undefined,
    role: user.role || 'Public / Parent / Elder',
    passwordSalt,
    passwordHash,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const next = [
        record,
        ...existingList.filter(
          (item) =>
            item.id !== record.id &&
            (!normalizedPhone || item.phone !== normalizedPhone)
        ),
      ].slice(0, 20);
      window.localStorage.setItem(DEVICE_STORAGE_KEYS.localAccounts, JSON.stringify(next));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  return record;
}

export function findLocalMemberAccount(
  identifier: string,
  normalizedPhone?: string
): LocalMemberAccountRecord | null {
  const cleanId = (identifier || '').trim().toLowerCase();
  const cleanPhone = (normalizedPhone || '').trim();
  const all = readAllLocalMemberAccounts();
  return (
    all.find((item) => {
      if (cleanPhone && (item.phone === cleanPhone || item.phoneNumber === cleanPhone)) {
        return true;
      }
      if (!cleanId) return false;
      return (
        (item.phone || '').toLowerCase() === cleanId ||
        (item.phoneNumber || '').toLowerCase() === cleanId ||
        (item.email || '').toLowerCase() === cleanId ||
        (item.recoveryEmail || '').toLowerCase() === cleanId ||
        (item.authEmail || '').toLowerCase() === cleanId
      );
    }) || null
  );
}

export async function verifyLocalMemberPassword(
  account: LocalMemberAccountRecord,
  password: string
): Promise<boolean> {
  if (!account.passwordSalt || !account.passwordHash) return false;
  return verifyAppLockPasswordLocal(password.trim(), account.passwordSalt, account.passwordHash);
}
