import type { WAMessage } from 'baileys';
import { phoneOf, readWhatsappMessage } from './baileys-message.js';

const make = (message: object, key: object = {}) =>
  ({ key: { id: 'A1', remoteJid: '923214455667@s.whatsapp.net', fromMe: false, ...key }, message, messageTimestamp: 1_797_800_000, pushName: 'Usman' }) as unknown as WAMessage;
const file = async () => Buffer.from('data');

describe('readWhatsappMessage', () => {
  it('reads a text and the phone number', async () => {
    expect(await readWhatsappMessage(make({ conversation: ' Plot A-118 ' }))).toMatchObject({ id: 'A1', phone: '0321-4455667', name: 'Usman', text: 'Plot A-118', file: null });
  });

  it('takes the number from the alternative id when the chat uses a hidden one', async () => {
    const read = await readWhatsappMessage(make({ conversation: 'x' }, { remoteJid: '12345@lid', remoteJidAlt: '923214455667@s.whatsapp.net' }));
    expect(read).toMatchObject({ address: '12345@lid', phone: '0321-4455667' });
    expect((await readWhatsappMessage(make({ conversation: 'x' }, { remoteJid: '12345@lid' })))?.phone).toBeNull();
  });

  it('reads what a reply quotes', async () => {
    expect(await readWhatsappMessage(make({ extendedTextMessage: { text: 'ji', contextInfo: { stanzaId: 'Q9' } } }))).toMatchObject({ text: 'ji', quotedId: 'Q9' });
  });

  it('reads voice notes and photos with their caption', async () => {
    expect((await readWhatsappMessage(make({ audioMessage: { mimetype: 'audio/ogg; codecs=opus', fileLength: 10 } }), file))?.file).toMatchObject({ name: 'voice.ogg', mime: 'audio/ogg' });
    expect(await readWhatsappMessage(make({ imageMessage: { mimetype: 'image/jpeg', caption: 'slip' } }), file)).toMatchObject({ text: 'slip', file: { name: 'photo.jpg' } });
  });

  it('says so when a file cannot be read', async () => {
    const failing = async () => { throw new Error('gone'); };
    expect(await readWhatsappMessage(make({ imageMessage: { mimetype: 'image/jpeg' } }), failing)).toMatchObject({ file: null, unreadable: 'Photo: could not be downloaded, ask for it again' });
    expect(await readWhatsappMessage(make({ documentMessage: { mimetype: 'application/pdf', fileName: 'ndc.pdf' } }), file)).toMatchObject({ file: null, unreadable: 'Document: ndc.pdf' });
    expect(await readWhatsappMessage(make({ imageMessage: { mimetype: 'image/jpeg', fileLength: 99_000_000 } }), file)).toMatchObject({ unreadable: 'Photo: too large to read' });
  });

  it.each(['1234-567@g.us', 'status@broadcast', '99@newsletter'])('ignores %s', async (remoteJid) => {
    expect(await readWhatsappMessage(make({ conversation: 'x' }, { remoteJid }))).toBeNull();
  });

  it('ignores reactions and technical messages', async () => {
    expect(await readWhatsappMessage(make({ reactionMessage: { text: 'ok' } }))).toBeNull();
    expect(await readWhatsappMessage(make({ protocolMessage: { type: 0 } }))).toBeNull();
  });

  it('keeps foreign numbers international', () => expect(phoneOf('447911123456@s.whatsapp.net')).toBe('+447911123456'));
});
