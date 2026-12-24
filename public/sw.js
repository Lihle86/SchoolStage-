/* SchoolStage Root PWA Service Worker (Offline Shell + Top-Bar Notifications & Call Alerts) */
/* eslint-disable no-restricted-globals */

const CACHE_NAME = 'schoolstage-app-__SCHOOLSTAGE_BUILD_ID__';
const DEFAULT_ICON = '/icon-192.png';
const DEFAULT_BADGE = '/icon-192.png';
const SHELL_ASSETS = [
  '/manifest.json',
  '/icon-192.png',
  '/icons/icon-192.png',
  '/icons/playstore-icon-512.png',
  '/icons/icon-512-maskable.png',
];

const FIRESTORE_PROJECT_ID = 'gen-lang-client-0935124847';
const FIRESTORE_DATABASE_ID = 'ai-studio-schoolstage-158fd4d8-4457-40b1-88e3-32262dd92308';
const FIRESTORE_DOC_PREFIX = `projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/${FIRESTORE_DOC_PREFIX}`;
const SW_AUTH_DB = 'schoolstage-sw-auth';
const SW_AUTH_STORE = 'session';
const SW_AUTH_KEY = 'current';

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
  if (safeChat.startsWith(`${safeMe}_`)) return sanitizeSafeId(safeChat.slice(safeMe.length + 1));
  if (safeChat.endsWith(`_${safeMe}`)) return sanitizeSafeId(safeChat.slice(0, -(safeMe.length + 1)));
  const parts = safeChat.split('__').filter(Boolean);
  if (parts.length === 2) return sanitizeSafeId(parts[0] === safeMe ? parts[1] : parts[0]);
  const singleParts = safeChat.split('_').filter(Boolean);
  if (singleParts.length === 2) return sanitizeSafeId(singleParts[0] === safeMe ? singleParts[1] : singleParts[0]);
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
  try {
    const resetRes = await fetch(`${FIRESTORE_REST_BASE}:commit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${FIRESTORE_DOC_PREFIX}/chats/${safeChatId}`,
              fields: { unreadCount: { integerValue: '0' } },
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
    // continue
  }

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
      // ignore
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

  if (!res.ok) return { ok: false, status: res.status, replyId: '' };
  return { ok: true, status: res.status, replyId };
}

async function broadcastToClients(payload) {
  try {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of clientsList) {
      try {
        c.postMessage(payload);
      } catch {
        // ignore
      }
    }
    return clientsList;
  } catch {
    return [];
  }
}

