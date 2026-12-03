import '../lib/monaco-setup';
import Editor, { type OnMount } from '@monaco-editor/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project, TreeNode } from '@haven/shared';
import { api } from '../lib/api';
import { languageForFile } from '../lib/format';
import type { ChatMsg } from '../hooks/useAgentSocket';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePinchZoom } from '../hooks/usePinchZoom';
import { FONT_ZOOM, PANEL_ZOOM } from '../lib/zoom';
import { AgentPanel } from './AgentPanel';
import { FileTree } from './FileTree';
import type { MobilePane } from './MobileNav';
import { PreviewPanel } from './PreviewPanel';

interface OpenFile {
  path: string;
  name: string;
  content: string;
}

interface Props {
  project: Project | null;
  onAddProject: () => void;
  fontSize: number;
  onFontSize: (px: number) => void;
  onCursor: (line: number, col: number) => void;
  agent: {
    messages: ChatMsg[];
    running: boolean;
    send: (p: string) => void;
    abort: () => void;
  };
  modelName: string;
  activeFile: string | null;
  onActiveFile: (path: string | null) => void;
  /** phone layout: one pane at a time, chosen by the bottom nav */
  isMobile: boolean;
  mobilePane: MobilePane;
  onMobilePane: (p: MobilePane) => void;
  onTabsCount: (n: number) => void;
}

const SIDEBAR = { min: 160, max: 480, def: 240 };
const AGENT = { min: 280, max: 640, def: 380 };

