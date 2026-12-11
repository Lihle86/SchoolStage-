import { getMessaging, getToken, isSupported, onMessage, type MessagePayload } from 'firebase/messaging';
import { app } from '../firebase';

export interface SchoolStagePushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  threadId?: string;
  pageId?: string;
  callId?: string;
  callType?: 'audio' | 'video';
  kind?: 'message' | 'call' | 'missed_call' | 'event' | 'page' | 'catchup';
  requireInteraction?: boolean;
}

export interface SchoolStageNotificationActionEvent {
  action: 'open' | 'answer' | 'decline' | 'callback';
  url: string;
  threadId?: string;
  pageId?: string;
  callId?: string;
  callType?: 'audio' | 'video';
  kind?: string;
}

const PUSH_TOKEN_STORAGE_KEY = 'schoolstage_fcm_token_v1';
const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';
const BASE_DOCUMENT_TITLE = 'SchoolStage — South African School Heritage & Talent Network';

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export async function ensurePushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/firebase-messaging-sw.js', { scope: FCM_SW_SCOPE })
      .catch(async () => {
        try {
          return (await navigator.serviceWorker.getRegistration()) ?? null;
        } catch {
          return null;
        }
      });
  }
  return swRegistrationPromise;
}

export function getStoredFcmToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getNotificationPermissionStatus(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestPushNotificationPermission(): Promise<{
  granted: boolean;
  permission: NotificationPermission | 'unsupported';
  fcmToken: string | null;
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return { granted: false, permission: 'unsupported', fcmToken: null };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  const granted = permission === 'granted';
  if (!granted) {
    return { granted: false, permission, fcmToken: null };
  }

  const swReg = await ensurePushServiceWorker();
  let fcmToken: string | null = getStoredFcmToken();
  try {
    const supported = await isSupported();
    if (supported && swReg) {
      const messaging = getMessaging(app);
      const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
      const freshToken = await getToken(messaging, {
        serviceWorkerRegistration: swReg,
        ...(typeof vapidKey === 'string' && vapidKey.trim() ? { vapidKey: vapidKey.trim() } : {}),
      }).catch(() => null);
      if (freshToken) {
        fcmToken = freshToken;
        try {
          window.localStorage.setItem(PUSH_TOKEN_STORAGE_KEY, freshToken);
        } catch {
          // ignore storage quota errors
        }
      }
    }
  } catch {
    // Keep stored token if FCM token fetch is unavailable in preview
  }

  return { granted, permission, fcmToken };
}

export async function subscribeForegroundPushMessages(
  onPayload: (payload: SchoolStagePushPayload) => void
): Promise<() => void> {
  if (typeof window === 'undefined') return () => {};
  let unsubFcm: (() => void) | null = null;

  try {
    const supported = await isSupported();
    if (supported) {
      const messaging = getMessaging(app);
      unsubFcm = onMessage(messaging, (payload: MessagePayload) => {
        const title = payload.notification?.title || payload.data?.title || 'SchoolStage';
        const body = payload.notification?.body || payload.data?.body || 'New update on SchoolStage';
        const kind = (payload.data?.kind as SchoolStagePushPayload['kind']) || 'message';
        onPayload({
          title,
          body,
          tag: payload.data?.tag || payload.data?.callId,
          url: payload.data?.url || (kind === 'page' ? '/updates' : '/chats'),
          threadId: payload.data?.threadId,
          pageId: payload.data?.pageId,
          callId: payload.data?.callId,
          callType: payload.data?.callType === 'video' ? 'video' : 'audio',
          kind,
          requireInteraction: kind === 'call' || kind === 'missed_call',
        });
      });
    }
  } catch {
    // FCM unsupported inside embedded preview or restricted context
  }

  return () => {
    if (unsubFcm) unsubFcm();
  };
}

export function subscribeServiceWorkerNotificationActions(
  onAction: (evt: SchoolStageNotificationActionEvent) => void
): () => void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return () => {};
  const handler = (event: MessageEvent) => {
    const data = event.data;
    if (!data || data.type !== 'SCHOOLSTAGE_NOTIFICATION_CLICK') return;
    onAction({
      action:
        data.action === 'answer' || data.action === 'decline' || data.action === 'callback'
          ? data.action
          : 'open',
      url: typeof data.url === 'string' ? data.url : '/chats',
      threadId: typeof data.threadId === 'string' ? data.threadId : undefined,
      pageId: typeof data.pageId === 'string' ? data.pageId : undefined,
      callId: typeof data.callId === 'string' ? data.callId : undefined,
      callType: data.callType === 'video' ? 'video' : 'audio',
      kind: typeof data.kind === 'string' ? data.kind : undefined,
    });
  };
  navigator.serviceWorker.addEventListener('message', handler);
  return () => {
    navigator.serviceWorker.removeEventListener('message', handler);
  };
}

