import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  VERIFIED_ORGANIZATIONS,
  findOrganizationByCode,
  isBasicEmailValid,
  normalizeEmail,
  validateEmailAgainstOrganization,
} from './src/config/organizations.ts';
import {
  OPPORTUNITY_POST_TAGS,
  OUTREACH_APPLICATION_STATUSES,
  SCHOOL_INSTITUTION_CATEGORIES,
  YOUNG_STAR_CREATOR_RELATIONS,
  YOUNG_STAR_TALENT_CATEGORIES,
} from './src/types.ts';
import type {
  ChatMessage,
  EducationEntry,
  EducationLevel,
  HeadlineNewsItem,
  OfficialPageCategory,
  OfficialPageReply,
  OpportunityPostTag,
  OrganizationType,
  OutreachApplicationStatus,
  SchoolInstitutionCategory,
  TypingActivityStatus,
  UserRole,
  VerifiedOrganization,
  YoungStarCreatorRelation,
  YoungStarInquiry,
  YoungStarInquiryType,
  YoungStarTalentCategory,
} from './src/types.ts';
import {
  loadAuthAccounts,
  saveAuthAccounts,
} from './server/authDatabase.ts';
import type { StoredAccount, StoredOrgAccount } from './server/authDatabase.ts';
import {
  addMemberToGroupDb,
  appendGroupMessage,
  appendPrivateMessage,
  approveSchoolOutreachAndPublish,
  clearPrivateThreadForUser,
  createContactRequestInDb,
  createRealGroup,
  createSchoolOutreachApplication,
  createStatusInDb,
  deletePrivateMessageForEveryone,
  deletePrivateMessageForMe,
  deleteStatusInDb,
  ensurePrivateThreadById,
  findGroupById,
  findPrivateThreadById,
  getGroupsForUser,
  getOrCreatePrivateThread,
  getPrivateThreadsForUser,
  getPublicSchoolPartnerships,
  getSchoolOutreachApplications,
  getSchoolPartnershipInterests,
  getSchoolPartnershipsForCoordinator,
  getSocialDb,
  incrementStatusShareInDb,
  listContactRequestsForUser,
  listStatusesForViewer,
  markPrivateThreadDelivered,
  markPrivateThreadRead,
  markStatusSeenInDb,
  persistSocialDb,
  removeMemberFromGroupDb,
  serializeOfficialPage,
  serializePageNotificationsForUser,
  serializePrivateThreadForViewer,
  serializeYoungStarPage,
  submitSchoolPartnershipInterest,
  toClientStatus,
  toggleLikeStatusInDb,
  updateSchoolOutreachApplication,
} from './server/chatDatabase.ts';
import type {
  StoredOfficialPage,
  StoredOfficialPagePost,
  StoredPagePostNotification,
  StoredYoungStarPage,
} from './server/chatDatabase.ts';
import {
  addAcceptedContactPair,
  blockUserInDb,
  clearDismissedSuggestionsInDb,
  createOrConnectUsers,
  dismissSuggestedFriendInDb,
  findUserByNormalizedPhone,
  generateUniqueUsername,
  getAllSharedUsers,
  getBlockedUsersForViewer,
  getSharedUserById,
  getSuggestedFriendsBySchool,
  isBlockedEitherWay,
  isUsernameTaken,
  listDirectoryForViewer,
  matchContactsAgainstDatabase,
  normalizeEmailSafe,
  normalizePhonePlus27,
  normalizeUsername,
  recordUserRecentSearch,
  sanitizeEducationHistory,
  searchSharedUsers,
  setUserPresence,
  toDiscoveryUser,
  unblockUserInDb,
  updateUserProfileInDb,
  upsertSharedUser,
  validateStrictPhoneSubmission,
} from './server/userDatabase.ts';
import type { IncomingContactInput } from './server/userDatabase.ts';
import {
  clearCredentialsForUser,
  getPrimaryRawIdForUser,
  issueAuthenticationChallenge,
  issueRegistrationChallenge,
  getCredentialById,
  listAllowCredentials,
  resolveRpId,
  userHasHardwareCredential,
  verifyAndStoreRegistration,
  verifyAuthenticationAssertion,
} from './server/webauthn.ts';
import {
  registerUserFcmToken,
  sendFcmWebPushToUsers,
  verifyFirebaseEmailAuthToken,
  verifyFirebaseIdTokenUid,
} from './server/pushService.ts';

interface ClientMeta {
  clientId: string;
  userId: string;
  userName: string;
}

interface IncomingWsPayload {
  type: string;
  eventId?: string;
  clientId?: string;
  token?: string;
  userId?: string;
  userName?: string;
  toUserId?: string;
  callId?: string;
  targetType?: 'private' | 'group';
  status?: TypingActivityStatus;
  scope?: 'private' | 'group';
  targetId?: string;
  threadId?: string;
  message?: unknown;
  headline?: HeadlineNewsItem;
  [key: string]: unknown;
}

interface PendingOtp {
  otpHash: string;
  expiresAt: number;
  purpose: 'recovery' | 'new-device';
}

interface PendingEmailOtp {
  otpSalt: string;
  otpHash: string;
  magicTokenSalt?: string;
  magicTokenHash?: string;
  expiresAt: number;
  purpose: 'register' | 'login';
  orgCode: string;
  attempts: number;
}

interface OrgTokenPayload {
  sub: string;
  accountKind: 'org';
  email: string;
  orgCode: string;
  emailVerified: boolean;
  iat: number;
  exp: number;
}

interface PublicTokenPayload {
  sub: string;
  accountKind: 'public';
  phone: string;
  iat: number;
  exp: number;
}

type AnyTokenPayload = OrgTokenPayload | PublicTokenPayload;

interface AuthenticatedOrgRequest extends Request {
  viewerId?: string;
  viewerKind?: 'public' | 'org';
  orgUser?: StoredOrgAccount;
  orgInfo?: VerifiedOrganization;
}

const FOUNDER_EMAIL = 'dudalihle9@gmail.com';
const OFFICIAL_DOMAIN = 'schoolstage.co.za';
const SESSION_SIGNING_KEY = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function normalizePhone(raw: string): string {
  return normalizePhonePlus27(raw);
}

