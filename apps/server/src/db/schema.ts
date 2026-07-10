import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Data model from BLUEPRINT.md. Every meaningful table carries a userId from
 * day one so going multi-user/public later is a config change, not a rewrite.
 * (Better Auth's own tables — session/account/verification — arrive with M1.)
 */

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name'),
  image: text('image'),
});

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  /** Absolute path on the machine running the server. */
  path: text('path').notNull(),
  lastOpenedAt: text('last_opened_at'),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  projectId: text('project_id').notNull().references(() => projects.id),
  engine: text('engine', { enum: ['native', 'claude-code', 'codex', 'pi'] })
    .notNull()
    .default('native'),
  modelId: text('model_id').notNull(),
  title: text('title').notNull().default('untitled'),
  status: text('status', { enum: ['idle', 'running', 'done', 'error'] })
    .notNull()
    .default('idle'),
  createdAt: text('created_at').notNull(),
});

export const messages = sqliteTable('messages', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull().references(() => sessions.id),
  role: text('role', { enum: ['user', 'assistant', 'system'] }).notNull(),
  /** JSON array of MessageBlock (text / tool_use / tool_result). */
  content: text('content').notNull(),
  tokenUsage: integer('token_usage'),
  createdAt: text('created_at').notNull(),
});

export const modelProfiles = sqliteTable('model_profiles', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  provider: text('provider', {
    enum: ['openrouter', 'anthropic', 'openai', 'ollama', 'custom'],
  }).notNull(),
  baseUrl: text('base_url'),
  /** Name of the env var holding the key — never the key itself. */
  apiKeyRef: text('api_key_ref'),
  modelName: text('model_name').notNull(),
  displayName: text('display_name').notNull(),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
