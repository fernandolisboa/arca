import { describe, expect, it } from 'vitest';
import { parseCalendarDate } from '../../src/calendar/calendar-date.js';
import { dateValueSchema } from '../../src/calendar/partial-date.js';
import {
  askedLater,
  custodyQuestionUntilAge,
  linksToAdultChildren,
  peopleAskedLater,
  unionQuestionsFromAge,
} from '../../src/case/asked-later.js';
import { type QuestionId, type RelationshipRow, questionIds } from '../../src/case/questions.js';
import { orderedDecisiveQuestions, routeResult } from '../../src/case/results.js';
import { type RouteCatalog, identityKey } from '../../src/rules/catalog.js';
import { evaluateRoute } from '../../src/rules/engine.js';
import { context, entry } from '../rules/fixtures.js';
import { snapshot } from './builders.js';

const today = parseCalendarDate('2026-11-03');
const unionQuestions: readonly QuestionId[] = ['allSpouses', 'allPartners', 'allChildren'];

const row = (kind: 'spouse' | 'partner' | 'parent', from: string, to: string): RelationshipRow => ({
  id: `${kind}-${from}-${to}`,
  relationship: { kind, from, to, details: {} },
});

/** The union questions left for later for a person born on `birthDate`. */
const left = (birthDate: string | undefined, relationships: readonly RelationshipRow[] = []) =>
  questionIds.filter((id) =>
    askedLater(
      id,
      {
        facts: birthDate === undefined ? {} : { birthDate: dateValueSchema.parse(birthDate) },
        relationships,
      },
      'child',
      today,
    ),
  );

describe('questions left for later by age (ADR-0036)', () => {
  it.each([
    ['an 8-year-old', '2018-05-20', unionQuestions],
    ['the day before the age', '2012-11-04', unionQuestions],
    ['the day the age is reached', '2012-11-03', []],
    ['an adult', '1985-04-12', []],
    ['an unknown birth date, read as an adult', undefined, []],
    ['a birth year below the age whatever the day', '2013', unionQuestions],
    ['a birth year that may have reached the age', '2012', []],
    ['a birth month that may have reached the age', '2012-11', []],
  ])('for %s', (_label, birthDate, expected) => {
    expect(unionQuestionsFromAge).toBe(14);
    expect(left(birthDate)).toEqual(expected);
  });

  it.each([
    ['a parent recorded', row('parent', 'ana', 'child'), unionQuestions],
    ['a marriage recorded', row('spouse', 'other', 'child'), []],
    ['a stable union recorded', row('partner', 'child', 'other'), []],
    ['a child of their own recorded', row('parent', 'child', 'baby'), []],
  ])('for a child with %s', (_label, relationship, expected) => {
    expect(left('2018-05-20', [relationship])).toEqual(expected);
  });
});

describe('a family with small children, evaluated (ADR-0036)', () => {
  const route = entry();
  const catalog: RouteCatalog = {
    identities: () => [route.identity],
    activeEntry: (identity) =>
      identityKey(identity) === identityKey(route.identity) ? route : undefined,
  };
  const everything = ['spouses', 'partners', 'children', 'parents', 'assets'];
  const family = (birthDate: string | undefined, recordedInFull: readonly string[] = []) =>
    snapshot({
      members: ['p1', 'p2'],
      people: [
        { id: 'p1', birthDate: '1985-04-12', recordedInFull: everything },
        {
          id: 'p2',
          ...(birthDate === undefined ? {} : { birthDate }),
          recordedInFull: ['parents', 'assets', ...recordedInFull],
        },
      ],
      relationships: [{ kind: 'parent', parent: 'p1', child: 'p2', parentKind: 'biological' }],
      assets: [
        {
          id: 'a1',
          kind: 'cash',
          owners: [{ person: 'p1', share: '1' }],
          value: { amount: 2000_00, currency: 'EUR' },
          valuedAt: '2026-10-01',
          liquid: true,
          sold: 'none',
        },
      ],
    });
  const evaluated = (value: ReturnType<typeof snapshot>) =>
    routeResult(evaluateRoute(value, catalog, 'qm-sample', 'p1', context()), 'p1');
  const asked = (value: ReturnType<typeof snapshot>) => {
    const { first, later } = orderedDecisiveQuestions([evaluated(value)], new Set(['p1']), value);
    const brief = (questions: typeof first) =>
      questions.map(({ personId, question }) => `${personId}:${question}`);
    return { first: brief(first), later: brief(later) };
  };

  // The outcomes are those of an adult child: the age moves a question, never a result.
  it.each([
    ['an 8-year-old, marriages unanswered', '2018-05-20', [], [], ['p2']],
    ['a 13-year-old, marriages unanswered', '2013-01-15', [], [], ['p2']],
    ['a 15-year-old, marriages unanswered', '2011-01-15', [], [], ['p2']],
    ['an 8-year-old, marriages recorded in full', '2018-05-20', ['spouses'], ['p2'], []],
    ['a 15-year-old, marriages recorded in full', '2011-01-15', ['spouses'], ['p2'], []],
  ])('keeps the result for %s', (_label, birthDate, recorded, dependents, possibleDependents) => {
    const result = evaluated(family(birthDate, recorded));
    expect(result).toMatchObject({ status: 'eligible', dependents, possibleDependents });
  });

  it('leaves the marriages of an 8-year-old for later, and asks a 15-year-old first', () => {
    const marriage = { kind: 'marker', personId: 'p2', marker: 'spouses' };
    expect(evaluated(family('2018-05-20')).missingFacts).toContainEqual(marriage);
    expect(asked(family('2018-05-20'))).toEqual({ first: [], later: ['p2:allSpouses'] });
    expect(asked(family('2011-01-15'))).toEqual({
      first: ['p2:allSpouses', 'p2:relationships'],
      later: [],
    });
  });

  it('keeps asking the birth date, and the marriages, of a child with no birth date', () => {
    const { first, later } = asked(family(undefined));
    expect(first).toEqual(expect.arrayContaining(['p2:birthDate', 'p2:allSpouses']));
    expect(later).toEqual([]);
  });

  it('asks like an adult about a child with a union recorded', () => {
    const couple = snapshot({
      members: ['p1', 'p2'],
      people: [
        { id: 'p1', birthDate: '2015-01-01' },
        { id: 'p2' },
        { id: 'p3', birthDate: '2016' },
      ],
      relationships: [{ kind: 'spouse', people: ['p1', 'p2'] }],
    });
    expect([...peopleAskedLater(couple)]).toEqual(['p3']);
  });
});

