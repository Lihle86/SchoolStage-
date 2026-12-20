import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const FCM_TOKENS_FILE = path.join(DATA_DIR, 'fcm_tokens.json');
const FIREBASE_CONFIG_FILE = path.resolve(__dirname, '..', 'firebase-applet-config.json');

interface ServiceAccountConfig {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface StoredTokenRegistry {
  tokensByUserId: Record<string, string[]>;
}

let cachedTokensByUserId: Map<string, string[]> | null = null;
let cachedAccessToken: { token: string; expiresAtMs: number; projectId: string } | null = null;

function readAppletConfig(): { projectId: string; apiKey: string } {
  try {
    if (fs.existsSync(FIREBASE_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf8')) as {
        projectId?: string;
        apiKey?: string;
      };
      return {
        projectId: String(parsed.projectId || process.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
        apiKey: String(parsed.apiKey || process.env.VITE_FIREBASE_API_KEY || '').trim(),
      };
    }
  } catch {
    // ignore malformed config file
  }
  return {
    projectId: String(process.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
    apiKey: String(process.env.VITE_FIREBASE_API_KEY || '').trim(),
  };
}

function loadServiceAccount(): ServiceAccountConfig | null {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const credPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();

  let parsed: Partial<ServiceAccountConfig> | null = null;
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      parsed = JSON.parse(decoded) as Partial<ServiceAccountConfig>;
    } catch {
      parsed = null;
    }
  } else if (credPath && fs.existsSync(credPath)) {
    try {
      parsed = JSON.parse(fs.readFileSync(credPath, 'utf8')) as Partial<ServiceAccountConfig>;
    } catch {
      parsed = null;
    }
  }

  if (
    !parsed ||
    typeof parsed.client_email !== 'string' ||
    typeof parsed.private_key !== 'string' ||
    !parsed.client_email ||
    !parsed.private_key
  ) {
    return null;
  }

  const applet = readAppletConfig();
  const projectId =
    (typeof parsed.project_id === 'string' && parsed.project_id.trim()) || applet.projectId;
  if (!projectId) return null;

  return {
    project_id: projectId,
    client_email: parsed.client_email,
    private_key: parsed.private_key.replace(/\\n/g, '\n'),
    token_uri:
      typeof parsed.token_uri === 'string' && parsed.token_uri
        ? parsed.token_uri
        : 'https://oauth2.googleapis.com/token',
  };
}

function ensureTokenStoreLoaded(): Map<string, string[]> {
  if (cachedTokensByUserId) return cachedTokensByUserId;
  const map = new Map<string, string[]>();
  try {
    if (fs.existsSync(FCM_TOKENS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FCM_TOKENS_FILE, 'utf8')) as StoredTokenRegistry;
      if (parsed && parsed.tokensByUserId && typeof parsed.tokensByUserId === 'object') {
        for (const [uid, list] of Object.entries(parsed.tokensByUserId)) {
          if (!uid || !Array.isArray(list)) continue;
          const cleanList = list
            .filter((t): t is string => typeof t === 'string' && t.length >= 20 && t.length <= 512)
            .slice(-10);
          if (cleanList.length > 0) {
            map.set(uid, cleanList);
          }
        }
      }
    }
  } catch {
    // ignore corrupt cache file
  }
  cachedTokensByUserId = map;
  return map;
}

function persistTokenStore(): void {
  const map = ensureTokenStoreLoaded();
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const obj: Record<string, string[]> = {};
    for (const [uid, tokens] of map.entries()) {
      if (tokens.length > 0) obj[uid] = tokens.slice(-10);
    }
    fs.writeFileSync(FCM_TOKENS_FILE, JSON.stringify({ tokensByUserId: obj }, null, 2), 'utf8');
  } catch {
    // ignore filesystem write failure
  }
}

export function registerUserFcmToken(userIds: string[], fcmToken: string): void {
  const cleanToken = (fcmToken || '').trim();
  if (cleanToken.length < 20 || cleanToken.length > 512) return;
  const map = ensureTokenStoreLoaded();
  let changed = false;

  for (const rawId of userIds) {
    const uid = (rawId || '').trim();
    if (!uid) continue;
    const existing = map.get(uid) || [];
    if (existing.includes(cleanToken)) continue;
    map.set(uid, [...existing.slice(-9), cleanToken]);
    changed = true;
  }

  if (changed) {
    persistTokenStore();
  }
}

export function removeInvalidFcmToken(fcmToken: string): void {
  const map = ensureTokenStoreLoaded();
  let changed = false;
  for (const [uid, list] of map.entries()) {
    const next = list.filter((t) => t !== fcmToken);
    if (next.length !== list.length) {
      if (next.length > 0) map.set(uid, next);
      else map.delete(uid);
      changed = true;
    }
  }
  if (changed) persistTokenStore();
}

