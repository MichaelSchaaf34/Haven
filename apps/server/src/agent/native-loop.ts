import type { AgentEvent, AgentSession, ToolCall } from '@haven/shared';
import { config, hasModelKey } from '../config';
import { toolDefinitionsForModel } from './tools/definitions';
import { ToolRegistry } from './tools/registry';
import { streamChat, type ChatMessage } from './openrouter';

const MAX_TURNS = 24; // circuit breaker so a confused model can't loop forever

/**
 * The heart of Haven (M3): our own agent loop.
 *
 *   send messages+tools → stream text → execute returned tool calls →
 *   append results → repeat until the model stops calling tools or the
 *   user aborts.
 *
 * Implements the AgentSession contract, same as every future harness
 * adapter — the UI only ever sees AgentEvents.
 */
export class NativeAgentLoop implements AgentSession {
  private controller = new AbortController();
  private messages: ChatMessage[] = [];

  constructor(
    private projectRoot: string,
    private model: string = config.defaultModel,
    private tools: ToolRegistry = new ToolRegistry(projectRoot),
  ) {
    this.messages.push({ role: 'system', content: systemPrompt(projectRoot) });
  }

  abort(): void {
    this.controller.abort();
  }

  async *run(prompt: string): AsyncGenerator<AgentEvent> {
    if (!hasModelKey()) {
      yield {
        type: 'error',
        message:
          'OPENROUTER_API_KEY is not set. Add it to apps/server/.env to talk to models.',
      };
      return;
    }
    this.messages.push({ role: 'user', content: prompt });

    try {
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        const stream = await streamChat({
          model: this.model,
          messages: this.messages,
          tools: toolDefinitionsForModel(),
          signal: this.controller.signal,
        });

        let assistantText = '';
        for await (const token of stream.tokens) {
          assistantText += token;
          yield { type: 'token', text: token };
        }
        const { toolCalls, usage } = await stream.finish();

        // Record the assistant turn exactly as the API shape expects,
        // so the next request has full context.
        this.messages.push({
          role: 'assistant',
          content: assistantText || null,
          tool_calls: toolCalls.length ? toolCalls : undefined,
        });

        if (toolCalls.length === 0) {
          yield { type: 'done', usage };
          return;
        }

        for (const raw of toolCalls) {
          if (this.controller.signal.aborted) throw new AbortError();
          let args: Record<string, unknown> = {};
          try {
            args = raw.function.arguments ? JSON.parse(raw.function.arguments) : {};
          } catch {
            // fall through with {} — the registry will reject it cleanly
          }
          const call: ToolCall = { id: raw.id, name: raw.function.name, args };
          yield { type: 'tool_start', call };
          const result = await this.tools.execute(call);
          yield { type: 'tool_end', result };
          this.messages.push({
            role: 'tool',
            tool_call_id: raw.id,
            content: result.ok ? result.output : `ERROR: ${result.output}`,
          });
        }
      }
      yield { type: 'error', message: `stopped after ${MAX_TURNS} tool turns (loop guard)` };
    } catch (err) {
      if (this.controller.signal.aborted || err instanceof AbortError) {
        yield { type: 'error', message: 'aborted by user' };
      } else {
        yield { type: 'error', message: err instanceof Error ? err.message : String(err) };
      }
    }
  }
}

class AbortError extends Error {
  constructor() {
    super('aborted');
  }
}

function systemPrompt(root: string): string {
  const shell = process.platform === 'win32' ? 'PowerShell' : 'sh';
  return [
    'You are the Haven native coding agent working inside a user project.',
    `Project root: ${root}. All file paths are relative to it.`,
    `run_command executes in ${shell} with the project root as cwd.`,
    'Use the tools to read before you write. Keep edits minimal and precise.',
    'When the task is complete, reply with a short summary and stop calling tools.',
  ].join('\n');
}
