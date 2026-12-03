import { describe, expect, it } from 'vitest';
import { appendDictation, formatElapsed } from './dictation';
import { pickMimeType } from './recorder';

describe('formatElapsed', () => {
  it('formats m:ss', () => {
    expect(formatElapsed(7)).toBe('0:07');
    expect(formatElapsed(75.9)).toBe('1:15');
    expect(formatElapsed(-3)).toBe('0:00');
  });
});

describe('appendDictation', () => {
  it('fills an empty draft', () => {
    expect(appendDictation('', '  open the git panel ')).toBe('open the git panel');
  });
  it('appends to typed text with one space', () => {
    expect(appendDictation('in App.tsx', 'add a mic button')).toBe('in App.tsx add a mic button');
    expect(appendDictation('in App.tsx ', 'add a mic button')).toBe('in App.tsx add a mic button');
  });
  it('ignores empty transcripts', () => {
    expect(appendDictation('keep me', '   ')).toBe('keep me');
  });
});

describe('pickMimeType', () => {
  it('prefers webm/opus where supported (Chrome, Edge)', () => {
    expect(pickMimeType(() => true)).toBe('audio/webm;codecs=opus');
  });
  it('falls back to mp4 on Safari / iPhone', () => {
    expect(pickMimeType((t) => t === 'audio/mp4')).toBe('audio/mp4');
  });
  it('returns empty to let the browser choose when nothing matches', () => {
    expect(pickMimeType(() => false)).toBe('');
  });
});
