/**
 * SchoolStage Firebase Cloud Functions (Gen 2)
 * Automatically sends high-priority FCM Web Push notifications with sound,
 * vibration, and inline reply/mark-read actions whenever a new chat message,
 * ringing call, or pending friend request is created in Firestore — waking up
 * the installed PWA even when the app is completely closed or minimized.
 *
 * Deploy with:
 *   cd functions && npm install && firebase deploy --only functions
 */

const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID || 'ai-studio-schoolstage-158fd4d8-4457-40b1-88e3-32262dd92308';

const app = getApps().length ? getApps()[0] : initializeApp();
const db =
  FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? getFirestore(app, FIRESTORE_DATABASE_ID)
    : getFirestore(app);
const messaging = getMessaging(app);

/**
 * Collects all saved FCM device tokens (singular `fcmToken` and array `fcmTokens`)
 * from `users/{uid}` and any optional `users/{uid}/fcmTokens` subcollection docs.
 */
async function getUserDeviceTokens(uid) {
  if (!uid) return [];
  const tokens = new Set();

  const snap = await db.collection('users').doc(uid).get();
  if (snap.exists) {
    const data = snap.data() || {};
    if (typeof data.fcmToken === 'string' && data.fcmToken.length >= 20 && data.fcmToken.length <= 512) {
      tokens.add(data.fcmToken);
    }
    if (Array.isArray(data.fcmTokens)) {
      for (const token of data.fcmTokens) {
        if (typeof token === 'string' && token.length >= 20 && token.length <= 512) {
          tokens.add(token);
        }
      }
    }
  }

  try {
    const subSnap = await db.collection('users').doc(uid).collection('fcmTokens').limit(20).get();
    subSnap.forEach((d) => {
      const subData = d.data() || {};
      const candidate = typeof subData.token === 'string' ? subData.token : d.id;
      if (candidate && candidate.length >= 20 && candidate.length <= 512) {
        tokens.add(candidate);
      }
    });
  } catch {
    // Subcollection optional; primary tokens live on users/{uid}
  }

  return Array.from(tokens);
}

/**
 * Removes stale/unregistered FCM device tokens returned by multicast sends.
 */
async function pruneInvalidTokens(uid, tokens, responses) {
  const invalidTokens = [];
  responses.forEach((res, idx) => {
    if (!res.success && res.error) {
      const code = res.error.code || '';
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        invalidTokens.push(tokens[idx]);
      }
    }
  });
  if (invalidTokens.length === 0) return;

  const userRef = db.collection('users').doc(uid);
  const snap = await userRef.get();
  if (snap.exists) {
    const data = snap.data() || {};
    const updates = { updatedAt: FieldValue.serverTimestamp() };
    if (typeof data.fcmToken === 'string' && invalidTokens.includes(data.fcmToken)) {
      updates.fcmToken = FieldValue.delete();
    }
    if (Array.isArray(data.fcmTokens)) {
      updates.fcmTokens = FieldValue.arrayRemove(...invalidTokens);
    }
    await userRef.update(updates).catch(() => {});
  }

  for (const bad of invalidTokens) {
    await userRef.collection('fcmTokens').doc(bad).delete().catch(() => {});
  }
}

function extractPeerUidFromThreadId(threadId, senderUid) {
  const safeChat = String(threadId || '');
  const safeSender = String(senderUid || '');
  if (!safeChat || !safeSender) return '';
  if (safeChat.startsWith(`${safeSender}_`)) return safeChat.slice(safeSender.length + 1);
  if (safeChat.endsWith(`_${safeSender}`)) return safeChat.slice(0, -(safeSender.length + 1));
  const dbl = safeChat.split('__').filter(Boolean);
  if (dbl.length === 2) return dbl[0] === safeSender ? dbl[1] : dbl[0];
  const sng = safeChat.split('_').filter(Boolean);
  if (sng.length === 2) return sng[0] === safeSender ? sng[1] : sng[0];
  return '';
}

function buildMessagePreview(msg) {
  if (!msg) return 'New message on SchoolStage';
  switch (msg.kind) {
    case 'voice':
      return '🎤 Voice note';
    case 'image':
      return msg.mediaCaption ? `Photo: ${msg.mediaCaption}` : 'Sent a photo';
    case 'video':
      return msg.mediaCaption ? `Video: ${msg.mediaCaption}` : 'Sent a video';
    case 'audio':
      return `Music: ${msg.fileName || 'Audio track'}`;
    case 'location':
      return `Location: ${(msg.location && msg.location.placeName) || 'Shared pin'}`;
    default:
      return typeof msg.text === 'string' && msg.text.trim()
        ? msg.text.trim().slice(0, 180)
        : 'New message on SchoolStage';
  }
}

