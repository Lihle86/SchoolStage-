import { getToken, onMessage, type MessagePayload } from 'firebase/messaging';
import {
  ensureAnonymousFirebaseAuth,
  FIREBASE_VAPID_KEY,
  getFirebaseMessagingSafe,
} from '../firebase';
import {
  getCloudFirebaseIdToken,
  getCloudUserFcmTokens,
  type PushTokenProfileMeta,
  saveCloudUserFcmTokenDetailed,
  sendPushNotification,
} from './firebaseCloud';
import { readSoundPrefs } from '../utils/soundAndVibration';

export { getCloudUserFcmTokens, sendPushNotification };

export interface SchoolStagePushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  threadId?: string;
  chatId?: string;
  messageId?: string;
  pageId?: string;
  callId?: string;
  callType?: 'audio' | 'video';
  senderUid?: string;
  senderName?: string;
  senderAvatarKey?: string;
  kind?: 'message' | 'call' | 'missed_call' | 'event' | 'page' | 'catchup' | 'friend_request';
  requireInteraction?: boolean;
}

export interface SchoolStageNotificationActionEvent {
  action: 'open' | 'answer' | 'decline' | 'callback' | 'reply' | 'mark_read';
  url: string;
  threadId?: string;
  messageId?: string;
  senderUid?: string;
  replyText?: string;
  replyFallback?: boolean;
  pageId?: string;
  callId?: string;
  incomingCallId?: string;
  autoAnswer?: boolean;
  callType?: 'audio' | 'video';
  kind?: string;
}

const PUSH_TOKEN_STORAGE_KEY = 'schoolstage_fcm_token_v1';
const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';
const BASE_DOCUMENT_TITLE = 'SchoolStage — South African School Heritage & Talent Network';

let rootSwRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

function isUsableVapidKey(rawKey: string): boolean {
  const trimmed = rawKey.trim();
  return Boolean(trimmed) && !trimmed.includes('YOUR_FIREBASE_WEB_PUSH_VAPID_KEY');
}

export async function ensureRootAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (!rootSwRegistrationPromise) {
    rootSwRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(async (reg) => {
        if (reg.active) return reg;
        try {
          const ready = await Promise.race([
            navigator.serviceWorker.ready,
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
          ]);
          return ready || reg;
        } catch {
          return reg;
        }
      })
      .catch(async () => {
        try {
          return (await navigator.serviceWorker.getRegistration('/')) ?? null;
        } catch {
          return null;
        }
      });
  }
  return rootSwRegistrationPromise;
}

export async function ensurePushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  void ensureRootAppServiceWorker();
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/firebase-messaging-sw.js', { scope: FCM_SW_SCOPE })
      .then(async (reg) => {
        if (reg.active) return reg;
        const pending = reg.installing || reg.waiting;
        if (pending) {
          await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(resolve, 2500);
            pending.addEventListener('statechange', () => {
              if (pending.state === 'activated' || pending.state === 'redundant') {
                window.clearTimeout(timeout);
                resolve();
              }
            });
          });
        }
        return reg;
      })
      .catch(async () => {
        try {
          return (await navigator.serviceWorker.getRegistration(FCM_SW_SCOPE)) ?? null;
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

export async function syncFcmTokenWithBackend(
  fcmToken: string,
  authSessionToken?: string | null,
  profile?: PushTokenProfileMeta
): Promise<{ savedToFirestore: boolean; error?: string }> {
  const cleanToken = (fcmToken || '').trim();
  if (cleanToken.length < 20 || cleanToken.length > 512) {
    return { savedToFirestore: false, error: 'FCM token was empty or invalid.' };
  }

  const cloudRes = await saveCloudUserFcmTokenDetailed(cleanToken, profile);

  if (authSessionToken) {
    const firebaseIdToken = await getCloudFirebaseIdToken().catch(() => null);
    try {
      await fetch('/api/push/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSessionToken}`,
        },
        body: JSON.stringify({
          fcmToken: cleanToken,
          ...(firebaseIdToken ? { firebaseIdToken } : {}),
        }),
      });
    } catch {
      // ignore transient offline error; will sync on next reconnect
    }
  }

  return { savedToFirestore: cloudRes.ok, error: cloudRes.error };
}

export async function dispatchPushAlertViaBackend(params: {
  authSessionToken?: string | null;
  recipientUid: string;
  title: string;
  body: string;
  kind: 'message' | 'call' | 'missed_call' | 'page';
  threadId?: string;
  callId?: string;
  callType?: 'audio' | 'video';
  pageId?: string;
  tag?: string;
  url?: string;
}): Promise<void> {
  if (!params.authSessionToken || !params.recipientUid) return;
  try {
    await fetch('/api/push/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.authSessionToken}`,
      },
      body: JSON.stringify({
        recipientUid: params.recipientUid,
        title: params.title,
        body: params.body,
        kind: params.kind,
        threadId: params.threadId,
        callId: params.callId,
        callType: params.callType,
        pageId: params.pageId,
        tag: params.tag,
        url: params.url,
      }),
    });
  } catch {
    // ignore offline errors; Firestore real-time + SW fallback still runs on recipient open
  }
}

