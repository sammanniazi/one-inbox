import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { Department, StaffRole } from '@one-inbox/shared';
import { jwtVerify, SignJWT } from 'jose';

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: StaffRole;
  /** Null for admins, who see every department. */
  department: Department | null;
}

export const SESSION_COOKIE = 'oi_session';
export const SESSION_HOURS = 12;

let secret: Uint8Array | null = null;
function key(): Uint8Array {
  if (secret) return secret;
  const configured = process.env.SESSION_SECRET?.trim();
  if (!configured && process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET must be set in production');
  if (!configured) new Logger('Session').warn('SESSION_SECRET not set: using a random one, so sessions end on restart.');
  secret = new TextEncoder().encode(configured || randomBytes(32).toString('hex'));
  return secret;
}

export function signSession(user: SessionUser): Promise<string> {
  return new SignJWT({ email: user.email, name: user.name, role: user.role, department: user.department })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key());
}

export async function verifySession(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    return {
      id: Number(payload.sub),
      email: String(payload.email),
      name: String(payload.name),
      role: payload.role as StaffRole,
      department: (payload.department as Department | null) ?? null,
    };
  } catch {
    return null;
  }
}

export function readCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k !== name) continue;
    try {
      return decodeURIComponent(v.join('='));
    } catch {
      return null;
    }
  }
  return null;
}
