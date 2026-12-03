/** Pure helpers for the dictation UI (kept DOM-free so they're unit-tested). */

/** Hard stop so a forgotten open mic can't run up a bill (~10 min ≈ 3MB of opus). */
export const MAX_RECORDING_SECONDS = 600;

/** 7 → "0:07", 75 → "1:15" */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Add dictated text to whatever is already typed. Dictation never replaces
 * your draft: you can type half a prompt, speak the rest, and edit before
 * sending.
 */
export function appendDictation(draft: string, spoken: string): string {
  const text = spoken.trim();
  if (!text) return draft;
  if (!draft.trim()) return text;
  const sep = /\s$/.test(draft) ? '' : ' ';
  return `${draft}${sep}${text}`;
}
