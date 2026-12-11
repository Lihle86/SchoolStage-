/* SchoolStage High-Priority Background Push & FCM Service Worker */
/* eslint-disable no-restricted-globals */

const DEFAULT_ICON = '/icons/icon-192.png';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function buildNotificationOptions(params) {
  const kind = params.kind || 'message';
  const isCall = kind === 'call';
  const isMissedCall = kind === 'missed_call';
  const isCatchUp = kind === 'catchup';

  const vibrate = isCall
    ? [450, 180, 450, 180, 450, 180, 450]
    : isMissedCall
    ? [280, 120, 280]
    : [180, 80, 180];

  const options = {
    body: params.body || 'You have new activity on SchoolStage.',
    icon: params.icon || DEFAULT_ICON,
    badge: DEFAULT_ICON,
    tag: params.tag || `schoolstage-${kind}-${Date.now()}`,
    renotify: true,
    requireInteraction: isCall || isMissedCall || Boolean(params.requireInteraction),
    silent: false,
    vibrate,
    timestamp: Date.now(),
    data: {
      url: params.url || (kind === 'page' ? '/updates' : '/chats'),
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
  const kind = data.kind || 'message';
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
    (kind === 'page' ? '/updates' : '/chats');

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
      })
    )
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg) return;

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
        url: msg.url || (msg.kind === 'page' ? '/updates' : '/chats'),
        threadId: msg.threadId || '',
        pageId: msg.pageId || '',
        callId: msg.callId || '',
        callType: msg.callType || 'audio',
        kind: msg.kind || 'message',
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
  const targetUrl = data.url || (data.kind === 'page' ? '/updates' : '/chats');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          if (action !== 'decline') {
            client.focus();
          }
          client.postMessage({
            type: 'SCHOOLSTAGE_NOTIFICATION_CLICK',
            action,
            url: targetUrl,
            threadId: data.threadId || '',
            pageId: data.pageId || '',
            callId: data.callId || '',
            callType: data.callType || 'audio',
            kind: data.kind || '',
          });
          return;
        }
      }
      if (action === 'decline') return undefined;
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
