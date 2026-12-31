import { describe, expect, it } from 'vitest';
import { leadingCount, leadingCountries } from '../src/compare/leading.js';

const ranked = (length: number) => Array.from({ length }, (_, index) => index + 1);

describe('leadingCountries', () => {
  it('folds the countries past the first ones', () => {
    const { first, rest } = leadingCountries(ranked(18), false);
    expect(first).toEqual(ranked(leadingCount));
    expect([...first, ...rest]).toEqual(ranked(18));
  });

  it.each([0, leadingCount, leadingCount + 2])('folds nothing in a list of %i', (length) => {
    expect(leadingCountries(ranked(length), false)).toEqual({ first: ranked(length), rest: [] });
  });

  it('folds from the first list worth it', () => {
    expect(leadingCountries(ranked(leadingCount + 3), false).rest).toHaveLength(3);
  });

  it('shows every match of a filter', () => {
    expect(leadingCountries(ranked(18), true).rest).toEqual([]);
  });
});
