import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import { sessionKey } from '../auth/session.js';

/** A file waiting in the chat composer. Signed, so the browser cannot point at someone else's file. */
const UploadClaims = z.object({
  key: z.string(),
  sha256: z.string(),
  sizeBytes: z.number(),
  fileName: z.string(),
  mimeType: z.string(),
  userId: z.number(),
});
export type ChatUpload = z.infer<typeof UploadClaims>;

const AUDIENCE = 'chat-upload';
export const UPLOAD_PATH = '/api/copilot/uploads/';

export async function signUpload(upload: ChatUpload): Promise<string> {
  const token = await new SignJWT({ ...upload }).setProtectedHeader({ alg: 'HS256' }).setAudience(AUDIENCE).setExpirationTime('12h').sign(sessionKey());
  return `${UPLOAD_PATH}${token}`;
}

/** The upload behind a chat attachment URL, or null if it is forged, expired or another user's. */
export async function readUpload(url: string, userId: number): Promise<ChatUpload | null> {
  try {
    const { payload } = await jwtVerify(url.slice(url.lastIndexOf('/') + 1), sessionKey(), { algorithms: ['HS256'], audience: AUDIENCE });
    const upload = UploadClaims.parse(payload);
    return upload.userId === userId ? upload : null;
  } catch {
    return null;
  }
}