function buildNotificationOptions(params) {
  const kind = params.kind || 'message';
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
      : params.tag || (chatId ? `msg-${chatId}` : `schoolstage-${kind}-${Date.now()}`),
    renotify: true,
    requireInteraction: isCall || isMissedCall || Boolean(params.requireInteraction && isCall),
    silent: false,
    vibrate,
    timestamp: Date.now(),
    data: {
      url:
        params.url ||
        (kind === 'call' && params.callId
          ? `/?incomingCallId=${encodeURIComponent(params.callId)}&autoAnswer=1&callType=${encodeURIComponent(
              params.callType === 'video' ? 'video' : 'audio'
            )}${chatId ? `&chat=${encodeURIComponent(chatId)}` : ''}`
          : kind === 'friend_request'
          ? '/find-friends'
          : chatId
          ? `/?chat=${encodeURIComponent(chatId)}`
          : kind === 'page'
          ? params.pageId
            ? `/school/${encodeURIComponent(params.pageId)}`
            : '/updates'
          : '/chats'),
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

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (k) =>
                k !== CACHE_NAME &&
                (k.startsWith('schoolstage-app-') ||
                  k.startsWith('workbox-precache-') ||
                  k.startsWith('workbox-runtime-'))
            )
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
          clientsList.forEach((client) => {
            try {
              client.postMessage({ type: 'SCHOOLSTAGE_SW_UPDATED', version: CACHE_NAME });
            } catch {
              // ignore
            }
          });
        })
      )
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws') ||
    url.pathname === '/sw.js' ||
    url.pathname === '/firebase-messaging-sw.js'
  ) {
    return;
  }

  // HTML navigations: STRICT Network-First (never serve stale index.html when online)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(req.url, { cache: 'no-store' }))
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          const rootCached = await caches.match('/');
          return rootCached || Response.error();
        })
    );
    return;
  }

  // JS / CSS / JSON / WebManifest: STRICT Network-First so phones always run latest deployed code
  if (/\.(?:css|js|mjs|json|webmanifest)$/i.test(url.pathname)) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          return cached || Response.error();
        })
    );
    return;
  }

  // Static media / icons / fonts: Stale-While-Revalidate for fast rendering with background refresh
  if (/\.(?:png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => cached || Response.error());
        return cached || networkFetch;
      })
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    const text = event.data ? event.data.text() : '';
    payload = { notification: { title: 'SchoolStage', body: text || 'New activity on SchoolStage' } };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const rawKind = String(data.kind || data.type || 'message').toLowerCase();
  const kind =
    rawKind === 'voice_call' || rawKind === 'video_call'
      ? 'call'
      : rawKind === 'friend_request' ||
        rawKind === 'missed_call' ||
        rawKind === 'page' ||
        rawKind === 'event' ||
        rawKind === 'catchup'
      ? rawKind
      : 'message';
  const callType = data.callType === 'video' ? 'video' : 'audio';
  const title =
    notif.title ||
    data.title ||
    (kind === 'call'
      ? `Incoming ${callType === 'video' ? 'Video' : 'Voice'} Call`
      : kind === 'missed_call'
      ? `Missed ${callType === 'video' ? 'Video' : 'Voice'} Call`
      : 'SchoolStage');
  const body = notif.body || data.body || 'You have a new update on SchoolStage.';
  const tag = data.tag || data.callId || notif.tag || `schoolstage-${kind}`;
  const targetUrl =
    data.url ||
    (payload.fcmOptions && payload.fcmOptions.link) ||
    (kind === 'friend_request'
      ? '/find-friends'
      : kind === 'call' && data.callId
      ? `/?call=${encodeURIComponent(data.callId)}&callType=${encodeURIComponent(callType)}${
          data.threadId ? `&chat=${encodeURIComponent(data.threadId)}` : ''
        }`
      : kind === 'page'
      ? data.pageId
        ? `/school/${encodeURIComponent(data.pageId)}`
        : '/updates'
      : '/chats');

  event.waitUntil(
    self.registration.showNotification(
      title,
      buildNotificationOptions({
        body,
        icon: notif.icon || DEFAULT_ICON,
        tag,
        url: targetUrl,
        threadId: data.threadId || data.chatId || '',
        chatId: data.chatId || data.threadId || '',
        messageId: data.messageId || '',
        senderUid: data.senderUid || '',
        senderName: data.senderName || '',
        senderAvatarKey: data.senderAvatarKey || '',
        pageId: data.pageId || '',
        callId: data.callId || '',
        callType,
        kind,
        requireInteraction: kind === 'call' || kind === 'missed_call',
        silent: false,
      })
    )
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'SKIP_WAITING') {
    self.skipWaiting();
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
        tag: msg.tag || msg.callId || `schoolstage-${Date.now()}`,
        url:
          msg.url ||
          (msg.kind === 'friend_request'
            ? '/find-friends'
            : msg.kind === 'page'
            ? msg.pageId
              ? `/school/${encodeURIComponent(msg.pageId)}`
              : '/updates'
            : '/chats'),
        threadId: msg.threadId || msg.chatId || '',
        chatId: msg.chatId || msg.threadId || '',
        messageId: msg.messageId || '',
        senderUid: msg.senderUid || '',
        senderName: msg.senderName || '',
        senderAvatarKey: msg.senderAvatarKey || '',
        pageId: msg.pageId || '',
        callId: msg.callId || '',
        callType: msg.callType || 'audio',
        kind: msg.kind || 'message',
        silent: false,
        requireInteraction: Boolean(msg.kind === 'call' || msg.kind === 'missed_call'),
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

  const fallbackUrl =
    data.kind === 'friend_request'
      ? '/find-friends'
      : chatId
      ? `/?chat=${encodeURIComponent(chatId)}`
      : data.kind === 'page'
      ? data.pageId
        ? `/school/${encodeURIComponent(data.pageId)}`
        : '/updates'
      : '/chats';
  const targetUrl = data.url || fallbackUrl;

  event.waitUntil(
    (async () => {
      if (data.kind !== 'call' && chatId) {
        void closeNotificationsForThread(chatId, notifTag);
        const authSession = await readSwAuthSession();
        void markMessagesReadViaRest(chatId, messageId, authSession).then(() =>
          refreshBadgeFromRemainingNotifications()
        );
      } else {
        void refreshBadgeFromRemainingNotifications();
      }

      const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const sameOrigin = clientsList.filter((c) => {
        try {
          return new URL(c.url).origin === self.location.origin;
        } catch {
          return true;
        }
      });
      const preferred =
        sameOrigin.find((c) => c.visibilityState === 'visible') || sameOrigin[0] || clientsList[0];

      if (preferred) {
        const messagePayload = {
          type: 'SCHOOLSTAGE_NOTIFICATION_CLICK',
          action,
          url: targetUrl,
          threadId: chatId,
          chatId,
          messageId,
          pageId: data.pageId || '',
          callId: data.callId || '',
          callType: data.callType || 'audio',
          kind: data.kind || '',
        };
        if (action !== 'decline' && 'focus' in preferred) {
          return preferred.focus().then(
            () => {
              preferred.postMessage(messagePayload);
            },
            () => {
              preferred.postMessage(messagePayload);
            }
          );
        }
        preferred.postMessage(messagePayload);
        return undefined;
      }

      if (action === 'decline') return undefined;
      if (self.clients.openWindow) {
        if (data.kind === 'call' && action === 'answer') {
          return self.clients.openWindow(
            targetUrl.includes('?') ? `${targetUrl}&action=answer` : `${targetUrl}?action=answer`
          );
        }
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })()
  );
});
