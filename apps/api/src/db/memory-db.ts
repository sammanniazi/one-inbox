import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { MIGRATIONS_FOLDER } from './paths.js';
import * as schema from './schema/index.js';

/** In-process Postgres with the real migrations applied: used by tests and evals, never in production. */
export async function createMemoryDb() {
  const client = new PGlite({ extensions: { pg_trgm } });
  const db = drizzle({ client, schema });
  const runMigrations = () => migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await runMigrations();
  return { db, client, runMigrations, close: () => client.close() };
}
