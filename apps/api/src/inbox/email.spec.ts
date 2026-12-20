import { emailAsText, parseEmail } from './email.js';

describe('parseEmail', () => {
  it('reads sender, subject and a multipart plain-text body', () => {
    const raw = [
      'From: "Hina Rauf" <hina@example.com>', 'Subject: Water supply', 'Content-Type: multipart/alternative; boundary="b1"', '',
      '--b1', 'Content-Type: text/plain; charset=utf-8', '', 'No water for 3 days in Block B.', '--b1',
      'Content-Type: text/html', '', '<p>No water</p>', '--b1--',
    ].join('\r\n');
    const email = parseEmail(raw);
    expect(email).toMatchObject({ from: 'hina@example.com', fromName: 'Hina Rauf', subject: 'Water supply' });
    expect(emailAsText(email)).toBe('Subject: Water supply\n\nNo water for 3 days in Block B.');
  });
  it('handles a simple email and quoted-printable soft breaks', () => {
    const email = parseEmail('From: a@b.com\nSubject: Hi\n\nPlot C-132 trans=\nfer please');
    expect(email).toMatchObject({ from: 'a@b.com', fromName: null, body: 'Plot C-132 transfer please' });
  });
});
