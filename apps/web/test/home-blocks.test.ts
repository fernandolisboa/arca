import type { CaseView, DestinationComparison, FamilyPlan } from '@arca/api-contract/client';
import { describe, expect, it } from 'vitest';
import { othersWithAccount, planFigures, topRanked } from '../src/home/blocks.js';

/** Synthetic codes, IDs and totals only. */
type Country = DestinationComparison['countries'][number];
const country = (code: string, group: Country['group'], total: string | null) =>
  ({ country: code, group, total, rank: null }) as unknown as Country;
const comparison = (...countries: Country[]) => ({ countries }) as unknown as DestinationComparison;

describe('topRanked', () => {
  it.each([
    {
      name: 'keeps the API order and cuts at the count',
      countries: [
        country('PT', 'ranked', '8.6'),
        country('ES', 'ranked', '8.4'),
        country('US', 'ranked', '7.9'),
        country('IT', 'ranked', '7.1'),
      ],
      expected: ['PT', 'ES', 'US'],
    },
    {
      name: 'leaves out "Poucos dados", hidden countries and ranked ones without a total',
      countries: [
        country('PT', 'few-data', '9.0'),
        country('ES', 'ranked', null),
        country('US', 'ranked', '7.9'),
        country('JP', 'hidden', null),
      ],
      expected: ['US'],
    },
    { name: 'gives nothing when nothing is ranked', countries: [], expected: [] },
  ])('$name', ({ countries, expected }) => {
    expect(topRanked(comparison(...countries), 3).map((each) => each.country)).toEqual(expected);
  });
});

describe('planFigures', () => {
  const move = (stage: number) => ({ stage }) as unknown as FamilyPlan['moves'][number];
  const plan = (stages: readonly number[], unplanned: number) =>
    ({
      moves: stages.map(move),
      unplanned: Array.from({ length: unplanned }, (_, index) => `p${String(index)}`),
    }) as unknown as FamilyPlan;

  it.each([
    { stages: [], unplanned: 2, expected: { moves: 0, stages: 0, unplanned: 2 } },
    { stages: [1, 1, 2], unplanned: 0, expected: { moves: 3, stages: 2, unplanned: 0 } },
    { stages: [2, 3], unplanned: 1, expected: { moves: 2, stages: 2, unplanned: 1 } },
  ])('counts $stages with $unplanned unplanned', ({ stages, unplanned, expected }) => {
    expect(planFigures(plan(stages, unplanned))).toEqual(expected);
  });
});

describe('othersWithAccount', () => {
  const me = '00000000-0000-4000-8000-000000000001';
  const person = (id: string, accountId: string | null) =>
    ({ id, accountId }) as unknown as CaseView['people'][number];
  it('counts the other people with an account, never the viewer', () => {
    const view = {
      me,
      people: [
        person(me, 'a1'),
        person('00000000-0000-4000-8000-000000000002', 'a2'),
        person('00000000-0000-4000-8000-000000000003', null),
      ],
    } as unknown as CaseView;
    expect(othersWithAccount(view)).toBe(1);
  });
});
