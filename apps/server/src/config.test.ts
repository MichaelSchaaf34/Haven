import { describe, expect, it } from 'vitest';
import { parseUrlList } from './config';

describe('parseUrlList (HAVEN_PUBLIC_URL)', () => {
  it('keeps origins only, trims, drops empties', () => {
    expect(parseUrlList(' https://pc.tail1.ts.net/ , ,https://other.example:8443/path')).toEqual([
      'https://pc.tail1.ts.net',
      'https://other.example:8443',
    ]);
  });
  it('skips entries that are not URLs', () => {
    expect(parseUrlList('pc.tail1.ts.net,https://ok.ts.net')).toEqual(['https://ok.ts.net']);
  });
  it('is empty when unset', () => {
    expect(parseUrlList('')).toEqual([]);
  });
});
