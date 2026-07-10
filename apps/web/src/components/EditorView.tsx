import '../lib/monaco-setup';
import Editor, { type OnMount } from '@monaco-editor/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project, TreeNode } from '@haven/shared';
import { api } from '../lib/api';
import { languageForFile } from '../lib/format';
import type { ChatMsg } from '../hooks/useAgentSocket';
import { AgentPanel } from './AgentPanel';
import { FileTree } from './FileTree';

interface OpenFile {
  path: string;
  name: string;
  content: string;
}

interface Props {
  project: Project | null;
  onAddProject: () => void;
  fontSize: number;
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
}

const SIDEBAR = { min: 160, max: 480, def: 240 };
const AGENT = { min: 280, max: 640, def: 380 };

export function EditorView(props: Props) {
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [tabs, setTabs] = useState<OpenFile[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);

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
    <div className="main">
      <div className="sidebar">
        <div className="panel-header">
          Workspace
          <div className="actions">
            <button title="Add project" onClick={props.onAddProject}>+</button>
            <button title="Refresh" onClick={refreshTree}>⟳</button>
          </div>
        </div>
        {props.project ? (
          <FileTree nodes={tree} activePath={active} onOpenFile={openFile} />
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

      <div className="editor-col">
        <div className="tabs">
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
        <div className="editor-host">
          {activeTab ? (
            <Editor
              path={activeTab.path}
              language={languageForFile(activeTab.name)}
              value={activeTab.content}
              onMount={onMount}
              theme="haven-dark"
              beforeMount={(monaco) => {
                // Editor colors pulled from the DESIGN.md token + syntax palette
                monaco.editor.defineTheme('haven-dark', {
                  base: 'vs-dark',
                  inherit: true,
                  rules: [
                    { token: 'keyword', foreground: 'e08a5a' },
                    { token: 'identifier.function', foreground: 'e8c87a' },
                    { token: 'string', foreground: 'a8c68a' },
                    { token: 'comment', foreground: '6b6354', fontStyle: 'italic' },
                    { token: 'type', foreground: '7fb3d3' },
                  ],
                  colors: {
                    'editor.background': '#0c0b09',
                    'editor.foreground': '#b5ab96',
                    'editor.lineHighlightBackground': '#171614',
                    'editorLineNumber.foreground': '#3d382f',
                    'editorCursor.foreground': '#ff6b1a',
                    'editor.selectionBackground': '#2c2823',
                  },
                });
              }}
              options={{
                readOnly: true, // M2 scope: viewing; the agent does the editing
                fontSize: props.fontSize,
                fontFamily: "'JetBrains Mono', monospace",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                renderLineHighlight: 'all',
                mouseWheelZoom: true,
              }}
            />
          ) : (
            <div className="editor-empty">
              <div className="big">
                <span className="spark" style={{ width: 10, height: 10, background: 'var(--ember)', clipPath: 'polygon(50% 0%, 65% 35%, 100% 50%, 65% 65%, 50% 100%, 35% 65%, 0% 50%, 35% 35%)' }} />
                HAVEN
              </div>
              <div>open a file from the workspace tree</div>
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
