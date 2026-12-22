import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface StoredWebAuthnCredential {
  credentialId: string;
  rawIdBase64: string;
  userId: string;
  accountKind: 'public' | 'org';
  rpId: string;
  publicKeySpkiBase64: string;
  algorithm: number;
  signCount: number;
  transports: string[];
  createdAt: string;
  lastUsedAt?: string;
}

interface StoredWebAuthnFile {
  version: number;
  credentials: StoredWebAuthnCredential[];
}

interface PendingChallenge {
  id: string;
  challenge: string;
  purpose: 'register' | 'login';
  userId?: string;
  accountKind?: 'public' | 'org';
  rpId: string;
  expiresAt: number;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const CREDENTIALS_FILE_PATH = path.resolve(DATA_DIR, 'webauthn_credentials.json');

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const USED_CHALLENGE_TTL_MS = 15 * 60 * 1000;
const pendingChallenges = new Map<string, PendingChallenge>();
const usedClientChallenges = new Map<string, number>();
let cachedCredentials: StoredWebAuthnCredential[] | null = null;

function toBase64Url(input: string): string {
  return input.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function toStandardBase64FromBase64Url(base64Url: string): string {
  return Buffer.from(toBase64Url(base64Url), 'base64url').toString('base64');
}

function decodeBase64Flexible(input: string): Buffer {
  const clean = input.trim();
  if (clean.includes('+') || clean.includes('/') || clean.includes('=')) {
    return Buffer.from(clean, 'base64');
  }
  return Buffer.from(clean, 'base64url');
}

function assertConfinedPath(targetPath: string): void {
  const normalizedDataDir = DATA_DIR.endsWith(path.sep) ? DATA_DIR : DATA_DIR + path.sep;
  if (!targetPath.startsWith(normalizedDataDir)) {
    throw new Error('Invalid WebAuthn credential storage path.');
  }
}

function loadCredentials(): StoredWebAuthnCredential[] {
  if (cachedCredentials) return cachedCredentials;
  assertConfinedPath(CREDENTIALS_FILE_PATH);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(CREDENTIALS_FILE_PATH)) {
    try {
      const raw = fs.readFileSync(CREDENTIALS_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoredWebAuthnFile>;
      if (parsed && Array.isArray(parsed.credentials)) {
        cachedCredentials = parsed.credentials.map((c) => ({
          ...c,
          rawIdBase64:
            typeof c.rawIdBase64 === 'string' && c.rawIdBase64
              ? c.rawIdBase64
              : toStandardBase64FromBase64Url(c.credentialId),
        }));
        return cachedCredentials;
      }
    } catch {
      // fall through to initialize empty store
    }
  }
  cachedCredentials = [];
  saveCredentials(cachedCredentials);
  return cachedCredentials;
}

function saveCredentials(credentials: StoredWebAuthnCredential[]): void {
  assertConfinedPath(CREDENTIALS_FILE_PATH);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tempPath = path.resolve(DATA_DIR, `webauthn_credentials.${process.pid}.tmp`);
  assertConfinedPath(tempPath);
  const payload: StoredWebAuthnFile = { version: 1, credentials };
  fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tempPath, CREDENTIALS_FILE_PATH);
}

export function getCredentialsForUser(userId: string): StoredWebAuthnCredential[] {
  return loadCredentials().filter((c) => c.userId === userId);
}

export function userHasHardwareCredential(userId: string): boolean {
  return getCredentialsForUser(userId).length > 0;
}

export function getPrimaryRawIdForUser(userId: string): string | undefined {
  const creds = getCredentialsForUser(userId);
  if (creds.length === 0) return undefined;
  return creds[creds.length - 1].rawIdBase64;
}

export function getCredentialById(credentialId: string): StoredWebAuthnCredential | undefined {
  const normalizedUrl = toBase64Url(credentialId);
  return loadCredentials().find(
    (c) => c.credentialId === normalizedUrl || c.rawIdBase64 === credentialId
  );
}

export function clearCredentialsForUser(userId: string): number {
  const all = loadCredentials();
  const remaining = all.filter((c) => c.userId !== userId);
  const removedCount = all.length - remaining.length;
  cachedCredentials = remaining;
  if (removedCount > 0) {
    saveCredentials(remaining);
  }
  return removedCount;
}

export function listAllowCredentials(params: {
  rpId?: string;
  userId?: string;
}): Array<{ rawIdBase64: string; transports: string[] }> {
  const all = loadCredentials();
  const filtered = params.userId
    ? all.filter((c) => c.userId === params.userId).slice(-1)
    : params.rpId
    ? all.filter((c) => !c.rpId || c.rpId.toLowerCase() === params.rpId!.toLowerCase())
    : all;

  return filtered.map((c) => ({
    rawIdBase64: c.rawIdBase64 || toStandardBase64FromBase64Url(c.credentialId),
    transports: c.transports.length > 0 ? c.transports : ['internal'],
  }));
}

function cleanupExpiredChallenges(): void {
  const now = Date.now();
  for (const [key, item] of pendingChallenges) {
    if (now > item.expiresAt) {
      pendingChallenges.delete(key);
    }
  }
  for (const [challenge, expiresAt] of usedClientChallenges) {
    if (now > expiresAt) {
      usedClientChallenges.delete(challenge);
    }
  }
}

function consumeSingleUseClientChallenge(challengeBase64Url: string): void {
  cleanupExpiredChallenges();
  if (!challengeBase64Url || typeof challengeBase64Url !== 'string') {
    throw new Error('Missing WebAuthn challenge in clientDataJSON.');
  }
  const decoded = Buffer.from(challengeBase64Url, 'base64url');
  if (decoded.length < 16) {
    throw new Error('WebAuthn challenge must contain at least 16 random bytes.');
  }
  if (usedClientChallenges.has(challengeBase64Url)) {
    throw new Error('WebAuthn challenge has already been used (replay blocked).');
  }
  usedClientChallenges.set(challengeBase64Url, Date.now() + USED_CHALLENGE_TTL_MS);
}

export function resolveRpId(requestedRpId?: string, hostHeader?: string): string {
  const candidate = (requestedRpId || hostHeader || 'localhost')
    .split(':')[0]
    .trim()
    .toLowerCase();
  if (!candidate) return 'localhost';
  return candidate;
}

export function issueRegistrationChallenge(params: {
  userId: string;
  accountKind: 'public' | 'org';
  userName: string;
  displayName: string;
  rpId: string;
}) {
  cleanupExpiredChallenges();
  const challengeId = crypto.randomUUID();
  const challenge = crypto.randomBytes(32).toString('base64url');
  pendingChallenges.set(challengeId, {
    id: challengeId,
    challenge,
    purpose: 'register',
    userId: params.userId,
    accountKind: params.accountKind,
    rpId: params.rpId,
    expiresAt: Date.now() + CHALLENGE_TTL_MS,
  });

  const existing = getCredentialsForUser(params.userId);
  return {
    challengeId,
    options: {
      challenge,
      rp: { name: 'SchoolStage', id: params.rpId },
      user: {
        id: Buffer.from(params.userId, 'utf8').toString('base64url'),
        name: params.userName,
        displayName: params.displayName,
      },
      pubKeyCredParams: [
        { type: 'public-key' as const, alg: -7 },
        { type: 'public-key' as const, alg: -257 },
      ],
      timeout: 60000,
      attestation: 'none' as const,
      authenticatorSelection: {
        authenticatorAttachment: 'platform' as const,
        userVerification: 'required' as const,
        residentKey: 'preferred' as const,
      },
      excludeCredentials: existing.map((c) => ({
        id: c.credentialId,
        type: 'public-key' as const,
      })),
    },
  };
}

export function issueAuthenticationChallenge(params: {
  rpId: string;
  userId?: string;
}) {
  cleanupExpiredChallenges();
  const all = loadCredentials();
  const matching = params.userId
    ? all.filter((c) => c.userId === params.userId).slice(-1)
    : all.filter((c) => c.rpId === params.rpId || !c.rpId);

  if (matching.length === 0) {
    return null;
  }

  const challengeId = crypto.randomUUID();
  const challenge = crypto.randomBytes(32).toString('base64url');
  pendingChallenges.set(challengeId, {
    id: challengeId,
    challenge,
    purpose: 'login',
    userId: params.userId,
    rpId: params.rpId,
    expiresAt: Date.now() + CHALLENGE_TTL_MS,
  });

  return {
    challengeId,
    options: {
      challenge,
      rpId: params.rpId,
      timeout: 60000,
      userVerification: 'required' as const,
      allowCredentials: matching.map((c) => ({
        id: c.credentialId,
        type: 'public-key' as const,
        transports: c.transports.length > 0 ? c.transports : ['internal'],
      })),
    },
  };
}

// Minimal CBOR decoder for WebAuthn attestationObject & COSE public key
function decodeCbor(buf: Buffer, offset = 0): { value: unknown; nextOffset: number } {
  const initial = buf[offset];
  const major = initial >> 5;
  const additional = initial & 0x1f;
  let pos = offset + 1;

  const readUint = (): number => {
    if (additional < 24) return additional;
    if (additional === 24) {
      const v = buf.readUInt8(pos);
      pos += 1;
      return v;
    }
    if (additional === 25) {
      const v = buf.readUInt16BE(pos);
      pos += 2;
      return v;
    }
    if (additional === 26) {
      const v = buf.readUInt32BE(pos);
      pos += 4;
      return v;
    }
    throw new Error('Unsupported CBOR length');
  };

  if (major === 0) {
    return { value: readUint(), nextOffset: pos };
  }
  if (major === 1) {
    return { value: -1 - readUint(), nextOffset: pos };
  }
  if (major === 2) {
    const len = readUint();
    const slice = buf.subarray(pos, pos + len);
    return { value: slice, nextOffset: pos + len };
  }
  if (major === 3) {
    const len = readUint();
    const str = buf.subarray(pos, pos + len).toString('utf8');
    return { value: str, nextOffset: pos + len };
  }
  if (major === 4) {
    const len = readUint();
    const arr: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      const decoded = decodeCbor(buf, pos);
      arr.push(decoded.value);
      pos = decoded.nextOffset;
    }
    return { value: arr, nextOffset: pos };
  }
  if (major === 5) {
    const len = readUint();
    const map = new Map<string | number, unknown>();
    for (let i = 0; i < len; i += 1) {
      const k = decodeCbor(buf, pos);
      const v = decodeCbor(buf, k.nextOffset);
      map.set(k.value as string | number, v.value);
      pos = v.nextOffset;
    }
    return { value: map, nextOffset: pos };
  }
  if (major === 7) {
    if (additional === 20) return { value: false, nextOffset: pos };
    if (additional === 21) return { value: true, nextOffset: pos };
    if (additional === 22) return { value: null, nextOffset: pos };
  }
  throw new Error(`Unsupported CBOR major type ${major}`);
}

