/* SchoolStage Firebase Cloud Messaging (FCM) Background Push Service Worker */
/* eslint-disable no-restricted-globals */

importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');

const DEFAULT_ICON = '/icon-192.png';
const DEFAULT_BADGE = '/icon-192.png';
const FIRESTORE_PROJECT_ID = 'gen-lang-client-0935124847';
const FIRESTORE_DATABASE_ID = 'ai-studio-schoolstage-158fd4d8-4457-40b1-88e3-32262dd92308';
const FIRESTORE_DOC_PREFIX = `projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/${FIRESTORE_DOC_PREFIX}`;
const SW_AUTH_DB = 'schoolstage-sw-auth';
const SW_AUTH_STORE = 'session';
const SW_AUTH_KEY = 'current';

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBxNYCXeP6Nly6XZuaOoZYdl0WFRO_ODrE',
  authDomain: 'gen-lang-client-0935124847.firebaseapp.com',
  projectId: FIRESTORE_PROJECT_ID,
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

function readSwAuthSession() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SW_AUTH_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SW_AUTH_STORE)) {
          db.createObjectStore(SW_AUTH_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction(SW_AUTH_STORE, 'readonly');
          const getReq = tx.objectStore(SW_AUTH_STORE).get(SW_AUTH_KEY);
          getReq.onsuccess = () => {
            db.close();
            resolve(getReq.result || null);
          };
          getReq.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function sanitizeSafeId(raw) {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
}

function extractPeerUid(chatId, myUid) {
  const safeChat = String(chatId || '');
  const safeMe = String(myUid || '');
  if (!safeChat || !safeMe) return '';
  if (safeChat.startsWith(`${safeMe}_`)) {
    return sanitizeSafeId(safeChat.slice(safeMe.length + 1));
  }
  if (safeChat.endsWith(`_${safeMe}`)) {
    return sanitizeSafeId(safeChat.slice(0, -(safeMe.length + 1)));
  }
  const parts = safeChat.split('__').filter(Boolean);
  if (parts.length === 2) {
    return sanitizeSafeId(parts[0] === safeMe ? parts[1] : parts[0]);
  }
  const singleParts = safeChat.split('_').filter(Boolean);
  if (singleParts.length === 2) {
    return sanitizeSafeId(singleParts[0] === safeMe ? singleParts[1] : singleParts[0]);
  }
  return '';
}

function formatTimeLabel() {
  try {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).slice(0, 40) || 'Now';
  } catch {
    return 'Now';
  }
}

async function refreshBadgeFromRemainingNotifications() {
  try {
    if (!self.navigator) return;
    const remaining = await self.registration.getNotifications();
    const count = Array.isArray(remaining) ? remaining.length : 0;
    if (count <= 0) {
      if (typeof self.navigator.clearAppBadge === 'function') {
        await self.navigator.clearAppBadge().catch(() => {});
      } else if (typeof self.navigator.setAppBadge === 'function') {
        await self.navigator.setAppBadge(0).catch(() => {});
      }
    } else if (typeof self.navigator.setAppBadge === 'function') {
      await self.navigator.setAppBadge(count).catch(() => {});
    }
  } catch {
    // ignore unsupported Badging API
  }
}

async function closeNotificationsForThread(chatId, tag) {
  try {
    const all = await self.registration.getNotifications();
    for (const n of all) {
      const nData = (n && n.data) || {};
      const nChat = nData.chatId || nData.threadId || '';
      if ((tag && n.tag === tag) || (chatId && (nChat === chatId || n.tag === `msg-${chatId}`))) {
        n.close();
      }
    }
  } catch {
    // ignore
  }
}

async function fetchUnreadPeerMessageIds(chatId, myUid, idToken) {
  try {
    const res = await fetch(`${FIRESTORE_REST_BASE}/chats/${encodeURIComponent(chatId)}:runQuery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'messages' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'readByPeer' },
              op: 'EQUAL',
              value: { booleanValue: false },
            },
          },
          limit: 25,
        },
      }),
    });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    const ids = [];
    for (const row of rows) {
      const docObj = row && row.document;
      if (!docObj || !docObj.name || !docObj.fields) continue;
      const senderUid =
        docObj.fields.senderUid && docObj.fields.senderUid.stringValue
          ? docObj.fields.senderUid.stringValue
          : '';
      if (!senderUid || senderUid === myUid) continue;
      const parts = String(docObj.name).split('/');
      const msgId = sanitizeSafeId(parts[parts.length - 1]);
      if (msgId) ids.push(msgId);
    }
    return ids;
  } catch {
    return [];
  }
}

async function markMessagesReadViaRest(chatId, messageId, authSession) {
  const safeChatId = sanitizeSafeId(chatId);
  if (!safeChatId || !authSession || !authSession.idToken || !authSession.uid) return { ok: false, status: 0 };

  const targetIds = new Set();
  const safeMsgId = sanitizeSafeId(messageId);
  if (safeMsgId) targetIds.add(safeMsgId);

  const queriedIds = await fetchUnreadPeerMessageIds(safeChatId, authSession.uid, authSession.idToken);
  for (const qId of queriedIds) targetIds.add(qId);

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authSession.idToken}`,
  };

  let lastStatus = 200;
  // Reset thread unreadCount first (matches firestore.rules hasOnly(['unreadCount', 'updatedAt']))
  try {
    const resetRes = await fetch(`${FIRESTORE_REST_BASE}:commit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${FIRESTORE_DOC_PREFIX}/chats/${safeChatId}`,
              fields: {
                unreadCount: { integerValue: '0' },
              },
            },
            updateMask: { fieldPaths: ['unreadCount'] },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
      }),
    });
    lastStatus = resetRes.status;
    if (resetRes.status === 401) return { ok: false, status: 401 };
  } catch {
    // continue trying message updates
  }

  // Update each message individually so an already-read message never aborts the rest
  for (const msgId of targetIds) {
    try {
      const msgRes = await fetch(`${FIRESTORE_REST_BASE}:commit`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: `${FIRESTORE_DOC_PREFIX}/chats/${safeChatId}/messages/${msgId}`,
                fields: {
                  readByPeer: { booleanValue: true },
                  status: { stringValue: 'read' },
                },
              },
              updateMask: { fieldPaths: ['readByPeer', 'status'] },
              updateTransforms: [
                { fieldPath: 'readAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
        }),
      });
      if (msgRes.status === 401) return { ok: false, status: 401 };
    } catch {
      // ignore individual update error
    }
  }

  return { ok: true, status: lastStatus };
}

