/* SchoolStage Firebase Cloud Messaging (FCM) Background Push Service Worker */
/* eslint-disable no-restricted-globals */

importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');

const DEFAULT_ICON = '/icon-192.png';
const DEFAULT_BADGE = '/icon-192.png';

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBxNYCXeP6Nly6XZuaOoZYdl0WFRO_ODrE',
  authDomain: 'gen-lang-client-0935124847.firebaseapp.com',
  projectId: 'gen-lang-client-0935124847',
  storageBucket: 'gen-lang-client-0935124847.firebasestorage.app',
  messagingSenderId: '1068260129179',
  appId: '1:1068260129179:web:72e724444a7ff00e56c93e',
};

try {
  if (typeof firebase !== 'undefined') {
    if (!firebase.apps || firebase.apps.length === 0) {
      firebase.initializeApp(FIREBASE_CONFIG);
    }
  }
} catch {
  // Ignore duplicate initialization if SW restarts
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function normalizePushKind(data) {
  const raw = String((data && (data.kind || data.type)) || 'message').toLowerCase();
  if (raw === 'call' || raw === 'voice_call' || raw === 'video_call') return 'call';
  if (raw === 'missed_call') return 'missed_call';
  if (raw === 'friend_request') return 'friend_request';
  if (raw === 'page' || raw === 'event') return raw;
  if (raw === 'catchup') return 'catchup';
  return 'message';
}

function resolveNotificationTargetUrl(data, fcmLink) {
  const kind = normalizePushKind(data);
  const chatId = data.threadId || data.chatId || '';
  if (data.url) return data.url;
  if (fcmLink) return fcmLink;
  if (kind === 'friend_request') {
    return '/find-friends';
  }
  if (kind === 'call' && data.callId) {
    return `/?incomingCallId=${encodeURIComponent(data.callId)}&autoAnswer=1&callType=${encodeURIComponent(
      data.callType === 'video' ? 'video' : 'audio'
    )}${chatId ? `&chat=${encodeURIComponent(chatId)}` : ''}`;
  }
  if (chatId) {
    return `/?chat=${encodeURIComponent(chatId)}`;
  }
  if (kind === 'page') {
    return data.pageId ? `/school/${encodeURIComponent(data.pageId)}` : '/updates';
  }
  return '/chats';
}

function buildNotificationOptions(params) {
  const kind = normalizePushKind(params);
  const chatId = params.threadId || params.chatId || '';
  const isCall = kind === 'call';
  const isMissedCall = kind === 'missed_call';
  const isCatchUp = kind === 'catchup';

  const vibrate = isCall
    ? [500, 200, 500, 200, 500]
    : isMissedCall
    ? [280, 120, 280]
    : [200, 100, 200];

  const options = {
    body: params.body || 'You have new activity on SchoolStage.',
    icon: params.icon || DEFAULT_ICON,
    badge: DEFAULT_BADGE,
    tag: isCall
      ? 'incoming-call'
      : params.tag || (chatId ? `msg-${chatId}` : `schoolstage-${kind}`),
    renotify: true,
    requireInteraction: isCall || isMissedCall || Boolean(params.requireInteraction && isCall),
    silent: false,
    vibrate,
    timestamp: Date.now(),
    data: {
      url: resolveNotificationTargetUrl({ ...params, threadId: chatId, kind }),
      threadId: chatId,
      chatId,
      pageId: params.pageId || '',
      callId: params.callId || '',
      callType: params.callType || 'audio',
      kind,
      type: params.type || kind,
    },
  };

  if (isCall) {
    options.actions = [
      { action: 'answer', title: 'Answer' },
      { action: 'decline', title: 'Decline' },
    ];
  } else if (isMissedCall) {
    options.actions = [
      { action: 'callback', title: 'Call Back' },
      { action: 'open', title: 'Open Chat' },
    ];
  } else if (isCatchUp) {
    options.actions = [{ action: 'open', title: 'View Missed Activity' }];
  }

  return options;
}

function showPayloadNotification(payload) {
  const notif = (payload && payload.notification) || {};
  const data = (payload && payload.data) || {};
  const kind = normalizePushKind(data);
  const rawType = String(data.type || '').toLowerCase();
  const callType =
    data.callType === 'video' || rawType === 'video_call' ? 'video' : 'audio';
  const chatId = data.threadId || data.chatId || '';
  const title =
    notif.title ||
    data.title ||
    data.senderName ||
    (kind === 'call'
      ? `Incoming ${callType === 'video' ? 'Video' : 'Voice'} Call`
      : kind === 'missed_call'
      ? `Missed ${callType === 'video' ? 'Video' : 'Voice'} Call`
      : 'SchoolStage');
  const body =
    notif.body ||
    data.body ||
    (kind === 'call'
      ? `Incoming ${callType === 'video' ? 'Video' : 'Voice'} Call`
      : kind === 'friend_request'
      ? 'Sent you a friend request on SchoolStage'
      : data.messageKind === 'voice'
      ? '🎤 Voice note'
      : 'You have a new update on SchoolStage.');
  const tag =
    kind === 'call'
      ? 'incoming-call'
      : data.tag || notif.tag || (chatId ? `msg-${chatId}` : `schoolstage-${kind}`);
  const fcmLink = payload && payload.fcmOptions ? payload.fcmOptions.link : '';
  const targetUrl = resolveNotificationTargetUrl({ ...data, threadId: chatId, kind }, fcmLink);

  // Update PWA home-screen app icon badge dot (Android / Chrome / iOS Safari 16.4+)
  try {
    if (self.navigator && typeof self.navigator.setAppBadge === 'function') {
      const parsedCount = Number(data.unreadCount);
      if (Number.isFinite(parsedCount) && parsedCount > 0) {
        void self.navigator.setAppBadge(Math.floor(parsedCount)).catch(() => {});
      } else {
        void self.navigator.setAppBadge().catch(() => {});
      }
    }
  } catch {
    // Ignore unsupported Badging API
  }

  return self.registration.showNotification(
    title,
    buildNotificationOptions({
      body,
      icon: notif.icon || data.icon || DEFAULT_ICON,
      tag,
      url: targetUrl,
      threadId: chatId,
      chatId,
      pageId: data.pageId || '',
      callId: data.callId || '',
      callType,
      kind,
      type: data.type || kind,
      requireInteraction: kind === 'call' || kind === 'missed_call',
    })
  );
}

try {
  if (typeof firebase !== 'undefined' && typeof firebase.messaging === 'function') {
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      return showPayloadNotification(payload);
    });
  }
} catch {
  // Messaging API unavailable in this worker context; generic push fallback remains active
}

