import { describe, expect, it } from 'vitest';
import {
  type OpenProposal,
  type Question,
  type QuestionId,
  type QuestionState,
  answerOf,
  applyAnswers,
  effectiveAnswers,
  proposalFits,
  proposalKept,
  questionFlow,
  shownProposal,
} from '../../src/index.js';

/** Synthetic IDs only. */
const ana = '0b9c3d6e-1f2a-4b5c-8d7e-9f0a1b2c3d4e';
const bruno = '1c0d4e7f-2a3b-4c5d-9e8f-0a1b2c3d4e5f';
const child = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
const gone = '2d1e5f80-3b4c-4d6e-8f90-1a2b3c4d5e6f';
const house = '8b7c6d5e-4f3a-4b2c-8d9e-8f7a6b5c4d3e';

const known = {
  countries: new Set(['BR', 'PT', 'US', 'IT']),
  formerCountries: new Set<string>(),
  occupations: new Set(['2211', '2512']),
  studyFields: new Set(['0912']),
};
const context = {
  known,
  personId: ana,
  people: new Set([ana, bruno, child]),
  answered: new Set<string>(),
};

const empty: QuestionState = {
  facts: {},
  dependsOn: null,
  finances: undefined,
  assets: [],
  relationships: [],
};

const question = (id: QuestionId): Question => {
  const found = questionFlow.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`no question ${id}`);
  return found;
};

let made = 0;
const proposal = (
  questionId: QuestionId,
  answer: unknown,
  author = bruno,
  proposedAt = '2026-12-14T10:00:00Z',
): OpenProposal => ({ id: `p${String((made += 1))}`, questionId, author, answer, proposedAt });

const keeperSaved = (answers: { questionId: QuestionId; answer: unknown }[]) => {
  const applied = applyAnswers(empty, answers, known);
  if (!applied.ok) throw new Error('refused');
  return applied.state;
};

describe('effectiveAnswers', () => {
  const cases: {
    name: string;
    state: QuestionState;
    proposals: OpenProposal[];
    questionId: QuestionId;
    answer: unknown;
    initial: number;
  }[] = [
    {
      name: 'an unanswered question takes the proposal as its initial answer',
      state: empty,
      proposals: [proposal('birthDate', '1985-04')],
      questionId: 'birthDate',
      answer: '1985-04',
      initial: 1,
    },
    {
      name: "the keeper's answer stays, and the proposal is only a suggestion",
      state: keeperSaved([{ questionId: 'birthDate', answer: '1985-03' }]),
      proposals: [proposal('birthDate', '1985-04')],
      questionId: 'birthDate',
      answer: '1985-03',
      initial: 0,
    },
    {
      name: 'of two authors, the newest initial answer wins',
      state: empty,
      proposals: [
        proposal('citizenships', [{ country: 'BR', basis: 'birth' }], bruno, '2026-12-14T10:00Z'),
        proposal('citizenships', [{ country: 'IT', basis: 'descent' }], child, '2026-12-14T11:00Z'),
      ],
      questionId: 'citizenships',
      answer: [{ country: 'IT', basis: 'descent' }],
      initial: 1,
    },
    {
      name: 'a proposal that no longer fits leaves the next one to count',
      state: empty,
      proposals: [
        proposal('residenceCountry', 'BR', bruno, '2026-12-14T10:00Z'),
        proposal('residenceCountry', 'XX', child, '2026-12-14T11:00Z'),
      ],
      questionId: 'residenceCountry',
      answer: 'BR',
      initial: 1,
    },
    {
      name: 'dependence on a person who left the case does not count',
      state: empty,
      proposals: [proposal('dependsOn', [gone])],
      questionId: 'dependsOn',
      answer: undefined,
      initial: 0,
    },
    {
      name: 'dependence on another person of the case counts',
      state: empty,
      proposals: [proposal('dependsOn', [bruno])],
      questionId: 'dependsOn',
      answer: [bruno],
      initial: 1,
    },
    {
      name: 'incomes count before the keeper saved any finances',
      state: empty,
      proposals: [
        proposal('incomes', [
          { kind: 'active', monthly: { amount: '5000.00', currency: 'BRL' }, sourceCountry: 'BR' },
        ]),
      ],
      questionId: 'incomes',
      answer: [
        { kind: 'active', monthly: { amount: '5000', currency: 'BRL' }, sourceCountry: 'BR' },
      ],
      initial: 1,
    },
    {
      name: 'a work period linking a business does not count',
      state: empty,
      proposals: [proposal('workPeriods', [{ relation: 'owner', business: house, start: '2015' }])],
      questionId: 'workPeriods',
      answer: undefined,
      initial: 0,
    },
    {
      name: 'an assets answer never counts',
      state: empty,
      proposals: [proposal('assets', [])],
      questionId: 'assets',
      answer: [],
      initial: 0,
    },
  ];

  it.each(cases)('$name', ({ state, proposals, questionId, answer, initial }) => {
    const merged = effectiveAnswers(state, proposals, context);
    expect(answerOf(question(questionId), merged.state)).toEqual(answer);
    expect(merged.initial).toHaveLength(initial);
  });

  it.each([
    ['"Não sei"', 'birthDate', '1980'],
    ['"no" to a completeness question', 'allChildren', true],
  ] as const)('a keeper’s saved %s stays: a later proposal does not count', (_n, id, answer) => {
    const merged = effectiveAnswers(empty, [proposal(id, answer)], {
      ...context,
      answered: new Set([id]),
    });
    expect(answerOf(question(id), merged.state)).toBeUndefined();
    expect(merged.initial).toEqual([]);
  });

  it('keeps every other answer of the keeper as it was', () => {
    const state = keeperSaved([
      { questionId: 'birthDate', answer: '1985-03' },
      { questionId: 'studying', answer: true },
    ]);
    const merged = effectiveAnswers(state, [proposal('residenceCountry', 'PT')], context);
    expect(merged.state.facts).toEqual({ ...state.facts, residenceCountry: 'PT' });
  });

  it('names which proposal gave each initial answer', () => {
    const newest = proposal('birthDate', '1990', child, '2026-12-14T12:00Z');
    const merged = effectiveAnswers(
      empty,
      [proposal('birthDate', '1989', bruno, '2026-12-14T09:00Z'), newest],
      context,
    );
    expect(merged.initial).toEqual([newest]);
  });
});

