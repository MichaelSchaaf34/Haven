import { useCallback, useEffect, useState } from 'react';
import type { GitStatus, Project } from '@haven/shared';
import { EditorView } from './components/EditorView';
import { StatusBar } from './components/StatusBar';
import { TerminalsView } from './components/TerminalsView';
import { TopBar, type ViewName } from './components/TopBar';
import { useAgentSocket } from './hooks/useAgentSocket';
import { api } from './lib/api';
import { DEFAULT_MODEL, type ModelInfo } from './lib/models';

interface Toast {
  title: string;
  body: string;
  error?: boolean;
}

export default function App() {
  const [view, setView] = useState<ViewName>('editor');
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [model, setModel] = useState<ModelInfo>(DEFAULT_MODEL);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [git, setGit] = useState<GitStatus | null>(null);
  const [fontSize, setFontSize] = useState(13);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  const agent = useAgentSocket(sessionId);

  // ---- bootstrap: load projects, restore the most recently opened ----------
  useEffect(() => {
    api
      .projects()
      .then((list) => {
        setProjects(list);
        if (list.length > 0) setProject(list[list.length - 1]);
      })
      .catch(() => setProjects([]));
  }, []);

  // ---- one agent session per (project, model) pair --------------------------
  useEffect(() => {
    if (!project) return setSessionId(null);
    api
      .createSession(project.id, model.id)
      .then((s) => setSessionId(s.id))
      .catch(() => setSessionId(null));
  }, [project, model]);

  // ---- git status: refresh on project change + light polling ----------------
  const refreshGit = useCallback(() => {
    if (!project) return setGit(null);
    api
      .gitStatus(project.id)
      .then(setGit)
      .catch(() => setGit(null)); // not a git repo — status bar shows "—"
  }, [project]);

  useEffect(() => {
    refreshGit();
    const iv = setInterval(refreshGit, 8000);
    return () => clearInterval(iv);
  }, [refreshGit]);

  const addProject = async () => {
    // prototype-level input; a real dialog lands with the settings UI
    const path = window.prompt('Absolute path of the repo to open:');
    if (!path) return;
    const guessedName = path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? 'project';
    const name = window.prompt('Project name:', guessedName) ?? guessedName;
    try {
      const p = await api.addProject(name, path);
      setProjects((prev) => [...prev, p]);
      setProject(p);
    } catch (err) {
      setToast({
        title: '✗ Could not add project',
        body: err instanceof Error ? err.message : 'unknown error',
        error: true,
      });
    }
  };

  const dirtyCount = git
    ? git.modified.length + git.added.length + git.deleted.length + git.untracked.length
    : 0;

  const push = async () => {
    if (!project) return;
    try {
      const message = `chore: update from Haven (${dirtyCount} file${dirtyCount === 1 ? '' : 's'})`;
      await api.push(project.id, message);
      setToast({
        title: `✓ Pushed to origin/${git?.branch ?? 'main'}`,
        body: `${dirtyCount} files · "${message}"`,
      });
      refreshGit();
    } catch (err) {
      setToast({
        title: '✗ Push failed',
        body: err instanceof Error ? err.message : 'unknown error',
        error: true,
      });
      throw err;
    }
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <>
      <TopBar
        projects={projects}
        activeProject={project}
        onSelectProject={setProject}
        onAddProject={addProject}
        view={view}
        onView={setView}
        model={model}
        onModel={setModel}
        dirtyCount={dirtyCount}
        onPush={push}
      />

      {view === 'editor' ? (
        <>
          <EditorView
            project={project}
            onAddProject={addProject}
            fontSize={fontSize}
            onCursor={(line, col) => setCursor({ line, col })}
            agent={agent}
            modelName={model.name}
            activeFile={activeFile}
            onActiveFile={setActiveFile}
          />
          <StatusBar
            git={git}
            agentRunning={agent.running}
            wsConnected={agent.connected}
            tokens={agent.tokens}
            fontSize={fontSize}
            onZoom={(d) => setFontSize((s) => Math.min(20, Math.max(10, s + d)))}
            cursor={cursor}
          />
        </>
      ) : (
        <TerminalsView />
      )}

      {toast && (
        <div className={`toast ${toast.error ? 'error' : ''}`}>
          <div className="t-title">{toast.title}</div>
          <div>{toast.body}</div>
        </div>
      )}
    </>
  );
}
