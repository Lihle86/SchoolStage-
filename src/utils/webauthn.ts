import type { CommunityStats } from '../types';
import type {
  OrgAuthSessionPayload,
  PublicAuthSessionPayload,
} from '../components/OrgAuthLayout';

export const BIOMETRIC_CHROME_MESSAGE =
  'Fingerprint unlock requires opening schoolstages.org directly in Chrome or Safari (outside an embedded preview)';

export function triggerSuccessVibration(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(50);
    }
  } catch {
    // Ignore vibration restrictions on unsupported environments
  }
}

export function triggerFailureVibration(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(300);
    }
  } catch {
    // Ignore vibration restrictions on unsupported environments
  }
}

export function isTopLevelHttpsContext(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const isTopLevel = window.self === window.top;
    const isSecure =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    return isTopLevel && isSecure;
  } catch {
    return false;
  }
}

export function isWebAuthnFeatureAllowed(): boolean {
  if (typeof window === 'undefined' || !('PublicKeyCredential' in window)) {
    return false;
  }
  if (!navigator.credentials?.create || !navigator.credentials?.get) {
    return false;
  }
  if (!isTopLevelHttpsContext()) {
    return false;
  }
  try {
    const docWithPolicy = document as Document & {
      permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
      featurePolicy?: { allowsFeature?: (feature: string) => boolean };
    };
    const policy = docWithPolicy.permissionsPolicy || docWithPolicy.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      if (policy.allowsFeature('publickey-credentials-get') === false) {
        return false;
      }
    }
  } catch {
    // Ignore policy introspection failure
  }
  return true;
}

