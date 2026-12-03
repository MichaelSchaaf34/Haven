import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyRequest } from 'fastify';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { desc, eq } from 'drizzle-orm';
import {
  BrowseQuerySchema,
  CommitSchema,
  CreateProjectSchema,
  CreateSessionSchema,
  FileQuerySchema,
  TranscribeQuerySchema,
  UpsertModelProfileSchema,
  WsClientMessageSchema,
  type DirListing,
  type TranscribeResult,
  type WsServerMessage,
} from '@haven/shared';
import { createAuth } from './auth/auth';
import { seedProfiles } from './agent/providers';
import { config } from './config';
import { createDb, schema, type Db } from './db/client';
import { SessionManager } from './agent/session-manager';
import { GitService } from './services/git';
import { createTranscriber, TranscribeError, type Transcriber } from './services/transcribe';
import { buildVocabularyPrompt } from './services/vocabulary';
import { buildTree, readProjectFile } from './services/workspace';

/** OpenAI's upload limit; ~10+ minutes of compressed speech, far past any prompt. */
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the auth guard for every authenticated request. */
    userId: string;
  }
}

/**
 * buildApp is separate from the listen() entry point so tests can spin the
 * whole HTTP surface up in-process with an isolated database.
 */
export async function buildApp(
  opts: {
    db?: Db;
    otpSink?: (email: string, otp: string) => void;
    /** tests inject a fake; undefined = build from .env, null = "no key configured" */
    transcriber?: Transcriber | null;
  } = {},
) {
  const db = opts.db ?? createDb();
  const transcriber =
    opts.transcriber !== undefined ? opts.transcriber : createTranscriber(config.transcribe);
  const auth = createAuth(db, opts.otpSink);
  const sessions = new SessionManager(db);

  const app = Fastify({
    logger: { level: 'info', redact: ['req.headers.authorization', 'req.headers.cookie'] },
  });
  await app.register(cors, { origin: true, credentials: true });
  await app.register(websocket);
  // blunt-instrument rate limiting; the auth catchall below gets a tighter cap
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  app.decorateRequest('userId', '');

  const toWebHeaders = (req: FastifyRequest) => {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.append(k, v);
      else if (Array.isArray(v)) for (const item of v) headers.append(k, item);
    }
    return headers;
  };

  // ---- Better Auth handler (M1) ---------------------------------------------
  // Better Auth speaks web-standard Request/Response; this catchall bridges
  // Fastify to it. Everything under /api/auth/* (OAuth callbacks, email OTP,
  // session management) is served by Better Auth itself.
  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    handler: async (req, reply) => {
      const url = new URL(req.url, config.betterAuthUrl);
      const request = new Request(url.toString(), {
        method: req.method,
        headers: toWebHeaders(req),
        body: req.body ? JSON.stringify(req.body) : undefined,
      });
      const response = await auth.handler(request);
      reply.status(response.status);
      response.headers.forEach((value, key) => void reply.header(key, value));
      reply.send(response.body ? await response.text() : null);
    },
  });

  // ---- auth guard -------------------------------------------------------------
  // Golden rule (CLAUDE.md): every HTTP and WS route requires a session.
  // Only the auth endpoints themselves and the health probe stay open.
  app.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/api/auth/') || req.url === '/api/health') return;
    if (!req.url.startsWith('/api/') && !req.url.startsWith('/ws/')) return;
    const session = await auth.api.getSession({ headers: toWebHeaders(req) });
    if (!session) {
      return reply.code(401).send({ error: 'sign in required' });
    }
    req.userId = session.user.id;
  });

  const getProject = (id: string) =>
    db.select().from(schema.projects).where(eq(schema.projects.id, id)).get();

  // ---- health (M0) ---------------------------------------------------------
  app.get('/api/health', async () => ({ ok: true, name: 'haven', time: new Date().toISOString() }));

  // ---- projects ------------------------------------------------------------
  app.get('/api/projects', async (req) => {
    return db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.userId, req.userId))
      .all();
  });

  app.post('/api/projects', async (req, reply) => {
    const body = CreateProjectSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues });
    const abs = path.resolve(body.data.path);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      return reply.code(400).send({ error: `not a directory on this machine: ${abs}` });
    }
    const project = {
      id: randomUUID(),
      userId: req.userId,
      name: body.data.name,
      path: abs,
      lastOpenedAt: new Date().toISOString(),
    };
    db.insert(schema.projects).values(project).run();
    return project;
  });

  // ---- filesystem browsing (the "add project" folder picker) ------------------
  // Lists DIRECTORIES ONLY, one level at a time, so the UI can offer a
  // click-through picker — a browser can't hand us a native folder dialog's
  // absolute path, but the server runs on the same machine, so it browses.
  app.get('/api/fs/dirs', async (req, reply) => {
    const q = BrowseQuerySchema.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: q.error.issues });
    const sep = path.sep as DirListing['sep'];

    // No path → top level. On Windows that's the drive list; elsewhere "/".
    if (!q.data.path) {
      if (process.platform === 'win32') {
        const drives = Array.from({ length: 26 }, (_, i) => `${String.fromCharCode(65 + i)}:\\`)
          .filter((d) => fs.existsSync(d));
        return {
          path: null,
          parent: null,
          sep,
          dirs: drives.map((d) => ({ name: d, path: d })),
        } satisfies DirListing;
      }
      return listDirs('/', sep);
    }

    const abs = path.resolve(q.data.path);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      return reply.code(400).send({ error: `not a directory: ${abs}` });
    }
    return listDirs(abs, sep);
  });

  function listDirs(abs: string, sep: DirListing['sep']): DirListing {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      // unreadable (permissions) — show it empty rather than erroring the picker
    }
    const dirs = entries
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
      .map((e) => ({ name: e.name, path: path.join(abs, e.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const parentDir = path.dirname(abs);
    // At a drive root (C:\) or "/", dirname returns the path itself — that
    // means "up" leaves the tree: drive list on Windows, nothing on POSIX.
    const parent = parentDir === abs ? (process.platform === 'win32' ? '' : null) : parentDir;
    return { path: abs, parent, sep, dirs };
  }

  // ---- workspace -------------------------------------------------------------
  app.get('/api/projects/:id/tree', async (req, reply) => {
    const { id } = req.params as { id: string };
    const project = getProject(id);
    if (!project) return reply.code(404).send({ error: 'project not found' });
    db.update(schema.projects)
      .set({ lastOpenedAt: new Date().toISOString() })
      .where(eq(schema.projects.id, id))
      .run();
    return buildTree(project.path);
  });

  app.get('/api/projects/:id/file', async (req, reply) => {
    const { id } = req.params as { id: string };
    const project = getProject(id);
    if (!project) return reply.code(404).send({ error: 'project not found' });
    const q = FileQuerySchema.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: q.error.issues });
    try {
      return { path: q.data.path, content: readProjectFile(project.path, q.data.path) };
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : 'cannot read file' });
    }
  });

  // ---- voice dictation (M4) ---------------------------------------------------
  // Raw audio in the body (no multipart): the browser just POSTs the Blob that
  // MediaRecorder produced. Buffer it, add the vocabulary hint, hand it to the
  // provider, return text. Nothing is stored: audio lives only for this request.
  app.addContentTypeParser(
    /^(audio|video)\//,
    { parseAs: 'buffer', bodyLimit: MAX_AUDIO_BYTES },
    (_req, body, done) => done(null, body),
  );

  app.post(
    '/api/transcribe',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req, reply) => {
      if (!transcriber) {
        return reply.code(503).send({
          error:
            'Voice needs a speech-to-text key: add OPENAI_API_KEY (or GROQ_API_KEY) to .env and restart the server',
        });
      }
      const q = TranscribeQuerySchema.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: q.error.issues });
      const mimeType = req.headers['content-type'] ?? '';
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return reply.code(400).send({ error: 'send the recording as the body with an audio/* Content-Type' });
      }
      // under ~1KB is a click, not speech: skip the paid call
      if (req.body.length < 1024) return reply.code(400).send({ error: 'recording too short' });

      // vocabulary hint from the project the user is looking at (best effort:
      // a missing project or unreadable file just means a weaker hint)
      let prompt = '';
      if (q.data.projectId) {
        const project = getProject(q.data.projectId);
        if (project && project.userId === req.userId) {
          let activeFileSource: string | undefined;
          if (q.data.activeFile) {
            try {
              activeFileSource = readProjectFile(project.path, q.data.activeFile);
            } catch {
              /* binary, too large, or escaped the root: ignore */
            }
          }
          let tree;
          try {
            tree = buildTree(project.path);
          } catch {
            /* unreadable project dir */
          }
          prompt = buildVocabularyPrompt({ projectName: project.name, activeFileSource, tree });
        }
      }

      const started = Date.now();
      try {
        const text = await transcriber.transcribe({
          audio: req.body,
          mimeType,
          prompt: prompt || undefined,
          language: q.data.language,
        });
        const result: TranscribeResult = {
          text,
          provider: transcriber.provider,
          model: transcriber.model,
          ms: Date.now() - started,
        };
        return result;
      } catch (err) {
        if (err instanceof TranscribeError) return reply.code(err.status).send({ error: err.message });
        throw err;
      }
    },
  );

  // ---- sessions --------------------------------------------------------------
  app.get('/api/sessions', async (req, reply) => {
    const { projectId } = req.query as { projectId?: string };
    if (!projectId) return reply.code(400).send({ error: 'projectId query is required' });
    return db
      .select()
      .from(schema.sessions)
      .where(eq(schema.sessions.projectId, projectId))
      .all();
  });

  app.post('/api/sessions', async (req, reply) => {
    const body = CreateSessionSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues });
    if (!getProject(body.data.projectId)) {
      return reply.code(404).send({ error: 'project not found' });
    }
    const session = {
      id: randomUUID(),
      userId: req.userId,
      projectId: body.data.projectId,
      engine: body.data.engine,
      modelId: body.data.modelId ?? config.defaultModel,
      title: body.data.title ?? 'untitled',
      status: 'idle' as const,
      createdAt: new Date().toISOString(),
    };
    db.insert(schema.sessions).values(session).run();
    return session;
  });

  app.get('/api/sessions/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const session = db
      .select()
      .from(schema.sessions)
      .where(eq(schema.sessions.id, id))
      .get();
    if (!session) return reply.code(404).send({ error: 'session not found' });
    const msgs = db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.sessionId, id))
      .orderBy(desc(schema.messages.createdAt))
      .all()
      .reverse()
      .map((m) => ({ ...m, content: JSON.parse(m.content) }));
    return { ...session, messages: msgs };
  });

  app.post('/api/sessions/:id/abort', async (req) => {
    const { id } = req.params as { id: string };
    return { aborted: sessions.abort(id) };
  });

  // ---- model profiles (M5) ------------------------------------------------------
  // First GET for a user seeds the default catalog; every row is editable
  // after that — the DB, not the code, is the source of truth for models.
  app.get('/api/models', async (req) => {
    const mine = () =>
      db
        .select()
        .from(schema.modelProfiles)
        .where(eq(schema.modelProfiles.userId, req.userId))
        .all();
    let rows = mine();
    if (rows.length === 0) {
      for (const seed of seedProfiles()) {
        db.insert(schema.modelProfiles)
          .values({ id: randomUUID(), userId: req.userId, ...seed })
          .run();
      }
      rows = mine();
    }
    return rows;
  });

  app.post('/api/models', async (req, reply) => {
    const body = UpsertModelProfileSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues });
    const profile = { id: randomUUID(), userId: req.userId, ...body.data };
    if (profile.isDefault) clearDefault(req.userId);
    db.insert(schema.modelProfiles).values(profile).run();
    return profile;
  });

  app.put('/api/models/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UpsertModelProfileSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues });
    const existing = db
      .select()
      .from(schema.modelProfiles)
      .where(eq(schema.modelProfiles.id, id))
      .get();
    if (!existing || existing.userId !== req.userId) {
      return reply.code(404).send({ error: 'model profile not found' });
    }
    if (body.data.isDefault) clearDefault(req.userId);
    db.update(schema.modelProfiles).set(body.data).where(eq(schema.modelProfiles.id, id)).run();
    return { ...existing, ...body.data };
  });

  app.delete('/api/models/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = db
      .select()
      .from(schema.modelProfiles)
      .where(eq(schema.modelProfiles.id, id))
      .get();
    if (!existing || existing.userId !== req.userId) {
      return reply.code(404).send({ error: 'model profile not found' });
    }
    db.delete(schema.modelProfiles).where(eq(schema.modelProfiles.id, id)).run();
    return { deleted: true };
  });

  function clearDefault(userId: string) {
    db.update(schema.modelProfiles)
      .set({ isDefault: false })
      .where(eq(schema.modelProfiles.userId, userId))
      .run();
  }

  // ---- git ---------------------------------------------------------------------
  app.get('/api/git/:projectId/status', async (req, reply) => {
    const { projectId } = req.params as { projectId: string };
    const project = getProject(projectId);
    if (!project) return reply.code(404).send({ error: 'project not found' });
    const git = new GitService(project.path);
    if (!(await git.isRepo())) return reply.code(400).send({ error: 'not a git repository' });
    return git.status();
  });

  app.get('/api/git/:projectId/diff', async (req, reply) => {
    const { projectId } = req.params as { projectId: string };
    const project = getProject(projectId);
    if (!project) return reply.code(404).send({ error: 'project not found' });
    return { diff: await new GitService(project.path).diff() };
  });

  app.post('/api/git/:projectId/push', async (req, reply) => {
    const { projectId } = req.params as { projectId: string };
    const project = getProject(projectId);
    if (!project) return reply.code(404).send({ error: 'project not found' });
    const body = CommitSchema.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: body.error.issues });
    try {
      return await new GitService(project.path).pushAll(body.data.message);
    } catch (err) {
      return reply.code(500).send({ error: err instanceof Error ? err.message : 'push failed' });
    }
  });

  // ---- WebSockets ---------------------------------------------------------------
  // M0 smoke channel: echoes payloads straight back.
  app.get('/ws/echo', { websocket: true }, (socket) => {
    socket.on('message', (raw: Buffer) => {
      socket.send(raw.toString());
    });
  });

  // One WS channel per agent session (BLUEPRINT: WebSockets, not SSE —
  // bidirectional so abort can travel up the same pipe mid-run).
  app.get('/ws/sessions/:id', { websocket: true }, (socket, req) => {
    const { id: sessionId } = req.params as { id: string };
    const send = (msg: WsServerMessage) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
    };

    socket.on('message', async (raw: Buffer) => {
      let parsed;
      try {
        parsed = WsClientMessageSchema.safeParse(JSON.parse(raw.toString()));
      } catch {
        return send({ type: 'error', message: 'invalid JSON' });
      }
      if (!parsed.success) {
        return send({ type: 'error', message: 'invalid message shape' });
      }
      const msg = parsed.data;
      if (msg.type === 'echo') return send({ type: 'echo', payload: msg.payload });
      if (msg.type === 'abort') {
        sessions.abort(sessionId);
        return;
      }
      // msg.type === 'run' — stream the whole agent turn down this socket.
      for await (const event of sessions.run(sessionId, msg.prompt)) {
        send({ type: 'event', event });
      }
    });
  });

  return app;
}
