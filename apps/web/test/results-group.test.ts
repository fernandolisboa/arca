import type { RouteResult } from '@arca/api-contract/client';
import { describe, expect, it } from 'vitest';
import {
  anchorCountry,
  openStandings,
  resultRows,
  resultsAnchor,
  resultsByStatus,
  rowGroups,
  rowMatches,
  selectedRoute,
  sharedStatus,
} from '../src/results/group.js';

const result = (
  routeId: string,
  principalId: string,
  route: RouteResult['route'],
  status: RouteResult['status'] = 'missing_information',
): RouteResult => ({
  routeId,
  principalId,
  status: route === null ? 'pending_activation' : status,
  route,
  version: null,
  stale: false,
  newerProposedVersion: null,
  dependents: [],
  possibleDependents: [],
  unitOpen: false,
  requirements: [],
  assessments: [],
  costs: [],
  durations: [],
  totals: [],
  closureSources: [],
  missingRates: [],
  missingDates: [],
});

const names: Record<string, string> = {
  AR: 'Argentina',
  IS: 'Islândia',
  PT: 'Portugal',
  US: 'Estados Unidos',
  ZZ: 'Zzz',
};
const name = (code: string) => names[code] ?? code;
const route = (title: string, country: string) => ({ title, original: null, country });

describe('resultRows (spec 0007, R6)', () => {
  it('puts what fits first, then what an answer may settle, then what does not fit', () => {
    const { rows } = resultRows(
      [
        result('us-eb5', 'a', route('EB-5', 'US'), 'not_eligible'),
        result('pt-d8', 'a', route('Visto D8', 'PT')),
        result('pt-d7', 'a', route('Visto D7', 'PT')),
        result('us-eb5', 'b', route('EB-5', 'US'), 'eligible'),
        result('pt-d7', 'b', route('Visto D7', 'PT'), 'not_eligible'),
        result('zz-closed', 'a', route('Encerrada', 'ZZ'), 'unavailable'),
        result('us-h2a', 'a', route('H-2A', 'US'), 'not_eligible'),
        result('is-work', 'a', route('Trabalho', 'IS')),
        result('ar-mercosur', 'a', route('Mercosul', 'AR'), 'needs_assessment'),
      ],
      name,
      'pt-BR',
    );
    expect(
      rowGroups(rows).map((group) => [group.standing, group.rows.map((row) => row.routeId)]),
    ).toEqual([
      // By country name inside a group, whatever the status.
      ['fits', ['ar-mercosur', 'us-eb5']],
      ['open', ['is-work', 'pt-d7', 'pt-d8']],
      ['out', ['us-h2a', 'zz-closed']],
    ]);
    expect(rows.map(({ routeId }) => routeId)).toEqual(
      rowGroups(rows).flatMap((group) => group.rows.map(({ routeId }) => routeId)),
    );
    expect(rows[1]?.results.map(({ principalId }) => principalId)).toEqual(['a', 'b']);
  });

  it('leaves out a group with no routes', () => {
    const { rows } = resultRows([result('pt-d7', 'a', route('Visto D7', 'PT'))], name, 'pt-BR');
    expect(rowGroups(rows).map(({ standing }) => standing)).toEqual(['open']);
    expect(rowGroups([])).toEqual([]);
  });

  it('counts a route with no active version under its country and never gives it a row', () => {
    const { rows, unnamed } = resultRows(
      [
        result('is-remote-work', 'a', null),
        result('is-remote-work', 'b', null),
        result('zz-other', 'a', null),
        result('pt-d7', 'a', route('Visto D7', 'PT')),
      ],
      name,
      'pt-BR',
    );
    expect(rows.map(({ routeId }) => routeId)).toEqual(['pt-d7']);
    expect(unnamed).toEqual([
      { country: 'IS', count: 1 },
      { country: 'ZZ', count: 1 },
    ]);
  });

  it('finds a row by its country or its title', () => {
    const [row] = resultRows([result('us-eb5', 'a', route('EB-5', 'US'))], name, 'pt-BR').rows;
    if (row === undefined) throw new Error('no row');
    expect(rowMatches(row, 'estados', name)).toBe(true);
    expect(rowMatches(row, 'eb-5', name)).toBe(true);
    expect(rowMatches(row, 'portugal', name)).toBe(false);
    expect(rowMatches(row, '', name)).toBe(true);
  });

  it('reads back the country of its own anchor only', () => {
    expect(anchorCountry(resultsAnchor('PT'))).toBe('PT');
    expect(anchorCountry('perguntas')).toBeUndefined();
  });
});

