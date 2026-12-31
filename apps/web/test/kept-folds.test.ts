import { afterEach, describe, expect, it } from 'vitest';
import { keptFolds } from '../src/kept-folds.js';

afterEach(() => {
  keptFolds.forget();
});

describe('keptFolds', () => {
  it('keeps each visit apart, so a new one starts over', () => {
    keptFolds.set('first', 'open', true);
    keptFolds.set('first', 'out', false);
    expect(keptFolds.of('first')).toEqual({ open: true, out: false });
    expect(keptFolds.of('second')).toEqual({});
  });

  it('forgets every visit', () => {
    keptFolds.set('first', 'open', true);
    keptFolds.forget();
    expect(keptFolds.of('first')).toEqual({});
  });
});