async function sendInlineReplyViaRest(chatId, replyText, incomingMessageId, senderHint, authSession) {
  const safeChatId = sanitizeSafeId(chatId);
  const cleanText = String(replyText || '').trim().slice(0, 2000);
  if (!safeChatId || !cleanText || !authSession || !authSession.idToken || !authSession.uid) {
    return { ok: false, status: 0, replyId: '' };
  }

  // First mark incoming message(s) as read and reset unreadCount
  const readRes = await markMessagesReadViaRest(safeChatId, incomingMessageId, authSession);
  if (readRes.status === 401) return { ok: false, status: 401, replyId: '' };

  const myUid = sanitizeSafeId(authSession.uid);
  const peerUid = extractPeerUid(safeChatId, myUid) || sanitizeSafeId(senderHint);
  const replyId = sanitizeSafeId(`sw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const timestampLabel = formatTimeLabel();
  const senderName = String(authSession.name || 'Member').trim().slice(0, 80) || 'Member';
  const senderAvatarKey = String(authSession.avatarKey || 'avatar-parent').slice(0, 2048) || 'avatar-parent';

  const msgFields = {
    senderUid: { stringValue: myUid },
    senderName: { stringValue: senderName },
    senderAvatarKey: { stringValue: senderAvatarKey },
    kind: { stringValue: 'text' },
    status: { stringValue: 'sent' },
    deliveredAt: { nullValue: null },
    readAt: { nullValue: null },
    timestampLabel: { stringValue: timestampLabel },
    readByPeer: { booleanValue: false },
    deletedForEveryone: { booleanValue: false },
    deletedForUids: { arrayValue: { values: [] } },
    createdAtMs: { integerValue: String(Date.now()) },
    text: { stringValue: cleanText },
  };
  if (peerUid && peerUid !== myUid) {
    msgFields.receiverId = { stringValue: peerUid };
  }

  const res = await fetch(`${FIRESTORE_REST_BASE}:commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authSession.idToken}`,
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `${FIRESTORE_DOC_PREFIX}/chats/${safeChatId}/messages/${replyId}`,
            fields: msgFields,
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
        {
          update: {
            name: `${FIRESTORE_DOC_PREFIX}/chats/${safeChatId}`,
            fields: {
              lastMessage: { stringValue: cleanText.slice(0, 500) },
              lastMessageAt: { stringValue: timestampLabel },
            },
          },
          updateMask: { fieldPaths: ['lastMessage', 'lastMessageAt'] },
          updateTransforms: [
            { fieldPath: 'unreadCount', increment: { integerValue: '1' } },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    return { ok: false, status: res.status, replyId: '' };
  }
  return { ok: true, status: res.status, replyId };
}

async function broadcastToClients(payload) {
  try {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of clientsList) {
      try {
        c.postMessage(payload);
      } catch {
        // ignore closed client
      }
    }
    return clientsList;
  } catch {
    return [];
  }
}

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
  const isMessage = kind === 'message';

  const vibrate = isCall
    ? [500, 300, 500, 300]
    : isMissedCall
    ? [280, 120, 280]
    : [300, 150, 300];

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
      messageId: params.messageId || '',
      senderUid: params.senderUid || '',
      senderName: params.senderName || '',
      senderAvatarKey: params.senderAvatarKey || '',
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
  } else if (isMessage && chatId) {
    options.actions = [
      { action: 'reply', type: 'text', title: 'Reply', placeholder: 'Type a message...' },
      { action: 'mark_read', title: 'Mark as read' },
    ];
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
      messageId: data.messageId || '',
      senderUid: data.senderUid || '',
      senderName: data.senderName || '',
      senderAvatarKey: data.senderAvatarKey || '',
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
        tag: msg.tag || msg.callId || (msg.threadId ? `msg-${msg.threadId}` : 'schoolstage-alert'),
        url: msg.url,
        threadId: msg.threadId || '',
        chatId: msg.chatId || msg.threadId || '',
        messageId: msg.messageId || '',
        senderUid: msg.senderUid || '',
        senderName: msg.senderName || '',
        senderAvatarKey: msg.senderAvatarKey || '',
        pageId: msg.pageId || '',
        callId: msg.callId || '',
        callType: msg.callType || 'audio',
        kind: msg.kind || 'message',
        requireInteraction: msg.kind === 'call' || msg.kind === 'missed_call',
      })
    )
  );
});

self.addEventListener('notificationclick', (event) => {
  const action = event.action || 'open';
  const data = (event.notification && event.notification.data) || {};
  const chatId = data.chatId || data.threadId || '';
  const messageId = data.messageId || '';
  const senderUid = data.senderUid || '';
  const notifTag = event.notification ? event.notification.tag : '';
  const replyText = typeof event.reply === 'string' ? event.reply.trim() : '';

  event.notification.close();

  // 1. Direct inline reply straight from the phone's top notification shade (no app launch!)
  if (action === 'reply' && replyText && chatId) {
    event.waitUntil(
      (async () => {
        await closeNotificationsForThread(chatId, notifTag);
        const authSession = await readSwAuthSession();
        const restResult = await sendInlineReplyViaRest(
          chatId,
          replyText,
          messageId,
          senderUid,
          authSession
        );
        await refreshBadgeFromRemainingNotifications();
        if (restResult.ok) {
          await broadcastToClients({
            type: 'SCHOOLSTAGE_NOTIFICATION_REPLIED',
            action: 'reply',
            chatId,
            threadId: chatId,
            messageId,
            replyMessageId: restResult.replyId,
            replyText,
          });
        } else {
          // If the token expired or wasn't cached yet, ask any open tab to send via live Firebase SDK
          await broadcastToClients({
            type: 'SCHOOLSTAGE_INLINE_REPLY_FALLBACK',
            action: 'reply',
            chatId,
            threadId: chatId,
            messageId,
            senderUid,
            replyText,
          });
        }
      })()
    );
    return;
  }

  // 2. Mark-as-read straight from the notification shade (no app launch!)
  if (action === 'mark_read') {
    event.waitUntil(
      (async () => {
        await closeNotificationsForThread(chatId, notifTag);
        if (chatId) {
          const authSession = await readSwAuthSession();
          await markMessagesReadViaRest(chatId, messageId, authSession);
        }
        await refreshBadgeFromRemainingNotifications();
        await broadcastToClients({
          type: 'SCHOOLSTAGE_NOTIFICATION_MARKED_READ',
          action: 'mark_read',
          chatId,
          threadId: chatId,
          messageId,
          pageId: data.pageId || '',
          kind: data.kind || 'message',
        });
      })()
    );
    return;
  }

  // 3. Body tap / Call actions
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
    (async () => {
      if (!isCall && chatId) {
        void closeNotificationsForThread(chatId, notifTag);
        const authSession = await readSwAuthSession();
        void markMessagesReadViaRest(chatId, messageId, authSession).then(() =>
          refreshBadgeFromRemainingNotifications()
        );
      } else {
        void refreshBadgeFromRemainingNotifications();
      }

      const clientsList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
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
          messageId,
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
    })()
  );
});
