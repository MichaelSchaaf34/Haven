import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentEvent, ToolCall, ToolResult } from '@haven/shared';

export type ChatBlock =
  | { kind: 'text'; text: string }
  | { kind: 'tool'; call: ToolCall; result?: ToolResult };

export interface ChatMsg {
  role: 'user' | 'agent' | 'error';
  blocks: ChatBlock[];
}

/**
 * One WebSocket channel per agent session (BLUEPRINT rule). Translates the
 * AgentEvent stream into renderable chat messages and tracks running state.
 * `seed` is the persisted conversation restored from the DB on reload.
 */
export function useAgentSocket(sessionId: string | null, seed?: { messages: ChatMsg[]; tokens: number }) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [running, setRunning] = useState(false);
  const [connected, setConnected] = useState(false);
  const [tokens, setTokens] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    setMessages(seed?.messages ?? []);
    setTokens(seed?.tokens ?? 0);
    setRunning(false);
    if (!sessionId) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws/sessions/${sessionId}`);
    wsRef.current = ws;
    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onmessage = (raw) => {
      let msg: { type: string; event?: AgentEvent; message?: string };
      try {
        msg = JSON.parse(raw.data as string);
      } catch {
        return;
      }
      if (msg.type === 'error' && msg.message) {
        setMessages((prev) => [...prev, { role: 'error', blocks: [{ kind: 'text', text: msg.message! }] }]);
        setRunning(false);
        return;
      }
      if (msg.type !== 'event' || !msg.event) return;
      applyEvent(msg.event);
    };
    return () => {
      ws.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const applyEvent = useCallback((event: AgentEvent) => {
    setMessages((prev) => {
      const next = [...prev];
      // Ensure the last message is an agent turn we can append into.
      let last = next[next.length - 1];
      if (!last || last.role !== 'agent') {
        last = { role: 'agent', blocks: [] };
        next.push(last);
      } else {
        last = { ...last, blocks: [...last.blocks] };
        next[next.length - 1] = last;
      }
      switch (event.type) {
        case 'token': {
          const tail = last.blocks[last.blocks.length - 1];
          if (tail && tail.kind === 'text') {
            last.blocks[last.blocks.length - 1] = { kind: 'text', text: tail.text + event.text };
          } else {
            last.blocks.push({ kind: 'text', text: event.text });
          }
          break;
        }
        case 'tool_start':
          last.blocks.push({ kind: 'tool', call: event.call });
          break;
        case 'tool_end': {
          const idx = last.blocks.findIndex(
            (b) => b.kind === 'tool' && b.call.id === event.result.id && !b.result,
          );
          if (idx >= 0) {
            const b = last.blocks[idx] as Extract<ChatBlock, { kind: 'tool' }>;
            last.blocks[idx] = { ...b, result: event.result };
          }
          break;
        }
        case 'error':
          next.push({ role: 'error', blocks: [{ kind: 'text', text: event.message }] });
          break;
        case 'done':
          break;
      }
      return next;
    });
    if (event.type === 'done') {
      if (event.usage) setTokens((t) => t + event.usage!.promptTokens + event.usage!.completionTokens);
      setRunning(false);
    }
    if (event.type === 'error') setRunning(false);
  }, []);

  const send = useCallback((prompt: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    setMessages((prev) => [...prev, { role: 'user', blocks: [{ kind: 'text', text: prompt }] }]);
    setRunning(true);
    ws.send(JSON.stringify({ type: 'run', prompt }));
    return true;
  }, []);

  const abort = useCallback(() => {
    wsRef.current?.send(JSON.stringify({ type: 'abort' }));
  }, []);

  return { messages, running, connected, tokens, send, abort };
}