function coseMapToSpkiDer(coseMap: Map<string | number, unknown>): {
  spkiBase64: string;
  algorithm: number;
} {
  const kty = coseMap.get(1);
  const alg = typeof coseMap.get(3) === 'number' ? (coseMap.get(3) as number) : -7;

  if (kty === 2) {
    // EC2 P-256
    const x = coseMap.get(-2);
    const y = coseMap.get(-3);
    if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y)) {
      throw new Error('Invalid EC2 COSE key coordinates.');
    }
    const jwk: crypto.JsonWebKey = {
      kty: 'EC',
      crv: 'P-256',
      x: Buffer.from(x).toString('base64url'),
      y: Buffer.from(y).toString('base64url'),
    };
    const keyObj = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const spki = keyObj.export({ format: 'der', type: 'spki' });
    return { spkiBase64: spki.toString('base64'), algorithm: alg };
  }

  if (kty === 3) {
    // RSA
    const n = coseMap.get(-1);
    const e = coseMap.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e)) {
      throw new Error('Invalid RSA COSE key modulus/exponent.');
    }
    const jwk: crypto.JsonWebKey = {
      kty: 'RSA',
      n: Buffer.from(n).toString('base64url'),
      e: Buffer.from(e).toString('base64url'),
    };
    const keyObj = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const spki = keyObj.export({ format: 'der', type: 'spki' });
    return { spkiBase64: spki.toString('base64'), algorithm: alg };
  }

  throw new Error(`Unsupported COSE key type: ${String(kty)}`);
}

