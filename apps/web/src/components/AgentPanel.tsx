import { useEffect, useRef, useState } from 'react';
import type { ChatBlock, ChatMsg } from '../hooks/useAgentSocket';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePinchZoom } from '../hooks/usePinchZoom';
import { PANEL_ZOOM } from '../lib/zoom';

interface Props {
  messages: ChatMsg[];
  running: boolean;
  modelName: string;
  activeFile: string | null;
  onSend: (prompt: string) => void;
  onAbort: () => void;
}

/** Right-hand agent chat: streaming text, inline tool calls, composer. */
export function AgentPanel(props: Props) {
  const [draft, setDraft] = useState('');
  const chatRef = useRef<HTMLDivElement>(null);
  // pinch the conversation to make it bigger/smaller (composer stays put)
  const [zoom, setZoom] = usePersistentState('haven.zoom.agent', 1);
  usePinchZoom(chatRef, { value: zoom, onChange: setZoom, range: PANEL_ZOOM });

  // keep the newest tokens in view while streaming
  useEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [props.messages, props.running]);

  const submit = () => {
    const prompt = draft.trim();
    if (!prompt || props.running) return;
    props.onSend(prompt);
    setDraft('');
  };

  return (
    <div className="agent-col">
      <div className="agent-header">
        <span className="title">Agent</span>
        {/* Harness toggle — only the native loop exists until M7 */}
        <div className="harness-toggle">
          <button className="on">Native</button>
          <button disabled title="M7">Claude Code</button>
          <button disabled title="M7">Codex</button>
          <button disabled title="M7">Pi</button>
        </div>
      </div>

      <div className="chat" ref={chatRef}>
        <div className="chat-zoom" style={{ zoom }}>
        {props.messages.length === 0 && (
          <div className="msg agent">
            <div className="who">◆ Haven</div>
            <div className="body">
              Ask me to read, edit, or run something in this project. Tool calls render right
              here as they happen.
            </div>
          </div>
        )}
        {props.messages.map((m, i) => (
          <div key={i} className={`msg ${m.role === 'user' ? 'user' : m.role === 'error' ? 'error agent' : 'agent'}`}>
            <div className="who">{m.role === 'user' ? 'You' : `◆ ${props.modelName}`}</div>
            {m.blocks.map((b, j) => (
              <Block
                key={j}
                block={b}
                streaming={
                  props.running &&
                  i === props.messages.length - 1 &&
                  j === m.blocks.length - 1 &&
                  b.kind === 'text'
                }
              />
            ))}
          </div>
        ))}
        </div>
      </div>

      <div className="composer">
        <div className="box">
          <textarea
            placeholder="Ask the agent… (Enter to send, Shift+Enter for newline)"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <div className="row">
            {props.activeFile && <span className="ctx-chip">@ {props.activeFile}</span>}
            {props.running ? (
              <button className="send abort" onClick={props.onAbort}>
                Abort ✕
              </button>
            ) : (
              <button className="send" onClick={submit}>
                Send ⏎
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Block({ block, streaming }: { block: ChatBlock; streaming: boolean }) {
  if (block.kind === 'text') {
    return (
      <div className="body">
        {block.text}
        {streaming && <span className="streaming-cursor" />}
      </div>
    );
  }
  return <ToolCallBlock block={block} />;
}

function ToolCallBlock({ block }: { block: Extract<ChatBlock, { kind: 'tool' }> }) {
  const [open, setOpen] = useState(false);
  const target =
    typeof block.call.args.path === 'string'
      ? block.call.args.path
      : typeof block.call.args.command === 'string'
        ? block.call.args.command
        : typeof block.call.args.pattern === 'string'
          ? block.call.args.pattern
          : '';
  const status = !block.result ? 'running…' : block.result.ok ? '✓ done' : '✗ failed';
  const statusClass = !block.result ? 'running' : block.result.ok ? '' : 'err';
  return (
    <div className="tool-call">
      <div className="tc-head" onClick={() => setOpen((o) => !o)}>
        <span className="tc-icon">{open ? '▾' : '▸'}</span>
        {block.call.name}
        <span className="tc-target">{target}</span>
        <span className={`tc-status ${statusClass}`}>{status}</span>
      </div>
      {open && (
        <div className="tc-body">
          {JSON.stringify(block.call.args, null, 2)}
          {block.result ? `\n---\n${block.result.output}` : ''}
        </div>
      )}
    </div>
  );
}