export function EditorView(props: Props) {
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [tabs, setTabs] = useState<OpenFile[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  // desktop: the center column flips between code and the live preview
  const [centerMode, setCenterMode] = usePersistentState<'code' | 'preview'>('haven.center', 'code');
  const showPreview = props.isMobile ? props.mobilePane === 'preview' : centerMode === 'preview';

  // pinch-to-zoom, per panel: each one remembers its own size
  const [treeZoom, setTreeZoom] = usePersistentState('haven.zoom.tree', 1);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const editorHostRef = useRef<HTMLDivElement>(null);
  usePinchZoom(sidebarRef, { value: treeZoom, onChange: setTreeZoom, range: PANEL_ZOOM });
  // the editor's zoom IS its font size, shared with the status bar A−/A+
  usePinchZoom(editorHostRef, { value: props.fontSize, onChange: props.onFontSize, range: FONT_ZOOM });

  useEffect(() => props.onTabsCount(tabs.length), [tabs.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshTree = useCallback(() => {
    if (!props.project) return setTree([]);
    api.tree(props.project.id).then(setTree).catch(() => setTree([]));
  }, [props.project]);

  useEffect(() => {
    refreshTree();
    setTabs([]);
    setActive(null);
    props.onActiveFile(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.project?.id]);

  const openFile = async (node: TreeNode) => {
    if (!props.project) return;
    const existing = tabs.find((t) => t.path === node.path);
    if (!existing) {
      try {
        const { content } = await api.file(props.project.id, node.path);
        setTabs((t) => [...t, { path: node.path, name: node.name, content }]);
      } catch (err) {
        return; // unreadable (binary/too large) — leave the tab bar alone
      }
    }
    setActive(node.path);
    props.onActiveFile(node.path);
    // opening a file means you want to read it: jump to the code
    if (props.isMobile) props.onMobilePane('code');
    else setCenterMode('code');
  };

  const closeTab = (path: string) => {
    setTabs((t) => t.filter((x) => x.path !== path));
    if (active === path) {
      const rest = tabs.filter((x) => x.path !== path);
      const next = rest.length ? rest[rest.length - 1].path : null;
      setActive(next);
      props.onActiveFile(next);
    }
  };

  const activeTab = tabs.find((t) => t.path === active) ?? null;

  const onMount: OnMount = (editor) => {
    editorRef.current = editor;
    editor.onDidChangeCursorPosition((e) => {
      props.onCursor(e.position.lineNumber, e.position.column);
    });
  };

  return (
    <div className={`main ${props.isMobile ? `mobile pane-${props.mobilePane}` : ''}`}>
      <div className="sidebar" ref={sidebarRef}>
        <div className="panel-header">
          Workspace
          <div className="actions">
            <button title="Add project" onClick={props.onAddProject}>+</button>
            <button title="Refresh" onClick={refreshTree}>⟳</button>
          </div>
        </div>
        {props.project ? (
          <FileTree nodes={tree} activePath={active} onOpenFile={openFile} zoom={treeZoom} />
        ) : (
          <div className="tree-empty">
            No project open.
            <br />
            Register any local repo by its path to browse it here.
            <br />
            <button onClick={props.onAddProject}>+ Add project</button>
          </div>
        )}
      </div>

      <PanelResizer cssVar="--sidebar-w" dir={1} {...SIDEBAR} />

      <div className={`editor-col ${showPreview ? 'show-preview' : ''}`}>
        <div className="tabs">
          {!props.isMobile && (
            <div className="center-toggle">
              <button className={!showPreview ? 'on' : ''} onClick={() => setCenterMode('code')}>Code</button>
              <button className={showPreview ? 'on' : ''} onClick={() => setCenterMode('preview')}>Preview</button>
            </div>
          )}
          {tabs.map((t) => (
            <div
              key={t.path}
              className={`tab ${t.path === active ? 'active' : ''}`}
              onClick={() => {
                setActive(t.path);
                props.onActiveFile(t.path);
              }}
            >
              {/\.(ts|tsx|js|jsx)$/.test(t.name) ? '◆' : '◇'} {t.name}
              <button
                className="close"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(t.path);
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        {/* Preview stays mounted (just hidden) so the page keeps its state while you flip back to code */}
        <div className="preview-host">
          <PreviewPanel projectId={props.project?.id ?? null} />
        </div>
        <div className="editor-host" ref={editorHostRef}>
          {activeTab ? (
            <Editor
              path={activeTab.path}
              language={languageForFile(activeTab.name)}
              value={activeTab.content}
              onMount={onMount}
              theme="haven-dark"
              beforeMount={(monaco) => {
                // Built from the CSS variables in styles.css (not hard-coded) so a
                // theme swap there recolors the editor too. See monacoThemeFromCss below.
                monaco.editor.defineTheme('haven-dark', monacoThemeFromCss());
              }}
              options={{
                readOnly: true, // M2 scope: viewing; the agent does the editing
                fontSize: props.fontSize,
                fontFamily: cssVar('--mono') || 'monospace',
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                renderLineHighlight: 'all',
                // off: Ctrl+wheel / pinch go through usePinchZoom so the
                // status bar's font size stays the single source of truth
                mouseWheelZoom: false,
                // phones: wrap long lines instead of sideways scrolling, slimmer gutter
                wordWrap: props.isMobile ? 'on' : 'off',
                lineNumbersMinChars: props.isMobile ? 3 : 5,
                folding: !props.isMobile,
              }}
            />
          ) : (
            <div className="editor-empty">
              <div className="big">
                <span className="spark" style={{ width: 10, height: 10, background: 'var(--ember)', clipPath: 'polygon(50% 0%, 65% 35%, 100% 50%, 65% 65%, 50% 100%, 35% 65%, 0% 50%, 35% 35%)' }} />
                HAVEN
              </div>
              <div>open a file from the {props.isMobile ? 'Files tab' : 'workspace tree'}</div>
            </div>
          )}
        </div>
      </div>

      <PanelResizer cssVar="--agent-w" dir={-1} {...AGENT} />

      <AgentPanel
        messages={props.agent.messages}
        running={props.agent.running}
        modelName={props.modelName}
        activeFile={props.activeFile}
        projectId={props.project?.id ?? null}
        onSend={props.agent.send}
        onAbort={props.agent.abort}
      />
    </div>
  );
}

/**
 * 5px seam between panels: drag to resize, double-click to reset
 * (interaction spec straight from DESIGN.md).
 */
function PanelResizer({
  cssVar,
  dir,
  min,
  max,
  def,
}: {
  cssVar: string;
  dir: 1 | -1;
  min: number;
  max: number;
  def: number;
}) {
  const [dragging, setDragging] = useState(false);

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue(cssVar) || `${def}`,
      10,
    );
    setDragging(true);
    document.body.classList.add('resizing');
    const onMove = (ev: PointerEvent) => {
      const w = Math.min(max, Math.max(min, startW + (ev.clientX - startX) * dir));
      document.documentElement.style.setProperty(cssVar, `${w}px`);
    };
    const onUp = () => {
      setDragging(false);
      document.body.classList.remove('resizing');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      className={`resizer ${dragging ? 'dragging' : ''}`}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onDoubleClick={() => document.documentElement.style.setProperty(cssVar, `${def}px`)}
    />
  );
}

// ---- theme bridge: CSS variables -> Monaco ---------------------------------
// Monaco can't read CSS variables itself, so we resolve them once at mount.
// Result: the whole UI, editor included, is themed from one place (styles.css).

/** Resolved value of a CSS custom property on :root ('' when unset). */
function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Monaco wants bare 6-digit hex ('e08a5a') for token rules; normalise #abc / #aabbcc. */
function hex(name: string, fallback: string): string {
  let v = cssVar(name).replace('#', '');
  if (v.length === 3) v = v.split('').map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(v) ? v : fallback;
}

function monacoThemeFromCss() {
  const bg = hex('--iron-950', '0c0b09');
  // a light ground needs Monaco's light base, or its built-in colors clash
  const light = parseInt(bg.slice(0, 2), 16) > 0x80;
  return {
    base: (light ? 'vs' : 'vs-dark') as 'vs' | 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: hex('--syn-keyword', 'e08a5a') },
      { token: 'identifier.function', foreground: hex('--syn-function', 'e8c87a') },
      { token: 'string', foreground: hex('--syn-string', 'a8c68a') },
      { token: 'comment', foreground: hex('--syn-comment', '6b6354'), fontStyle: 'italic' },
      { token: 'type', foreground: hex('--syn-type', '7fb3d3') },
    ],
    colors: {
      'editor.background': '#' + bg,
      'editor.foreground': '#' + hex('--iron-200', 'b5ab96'),
      'editor.lineHighlightBackground': '#' + hex('--iron-850', '171614'),
      'editorLineNumber.foreground': '#' + hex('--iron-600', '3d382f'),
      'editorCursor.foreground': '#' + hex('--ember', 'ff6b1a'),
      'editor.selectionBackground': '#' + hex('--iron-700', '2c2823'),
    },
  };
}
