import { defineConfig } from 'drizzle-kit';

// DATABASE_URL looks like "file:./data/haven.db" (see .env.example);
// drizzle-kit wants a plain filesystem path.
const url = (process.env.DATABASE_URL ?? 'file:./data/haven.db').replace(/^file:/, '');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: { url },
});
