import { describe, expect, it } from 'vitest';
import { parseCalendarDate } from '../../src/calendar/calendar-date.js';
import { type VersionIdentity, identityKey } from '../../src/rules/catalog.js';
import {
  concernRequests,
  concernUpdated,
  updatedConcernRoutes,
} from '../../src/report/concerns.js';
import type { ReportRuleConcern } from '../../src/report/document.js';

const concern = (routeId: string, version: number, reason: string): ReportRuleConcern => ({
  routeId,
  version,
  route: null,
  item: null,
  reason,
});

const identity = (number: number): VersionIdentity => ({
  routeId: 'qm-sample',
  number,
  effectiveFrom: parseCalendarDate('2026-01-01'),
  status: 'open',
  hash: `h${String(number)}`,
});

describe('concernRequests', () => {
  it('files one request per flagged route, in the order raised, with each reason once', () => {
    expect(
      concernRequests([
        concern('qm-b', 2, 'Reforma de 2025.'),
        concern('qm-a', 4, 'Outra lei.'),
        concern('qm-b', 2, 'Prazo novo.'),
        concern('qm-b', 2, 'Reforma de 2025.'),
      ]),
    ).toEqual([
      { routeId: 'qm-b', version: 2, note: 'Reforma de 2025.\nPrazo novo.' },
      { routeId: 'qm-a', version: 4, note: 'Outra lei.' },
    ]);
  });

  it('files nothing for a report with no concern', () => {
    expect(concernRequests([])).toEqual([]);
  });
});

describe('concernUpdated', () => {
  const versions = [identity(1), identity(2), identity(3)];
  const states = (active: readonly number[]) =>
    new Map(
      versions.map((each) => [
        identityKey(each),
        active.includes(each.number) ? ('active' as const) : ('proposed' as const),
      ]),
    );

  it.each([
    { name: 'a newer active version', active: [1, 2], version: 1, updated: true },
    { name: 'only the same version active', active: [2], version: 2, updated: false },
    { name: 'a newer version still proposed', active: [1], version: 1, updated: false },
    { name: 'only an older active version', active: [1], version: 2, updated: false },
  ])('$name: $updated', ({ active, version, updated }) => {
    expect(concernUpdated(versions, version, states(active))).toBe(updated);
  });
});

describe('updatedConcernRoutes', () => {
  const other = (number: number): VersionIdentity => ({ ...identity(number), routeId: 'qm-other' });
  const catalog = new Map([
    ['qm-sample', [identity(1), identity(2)]],
    ['qm-other', [other(1), other(2)]],
  ]);
  const states = new Map(
    [identity(1), identity(2), other(1)].map((each) => [identityKey(each), 'active' as const]),
  );

  it('names each flagged route with a newer active version, once', () => {
    expect(
      updatedConcernRoutes(
        [
          concern('qm-sample', 1, 'Reforma de 2025.'),
          concern('qm-sample', 1, 'Prazo novo.'),
          concern('qm-other', 1, 'Outra lei.'),
          concern('qm-unknown', 1, 'Rota que saiu do catálogo.'),
        ],
        (routeId) => catalog.get(routeId) ?? [],
        states,
      ),
    ).toEqual(new Set(['qm-sample']));
  });
});
