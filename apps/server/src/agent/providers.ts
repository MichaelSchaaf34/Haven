import type { ModelProfile } from '@haven/shared';

/**
 * Resolve a model profile into a concrete OpenAI-compatible endpoint.
 *
 * Every provider Haven speaks to exposes the /chat/completions dialect:
 *   openrouter → the primary router (one key ≈ the whole model zoo)
 *   ollama     → local models, no key at all
 *   openai     → direct, optional
 *   anthropic  → direct via Anthropic's OpenAI-compatibility endpoint
 *   custom     → any base URL + env-named key (LM Studio, vLLM, proxies…)
 *
 * Keys are looked up by env-var NAME (apiKeyRef) at call time — profiles in
 * the DB never contain secrets (CLAUDE.md golden rule).
 */

export interface ResolvedEndpoint {
  baseUrl: string;
  apiKey: string; // empty string = endpoint needs no key (ollama)
  modelName: string;
  /** true when this endpoint is OpenRouter (enables attribution headers) */
  isOpenRouter: boolean;
}

const DEFAULT_KEY_ENV: Record<string, string> = {
  openrouter: 'OPENROUTER_API_KEY',
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
};

const DEFAULT_BASE_URL: Record<string, string> = {
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
};

export class ModelResolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelResolutionError';
  }
}

type ProfileLike = Pick<ModelProfile, 'provider' | 'baseUrl' | 'apiKeyRef' | 'modelName'>;

export function resolveEndpoint(
  profile: ProfileLike,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedEndpoint {
  const { provider } = profile;

  if (provider === 'ollama') {
    const base = profile.baseUrl ?? env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
    return {
      baseUrl: `${base.replace(/\/$/, '')}/v1`, // Ollama's OpenAI-compatible surface
      apiKey: '',
      modelName: profile.modelName,
      isOpenRouter: false,
    };
  }

  if (provider === 'custom') {
    if (!profile.baseUrl) {
      throw new ModelResolutionError('custom provider requires a base URL');
    }
    const keyName = profile.apiKeyRef ?? '';
    return {
      baseUrl: profile.baseUrl.replace(/\/$/, ''),
      apiKey: keyName ? (env[keyName] ?? '') : '',
      modelName: profile.modelName,
      isOpenRouter: false,
    };
  }

  const keyName = profile.apiKeyRef ?? DEFAULT_KEY_ENV[provider];
  const apiKey = env[keyName] ?? '';
  if (!apiKey) {
    throw new ModelResolutionError(
      `${keyName} is not set — add it to .env to use ${provider} models`,
    );
  }
  return {
    baseUrl: profile.baseUrl?.replace(/\/$/, '') ?? DEFAULT_BASE_URL[provider],
    apiKey,
    modelName: profile.modelName,
    isOpenRouter: provider === 'openrouter',
  };
}

/**
 * Back-compat: sessions created before M5 stored a bare OpenRouter slug in
 * modelId. Treat any unknown id as such a slug.
 */
export function slugFallback(slug: string): ProfileLike {
  return { provider: 'openrouter', baseUrl: null, apiKeyRef: null, modelName: slug };
}

/**
 * Default catalog seeded for each new user (M5: ModelProfile CRUD makes
 * every row editable, so slugs are a starting point, not a commitment).
 */
export function seedProfiles(): Array<
  Omit<ModelProfile, 'id' | 'userId'>
> {
  const or = (
    displayName: string,
    modelName: string,
    group: string,
    meta: string,
    tag: 'best' | 'oss' | 'closed' | 'local',
    isDefault = false,
  ) => ({
    provider: 'openrouter' as const,
    baseUrl: null,
    apiKeyRef: null,
    modelName,
    displayName,
    isDefault,
    group,
    meta,
    tag,
  });
  return [
    or('Claude Fable 5', 'anthropic/claude-fable-5', 'Frontier', '200k ctx · agentic', 'best', true),
    or('GPT-5.6 Sol', 'openai/gpt-5.6-sol', 'Frontier', '256k ctx', 'closed'),
    or('Gemini 3 Pro', 'google/gemini-3-pro', 'Frontier', '1M ctx', 'closed'),
    or('DeepSeek V4', 'deepseek/deepseek-chat-v4', 'Open / Chinese', 'cheap · strong code', 'oss'),
    or('Qwen3 Coder', 'qwen/qwen3-coder', 'Open / Chinese', 'fill-in-middle', 'oss'),
    or('Kimi K2.5', 'moonshotai/kimi-k2.5', 'Open / Chinese', 'long ctx', 'oss'),
    or('Claude Haiku 4.5', 'anthropic/claude-haiku-4.5', 'Fast / Cheap', 'low latency', 'closed'),
    or('GLM-5-Air', 'z-ai/glm-5-air', 'Fast / Cheap', 'bulk edits', 'oss'),
    {
      provider: 'ollama' as const,
      baseUrl: null,
      apiKeyRef: null,
      modelName: 'qwen3-coder:30b',
      displayName: 'Ollama (local)',
      isDefault: false,
      group: 'Local',
      meta: 'runs on this machine',
      tag: 'local' as const,
    },
  ];
}
