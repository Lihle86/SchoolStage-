import {
  playMessageTone,
  registerExternalCallToneStopper,
  startIncomingCallRingtone as startDefaultIncomingCallRingtone,
  startOutgoingRingback,
  stopAllCallTones,
  stopMessageTone,
  unlockAudioManager,
} from './audioManager.js';

export { startOutgoingRingback, stopAllCallTones };

export type BuiltInMessageToneId = 'chime' | 'spark' | 'soft' | 'pulse' | 'bell' | 'custom';
export type BuiltInRingtoneId = 'classic' | 'marimba' | 'soft' | 'pulse' | 'custom';

export const MESSAGE_TONE_OPTIONS: ReadonlyArray<{
  id: Exclude<BuiltInMessageToneId, 'bell' | 'spark' | 'soft' | 'pulse' | 'custom'>;
  label: string;
}> = [{ id: 'chime', label: 'Phone Default System Tone' }];

export const RINGTONE_OPTIONS: ReadonlyArray<{
  id: Exclude<BuiltInRingtoneId, 'marimba' | 'soft' | 'pulse' | 'custom'>;
  label: string;
}> = [{ id: 'classic', label: 'Phone Default System Ringtone' }];

export interface SoundNotificationPrefs {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  popUpBannersEnabled: boolean;
  showMessagePreview: boolean;
  messageToneId: BuiltInMessageToneId;
  ringtoneId: BuiltInRingtoneId;
  customMessageToneName?: string;
  customRingtoneName?: string;
}

interface StoredAudioRecord {
  buffer: ArrayBuffer;
  type: string;
  name: string;
}

interface LocalStorageAudioRecord {
  dataUrl: string;
  type: string;
  name: string;
}

const SOUND_PREFS_KEY = 'schoolstage_sound_prefs_v1';
const CUSTOM_MSG_LS_KEY = 'schoolstage_custom_audio_message_v1';
const CUSTOM_RING_LS_KEY = 'schoolstage_custom_audio_ringtone_v1';
const MAX_LOCALSTORAGE_AUDIO_BYTES = 2 * 1024 * 1024; // 2 MB fallback for browsers without IndexedDB
const IDB_NAME = 'schoolstage_audio_db';
const IDB_STORE = 'custom_tones';

// Tiny silent PCM WAV used solely to unlock <audio> playback on the user's first tap (zero audible beep)
const SILENT_UNLOCK_WAV_DATA_URL =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const DEFAULT_PREFS: SoundNotificationPrefs = {
  soundEnabled: true,
  vibrationEnabled: true,
  popUpBannersEnabled: true,
  showMessagePreview: true,
  messageToneId: 'chime',
  ringtoneId: 'classic',
};

let activeRingtoneVibrateLoop: number | null = null;
let activeCustomRingtoneUrl: string | null = null;
let activeMessageAudioUrl: string | null = null;
let activeMessageStopTimer: number | null = null;
let activeRingtoneRequested = false;
let isStoppingCallTonesInternally = false;

// Persistent singleton HTMLAudioElements so Android Chrome & iOS Safari keep custom real audio unlocked across async listeners
let persistentMessageAudioEl: HTMLAudioElement | null = null;
let persistentRingtoneAudioEl: HTMLAudioElement | null = null;
let elementsPrimed = false;
let alertsAudioUnlocked = false;
const unlockListeners = new Set<(unlocked: boolean) => void>();

function configureFullVolumeAudio(audio: HTMLAudioElement): void {
  audio.muted = false;
  audio.volume = 1.0;
  audio.preload = 'auto';
  audio.setAttribute('playsinline', 'true');
  (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
}

function getPersistentMessageAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!persistentMessageAudioEl) {
    persistentMessageAudioEl = new Audio();
    configureFullVolumeAudio(persistentMessageAudioEl);
  }
  return persistentMessageAudioEl;
}

function getPersistentRingtoneAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!persistentRingtoneAudioEl) {
    persistentRingtoneAudioEl = new Audio();
    configureFullVolumeAudio(persistentRingtoneAudioEl);
  }
  return persistentRingtoneAudioEl;
}

function getLocalStorageAudioKey(slot: 'message' | 'ringtone'): string {
  return slot === 'message' ? CUSTOM_MSG_LS_KEY : CUSTOM_RING_LS_KEY;
}

