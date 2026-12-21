/**
 * Runs the whole API on a fresh in-memory Postgres (PGlite) with the seed data: no database
 * to install, nothing kept after it stops. Uses the real OpenAI model from .env.
 *
 *   npm run demo -w @one-inbox/api     # then `npm run dev -w @one-inbox/web`
 *
 * Every test login uses DEMO_PASSWORD (default "oneinbox-demo"). Local demo only.
 */
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { createMemoryDb } from './db/memory-db.js';
import { seedDatabase } from './db/seed/seed-database.js';

const memory = await createMemoryDb();
const counts = await seedDatabase(memory.db, { password: process.env.DEMO_PASSWORD ?? 'oneinbox-demo' });
console.log('Demo database seeded:', counts);

const module = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(getDrizzleToken())
  .useValue(memory.db)
  .compile();
const app = module.createNestApplication<NestExpressApplication>();
configureApp(app);
await app.listen(process.env.PORT ?? 4000);
console.log(`Demo API on http://localhost:${process.env.PORT ?? 4000}`);