describe('custody asked by the child’s age (ADR-0036)', () => {
  const link = row('parent', 'mother', 'child');
  const moot = (birthDate: string | undefined, rows: readonly RelationshipRow[] = [link]) =>
    linksToAdultChildren(
      rows,
      (personId) =>
        personId === 'child' && birthDate !== undefined
          ? dateValueSchema.parse(birthDate)
          : undefined,
      today,
    );

  it.each([
    ['an 8-year-old', '2018-05-20', []],
    ['the day before the age', '2008-11-04', []],
    ['the day the age is reached', '2008-11-03', [link.id]],
    ['an adult', '1985-04-12', [link.id]],
    ['an unknown birth date, still asked', undefined, []],
    ['a birth year that has reached the age on every day', '2007', [link.id]],
    ['a birth year that may not have reached it', '2008', []],
    ['a birth month that may not have reached it', '2008-11', []],
  ])('for %s', (_label, birthDate, expected) => {
    expect(custodyQuestionUntilAge).toBe(18);
    expect(moot(birthDate)).toEqual(expected);
  });

  it('reads the child’s age, never the parent’s, and leaves couples alone', () => {
    const rows = [row('parent', 'child', 'baby'), row('spouse', 'other', 'child')];
    expect(moot('1985-04-12', rows)).toEqual([]);
  });

  // The shape of a rule that reads custody: only of a child below the age the questions stop at.
  const route = entry({
    dependents: [
      {
        id: 'children',
        title: 'Children under 21, a minor one in the principal’s full custody',
        path: ['child'],
        condition: {
          op: 'all',
          operands: [
            {
              op: 'lt',
              left: { op: 'fact', key: 'person.ageYears' },
              right: { op: 'int', value: 21 },
            },
            {
              op: 'any',
              operands: [
                {
                  op: 'gte',
                  left: { op: 'fact', key: 'person.ageYears' },
                  right: { op: 'int', value: custodyQuestionUntilAge },
                },
                {
                  op: 'eq',
                  left: { op: 'fact', key: 'edge.custody' },
                  right: { op: 'token', value: 'full' },
                },
              ],
            },
          ],
        },
        sources: ['law'],
      },
    ],
  });
  const catalog: RouteCatalog = { identities: () => [route.identity], activeEntry: () => route };
  const evaluated = (childBorn: string, custody: 'full' | 'shared' | 'none' | undefined) => {
    const value = snapshot({
      members: ['p1', 'p2'],
      people: [
        { id: 'p1', birthDate: '1975-04-12' },
        { id: 'p2', birthDate: childBorn },
      ],
      relationships: [
        {
          kind: 'parent',
          parent: 'p1',
          child: 'p2',
          ...(custody === undefined ? {} : { custody }),
        },
      ],
    });
    return routeResult(evaluateRoute(value, catalog, 'qm-sample', 'p1', context()), 'p1');
  };

  // Leaving the question out changes no outcome: the custody of an adult child decides nothing.
  it.each(['full', 'shared', 'none'] as const)(
    'evaluates an adult child the same with custody unanswered or %s',
    (custody) => {
      const unanswered = evaluated('2007-01-01', undefined);
      expect(unanswered.dependents).toEqual(['p2']);
      expect(evaluated('2007-01-01', custody)).toEqual(unanswered);
    },
  );

  it('still turns on custody for a minor', () => {
    expect(evaluated('2015-01-01', undefined).possibleDependents).toEqual(['p2']);
    expect(evaluated('2015-01-01', 'full').dependents).toEqual(['p2']);
    expect(evaluated('2015-01-01', 'none').dependents).toEqual([]);
  });
});
