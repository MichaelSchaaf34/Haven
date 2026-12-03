import type {
  DirListing,
  GitStatus,
  Message,
  ModelProfile,
  Project,
  Session,
  TranscribeQuery,
  TranscribeResult,
  TreeNode,
  UpsertModelProfile,
} from '@haven/shared';

/** Thin typed fetch layer — every call goes through the Vite proxy to Fastify. */

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.error === 'string' ? body.error : JSON.stringify(body.error);
    } catch {
      /* keep statusText */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  /** M4: upload a recording as the raw body; the server picks the STT provider */
  transcribe: (audio: Blob, query: TranscribeQuery) => {
    const qs = new URLSearchParams(
      Object.entries(query).filter((e): e is [string, string] => typeof e[1] === 'string'),
    ).toString();
    return request<TranscribeResult>(`/api/transcribe${qs ? `?${qs}` : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': audio.type || 'audio/webm' },
      body: audio,
    });
  },
  health: () => request<{ ok: boolean }>('/api/health'),
  projects: () => request<Project[]>('/api/projects'),
  addProject: (name: string, path: string) =>
    request<Project>('/api/projects', { method: 'POST', body: JSON.stringify({ name, path }) }),
  tree: (projectId: string) => request<TreeNode[]>(`/api/projects/${projectId}/tree`),
  file: (projectId: string, path: string) =>
    request<{ path: string; content: string }>(
      `/api/projects/${projectId}/file?path=${encodeURIComponent(path)}`,
    ),
  browseDirs: (path?: string) =>
    request<DirListing>(`/api/fs/dirs${path ? `?path=${encodeURIComponent(path)}` : ''}`),
  sessions: (projectId: string) =>
    request<Session[]>(`/api/sessions?projectId=${encodeURIComponent(projectId)}`),
  session: (id: string) => request<Session & { messages: Message[] }>(`/api/sessions/${id}`),
  createSession: (projectId: string, modelId: string) =>
    request<Session>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ projectId, modelId, engine: 'native' }),
    }),
  models: () => request<ModelProfile[]>('/api/models'),
  createModel: (m: UpsertModelProfile) =>
    request<ModelProfile>('/api/models', { method: 'POST', body: JSON.stringify(m) }),
  updateModel: (id: string, m: UpsertModelProfile) =>
    request<ModelProfile>(`/api/models/${id}`, { method: 'PUT', body: JSON.stringify(m) }),
  deleteModel: (id: string) =>
    request<{ deleted: boolean }>(`/api/models/${id}`, { method: 'DELETE' }),
  gitStatus: (projectId: string) => request<GitStatus>(`/api/git/${projectId}/status`),
  push: (projectId: string, message: string) =>
    request<{ committed: boolean; pushed: boolean }>(`/api/git/${projectId}/push`, {
      method: 'POST',
      body: JSON.stringify({ message, stageAll: true }),
    }),
};
