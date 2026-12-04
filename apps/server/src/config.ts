import dotenv from 'dotenv';
import path from 'node:path';

// Load apps/server/.env first (if present), then fall back to the repo-root
// .env — so one .env at the root serves the whole monorepo.
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

/**
 * All environment access lives here so the rest of the codebase never touches
 * process.env directly (and never accidentally logs a secret).
 */
export const config = {
  port: Number(process.env.PORT ?? 3001),
  /** "file:./data/haven.db" → absolute path for better-sqlite3 */
  dbPath: path.resolve(
    (process.env.DATABASE_URL ?? 'file:./data/haven.db').replace(/^file:/, ''),
  ),
  openrouterApiKey: process.env.OPENROUTER_API_KEY ?? '',
  betterAuthUrl: process.env.BETTER_AUTH_URL ?? 'http://localhost:3001',
  /**
   * Extra addresses you open Haven from, e.g. your Tailscale HTTPS name
   * (https://my-pc.tail1234.ts.net). Comma-separated. Sign-in only accepts
   * requests from these + localhost (CSRF protection). See docs/REMOTE-ACCESS.md.
   */
  publicUrls: parseUrlList(process.env.HAVEN_PUBLIC_URL ?? ''),
  betterAuthSecret:
    process.env.BETTER_AUTH_SECRET ??
    // dev fallback so a fresh clone boots; anything real must set its own
    (console.warn('[haven] BETTER_AUTH_SECRET not set — using an insecure dev secret'),
    'haven-dev-secret-do-not-use-in-production'),
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
  githubClientId: process.env.GITHUB_CLIENT_ID ?? '',
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET ?? '',
  /** M3 rule: one hardcoded default model via OpenRouter; M5 makes this a picker. */
  defaultModel: process.env.DEFAULT_MODEL ?? 'anthropic/claude-sonnet-4.5',
  githubToken: process.env.GITHUB_TOKEN ?? '',
  /** M4 voice dictation: see services/transcribe.ts for how a provider is picked */
  transcribe: {
    provider: process.env.TRANSCRIBE_PROVIDER ?? '',
    openaiApiKey: process.env.OPENAI_API_KEY ?? '',
    groqApiKey: process.env.GROQ_API_KEY ?? '',
    model: process.env.TRANSCRIBE_MODEL ?? '',
    baseUrl: process.env.TRANSCRIBE_BASE_URL ?? '',
  },
};

/** "https://a.ts.net/, https://b" → ["https://a.ts.net", "https://b"] (origins only, junk dropped) */
export function parseUrlList(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const s = part.trim();
    if (!s) continue;
    try {
      out.push(new URL(s).origin);
    } catch {
      console.warn(`[haven] ignoring HAVEN_PUBLIC_URL entry that isn't a URL: ${s}`);
    }
  }
  return out;
}

export function hasModelKey(): boolean {
  return config.openrouterApiKey.length > 0;
}
