import { describe, expect, it } from 'vitest';
import { centeredScroll, hiddenEdges } from '../src/patterns/scroll-row.js';

describe('hiddenEdges', () => {
  it.each([
    ['nothing while every tab fits', 0, 390, { start: false, end: false }],
    ['the end before scrolling', 0, 600, { start: false, end: true }],
    ['both edges in the middle', 100, 600, { start: true, end: true }],
    ['the start at the end', 210, 600, { start: true, end: false }],
    ['the start within a pixel of the end', 209.4, 600, { start: true, end: false }],
    ['nothing at a fraction of a pixel', 0.6, 390.6, { start: false, end: false }],
  ] as const)('reports %s', (_, scrollLeft, scrollWidth, hidden) => {
    expect(hiddenEdges({ scrollLeft, clientWidth: 390, scrollWidth })).toEqual(hidden);
  });
});

describe('centeredScroll', () => {
  it('puts the middle of the tab in the middle of the row', () => {
    const left = 400;
    const width = 100;
    expect(left + width / 2 - centeredScroll({ left, width }, 390)).toBe(195);
  });
});
