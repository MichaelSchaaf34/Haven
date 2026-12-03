import { useEffect, useRef } from 'react';
import type { DictationState } from '../hooks/useDictation';
import { formatElapsed } from '../lib/dictation';

/** Hold this to talk on desktop (release to transcribe). Free on Windows, macOS and in Monaco. */
export const HOLD_TO_TALK = { ctrlKey: true, shiftKey: true, code: 'Space' } as const;
export const HOLD_TO_TALK_LABEL = 'Ctrl+Shift+Space';

interface Props {
  state: DictationState;
  elapsed: number;
  getLevel: () => number;
  onToggle: () => void;
  onCancel: () => void;
}

/**
 * The composer's mic control.
 *   idle          mic icon        tap = start
 *   recording     ■ 0:07 ▁▃▅ ✕    tap ■ = stop & transcribe, ✕ = discard
 *   transcribing  ◌ transcribing  (disabled)
 * Tap-to-toggle rather than press-and-hold, because on phones a long press
 * opens the system menu. Hold-to-talk is the desktop hotkey instead.
 */
export function VoiceInput({ state, elapsed, getLevel, onToggle, onCancel }: Props) {
  if (state === 'recording') {
    return (
      <div className="voice rec">
        <button className="voice-stop" onClick={onToggle} title="Stop and transcribe">
          <span className="sq" />
          <span className="t">{formatElapsed(elapsed)}</span>
          <MicMeter getLevel={getLevel} />
        </button>
        <button className="voice-cancel" onClick={onCancel} title="Discard recording (Esc)">✕</button>
      </div>
    );
  }
  const busy = state === 'starting' || state === 'transcribing';
  return (
    <button
      className={`voice-mic ${busy ? 'busy' : ''}`}
      onClick={onToggle}
      disabled={busy}
      title={`Dictate · tap to start/stop · or hold ${HOLD_TO_TALK_LABEL}`}
      aria-label="Dictate with microphone"
    >
      {state === 'transcribing' ? (
        <span className="voice-busy">◌ transcribing</span>
      ) : (
        <MicIcon />
      )}
    </button>
  );
}

/**
 * Five bars driven by input loudness: the "is it actually hearing me?" check.
 * Animates by writing styles directly in its own rAF loop, not React state,
 * so the rest of the panel doesn't re-render every frame.
 */
function MicMeter({ getLevel }: { getLevel: () => number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const weights = [0.55, 0.8, 1, 0.8, 0.55];
    const loop = () => {
      const level = getLevel();
      ref.current?.querySelectorAll('i').forEach((bar, i) => {
        (bar as HTMLElement).style.transform = `scaleY(${0.15 + 0.85 * Math.min(1, level * weights[i] * 1.4)})`;
      });
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [getLevel]);
  return (
    <span className="meter" ref={ref} aria-hidden>
      <i /><i /><i /><i /><i />
    </span>
  );
}

function MicIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" />
    </svg>
  );
}
