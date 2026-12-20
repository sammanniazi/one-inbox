import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { withDatabase } from './connect.js';
import { MIGRATIONS_FOLDER } from './paths.js';

// A direct (unpooled) URL is safer for DDL on Neon; falls back to the normal one.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

await withDatabase(url, (db) => migrate(db, { migrationsFolder: MIGRATIONS_FOLDER }));
console.log('Migrations applied.');
