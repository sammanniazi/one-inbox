import { Controller, Get, Inject } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { sql } from 'drizzle-orm';
import type { LlmClient } from './agent/llm.js';
import { LLM } from './ai/ai.module.js';
import type { Database } from './db/database.js';

@Controller()
export class HealthController {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(LLM) private readonly llm: LlmClient,
  ) {}

  @Get('health')
  async health() {
    let database = 'ok';
    try {
      await this.db.execute(sql`select 1`);
    } catch {
      database = 'down';
    }
    return { status: database === 'ok' ? 'ok' : 'degraded', database, model: this.llm.model, time: new Date().toISOString() };
  }
}