function parseClientData(
  clientDataBase64Url: string,
  expectedType: 'webauthn.create' | 'webauthn.get',
  expectedChallenge: string | null,
  expectedRpId: string
): { clientDataBuffer: Buffer; originHost: string; challenge: string } {
  const clientDataBuffer = decodeBase64Flexible(clientDataBase64Url);
  const parsed = JSON.parse(clientDataBuffer.toString('utf8')) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };

  if (parsed.type !== expectedType) {
    throw new Error('WebAuthn clientData type mismatch.');
  }
  if (!parsed.challenge) {
    throw new Error('Missing WebAuthn challenge.');
  }
  if (expectedChallenge !== null) {
    if (parsed.challenge !== expectedChallenge) {
      throw new Error('WebAuthn challenge mismatch.');
    }
  } else {
    consumeSingleUseClientChallenge(parsed.challenge);
  }

  if (!parsed.origin) {
    throw new Error('Missing WebAuthn origin.');
  }
  const originUrl = new URL(parsed.origin);
  if (originUrl.hostname.toLowerCase() !== expectedRpId.toLowerCase()) {
    throw new Error(`WebAuthn origin host mismatch (${originUrl.hostname} !== ${expectedRpId}).`);
  }
  return { clientDataBuffer, originHost: originUrl.hostname, challenge: parsed.challenge };
}

