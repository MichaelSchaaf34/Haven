import { describe, expect, it } from 'vitest';
import type { TreeNode } from '@haven/shared';
import {
  buildVocabularyPrompt,
  identifiersFromSource,
  MAX_PROMPT_CHARS,
  namesFromTree,
} from './vocabulary';

const tree: TreeNode[] = [
  { name: 'README.md', path: 'README.md', type: 'file' },
  {
    name: 'src',
    path: 'src',
    type: 'dir',
    children: [
      { name: 'useAgentSocket.ts', path: 'src/useAgentSocket.ts', type: 'file' },
      { name: 'index.ts', path: 'src/index.ts', type: 'file' },
      { name: 'native-loop.ts', path: 'src/native-loop.ts', type: 'file' },
    ],
  },
];

describe('identifiersFromSource', () => {
  it('finds declared names across TS and Python', () => {
    const src = `export function buildTree() {}\nconst MAX_TURNS = 24;\nclass NativeAgentLoop {}\ndef parse_args(): pass`;
    expect(identifiersFromSource(src)).toEqual(['buildTree', 'MAX_TURNS', 'NativeAgentLoop', 'parse_args']);
  });
});

describe('namesFromTree', () => {
  it('strips extensions and walks breadth-first', () => {
    expect(namesFromTree(tree)).toEqual(['README', 'useAgentSocket', 'index', 'native-loop']);
  });
});

describe('buildVocabularyPrompt', () => {
  it('puts the project and open-file identifiers first, skips generic words', () => {
    const p = buildVocabularyPrompt({
      projectName: 'haven',
      activeFileSource: 'export function refreshGit() {}\nconst index = 1;',
      tree,
    });
    expect(p).toBe('Talking about code. Names: haven, refreshGit, useAgentSocket, native-loop.');
  });

  it('dedupes case-insensitively', () => {
    const p = buildVocabularyPrompt({ activeFileSource: 'function useAgentSocket() {}', tree });
    expect(p.match(/useAgentSocket/g)).toHaveLength(1);
  });

  it('stays within the prompt budget', () => {
    const big: TreeNode[] = Array.from({ length: 300 }, (_, i) => ({
      name: `someLongComponentName${i}.tsx`,
      path: `c${i}`,
      type: 'file' as const,
    }));
    expect(buildVocabularyPrompt({ tree: big }).length).toBeLessThanOrEqual(MAX_PROMPT_CHARS + 40);
  });

  it('skips generated names nobody would say out loud', () => {
    const junk: TreeNode[] = ['0001_stale_menace.sql', '_journal.json', 'vite-env.d.ts', 'pnpm-lock.yaml', '0000_snapshot.json', 'gitPanel.ts']
      .map((name) => ({ name, path: name, type: 'file' as const }));
    expect(buildVocabularyPrompt({ tree: junk })).toBe('Talking about code. Names: gitPanel.');
  });

  it('returns empty when there is nothing distinctive', () => {
    expect(buildVocabularyPrompt({})).toBe('');
  });
});
