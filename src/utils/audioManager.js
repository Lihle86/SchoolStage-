/**
 * Dedicated audio manager for SchoolStage calls and messages.
 * Maintains three separate Web Audio synthesizer channels so message chimes,
 * outgoing dial/ringback tones, and incoming call ringtones stay distinct
 * and never overlap.
 */

const MESSAGE_TONE_DURATION_MS = 1000;
const OUTGOING_RINGBACK_CYCLE_MS = 3000; // Classic 440+480Hz 1.0s ON, 2.0s OFF repeating every 3 seconds
const INCOMING_RINGTONE_CYCLE_MS = 2800; // Distinct melodic 4-note incoming ringtone cycle

/** @type {AudioContext | null} */
let sharedAudioCtx = null;

/** @type {Set<() => void>} */
const externalCallToneStoppers = new Set();

// Separate state for Channel 1: Message notification chime (plays once)
/** @type {Array<{ osc?: OscillatorNode, gain?: GainNode }>} */
let activeMessageNodes = [];
/** @type {number | null} */
let messageCleanupTimer = null;

// Separate state for Channel 2: Outgoing ringback tone ("ring... ring...")
let isOutgoingRingbackActive = false;
/** @type {number | null} */
let outgoingRingbackTimer = null;
/** @type {Array<{ osc?: OscillatorNode, gain?: GainNode }>} */
let activeRingbackNodes = [];

// Separate state for Channel 3: Incoming call ringtone (loops continuously)
let isIncomingRingtoneActive = false;
/** @type {number | null} */
let incomingRingtoneTimer = null;
/** @type {Array<{ osc?: OscillatorNode, gain?: GainNode }>} */
let activeRingtoneNodes = [];
let gestureResumeAttached = false;

function handleRingGestureResume() {
  if (!isOutgoingRingbackActive && !isIncomingRingtoneActive) {
    detachRingGestureResume();
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) return;
  const playActive = () => {
    if (isOutgoingRingbackActive) triggerOutgoingRingbackBurst();
    if (isIncomingRingtoneActive) triggerIncomingRingtoneCycle();
  };
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    void ctx.resume().then(playActive).catch(() => {});
  } else {
    playActive();
  }
}

function attachRingGestureResume() {
  if (gestureResumeAttached || typeof window === 'undefined') return;
  gestureResumeAttached = true;
  window.addEventListener('pointerdown', handleRingGestureResume, { passive: true, capture: true });
  window.addEventListener('touchstart', handleRingGestureResume, { passive: true, capture: true });
  window.addEventListener('click', handleRingGestureResume, { passive: true, capture: true });
}

function detachRingGestureResume() {
  if (!gestureResumeAttached || typeof window === 'undefined') return;
  if (isOutgoingRingbackActive || isIncomingRingtoneActive) return;
  gestureResumeAttached = false;
  window.removeEventListener('pointerdown', handleRingGestureResume, true);
  window.removeEventListener('touchstart', handleRingGestureResume, true);
  window.removeEventListener('click', handleRingGestureResume, true);
}

/**
 * Returns a live AudioContext when supported by the browser.
 * @returns {AudioContext | null}
 */
function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended' || sharedAudioCtx.state === 'interrupted') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Safely stops and disconnects a list of Web Audio nodes immediately.
 * @param {Array<{ osc?: OscillatorNode, gain?: GainNode }>} nodes
 */
function stopAndClearNodes(nodes) {
  const ctx = sharedAudioCtx;
  const now = ctx ? ctx.currentTime : 0;
  for (const entry of nodes) {
    if (entry.gain) {
      try {
        entry.gain.gain.cancelScheduledValues(now);
        entry.gain.gain.setValueAtTime(0, now);
        entry.gain.disconnect();
      } catch {
        // ignore already-disconnected gain nodes
      }
    }
    if (entry.osc) {
      try {
        entry.osc.stop(now);
      } catch {
        // ignore already-stopped oscillators
      }
      try {
        entry.osc.disconnect();
      } catch {
        // ignore already-disconnected oscillators
      }
    }
  }
  nodes.length = 0;
}

/**
 * Registers an external stopper callback (e.g. custom audio file / vibration loop)
 * that runs whenever stopAllCallTones() is invoked.
 * @param {() => void} stopper
 * @returns {() => void}
 */
export function registerExternalCallToneStopper(stopper) {
  externalCallToneStoppers.add(stopper);
  return () => {
    externalCallToneStoppers.delete(stopper);
  };
}

/**
 * Unlocks the Web Audio context on a user gesture so async incoming messages
 * and calls can play immediately on mobile and desktop browsers.
 */
