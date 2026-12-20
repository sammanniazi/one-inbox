import { defineConfig } from 'drizzle-kit';

// Only `generate` is used, which needs no connection. Migrations are applied by src/db/migrate.ts.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
});
