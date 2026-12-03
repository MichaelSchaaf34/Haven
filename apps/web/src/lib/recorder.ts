/**
 * Microphone capture for voice dictation (M4).
 *
 * Plain web APIs (getUserMedia + MediaRecorder) on purpose: they work in
 * desktop browsers AND inside the native wraps we plan (Tauri on Windows, and
 * WKWebView in an iOS app, which supports both since iOS 14.5 once the app
 * declares NSMicrophoneUsageDescription). If a native build ever needs a
 * platform recorder instead, only this file changes: the rest of the app
 * talks to the small `Recording` interface below.
 */

/** Best-first. Chrome/Edge/Firefox take webm/opus; Safari and iOS record mp4/AAC. */
export const PREFERRED_TYPES = [
  'audio/webm;codecs=opus',
  'audio/mp4',
  'audio/webm',
  'audio/ogg;codecs=opus',
];

export function pickMimeType(isSupported: (type: string) => boolean): string {
  return PREFERRED_TYPES.find((t) => isSupported(t)) ?? '';
}

/**
 * Why the mic can't work here, or null if it can. Browsers only expose the
 * microphone on secure origins: https://, or http://localhost. That's why it
 * works on your PC at localhost:5173 but not from a phone at http://192.168…
 */
export function micUnavailableReason(): string | null {
  if (typeof window === 'undefined') return 'no browser';
  if (!window.isSecureContext) {
    return 'The microphone only works over HTTPS or on localhost. Open Haven via https:// (e.g. Tailscale) to use voice on this device.';
  }
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser has no microphone access.';
  if (typeof MediaRecorder === 'undefined') return 'This browser cannot record audio.';
  return null;
}

/** Friendly text for the errors getUserMedia actually throws. */
export function describeMicError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone permission was blocked. Allow it in the browser’s site settings (the icon left of the address bar) and try again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found.';
  if (name === 'NotReadableError') return 'The microphone is busy in another app.';
  return err instanceof Error ? err.message : 'Could not start the microphone.';
}

export interface Recording {
  /** stop and get the audio; also releases the mic (the OS indicator turns off) */
  stop(): Promise<Blob>;
  /** stop and throw the audio away */
  cancel(): void;
  /** current input loudness 0..1, for the "is it hearing me?" meter */
  level(): number;
}

export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      // the browser's own cleanup helps accuracy in a noisy room
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  // a timeslice makes some browsers (Safari) deliver data reliably on stop
  recorder.start(1000);

  // level meter: tap the same stream with an analyser (no extra permission)
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  try {
    audioCtx = new AudioContext();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    audioCtx.createMediaStreamSource(stream).connect(analyser);
  } catch {
    /* meter is optional */
  }
  const samples = new Uint8Array(analyser?.fftSize ?? 0);

  const release = () => {
    stream.getTracks().forEach((t) => t.stop());
    void audioCtx?.close().catch(() => undefined);
  };

  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          release();
          resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }));
        };
        if (recorder.state === 'inactive') recorder.onstop(new Event('stop'));
        else recorder.stop();
      }),
    cancel: () => {
      recorder.onstop = release;
      if (recorder.state !== 'inactive') recorder.stop();
      else release();
    },
    level: () => {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += ((v - 128) / 128) ** 2;
      // RMS of normal speech sits ~0.05–0.2; stretch it so the meter moves
      return Math.min(1, Math.sqrt(sum / samples.length) * 4);
    },
  };
}