export async function requestPushNotificationPermission(options?: {
  authSessionToken?: string | null;
  profile?: PushTokenProfileMeta;
}): Promise<{
  granted: boolean;
  permission: NotificationPermission | 'unsupported';
  fcmToken: string | null;
  vapidConfigured: boolean;
  savedToFirestore: boolean;
  errorMessage?: string;
}> {
  const vapidConfigured = isUsableVapidKey(FIREBASE_VAPID_KEY);
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return {
      granted: false,
      permission: 'unsupported',
      fcmToken: null,
      vapidConfigured,
      savedToFirestore: false,
      errorMessage: 'Notifications are not supported in this browser view.',
    };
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
    return {
      granted: false,
      permission,
      fcmToken: null,
      vapidConfigured,
      savedToFirestore: false,
      errorMessage:
        permission === 'denied'
          ? 'Notifications are blocked in your browser or phone settings.'
          : 'Notification permission was not granted yet.',
    };
  }

  // Silently establish a Firebase Auth session (Anonymous Auth) if needed so token saving never blocks
  void ensureAnonymousFirebaseAuth();

  await ensureRootAppServiceWorker();
  const swReg = await ensurePushServiceWorker();
  let fcmToken: string | null = getStoredFcmToken();
  let tokenError: string | undefined;

  if (!swReg) {
    tokenError = 'Could not register firebase-messaging-sw.js service worker.';
  } else {
    try {
      const messaging = await getFirebaseMessagingSafe();
      if (!messaging) {
        tokenError = 'Firebase Cloud Messaging is not supported in this browser context.';
      } else {
        const freshToken = await getToken(messaging, {
          serviceWorkerRegistration: swReg,
          ...(vapidConfigured ? { vapidKey: FIREBASE_VAPID_KEY } : {}),
        });
        if (freshToken) {
          fcmToken = freshToken;
          try {
            window.localStorage.setItem(PUSH_TOKEN_STORAGE_KEY, freshToken);
          } catch {
            // ignore storage quota errors
          }
        } else {
          tokenError = 'Firebase did not return a push token for this device.';
        }
      }
    } catch (err) {
      tokenError = err instanceof Error ? err.message : String(err);
    }
  }

  let savedToFirestore = false;
  let errorMessage = tokenError;
  if (fcmToken) {
    const syncRes = await syncFcmTokenWithBackend(
      fcmToken,
      options?.authSessionToken,
      options?.profile
    );
    savedToFirestore = syncRes.savedToFirestore;
    if (!savedToFirestore && syncRes.error) {
      errorMessage = syncRes.error;
    } else if (savedToFirestore) {
      errorMessage = undefined;
    }
  }

  return {
    granted,
    permission,
    fcmToken,
    vapidConfigured,
    savedToFirestore,
    ...(errorMessage ? { errorMessage } : {}),
  };
}

