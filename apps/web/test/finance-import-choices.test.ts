import type { FeudoPreview, FeudoSummary } from '@arca/api-contract/client';
import { describe, expect, it } from 'vitest';
import {
  confirmationOf,
  initialChoices,
  positionNames,
  retargetIncome,
  retargetPosition,
  tally,
} from '../src/finance-import/choices.js';

const asset = '00000000-0000-4000-8000-000000000001';
const reais = (amount: string) => ({ amount, currency: 'BRL' });
const preview = {
  positions: [
    {
      reference: 'joint',
      status: 'new',
      balance: reais('8450'),
      target: null,
      share: null,
      liquid: null,
      stale: false,
    },
    {
      reference: 'kept',
      status: 'edited',
      balance: reais('1'),
      target: 'skip',
      share: '0.5',
      liquid: true,
      stale: false,
    },
  ],
  incomes: [
    {
      category: 'income.salary',
      status: 'update',
      target: 0,
      kind: 'active',
      sourceCountry: 'BR',
      average: reais('9200.5'),
      monthly: reais('9200.5'),
    },
    {
      category: 'income.other',
      status: 'new',
      target: 'new',
      kind: null,
      sourceCountry: 'BR',
      average: reais('10'),
      monthly: reais('10'),
    },
  ],
  assets: [
    {
      id: asset,
      kind: 'cash',
      value: reais('1'),
      valuedAt: '2026-01-01',
      share: '0.25',
      liquid: true,
    },
  ],
  currentIncomes: [{ kind: 'active', monthly: reais('100'), sourceCountry: 'BR' }],
} as unknown as FeudoPreview;

describe('the choices of an import', () => {
  it('opens with what the preview suggests, leaving a joint share and a choice empty', () => {
    const choices = initialChoices(preview);
    expect(choices.positions.get('joint')).toEqual({ target: '', share: '', liquid: 'unknown' });
    expect(choices.incomes.get('income.salary')).toMatchObject({ target: '0', monthly: '9200,5' });
    expect(tally(choices)).toEqual({ chosen: 2, undecided: 1 });
  });

  it('takes the share and liquidity of the asset a line is linked to', () => {
    const choice = { target: '', share: '', liquid: 'unknown' } as const;
    expect(retargetPosition(choice, asset, preview, true)).toEqual({
      target: asset,
      share: '25',
      liquid: 'yes',
    });
    expect(retargetPosition(choice, 'new', preview, true).share).toBe('');
    expect(retargetPosition(choice, 'new', preview, false).share).toBe('100');
  });

  it('keeps the kind and country of the income a line replaces', () => {
    const choice = { target: '', kind: 'passive', monthly: '10', sourceCountry: 'PT' };
    const line = {
      category: 'income.other',
      status: 'new',
      monthly: { amount: '10', currency: 'BRL' },
      average: { amount: '10', currency: 'BRL' },
      target: 'new',
      kind: null,
      sourceCountry: 'PT',
    } as const;
    const replacing = retargetIncome(choice, '0', preview, line);
    expect(replacing).toEqual({ target: '0', kind: 'active', monthly: '10', sourceCountry: 'BR' });
    expect(retargetIncome(replacing, 'new', preview, line)).toEqual({
      target: 'new',
      kind: '',
      monthly: '10',
      sourceCountry: 'PT',
    });
    expect(retargetIncome(choice, 'new', preview, line)).toEqual({ ...choice, target: 'new' });
  });

  it('sends only the lines marked to save, with their figures alone', () => {
    const choices = initialChoices(preview);
    const figures = {
      positions: [{ reference: 'joint' }, { reference: 'kept' }],
      incomes: [{ category: 'income.salary' }, { category: 'income.other' }],
    } as unknown as Parameters<typeof confirmationOf>[0];
    const revision = 'r'.repeat(43);
    const sent = confirmationOf(
      figures,
      { preview, revision },
      {
        positions: new Map(choices.positions).set('joint', {
          target: asset,
          share: '50',
          liquid: 'no',
        }),
        incomes: new Map(choices.incomes).set('income.other', {
          target: 'skip',
          kind: '',
          monthly: '10',
          sourceCountry: 'BR',
        }),
      },
    );
    expect(sent.revision).toBe(revision);
    expect(sent.figures).toEqual({
      positions: [{ reference: 'joint' }],
      incomes: [{ category: 'income.salary' }],
    });
    expect(sent.positions).toEqual([
      { reference: 'joint', target: asset, share: '0.5', liquid: false },
    ]);
    expect(sent.incomes).toEqual([
      {
        category: 'income.salary',
        kind: 'active',
        monthly: '9200.5',
        sourceCountry: 'BR',
        replaces: preview.currentIncomes[0],
      },
    ]);
  });
});

it('numbers the accounts the file does not name', () => {
  const position = (reference: string, institution: string | null, name: string | null) =>
    ({ reference, institution, name }) as FeudoSummary['positions'][number];
  expect([
    ...positionNames([
      position('a', null, null),
      position('b', 'Banco Exemplo', 'Conta'),
      position('c', 'Banco Exemplo', null),
      position('d', null, null),
    ]).values(),
  ]).toEqual([1, 'Banco Exemplo · Conta', 'Banco Exemplo', 2]);
});
