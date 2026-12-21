/** The ten digits after 0 or +92, so every way of writing a number compares equal. */
const key = (phone: string) => phone.replaceAll(/\D/g, '').slice(-10);

/**
 * Whether a chat may enter the inbox. WHATSAPP_ONLY_FROM lists the numbers to accept, separated by commas;
 * empty accepts everyone. When it is set, a chat whose number WhatsApp hides is refused too.
 */
export function isAllowedSender(phone: string | null, setting = process.env.WHATSAPP_ONLY_FROM): boolean {
  const allowed = (setting ?? '').split(',').map(key).filter(Boolean);
  return allowed.length === 0 || (phone !== null && allowed.includes(key(phone)));
}
