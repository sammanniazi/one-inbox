import { describe, expect, it } from 'vitest';
import { normalizePhone } from './index.js';

describe('normalizePhone', () => {
  it.each([
    '0321-4455667', '03214455667', '0321 4455667', '+92 321 4455667', '+92-321-445-5667',
    '00923214455667', '923214455667', '3214455667', '+92 (0)321 4455667',
    '۰۳۲۱-۴۴۵۵۶۶۷', '٠٣٢١٤٤٥٥٦٦٧',
  ])('reads %j', (input) => expect(normalizePhone(input)).toBe('0321-4455667'));

  it.each(['', '4455667', '0321-445566', '0321-44556677', '042-35761234', '0321-4455667 or 0300-1234567', 'abc'])(
    'does not guess from %j', (input) => expect(normalizePhone(input)).toBeNull(),
  );
});
