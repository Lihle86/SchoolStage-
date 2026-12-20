import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  DiscoveryUser,
  EducationEntry,
  EducationLevel,
  InviteContactCandidate,
  MatchedSchoolStageContact,
  SuggestedFriendReason,
  UserRole,
} from '../src/types.ts';

const VALID_EDUCATION_LEVELS = new Set<EducationLevel>([
  'Primary',
  'Primary School',
  'High School',
  'Special Needs',
  'TVET',
  'College',
  'University',
  'University / Graduates',
]);

export function sanitizeEducationHistory(raw: unknown): EducationEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry) => {
      const levelRaw = typeof entry.level === 'string' ? entry.level.trim() : '';
      const level: EducationLevel = VALID_EDUCATION_LEVELS.has(levelRaw as EducationLevel)
        ? (levelRaw as EducationLevel)
        : 'High School';
      const schoolName = (
        typeof entry.schoolName === 'string'
          ? entry.schoolName
          : typeof entry.institutionName === 'string'
          ? entry.institutionName
          : ''
      )
        .trim()
        .slice(0, 120);
      const startYear =
        typeof entry.startYear === 'string'
          ? entry.startYear.replace(/\D/g, '').slice(0, 4)
          : '';
      const endYear =
        typeof entry.endYear === 'string'
          ? entry.endYear.replace(/\D/g, '').slice(0, 4)
          : typeof entry.graduationYear === 'string'
          ? entry.graduationYear.replace(/\D/g, '').slice(0, 4)
          : '';
      const year =
        (typeof entry.year === 'string'
          ? entry.year.replace(/\D/g, '').slice(0, 4)
          : '') || endYear || startYear;
      return {
        level,
        schoolName,
        institutionName: schoolName,
        institutionLower: schoolName.toLowerCase(),
        year,
        ...(startYear ? { startYear } : {}),
        ...(endYear || year ? { endYear: endYear || year } : {}),
      };
    })
    .filter((entry) => entry.schoolName.length > 0)
    .slice(0, 10);
}

export interface SharedDirectoryRecord {
  id: string;
  name: string;
  username: string;
  phone: string;
  canonicalPhone: string;
  email: string;
  normalizedEmail: string;
  role: UserRole;
  accountKind: 'public' | 'org';
  schoolName?: string;
  community?: string;
  province?: string;
  educationLevel?: EducationLevel;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
  avatarKey: string;
  isUnder18?: boolean;
  isVerifiedAdult?: boolean;
  isOnline: boolean;
  lastSeen: string;
  lastSeenIso: string;
  hideOnlineStatus: boolean;
  fingerprintRawId?: string;
  blockedUsers: string[];
  acceptedContactIds: string[];
  recentSearches?: string[];
  dismissedSuggestionIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface StoredConnectionRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: 'pending' | 'accepted';
  createdAt: string;
}

interface SharedUserDatabaseFile {
  version: number;
  users: SharedDirectoryRecord[];
  connections: StoredConnectionRequest[];
}

export interface IncomingContactInput {
  name?: string;
  tel?: string[];
  email?: string[];
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const DB_FILE_PATH = path.resolve(DATA_DIR, 'shared_users.json');

function assertConfinedDbPath(targetPath: string): void {
  const normalizedDataDir = DATA_DIR.endsWith(path.sep) ? DATA_DIR : DATA_DIR + path.sep;
  if (!targetPath.startsWith(normalizedDataDir)) {
    throw new Error('Invalid database file path outside confined data directory.');
  }
}

export const STRICT_SA_PHONE_REGEX = /^\+27[1-9]\d{8}$/;
export const LEADING_ZERO_PHONE_ERROR = 'Do not start with 0 — enter 9 digits after +27';
export const SA_PHONE_HELPER_ERROR = 'Enter 9 digits without the leading 0 (e.g. 841234567)';

export function normalizePhonePlus27(raw: string): string {
  if (typeof raw !== 'string') return '';
  let digits = raw.replace(/[\s\-().]+/g, '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  // Map South African local phonebook format (e.g. "062 236 5136" -> "+27622365136")
  if (digits.startsWith('0') && digits.length === 10) {
    digits = `27${digits.slice(1)}`;
  } else if (digits.startsWith('270') && digits.length === 12) {
    digits = `27${digits.slice(3)}`;
  }
  if (digits.startsWith('27')) {
    const candidate = `+${digits}`;
    return STRICT_SA_PHONE_REGEX.test(candidate) ? candidate : '';
  }
  if (digits.length < 8 || digits.length > 15) return '';
  return `+${digits}`;
}

export function validateStrictPhoneSubmission(params: {
  phone?: string;
  countryCode?: string;
  localDigits?: string;
}): { valid: boolean; e164: string; error?: string } {
  const countryCode = typeof params.countryCode === 'string' ? params.countryCode.trim() : '';
  const localDigitsRaw = typeof params.localDigits === 'string' ? params.localDigits : '';
  const phoneRaw = typeof params.phone === 'string' ? params.phone : '';

  if (countryCode || localDigitsRaw) {
    const code = (countryCode || '+27').startsWith('+')
      ? countryCode || '+27'
      : `+${countryCode.replace(/\D/g, '')}`;
    const cleanDigits = localDigitsRaw.replace(/[\s\-().]+/g, '').replace(/\D/g, '');
    if (code === '+27') {
      if (/^0[1-9]\d{8}$/.test(cleanDigits)) {
        return { valid: true, e164: `+27${cleanDigits.slice(1)}` };
      }
      if (/^270[1-9]\d{8}$/.test(cleanDigits)) {
        return { valid: true, e164: `+27${cleanDigits.slice(3)}` };
      }
      if (/^27[1-9]\d{8}$/.test(cleanDigits)) {
        return { valid: true, e164: `+27${cleanDigits.slice(2)}` };
      }
      if (cleanDigits.startsWith('0')) {
        return { valid: false, e164: '', error: LEADING_ZERO_PHONE_ERROR };
      }
      if (cleanDigits.length !== 9) {
        return { valid: false, e164: '', error: SA_PHONE_HELPER_ERROR };
      }
      const candidate = `+27${cleanDigits}`;
      if (!STRICT_SA_PHONE_REGEX.test(candidate)) {
        return { valid: false, e164: '', error: LEADING_ZERO_PHONE_ERROR };
      }
      return { valid: true, e164: candidate };
    }
    if (cleanDigits.startsWith('0')) {
      return { valid: false, e164: '', error: `Do not start with 0 — enter digits after ${code}` };
    }
    if (cleanDigits.length < 7 || cleanDigits.length > 13) {
      return { valid: false, e164: '', error: `Enter 7 to 13 digits after ${code} (no leading 0).` };
    }
    return { valid: true, e164: `${code}${cleanDigits}` };
  }

  const stripped = phoneRaw.replace(/[\s\-().]+/g, '').trim();
  if (!stripped) {
    return { valid: false, e164: '', error: SA_PHONE_HELPER_ERROR };
  }
  const normalizedFallback = normalizePhonePlus27(stripped);
  if (normalizedFallback) {
    return { valid: true, e164: normalizedFallback };
  }
  if (stripped.startsWith('0')) {
    return { valid: false, e164: '', error: LEADING_ZERO_PHONE_ERROR };
  }
  if (stripped.startsWith('+27') || stripped.startsWith('27')) {
    const plus = stripped.startsWith('+') ? stripped : `+${stripped}`;
    if (plus.startsWith('+270')) {
      return { valid: false, e164: '', error: LEADING_ZERO_PHONE_ERROR };
    }
    if (!STRICT_SA_PHONE_REGEX.test(plus)) {
      return { valid: false, e164: '', error: SA_PHONE_HELPER_ERROR };
    }
    return { valid: true, e164: plus };
  }
  if (/^\+[1-9]\d{7,14}$/.test(stripped)) {
    return { valid: true, e164: stripped };
  }
  if (/^[1-9]\d{8}$/.test(stripped)) {
    return { valid: true, e164: `+27${stripped}` };
  }
  return { valid: false, e164: '', error: SA_PHONE_HELPER_ERROR };
}

export function canonicalizePhone(raw: string): string {
  const plus27 = normalizePhonePlus27(raw);
  return plus27 ? plus27.replace(/\D/g, '') : '';
}

export function normalizeUsername(raw: string): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/^[._-]+|[._-]+$/g, '');
  return cleaned.slice(0, 32);
}

