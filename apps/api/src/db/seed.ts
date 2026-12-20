import { withDatabase } from './connect.js';
import { seedDatabase } from './seed/seed-database.js';

const counts = await withDatabase(process.env.DATABASE_URL, (db) =>
  seedDatabase(db, { password: process.env.SEED_USER_PASSWORD ?? '' }),
);
console.table(counts);
