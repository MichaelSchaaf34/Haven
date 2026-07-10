import { describe, expect, it } from 'vitest';
import type { Message } from '@haven/shared';
import { dbMessagesToChat, totalTokens } from './chat';

const msg = (role: Message['role'], content: Message['content'], tokenUsage: number | null = null): Message => ({
  id: 'm1',
  sessionId: 's1',
  role,
  content,
  tokenUsage,
  createdAt: new Date().toISOString(),
});

describe('dbMessagesToChat', () => {
  it('restores user and agent turns with merged tool blocks', () => {
    const chat = dbMessagesToChat([
      msg('user', [{ type: 'text', text: 'fix the readme' }]),
      msg('assistant', [
        { type: 'text', text: 'Reading it first.' },
        { type: 'tool_use', id: 't1', name: 'read_file', args: { path: 'README.md' } },
        { type: 'tool_result', id: 't1', name: 'read_file', ok: true, output: '# hi' },
        { type: 'text', text: 'Done.' },
      ], 42),
    ]);
    expect(chat).toHaveLength(2);
    expect(chat[0].role).toBe('user');
    const agent = chat[1];
    expect(agent.blocks).toHaveLength(3);
    const tool = agent.blocks[1];
    if (tool.kind !== 'tool') throw new Error('expected tool block');
    expect(tool.result?.ok).toBe(true);
  });

  it('skips system messages and sums token usage', () => {
    const messages = [
      msg('system', [{ type: 'text', text: 'prompt' }]),
      msg('user', [{ type: 'text', text: 'hi' }], 10),
      msg('assistant', [{ type: 'text', text: 'hello' }], 32),
    ];
    expect(dbMessagesToChat(messages)).toHaveLength(2);
    expect(totalTokens(messages)).toBe(42);
  });
});