export async function verifyFirebaseIdTokenUid(idToken: string): Promise<string | null> {
  const cleanIdToken = (idToken || '').trim();
  if (!cleanIdToken || cleanIdToken.length > 8192) return null;
  const { apiKey } = readAppletConfig();
  if (!apiKey) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: cleanIdToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.emailVerified) return null;
    return user.localId;
  } catch {
    return null;
  }
}

export async function verifyFirebaseEmailAuthToken(
  idToken: string
): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  const cleanIdToken = (idToken || '').trim();
  if (!cleanIdToken || cleanIdToken.length > 8192) return null;
  const { apiKey } = readAppletConfig();
  if (!apiKey) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: cleanIdToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: user.localId,
      email: typeof user.email === 'string' ? user.email.trim().toLowerCase() : '',
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

async function getFcmAccessToken(): Promise<{ token: string; projectId: string } | null> {
  const sa = loadServiceAccount();
  if (!sa) return null;

  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAtMs - 60_000) {
    return { token: cachedAccessToken.token, projectId: cachedAccessToken.projectId };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  ).toString('base64url');

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(sa.private_key, 'base64url');
  const assertion = `${header}.${claim}.${signature}`;

  try {
    const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) return null;
    cachedAccessToken = {
      token: json.access_token,
      projectId: sa.project_id,
      expiresAtMs: Date.now() + (Number(json.expires_in) || 3600) * 1000,
    };
    return { token: cachedAccessToken.token, projectId: cachedAccessToken.projectId };
  } catch {
    return null;
  }
}

export interface OutgoingWebPushInput {
  recipientUserIds: string[];
  title: string;
  body: string;
  kind: 'message' | 'call' | 'missed_call' | 'page';
  threadId?: string;
  callId?: string;
  callType?: 'audio' | 'video';
  pageId?: string;
  tag?: string;
  url?: string;
}

export async function sendFcmWebPushToUsers(input: OutgoingWebPushInput): Promise<{
  configured: boolean;
  attempted: number;
  sent: number;
}> {
  const map = ensureTokenStoreLoaded();
  const targetTokens = new Set<string>();
  for (const rawUid of input.recipientUserIds) {
    const uid = (rawUid || '').trim();
    if (!uid) continue;
    for (const token of map.get(uid) || []) {
      targetTokens.add(token);
    }
  }

  if (targetTokens.size === 0) {
    return { configured: Boolean(loadServiceAccount()), attempted: 0, sent: 0 };
  }

  const authInfo = await getFcmAccessToken();
  if (!authInfo) {
    return { configured: false, attempted: targetTokens.size, sent: 0 };
  }

  const resolvedUrl =
    input.url ||
    (input.kind === 'call' && input.callId
      ? `/?call=${encodeURIComponent(input.callId)}${
          input.threadId ? `&chat=${encodeURIComponent(input.threadId)}` : ''
        }`
      : input.threadId
      ? `/?chat=${encodeURIComponent(input.threadId)}`
      : input.kind === 'page' && input.pageId
      ? `/school/${encodeURIComponent(input.pageId)}`
      : '/chats');

  const dataPayload: Record<string, string> = {
    title: String(input.title || 'SchoolStage').slice(0, 120),
    body: String(input.body || 'New update on SchoolStage').slice(0, 240),
    kind: input.kind,
    tag: String(input.tag || input.callId || 'schoolstage-alert').slice(0, 120),
    url: resolvedUrl,
    ...(input.threadId ? { threadId: input.threadId } : {}),
    ...(input.callId ? { callId: input.callId } : {}),
    ...(input.callType ? { callType: input.callType } : {}),
    ...(input.pageId ? { pageId: input.pageId } : {}),
  };

  let sent = 0;
  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(
    authInfo.projectId
  )}/messages:send`;

  await Promise.all(
    Array.from(targetTokens).map(async (deviceToken) => {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authInfo.token}`,
          },
          body: JSON.stringify({
            message: {
              token: deviceToken,
              data: dataPayload,
              webpush: {
                headers: {
                  Urgency: 'high',
                  TTL: input.kind === 'call' ? '45' : '300',
                },
                fcm_options: {
                  link: resolvedUrl,
                },
              },
            },
          }),
        });
        if (res.ok) {
          sent += 1;
          return;
        }
        const errText = await res.text().catch(() => '');
        if (errText.includes('UNREGISTERED') || errText.includes('NOT_FOUND')) {
          removeInvalidFcmToken(deviceToken);
        }
      } catch {
        // ignore transient delivery error
      }
    })
  );

  return { configured: true, attempted: targetTokens.size, sent };
}
