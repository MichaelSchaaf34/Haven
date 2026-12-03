import { useCallback, useEffect, useState } from 'react';
import type { GitStatus, ModelProfile, Project } from '@haven/shared';
import { EditorView } from './components/EditorView';
import { LoginScreen } from './components/LoginScreen';
import { MobileNav, type MobilePane } from './components/MobileNav';
import { ModelManager } from './components/ModelManager';
import { ProjectPicker } from './components/ProjectPicker';
import { StatusBar } from './components/StatusBar';
import { TerminalsView } from './components/TerminalsView';
import { TopBar, type ViewName } from './components/TopBar';
import { useAgentSocket, type ChatMsg } from './hooks/useAgentSocket';
import { MOBILE_QUERY, useMediaQuery } from './hooks/useMediaQuery';
import { api } from './lib/api';
import { authClient } from './lib/auth-client';
import { dbMessagesToChat, totalTokens } from './lib/chat';

interface Toast {
  title: string;
  body: string;
  error?: boolean;
}

interface ActiveSession {
  id: string;
  seed: { messages: ChatMsg[]; tokens: number };
}

export default function App() {
  // M1: the whole app sits behind the session wall
  const { data: authSession, isPending: authPending } = authClient.useSession();
  const [view, setView] = useState<ViewName>('editor');
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [models, setModels] = useState<ModelProfile[]>([]);
  const [model, setModel] = useState<ModelProfile | null>(null);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [git, setGit] = useState<GitStatus | null>(null);
  const [fontSize, setFontSize] = useState(13);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // phone layout: one pane at a time + bottom nav (see MobileNav)
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [mobilePane, setMobilePane] = useState<MobilePane>('files');
  const [openTabs, setOpenTabs] = useState(0);

  const agent = useAgentSocket(session?.id ?? null, session?.seed);

  // ---- bootstrap: load projects + model catalog once signed in --------------
  useEffect(() => {
    if (!authSession) return;
    api
      .projects()
      .then((list) => {
        setProjects(list);
        if (list.length > 0) setProject(list[list.length - 1]);
      })
      .catch(() => setProjects([]));
    refreshModels(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authSession]);

  const refreshModels = (pickDefault = false) => {
    api
      .models()
      .then((list) => {
        setModels(list);
        setModel((cur) => {
          const stillThere = cur && list.find((m) => m.id === cur.id);
          if (stillThere) return stillThere;
          if (pickDefault || !cur) return list.find((m) => m.isDefault) ?? list[0] ?? null;
          return list[0] ?? null;
        });
      })
      .catch(() => setModels([]));
  };

  // ---- one agent session per (project, model) pair --------------------------
  // Reuse the newest matching session and restore its conversation from the
  // DB (M3: reload restores the conversation); only create when none exists.
  useEffect(() => {
    if (!project || !model) return setSession(null);
    let cancelled = false;
    (async () => {
      try {
        const existing = await api.sessions(project.id);
        const match = existing
          .filter((s) => s.engine === 'native' && s.modelId === model.id)
          .at(-1);
        const s = match ?? (await api.createSession(project.id, model.id));
        const detail = await api.session(s.id);
        if (cancelled) return;
        setSession({
          id: s.id,
          seed: {
            messages: dbMessagesToChat(detail.messages),
            tokens: totalTokens(detail.messages),
          },
        });
      } catch {
        if (!cancelled) setSession(null);
      }
    })();
    return () => {
      cancelled = true;
    };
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

  const addProject = () => setPickerOpen(true);

  const onPickFolder = async (name: string, path: string) => {
    try {
      const p = await api.addProject(name, path);
      setProjects((prev) => [...prev, p]);
      setProject(p);
      setPickerOpen(false);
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

  // signed out → the wall; while the session check runs, show nothing jarring
  if (authPending) return <div className="login-wrap" />;
  if (!authSession) return <LoginScreen />;

  return (
    <>
      <TopBar
        projects={projects}
        activeProject={project}
        onSelectProject={setProject}
        onAddProject={addProject}
        view={view}
        onView={setView}
        models={models}
        model={model}
        onModel={setModel}
        onManageModels={() => setModelsOpen(true)}
        dirtyCount={dirtyCount}
        onPush={push}
        userName={authSession.user.name || authSession.user.email}
        onSignOut={async () => {
          await authClient.signOut();
          window.location.reload();
        }}
      />

      {view === 'editor' ? (
        <>
          <EditorView
            onFontSize={setFontSize}
            isMobile={isMobile}
            mobilePane={mobilePane}
            onMobilePane={setMobilePane}
            onTabsCount={setOpenTabs}
            project={project}
            onAddProject={addProject}
            fontSize={fontSize}
            onCursor={(line, col) => setCursor({ line, col })}
            agent={agent}
            modelName={model?.displayName ?? 'Haven'}
            activeFile={activeFile}
            onActiveFile={setActiveFile}
          />
          {!isMobile && <StatusBar
            git={git}
            agentRunning={agent.running}
            wsConnected={agent.connected}
            tokens={agent.tokens}
            fontSize={fontSize}
            onZoom={(d) => setFontSize((s) => Math.min(20, Math.max(10, s + d)))}
            cursor={cursor}
          />}
        </>
      ) : (
        <TerminalsView />
      )}

      {isMobile && (
        <MobileNav
          pane={view === 'terminals' ? 'terminals' : mobilePane}
          onPane={(p) => {
            if (p === 'terminals') return setView('terminals');
            setView('editor');
            setMobilePane(p);
          }}
          agentRunning={agent.running}
          openTabs={openTabs}
        />
      )}

      {pickerOpen && <ProjectPicker onPick={onPickFolder} onClose={() => setPickerOpen(false)} />}

      {modelsOpen && (
        <ModelManager
          profiles={models}
          onChanged={() => refreshModels()}
          onClose={() => setModelsOpen(false)}
        />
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
