/**
 * The model picker catalog (DESIGN.md: grouped dropdown — Frontier /
 * Open-Chinese / Fast-Cheap). ids are OpenRouter model slugs; M5 turns this
 * into ModelProfile CRUD backed by the DB.
 */
export interface ModelInfo {
  id: string;
  name: string;
  provider: string;
  meta: string;
  tag: 'best' | 'oss' | 'closed';
}

export interface ModelGroup {
  label: string;
  models: ModelInfo[];
}

export const MODEL_GROUPS: ModelGroup[] = [
  {
    label: 'Frontier',
    models: [
      { id: 'anthropic/claude-fable-5', name: 'Claude Fable 5', provider: 'anthropic', meta: '200k ctx · agentic', tag: 'best' },
      { id: 'openai/gpt-5.6-sol', name: 'GPT-5.6 Sol', provider: 'openai', meta: '256k ctx', tag: 'closed' },
      { id: 'google/gemini-3-pro', name: 'Gemini 3 Pro', provider: 'google', meta: '1M ctx', tag: 'closed' },
    ],
  },
  {
    label: 'Open / Chinese',
    models: [
      { id: 'deepseek/deepseek-v4', name: 'DeepSeek V4', provider: 'deepseek', meta: 'cheap · strong code', tag: 'oss' },
      { id: 'qwen/qwen3-coder', name: 'Qwen3 Coder', provider: 'alibaba', meta: 'fill-in-middle', tag: 'oss' },
      { id: 'moonshotai/kimi-k2.5', name: 'Kimi K2.5', provider: 'moonshot', meta: 'long ctx', tag: 'oss' },
    ],
  },
  {
    label: 'Fast / Cheap',
    models: [
      { id: 'anthropic/claude-haiku-4.5', name: 'Claude Haiku 4.5', provider: 'anthropic', meta: 'low latency', tag: 'closed' },
      { id: 'z-ai/glm-5-air', name: 'GLM-5-Air', provider: 'zhipu', meta: 'bulk edits', tag: 'oss' },
    ],
  },
];

export const DEFAULT_MODEL = MODEL_GROUPS[0].models[0];

export function findModel(id: string): ModelInfo {
  for (const g of MODEL_GROUPS) {
    const hit = g.models.find((m) => m.id === id);
    if (hit) return hit;
  }
  return DEFAULT_MODEL;
}