function hashSecret(
  secret: string,
  salt = crypto.randomBytes(16).toString('hex')
): { salt: string; hash: string } {
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifySecret(secret: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(secret, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signTokenPayload(payloadObj: AnyTokenPayload): string {
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function createOrgSessionToken(account: StoredOrgAccount): string {
  const now = Date.now();
  return signTokenPayload({
    sub: account.id,
    accountKind: 'org',
    email: account.normalizedEmail,
    orgCode: account.organizationCode,
    emailVerified: account.emailVerified,
    iat: now,
    exp: now + 7 * 24 * 60 * 60 * 1000,
  });
}

function createSessionToken(accountId: string, phone: string): string {
  const now = Date.now();
  return signTokenPayload({
    sub: accountId,
    accountKind: 'public',
    phone,
    iat: now,
    exp: now + 7 * 24 * 60 * 60 * 1000,
  });
}

function verifyAnySessionToken(token: string): AnyTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as AnyTokenPayload;
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    if (parsed.accountKind === 'org') {
      if (!parsed.email || !parsed.emailVerified) return null;
      return parsed;
    }
    if (parsed.accountKind === 'public') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function serializeOrgAccount(account: StoredOrgAccount) {
  const fingerprintRawId = getPrimaryRawIdForUser(account.id) || account.fingerprintRawId;
  const hasHardwareCredential = Boolean(fingerprintRawId) || userHasHardwareCredential(account.id);
  return {
    id: account.id,
    accountKind: 'org' as const,
    fullName: account.fullName,
    firstName: account.firstName,
    surname: account.surname,
    username: account.username,
    email: account.normalizedEmail,
    organizationCode: account.organizationCode,
    organizationName: account.organizationName,
    organizationType: account.organizationType,
    emailVerified: account.emailVerified,
    biometricEnabled: hasHardwareCredential,
    hasHardwareCredential,
    fingerprintRawId,
    role: account.role,
    createdAt: account.createdAt,
  };
}

function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

const SESSION_COOKIE_NAME = 'schoolstage_session';

function parseCookiesHeader(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function readSessionCookie(req: Request): string {
  const cookies = parseCookiesHeader(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || '';
}

function isHttpsRequest(req: Request): boolean {
  const forwarded = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || forwarded === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const encoded = encodeURIComponent(token);
  const maxAge = 7 * 24 * 60 * 60;
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`
    );
  }
}

function clearSessionCookie(req: Request, res: Response): void {
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`
    );
  }
}

function verifySameOriginForCookieMutation(req: Request): boolean {
  const requestedWith = String(req.headers['x-requested-with'] || '');
  if (requestedWith === 'SchoolStage') return true;
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  if (!origin || !host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MEDIA_STORAGE_DIR = path.resolve(__dirname, 'data', 'media');

const ALLOWED_MEDIA_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/webm': 'weba',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/aac': 'aac',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
};

const EXT_TO_MEDIA_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  weba: 'audio/webm',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
};

function assertConfinedMediaFile(targetPath: string): void {
  const prefix = MEDIA_STORAGE_DIR.endsWith(path.sep)
    ? MEDIA_STORAGE_DIR
    : MEDIA_STORAGE_DIR + path.sep;
  if (!targetPath.startsWith(prefix)) {
    throw new Error('Invalid media path outside confined storage directory.');
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '35mb' }));
  app.use(express.text({ type: 'text/plain', limit: '64kb' }));

  const clients = new Map<WebSocket, ClientMeta>();
  const recentEventIds: string[] = [];
  const recentEventSet = new Set<string>();

  // Hydrate persistent account registries from /data/auth_accounts.json
  const persistedAuth = loadAuthAccounts();
  const accountsByPhone = new Map<string, StoredAccount>();
  for (const acc of persistedAuth.publicAccounts) {
    accountsByPhone.set(acc.normalizedPhone || normalizePhone(acc.phone), acc);
  }

  const orgAccountsByEmail = new Map<string, StoredOrgAccount>();
  for (const orgAcc of persistedAuth.orgAccounts) {
    orgAccountsByEmail.set(normalizeEmail(orgAcc.normalizedEmail || orgAcc.email), orgAcc);
  }

  const persistAuthAccounts = () => {
    saveAuthAccounts(
      Array.from(accountsByPhone.values()),
      Array.from(orgAccountsByEmail.values())
    );
  };

  const findPublicAccountById = (userId: string): StoredAccount | undefined => {
    for (const acc of accountsByPhone.values()) {
      if (acc.id === userId) return acc;
    }
    return undefined;
  };

  const findOrgAccountById = (userId: string): StoredOrgAccount | undefined => {
    for (const acc of orgAccountsByEmail.values()) {
      if (acc.id === userId) return acc;
    }
    return undefined;
  };

  const deviceUnlockAttempts = new Map<string, { count: number; lockedUntil: number }>();
  const pendingOtps = new Map<string, PendingOtp>();
  const pendingEmailOtps = new Map<string, PendingEmailOtp>();

  const getCommunityStats = () => {
    const socialDb = getSocialDb();
    return {
      founderEmail: FOUNDER_EMAIL,
      officialDomain: OFFICIAL_DOMAIN,
      registeredMembersCount: getAllSharedUsers().length,
      verifiedSchoolsCount: socialDb.verifiedSchoolsCount,
    };
  };

  const sendToUserSockets = (
    targetUserId: string,
    payloadObj: unknown,
    excludeSocket?: WebSocket
  ): number => {
    if (!targetUserId) return 0;
    const serialized = JSON.stringify(payloadObj);
    let sent = 0;
    for (const [sock, meta] of clients) {
      if (
        sock !== excludeSocket &&
        sock.readyState === WebSocket.OPEN &&
        meta.userId === targetUserId
      ) {
        sock.send(serialized);
        sent += 1;
      }
    }
    return sent;
  };

  const broadcastStats = () => {
    const payload = JSON.stringify({
      type: 'stats:sync',
      stats: getCommunityStats(),
    });
    for (const [sock] of clients) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
  };

  const rememberEventId = (eventId?: string): boolean => {
    if (!eventId) return true;
    if (recentEventSet.has(eventId)) return false;
    recentEventSet.add(eventId);
    recentEventIds.push(eventId);
    if (recentEventIds.length > 500) {
      const oldest = recentEventIds.shift();
      if (oldest) recentEventSet.delete(oldest);
    }
    return true;
  };

  const broadcastUserPresenceUpdate = (targetUserId: string) => {
    const targetRecord = getSharedUserById(targetUserId);
    if (!targetRecord) return;

    for (const [sock, meta] of clients) {
      if (sock.readyState !== WebSocket.OPEN || !meta.userId) continue;
      if (isBlockedEitherWay(meta.userId, targetUserId)) continue;
      const viewerRecord = getSharedUserById(meta.userId);
      const masked =
        meta.userId !== targetUserId &&
        (targetRecord.hideOnlineStatus || Boolean(viewerRecord?.hideOnlineStatus));

      sock.send(
        JSON.stringify({
          type: 'presence:update',
          userId: targetRecord.id,
          isOnline: masked ? false : targetRecord.isOnline,
          lastSeen: masked ? 'Status hidden' : targetRecord.lastSeen,
          user: toDiscoveryUser(targetRecord, meta.userId),
        })
      );
    }
  };

  const broadcastDirectoryUserUpdate = (userId: string) => {
    const targetRecord = getSharedUserById(userId);
    if (!targetRecord) return;
    for (const [sock, meta] of clients) {
      if (sock.readyState !== WebSocket.OPEN || !meta.userId) continue;
      if (isBlockedEitherWay(meta.userId, userId)) continue;
      sock.send(
        JSON.stringify({
          type: 'directory:user-updated',
          user: toDiscoveryUser(targetRecord, meta.userId),
        })
      );
    }
  };

  const countOpenSocketsForUser = (userId: string): number => {
    let count = 0;
    for (const [sock, meta] of clients) {
      if (sock.readyState === WebSocket.OPEN && meta.userId === userId) {
        count += 1;
      }
    }
    return count;
  };

  const publishHeadlineRecord = (
    item: HeadlineNewsItem,
    excludeSocket?: WebSocket
  ): HeadlineNewsItem | null => {
    if (!item || typeof item.headline !== 'string' || !item.headline.trim()) return null;
    const socialDb = getSocialDb();
    if (socialDb.headlines.some((h) => h.id === item.id)) return null;
    const saved: HeadlineNewsItem = {
      ...item,
      id: item.id || `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      headline: item.headline.trim(),
      details: (item.details || '').trim(),
      createdAt: item.createdAt || 'Just now',
    };
    socialDb.headlines.unshift(saved);
    if (socialDb.headlines.length > 50) socialDb.headlines.length = 50;
    persistSocialDb();

    const payload = JSON.stringify({ type: 'headline:new', headline: saved });
    for (const [sock] of clients) {
      if (sock !== excludeSocket && sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
    return saved;
  };

  app.get('/api/health', (_req, res) => {
    const socialDb = getSocialDb();
    res.json({
      ok: true,
      service: 'SchoolStage Realtime Server',
      connectedClients: clients.size,
      headlinesCount: socialDb.headlines.length,
      ...getCommunityStats(),
    });
  });

  app.get('/api/community-stats', (_req, res) => {
    res.json(getCommunityStats());
  });

  app.post('/api/community-stats/school-verified', (_req, res) => {
    const socialDb = getSocialDb();
    socialDb.verifiedSchoolsCount += 1;
    persistSocialDb();
    broadcastStats();
    res.json(getCommunityStats());
  });

  // Check if a normalized phone number (+27XXXXXXXXX) is already registered (no PII leaked)
  app.get('/api/auth/check-phone', (req, res) => {
    const rawPhone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    const normalizedPhone = normalizePhone(rawPhone);
    if (!normalizedPhone) {
      res.json({ registered: false, normalizedPhone: '' });
      return;
    }
    const registered =
      accountsByPhone.has(normalizedPhone) || Boolean(findUserByNormalizedPhone(normalizedPhone));
    res.json({ registered, normalizedPhone });
  });

  // Lookup normalized phone metadata for Spark-free Phone+Password login & email password reset
  app.get('/api/auth/lookup-phone', (req, res) => {
    const rawPhone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    const normalizedPhone = normalizePhone(rawPhone);
    if (!normalizedPhone) {
      res.json({ registered: false, normalizedPhone: '' });
      return;
    }
    const account = accountsByPhone.get(normalizedPhone);
    const sharedMatch = findUserByNormalizedPhone(normalizedPhone);
    const registered = Boolean(account || sharedMatch);
    const recoveryEmail = (account?.recoveryEmail || account?.email || '').trim().toLowerCase();
    const isRealRecovery = Boolean(recoveryEmail && !recoveryEmail.endsWith('@schoolstages.org'));
    const authEmail =
      (account?.authEmail || '').trim().toLowerCase() ||
      (isRealRecovery ? recoveryEmail : `${normalizedPhone}@schoolstages.org`);
    res.json({
      registered,
      normalizedPhone,
      authEmail: registered ? authEmail : undefined,
      recoveryEmail: registered && isRealRecovery ? recoveryEmail : '',
      hasRecoveryEmail: Boolean(registered && isRealRecovery),
    });
  });

  // Free Registration (First Name, Surname, Normalized +27 Phone, Optional Real Email, Password >= 6 chars)
  app.post('/api/auth/register', async (req, res) => {
    const body = (req.body || {}) as {
      firstName?: string;
      surname?: string;
      username?: string;
      countryCode?: string;
      localDigits?: string;
      phone?: string;
      email?: string;
      recoveryEmail?: string;
      authEmail?: string;
      schoolName?: string;
      educationLevel?: EducationLevel;
      graduationYear?: string;
      educationHistory?: EducationEntry[];
      pin?: string;
      password?: string;
      firebaseIdToken?: string;
      biometricEnabled?: boolean;
    };
    const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
    const surname = typeof body.surname === 'string' ? body.surname.trim() : '';
    const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const password =
      typeof body.password === 'string' && body.password.trim()
        ? body.password.trim()
        : typeof body.pin === 'string'
        ? body.pin.trim()
        : '';
    const sanitizedEduHistory = sanitizeEducationHistory(body.educationHistory);
    const primaryEdu = sanitizedEduHistory[0];
    const schoolName =
      (typeof body.schoolName === 'string' ? body.schoolName.trim() : '') ||
      primaryEdu?.schoolName ||
      '';
    const educationLevel: EducationLevel | undefined =
      body.educationLevel || primaryEdu?.level || undefined;
    const graduationYear =
      (typeof body.graduationYear === 'string'
        ? body.graduationYear.replace(/\D/g, '').slice(0, 4)
        : '') ||
      primaryEdu?.year ||
      undefined;
    const rawRecoveryInput =
      typeof body.recoveryEmail === 'string' && body.recoveryEmail.trim()
        ? body.recoveryEmail
        : typeof body.email === 'string'
        ? body.email
        : '';
    const rawRecoveryEmail = rawRecoveryInput ? normalizeEmailSafe(rawRecoveryInput) : '';
    const rawUsername = typeof body.username === 'string' ? normalizeUsername(body.username) : '';
    const phoneValidation = validateStrictPhoneSubmission({
      countryCode: body.countryCode,
      localDigits: body.localDigits,
      phone: rawPhone,
    });
    const normalizedPhone = phoneValidation.e164;

    if (!firstName || !surname) {
      res.status(400).json({ error: 'First Name and Surname are required.' });
      return;
    }
    if (!phoneValidation.valid || !normalizedPhone) {
      res.status(400).json({
        error: phoneValidation.error || 'Please enter a valid phone number (+27XXXXXXXXX).',
      });
      return;
    }
    if (rawRecoveryEmail && !isBasicEmailValid(rawRecoveryEmail)) {
      res.status(400).json({
        error: 'Please enter a valid email address or leave email blank.',
      });
      return;
    }
    if (body.username && body.username.trim().length > 0 && rawUsername.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 letters or numbers.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (accountsByPhone.has(normalizedPhone) || Boolean(findUserByNormalizedPhone(normalizedPhone))) {
      res.status(409).json({
        alreadyRegistered: true,
        normalizedPhone,
        error: 'This number is already registered. Please log in with your password.',
      });
      return;
    }

    const recoveryEmail =
      rawRecoveryEmail && !rawRecoveryEmail.endsWith('@schoolstages.org') ? rawRecoveryEmail : '';
    const authEmail =
      (typeof body.authEmail === 'string' && body.authEmail.trim().toLowerCase()) ||
      recoveryEmail ||
      `${normalizedPhone}@schoolstages.org`;

    let resolvedUserId = `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const firebaseIdToken =
      typeof body.firebaseIdToken === 'string' ? body.firebaseIdToken.trim() : '';
    if (firebaseIdToken) {
      const verifiedFb = await verifyFirebaseEmailAuthToken(firebaseIdToken);
      if (verifiedFb?.uid) {
        resolvedUserId = verifiedFb.uid;
      }
    }

    const fullName = `${firstName} ${surname}`;
    const resolvedUsername = rawUsername || generateUniqueUsername(fullName, resolvedUserId);

    const { salt, hash } = hashSecret(password);
    const created: StoredAccount = {
      id: resolvedUserId,
      firstName,
      surname,
      fullName,
      username: resolvedUsername,
      phone: normalizedPhone,
      normalizedPhone,
      phoneNumber: normalizedPhone,
      phoneVerified: false,
      email: recoveryEmail || undefined,
      authEmail,
      recoveryEmail: recoveryEmail || undefined,
      schoolName: schoolName || undefined,
      educationLevel,
      graduationYear,
      educationHistory:
        sanitizedEduHistory.length > 0
          ? sanitizedEduHistory
          : schoolName
          ? [{ level: educationLevel || 'High School', schoolName, year: graduationYear || '' }]
          : [],
      avatarKey: 'avatar-parent',
      pinSalt: salt,
      pinHash: hash,
      biometricEnabled: false,
      role: 'Public / Parent / Elder',
      createdAt: new Date().toISOString(),
    };
    accountsByPhone.set(normalizedPhone, created);
    persistAuthAccounts();

    const sharedRecord = upsertSharedUser({
      id: created.id,
      name: created.fullName,
      username: created.username,
      phone: created.phone,
      email: created.email,
      schoolName: created.schoolName,
      educationLevel: created.educationLevel,
      graduationYear: created.graduationYear,
      educationHistory: created.educationHistory,
      role: created.role,
      accountKind: 'public',
      avatarKey: created.avatarKey,
      isUnder18: false,
      isVerifiedAdult: true,
      isOnline: true,
      lastSeen: 'Online now',
      createdAt: created.createdAt,
    });
    broadcastStats();
    broadcastDirectoryUserUpdate(created.id);

    const token = createSessionToken(created.id, created.phone);
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: {
        id: created.id,
        firstName: created.firstName,
        surname: created.surname,
        name: created.fullName,
        username: sharedRecord.username,
        phone: created.phone,
        phoneNumber: created.phoneNumber || created.phone,
        phoneVerified: false,
        email: created.email,
        authEmail: created.authEmail,
        recoveryEmail: created.recoveryEmail || '',
        schoolName: sharedRecord.schoolName || created.schoolName,
        educationLevel: sharedRecord.educationLevel || created.educationLevel,
        graduationYear: sharedRecord.graduationYear || created.graduationYear,
        educationHistory: sharedRecord.educationHistory || created.educationHistory,
        avatarKey: sharedRecord.avatarKey,
        hideOnlineStatus: sharedRecord.hideOnlineStatus,
        isOnline: true,
        lastSeen: 'Online now',
        biometricEnabled: false,
        hasHardwareCredential: false,
        role: created.role,
      },
      stats: getCommunityStats(),
    });
  });

  // Sync a Firebase Email/Password signed-in session (supports multi-device login on any phone)
  app.post('/api/auth/firebase-sync-session', async (req, res) => {
    const body = (req.body || {}) as {
      firebaseIdToken?: string;
      firstName?: string;
      surname?: string;
      name?: string;
      phone?: string;
      authEmail?: string;
      recoveryEmail?: string;
      schoolName?: string;
      educationLevel?: EducationLevel;
      graduationYear?: string;
      educationHistory?: EducationEntry[];
      avatarKey?: string;
    };
    const firebaseIdToken =
      typeof body.firebaseIdToken === 'string' ? body.firebaseIdToken.trim() : '';
    const verifiedFb = await verifyFirebaseEmailAuthToken(firebaseIdToken);
    if (!verifiedFb?.uid) {
      res.status(401).json({ error: 'Invalid Firebase session. Please sign in again.' });
      return;
    }

    const cleanAuthEmail = (body.authEmail || verifiedFb.email || '').trim().toLowerCase();
    const cleanRecovery = (body.recoveryEmail || '').trim().toLowerCase();
    const realRecovery =
      cleanRecovery && !cleanRecovery.endsWith('@schoolstages.org') ? cleanRecovery : '';
    const normPhone = normalizePhone(body.phone || '');

    let account =
      findPublicAccountById(verifiedFb.uid) ||
      (normPhone ? accountsByPhone.get(normPhone) : undefined) ||
      Array.from(accountsByPhone.values()).find(
        (acc) =>
          (acc.authEmail || '').toLowerCase() === cleanAuthEmail ||
          (realRecovery && (acc.recoveryEmail || acc.email || '').toLowerCase() === realRecovery)
      );

    if (!account) {
      const fullName =
        (body.name || `${body.firstName || ''} ${body.surname || ''}`).trim() ||
        'SchoolStage Member';
      const parts = fullName.split(/\s+/).filter(Boolean);
      const firstName = (body.firstName || parts[0] || 'Member').trim();
      const surname = (body.surname || parts.slice(1).join(' ') || '').trim();
      const resolvedPhone = normPhone || '';
      const { salt, hash } = hashSecret(crypto.randomBytes(16).toString('hex'));
      account = {
        id: verifiedFb.uid,
        firstName,
        surname,
        fullName,
        username: generateUniqueUsername(fullName, verifiedFb.uid),
        phone: resolvedPhone,
        normalizedPhone: resolvedPhone,
        phoneNumber: resolvedPhone || undefined,
        phoneVerified: false,
        email: realRecovery || undefined,
        authEmail: cleanAuthEmail,
        recoveryEmail: realRecovery || undefined,
        schoolName: (body.schoolName || '').trim() || undefined,
        educationLevel: body.educationLevel,
        graduationYear: body.graduationYear,
        educationHistory: sanitizeEducationHistory(body.educationHistory),
        avatarKey: body.avatarKey || 'avatar-parent',
        pinSalt: salt,
        pinHash: hash,
        biometricEnabled: false,
        role: 'Public / Parent / Elder',
        createdAt: new Date().toISOString(),
      };
      if (resolvedPhone) {
        accountsByPhone.set(resolvedPhone, account);
      }
      persistAuthAccounts();
    } else {
      if (cleanAuthEmail) account.authEmail = cleanAuthEmail;
      if (realRecovery) {
        account.recoveryEmail = realRecovery;
        account.email = realRecovery;
      }
      if (normPhone && !account.normalizedPhone) {
        account.phone = normPhone;
        account.normalizedPhone = normPhone;
        account.phoneNumber = normPhone;
        accountsByPhone.set(normPhone, account);
      }
      persistAuthAccounts();
    }

    const fingerprintRawId = getPrimaryRawIdForUser(account.id) || account.fingerprintRawId;
    const hasHardwareCredential = Boolean(fingerprintRawId) || userHasHardwareCredential(account.id);
    const sharedRecord = upsertSharedUser({
      id: account.id,
      name: account.fullName,
      username: account.username,
      phone: account.phone,
      email: account.email,
      schoolName: account.schoolName,
      educationLevel: account.educationLevel,
      graduationYear: account.graduationYear,
      educationHistory: account.educationHistory,
      avatarKey: account.avatarKey || body.avatarKey,
      role: account.role,
      accountKind: 'public',
      fingerprintRawId,
      isOnline: true,
      lastSeen: 'Online now',
    });
    broadcastUserPresenceUpdate(account.id);

    const token = createSessionToken(account.id, account.phone || account.authEmail || account.id);
    setSessionCookie(req, res, token);
    res.json({
      token,
      user: {
        id: account.id,
        firstName: account.firstName,
        surname: account.surname,
        name: account.fullName,
        username: sharedRecord.username,
        phone: account.phone,
        phoneNumber: account.phoneNumber || account.phone,
        phoneVerified: Boolean(account.phoneVerified),
        email: account.email,
        authEmail: account.authEmail,
        recoveryEmail: account.recoveryEmail || '',
        schoolName: sharedRecord.schoolName || account.schoolName,
        educationLevel: sharedRecord.educationLevel || account.educationLevel,
        graduationYear: sharedRecord.graduationYear || account.graduationYear,
        educationHistory: sharedRecord.educationHistory || account.educationHistory,
        avatarKey: sharedRecord.avatarKey,
        hideOnlineStatus: sharedRecord.hideOnlineStatus,
        isOnline: sharedRecord.isOnline,
        lastSeen: sharedRecord.lastSeen,
        biometricEnabled: hasHardwareCredential,
        hasHardwareCredential,
        fingerprintRawId,
        role: account.role,
      },
      stats: getCommunityStats(),
    });
  });

  // Login with Phone Number OR Email Address + Password (zero SMS cost)
  app.post('/api/auth/login', (req, res) => {
    const body = (req.body || {}) as {
      identifier?: string;
      email?: string;
      countryCode?: string;
      localDigits?: string;
      phone?: string;
      pin?: string;
      password?: string;
    };
    const rawIdentifier = (body.identifier || body.email || body.phone || '').trim();
    const secret =
      typeof body.password === 'string' && body.password.trim()
        ? body.password.trim()
        : typeof body.pin === 'string'
        ? body.pin.trim()
        : '';

    let account: StoredAccount | undefined;
    if (rawIdentifier.includes('@')) {
      const normalizedEmail = rawIdentifier.toLowerCase();
      account = Array.from(accountsByPhone.values()).find(
        (acc) =>
          (acc.authEmail || '').toLowerCase() === normalizedEmail ||
          (acc.recoveryEmail || '').toLowerCase() === normalizedEmail ||
          (acc.email || '').toLowerCase() === normalizedEmail
      );
    } else {
      const phoneValidation = validateStrictPhoneSubmission({
        countryCode: body.countryCode,
        localDigits: body.localDigits,
        phone: rawIdentifier,
      });
      if (!phoneValidation.valid || !phoneValidation.e164) {
        res.status(400).json({
          error:
            phoneValidation.error ||
            'Enter a valid phone number (e.g. 0821234567) or email address.',
        });
        return;
      }
      account = accountsByPhone.get(phoneValidation.e164);
    }

    if (!account || !secret || !verifySecret(secret, account.pinSalt, account.pinHash)) {
      res.status(401).json({
        error: 'Phone number / email or password did not match. Try again or tap "Forgot Password?".',
      });
      return;
    }

    const fingerprintRawId = getPrimaryRawIdForUser(account.id) || account.fingerprintRawId;
    const hasHardwareCredential = Boolean(fingerprintRawId) || userHasHardwareCredential(account.id);
    account.biometricEnabled = hasHardwareCredential;
    if (fingerprintRawId) {
      account.fingerprintRawId = fingerprintRawId;
    }
    persistAuthAccounts();

    const sharedRecord = upsertSharedUser({
      id: account.id,
      name: account.fullName,
      username: account.username,
      phone: account.phone,
      email: account.email,
      schoolName: account.schoolName,
      educationLevel: account.educationLevel,
      graduationYear: account.graduationYear,
      educationHistory: account.educationHistory,
      avatarKey: account.avatarKey,
      role: account.role,
      accountKind: 'public',
      fingerprintRawId,
      isOnline: true,
      lastSeen: 'Online now',
    });
    broadcastUserPresenceUpdate(account.id);

    const token = createSessionToken(account.id, account.phone || account.authEmail || account.id);
    setSessionCookie(req, res, token);
    res.json({
      token,
      user: {
        id: account.id,
        firstName: account.firstName,
        surname: account.surname,
        name: account.fullName,
        username: sharedRecord.username,
        phone: account.phone,
        phoneNumber: account.phoneNumber || account.phone,
        phoneVerified: Boolean(account.phoneVerified),
        email: account.email,
        authEmail: account.authEmail,
        recoveryEmail: account.recoveryEmail || '',
        schoolName: sharedRecord.schoolName || account.schoolName,
        educationLevel: sharedRecord.educationLevel || account.educationLevel,
        graduationYear: sharedRecord.graduationYear || account.graduationYear,
        educationHistory: sharedRecord.educationHistory || account.educationHistory,
        avatarKey: sharedRecord.avatarKey,
        hideOnlineStatus: sharedRecord.hideOnlineStatus,
        isOnline: sharedRecord.isOnline,
        lastSeen: sharedRecord.lastSeen,
        biometricEnabled: hasHardwareCredential,
        hasHardwareCredential,
        fingerprintRawId,
        role: account.role,
      },
      stats: getCommunityStats(),
    });
  });

  const requireAnyAuth = (req: AuthenticatedOrgRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in first.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const payload = verifyAnySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }

    req.viewerId = payload.sub;
    req.viewerKind = payload.accountKind;

    if (payload.accountKind === 'org') {
      const account = orgAccountsByEmail.get(normalizeEmail(payload.email));
      const orgInfo = account ? findOrganizationByCode(account.organizationCode) : null;
      if (!account || !account.emailVerified || !orgInfo) {
        res.status(401).json({ error: 'Verified organizational account not found.' });
        return;
      }
      req.orgUser = account;
      req.orgInfo = orgInfo;
    } else {
      const publicAcc = findPublicAccountById(payload.sub);
      const shared = getSharedUserById(payload.sub);
      if (!publicAcc && !shared) {
        res.status(401).json({ error: 'User account not found. Please register or sign in again.' });
        return;
      }
    }
    next();
  };

  const requireOrgAuth = (req: AuthenticatedOrgRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Authentication required. Only QR + domain-verified organizations can perform this action.',
      });
      return;
    }
    const token = authHeader.slice(7).trim();
    const payload = verifyAnySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session token. Please log in again.' });
      return;
    }
    if (payload.accountKind !== 'org') {
      res.status(403).json({
        error:
          'Public members can only view, like, and follow Official Pages. Register via a physical Organization QR Code and official domain email to post or reply.',
      });
      return;
    }
    const account = orgAccountsByEmail.get(normalizeEmail(payload.email));
    if (!account || !account.emailVerified) {
      res.status(401).json({ error: 'Verified organizational account not found.' });
      return;
    }
    const orgInfo = findOrganizationByCode(account.organizationCode);
    if (!orgInfo) {
      res.status(403).json({ error: 'Organization is not verified.' });
      return;
    }
    req.viewerId = account.id;
    req.viewerKind = 'org';
    req.orgUser = account;
    req.orgInfo = orgInfo;
    next();
  };

  // =========================================================================
  // Live Online / Offline Presence Endpoints
  // =========================================================================

  app.post('/api/presence/online', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const updated = setUserPresence(viewerId, true);
    if (!updated) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }
    broadcastUserPresenceUpdate(viewerId);
    res.json({
      ok: true,
      isOnline: updated.isOnline,
      lastSeen: updated.lastSeen,
    });
  });

  app.post('/api/presence/offline', (req, res) => {
    let token = '';
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }
    if (!token) {
      let bodyObj: Record<string, unknown> = {};
      if (typeof req.body === 'string') {
        try {
          bodyObj = JSON.parse(req.body) as Record<string, unknown>;
        } catch {
          bodyObj = {};
        }
      } else if (req.body && typeof req.body === 'object') {
        bodyObj = req.body as Record<string, unknown>;
      }
      if (typeof bodyObj.token === 'string') {
        token = bodyObj.token.trim();
      }
    }

    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const payload = verifyAnySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }

    const updated = setUserPresence(payload.sub, false);
    if (updated) {
      broadcastUserPresenceUpdate(payload.sub);
    }
    res.json({
      ok: true,
      isOnline: false,
      lastSeen: updated?.lastSeen || 'Offline',
    });
  });

  // =========================================================================
  // Persistent Cookie Session Restore, Logout & Instant Preview Demo Login
  // =========================================================================

  app.get('/api/auth/session', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = bearer || readSessionCookie(req);
    if (!token) {
      res.status(401).json({ authenticated: false });
      return;
    }

    const payload = verifyAnySessionToken(token);
    if (!payload) {
      clearSessionCookie(req, res);
      res.status(401).json({ authenticated: false });
      return;
    }

    if (payload.accountKind === 'org') {
      const orgAcc = orgAccountsByEmail.get(normalizeEmail(payload.email)) || findOrgAccountById(payload.sub);
      const organization = orgAcc ? findOrganizationByCode(orgAcc.organizationCode) : null;
      if (!orgAcc || !orgAcc.emailVerified || !organization) {
        clearSessionCookie(req, res);
        res.status(401).json({ authenticated: false });
        return;
      }

      upsertSharedUser({
        id: orgAcc.id,
        name: orgAcc.fullName,
        username: orgAcc.username,
        email: orgAcc.normalizedEmail,
        role: orgAcc.role,
        accountKind: 'org',
        schoolName: organization.name,
        fingerprintRawId: getPrimaryRawIdForUser(orgAcc.id) || orgAcc.fingerprintRawId,
        isOnline: true,
        lastSeen: 'Online now',
      });
      broadcastUserPresenceUpdate(orgAcc.id);

      const refreshedToken = createOrgSessionToken(orgAcc);
      setSessionCookie(req, res, refreshedToken);
      res.json({
        authenticated: true,
        accountKind: 'org',
        token: refreshedToken,
        user: serializeOrgAccount(orgAcc),
        organization,
        stats: getCommunityStats(),
      });
      return;
    }

    const publicAcc = findPublicAccountById(payload.sub);
    if (!publicAcc) {
      clearSessionCookie(req, res);
      res.status(401).json({ authenticated: false });
      return;
    }

    const fingerprintRawId = getPrimaryRawIdForUser(publicAcc.id) || publicAcc.fingerprintRawId;
    const hasHardwareCredential = Boolean(fingerprintRawId) || userHasHardwareCredential(publicAcc.id);
    const sharedRecord = upsertSharedUser({
      id: publicAcc.id,
      name: publicAcc.fullName,
      username: publicAcc.username,
      phone: publicAcc.phone,
      email: publicAcc.email,
      schoolName: publicAcc.schoolName,
      educationLevel: publicAcc.educationLevel,
      graduationYear: publicAcc.graduationYear,
      educationHistory: publicAcc.educationHistory,
      avatarKey: publicAcc.avatarKey,
      role: publicAcc.role,
      accountKind: 'public',
      fingerprintRawId,
      isOnline: true,
      lastSeen: 'Online now',
    });
    broadcastUserPresenceUpdate(publicAcc.id);

    const refreshedToken = createSessionToken(publicAcc.id, publicAcc.phone);
    setSessionCookie(req, res, refreshedToken);
    res.json({
      authenticated: true,
      accountKind: 'public',
      token: refreshedToken,
      user: {
        id: publicAcc.id,
        firstName: publicAcc.firstName,
        surname: publicAcc.surname,
        name: publicAcc.fullName,
        username: sharedRecord.username,
        phone: publicAcc.phone,
        email: publicAcc.email,
        schoolName: sharedRecord.schoolName || publicAcc.schoolName,
        educationLevel: sharedRecord.educationLevel || publicAcc.educationLevel,
        graduationYear: sharedRecord.graduationYear || publicAcc.graduationYear,
        educationHistory: sharedRecord.educationHistory || publicAcc.educationHistory,
        avatarKey: sharedRecord.avatarKey,
        hideOnlineStatus: sharedRecord.hideOnlineStatus,
        isOnline: sharedRecord.isOnline,
        lastSeen: sharedRecord.lastSeen,
        biometricEnabled: hasHardwareCredential,
        hasHardwareCredential,
        fingerprintRawId,
        role: publicAcc.role,
      },
      stats: getCommunityStats(),
    });
  });

  // Restore permanent device login after container restart / ephemeral store reset
  app.post('/api/auth/session/restore', (req, res) => {
    const body = (req.body || {}) as {
      userId?: string;
      name?: string;
      firstName?: string;
      surname?: string;
      username?: string;
      phone?: string;
      email?: string;
      schoolName?: string;
      educationLevel?: EducationLevel;
      graduationYear?: string;
      educationHistory?: EducationEntry[];
      avatarKey?: string;
      accountKind?: 'public' | 'org';
      role?: UserRole;
      organizationCode?: string;
      appLockEnabled?: boolean;
    };
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const fullName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!userId || !fullName) {
      res.status(400).json({ error: 'Missing remembered user details.' });
      return;
    }

    const parts = fullName.split(/\s+/).filter(Boolean);
    const resolvedFirstName =
      typeof body.firstName === 'string' && body.firstName.trim()
        ? body.firstName.trim()
        : parts[0] || fullName;
    const resolvedSurname =
      typeof body.surname === 'string' ? body.surname.trim() : parts.slice(1).join(' ');

    if (body.accountKind === 'org' && body.organizationCode) {
      const org = findOrganizationByCode(body.organizationCode);
      const email = normalizeEmail(body.email || '');
      if (org && email) {
        let orgAcc = orgAccountsByEmail.get(email) || findOrgAccountById(userId);
        if (!orgAcc) {
          const { salt, hash } = hashSecret(crypto.randomBytes(12).toString('hex'));
          orgAcc = {
            id: userId,
            fullName,
            firstName: resolvedFirstName,
            surname: resolvedSurname,
            username: body.username || generateUniqueUsername(fullName, userId),
            email,
            normalizedEmail: email,
            organizationCode: org.code,
            organizationName: org.name,
            organizationType: org.type,
            emailVerified: true,
            passwordSalt: salt,
            passwordHash: hash,
            biometricEnabled: false,
            appLockEnabled: Boolean(body.appLockEnabled),
            role: org.type === 'School' ? 'School Admin' : 'Brand / Scout Partner',
            createdAt: new Date().toISOString(),
          };
          orgAccountsByEmail.set(email, orgAcc);
          persistAuthAccounts();
        } else if (typeof body.appLockEnabled === 'boolean') {
          orgAcc.appLockEnabled = body.appLockEnabled;
        }
        upsertSharedUser({
          id: orgAcc.id,
          name: orgAcc.fullName,
          username: orgAcc.username,
          email: orgAcc.normalizedEmail,
          role: orgAcc.role,
          accountKind: 'org',
          schoolName: org.name,
          avatarKey: body.avatarKey || 'avatar-principal',
          isOnline: true,
          lastSeen: 'Online now',
        });
        const token = createOrgSessionToken(orgAcc);
        setSessionCookie(req, res, token);
        res.json({
          authenticated: true,
          accountKind: 'org',
          token,
          user: serializeOrgAccount(orgAcc),
          organization: org,
          stats: getCommunityStats(),
        });
        return;
      }
    }

    const normalizedPhone = body.phone ? normalizePhone(body.phone) : '';
    let publicAcc = findPublicAccountById(userId) || (normalizedPhone ? accountsByPhone.get(normalizedPhone) : undefined);
    const sanitizedEdu = sanitizeEducationHistory(body.educationHistory);
    const primaryEdu = sanitizedEdu[0];
    const resolvedSchool = body.schoolName?.trim() || primaryEdu?.schoolName || undefined;
    const resolvedLevel = body.educationLevel || primaryEdu?.level || undefined;
    const resolvedYear = body.graduationYear?.replace(/\D/g, '').slice(0, 4) || primaryEdu?.year || undefined;

    if (!publicAcc) {
      const { salt, hash } = hashSecret(crypto.randomBytes(12).toString('hex'));
      const fallbackPhone = normalizedPhone || `+2782${String(Math.floor(1000000 + Math.random() * 8999999))}`;
      publicAcc = {
        id: userId,
        firstName: resolvedFirstName,
        surname: resolvedSurname,
        fullName,
        username: body.username || generateUniqueUsername(fullName, userId),
        phone: fallbackPhone,
        normalizedPhone: fallbackPhone,
        email: body.email?.trim() || undefined,
        schoolName: resolvedSchool,
        educationLevel: resolvedLevel,
        graduationYear: resolvedYear,
        educationHistory: sanitizedEdu,
        avatarKey: body.avatarKey || 'avatar-parent',
        pinSalt: salt,
        pinHash: hash,
        biometricEnabled: false,
        appLockEnabled: Boolean(body.appLockEnabled),
        role: body.role || 'Public / Parent / Elder',
        createdAt: new Date().toISOString(),
      };
      accountsByPhone.set(publicAcc.normalizedPhone, publicAcc);
      persistAuthAccounts();
    } else if (typeof body.appLockEnabled === 'boolean') {
      publicAcc.appLockEnabled = body.appLockEnabled;
    }

    const sharedRecord = upsertSharedUser({
      id: publicAcc.id,
      name: publicAcc.fullName,
      username: publicAcc.username,
      phone: publicAcc.phone,
      email: publicAcc.email,
      schoolName: publicAcc.schoolName || resolvedSchool,
      educationLevel: publicAcc.educationLevel || resolvedLevel,
      graduationYear: publicAcc.graduationYear || resolvedYear,
      educationHistory:
        publicAcc.educationHistory && publicAcc.educationHistory.length > 0
          ? publicAcc.educationHistory
          : sanitizedEdu,
      avatarKey: body.avatarKey || publicAcc.avatarKey,
      role: publicAcc.role,
      accountKind: 'public',
      isOnline: true,
      lastSeen: 'Online now',
    });
    broadcastStats();
    broadcastDirectoryUserUpdate(publicAcc.id);

    const token = createSessionToken(publicAcc.id, publicAcc.phone);
    setSessionCookie(req, res, token);
    res.json({
      authenticated: true,
      accountKind: 'public',
      token,
      user: {
        id: publicAcc.id,
        firstName: publicAcc.firstName,
        surname: publicAcc.surname,
        name: publicAcc.fullName,
        username: sharedRecord.username,
        phone: publicAcc.phone,
        email: publicAcc.email,
        schoolName: sharedRecord.schoolName || publicAcc.schoolName,
        educationLevel: sharedRecord.educationLevel || publicAcc.educationLevel,
        graduationYear: sharedRecord.graduationYear || publicAcc.graduationYear,
        educationHistory: sharedRecord.educationHistory || publicAcc.educationHistory,
        avatarKey: sharedRecord.avatarKey,
        hideOnlineStatus: sharedRecord.hideOnlineStatus,
        isOnline: sharedRecord.isOnline,
        lastSeen: sharedRecord.lastSeen,
        biometricEnabled: Boolean(publicAcc.biometricEnabled),
        hasHardwareCredential: Boolean(publicAcc.fingerprintRawId),
        fingerprintRawId: publicAcc.fingerprintRawId,
        role: publicAcc.role,
      },
      stats: getCommunityStats(),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const cookieToken = readSessionCookie(req);
    if (cookieToken && !verifySameOriginForCookieMutation(req)) {
      res.status(403).json({ error: 'Cross-site logout request rejected.' });
      return;
    }
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = bearer || cookieToken;
    if (token) {
      const payload = verifyAnySessionToken(token);
      if (payload?.sub) {
        const updated = setUserPresence(payload.sub, false);
        if (updated) {
          broadcastUserPresenceUpdate(payload.sub);
        }
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/demo-login', (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      res.status(403).json({
        error: 'Demo login shortcuts are disabled in production.',
      });
      return;
    }
    const body = (req.body || {}) as { role?: 'public' | 'school_admin' };
    const demoRole = body.role === 'school_admin' ? 'school_admin' : 'public';

    if (demoRole === 'school_admin') {
      const organization = findOrganizationByCode('SCHOOL123') || VERIFIED_ORGANIZATIONS[0];
      const demoEmail = `admin@${organization.allowedDomains[0]}`;
      let orgAcc = orgAccountsByEmail.get(demoEmail);

      if (!orgAcc) {
        const { salt, hash } = hashSecret('SchoolAdmin123!');
        const demoId = 'demo-school-admin-school123';
        const username = generateUniqueUsername('Principal Nomsa Dlamini', demoId);
        orgAcc = {
          id: demoId,
          fullName: 'Principal Nomsa Dlamini',
          firstName: 'Nomsa',
          surname: 'Dlamini',
          username,
          email: demoEmail,
          normalizedEmail: demoEmail,
          organizationCode: organization.code,
          organizationName: organization.name,
          organizationType: organization.type,
          emailVerified: true,
          passwordSalt: salt,
          passwordHash: hash,
          biometricEnabled: false,
          role: 'School Admin',
          createdAt: new Date().toISOString(),
        };
        orgAccountsByEmail.set(demoEmail, orgAcc);
        persistAuthAccounts();

        const socialDb = getSocialDb();
        socialDb.verifiedSchoolsCount = Math.max(1, socialDb.verifiedSchoolsCount);
        persistSocialDb();
      }

      const sharedRecord = upsertSharedUser({
        id: orgAcc.id,
        name: orgAcc.fullName,
        username: orgAcc.username,
        email: orgAcc.normalizedEmail,
        role: orgAcc.role,
        accountKind: 'org',
        schoolName: organization.name,
        avatarKey: 'avatar-principal',
        isUnder18: false,
        isVerifiedAdult: true,
        isOnline: true,
        lastSeen: 'Online now',
        createdAt: orgAcc.createdAt,
      });
      orgAcc.username = sharedRecord.username;
      persistAuthAccounts();
      broadcastStats();
      broadcastUserPresenceUpdate(orgAcc.id);
      broadcastDirectoryUserUpdate(orgAcc.id);

      const token = createOrgSessionToken(orgAcc);
      setSessionCookie(req, res, token);
      res.json({
        accountKind: 'org',
        token,
        user: serializeOrgAccount(orgAcc),
        organization,
        stats: getCommunityStats(),
      });
      return;
    }

    const demoPhone = normalizePhone('+27820001001');
    let publicAcc = accountsByPhone.get(demoPhone);
    if (!publicAcc) {
      const { salt, hash } = hashSecret('1234');
      const demoId = 'demo-public-member';
      const username = generateUniqueUsername('Thabo Mokoena', demoId);
      publicAcc = {
        id: demoId,
        firstName: 'Thabo',
        surname: 'Mokoena',
        fullName: 'Thabo Mokoena',
        username,
        phone: demoPhone,
        normalizedPhone: demoPhone,
        schoolName: 'Khayelitsha High School',
        avatarKey: 'avatar-parent',
        pinSalt: salt,
        pinHash: hash,
        biometricEnabled: false,
        role: 'Public / Parent / Elder',
        createdAt: new Date().toISOString(),
      };
      accountsByPhone.set(demoPhone, publicAcc);
      persistAuthAccounts();
    }

    const fingerprintRawId = getPrimaryRawIdForUser(publicAcc.id) || publicAcc.fingerprintRawId;
    const hasHardwareCredential = Boolean(fingerprintRawId) || userHasHardwareCredential(publicAcc.id);
    const sharedRecord = upsertSharedUser({
      id: publicAcc.id,
      name: publicAcc.fullName,
      username: publicAcc.username,
      phone: publicAcc.phone,
      email: publicAcc.email,
      schoolName: publicAcc.schoolName,
      avatarKey: publicAcc.avatarKey,
      role: publicAcc.role,
      accountKind: 'public',
      fingerprintRawId,
      isUnder18: false,
      isVerifiedAdult: true,
      isOnline: true,
      lastSeen: 'Online now',
      createdAt: publicAcc.createdAt,
    });
    broadcastStats();
    broadcastUserPresenceUpdate(publicAcc.id);
    broadcastDirectoryUserUpdate(publicAcc.id);

    const token = createSessionToken(publicAcc.id, publicAcc.phone);
    setSessionCookie(req, res, token);
    res.json({
      accountKind: 'public',
      token,
      user: {
        id: publicAcc.id,
        firstName: publicAcc.firstName,
        surname: publicAcc.surname,
        name: publicAcc.fullName,
        username: sharedRecord.username,
        phone: publicAcc.phone,
        email: publicAcc.email,
        schoolName: sharedRecord.schoolName || publicAcc.schoolName,
        avatarKey: sharedRecord.avatarKey,
        hideOnlineStatus: sharedRecord.hideOnlineStatus,
        isOnline: sharedRecord.isOnline,
        lastSeen: sharedRecord.lastSeen,
        biometricEnabled: hasHardwareCredential,
        hasHardwareCredential,
        fingerprintRawId,
        role: publicAcc.role,
      },
      stats: getCommunityStats(),
    });
  });

  // =========================================================================
  // Remembered Device Recognition & Smart PIN/Password Unlock Endpoints
  // =========================================================================

  app.get('/api/auth/device-status', (req, res) => {
    const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    if (!userId) {
      res.json({ exists: false });
      return;
    }

    const publicAcc = findPublicAccountById(userId);
    if (publicAcc) {
      const fingerprintRawId = getPrimaryRawIdForUser(publicAcc.id) || publicAcc.fingerprintRawId;
      const hasFingerprint = Boolean(fingerprintRawId) || userHasHardwareCredential(publicAcc.id);
      res.json({
        exists: true,
        accountKind: 'public',
        hasFingerprint,
        fingerprintRawId,
        registeredFingerprintId: fingerprintRawId,
        pinEnabled: true,
        hasAppLockPassword: Boolean(publicAcc.appLockHash && publicAcc.appLockSalt),
        appLockEnabled: Boolean(publicAcc.appLockEnabled),
      });
      return;
    }

    const orgAcc = findOrgAccountById(userId);
    if (orgAcc && orgAcc.emailVerified) {
      const fingerprintRawId = getPrimaryRawIdForUser(orgAcc.id) || orgAcc.fingerprintRawId;
      const hasFingerprint = Boolean(fingerprintRawId) || userHasHardwareCredential(orgAcc.id);
      res.json({
        exists: true,
        accountKind: 'org',
        hasFingerprint,
        fingerprintRawId,
        registeredFingerprintId: fingerprintRawId,
        pinEnabled: true,
        hasAppLockPassword: Boolean(orgAcc.appLockHash && orgAcc.appLockSalt),
        appLockEnabled: Boolean(orgAcc.appLockEnabled),
      });
      return;
    }

    res.json({ exists: false });
  });

  app.post('/api/auth/app-lock', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as {
      enabled?: unknown;
      lockPassword?: unknown;
    };

    const rawPassword =
      typeof body.lockPassword === 'string' ? body.lockPassword.trim() : '';

    if (rawPassword) {
      if (rawPassword.length < 4 || rawPassword.length > 64) {
        res.status(400).json({
          error:
            'App Lock password must be between 4 and 64 characters (numbers, letters, or mixed).',
        });
        return;
      }
    }

    const publicAcc = findPublicAccountById(viewerId);
    const orgAcc = publicAcc ? null : findOrgAccountById(viewerId);
    const targetAcc = publicAcc || orgAcc;

    if (!targetAcc) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    if (rawPassword) {
      const hashed = hashSecret(rawPassword);
      targetAcc.appLockSalt = hashed.salt;
      targetAcc.appLockHash = hashed.hash;
    }

    if (typeof body.enabled === 'boolean') {
      targetAcc.appLockEnabled = body.enabled;
    } else if (rawPassword) {
      targetAcc.appLockEnabled = true;
    }

    persistAuthAccounts();
    res.json({
      ok: true,
      appLockEnabled: Boolean(targetAcc.appLockEnabled),
      hasAppLockPassword: Boolean(targetAcc.appLockHash && targetAcc.appLockSalt),
    });
  });

  app.post('/api/auth/device-unlock', (req, res) => {
    const body = (req.body || {}) as { userId?: string; secret?: string };
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const secret = typeof body.secret === 'string' ? body.secret.trim() : '';

    if (!userId || !secret) {
      res.status(400).json({ error: 'Please enter your App Lock password to unlock.' });
      return;
    }

    const now = Date.now();
    const attempt = deviceUnlockAttempts.get(userId);
    if (attempt && attempt.lockedUntil > now) {
      const waitSeconds = Math.max(1, Math.ceil((attempt.lockedUntil - now) / 1000));
      res.status(429).json({
        error: `Too many incorrect attempts. Please wait ${waitSeconds}s or use Fingerprint.`,
      });
      return;
    }

    const recordFailedAttempt = () => {
      const current = deviceUnlockAttempts.get(userId);
      const nextCount = current && current.lockedUntil <= now ? current.count + 1 : 1;
      if (nextCount >= 8) {
        deviceUnlockAttempts.set(userId, { count: 0, lockedUntil: now + 60 * 1000 });
      } else {
        deviceUnlockAttempts.set(userId, { count: nextCount, lockedUntil: 0 });
      }
    };

    const publicAcc = findPublicAccountById(userId);
    if (publicAcc) {
      const hasCustomAppLock = Boolean(publicAcc.appLockSalt && publicAcc.appLockHash);
      const matched = hasCustomAppLock
        ? verifySecret(secret, publicAcc.appLockSalt!, publicAcc.appLockHash!)
        : verifySecret(secret, publicAcc.pinSalt, publicAcc.pinHash);
      if (!matched) {
        recordFailedAttempt();
        res.status(401).json({
          error: 'Incorrect App Lock password. Please try again.',
        });
        return;
      }
      deviceUnlockAttempts.delete(userId);

      const fingerprintRawId = getPrimaryRawIdForUser(publicAcc.id) || publicAcc.fingerprintRawId;
      const hasHardwareCredential = Boolean(fingerprintRawId) || userHasHardwareCredential(publicAcc.id);
      publicAcc.biometricEnabled = hasHardwareCredential;
      if (fingerprintRawId) {
        publicAcc.fingerprintRawId = fingerprintRawId;
      }
      persistAuthAccounts();

      const sharedRecord = upsertSharedUser({
        id: publicAcc.id,
        name: publicAcc.fullName,
        username: publicAcc.username,
        phone: publicAcc.phone,
        email: publicAcc.email,
        schoolName: publicAcc.schoolName,
        avatarKey: publicAcc.avatarKey,
        role: publicAcc.role,
        accountKind: 'public',
        fingerprintRawId,
        isOnline: true,
        lastSeen: 'Online now',
      });
      broadcastUserPresenceUpdate(publicAcc.id);

      const token = createSessionToken(publicAcc.id, publicAcc.phone);
      setSessionCookie(req, res, token);
      res.json({
        accountKind: 'public',
        token,
        user: {
          id: publicAcc.id,
          firstName: publicAcc.firstName,
          surname: publicAcc.surname,
          name: publicAcc.fullName,
          username: sharedRecord.username,
          phone: publicAcc.phone,
          email: publicAcc.email,
          schoolName: sharedRecord.schoolName || publicAcc.schoolName,
          avatarKey: sharedRecord.avatarKey,
          hideOnlineStatus: sharedRecord.hideOnlineStatus,
          isOnline: sharedRecord.isOnline,
          lastSeen: sharedRecord.lastSeen,
          biometricEnabled: hasHardwareCredential,
          hasHardwareCredential,
          fingerprintRawId,
          role: publicAcc.role,
        },
        stats: getCommunityStats(),
      });
      return;
    }

    const orgAcc = findOrgAccountById(userId);
    if (orgAcc) {
      const hasCustomAppLock = Boolean(orgAcc.appLockSalt && orgAcc.appLockHash);
      const matched = hasCustomAppLock
        ? verifySecret(secret, orgAcc.appLockSalt!, orgAcc.appLockHash!)
        : verifySecret(secret, orgAcc.passwordSalt, orgAcc.passwordHash);
      if (!orgAcc.emailVerified || !matched) {
        recordFailedAttempt();
        res.status(401).json({ error: 'Incorrect App Lock password. Please try again.' });
        return;
      }
      const organization = findOrganizationByCode(orgAcc.organizationCode);
      if (!organization) {
        res.status(403).json({ error: 'Organization verification inactive.' });
        return;
      }
      deviceUnlockAttempts.delete(userId);

      upsertSharedUser({
        id: orgAcc.id,
        name: orgAcc.fullName,
        username: orgAcc.username,
        email: orgAcc.normalizedEmail,
        role: orgAcc.role,
        accountKind: 'org',
        schoolName: organization.name,
        fingerprintRawId: getPrimaryRawIdForUser(orgAcc.id) || orgAcc.fingerprintRawId,
        isOnline: true,
        lastSeen: 'Online now',
      });
      broadcastUserPresenceUpdate(orgAcc.id);

      const token = createOrgSessionToken(orgAcc);
      setSessionCookie(req, res, token);
      res.json({
        accountKind: 'org',
        token,
        user: serializeOrgAccount(orgAcc),
        organization,
        stats: getCommunityStats(),
      });
      return;
    }

    res.status(404).json({
      notFound: true,
      error: 'Recognized account was not found on the server. Tap "Log Out / Switch Account" to sign in again.',
    });
  });

  // =========================================================================
  // Genuine Hardware Biometric Fingerprint Auth (WebAuthn Platform Authenticator)
  // =========================================================================

  app.get('/api/auth/webauthn/credentials', (req, res) => {
    const rawRpId = typeof req.query.rpId === 'string' ? req.query.rpId : undefined;
    const rpId = resolveRpId(rawRpId, req.headers.host);
    const rawPhone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    const rawUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';

    let targetUserId: string | undefined = rawUserId || undefined;
    if (!targetUserId && rawPhone) {
      const normalized = normalizePhone(rawPhone);
      const account = normalized ? accountsByPhone.get(normalized) : undefined;
      if (account) {
        targetUserId = account.id;
      } else {
        res.json({ credentials: [] });
        return;
      }
    }

    const credentials = listAllowCredentials({ rpId, userId: targetUserId });
    res.json({ credentials });
  });

  app.post('/api/auth/webauthn/register-options', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const viewerKind = req.viewerKind || 'public';
    const body = (req.body || {}) as { rpId?: string };
    const rpId = resolveRpId(body.rpId, req.headers.host);

    if (viewerKind === 'org' && req.orgUser) {
      const challengePayload = issueRegistrationChallenge({
        userId: req.orgUser.id,
        accountKind: 'org',
        userName: req.orgUser.normalizedEmail,
        displayName: req.orgUser.fullName,
        rpId,
      });
      res.json(challengePayload);
      return;
    }

    const publicAcc = findPublicAccountById(viewerId);
    const shared = getSharedUserById(viewerId);
    const displayName = publicAcc?.fullName || shared?.name || 'SchoolStage Member';
    const userName = publicAcc?.phone || shared?.phone || viewerId;

    const challengePayload = issueRegistrationChallenge({
      userId: viewerId,
      accountKind: 'public',
      userName,
      displayName,
      rpId,
    });
    res.json(challengePayload);
  });

  app.post('/api/auth/webauthn/register-verify', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const viewerKind = req.viewerKind || 'public';
    const body = (req.body || {}) as {
      challengeId?: string;
      rpId?: string;
      rawIdBase64?: string;
      credentialId?: string;
      clientDataJSON?: string;
      attestationObject?: string;
      publicKeySpki?: string;
      publicKeyAlgorithm?: number;
      transports?: string[];
    };

    if ((!body.rawIdBase64 && !body.credentialId) || !body.clientDataJSON || !body.attestationObject) {
      res.status(400).json({ error: 'Incomplete WebAuthn registration payload.' });
      return;
    }

    if (userHasHardwareCredential(viewerId)) {
      res.status(409).json({
        error:
          '1 Fingerprint is already registered on this account. Use "Reset / Change Finger" with your password first.',
      });
      return;
    }

    const result = verifyAndStoreRegistration({
      challengeId: body.challengeId,
      rpId: body.rpId,
      hostHeader: req.headers.host,
      rawIdBase64: body.rawIdBase64,
      credentialId: body.credentialId,
      clientDataJSON: body.clientDataJSON,
      attestationObject: body.attestationObject,
      publicKeySpki: body.publicKeySpki,
      publicKeyAlgorithm: body.publicKeyAlgorithm,
      transports: body.transports,
      userId: viewerId,
      accountKind: viewerKind,
    });

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    const rawIdBase64 = result.credential.rawIdBase64;
    const publicAcc = findPublicAccountById(viewerId);
    if (publicAcc) {
      publicAcc.biometricEnabled = true;
      publicAcc.fingerprintRawId = rawIdBase64;
      persistAuthAccounts();
    } else if (req.orgUser) {
      req.orgUser.biometricEnabled = true;
      req.orgUser.fingerprintRawId = rawIdBase64;
      persistAuthAccounts();
    }
    updateUserProfileInDb(viewerId, { fingerprintRawId: rawIdBase64 });

    res.json({
      verified: true,
      credentialId: result.credential.credentialId,
      rawIdBase64,
      fingerprintRawId: rawIdBase64,
      registeredFingerprintId: rawIdBase64,
      publicKeySpkiBase64: result.credential.publicKeySpkiBase64,
      publicKeyAlgorithm: result.credential.algorithm,
      rpId: result.credential.rpId,
      transports: result.credential.transports,
      biometricEnabled: true,
      hasHardwareCredential: true,
    });
  });

  app.post('/api/auth/webauthn/reset', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password.trim() : '';

    if (!password) {
      res.status(400).json({
        error: 'Please enter your saved App Lock or account password to reset your fingerprint.',
      });
      return;
    }

    const now = Date.now();
    const attempt = deviceUnlockAttempts.get(viewerId);
    if (attempt && attempt.lockedUntil > now) {
      const waitSeconds = Math.max(1, Math.ceil((attempt.lockedUntil - now) / 1000));
      res.status(429).json({
        error: `Too many incorrect password attempts. Please wait ${waitSeconds}s before trying again.`,
      });
      return;
    }

    const recordFailedAttempt = () => {
      const current = deviceUnlockAttempts.get(viewerId);
      const nextCount = current && current.lockedUntil <= now ? current.count + 1 : 1;
      if (nextCount >= 8) {
        deviceUnlockAttempts.set(viewerId, { count: 0, lockedUntil: now + 60 * 1000 });
      } else {
        deviceUnlockAttempts.set(viewerId, { count: nextCount, lockedUntil: 0 });
      }
    };

    const publicAcc = findPublicAccountById(viewerId);
    const orgAcc = publicAcc ? null : findOrgAccountById(viewerId);

    if (!publicAcc && !orgAcc) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    let matched = false;
    if (publicAcc) {
      const hasCustomAppLock = Boolean(publicAcc.appLockSalt && publicAcc.appLockHash);
      matched = hasCustomAppLock
        ? verifySecret(password, publicAcc.appLockSalt!, publicAcc.appLockHash!)
        : verifySecret(password, publicAcc.pinSalt, publicAcc.pinHash);
    } else if (orgAcc) {
      const hasCustomAppLock = Boolean(orgAcc.appLockSalt && orgAcc.appLockHash);
      matched = hasCustomAppLock
        ? verifySecret(password, orgAcc.appLockSalt!, orgAcc.appLockHash!)
        : verifySecret(password, orgAcc.passwordSalt, orgAcc.passwordHash);
    }

    if (!matched) {
      recordFailedAttempt();
      res.status(401).json({
        error: 'Incorrect password. Enter your saved App Lock or account password to reset your fingerprint.',
      });
      return;
    }

    deviceUnlockAttempts.delete(viewerId);
    clearCredentialsForUser(viewerId);

    if (publicAcc) {
      publicAcc.biometricEnabled = false;
      publicAcc.fingerprintRawId = undefined;
      persistAuthAccounts();
    } else if (orgAcc) {
      orgAcc.biometricEnabled = false;
      orgAcc.fingerprintRawId = undefined;
      persistAuthAccounts();
    }
    updateUserProfileInDb(viewerId, { fingerprintRawId: '' });

    res.json({
      ok: true,
      biometricEnabled: false,
      hasHardwareCredential: false,
      registeredFingerprintId: '',
    });
  });

  app.post('/api/auth/webauthn/login-options', (req, res) => {
    const body = (req.body || {}) as { phone?: string; rpId?: string; credentialId?: string };
    const rpId = resolveRpId(body.rpId, req.headers.host);
    const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';

    let targetUserId: string | undefined;
    if (body.credentialId) {
      const savedCredential = getCredentialById(body.credentialId);
      if (!savedCredential || savedCredential.rpId.toLowerCase() !== rpId.toLowerCase()) {
        res.status(404).json({
          needsEnrollment: true,
          error: 'This fingerprint credential is not registered for this account or domain.',
        });
        return;
      }
      targetUserId = savedCredential.userId;
    }
    if (rawPhone) {
      const normalized = normalizePhone(rawPhone);
      const account = accountsByPhone.get(normalized);
      if (!account) {
        res.status(404).json({
          needsEnrollment: true,
          error: 'No account found for this cellphone number. Sign up or check your number first.',
        });
        return;
      }
      targetUserId = account.id;
    }

    const challengePayload = issueAuthenticationChallenge({
      rpId,
      userId: targetUserId,
    });
    if (!challengePayload) {
      res.status(404).json({
        needsEnrollment: true,
        error:
          'No hardware fingerprint registered on this device/account yet. Sign in with your 4-digit PIN and tap "Register Fingerprint".',
      });
      return;
    }

    res.json(challengePayload);
  });

  app.post('/api/auth/webauthn/login-verify', (req, res) => {
    const body = (req.body || {}) as {
      challengeId?: string;
      rpId?: string;
      rawIdBase64?: string;
      credentialId?: string;
      clientDataJSON?: string;
      authenticatorData?: string;
      signature?: string;
    };

    if (
      (!body.rawIdBase64 && !body.credentialId) ||
      !body.clientDataJSON ||
      !body.authenticatorData ||
      !body.signature
    ) {
      res.status(400).json({ error: 'Incomplete WebAuthn assertion payload.' });
      return;
    }

    const verification = verifyAuthenticationAssertion({
      challengeId: body.challengeId,
      rpId: body.rpId,
      hostHeader: req.headers.host,
      rawIdBase64: body.rawIdBase64,
      credentialId: body.credentialId,
      clientDataJSON: body.clientDataJSON,
      authenticatorData: body.authenticatorData,
      signature: body.signature,
    });

    if (!verification.ok) {
      res.status(401).json({ error: verification.error });
      return;
    }

    const { userId, accountKind, rawIdBase64 } = verification.credential;

    if (accountKind === 'org') {
      let orgAcc: StoredOrgAccount | undefined;
      for (const acc of orgAccountsByEmail.values()) {
        if (acc.id === userId) {
          orgAcc = acc;
          break;
        }
      }
      if (!orgAcc) {
        res.status(401).json({ error: 'Verified organizational account not found.' });
        return;
      }
      orgAcc.biometricEnabled = true;
      orgAcc.fingerprintRawId = rawIdBase64;
      persistAuthAccounts();
      const organization = findOrganizationByCode(orgAcc.organizationCode);
      if (organization) {
        upsertSharedUser({
          id: orgAcc.id,
          name: orgAcc.fullName,
          username: orgAcc.username,
          email: orgAcc.normalizedEmail,
          role: orgAcc.role,
          accountKind: 'org',
          schoolName: organization.name,
          fingerprintRawId: rawIdBase64,
          isOnline: true,
          lastSeen: 'Online now',
        });
        broadcastUserPresenceUpdate(orgAcc.id);
      }

      const token = createOrgSessionToken(orgAcc);
      setSessionCookie(req, res, token);
      res.json({
        verified: true,
        accountKind: 'org',
        token,
        user: {
          ...serializeOrgAccount(orgAcc),
          biometricEnabled: true,
          hasHardwareCredential: true,
          fingerprintRawId: rawIdBase64,
        },
        organization,
        stats: getCommunityStats(),
      });
      return;
    }

    const publicAcc = findPublicAccountById(userId);
    if (!publicAcc) {
      res.status(401).json({ error: 'Account linked to this fingerprint was not found.' });
      return;
    }
    publicAcc.biometricEnabled = true;
    publicAcc.fingerprintRawId = rawIdBase64;
    persistAuthAccounts();

    const sharedRecord = upsertSharedUser({
      id: publicAcc.id,
      name: publicAcc.fullName,
      username: publicAcc.username,
      phone: publicAcc.phone,
      email: publicAcc.email,
      schoolName: publicAcc.schoolName,
      avatarKey: publicAcc.avatarKey,
      role: publicAcc.role,
      accountKind: 'public',
      fingerprintRawId: rawIdBase64,
      isOnline: true,
      lastSeen: 'Online now',
    });
    broadcastUserPresenceUpdate(publicAcc.id);

    const token = createSessionToken(publicAcc.id, publicAcc.phone);
    setSessionCookie(req, res, token);
    res.json({
      verified: true,
      accountKind: 'public',
      token,
      user: {
        id: publicAcc.id,
        firstName: publicAcc.firstName,
        surname: publicAcc.surname,
        name: publicAcc.fullName,
        username: sharedRecord.username,
        phone: publicAcc.phone,
        email: publicAcc.email,
        schoolName: sharedRecord.schoolName || publicAcc.schoolName,
        avatarKey: sharedRecord.avatarKey,
        hideOnlineStatus: sharedRecord.hideOnlineStatus,
        isOnline: sharedRecord.isOnline,
        lastSeen: sharedRecord.lastSeen,
        biometricEnabled: true,
        hasHardwareCredential: true,
        fingerprintRawId: rawIdBase64,
        role: publicAcc.role,
      },
      stats: getCommunityStats(),
    });
  });

  // Request SMS OTP for Forgotten PIN Recovery or Logging in on Another Phone (never leaks plain-text PIN)
  app.post('/api/auth/request-otp', (req, res) => {
    const body = (req.body || {}) as { phone?: string; purpose?: 'recovery' | 'new-device' };
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const normalizedPhone = normalizePhone(phone);
    if (normalizedPhone.length < 7) {
      res.status(400).json({ error: 'Enter a valid registered cellphone number first.' });
      return;
    }
    if (!accountsByPhone.has(normalizedPhone)) {
      res.status(404).json({ error: 'No registered SchoolStage account found for this cellphone number.' });
      return;
    }

    const otpCode = String(crypto.randomInt(1000, 10000));
    const { salt, hash } = hashSecret(otpCode);
    pendingOtps.set(normalizedPhone, {
      otpHash: `${salt}:${hash}`,
      expiresAt: Date.now() + 5 * 60 * 1000,
      purpose: body.purpose === 'new-device' ? 'new-device' : 'recovery',
    });

    res.json({
      sent: true,
      maskedPhone: normalizedPhone.slice(0, 5) + '••••' + normalizedPhone.slice(-3),
      previewOtp: otpCode,
    });
  });

  // Verify OTP (and optionally set a new encrypted PIN)
  app.post('/api/auth/verify-otp', (req, res) => {
    const body = (req.body || {}) as { phone?: string; otp?: string; newPin?: string };
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
    const newPin = typeof body.newPin === 'string' ? body.newPin.trim() : '';
    const normalizedPhone = normalizePhone(phone);

    const record = pendingOtps.get(normalizedPhone);
    if (!record || Date.now() > record.expiresAt) {
      res.status(400).json({ error: 'OTP expired or not requested. Please request a new SMS code.' });
      return;
    }
    const [salt, expectedHash] = record.otpHash.split(':');
    if (!salt || !expectedHash || !verifySecret(otp, salt, expectedHash)) {
      res.status(401).json({ error: 'Invalid OTP code. Please check the SMS code and try again.' });
      return;
    }
    pendingOtps.delete(normalizedPhone);

    const account = accountsByPhone.get(normalizedPhone);
    if (!account) {
      res.status(404).json({ error: 'Registered account not found.' });
      return;
    }

    if (newPin) {
      if (newPin.length < 4) {
        res.status(400).json({ error: 'New PIN must be at least 4 digits/characters.' });
        return;
      }
      const nextSecret = hashSecret(newPin);
      account.pinSalt = nextSecret.salt;
      account.pinHash = nextSecret.hash;
      persistAuthAccounts();
    }

    const fingerprintRawId = getPrimaryRawIdForUser(account.id) || account.fingerprintRawId;
    const hasHardwareCredential = Boolean(fingerprintRawId) || userHasHardwareCredential(account.id);
    const sharedRecord = upsertSharedUser({
      id: account.id,
      name: account.fullName,
      username: account.username,
      phone: account.phone,
      email: account.email,
      schoolName: account.schoolName,
      avatarKey: account.avatarKey,
      role: account.role,
      accountKind: 'public',
      fingerprintRawId,
      isOnline: true,
      lastSeen: 'Online now',
    });
    broadcastUserPresenceUpdate(account.id);

    const token = createSessionToken(account.id, account.phone);
    setSessionCookie(req, res, token);
    res.json({
      verified: true,
      token,
      user: {
        id: account.id,
        firstName: account.firstName,
        surname: account.surname,
        name: account.fullName,
        username: sharedRecord.username,
        phone: account.phone,
        email: account.email,
        schoolName: sharedRecord.schoolName || account.schoolName,
        avatarKey: sharedRecord.avatarKey,
        hideOnlineStatus: sharedRecord.hideOnlineStatus,
        isOnline: true,
        lastSeen: 'Online now',
        biometricEnabled: hasHardwareCredential,
        hasHardwareCredential,
        fingerprintRawId,
        role: account.role,
      },
      stats: getCommunityStats(),
    });
  });

  // =========================================================================
  // QR-Gated Organizational Auth Routes (/join, /register, /login)
  // & Strictly Secured Official Pages (/api/pages)
  // =========================================================================

  app.get('/api/org/list', (_req, res) => {
    res.json({ organizations: VERIFIED_ORGANIZATIONS });
  });

  app.get('/api/org/lookup', (req, res) => {
    const rawOrg = typeof req.query.org === 'string' ? req.query.org : '';
    const organization = findOrganizationByCode(rawOrg);
    if (!organization) {
      res.status(404).json({ error: 'Invalid or Missing Organization QR Code' });
      return;
    }
    res.json({ organization });
  });

  app.post('/api/org-auth/register/request-otp', (req, res) => {
    const body = (req.body || {}) as {
      orgCode?: string;
      fullName?: string;
      email?: string;
      password?: string;
    };

    const organization = findOrganizationByCode(body.orgCode);
    if (!organization) {
      res.status(404).json({ error: 'Invalid or Missing Organization QR Code' });
      return;
    }

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }

    const domainCheck = validateEmailAgainstOrganization(body.email || '', organization);
    if (!domainCheck.valid) {
      res.status(400).json({ error: domainCheck.error });
      return;
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    if (orgAccountsByEmail.has(domainCheck.normalizedEmail)) {
      res.status(409).json({
        alreadyRegistered: true,
        error: 'This email address is already registered. Duplicate accounts are blocked — please log in instead.',
      });
      return;
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const { salt, hash } = hashSecret(otpCode);
    pendingEmailOtps.set(`register:${domainCheck.normalizedEmail}`, {
      otpSalt: salt,
      otpHash: hash,
      expiresAt: Date.now() + 5 * 60 * 1000,
      purpose: 'register',
      orgCode: organization.code,
      attempts: 0,
    });

    res.json({
      sent: true,
      maskedEmail: maskEmailAddress(domainCheck.normalizedEmail),
      expiresInSeconds: 300,
      previewOtp: otpCode,
    });
  });

  app.post('/api/org-auth/register/verify', (req, res) => {
    const body = (req.body || {}) as {
      orgCode?: string;
      fullName?: string;
      email?: string;
      password?: string;
      otp?: string;
    };

    const organization = findOrganizationByCode(body.orgCode);
    if (!organization) {
      res.status(404).json({ error: 'Invalid or Missing Organization QR Code' });
      return;
    }

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }

    const domainCheck = validateEmailAgainstOrganization(body.email || '', organization);
    if (!domainCheck.valid) {
      res.status(400).json({ error: domainCheck.error });
      return;
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    if (orgAccountsByEmail.has(domainCheck.normalizedEmail)) {
      res.status(409).json({
        alreadyRegistered: true,
        error: 'This email address is already registered. Please log in instead.',
      });
      return;
    }

    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
    const otpKey = `register:${domainCheck.normalizedEmail}`;
    const record = pendingEmailOtps.get(otpKey);

    if (
      !record ||
      record.purpose !== 'register' ||
      record.orgCode !== organization.code ||
      Date.now() > record.expiresAt
    ) {
      res.status(400).json({ error: 'OTP expired or not requested. Please request a fresh verification code.' });
      return;
    }
    if (record.attempts >= 5) {
      pendingEmailOtps.delete(otpKey);
      res.status(429).json({ error: 'Too many invalid OTP attempts. Please request a new verification code.' });
      return;
    }

    if (!otp || !verifySecret(otp, record.otpSalt, record.otpHash)) {
      record.attempts += 1;
      res.status(401).json({ error: 'Invalid verification code. Please check the 6-digit OTP sent to your official email.' });
      return;
    }

    pendingEmailOtps.delete(otpKey);

    const hasExistingSameSchool =
      organization.type === 'School' &&
      Array.from(orgAccountsByEmail.values()).some((a) => a.organizationCode === organization.code);

    const [firstName, ...rest] = fullName.split(/\s+/);
    const surname = rest.join(' ') || 'Member';
    const { salt, hash } = hashSecret(password);
    const orgUserId = `org-user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const resolvedUsername = generateUniqueUsername(fullName, orgUserId);
    const created: StoredOrgAccount = {
      id: orgUserId,
      fullName,
      firstName,
      surname,
      username: resolvedUsername,
      email: domainCheck.normalizedEmail,
      normalizedEmail: domainCheck.normalizedEmail,
      organizationCode: organization.code,
      organizationName: organization.name,
      organizationType: organization.type,
      emailVerified: true,
      passwordSalt: salt,
      passwordHash: hash,
      role: organization.type === 'School' ? 'School Admin' : 'Brand / Scout Partner',
      createdAt: new Date().toISOString(),
    };

    orgAccountsByEmail.set(created.normalizedEmail, created);
    persistAuthAccounts();

    if (organization.type === 'School' && !hasExistingSameSchool) {
      const socialDb = getSocialDb();
      socialDb.verifiedSchoolsCount += 1;
      persistSocialDb();
    }

    const sharedRecord = upsertSharedUser({
      id: created.id,
      name: created.fullName,
      username: created.username,
      email: created.normalizedEmail,
      role: created.role,
      accountKind: 'org',
      schoolName: organization.name,
      avatarKey: organization.type === 'School' ? 'avatar-principal' : 'avatar-brand',
      isUnder18: false,
      isVerifiedAdult: true,
      isOnline: true,
      lastSeen: 'Online now',
      createdAt: created.createdAt,
    });
    created.username = sharedRecord.username;
    persistAuthAccounts();

    broadcastStats();
    broadcastDirectoryUserUpdate(created.id);

    const token = createOrgSessionToken(created);
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: serializeOrgAccount(created),
      organization,
      stats: getCommunityStats(),
    });
  });

  app.post('/api/org-auth/login', (req, res) => {
    const body = (req.body || {}) as { email?: string; password?: string };
    const normalizedEmail = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!isBasicEmailValid(normalizedEmail) || !password) {
      res.status(400).json({ error: 'Please enter your official email address and password.' });
      return;
    }

    const account = orgAccountsByEmail.get(normalizedEmail);
    if (!account || !account.emailVerified || !verifySecret(password, account.passwordSalt, account.passwordHash)) {
      res.status(401).json({ error: 'Invalid official email or password.' });
      return;
    }

    const organization = findOrganizationByCode(account.organizationCode);
    if (!organization) {
      res.status(403).json({ error: 'Organization verification inactive.' });
      return;
    }

    upsertSharedUser({
      id: account.id,
      name: account.fullName,
      username: account.username,
      email: account.normalizedEmail,
      role: account.role,
      accountKind: 'org',
      schoolName: organization.name,
      isOnline: true,
      lastSeen: 'Online now',
    });
    broadcastUserPresenceUpdate(account.id);

    const token = createOrgSessionToken(account);
    setSessionCookie(req, res, token);
    res.json({
      token,
      user: serializeOrgAccount(account),
      organization,
      stats: getCommunityStats(),
    });
  });

  app.post('/api/org-auth/login/request-otp', (req, res) => {
    const body = (req.body || {}) as { email?: string };
    const normalizedEmail = normalizeEmail(body.email);

    if (!isBasicEmailValid(normalizedEmail)) {
      res.status(400).json({ error: 'Please enter a valid registered official email address.' });
      return;
    }

    const account = orgAccountsByEmail.get(normalizedEmail);
    if (!account || !account.emailVerified) {
      res.status(404).json({
        error: 'No verified account found for this official email. Please scan your building QR code at /join to register first.',
      });
      return;
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const magicToken = crypto.randomBytes(24).toString('hex');
    const otpSecret = hashSecret(otpCode);
    const magicSecret = hashSecret(magicToken);

    pendingEmailOtps.set(`login:${normalizedEmail}`, {
      otpSalt: otpSecret.salt,
      otpHash: otpSecret.hash,
      magicTokenSalt: magicSecret.salt,
      magicTokenHash: magicSecret.hash,
      expiresAt: Date.now() + 5 * 60 * 1000,
      purpose: 'login',
      orgCode: account.organizationCode,
      attempts: 0,
    });

    res.json({
      sent: true,
      maskedEmail: maskEmailAddress(normalizedEmail),
      expiresInSeconds: 300,
      previewOtp: otpCode,
      previewMagicToken: magicToken,
    });
  });

  app.post('/api/org-auth/login/verify-otp', (req, res) => {
    const body = (req.body || {}) as { email?: string; otp?: string; magicToken?: string };
    const normalizedEmail = normalizeEmail(body.email);
    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
    const magicToken = typeof body.magicToken === 'string' ? body.magicToken.trim() : '';

    const key = `login:${normalizedEmail}`;
    const record = pendingEmailOtps.get(key);

    if (!record || record.purpose !== 'login' || Date.now() > record.expiresAt) {
      res.status(400).json({ error: 'Magic link or OTP expired. Please request a new sign-in link.' });
      return;
    }

    if (record.attempts >= 5) {
      pendingEmailOtps.delete(key);
      res.status(429).json({ error: 'Too many invalid attempts. Please request a new sign-in link.' });
      return;
    }

    const otpMatches = Boolean(otp) && verifySecret(otp, record.otpSalt, record.otpHash);
    const magicMatches =
      Boolean(magicToken) &&
      Boolean(record.magicTokenSalt) &&
      Boolean(record.magicTokenHash) &&
      verifySecret(magicToken, record.magicTokenSalt!, record.magicTokenHash!);

    if (!otpMatches && !magicMatches) {
      record.attempts += 1;
      res.status(401).json({ error: 'Invalid sign-in code or magic link token.' });
      return;
    }

    pendingEmailOtps.delete(key);

    const account = orgAccountsByEmail.get(normalizedEmail);
    const organization = account ? findOrganizationByCode(account.organizationCode) : null;
    if (!account || !account.emailVerified || !organization) {
      res.status(401).json({ error: 'Verified organizational account not found.' });
      return;
    }

    upsertSharedUser({
      id: account.id,
      name: account.fullName,
      username: account.username,
      email: account.normalizedEmail,
      role: account.role,
      accountKind: 'org',
      schoolName: organization.name,
      isOnline: true,
      lastSeen: 'Online now',
    });
    broadcastUserPresenceUpdate(account.id);

    const token = createOrgSessionToken(account);
    setSessionCookie(req, res, token);
    res.json({
      token,
      user: serializeOrgAccount(account),
      organization,
      stats: getCommunityStats(),
    });
  });

  app.get('/api/org-auth/me', requireOrgAuth, (req: AuthenticatedOrgRequest, res) => {
    res.json({
      user: serializeOrgAccount(req.orgUser!),
      organization: req.orgInfo,
    });
  });

  app.get('/api/dashboard/overview', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const socialDb = getSocialDb();
    res.json({
      authorized: true,
      accountKind: req.viewerKind,
      user: req.orgUser ? serializeOrgAccount(req.orgUser) : { id: req.viewerId, accountKind: 'public' },
      organization: req.orgInfo || null,
      stats: getCommunityStats(),
      headlinesCount: socialDb.headlines.length,
    });
  });

  // =========================================================================
  // Find & Invite Friends, Profile & Real Blocking API (Shared User Database)
  // =========================================================================

  app.get('/api/users/search', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const year = typeof req.query.year === 'string' ? req.query.year : '';
    const mode =
      req.query.mode === 'name' || req.query.mode === 'phone' ? req.query.mode : 'all';
    if (req.viewerId && mode !== 'phone' && query.trim().length >= 2) {
      recordUserRecentSearch(req.viewerId, query);
    }
    const users = searchSharedUsers(query, req.viewerId, mode, year);
    res.json({ users });
  });

  app.get('/api/users/suggested', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const viewer = getSharedUserById(viewerId);
    const suggestedFriends = getSuggestedFriendsBySchool(viewerId);
    res.json({
      schoolName: viewer?.schoolName || '',
      suggestedFriends,
    });
  });

  app.post('/api/users/suggested/dismiss', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as { targetUserId?: unknown };
    const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
    if (!targetUserId || targetUserId === viewerId) {
      res.status(400).json({ error: 'Valid targetUserId is required.' });
      return;
    }
    const dismissedSuggestionIds = dismissSuggestedFriendInDb(viewerId, targetUserId);
    res.json({ ok: true, dismissedSuggestionIds });
  });

  app.post('/api/users/suggested/reset-dismissed', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    clearDismissedSuggestionsInDb(viewerId);
    const suggestedFriends = getSuggestedFriendsBySchool(viewerId);
    res.json({ ok: true, suggestedFriends });
  });

  app.post('/api/users/match-contacts', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const body = (req.body || {}) as { contacts?: unknown };
    if (!Array.isArray(body.contacts)) {
      res.status(400).json({ error: 'contacts array is required.' });
      return;
    }
    const sanitized: IncomingContactInput[] = body.contacts.slice(0, 250).map((item) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        name: typeof obj.name === 'string' ? obj.name : undefined,
        tel: Array.isArray(obj.tel) ? obj.tel.filter((t): t is string => typeof t === 'string') : [],
        email: Array.isArray(obj.email) ? obj.email.filter((e): e is string => typeof e === 'string') : [],
      };
    });

    const result = matchContactsAgainstDatabase(sanitized, req.viewerId);
    res.json(result);
  });

  app.post('/api/users/connect', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as { toUserId?: unknown; message?: unknown };
    const toUserId = typeof body.toUserId === 'string' ? body.toUserId.trim() : '';
    if (!toUserId) {
      res.status(400).json({ error: 'Target user ID is required.' });
      return;
    }
    const result = createOrConnectUsers(viewerId, toUserId);
    if (!result.ok) {
      res.status(result.error.includes('not found') ? 404 : 400).json({ error: result.error });
      return;
    }

    const viewerShared = getSharedUserById(viewerId);
    const customMsg =
      typeof body.message === 'string' && body.message.trim()
        ? body.message.trim().slice(0, 240)
        : `Hi! ${viewerShared?.name || 'A SchoolStage user'} would like to connect on SchoolStage.`;
    const contactRequest = createContactRequestInDb(viewerId, toUserId, customMsg);

    sendToUserSockets(toUserId, {
      type: 'contact-request:new',
      request: contactRequest,
      fromUser: viewerShared ? toDiscoveryUser(viewerShared, toUserId) : undefined,
    });

    res.status(201).json({
      ...result,
      contactRequest,
    });
  });

  app.post('/api/users/profile', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as {
      firstName?: unknown;
      surname?: unknown;
      name?: unknown;
      schoolName?: unknown;
      educationLevel?: unknown;
      phone?: unknown;
      countryCode?: unknown;
      localDigits?: unknown;
      graduationYear?: unknown;
      educationHistory?: unknown;
      hideOnlineStatus?: unknown;
      avatarKey?: unknown;
    };

    const hasPhoneInput =
      typeof body.phone === 'string' || typeof body.localDigits === 'string';
    let nextNormalizedPhone: string | undefined;
    if (hasPhoneInput) {
      const phoneCheck = validateStrictPhoneSubmission({
        countryCode: typeof body.countryCode === 'string' ? body.countryCode : undefined,
        localDigits: typeof body.localDigits === 'string' ? body.localDigits : undefined,
        phone: typeof body.phone === 'string' ? body.phone.trim() : undefined,
      });
      if (!phoneCheck.valid || !phoneCheck.e164) {
        res.status(400).json({
          error:
            phoneCheck.error ||
            'Enter a valid cellphone number in +27XXXXXXXXX format (no leading 0).',
        });
        return;
      }
      nextNormalizedPhone = phoneCheck.e164;

      const existingAccWithPhone = accountsByPhone.get(nextNormalizedPhone);
      const existingSharedWithPhone = findUserByNormalizedPhone(nextNormalizedPhone, viewerId);
      if (
        (existingAccWithPhone && existingAccWithPhone.id !== viewerId) ||
        Boolean(existingSharedWithPhone)
      ) {
        res.status(409).json({
          alreadyRegistered: true,
          normalizedPhone: nextNormalizedPhone,
          error:
            'This phone number already belongs to another SchoolStage member. Please use a different phone number.',
        });
        return;
      }
    }

    const hasEduHistory = Array.isArray(body.educationHistory);
    const sanitizedEduHistory = hasEduHistory
      ? sanitizeEducationHistory(body.educationHistory)
      : undefined;
    const primaryEdu = sanitizedEduHistory?.[0];
    const hasFirstName = typeof body.firstName === 'string';
    const hasSurname = typeof body.surname === 'string';
    const nextFirstName = hasFirstName ? (body.firstName as string).trim().slice(0, 60) : undefined;
    const nextSurname = hasSurname ? (body.surname as string).trim().slice(0, 60) : undefined;
    const nextCombinedFullName =
      hasFirstName || hasSurname
        ? [nextFirstName ?? '', nextSurname ?? ''].filter(Boolean).join(' ').trim().slice(0, 80)
        : typeof body.name === 'string' && body.name.trim()
        ? body.name.trim().slice(0, 80)
        : undefined;
    const hasSchoolName = typeof body.schoolName === 'string';
    const hasEduLevel = typeof body.educationLevel === 'string';
    const hasGradYear = typeof body.graduationYear === 'string';
    const hasHideOnline = typeof body.hideOnlineStatus === 'boolean';
    const hasAvatarKey = typeof body.avatarKey === 'string' && body.avatarKey.trim().length > 0;

    const schoolName = hasSchoolName
      ? (body.schoolName as string).trim().slice(0, 120)
      : primaryEdu?.schoolName;
    const educationLevel = hasEduLevel
      ? (body.educationLevel as EducationLevel)
      : primaryEdu?.level;
    const graduationYear = hasGradYear
      ? (body.graduationYear as string).replace(/\D/g, '').slice(0, 4)
      : primaryEdu?.year;
    const hideOnlineStatus = hasHideOnline ? (body.hideOnlineStatus as boolean) : undefined;
    const avatarKey = hasAvatarKey ? (body.avatarKey as string).trim() : undefined;

    let refreshedToken: string | undefined;
    const publicAcc = findPublicAccountById(viewerId);
    if (publicAcc) {
      if (nextNormalizedPhone && nextNormalizedPhone !== publicAcc.normalizedPhone) {
        accountsByPhone.delete(publicAcc.normalizedPhone);
        publicAcc.phone = nextNormalizedPhone;
        publicAcc.normalizedPhone = nextNormalizedPhone;
        accountsByPhone.set(nextNormalizedPhone, publicAcc);
        refreshedToken = createSessionToken(publicAcc.id, publicAcc.phone);
        setSessionCookie(req, res, refreshedToken);
      }
      if (hasFirstName && nextFirstName) publicAcc.firstName = nextFirstName;
      if (hasSurname && nextSurname !== undefined) publicAcc.surname = nextSurname;
      if (nextCombinedFullName) publicAcc.fullName = nextCombinedFullName;
      if (hasEduHistory) publicAcc.educationHistory = sanitizedEduHistory;
      if (schoolName !== undefined) publicAcc.schoolName = schoolName || undefined;
      if (educationLevel !== undefined) publicAcc.educationLevel = educationLevel || undefined;
      if (graduationYear !== undefined) publicAcc.graduationYear = graduationYear || undefined;
      if (hasAvatarKey) publicAcc.avatarKey = avatarKey;
      persistAuthAccounts();
    }

    const existingShared = getSharedUserById(viewerId);
    let updated = existingShared
      ? updateUserProfileInDb(viewerId, {
          name: nextCombinedFullName || undefined,
          phone: nextNormalizedPhone,
          schoolName: hasSchoolName || primaryEdu ? schoolName : undefined,
          educationLevel,
          graduationYear,
          educationHistory: sanitizedEduHistory,
          hideOnlineStatus,
          avatarKey,
        })
      : undefined;

    if (!updated) {
      updated = upsertSharedUser({
        id: viewerId,
        name: nextCombinedFullName || publicAcc?.fullName || req.orgUser?.fullName || 'SchoolStage Member',
        username: publicAcc?.username || req.orgUser?.username,
        phone: nextNormalizedPhone || publicAcc?.phone,
        email: publicAcc?.email || req.orgUser?.normalizedEmail,
        schoolName: schoolName || undefined,
        educationLevel,
        graduationYear,
        educationHistory: sanitizedEduHistory,
        avatarKey: avatarKey || publicAcc?.avatarKey,
        hideOnlineStatus: hideOnlineStatus ?? false,
        role: publicAcc?.role || req.orgUser?.role || 'Public / Parent / Elder',
        accountKind: req.viewerKind === 'org' ? 'org' : 'public',
        isOnline: true,
        lastSeen: 'Online now',
      });
    }

    if (hasHideOnline) {
      broadcastUserPresenceUpdate(viewerId);
    }
    broadcastDirectoryUserUpdate(viewerId);

    const resolvedParts = updated.name.trim().split(/\s+/).filter(Boolean);
    const respFirstName = nextFirstName || publicAcc?.firstName || resolvedParts[0] || updated.name;
    const respSurname = nextSurname !== undefined ? nextSurname : publicAcc?.surname || resolvedParts.slice(1).join(' ');

    res.json({
      ok: true,
      token: refreshedToken,
      phone: updated.phone,
      schoolName: updated.schoolName || '',
      educationLevel: updated.educationLevel,
      graduationYear: updated.graduationYear || '',
      educationHistory: updated.educationHistory || [],
      hideOnlineStatus: updated.hideOnlineStatus,
      avatarKey: updated.avatarKey,
      user: {
        id: updated.id,
        name: updated.name,
        fullName: updated.name,
        firstName: respFirstName,
        surname: respSurname,
        username: updated.username,
        phone: updated.phone,
        schoolName: updated.schoolName,
        educationLevel: updated.educationLevel,
        graduationYear: updated.graduationYear,
        educationHistory: updated.educationHistory,
        hideOnlineStatus: updated.hideOnlineStatus,
        avatarKey: updated.avatarKey,
      },
    });
  });

  app.get('/api/users/blocked', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const viewer = getSharedUserById(viewerId);
    res.json({
      blockedUsers: getBlockedUsersForViewer(viewerId),
      blockedUserIds: viewer?.blockedUsers || [],
    });
  });

  app.post('/api/users/block', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as { targetUserId?: unknown };
    const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';

    const result = blockUserInDb(viewerId, targetUserId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    const blockedUsers = getBlockedUsersForViewer(viewerId);
    sendToUserSockets(viewerId, {
      type: 'user:blocked',
      blockerId: viewerId,
      targetUserId,
      blockedUserIds: result.blockedUsers,
    });
    sendToUserSockets(targetUserId, {
      type: 'user:blocked',
      blockerId: viewerId,
      targetUserId,
    });

    res.json({
      ok: true,
      blockedUserIds: result.blockedUsers,
      blockedUsers,
    });
  });

  app.post('/api/users/unblock', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as { targetUserId?: unknown };
    const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';

    const result = unblockUserInDb(viewerId, targetUserId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    const blockedUsers = getBlockedUsersForViewer(viewerId);
    const viewerRec = getSharedUserById(viewerId);
    const targetRec = getSharedUserById(targetUserId);

    sendToUserSockets(viewerId, {
      type: 'user:unblocked',
      blockerId: viewerId,
      targetUserId,
      blockedUserIds: result.blockedUsers,
      unblockedUser: targetRec ? toDiscoveryUser(targetRec, viewerId) : undefined,
    });
    sendToUserSockets(targetUserId, {
      type: 'user:unblocked',
      blockerId: viewerId,
      targetUserId,
      unblockedUser: viewerRec ? toDiscoveryUser(viewerRec, targetUserId) : undefined,
    });

    res.json({
      ok: true,
      blockedUserIds: result.blockedUsers,
      blockedUsers,
    });
  });

  // =========================================================================
  // Real-Time Chats, Groups, Contact Requests & 24-Hour Statuses
  // =========================================================================

  app.get('/api/chats', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const viewer = getSharedUserById(viewerId);
    const threads = getPrivateThreadsForUser(viewerId, isBlockedEitherWay);
    const groups = getGroupsForUser(viewerId, isBlockedEitherWay);
    const contactRequests = listContactRequestsForUser(viewerId, isBlockedEitherWay);
    const directoryUsers = listDirectoryForViewer(viewerId);
    const suggestedFriends = getSuggestedFriendsBySchool(viewerId);
    const blockedUsers = getBlockedUsersForViewer(viewerId);

    res.json({
      threads,
      groups,
      contactRequests,
      directoryUsers,
      suggestedFriends,
      blockedUsers,
      blockedUserIds: viewer?.blockedUsers || [],
      acceptedContactIds: viewer?.acceptedContactIds || [],
    });
  });

  app.post('/api/chats/thread', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as { peerUserId?: unknown };
    const peerUserId = typeof body.peerUserId === 'string' ? body.peerUserId.trim() : '';

    if (!peerUserId || peerUserId === viewerId) {
      res.status(400).json({ error: 'Valid recipient user ID is required.' });
      return;
    }
    const peer = getSharedUserById(peerUserId);
    if (!peer) {
      res.status(404).json({ error: 'Recipient user was not found.' });
      return;
    }
    if (isBlockedEitherWay(viewerId, peerUserId)) {
      res.status(403).json({ error: 'Messaging is disabled because one of you has blocked the other.' });
      return;
    }

    const thread = getOrCreatePrivateThread(viewerId, peerUserId);
    const storedThread = findPrivateThreadById(thread.id);
    const peerThread = storedThread
      ? serializePrivateThreadForViewer(storedThread, peerUserId)
      : thread;
    const viewerRec = getSharedUserById(viewerId);
    sendToUserSockets(peerUserId, {
      type: 'chat:thread',
      thread: peerThread,
      peerUser: viewerRec ? toDiscoveryUser(viewerRec, peerUserId) : undefined,
    });

    res.json({
      thread,
      peerUser: toDiscoveryUser(peer, viewerId),
    });
  });

  const buildSanitizedChatMessage = (
    viewerId: string,
    rawBody: Record<string, unknown>
  ): ChatMessage | { error: string } => {
    const sender = getSharedUserById(viewerId);
    const kindRaw = rawBody.kind;
    const kind: ChatMessage['kind'] =
      kindRaw === 'location' ||
      kindRaw === 'voice' ||
      kindRaw === 'image' ||
      kindRaw === 'video' ||
      kindRaw === 'audio'
        ? kindRaw
        : 'text';

    const text = typeof rawBody.text === 'string' ? rawBody.text.trim() : '';
    const mediaUrl = typeof rawBody.mediaUrl === 'string' ? rawBody.mediaUrl.trim() : '';
    const mediaCaption =
      typeof rawBody.mediaCaption === 'string' ? rawBody.mediaCaption.trim() : undefined;
    const fileName = typeof rawBody.fileName === 'string' ? rawBody.fileName.trim() : undefined;

    if (kind === 'text' && !text) {
      return { error: 'Message text cannot be empty.' };
    }
    if ((kind === 'image' || kind === 'video' || kind === 'audio') && !mediaUrl) {
      return { error: 'Media URL or data is required.' };
    }

    const msgId =
      typeof rawBody.id === 'string' && rawBody.id.trim()
        ? rawBody.id.trim()
        : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const forwardedFrom =
      rawBody.isForwarded === true && typeof rawBody.forwardedFrom === 'string' && rawBody.forwardedFrom.trim()
        ? rawBody.forwardedFrom.trim().slice(0, 80)
        : undefined;

    const msg: ChatMessage = {
      id: msgId,
      senderId: viewerId,
      senderName: sender?.name || 'SchoolStage Member',
      senderAvatarKey: sender?.avatarKey || 'avatar-parent',
      kind,
      status: 'sent',
      ...(rawBody.isForwarded === true ? { isForwarded: true } : {}),
      ...(forwardedFrom ? { forwardedFrom } : {}),
      text: text || undefined,
      location:
        kind === 'location' && rawBody.location && typeof rawBody.location === 'object'
          ? (rawBody.location as ChatMessage['location'])
          : undefined,
      voiceNote:
        kind === 'voice' && rawBody.voiceNote && typeof rawBody.voiceNote === 'object'
          ? (rawBody.voiceNote as ChatMessage['voiceNote'])
          : undefined,
      mediaUrl: mediaUrl || undefined,
      mediaCaption,
      fileName,
      timestamp:
        typeof rawBody.timestamp === 'string' && rawBody.timestamp.trim()
          ? rawBody.timestamp.trim()
          : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      readBy: [viewerId],
    };

    return msg;
  };

  app.post('/api/chats/:threadId/messages', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const rawThreadId = (req.params.threadId || '').trim();
    const rawBody =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    let thread = findPrivateThreadById(rawThreadId);
    if (thread && !thread.participantIds.includes(viewerId)) {
      res.status(403).json({ error: 'You are not a participant in this chat thread.' });
      return;
    }
    if (!thread) {
      let inferredPeerId =
        typeof rawBody.peerId === 'string' && rawBody.peerId.trim()
          ? rawBody.peerId.trim()
          : '';
      if (!inferredPeerId) {
        if (rawThreadId.includes('__')) {
          inferredPeerId =
            rawThreadId
              .split('__')
              .map((p) => p.trim())
              .find((p) => p && p !== viewerId) || '';
        } else if (rawThreadId.startsWith('chat-')) {
          inferredPeerId = rawThreadId.slice(5).trim();
        } else if (rawThreadId.includes('_')) {
          if (rawThreadId.startsWith(`${viewerId}_`)) {
            inferredPeerId = rawThreadId.slice(viewerId.length + 1).trim();
          } else if (rawThreadId.endsWith(`_${viewerId}`)) {
            inferredPeerId = rawThreadId.slice(0, -(viewerId.length + 1)).trim();
          } else {
            inferredPeerId =
              rawThreadId
                .split('_')
                .map((p) => p.trim())
                .find((p) => p && p !== viewerId) || '';
          }
        }
      }
      if (inferredPeerId && inferredPeerId !== viewerId) {
        thread = ensurePrivateThreadById(rawThreadId, viewerId, inferredPeerId) || undefined;
      }
    }
    if (!thread) {
      const builtFallback = buildSanitizedChatMessage(viewerId, rawBody);
      if ('error' in builtFallback) {
        res.status(400).json({ error: builtFallback.error });
        return;
      }
      res.json({ ok: true, message: builtFallback, threadId: rawThreadId });
      return;
    }

    const peerId = thread.participantIds.find((id) => id !== viewerId);
    if (!peerId || isBlockedEitherWay(viewerId, peerId)) {
      res.status(403).json({
        error: 'Message blocked. You cannot message or contact this user.',
      });
      return;
    }

    const built = buildSanitizedChatMessage(
      viewerId,
      (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
    );
    if ('error' in built) {
      res.status(400).json({ error: built.error });
      return;
    }

    let updatedThread = appendPrivateMessage(thread.id, built) || thread;
    const senderRec = getSharedUserById(viewerId);
    const peerThreadView = serializePrivateThreadForViewer(updatedThread, peerId);

    const peerSockets = sendToUserSockets(peerId, {
      type: 'chat:message',
      eventId: `evt-${built.id}`,
      scope: 'private',
      targetId: thread.id,
      thread: peerThreadView,
      senderUser: senderRec ? toDiscoveryUser(senderRec, peerId) : undefined,
      message: built,
    });

    if (peerSockets > 0) {
      const deliveredRes = markPrivateThreadDelivered(thread.id, peerId, [built.id]);
      if (deliveredRes && deliveredRes.deliveredMessageIds.length > 0) {
        built.status = 'delivered';
        sendToUserSockets(viewerId, {
          type: 'chat:delivered',
          scope: 'private',
          targetId: thread.id,
          receiverId: peerId,
          messageIds: deliveredRes.deliveredMessageIds,
        });
      }
    }

    const viewerThreadView = serializePrivateThreadForViewer(updatedThread, viewerId);
    sendToUserSockets(viewerId, {
      type: 'chat:message',
      eventId: `evt-${built.id}`,
      scope: 'private',
      targetId: thread.id,
      thread: viewerThreadView,
      senderUser: senderRec ? toDiscoveryUser(senderRec, viewerId) : undefined,
      message: built,
    });

    const previewBody =
      built.kind === 'image'
        ? 'Sent a photo'
        : built.kind === 'video'
        ? 'Sent a video'
        : built.kind === 'audio'
        ? `Shared song: ${built.fileName || 'Audio track'}`
        : built.kind === 'voice'
        ? 'Sent a voice message'
        : built.kind === 'location'
        ? `Shared location: ${built.location?.placeName || 'Map pin'}`
        : built.text || 'New message on SchoolStage';
    void sendFcmWebPushToUsers({
      recipientUserIds: [peerId],
      title: senderRec?.name || built.senderName || 'SchoolStage Message',
      body: previewBody,
      kind: 'message',
      threadId: thread.id,
      tag: `msg-${thread.id}`,
      url: `/?chat=${encodeURIComponent(thread.id)}`,
    });

    res.status(201).json({
      message: built,
      thread: viewerThreadView,
    });
  });

  app.post('/api/push/register', requireAnyAuth, async (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      fcmToken?: unknown;
      firebaseIdToken?: unknown;
    };
    const fcmToken = typeof body.fcmToken === 'string' ? body.fcmToken.trim() : '';
    if (fcmToken.length < 20 || fcmToken.length > 512) {
      res.status(400).json({ error: 'Invalid FCM registration token.' });
      return;
    }

    const userIds = [viewerId];
    if (typeof body.firebaseIdToken === 'string' && body.firebaseIdToken.trim()) {
      const verifiedFbUid = await verifyFirebaseIdTokenUid(body.firebaseIdToken);
      if (verifiedFbUid) {
        userIds.push(verifiedFbUid);
      }
    }

    registerUserFcmToken(userIds, fcmToken);
    res.json({ ok: true });
  });

  app.post('/api/push/notify', requireAnyAuth, async (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      recipientUid?: unknown;
      title?: unknown;
      body?: unknown;
      kind?: unknown;
      threadId?: unknown;
      callId?: unknown;
      callType?: unknown;
      pageId?: unknown;
      tag?: unknown;
      url?: unknown;
    };

    const recipientUid = typeof body.recipientUid === 'string' ? body.recipientUid.trim() : '';
    if (!recipientUid || recipientUid === viewerId || recipientUid.length > 128) {
      res.status(400).json({ error: 'Valid recipientUid is required.' });
      return;
    }
    if (isBlockedEitherWay(viewerId, recipientUid)) {
      res.status(403).json({ error: 'Recipient blocked.' });
      return;
    }

    const kindRaw = typeof body.kind === 'string' ? body.kind : 'message';
    const kind: 'message' | 'call' | 'missed_call' | 'page' =
      kindRaw === 'call' || kindRaw === 'missed_call' || kindRaw === 'page'
        ? kindRaw
        : 'message';

    const result = await sendFcmWebPushToUsers({
      recipientUserIds: [recipientUid],
      title: typeof body.title === 'string' ? body.title.slice(0, 120) : 'SchoolStage',
      body: typeof body.body === 'string' ? body.body.slice(0, 240) : 'New activity on SchoolStage',
      kind,
      threadId: typeof body.threadId === 'string' ? body.threadId.slice(0, 128) : undefined,
      callId: typeof body.callId === 'string' ? body.callId.slice(0, 128) : undefined,
      callType: body.callType === 'video' ? 'video' : 'audio',
      pageId: typeof body.pageId === 'string' ? body.pageId.slice(0, 128) : undefined,
      tag: typeof body.tag === 'string' ? body.tag.slice(0, 120) : undefined,
      url: typeof body.url === 'string' ? body.url.slice(0, 240) : undefined,
    });

    res.json({ ok: true, ...result });
  });

  app.post('/api/chats/:threadId/delivered', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const result = markPrivateThreadDelivered(req.params.threadId, viewerId);
    if (!result) {
      res.json({ ok: true, deliveredMessageIds: [] });
      return;
    }
    const peerId = result.participantIds.find((id) => id !== viewerId);
    if (peerId && result.deliveredMessageIds.length > 0 && !isBlockedEitherWay(viewerId, peerId)) {
      sendToUserSockets(peerId, {
        type: 'chat:delivered',
        scope: 'private',
        targetId: result.thread.id,
        receiverId: viewerId,
        messageIds: result.deliveredMessageIds,
      });
    }
    res.json({
      ok: true,
      deliveredMessageIds: result.deliveredMessageIds,
    });
  });

  app.post('/api/chats/:threadId/read', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const result = markPrivateThreadRead(req.params.threadId, viewerId);
    if (!result) {
      res.json({ ok: true, unreadCount: 0, markedMessageIds: [] });
      return;
    }
    const peerId = result.participantIds.find((id) => id !== viewerId);
    if (peerId && result.markedMessageIds.length > 0 && !isBlockedEitherWay(viewerId, peerId)) {
      sendToUserSockets(peerId, {
        type: 'chat:read',
        scope: 'private',
        targetId: result.thread.id,
        readerId: viewerId,
        messageIds: result.markedMessageIds,
      });
    }
    res.json({
      ok: true,
      thread: result.thread,
      unreadCount: result.thread.unreadCount,
      markedMessageIds: result.markedMessageIds,
    });
  });

  app.post(
    '/api/chats/:threadId/messages/:messageId/delete',
    requireAnyAuth,
    (req: AuthenticatedOrgRequest, res) => {
      const viewerId = req.viewerId!;
      const body = (req.body || {}) as { mode?: unknown };
      const mode = body.mode === 'everyone' ? 'everyone' : 'me';

      if (mode === 'everyone') {
        const result = deletePrivateMessageForEveryone(
          req.params.threadId,
          req.params.messageId,
          viewerId
        );
        if (result === 'forbidden') {
          res.status(403).json({
            error: 'Only the sender can delete a message for everyone.',
          });
          return;
        }
        if (!result) {
          res.status(404).json({ error: 'Message not found.' });
          return;
        }
        const peerId = result.participantIds.find((id) => id !== viewerId);
        if (peerId && !isBlockedEitherWay(viewerId, peerId)) {
          sendToUserSockets(peerId, {
            type: 'chat:message-deleted',
            scope: 'private',
            targetId: req.params.threadId,
            messageId: req.params.messageId,
            mode: 'everyone',
            message: result.message,
          });
        }
        res.json({
          ok: true,
          mode: 'everyone',
          message: result.message,
          thread: serializePrivateThreadForViewer(result.thread, viewerId),
        });
        return;
      }

      const result = deletePrivateMessageForMe(
        req.params.threadId,
        req.params.messageId,
        viewerId
      );
      if (!result) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      res.json({
        ok: true,
        mode: 'me',
        thread: result.thread,
      });
    }
  );

  app.post('/api/chats/:threadId/clear', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const result = clearPrivateThreadForUser(req.params.threadId, viewerId);
    if (!result) {
      res.json({ ok: true, clearedAt: Date.now() });
      return;
    }
    res.json({
      ok: true,
      clearedAt: result.clearedAt,
      thread: result.thread,
    });
  });

  // Cloud Media Storage Upload & Streaming for Chat Photos, Videos & Voice Notes / Music
  app.post('/api/media/upload', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const body = (req.body || {}) as {
      dataUrl?: unknown;
      dataBase64?: unknown;
      mimeType?: unknown;
      fileName?: unknown;
    };

    let resolvedMime =
      typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : '';
    let base64Body = '';

    if (typeof body.dataUrl === 'string' && body.dataUrl.startsWith('data:')) {
      const commaIdx = body.dataUrl.indexOf(',');
      if (commaIdx <= 5) {
        res.status(400).json({ error: 'Invalid media data URL.' });
        return;
      }
      const headerMeta = body.dataUrl.slice(5, commaIdx);
      const mimePart = headerMeta.split(';')[0].trim().toLowerCase();
      if (!resolvedMime) resolvedMime = mimePart;
      base64Body = body.dataUrl.slice(commaIdx + 1).trim();
    } else if (typeof body.dataBase64 === 'string' && body.dataBase64.trim()) {
      base64Body = body.dataBase64.trim();
    } else {
      res.status(400).json({ error: 'Media payload is required.' });
      return;
    }

    const ext = ALLOWED_MEDIA_MIME_TO_EXT[resolvedMime];
    if (!ext) {
      res.status(400).json({
        error: 'Unsupported media format. Upload JPG, PNG, WEBP, GIF, MP4, WEBM, MOV, MP3, WAV, M4A, or OGG.',
      });
      return;
    }

    const buffer = Buffer.from(base64Body, 'base64');
    if (!buffer.length) {
      res.status(400).json({ error: 'Uploaded media file is empty.' });
      return;
    }
    if (buffer.length > 22 * 1024 * 1024) {
      res.status(413).json({ error: 'Media file exceeds the 22 MB cloud upload limit.' });
      return;
    }

    fs.mkdirSync(MEDIA_STORAGE_DIR, { recursive: true });
    const fileId = `ss-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const targetPath = path.resolve(MEDIA_STORAGE_DIR, fileId);
    assertConfinedMediaFile(targetPath);
    fs.writeFileSync(targetPath, buffer);

    res.status(201).json({
      url: `/api/media/${fileId}`,
      fileId,
      mimeType: resolvedMime,
      size: buffer.length,
      kind: resolvedMime.startsWith('video/')
        ? 'video'
        : resolvedMime.startsWith('audio/')
        ? 'audio'
        : 'image',
    });
  });

  app.get('/api/media/:fileId', (req, res) => {
    const rawFileId = typeof req.params.fileId === 'string' ? req.params.fileId.trim() : '';
    if (!/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(rawFileId)) {
      res.status(400).json({ error: 'Invalid media identifier.' });
      return;
    }
    const ext = rawFileId.split('.').pop()?.toLowerCase() || '';
    const mimeType = EXT_TO_MEDIA_MIME[ext];
    if (!mimeType) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    const targetPath = path.resolve(MEDIA_STORAGE_DIR, rawFileId);
    assertConfinedMediaFile(targetPath);
    if (!fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(targetPath);
  });

  app.post('/api/groups', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const viewer = getSharedUserById(viewerId);
    const body = (req.body || {}) as {
      name?: unknown;
      description?: unknown;
      photoUrl?: unknown;
      memberIds?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'Group name is required.' });
      return;
    }
    const rawPhotoUrl = typeof body.photoUrl === 'string' ? body.photoUrl.trim() : '';
    const safePhotoUrl =
      rawPhotoUrl &&
      (rawPhotoUrl.startsWith('/api/media/') ||
        /^https?:\/\//i.test(rawPhotoUrl) ||
        /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(rawPhotoUrl)) &&
      rawPhotoUrl.length <= 512_000
        ? rawPhotoUrl
        : undefined;

    const rawMembers = Array.isArray(body.memberIds)
      ? body.memberIds.filter((id): id is string => typeof id === 'string' && Boolean(id))
      : [];
    const allowedMembers = rawMembers.filter(
      (id) => Boolean(getSharedUserById(id)) && !isBlockedEitherWay(viewerId, id)
    );

    const group = createRealGroup({
      name,
      photoUrl: safePhotoUrl,
      description: typeof body.description === 'string' ? body.description : undefined,
      adminUserId: viewerId,
      adminName: viewer?.name || 'Group Admin',
      schoolName: viewer?.schoolName,
      memberIds: allowedMembers,
    });

    for (const memberId of group.memberIds) {
      sendToUserSockets(memberId, {
        type: 'group:created',
        group,
      });
    }

    res.status(201).json({ group });
  });

  app.post('/api/groups/:groupId/messages', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const group = findGroupById(req.params.groupId);
    if (!group || !group.memberIds.includes(viewerId)) {
      res.status(404).json({ error: 'Group not found or you are not a member.' });
      return;
    }

    const built = buildSanitizedChatMessage(
      viewerId,
      (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
    );
    if ('error' in built) {
      res.status(400).json({ error: built.error });
      return;
    }

    const updatedGroup = appendGroupMessage(group.id, built);
    const eventPayload = {
      type: 'chat:message',
      eventId: `evt-${built.id}`,
      scope: 'group',
      targetId: group.id,
      message: built,
    };

    const pushGroupRecipients: string[] = [];
    for (const memberId of group.memberIds) {
      if (isBlockedEitherWay(viewerId, memberId)) continue;
      sendToUserSockets(memberId, eventPayload);
      if (memberId !== viewerId) {
        pushGroupRecipients.push(memberId);
      }
    }

    if (pushGroupRecipients.length > 0) {
      const previewBody =
        built.kind === 'audio'
          ? `Shared music: ${built.fileName || 'Audio track'}`
          : built.kind === 'image'
          ? 'Sent a photo'
          : built.kind === 'video'
          ? 'Sent a video'
          : built.kind === 'voice'
          ? 'Sent a voice message'
          : built.kind === 'location'
          ? `Shared location: ${built.location?.placeName || 'Map pin'}`
          : built.text || 'New group message';
      void sendFcmWebPushToUsers({
        recipientUserIds: pushGroupRecipients,
        title: `${built.senderName} in ${group.name}`,
        body: previewBody,
        kind: 'message',
        tag: `group-${group.id}`,
        url: '/chats',
      });
    }

    res.status(201).json({
      message: built,
      group: updatedGroup,
    });
  });

  app.post('/api/groups/:groupId/add-member', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const group = findGroupById(req.params.groupId);
    if (!group) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    if (group.adminUserId !== viewerId) {
      res.status(403).json({ error: 'Only the group creator (Admin) can add members.' });
      return;
    }
    const body = (req.body || {}) as { memberId?: unknown };
    const memberId = typeof body.memberId === 'string' ? body.memberId.trim() : '';
    if (!memberId) {
      res.status(400).json({ error: 'Member ID is required.' });
      return;
    }
    const targetUser = getSharedUserById(memberId);
    if (!targetUser) {
      res.status(404).json({ error: 'Member not found on SchoolStage.' });
      return;
    }
    if (isBlockedEitherWay(viewerId, memberId)) {
      res.status(403).json({ error: 'Cannot add this member due to privacy settings.' });
      return;
    }
    const updated = addMemberToGroupDb(group.id, memberId);
    if (!updated) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    for (const mId of updated.memberIds) {
      sendToUserSockets(mId, {
        type: 'group:updated',
        group: updated,
      });
    }
    res.json({ group: updated, addedUser: toDiscoveryUser(targetUser, viewerId) });
  });

  app.post('/api/groups/:groupId/remove-member', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const group = findGroupById(req.params.groupId);
    if (!group) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    if (group.adminUserId !== viewerId) {
      res.status(403).json({ error: 'Only the group creator (Admin) can remove members.' });
      return;
    }
    const body = (req.body || {}) as { memberId?: unknown };
    const memberId = typeof body.memberId === 'string' ? body.memberId.trim() : '';
    if (!memberId || memberId === group.adminUserId) {
      res.status(400).json({ error: 'Invalid member selected.' });
      return;
    }
    const updated = removeMemberFromGroupDb(group.id, memberId);
    if (updated) {
      for (const mId of updated.memberIds) {
        sendToUserSockets(mId, {
          type: 'group:updated',
          group: updated,
        });
      }
      sendToUserSockets(memberId, {
        type: 'group:removed',
        groupId: updated.id,
      });
    }
    res.json({ group: updated });
  });

  app.post('/api/contact-requests/respond', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as { requestId?: unknown; action?: unknown };
    const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : '';
    const action = body.action;

    if (action !== 'accept' && action !== 'decline' && action !== 'block') {
      res.status(400).json({ error: 'Invalid contact request action.' });
      return;
    }

    const socialDb = getSocialDb();
    const request = socialDb.contactRequests.find((r) => r.id === requestId);
    if (!request || request.toUserId !== viewerId) {
      res.status(404).json({ error: 'Contact request not found.' });
      return;
    }

    if (action === 'accept') {
      request.status = 'accepted';
      persistSocialDb();
      addAcceptedContactPair(request.fromUserId, request.toUserId);
      const thread = getOrCreatePrivateThread(request.fromUserId, request.toUserId);
      const viewerRec = getSharedUserById(viewerId);
      const fromRec = getSharedUserById(request.fromUserId);

      sendToUserSockets(request.fromUserId, {
        type: 'chat:thread',
        thread,
        peerUser: viewerRec ? toDiscoveryUser(viewerRec, request.fromUserId) : undefined,
      });
      sendToUserSockets(request.fromUserId, {
        type: 'contact-request:updated',
        request,
      });
      res.json({
        ok: true,
        request,
        thread,
        peerUser: fromRec ? toDiscoveryUser(fromRec, viewerId) : undefined,
      });
      return;
    }

    if (action === 'block') {
      request.status = 'blocked';
      persistSocialDb();
      const blockRes = blockUserInDb(viewerId, request.fromUserId);
      sendToUserSockets(request.fromUserId, {
        type: 'user:blocked',
        blockerId: viewerId,
        targetUserId: request.fromUserId,
      });
      res.json({
        ok: true,
        request,
        blockedUserIds: blockRes.ok ? blockRes.blockedUsers : [],
      });
      return;
    }

    request.status = 'declined';
    persistSocialDb();
    res.json({ ok: true, request });
  });

  app.get('/api/statuses', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const viewer = getSharedUserById(viewerId);
    const statuses = listStatusesForViewer(
      viewerId,
      viewer?.acceptedContactIds || [],
      isBlockedEitherWay
    );
    res.json({ statuses });
  });

  app.post('/api/statuses', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const viewer = getSharedUserById(viewerId);
    const body = (req.body || {}) as {
      kind?: unknown;
      text?: unknown;
      mediaKey?: unknown;
      bgColor?: unknown;
      visibility?: unknown;
    };

    const kind: 'photo' | 'video' | 'text' =
      body.kind === 'photo' || body.kind === 'video' ? body.kind : 'text';
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const mediaKey = typeof body.mediaKey === 'string' ? body.mediaKey.trim() : undefined;
    const bgColor = typeof body.bgColor === 'string' ? body.bgColor.trim() : undefined;
    const visibility: 'Friends only' | 'Public' =
      body.visibility === 'Friends only' ? 'Friends only' : 'Public';

    if (kind === 'text' && !text) {
      res.status(400).json({ error: 'Please write a status message.' });
      return;
    }
    if ((kind === 'photo' || kind === 'video') && !mediaKey) {
      res.status(400).json({ error: 'Please upload a photo or video file for this status.' });
      return;
    }

    const stored = createStatusInDb({
      ownerId: viewerId,
      ownerType: req.viewerKind === 'org' && req.orgInfo?.type === 'School' ? 'school' : 'user',
      ownerName: viewer?.name || req.orgUser?.fullName || 'SchoolStage Member',
      ownerAvatarKey: viewer?.avatarKey || 'avatar-parent',
      schoolName: viewer?.schoolName || req.orgInfo?.name,
      kind,
      text: text || (kind === 'photo' ? 'Shared a photo update' : 'Shared a video update'),
      mediaKey,
      bgColor,
      visibility,
    });

    const clientStatus = toClientStatus(stored, viewerId);

    for (const [sock, meta] of clients) {
      if (sock.readyState !== WebSocket.OPEN || !meta.userId) continue;
      if (isBlockedEitherWay(viewerId, meta.userId)) continue;
      if (visibility === 'Friends only' && meta.userId !== viewerId) {
        const targetRec = getSharedUserById(meta.userId);
        if (!targetRec?.acceptedContactIds.includes(viewerId)) continue;
      }
      sock.send(
        JSON.stringify({
          type: 'status:new',
          status: toClientStatus(stored, meta.userId),
        })
      );
    }

    res.status(201).json({ status: clientStatus });
  });

  app.post('/api/statuses/:statusId/like', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const updated = toggleLikeStatusInDb(req.params.statusId, viewerId);
    if (!updated) {
      res.status(404).json({ error: 'Status not found or expired.' });
      return;
    }
    res.json({ status: updated });
  });

  app.post('/api/statuses/:statusId/seen', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const ok = markStatusSeenInDb(req.params.statusId, viewerId);
    if (!ok) {
      res.status(404).json({ error: 'Status not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/statuses/:statusId/share', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const updated = incrementStatusShareInDb(req.params.statusId, viewerId);
    if (!updated) {
      res.status(404).json({ error: 'Status not found.' });
      return;
    }
    res.json({ status: updated });
  });

  app.delete('/api/statuses/:statusId', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const result = deleteStatusInDb(req.params.statusId, viewerId);
    if (result === 'not_found') {
      res.status(404).json({ error: 'Status not found.' });
      return;
    }
    if (result === 'forbidden') {
      res.status(403).json({ error: 'You can only delete your own status updates.' });
      return;
    }
    const payload = JSON.stringify({ type: 'status:delete', statusId: req.params.statusId });
    for (const [sock] of clients) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // Official School & Company Pages API (/pages)
  // =========================================================================

  app.get('/api/pages', (req, res) => {
    let viewerId = '';
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const payload = verifyAnySessionToken(authHeader.slice(7).trim());
      if (payload) viewerId = payload.sub;
    }
    const socialDb = getSocialDb();
    res.json({
      pages: socialDb.officialPages
        .filter((p) => p.type !== 'Company' && p.pageType !== 'company')
        .map((p) => serializeOfficialPage(p, viewerId)),
    });
  });

  app.get('/api/pages/notifications', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const items = serializePageNotificationsForUser(viewerId);
    const unreadCount = items.filter((i) => !i.read).length;
    res.json({ notifications: items, unreadCount });
  });

  app.post('/api/pages/notifications/read', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const body = (req.body || {}) as { notificationId?: string };
    const targetId = typeof body.notificationId === 'string' ? body.notificationId.trim() : '';

    const socialDb = getSocialDb();
    let changed = false;
    for (const notif of socialDb.pageNotifications) {
      if ((!targetId || notif.id === targetId) && !notif.readByUserIds.includes(viewerId)) {
        notif.readByUserIds.push(viewerId);
        changed = true;
      }
    }
    if (changed) {
      persistSocialDb();
    }

    const items = serializePageNotificationsForUser(viewerId);
    const unreadCount = items.filter((i) => !i.read).length;
    res.json({ ok: true, unreadCount });
  });

  app.post('/api/pages', requireOrgAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const orgUser = req.orgUser;
    const orgInfo = req.orgInfo;
    const sharedUser = getSharedUserById(viewerId);
    const body = (req.body || {}) as {
      name?: string;
      pageType?: OfficialPageCategory;
      institutionCategory?: SchoolInstitutionCategory;
      country?: string;
      provinceCity?: string;
      institutionName?: string;
      departmentName?: string;
      location?: string;
      tagline?: string;
      description?: string;
    };

    if (body.pageType === 'company') {
      res.status(400).json({
        error:
          'Company profile pages are disabled. Businesses can submit opportunities directly to schools using the Send Opportunity to Schools form.',
      });
      return;
    }

    const socialDb = getSocialDb();
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    const pageType: OfficialPageCategory =
      body.pageType === 'university_department' ? 'university_department' : 'school';
    if (
      !orgInfo ||
      (pageType === 'school' && orgInfo.type !== 'School') ||
      (pageType === 'university_department' && orgInfo.type !== 'University / College')
    ) {
      res.status(403).json({ error: 'Only the matching verified institution can create this page type.' });
      return;
    }
    const mappedOrgType: OrganizationType =
      pageType === 'university_department' ? 'University / College' : 'School';
    const institutionCategory: SchoolInstitutionCategory = SCHOOL_INSTITUTION_CATEGORIES.includes(
      body.institutionCategory as SchoolInstitutionCategory
    )
      ? (body.institutionCategory as SchoolInstitutionCategory)
      : pageType === 'university_department'
      ? 'University'
      : 'High School';

    const resolvedName = rawName || orgInfo?.name || '';
    if (!resolvedName) {
      res.status(400).json({ error: 'Please enter a School, TVET, or University name.' });
      return;
    }

    const tagline =
      typeof body.tagline === 'string' && body.tagline.trim()
        ? body.tagline.trim().slice(0, 200)
        : `Official ${institutionCategory} Showcase & Community Hub`;
    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 600)
        : orgInfo?.description ||
          `Official showcase, partnerships, learner highlights, and alumni heritage for ${resolvedName}.`;
    const provinceCity =
      typeof body.provinceCity === 'string' && body.provinceCity.trim()
        ? body.provinceCity.trim().slice(0, 120)
        : typeof body.location === 'string' && body.location.trim()
        ? body.location.trim().slice(0, 120)
        : orgInfo?.location || 'South Africa';
    const location =
      typeof body.location === 'string' && body.location.trim()
        ? body.location.trim().slice(0, 120)
        : provinceCity;
    const country =
      typeof body.country === 'string' && body.country.trim()
        ? body.country.trim().slice(0, 80)
        : 'South Africa';
    const departmentName =
      typeof body.departmentName === 'string' ? body.departmentName.trim().slice(0, 120) : '';
    const institutionName =
      typeof body.institutionName === 'string' && body.institutionName.trim()
        ? body.institutionName.trim().slice(0, 120)
        : resolvedName;

    if (orgInfo && !rawName) {
      const existing = socialDb.officialPages.find((p) => p.organizationCode === orgInfo.code);
      if (existing) {
        existing.tagline = tagline;
        existing.description = description;
        persistSocialDb();
        res.json({ page: serializeOfficialPage(existing, viewerId) });
        return;
      }
    }

    const slug = resolvedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28);
    const code = (
      orgInfo?.code ||
      `${slug.toUpperCase().replace(/-/g, '').slice(0, 8)}${Math.floor(10 + Math.random() * 89)}`
    ).slice(0, 14);
    const created: StoredOfficialPage = {
      id: `page-${slug || 'school'}-${Date.now().toString(36)}`,
      organizationCode: code,
      name: resolvedName.slice(0, 120),
      type: mappedOrgType,
      pageType,
      institutionCategory,
      country,
      provinceCity,
      institutionName,
      departmentName: departmentName || undefined,
      location,
      registrationId: orgInfo?.registrationId || `SS-${code}`,
      allowedDomains: orgInfo?.allowedDomains || [],
      tagline,
      description,
      followersCount: 0,
      followedByUserIds: [viewerId],
      verified: true,
      createdByUid: orgUser?.id || sharedUser?.id || viewerId,
      posts: [],
      tournaments: [],
    };
    socialDb.officialPages.unshift(created);
    persistSocialDb();

    const serialized = serializeOfficialPage(created, viewerId);
    const wsPayload = JSON.stringify({
      type: 'page:follower-updated',
      pageId: created.id,
      followersCount: serialized.followersCount,
    });
    for (const [sock] of clients) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(wsPayload);
      }
    }
    res.status(201).json({ page: serialized });
  });

  app.post('/api/pages/:pageId/follow', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const socialDb = getSocialDb();
    const page = socialDb.officialPages.find((p) => p.id === req.params.pageId);
    if (!page) {
      res.status(404).json({ error: 'Official page not found.' });
      return;
    }

    if (page.followedByUserIds.includes(viewerId)) {
      page.followedByUserIds = page.followedByUserIds.filter((id) => id !== viewerId);
    } else {
      page.followedByUserIds.push(viewerId);
    }
    persistSocialDb();

    const followedByViewer = page.followedByUserIds.includes(viewerId);
    const serialized = serializeOfficialPage(page, viewerId);
    const payload = JSON.stringify({
      type: 'page:follower-updated',
      pageId: page.id,
      followersCount: serialized.followersCount,
    });
    for (const [sock] of clients) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
    res.json({
      followed: followedByViewer,
      followedByCurrentUser: followedByViewer,
      followersCount: serialized.followersCount,
      page: serialized,
    });
  });

  app.post('/api/pages/:pageId/posts', requireOrgAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const orgUser = req.orgUser;
    const sharedUser = getSharedUserById(viewerId);
    const socialDb = getSocialDb();
    const page = socialDb.officialPages.find((p) => p.id === req.params.pageId);
    if (!page) {
      res.status(404).json({ error: 'Official page not found.' });
      return;
    }
    if (!req.orgInfo || req.orgInfo.code !== page.organizationCode) {
      res.status(403).json({ error: 'Only the verified institution that owns this Page can publish.' });
      return;
    }
    if (page.pageType !== 'school' && page.type !== 'School') {
      res.status(403).json({ error: 'Department and Company updates must use the verified Firestore page composer.' });
      return;
    }

    const body = (req.body || {}) as {
      title?: string;
      text?: string;
      categoryTag?: string;
      eventDateTime?: string;
      location?: string;
      targetDepartment?: string;
      applicationUrl?: string;
      mediaType?: 'none' | 'image' | 'video';
      mediaUrl?: string;
      mediaCaption?: string;
    };

    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 160) : '';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
    const mediaType =
      body.mediaType === 'image' || body.mediaType === 'video' ? body.mediaType : 'none';
    const mediaUrl = typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : '';
    const categoryTag: OpportunityPostTag = OPPORTUNITY_POST_TAGS.includes(
      body.categoryTag as OpportunityPostTag
    )
      ? (body.categoryTag as OpportunityPostTag)
      : 'Upcoming School Event / Celebrity Visit';
    const eventDateTime =
      typeof body.eventDateTime === 'string' && body.eventDateTime.trim()
        ? body.eventDateTime.trim().slice(0, 64)
        : undefined;
    const location =
      typeof body.location === 'string' && body.location.trim()
        ? body.location.trim().slice(0, 140)
        : page.location;
    const targetDepartment =
      typeof body.targetDepartment === 'string' && body.targetDepartment.trim()
        ? body.targetDepartment.trim().slice(0, 120)
        : page.departmentName;
    const applicationUrl =
      typeof body.applicationUrl === 'string' && body.applicationUrl.trim()
        ? body.applicationUrl.trim().slice(0, 500)
        : undefined;

    if (!text && !title && mediaType === 'none') {
      res.status(400).json({ error: 'Please write an announcement or attach a picture/video.' });
      return;
    }
    if (mediaType !== 'none' && !mediaUrl) {
      res.status(400).json({ error: 'Please attach a photo or video file or pick a media clip.' });
      return;
    }

    const authorName = orgUser?.fullName || sharedUser?.name || 'Official Page Admin';
    const authorEmail = orgUser?.normalizedEmail || sharedUser?.email || '';
    const nowIso = new Date().toISOString();

    const created: StoredOfficialPagePost = {
      id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pageId: page.id,
      organizationCode: page.organizationCode,
      organizationName: page.name,
      organizationType: page.type,
      pageType: page.pageType,
      institutionName: page.institutionName || page.name,
      departmentName: page.departmentName || targetDepartment,
      categoryTag,
      title: title || `${page.name} · ${categoryTag}`,
      authorName,
      authorEmail,
      text: text || `${page.name} shared an official ${mediaType} update.`,
      eventDateTime,
      location,
      targetDepartment,
      applicationUrl,
      mediaType,
      mediaUrl: mediaType === 'none' ? undefined : mediaUrl,
      mediaCaption: typeof body.mediaCaption === 'string' ? body.mediaCaption.trim() : undefined,
      likedByUserIds: [],
      replies: [],
      createdAt: 'Just now',
      createdAtIso: nowIso,
    };

    page.posts.unshift(created);

    const notifRecord: StoredPagePostNotification = {
      id: `pnotif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pageId: page.id,
      organizationCode: page.organizationCode,
      organizationName: page.name,
      organizationType: page.type,
      pageType: page.pageType,
      departmentName: created.departmentName,
      categoryTag: created.categoryTag,
      title: created.title,
      eventDateTime: created.eventDateTime,
      postId: created.id,
      previewText: created.title ? `${created.title} — ${created.text}` : created.text,
      mediaType: created.mediaType,
      createdAt: 'Just now',
      readByUserIds: [viewerId],
    };
    socialDb.pageNotifications.unshift(notifRecord);
    if (socialDb.pageNotifications.length > 80) socialDb.pageNotifications.length = 80;
    persistSocialDb();

    const serializedPage = serializeOfficialPage(page, viewerId);
    const serializedPost = serializedPage.posts[0];

    const wsPayload = JSON.stringify({
      type: 'page:post-published',
      pageId: page.id,
      organizationCode: page.organizationCode,
      organizationName: page.name,
      organizationType: page.type,
      authorUserId: viewerId,
      notification: {
        id: notifRecord.id,
        pageId: notifRecord.pageId,
        organizationCode: notifRecord.organizationCode,
        organizationName: notifRecord.organizationName,
        organizationType: notifRecord.organizationType,
        pageType: notifRecord.pageType,
        departmentName: notifRecord.departmentName,
        categoryTag: notifRecord.categoryTag,
        title: notifRecord.title,
        eventDateTime: notifRecord.eventDateTime,
        postId: notifRecord.postId,
        previewText: notifRecord.previewText,
        mediaType: notifRecord.mediaType,
        createdAt: notifRecord.createdAt,
        read: false,
      },
      post: serializedPost,
    });
    for (const [sock] of clients) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(wsPayload);
      }
    }

    res.status(201).json({
      post: serializedPost,
      page: serializedPage,
    });
  });

  app.post('/api/pages/:pageId/posts/:postId/reply', requireOrgAuth, (req: AuthenticatedOrgRequest, res) => {
    const orgUser = req.orgUser!;
    const orgInfo = req.orgInfo!;
    const socialDb = getSocialDb();
    const page = socialDb.officialPages.find((p) => p.id === req.params.pageId);
    const post = page?.posts.find((item) => item.id === req.params.postId);
    if (!page || !post) {
      res.status(404).json({ error: 'Official post not found.' });
      return;
    }

    const body = (req.body || {}) as { text?: string };
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Reply text cannot be empty.' });
      return;
    }

    const reply: OfficialPageReply = {
      id: `opr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorName: orgUser.fullName,
      authorEmail: orgUser.normalizedEmail,
      organizationCode: orgInfo.code,
      organizationName: orgInfo.name,
      text,
      createdAt: 'Just now',
    };
    post.replies.push(reply);
    persistSocialDb();

    res.status(201).json({
      reply,
      page: serializeOfficialPage(page, orgUser.id),
    });
  });

  app.post('/api/pages/:pageId/posts/:postId/like', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const socialDb = getSocialDb();
    const page = socialDb.officialPages.find((p) => p.id === req.params.pageId);
    const post = page?.posts.find((item) => item.id === req.params.postId);
    if (!page || !post) {
      res.status(404).json({ error: 'Official post not found.' });
      return;
    }

    if (post.likedByUserIds.includes(viewerId)) {
      post.likedByUserIds = post.likedByUserIds.filter((id) => id !== viewerId);
    } else {
      post.likedByUserIds.push(viewerId);
    }
    persistSocialDb();

    const likedByViewer = post.likedByUserIds.includes(viewerId);
    res.json({
      liked: likedByViewer,
      likedByCurrentUser: likedByViewer,
      likesCount: post.likedByUserIds.length,
      page: serializeOfficialPage(page, viewerId),
    });
  });

  // =========================================================================
  // School Showcase, Private Coordinator Outreach & Opportunity Offers API
  // =========================================================================

  const isCoordinatorForSchoolPage = (
    req: AuthenticatedOrgRequest,
    schoolPage: StoredOfficialPage
  ): boolean => {
    const viewerId = req.viewerId || '';
    const orgUser = req.orgUser;
    const orgInfo = req.orgInfo;
    const sharedUser = viewerId ? getSharedUserById(viewerId) : undefined;
    if (orgUser && orgInfo && orgInfo.type === 'School') {
      if (
        orgInfo.code === schoolPage.organizationCode ||
        orgInfo.name.trim().toLowerCase() === schoolPage.name.trim().toLowerCase()
      ) {
        return true;
      }
    }
    if (orgUser?.role === 'School Admin' || orgUser?.role === 'Platform Moderator') {
      return true;
    }
    if (sharedUser?.role === 'School Admin' || sharedUser?.role === 'Platform Moderator') {
      return true;
    }
    if (
      sharedUser?.accountKind === 'org' &&
      sharedUser?.schoolName &&
      sharedUser.schoolName.trim().toLowerCase() === schoolPage.name.trim().toLowerCase()
    ) {
      return true;
    }
    if (viewerId && schoolPage.createdByUid && schoolPage.createdByUid === viewerId) {
      return true;
    }
    return false;
  };

  // Lightweight form endpoint allowing Companies to contact Schools directly without creating a Company Profile
  app.post('/api/schools/opportunity-offer', (req, res) => {
    const body = (req.body || {}) as {
      schoolIds?: string[];
      companyName?: string;
      industryType?: string;
      contactPerson?: string;
      contactEmailOrPhone?: string;
      opportunityType?: string;
      targetGrades?: string;
      learnerSpots?: number;
      startDate?: string;
      endDate?: string;
      notes?: string;
    };

    const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
    const contactPerson = typeof body.contactPerson === 'string' ? body.contactPerson.trim() : '';
    const contactEmailOrPhone =
      typeof body.contactEmailOrPhone === 'string' ? body.contactEmailOrPhone.trim() : '';
    const opportunityType =
      typeof body.opportunityType === 'string' ? body.opportunityType.trim() : '';
    const startDate = typeof body.startDate === 'string' ? body.startDate.trim() : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : '';
    const rawSchoolIds = Array.isArray(body.schoolIds)
      ? body.schoolIds.map((id) => String(id).trim()).filter(Boolean)
      : [];

    if (rawSchoolIds.length === 0) {
      res.status(400).json({ error: 'Please select at least one target school.' });
      return;
    }
    if (!companyName || !contactPerson || !contactEmailOrPhone || !opportunityType) {
      res.status(400).json({
        error: 'Company Name, Contact Person, Contact Details, and Opportunity Type are required.',
      });
      return;
    }

    const socialDb = getSocialDb();
    const matchedSchools = socialDb.officialPages.filter(
      (p) => rawSchoolIds.includes(p.id) && p.type !== 'Company' && p.pageType !== 'company'
    );
    if (matchedSchools.length === 0) {
      res.status(404).json({ error: 'No matching target schools were found.' });
      return;
    }

    const spots = Math.max(1, Math.trunc(Number(body.learnerSpots) || 10));
    const createdOffers = matchedSchools.map((schoolPage) =>
      createSchoolOutreachApplication({
        schoolId: schoolPage.id,
        schoolName: schoolPage.name,
        companyName,
        industryType:
          typeof body.industryType === 'string' ? body.industryType.trim() : 'Corporate Partner',
        contactPerson,
        contactEmailOrPhone,
        opportunityType,
        targetGrades:
          typeof body.targetGrades === 'string' && body.targetGrades.trim()
            ? body.targetGrades.trim()
            : 'All Grades',
        notes: typeof body.notes === 'string' ? body.notes.trim() : '',
        status: 'Pending Response',
        source: 'company_offer',
        learnerSpots: spots,
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      })
    );

    res.status(201).json({
      submittedCount: createdOffers.length,
      schoolNames: matchedSchools.map((s) => s.name),
      applications: createdOffers,
    });
  });

  app.get('/api/schools/:schoolId/showcase', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const fakeReq = { headers: authHeader ? { authorization: authHeader } : {} } as AuthenticatedOrgRequest;
    if (authHeader.startsWith('Bearer ')) {
      const payload = verifyAnySessionToken(authHeader.slice(7).trim());
      if (payload) {
        fakeReq.viewerId = payload.sub;
        if (payload.accountKind === 'org' && payload.email) {
          const orgAcc = orgAccountsByEmail.get(payload.email);
          if (orgAcc) {
            fakeReq.orgUser = orgAcc;
            fakeReq.orgInfo = findOrganizationByCode(orgAcc.organizationCode) || undefined;
          }
        }
      }
    }

    const socialDb = getSocialDb();
    const schoolPage = socialDb.officialPages.find(
      (p) => p.id === req.params.schoolId && p.type !== 'Company' && p.pageType !== 'company'
    );
    if (!schoolPage) {
      res.status(404).json({ error: 'School showcase not found.' });
      return;
    }

    const isCoordinator = isCoordinatorForSchoolPage(fakeReq, schoolPage);
    const activePartnerships = getPublicSchoolPartnerships(schoolPage.id);

    if (!isCoordinator) {
      res.json({
        schoolId: schoolPage.id,
        isCoordinator: false,
        partnerships: activePartnerships,
        tournaments: schoolPage.tournaments || [],
      });
      return;
    }

    const allPartnerships = getSchoolPartnershipsForCoordinator(schoolPage.id);
    const archivedPartnerships = allPartnerships.filter((p) => p.status === 'archived');
    const outreachApplications = getSchoolOutreachApplications(schoolPage.id);
    const partnershipInterests = getSchoolPartnershipInterests(schoolPage.id);

    res.json({
      schoolId: schoolPage.id,
      isCoordinator: true,
      partnerships: activePartnerships,
      archivedPartnerships,
      outreachApplications,
      partnershipInterests,
      tournaments: schoolPage.tournaments || [],
    });
  });

  app.post('/api/schools/:schoolId/outreach', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const socialDb = getSocialDb();
    const schoolPage = socialDb.officialPages.find((p) => p.id === req.params.schoolId);
    if (!schoolPage) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    if (!isCoordinatorForSchoolPage(req, schoolPage)) {
      res.status(403).json({
        error: 'Only Verified School Coordinators for this school can log outreach records.',
      });
      return;
    }

    const body = (req.body || {}) as {
      companyName?: string;
      industryType?: string;
      contactPerson?: string;
      contactEmailOrPhone?: string;
      opportunityType?: string;
      targetGrades?: string;
      dateApproached?: string;
      notes?: string;
      status?: OutreachApplicationStatus;
    };

    const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
    const opportunityType =
      typeof body.opportunityType === 'string' ? body.opportunityType.trim() : '';
    if (!companyName || !opportunityType) {
      res.status(400).json({ error: 'Company Name and Opportunity Type are required.' });
      return;
    }

    const status: OutreachApplicationStatus = OUTREACH_APPLICATION_STATUSES.includes(
      body.status as OutreachApplicationStatus
    )
      ? (body.status as OutreachApplicationStatus)
      : 'Pending Response';

    const created = createSchoolOutreachApplication({
      schoolId: schoolPage.id,
      schoolName: schoolPage.name,
      companyName,
      industryType: typeof body.industryType === 'string' ? body.industryType : 'Industry Partner',
      contactPerson: typeof body.contactPerson === 'string' ? body.contactPerson : '',
      contactEmailOrPhone:
        typeof body.contactEmailOrPhone === 'string' ? body.contactEmailOrPhone : '',
      opportunityType,
      targetGrades: typeof body.targetGrades === 'string' ? body.targetGrades : 'All Grades',
      dateApproached: typeof body.dateApproached === 'string' ? body.dateApproached : undefined,
      notes: typeof body.notes === 'string' ? body.notes : '',
      status,
      source: 'coordinator_outreach',
    });

    res.status(201).json({ application: created });
  });

  app.patch(
    '/api/schools/:schoolId/outreach/:appId',
    requireAnyAuth,
    (req: AuthenticatedOrgRequest, res) => {
      const socialDb = getSocialDb();
      const schoolPage = socialDb.officialPages.find((p) => p.id === req.params.schoolId);
      if (!schoolPage) {
        res.status(404).json({ error: 'School not found.' });
        return;
      }
      if (!isCoordinatorForSchoolPage(req, schoolPage)) {
        res.status(403).json({
          error: 'Only Verified School Coordinators can update outreach applications.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const status =
        typeof body.status === 'string' &&
        OUTREACH_APPLICATION_STATUSES.includes(body.status as OutreachApplicationStatus)
          ? (body.status as OutreachApplicationStatus)
          : undefined;

      const updated = updateSchoolOutreachApplication(schoolPage.id, req.params.appId, {
        ...(typeof body.companyName === 'string' ? { companyName: body.companyName } : {}),
        ...(typeof body.industryType === 'string' ? { industryType: body.industryType } : {}),
        ...(typeof body.contactPerson === 'string' ? { contactPerson: body.contactPerson } : {}),
        ...(typeof body.contactEmailOrPhone === 'string'
          ? { contactEmailOrPhone: body.contactEmailOrPhone }
          : {}),
        ...(typeof body.opportunityType === 'string'
          ? { opportunityType: body.opportunityType }
          : {}),
        ...(typeof body.targetGrades === 'string' ? { targetGrades: body.targetGrades } : {}),
        ...(typeof body.dateApproached === 'string' ? { dateApproached: body.dateApproached } : {}),
        ...(typeof body.notes === 'string' ? { notes: body.notes } : {}),
        ...(status ? { status } : {}),
      });

      if (!updated) {
        res.status(404).json({ error: 'Outreach application not found.' });
        return;
      }
      res.json({ application: updated });
    }
  );

  app.post(
    '/api/schools/:schoolId/outreach/:appId/approve',
    requireAnyAuth,
    (req: AuthenticatedOrgRequest, res) => {
      const viewerId = req.viewerId!;
      const socialDb = getSocialDb();
      const schoolPage = socialDb.officialPages.find((p) => p.id === req.params.schoolId);
      if (!schoolPage) {
        res.status(404).json({ error: 'School not found.' });
        return;
      }
      if (!isCoordinatorForSchoolPage(req, schoolPage)) {
        res.status(403).json({
          error: 'Only Verified School Coordinators can approve and publish partnerships.',
        });
        return;
      }

      const body = (req.body || {}) as {
        learnerSpots?: number;
        startDate?: string;
        endDate?: string;
      };
      const learnerSpots = Math.max(1, Math.trunc(Number(body.learnerSpots) || 0));
      const startDate = typeof body.startDate === 'string' ? body.startDate.trim() : '';
      const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : '';

      if (!learnerSpots || !startDate || !endDate) {
        res.status(400).json({
          error: 'Learner Spots, Start Date, and End Date (Valid Until) are required to publish.',
        });
        return;
      }

      const sharedUser = getSharedUserById(viewerId);
      const approvedByName = req.orgUser?.fullName || sharedUser?.name || 'School Coordinator';
      const approvedByAvatarKey = sharedUser?.avatarKey || 'avatar-parent';

      const result = approveSchoolOutreachAndPublish({
        schoolId: schoolPage.id,
        appId: req.params.appId,
        learnerSpots,
        startDate,
        endDate,
        approvedById: viewerId,
        approvedByName,
        approvedByAvatarKey,
      });

      if (!result) {
        res.status(404).json({ error: 'Outreach application not found.' });
        return;
      }

      if (result.group && result.groupMessage) {
        const wsPayload = JSON.stringify({
          type: 'group:message',
          groupId: result.group.id,
          message: result.groupMessage,
        });
        for (const [sock, meta] of clients) {
          if (
            sock.readyState === WebSocket.OPEN &&
            result.group.memberIds.includes(meta.userId)
          ) {
            sock.send(wsPayload);
          }
        }
      }

      res.json(result);
    }
  );

  app.post('/api/schools/:schoolId/partnerships/:partnershipId/interest', (req, res) => {
    const socialDb = getSocialDb();
    const schoolPage = socialDb.officialPages.find((p) => p.id === req.params.schoolId);
    if (!schoolPage) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    const partnership = getPublicSchoolPartnerships(schoolPage.id).find(
      (p) => p.id === req.params.partnershipId
    );
    if (!partnership) {
      res.status(404).json({ error: 'Active school partnership not found or has expired.' });
      return;
    }

    const body = (req.body || {}) as {
      learnerName?: string;
      grade?: string;
      guardianName?: string;
      guardianPhone?: string;
      notes?: string;
      consentConfirmed?: boolean;
    };

    const learnerName = typeof body.learnerName === 'string' ? body.learnerName.trim() : '';
    const grade = typeof body.grade === 'string' ? body.grade.trim() : '';
    const guardianName = typeof body.guardianName === 'string' ? body.guardianName.trim() : '';
    const guardianPhone = typeof body.guardianPhone === 'string' ? body.guardianPhone.trim() : '';

    if (!learnerName || !grade || !guardianName || !guardianPhone || !body.consentConfirmed) {
      res.status(400).json({
        error:
          'Learner Name, Grade, Parent/Guardian Name, Contact Phone, and Parent Consent confirmation are required.',
      });
      return;
    }

    const created = submitSchoolPartnershipInterest({
      schoolId: schoolPage.id,
      partnershipId: partnership.id,
      companyName: partnership.companyName,
      learnerName,
      grade,
      guardianName,
      guardianPhone,
      notes: typeof body.notes === 'string' ? body.notes : undefined,
    });

    res.status(201).json({ interest: created });
  });

  // =========================================================================
  // Young Star Talent Pages & School Accountability API (/api/young-stars)
  // =========================================================================

  app.get('/api/young-stars', (req, res) => {
    let viewerId = '';
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const payload = verifyAnySessionToken(authHeader.slice(7).trim());
      if (payload) viewerId = payload.sub;
    }
    const schoolIdFilter =
      typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';
    const socialDb = getSocialDb();
    const list = socialDb.youngStarPages
      .filter((star) => !schoolIdFilter || star.schoolId === schoolIdFilter)
      .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''))
      .map((star) => serializeYoungStarPage(star, viewerId));
    res.json({ youngStars: list });
  });

  app.post('/api/young-stars', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const orgUser = req.orgUser;
    const sharedUser = getSharedUserById(viewerId);
    const body = (req.body || {}) as {
      learnerName?: string;
      ageOrGrade?: string;
      talentCategory?: string;
      headline?: string;
      bio?: string;
      achievements?: string;
      mediaType?: 'none' | 'image' | 'video';
      mediaUrl?: string;
      mediaCaption?: string;
      schoolId?: string;
      schoolName?: string;
      province?: string;
      areaOrTownship?: string;
      creatorRelation?: string;
      guardianSchoolConsentConfirmed?: boolean;
    };

    const learnerName =
      typeof body.learnerName === 'string' ? body.learnerName.trim().slice(0, 100) : '';
    const ageOrGrade =
      typeof body.ageOrGrade === 'string' ? body.ageOrGrade.trim().slice(0, 40) : '';
    const schoolName =
      typeof body.schoolName === 'string' ? body.schoolName.trim().slice(0, 120) : '';
    const province =
      typeof body.province === 'string' ? body.province.trim().slice(0, 60) : '';
    const areaOrTownship =
      typeof body.areaOrTownship === 'string' ? body.areaOrTownship.trim().slice(0, 100) : '';
    const headline =
      typeof body.headline === 'string' ? body.headline.trim().slice(0, 160) : '';
    const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 1500) : '';
    const achievements =
      typeof body.achievements === 'string' ? body.achievements.trim().slice(0, 600) : '';

    if (learnerName.length < 2) {
      res.status(400).json({ error: "Please enter the learner's full name." });
      return;
    }
    if (!ageOrGrade) {
      res.status(400).json({ error: "Please enter the learner's Age or Grade (e.g. Age 14 · Grade 9)." });
      return;
    }
    if (
      !YOUNG_STAR_TALENT_CATEGORIES.includes(body.talentCategory as YoungStarTalentCategory)
    ) {
      res.status(400).json({ error: 'Please select a valid Talent Category.' });
      return;
    }
    if (schoolName.length < 2 || province.length < 2 || areaOrTownship.length < 2) {
      res.status(400).json({
        error: 'Mandatory School Link required: please enter the exact School Name, Province, and Area/Township.',
      });
      return;
    }
    if (body.guardianSchoolConsentConfirmed !== true) {
      res.status(400).json({
        error: 'Guardian or School awareness consent confirmation is required before publishing a Young Star Page.',
      });
      return;
    }

    const talentCategory = body.talentCategory as YoungStarTalentCategory;
    const creatorRelation: YoungStarCreatorRelation = YOUNG_STAR_CREATOR_RELATIONS.includes(
      body.creatorRelation as YoungStarCreatorRelation
    )
      ? (body.creatorRelation as YoungStarCreatorRelation)
      : 'Parent / Guardian';

    const socialDb = getSocialDb();
    const schoolNameLower = schoolName.toLowerCase();
    let linkedSchool =
      (typeof body.schoolId === 'string' && body.schoolId.trim()
        ? socialDb.officialPages.find((p) => p.id === body.schoolId!.trim())
        : undefined) ||
      socialDb.officialPages.find(
        (p) =>
          (p.pageType === 'school' || p.type === 'School') &&
          p.name.trim().toLowerCase() === schoolNameLower
      );

    // Ensure every Young Star Page always links directly to an active School Official Page
    if (!linkedSchool) {
      const slug = schoolName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 28);
      const code = `${slug.toUpperCase().replace(/-/g, '').slice(0, 8)}${Math.floor(
        10 + Math.random() * 89
      )}`.slice(0, 14);
      linkedSchool = {
        id: `page-school-${slug || 'sa'}-${Date.now().toString(36)}`,
        organizationCode: code,
        name: schoolName,
        type: 'School',
        pageType: 'school',
        institutionName: schoolName,
        location: `${areaOrTownship}, ${province}`,
        registrationId: `SCHOOL-PENDING-${code}`,
        allowedDomains: [],
        tagline: `Official School Accountability & Rising Stars Hub · ${areaOrTownship}`,
        description: `Linked SchoolStage page for ${schoolName} (${areaOrTownship}, ${province}). School principals and teachers can verify nominated Young Stars here.`,
        followersCount: 0,
        followedByUserIds: [viewerId],
        verified: false,
        createdByUid: orgUser?.id || sharedUser?.id || viewerId,
        posts: [],
      };
      socialDb.officialPages.unshift(linkedSchool);
    }

    const creatorName = orgUser?.fullName || sharedUser?.name || 'SchoolStage Member';
    const mediaType =
      body.mediaType === 'image' || body.mediaType === 'video' ? body.mediaType : 'none';
    const mediaUrl =
      mediaType !== 'none' && typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : undefined;
    const nowIso = new Date().toISOString();

    const createdStar: StoredYoungStarPage = {
      id: `star-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      learnerName,
      ageOrGrade,
      talentCategory,
      headline: headline || `${learnerName} — ${talentCategory} Rising Star`,
      bio:
        bio ||
        `${learnerName} (${ageOrGrade}) is a gifted ${talentCategory} learner at ${linkedSchool.name} in ${areaOrTownship}, ${province}.`,
      achievements: achievements || undefined,
      mediaType,
      mediaUrl,
      mediaCaption:
        typeof body.mediaCaption === 'string' && body.mediaCaption.trim()
          ? body.mediaCaption.trim().slice(0, 160)
          : undefined,
      schoolId: linkedSchool.id,
      schoolName: linkedSchool.name,
      province,
      areaOrTownship,
      creatorUid: viewerId,
      creatorName,
      creatorRelation,
      guardianSchoolConsentConfirmed: true,
      verificationStatus: 'awaiting_school_verification',
      championsCount: 1,
      championedByUserIds: [viewerId],
      verificationRequestsCount: 1,
      verificationRequestedByUserIds: [viewerId],
      inquiries: [],
      createdAt: 'Just now',
      createdAtIso: nowIso,
    };

    socialDb.youngStarPages.unshift(createdStar);

    // Notify the linked school's principal/coordinator and followers
    const notifRecord: StoredPagePostNotification = {
      id: `pnotif-ys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pageId: linkedSchool.id,
      organizationCode: linkedSchool.organizationCode,
      organizationName: linkedSchool.name,
      organizationType: 'School',
      pageType: 'school',
      categoryTag: 'Student Achievement / Company Sponsorship',
      title: `Awaiting School Verification: ${learnerName} (${talentCategory})`,
      postId: createdStar.id,
      previewText: `${creatorName} (${creatorRelation}) created a Young Star Talent Page for ${learnerName} (${ageOrGrade}) linked to ${linkedSchool.name}. Principal/teacher verification requested.`,
      mediaType: 'none',
      createdAt: 'Just now',
      readByUserIds: [],
    };
    socialDb.pageNotifications.unshift(notifRecord);
    if (socialDb.pageNotifications.length > 80) socialDb.pageNotifications.length = 80;
    persistSocialDb();

    const serializedStar = serializeYoungStarPage(createdStar, viewerId);
    const serializedSchool = serializeOfficialPage(linkedSchool, viewerId);

    res.status(201).json({
      youngStar: serializedStar,
      linkedSchool: serializedSchool,
    });
  });

  app.post('/api/young-stars/:starId/champion', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const socialDb = getSocialDb();
    const star = socialDb.youngStarPages.find((s) => s.id === req.params.starId);
    if (!star) {
      res.status(404).json({ error: 'Young Star Page not found.' });
      return;
    }

    if (!Array.isArray(star.championedByUserIds)) star.championedByUserIds = [];
    if (star.championedByUserIds.includes(viewerId)) {
      star.championedByUserIds = star.championedByUserIds.filter((id) => id !== viewerId);
      star.championsCount = Math.max(0, (star.championsCount || 1) - 1);
    } else {
      star.championedByUserIds.push(viewerId);
      star.championsCount = (star.championsCount || 0) + 1;
    }
    persistSocialDb();

    res.json({ youngStar: serializeYoungStarPage(star, viewerId) });
  });

  app.post(
    '/api/young-stars/:starId/request-verification',
    requireAnyAuth,
    (req: AuthenticatedOrgRequest, res) => {
      const viewerId = req.viewerId!;
      const socialDb = getSocialDb();
      const star = socialDb.youngStarPages.find((s) => s.id === req.params.starId);
      if (!star) {
        res.status(404).json({ error: 'Young Star Page not found.' });
        return;
      }
      if (star.verificationStatus !== 'awaiting_school_verification') {
        res.status(400).json({ error: 'This Young Star has already been verified by their school.' });
        return;
      }
      if (!Array.isArray(star.verificationRequestedByUserIds)) {
        star.verificationRequestedByUserIds = [];
      }
      if (star.verificationRequestedByUserIds.includes(viewerId)) {
        res.json({
          alreadyRequested: true,
          youngStar: serializeYoungStarPage(star, viewerId),
        });
        return;
      }

      star.verificationRequestedByUserIds.push(viewerId);
      star.verificationRequestsCount = (star.verificationRequestsCount || 0) + 1;
      persistSocialDb();

      res.json({
        alreadyRequested: false,
        youngStar: serializeYoungStarPage(star, viewerId),
      });
    }
  );

  app.post('/api/young-stars/:starId/verify', requireAnyAuth, (req: AuthenticatedOrgRequest, res) => {
    const viewerId = req.viewerId!;
    const orgUser = req.orgUser;
    const sharedUser = getSharedUserById(viewerId);
    const isAuthorizedVerifier =
      Boolean(orgUser && orgUser.organizationType === 'School') ||
      sharedUser?.role === 'School Admin' ||
      sharedUser?.role === 'Platform Moderator';

    if (!isAuthorizedVerifier) {
      res.status(403).json({
        error:
          'Only a verified School Principal, Teacher, or School Coordinator can confirm a learner’s enrollment and talent.',
      });
      return;
    }

    const socialDb = getSocialDb();
    const star = socialDb.youngStarPages.find((s) => s.id === req.params.starId);
    if (!star) {
      res.status(404).json({ error: 'Young Star Page not found.' });
      return;
    }
    if (star.verificationStatus === 'escalated_to_doe') {
      res.status(400).json({ error: 'This Young Star is already escalated to the Department of Education.' });
      return;
    }

    const verifierName = orgUser?.fullName || sharedUser?.name || 'Verified School Principal';
    const verifierRole = orgUser?.organizationName
      ? `School Coordinator · ${orgUser.organizationName}`
      : `Verified School Official · ${star.schoolName}`;

    star.verificationStatus = 'verified_by_school';
    star.verifiedByName = verifierName;
    star.verifiedByRole = verifierRole;
    star.verifiedAt = 'Just now';
    persistSocialDb();

    res.json({ youngStar: serializeYoungStarPage(star, viewerId) });
  });

  app.post(
    '/api/young-stars/:starId/escalate-doe',
    requireAnyAuth,
    (req: AuthenticatedOrgRequest, res) => {
      const viewerId = req.viewerId!;
      const orgUser = req.orgUser;
      const sharedUser = getSharedUserById(viewerId);
      const isAuthorizedEscalator =
        Boolean(orgUser && orgUser.organizationType === 'School') ||
        sharedUser?.role === 'School Admin' ||
        sharedUser?.role === 'Platform Moderator';

      if (!isAuthorizedEscalator) {
        res.status(403).json({
          error:
            'Only a verified School Principal, Coordinator, or Platform Moderator can escalate a verified learner to the Department of Education.',
        });
        return;
      }

      const socialDb = getSocialDb();
      const star = socialDb.youngStarPages.find((s) => s.id === req.params.starId);
      if (!star) {
        res.status(404).json({ error: 'Young Star Page not found.' });
        return;
      }
      if (star.verificationStatus === 'awaiting_school_verification') {
        res.status(400).json({
          error: 'The linked school must verify the learner before escalating to the Department of Education.',
        });
        return;
      }

      const body = (req.body || {}) as { districtNote?: string };
      const provCodeMap: Record<string, string> = {
        'Western Cape': 'WCED',
        Gauteng: 'GDE',
        'KwaZulu-Natal': 'KZNDOE',
        'Eastern Cape': 'ECDOE',
        Limpopo: 'LDOE',
        Mpumalanga: 'MDOE',
        'North West': 'NWED',
        'Free State': 'FSDOE',
        'Northern Cape': 'NCDOE',
      };
      const prefix = provCodeMap[star.province] || 'DBE';
      const refNum = `${prefix}-YS-${new Date().getFullYear()}-${String(
        Math.floor(100 + Math.random() * 899)
      )}`;

      star.verificationStatus = 'escalated_to_doe';
      star.doeReferenceNumber = refNum;
      star.doeEscalatedAt = 'Just now';
      star.doeDistrictOrProvince =
        typeof body.districtNote === 'string' && body.districtNote.trim()
          ? body.districtNote.trim().slice(0, 120)
          : `${star.province} Dept. of Education · ${star.areaOrTownship} District`;
      persistSocialDb();

      res.json({ youngStar: serializeYoungStarPage(star, viewerId) });
    }
  );

  app.post(
    '/api/young-stars/:starId/inquiries',
    requireAnyAuth,
    (req: AuthenticatedOrgRequest, res) => {
      const viewerId = req.viewerId!;
      const orgUser = req.orgUser;
      const sharedUser = getSharedUserById(viewerId);
      const socialDb = getSocialDb();
      const star = socialDb.youngStarPages.find((s) => s.id === req.params.starId);
      if (!star) {
        res.status(404).json({ error: 'Young Star Page not found.' });
        return;
      }

      const body = (req.body || {}) as {
        inquiryType?: string;
        senderOrganization?: string;
        message?: string;
      };
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 800) : '';
      if (message.length < 8) {
        res.status(400).json({
          error: 'Please write a brief message explaining your sponsorship, scouting, or mentorship offer.',
        });
        return;
      }

      const validTypes: YoungStarInquiryType[] = [
        'Sponsorship',
        'Scouting / Trials',
        'Mentorship',
        'Equipment / Bursary',
      ];
      const inquiryType: YoungStarInquiryType = validTypes.includes(
        body.inquiryType as YoungStarInquiryType
      )
        ? (body.inquiryType as YoungStarInquiryType)
        : 'Sponsorship';

      const inquiry: YoungStarInquiry = {
        id: `ysinq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        inquiryType,
        senderName: orgUser?.fullName || sharedUser?.name || 'SchoolStage Partner',
        senderOrganization:
          (typeof body.senderOrganization === 'string' && body.senderOrganization.trim().slice(0, 100)) ||
          orgUser?.organizationName ||
          undefined,
        message,
        routedTo: `Verified School Coordinator (${star.schoolName}) & Parent/Guardian`,
        createdAt: 'Just now',
      };

      if (!Array.isArray(star.inquiries)) star.inquiries = [];
      star.inquiries.unshift(inquiry);
      if (star.inquiries.length > 30) star.inquiries.length = 30;
      persistSocialDb();

      res.status(201).json({
        inquiry,
        youngStar: serializeYoungStarPage(star, viewerId),
      });
    }
  );

  app.get('/api/headlines', (_req, res) => {
    res.json({ headlines: getSocialDb().headlines });
  });

  app.post('/api/headlines', (req, res) => {
    const body = req.body as Partial<HeadlineNewsItem> | undefined;
    if (!body || typeof body.headline !== 'string' || !body.headline.trim()) {
      res.status(400).json({ error: 'Headline text is required.' });
      return;
    }
    const created = publishHeadlineRecord({
      id: body.id || `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category:
        body.category === 'Celebrity Visit' ||
        body.category === 'School Activity' ||
        body.category === 'Government Partnership' ||
        body.category === 'SABC & Programs' ||
        body.category === 'Big Brand & Private' ||
        body.category === 'Declined / Refused'
          ? body.category
          : 'School Activity',
      headline: body.headline.trim(),
      details: typeof body.details === 'string' ? body.details : '',
      schoolId: typeof body.schoolId === 'string' ? body.schoolId : undefined,
      schoolName: typeof body.schoolName === 'string' ? body.schoolName : undefined,
      partnerOrGuest: typeof body.partnerOrGuest === 'string' ? body.partnerOrGuest : undefined,
      entityKind:
        body.entityKind === 'Government Department' ||
        body.entityKind === 'Celebrity' ||
        body.entityKind === 'SABC / Media' ||
        body.entityKind === 'Big Brand' ||
        body.entityKind === 'Private Company' ||
        body.entityKind === 'School'
          ? body.entityKind
          : undefined,
      responseStatus:
        body.responseStatus === 'agreed' ||
        body.responseStatus === 'declined' ||
        body.responseStatus === 'refused-publication'
          ? body.responseStatus
          : undefined,
      eventDate: typeof body.eventDate === 'string' ? body.eventDate : undefined,
      postedBy: typeof body.postedBy === 'string' ? body.postedBy : 'SchoolStage News Desk',
      createdAt: 'Just now',
      isLivePinned: Boolean(body.isLivePinned),
    });
    res.status(201).json({ headline: created });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 25 * 1024 * 1024,
  });

  wss.on('connection', (ws) => {
    clients.set(ws, {
      clientId: `cli-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: '',
      userName: '',
    });

    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'headlines:sync', headlines: getSocialDb().headlines }));
      ws.send(JSON.stringify({ type: 'stats:sync', stats: getCommunityStats() }));
    }

    ws.on('message', (raw) => {
      let data: IncomingWsPayload;
      try {
        data = JSON.parse(raw.toString()) as IncomingWsPayload;
      } catch {
        return;
      }

      const senderMeta = clients.get(ws);
      if (!senderMeta) return;

      if (data.type === 'register') {
        const token = typeof data.token === 'string' ? data.token.trim() : '';
        const payload = token ? verifyAnySessionToken(token) : null;
        if (!payload) {
          senderMeta.userId = '';
          senderMeta.userName = '';
          return;
        }
        const shared = getSharedUserById(payload.sub);
        senderMeta.userId = payload.sub;
        senderMeta.userName = shared?.name || '';
        if (typeof data.clientId === 'string' && data.clientId) {
          senderMeta.clientId = data.clientId;
        }
        setUserPresence(payload.sub, true);
        broadcastUserPresenceUpdate(payload.sub);
        return;
      }

      if (!senderMeta.userId) {
        return;
      }

      if (!rememberEventId(data.eventId)) {
        return;
      }

      if (data.type === 'headline:publish' && data.headline) {
        publishHeadlineRecord(data.headline, ws);
        return;
      }

      if (data.type === 'chat:typing') {
        const targetId =
          typeof data.threadId === 'string' && data.threadId
            ? data.threadId
            : typeof data.targetId === 'string'
            ? data.targetId
            : '';
        const status: TypingActivityStatus =
          data.status === 'typing' || data.status === 'recording' ? data.status : null;
        if (!targetId) return;
        const thread = findPrivateThreadById(targetId);
        if (!thread || !thread.participantIds.includes(senderMeta.userId)) return;
        const peerId = thread.participantIds.find((id) => id !== senderMeta.userId);
        if (!peerId || isBlockedEitherWay(senderMeta.userId, peerId)) return;
        sendToUserSockets(
          peerId,
          {
            type: 'chat:typing',
            threadId: targetId,
            targetId,
            fromUserId: senderMeta.userId,
            userId: senderMeta.userId,
            status,
            updatedAt: status ? Date.now() : null,
          },
          ws
        );
        return;
      }

      if (data.type === 'chat:message') {
        const scope = data.scope === 'group' ? 'group' : 'private';
        const targetId = typeof data.targetId === 'string' ? data.targetId : '';
        if (!targetId || !data.message || typeof data.message !== 'object') return;

        if (scope === 'private') {
          const thread = findPrivateThreadById(targetId);
          if (!thread || !thread.participantIds.includes(senderMeta.userId)) return;
          const peerId = thread.participantIds.find((id) => id !== senderMeta.userId);
          if (!peerId || isBlockedEitherWay(senderMeta.userId, peerId)) return;
          const serialized = JSON.stringify(data);
          sendToUserSockets(peerId, JSON.parse(serialized), ws);
        } else {
          const group = findGroupById(targetId);
          if (!group || !group.memberIds.includes(senderMeta.userId)) return;
          for (const memberId of group.memberIds) {
            if (isBlockedEitherWay(senderMeta.userId, memberId)) continue;
            sendToUserSockets(memberId, data, ws);
          }
        }
        return;
      }

      if (
        data.type === 'call:offer' ||
        data.type === 'call:answer' ||
        data.type === 'call:ice' ||
        data.type === 'call:reject' ||
        data.type === 'call:hangup'
      ) {
        const targetUserId = typeof data.toUserId === 'string' ? data.toUserId : '';
        if (targetUserId && isBlockedEitherWay(senderMeta.userId, targetUserId)) {
          if (data.type === 'call:offer' && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'call:peer-unavailable',
                callId: data.callId,
              })
            );
          }
          return;
        }

        const safePayload = {
          ...data,
          fromUserId: senderMeta.userId,
        };
        const serialized = JSON.stringify(safePayload);
        let delivered = 0;

        for (const [sock, meta] of clients) {
          if (sock === ws || sock.readyState !== WebSocket.OPEN || !meta.userId) continue;
          if (isBlockedEitherWay(senderMeta.userId, meta.userId)) continue;
          const matchesTarget =
            (targetUserId && meta.userId === targetUserId) ||
            (data.targetType === 'group' &&
              typeof data.targetId === 'string' &&
              Boolean(findGroupById(data.targetId)?.memberIds.includes(meta.userId)));
          if (matchesTarget) {
            sock.send(serialized);
            delivered += 1;
          }
        }

        if (data.type === 'call:offer' && delivered === 0) {
          const callType = data.callType === 'video' ? 'video' : 'audio';
          const callerName =
            typeof data.fromName === 'string' && data.fromName.trim()
              ? data.fromName.trim()
              : senderMeta.userName || 'SchoolStage Contact';
          const targetThreadId =
            data.targetType === 'private' && typeof data.targetId === 'string'
              ? data.targetId
              : '';
          const pushRecipients = targetUserId
            ? [targetUserId]
            : data.targetType === 'group' && typeof data.targetId === 'string'
            ? (findGroupById(data.targetId)?.memberIds || []).filter(
                (uid) => uid !== senderMeta.userId && !isBlockedEitherWay(senderMeta.userId, uid)
              )
            : [];
          if (pushRecipients.length > 0) {
            void sendFcmWebPushToUsers({
              recipientUserIds: pushRecipients,
              title: `Incoming SchoolStage Call from ${callerName}`,
              body: `${callType === 'video' ? 'Video' : 'Voice'} call · Tap to Answer or Decline`,
              kind: 'call',
              callId: typeof data.callId === 'string' ? data.callId : undefined,
              callType,
              threadId: targetThreadId || undefined,
              tag: typeof data.callId === 'string' ? data.callId : 'schoolstage-call',
              url: `/?call=${encodeURIComponent(String(data.callId || ''))}${
                targetThreadId ? `&chat=${encodeURIComponent(targetThreadId)}` : ''
              }`,
            });
          }
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'call:peer-unavailable',
                callId: data.callId,
              })
            );
          }
        }
      }
    });

    ws.on('close', () => {
      const closingMeta = clients.get(ws);
      clients.delete(ws);
      if (closingMeta?.userId && countOpenSocketsForUser(closingMeta.userId) === 0) {
        setUserPresence(closingMeta.userId, false);
        broadcastUserPresenceUpdate(closingMeta.userId);
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const patched = result.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* Vite HMR WebSocket disabled */'
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;'
            )
            .replace(
              'else throw new SendBeforeConnectError("invoke was called before connect");',
              'else return;'
            );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.status(200).send(patched);
          return;
        }
      } catch {
        // Fall through to default Vite middleware
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SchoolStage server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SchoolStage server:', err);
  process.exit(1);
});
