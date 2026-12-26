/**
 * Bridges the signed-in Firebase ID token and basic sender profile into a
 * tiny IndexedDB store so Service Workers (`public/firebase-messaging-sw.js`
 * and `public/sw.js`) can send inline notification replies and mark messages
 * as read directly against Firestore REST API even when the app is closed.
 */

const DB_NAME = 'schoolstage-sw-auth';
const DB_VERSION = 1;
const STORE_NAME = 'session';
const SESSION_KEY = 'current';

export interface SwAuthSessionRecord {
  uid: string;
  idToken: string;
  name: string;
  avatarKey: string;
  email: string;
  updatedAt: number;
}

function openSwAuthDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSwAuthSession(record: SwAuthSessionRecord): Promise<void> {
  if (!record?.uid || !record?.idToken) return;
  const db = await openSwAuthDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(
        {
          uid: record.uid,
          idToken: record.idToken,
          name: (record.name || 'Member').slice(0, 80),
          avatarKey: (record.avatarKey || 'avatar-parent').slice(0, 2048),
          email: (record.email || '').slice(0, 160),
          updatedAt: record.updatedAt || Date.now(),
        },
        SESSION_KEY
      );
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearSwAuthSession(): Promise<void> {
  const db = await openSwAuthDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(SESSION_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearSwAuthSessionIfLegacyOrAnonymous(): Promise<boolean> {
  const db = await openSwAuthDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(SESSION_KEY);
      let cleared = false;
      getReq.onsuccess = () => {
        const rec = getReq.result as Partial<SwAuthSessionRecord> | undefined;
        if (!rec) return;
        const nameLower = String(rec.name || '').trim().toLowerCase();
        const uidLower = String(rec.uid || '').trim().toLowerCase();
        if (
          !uidLower ||
          uidLower.startsWith('anon-') ||
          nameLower === 'schoolstage member' ||
          nameLower === 'schoolstage friend' ||
          nameLower === 'anonymous' ||
          nameLower === 'guest'
        ) {
          store.delete(SESSION_KEY);
          cleared = true;
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve(cleared);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}
