import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Data model from BLUEPRINT.md. Every meaningful table carries a userId from
 * day one so going multi-user/public later is a config change, not a rewrite.
 *
 * users / authSessions / accounts / verifications follow Better Auth's
 * generated shape (npx @better-auth/cli generate) — don't hand-tune their
 * columns or the adapter breaks. `sessions` (below) is OUR agent-session
 * table and is unrelated to auth sessions.
 */

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  // constant defaults on purpose: SQLite can't ALTER-in NOT NULL columns with
  // non-constant defaults, and Better Auth always supplies real values anyway
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`0`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`0`)
    .$onUpdate(() => new Date()),
});

export const authSessions = sqliteTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`0`),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`0`)
      .$onUpdate(() => new Date()),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [index('auth_sessions_user_id_idx').on(t.userId)],
);

export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    scope: text('scope'),
    password: text('password'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`0`),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`0`)
      .$onUpdate(() => new Date()),
  },
  (t) => [index('accounts_user_id_idx').on(t.userId)],
);

export const verifications = sqliteTable(
  'verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`0`),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`0`)
      .$onUpdate(() => new Date()),
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier)],
);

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
  /** Picker cosmetics (DESIGN.md grouped dropdown): section, subtitle, chip. */
  group: text('group_label').notNull().default('Models'),
  meta: text('meta').notNull().default(''),
  tag: text('tag', { enum: ['best', 'oss', 'closed', 'local'] }).notNull().default('closed'),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
