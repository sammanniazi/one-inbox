import { createParamDecorator, ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { readCookie, SESSION_COOKIE, verifySession, type SessionUser } from './session.js';

type AuthedRequest = Request & { user?: SessionUser };

/** The signed-in user behind a request's cookie or Bearer token, or null. */
export async function sessionFrom(headers: { authorization?: string; cookie?: string }): Promise<SessionUser | null> {
  const bearer = headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const token = bearer ?? readCookie(headers.cookie, SESSION_COOKIE);
  return token ? verifySession(token) : null;
}

/** Requires a valid staff session (cookie from the web app, or a Bearer token). */
@Injectable()
export class AuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const user = await sessionFrom(request.headers);
    if (!user) throw new UnauthorizedException('Please sign in');
    request.user = user;
    return true;
  }
}

/** Only the clerk (role ADMIN), who belongs to no department. Goes after AuthGuard, which finds the user. */
@Injectable()
export class ClerkGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<AuthedRequest>();
    if (!user || user.department) throw new ForbiddenException('Only the clerk can do this');
    return true;
  }
}

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): SessionUser => {
  const user = context.switchToHttp().getRequest<AuthedRequest>().user;
  if (!user) throw new UnauthorizedException();
  return user;
});
