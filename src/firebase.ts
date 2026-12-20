import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signInAnonymously,
  type User,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  type FirestoreSettings,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
} from 'firebase/firestore';
import { getMessaging, isSupported as isMessagingSupported, type Messaging } from 'firebase/messaging';
import { FirebaseStorage, getStorage } from 'firebase/storage';
import firebaseAppletConfig from '../firebase-applet-config.json';

const env = import.meta.env;

// Firebase Web Push VAPID public key (overrideable via VITE_FIREBASE_VAPID_KEY in .env)
// Firebase Console -> Project Settings -> Cloud Messaging -> Web Push certificates
export const FIREBASE_VAPID_KEY = (
  env.VITE_FIREBASE_VAPID_KEY ||
  'BNbZJS-BNCGLAJHSBEWXI5mJc19-w3tGDCCkYXKuCqCEFTocaxZ0ot3h6WOf4YuQ_aj04QQIUp4QvtDCYJD4Y8c'
).trim();

// Configurable push webhook URL (e.g. free Cloudflare Worker or OneSignal REST API endpoint)
// Set this here or via VITE_PUSH_WEBHOOK_URL in .env to dispatch FCM pushes without Blaze Cloud Functions
export const PUSH_WEBHOOK_URL = (env.VITE_PUSH_WEBHOOK_URL || '').trim();

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || firebaseAppletConfig.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || firebaseAppletConfig.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || firebaseAppletConfig.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || firebaseAppletConfig.storageBucket,
  messagingSenderId:
    env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseAppletConfig.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || firebaseAppletConfig.appId,
  measurementId: firebaseAppletConfig.measurementId || undefined,
};

export const resolvedFirestoreDatabaseId =
  env.VITE_FIREBASE_DATABASE_ID || firebaseAppletConfig.firestoreDatabaseId || '';

export const firebaseWebPushVapidKey = FIREBASE_VAPID_KEY.includes(
  'YOUR_FIREBASE_WEB_PUSH_VAPID_KEY'
)
  ? ''
  : FIREBASE_VAPID_KEY;

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.appId &&
    firebaseConfig.projectId !== 'remixed-project-id'
);

export const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

const isEmbeddedIframe = (() => {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

/* CRITICAL: Pass firestoreDatabaseId to connect to the provisioned named database.
   Use experimentalForceLongPolling (with 25s timeout) so WebChannel streaming never
   stalls behind preview iframes, VPNs, or mobile buffering proxies, and fall back
   to memoryLocalCache() if IndexedDB is blocked or unavailable in the browser context. */
function createFirestoreInstance(): Firestore {
  const baseSettings: FirestoreSettings = {
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: {
      timeoutSeconds: 25,
    },
  };

  const canUseIndexedDb = (() => {
    if (typeof window === 'undefined') return false;
    try {
      return Boolean(window.indexedDB);
    } catch {
      return false;
    }
  })();

  const initWithSettings = (settings: FirestoreSettings): Firestore =>
    resolvedFirestoreDatabaseId
      ? initializeFirestore(app, settings, resolvedFirestoreDatabaseId)
      : initializeFirestore(app, settings);

  if (canUseIndexedDb) {
    try {
      return initWithSettings({
        ...baseSettings,
        localCache: persistentLocalCache({
          tabManager: isEmbeddedIframe
            ? persistentSingleTabManager({ forceOwnership: true })
            : persistentMultipleTabManager(),
        }),
      });
    } catch {
      // Fall through to in-memory cache if persistent cache is unavailable or already initialized.
    }
  }

  try {
    return initWithSettings({
      ...baseSettings,
      localCache: memoryLocalCache(),
    });
  } catch {
    return resolvedFirestoreDatabaseId
      ? getFirestore(app, resolvedFirestoreDatabaseId)
      : getFirestore(app);
  }
}

const resolvedDb: Firestore = createFirestoreInstance();

export const db: Firestore = resolvedDb;

export const auth: Auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});
export const storage: FirebaseStorage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let anonSignInInFlight: Promise<{ user: User | null; error?: string }> | null = null;

/**
 * Silently signs the browser into Firebase Anonymous Auth when no Firebase Auth
 * session is active so members can register FCM push tokens automatically
 * without seeing any Cloud Sync login prompts.
 */
export async function ensureAnonymousFirebaseAuth(): Promise<{
  user: User | null;
  error?: string;
}> {
  if (!isFirebaseConfigured) {
    return { user: null, error: 'Firebase is not configured in this build.' };
  }
  if (auth.currentUser) {
    return { user: auth.currentUser };
  }
  if (!anonSignInInFlight) {
    anonSignInInFlight = signInAnonymously(auth)
      .then((cred) => ({ user: cred.user }))
      .catch((err: unknown) => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
          return {
            user: null,
            error:
              'Anonymous sign-in is disabled in Firebase Console. Enable Authentication → Sign-in method → Anonymous to save push tokens automatically.',
          };
        }
        const message = err instanceof Error ? err.message : String(err);
        return { user: null, error: message };
      })
      .finally(() => {
        anonSignInInFlight = null;
      });
  }
  return anonSignInInFlight;
}

let messagingPromise: Promise<Messaging | null> | null = null;

export async function getFirebaseMessagingSafe(): Promise<Messaging | null> {
  if (typeof window === 'undefined' || !isFirebaseConfigured) return null;
  if (!messagingPromise) {
    messagingPromise = isMessagingSupported()
      .then((supported) => (supported ? getMessaging(app) : null))
      .catch(() => null);
  }
  return messagingPromise;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const CONNECTION_RETRY_DELAYS_MS = [3000, 6000, 10000];
let onlineListenerAttached = false;

async function testConnection(attempt = 0): Promise<void> {
  if (!isFirebaseConfigured) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (typeof window !== 'undefined' && !onlineListenerAttached) {
      onlineListenerAttached = true;
      window.addEventListener(
        'online',
        () => {
          onlineListenerAttached = false;
          void testConnection(0);
        },
        { once: true }
      );
    }
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      if (attempt < CONNECTION_RETRY_DELAYS_MS.length && typeof window !== 'undefined') {
        window.setTimeout(() => {
          void testConnection(attempt + 1);
        }, CONNECTION_RETRY_DELAYS_MS[attempt]);
        return;
      }
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
