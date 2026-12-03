export type MobilePane = 'files' | 'code' | 'preview' | 'agent' | 'terminals';

interface Props {
  pane: MobilePane;
  onPane: (p: MobilePane) => void;
  agentRunning: boolean;
  openTabs: number;
}

const ITEMS: Array<{ id: MobilePane; icon: string; label: string }> = [
  { id: 'files', icon: '▤', label: 'Files' },
  { id: 'code', icon: '◆', label: 'Code' },
  { id: 'preview', icon: '▢', label: 'Preview' },
  { id: 'agent', icon: '✦', label: 'Agent' },
  { id: 'terminals', icon: '›_', label: 'Term' },
];

/**
 * Phone-only bottom navigation. On a narrow screen Haven shows one panel at a
 * time instead of squeezing three columns; this bar switches between them.
 * Sits at the bottom because that's where a thumb reaches.
 */
export function MobileNav({ pane, onPane, agentRunning, openTabs }: Props) {
  return (
    <nav className="mobile-nav">
      {ITEMS.map((it) => (
        <button
          key={it.id}
          className={`mn-item ${pane === it.id ? 'on' : ''}`}
          onClick={() => onPane(it.id)}
        >
          <span className="mn-icon">
            {it.icon}
            {it.id === 'agent' && agentRunning && <span className="mn-pip" />}
            {it.id === 'code' && openTabs > 0 && <span className="mn-count">{openTabs}</span>}
          </span>
          <span className="mn-label">{it.label}</span>
        </button>
      ))}
    </nav>
  );
}
