import { describe, expect, it, vi } from 'vitest';
import {
  createTranscriber,
  extensionFor,
  OpenAICompatibleTranscriber,
  TranscribeError,
} from './transcribe';

const env = (over: Partial<Parameters<typeof createTranscriber>[0]> = {}) => ({
  provider: '',
  openaiApiKey: '',
  groqApiKey: '',
  model: '',
  baseUrl: '',
  ...over,
});

describe('createTranscriber', () => {
  it('returns null when no key is configured', () => {
    expect(createTranscriber(env())).toBeNull();
  });
  it('prefers OpenAI (accuracy first) when both keys exist', () => {
    const t = createTranscriber(env({ openaiApiKey: 'sk-o', groqApiKey: 'gk' }))!;
    expect(t.provider).toBe('openai');
    expect(t.model).toBe('gpt-4o-transcribe');
  });
  it('honours TRANSCRIBE_PROVIDER=groq with the full large-v3 model', () => {
    const t = createTranscriber(env({ provider: 'groq', openaiApiKey: 'sk-o', groqApiKey: 'gk' }))!;
    expect(t.provider).toBe('groq');
    expect(t.model).toBe('whisper-large-v3');
  });
  it('falls back to the other provider, without carrying a model override to it', () => {
    const t = createTranscriber(env({ provider: 'groq', openaiApiKey: 'sk-o', model: 'whisper-large-v3-turbo' }))!;
    expect(t.provider).toBe('openai');
    expect(t.model).toBe('gpt-4o-transcribe');
  });
  it('applies a model override to the chosen provider', () => {
    const t = createTranscriber(env({ openaiApiKey: 'sk-o', model: 'whisper-1' }))!;
    expect(t.model).toBe('whisper-1');
  });
});

describe('extensionFor', () => {
  it('maps browser recording types to the extension the API sniffs', () => {
    expect(extensionFor('audio/webm;codecs=opus')).toBe('webm'); // Chrome / Edge
    expect(extensionFor('audio/mp4')).toBe('mp4'); // Safari / iPhone
    expect(extensionFor('audio/ogg; codecs=opus')).toBe('ogg');
    expect(extensionFor('application/weird')).toBe('webm');
  });
});

describe('OpenAICompatibleTranscriber', () => {
  const audio = Buffer.alloc(2048, 1);

  it('posts multipart with model, prompt and auth, and returns trimmed text', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ text: '  open useAgentSocket  ' }));
    const t = new OpenAICompatibleTranscriber('openai', 'gpt-4o-transcribe', 'https://x/v1', 'sk-secret', fetchImpl);
    const text = await t.transcribe({ audio, mimeType: 'audio/webm', prompt: 'Names: useAgentSocket.' });
    expect(text).toBe('open useAgentSocket');

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://x/v1/audio/transcriptions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-secret');
    const form = init.body as FormData;
    expect(form.get('model')).toBe('gpt-4o-transcribe');
    expect(form.get('prompt')).toBe('Names: useAgentSocket.');
    expect((form.get('file') as File).name).toBe('dictation.webm');
  });

  it('turns a provider error into a safe TranscribeError (no key in the message)', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ error: { message: 'Invalid file format.' } }, { status: 400 }),
    );
    const t = new OpenAICompatibleTranscriber('openai', 'm', 'https://x/v1', 'sk-secret', fetchImpl);
    const err = await t.transcribe({ audio, mimeType: 'audio/webm' }).catch((e) => e);
    expect(err).toBeInstanceOf(TranscribeError);
    expect(err.message).toContain('Invalid file format.');
    expect(err.message).not.toContain('sk-secret');
    expect(err.status).toBe(400);
  });

  it('reports a bad key as an upstream (502) problem, not the user’s fault', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ error: { message: 'bad key' } }, { status: 401 }));
    const t = new OpenAICompatibleTranscriber('groq', 'm', 'https://x/v1', 'k', fetchImpl);
    const err = await t.transcribe({ audio, mimeType: 'audio/mp4' }).catch((e) => e);
    expect(err.status).toBe(502);
  });

  it('handles the network being down', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const t = new OpenAICompatibleTranscriber('openai', 'm', 'https://x/v1', 'k', fetchImpl);
    await expect(t.transcribe({ audio, mimeType: 'audio/webm' })).rejects.toThrow('could not reach openai');
  });
});
