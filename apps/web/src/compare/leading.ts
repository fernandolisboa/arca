/** The countries a phone lists before the fold. */
export const leadingCount = 8;
/** A fold for one or two countries would take as much room as they do. */
const worthFolding = 3;

/** The first countries of a phone's ranking and the ones it folds; a filter folds none. */
export function leadingCountries<T>(ranked: readonly T[], filtered: boolean) {
  const all = filtered || ranked.length < leadingCount + worthFolding;
  return all
    ? { first: ranked, rest: [] }
    : { first: ranked.slice(0, leadingCount), rest: ranked.slice(leadingCount) };
}
