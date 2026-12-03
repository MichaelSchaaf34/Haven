/**
 * Speech-to-text for voice dictation (M4).
 *
 * Same shape as the agent engines: one small interface, swappable providers,
 * and the rest of the app never knows which one ran. API keys stay on the
 * server: the phone or browser only ever uploads audio to Haven itself.
 *
 * Both providers speak the same OpenAI "audio/transcriptions" API, so a single
 * class covers OpenAI, Groq, and any OpenAI-compatible server (e.g. a local
 * faster-whisper server later, see FUTURE.md) by changing baseUrl + model.
 */

export interface TranscribeInput {
  audio: Buffer;
  mimeType: string;
  /** vocabulary hint: names from the codebase the model should expect to hear */
  prompt?: string;
  language?: string;
}

export interface Transcriber {
  readonly provider: string;
  readonly model: string;
  transcribe(input: TranscribeInput): Promise<string>;
}

/** Thrown with a message that is safe to show the user (never contains a key). */
export class TranscribeError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
    this.name = 'TranscribeError';
  }
}

export const PROVIDER_DEFAULTS = {
  // Accuracy first (Michael's call): OpenAI's GPT-4o-based transcriber scores
  // a lower word-error rate than the original whisper-1, and is still a
  // Whisper-style API. Set TRANSCRIBE_MODEL=whisper-1 to use classic Whisper.
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-transcribe' },
  // Backup: Groq runs open Whisper large-v3 (the full model, not -turbo,
  // because accuracy matters more than speed here). Very fast.
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3' },
} as const;

export type ProviderName = keyof typeof PROVIDER_DEFAULTS;

/** Browsers record webm (Chrome/Edge/Firefox) or mp4/AAC (Safari, iOS). The
 *  API sniffs format from the file extension, so the name has to match. */
export function extensionFor(mimeType: string): string {
  const base = mimeType.split(';')[0].trim().toLowerCase();
  const map: Record<string, string> = {
    'audio/webm': 'webm',
    'video/webm': 'webm',
    'audio/mp4': 'mp4',
    'video/mp4': 'mp4',
    'audio/x-m4a': 'm4a',
    'audio/m4a': 'm4a',
    'audio/aac': 'm4a',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/mpeg': 'mp3',
  };
  return map[base] ?? 'webm';
}

export class OpenAICompatibleTranscriber implements Transcriber {
  constructor(
    readonly provider: string,
    readonly model: string,
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async transcribe({ audio, mimeType, prompt, language }: TranscribeInput): Promise<string> {
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(audio)], { type: mimeType }),
      `dictation.${extensionFor(mimeType)}`,
    );
    form.append('model', this.model);
    form.append('response_format', 'json');
    if (prompt) form.append('prompt', prompt);
    if (language) form.append('language', language);

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}` },
        body: form,
      });
    } catch {
      throw new TranscribeError(`could not reach ${this.provider} for transcription`);
    }

    if (!res.ok) {
      // Surface the provider's own message (e.g. "invalid audio") but never the
      // request, which carries the key in its headers.
      let detail = res.statusText;
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        if (body.error?.message) detail = body.error.message;
      } catch {
        /* keep statusText */
      }
      const status = res.status === 401 || res.status === 403 ? 502 : res.status >= 500 ? 502 : 400;
      throw new TranscribeError(`${this.provider} transcription failed (${res.status}): ${detail}`, status);
    }

    const body = (await res.json()) as { text?: unknown };
    if (typeof body.text !== 'string') {
      throw new TranscribeError(`${this.provider} returned no text`);
    }
    return body.text.trim();
  }
}

export interface TranscribeEnv {
  provider: string; // "openai" | "groq" | "" (auto)
  openaiApiKey: string;
  groqApiKey: string;
  model: string; // override, "" = provider default
  baseUrl: string; // override, "" = provider default
}

/**
 * Pick the provider:
 *  1. TRANSCRIBE_PROVIDER if it's set AND has a key
 *  2. otherwise OpenAI if its key exists (accuracy first), then Groq
 *  3. otherwise null, and the API answers 503 with a "add a key" message
 */
export function createTranscriber(
  env: TranscribeEnv,
  fetchImpl: typeof fetch = fetch,
): Transcriber | null {
  const keys: Record<ProviderName, string> = { openai: env.openaiApiKey, groq: env.groqApiKey };
  const wanted = env.provider.trim().toLowerCase();
  const order: ProviderName[] =
    wanted === 'groq' ? ['groq', 'openai'] : ['openai', 'groq'];
  const chosen = order.find((p) => keys[p].length > 0);
  if (!chosen) return null;
  const defaults = PROVIDER_DEFAULTS[chosen];
  // overrides only apply to the provider you asked for, so a fallback to the
  // other provider never sends it a model name it doesn't have
  const useOverrides = chosen === wanted || wanted === '';
  return new OpenAICompatibleTranscriber(
    chosen,
    (useOverrides && env.model) || defaults.model,
    (useOverrides && env.baseUrl) || defaults.baseUrl,
    keys[chosen],
    fetchImpl,
  );
}
