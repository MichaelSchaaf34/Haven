import { describe, expect, it } from 'vitest';
import { ModelResolutionError, resolveEndpoint, slugFallback } from './providers';

const env = {
  OPENROUTER_API_KEY: 'or-key',
  OPENAI_API_KEY: 'oa-key',
  MY_PROXY_KEY: 'px-key',
} as NodeJS.ProcessEnv;

describe('resolveEndpoint', () => {
  it('routes openrouter profiles to openrouter with the env key', () => {
    const r = resolveEndpoint(slugFallback('deepseek/deepseek-chat-v4'), env);
    expect(r.baseUrl).toBe('https://openrouter.ai/api/v1');
    expect(r.apiKey).toBe('or-key');
    expect(r.isOpenRouter).toBe(true);
  });

  it('ollama needs no key and appends /v1', () => {
    const r = resolveEndpoint(
      { provider: 'ollama', baseUrl: 'http://localhost:11434/', apiKeyRef: null, modelName: 'qwen3' },
      env,
    );
    expect(r.baseUrl).toBe('http://localhost:11434/v1');
    expect(r.apiKey).toBe('');
  });

  it('custom providers use their own base URL and env-named key', () => {
    const r = resolveEndpoint(
      {
        provider: 'custom',
        baseUrl: 'https://my-proxy.dev/v1',
        apiKeyRef: 'MY_PROXY_KEY',
        modelName: 'x',
      },
      env,
    );
    expect(r.apiKey).toBe('px-key');
    expect(r.baseUrl).toBe('https://my-proxy.dev/v1');
  });

  it('fails loudly when a required key is missing', () => {
    expect(() =>
      resolveEndpoint(
        { provider: 'anthropic', baseUrl: null, apiKeyRef: null, modelName: 'claude' },
        env,
      ),
    ).toThrow(ModelResolutionError);
  });

  it('custom without base URL is rejected', () => {
    expect(() =>
      resolveEndpoint(
        { provider: 'custom', baseUrl: null, apiKeyRef: null, modelName: 'x' },
        env,
      ),
    ).toThrow(/base URL/);
  });
});
