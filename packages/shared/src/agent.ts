import { z } from 'zod';

/**
 * The contract everything hangs on (see CLAUDE.md).
 *
 * Both the native loop and every harness adapter (Claude Code, Codex, Pi)
 * implement this. The UI renders AgentEvents; it must never know or care
 * which engine produced them.
 */
export interface AgentSession {
  run(prompt: string): AsyncGenerator<AgentEvent>;
  abort(): void;
}

/** Engines a session can run on. Only `native` exists until M7. */
export const EngineSchema = z.enum(['native', 'claude-code', 'codex', 'pi']);
export type Engine = z.infer<typeof EngineSchema>;

/** A tool invocation as surfaced to the UI (never includes secrets). */
export const ToolCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** JSON arguments, pretty-printed for display. */
  args: z.record(z.unknown()),
});
export type ToolCall = z.infer<typeof ToolCallSchema>;

export const ToolResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  ok: z.boolean(),
  /** Trimmed output — the loop truncates huge results before emitting. */
  output: z.string(),
});
export type ToolResult = z.infer<typeof ToolResultSchema>;

/**
 * Events streamed from an AgentSession, over one WebSocket channel per
 * session. Discriminated on `type` so the UI can switch exhaustively.
 */
export const AgentEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('token'), text: z.string() }),
  z.object({ type: z.literal('tool_start'), call: ToolCallSchema }),
  z.object({ type: z.literal('tool_end'), result: ToolResultSchema }),
  z.object({
    type: z.literal('done'),
    usage: z
      .object({ promptTokens: z.number(), completionTokens: z.number() })
      .optional(),
  }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);
export type AgentEvent = z.infer<typeof AgentEventSchema>;

/** Messages the browser sends up the session WebSocket. */
export const WsClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('run'), prompt: z.string().min(1) }),
  z.object({ type: z.literal('abort') }),
  // M0 smoke test: server echoes payload back as { type: 'echo', payload }
  z.object({ type: z.literal('echo'), payload: z.string() }),
]);
export type WsClientMessage = z.infer<typeof WsClientMessageSchema>;

/** Messages the server sends down the session WebSocket. */
export type WsServerMessage =
  | { type: 'event'; event: AgentEvent }
  | { type: 'echo'; payload: string }
  | { type: 'error'; message: string };
