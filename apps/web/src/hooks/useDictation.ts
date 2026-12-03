import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { MAX_RECORDING_SECONDS } from '../lib/dictation';
import {
  describeMicError,
  micUnavailableReason,
  startRecording,
  type Recording,
} from '../lib/recorder';

export type DictationState = 'idle' | 'starting' | 'recording' | 'transcribing';

interface Options {
  projectId: string | null;
  activeFile: string | null;
  onText: (text: string) => void;
}

/**
 * Voice dictation state machine:
 *   idle → starting (asking for the mic) → recording → transcribing → idle
 * Errors drop back to idle with a message the UI shows under the composer.
 */
export function useDictation({ projectId, activeFile, onText }: Options) {
  const [state, setState] = useState<DictationState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<Recording | null>(null);
  const startedAt = useRef(0);
  // stop() pressed while the mic was still starting (a quick tap of the
  // hold-to-talk key): honour it as soon as recording begins
  const stopRequested = useRef(false);
  // latest values without re-creating callbacks every render
  const ctx = useRef({ projectId, activeFile, onText });
  ctx.current = { projectId, activeFile, onText };

  const start = useCallback(async () => {
    if (rec.current) return;
    const why = micUnavailableReason();
    if (why) return setError(why);
    setError(null);
    setState('starting');
    stopRequested.current = false;
    try {
      rec.current = await startRecording();
      startedAt.current = Date.now();
      setElapsed(0);
      setState('recording');
      if (stopRequested.current) {
        // released before the mic was ready: nothing worth sending
        rec.current.cancel();
        rec.current = null;
        setState('idle');
      }
    } catch (err) {
      rec.current = null;
      setState('idle');
      setError(describeMicError(err));
    }
  }, []);

  const stop = useCallback(async () => {
    const r = rec.current;
    if (!r) {
      stopRequested.current = true;
      return;
    }
    rec.current = null;
    setState('transcribing');
    try {
      const audio = await r.stop();
      const { projectId: pid, activeFile: file } = ctx.current;
      const result = await api.transcribe(audio, {
        projectId: pid ?? undefined,
        activeFile: file ?? undefined,
      });
      if (result.text) ctx.current.onText(result.text);
      else setError('Didn’t catch anything. Try again a little closer to the mic.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transcription failed');
    } finally {
      setState('idle');
    }
  }, []);

  const cancel = useCallback(() => {
    rec.current?.cancel();
    rec.current = null;
    setState('idle');
  }, []);

  const toggle = useCallback(() => {
    if (rec.current) void stop();
    else if (state === 'idle') void start();
  }, [start, stop, state]);

  // while recording: tick the timer and enforce the max length
  useEffect(() => {
    if (state !== 'recording') return;
    let frame = 0;
    const loop = () => {
      const secs = (Date.now() - startedAt.current) / 1000;
      // floored so React skips re-renders until the visible second changes
      setElapsed(Math.floor(secs));
      if (secs >= MAX_RECORDING_SECONDS) void stop();
      else frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [state, stop]);

  // leaving the page mid-recording must release the mic
  useEffect(() => () => rec.current?.cancel(), []);

  /** read by <MicMeter>, which animates itself so the chat never re-renders per frame */
  const getLevel = useCallback(() => rec.current?.level() ?? 0, []);

  return { state, error, elapsed, getLevel, start, stop, cancel, toggle, clearError: () => setError(null) };
}
