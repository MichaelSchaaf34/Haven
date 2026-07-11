import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { AgentEvent, MessageBlock } from '@haven/shared';
import type { Db } from '../db/client';
import { schema } from '../db/client';
import { NativeAgentLoop } from './native-loop';
import { ModelResolutionError, resolveEndpoint, slugFallback } from './providers';

/**
 * Tracks live agent runs and enforces the v1 collision rule:
 * ONE active agent session per project (parallel agents editing the same
 * repo collide; git worktrees are a later milestone).
 */
export class SessionManager {
  /** projectId → sessionId currently running */
  private activeByProject = new Map<string, string>();
  /** sessionId → live loop (for abort) */
  private loops = new Map<string, NativeAgentLoop>();

  constructor(private db: Db) {}

  isProjectBusy(projectId: string, exceptSession?: string): boolean {
    const active = this.activeByProject.get(projectId);
    return active !== undefined && active !== exceptSession;
  }

  /**
   * Run one prompt through a session's engine, yielding AgentEvents.
   * Persists the user prompt and the assistant transcript so a reload
   * restores the conversation (M3 checklist).
   */
  async *run(sessionId: string, prompt: string): AsyncGenerator<AgentEvent> {
    const session = this.db
      .select()
      .from(schema.sessions)
      .where(eq(schema.sessions.id, sessionId))
      .get();
    if (!session) {
      yield { type: 'error', message: `unknown session: ${sessionId}` };
      return;
    }
    if (this.isProjectBusy(session.projectId, sessionId)) {
      yield {
        type: 'error',
        message: 'another agent session is already running in this project (v1 rule: one at a time)',
      };
      return;
    }
    const project = this.db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, session.projectId))
      .get();
    if (!project) {
      yield { type: 'error', message: 'project not found for session' };
      return;
    }

    this.saveMessage(sessionId, 'user', [{ type: 'text', text: prompt }]);
    this.setStatus(sessionId, 'running');
    this.activeByProject.set(session.projectId, sessionId);

    // Model resolution (M5): session.modelId is a ModelProfile id; sessions
    // created before M5 stored a raw OpenRouter slug — fall back to that.
    let endpoint;
    try {
      const profile = this.db
        .select()
        .from(schema.modelProfiles)
        .where(eq(schema.modelProfiles.id, session.modelId))
        .get();
      endpoint = resolveEndpoint(profile ?? slugFallback(session.modelId));
    } catch (err) {
      this.activeByProject.delete(session.projectId);
      this.setStatus(sessionId, 'error');
      yield {
        type: 'error',
        message: err instanceof ModelResolutionError ? err.message : String(err),
      };
      return;
    }

    // Engine dispatch: only the native loop exists until M7 — harness
    // adapters will slot in here behind the same AgentSession interface.
    const loop = new NativeAgentLoop(project.path, endpoint);
    this.loops.set(sessionId, loop);

    const blocks: MessageBlock[] = [];
    let text = '';
    let tokenUsage: number | null = null;
    const flushText = () => {
      if (text) {
        blocks.push({ type: 'text', text });
        text = '';
      }
    };

    try {
      for await (const event of loop.run(prompt)) {
        switch (event.type) {
          case 'token':
            text += event.text;
            break;
          case 'tool_start':
            flushText();
            blocks.push({ type: 'tool_use', ...event.call });
            break;
          case 'tool_end':
            blocks.push({ type: 'tool_result', ...event.result });
            break;
          case 'done':
            tokenUsage = event.usage
              ? event.usage.promptTokens + event.usage.completionTokens
              : null;
            break;
          case 'error':
            break;
        }
        yield event;
      }
      this.setStatus(sessionId, 'done');
    } catch (err) {
      this.setStatus(sessionId, 'error');
      yield { type: 'error', message: err instanceof Error ? err.message : String(err) };
    } finally {
      flushText();
      if (blocks.length) this.saveMessage(sessionId, 'assistant', blocks, tokenUsage);
      this.activeByProject.delete(session.projectId);
      this.loops.delete(sessionId);
    }
  }

  abort(sessionId: string): boolean {
    const loop = this.loops.get(sessionId);
    if (!loop) return false;
    loop.abort();
    return true;
  }

  private setStatus(sessionId: string, status: 'idle' | 'running' | 'done' | 'error') {
    this.db
      .update(schema.sessions)
      .set({ status })
      .where(eq(schema.sessions.id, sessionId))
      .run();
  }

  private saveMessage(
    sessionId: string,
    role: 'user' | 'assistant',
    blocks: MessageBlock[],
    tokenUsage: number | null = null,
  ) {
    this.db
      .insert(schema.messages)
      .values({
        id: randomUUID(),
        sessionId,
        role,
        content: JSON.stringify(blocks),
        tokenUsage,
        createdAt: new Date().toISOString(),
      })
      .run();
  }
}
