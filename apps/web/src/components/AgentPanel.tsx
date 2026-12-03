import { useEffect, useRef, useState } from 'react';
import type { ChatBlock, ChatMsg } from '../hooks/useAgentSocket';
import { useDictation } from '../hooks/useDictation';
import { appendDictation } from '../lib/dictation';
import { HOLD_TO_TALK, HOLD_TO_TALK_LABEL, VoiceInput } from './VoiceInput';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePinchZoom } from '../hooks/usePinchZoom';
import { PANEL_ZOOM } from '../lib/zoom';

interface Props {
  messages: ChatMsg[];
  running: boolean;
  modelName: string;
  activeFile: string | null;
  projectId: string | null;
  onSend: (prompt: string) => void;
  onAbort: () => void;
}

/** Right-hand agent chat: streaming text, inline tool calls, composer. */
export function AgentPanel(props: Props) {
  const [draft, setDraft] = useState('');
  const chatRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // M4 voice: spoken text lands in the draft for a look-over, never auto-sends
  // (speech-to-text can still mishear a name; one glance is cheaper than a
  // wrong agent run)
  const dictation = useDictation({
    projectId: props.projectId,
    activeFile: props.activeFile,
    onText: (text) => {
      setDraft((d) => appendDictation(d, text));
      // focus for a quick edit on desktop; on touch it would pop the keyboard
      // over the text you want to read
      if (window.matchMedia('(pointer: fine)').matches) {
        requestAnimationFrame(() => {
          const el = inputRef.current;
          if (!el) return;
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        });
      }
    },
  });

  // Desktop hold-to-talk: hold Ctrl+Shift+Space, release to transcribe. Esc discards.
  const viaHotkey = useRef(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && dictation.state === 'recording') {
        viaHotkey.current = false;
        dictation.cancel();
        return;
      }
      if (e.repeat || e.code !== HOLD_TO_TALK.code || !e.ctrlKey || !e.shiftKey) return;
      e.preventDefault();
      if (dictation.state === 'idle') {
        viaHotkey.current = true;
        void dictation.start();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (!viaHotkey.current) return;
      if (e.code === HOLD_TO_TALK.code || e.key === 'Control' || e.key === 'Shift') {
        viaHotkey.current = false;
        void dictation.stop();
      }
    };
    // alt-tabbing away while holding means we never see the keyup
    const blur = () => {
      if (viaHotkey.current) {
        viaHotkey.current = false;
        void dictation.stop();
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [dictation]);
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
        <div className={`box ${dictation.state === 'recording' ? 'listening' : ''}`}>
          <textarea
            ref={inputRef}
            placeholder={
              dictation.state === 'recording'
                ? 'Listening… tap ■ when you’re done'
                : dictation.state === 'transcribing'
                  ? 'Transcribing…'
                  : `Ask the agent… (Enter to send · hold ${HOLD_TO_TALK_LABEL} to talk)`
            }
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
            <VoiceInput
              state={dictation.state}
              elapsed={dictation.elapsed}
              getLevel={dictation.getLevel}
              onToggle={dictation.toggle}
              onCancel={dictation.cancel}
            />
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
        {dictation.error && (
          <div className="voice-error" role="alert">
            <span>{dictation.error}</span>
            <button onClick={dictation.clearError} aria-label="Dismiss">✕</button>
          </div>
        )}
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
