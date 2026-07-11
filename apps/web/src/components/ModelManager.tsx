import { useState } from 'react';
import type { ModelProfile, UpsertModelProfile } from '@haven/shared';
import { api } from '../lib/api';

interface Props {
  profiles: ModelProfile[];
  onChanged: () => void; // parent refetches
  onClose: () => void;
}

const EMPTY: UpsertModelProfile = {
  provider: 'openrouter',
  baseUrl: null,
  apiKeyRef: null,
  modelName: '',
  displayName: '',
  group: 'Models',
  meta: '',
  tag: 'closed',
  isDefault: false,
};

/**
 * M5 ModelProfile CRUD. Profiles live in the DB — the picker is fed from
 * here, so adding a row makes a model available everywhere immediately.
 * apiKeyRef is an ENV VAR NAME on purpose: secrets never enter the DB.
 */
export function ModelManager({ profiles, onChanged, onClose }: Props) {
  const [editing, setEditing] = useState<ModelProfile | 'new' | null>(null);
  const [form, setForm] = useState<UpsertModelProfile>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const startEdit = (p: ModelProfile | 'new') => {
    setEditing(p);
    setError(null);
    setForm(
      p === 'new'
        ? EMPTY
        : {
            provider: p.provider,
            baseUrl: p.baseUrl,
            apiKeyRef: p.apiKeyRef,
            modelName: p.modelName,
            displayName: p.displayName,
            group: p.group,
            meta: p.meta,
            tag: p.tag,
            isDefault: p.isDefault,
          },
    );
  };

  const save = async () => {
    try {
      if (editing === 'new') await api.createModel(form);
      else if (editing) await api.updateModel(editing.id, form);
      setEditing(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'save failed');
    }
  };

  const remove = async (p: ModelProfile) => {
    try {
      await api.deleteModel(p.id);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'delete failed');
    }
  };

  const makeDefault = async (p: ModelProfile) => {
    await api.updateModel(p.id, {
      provider: p.provider,
      baseUrl: p.baseUrl,
      apiKeyRef: p.apiKeyRef,
      modelName: p.modelName,
      displayName: p.displayName,
      group: p.group,
      meta: p.meta,
      tag: p.tag,
      isDefault: true,
    });
    onChanged();
  };

  const set = <K extends keyof UpsertModelProfile>(k: K, v: UpsertModelProfile[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="picker mm" onClick={(e) => e.stopPropagation()}>
        <div className="picker-head">
          <span className="title">Models</span>
          <button className="x" onClick={onClose}>✕</button>
        </div>

        {editing === null ? (
          <>
            <div className="picker-list mm-list">
              {profiles.map((p) => (
                <div key={p.id} className="mm-row">
                  <div className="mm-main">
                    <span className="m-name">
                      {p.displayName}
                      {p.isDefault && <span className="mm-default">default</span>}
                    </span>
                    <span className="m-meta">
                      {p.provider} · {p.modelName}
                      {p.meta ? ` · ${p.meta}` : ''}
                    </span>
                  </div>
                  <span className={`m-tag ${p.tag === 'closed' ? '' : p.tag}`}>{p.tag}</span>
                  <div className="mm-actions">
                    {!p.isDefault && (
                      <button title="Make default" onClick={() => makeDefault(p)}>★</button>
                    )}
                    <button title="Edit" onClick={() => startEdit(p)}>✎</button>
                    <button title="Delete" onClick={() => remove(p)}>✕</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="picker-foot">
              <div className="sel">{profiles.length} profiles · keys stay in .env, never here</div>
              <button className="pick" onClick={() => startEdit('new')}>+ Add model</button>
            </div>
          </>
        ) : (
          <>
            <div className="mm-form">
              <label>
                Display name
                <input value={form.displayName} onChange={(e) => set('displayName', e.target.value)} placeholder="DeepSeek V4" />
              </label>
              <label>
                Provider
                <select
                  value={form.provider}
                  onChange={(e) => set('provider', e.target.value as UpsertModelProfile['provider'])}
                >
                  <option value="openrouter">openrouter (router — recommended)</option>
                  <option value="ollama">ollama (local)</option>
                  <option value="openai">openai (direct)</option>
                  <option value="anthropic">anthropic (direct)</option>
                  <option value="custom">custom (any OpenAI-compatible URL)</option>
                </select>
              </label>
              <label>
                Model name / slug
                <input value={form.modelName} onChange={(e) => set('modelName', e.target.value)} placeholder="deepseek/deepseek-chat-v4" />
              </label>
              {(form.provider === 'custom' || form.provider === 'ollama') && (
                <label>
                  Base URL
                  <input
                    value={form.baseUrl ?? ''}
                    onChange={(e) => set('baseUrl', e.target.value || null)}
                    placeholder={form.provider === 'ollama' ? 'http://localhost:11434 (default)' : 'https://host/v1'}
                  />
                </label>
              )}
              {form.provider !== 'ollama' && (
                <label>
                  API key env var <span className="mm-note">name only — the key itself stays in .env</span>
                  <input
                    value={form.apiKeyRef ?? ''}
                    onChange={(e) => set('apiKeyRef', e.target.value || null)}
                    placeholder="OPENROUTER_API_KEY (default)"
                  />
                </label>
              )}
              <div className="mm-cols">
                <label>
                  Group
                  <input value={form.group} onChange={(e) => set('group', e.target.value)} placeholder="Frontier" />
                </label>
                <label>
                  Tag
                  <select value={form.tag} onChange={(e) => set('tag', e.target.value as UpsertModelProfile['tag'])}>
                    <option value="best">best</option>
                    <option value="oss">oss</option>
                    <option value="closed">closed</option>
                    <option value="local">local</option>
                  </select>
                </label>
              </div>
              <label>
                Meta line
                <input value={form.meta} onChange={(e) => set('meta', e.target.value)} placeholder="cheap · strong code" />
              </label>
            </div>
            <div className="picker-foot">
              <button className="login-back" onClick={() => setEditing(null)}>← back</button>
              <div className="sel" />
              <button className="pick" disabled={!form.displayName || !form.modelName} onClick={save}>
                {editing === 'new' ? 'Add model' : 'Save changes'}
              </button>
            </div>
          </>
        )}
        {error && <div className="login-error" style={{ margin: '0 16px 14px' }}>{error}</div>}
      </div>
    </div>
  );
}
