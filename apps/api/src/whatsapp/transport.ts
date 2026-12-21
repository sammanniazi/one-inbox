import type { WhatsappState } from '@one-inbox/shared';

export interface IncomingFile {
  readonly name: string;
  readonly mime: string;
  readonly data: Buffer;
}

/** A message from a one-to-one chat, free of any library's types. */
export interface IncomingChatMessage {
  readonly id: string;
  /** Where to reply. */
  readonly address: string;
  /** 03XX-XXXXXXX, or the international number; null when WhatsApp hides it. */
  readonly phone: string | null;
  readonly name: string | null;
  /** Typed on the linked phone itself, not received from the other person. */
  readonly fromMe: boolean;
  readonly text: string | null;
  readonly file: IncomingFile | null;
  /** What was sent, when it is nothing the agent can read ("Sticker", "Video"). */
  readonly unreadable: string | null;
  readonly quotedId: string | null;
  readonly at: Date;
}

export interface TransportStatus {
  readonly state: WhatsappState;
  /** Text to show as a QR code while state is SCAN_QR. */
  readonly qr: string | null;
  /** Number of the linked phone. */
  readonly phone: string | null;
}

/** The connection to WhatsApp. Baileys today; WAHA or the official Cloud API could take its place. */
export interface ChatTransport {
  status(): TransportStatus;
  /** Connects at start if a phone was linked before. */
  resume(): Promise<void>;
  /** Starts linking a phone. The QR code then appears in status(). */
  connect(): Promise<void>;
  /** Unlinks the phone and forgets its login. */
  logout(): Promise<void>;
  /** Closes the connection but keeps the login. */
  close(): Promise<void>;
  /** Made before sending, so a message is stored before it leaves. */
  newMessageId(): string;
  send(address: string, id: string, text: string): Promise<void>;
  onMessage(handler: (message: IncomingChatMessage) => Promise<void>): void;
}

export const CHAT_TRANSPORT = Symbol('CHAT_TRANSPORT');

/** Used unless WHATSAPP_ENABLED=true, so a deployment never opens a WhatsApp connection by accident. */
export class DisabledTransport implements ChatTransport {
  status(): TransportStatus {
    return { state: 'DISABLED', qr: null, phone: null };
  }
  async resume() {}
  async close() {}
  async logout() {}
  async connect(): Promise<void> {
    throw new Error('WhatsApp is switched off. Set WHATSAPP_ENABLED=true to use it.');
  }
  newMessageId(): string {
    throw new Error('WhatsApp is switched off');
  }
  async send(): Promise<void> {
    throw new Error('WhatsApp is switched off');
  }
  onMessage() {}
}
