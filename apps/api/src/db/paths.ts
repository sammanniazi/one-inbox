import { join } from 'node:path';

/** `apps/api/drizzle`, resolved the same way from `src/db` and the compiled `dist/db`. */
export const MIGRATIONS_FOLDER = join(import.meta.dirname, '..', '..', 'drizzle');
