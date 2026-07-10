import type { GitStatus } from '@haven/shared';
import { formatCost, formatTokens } from '../lib/format';

interface Props {
  git: GitStatus | null;
  agentRunning: boolean;
  wsConnected: boolean;
  tokens: number;
  fontSize: number;
  onZoom: (delta: number) => void;
  cursor: { line: number; col: number };
}

/** 28px status bar: branch · dirty counts · agent state · zoom/ws/tokens/pos. */
export function StatusBar(props: Props) {
  return (
    <div className="statusbar">
      <span className="item branch">⎇ {props.git?.branch ?? '—'}</span>
      {props.git && props.git.modified.length > 0 && (
        <span className="item" style={{ color: 'var(--warn)' }}>● {props.git.modified.length} modified</span>
      )}
      {props.git && props.git.untracked.length + props.git.added.length > 0 && (
        <span className="item" style={{ color: 'var(--moss)' }}>
          + {props.git.untracked.length + props.git.added.length} added
        </span>
      )}
      <span className={`item agent-state ${props.agentRunning ? '' : 'idle'}`}>
        <span className="pip" />
        agent: {props.agentRunning ? 'streaming' : 'idle'}
      </span>
      <div className="right">
        <span className="item zoom-ctl">
          <button onClick={() => props.onZoom(-1)} title="Smaller">A−</button>
          <span>{props.fontSize}px</span>
          <button onClick={() => props.onZoom(1)} title="Bigger">A+</button>
        </span>
        <span className="item">ws: {props.wsConnected ? 'connected' : 'offline'}</span>
        <span className="item">
          tokens: {formatTokens(props.tokens)} / {formatCost(props.tokens)}
        </span>
        <span className="item">Ln {props.cursor.line}, Col {props.cursor.col}</span>
      </div>
    </div>
  );
}
