import { normalizePhonePlus27 } from './phone';

/**
 * Minimal shape accepted by canonical identity & deduplication helpers.
 * Compatible with DiscoveryUser, UserProfile, and CloudPublicProfile.
 */
export interface CanonicalPersonLike {
  id: string;
  uid?: string;
  name: string;
  fullName?: string;
  displayName?: string;
  email?: string;
  phone?: string;
  username?: string;
  schoolName?: string;
  avatarKey?: string;
  photoUrl?: string;
  isCloudUser?: boolean;
  isOnline?: boolean;
  hideOnlineStatus?: boolean;
  lastSeen?: string;
  lastSeenMs?: number;
  updatedAtMs?: number;
}

export interface SelfIdentityMeta {
  uid?: string;
  id?: string;
  email?: string;
  phone?: string;
  displayNames?: string[];
}

export function isPlaceholderName(val?: string | null): boolean {
  const clean = (val || '').trim().toLowerCase();
  if (!clean) return false;
  return (
    clean === 'schoolstage member' ||
    clean === 'schoolstage friend' ||
    clean === 'schoolstage contact' ||
    clean === 'unknown user'
  );
}

/**
 * Returns a normalized lowercase trimmed email key, or '' when invalid/empty.
 */
export function canonicalEmailKey(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().toLowerCase();
  if (!clean || !clean.includes('@')) return '';
  return clean;
}

/**
 * Normalizes a phone number for identity matching across formats:
 * - South African numbers (`+27 84 123 4567`, `27841234567`, `270841234567`,
 *   `0841234567`, `841234567`) all normalize to the last 9 digits (`841234567`).
 * - Other international numbers normalize to their clean digits (leading `00` stripped)
 *   so different country codes never collide.
 */
export function canonicalPhoneMatchKey(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const normalizedPlus27 = normalizePhonePlus27(raw);
  if (normalizedPlus27) {
    if (normalizedPlus27.startsWith('+27') && normalizedPlus27.length === 12) {
      return normalizedPlus27.slice(3);
    }
    return normalizedPlus27.replace(/\D/g, '');
  }
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('270') && digits.length === 12) return digits.slice(3);
  if (digits.startsWith('27') && digits.length === 11) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 10) return digits.slice(1);
  // Bare 9-digit SA mobile/landline number (e.g. "841234567")
  if (digits.length === 9 && /^[1-9]/.test(digits)) return digits;
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return '';
}

/**
 * Returns true when an ID appears to be a real Firebase UID rather than a local/temp ID.
 */
export function isRealFirebaseUid(rawId?: string | null): boolean {
  const id = (rawId || '').trim();
  if (!id || id.length < 6) return false;
  return !(
    id.startsWith('user-') ||
    id.startsWith('usr-') ||
    id.startsWith('local-') ||
    id.startsWith('temp-') ||
    id.startsWith('anon-') ||
    id.startsWith('chat-') ||
    id.startsWith('mock-') ||
    id.startsWith('seed-')
  );
}

function getPreferredUid(person: CanonicalPersonLike): string {
  const u = (person.uid || '').trim();
  const i = (person.id || '').trim();
  if (u && isRealFirebaseUid(u)) return u;
  if (i && isRealFirebaseUid(i)) return i;
  return u || i;
}

