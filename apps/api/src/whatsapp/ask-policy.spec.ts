import { reasonToHold, revealsData, type AskInput } from './ask-policy.js';

const now = new Date('2026-12-21T10:00:00Z');
const input: AskInput = {
  question: 'Client ka naam aur phone number bata dein?', autoAsk: true, suspicious: false, askedInThread: 0, askedToday: 0,
  receivedAt: now, now, senderText: 'Plot A-118 book kar dein, 44 lac', lookups: [],
};
const owner = [{ output: { result: 'found', owners: [{ id: 4, name: 'Bilal Ahmed' }] } }];

describe('reasonToHold', () => {
  it('lets an ordinary question go', () => expect(reasonToHold(input)).toBeNull());

  it.each([
    [{ suspicious: true }, 'POSSIBLE_ATTACK'],
    [{ autoAsk: false }, 'AUTO_OFF'],
    [{ receivedAt: new Date('2026-12-19T10:00:00Z') }, 'TOO_OLD'],
    [{ askedInThread: 2 }, 'ASKED_ENOUGH'],
    [{ askedToday: 6 }, 'DAILY_LIMIT'],
    [{ question: 'Aap ke 250,000 baqi hain, kab denge?' }, 'REVEALS_DATA'],
  ] as const)('holds %j', (change, reason) => expect(reasonToHold({ ...input, ...change })).toBe(reason));
});

describe('revealsData', () => {
  it.each([
    ['repeats the plot and price they gave', 'A-118 ki 44 lac price theek hai?', 'A-118, 44 lac', [], false],
    ['gives an amount from our records', 'Your dues are 12 lac, when will you pay?', 'dues for A-118?', [], true],
    ['suggests another plot', 'A-118 is sold. Is B-117 fine?', 'book A-118', [], true],
    ['names the owner we have', 'Is Bilal Ahmed the owner of A-118?', 'A-118 transfer', owner, true],
    ['repeats a name they gave', 'Is Bilal Ahmed the owner of A-118?', 'A-118, owner Bilal Ahmed', owner, false],
    ['counts digits written in Urdu', 'کیا پلاٹ A-118 درست ہے؟', 'پلاٹ A-۱۱۸', [], false],
    ['cannot check a name in Urdu script', 'کیا مالک بلال احمد ہیں؟', 'A-118 transfer', owner, true],
    ['leaves small numbers alone', 'Which of the 2 plots?', 'mere plots', [], false],
  ])('%s', (_name, question, said, lookups, expected) => expect(revealsData(question, said, lookups)).toBe(expected));
});
