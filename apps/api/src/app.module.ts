import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { AiModule } from './ai/ai.module.js';
import { AuthController } from './auth/auth.controller.js';
import { CopilotController } from './copilot/copilot.controller.js';
import { DatabaseModule } from './db/database.module.js';
import { DraftsController } from './drafts/drafts.controller.js';
import { DraftsService } from './drafts/drafts.service.js';
import { HealthController } from './health.controller.js';
import { InboxService } from './inbox/inbox.service.js';
import { MessagesController } from './inbox/messages.controller.js';
import { McpController } from './mcp/mcp.controller.js';
import { StorageService } from './storage/storage.service.js';
import { ChatsController } from './whatsapp/chats.controller.js';
import { ChatsQuery } from './whatsapp/chats.query.js';
import { ChatsService } from './whatsapp/chats.service.js';
import { transportFromEnv } from './whatsapp/transport-env.js';
import { CHAT_TRANSPORT } from './whatsapp/transport.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // Real environment variables win over the repo-root .env file.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '../../.env' }),
    DatabaseModule,
    AiModule,
    // Sends nothing until OBSERVE_APP_KEY is set (`npx @nestjs/observe link`).
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'api',
    }),
  ],
  controllers: [HealthController, AuthController, DraftsController, MessagesController, McpController, CopilotController, ChatsController],
  providers: [StorageService, InboxService, DraftsService, ChatsService, ChatsQuery, { provide: CHAT_TRANSPORT, useFactory: transportFromEnv }],
})
export class AppModule {}
