/** Minimal .eml reader: sender, subject and the plain-text body. Enough for intake; not a full MIME parser. */
export function parseEmail(raw: string): { from: string | null; fromName: string | null; subject: string | null; body: string } {
  const normalized = raw.replaceAll('\r\n', '\n');
  const split = normalized.indexOf('\n\n');
  const headerText = split === -1 ? normalized : normalized.slice(0, split);
  let body = split === -1 ? '' : normalized.slice(split + 2);
  const headers = new Map<string, string>();
  for (const line of headerText.replaceAll(/\n[ \t]+/g, ' ').split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) headers.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
  }
  const type = headers.get('content-type') ?? '';
  const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1];
  if (boundary) {
    const parts = body.split(`--${boundary}`);
    const plain = parts.find((part) => /content-type:\s*text\/plain/i.test(part)) ?? parts.find((part) => part.trim()) ?? '';
    const partSplit = plain.replaceAll('\r\n', '\n').indexOf('\n\n');
    body = partSplit === -1 ? plain : plain.slice(partSplit + 2);
  }
  if (/quoted-printable/i.test(headers.get('content-transfer-encoding') ?? '') || /=\n/.test(body)) {
    body = body.replaceAll(/=\n/g, '').replaceAll(/=([0-9A-F]{2})/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  }
  const from = headers.get('from') ?? null;
  const address = from ? (/<([^>]+)>/.exec(from)?.[1] ?? from) : null;
  const name = from ? (/^"?([^"<]+?)"?\s*</.exec(from)?.[1]?.trim() ?? null) : null;
  return { from: address, fromName: name, subject: headers.get('subject') ?? null, body: body.trim().replace(/--\s*$/, '').trim() };
}

export function emailAsText(email: ReturnType<typeof parseEmail>): string {
  return `${email.subject ? `Subject: ${email.subject}\n\n` : ''}${email.body}`;
}