export async function closeSchoolStageNotification(tag: string): Promise<void> {
  if (typeof window === 'undefined' || !tag) return;
  const swReg = await ensurePushServiceWorker();
  const worker = swReg?.active || swReg?.waiting || swReg?.installing;
  if (worker) {
    try {
      worker.postMessage({ type: 'SCHOOLSTAGE_CLOSE_NOTIFICATION', tag });
    } catch {
      // ignore
    }
  }
  if (swReg && typeof swReg.getNotifications === 'function') {
    try {
      const existing = await swReg.getNotifications({ tag });
      existing.forEach((n) => n.close());
    } catch {
      // ignore
    }
  }
}

export function updateSchoolStageAppBadge(totalCount: number): void {
  if (typeof window === 'undefined') return;
  const count = Math.max(0, Math.floor(totalCount));

  // Update browser tab title with live unread + missed count
  try {
    document.title = count > 0 ? `(${count > 99 ? '99+' : count}) SchoolStage` : BASE_DOCUMENT_TITLE;
  } catch {
    // ignore
  }

  // Update PWA home-screen app icon badge (Android / iOS Safari 16.4+ / Chrome / Edge)
  const nav = navigator as Navigator & {
    setAppBadge?: (contents?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(count).catch(() => {});
    } else if (count === 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // ignore unsupported Badging API errors
  }
}

export async function dispatchSchoolStageNotification(
  payload: SchoolStagePushPayload,
  options?: { onlyWhenBackgrounded?: boolean }
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;
  if (options?.onlyWhenBackgrounded && document.visibilityState === 'visible') return false;

  const requireInteraction = Boolean(
    payload.requireInteraction || payload.kind === 'call' || payload.kind === 'missed_call'
  );
  const resolvedTag = payload.tag || payload.callId || `ss-${Date.now()}`;
  const resolvedUrl = payload.url || (payload.kind === 'page' ? '/updates' : '/chats');

  const swReg = await ensurePushServiceWorker();
  const worker = swReg?.active || swReg?.waiting || swReg?.installing;
  if (worker) {
    try {
      worker.postMessage({
        type: 'SCHOOLSTAGE_SHOW_NOTIFICATION',
        title: payload.title,
        body: payload.body,
        tag: resolvedTag,
        url: resolvedUrl,
        threadId: payload.threadId || '',
        pageId: payload.pageId || '',
        callId: payload.callId || '',
        callType: payload.callType || 'audio',
        kind: payload.kind || 'message',
        requireInteraction,
      });
      return true;
    } catch {
      // fall through to showNotification / Notification API
    }
  }

  if (swReg && typeof swReg.showNotification === 'function') {
    try {
      await swReg.showNotification(payload.title, {
        body: payload.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: resolvedTag,
        requireInteraction,
        data: {
          url: resolvedUrl,
          threadId: payload.threadId || '',
          pageId: payload.pageId || '',
          callId: payload.callId || '',
          callType: payload.callType || 'audio',
          kind: payload.kind || 'message',
        },
      });
      return true;
    } catch {
      // fall through to Window Notification
    }
  }

  try {
    new Notification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      tag: resolvedTag,
      requireInteraction,
    });
    return true;
  } catch {
    return false;
  }
}
