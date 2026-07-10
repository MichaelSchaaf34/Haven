import { describe, expect, it } from 'vitest';
import { AgentEventSchema, WsClientMessageSchema } from './agent';

describe('AgentEventSchema', () => {
  it('accepts every event variant', () => {
    const events = [
      { type: 'token', text: 'hi' },
      {
        type: 'tool_start',
        call: { id: 't1', name: 'read_file', args: { path: 'a.ts' } },
      },
      {
        type: 'tool_end',
        result: { id: 't1', name: 'read_file', ok: true, output: 'x' },
      },
      { type: 'done', usage: { promptTokens: 10, completionTokens: 3 } },
      { type: 'error', message: 'boom' },
    ];
    for (const e of events) {
      expect(AgentEventSchema.safeParse(e).success).toBe(true);
    }
  });

  it('rejects unknown event types', () => {
    expect(AgentEventSchema.safeParse({ type: 'nope' }).success).toBe(false);
  });
});

describe('WsClientMessageSchema', () => {
  it('requires a non-empty prompt on run', () => {
    expect(WsClientMessageSchema.safeParse({ type: 'run', prompt: '' }).success).toBe(false);
    expect(WsClientMessageSchema.safeParse({ type: 'run', prompt: 'go' }).success).toBe(true);
  });
});