export function unlockAudioManager() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      void ctx.resume().catch(() => {});
    }
    const silentGain = ctx.createGain();
    silentGain.gain.setValueAtTime(0, ctx.currentTime);
    silentGain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.connect(silentGain);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.001);
    window.setTimeout(() => {
      try {
        osc.disconnect();
        silentGain.disconnect();
      } catch {
        // ignore cleanup failure
      }
    }, 30);
  } catch {
    // ignore unlock failures
  }
}

/**
 * Stops only the short message notification chime if it is currently playing.
 */
export function stopMessageTone() {
  if (messageCleanupTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(messageCleanupTimer);
    messageCleanupTimer = null;
  }
  stopAndClearNodes(activeMessageNodes);
}

/**
 * Channel A: Short 1-second notification chime (plays once).
 * Distinct bright two-note bell/marimba chime (C6 -> E6).
 */
export function playMessageTone() {
  const ctx = getAudioContext();
  if (!ctx || typeof window === 'undefined') return;

  stopMessageTone();

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(0.24, now + 0.015);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);
  master.connect(ctx.destination);
  activeMessageNodes.push({ gain: master });

  /**
   * @param {number} freq
   * @param {number} startOffset
   * @param {number} duration
   * @param {number} peakGain
   * @param {OscillatorType} type
   */
  const scheduleChimeNote = (freq, startOffset, duration, peakGain, type = 'sine') => {
    const osc = ctx.createOscillator();
    const noteGain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    noteGain.gain.setValueAtTime(0.0001, now + startOffset);
    noteGain.gain.linearRampToValueAtTime(peakGain, now + startOffset + 0.012);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc.connect(noteGain);
    noteGain.connect(master);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
    activeMessageNodes.push({ osc, gain: noteGain });
  };

  // First crisp chime note (C6 + soft overtone)
  scheduleChimeNote(1046.5, 0.0, 0.45, 0.65, 'sine');
  scheduleChimeNote(2093.0, 0.0, 0.25, 0.16, 'sine');
  // Second uplifting chime note (E6 + soft G6 shimmer), completing within 1.0s
  scheduleChimeNote(1318.51, 0.16, 0.78, 0.85, 'sine');
  scheduleChimeNote(1975.53, 0.16, 0.42, 0.18, 'triangle');

  messageCleanupTimer = window.setTimeout(() => {
    stopAndClearNodes(activeMessageNodes);
    messageCleanupTimer = null;
  }, MESSAGE_TONE_DURATION_MS + 60);
}

/**
 * Plays a single classic dual-tone ringback burst (440 Hz + 480 Hz, 1.0s ON).
 */
function scheduleOutgoingRingbackBurst(ctx) {
  if (!isOutgoingRingbackActive || ctx.state === 'closed') return;
  stopAndClearNodes(activeRingbackNodes);

  const now = ctx.currentTime;
  const duration = 1.0;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(0.16, now + 0.03);
  master.gain.setValueAtTime(0.16, now + duration - 0.05);
  master.gain.linearRampToValueAtTime(0.0001, now + duration);
  master.connect(ctx.destination);
  activeRingbackNodes.push({ gain: master });

  const oscLow = ctx.createOscillator();
  oscLow.type = 'sine';
  oscLow.frequency.setValueAtTime(440, now);
  oscLow.connect(master);
  oscLow.start(now);
  oscLow.stop(now + duration + 0.02);

  const oscHigh = ctx.createOscillator();
  oscHigh.type = 'sine';
  oscHigh.frequency.setValueAtTime(480, now);
  oscHigh.connect(master);
  oscHigh.start(now);
  oscHigh.stop(now + duration + 0.02);

  activeRingbackNodes.push({ osc: oscLow }, { osc: oscHigh });
}

function triggerOutgoingRingbackBurst() {
  if (!isOutgoingRingbackActive) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    void ctx
      .resume()
      .then(() => {
        if (isOutgoingRingbackActive && ctx.state === 'running') {
          scheduleOutgoingRingbackBurst(ctx);
        }
      })
      .catch(() => {});
    return;
  }

  scheduleOutgoingRingbackBurst(ctx);
}

/**
 * Stops only the outgoing ringback tone.
 */
export function stopOutgoingRingback() {
  isOutgoingRingbackActive = false;
  if (outgoingRingbackTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(outgoingRingbackTimer);
    outgoingRingbackTimer = null;
  }
  stopAndClearNodes(activeRingbackNodes);
  detachRingGestureResume();
}

/**
 * Channel B: Classic repeating dial/ringback tone (440 Hz + 480 Hz) that loops
 * continuously every 3 seconds while the caller waits for the receiver to answer.
 */
