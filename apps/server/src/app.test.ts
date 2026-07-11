import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app';
import { createDb } from './db/client';

let app: Awaited<ReturnType<typeof buildApp>>;
let repoDir: string;
let cookie: string; // authenticated session cookie shared by the suite
let lastOtp = '';

/** Sign in for real through the email-OTP flow and return the session cookie. */
async function signIn(email: string): Promise<string> {
  const send = await app.inject({
    method: 'POST',
    url: '/api/auth/email-otp/send-verification-otp',
    payload: { email, type: 'sign-in' },
  });
  expect(send.statusCode).toBe(200);
  const verify = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email-otp',
    payload: { email, otp: lastOtp },
  });
  expect(verify.statusCode).toBe(200);
  const setCookie = verify.headers['set-cookie'];
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie ?? ''];
  // keep just the name=value pairs for replay on subsequent requests
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

beforeAll(async () => {
  // in-memory DB keeps tests isolated from the dev database; otpSink lets the
  // test read the one-time code instead of an inbox
  app = await buildApp({ db: createDb(':memory:'), otpSink: (_e, otp) => (lastOtp = otp) });
  repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'haven-app-'));
  fs.writeFileSync(path.join(repoDir, 'hello.txt'), 'hi from haven\n');
  cookie = await signIn('michael@haven.test');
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

describe('M1 auth wall', () => {
  it('rejects unauthenticated API requests with 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(res.statusCode).toBe(401);
  });

  it('accepts the same request with a session cookie', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/projects',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
  });

  it('reports the signed-in user on the session endpoint', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/get-session',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe('michael@haven.test');
  });
});

describe('projects + workspace', () => {
  it('registers a project and serves its tree and files', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: { cookie },
      payload: { name: 'demo', path: repoDir },
    });
    expect(created.statusCode).toBe(200);
    const project = created.json();

    const tree = await app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/tree`,
      headers: { cookie },
    });
    expect(tree.json().some((n: { name: string }) => n.name === 'hello.txt')).toBe(true);

    const file = await app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/file?path=hello.txt`,
      headers: { cookie },
    });
    expect(file.json().content).toContain('hi from haven');
  });

  it('rejects paths that are not directories', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: { cookie },
      payload: { name: 'bad', path: path.join(repoDir, 'does-not-exist') },
    });
    expect(res.statusCode).toBe(400);
  });

  it('refuses to read outside the project root', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: { cookie },
      payload: { name: 'guarded', path: repoDir },
    });
    const project = created.json();
    const res = await app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/file?path=${encodeURIComponent('../../etc/passwd')}`,
      headers: { cookie },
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
      headers: { cookie },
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
      headers: { cookie },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('model profiles (M5)', () => {
  it('seeds a default catalog on first fetch', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/models', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const rows = res.json();
    expect(rows.length).toBeGreaterThanOrEqual(8);
    expect(rows.some((m: { isDefault: boolean }) => m.isDefault)).toBe(true);
    expect(rows.some((m: { provider: string }) => m.provider === 'ollama')).toBe(true);
  });

  it('creates, updates and deletes a custom profile', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/models',
      headers: { cookie },
      payload: {
        provider: 'custom',
        baseUrl: 'http://localhost:1234/v1',
        apiKeyRef: 'LM_STUDIO_KEY',
        modelName: 'local-mistral',
        displayName: 'LM Studio',
        group: 'Local',
        tag: 'local',
      },
    });
    expect(created.statusCode).toBe(200);
    const profile = created.json();

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/models/${profile.id}`,
      headers: { cookie },
      payload: { ...profile, displayName: 'LM Studio (edited)' },
    });
    expect(updated.json().displayName).toBe('LM Studio (edited)');

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/models/${profile.id}`,
      headers: { cookie },
    });
    expect(deleted.json().deleted).toBe(true);
  });

  it('rejects raw secrets in apiKeyRef', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/models',
      headers: { cookie },
      payload: {
        provider: 'custom',
        baseUrl: 'http://x.dev/v1',
        apiKeyRef: 'sk-or-v1-abc123', // a raw key, not an env var name
        modelName: 'x',
        displayName: 'bad',
      },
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
        headers: { cookie },
        payload: { name: 'sess', path: repoDir },
      })
    ).json();
    const created = await app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: { cookie },
      payload: { projectId: proj.id, title: 'first' },
    });
    expect(created.statusCode).toBe(200);
    const session = created.json();
    expect(session.engine).toBe('native');

    const fetched = await app.inject({
      method: 'GET',
      url: `/api/sessions/${session.id}`,
      headers: { cookie },
    });
    expect(fetched.json().messages).toEqual([]);
  });
});