describe('proposalFits', () => {
  it.each([
    ['birthDate', '1985', true],
    ['birthDate', null, false],
    ['assets', [], false],
    ['relationships', [], false],
    ['dependsOn', [ana], false],
    ['dependsOn', [bruno, bruno], false],
    ['dependsOn', [bruno, child], true],
    ['workPeriods', [{ relation: 'employee', start: '2015' }], true],
    ['workPeriods', [{ relation: 'owner', business: house }], false],
    ['allChildren', true, true],
    ['allChildren', false, false],
    ['allAssets', false, false],
  ] as const)('%s: %j fits is %s', (questionId, answer, fits) => {
    expect(proposalFits(question(questionId), answer, context)).toBe(fits);
  });
});

describe('proposalKept', () => {
  const offered = proposal('citizenships', [{ country: 'BR', basis: 'birth' }]);
  const saved = (answer: unknown) => keeperSaved([{ questionId: 'citizenships', answer }]);

  it.each([
    ['the same answer', [{ country: 'BR', basis: 'birth' }], true],
    ['another answer', [{ country: 'PT', basis: 'naturalization' }], false],
    ['"Não sei"', null, false],
  ] as const)('the keeper saving %s keeps it: %s', (_name, answer, kept) => {
    expect(proposalKept(question('citizenships'), saved(answer), offered, known)).toBe(kept);
  });
});

describe('shownProposal', () => {
  it.each([
    ['a birth date', 'birthDate', '1984-05-02', '1984-05-02'],
    [
      'citizenships',
      'citizenships',
      [{ country: 'IT', basis: 'descent' }],
      [{ country: 'IT', basis: 'descent' }],
    ],
    [
      'a code that left its dataset',
      'citizenships',
      [{ country: 'XX', basis: 'birth' }],
      undefined,
    ],
    ['an answer of the wrong shape', 'birthDate', 42, undefined],
  ] as const)('reads %s as the questionnaire shows it', (_, id, answer, shown) => {
    expect(shownProposal(question(id), { questionId: id, answer }, known)).toEqual(shown);
  });
});
