/**
 * Dedicated audio manager for SchoolStage calls and messages.
 * Maintains three separate Web Audio synthesizer channels so message chimes,
 * outgoing dial/ringback tones, and incoming call ringtones stay distinct
 * and never overlap.
 */

const MESSAGE_TONE_DURATION_MS = 1000;
const OUTGOING_RINGBACK_CYCLE_MS = 3200; // 1.2s ON, 2.0s OFF ("ring... ring...")
const INCOMING_RINGTONE_CYCLE_MS = 2600; // two crisp classic bursts, then pause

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
  if (sharedAudioCtx.state === 'suspended') {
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
    if (ctx.state === 'suspended') {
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
 * Plays a single classic dual-tone ringback burst (440 Hz + 480 Hz, 1.2s ON).
 */
function triggerOutgoingRingbackBurst() {
  if (!isOutgoingRingbackActive) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  stopAndClearNodes(activeRingbackNodes);

  const now = ctx.currentTime;
  const duration = 1.2;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(0.14, now + 0.035);
  master.gain.setValueAtTime(0.14, now + duration - 0.06);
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
}

/**
 * Channel B: Classic repeating dial/ringback tone ("ring... ring...") that loops
 * while the caller waits for the receiver to answer.
 */
export function startOutgoingRingback() {
  if (typeof window === 'undefined') return;
  if (isOutgoingRingbackActive && !isIncomingRingtoneActive) return;

  stopAllCallTones();
  isOutgoingRingbackActive = true;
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

  stopAndClearNodes(activeRingtoneNodes);

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.22, now);
  master.connect(ctx.destination);
  activeRingtoneNodes.push({ gain: master });

  /**
   * Classic dual-harmonic telephone ring burst with subtle 20 Hz trill.
   * @param {number} startOffset
   * @param {number} duration
   */
  const scheduleRingBurst = (startOffset, duration) => {
    const burstGain = ctx.createGain();
    burstGain.gain.setValueAtTime(0.0001, now + startOffset);
    burstGain.gain.linearRampToValueAtTime(1.0, now + startOffset + 0.02);
    burstGain.gain.setValueAtTime(1.0, now + startOffset + duration - 0.03);
    burstGain.gain.linearRampToValueAtTime(0.0001, now + startOffset + duration);
    burstGain.connect(master);

    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    oscA.frequency.setValueAtTime(784, now + startOffset);

    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(988, now + startOffset);

    // Subtle classic 20 Hz frequency warble for an authentic ringing bell feel
    const lfo = ctx.createOscillator();
    const lfoGainA = ctx.createGain();
    const lfoGainB = ctx.createGain();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(18, now + startOffset);
    lfoGainA.gain.setValueAtTime(28, now + startOffset);
    lfoGainB.gain.setValueAtTime(36, now + startOffset);
    lfo.connect(lfoGainA);
    lfo.connect(lfoGainB);
    lfoGainA.connect(oscA.frequency);
    lfoGainB.connect(oscB.frequency);

    const oscAGain = ctx.createGain();
    oscAGain.gain.setValueAtTime(0.42, now + startOffset);
    const oscBGain = ctx.createGain();
    oscBGain.gain.setValueAtTime(0.58, now + startOffset);

    oscA.connect(oscAGain);
    oscB.connect(oscBGain);
    oscAGain.connect(burstGain);
    oscBGain.connect(burstGain);

    oscA.start(now + startOffset);
    oscB.start(now + startOffset);
    lfo.start(now + startOffset);

    const stopAt = now + startOffset + duration + 0.02;
    oscA.stop(stopAt);
    oscB.stop(stopAt);
    lfo.stop(stopAt);

    activeRingtoneNodes.push(
      { gain: burstGain },
      { osc: oscA, gain: oscAGain },
      { osc: oscB, gain: oscBGain },
      { osc: lfo, gain: lfoGainA },
      { gain: lfoGainB }
    );
  };

  // Classic double ring burst ("brrring - brrring")
  scheduleRingBurst(0.0, 0.42);
  scheduleRingBurst(0.56, 0.42);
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
}

/**
 * Channel C: Classic phone call ringtone that loops continuously on the receiver's
 * device until they Accept, Decline, or the call times out.
 */
export function startIncomingCallRingtone() {
  if (typeof window === 'undefined') return;
  if (isIncomingRingtoneActive && !isOutgoingRingbackActive) return;

  stopAllCallTones();
  isIncomingRingtoneActive = true;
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
