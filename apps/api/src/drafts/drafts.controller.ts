import { Body, Controller, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Department } from '@one-inbox/shared';
import { z } from 'zod';
import { AuthGuard, CurrentUser } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.js';
import { idParam, parseOr400 } from '../common/validate.js';
import { DraftsService, ListQuery, UpdateBody } from './drafts.service.js';

const RejectBody = z.strictObject({ reason: z.string().trim().min(3).max(500) });
const AnswerBody = z.strictObject({ answer: z.string().trim().min(1).max(4000) });

@Controller()
@UseGuards(AuthGuard)
export class DraftsController {
  constructor(@Inject(DraftsService) private readonly drafts: DraftsService) {}

  @Get('drafts')
  list(@CurrentUser() user: SessionUser, @Query() query: unknown) {
    return this.drafts.list(user, parseOr400(ListQuery, query));
  }

  @Get('drafts/stats')
  stats(@CurrentUser() user: SessionUser) {
    return this.drafts.stats(user);
  }

  @Get('drafts/:id')
  get(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    return this.drafts.get(user, idParam(id));
  }

  @Patch('drafts/:id')
  update(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    return this.drafts.update(user, idParam(id), parseOr400(UpdateBody, body));
  }

  @Post('drafts/:id/approve')
  approve(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    return this.drafts.approve(user, idParam(id));
  }

  @Post('drafts/:id/reject')
  reject(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    return this.drafts.reject(user, idParam(id), parseOr400(RejectBody, body).reason);
  }

  @Post('drafts/:id/follow-up')
  followUp(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    return this.drafts.answerFollowUp(user, idParam(id), parseOr400(AnswerBody, body).answer);
  }

  @Get('approved')
  approved(@CurrentUser() user: SessionUser, @Query('department') department?: string) {
    return this.drafts.approved(user, department ? parseOr400(Department, department) : undefined);
  }
}
