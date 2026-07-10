import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config';
import * as schema from './schema';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Open (or create) the SQLite database and bring it up to date.
 * Committed migration files in apps/server/drizzle are the source of truth —
 * not the database file, which is gitignored.
 */
export function createDb(dbPath = config.dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL'); // sane concurrency default for SQLite
  const db = drizzle(sqlite, { schema });

  const migrationsFolder = path.resolve(__dirname, '../../drizzle');
  if (fs.existsSync(migrationsFolder)) {
    migrate(db, { migrationsFolder });
  }
  return db;
}

export type Db = ReturnType<typeof createDb>;
export { schema };