function parseAuthenticatorDataFlagsAndRpHash(authData: Buffer, expectedRpId: string) {
  if (authData.length < 37) {
    throw new Error('Authenticator data is too short.');
  }
  const rpIdHash = authData.subarray(0, 32);
  const expectedHash = crypto.createHash('sha256').update(expectedRpId).digest();
  if (!crypto.timingSafeEqual(rpIdHash, expectedHash)) {
    throw new Error('Authenticator RP ID hash mismatch.');
  }
  const flags = authData[32];
  const userPresent = Boolean(flags & 0x01);
  const userVerified = Boolean(flags & 0x04);
  const attestedDataIncluded = Boolean(flags & 0x40);
  if (!userPresent || !userVerified) {
    throw new Error('Biometric user verification (UV) was not completed on the hardware sensor.');
  }
  const signCount = authData.readUInt32BE(33);
  return { signCount, attestedDataIncluded };
}

export function verifyAndStoreRegistration(input: {
  challengeId?: string;
  rpId?: string;
  hostHeader?: string;
  rawIdBase64?: string;
  credentialId?: string;
  clientDataJSON: string;
  attestationObject: string;
  publicKeySpki?: string;
  publicKeyAlgorithm?: number;
  transports?: string[];
  userId: string;
  accountKind: 'public' | 'org';
}): { ok: true; credential: StoredWebAuthnCredential } | { ok: false; error: string } {
  let expectedChallenge: string | null = null;
  let expectedRpId = resolveRpId(input.rpId, input.hostHeader);

  if (input.challengeId) {
    const challengeRecord = pendingChallenges.get(input.challengeId);
    if (
      !challengeRecord ||
      challengeRecord.purpose !== 'register' ||
      challengeRecord.userId !== input.userId ||
      Date.now() > challengeRecord.expiresAt
    ) {
      return { ok: false, error: 'Registration challenge expired or invalid.' };
    }
    pendingChallenges.delete(input.challengeId);
    expectedChallenge = challengeRecord.challenge;
    expectedRpId = challengeRecord.rpId;
  }

  try {
    parseClientData(
      input.clientDataJSON,
      'webauthn.create',
      expectedChallenge,
      expectedRpId
    );

    const attBuf = decodeBase64Flexible(input.attestationObject);
    const decodedAtt = decodeCbor(attBuf, 0).value;
    if (!(decodedAtt instanceof Map)) {
      return { ok: false, error: 'Invalid attestationObject CBOR.' };
    }
    const authData = decodedAtt.get('authData');
    if (!Buffer.isBuffer(authData)) {
      return { ok: false, error: 'Missing authData in attestationObject.' };
    }

    const { signCount, attestedDataIncluded } = parseAuthenticatorDataFlagsAndRpHash(
      authData,
      expectedRpId
    );

    let extractedSpkiBase64 = '';
    let algorithm = typeof input.publicKeyAlgorithm === 'number' ? input.publicKeyAlgorithm : -7;
    const rawCredentialBytes = input.rawIdBase64
      ? decodeBase64Flexible(input.rawIdBase64)
      : input.credentialId
      ? decodeBase64Flexible(input.credentialId)
      : Buffer.alloc(0);
    let verifiedCredentialId = rawCredentialBytes.length > 0
      ? rawCredentialBytes.toString('base64url')
      : toBase64Url(input.credentialId || '');
    let verifiedRawIdBase64 = rawCredentialBytes.length > 0
      ? rawCredentialBytes.toString('base64')
      : input.rawIdBase64 || '';

    if (attestedDataIncluded && authData.length > 55) {
      const credIdLen = authData.readUInt16BE(53);
      const credIdStart = 55;
      const credIdEnd = credIdStart + credIdLen;
      if (authData.length > credIdEnd) {
        const credBytes = authData.subarray(credIdStart, credIdEnd);
        verifiedCredentialId = credBytes.toString('base64url');
        verifiedRawIdBase64 = credBytes.toString('base64');
        const coseDecoded = decodeCbor(authData, credIdEnd).value;
        if (coseDecoded instanceof Map) {
          const converted = coseMapToSpkiDer(coseDecoded);
          extractedSpkiBase64 = converted.spkiBase64;
          algorithm = converted.algorithm;
        }
      }
    }

    if (!extractedSpkiBase64 && input.publicKeySpki) {
      const spkiBuf = decodeBase64Flexible(input.publicKeySpki);
      // Validate DER SPKI parses cleanly in Node crypto
      crypto.createPublicKey({ key: spkiBuf, format: 'der', type: 'spki' });
      extractedSpkiBase64 = spkiBuf.toString('base64');
    }

    if (!verifiedCredentialId || !verifiedRawIdBase64) {
      return { ok: false, error: 'Missing credential rawId from hardware authenticator.' };
    }
    if (!extractedSpkiBase64) {
      return { ok: false, error: 'Could not extract hardware public key from attestation.' };
    }

    const credentials = loadCredentials();
    const record: StoredWebAuthnCredential = {
      credentialId: verifiedCredentialId,
      rawIdBase64: verifiedRawIdBase64,
      userId: input.userId,
      accountKind: input.accountKind,
      rpId: expectedRpId,
      publicKeySpkiBase64: extractedSpkiBase64,
      algorithm,
      signCount,
      transports: Array.isArray(input.transports) && input.transports.length > 0 ? input.transports : ['internal'],
      createdAt: new Date().toISOString(),
    };

    // Enforce strictly 1 active hardware fingerprint credential per member
    const remaining = credentials.filter(
      (c) =>
        c.userId !== input.userId &&
        c.credentialId !== record.credentialId &&
        c.rawIdBase64 !== record.rawIdBase64
    );
    remaining.push(record);
    cachedCredentials = remaining;
    saveCredentials(remaining);

    return { ok: true, credential: record };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to verify hardware fingerprint registration.',
    };
  }
}