export async function isPlatformFingerprintAvailable(): Promise<boolean> {
  if (!isWebAuthnFeatureAllowed()) {
    return false;
  }
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

export function uint8ArrayToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export function base64ToUint8Array(base64Input: string): Uint8Array {
  const normalized = base64Input.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  return uint8ArrayToBase64(buffer)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function formatWebAuthnError(err: unknown): string {
  const rawName =
    err instanceof Error
      ? err.name
      : err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const rawMessage =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : String(err || '');

  if (
    rawName === 'NotAllowedError' ||
    /permissions\s*policy|publickey-credentials|not\s*allowed|iframe/i.test(rawMessage)
  ) {
    return BIOMETRIC_CHROME_MESSAGE;
  }
  if (rawName && rawMessage) {
    return `${rawName}: ${rawMessage}`;
  }
  return rawMessage || BIOMETRIC_CHROME_MESSAGE;
}

export interface WebAuthnRegisterUserInput {
  id: string;
  phone?: string;
  email?: string;
  name: string;
}

export async function fetchPreloadedAllowCredentials(
  phone?: string,
  userId?: string
): Promise<string[]> {
  if (typeof window === 'undefined') return [];
  try {
    const params = new URLSearchParams();
    params.set('rpId', window.location.hostname);
    if (phone && phone.trim()) {
      params.set('phone', phone.trim());
    }
    if (userId && userId.trim()) {
      params.set('userId', userId.trim());
    }
    const res = await fetch(`/api/auth/webauthn/credentials?${params.toString()}`);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      credentials?: Array<{ rawIdBase64?: string }>;
    };
    if (!Array.isArray(data.credentials)) return [];
    return Array.from(
      new Set(
        data.credentials
          .map((c) => (typeof c.rawIdBase64 === 'string' ? c.rawIdBase64.trim() : ''))
          .filter(Boolean)
      )
    );
  } catch {
    return [];
  }
}

export async function registerHardwareFingerprint(
  authSessionToken: string,
  user: WebAuthnRegisterUserInput
): Promise<
  | {
      ok: true;
      credentialId: string;
      rawIdBase64: string;
      fingerprintRawId: string;
      registeredFingerprintId: string;
      biometricEnabled: boolean;
      hasHardwareCredential: boolean;
    }
  | { ok: false; error: string }
> {
  if (!isWebAuthnFeatureAllowed()) {
    triggerFailureVibration();
    return {
      ok: false,
      error: BIOMETRIC_CHROME_MESSAGE,
    };
  }

  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userName = user.phone?.trim() || user.email?.trim() || user.id;
    const publicKeyOptions: PublicKeyCredentialCreationOptions = {
      challenge,
      rp: {
        name: 'SchoolStage',
        id: window.location.hostname,
      },
      user: {
        id: new TextEncoder().encode(user.id),
        name: userName,
        displayName: user.name || userName,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    };

    const credential = (await navigator.credentials.create({
      publicKey: publicKeyOptions,
    })) as PublicKeyCredential | null;

    if (!credential) {
      triggerFailureVibration();
      return {
        ok: false,
        error: BIOMETRIC_CHROME_MESSAGE,
      };
    }

    const rawIdBase64 = uint8ArrayToBase64(credential.rawId);
    const credentialId = bufferToBase64Url(credential.rawId);
    const response = credential.response as AuthenticatorAttestationResponse & {
      getPublicKey?: () => ArrayBuffer | null;
      getPublicKeyAlgorithm?: () => number;
      getTransports?: () => string[];
    };

    const spkiBuffer = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
    const spkiAlgorithm =
      typeof response.getPublicKeyAlgorithm === 'function'
        ? response.getPublicKeyAlgorithm()
        : -7;
    const transports =
      typeof response.getTransports === 'function' ? response.getTransports() : ['internal'];

    if (authSessionToken && authSessionToken.trim()) {
      try {
        const verifyRes = await fetch('/api/auth/webauthn/register-verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSessionToken}`,
          },
          body: JSON.stringify({
            rpId: window.location.hostname,
            rawIdBase64,
            credentialId,
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            attestationObject: bufferToBase64Url(response.attestationObject),
            publicKeySpki: spkiBuffer ? bufferToBase64Url(spkiBuffer) : undefined,
            publicKeyAlgorithm: spkiAlgorithm,
            transports,
          }),
        });

        const verifyData = (await verifyRes.json().catch(() => ({}))) as {
          verified?: boolean;
          credentialId?: string;
          rawIdBase64?: string;
          fingerprintRawId?: string;
          registeredFingerprintId?: string;
          biometricEnabled?: boolean;
          hasHardwareCredential?: boolean;
          error?: string;
        };

        if (verifyRes.status === 409) {
          triggerFailureVibration();
          return {
            ok: false,
            error:
              verifyData.error ||
              '1 Fingerprint is already registered on this account. Use "Reset / Change Finger" with your password first.',
          };
        }

        if (verifyRes.ok && verifyData.verified) {
          triggerSuccessVibration();
          const savedRawId =
            verifyData.registeredFingerprintId ||
            verifyData.rawIdBase64 ||
            verifyData.fingerprintRawId ||
            rawIdBase64;
          return {
            ok: true,
            credentialId: verifyData.credentialId || credentialId,
            rawIdBase64: savedRawId,
            fingerprintRawId: savedRawId,
            registeredFingerprintId: savedRawId,
            biometricEnabled: Boolean(verifyData.biometricEnabled),
            hasHardwareCredential: Boolean(verifyData.hasHardwareCredential),
          };
        }
      } catch {
        // Fall back to saving credential ID locally on this device
      }
    }

    triggerSuccessVibration();
    return {
      ok: true,
      credentialId,
      rawIdBase64,
      fingerprintRawId: rawIdBase64,
      registeredFingerprintId: rawIdBase64,
      biometricEnabled: true,
      hasHardwareCredential: true,
    };
  } catch (err) {
    triggerFailureVibration();
    return { ok: false, error: formatWebAuthnError(err) };
  }
}

function resolveSingleCredentialId(savedCredentialId?: string | string[]): string {
  if (Array.isArray(savedCredentialId)) {
    const first = savedCredentialId.find((id) => typeof id === 'string' && id.trim().length > 0);
    return first ? first.trim() : '';
  }
  return typeof savedCredentialId === 'string' ? savedCredentialId.trim() : '';
}

export async function loginWithHardwareFingerprint(
  savedCredentialId?: string | string[]
): Promise<
  | {
      ok: true;
      accountKind: 'public';
      payload: PublicAuthSessionPayload;
    }
  | {
      ok: true;
      accountKind: 'org';
      payload: OrgAuthSessionPayload;
    }
  | { ok: false; error: string }
