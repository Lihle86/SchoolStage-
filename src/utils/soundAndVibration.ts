export type BuiltInMessageToneId = 'chime' | 'spark' | 'soft' | 'pulse' | 'bell' | 'custom';
export type BuiltInRingtoneId = 'classic' | 'marimba' | 'soft' | 'pulse' | 'custom';

export const MESSAGE_TONE_OPTIONS: ReadonlyArray<{
  id: Exclude<BuiltInMessageToneId, 'bell' | 'custom'>;
  label: string;
}> = [
  { id: 'chime', label: 'SchoolStage Classic' },
  { id: 'spark', label: 'Marimba Rise' },
  { id: 'soft', label: 'Soft Chime' },
  { id: 'pulse', label: 'Urgent Pulse' },
];

export const RINGTONE_OPTIONS: ReadonlyArray<{
  id: Exclude<BuiltInRingtoneId, 'custom'>;
  label: string;
}> = [
  { id: 'classic', label: 'SchoolStage Classic' },
  { id: 'marimba', label: 'Marimba Rise' },
  { id: 'soft', label: 'Soft Chime' },
  { id: 'pulse', label: 'Urgent Pulse' },
];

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

interface ToneNote {
  freq: number;
  start: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
}

const SOUND_PREFS_KEY = 'schoolstage_sound_prefs_v1';
const IDB_NAME = 'schoolstage_audio_db';
const IDB_STORE = 'custom_tones';

const DEFAULT_PREFS: SoundNotificationPrefs = {
  soundEnabled: true,
  vibrationEnabled: true,
  popUpBannersEnabled: true,
  showMessagePreview: true,
  messageToneId: 'chime',
  ringtoneId: 'classic',
};

let sharedAudioCtx: AudioContext | null = null;
let sharedCompressor: DynamicsCompressorNode | null = null;
let activeRingtoneLoop: number | null = null;
let activeRingtoneVibrateLoop: number | null = null;
let activeCustomRingtoneUrl: string | null = null;
let activeMessageAudioUrl: string | null = null;
let activeMessageStopTimer: number | null = null;

// Persistent singleton HTMLAudioElements so Android Chrome & iOS Safari keep audio unlocked across async Firestore listeners
let persistentMessageAudioEl: HTMLAudioElement | null = null;
let persistentRingtoneAudioEl: HTMLAudioElement | null = null;
let elementsPrimed = false;
let alertsAudioUnlocked = false;
const unlockListeners = new Set<(unlocked: boolean) => void>();

const wavUrlCache: Record<string, string> = {};

function configureLoudMobileAudio(audio: HTMLAudioElement): void {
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
    configureLoudMobileAudio(persistentMessageAudioEl);
  }
  return persistentMessageAudioEl;
}

function getPersistentRingtoneAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!persistentRingtoneAudioEl) {
    persistentRingtoneAudioEl = new Audio();
    configureLoudMobileAudio(persistentRingtoneAudioEl);
  }
  return persistentRingtoneAudioEl;
}

function sampleWaveform(phase: number, type: OscillatorType = 'sine'): number {
  const frac = phase - Math.floor(phase);
  if (type === 'triangle') {
    return 1 - 4 * Math.abs(Math.round(frac - 0.25) - (frac - 0.25));
  }
  if (type === 'square') {
    return frac < 0.5 ? 0.65 : -0.65;
  }
  return Math.sin(2 * Math.PI * frac);
}

