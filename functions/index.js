/**
 * SchoolStage Firebase Cloud Functions (Gen 2)
 * Automatically sends high-priority FCM Web Push notifications with sound and
 * vibration whenever a new message, ringing call, or pending friend request is
 * created in Firestore — waking up the installed Chrome PWA even when the app
 * is completely closed or minimized.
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
 * from `users/{uid}`.
 */
async function getUserDeviceTokens(uid) {
  if (!uid) return [];
  const snap = await db.collection('users').doc(uid).get();
  if (!snap.exists) return [];
  const data = snap.data() || {};
  const tokens = new Set();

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
  if (!snap.exists) return;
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

/**
 * 1. New Chat Message Push Trigger
 * Matches client writes at: privateThreads/{threadId}/messages/{messageId}
 */
exports.sendMessagePushNotification = onDocumentCreated(
  {
    database: FIRESTORE_DATABASE_ID,
    document: 'privateThreads/{threadId}/messages/{messageId}',
    region: 'us-central1',
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const msg = snap.data() || {};
    const { threadId, messageId } = event.params;
    const senderUid = String(msg.senderUid || '');
    if (!senderUid) return;

    const threadSnap = await db.collection('privateThreads').doc(threadId).get();
    const threadData = threadSnap.exists ? threadSnap.data() || {} : {};
    const explicitReceiverId =
      typeof msg.receiverId === 'string' && msg.receiverId.trim() ? msg.receiverId.trim() : '';
    const participants = Array.isArray(threadData.participantUids)
      ? threadData.participantUids.map(String)
      : String(threadId).split('__').filter(Boolean);
    const recipientSet = new Set(participants.filter((uid) => uid && uid !== senderUid));
    if (explicitReceiverId && explicitReceiverId !== senderUid) {
      recipientSet.add(explicitReceiverId);
    }
    const recipientUids = Array.from(recipientSet);
    if (recipientUids.length === 0) return;

    const senderName = String(msg.senderName || 'SchoolStage Message').slice(0, 80);
    const body = buildMessagePreview(msg);
    const targetUrl = `/?chat=${encodeURIComponent(threadId)}`;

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
            defaultVibrateTimings: true,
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
            vibrate: [200, 100, 200],
            silent: false,
          },
          fcmOptions: {
            link: targetUrl,
          },
        },
      });
      await pruneInvalidTokens(recipientUid, tokens, response.responses);
    }
  }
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
    const callerUid = String(call.callerUid || '');
    const calleeUid = String(call.calleeUid || '');
    if (!calleeUid || calleeUid === callerUid) return;

    const tokens = await getUserDeviceTokens(calleeUid);
    if (tokens.length === 0) return;

    const callType = call.callType === 'video' ? 'video' : 'audio';
    const callerName = String(call.callerName || 'SchoolStage Contact').slice(0, 80);
    const body = callType === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call';
    const threadId = String(call.threadId || '');
    const targetUrl = `/?call=${encodeURIComponent(callId)}&callType=${encodeURIComponent(callType)}${
      threadId ? `&chat=${encodeURIComponent(threadId)}` : ''
    }`;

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
          vibrateTimingsMillis: [500, 200, 500, 200, 500],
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
          vibrate: [500, 200, 500, 200, 500],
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

/**
 * 3. New Friend Request Push Trigger
 * Matches client writes at: friendRequests/{requestId}
 */
exports.sendFriendRequestPushNotification = onDocumentCreated(
  {
    database: FIRESTORE_DATABASE_ID,
    document: 'friendRequests/{requestId}',
    region: 'us-central1',
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const req = snap.data() || {};
    if (req.status !== 'pending') return;

    const { requestId } = event.params;
    const senderId = String(req.senderId || '');
    const receiverId = String(req.receiverId || '');
    if (!receiverId || receiverId === senderId) return;

    const tokens = await getUserDeviceTokens(receiverId);
    if (tokens.length === 0) return;

    const senderName = String(req.senderName || 'SchoolStage Member').slice(0, 80);
    const senderSchool = String(req.senderSchool || '').slice(0, 80);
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
          defaultVibrateTimings: true,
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
          vibrate: [200, 100, 200],
          silent: false,
        },
        fcmOptions: {
          link: targetUrl,
        },
      },
    });
    await pruneInvalidTokens(receiverId, tokens, response.responses);
  }
);
