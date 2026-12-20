import { createMemoryDb } from '../../src/db/memory-db.js';

/** In-process Postgres with the real migrations applied: no Docker or network needed. */
export const createTestDb = createMemoryDb;

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;
