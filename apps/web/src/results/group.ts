import { type RouteResult, bestRouteStatus, routeCountry } from '@arca/api-contract/client';
import { matchesSearch } from '@arca/ui';

type Status = RouteResult['status'];

/** The groups of the results screen, in its order (CONTEXT.md, Standing). */
export const standings = ['fits', 'open', 'out'] as const;
export type Standing = (typeof standings)[number];

const standingOf: Readonly<Record<Status, Standing>> = {
  eligible: 'fits',
  needs_assessment: 'fits',
  missing_information: 'open',
  pending_activation: 'open',
  not_eligible: 'out',
  unavailable: 'out',
};

type NamedRoute = NonNullable<RouteResult['route']>;

/** One route with its result for each member as principal, as an entry of the results list. */
export interface RouteRow {
  readonly routeId: string;
  readonly route: NamedRoute;
  readonly results: readonly RouteResult[];
}

/** How many routes of a country have no active version to name them (CLAUDE.md rule 5). */
export interface UnnamedRoutes {
  readonly country: string;
  readonly count: number;
}

/** A route and a member as principal: what the detail panel shows. */
export interface Selection {
  readonly routeId: string;
  readonly principalId: string;
}

export interface ResultRows {
  readonly rows: readonly RouteRow[];
  readonly unnamed: readonly UnnamedRoutes[];
}

/** The rows of one standing, under one heading. */
export interface RowGroup {
  readonly standing: Standing;
  readonly rows: readonly RouteRow[];
}

/** Where a route stands for the family, by the best status any member has on it. */
function standingFor({ results }: RouteRow): Standing {
  const best = bestRouteStatus(results.map(({ status }) => status));
  return best === undefined ? 'out' : standingOf[best];
}

/** Routes by their country's name and then their title, as the screen's language orders them. */
export function byCountryThenTitle(countryName: (code: string) => string, locale: string) {
  return (
    { route: left }: { readonly route: NamedRoute },
    { route: right }: { readonly route: NamedRoute },
  ) =>
    countryName(left.country).localeCompare(countryName(right.country), locale) ||
    left.title.localeCompare(right.title, locale);
}

/**
 * The results screen's rows: a route per row, by where it stands, then by country and title. A
 * route no active version names gets no row, only a count under its country, so its ID never
 * reaches a member.
 */
export function resultRows(
  results: readonly RouteResult[],
  countryName: (code: string) => string,
  locale: string,
): ResultRows {
  const byRoute = Map.groupBy(results, (result) => result.routeId);
  const rows: RouteRow[] = [];
  const unnamed = new Map<string, number>();
  for (const [routeId, routeResults] of byRoute) {
    const route = routeResults.find((result) => result.route !== null)?.route ?? null;
    if (route === null) {
      const country = routeCountry(routeId);
      unnamed.set(country, (unnamed.get(country) ?? 0) + 1);
      continue;
    }
    rows.push({ routeId, route, results: routeResults });
  }
  const byName = (left: string, right: string) => left.localeCompare(right, locale);
  const byPlace = byCountryThenTitle(countryName, locale);
  return {
    rows: rows.sort(
      (left, right) =>
        standings.indexOf(standingFor(left)) - standings.indexOf(standingFor(right)) ||
        byPlace(left, right),
    ),
    unnamed: [...unnamed]
      .map(([country, count]) => ({ country, count }))
      .sort((left, right) => byName(countryName(left.country), countryName(right.country))),
  };
}

/** The rows under their standings, in order, without the standings that have none. */
export function rowGroups(rows: readonly RouteRow[]): readonly RowGroup[] {
  const byStanding = Map.groupBy(rows, standingFor);
  return standings.flatMap((standing) => {
    const group = byStanding.get(standing);
    return group === undefined ? [] : [{ standing, rows: group }];
  });
}

/** The status every member has on a route with several of them, written once for all. */
export function sharedStatus(results: readonly RouteResult[]): Status | undefined {
  const [first, ...others] = results;
  return others.length > 0 && others.every(({ status }) => status === first?.status)
    ? first?.status
    : undefined;
}

/** The members of a route by status, each status where its first member stood. */
export function resultsByStatus(results: readonly RouteResult[]) {
  return [...Map.groupBy(results, ({ status }) => status)].map(([status, own]) => ({
    status,
    principalIds: own.map(({ principalId }) => principalId),
  }));
}

/** The first route of the country a link from another screen names. */
const linkedRow = (rows: readonly RouteRow[], country: string | undefined) =>
  rows.find(({ route }) => route.country === country);

/**
 * The standings open before the person folds any: the first, which holds the best routes; the ones
 * with the route a link points to or the person last opened; every one during a search.
 */
export function openStandings(
  groups: readonly RowGroup[],
  {
    searching,
    linkedCountry,
    openedRouteId,
  }: {
    readonly searching: boolean;
    readonly linkedCountry: string | undefined;
    readonly openedRouteId: string | undefined;
  },
): ReadonlySet<Standing> {
  const linked = linkedRow(
    groups.flatMap(({ rows }) => rows),
    linkedCountry,
  )?.routeId;
  const holdsWanted = ({ rows }: RowGroup) =>
    rows.some(({ routeId }) => routeId === linked || routeId === openedRouteId);
  return new Set(
    groups
      .filter((group, index) => index === 0 || searching || holdsWanted(group))
      .map(({ standing }) => standing),
  );
}

/** Whether a row answers the search, by its country's name or its title. */
export function rowMatches(
  row: RouteRow,
  search: string,
  countryName: (code: string) => string,
): boolean {
  return (
    matchesSearch(countryName(row.route.country), search) || matchesSearch(row.route.title, search)
  );
}

/** The results screen's anchor for one country, so another screen can link to it. */
export const resultsAnchor = (country: string) => `country-${country.toLowerCase()}`;

/** The country a results anchor names, or undefined for any other hash. */
export const anchorCountry = (hash: string) =>
  /^country-([a-z]{2})$/u.exec(hash)?.[1]?.toUpperCase();

/**
 * The route the detail shows: the one chosen while it is still listed; before any choice, the
 * linked country's first route; on a wide screen, else the first row. `null` is a closed card.
 */
export function selectedRoute(
  shown: readonly RouteRow[],
  chosen: Selection | null | undefined,
  linkedCountry: string | undefined,
  wide: boolean,
): Selection | undefined {
  if (chosen != null && shown.some(({ routeId }) => routeId === chosen.routeId)) return chosen;
  const linked = chosen === undefined ? linkedRow(shown, linkedCountry) : undefined;
  const first = (linked ?? (wide ? shown[0] : undefined))?.results[0];
  return first === undefined
    ? undefined
    : { routeId: first.routeId, principalId: first.principalId };
}
