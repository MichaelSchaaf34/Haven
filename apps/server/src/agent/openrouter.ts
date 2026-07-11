import type { ResolvedEndpoint } from './providers';

/**
 * Minimal streaming client for any OpenAI-compatible /chat/completions
 * endpoint — OpenRouter, Ollama, direct providers, custom proxies (M5).
 *
 * Why hand-rolled instead of a provider SDK: the native loop is the
 * learning-goldmine path (BLUEPRINT.md) — seeing the raw SSE protocol and
 * tool-call delta assembly is the point. Harness adapters (M7) can use
 * richer SDKs.
 */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: RawToolCall[];
  tool_call_id?: string;
}

export interface RawToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface StreamHandle {
  /** Text tokens as they arrive. */
  tokens: AsyncGenerator<string>;
  /** Resolves once the stream ends, with any tool calls the model requested. */
  finish: () => Promise<{ toolCalls: RawToolCall[]; usage?: { promptTokens: number; completionTokens: number } }>;
}

export async function streamChat(opts: {
  endpoint: ResolvedEndpoint;
  messages: ChatMessage[];
  tools?: object[];
  signal?: AbortSignal;
}): Promise<StreamHandle> {
  const { endpoint } = opts;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (endpoint.apiKey) headers.Authorization = `Bearer ${endpoint.apiKey}`;
  if (endpoint.isOpenRouter) {
    // OpenRouter attribution headers (optional but polite)
    headers['HTTP-Referer'] = 'http://localhost:5173';
    headers['X-Title'] = 'Haven';
  }
  const res = await fetch(`${endpoint.baseUrl}/chat/completions`, {
    method: 'POST',
    signal: opts.signal,
    headers,
    body: JSON.stringify({
      model: endpoint.modelName,
      messages: opts.messages,
      tools: opts.tools,
      stream: true,
      stream_options: { include_usage: true },
    }),
  });
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '');
    throw new Error(`model request failed (${res.status}): ${detail.slice(0, 300)}`);
  }

  // Tool-call fragments arrive interleaved with text deltas; we accumulate
  // them by index and hand back complete calls only after the stream closes.
  const pendingCalls = new Map<number, RawToolCall>();
  let usage: { promptTokens: number; completionTokens: number } | undefined;
  let streamDone: () => void;
  const donePromise = new Promise<void>((r) => (streamDone = r));

  async function* tokens(): AsyncGenerator<string> {
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        // SSE frames are separated by newlines; each data line is one JSON chunk.
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const data = line.replace(/^data: ?/, '').trim();
          if (!data || data === '[DONE]' || !line.startsWith('data:')) continue;
          let chunk: any;
          try {
            chunk = JSON.parse(data);
          } catch {
            continue; // partial frame — wait for more bytes
          }
          if (chunk.usage) {
            usage = {
              promptTokens: chunk.usage.prompt_tokens ?? 0,
              completionTokens: chunk.usage.completion_tokens ?? 0,
            };
          }
          const delta = chunk.choices?.[0]?.delta;
          if (!delta) continue;
          if (typeof delta.content === 'string' && delta.content.length > 0) {
            yield delta.content;
          }
          for (const tc of delta.tool_calls ?? []) {
            const idx: number = tc.index ?? 0;
            const existing = pendingCalls.get(idx) ?? {
              id: tc.id ?? `call_${idx}`,
              type: 'function' as const,
              function: { name: '', arguments: '' },
            };
            if (tc.id) existing.id = tc.id;
            if (tc.function?.name) existing.function.name += tc.function.name;
            if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
            pendingCalls.set(idx, existing);
          }
        }
      }
    } finally {
      streamDone!();
    }
  }

  return {
    tokens: tokens(),
    finish: async () => {
      await donePromise;
      return { toolCalls: [...pendingCalls.values()], usage };
    },
  };
}