> {
  if (!isWebAuthnFeatureAllowed()) {
    triggerFailureVibration();
    return {
      ok: false,
      error: BIOMETRIC_CHROME_MESSAGE,
    };
  }

  const singleCredentialId = resolveSingleCredentialId(savedCredentialId);
  if (!singleCredentialId) {
    triggerFailureVibration();
    return {
      ok: false,
      error:
        'No registered fingerprint credential found on this device. Unlock with your password instead.',
    };
  }

  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const allowCredentials: PublicKeyCredentialDescriptor[] = [
      {
        id: base64ToUint8Array(singleCredentialId) as BufferSource,
        type: 'public-key',
        transports: ['internal'],
      },
    ];

    const requestOptions: PublicKeyCredentialRequestOptions = {
      challenge,
      rpId: window.location.hostname,
      userVerification: 'required',
      timeout: 60000,
      allowCredentials,
    };

    const assertion = (await navigator.credentials.get({
      publicKey: requestOptions,
    })) as PublicKeyCredential | null;

    if (!assertion) {
      triggerFailureVibration();
      return {
        ok: false,
        error: BIOMETRIC_CHROME_MESSAGE,
      };
    }

    const response = assertion.response as AuthenticatorAssertionResponse;
    const rawIdBase64 = uint8ArrayToBase64(assertion.rawId);
    const credentialId = bufferToBase64Url(assertion.rawId);

    const verifyRes = await fetch('/api/auth/webauthn/login-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rpId: window.location.hostname,
        rawIdBase64,
        credentialId,
        clientDataJSON: bufferToBase64Url(response.clientDataJSON),
        authenticatorData: bufferToBase64Url(response.authenticatorData),
        signature: bufferToBase64Url(response.signature),
        userHandle: response.userHandle ? bufferToBase64Url(response.userHandle) : undefined,
      }),
    });

    const data = (await verifyRes.json().catch(() => ({}))) as {
      verified?: boolean;
      accountKind?: 'public' | 'org';
      token?: string;
      user?: PublicAuthSessionPayload['user'] | OrgAuthSessionPayload['user'];
      stats?: CommunityStats;
      error?: string;
    };

    if (!verifyRes.ok || !data.verified || !data.token || !data.user) {
      triggerFailureVibration();
      return {
        ok: false,
        error: data.error || 'Hardware fingerprint could not be verified on server.',
      };
    }

    triggerSuccessVibration();
    if (data.accountKind === 'org') {
      return {
        ok: true,
        accountKind: 'org',
        payload: {
          token: data.token,
          user: data.user as OrgAuthSessionPayload['user'],
          stats: data.stats,
        },
      };
    }
    return {
      ok: true,
      accountKind: 'public',
      payload: {
        token: data.token,
        user: data.user as PublicAuthSessionPayload['user'],
        stats: data.stats,
      },
    };
  } catch (err) {
    triggerFailureVibration();
    return { ok: false, error: formatWebAuthnError(err) };
  }
}

export async function verifyLocalHardwareFingerprint(
  savedCredentialId?: string | string[]
): Promise<{ ok: true; rawIdBase64: string } | { ok: false; error: string }> {
  if (!isWebAuthnFeatureAllowed()) {
    return { ok: false, error: BIOMETRIC_CHROME_MESSAGE };
  }
  const singleCredentialId = resolveSingleCredentialId(savedCredentialId);
  if (!singleCredentialId) {
    triggerFailureVibration();
    return {
      ok: false,
      error:
        'No registered fingerprint credential found on this device. Unlock with your password instead.',
    };
  }
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const allowCredentials: PublicKeyCredentialDescriptor[] = [
      {
        id: base64ToUint8Array(singleCredentialId) as BufferSource,
        type: 'public-key',
        transports: ['internal'],
      },
    ];
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        userVerification: 'required',
        timeout: 60000,
        allowCredentials,
      },
    })) as PublicKeyCredential | null;
    if (!assertion) {
      triggerFailureVibration();
      return { ok: false, error: 'Fingerprint scan was cancelled.' };
    }
    triggerSuccessVibration();
    return { ok: true, rawIdBase64: uint8ArrayToBase64(assertion.rawId) };
  } catch (err) {
    triggerFailureVibration();
    return { ok: false, error: formatWebAuthnError(err) };
  }
}
