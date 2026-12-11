export type BuiltInMessageToneId = 'chime' | 'bell' | 'spark' | 'custom';
export type BuiltInRingtoneId = 'classic' | 'marimba' | 'pulse' | 'custom';

export interface SoundNotificationPrefs {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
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

const SOUND_PREFS_KEY = 'schoolstage_sound_prefs_v1';
const IDB_NAME = 'schoolstage_audio_db';
const IDB_STORE = 'custom_tones';

const DEFAULT_PREFS: SoundNotificationPrefs = {
  soundEnabled: true,
  vibrationEnabled: true,
  messageToneId: 'chime',
  ringtoneId: 'classic',
};

let sharedAudioCtx: AudioContext | null = null;
let sharedCompressor: DynamicsCompressorNode | null = null;
let activeRingtoneLoop: number | null = null;
let activeRingtoneVibrateLoop: number | null = null;
let activeCustomRingtoneAudio: HTMLAudioElement | null = null;
let activeCustomRingtoneUrl: string | null = null;
let activeMessageAudio: HTMLAudioElement | null = null;
let activeMessageAudioUrl: string | null = null;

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

export function unlockNotificationAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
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
      messageToneId:
        parsed.messageToneId === 'bell' ||
        parsed.messageToneId === 'spark' ||
        parsed.messageToneId === 'custom'
          ? parsed.messageToneId
          : 'chime',
      ringtoneId:
        parsed.ringtoneId === 'marimba' ||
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

export function triggerVibration(pattern: number | number[] = [150, 70, 150]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const prefs = readSoundPrefs();
  if (!prefs.vibrationEnabled) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore browser vibration errors
  }
}

function playSynthNotes(
  notes: Array<{ freq: number; start: number; dur: number; type?: OscillatorType; gain?: number }>
) {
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

export function playBuiltInMessageTone(toneId: BuiltInMessageToneId = 'chime'): void {
  if (toneId === 'bell') {
    playSynthNotes([
      { freq: 880, start: 0, dur: 0.24, type: 'triangle', gain: 0.42 },
      { freq: 1318.5, start: 0.12, dur: 0.36, type: 'sine', gain: 0.36 },
    ]);
    return;
  }
  if (toneId === 'spark') {
    playSynthNotes([
      { freq: 587.3, start: 0, dur: 0.13, type: 'sine', gain: 0.36 },
      { freq: 783.99, start: 0.09, dur: 0.13, type: 'sine', gain: 0.38 },
      { freq: 1046.5, start: 0.18, dur: 0.28, type: 'sine', gain: 0.42 },
    ]);
    return;
  }
  // Loud, clean WhatsApp-inspired double chime
  playSynthNotes([
    { freq: 659.25, start: 0, dur: 0.15, type: 'sine', gain: 0.4 },
    { freq: 987.77, start: 0.11, dur: 0.26, type: 'sine', gain: 0.42 },
  ]);
}

function configureLoudMobileAudio(audio: HTMLAudioElement): void {
  audio.muted = false;
  audio.volume = 1.0;
  audio.setAttribute('playsinline', 'true');
  (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
}

export async function playMessageAlert(options?: {
  kind?: 'message' | 'event' | 'missed_call';
  forceToneId?: BuiltInMessageToneId;
}): Promise<void> {
  const prefs = readSoundPrefs();
  if (prefs.vibrationEnabled) {
    triggerVibration(options?.kind === 'missed_call' ? [220, 100, 220] : [140, 60, 140]);
  }
  if (!prefs.soundEnabled) return;

  const toneId = options?.forceToneId || prefs.messageToneId;
  if (toneId === 'custom') {
    const blob = await loadCustomAudioToneBlob('message');
    if (blob) {
      try {
        if (activeMessageAudio) {
          activeMessageAudio.pause();
          activeMessageAudio = null;
        }
        if (activeMessageAudioUrl) {
          URL.revokeObjectURL(activeMessageAudioUrl);
          activeMessageAudioUrl = null;
        }
        const url = URL.createObjectURL(blob);
        activeMessageAudioUrl = url;
        const audio = new Audio(url);
        configureLoudMobileAudio(audio);
        activeMessageAudio = audio;
        await audio.play();
        window.setTimeout(() => {
          if (activeMessageAudio === audio) {
            audio.pause();
            activeMessageAudio = null;
          }
        }, 4800);
        return;
      } catch {
        // Fall back to loud built-in chime if autoplay blocked
      }
    }
  }

  if (options?.kind === 'event' && toneId !== 'bell' && toneId !== 'spark') {
    playBuiltInMessageTone('spark');
  } else {
    playBuiltInMessageTone(toneId === 'custom' ? 'chime' : toneId);
  }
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
  if (ringtoneId === 'pulse') {
    playSynthNotes([
      { freq: 740, start: 0, dur: 0.22, type: 'sine', gain: 0.42 },
      { freq: 740, start: 0.32, dur: 0.22, type: 'sine', gain: 0.42 },
      { freq: 987.77, start: 0.64, dur: 0.32, type: 'sine', gain: 0.44 },
    ]);
    return;
  }
  // Loud classic dual-ring
  playSynthNotes([
    { freq: 440, start: 0, dur: 0.36, type: 'sine', gain: 0.44 },
    { freq: 554.37, start: 0, dur: 0.36, type: 'sine', gain: 0.36 },
    { freq: 440, start: 0.48, dur: 0.36, type: 'sine', gain: 0.44 },
    { freq: 554.37, start: 0.48, dur: 0.36, type: 'sine', gain: 0.36 },
  ]);
}

export function stopIncomingCallRingtone(): void {
  if (activeRingtoneLoop !== null && typeof window !== 'undefined') {
    window.clearInterval(activeRingtoneLoop);
    activeRingtoneLoop = null;
  }
  if (activeRingtoneVibrateLoop !== null && typeof window !== 'undefined') {
    window.clearInterval(activeRingtoneVibrateLoop);
    activeRingtoneVibrateLoop = null;
  }
  if (activeCustomRingtoneAudio) {
    try {
      activeCustomRingtoneAudio.pause();
      activeCustomRingtoneAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeCustomRingtoneAudio = null;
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
  const prefs = readSoundPrefs();
  const ringId = overrideRingtoneId || prefs.ringtoneId;

  if (prefs.vibrationEnabled && typeof window !== 'undefined') {
    triggerVibration([420, 180, 420]);
    activeRingtoneVibrateLoop = window.setInterval(() => {
      triggerVibration([420, 180, 420]);
    }, 1500);
  }

  if (!prefs.soundEnabled) return;

  if (ringId === 'custom') {
    const blob = await loadCustomAudioToneBlob('ringtone');
    if (blob) {
      try {
        const url = URL.createObjectURL(blob);
        activeCustomRingtoneUrl = url;
        const audio = new Audio(url);
        configureLoudMobileAudio(audio);
        audio.loop = true;
        activeCustomRingtoneAudio = audio;
        await audio.play();
        return;
      } catch {
        // Fallback to loud built-in classic synth loop
      }
    }
  }

  const synthId = ringId === 'custom' ? 'classic' : ringId;
  playBuiltInRingtoneCycle(synthId);
  if (typeof window !== 'undefined') {
    activeRingtoneLoop = window.setInterval(() => {
      playBuiltInRingtoneCycle(synthId);
    }, 1500);
  }
}
