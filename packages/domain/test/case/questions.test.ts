import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  coupleEdgeSchema,
  incomeSchema,
  parentEdgeSchema,
  qualificationSchema,
} from '../../src/case/snapshot.js';
import {
  type Question,
  type QuestionState,
  type HeldAsset,
  answerOf,
  applyAnswers,
  heldAssetChanges,
  parseCalendarDate,
  parsePartialDate,
  profileMarkers,
  questionFlow,
  questionSteps,
  relatedBy,
  storedAssetSchema,
  storedFinancesSchema,
  storedProfileFactsSchema,
} from '../../src/index.js';

/** Synthetic IDs only. */
const ana = '0b9c3d6e-1f2a-4b5c-8d7e-9f0a1b2c3d4e';
const bruno = '1c0d4e7f-2a3b-4c5d-9e8f-0a1b2c3d4e5f';
const child = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
const house = '8b7c6d5e-4f3a-4b2c-8d9e-8f7a6b5c4d3e';
const marriage = '9c8d7e6f-5a4b-4c3d-9e0f-9a8b7c6d5e4f';
const parenthood = 'ad9e8f7a-6b5c-4d4e-8f1a-0b9c8d7e6f5a';

const known = {
  countries: new Set(['BR', 'PT', 'US', 'IT']),
  formerCountries: new Set(['YUCS']),
  occupations: new Set(['2211', '2512']),
  studyFields: new Set(['0912', '0613']),
};

const empty: QuestionState = {
  facts: {},
  dependsOn: null,
  finances: undefined,
  assets: [],
  relationships: [],
};

const withFamily: QuestionState = {
  ...empty,
  relationships: [
    {
      id: marriage,
      relationship: {
        kind: 'spouse',
        from: ana,
        to: bruno,
        details: { start: parsePartialDate('2010-05') },
      },
    },
    { id: parenthood, relationship: { kind: 'parent', from: ana, to: child, details: {} } },
  ],
};

const question = (id: string): Question => {
  const found = questionFlow.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(id);
  return found;
};

/** The keys of an object schema, through optional and array wrappers. */
function keysOf(schema: z.ZodType): string[] {
  let current: unknown = schema;
  for (;;) {
    if (typeof current !== 'object' || current === null) return [];
    if ('unwrap' in current && typeof current.unwrap === 'function') {
      current = (current.unwrap as () => unknown).call(current);
    } else if ('element' in current) {
      current = current.element;
    } else if ('shape' in current && typeof current.shape === 'object' && current.shape !== null) {
      return Object.keys(current.shape);
    } else {
      return [];
    }
  }
}

const fieldsOf = (id: string) => {
  const { input } = question(id);
  return input.kind === 'list' ? input.fields.map(({ key }) => key) : [];
};