async function dispatchMessagePush(event, parentCollection) {
  const snap = event.data;
  if (!snap) return;

  const msg = snap.data() || {};
  const { threadId, messageId } = event.params;
  const senderUid = String(msg.senderUid || msg.senderId || '');
  if (!senderUid) return;

  const threadSnap = await db.collection(parentCollection).doc(threadId).get();
  const threadData = threadSnap.exists ? threadSnap.data() || {} : {};
  const explicitReceiverId =
    typeof msg.receiverId === 'string' && msg.receiverId.trim() ? msg.receiverId.trim() : '';

  const participantList = Array.isArray(threadData.participants)
    ? threadData.participants.map(String)
    : Array.isArray(threadData.participantUids)
    ? threadData.participantUids.map(String)
    : [];

  const recipientSet = new Set(participantList.filter((uid) => uid && uid !== senderUid));
  if (explicitReceiverId && explicitReceiverId !== senderUid) {
    recipientSet.add(explicitReceiverId);
  }
  if (recipientSet.size === 0) {
    const inferredPeer = extractPeerUidFromThreadId(threadId, senderUid);
    if (inferredPeer && inferredPeer !== senderUid) {
      recipientSet.add(inferredPeer);
    }
  }
  const recipientUids = Array.from(recipientSet);
  if (recipientUids.length === 0) return;

  const senderName = String(msg.senderName || 'SchoolStage Message').slice(0, 80);
  const body = buildMessagePreview(msg);
  const targetUrl = `/?chat=${encodeURIComponent(threadId)}`;
  const unreadCount = Math.max(1, Number(threadData.unreadCount) || 1);

  for (const recipientUid of recipientUids) {
    const tokens = await getUserDeviceTokens(recipientUid);
    if (tokens.length === 0) continue;

    const response = await messaging.sendEachForMulticast({
      tokens,
      notification: {
        title: senderName,
        body,
      },
      data: {
        kind: 'message',
        type: 'message',
        messageKind: String(msg.kind || 'text'),
        messageId: String(messageId),
        threadId: String(threadId),
        chatId: String(threadId),
        senderUid,
        senderName,
        senderAvatarKey: String(msg.senderAvatarKey || 'avatar-parent'),
        unreadCount: String(unreadCount),
        title: senderName,
        body,
        tag: `msg-${threadId}`,
        url: targetUrl,
      },
      android: {
        priority: 'high',
        ttl: 24 * 60 * 60 * 1000,
        notification: {
          sound: 'default',
          defaultVibrateTimings: false,
          vibrateTimingsMillis: [300, 150, 300],
          tag: `msg-${threadId}`,
        },
      },
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '86400',
        },
        notification: {
          title: senderName,
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: `msg-${threadId}`,
          renotify: true,
          vibrate: [300, 150, 300],
          silent: false,
          actions: [
            { action: 'reply', type: 'text', title: 'Reply', placeholder: 'Type a message...' },
            { action: 'mark_read', title: 'Mark as read' },
          ],
        },
        fcmOptions: {
          link: targetUrl,
        },
      },
    });
    await pruneInvalidTokens(recipientUid, tokens, response.responses);
  }
}

/**
 * 1a. Primary Chat Message Push Trigger
 * Matches client writes at: chats/{threadId}/messages/{messageId}
 */
exports.sendMessagePushNotification = onDocumentCreated(
  {
    database: FIRESTORE_DATABASE_ID,
    document: 'chats/{threadId}/messages/{messageId}',
    region: 'us-central1',
  },
  async (event) => dispatchMessagePush(event, 'chats')
);

/**
 * 1b. Legacy Private Thread Message Push Trigger
 * Ensures backwards compatibility with any older clients writing to privateThreads/
 */
exports.sendLegacyMessagePushNotification = onDocumentCreated(
  {
    database: FIRESTORE_DATABASE_ID,
    document: 'privateThreads/{threadId}/messages/{messageId}',
    region: 'us-central1',
  },
  async (event) => dispatchMessagePush(event, 'privateThreads')
);

/**
 * 2. Incoming Voice/Video Call Wake-Up Push Trigger
 * Matches client writes at: calls/{callId}
 */