describe('selectedRoute', () => {
  const { rows } = resultRows(
    [
      result('us-eb5', 'a', route('EB-5', 'US'), 'eligible'),
      result('pt-d7', 'a', route('Visto D7', 'PT')),
      result('pt-d7', 'b', route('Visto D7', 'PT')),
    ],
    name,
    'pt-BR',
  );
  const pick = (routeId: string, principalId = 'a') => ({ routeId, principalId });

  it.each([
    ['nothing chosen on a phone', undefined, undefined, false, undefined],
    ['nothing chosen on a wide screen', undefined, undefined, true, pick('us-eb5')],
    ['a link to a country', undefined, 'PT', false, pick('pt-d7')],
    ['a chosen route over the link', pick('pt-d7', 'b'), 'US', false, pick('pt-d7', 'b')],
    ['a closed card, even with a link', null, 'PT', false, undefined],
    ['a closed card on a wide screen', null, 'PT', true, pick('us-eb5')],
    ['a chosen route the search hides', pick('gone'), undefined, true, pick('us-eb5')],
  ] as const)('opens the right route with %s', (_, chosen, linked, wide, expected) => {
    expect(selectedRoute(rows, chosen, linked, wide)).toEqual(expected);
  });
});

describe('the statuses of a route', () => {
  const eb5 = route('EB-5', 'US');
  const mixed = [
    result('us-eb5', 'a', eb5, 'eligible'),
    result('us-eb5', 'b', eb5, 'not_eligible'),
    result('us-eb5', 'c', eb5, 'eligible'),
  ];

  it('is shared only when several members all have it', () => {
    expect(sharedStatus(mixed)).toBeUndefined();
    expect(sharedStatus(mixed.filter(({ status }) => status === 'eligible'))).toBe('eligible');
    expect(sharedStatus(mixed.slice(0, 1))).toBeUndefined();
    expect(sharedStatus([])).toBeUndefined();
  });

  it('gathers the members of each status, in the order they stand', () => {
    expect(resultsByStatus(mixed)).toEqual([
      { status: 'eligible', principalIds: ['a', 'c'] },
      { status: 'not_eligible', principalIds: ['b'] },
    ]);
  });
});

describe('openStandings', () => {
  const groups = rowGroups(
    resultRows(
      [
        result('us-eb5', 'a', route('EB-5', 'US'), 'eligible'),
        result('pt-d7', 'a', route('Visto D7', 'PT')),
        result('ar-mercosur', 'a', route('Mercosul', 'AR'), 'not_eligible'),
      ],
      name,
      'pt-BR',
    ).rows,
  );

  const untouched = { searching: false, linkedCountry: undefined, openedRouteId: undefined };

  it('opens the first group only, whichever it is', () => {
    expect([...openStandings(groups, untouched)]).toEqual(['fits']);
    expect([...openStandings(groups.slice(1), untouched)]).toEqual(['open']);
  });

  it('opens the group a link points into too', () => {
    expect([...openStandings(groups, { ...untouched, linkedCountry: 'AR' })]).toEqual([
      'fits',
      'out',
    ]);
  });

  it('keeps open the group of the route the person opened', () => {
    expect([...openStandings(groups, { ...untouched, openedRouteId: 'pt-d7' })]).toEqual([
      'fits',
      'open',
    ]);
  });

  it('opens every group during a search', () => {
    expect([...openStandings(groups, { ...untouched, searching: true })]).toEqual([
      'fits',
      'open',
      'out',
    ]);
  });
});
