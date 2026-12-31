/** The countries a phone lists before the fold. */
export const leadingCount = 8;
/** A fold for one or two countries would take as much room as they do. */
const worthFolding = 3;

/** How many of a phone's ranked countries wait behind the fold; a filter folds none. */
export function foldedCount(ranked: number, filtered: boolean): number {
  const past = ranked - leadingCount;
  return filtered || past < worthFolding ? 0 : past;
}