function buildPcmWavDataUrl(notes: ToneNote[], totalSeconds: number, silent = false): string {
  const sampleRate = 16000;
  const numSamples = Math.max(160, Math.floor(sampleRate * totalSeconds));
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  if (!silent) {
    for (let i = 0; i < numSamples; i += 1) {
      const t = i / sampleRate;
      let sample = 0;
      for (const n of notes) {
        if (t >= n.start && t <= n.start + n.dur) {
          const localT = t - n.start;
          const attack = Math.min(1, localT / 0.015);
          const release = Math.min(1, (n.dur - localT) / 0.04);
          const env = Math.max(0, Math.min(attack, release));
          sample += sampleWaveform(n.freq * localT, n.type) * (n.gain ?? 0.4) * env;
        }
      }
      const clamped = Math.max(-0.95, Math.min(0.95, sample));
      view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
    }
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function getCachedToneWavUrl(key: string): string {
  if (wavUrlCache[key]) return wavUrlCache[key];

  let url = '';
  if (key === 'silence') {
    url = buildPcmWavDataUrl([], 0.04, true);
  } else if (key === 'unlock_chime') {
    url = buildPcmWavDataUrl(
      [
        { freq: 659.25, start: 0, dur: 0.12, type: 'sine', gain: 0.45 },
        { freq: 987.77, start: 0.09, dur: 0.18, type: 'sine', gain: 0.5 },
      ],
      0.3
    );
  } else if (key === 'msg_bell') {
    url = buildPcmWavDataUrl(
      [
        { freq: 880, start: 0, dur: 0.22, type: 'triangle', gain: 0.5 },
        { freq: 1318.5, start: 0.11, dur: 0.34, type: 'sine', gain: 0.45 },
      ],
      0.48
    );
  } else if (key === 'msg_soft') {
    url = buildPcmWavDataUrl(
      [
        { freq: 523.25, start: 0, dur: 0.18, type: 'sine', gain: 0.36 },
        { freq: 783.99, start: 0.14, dur: 0.28, type: 'sine', gain: 0.38 },
      ],
      0.46
    );
  } else if (key === 'msg_pulse') {
    url = buildPcmWavDataUrl(
      [
        { freq: 880, start: 0, dur: 0.11, type: 'sine', gain: 0.52 },
        { freq: 1174.66, start: 0.15, dur: 0.18, type: 'sine', gain: 0.54 },
      ],
      0.38
    );
  } else if (key === 'msg_spark') {
    url = buildPcmWavDataUrl(
      [
        { freq: 587.3, start: 0, dur: 0.12, type: 'triangle', gain: 0.45 },
        { freq: 783.99, start: 0.08, dur: 0.12, type: 'triangle', gain: 0.48 },
        { freq: 1046.5, start: 0.16, dur: 0.26, type: 'triangle', gain: 0.52 },
      ],
      0.45
    );
  } else if (key === 'msg_chime') {
    url = buildPcmWavDataUrl(
      [
        { freq: 659.25, start: 0, dur: 0.14, type: 'sine', gain: 0.48 },
        { freq: 987.77, start: 0.1, dur: 0.25, type: 'sine', gain: 0.5 },
      ],
      0.38
    );
  } else if (key === 'ring_marimba') {
    url = buildPcmWavDataUrl(
      [
        { freq: 523.25, start: 0, dur: 0.16, type: 'triangle', gain: 0.55 },
        { freq: 659.25, start: 0.16, dur: 0.16, type: 'triangle', gain: 0.55 },
        { freq: 783.99, start: 0.32, dur: 0.16, type: 'triangle', gain: 0.55 },
        { freq: 1046.5, start: 0.48, dur: 0.3, type: 'triangle', gain: 0.58 },
      ],
      1.5
    );
  } else if (key === 'ring_soft') {
    url = buildPcmWavDataUrl(
      [
        { freq: 523.25, start: 0, dur: 0.28, type: 'sine', gain: 0.38 },
        { freq: 659.25, start: 0.26, dur: 0.28, type: 'sine', gain: 0.4 },
        { freq: 783.99, start: 0.52, dur: 0.42, type: 'sine', gain: 0.42 },
      ],
      1.5
    );
  } else if (key === 'ring_pulse') {
    url = buildPcmWavDataUrl(
      [
        { freq: 740, start: 0, dur: 0.22, type: 'sine', gain: 0.55 },
        { freq: 740, start: 0.32, dur: 0.22, type: 'sine', gain: 0.55 },
        { freq: 987.77, start: 0.64, dur: 0.34, type: 'sine', gain: 0.58 },
      ],
      1.5
    );
  } else {
    // ring_classic
    url = buildPcmWavDataUrl(
      [
        { freq: 440, start: 0, dur: 0.36, type: 'sine', gain: 0.5 },
        { freq: 554.37, start: 0, dur: 0.36, type: 'sine', gain: 0.42 },
        { freq: 440, start: 0.48, dur: 0.36, type: 'sine', gain: 0.5 },
        { freq: 554.37, start: 0.48, dur: 0.36, type: 'sine', gain: 0.42 },
      ],
      1.5
    );
  }

  wavUrlCache[key] = url;
  return url;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
    try {
      sharedCompressor = sharedAudioCtx.createDynamicsCompressor();
      sharedCompressor.threshold.setValueAtTime(-16, sharedAudioCtx.currentTime);
      sharedCompressor.knee.setValueAtTime(18, sharedAudioCtx.currentTime);
      sharedCompressor.ratio.setValueAtTime(4, sharedAudioCtx.currentTime);
      sharedCompressor.attack.setValueAtTime(0.005, sharedAudioCtx.currentTime);
      sharedCompressor.release.setValueAtTime(0.12, sharedAudioCtx.currentTime);
      sharedCompressor.connect(sharedAudioCtx.destination);
    } catch {
      sharedCompressor = null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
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

export function unlockNotificationAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  if (!elementsPrimed) {
    elementsPrimed = true;
    const silenceUrl = getCachedToneWavUrl('silence');
    const msgAudio = getPersistentMessageAudio();
    if (msgAudio && !msgAudio.src) {
      msgAudio.src = silenceUrl;
      configureLoudMobileAudio(msgAudio);
      void msgAudio.play().catch(() => {});
    }
    const ringAudio = getPersistentRingtoneAudio();
    if (ringAudio && !activeRingtoneRequested && !ringAudio.src) {
      ringAudio.src = silenceUrl;
      ringAudio.loop = false;
      configureLoudMobileAudio(ringAudio);
      void ringAudio.play().catch(() => {});
    }
  }
}

/**
 * Silently unlocks mobile notification audio on the user's first tap/click/key gesture
 * without playing an unexpected chime, so incoming message tones work immediately.
 */
export function silentUnlockAlertsAudio(): void {
  unlockNotificationAudio();
  if (!alertsAudioUnlocked) {
    setAudioAlertsUnlocked(true);
  }
}

/**
 * Called synchronously inside the "Enable Phone Notifications & Ringtone" button tap
 * so Android Chrome and iPhone Safari unlock both <audio> elements and AudioContext
 * with a brief confirmation chime.
 */
export async function unlockAlertsAudioSession(): Promise<boolean> {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // ignore
    }
  }

  elementsPrimed = true;
  const msgAudio = getPersistentMessageAudio();
  const ringAudio = getPersistentRingtoneAudio();

  // Synchronously prime the ringtone element with silence so it carries user-gesture permission
  if (ringAudio && !activeRingtoneRequested) {
    try {
      ringAudio.pause();
      ringAudio.loop = false;
      ringAudio.src = getCachedToneWavUrl('silence');
      configureLoudMobileAudio(ringAudio);
      void ringAudio.play().catch(() => {});
    } catch {
      // ignore
    }
  }

  // Play brief audible test chime on the persistent message <audio> element
  let elementPlayed = false;
  if (msgAudio) {
    try {
      msgAudio.pause();
      msgAudio.currentTime = 0;
      msgAudio.loop = false;
      msgAudio.src = getCachedToneWavUrl('unlock_chime');
      configureLoudMobileAudio(msgAudio);
      await msgAudio.play();
      elementPlayed = true;
    } catch {
      elementPlayed = false;
    }
  }

  if (!elementPlayed) {
    playBuiltInMessageTone('chime');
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
      messageToneId:
        parsed.messageToneId === 'bell' ||
        parsed.messageToneId === 'spark' ||
        parsed.messageToneId === 'soft' ||
        parsed.messageToneId === 'pulse' ||
        parsed.messageToneId === 'custom'
          ? parsed.messageToneId
          : 'chime',
      ringtoneId:
        parsed.ringtoneId === 'marimba' ||
        parsed.ringtoneId === 'soft' ||
        parsed.ringtoneId === 'pulse' ||
        parsed.ringtoneId === 'custom'
          ? parsed.ringtoneId
          : 'classic',
      customMessageToneName:
        typeof parsed.customMessageToneName === 'string' ? parsed.customMessageToneName : undefined,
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
  const record: StoredAudioRecord = {
    buffer,
    type: file.type || 'audio/mpeg',
    name: file.name || (slot === 'message' ? 'Custom Song' : 'Custom Ringtone'),
  };

  const db = await openAudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    store.put(record, slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save custom audio'));
  });
  db.close();

  const prefs = readSoundPrefs();
  const next: SoundNotificationPrefs =
    slot === 'message'
      ? {
          ...prefs,
          soundEnabled: true,
          messageToneId: 'custom',
          customMessageToneName: record.name,
        }
      : {
          ...prefs,
          soundEnabled: true,
          ringtoneId: 'custom',
          customRingtoneName: record.name,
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

  const prefs = readSoundPrefs();
  const next: SoundNotificationPrefs =
    slot === 'message'
      ? {
          ...prefs,
          messageToneId: prefs.messageToneId === 'custom' ? 'chime' : prefs.messageToneId,
          customMessageToneName: undefined,
        }
      : {
          ...prefs,
          ringtoneId: prefs.ringtoneId === 'custom' ? 'classic' : prefs.ringtoneId,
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

    if (!raw) return null;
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
    return null;
  } catch {
    return null;
  }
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

function playSynthNotes(notes: ToneNote[]) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const destination: AudioNode = sharedCompressor || ctx.destination;

  for (const n of notes) {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type || 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(n.gain ?? 0.36, now + n.start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.03);
    } catch {
      // ignore synth error
    }
  }
}

export function stopMessageAlertPreview(): void {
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

export function playBuiltInMessageTone(toneId: BuiltInMessageToneId = 'chime'): void {
  const msgAudio = getPersistentMessageAudio();
  const wavKey =
    toneId === 'bell'
      ? 'msg_bell'
      : toneId === 'spark'
      ? 'msg_spark'
      : toneId === 'soft'
      ? 'msg_soft'
      : toneId === 'pulse'
      ? 'msg_pulse'
      : 'msg_chime';

  if (msgAudio) {
    try {
      msgAudio.pause();
      msgAudio.currentTime = 0;
      msgAudio.loop = false;
      msgAudio.src = getCachedToneWavUrl(wavKey);
      configureLoudMobileAudio(msgAudio);
      void msgAudio.play().catch(() => {
        // Fallback to WebAudio synth if audio element fails
      });
    } catch {
      // ignore
    }
  }

  if (toneId === 'bell') {
    playSynthNotes([
      { freq: 880, start: 0, dur: 0.24, type: 'triangle', gain: 0.42 },
      { freq: 1318.5, start: 0.12, dur: 0.36, type: 'sine', gain: 0.36 },
    ]);
    return;
  }
  if (toneId === 'soft') {
    playSynthNotes([
      { freq: 523.25, start: 0, dur: 0.18, type: 'sine', gain: 0.3 },
      { freq: 783.99, start: 0.14, dur: 0.28, type: 'sine', gain: 0.32 },
    ]);
    return;
  }
  if (toneId === 'pulse') {
    playSynthNotes([
      { freq: 880, start: 0, dur: 0.11, type: 'sine', gain: 0.42 },
      { freq: 1174.66, start: 0.15, dur: 0.18, type: 'sine', gain: 0.44 },
    ]);
    return;
  }
  if (toneId === 'spark') {
    playSynthNotes([
      { freq: 587.3, start: 0, dur: 0.13, type: 'triangle', gain: 0.36 },
      { freq: 783.99, start: 0.09, dur: 0.13, type: 'triangle', gain: 0.38 },
      { freq: 1046.5, start: 0.18, dur: 0.28, type: 'triangle', gain: 0.42 },
    ]);
    return;
  }
  playSynthNotes([
    { freq: 659.25, start: 0, dur: 0.15, type: 'sine', gain: 0.4 },
    { freq: 987.77, start: 0.11, dur: 0.26, type: 'sine', gain: 0.42 },
  ]);
}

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
  if (toneId === 'custom') {
    const blob = await loadCustomAudioToneBlob('message');
    const msgAudio = getPersistentMessageAudio();
    if (blob && msgAudio) {
      try {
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
        configureLoudMobileAudio(msgAudio);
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
        }, 4800);
        return;
      } catch {
        // Fall back to loud built-in chime if custom file cannot decode/play
      }
    }
  }

  playBuiltInMessageTone(toneId === 'custom' ? 'chime' : toneId);
}

