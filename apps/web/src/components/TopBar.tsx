import { useEffect, useRef, useState } from 'react';
import type { Project } from '@haven/shared';
import { MODEL_GROUPS, type ModelInfo } from '../lib/models';

export type ViewName = 'editor' | 'terminals';

interface Props {
  projects: Project[];
  activeProject: Project | null;
  onSelectProject: (p: Project) => void;
  onAddProject: () => void;
  view: ViewName;
  onView: (v: ViewName) => void;
  model: ModelInfo;
  onModel: (m: ModelInfo) => void;
  dirtyCount: number;
  onPush: () => Promise<void>;
  userName: string;
  onSignOut: () => void;
}

type PushState = 'idle' | 'pushing' | 'pushed';

export function TopBar(props: Props) {
  const [modelOpen, setModelOpen] = useState(false);
  const [projOpen, setProjOpen] = useState(false);
  const [pushState, setPushState] = useState<PushState>('idle');
  const [dots, setDots] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  // click-away closes any open dropdown
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setModelOpen(false);
        setProjOpen(false);
      }
    };
    document.addEventListener('click', onDoc);
    return () => document.removeEventListener('click', onDoc);
  }, []);

  // animated dots while pushing (Push button states per DESIGN.md)
  useEffect(() => {
    if (pushState !== 'pushing') return;
    const iv = setInterval(() => setDots((d) => (d + 1) % 4), 250);
    return () => clearInterval(iv);
  }, [pushState]);

  const doPush = async () => {
    if (pushState !== 'idle') return;
    setPushState('pushing');
    try {
      await props.onPush();
      setPushState('pushed');
    } finally {
      setTimeout(() => setPushState('idle'), 2800);
    }
  };

  return (
    <div className="topbar" ref={rootRef}>
      <div className="logo">
        <span className="spark" />
        HAVEN
      </div>

      <div
        className="project-switcher"
        onClick={() => {
          setProjOpen((o) => !o);
          setModelOpen(false);
        }}
      >
        <span style={{ color: 'var(--iron-400)' }}>▣</span>
        <span>{props.activeProject?.name ?? 'no project'}</span>
        <span className="chev">▾</span>
        {projOpen && (
          <div className="project-menu" onClick={(e) => e.stopPropagation()}>
            {props.projects.map((p) => (
              <div
                key={p.id}
                className={`model-item ${p.id === props.activeProject?.id ? 'active' : ''}`}
                onClick={() => {
                  props.onSelectProject(p);
                  setProjOpen(false);
                }}
              >
                <div>
                  <div className="m-name">{p.name}</div>
                  <div className="m-meta">{p.path}</div>
                </div>
              </div>
            ))}
            <div
              className="model-item"
              onClick={() => {
                setProjOpen(false);
                props.onAddProject();
              }}
            >
              <div>
                <div className="m-name" style={{ color: 'var(--ember-hot)' }}>
                  + Add project by path…
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="view-tabs">
        <button className={props.view === 'editor' ? 'on' : ''} onClick={() => props.onView('editor')}>
          Editor
        </button>
        <button
          className={props.view === 'terminals' ? 'on' : ''}
          onClick={() => props.onView('terminals')}
        >
          Terminals
        </button>
      </div>

      <div className="spacer" />

      <div className="model-select">
        <button
          className="model-btn"
          onClick={() => {
            setModelOpen((o) => !o);
            setProjOpen(false);
          }}
        >
          <span className="dot" />
          <span>{props.model.name}</span>
          <span className="provider">{props.model.provider}</span>
          <span style={{ color: 'var(--iron-400)', fontSize: 9 }}>▾</span>
        </button>
        {modelOpen && (
          <div className="model-menu">
            {MODEL_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="model-group-label">{group.label}</div>
                {group.models.map((m) => (
                  <div
                    key={m.id}
                    className={`model-item ${m.id === props.model.id ? 'active' : ''}`}
                    onClick={() => {
                      props.onModel(m);
                      setModelOpen(false);
                    }}
                  >
                    <div>
                      <div className="m-name">{m.name}</div>
                      <div className="m-meta">{m.meta}</div>
                    </div>
                    <span className={`m-tag ${m.tag === 'closed' ? '' : m.tag}`}>{m.tag}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        className="user-chip"
        title="Sign out"
        onClick={props.onSignOut}
      >
        <span className="dot" />
        {props.userName}
        <span className="out">⏻</span>
      </div>

      <button className={`push-btn ${pushState}`} onClick={doPush}>
        <span>{pushState === 'pushed' ? '✓' : pushState === 'pushing' ? '◌' : '⇪'}</span>
        <span>
          {pushState === 'pushing'
            ? `Pushing${'.'.repeat(dots)}`
            : pushState === 'pushed'
              ? 'Pushed'
              : 'Push'}
        </span>
        <span className="count">{pushState === 'pushed' ? 0 : props.dirtyCount}</span>
      </button>
    </div>
  );
}
