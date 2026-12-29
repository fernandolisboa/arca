export interface ScrollEdges {
  readonly overflows: boolean;
  /** Something is scrolled out of view behind the fixed columns. */
  readonly before: boolean;
  /** Something is still out of view past the right edge. */
  readonly after: boolean;
}

/** Browsers report fractional positions under zoom, so a pixel either way counts as the edge. */
const slack = 1;

export const sameEdges = (one: ScrollEdges, other: ScrollEdges): boolean =>
  one.overflows === other.overflows && one.before === other.before && one.after === other.after;

export function scrollEdges({
  scrollLeft,
  clientWidth,
  scrollWidth,
}: {
  readonly scrollLeft: number;
  readonly clientWidth: number;
  readonly scrollWidth: number;
}): ScrollEdges {
  const overflows = scrollWidth - clientWidth > slack;
  return {
    overflows,
    before: overflows && scrollLeft > slack,
    after: overflows && scrollWidth - clientWidth - scrollLeft > slack,
  };
}