export function playBuiltInRingtoneCycle(ringtoneId: BuiltInRingtoneId = 'classic'): void {
  if (ringtoneId === 'marimba') {
    playSynthNotes([
      { freq: 523.25, start: 0, dur: 0.16, type: 'triangle', gain: 0.44 },
      { freq: 659.25, start: 0.16, dur: 0.16, type: 'triangle', gain: 0.44 },
      { freq: 783.99, start: 0.32, dur: 0.16, type: 'triangle', gain: 0.44 },
      { freq: 1046.5, start: 0.48, dur: 0.28, type: 'triangle', gain: 0.46 },
    ]);
    return;
  }
  if (ringtoneId === 'soft') {
    playSynthNotes([
      { freq: 523.25, start: 0, dur: 0.28, type: 'sine', gain: 0.32 },
      { freq: 659.25, start: 0.26, dur: 0.28, type: 'sine', gain: 0.34 },
      { freq: 783.99, start: 0.52, dur: 0.42, type: 'sine', gain: 0.36 },
    ]);
    return;
  }
  if (ringtoneId === 'pulse') {
    playSynthNotes([
      { freq: 740, start: 0, dur: 0.22, type: 'sine', gain: 0.42 },
      { freq: 740, start: 0.32, dur: 0.22, type: 'sine', gain: 0.42 },
      { freq: 987.77, start: 0.64, dur: 0.32, type: 'sine', gain: 0.44 },
    ]);
    return;
  }
  playSynthNotes([
    { freq: 440, start: 0, dur: 0.36, type: 'sine', gain: 0.44 },
    { freq: 554.37, start: 0, dur: 0.36, type: 'sine', gain: 0.36 },
    { freq: 440, start: 0.48, dur: 0.36, type: 'sine', gain: 0.44 },
    { freq: 554.37, start: 0.48, dur: 0.36, type: 'sine', gain: 0.36 },
  ]);
}

