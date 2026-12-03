import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app';
import { createDb } from './db/client';
import type { Transcriber, TranscribeInput } from './services/transcribe';

/** Records what the route handed the provider, returns canned text. */
const fake = {
  provider: 'fake',
  model: 'fake-whisper',
  transcribe: vi.fn(async (_input: TranscribeInput) => 'refactor refreshGit please'),
} satisfies Transcriber;

let app: Awaited<ReturnType<typeof buildApp>>;
let noKeyApp: Awaited<ReturnType<typeof buildApp>>;
let repoDir: string;
let lastOtp = '';

async function signIn(a: typeof app, email: string): Promise<string> {
  await a.inject({
    method: 'POST',
    url: '/api/auth/email-otp/send-verification-otp',
    payload: { email, type: 'sign-in' },
  });
  const verify = await a.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email-otp',
    payload: { email, otp: lastOtp },
  });
  const setCookie = verify.headers['set-cookie'];
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie ?? ''];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

const audio = Buffer.alloc(4096, 7); // stands in for a webm recording

beforeAll(async () => {
  const sink = (_e: string, otp: string) => (lastOtp = otp);
  app = await buildApp({ db: createDb(':memory:'), otpSink: sink, transcriber: fake });
  noKeyApp = await buildApp({ db: createDb(':memory:'), otpSink: sink, transcriber: null });
  repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'haven-voice-'));
  fs.writeFileSync(path.join(repoDir, 'gitPanel.ts'), 'export function refreshGit() {}\n');
});

afterAll(async () => {
  await app.close();
  await noKeyApp.close();
  fs.rmSync(repoDir, { recursive: true, force: true });
});

describe('POST /api/transcribe', () => {
  it('requires a session like every other route', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/transcribe',
      headers: { 'content-type': 'audio/webm' },
      payload: audio,
    });
    expect(res.statusCode).toBe(401);
  });

  it('transcribes audio and sends the project vocabulary as the hint', async () => {
    const cookie = await signIn(app, 'voice@haven.test');
    const project = (
      await app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: { cookie },
        payload: { name: 'haven', path: repoDir },
      })
    ).json();

    const res = await app.inject({
      method: 'POST',
      url: `/api/transcribe?projectId=${project.id}&activeFile=gitPanel.ts`,
      headers: { cookie, 'content-type': 'audio/webm;codecs=opus' },
      payload: audio,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ text: 'refactor refreshGit please', provider: 'fake', model: 'fake-whisper' });

    const input = fake.transcribe.mock.calls.at(-1)![0];
    expect(input.mimeType).toBe('audio/webm;codecs=opus');
    expect(input.audio.length).toBe(audio.length);
    expect(input.prompt).toContain('refreshGit');
    expect(input.prompt).toContain('gitPanel');
  });

  it('accepts Safari/iPhone mp4 audio', async () => {
    const cookie = await signIn(app, 'voice@haven.test');
    const res = await app.inject({
      method: 'POST',
      url: '/api/transcribe',
      headers: { cookie, 'content-type': 'audio/mp4' },
      payload: audio,
    });
    expect(res.statusCode).toBe(200);
  });

  it('rejects a recording that is too short to be speech', async () => {
    const cookie = await signIn(app, 'voice@haven.test');
    const res = await app.inject({
      method: 'POST',
      url: '/api/transcribe',
      headers: { cookie, 'content-type': 'audio/webm' },
      payload: Buffer.alloc(100),
    });
    expect(res.statusCode).toBe(400);
  });

  it('answers 503 with setup instructions when no key is configured', async () => {
    const cookie = await signIn(noKeyApp, 'voice@haven.test');
    const res = await noKeyApp.inject({
      method: 'POST',
      url: '/api/transcribe',
      headers: { cookie, 'content-type': 'audio/webm' },
      payload: audio,
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toContain('OPENAI_API_KEY');
  });
});
