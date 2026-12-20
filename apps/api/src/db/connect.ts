import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema/index.js';

/** One-off connection for the migrate and seed scripts. The app uses DrizzleModule. */
export async function withDatabase<T>(
  url: string | undefined,
  run: (db: ReturnType<typeof createDb>) => Promise<T>,
): Promise<T> {
  if (!url) throw new Error('DATABASE_URL is not set. Add it to .env (see .env.example).');
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    return await run(createDb(pool));
  } finally {
    await pool.end();
  }
}

const createDb = (client: Pool) => drizzle({ client, schema });