let activeRingtoneRequested = false;

export function stopIncomingCallRingtone(): void {
  activeRingtoneRequested = false;
  if (activeRingtoneLoop !== null && typeof window !== 'undefined') {
    window.clearInterval(activeRingtoneLoop);
    activeRingtoneLoop = null;
  }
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

export async function startIncomingCallRingtone(
  overrideRingtoneId?: BuiltInRingtoneId
): Promise<void> {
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

  if (!prefs.soundEnabled) return;

  const ringAudio = getPersistentRingtoneAudio();

  if (ringId === 'custom') {
    const blob = await loadCustomAudioToneBlob('ringtone');
    if (!activeRingtoneRequested) return;
    if (blob && ringAudio) {
      try {
        const url = URL.createObjectURL(blob);
        activeCustomRingtoneUrl = url;
        ringAudio.pause();
        ringAudio.currentTime = 0;
        ringAudio.src = url;
        ringAudio.loop = true;
        configureLoudMobileAudio(ringAudio);
        await ringAudio.play();
        return;
      } catch {
        // Fallback to built-in looping ringtone
      }
    }
  }

  if (!activeRingtoneRequested) return;
  const synthId = ringId === 'custom' ? 'classic' : ringId;

  // Prefer persistent <audio> WAV loop (survives mobile screen dim better), with synth backup if element is blocked
  if (ringAudio) {
    try {
      const wavKey =
        synthId === 'marimba'
          ? 'ring_marimba'
          : synthId === 'soft'
          ? 'ring_soft'
          : synthId === 'pulse'
          ? 'ring_pulse'
          : 'ring_classic';
      ringAudio.pause();
      ringAudio.currentTime = 0;
      ringAudio.src = getCachedToneWavUrl(wavKey);
      ringAudio.loop = true;
      configureLoudMobileAudio(ringAudio);
      await ringAudio.play();
      return;
    } catch {
      // Fall back to AudioContext synth loop
    }
  }

  if (!activeRingtoneRequested) return;
  playBuiltInRingtoneCycle(synthId);
  if (typeof window !== 'undefined') {
    activeRingtoneLoop = window.setInterval(() => {
      if (!activeRingtoneRequested) return;
      playBuiltInRingtoneCycle(synthId);
    }, 1500);
  }
}
