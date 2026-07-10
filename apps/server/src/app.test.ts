import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app';
import { createDb } from './db/client';

let app: Awaited<ReturnType<typeof buildApp>>;
let repoDir: string;

beforeAll(async () => {
  // in-memory DB keeps tests isolated from the dev database
  app = await buildApp({ db: createDb(':memory:') });
  repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'haven-app-'));
  fs.writeFileSync(path.join(repoDir, 'hello.txt'), 'hi from haven\n');
});

afterAll(async () => {
  await app.close();
  fs.rmSync(repoDir, { recursive: true, force: true });
});

describe('M0 health', () => {
  it('GET /api/health returns ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, name: 'haven' });
  });
});

describe('projects + workspace', () => {
  it('registers a project and serves its tree and files', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'demo', path: repoDir },
    });
    expect(created.statusCode).toBe(200);
    const project = created.json();

    const tree = await app.inject({ method: 'GET', url: `/api/projects/${project.id}/tree` });
    expect(tree.json().some((n: { name: string }) => n.name === 'hello.txt')).toBe(true);

    const file = await app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/file?path=hello.txt`,
    });
    expect(file.json().content).toContain('hi from haven');
  });

  it('rejects paths that are not directories', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'bad', path: path.join(repoDir, 'does-not-exist') },
    });
    expect(res.statusCode).toBe(400);
  });

  it('refuses to read outside the project root', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'guarded', path: repoDir },
    });
    const project = created.json();
    const res = await app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/file?path=${encodeURIComponent('../../etc/passwd')}`,
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('filesystem browsing (folder picker)', () => {
  it('lists only directories one level at a time', async () => {
    fs.mkdirSync(path.join(repoDir, 'sub'), { recursive: true });
    const res = await app.inject({
      method: 'GET',
      url: `/api/fs/dirs?path=${encodeURIComponent(repoDir)}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.path).toBe(repoDir);
    expect(body.dirs.some((d: { name: string }) => d.name === 'sub')).toBe(true);
    // hello.txt is a file — must not appear in a directory listing
    expect(body.dirs.some((d: { name: string }) => d.name === 'hello.txt')).toBe(false);
  });

  it('rejects paths that are not directories', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/fs/dirs?path=${encodeURIComponent(path.join(repoDir, 'hello.txt'))}`,
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('sessions', () => {
  it('creates a session and lists it with messages', async () => {
    const proj = (
      await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { name: 'sess', path: repoDir },
      })
    ).json();
    const created = await app.inject({
      method: 'POST',
      url: '/api/sessions',
      payload: { projectId: proj.id, title: 'first' },
    });
    expect(created.statusCode).toBe(200);
    const session = created.json();
    expect(session.engine).toBe('native');

    const fetched = await app.inject({ method: 'GET', url: `/api/sessions/${session.id}` });
    expect(fetched.json().messages).toEqual([]);
  });
});