describe('the guided questions cover the storage schemas (spec 0007, R4)', () => {
  it('asks for every profile fact, and every list item field', () => {
    for (const key of Object.keys(storedProfileFactsSchema.shape)) {
      if (key === 'recordedInFull') continue;
      const asked = questionFlow.find(({ target }) => target.kind === 'fact' && target.key === key);
      expect(asked, key).toBeDefined();
      if (asked?.input.kind === 'list') {
        const shape =
          storedProfileFactsSchema.shape[key as keyof typeof storedProfileFactsSchema.shape];
        expect(fieldsOf(asked.id).sort(), key).toEqual(keysOf(shape).sort());
      }
    }
  });

  it('asks about every completeness marker', () => {
    const markers = questionFlow.flatMap(({ target }) =>
      target.kind === 'marker' ? [target.marker] : [],
    );
    expect(markers.sort()).toEqual([...profileMarkers].sort());
    expect(questionFlow.some(({ target }) => target.kind === 'assetsMarker')).toBe(true);
  });

  it('asks for the finances, the dependence, the assets and the relationship details', () => {
    expect(Object.keys(storedFinancesSchema.shape).sort()).toEqual([
      'assetsRecordedInFull',
      'incomes',
    ]);
    expect(fieldsOf('incomes').sort()).toEqual(Object.keys(incomeSchema.shape).sort());
    expect(questionFlow.some(({ target }) => target.kind === 'dependence')).toBe(true);
    expect(fieldsOf('assets').sort()).toEqual(
      [...Object.keys(storedAssetSchema.shape), 'share'].sort(),
    );
    const { input } = question('relationships');
    if (input.kind !== 'relationships') throw new Error('relationships');
    expect(input.couple.map(({ key }) => key).sort()).toEqual(
      Object.keys(coupleEdgeSchema.shape)
        .filter((key) => key !== 'kind' && key !== 'people')
        .sort(),
    );
    expect(input.parent.map(({ key }) => key).sort()).toEqual(
      Object.keys(parentEdgeSchema.shape)
        .filter((key) => !['kind', 'parent', 'child'].includes(key))
        .sort(),
    );
  });

  it('keeps every question in a step, each ID once', () => {
    const ids = questionFlow.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { step } of questionFlow) expect(questionSteps).toContain(step);
  });
});

