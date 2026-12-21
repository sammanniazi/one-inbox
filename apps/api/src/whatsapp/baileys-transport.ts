import { access, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import makeWASocket, { DisconnectReason, generateMessageIDV2, useMultiFileAuthState, type ConnectionState, type WASocket } from 'baileys';
import { phoneOf, readWhatsappMessage } from './baileys-message.js';
import type { ChatTransport, IncomingChatMessage, TransportStatus } from './transport.js';

type Handler = (message: IncomingChatMessage) => Promise<void>;
const REMEMBERED = 200;

/** Baileys logs message contents and keys, so its own log is dropped. We log connection changes only. */
const silent = { level: 'silent', child: () => silent, trace() {}, debug() {}, info() {}, warn() {}, error() {} };

/**
 * WhatsApp through Baileys: this process acts as a linked device of a normal WhatsApp account.
 * Unofficial, so WhatsApp may block the number. Use a spare one.
 */
export class BaileysTransport implements ChatTransport {
  private readonly logger = new Logger('WhatsApp');
  private socket: WASocket | null = null;
  private current: TransportStatus = { state: 'DISCONNECTED', qr: null, phone: null };
  private handler: Handler = async () => {};
  /** Texts sent lately: a phone that could not decrypt one asks for it again. */
  private readonly sent = new Map<string, string>();
  /** Messages are handled one at a time, so a chat keeps its order. */
  private work: Promise<void> = Promise.resolve();

  constructor(private readonly authDir: string) {}

  status() {
    return this.current;
  }

  onMessage(handler: Handler) {
    this.handler = handler;
  }

  async resume() {
    const linked = await access(join(this.authDir, 'creds.json')).then(() => true, () => false);
    if (linked) await this.connect();
  }

  async connect() {
    if (this.current.state !== 'DISCONNECTED') return;
    this.current = { state: 'CONNECTING', qr: null, phone: null };
    try {
      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
      const socket = makeWASocket({
        auth: state,
        autoConnect: false,
        logger: silent,
        browser: ['One Inbox', 'Chrome', '1.0.0'],
        // Old chats are not this system's business; only messages from now on are read.
        syncFullHistory: false,
        shouldSyncHistoryMessage: () => false,
        // The linked phone keeps getting its own notifications.
        markOnlineOnConnect: false,
        emitOwnEvents: false,
        getMessage: async (key) => {
          const text = this.sent.get(key.id ?? '');
          return text === undefined ? undefined : { conversation: text };
        },
      });
      this.socket = socket;
      socket.ev.on('creds.update', () => void saveCreds());
      socket.ev.on('connection.update', (update) => this.onConnection(socket, update));
      // "append" carries what arrived while this server was off.
      socket.ev.on('messages.upsert', ({ messages }) => {
        for (const message of messages) {
          this.work = this.work
            .then(async () => {
              const incoming = await readWhatsappMessage(message);
              if (incoming) await this.handler(incoming);
            })
            .catch((error: unknown) => this.logger.error(`Could not store a message: ${error instanceof Error ? error.message : String(error)}`));
        }
      });
      // Resolves only once a phone is linked, so it is not awaited: the QR code has to be shown first.
      socket.connect().catch(() => undefined);
    } catch (error) {
      this.current = { state: 'DISCONNECTED', qr: null, phone: null };
      throw error;
    }
  }

  async logout() {
    const socket = this.socket;
    this.socket = null;
    if (this.current.state === 'CONNECTED') await socket?.logout().catch(() => undefined);
    await socket?.destroy();
    await this.forget();
  }

  async close() {
    const socket = this.socket;
    this.socket = null;
    await socket?.destroy();
    this.current = { state: 'DISCONNECTED', qr: null, phone: null };
  }

  newMessageId() {
    return generateMessageIDV2(this.socket?.user?.id);
  }

  async send(address: string, id: string, text: string) {
    if (!this.socket || this.current.state !== 'CONNECTED') throw new Error('WhatsApp is not connected');
    this.sent.set(id, text);
    if (this.sent.size > REMEMBERED) this.sent.delete(this.sent.keys().next().value!);
    await this.socket.sendMessage(address, { text }, { messageId: id });
  }

  private onConnection(socket: WASocket, { connection, qr, lastDisconnect }: Partial<ConnectionState>) {
    if (socket !== this.socket) return; // a socket we have already let go
    if (qr) this.current = { state: 'SCAN_QR', qr, phone: null };
    if (connection === 'open') {
      this.current = { state: 'CONNECTED', qr: null, phone: phoneOf(socket.user?.id) };
      this.logger.log('Connected');
    }
    if (connection !== 'close') return;
    const code = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
    this.logger.warn(`Connection closed (${code ?? 'no code'})`);
    if (code === DisconnectReason.loggedOut) {
      this.socket = null;
      void this.forget(); // unlinked from the phone: the login is dead
      return;
    }
    // Baileys sets its status right after this event: "reconnecting" when it will try again by itself.
    setImmediate(() => {
      if (socket !== this.socket) return;
      if (socket.status === 'reconnecting' || socket.status === 'connecting') {
        this.current = { state: 'CONNECTING', qr: null, phone: null };
      } else if (socket.status !== 'open') {
        this.socket = null;
        void socket.destroy();
        this.current = { state: 'DISCONNECTED', qr: null, phone: null };
      }
    });
  }

  private async forget() {
    this.current = { state: 'DISCONNECTED', qr: null, phone: null };
    await rm(this.authDir, { recursive: true, force: true });
  }
}