export async function subscribeForegroundPushMessages(
  onPayload: (payload: SchoolStagePushPayload) => void
): Promise<() => void> {
  if (typeof window === 'undefined') return () => {};
  let unsubFcm: (() => void) | null = null;

  try {
    const messaging = await getFirebaseMessagingSafe();
    if (messaging) {
      unsubFcm = onMessage(messaging, (payload: MessagePayload) => {
        const data = payload.data || {};
        const rawKind = String(data.kind || data.type || 'message').toLowerCase();
        const kind: SchoolStagePushPayload['kind'] =
          rawKind === 'call' || rawKind === 'voice_call' || rawKind === 'video_call'
            ? 'call'
            : rawKind === 'missed_call' ||
              rawKind === 'event' ||
              rawKind === 'page' ||
              rawKind === 'catchup' ||
              rawKind === 'friend_request'
            ? rawKind
            : 'message';
        const callType: 'audio' | 'video' =
          data.callType === 'video' || rawKind === 'video_call' ? 'video' : 'audio';
        const chatId = data.threadId || data.chatId || undefined;
        const title = payload.notification?.title || data.title || data.senderName || 'SchoolStage';
        const body =
          payload.notification?.body ||
          data.body ||
          (kind === 'call'
            ? `Incoming ${callType === 'video' ? 'Video' : 'Voice'} Call`
            : kind === 'friend_request'
            ? 'Sent you a friend request on SchoolStage'
            : 'New update on SchoolStage');
        const resolvedUrl =
          data.url ||
          (kind === 'call' && data.callId
            ? `/?call=${encodeURIComponent(data.callId)}${
                chatId ? `&chat=${encodeURIComponent(chatId)}` : ''
              }`
            : kind === 'friend_request'
            ? '/find-friends'
            : chatId
            ? `/?chat=${encodeURIComponent(chatId)}`
            : kind === 'page'
            ? data.pageId
              ? `/school/${encodeURIComponent(data.pageId)}`
              : '/updates'
            : '/chats');
        onPayload({
          title,
          body,
          tag: data.tag || data.callId || (chatId ? `msg-${chatId}` : 'schoolstage-alert'),
          url: resolvedUrl,
          threadId: chatId,
          chatId,
          pageId: data.pageId,
          callId: data.callId,
          callType,
          senderUid: data.senderUid || data.fromUserId || data.callerUid,
          senderName: data.senderName || title,
          senderAvatarKey: data.senderAvatarKey,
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

export function clearAllSchoolStageNotifications(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    void navigator.serviceWorker?.ready
      .then((reg) =>
        reg
          .getNotifications()
          .then((list) => list.forEach((n) => n.close()))
      )
      .catch(() => {});
    if (typeof navigator.serviceWorker.getRegistration === 'function') {
      void navigator.serviceWorker
        .getRegistration(FCM_SW_SCOPE)
        .then((reg) =>
          reg
            ? reg.getNotifications().then((list) => list.forEach((n) => n.close()))
            : undefined
        )
        .catch(() => {});
    }
  } catch {
    // ignore unsupported SW notification API
  }
}

export function subscribeServiceWorkerNotificationActions(
  onAction: (evt: SchoolStageNotificationActionEvent) => void
): () => void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return () => {};
  const handler = (event: MessageEvent) => {
    const data = event.data;
    if (!data) return;

    if (
      data.type === 'SCHOOLSTAGE_NOTIFICATION_REPLIED' ||
      data.type === 'SCHOOLSTAGE_INLINE_REPLY_FALLBACK'
    ) {
      const chatId =
        typeof data.chatId === 'string' && data.chatId
          ? data.chatId
          : typeof data.threadId === 'string'
          ? data.threadId
          : '';
      if (chatId) {
        void closeSchoolStageNotification(`msg-${chatId}`);
      }
      onAction({
        action: 'reply',
        url: chatId ? `/?chat=${encodeURIComponent(chatId)}` : '/chats',
        threadId: chatId || undefined,
        messageId: typeof data.messageId === 'string' ? data.messageId : undefined,
        senderUid: typeof data.senderUid === 'string' ? data.senderUid : undefined,
        replyText: typeof data.replyText === 'string' ? data.replyText : undefined,
        replyFallback: data.type === 'SCHOOLSTAGE_INLINE_REPLY_FALLBACK',
        kind: 'message',
      });
      return;
    }

    if (data.type === 'SCHOOLSTAGE_NOTIFICATION_MARKED_READ') {
      const chatId =
        typeof data.chatId === 'string' && data.chatId
          ? data.chatId
          : typeof data.threadId === 'string'
          ? data.threadId
          : '';
      if (chatId) {
        void closeSchoolStageNotification(`msg-${chatId}`);
      }
      onAction({
        action: 'mark_read',
        url: chatId ? `/?chat=${encodeURIComponent(chatId)}` : '/chats',
        threadId: chatId || undefined,
        messageId: typeof data.messageId === 'string' ? data.messageId : undefined,
        pageId: typeof data.pageId === 'string' ? data.pageId : undefined,
        kind: typeof data.kind === 'string' ? data.kind : 'message',
      });
      return;
    }

    if (data.type === 'OPEN_CHAT') {
      const chatId = typeof data.chatId === 'string' ? data.chatId : '';
      if (chatId) {
        void closeSchoolStageNotification(`msg-${chatId}`);
      } else {
        clearAllSchoolStageNotifications();
      }
      onAction({
        action: 'open',
        url: chatId ? `/?chatId=${encodeURIComponent(chatId)}` : '/chats',
        threadId: chatId || undefined,
        kind: 'message',
      });
      return;
    }
    if (data.type !== 'SCHOOLSTAGE_NOTIFICATION_CLICK') return;
    const targetThreadId =
      typeof data.threadId === 'string' && data.threadId
        ? data.threadId
        : typeof data.chatId === 'string'
        ? data.chatId
        : '';
    if (targetThreadId && data.kind !== 'call') {
      void closeSchoolStageNotification(`msg-${targetThreadId}`);
    } else if (data.kind !== 'call') {
      clearAllSchoolStageNotifications();
    }
    onAction({
      action:
        data.action === 'answer' ||
        data.action === 'decline' ||
        data.action === 'callback' ||
        data.action === 'reply' ||
        data.action === 'mark_read'
          ? data.action
          : 'open',
      url: typeof data.url === 'string' ? data.url : '/chats',
      threadId: targetThreadId || undefined,
      messageId: typeof data.messageId === 'string' ? data.messageId : undefined,
      pageId: typeof data.pageId === 'string' ? data.pageId : undefined,
      callId: typeof data.callId === 'string' ? data.callId : undefined,
      incomingCallId:
        typeof data.incomingCallId === 'string'
          ? data.incomingCallId
          : typeof data.callId === 'string'
          ? data.callId
          : undefined,
      autoAnswer: Boolean(data.autoAnswer || data.action === 'answer'),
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
  const isSpecificTag =
    tag === 'incoming-call' || tag.startsWith('call-') || tag.startsWith('msg-');
  const regs = await Promise.all([
    ensureRootAppServiceWorker(),
    ensurePushServiceWorker(),
  ]);
  for (const swReg of regs) {
    if (!swReg) continue;
    const worker = swReg.active || swReg.waiting || swReg.installing;
    if (worker) {
      try {
        worker.postMessage({
          type: isSpecificTag
            ? 'SCHOOLSTAGE_CLOSE_NOTIFICATION'
            : 'SCHOOLSTAGE_CLOSE_ALL_NOTIFICATIONS',
          tag,
        });
      } catch {
        // ignore
      }
    }
    if (typeof swReg.getNotifications === 'function') {
      try {
        const existing = isSpecificTag
          ? await swReg.getNotifications({ tag })
          : await swReg.getNotifications();
        existing.forEach((n) => n.close());
      } catch {
        // ignore
      }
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
  if (typeof navigator !== 'undefined' && 'setAppBadge' in navigator) {
    const nav = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    try {
      if (count > 0) {
        void nav.setAppBadge?.(count).catch(() => {});
      } else {
        void nav.clearAppBadge?.().catch(() => {});
      }
    } catch {
      // ignore unsupported Badging API errors
    }
  }

  if (count === 0) {
    clearAllSchoolStageNotifications();
  }
}

type ExtendedNotificationAction = {
  action: string;
  title: string;
  type?: 'button' | 'text';
  placeholder?: string;
};

type ExtendedNotificationOptions = NotificationOptions & {
  vibrate?: number[];
  renotify?: boolean;
  actions?: ExtendedNotificationAction[];
};

export async function dispatchSchoolStageNotification(
  payload: SchoolStagePushPayload,
  options?: { onlyWhenBackgrounded?: boolean }
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;
  if (
    options?.onlyWhenBackgrounded &&
    document.visibilityState === 'visible' &&
    document.hasFocus()
  ) {
    return false;
  }

  const prefs = readSoundPrefs();
  const kind = payload.kind || 'message';
  const chatId = payload.chatId || payload.threadId || '';
  const displayBody =
    prefs.showMessagePreview === false
      ? kind === 'page' || kind === 'event'
        ? 'New page update — tap to open'
        : kind === 'call'
        ? 'Incoming call — tap to answer'
        : kind === 'missed_call'
        ? 'Missed call — tap to view'
        : kind === 'friend_request'
        ? 'New friend request — tap to open'
        : 'New message — tap to open'
      : payload.body;
  const requireInteraction = Boolean(
    payload.requireInteraction || kind === 'call' || kind === 'missed_call'
  );
  const resolvedTag =
    payload.tag ||
    (kind === 'call' ? 'incoming-call' : payload.callId || (chatId ? `msg-${chatId}` : 'schoolstage-alert'));
  const resolvedUrl =
    payload.url ||
    (kind === 'call' && payload.callId
      ? `/?incomingCallId=${encodeURIComponent(payload.callId)}&autoAnswer=1&callType=${encodeURIComponent(
          payload.callType === 'video' ? 'video' : 'audio'
        )}${chatId ? `&chat=${encodeURIComponent(chatId)}` : ''}`
      : kind === 'friend_request'
      ? '/find-friends'
      : chatId
      ? `/?chat=${encodeURIComponent(chatId)}`
      : kind === 'page'
      ? payload.pageId
        ? `/school/${encodeURIComponent(payload.pageId)}`
        : '/updates'
      : '/chats');
  const vibrate =
    kind === 'call'
      ? [500, 300, 500, 300]
      : kind === 'missed_call'
      ? [280, 120, 280]
      : [300, 150, 300];

  const actions: ExtendedNotificationAction[] | undefined =
    kind === 'call'
      ? [
          { action: 'answer', title: 'Answer' },
          { action: 'decline', title: 'Decline' },
        ]
      : kind === 'missed_call'
      ? [
          { action: 'callback', title: 'Call Back' },
          { action: 'open', title: 'Open Chat' },
        ]
      : kind === 'message' && chatId
      ? [
          { action: 'reply', type: 'text', title: 'Reply', placeholder: 'Type a message...' },
          { action: 'mark_read', title: 'Mark as read' },
        ]
      : undefined;

  // Prefer the root PWA service worker or FCM service worker so top-bar status notifications belong to the installed app
  let swReg: ServiceWorkerRegistration | null = await ensureRootAppServiceWorker();
  if ((!swReg || typeof swReg.showNotification !== 'function') && 'serviceWorker' in navigator) {
    try {
      swReg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
      ]);
    } catch {
      swReg = null;
    }
  }
  if (!swReg) {
    swReg = await ensurePushServiceWorker();
  }

  if (swReg && typeof swReg.showNotification === 'function') {
    try {
      const swOptions: ExtendedNotificationOptions = {
        body: displayBody,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: resolvedTag,
        renotify: true,
        requireInteraction,
        silent: false,
        vibrate,
        data: {
          url: resolvedUrl,
          threadId: chatId,
          chatId,
          messageId: payload.messageId || '',
          senderUid: payload.senderUid || '',
          senderName: payload.senderName || '',
          senderAvatarKey: payload.senderAvatarKey || '',
          pageId: payload.pageId || '',
          callId: payload.callId || '',
          callType: payload.callType || 'audio',
          kind,
        },
        ...(actions ? { actions } : {}),
      };
      await swReg.showNotification(payload.title, swOptions);
      return true;
    } catch {
      // fall through to postMessage / Notification API
    }
  }

  const worker = swReg?.active || swReg?.waiting || swReg?.installing;
  if (worker) {
    try {
      worker.postMessage({
        type: 'SCHOOLSTAGE_SHOW_NOTIFICATION',
        title: payload.title,
        body: displayBody,
        icon: '/icon-192.png',
        tag: resolvedTag,
        url: resolvedUrl,
        threadId: chatId,
        chatId,
        messageId: payload.messageId || '',
        senderUid: payload.senderUid || '',
        senderName: payload.senderName || '',
        senderAvatarKey: payload.senderAvatarKey || '',
        pageId: payload.pageId || '',
        callId: payload.callId || '',
        callType: payload.callType || 'audio',
        kind,
        requireInteraction,
        silent: false,
        vibrate,
      });
      return true;
    } catch {
      // fall through to Window Notification
    }
  }

  try {
    new Notification(payload.title, {
      body: displayBody,
      icon: '/icon-192.png',
      tag: resolvedTag,
      requireInteraction,
      silent: false,
    });
    return true;
  } catch {
    return false;
  }
}

export async function sendTestPhoneNotification(): Promise<{
  sent: boolean;
  permission: NotificationPermission | 'unsupported';
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return { sent: false, permission: 'unsupported' };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    const req = await requestPushNotificationPermission();
    permission = req.permission === 'unsupported' ? 'denied' : req.permission;
  } else if (permission === 'granted') {
    await ensureRootAppServiceWorker();
    void ensurePushServiceWorker();
  }

  if (permission !== 'granted') {
    return { sent: false, permission };
  }

  const sent = await dispatchSchoolStageNotification({
    title: 'SchoolStage Alerts Active',
    body: 'New messages, friend requests, and calls will pop up here with sound and vibration.',
    kind: 'message',
    url: '/chats',
    tag: `schoolstage-test-${Date.now()}`,
  });

  return { sent, permission };
}