function arrayBufferToDataUrl(buffer: ArrayBuffer, mimeType: string): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mimeType || 'audio/mpeg'};base64,${btoa(binary)}`;
}

function dataUrlToBlob(dataUrl: string, fallbackType: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const base64 = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+);base64/i);
    const mimeType = mimeMatch?.[1] || fallbackType || 'audio/mpeg';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  } catch {
    return null;
  }
}

function setAudioAlertsUnlocked(next: boolean): void {
  if (alertsAudioUnlocked === next) return;
  alertsAudioUnlocked = next;
  unlockListeners.forEach((cb) => {
    try {
      cb(next);
    } catch {
      // ignore listener errors
    }
  });
}

export function isAlertsAudioUnlocked(): boolean {
  return alertsAudioUnlocked;
}

export function subscribeAudioUnlockChange(cb: (unlocked: boolean) => void): () => void {
  unlockListeners.add(cb);
  return () => {
    unlockListeners.delete(cb);
  };
}

/**
 * Silently primes HTMLAudioElements on the user's first gesture so their chosen
 * real phone audio files can play at full crystal-clear volume (1.0) when an
 * incoming call or chat arrives. Never plays any synthetic oscillator beep.
 */
export function unlockNotificationAudio(): void {
  unlockAudioManager();
  if (elementsPrimed) return;
  elementsPrimed = true;
  const msgAudio = getPersistentMessageAudio();
  if (msgAudio && !msgAudio.src) {
    msgAudio.src = SILENT_UNLOCK_WAV_DATA_URL;
    configureFullVolumeAudio(msgAudio);
    void msgAudio.play().catch(() => {});
  }
  const ringAudio = getPersistentRingtoneAudio();
  if (ringAudio && !activeRingtoneRequested && !ringAudio.src) {
    ringAudio.src = SILENT_UNLOCK_WAV_DATA_URL;
    ringAudio.loop = false;
    configureFullVolumeAudio(ringAudio);
    void ringAudio.play().catch(() => {});
  }
}

export function silentUnlockAlertsAudio(): void {
  unlockNotificationAudio();
  if (!alertsAudioUnlocked) {
    setAudioAlertsUnlocked(true);
  }
}

export async function unlockAlertsAudioSession(): Promise<boolean> {
  unlockAudioManager();
  elementsPrimed = true;
  const msgAudio = getPersistentMessageAudio();
  const ringAudio = getPersistentRingtoneAudio();

  if (ringAudio && !activeRingtoneRequested) {
    try {
      ringAudio.pause();
      ringAudio.loop = false;
      ringAudio.src = SILENT_UNLOCK_WAV_DATA_URL;
      configureFullVolumeAudio(ringAudio);
      await ringAudio.play().catch(() => {});
    } catch {
      // ignore
    }
  }

  if (msgAudio) {
    try {
      msgAudio.pause();
      msgAudio.currentTime = 0;
      msgAudio.loop = false;
      msgAudio.src = SILENT_UNLOCK_WAV_DATA_URL;
      configureFullVolumeAudio(msgAudio);
      await msgAudio.play().catch(() => {});
    } catch {
      // ignore
    }
  }

  setAudioAlertsUnlocked(true);
  return true;
}

export function readSoundPrefs(): SoundNotificationPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(SOUND_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<SoundNotificationPrefs>;
    return {
      soundEnabled: parsed.soundEnabled !== false,
      vibrationEnabled: parsed.vibrationEnabled !== false,
      popUpBannersEnabled: parsed.popUpBannersEnabled !== false,
      showMessagePreview: parsed.showMessagePreview !== false,
      messageToneId: parsed.messageToneId === 'custom' ? 'custom' : 'chime',
      ringtoneId: parsed.ringtoneId === 'custom' ? 'custom' : 'classic',
      customMessageToneName:
        typeof parsed.customMessageToneName === 'string'
          ? parsed.customMessageToneName
          : undefined,
      customRingtoneName:
        typeof parsed.customRingtoneName === 'string' ? parsed.customRingtoneName : undefined,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveSoundPrefs(next: SoundNotificationPrefs): SoundNotificationPrefs {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open audio database'));
  });
}

export async function saveCustomAudioTone(
  slot: 'message' | 'ringtone',
  file: File
): Promise<SoundNotificationPrefs> {
  const buffer = await file.arrayBuffer();
  const mimeType = file.type || 'audio/mpeg';
  const fileName =
    file.name || (slot === 'message' ? 'Custom Message Tone' : 'Custom Call Ringtone');
  const record: StoredAudioRecord = {
    buffer,
    type: mimeType,
    name: fileName,
  };

  let savedToIdb = false;
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(record, slot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save custom audio'));
    });
    db.close();
    savedToIdb = true;
  } catch {
    savedToIdb = false;
  }

  // Also cache small audio files in localStorage as a fallback if IndexedDB is unavailable
  let savedToLs = false;
  if (typeof window !== 'undefined' && buffer.byteLength <= MAX_LOCALSTORAGE_AUDIO_BYTES) {
    try {
      const lsRecord: LocalStorageAudioRecord = {
        dataUrl: arrayBufferToDataUrl(buffer, mimeType),
        type: mimeType,
        name: fileName,
      };
      window.localStorage.setItem(getLocalStorageAudioKey(slot), JSON.stringify(lsRecord));
      savedToLs = true;
    } catch {
      savedToLs = false;
    }
  } else if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(getLocalStorageAudioKey(slot));
    } catch {
      // ignore
    }
  }

  if (!savedToIdb && !savedToLs) {
    throw new Error('Could not save audio file on this device (file may be too large).');
  }

  const prefs = readSoundPrefs();
  const next: SoundNotificationPrefs =
    slot === 'message'
      ? {
          ...prefs,
          soundEnabled: true,
          messageToneId: 'custom',
          customMessageToneName: fileName,
        }
      : {
          ...prefs,
          soundEnabled: true,
          ringtoneId: 'custom',
          customRingtoneName: fileName,
        };
  return saveSoundPrefs(next);
}

export async function clearCustomAudioTone(
  slot: 'message' | 'ringtone'
): Promise<SoundNotificationPrefs> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.delete(slot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete custom audio'));
    });
    db.close();
  } catch {
    // ignore cleanup failures
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(getLocalStorageAudioKey(slot));
    } catch {
      // ignore
    }
  }

  const prefs = readSoundPrefs();
  const next: SoundNotificationPrefs =
    slot === 'message'
      ? {
          ...prefs,
          messageToneId: 'chime',
          customMessageToneName: undefined,
        }
      : {
          ...prefs,
          ringtoneId: 'classic',
          customRingtoneName: undefined,
        };
  return saveSoundPrefs(next);
}

export async function loadCustomAudioToneBlob(slot: 'message' | 'ringtone'): Promise<Blob | null> {
  try {
    const db = await openAudioDb();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(slot);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (raw instanceof Blob) return raw;
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'buffer' in raw &&
      (raw as StoredAudioRecord).buffer instanceof ArrayBuffer
    ) {
      const rec = raw as StoredAudioRecord;
      return new Blob([rec.buffer], { type: rec.type || 'audio/mpeg' });
    }
  } catch {
    // fall through to localStorage backup
  }

  if (typeof window !== 'undefined') {
    try {
      const rawLs = window.localStorage.getItem(getLocalStorageAudioKey(slot));
      if (rawLs) {
        const parsed = JSON.parse(rawLs) as Partial<LocalStorageAudioRecord>;
        if (typeof parsed.dataUrl === 'string' && parsed.dataUrl.startsWith('data:')) {
          return dataUrlToBlob(parsed.dataUrl, parsed.type || 'audio/mpeg');
        }
      }
    } catch {
      // ignore corrupt storage
    }
  }

  return null;
}

export function triggerVibration(pattern: number | number[] = [200, 100, 200]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const prefs = readSoundPrefs();
  if (!prefs.vibrationEnabled) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore browser vibration errors
  }
}

export function stopMessageAlertPreview(): void {
  stopMessageTone();
  if (activeMessageStopTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeMessageStopTimer);
    activeMessageStopTimer = null;
  }
  if (persistentMessageAudioEl) {
    try {
      persistentMessageAudioEl.pause();
      persistentMessageAudioEl.loop = false;
      persistentMessageAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
  }
  if (activeMessageAudioUrl) {
    try {
      URL.revokeObjectURL(activeMessageAudioUrl);
    } catch {
      // ignore
    }
    activeMessageAudioUrl = null;
  }
}

export function playBuiltInMessageTone(_toneId: BuiltInMessageToneId = 'chime'): void {
  playMessageTone();
}

export function playBuiltInRingtoneCycle(_ringtoneId: BuiltInRingtoneId = 'classic'): void {
  startDefaultIncomingCallRingtone();
}

/**
 * Plays the user's chosen real phone message audio file at crystal-clear full volume (1.0)
 * and triggers phone vibration ([200, 100, 200]). When no custom file is selected,
 * no synthetic beep is played so the phone's own default notification sound plays cleanly.
 */
export async function playMessageAlert(options?: {
  kind?: 'message' | 'event' | 'missed_call';
  forceToneId?: BuiltInMessageToneId;
}): Promise<void> {
  const prefs = readSoundPrefs();
  if (prefs.vibrationEnabled) {
    triggerVibration(options?.kind === 'missed_call' ? [220, 100, 220] : [200, 100, 200]);
  }
  if (!prefs.soundEnabled) return;

  const toneId = options?.forceToneId || prefs.messageToneId;
  if (toneId !== 'custom') {
    playMessageTone();
    return;
  }

  const blob = await loadCustomAudioToneBlob('message');
  const msgAudio = getPersistentMessageAudio();
  if (!blob || !msgAudio) {
    playMessageTone();
    return;
  }

  try {
    stopMessageTone();
    if (activeMessageStopTimer !== null) {
      window.clearTimeout(activeMessageStopTimer);
      activeMessageStopTimer = null;
    }
    msgAudio.pause();
    msgAudio.currentTime = 0;
    if (activeMessageAudioUrl) {
      URL.revokeObjectURL(activeMessageAudioUrl);
      activeMessageAudioUrl = null;
    }
    const url = URL.createObjectURL(blob);
    activeMessageAudioUrl = url;
    msgAudio.src = url;
    msgAudio.loop = false;
    configureFullVolumeAudio(msgAudio);
    msgAudio.onended = () => {
      if (activeMessageAudioUrl === url) {
        URL.revokeObjectURL(url);
        activeMessageAudioUrl = null;
      }
    };
    await msgAudio.play();
    activeMessageStopTimer = window.setTimeout(() => {
      if (msgAudio.src === url) {
        msgAudio.pause();
      }
    }, 6000);
  } catch {
    playMessageTone();
  }
}

function stopLocalIncomingRingtoneResources(): void {
  activeRingtoneRequested = false;
  if (activeRingtoneVibrateLoop !== null && typeof window !== 'undefined') {
    window.clearInterval(activeRingtoneVibrateLoop);
    activeRingtoneVibrateLoop = null;
  }
  if (persistentRingtoneAudioEl) {
    try {
      persistentRingtoneAudioEl.pause();
      persistentRingtoneAudioEl.loop = false;
      persistentRingtoneAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
  }
  if (activeCustomRingtoneUrl) {
    try {
      URL.revokeObjectURL(activeCustomRingtoneUrl);
    } catch {
      // ignore
    }
    activeCustomRingtoneUrl = null;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(0);
    } catch {
      // ignore
    }
  }
}

registerExternalCallToneStopper(() => {
  if (isStoppingCallTonesInternally) return;
  stopLocalIncomingRingtoneResources();
});

export function stopIncomingCallRingtone(): void {
  isStoppingCallTonesInternally = true;
  try {
    stopLocalIncomingRingtoneResources();
    stopAllCallTones();
  } finally {
    isStoppingCallTonesInternally = false;
  }
}

/**
 * Loops the classic incoming call ringtone (or user's chosen custom audio file
 * at full volume) and vibrates with the call pattern ([500, 200, 500, 200, 500])
 * until answered, declined, or timed out.
 */
export async function startIncomingCallRingtone(
  overrideRingtoneId?: BuiltInRingtoneId
): Promise<void> {
  if (activeRingtoneRequested && !overrideRingtoneId) {
    return;
  }
  stopIncomingCallRingtone();
  activeRingtoneRequested = true;
  const prefs = readSoundPrefs();
  const ringId = overrideRingtoneId || prefs.ringtoneId;

  if (prefs.vibrationEnabled && typeof window !== 'undefined') {
    triggerVibration([500, 200, 500, 200, 500]);
    activeRingtoneVibrateLoop = window.setInterval(() => {
      if (!activeRingtoneRequested) return;
      triggerVibration([500, 200, 500, 200, 500]);
    }, 2000);
  }

  if (!prefs.soundEnabled) {
    return;
  }

  if (ringId !== 'custom') {
    startDefaultIncomingCallRingtone();
    return;
  }

  const ringAudio = getPersistentRingtoneAudio();
  const blob = await loadCustomAudioToneBlob('ringtone');
  if (!activeRingtoneRequested) return;
  if (!blob || !ringAudio) {
    startDefaultIncomingCallRingtone();
    return;
  }

  try {
    const url = URL.createObjectURL(blob);
    activeCustomRingtoneUrl = url;
    ringAudio.pause();
    ringAudio.currentTime = 0;
    ringAudio.src = url;
    ringAudio.loop = true;
    configureFullVolumeAudio(ringAudio);
    await ringAudio.play();
  } catch {
    if (activeRingtoneRequested) {
      startDefaultIncomingCallRingtone();
    }
  }
}
