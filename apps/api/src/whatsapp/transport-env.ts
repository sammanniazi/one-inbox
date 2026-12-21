import { join, resolve } from 'node:path';
import { type ChatTransport, DisabledTransport } from './transport.js';

/** Baileys is loaded only when WhatsApp is switched on, so other deployments do not carry it. */
export async function transportFromEnv(): Promise<ChatTransport> {
  if (process.env.WHATSAPP_ENABLED?.trim().toLowerCase() !== 'true') return new DisabledTransport();
  const { BaileysTransport } = await import('./baileys-transport.js');
  return new BaileysTransport(resolve(process.env.WHATSAPP_AUTH_DIR || join(import.meta.dirname, '..', '..', '..', '..', '.whatsapp')));
}
