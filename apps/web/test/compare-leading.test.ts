import { describe, expect, it } from 'vitest';
import { foldedCount, leadingCount } from '../src/compare/leading.js';

describe('foldedCount', () => {
  it('folds the countries past the first ones', () => {
    expect(foldedCount(18, false)).toBe(18 - leadingCount);
    expect(foldedCount(leadingCount + 3, false)).toBe(3);
  });

  it.each([0, leadingCount, leadingCount + 2])('folds nothing in a list of %i', (length) => {
    expect(foldedCount(length, false)).toBe(0);
  });

  it('shows every match of a filter', () => {
    expect(foldedCount(18, true)).toBe(0);
  });
});
