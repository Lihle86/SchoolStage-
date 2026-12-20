import { ChatMessage, CommunityGroup, PrivateChatThread } from '../types';

const CACHED_CHATS_PREFIX = 'schoolstage_cached_chats_v1_';
const CACHED_GROUPS_PREFIX = 'schoolstage_cached_groups_v1_';
const OUTBOX_KEY_PREFIX = 'schoolstage_offline_outbox_v1_';
const OUTBOX_IDB_NAME = 'schoolstage_outbox_db';
const OUTBOX_IDB_STORE = 'queued_messages';

export interface OutboxQueuedMessage {
  clientMsgId: string;
  ownerUserId: string;
  scope: 'private' | 'group';
  targetId: string;
  message: ChatMessage;
  queuedAtMs: number;
}

export function saveCachedPrivateChats(userId: string, threads: PrivateChatThread[]): void {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return;
  try {
    // Keep up to 60 recent threads and up to 120 most recent messages per thread offline
    const compact = threads.slice(0, 60).map((t) => ({
      ...t,
      messages: t.messages.slice(-120).map((m) =>
        m.mediaUrl && m.mediaUrl.startsWith('data:') && m.mediaUrl.length > 180_000
          ? { ...m }
          : m
      ),
    }));
    window.localStorage.setItem(`${CACHED_CHATS_PREFIX}${userId}`, JSON.stringify(compact));
  } catch {
    // Fallback smaller snapshot if localStorage is near quota
    try {
      const tiny = threads.slice(0, 30).map((t) => ({
        ...t,
        messages: t.messages.slice(-40).map((m) =>
          m.mediaUrl && m.mediaUrl.startsWith('data:')
            ? { ...m, mediaUrl: undefined, text: m.text || m.fileName || '[Media]' }
            : m
        ),
      }));
      window.localStorage.setItem(`${CACHED_CHATS_PREFIX}${userId}`, JSON.stringify(tiny));
    } catch {
      // ignore storage quota errors
    }
  }
}

export function readCachedPrivateChats(userId: string): PrivateChatThread[] {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${CACHED_CHATS_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PrivateChatThread[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedGroups(userId: string, groups: CommunityGroup[]): void {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return;
  try {
    const compact = groups.slice(0, 40).map((g) => ({
      ...g,
      messages: g.messages.slice(-100),
    }));
    window.localStorage.setItem(`${CACHED_GROUPS_PREFIX}${userId}`, JSON.stringify(compact));
  } catch {
    // ignore storage quota errors
  }
}

export function readCachedGroups(userId: string): CommunityGroup[] {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${CACHED_GROUPS_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CommunityGroup[]) : [];
  } catch {
    return [];
  }
}

export function clearOfflineChatCachesForUser(userId: string): void {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return;
  try {
    window.localStorage.removeItem(`${CACHED_CHATS_PREFIX}${userId}`);
    window.localStorage.removeItem(`${CACHED_GROUPS_PREFIX}${userId}`);
    window.localStorage.removeItem(`${OUTBOX_KEY_PREFIX}${userId}`);
  } catch {
    // ignore
  }
}

function openOutboxDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(OUTBOX_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OUTBOX_IDB_STORE)) {
        db.createObjectStore(OUTBOX_IDB_STORE, { keyPath: 'clientMsgId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open outbox DB'));
  });
}

function readLocalOutboxSync(userId: string): OutboxQueuedMessage[] {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${OUTBOX_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OutboxQueuedMessage[]) : [];
  } catch {
    return [];
  }
}

function writeLocalOutboxSync(userId: string, items: OutboxQueuedMessage[]): void {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return;
  try {
    window.localStorage.setItem(`${OUTBOX_KEY_PREFIX}${userId}`, JSON.stringify(items));
  } catch {
    // IndexedDB holds large items even if localStorage hits quota
  }
}

export async function enqueueOfflineOutboxMessage(item: OutboxQueuedMessage): Promise<void> {
  if (!item.ownerUserId || !item.clientMsgId) return;
  const existing = readLocalOutboxSync(item.ownerUserId);
  if (!existing.some((x) => x.clientMsgId === item.clientMsgId)) {
    writeLocalOutboxSync(item.ownerUserId, [...existing, item]);
  }
  try {
    const db = await openOutboxDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_IDB_STORE, 'readwrite');
      tx.objectStore(OUTBOX_IDB_STORE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // localStorage fallback already saved above
  }
}

export async function readOfflineOutboxMessages(userId: string): Promise<OutboxQueuedMessage[]> {
  if (!userId) return [];
  const merged = new Map<string, OutboxQueuedMessage>();
  for (const item of readLocalOutboxSync(userId)) {
    merged.set(item.clientMsgId, item);
  }
  try {
    const db = await openOutboxDb();
    const idbItems = await new Promise<OutboxQueuedMessage[]>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_IDB_STORE, 'readonly');
      const req = tx.objectStore(OUTBOX_IDB_STORE).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    for (const item of idbItems) {
      if (item.ownerUserId === userId) {
        merged.set(item.clientMsgId, item);
      }
    }
  } catch {
    // ignore IDB read failures
  }
  return Array.from(merged.values()).sort((a, b) => a.queuedAtMs - b.queuedAtMs);
}

export async function removeOfflineOutboxMessage(
  userId: string,
  clientMsgId: string
): Promise<void> {
  if (!userId || !clientMsgId) return;
  const remaining = readLocalOutboxSync(userId).filter((x) => x.clientMsgId !== clientMsgId);
  writeLocalOutboxSync(userId, remaining);
  try {
    const db = await openOutboxDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_IDB_STORE, 'readwrite');
      tx.objectStore(OUTBOX_IDB_STORE).delete(clientMsgId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
