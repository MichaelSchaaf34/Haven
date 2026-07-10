import { useEffect, useRef, useState } from 'react';

/**
 * BridgeMind-style multi-session terminal grid, ported from the approved
 * terminals-prototype.html:
 *  - fractional-track grid: dragging the seam between terminals trades fr
 *    weight between adjacent tracks (min 0.25fr) so space is conserved
 *  - header drag reorders panes (ghost follows cursor, drop edge lights ember)
 *  - layout presets 1/2/3 columns, maximize, close, spawn
 *
 * Sessions stream canned demo lines until M7/M8 wire real engines in here.
 */

type LineClass = 'hdr' | 'dim' | 'prompt' | 'tool' | 'ok' | 'txt';

interface TermSession {
  id: number;
  name: string;
  tag: string;
  tagClass: 'claude' | 'native';
  status: 'running' | 'idle';
  lines: [LineClass, string][];
}

const DEMO_SESSIONS: Omit<TermSession, 'id'>[] = [
  {
    name: 'refactor/auth', tag: 'claude code', tagClass: 'claude', status: 'running',
    lines: [
      ['hdr', '✻ Claude Code — session 4f2a'],
      ['dim', 'cwd: ~/dev/haven-app · model: fable-5'],
      ['prompt', '> refactor the auth middleware to use the new session store'],
      ['tool', '⚒ Read  apps/server/src/middleware/auth.ts'],
      ['tool', '⚒ Grep  "SessionStore" — 6 matches'],
      ['txt', 'The middleware still reads cookies directly. Moving lookups'],
      ['txt', 'behind SessionStore.get() so both WS and HTTP share one path.'],
      ['tool', '⚒ Edit  auth.ts (+31 −18)'],
      ['ok', '✓ typecheck passed'],
      ['txt', 'Done. Both transports now resolve sessions identically.'],
    ],
  },
  {
    name: 'tests/agent-loop', tag: 'claude code', tagClass: 'claude', status: 'running',
    lines: [
      ['hdr', '✻ Claude Code — session 9c1e'],
      ['dim', 'cwd: ~/dev/haven-app · model: fable-5'],
      ['prompt', '> write vitest coverage for the NativeAgentLoop generator'],
      ['tool', '⚒ Read  apps/server/src/agent/agent-loop.ts'],
      ['txt', 'Testing three paths: pure-text completion, single tool call,'],
      ['txt', 'and multi-turn tool chains. Mocking ModelRouter with a stub'],
      ['txt', 'stream so tests stay deterministic.'],
      ['tool', '⚒ Write  agent-loop.test.ts (+142)'],
      ['tool', '⚒ Bash  pnpm vitest run agent-loop'],
      ['ok', '✓ 11 passed, 0 failed  (1.4s)'],
    ],
  },
  {
    name: 'native/git-service', tag: 'native loop', tagClass: 'native', status: 'running',
    lines: [
      ['hdr', '◆ Haven Native — deepseek-v4'],
      ['dim', 'cwd: ~/dev/haven-app'],
      ['prompt', '> implement stageAll + commit + push in git-service.ts'],
      ['tool', '⚒ Read  apps/server/src/git/git-service.ts'],
      ['txt', 'Using simple-git for local ops, Octokit only for remote'],
      ['txt', 'metadata. Wrapping the three steps in one pushAll() so the'],
      ['txt', 'UI button maps to a single call.'],
      ['tool', '⚒ Edit  git-service.ts (+58 −4)'],
      ['tool', '⚒ Bash  git status --porcelain'],
      ['ok', '✓ working tree matches expected state'],
    ],
  },
  {
    name: 'scratch', tag: 'native loop', tagClass: 'native', status: 'idle',
    lines: [
      ['hdr', '◆ Haven Native — qwen3-coder'],
      ['dim', 'cwd: ~/dev/haven-app'],
      ['prompt', '> explain the drizzle migration workflow real quick'],
      ['txt', 'drizzle-kit generate diffs your schema against the last'],
      ['txt', 'snapshot and emits SQL; drizzle-kit migrate applies pending'],
      ['txt', 'files. Keep migrations in version control — they are the'],
      ['txt', 'source of truth, not the database.'],
      ['dim', '· session idle ·'],
    ],
  },
];

const EXTRA_NAMES = ['worker/ws-bridge', 'docs/readme', 'exp/model-bench', 'fix/tree-view'];
const MIN_FR = 0.25;

let nextId = 100;