function getDisplayNameNorm(person: CanonicalPersonLike): string {
  return (person.fullName || person.displayName || person.name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function isGoodDisplayName(val?: string | null): boolean {
  const clean = (val || '').trim();
  return Boolean(clean && !isPlaceholderName(clean) && !clean.includes('@'));
}

export function isSelfCanonicalPerson(
  person: Partial<CanonicalPersonLike> | null | undefined,
  self: SelfIdentityMeta
): boolean {
  if (!person) return false;
  const selfIds = new Set(
    [self.uid, self.id].map((v) => (v || '').trim()).filter(Boolean)
  );
  const candUid = (person.uid || '').trim();
  const candId = (person.id || '').trim();
  if ((candUid && selfIds.has(candUid)) || (candId && selfIds.has(candId))) {
    return true;
  }
  const selfEmail = canonicalEmailKey(self.email);
  const candEmail = canonicalEmailKey(person.email);
  if (selfEmail && candEmail && selfEmail === candEmail) {
    return true;
  }
  const selfPhone = canonicalPhoneMatchKey(self.phone);
  const candPhone = canonicalPhoneMatchKey(person.phone);
  if (selfPhone && candPhone && selfPhone === candPhone) {
    return true;
  }
  if (self.displayNames && self.displayNames.length > 0) {
    const selfNames = new Set(
      self.displayNames
        .map((n) => (n || '').trim().toLowerCase().replace(/\s+/g, ' '))
        .filter((n) => Boolean(n) && !isPlaceholderName(n))
    );
    const candName = (person.fullName || person.displayName || person.name || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
    if (candName && !isPlaceholderName(candName) && selfNames.has(candName)) {
      return true;
    }
  }
  return false;
}

export function isSameCanonicalPerson(
  a?: Partial<CanonicalPersonLike> | null,
  b?: Partial<CanonicalPersonLike> | null
): boolean {
  if (!a || !b) return false;
  const aIds = new Set([a.uid, a.id].map((v) => (v || '').trim()).filter(Boolean));
  const bIds = new Set([b.uid, b.id].map((v) => (v || '').trim()).filter(Boolean));
  for (const id of aIds) {
    if (bIds.has(id)) return true;
  }
  const aEmail = canonicalEmailKey(a.email);
  const bEmail = canonicalEmailKey(b.email);
  if (aEmail && bEmail && aEmail === bEmail) return true;
  const aPhone = canonicalPhoneMatchKey(a.phone);
  const bPhone = canonicalPhoneMatchKey(b.phone);
  if (aPhone && bPhone && aPhone === bPhone) return true;
  return false;
}

export interface DeduplicatePeopleOptions {
  excludeSelf?: SelfIdentityMeta;
  excludeIds?: Iterable<string>;
  excludePlaceholders?: boolean;
  /** Allow collapsing by exact display name when neither email/phone nor real cloud UIDs conflict. */
  matchByNameFallback?: boolean;
}

/**
 * Single canonical deduplication helper for Find Friends / Search, MY FRIENDS,
 * Online Friends, and School Suggestions.
 *
 * Matching order:
 * 1. Canonical Firebase `uid` / `id`
 * 2. Normalized lowercase email
 * 3. Normalized phone key (last 9 digits for South African `+27` / leading `0` numbers)
 * 4. Optional non-conflicting display name fallback
 *
 * When merging duplicates, keeps ONE entry per person and prioritizes:
 * - A real Firebase `uid` (`isCloudUser` / `isRealFirebaseUid`)
 * - Live `Online` status (`isOnline` && not `hideOnlineStatus`)
 * - Freshest timestamp & richest profile metadata (name, photo, school, phone, email)
 */
export function deduplicateCanonicalPeople<T extends CanonicalPersonLike>(
  items: T[],
  options: DeduplicatePeopleOptions = {}
): T[] {
  const excludedIds = new Set<string>();
  if (options.excludeIds) {
    for (const raw of options.excludeIds) {
      const clean = (raw || '').trim();
      if (clean) excludedIds.add(clean);
    }
  }
  if (options.excludeSelf?.uid?.trim()) excludedIds.add(options.excludeSelf.uid.trim());
  if (options.excludeSelf?.id?.trim()) excludedIds.add(options.excludeSelf.id.trim());

  const clusters: T[] = [];
  const uidToIdx = new Map<string, number>();
  const emailToIdx = new Map<string, number>();
  const phoneToIdx = new Map<string, number>();
  const nameToIdx = new Map<string, number>();

  const getRecency = (u: T): number => Math.max(u.lastSeenMs || 0, u.updatedAtMs || 0);
  const isVisiblyOnline = (u: T): boolean => Boolean(u.isOnline && !u.hideOnlineStatus);

  const getPriorityScore = (u: T): number => {
    const hasRealUid = Boolean(
      (u.uid && isRealFirebaseUid(u.uid)) || (u.id && isRealFirebaseUid(u.id))
    );
    return (
      (u.isCloudUser ? 16 : 0) +
      (hasRealUid ? 8 : 0) +
      (isVisiblyOnline(u) ? 4 : 0) +
      (u.isOnline ? 2 : 0) +
      (u.photoUrl ? 1 : 0)
    );
  };

  const mergeRecords = (a: T, b: T): T => {
    const aScore = getPriorityScore(a);
    const bScore = getPriorityScore(b);
    const aTime = getRecency(a);
    const bTime = getRecency(b);

    let primary: T;
    let secondary: T;
    if (aScore !== bScore) {
      primary = bScore > aScore ? b : a;
      secondary = primary === a ? b : a;
    } else if (aTime !== bTime) {
      primary = bTime > aTime ? b : a;
      secondary = primary === a ? b : a;
    } else {
      primary = a;
      secondary = b;
    }

    const bestName = isGoodDisplayName(primary.fullName)
      ? primary.fullName!
      : isGoodDisplayName(secondary.fullName)
      ? secondary.fullName!
      : isGoodDisplayName(primary.displayName)
      ? primary.displayName!
      : isGoodDisplayName(secondary.displayName)
      ? secondary.displayName!
      : isGoodDisplayName(primary.name)
      ? primary.name
      : isGoodDisplayName(secondary.name)
      ? secondary.name
      : primary.fullName || primary.name || secondary.fullName || secondary.name || 'SchoolStage Member';

    const bestAvatar =
      primary.photoUrl ||
      secondary.photoUrl ||
      (primary.avatarKey && primary.avatarKey !== 'avatar-parent' ? primary.avatarKey : '') ||
      (secondary.avatarKey && secondary.avatarKey !== 'avatar-parent' ? secondary.avatarKey : '') ||
      primary.avatarKey ||
      secondary.avatarKey ||
      'avatar-parent';

    const canonicalId = getPreferredUid(primary) || getPreferredUid(secondary) || primary.id || secondary.id;

    // Prefer live Online status if either duplicate is currently online and not noticeably stale
    const freshest = Math.max(aTime, bTime);
    const oldest = Math.min(aTime, bTime);
    const staleThresholdMs = 2 * 60 * 1000;
    const mergedIsOnline = primary.isOnline
      ? true
      : Boolean(secondary.isOnline && (freshest === 0 || freshest - oldest <= staleThresholdMs));

    return {
      ...secondary,
      ...primary,
      id: canonicalId,
      uid: canonicalId,
      name: bestName,
      fullName: bestName,
      displayName: primary.displayName || secondary.displayName || bestName,
      email: primary.email || secondary.email,
      phone: primary.phone || secondary.phone || '',
      username: primary.username || secondary.username || '',
      schoolName: primary.schoolName || secondary.schoolName || '',
      avatarKey: bestAvatar,
      photoUrl: primary.photoUrl || secondary.photoUrl,
      isCloudUser: Boolean(primary.isCloudUser || secondary.isCloudUser),
      isOnline: mergedIsOnline,
      hideOnlineStatus: Boolean(primary.hideOnlineStatus && secondary.hideOnlineStatus),
      lastSeenMs: Math.max(a.lastSeenMs || 0, b.lastSeenMs || 0),
      updatedAtMs: Math.max(a.updatedAtMs || 0, b.updatedAtMs || 0),
      lastSeen: mergedIsOnline
        ? 'Online'
        : primary.lastSeen || secondary.lastSeen || 'Offline',
    };
  };

  const registerKeys = (u: T, idx: number) => {
    const uUid = (u.uid || '').trim();
    const uId = (u.id || '').trim();
    const uEmail = canonicalEmailKey(u.email);
    const uPhone = canonicalPhoneMatchKey(u.phone);
    const uName = getDisplayNameNorm(u);
    if (uUid) uidToIdx.set(uUid, idx);
    if (uId) uidToIdx.set(uId, idx);
    if (uEmail) emailToIdx.set(uEmail, idx);
    if (uPhone) phoneToIdx.set(uPhone, idx);
    if (uName && !uName.includes('@') && !isPlaceholderName(uName) && !nameToIdx.has(uName)) {
      nameToIdx.set(uName, idx);
    }
  };

  for (const entry of items) {
    if (!entry) continue;
    const entryUid = (entry.uid || '').trim();
    const entryId = (entry.id || '').trim();
    if ((entryUid && excludedIds.has(entryUid)) || (entryId && excludedIds.has(entryId))) {
      continue;
    }
    if (options.excludeSelf && isSelfCanonicalPerson(entry, options.excludeSelf)) {
      continue;
    }
    const rawName = entry.fullName || entry.displayName || entry.name || '';
    if (options.excludePlaceholders && isPlaceholderName(rawName)) {
      continue;
    }

    const entryEmail = canonicalEmailKey(entry.email);
    const entryPhone = canonicalPhoneMatchKey(entry.phone);
    const entryName = getDisplayNameNorm(entry);

    let matchIdx: number | undefined;
    if (entryUid && uidToIdx.has(entryUid)) {
      matchIdx = uidToIdx.get(entryUid);
    } else if (entryId && uidToIdx.has(entryId)) {
      matchIdx = uidToIdx.get(entryId);
    } else if (entryEmail && emailToIdx.has(entryEmail)) {
      matchIdx = emailToIdx.get(entryEmail);
    } else if (entryPhone && phoneToIdx.has(entryPhone)) {
      matchIdx = phoneToIdx.get(entryPhone);
    } else if (
      options.matchByNameFallback &&
      entryName &&
      !entryName.includes('@') &&
      !isPlaceholderName(entryName) &&
      nameToIdx.has(entryName)
    ) {
      const candidateIdx = nameToIdx.get(entryName)!;
      const candidate = clusters[candidateIdx];
      const candEmail = canonicalEmailKey(candidate.email);
      const candPhone = canonicalPhoneMatchKey(candidate.phone);
      const emailConflict = Boolean(entryEmail && candEmail && entryEmail !== candEmail);
      const phoneConflict = Boolean(entryPhone && candPhone && entryPhone !== candPhone);
      const entryRealUid =
        entry.isCloudUser && isRealFirebaseUid(entryUid || entryId) ? entryUid || entryId : '';
      const candRealUid =
        candidate.isCloudUser && isRealFirebaseUid(candidate.uid || candidate.id)
          ? candidate.uid || candidate.id
          : '';
      const distinctCloudUids = Boolean(
        entryRealUid && candRealUid && entryRealUid !== candRealUid
      );
      if (!emailConflict && !phoneConflict && !distinctCloudUids) {
        matchIdx = candidateIdx;
      }
    }

    if (matchIdx === undefined) {
      const newIdx = clusters.length;
      clusters.push(entry);
      registerKeys(entry, newIdx);
    } else {
      const merged = mergeRecords(clusters[matchIdx], entry);
      clusters[matchIdx] = merged;
      // Re-index original entry keys as well so future records matching old IDs collapse here
      registerKeys(entry, matchIdx);
      registerKeys(merged, matchIdx);
    }
  }

  return clusters;
}

export interface CanonicalChatLike {
  id: string;
  participantIds: string[];
  updatedAtMs?: number;
  unreadCount?: number;
  messages: Array<{ createdAtMs?: number }>;
}

/**
 * Deduplicates private chat threads pointing to the exact same person
 * (by peer Firebase UID, normalized email, or normalized SA phone key).
 * Keeps the thread with the real Firebase peer / canonical sorted thread ID /
 * live online peer / newest message.
 */
export function deduplicateCanonicalChats<T extends CanonicalChatLike>(
  chats: T[],
  currentUserId: string,
  resolvePeer: (peerId: string) => Partial<CanonicalPersonLike> | undefined
): T[] {
  const clusters: Array<{ chat: T; peerId: string; peer?: Partial<CanonicalPersonLike> }> = [];
  const uidToIdx = new Map<string, number>();
  const emailToIdx = new Map<string, number>();
  const phoneToIdx = new Map<string, number>();

  const getChatTime = (c: T): number =>
    (typeof c.updatedAtMs === 'number' && c.updatedAtMs > 0
      ? c.updatedAtMs
      : c.messages[c.messages.length - 1]?.createdAtMs) || 0;

  const isCanonicalThreadId = (chatId: string): boolean =>
    !chatId.startsWith('chat-') && !chatId.startsWith('temp-') && chatId.includes('_');

  const getChatScore = (c: T, peerId: string, peer?: Partial<CanonicalPersonLike>): number =>
    (isCanonicalThreadId(c.id) ? 8 : 0) +
    (isRealFirebaseUid(peer?.uid || peerId) ? 4 : 0) +
    (peer?.isOnline && !peer?.hideOnlineStatus ? 2 : 0) +
    (c.messages.length > 0 ? 1 : 0);

  const registerChatKeys = (idx: number, peerId: string, peer?: Partial<CanonicalPersonLike>) => {
    const cleanId = (peerId || '').trim();
    const cleanUid = (peer?.uid || '').trim();
    const em = canonicalEmailKey(peer?.email);
    const ph = canonicalPhoneMatchKey(peer?.phone);
    if (cleanId) uidToIdx.set(cleanId, idx);
    if (cleanUid) uidToIdx.set(cleanUid, idx);
    if (em) emailToIdx.set(em, idx);
    if (ph) phoneToIdx.set(ph, idx);
  };

  for (const chat of chats) {
    const peerId = chat.participantIds.find((id) => id !== currentUserId) || '';
    if (!peerId) continue;
    const peer = resolvePeer(peerId);
    const peerUid = (peer?.uid || '').trim();
    const peerEmail = canonicalEmailKey(peer?.email);
    const peerPhone = canonicalPhoneMatchKey(peer?.phone);

    let matchIdx: number | undefined;
    if (uidToIdx.has(peerId)) matchIdx = uidToIdx.get(peerId);
    else if (peerUid && uidToIdx.has(peerUid)) matchIdx = uidToIdx.get(peerUid);
    else if (peerEmail && emailToIdx.has(peerEmail)) matchIdx = emailToIdx.get(peerEmail);
    else if (peerPhone && phoneToIdx.has(peerPhone)) matchIdx = phoneToIdx.get(peerPhone);

    if (matchIdx === undefined) {
      const idx = clusters.length;
      clusters.push({ chat, peerId, peer });
      registerChatKeys(idx, peerId, peer);
    } else {
      const existing = clusters[matchIdx];
      const existingScore = getChatScore(existing.chat, existing.peerId, existing.peer);
      const nextScore = getChatScore(chat, peerId, peer);
      const existingTime = getChatTime(existing.chat);
      const nextTime = getChatTime(chat);

      const pickNext =
        nextTime > existingTime
          ? nextScore >= existingScore || existing.chat.messages.length === 0
          : nextTime === existingTime && nextScore > existingScore;

      const winner = pickNext ? { chat, peerId, peer } : existing;
      const loser = pickNext ? existing : { chat, peerId, peer };

      // Preserve the richest message list when winner is empty
      const mergedChat: T =
        winner.chat.messages.length === 0 && loser.chat.messages.length > 0
          ? {
              ...winner.chat,
              messages: loser.chat.messages,
              unreadCount: Math.max(winner.chat.unreadCount || 0, loser.chat.unreadCount || 0),
              updatedAtMs: Math.max(existingTime, nextTime),
            }
          : {
              ...winner.chat,
              unreadCount: Math.max(winner.chat.unreadCount || 0, loser.chat.unreadCount || 0),
              updatedAtMs: Math.max(existingTime, nextTime),
            };

      clusters[matchIdx] = { chat: mergedChat, peerId: winner.peerId, peer: winner.peer };
      registerChatKeys(matchIdx, peerId, peer);
    }
  }

  return clusters.map((item) => item.chat);
}
