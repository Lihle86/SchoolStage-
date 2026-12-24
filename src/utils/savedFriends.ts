export interface SavedFriendRecord {
  id: string;
  friendId?: string;
  name: string;
  handle?: string;
  school: string;
  avatar: string;
  lastMessage: string;
  lastTimestamp: number;
  addedAt?: number;
}

const STORAGE_PREFIX = 'schoolstage_saved_friends_';
const MAX_SAVED_FRIENDS = 250;

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId.trim()}`;
}

export function sortSavedFriendsNewestFirst(list: SavedFriendRecord[]): SavedFriendRecord[] {
  return [...list].sort((a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0));
}

function sanitizeRecord(raw: unknown): SavedFriendRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : typeof obj.friendId === 'string' && obj.friendId.trim()
      ? obj.friendId.trim()
      : '';
  if (!id) return null;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
  const handle = typeof obj.handle === 'string' ? obj.handle.trim().slice(0, 80) : '';
  const school = typeof obj.school === 'string' ? obj.school.trim().slice(0, 120) : '';
  const avatar =
    typeof obj.avatar === 'string' && obj.avatar.trim()
      ? obj.avatar.trim().slice(0, 2048)
      : 'avatar-parent';
  const lastMessage =
    typeof obj.lastMessage === 'string' ? obj.lastMessage.trim().slice(0, 500) : '';
  const lastTimestamp =
    typeof obj.lastTimestamp === 'number' && Number.isFinite(obj.lastTimestamp)
      ? Math.max(0, Math.floor(obj.lastTimestamp))
      : 0;
  const addedAt =
    typeof obj.addedAt === 'number' && Number.isFinite(obj.addedAt)
      ? Math.max(0, Math.floor(obj.addedAt))
      : undefined;
  return {
    id,
    friendId: id,
    name: name || 'SchoolStage Friend',
    ...(handle ? { handle } : {}),
    school,
    avatar,
    lastMessage,
    lastTimestamp,
    ...(addedAt ? { addedAt } : {}),
  };
}

export function readSavedFriends(userId: string): SavedFriendRecord[] {
  if (typeof window === 'undefined' || !userId || !userId.trim()) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const clean = parsed
      .map((item) => sanitizeRecord(item))
      .filter((item): item is SavedFriendRecord => Boolean(item));
    return sortSavedFriendsNewestFirst(clean).slice(0, MAX_SAVED_FRIENDS);
  } catch {
    return [];
  }
}

export function writeSavedFriends(userId: string, list: SavedFriendRecord[]): SavedFriendRecord[] {
  const sorted = sortSavedFriendsNewestFirst(list).slice(0, MAX_SAVED_FRIENDS);
  if (typeof window !== 'undefined' && userId && userId.trim()) {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(sorted));
    } catch {
      // Ignore storage quota errors
    }
  }
  return sorted;
}

export function mergeSavedFriendsLists(
  baseList: SavedFriendRecord[],
  incomingList: SavedFriendRecord[]
): SavedFriendRecord[] {
  const map = new Map<string, SavedFriendRecord>();
  const apply = (item: SavedFriendRecord) => {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
      return;
    }
    const isRealName = (val: string) =>
      Boolean(val && val !== 'SchoolStage Friend' && val !== 'SchoolStage Member' && !val.includes('@'));
    const name = isRealName(item.name)
      ? item.name
      : isRealName(existing.name)
      ? existing.name
      : item.name || existing.name || 'SchoolStage Friend';
    const school = item.school || existing.school || '';
    const handle = item.handle || existing.handle || '';
    const avatar =
      item.avatar && item.avatar !== 'avatar-parent'
        ? item.avatar
        : existing.avatar || item.avatar || 'avatar-parent';
    const incomingIsNewer = (item.lastTimestamp || 0) >= (existing.lastTimestamp || 0);
    const lastMessage = incomingIsNewer
      ? item.lastMessage || existing.lastMessage
      : existing.lastMessage || item.lastMessage;
    const lastTimestamp = Math.max(existing.lastTimestamp || 0, item.lastTimestamp || 0);
    const addedAt = existing.addedAt || item.addedAt;
    map.set(item.id, {
      id: item.id,
      friendId: item.id,
      name,
      ...(handle ? { handle } : {}),
      school,
      avatar,
      lastMessage,
      lastTimestamp,
      ...(addedAt ? { addedAt } : {}),
    });
  };
  baseList.forEach(apply);
  incomingList.forEach(apply);
  return sortSavedFriendsNewestFirst(Array.from(map.values())).slice(0, MAX_SAVED_FRIENDS);
}

export function upsertSavedFriend(
  userId: string,
  entry: Partial<SavedFriendRecord> & { id: string }
): SavedFriendRecord[] {
  if (!userId || !userId.trim() || !entry.id || !entry.id.trim()) {
    return readSavedFriends(userId);
  }
  const current = readSavedFriends(userId);
  const cleanId = entry.id.trim();
  const cleanHandle = (entry.handle || '').trim().slice(0, 80);
  const candidate: SavedFriendRecord = {
    id: cleanId,
    friendId: cleanId,
    name: (entry.name || '').trim().slice(0, 80) || 'SchoolStage Friend',
    ...(cleanHandle ? { handle: cleanHandle } : {}),
    school: (entry.school || '').trim().slice(0, 120),
    avatar: (entry.avatar || '').trim().slice(0, 2048) || 'avatar-parent',
    lastMessage: (entry.lastMessage || '').trim().slice(0, 500),
    lastTimestamp:
      typeof entry.lastTimestamp === 'number' && Number.isFinite(entry.lastTimestamp)
        ? Math.max(0, Math.floor(entry.lastTimestamp))
        : Date.now(),
    ...(typeof entry.addedAt === 'number' && Number.isFinite(entry.addedAt)
      ? { addedAt: Math.max(0, Math.floor(entry.addedAt)) }
      : {}),
  };
  const merged = mergeSavedFriendsLists(current, [candidate]);
  return writeSavedFriends(userId, merged);
}

export function removeSavedFriend(userId: string, friendId: string): SavedFriendRecord[] {
  const cleanFriendId = (friendId || '').trim();
  if (!userId || !userId.trim() || !cleanFriendId) {
    return readSavedFriends(userId);
  }
  const next = readSavedFriends(userId).filter(
    (f) => f.id !== cleanFriendId && f.friendId !== cleanFriendId
  );
  return writeSavedFriends(userId, next);
}

const REMOVED_FRIENDS_STORAGE_PREFIX = 'schoolstage_removed_friends_';

function removedStorageKey(userId: string): string {
  return `${REMOVED_FRIENDS_STORAGE_PREFIX}${userId.trim()}`;
}

export function isPlaceholderFriendName(value?: string | null): boolean {
  const clean = (value || '').trim().toLowerCase();
  if (!clean) return true;
  return (
    clean === 'schoolstage member' ||
    clean === 'schoolstage friend' ||
    clean === 'blocked schoolstage member' ||
    clean === 'schoolstage contact'
  );
}

export function readRemovedFriendIds(userId: string): string[] {
  if (typeof window === 'undefined' || !userId || !userId.trim()) return [];
  try {
    const raw = window.localStorage.getItem(removedStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
          .map((v) => v.trim())
      )
    ).slice(0, 500);
  } catch {
    return [];
  }
}

export function writeRemovedFriendIds(userId: string, ids: string[]): string[] {
  const clean = Array.from(
    new Set(ids.map((v) => (v || '').trim()).filter(Boolean))
  ).slice(0, 500);
  if (typeof window !== 'undefined' && userId && userId.trim()) {
    try {
      window.localStorage.setItem(removedStorageKey(userId), JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors
    }
  }
  return clean;
}

export function addRemovedFriendId(userId: string, friendId: string): string[] {
  const cleanId = (friendId || '').trim();
  if (!userId || !userId.trim() || !cleanId) return readRemovedFriendIds(userId);
  return writeRemovedFriendIds(userId, [...readRemovedFriendIds(userId), cleanId]);
}

export function clearRemovedFriendId(userId: string, friendId: string): string[] {
  const cleanId = (friendId || '').trim();
  if (!userId || !userId.trim() || !cleanId) return readRemovedFriendIds(userId);
  return writeRemovedFriendIds(
    userId,
    readRemovedFriendIds(userId).filter((id) => id !== cleanId)
  );
}