export function TerminalsView() {
  const [sessions, setSessions] = useState<TermSession[]>(
    () => DEMO_SESSIONS.map((s, i) => ({ ...s, id: i })),
  );
  const [colCount, setColCount] = useState(2);
  const [colFr, setColFr] = useState<number[]>([1, 1]);
  const [rowFr, setRowFr] = useState<number[]>([1, 1]);
  const [maxedId, setMaxedId] = useState<number | null>(null);
  const [extraIdx, setExtraIdx] = useState(0);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const rows = Math.max(1, Math.ceil(sessions.length / colCount));
  // keep track weights in sync with counts, preserving existing weights
  const cols = colFr.length === colCount ? colFr : Array(colCount).fill(1);
  const rws = Array.from({ length: rows }, (_, i) => rowFr[i] ?? 1);

  const setPreset = (n: number) => {
    setColCount(n);
    setColFr(Array(n).fill(1));
    setRowFr((r) => r.map(() => 1));
  };

  const evenOut = () => {
    setColFr(Array(colCount).fill(1));
    setRowFr((r) => r.map(() => 1));
  };

  const spawn = () => {
    const claude = extraIdx % 2 === 0;
    setSessions((s) => [
      ...s,
      {
        id: nextId++,
        name: EXTRA_NAMES[extraIdx % EXTRA_NAMES.length],
        tag: claude ? 'claude code' : 'native loop',
        tagClass: claude ? 'claude' : 'native',
        status: 'running',
        lines: [
          ['hdr', claude ? '✻ Claude Code — new session' : '◆ Haven Native — new session'],
          ['dim', 'cwd: ~/dev/haven-app'],
          ['dim', '· waiting for first prompt ·'],
        ],
      },
    ]);
    setExtraIdx((i) => i + 1);
  };

  const close = (id: number) => setSessions((s) => s.filter((t) => t.id !== id));

  const move = (fromId: number, toId: number, zone: string) => {
    setSessions((s) => {
      const next = s.filter((t) => t.id !== fromId);
      const moved = s.find((t) => t.id === fromId)!;
      const at = next.findIndex((t) => t.id === toId);
      const insertAt = zone === 'before' || zone === 'above' ? at : at + 1;
      next.splice(insertAt, 0, moved);
      return next;
    });
  };

  const startResize = (
    e: React.PointerEvent,
    index: number,
    mode: 'cols' | 'rows' | 'both',
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const ws = workspaceRef.current;
    if (!ws) return;
    const c = index % colCount;
    const r = Math.floor(index / colCount);
    const doCols = mode !== 'rows' && c < colCount - 1;
    const doRows = mode !== 'cols' && r < rws.length - 1;
    if (!doCols && !doRows) return;
    const sx = e.clientX;
    const sy = e.clientY;
    const wsW = ws.clientWidth;
    const wsH = ws.clientHeight;
    const colTotal = cols.reduce((a, b) => a + b, 0);
    const rowTotal = rws.reduce((a, b) => a + b, 0);
    const cA = cols[c];
    const cB = cols[c + 1] ?? 0;
    const rA = rws[r];
    const rB = rws[r + 1] ?? 0;
    document.body.classList.add(doCols && !doRows ? 'rz-cols' : 'rz-rows');
    const onMove = (ev: PointerEvent) => {
      if (doCols) {
        const d = ((ev.clientX - sx) / wsW) * colTotal;
        const a = Math.min(cA + cB - MIN_FR, Math.max(MIN_FR, cA + d));
        setColFr(cols.map((f, i) => (i === c ? a : i === c + 1 ? cA + cB - a : f)));
      }
      if (doRows) {
        const d = ((ev.clientY - sy) / wsH) * rowTotal;
        const a = Math.min(rA + rB - MIN_FR, Math.max(MIN_FR, rA + d));
        setRowFr(rws.map((f, i) => (i === r ? a : i === r + 1 ? rA + rB - a : f)));
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('rz-cols', 'rz-rows');
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const running = sessions.filter((s) => s.status === 'running').length;

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '8px 16px 0' }}>
        <div className="layout-presets">
          <span className="lbl">Layout</span>
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`preset p-${n} ${colCount === n ? 'on' : ''}`}
              title={`${n} column${n > 1 ? 's' : ''}`}
              onClick={() => setPreset(n)}
            >
              {Array.from({ length: n }).map((_, i) => (
                <i key={i} />
              ))}
            </div>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <button className="new-term-btn" onClick={spawn}>＋ New Terminal</button>
      </div>

      <div
        className="workspace"
        ref={workspaceRef}
        style={{
          gridTemplateColumns: cols.map((f) => `${f.toFixed(4)}fr`).join(' '),
          gridTemplateRows: rws.map((f) => `${f.toFixed(4)}fr`).join(' '),
        }}
      >
        {sessions.map((s, idx) => (
          <TerminalPane
            key={s.id}
            session={s}
            maxed={maxedId === s.id}
            showRight={idx % colCount < colCount - 1}
            showBottom={Math.floor(idx / colCount) < rws.length - 1}
            onMax={() => setMaxedId((m) => (m === s.id ? null : s.id))}
            onClose={() => close(s.id)}
            onDrop={(toId, zone) => move(s.id, toId, zone)}
            onResizeStart={(e, mode) => startResize(e, idx, mode)}
            onEvenOut={evenOut}
          />
        ))}
      </div>

      <div className="statusbar">
        <span className="item hint">
          <b>Drag header</b> to move · <b>drag the seam</b> to resize · <b>double-click seam</b> to even out
        </span>
        <div className="right">
          <span className="item">{sessions.length} session{sessions.length === 1 ? '' : 's'}</span>
          <span className="item">{running} running · {sessions.length - running} idle</span>
        </div>
      </div>
    </>
  );
}

