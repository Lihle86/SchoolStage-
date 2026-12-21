export function registerExternalCallToneStopper(stopper: () => void): () => void;
export function unlockAudioManager(): void;
export function stopMessageTone(): void;
export function playMessageTone(): void;
export function stopOutgoingRingback(): void;
export function startOutgoingRingback(): void;
export function stopIncomingCallRingtoneTone(): void;
export function startIncomingCallRingtone(): void;
export function stopAllCallTones(): void;