self.addEventListener('push', (event) => {
  // Fallback for raw Web Push payloads sent directly to the SW when app is closed
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'SchoolStage', body: event.data.text() } };
  }
  // FCM SDK already handles standard Firebase payloads via onBackgroundMessage
  if (payload && (payload.fcmMessageId || payload.from)) return;
  event.waitUntil(showPayloadNotification(payload));
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (msg.type === 'SCHOOLSTAGE_CLOSE_ALL_NOTIFICATIONS') {
    event.waitUntil(
      self.registration.getNotifications().then((notifications) => {
        notifications.forEach((n) => n.close());
      })
    );
    return;
  }

  if (msg.type === 'SCHOOLSTAGE_CLOSE_NOTIFICATION' && msg.tag) {
    event.waitUntil(
      self.registration.getNotifications({ tag: msg.tag }).then((list) => {
        list.forEach((n) => n.close());
      })
    );
    return;
  }

  if (msg.type !== 'SCHOOLSTAGE_SHOW_NOTIFICATION') return;

  const title = msg.title || 'SchoolStage';
  event.waitUntil(
    self.registration.showNotification(
      title,
      buildNotificationOptions({
        body: msg.body || '',
        icon: msg.icon || DEFAULT_ICON,
        tag: msg.tag || msg.callId || 'schoolstage-alert',
        url: msg.url,
        threadId: msg.threadId || '',
        pageId: msg.pageId || '',
        callId: msg.callId || '',
        callType: msg.callType || 'audio',
        kind: msg.kind || 'message',
        requireInteraction: true,
      })
    )
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const action = event.action || 'open';
  const data = (event.notification && event.notification.data) || {};
  const chatId = data.chatId || data.threadId || '';
  const callId = data.callId || '';
  const isCall = normalizePushKind(data) === 'call' || Boolean(callId);
  const shouldAutoAnswer = isCall && action !== 'decline';
  const baseTargetUrl = resolveNotificationTargetUrl(data);
  const answerUrl = callId
    ? `/?incomingCallId=${encodeURIComponent(callId)}&autoAnswer=1&callType=${encodeURIComponent(
        data.callType === 'video' ? 'video' : 'audio'
      )}${chatId ? `&chat=${encodeURIComponent(chatId)}` : ''}`
    : baseTargetUrl;
  const targetUrl = shouldAutoAnswer ? answerUrl : baseTargetUrl;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      const schoolStageTab = clientsList.find((c) => {
        try {
          return c.url.startsWith('https://schoolstages.org');
        } catch {
          return false;
        }
      });
      const sameOrigin = clientsList.filter((c) => {
        try {
          return new URL(c.url).origin === self.location.origin;
        } catch {
          return true;
        }
      });
      const preferred =
        schoolStageTab ||
        sameOrigin.find((c) => c.visibilityState === 'visible') ||
        sameOrigin[0] ||
        clientsList[0];

      if (preferred) {
        const openChatPayload = {
          type: 'OPEN_CHAT',
          chatId,
        };
        const legacyPayload = {
          type: 'SCHOOLSTAGE_NOTIFICATION_CLICK',
          action: shouldAutoAnswer ? 'answer' : action,
          url: targetUrl,
          threadId: chatId,
          chatId,
          pageId: data.pageId || '',
          callId,
          incomingCallId: callId,
          autoAnswer: shouldAutoAnswer,
          callType: data.callType || 'audio',
          kind: isCall ? 'call' : data.kind || '',
        };
        const sendMessages = () => {
          if (!isCall && chatId) preferred.postMessage(openChatPayload);
          preferred.postMessage(legacyPayload);
        };
        if (action !== 'decline' && 'focus' in preferred) {
          return preferred.focus().then(sendMessages, sendMessages);
        }
        sendMessages();
        return undefined;
      }

      if (action === 'decline') return undefined;
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
