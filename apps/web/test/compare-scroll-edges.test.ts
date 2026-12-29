import { describe, expect, it } from 'vitest';
import { scrollEdges } from '../src/compare/scroll-edges.js';

describe('what a sideways scroll hides', () => {
  it.each([
    ['everything fits', 0, 800, 800, { overflows: false, before: false, after: false }],
    ['a rounding pixel over', 0, 800, 801, { overflows: false, before: false, after: false }],
    ['at the start', 0, 800, 2000, { overflows: true, before: false, after: true }],
    ['in the middle', 500, 800, 2000, { overflows: true, before: true, after: true }],
    [
      'at the end, a fraction short',
      1199.5,
      800,
      2000,
      { overflows: true, before: true, after: false },
    ],
  ])('%s', (_case, scrollLeft, clientWidth, scrollWidth, edges) => {
    expect(scrollEdges({ scrollLeft, clientWidth, scrollWidth })).toEqual(edges);
  });
});