function TerminalPane({
  session,
  maxed,
  showRight,
  showBottom,
  onMax,
  onClose,
  onDrop,
  onResizeStart,
  onEvenOut,
}: {
  session: TermSession;
  maxed: boolean;
  showRight: boolean;
  showBottom: boolean;
  onMax: () => void;
  onClose: () => void;
  onDrop: (toId: number, zone: string) => void;
  onResizeStart: (e: React.PointerEvent, mode: 'cols' | 'rows' | 'both') => void;
  onEvenOut: () => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(0);
  const [input, setInput] = useState('');

  // stagger lines in one-by-one so terminals feel alive (prototype behavior)
  useEffect(() => {
    if (visible >= session.lines.length) return;
    const t = setTimeout(() => setVisible((v) => v + 1), 220 + Math.random() * 500);
    return () => clearTimeout(t);
  }, [visible, session.lines.length]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visible]);

  // ---- header drag with ghost + drop-edge highlight -----------------------
  const onHeadPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input') || maxed) return;
    e.preventDefault();
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.innerHTML = `<span style="color:var(--iron-400)">⣿⣿</span> ${session.name}`;
    document.body.appendChild(ghost);
    document.body.classList.add('dragging-term');
    const self = (e.currentTarget as HTMLElement).closest('.term');
    self?.classList.add('drag-source');
    let target: HTMLElement | null = null;
    let zone = '';

    const clearMarks = () =>
      document.querySelectorAll('.term').forEach((t) =>
        t.classList.remove('drop-before', 'drop-after', 'drop-above', 'drop-below'),
      );

    const onMove = (ev: PointerEvent) => {
      ghost.style.left = `${ev.clientX + 14}px`;
      ghost.style.top = `${ev.clientY + 10}px`;
      clearMarks();
      target = (document.elementsFromPoint(ev.clientX, ev.clientY).find(
        (el) => el.classList?.contains('term') && el !== self,
      ) ?? null) as HTMLElement | null;
      if (!target) return;
      const r = target.getBoundingClientRect();
      const relX = (ev.clientX - r.left) / r.width;
      const relY = (ev.clientY - r.top) / r.height;
      const d = [relX, 1 - relX, relY, 1 - relY];
      const min = Math.min(...d);
      zone = min === d[0] ? 'before' : min === d[1] ? 'after' : min === d[2] ? 'above' : 'below';
      target.classList.add(`drop-${zone}`);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      ghost.remove();
      self?.classList.remove('drag-source');
      document.body.classList.remove('dragging-term');
      clearMarks();
      if (target) {
        const toId = Number(target.dataset.termId);
        if (!Number.isNaN(toId)) onDrop(toId, zone);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className={`term ${maxed ? 'maxed' : ''}`} data-term-id={session.id}>
      <div className="term-head" onPointerDown={onHeadPointerDown}>
        <span className="grip">⣿⣿</span>
        <span className="t-name">{session.name}</span>
        <span className={`t-tag ${session.tagClass}`}>{session.tag}</span>
        <span className={`t-status ${session.status === 'idle' ? 'idle' : ''}`}>
          <span className="pip" />
          {session.status}
        </span>
        <div className="t-btns">
          <button title="Maximize" onClick={onMax}>⛶</button>
          <button title="Close" onClick={onClose}>✕</button>
        </div>
      </div>
      <div className="term-body" ref={bodyRef}>
        {session.lines.slice(0, visible).map(([cls, text], i) => (
          <span key={i} className={`ln ${cls}`}>{text}</span>
        ))}
        {visible >= session.lines.length && session.status === 'running' && (
          <span className="cursor-blk" />
        )}
      </div>
      <div className="term-input">
        <span className="caret">›</span>
        <input
          placeholder="Send to this session…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && setInput('')}
        />
      </div>
      {showRight && !maxed && (
        <div className="rz rz-r" onPointerDown={(e) => onResizeStart(e, 'cols')} onDoubleClick={onEvenOut} />
      )}
      {showBottom && !maxed && (
        <div className="rz rz-b" onPointerDown={(e) => onResizeStart(e, 'rows')} onDoubleClick={onEvenOut} />
      )}
      {showRight && showBottom && !maxed && (
        <div className="rz rz-c" onPointerDown={(e) => onResizeStart(e, 'both')} onDoubleClick={onEvenOut} />
      )}
    </div>
  );
}