export function verifyAuthenticationAssertion(input: {
  challengeId?: string;
  rpId?: string;
  hostHeader?: string;
  rawIdBase64?: string;
  credentialId?: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}): { ok: true; credential: StoredWebAuthnCredential } | { ok: false; error: string } {
  let expectedChallenge: string | null = null;
  let challengeRecord: PendingChallenge | undefined;

  if (input.challengeId) {
    challengeRecord = pendingChallenges.get(input.challengeId);
    if (
      !challengeRecord ||
      challengeRecord.purpose !== 'login' ||
      Date.now() > challengeRecord.expiresAt
    ) {
      return { ok: false, error: 'Biometric login challenge expired or invalid.' };
    }
    pendingChallenges.delete(input.challengeId);
    expectedChallenge = challengeRecord.challenge;
  }

  const credentials = loadCredentials();
  const normalizedCredUrl = input.credentialId
    ? toBase64Url(input.credentialId)
    : input.rawIdBase64
    ? decodeBase64Flexible(input.rawIdBase64).toString('base64url')
    : '';
  const normalizedRawB64 = input.rawIdBase64
    ? decodeBase64Flexible(input.rawIdBase64).toString('base64')
    : normalizedCredUrl
    ? toStandardBase64FromBase64Url(normalizedCredUrl)
    : '';

  const credential = credentials.find(
    (c) => {
      const credentialIdMatches = !normalizedCredUrl || c.credentialId === normalizedCredUrl;
      const rawIdMatches = !normalizedRawB64 || c.rawIdBase64 === normalizedRawB64;
      return credentialIdMatches && rawIdMatches;
    }
  );
  if (!credential) {
    return { ok: false, error: 'Fingerprint credential is not recognized on this account.' };
  }
  if (challengeRecord?.userId && credential.userId !== challengeRecord.userId) {
    return { ok: false, error: 'Fingerprint credential does not belong to this cellphone number.' };
  }

  const expectedRpId =
    challengeRecord?.rpId ||
    credential.rpId ||
    resolveRpId(input.rpId, input.hostHeader);

  if (
    input.rpId &&
    credential.rpId &&
    input.rpId.split(':')[0].trim().toLowerCase() !== credential.rpId.toLowerCase()
  ) {
    return { ok: false, error: 'WebAuthn relying party ID mismatch.' };
  }

  try {
    const { clientDataBuffer } = parseClientData(
      input.clientDataJSON,
      'webauthn.get',
      expectedChallenge,
      expectedRpId
    );

    const authDataBuffer = decodeBase64Flexible(input.authenticatorData);
    const { signCount } = parseAuthenticatorDataFlagsAndRpHash(authDataBuffer, expectedRpId);

    if (signCount !== 0 && credential.signCount !== 0 && signCount <= credential.signCount) {
      return { ok: false, error: 'Authenticator signature counter check failed.' };
    }

    const clientDataHash = crypto.createHash('sha256').update(clientDataBuffer).digest();
    const signedData = Buffer.concat([authDataBuffer, clientDataHash]);
    const signatureBuffer = decodeBase64Flexible(input.signature);
    const keyObj = crypto.createPublicKey({
      key: Buffer.from(credential.publicKeySpkiBase64, 'base64'),
      format: 'der',
      type: 'spki',
    });

    const isValidSignature = crypto.verify('sha256', signedData, keyObj, signatureBuffer);
    if (!isValidSignature) {
      return { ok: false, error: 'Hardware fingerprint cryptographic signature failed.' };
    }

    credential.signCount = signCount;
    credential.lastUsedAt = new Date().toISOString();
    saveCredentials(credentials);

    return { ok: true, credential };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Fingerprint assertion verification failed.',
    };
  }
}