exports.sendIncomingCallPushNotification = onDocumentCreated(
  {
    database: FIRESTORE_DATABASE_ID,
    document: 'calls/{callId}',
    region: 'us-central1',
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const call = snap.data() || {};
    if (call.status !== 'ringing') return;

    const { callId } = event.params;
    const callerUid = String(call.callerUid || call.callerId || '');
    const calleeUid = String(call.calleeUid || call.receiverId || call.receiverUid || '');
    if (!calleeUid || calleeUid === callerUid) return;

    const tokens = await getUserDeviceTokens(calleeUid);
    if (tokens.length === 0) return;

    const callType = call.callType === 'video' ? 'video' : 'audio';
    const callerName = String(call.callerName || 'SchoolStage Contact').slice(0, 80);
    const body = callType === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call';
    const threadId = String(call.threadId || '');
    const targetUrl = `/?incomingCallId=${encodeURIComponent(callId)}&autoAnswer=1&callType=${encodeURIComponent(
      callType
    )}${threadId ? `&chat=${encodeURIComponent(threadId)}` : ''}`;

    const response = await messaging.sendEachForMulticast({
      tokens,
      notification: {
        title: callerName,
        body,
      },
      data: {
        kind: 'call',
        type: callType === 'video' ? 'video_call' : 'voice_call',
        callId: String(callId),
        callType,
        threadId,
        chatId: threadId,
        callerUid,
        senderUid: callerUid,
        senderName: callerName,
        senderAvatarKey: String(call.callerAvatarKey || 'avatar-parent'),
        title: callerName,
        body,
        tag: 'incoming-call',
        url: targetUrl,
        requireInteraction: 'true',
      },
      android: {
        priority: 'high',
        ttl: 60 * 1000,
        notification: {
          sound: 'default',
          defaultVibrateTimings: false,
          vibrateTimingsMillis: [500, 300, 500, 300],
          tag: 'incoming-call',
          priority: 'max',
        },
      },
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '60',
        },
        notification: {
          title: callerName,
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: 'incoming-call',
          renotify: true,
          requireInteraction: true,
          vibrate: [500, 300, 500, 300],
          silent: false,
          actions: [
            { action: 'answer', title: 'Answer' },
            { action: 'decline', title: 'Decline' },
          ],
        },
        fcmOptions: {
          link: targetUrl,
        },
      },
    });
    await pruneInvalidTokens(calleeUid, tokens, response.responses);
  }
);

async function dispatchFriendRequestPush(event) {
  const snap = event.data;
  if (!snap) return;

  const req = snap.data() || {};
  if (req.status && req.status !== 'pending') return;

  const { requestId } = event.params;
  const senderId = String(req.senderId || req.fromUid || '');
  const receiverId = String(req.receiverId || req.toUid || '');
  if (!receiverId || receiverId === senderId) return;

  const tokens = await getUserDeviceTokens(receiverId);
  if (tokens.length === 0) return;

  const senderName = String(req.senderName || req.fromName || 'SchoolStage Member').slice(0, 80);
  const senderSchool = String(req.senderSchool || req.fromSchool || '').slice(0, 80);
  const body = senderSchool
    ? `Sent you a friend request (${senderSchool})`
    : 'Sent you a friend request on SchoolStage';
  const targetUrl = '/find-friends';

  const response = await messaging.sendEachForMulticast({
    tokens,
    notification: {
      title: senderName,
      body,
    },
    data: {
      kind: 'friend_request',
      type: 'friend_request',
      requestId: String(requestId),
      senderUid: senderId,
      senderName,
      title: senderName,
      body,
      tag: `friend-req-${requestId}`,
      url: targetUrl,
    },
    android: {
      priority: 'high',
      ttl: 24 * 60 * 60 * 1000,
      notification: {
        sound: 'default',
        defaultVibrateTimings: false,
        vibrateTimingsMillis: [300, 150, 300],
        tag: `friend-req-${requestId}`,
      },
    },
    webpush: {
      headers: {
        Urgency: 'high',
        TTL: '86400',
      },
      notification: {
        title: senderName,
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: `friend-req-${requestId}`,
        renotify: true,
        vibrate: [300, 150, 300],
        silent: false,
      },
      fcmOptions: {
        link: targetUrl,
      },
    },
  });
  await pruneInvalidTokens(receiverId, tokens, response.responses);
}

/**
 * 3a. Primary Friend Request Push Trigger
 * Matches client writes at: friend_requests/{requestId}
 */
exports.sendFriendRequestPushNotification = onDocumentCreated(
  {
    database: FIRESTORE_DATABASE_ID,
    document: 'friend_requests/{requestId}',
    region: 'us-central1',
  },
  dispatchFriendRequestPush
);

/**
 * 3b. Legacy Contact Request Push Trigger
 */
exports.sendContactRequestPushNotification = onDocumentCreated(
  {
    database: FIRESTORE_DATABASE_ID,
    document: 'contactRequests/{requestId}',
    region: 'us-central1',
  },
  dispatchFriendRequestPush
);

/**
 * 3c. Legacy CamelCase Friend Request Push Trigger
 */
exports.sendLegacyFriendRequestPushNotification = onDocumentCreated(
  {
    database: FIRESTORE_DATABASE_ID,
    document: 'friendRequests/{requestId}',
    region: 'us-central1',
  },
  dispatchFriendRequestPush
);