export function startOutgoingRingback() {
  if (typeof window === 'undefined') return;
  if (isOutgoingRingbackActive && outgoingRingbackTimer !== null && !isIncomingRingtoneActive) {
    return;
  }

  stopAllCallTones();
  isOutgoingRingbackActive = true;
  attachRingGestureResume();
  triggerOutgoingRingbackBurst();
  outgoingRingbackTimer = window.setInterval(() => {
    if (!isOutgoingRingbackActive) return;
    triggerOutgoingRingbackBurst();
  }, OUTGOING_RINGBACK_CYCLE_MS);
}

/**
 * Plays a single classic dual-burst phone call ringtone cycle.
 */
function triggerIncomingRingtoneCycle() {
  if (!isIncomingRingtoneActive) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    void ctx
      .resume()
      .then(() => {
        if (isIncomingRingtoneActive && ctx.state === 'running') {
          scheduleIncomingRingtoneCycle(ctx);
        }
      })
      .catch(() => {});
    return;
  }

  scheduleIncomingRingtoneCycle(ctx);
}

function scheduleIncomingRingtoneCycle(ctx) {
  if (!isIncomingRingtoneActive || ctx.state === 'closed') return;
  stopAndClearNodes(activeRingtoneNodes);

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.24, now);
  master.connect(ctx.destination);
  activeRingtoneNodes.push({ gain: master });

  /**
   * Schedules a single warm melodic bell note with a gentle harmonic overtone.
   * @param {number} freq
   * @param {number} startOffset
   * @param {number} duration
   * @param {number} peakGain
   */
  const scheduleMelodyNote = (freq, startOffset, duration, peakGain = 0.85) => {
    const startAt = now + startOffset;
    const stopAt = startAt + duration + 0.04;

    const noteGain = ctx.createGain();
    noteGain.gain.setValueAtTime(0.0001, startAt);
    noteGain.gain.linearRampToValueAtTime(peakGain, startAt + 0.018);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    noteGain.connect(master);

    const primary = ctx.createOscillator();
    primary.type = 'triangle';
    primary.frequency.setValueAtTime(freq, startAt);
    primary.connect(noteGain);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.28, startAt);
    shimmerGain.connect(noteGain);

    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, startAt);
    overtone.connect(shimmerGain);

    primary.start(startAt);
    overtone.start(startAt);
    primary.stop(stopAt);
    overtone.stop(stopAt);

    activeRingtoneNodes.push(
      { osc: primary, gain: noteGain },
      { osc: overtone, gain: shimmerGain }
    );
  };

  // Distinct warm ascending 4-note phone melody (G5 -> B5 -> D6 -> G6), clearly
  // different from the caller's classic 440Hz + 480Hz outgoing ringback pulse.
  scheduleMelodyNote(783.99, 0.0, 0.34, 0.72); // G5
  scheduleMelodyNote(987.77, 0.16, 0.34, 0.78); // B5
  scheduleMelodyNote(1174.66, 0.32, 0.36, 0.84); // D6
  scheduleMelodyNote(1567.98, 0.48, 0.62, 0.92); // G6

  // Gentle echoing cadence repeat inside the cycle
  scheduleMelodyNote(1174.66, 1.02, 0.28, 0.58); // D6
  scheduleMelodyNote(1567.98, 1.18, 0.56, 0.72); // G6
}

/**
 * Stops only the synthesized incoming call ringtone loop.
 */
export function stopIncomingCallRingtoneTone() {
  isIncomingRingtoneActive = false;
  if (incomingRingtoneTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(incomingRingtoneTimer);
    incomingRingtoneTimer = null;
  }
  stopAndClearNodes(activeRingtoneNodes);
  detachRingGestureResume();
}

/**
 * Channel C: Classic phone call ringtone that loops continuously on the receiver's
 * device until they Accept, Decline, or the call times out.
 */
export function startIncomingCallRingtone() {
  if (typeof window === 'undefined') return;
  if (isIncomingRingtoneActive && incomingRingtoneTimer !== null && !isOutgoingRingbackActive) {
    return;
  }

  stopAllCallTones();
  isIncomingRingtoneActive = true;
  attachRingGestureResume();
  triggerIncomingRingtoneCycle();
  incomingRingtoneTimer = window.setInterval(() => {
    if (!isIncomingRingtoneActive) return;
    triggerIncomingRingtoneCycle();
  }, INCOMING_RINGTONE_CYCLE_MS);
}

/**
 * Immediately stops ALL call audio (both outgoing ringback and incoming ringtone),
 * plus any registered custom ringtone audio element or vibration loop.
 */
export function stopAllCallTones() {
  stopOutgoingRingback();
  stopIncomingCallRingtoneTone();
  externalCallToneStoppers.forEach((stopper) => {
    try {
      stopper();
    } catch {
      // ignore external stopper errors
    }
  });
}