describe('answering the guided questions (spec 0007, R4)', () => {
  const apply = (state: QuestionState, answers: Record<string, unknown>) =>
    applyAnswers(
      state,
      Object.entries(answers).map(([questionId, answer]) => ({
        questionId: questionId as never,
        answer,
      })),
      known,
    );

  it('saves facts, with partial dates, and reads them back', () => {
    const applied = apply(empty, {
      birthDate: '1985-04',
      citizenships: [{ country: 'BR', basis: 'birth', lost: 'none' }, { country: 'YUCS' }],
      residenceCountry: 'BR',
      languages: [{ language: 'pt', level: 'native' }],
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.state.facts).toEqual({
      birthDate: '1985-04',
      citizenships: [{ country: 'BR', basis: 'birth', lost: 'none' }, { country: 'YUCS' }],
      residenceCountry: 'BR',
      languages: [{ language: 'pt', level: 'native' }],
    });
    expect(answerOf(question('birthDate'), applied.state)).toBe('1985-04');
    expect(answerOf(question('studying'), applied.state)).toBeUndefined();
  });

  it('saves work periods with their label, leaving out what is not known', () => {
    const periods = [
      {
        label: 'Clínica',
        occupation: '2211',
        relation: 'employee',
        capacity: 'manager',
        fullTime: false,
        employerCountry: 'BR',
        workplaceCountry: 'BR',
        start: '2019-03',
        end: 'none',
      },
      { occupation: '2512', relation: 'contractor', start: '2012', end: '2019-02' },
      { relation: 'owner', business: house },
    ];
    const applied = apply(empty, { workPeriods: periods });
    expect(applied.ok && applied.state.facts).toEqual({ workPeriods: periods });
    if (!applied.ok) return;
    expect(answerOf(question('workPeriods'), applied.state)).toEqual(periods);
    const none = apply(applied.state, { workPeriods: [] });
    expect(none.ok && none.state.facts).toEqual({ workPeriods: [] });
    const unknown = apply(applied.state, { workPeriods: null });
    expect(unknown.ok && unknown.state.facts).toEqual({});
  });

  it('saves qualifications and registrations, leaving out what is not known', () => {
    const qualifications = [
      { level: 7, field: '0912', country: 'BR', status: 'completed', completed: '2012-12' },
      { level: 6, country: 'YUCS', status: 'incomplete' },
    ];
    const registrations = [{ country: 'BR', occupation: '2211', since: '2013-02' }, {}];
    const applied = apply(empty, { educationLevel: 7, qualifications, registrations });
    expect(applied.ok && applied.state.facts).toEqual({
      educationLevel: 7,
      qualifications,
      registrations,
    });
    if (!applied.ok) return;
    expect(answerOf(question('qualifications'), applied.state)).toEqual(qualifications);
    expect(question('qualifications').step).toBe('studies');
    expect(question('registrations').step).toBe('work');
    const none = apply(applied.state, { qualifications: [], registrations: null });
    expect(none.ok && none.state.facts).toEqual({ educationLevel: 7, qualifications: [] });
  });

  it('refuses a qualification above the education level, either way round', () => {
    const master = [{ level: 7, status: 'completed' }];
    expect(apply(empty, { educationLevel: 6, qualifications: master }).ok).toBe(false);
    const held = apply(empty, { educationLevel: 7, qualifications: master });
    if (!held.ok) throw new Error('refused');
    expect(apply(held.state, { educationLevel: 6 }).ok).toBe(false);
    expect(apply(held.state, { educationLevel: null }).ok).toBe(true);
  });

  it('takes an unfinished course above the education level, which it never raises', () => {
    const dropped = [{ level: 6, field: '0613', status: 'incomplete' }];
    const studying = [{ level: 7, status: 'studying' }];
    expect(apply(empty, { educationLevel: 3, qualifications: dropped }).ok).toBe(true);
    expect(apply(empty, { educationLevel: 6, qualifications: studying }).ok).toBe(true);
    expect(apply(empty, { qualifications: [{ status: 'incomplete', completed: '2010' }] }).ok).toBe(
      false,
    );
  });

  it('refuses a completion date on a course that was not finished, whatever writes it', () => {
    expect(qualificationSchema.safeParse({ status: 'studying', completed: '2010' }).success).toBe(
      false,
    );
    expect(qualificationSchema.safeParse({ completed: '2010' }).success).toBe(true);
  });

  it('reads a qualification recorded without a status as a finished one', () => {
    const state = { ...empty, facts: { qualifications: [{ level: 6 }] } };
    expect(answerOf(question('qualifications'), state)).toEqual([
      { level: 6, status: 'completed' },
    ]);
  });

  it('saves a job offer’s occupation, salary and sponsorship, each of which may be unknown', () => {
    const offers = [
      {
        country: 'PT',
        sector: 'Q',
        temporary: false,
        occupation: '2211',
        annualSalary: { amount: '48000.5', currency: 'EUR' },
        sponsored: true,
      },
      { country: 'US', sector: 'J', temporary: true },
    ];
    const applied = apply(empty, { jobOffers: offers });
    expect(applied.ok && applied.state.facts).toEqual({
      jobOffers: [
        { ...offers[0], annualSalary: { amount: 4_800_050, currency: 'EUR' } },
        offers[1],
      ],
    });
    if (!applied.ok) return;
    expect(answerOf(question('jobOffers'), applied.state)).toEqual(offers);
  });

  it('saves residence periods, leaving out what is not known', () => {
    const periods = [
      { country: 'PT', basis: 'temporary_residence', start: '2023-02', end: 'none' },
      { country: 'BR', start: '1990', end: '2023-01' },
    ];
    const applied = apply(empty, { residencePeriods: periods });
    expect(applied.ok && applied.state.facts).toEqual({ residencePeriods: periods });
    if (!applied.ok) return;
    expect(answerOf(question('residencePeriods'), applied.state)).toEqual(periods);
    const none = apply(applied.state, { residencePeriods: [] });
    expect(none.ok && none.state.facts).toEqual({ residencePeriods: [] });
    const unknown = apply(applied.state, { residencePeriods: null });
    expect(unknown.ok && unknown.state.facts).toEqual({});
  });

  it('takes "Não sei" as leaving the fact out', () => {
    const answered = apply(empty, { studying: true, educationLevel: 6 });
    if (!answered.ok) throw new Error('refused');
    const unknown = apply(answered.state, { studying: null });
    expect(unknown.ok && unknown.state.facts).toEqual({ educationLevel: 6 });
  });

  it('keeps amounts exact: decimal units in the answer, minor units in storage', () => {
    const applied = apply(empty, {
      incomes: [
        { kind: 'active', monthly: { amount: '9000.5', currency: 'BRL' }, sourceCountry: 'BR' },
      ],
    });
    if (!applied.ok) throw new Error('refused');
    expect(applied.state.finances).toEqual({
      incomes: [
        { kind: 'active', monthly: { amount: 900050, currency: 'BRL' }, sourceCountry: 'BR' },
      ],
      assetsRecordedInFull: false,
    });
    expect(answerOf(question('incomes'), applied.state)).toEqual([
      { kind: 'active', monthly: { amount: '9000.5', currency: 'BRL' }, sourceCountry: 'BR' },
    ]);
  });

  it('sets a completeness marker only on yes', () => {
    const yes = apply(withFamily, { allChildren: true, allSpouses: false, allAssets: true });
    if (!yes.ok) throw new Error('refused');
    expect(yes.state.facts.recordedInFull).toEqual(['children']);
    expect(yes.state.finances?.assetsRecordedInFull).toBe(true);
    const unsure = apply(yes.state, { allChildren: null });
    expect(unsure.ok && unsure.state.facts.recordedInFull).toBeUndefined();
    expect(relatedBy(ana, 'children', withFamily.relationships)).toEqual([child]);
    expect(relatedBy(child, 'parents', withFamily.relationships)).toEqual([ana]);
    expect(relatedBy(bruno, 'spouses', withFamily.relationships)).toEqual([ana]);
    expect(relatedBy(ana, 'partners', withFamily.relationships)).toEqual([]);
  });

  it('lists held assets, new ones without an ID, and keeps the ones it does not name', () => {
    const state: QuestionState = {
      ...empty,
      assets: [
        {
          id: house,
          asset: {
            kind: 'real_estate',
            value: { amount: 50000000, currency: 'BRL' },
            valuedAt: parseCalendarDate('2026-01-10'),
          },
          share: '0.5',
        },
      ],
    };
    expect(answerOf(question('assets'), state)).toEqual([
      {
        id: house,
        kind: 'real_estate',
        value: { amount: '500000', currency: 'BRL' },
        valuedAt: '2026-01-10',
        share: '0.5',
      },
    ]);
    const newCash = {
      kind: 'cash',
      value: { amount: '100.25', currency: 'EUR' },
      valuedAt: '2026-11-01',
      liquid: true,
      share: '1',
    };
    const applied = apply(state, { assets: [newCash] });
    const added = {
      asset: {
        kind: 'cash',
        value: { amount: 10025, currency: 'EUR' },
        valuedAt: '2026-11-01',
        liquid: true,
      },
      share: '1',
    };
    expect(applied.ok && applied.state.assets).toEqual([state.assets[0], added]);
    const dropped = apply(state, { assets: [{ id: house, dropped: true }] });
    expect(dropped.ok && dropped.state.assets).toEqual([]);
    for (const refused of [
      [
        { id: house, dropped: true },
        { id: house, dropped: true },
      ],
      [{ dropped: true }],
      [{ id: house, dropped: true, share: '1' }],
      [{ id: house, dropped: false }],
      [{ id: marriage, dropped: true }],
      [{ ...newCash, country: 'BR' }],
      [{ ...newCash, kind: 'business', employees: -1 }],
      [{ ...newCash, kind: 'business', country: 'XX' }],
    ]) {
      expect(apply(state, { assets: refused }).ok, JSON.stringify(refused)).toBe(false);
    }
    const business = apply(state, {
      assets: [
        { ...newCash, kind: 'business', country: 'BR', operatingSince: '2018-05', employees: 6 },
      ],
    });
    expect(business.ok && business.state.assets[1]?.asset).toMatchObject({
      kind: 'business',
      country: 'BR',
      operatingSince: '2018-05',
      employees: 6,
    });
  });

  it('asks the business fields of a business only', () => {
    const fields = questionFlow.find(({ id }) => id === 'assets')?.input;
    const businessOnly =
      fields?.kind === 'list'
        ? fields.fields.flatMap((field) =>
            'onlyWhen' in field && field.onlyWhen.value === 'business' ? [field.key] : [],
          )
        : [];
    expect(businessOnly).toEqual(['country', 'operatingSince', 'employees']);
  });

  it("asks a parent link's start and custody start of an adoption only", () => {
    const input = question('relationships').input;
    const asked = input.kind === 'relationships' ? input.parent : [];
    expect(asked.map(({ key, onlyWhen }) => [key, onlyWhen])).toEqual([
      ['parentKind', undefined],
      ['custody', undefined],
      ['start', { key: 'parentKind', value: 'adoptive' }],
      ['custodyStart', { key: 'parentKind', value: 'adoptive' }],
    ]);
  });

  it('keeps a date a biological link already holds', () => {
    const details = { parentKind: 'biological', start: '2015-03', custodyStart: '2016' };
    const saved = apply(withFamily, {
      relationships: [
        { id: marriage, kind: 'spouse', from: ana, to: bruno, start: '2010-05' },
        { id: parenthood, kind: 'parent', from: ana, to: child, ...details },
      ],
    });
    expect(saved.ok && saved.state.relationships[1]?.relationship.details).toEqual(details);
  });

  it('works out the owner rows to drop and the assets, fields and shares to write', () => {
    const cash = {
      kind: 'cash',
      value: { amount: 100, currency: 'BRL' },
      valuedAt: parseCalendarDate('2026-01-10'),
    } as const;
    const before: HeldAsset[] = [
      { id: house, asset: cash, share: '0.500000' },
      { id: marriage, asset: cash, share: '1' },
      { id: parenthood, asset: cash, share: '1' },
    ];
    const moved = { ...cash, value: { amount: 200, currency: 'BRL' } } as const;
    expect(
      heldAssetChanges(before, [
        { id: house, asset: cash, share: '0.5' },
        { id: marriage, asset: moved, share: '0.25' },
        { asset: cash, share: '1' },
      ]),
    ).toEqual({
      dropped: [parenthood],
      added: [{ asset: cash, share: '1' }],
      updated: [{ id: marriage, asset: moved }],
      reshared: [{ id: marriage, share: '0.25' }],
    });
  });

  it('refuses an answer left out, and an amount finer than the currency', () => {
    expect(apply(empty, { studying: undefined }).ok).toBe(false);
    const money = (amount: string) => [
      { kind: 'active', monthly: { amount, currency: 'BRL' }, sourceCountry: 'BR' },
    ];
    expect(apply(empty, { incomes: money('10.505') }).ok).toBe(false);
    const trailing = apply(empty, { incomes: money('10.500') });
    expect(trailing.ok && trailing.state.finances?.incomes?.[0]?.monthly.amount).toBe(1050);
  });

  it('edits relationship details, never their ends or kinds', () => {
    const answer = answerOf(question('relationships'), withFamily);
    expect(answer).toEqual([
      { id: marriage, kind: 'spouse', from: ana, to: bruno, start: '2010-05' },
      { id: parenthood, kind: 'parent', from: ana, to: child },
    ]);
    const applied = apply(withFamily, {
      relationships: [
        { id: marriage, kind: 'spouse', from: ana, to: bruno, start: '2010-05', end: 'none' },
        {
          id: parenthood,
          kind: 'parent',
          from: ana,
          to: child,
          parentKind: 'biological',
          custody: 'full',
        },
      ],
    });
    expect(
      applied.ok && applied.state.relationships.map(({ relationship }) => relationship.details),
    ).toEqual([
      { start: '2010-05', end: 'none' },
      { parentKind: 'biological', custody: 'full' },
    ]);
    expect(
      apply(withFamily, {
        relationships: [
          { id: marriage, kind: 'partner', from: ana, to: bruno },
          { id: parenthood, kind: 'parent', from: ana, to: child },
        ],
      }).ok,
    ).toBe(false);
  });

  it.each([
    ['a date that is not one', { birthDate: '1985-13' }],
    ['a country outside the pinned list', { residenceCountry: 'XX' }],
    ['a former state where only current countries go', { residenceCountry: 'YUCS' }],
    ['a language outside ISO 639-1', { languages: [{ language: 'xx', level: 'B2' }] }],
    ['a choice outside its set', { educationLevel: 9 }],
    ['an occupation outside the classification', { workPeriods: [{ occupation: '9999' }] }],
    ['a work period that ends before it starts', { workPeriods: [{ start: '2020', end: '2019' }] }],
    ['a label with outer spaces', { workPeriods: [{ label: ' Clínica' }] }],
    ['a residence period in a country not pinned', { residencePeriods: [{ country: 'QM' }] }],
    [
      'a residence period that ends before it starts',
      { residencePeriods: [{ country: 'PT', start: '2020', end: '2019' }] },
    ],
    ['a residence basis outside its set', { residencePeriods: [{ country: 'PT', basis: 'visa' }] }],
    ['a work relation outside its set', { workPeriods: [{ relation: 'intern' }] }],
    ['a business named by something other than its ID', { workPeriods: [{ business: 'a1' }] }],
    [
      'a business on a work period that is not at the person’s own company',
      { workPeriods: [{ relation: 'employee', business: '8b7c6d5e-4f3a-4b2c-8d9e-8f7a6b5c4d3e' }] },
    ],
    ['a field of study outside the classification', { qualifications: [{ field: '9999' }] }],
    ['a qualification level outside ISCED', { qualifications: [{ level: 9 }] }],
    [
      'a registration occupation outside the classification',
      { registrations: [{ occupation: '9999' }] },
    ],
    ['a registration country outside the pinned list', { registrations: [{ country: 'XX' }] }],
    [
      'a job offer’s occupation outside the classification',
      { jobOffers: [{ country: 'US', sector: 'J', temporary: false, occupation: '9999' }] },
    ],
    [
      'a job offer’s salary in more decimals than the currency has',
      {
        jobOffers: [
          {
            country: 'US',
            sector: 'J',
            temporary: false,
            annualSalary: { amount: '1.001', currency: 'USD' },
          },
        ],
      },
    ],
    [
      'a field the item does not have',
      { jobOffers: [{ country: 'US', sector: 'A', temporary: true, extra: 1 }] },
    ],
    [
      'an amount finer than the currency',
      {
        incomes: [
          { kind: 'active', monthly: { amount: '1.001', currency: 'BRL' }, sourceCountry: 'BR' },
        ],
      },
    ],
    [
      'an amount in minor units',
      {
        incomes: [
          { kind: 'active', monthly: { amount: 100, currency: 'BRL' }, sourceCountry: 'BR' },
        ],
      },
    ],
    [
      'an asset ID the person does not hold',
      {
        assets: [
          {
            id: house,
            kind: 'cash',
            value: { amount: '1', currency: 'BRL' },
            valuedAt: '2026-11-01',
            share: '1',
          },
        ],
      },
    ],
    [
      'a share of nothing',
      {
        assets: [
          {
            kind: 'cash',
            value: { amount: '1', currency: 'BRL' },
            valuedAt: '2026-11-01',
            share: '0',
          },
        ],
      },
    ],
    ['dependence that is not a list of people', { dependsOn: 'everyone' }],
    ['a marker answered with text', { allChildren: 'yes' }],
    ['an unknown question', { favouriteColour: 'blue' }],
  ])('refuses %s', (_case, answers) => {
    expect(apply(empty, answers).ok).toBe(false);
  });
});
