import { CopilotRuntime, type CopilotRuntimeOptions } from '@copilotkit/runtime/v2';
import { createCopilotNodeListener } from '@copilotkit/runtime/v2/node';
import {
  BadRequestException, Controller, Inject, NotFoundException, Param, Post, Get, Req, Res, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { FileInterceptor } from '@nestjs/platform-express';
import { COPILOT_AGENT_ID } from '@one-inbox/shared';
import type { Request, Response } from 'express';
import type { LlmClient } from '../agent/llm.js';
import { LLM } from '../ai/ai.module.js';
import { ClerkGuard, AuthGuard, CurrentUser, sessionFrom } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.js';
import { RateLimiter } from '../common/rate-limit.js';
import type { Database } from '../db/database.js';
import { DraftsService } from '../drafts/drafts.service.js';
import { AUDIO_TYPES, IMAGE_TYPES, InboxService, MAX_UPLOAD_BYTES } from '../inbox/inbox.service.js';
import { StorageService } from '../storage/storage.service.js';
import { CopilotAgent } from './copilot-agent.js';
import { readUpload, signUpload } from './upload-token.js';

type Upload = { buffer: Buffer; originalname: string; mimetype: string; size: number };

/** CopilotKit's runtime inside Nest: for the clerk only, with the same session as every other route. */
@Controller()
@UseGuards(AuthGuard, ClerkGuard)
export class CopilotController {
  private readonly limiter = new RateLimiter(20, 60_000);
  private readonly listener: ReturnType<typeof createCopilotNodeListener>;

  constructor(
    @InjectDrizzle() db: Database,
    @Inject(LLM) llm: LlmClient,
    @Inject(DraftsService) drafts: DraftsService,
    @Inject(InboxService) inbox: InboxService,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {
    // CopilotKit sends usage telemetry unless told not to; nothing from this inbox should leave it.
    process.env.COPILOTKIT_TELEMETRY_DISABLED = 'true';
    const userOf = async (request: globalThis.Request) => {
      const user = await sessionFrom(Object.fromEntries(request.headers));
      if (!user) throw new Error('Not signed in'); // AuthGuard has already checked
      return user;
    };
    const options: CopilotRuntimeOptions = {
      agents: async ({ request }) => ({ [COPILOT_AGENT_ID]: new CopilotAgent({ db, llm, drafts, inbox }, await userOf(request)) }),
      // Chat threads belong to the staff member who started them.
      identifyUser: async (request) => {
        const user = await userOf(request);
        return { id: String(user.id), name: user.name, email: user.email };
      },
    };
    this.listener = createCopilotNodeListener({
      runtime: new CopilotRuntime(options),
      basePath: '/copilotkit',
      // Without no-transform the web app's proxy gzips the stream, which holds every event back until the end.
      hooks: { onResponse: ({ response }) => response.headers.set('Cache-Control', 'no-cache, no-transform') },
    });
  }

  // Only the runtime routes the chat uses. The rest (thread lists, debug events) would show other users' chats.
  @Get('copilotkit/info')
  async info(@Req() req: Request, @Res() res: Response) {
    await this.listener(req, res);
  }

  @Post('copilotkit/agent/:agent/run')
  async run(@CurrentUser() user: SessionUser, @Req() req: Request, @Res() res: Response) {
    this.limiter.check(`user:${user.id}`);
    await this.listener(req, res);
  }

  @Post('copilotkit/agent/:agent/stop/:thread')
  async stop(@Req() req: Request, @Res() res: Response) {
    await this.listener(req, res);
  }

  /** Keeps a voice note or photo until the chat message is sent, and returns a link only this user can use. */
  @Post('copilot/uploads')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() user: SessionUser, @UploadedFile() file?: Upload) {
    this.limiter.check(`upload:${user.id}`);
    if (!file || file.size === 0) throw new BadRequestException('Send a voice note or a photo');
    // Recorders add the codec ("audio/webm;codecs=opus").
    const mimeType = file.mimetype.toLowerCase().split(';')[0].trim();
    if (![...AUDIO_TYPES, ...IMAGE_TYPES].includes(mimeType)) throw new BadRequestException('Only voice notes and photos can be attached');
    const { key, sha256 } = await this.storage.save(file.buffer, file.originalname);
    const url = await signUpload({ key, sha256, sizeBytes: file.size, fileName: file.originalname.slice(0, 200), mimeType, userId: user.id });
    return { url, mimeType };
  }

  @Get('copilot/uploads/:token')
  async uploaded(@CurrentUser() user: SessionUser, @Param('token') token: string, @Res() res: Response) {
    const upload = await readUpload(token, user.id);
    if (!upload) throw new NotFoundException('Attachment not found');
    res.setHeader('Content-Type', upload.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; media-src 'self'; img-src 'self'; sandbox");
    // Asked for again each time (a 304 when unchanged), so a copy is no use after signing out.
    res.setHeader('Cache-Control', 'private, no-cache');
    res.send(await this.storage.read(upload.key));
  }
}
