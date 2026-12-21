import type { ActivityStep } from './workspace.js';

/**
 * IN: WAITING (more may follow) → FILED, or IGNORED when there is nothing to file (a sticker, a location).
 * OUT: SENDING → SENT or FAILED; HELD is a question the AI did not send by itself.
 */
export const CHAT_MESSAGE_STATUSES = ['WAITING', 'FILED', 'IGNORED', 'HELD', 'SENDING', 'SENT', 'FAILED'] as const;
export type ChatMessageStatus = (typeof CHAT_MESSAGE_STATUSES)[number];

/** Why the AI left a question for staff to send. */
export const HOLD_REASONS = ['AUTO_OFF', 'POSSIBLE_ATTACK', 'ASKED_ENOUGH', 'REVEALS_DATA', 'TOO_OLD', 'DAILY_LIMIT'] as const;
export type HoldReason = (typeof HOLD_REASONS)[number];

export const WHATSAPP_STATES = ['DISABLED', 'DISCONNECTED', 'CONNECTING', 'SCAN_QR', 'CONNECTED'] as const;
export type WhatsappState = (typeof WHATSAPP_STATES)[number];

/** What the AI is doing with a message from a chat: waiting for more texts, waiting its turn, or working through its steps. */
export interface AgentWork {
  readonly phase: 'WAITING' | 'QUEUED' | 'WORKING';
  /** The inbox message, once the texts have been filed as one. */
  readonly messageId: number | null;
  readonly steps: ActivityStep[];
}
