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

function buildNotificationOptions(params) {
  const kind = params.kind || 'message';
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
    tag: params.tag || `schoolstage-${kind}-${Date.now()}`,
    renotify: true,
    requireInteraction: isCall || isMissedCall || Boolean(params.requireInteraction),
    silent: false,
    vibrate,
    timestamp: Date.now(),
    data: {
      url:
        params.url ||
        (kind === 'call' && params.callId
          ? `/?call=${encodeURIComponent(params.callId)}&callType=${encodeURIComponent(
              params.callType === 'video' ? 'video' : 'audio'
            )}${params.threadId ? `&chat=${encodeURIComponent(params.threadId)}` : ''}`
          : kind === 'friend_request'
          ? '/find-friends'
          : params.threadId
          ? `/?chat=${encodeURIComponent(params.threadId)}`
          : kind === 'page'
          ? params.pageId
            ? `/school/${encodeURIComponent(params.pageId)}`
            : '/updates'
          : '/chats'),
      threadId: params.threadId || '',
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
        threadId: data.threadId || '',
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
        threadId: msg.threadId || '',
        pageId: msg.pageId || '',
        callId: msg.callId || '',
        callType: msg.callType || 'audio',
        kind: msg.kind || 'message',
        silent: false,
        requireInteraction: Boolean(
          msg.requireInteraction || msg.kind === 'call' || msg.kind === 'missed_call'
        ),
      })
    )
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const action = event.action || 'open';
  const data = (event.notification && event.notification.data) || {};
  const fallbackUrl =
    data.kind === 'friend_request'
      ? '/find-friends'
      : data.threadId
      ? `/?chat=${encodeURIComponent(data.threadId)}`
      : data.kind === 'page'
      ? data.pageId
        ? `/school/${encodeURIComponent(data.pageId)}`
        : '/updates'
      : '/chats';
  const targetUrl = data.url || fallbackUrl;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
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
          threadId: data.threadId || '',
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
    })
  );
});
