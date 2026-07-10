import type { Message } from '@haven/shared';
import type { ChatBlock, ChatMsg } from '../hooks/useAgentSocket';

/**
 * Convert persisted DB messages (JSON blocks) back into renderable chat
 * messages — this is what makes a reload restore the conversation (M3).
 * tool_use and its matching tool_result collapse into one tool block,
 * exactly like the live stream renders them.
 */
export function dbMessagesToChat(messages: Message[]): ChatMsg[] {
  const out: ChatMsg[] = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    const blocks: ChatBlock[] = [];
    for (const b of m.content) {
      switch (b.type) {
        case 'text':
          blocks.push({ kind: 'text', text: b.text });
          break;
        case 'tool_use':
          blocks.push({ kind: 'tool', call: { id: b.id, name: b.name, args: b.args } });
          break;
        case 'tool_result': {
          const open = blocks.find(
            (x) => x.kind === 'tool' && x.call.id === b.id && !x.result,
          );
          if (open && open.kind === 'tool') {
            open.result = { id: b.id, name: b.name, ok: b.ok, output: b.output };
          }
          break;
        }
      }
    }
    if (blocks.length) {
      out.push({ role: m.role === 'user' ? 'user' : 'agent', blocks });
    }
  }
  return out;
}

/** Sum of recorded token usage, to re-seed the status bar counter. */
export function totalTokens(messages: Message[]): number {
  return messages.reduce((sum, m) => sum + (m.tokenUsage ?? 0), 0);
}
