import { normalizePhone } from '@one-inbox/shared';
import { downloadMediaMessage, getContentType, isLidUser, isPnUser, jidDecode, jidNormalizedUser, normalizeMessageContent, type WAMessage } from 'baileys';
import { AUDIO_TYPES, IMAGE_TYPES, MAX_UPLOAD_BYTES } from '../inbox/inbox.service.js';
import type { IncomingChatMessage, IncomingFile } from './transport.js';

type Download = (message: WAMessage) => Promise<Buffer>;
const download: Download = (message) => downloadMediaMessage(message, 'buffer', {});

/** Kinds that carry nothing to file and nothing to show: receipts, edits, reactions, key exchange. */
const SILENT = new Set(['protocolMessage', 'reactionMessage', 'encReactionMessage', 'senderKeyDistributionMessage', 'messageContextInfo', 'pollUpdateMessage', 'pinInChatMessage', 'keepInChatMessage']);
const LABELS: Record<string, string> = {
  stickerMessage: 'Sticker', locationMessage: 'Location', liveLocationMessage: 'Live location', contactMessage: 'Contact card',
  contactsArrayMessage: 'Contact cards', videoMessage: 'Video', documentMessage: 'Document', pollCreationMessage: 'Poll',
};

/** Turns a WhatsApp message into ours. Null for groups, status posts, channels and technical messages. */
export async function readWhatsappMessage(message: WAMessage, getFile: Download = download): Promise<IncomingChatMessage | null> {
  const { key } = message;
  const jid = key.remoteJid ?? '';
  if (!key.id || !(isPnUser(jid) || isLidUser(jid))) return null;
  const content = normalizeMessageContent(message.message);
  const kind = getContentType(content);
  if (!content || !kind || SILENT.has(kind)) return null;

  const base = {
    id: key.id,
    address: jidNormalizedUser(jid),
    phone: phoneOf(isPnUser(jid) ? jid : key.remoteJidAlt),
    // On our own messages the push name is ours, not the other person's.
    name: key.fromMe ? null : message.pushName?.trim().slice(0, 200) || null,
    fromMe: Boolean(key.fromMe),
    at: new Date(Number(message.messageTimestamp ?? Date.now() / 1000) * 1000),
  };
  const part = content[kind] as { contextInfo?: { stanzaId?: string | null } | null; caption?: string | null } | string | null | undefined;
  const text = (content.conversation ?? content.extendedTextMessage?.text ?? (typeof part === 'object' ? part?.caption : null))?.trim().slice(0, 10_000) || null;
  const quotedId = (typeof part === 'object' && part?.contextInfo?.stanzaId) || null;
  if (kind === 'conversation' || kind === 'extendedTextMessage') {
    return text ? { ...base, text, quotedId, file: null, unreadable: null } : null;
  }

  const media = content.imageMessage ?? content.audioMessage ?? content.documentMessage;
  const mime = media?.mimetype?.split(';')[0].trim().toLowerCase() ?? '';
  let file: IncomingFile | null = null;
  let unreadable = [LABELS[kind] ?? 'Message', content.documentMessage?.fileName].filter(Boolean).join(': ');
  if (media && (IMAGE_TYPES.includes(mime) || AUDIO_TYPES.includes(mime))) {
    const label = mime.startsWith('audio/') ? 'Voice note' : 'Photo';
    if (Number(media.fileLength ?? 0) > MAX_UPLOAD_BYTES) unreadable = `${label}: too large to read`;
    else {
      const data = await getFile(message).catch(() => null);
      if (data && data.length > 0 && data.length <= MAX_UPLOAD_BYTES) file = { name: content.documentMessage?.fileName?.slice(0, 200) || `${label === 'Photo' ? 'photo' : 'voice'}.${extension(mime)}`, mime, data };
      else unreadable = `${label}: could not be downloaded, ask for it again`;
    }
  }
  return { ...base, text, quotedId, file, unreadable: file ? null : unreadable };
}

const extension = (mime: string) => ({ 'image/jpeg': 'jpg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a' })[mime] ?? mime.split('/')[1].replace(/^x-/, '');

/** 923214455667@s.whatsapp.net → 0321-4455667; a foreign number stays international. */
export function phoneOf(jid: string | null | undefined): string | null {
  const user = isPnUser(jid ?? undefined) ? jidDecode(jid ?? undefined)?.user : undefined;
  return user ? (normalizePhone(user) ?? `+${user}`) : null;
}