export function normalizeEmailSafe(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function formatLastSeenTimestamp(date: Date = new Date()): string {
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay) {
    return `Last seen today at ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString([], { day: '2-digit', month: 'short' });
  return `Last seen ${dateStr} at ${timeStr}`;
}

let cachedDb: SharedUserDatabaseFile | null = null;

function normalizeLoadedRecord(raw: Partial<SharedDirectoryRecord>): SharedDirectoryRecord | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  const nowIso = new Date().toISOString();
  const phone = raw.phone ? normalizePhonePlus27(raw.phone) || raw.phone : '';
  const email = typeof raw.email === 'string' ? raw.email.trim() : '';
  return {
    id: raw.id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'SchoolStage Member',
    username: typeof raw.username === 'string' ? raw.username : 'member',
    phone,
    canonicalPhone: canonicalizePhone(phone) || (typeof raw.canonicalPhone === 'string' ? raw.canonicalPhone : ''),
    email,
    normalizedEmail: normalizeEmailSafe(email),
    role: raw.role || 'Public / Parent / Elder',
    accountKind: raw.accountKind === 'org' ? 'org' : 'public',
    schoolName: typeof raw.schoolName === 'string' && raw.schoolName.trim() ? raw.schoolName.trim() : undefined,
    educationLevel:
      typeof raw.educationLevel === 'string' &&
      VALID_EDUCATION_LEVELS.has(raw.educationLevel as EducationLevel)
        ? (raw.educationLevel as EducationLevel)
        : undefined,
    graduationYear:
      typeof raw.graduationYear === 'string' && raw.graduationYear.trim()
        ? raw.graduationYear.replace(/\D/g, '').slice(0, 4)
        : undefined,
    educationHistory: sanitizeEducationHistory(raw.educationHistory),
    avatarKey: typeof raw.avatarKey === 'string' && raw.avatarKey ? raw.avatarKey : 'avatar-parent',
    isUnder18: Boolean(raw.isUnder18),
    isVerifiedAdult: raw.isVerifiedAdult ?? true,
    isOnline: Boolean(raw.isOnline),
    lastSeen: typeof raw.lastSeen === 'string' && raw.lastSeen ? raw.lastSeen : 'Offline',
    lastSeenIso: typeof raw.lastSeenIso === 'string' && raw.lastSeenIso ? raw.lastSeenIso : nowIso,
    hideOnlineStatus: Boolean(raw.hideOnlineStatus),
    fingerprintRawId:
      typeof raw.fingerprintRawId === 'string' && raw.fingerprintRawId.trim()
        ? raw.fingerprintRawId.trim()
        : undefined,
    blockedUsers: Array.isArray(raw.blockedUsers)
      ? Array.from(new Set(raw.blockedUsers.filter((id): id is string => typeof id === 'string' && Boolean(id))))
      : [],
    acceptedContactIds: Array.isArray(raw.acceptedContactIds)
      ? Array.from(
          new Set(raw.acceptedContactIds.filter((id): id is string => typeof id === 'string' && Boolean(id)))
        )
      : [],
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : nowIso,
  };
}

function ensureDatabaseLoaded(): SharedUserDatabaseFile {
  if (cachedDb) return cachedDb;
  assertConfinedDbPath(DB_FILE_PATH);
  fs.mkdirSync(DATA_DIR, { recursive: true });

  let loaded: SharedUserDatabaseFile | null = null;
  if (fs.existsSync(DB_FILE_PATH)) {
    try {
      const raw = fs.readFileSync(DB_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SharedUserDatabaseFile>;
      if (parsed && Array.isArray(parsed.users)) {
        const users = parsed.users
          .map((u) => normalizeLoadedRecord(u))
          .filter((u): u is SharedDirectoryRecord => u !== null);
        loaded = {
          version: typeof parsed.version === 'number' ? parsed.version : 1,
          users,
          connections: Array.isArray(parsed.connections) ? parsed.connections : [],
        };
      }
    } catch {
      loaded = null;
    }
  }

  if (!loaded) {
    loaded = {
      version: 1,
      users: [],
      connections: [],
    };
    saveDatabase(loaded);
  }

  cachedDb = loaded;
  return cachedDb;
}

function saveDatabase(db: SharedUserDatabaseFile): void {
  assertConfinedDbPath(DB_FILE_PATH);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tempPath = path.resolve(DATA_DIR, `shared_users.${process.pid}.tmp`);
  assertConfinedDbPath(tempPath);
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tempPath, DB_FILE_PATH);
}

export function hasUserBlocked(blockerId: string, targetId: string): boolean {
  if (!blockerId || !targetId) return false;
  const db = ensureDatabaseLoaded();
  const blocker = db.users.find((u) => u.id === blockerId);
  return Boolean(blocker?.blockedUsers.includes(targetId));
}

export function isBlockedEitherWay(userA: string, userB: string): boolean {
  if (!userA || !userB || userA === userB) return false;
  return hasUserBlocked(userA, userB) || hasUserBlocked(userB, userA);
}

export function toDiscoveryUser(
  record: SharedDirectoryRecord,
  viewerId?: string
): DiscoveryUser {
  const viewer = viewerId ? getSharedUserById(viewerId) : undefined;
  const blocked = viewerId ? isBlockedEitherWay(viewerId, record.id) : false;
  const hidePresence =
    blocked ||
    (viewerId && viewerId !== record.id && (record.hideOnlineStatus || viewer?.hideOnlineStatus));

  return {
    id: record.id,
    name: record.name,
    username: record.username,
    phone: record.phone || undefined,
    accountKind: record.accountKind,
    role: record.role,
    schoolName: record.schoolName,
    community: record.community,
    province: record.province,
    educationLevel: record.educationLevel,
    graduationYear: record.graduationYear,
    educationHistory: record.educationHistory,
    avatarKey: record.avatarKey,
    isUnder18: record.isUnder18,
    isVerifiedAdult: record.isVerifiedAdult,
    isOnline: hidePresence ? false : record.isOnline,
    lastSeen: blocked ? '' : hidePresence ? 'Status hidden' : record.lastSeen,
  };
}

export function generateUniqueUsername(baseName: string, _excludeUserId?: string): string {
  // Never append numeric suffixes (like ".2" or "2") to people's real names or handles;
  // unique identity is enforced by normalized phone number (+27XXXXXXXXX), not altered names.
  return normalizeUsername(baseName) || 'member';
}

export function isUsernameTaken(rawUsername: string, excludeUserId?: string): boolean {
  const normalized = normalizeUsername(rawUsername);
  if (!normalized) return false;
  const db = ensureDatabaseLoaded();
  return db.users.some(
    (u) => u.id !== excludeUserId && normalizeUsername(u.username) === normalized
  );
}

export function getSharedUserById(userId: string): SharedDirectoryRecord | undefined {
  const db = ensureDatabaseLoaded();
  return db.users.find((u) => u.id === userId);
}

export function getAllSharedUsers(): SharedDirectoryRecord[] {
  return ensureDatabaseLoaded().users;
}

export function listDirectoryForViewer(viewerId: string): DiscoveryUser[] {
  const db = ensureDatabaseLoaded();
  return db.users
    .filter((u) => !isBlockedEitherWay(viewerId, u.id))
    .map((u) => toDiscoveryUser(u, viewerId));
}

export interface UpsertSharedUserInput {
  id: string;
  name: string;
  username?: string;
  phone?: string;
  email?: string;
  role: UserRole;
  accountKind: 'public' | 'org';
  schoolName?: string;
  community?: string;
  province?: string;
  educationLevel?: EducationLevel;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
  avatarKey?: string;
  isUnder18?: boolean;
  isVerifiedAdult?: boolean;
  isOnline?: boolean;
  lastSeen?: string;
  hideOnlineStatus?: boolean;
  fingerprintRawId?: string;
  createdAt?: string;
}

export function upsertSharedUser(input: UpsertSharedUserInput): SharedDirectoryRecord {
  const db = ensureDatabaseLoaded();
  const nowIso = new Date().toISOString();
  const rawPhone = (input.phone || '').trim();
  const normalizedPhone = rawPhone ? normalizePhonePlus27(rawPhone) || rawPhone : '';
  const canonicalPhone = canonicalizePhone(normalizedPhone);
  const cleanEmail = (input.email || '').trim();
  const normalizedEmail = normalizeEmailSafe(cleanEmail);

  const existingIdx = db.users.findIndex(
    (u) =>
      u.id === input.id ||
      (canonicalPhone && u.canonicalPhone === canonicalPhone && u.accountKind === input.accountKind) ||
      (normalizedEmail && u.normalizedEmail === normalizedEmail)
  );

  const existing = existingIdx >= 0 ? db.users[existingIdx] : undefined;

  const resolvedUsername =
    normalizeUsername(input.username || '') ||
    existing?.username ||
    normalizeUsername(input.name) ||
    'member';

  const nextPhone =
    normalizedPhone || (existing?.phone ? normalizePhonePlus27(existing.phone) || existing.phone : '');
  const nextIsOnline = input.isOnline ?? true;
  const nextLastSeen =
    input.lastSeen || (nextIsOnline ? 'Online now' : existing?.lastSeen || formatLastSeenTimestamp());
  const nextEduHistory =
    input.educationHistory !== undefined
      ? sanitizeEducationHistory(input.educationHistory)
      : existing?.educationHistory || [];
  const primaryEdu = nextEduHistory[0];
  const nextSchoolName =
    typeof input.schoolName === 'string' && input.schoolName.trim()
      ? input.schoolName.trim()
      : primaryEdu?.schoolName || existing?.schoolName;
  const nextEduLevel =
    input.educationLevel && VALID_EDUCATION_LEVELS.has(input.educationLevel)
      ? input.educationLevel
      : primaryEdu?.level || existing?.educationLevel;
  const nextGradYear =
    typeof input.graduationYear === 'string' && input.graduationYear.trim()
      ? input.graduationYear.replace(/\D/g, '').slice(0, 4)
      : primaryEdu?.year || existing?.graduationYear;

  const nextRecord: SharedDirectoryRecord = {
    id: existing?.id || input.id,
    name: input.name.trim() || existing?.name || 'SchoolStage Member',
    username: resolvedUsername,
    phone: nextPhone,
    canonicalPhone: canonicalizePhone(nextPhone) || existing?.canonicalPhone || '',
    email: cleanEmail || existing?.email || '',
    normalizedEmail: normalizedEmail || existing?.normalizedEmail || '',
    role: input.role || existing?.role || 'Public / Parent / Elder',
    accountKind: input.accountKind || existing?.accountKind || 'public',
    schoolName: nextSchoolName,
    community:
      typeof input.community === 'string' && input.community.trim()
        ? input.community.trim()
        : existing?.community,
    province:
      typeof input.province === 'string' && input.province.trim()
        ? input.province.trim()
        : existing?.province,
    educationLevel: nextEduLevel,
    graduationYear: nextGradYear,
    educationHistory: nextEduHistory,
    avatarKey:
      input.avatarKey ||
      existing?.avatarKey ||
      (input.accountKind === 'org' ? 'avatar-principal' : 'avatar-parent'),
    isUnder18: input.isUnder18 ?? existing?.isUnder18 ?? false,
    isVerifiedAdult: input.isVerifiedAdult ?? existing?.isVerifiedAdult ?? true,
    isOnline: nextIsOnline,
    lastSeen: nextLastSeen,
    lastSeenIso: nowIso,
    hideOnlineStatus: input.hideOnlineStatus ?? existing?.hideOnlineStatus ?? false,
    fingerprintRawId:
      typeof input.fingerprintRawId === 'string' && input.fingerprintRawId.trim()
        ? input.fingerprintRawId.trim()
        : existing?.fingerprintRawId,
    blockedUsers: existing?.blockedUsers ?? [],
    acceptedContactIds: existing?.acceptedContactIds ?? [],
    recentSearches: existing?.recentSearches ?? [],
    dismissedSuggestionIds: existing?.dismissedSuggestionIds ?? [],
    createdAt: existing?.createdAt || input.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (existingIdx >= 0) {
    db.users[existingIdx] = nextRecord;
  } else {
    db.users.unshift(nextRecord);
  }

  saveDatabase(db);
  return nextRecord;
}

export function setUserPresence(
  userId: string,
  isOnline: boolean
): SharedDirectoryRecord | undefined {
  const db = ensureDatabaseLoaded();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return undefined;
  const now = new Date();
  user.isOnline = isOnline;
  user.lastSeen = isOnline ? 'Online now' : formatLastSeenTimestamp(now);
  user.lastSeenIso = now.toISOString();
  user.updatedAt = now.toISOString();
  saveDatabase(db);
  return user;
}

export function findUserByNormalizedPhone(
  rawPhone: string,
  excludeUserId?: string
): SharedDirectoryRecord | undefined {
  const normalized = normalizePhonePlus27(rawPhone);
  if (!normalized) return undefined;
  const db = ensureDatabaseLoaded();
  return db.users.find((u) => {
    if (excludeUserId && u.id === excludeUserId) return false;
    const candidate = u.phone ? normalizePhonePlus27(u.phone) : '';
    return Boolean(candidate && candidate === normalized);
  });
}

export function updateUserProfileInDb(
  userId: string,
  patch: {
    name?: string;
    phone?: string;
    schoolName?: string;
    community?: string;
    province?: string;
    educationLevel?: EducationLevel;
    graduationYear?: string;
    educationHistory?: EducationEntry[];
    hideOnlineStatus?: boolean;
    avatarKey?: string;
    fingerprintRawId?: string;
  }
): SharedDirectoryRecord | undefined {
  const db = ensureDatabaseLoaded();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return undefined;
  if (typeof patch.name === 'string' && patch.name.trim()) {
    user.name = patch.name.trim().slice(0, 80);
  }
  if (typeof patch.phone === 'string' && patch.phone.trim()) {
    const normalized = normalizePhonePlus27(patch.phone);
    if (normalized) {
      user.phone = normalized;
    }
  }
  if (patch.educationHistory !== undefined) {
    user.educationHistory = sanitizeEducationHistory(patch.educationHistory);
    const primary = user.educationHistory[0];
    if (primary) {
      user.schoolName = primary.schoolName;
      user.educationLevel = primary.level;
      user.graduationYear = primary.year || undefined;
    }
  }
  if (typeof patch.schoolName === 'string') {
    user.schoolName = patch.schoolName.trim() || user.schoolName;
  }
  if (typeof patch.community === 'string') {
    user.community = patch.community.trim().slice(0, 80) || undefined;
  }
  if (typeof patch.province === 'string') {
    user.province = patch.province.trim().slice(0, 60) || undefined;
  }
  if (patch.educationLevel && VALID_EDUCATION_LEVELS.has(patch.educationLevel)) {
    user.educationLevel = patch.educationLevel;
  }
  if (typeof patch.graduationYear === 'string') {
    user.graduationYear = patch.graduationYear.replace(/\D/g, '').slice(0, 4) || undefined;
  }
  if (typeof patch.hideOnlineStatus === 'boolean') {
    user.hideOnlineStatus = patch.hideOnlineStatus;
  }
  if (typeof patch.avatarKey === 'string' && patch.avatarKey.trim()) {
    user.avatarKey = patch.avatarKey.trim();
  }
  if (typeof patch.fingerprintRawId === 'string') {
    user.fingerprintRawId = patch.fingerprintRawId.trim() || undefined;
  }
  user.updatedAt = new Date().toISOString();
  saveDatabase(db);
  return user;
}

export function addAcceptedContactPair(userA: string, userB: string): void {
  if (!userA || !userB || userA === userB) return;
  const db = ensureDatabaseLoaded();
  const recA = db.users.find((u) => u.id === userA);
  const recB = db.users.find((u) => u.id === userB);
  let modified = false;
  if (recA && !recA.acceptedContactIds.includes(userB)) {
    recA.acceptedContactIds.push(userB);
    modified = true;
  }
  if (recB && !recB.acceptedContactIds.includes(userA)) {
    recB.acceptedContactIds.push(userA);
    modified = true;
  }
  if (modified) {
    saveDatabase(db);
  }
}

export function blockUserInDb(
  viewerId: string,
  targetId: string
): { ok: true; blockedUsers: string[] } | { ok: false; error: string } {
  const db = ensureDatabaseLoaded();
  if (!viewerId || !targetId || viewerId === targetId) {
    return { ok: false, error: 'Invalid user to block.' };
  }
  const viewer = db.users.find((u) => u.id === viewerId);
  const target = db.users.find((u) => u.id === targetId);
  if (!viewer || !target) {
    return { ok: false, error: 'User account was not found.' };
  }
  if (!viewer.blockedUsers.includes(targetId)) {
    viewer.blockedUsers.push(targetId);
  }
  viewer.acceptedContactIds = viewer.acceptedContactIds.filter((id) => id !== targetId);
  target.acceptedContactIds = target.acceptedContactIds.filter((id) => id !== viewerId);
  viewer.updatedAt = new Date().toISOString();
  saveDatabase(db);
  return { ok: true, blockedUsers: [...viewer.blockedUsers] };
}

export function unblockUserInDb(
  viewerId: string,
  targetId: string
): { ok: true; blockedUsers: string[] } | { ok: false; error: string } {
  const db = ensureDatabaseLoaded();
  const viewer = db.users.find((u) => u.id === viewerId);
  if (!viewer) {
    return { ok: false, error: 'User account was not found.' };
  }
  viewer.blockedUsers = viewer.blockedUsers.filter((id) => id !== targetId);
  viewer.updatedAt = new Date().toISOString();
  saveDatabase(db);
  return { ok: true, blockedUsers: [...viewer.blockedUsers] };
}

export function getBlockedUsersForViewer(viewerId: string): DiscoveryUser[] {
  const db = ensureDatabaseLoaded();
  const viewer = db.users.find((u) => u.id === viewerId);
  if (!viewer) return [];
  return viewer.blockedUsers
    .map((id) => db.users.find((u) => u.id === id))
    .filter((u): u is SharedDirectoryRecord => Boolean(u))
    .map((u) => ({
      id: u.id,
      name: u.name,
      username: u.username,
      phone: u.phone || undefined,
      accountKind: u.accountKind,
      role: u.role,
      schoolName: u.schoolName,
      avatarKey: u.avatarKey,
      isUnder18: u.isUnder18,
      isVerifiedAdult: u.isVerifiedAdult,
      isOnline: false,
      lastSeen: '',
    }));
}

export function normalizeSchoolName(raw?: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/['’.,]/g, '')
    .replace(/\s+/g, ' ');
}

interface SchoolEntryNormalized {
  normalized: string;
  displayName: string;
  year: string;
}

function collectUserSchools(rec?: SharedDirectoryRecord): SchoolEntryNormalized[] {
  if (!rec) return [];
  const entries: SchoolEntryNormalized[] = [];
  if (Array.isArray(rec.educationHistory)) {
    for (const item of rec.educationHistory) {
      const normalized = normalizeSchoolName(item.schoolName);
      if (normalized.length >= 2) {
        entries.push({
          normalized,
          displayName: item.schoolName.trim(),
          year: (item.year || '').replace(/\D/g, '').slice(0, 4),
        });
      }
    }
  }
  const primaryNorm = normalizeSchoolName(rec.schoolName);
  const primaryYear = (rec.graduationYear || '').replace(/\D/g, '').slice(0, 4);
  if (
    primaryNorm.length >= 2 &&
    !entries.some((e) => e.normalized === primaryNorm && e.year === primaryYear)
  ) {
    entries.push({
      normalized: primaryNorm,
      displayName: (rec.schoolName || '').trim(),
      year: primaryYear,
    });
  }
  return entries;
}

const SA_LOCATION_HINTS: Array<{ keywords: string[]; community: string; province: string }> = [
  { keywords: ['khayelitsha', 'luhlaza', 'kwamfundo', 'chris hani', 'false bay'], community: 'Khayelitsha', province: 'Western Cape' },
  { keywords: ['gugulethu', 'fezeka', 'i d mkize'], community: 'Gugulethu', province: 'Western Cape' },
  { keywords: ['mitchells plain', 'mondale', 'spine road'], community: 'Mitchells Plain', province: 'Western Cape' },
  { keywords: ['langa', 'kulani', 'isilimela'], community: 'Langa', province: 'Western Cape' },
  { keywords: ['cape town', 'uct', 'university of cape town', 'cput', 'cape peninsula', 'uwc', 'western cape', 'bellville', 'stellenbosch', 'northlink', 'wynberg', 'rondebosch'], community: 'Cape Town', province: 'Western Cape' },
  { keywords: ['soweto', 'orlando', 'morris isaacson', 'pace', 'meadowlands', 'diepkloof'], community: 'Soweto', province: 'Gauteng' },
  { keywords: ['alexandra', 'sandton', 'johannesburg', 'wits', 'witwatersrand', 'university of johannesburg', 'uj '], community: 'Johannesburg', province: 'Gauteng' },
  { keywords: ['pretoria', 'tshwane', 'university of pretoria', 'tut', 'mamelodi', 'soshanguve', 'atteridgeville', 'gauteng'], community: 'Pretoria', province: 'Gauteng' },
  { keywords: ['umlazi', 'durban', 'ukzn', 'kwazulu', 'dut', 'kwa-zulu', 'pietermaritzburg', 'pinetown'], community: 'Durban', province: 'KwaZulu-Natal' },
  { keywords: ['gqeberha', 'port elizabeth', 'nelson mandela', 'east london', 'mthatha', 'eastern cape', 'fort hare', 'rhodes', 'walter sisulu'], community: 'Gqeberha', province: 'Eastern Cape' },
  { keywords: ['polokwane', 'turfloop', 'university of limpopo', 'venda', 'limpopo'], community: 'Polokwane', province: 'Limpopo' },
  { keywords: ['bloemfontein', 'university of the free state', 'cut ', 'free state'], community: 'Bloemfontein', province: 'Free State' },
  { keywords: ['mbombela', 'nelspruit', 'mpumalanga', 'witbank', 'emalahleni'], community: 'Mbombela', province: 'Mpumalanga' },
  { keywords: ['mahikeng', 'potchefstroom', 'north-west', 'north west', 'rustenburg'], community: 'North West', province: 'North West' },
  { keywords: ['kimberley', 'sol plaatje', 'northern cape'], community: 'Kimberley', province: 'Northern Cape' },
];

function inferLocationForRecord(rec?: SharedDirectoryRecord): { community: string; province: string } {
  if (!rec) return { community: '', province: '' };
  let community = (rec.community || '').trim();
  let province = (rec.province || '').trim();
  if (community && province) return { community, province };

  const haystack = [
    rec.schoolName || '',
    rec.community || '',
    rec.province || '',
    ...(rec.educationHistory || []).map((e) => e.schoolName),
  ]
    .join(' ')
    .toLowerCase();

  for (const hint of SA_LOCATION_HINTS) {
    if (hint.keywords.some((kw) => haystack.includes(kw))) {
      if (!community) community = hint.community;
      if (!province) province = hint.province;
      break;
    }
  }
  return { community, province };
}

export function recordUserRecentSearch(viewerId: string, rawQuery: string): string[] {
  const clean = typeof rawQuery === 'string' ? rawQuery.trim().replace(/\s+/g, ' ').slice(0, 80) : '';
  if (!viewerId || clean.length < 2) return [];
  // Ignore pure phone numbers — recent searches signal is for Name & Surname
  if (/^[+\d\s()-]+$/.test(clean)) return [];

  const db = ensureDatabaseLoaded();
  const viewer = db.users.find((u) => u.id === viewerId);
  if (!viewer) return [];
  const prev = Array.isArray(viewer.recentSearches) ? viewer.recentSearches : [];
  const lower = clean.toLowerCase();
  const next = [clean, ...prev.filter((q) => q.toLowerCase() !== lower)].slice(0, 20);
  viewer.recentSearches = next;
  viewer.updatedAt = new Date().toISOString();
  saveDatabase(db);
  return next;
}

export function dismissSuggestedFriendInDb(viewerId: string, targetId: string): string[] {
  if (!viewerId || !targetId || viewerId === targetId) return [];
  const db = ensureDatabaseLoaded();
  const viewer = db.users.find((u) => u.id === viewerId);
  if (!viewer) return [];
  const prev = Array.isArray(viewer.dismissedSuggestionIds) ? viewer.dismissedSuggestionIds : [];
  if (!prev.includes(targetId)) {
    viewer.dismissedSuggestionIds = [targetId, ...prev].slice(0, 200);
    viewer.updatedAt = new Date().toISOString();
    saveDatabase(db);
  }
  return viewer.dismissedSuggestionIds || [];
}

export function clearDismissedSuggestionsInDb(viewerId: string): void {
  if (!viewerId) return;
  const db = ensureDatabaseLoaded();
  const viewer = db.users.find((u) => u.id === viewerId);
  if (!viewer) return;
  viewer.dismissedSuggestionIds = [];
  viewer.updatedAt = new Date().toISOString();
  saveDatabase(db);
}

function buildFriendshipGraph(db: SharedUserDatabaseFile): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!a || !b || a === b) return;
    if (!graph.has(a)) graph.set(a, new Set());
    if (!graph.has(b)) graph.set(b, new Set());
    graph.get(a)!.add(b);
    graph.get(b)!.add(a);
  };
  for (const user of db.users) {
    for (const friendId of user.acceptedContactIds || []) {
      link(user.id, friendId);
    }
  }
  for (const conn of db.connections || []) {
    if (conn.status === 'accepted') {
      link(conn.fromUserId, conn.toUserId);
    }
  }
  return graph;
}

export interface SuggestedFriendsOptions {
  syncedPhones?: string[];
  recentSearches?: string[];
}

export function getSuggestedFriendsBySchool(
  viewerId: string,
  options?: SuggestedFriendsOptions
): DiscoveryUser[] {
  const db = ensureDatabaseLoaded();
  const viewer = db.users.find((u) => u.id === viewerId);
  if (!viewer) return [];

  const usersById = new Map(db.users.map((u) => [u.id, u]));
  const friendGraph = buildFriendshipGraph(db);
  const viewerFriends = friendGraph.get(viewerId) || new Set<string>();
  const dismissedSet = new Set(viewer.dismissedSuggestionIds || []);
  const viewerSchools = collectUserSchools(viewer);
  const viewerLoc = inferLocationForRecord(viewer);

  const syncedPhoneSet = new Set(
    (options?.syncedPhones || [])
      .map((p) => normalizePhonePlus27(p))
      .filter(Boolean)
  );
  const recentSearchList = Array.from(
    new Set(
      [...(options?.recentSearches || []), ...(viewer.recentSearches || [])]
        .map((q) => q.trim().toLowerCase())
        .filter((q) => q.length >= 2)
    )
  ).slice(0, 25);

  const scored: Array<{
    record: SharedDirectoryRecord;
    score: number;
    badge: string;
    reason: SuggestedFriendReason;
    secondaryReason?: string;
    mutualFriendsCount: number;
    mutualFriendNames: string[];
    inferredCommunity?: string;
    inferredProvince?: string;
  }> = [];

  for (const candidate of db.users) {
    if (candidate.id === viewerId) continue;
    if (isBlockedEitherWay(viewerId, candidate.id)) continue;
    if (dismissedSet.has(candidate.id)) continue;
    if (viewerFriends.has(candidate.id)) continue;

    // 1. Check Same School + Same Year (SchoolStage Signature Match — Top Priority) & Same School (Different Year)
    const candSchools = collectUserSchools(candidate);
    let exactClassmateMatch: { school: string; year: string } | null = null;
    let sameSchoolDiffYearMatch: { school: string; year: string; yearGap: number } | null = null;

    for (const vs of viewerSchools) {
      for (const cs of candSchools) {
        const exactSchool = vs.normalized === cs.normalized;
        const partialSchool =
          !exactSchool &&
          vs.normalized.length >= 4 &&
          cs.normalized.length >= 4 &&
          (cs.normalized.includes(vs.normalized) || vs.normalized.includes(cs.normalized));
        if (!exactSchool && !partialSchool) continue;

        const sameYear = Boolean(vs.year && cs.year && vs.year === cs.year);
        if (sameYear) {
          if (!exactClassmateMatch || exactSchool) {
            exactClassmateMatch = { school: cs.displayName || vs.displayName, year: cs.year };
          }
        } else {
          const vYr = Number(vs.year);
          const cYr = Number(cs.year);
          const yearGap = vYr && cYr ? Math.abs(vYr - cYr) : 99;
          if (!sameSchoolDiffYearMatch || yearGap < sameSchoolDiffYearMatch.yearGap) {
            sameSchoolDiffYearMatch = {
              school: cs.displayName || vs.displayName,
              year: cs.year,
              yearGap,
            };
          }
        }
      }
    }

    // 2. Mutual Friends
    const candFriends = friendGraph.get(candidate.id) || new Set<string>();
    const mutualIds: string[] = [];
    for (const fid of viewerFriends) {
      if (candFriends.has(fid) && !isBlockedEitherWay(viewerId, fid)) {
        mutualIds.push(fid);
      }
    }
    const mutualFriendsCount = mutualIds.length;
    const mutualFriendNames = mutualIds
      .slice(0, 2)
      .map((id) => usersById.get(id)?.name || '')
      .filter(Boolean);

    // 3. Synced Phone Contacts (+27XXXXXXXXX)
    const candNormalizedPhone = candidate.phone ? normalizePhonePlus27(candidate.phone) : '';
    const isPhoneContact = Boolean(candNormalizedPhone && syncedPhoneSet.has(candNormalizedPhone));

    // 4. Recent Name & Surname Searches
    const candNameLower = candidate.name.toLowerCase();
    const candNameParts = candNameLower.split(/\s+/).filter((p) => p.length >= 2);
    const matchedSearch = recentSearchList.find((q) => {
      if (candNameLower.includes(q)) return true;
      const qTokens = q.split(/\s+/).filter((t) => t.length >= 2);
      return qTokens.length > 0 && qTokens.some((qt) => candNameParts.some((np) => np.includes(qt)));
    });

    // 5. Same Community / Province
    const candLoc = inferLocationForRecord(candidate);
    const sameCommunity = Boolean(
      viewerLoc.community &&
        candLoc.community &&
        viewerLoc.community.toLowerCase() === candLoc.community.toLowerCase()
    );
    const sameProvince = Boolean(
      viewerLoc.province &&
        candLoc.province &&
        viewerLoc.province.toLowerCase() === candLoc.province.toLowerCase()
    );

    // Pick highest-priority primary reason + combine secondary signals cleanly
    let reason: SuggestedFriendReason | null = null;
    let badge = '';
    let score = 0;
    const extras: string[] = [];

    if (exactClassmateMatch) {
      reason = 'classmate';
      badge = `Classmates • ${exactClassmateMatch.school} (${exactClassmateMatch.year})`;
      score = 1000;
      if (mutualFriendsCount > 0) {
        score += Math.min(mutualFriendsCount, 20) * 5;
        extras.push(`${mutualFriendsCount} mutual friend${mutualFriendsCount === 1 ? '' : 's'}`);
      }
      if (isPhoneContact) {
        score += 30;
        extras.push('In your phone contacts');
      }
      if (matchedSearch) {
        score += 20;
      }
    } else if (mutualFriendsCount > 0) {
      reason = 'mutual';
      badge = `${mutualFriendsCount} mutual friend${mutualFriendsCount === 1 ? '' : 's'}`;
      score = 700 + Math.min(mutualFriendsCount, 50) * 10;
      if (isPhoneContact) {
        score += 40;
        extras.push('In your phone contacts');
      }
      if (sameSchoolDiffYearMatch) {
        score += 35;
        extras.push(
          `Same School • ${sameSchoolDiffYearMatch.school}${sameSchoolDiffYearMatch.year ? ` (${sameSchoolDiffYearMatch.year})` : ''}`
        );
      } else if (sameCommunity) {
        extras.push(candLoc.province ? `${candLoc.community} · ${candLoc.province}` : candLoc.community);
      }
    } else if (isPhoneContact) {
      reason = 'contact';
      badge = 'In your phone contacts';
      score = 600;
      if (sameSchoolDiffYearMatch) {
        score += 35;
        extras.push(
          `Same School • ${sameSchoolDiffYearMatch.school}${sameSchoolDiffYearMatch.year ? ` (${sameSchoolDiffYearMatch.year})` : ''}`
        );
      } else if (sameCommunity || sameProvince) {
        extras.push(
          candLoc.community && candLoc.province
            ? `${candLoc.community} · ${candLoc.province}`
            : candLoc.community || candLoc.province
        );
      }
    } else if (matchedSearch) {
      reason = 'recent-search';
      badge = 'Matched your recent search';
      score = 500;
      if (sameSchoolDiffYearMatch) {
        score += 30;
        extras.push(`Same School • ${sameSchoolDiffYearMatch.school}`);
      }
    } else if (sameSchoolDiffYearMatch) {
      reason = 'same-school';
      badge = sameSchoolDiffYearMatch.year
        ? `Same School • ${sameSchoolDiffYearMatch.school} (${sameSchoolDiffYearMatch.year})`
        : `Same School • ${sameSchoolDiffYearMatch.school}`;
      const proximityBonus =
        sameSchoolDiffYearMatch.yearGap <= 2
          ? 40
          : sameSchoolDiffYearMatch.yearGap <= 5
          ? 20
          : 0;
      score = 400 + proximityBonus;
      if (sameCommunity) {
        extras.push(candLoc.province ? `${candLoc.community} · ${candLoc.province}` : candLoc.community);
      }
    } else if (sameCommunity || sameProvince) {
      reason = 'community';
      badge =
        candLoc.community && candLoc.province
          ? `${candLoc.community} · ${candLoc.province}`
          : candLoc.community || candLoc.province;
      score = sameCommunity ? 320 : 250;
    }

    if (reason && score > 0) {
      scored.push({
        record: candidate,
        score,
        badge,
        reason,
        secondaryReason: extras.length > 0 ? extras.slice(0, 2).join(' · ') : undefined,
        mutualFriendsCount,
        mutualFriendNames,
        inferredCommunity: candLoc.community || undefined,
        inferredProvince: candLoc.province || undefined,
      });
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.mutualFriendsCount - a.mutualFriendsCount ||
      Number(b.record.isOnline) - Number(a.record.isOnline) ||
      a.record.name.localeCompare(b.record.name)
  );

  return scored.slice(0, 40).map((item) => ({
    ...toDiscoveryUser(item.record, viewerId),
    community: item.record.community || item.inferredCommunity,
    province: item.record.province || item.inferredProvince,
    matchBadge: item.badge,
    suggestionReason: item.reason,
    secondaryReason: item.secondaryReason,
    mutualFriendsCount: item.mutualFriendsCount,
    mutualFriendNames: item.mutualFriendNames,
    suggestionScore: item.score,
  }));
}

export const getPeopleYouMayKnow = getSuggestedFriendsBySchool;

function matchesYearFilter(u: SharedDirectoryRecord, cleanYear: string): boolean {
  if (!cleanYear) return true;
  if ((u.graduationYear || '').trim() === cleanYear) return true;
  return Array.isArray(u.educationHistory) && u.educationHistory.some((e) => (e.year || '').trim() === cleanYear);
}

export function searchSharedUsers(
  query: string,
  excludeUserId?: string,
  mode: 'all' | 'name' | 'phone' = 'all',
  yearFilter?: string
): DiscoveryUser[] {
  const db = ensureDatabaseLoaded();
  const raw = typeof query === 'string' ? query.trim().toLowerCase() : '';
  const cleanYear = typeof yearFilter === 'string' ? yearFilter.replace(/\D/g, '').slice(0, 4) : '';
  const cleanHandleQuery = raw.replace(/^@+/, '');
  const queryDigits = raw.replace(/\D/g, '');
  const normalizedQueryDigits =
    queryDigits.startsWith('0') && queryDigits.length >= 2
      ? `27${queryDigits.slice(1)}`
      : queryDigits;

  const candidates = db.users.filter(
    (u) =>
      u.id !== excludeUserId &&
      (!excludeUserId || !isBlockedEitherWay(excludeUserId, u.id)) &&
      matchesYearFilter(u, cleanYear)
  );

  if (!raw) {
    return candidates.slice(0, 25).map((u) => toDiscoveryUser(u, excludeUserId));
  }

  if (mode === 'name') {
    const tokens = raw.split(/\s+/).filter(Boolean);
    return candidates
      .filter((u) => {
        const lowerName = u.name.toLowerCase();
        const schoolsCombined = [
          u.schoolName || '',
          ...(Array.isArray(u.educationHistory) ? u.educationHistory.map((e) => e.schoolName) : []),
        ]
          .join(' ')
          .toLowerCase();
        const combinedHaystack = `${lowerName} ${schoolsCombined}`;
        const tokenMatch =
          tokens.length > 0 && tokens.every((tok) => combinedHaystack.includes(tok));
        const handleMatch = cleanHandleQuery
          ? u.username.toLowerCase().includes(cleanHandleQuery)
          : false;
        const eduMatch = Array.isArray(u.educationHistory)
          ? u.educationHistory.some((e) => e.schoolName.toLowerCase().includes(raw))
          : false;
        const schoolMatch = u.schoolName ? u.schoolName.toLowerCase().includes(raw) : false;
        return tokenMatch || handleMatch || eduMatch || schoolMatch;
      })
      .sort((a, b) => {
        const scoreUser = (u: SharedDirectoryRecord) => {
          const lower = u.name.toLowerCase();
          const parts = lower.split(/\s+/).filter(Boolean);
          const first = parts[0] || '';
          const surname = parts.length > 1 ? parts[parts.length - 1] : '';
          if (lower === raw) return 100;
          if (lower.startsWith(raw) || first.startsWith(raw) || surname.startsWith(raw)) return 60;
          if (tokens.length > 0 && tokens.every((tok) => parts.some((p) => p.startsWith(tok)))) return 40;
          return 10;
        };
        return scoreUser(b) - scoreUser(a) || a.name.localeCompare(b.name);
      })
      .slice(0, 50)
      .map((u) => toDiscoveryUser(u, excludeUserId));
  }

  if (mode === 'phone') {
    const strippedRaw = raw.replace(/\s+/g, '');
    if (!queryDigits || strippedRaw.startsWith('0') || strippedRaw.startsWith('+270')) {
      return [];
    }
    const cleanPhoneDigits = strippedRaw.replace(/\D/g, '');
    if (cleanPhoneDigits.length < 3) {
      return [];
    }
    return candidates
      .filter(
        (u) =>
          u.canonicalPhone.includes(cleanPhoneDigits) ||
          u.phone.toLowerCase().includes(strippedRaw)
      )
      .slice(0, 30)
      .map((u) => toDiscoveryUser(u, excludeUserId));
  }

  return candidates
    .filter((u) => {
      const nameMatch = u.name.toLowerCase().includes(raw);
      const usernameMatch = cleanHandleQuery
        ? u.username.toLowerCase().includes(cleanHandleQuery)
        : false;
      const schoolMatch =
        (u.schoolName && u.schoolName.toLowerCase().includes(raw)) ||
        (Array.isArray(u.educationHistory) &&
          u.educationHistory.some((e) => e.schoolName.toLowerCase().includes(raw)));
      const phoneMatch =
        queryDigits.length >= 3 &&
        (u.canonicalPhone.includes(normalizedQueryDigits) ||
          u.canonicalPhone.includes(queryDigits) ||
          u.phone.toLowerCase().includes(raw));
      return nameMatch || usernameMatch || schoolMatch || phoneMatch;
    })
    .slice(0, 30)
    .map((u) => toDiscoveryUser(u, excludeUserId));
}

export function matchContactsAgainstDatabase(
  contacts: IncomingContactInput[],
  excludeUserId?: string
): {
  friendsOnSchoolStage: MatchedSchoolStageContact[];
  inviteToSchoolStage: InviteContactCandidate[];
} {
  const db = ensureDatabaseLoaded();
  const capped = Array.isArray(contacts) ? contacts.slice(0, 250) : [];

  const byPhone = new Map<string, SharedDirectoryRecord>();
  const byEmail = new Map<string, SharedDirectoryRecord>();
  for (const user of db.users) {
    if (user.id === excludeUserId) continue;
    if (excludeUserId && isBlockedEitherWay(excludeUserId, user.id)) continue;
    if (user.canonicalPhone) byPhone.set(user.canonicalPhone, user);
    if (user.normalizedEmail) byEmail.set(user.normalizedEmail, user);
  }

  const friendsOnSchoolStage: MatchedSchoolStageContact[] = [];
  const inviteToSchoolStage: InviteContactCandidate[] = [];
  const matchedUserIds = new Set<string>();
  const inviteKeys = new Set<string>();

  capped.forEach((contact, index) => {
    const tels = Array.isArray(contact.tel)
      ? contact.tel.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];
    const emails = Array.isArray(contact.email)
      ? contact.email.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];
    const contactName =
      typeof contact.name === 'string' && contact.name.trim()
        ? contact.name.trim().slice(0, 80)
        : tels[0] || emails[0] || `Contact ${index + 1}`;

    let matchedRecord: SharedDirectoryRecord | undefined;
    let matchedBy: 'phone' | 'email' = 'phone';

    for (const tel of tels) {
      const canon = canonicalizePhone(tel);
      if (canon && byPhone.has(canon)) {
        matchedRecord = byPhone.get(canon);
        matchedBy = 'phone';
        break;
      }
    }

    if (!matchedRecord) {
      for (const em of emails) {
        const norm = normalizeEmailSafe(em);
        if (norm && byEmail.has(norm)) {
          matchedRecord = byEmail.get(norm);
          matchedBy = 'email';
          break;
        }
      }
    }

    if (matchedRecord) {
      if (!matchedUserIds.has(matchedRecord.id)) {
        matchedUserIds.add(matchedRecord.id);
        friendsOnSchoolStage.push({
          contactName,
          matchedBy,
          user: toDiscoveryUser(matchedRecord, excludeUserId),
        });
      }
      return;
    }

    const rawPrimaryPhone = tels[0]?.trim();
    const normalizedPrimaryPhone = rawPrimaryPhone
      ? normalizePhonePlus27(rawPrimaryPhone) || rawPrimaryPhone
      : undefined;
    const primaryEmail = emails[0]?.trim();
    if (!normalizedPrimaryPhone && !primaryEmail && !contact.name?.trim()) return;

    const dedupeKey = `${canonicalizePhone(normalizedPrimaryPhone || '')}|${normalizeEmailSafe(primaryEmail || '')}|${contactName.toLowerCase()}`;
    if (inviteKeys.has(dedupeKey)) return;
    inviteKeys.add(dedupeKey);

    inviteToSchoolStage.push({
      id: `inv-contact-${index}-${dedupeKey.slice(0, 12).replace(/[^a-z0-9]/g, '')}`,
      name: contactName,
      phone: normalizedPrimaryPhone,
      email: primaryEmail,
    });
  });

  return { friendsOnSchoolStage, inviteToSchoolStage };
}

export function createOrConnectUsers(
  fromUserId: string,
  toUserId: string
): { ok: true; user: DiscoveryUser; connection: StoredConnectionRequest } | { ok: false; error: string } {
  const db = ensureDatabaseLoaded();
  if (!fromUserId || !toUserId) {
    return { ok: false, error: 'Missing user identifier.' };
  }
  if (fromUserId === toUserId) {
    return { ok: false, error: 'You cannot connect with your own account.' };
  }
  if (isBlockedEitherWay(fromUserId, toUserId)) {
    return { ok: false, error: 'Cannot connect with a blocked user.' };
  }
  const target = db.users.find((u) => u.id === toUserId);
  if (!target) {
    return { ok: false, error: 'Selected SchoolStage user was not found.' };
  }

  let existing = db.connections.find(
    (c) =>
      (c.fromUserId === fromUserId && c.toUserId === toUserId) ||
      (c.fromUserId === toUserId && c.toUserId === fromUserId)
  );

  if (!existing) {
    existing = {
      id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromUserId,
      toUserId,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    db.connections.unshift(existing);
    saveDatabase(db);
  }

  return {
    ok: true,
    user: toDiscoveryUser(target, fromUserId),
    connection: existing,
  };
}
