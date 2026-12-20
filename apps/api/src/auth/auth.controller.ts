import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { RateLimiter } from '../common/rate-limit.js';
import { parseOr400 } from '../common/validate.js';
import type { Database } from '../db/database.js';
import { staffUsers } from '../db/schema/index.js';
import { AuthGuard, CurrentUser } from './auth.guard.js';
import { SESSION_COOKIE, SESSION_HOURS, signSession, type SessionUser } from './session.js';

const LoginBody = z.strictObject({ email: z.email().max(200), password: z.string().min(1).max(200) });
// Compared against for unknown emails, so they take as long as wrong passwords.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

@Controller('auth')
export class AuthController {
  private readonly perIp = new RateLimiter(30, 60_000);
  private readonly perEmail = new RateLimiter(10, 15 * 60_000);

  constructor(@InjectDrizzle() private readonly db: Database) {}

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { email, password } = parseOr400(LoginBody, body);
    this.perIp.check(`ip:${req.ip}`);
    this.perEmail.check(`email:${email.toLowerCase()}`);
    const [user] = await this.db.select().from(staffUsers).where(eq(staffUsers.email, email.toLowerCase()));
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new UnauthorizedException('Wrong email or password');

    const session: SessionUser = { id: user.id, email: user.email, name: user.name, role: user.role, department: user.department };
    const token = await signSession(session);
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      // The web app proxies the API on its own origin, so the cookie never needs to go cross-site.
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      maxAge: SESSION_HOURS * 3_600_000,
      path: '/',
    });
    return { user: session };
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production' });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: SessionUser) {
    return { user };
  }
}
