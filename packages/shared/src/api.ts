import { z } from 'zod';

// ---- Projects ------------------------------------------------------------

export const ProjectSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  path: z.string(),
  lastOpenedAt: z.string().nullable(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const CreateProjectSchema = z.object({
  name: z.string().min(1).max(120),
  /** Absolute path on the machine running the server. */
  path: z.string().min(1),
});
export type CreateProject = z.infer<typeof CreateProjectSchema>;

// ---- Filesystem browsing (the "add project" folder picker) ----------------

/**
 * One level of the local filesystem, for picking a project folder.
 * `path: null` means the Windows drive-list level (C:\, D:\ …).
 */
export interface DirListing {
  path: string | null;
  parent: string | null;
  sep: '/' | '\\';
  dirs: { name: string; path: string }[];
}

export const BrowseQuerySchema = z.object({
  path: z.string().optional(),
});

// ---- Workspace -----------------------------------------------------------

/** One node of a project file tree. Directories carry children. */
export interface TreeNode {
  name: string;
  path: string; // relative to the project root, always with forward slashes
  type: 'file' | 'dir';
  children?: TreeNode[];
}

export const FileQuerySchema = z.object({
  path: z.string().min(1),
});

// ---- Sessions & messages ---------------------------------------------------

export const SessionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  projectId: z.string(),
  engine: z.enum(['native', 'claude-code', 'codex', 'pi']),
  modelId: z.string(),
  title: z.string(),
  status: z.enum(['idle', 'running', 'done', 'error']),
  createdAt: z.string(),
});
export type Session = z.infer<typeof SessionSchema>;

export const CreateSessionSchema = z.object({
  projectId: z.string(),
  engine: z.enum(['native', 'claude-code', 'codex', 'pi']).default('native'),
  modelId: z.string().optional(),
  title: z.string().optional(),
});
export type CreateSession = z.infer<typeof CreateSessionSchema>;

/** Message content is stored as JSON blocks, mirroring model APIs. */
export const MessageBlockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({
    type: z.literal('tool_use'),
    id: z.string(),
    name: z.string(),
    args: z.record(z.unknown()),
  }),
  z.object({
    type: z.literal('tool_result'),
    id: z.string(),
    name: z.string(),
    ok: z.boolean(),
    output: z.string(),
  }),
]);
export type MessageBlock = z.infer<typeof MessageBlockSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.array(MessageBlockSchema),
  tokenUsage: z.number().nullable(),
  createdAt: z.string(),
});
export type Message = z.infer<typeof MessageSchema>;

// ---- Git -------------------------------------------------------------------

export interface GitStatus {
  branch: string;
  modified: string[];
  added: string[];
  deleted: string[];
  untracked: string[];
  ahead: number;
  behind: number;
}

export const CommitSchema = z.object({
  message: z.string().min(1),
  /** Stage everything before committing (the one-click Push flow). */
  stageAll: z.boolean().default(true),
});
