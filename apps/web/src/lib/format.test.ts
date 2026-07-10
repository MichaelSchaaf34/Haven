import { describe, expect, it } from 'vitest';
import { formatCost, formatTokens, languageForFile } from './format';

describe('status bar formatting', () => {
  it('formats token counts with separators', () => {
    expect(formatTokens(4218)).toBe('4,218');
  });

  it('shows a floor for tiny non-zero costs', () => {
    expect(formatCost(100)).toBe('$<0.01');
    expect(formatCost(0)).toBe('$0.00');
    expect(formatCost(1_000_000, 8)).toBe('$8.00');
  });

  it('maps file extensions to Monaco languages', () => {
    expect(languageForFile('agent-loop.ts')).toBe('typescript');
    expect(languageForFile('BLUEPRINT.md')).toBe('markdown');
    expect(languageForFile('unknown.xyz')).toBe('plaintext');
  });
});
