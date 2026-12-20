import { describe, expect, it } from 'vitest';
import { FindPlotInput, normalizePlotCode } from './index.js';

describe('normalizePlotCode', () => {
  it.each([
    ['A-118', 'A-118'],
    ['a118', 'A-118'],
    [' A 118 ', 'A-118'],
    ['Plot A-118', 'A-118'],
    ['plot no. b - 117', 'B-117'],
  ])('reads %j as %s', (input, expected) => {
    expect(normalizePlotCode(input)).toBe(expected);
  });

  it.each(['118', 'A-', 'AB-118', 'A-11845', 'A-118 or A-119', ''])('does not guess from %j', (input) => {
    expect(normalizePlotCode(input)).toBeNull();
  });
});

describe('FindPlotInput', () => {
  const input = (value: object) =>
    FindPlotInput.safeParse({ code: null, block: null, size_marla: null, ...value }).success;

  it('accepts a code, or a block with a size', () => {
    expect(input({ code: 'A-118' })).toBe(true);
    expect(input({ block: 'D', size_marla: 10 })).toBe(true);
  });

  it.each([[{}], [{ block: 'D' }], [{ size_marla: 10 }], [{ code: '  ' }], [{ block: 'D', size_marla: 0 }]])(
    'rejects %j', (value) => expect(input(value)).toBe(false),
  );
});
