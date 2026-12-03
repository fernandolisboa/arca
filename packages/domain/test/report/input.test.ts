import { describe, expect, it } from 'vitest';
import { parsePartialDate } from '../../src/calendar/partial-date.js';
import { roleOf } from '../../src/report/input.js';
import { snapshot } from '../case/builders.js';
import { catalogOf, family, hashed, input, other, sample, statesOf, today } from './fixtures.js';

describe('reportInput (spec #560)', () => {
  it('sends no name, birth date, document number or amount of the family', () => {
    const { catalogDigest, familyDigest, brief } = input().request;
    const sent = [catalogDigest, familyDigest, brief].join('\n');
    for (const secret of [
      'Joana',
      'Quintela',
      'Otávio',
      'Lia',
      'Dirce',
      'Mourão',
      '1987-04-12',
      '1989-09',
      '2016-06-30',
      '2012-05-05',
      '8765',
      '4321',
      '98765',
      '123.456.789-09',
    ]) {
      expect(sent).not.toContain(secret);
    }
    expect(brief).toContain('[P1]');
    expect(brief).toContain('[P2]');
    expect(brief).toContain('[número]');
  });

  it('keeps the catalog digest byte-stable across families, runs and route order', () => {
    const first = input().request.catalogDigest;
    const alone = input({
      snapshot: snapshot({ members: ['p1'], people: [{ id: 'p1' }] }),
      writerId: 'p1',
      routeIds: ['qm-other', 'qm-sample', 'qm-other'],
      brief: 'Outro texto.',
    }).request.catalogDigest;
    expect(alone).toBe(first);
    expect(first).not.toContain('https://');
    expect(first).not.toContain('2026');
  });

  it('changes the catalog digest when a rule changes', () => {
    const corrected = hashed({ number: 2, title: 'Sample residence route, revised' }, '3');
    const entries = [sample, corrected];
    const changed = input({
      catalog: catalogOf(entries),
      context: { ...today, states: statesOf(entries) },
    }).request.catalogDigest;
    expect(changed).not.toBe(input().request.catalogDigest);
    expect(changed).toContain('revised');
  });

  it('describes people by placeholder, role, age and codes', () => {
    const digest = JSON.parse(input().request.familyDigest) as {
      people: {
        ref: string;
        role: string;
        age: unknown;
        occupations: unknown;
        inPlanning: boolean;
      }[];
      results: { routeId: string; principal: string; status: string }[];
    };
    expect(
      digest.people.map(({ ref, role, age, inPlanning }) => [ref, role, age, inPlanning]),
    ).toEqual([
      ['[P1]', 'self', 39, true],
      ['[P2]', 'spouse', 37, true],
      ['[P3]', 'child', 10, true],
      ['[P4]', 'parent', 68, false],
    ]);
    expect(digest.people[0]?.occupations).toEqual([
      { code: '2211', label: 'Generalist medical practitioners' },
    ]);
    expect(digest.results.map(({ routeId, principal }) => `${routeId} ${principal}`)).toEqual([
      'qm-other [P1]',
      'qm-other [P2]',
      'qm-other [P3]',
      'qm-sample [P1]',
      'qm-sample [P2]',
      'qm-sample [P3]',
    ]);
  });

  it('gives an age range when only the birth year is known', () => {
    const base = family();
    const people = base.people.map((person) =>
      person.id === 'p2' ? { ...person, birthDate: parsePartialDate('1989') } : person,
    );
    const digest = JSON.parse(input({ snapshot: { ...base, people } }).request.familyDigest) as {
      people: { age: unknown }[];
    };
    expect(digest.people[1]?.age).toEqual({ min: 36, max: 37 });
  });

  it('collects the numbers the input states as values, for the reply check', () => {
    const { numbers } = input().bounds;
    // "under 21" in the catalog, the age 39, "30 mil" in the brief, a six-month duration.
    for (const number of ['21', '39', '30', '30000', '6']) expect(numbers.has(number)).toBe(true);
    // Placeholder digits, the education level and the occupation code state no number.
    for (const number of ['1', '3', '7', '2211']) expect(numbers.has(number)).toBe(false);
  });

  it('states a plan stage, and no digit of a visa code in a title', () => {
    const coded = hashed({ title: 'Visto D7 and EB-5 route' });
    const { numbers } = input({
      catalog: catalogOf([coded, other]),
      context: { ...today, states: statesOf([coded, other]) },
      plan: [{ stage: 2, routeId: 'qm-sample', principalId: 'p1', dependentIds: [] }],
    }).bounds;
    expect(numbers.has('2')).toBe(true);
    for (const number of ['7', '5']) expect(numbers.has(number)).toBe(false);
  });

  it('sends no cost total of a route whose cost reads the case', () => {
    const share = hashed({
      costs: [
        {
          id: 'share',
          title: 'Share of the investment',
          kind: 'fee',
          amount: { op: 'mul', operand: { op: 'fact', key: 'unit.liquidAssets' }, by: '0.1' },
          appliesTo: 'principal',
          sources: ['law'],
        },
      ],
    });
    const sent = input({
      catalog: catalogOf([share, other]),
      context: { ...today, states: statesOf([share, other]) },
    });
    const digest = JSON.parse(sent.request.familyDigest) as {
      results: { routeId: string; totals: unknown }[];
    };
    const sampleResults = digest.results.filter(({ routeId }) => routeId === 'qm-sample');
    expect(sampleResults.length).toBeGreaterThan(0);
    for (const result of sampleResults) expect(result.totals).toBeNull();
    expect(sent.request.familyDigest).not.toContain('876');
  });

  it('reads no content of a version that is not active, even one in effect', () => {
    const proposed = hashed(
      { number: 2, effectiveFrom: '2026-01-01', title: 'Unreviewed proposal' },
      '4',
    );
    const entries = [sample, proposed];
    const sent = input({
      catalog: catalogOf(entries),
      context: { ...today, states: statesOf([sample]) },
    });
    expect(sent.request.catalogDigest).not.toContain('Unreviewed');
    expect(sent.bounds.routes.has('qm-sample')).toBe(false);
  });
});

describe('roleOf', () => {
  it.each([
    ['p1', 'self'],
    ['p2', 'spouse'],
    ['p3', 'child'],
    ['p4', 'parent'],
  ])('names %s as %s to the writer', (personId, role) => {
    expect(roleOf(family(), 'p1', personId)).toBe(role);
  });

  it.each([
    ['p4', 'parent_in_law'],
    ['p3', 'child'],
    ['p1', 'spouse'],
  ])('reads two steps from another writer: %s is %s', (personId, role) => {
    expect(roleOf(family(), 'p2', personId)).toBe(role);
  });

  it('names a grandparent and a former spouse', () => {
    expect(roleOf(family(), 'p3', 'p4')).toBe('grandparent');
    const divorced = family({
      relationships: [
        { kind: 'spouse', people: ['p1', 'p2'], start: '2012-05-05', end: '2020-01-01' },
      ],
    });
    expect(roleOf(divorced, 'p1', 'p2')).toBe('former_spouse');
    expect(roleOf(divorced, 'p1', 'p3')).toBe('other');
  });
});
