import { describe, expect, it } from 'vitest';
import { isGcodeCompatibleWithPrinter } from '../../utils/printer';

// The same cases as backend/tests/unit/test_named_printer_mismatch.py.
describe('isGcodeCompatibleWithPrinter', () => {
  it.each([
    ['Voron 2.4 300', 'Voron 2.4'],
    ['Creality K1 Max', 'K1'],
    ['X1C', 'X1C'],
    ['Bambu Lab X1 Carbon', 'X1C'],
    [null, 'X1C'],
    ['Voron 2.4', null],
  ])('accepts %s on %s', (slicedFor, printer) => {
    expect(isGcodeCompatibleWithPrinter(slicedFor, printer)).toBe(true);
  });

  it.each([
    ['A1', 'X1C'],
    ['X1C', 'Voron 2.4'],
    ['Creality K1 Max', 'P1S'],
  ])('refuses %s on %s', (slicedFor, printer) => {
    expect(isGcodeCompatibleWithPrinter(slicedFor, printer)).toBe(false);
  });
});
