import { describe, expect, it } from 'vitest';
import {
  type FeudoConfirmation,
  type FeudoFigures,
  type FeudoLink,
  type HeldAsset,
  type ImportingPerson,
  decimalSchema,
  feudoFigures,
  parseCalendarDate,
  planFeudoImport,
  previewFeudoImport,
  readFeudoSummary,
} from '../../src/index.js';
import summaryExample from '../fixtures/feudo-arca-summary-v1.example.json' with { type: 'json' };

/** Feudo's own synthetic example, so a change of format breaks a test on each side. */
const example = JSON.stringify(summaryExample);
const read = readFeudoSummary(example);
if (!read.ok) throw new Error('The example does not read');
const figures = feudoFigures(read.summary);
const [investment, joint, dollars] = figures.positions.map(({ reference }) => reference);
const salary = figures.incomes[0];
if (investment === undefined || joint === undefined || dollars === undefined || !salary) {
  throw new Error('The example changed');
}

const withSummary = (change: (summary: Record<string, unknown>) => void) => {
  const summary = JSON.parse(example) as Record<string, unknown>;
  change(summary);
  return readFeudoSummary(JSON.stringify(summary));
};

describe('reading a summary file', () => {
  it('reads the example', () => {
    expect(read.summary.positions).toHaveLength(3);
    expect(read.summary.incomes).toHaveLength(2);
  });

  it('keeps names on the device: the figures hold none', () => {
    expect(JSON.stringify(figures)).not.toMatch(/Exemplo|Conta|CDB/);
  });

  it.each([
    ['text that is not JSON', readFeudoSummary('saldo;valor'), 'not_summary'],
    [
      'another document',
      withSummary((summary) => (summary['format'] = 'lgpd-export')),
      'not_summary',
    ],
    ['another version', withSummary((summary) => (summary['version'] = 2)), 'unsupported_version'],
    ['an unknown field', withSummary((summary) => (summary['transactions'] = [])), 'invalid'],
  ])('refuses %s', (_case, result, reason) => {
    expect(result).toEqual({ ok: false, reason });
  });

  it('takes no account name or number where the opaque reference goes', () => {
    const result = withSummary((summary) => {
      const [first] = summary['positions'] as Record<string, unknown>[];
      if (first !== undefined) first['reference'] = 'Banco Exemplo ag 0001 cc 12345-6';
    });
    expect(result).toEqual({ ok: false, reason: 'invalid' });
  });

  it('takes a position without institution and name, as the connection sends it', () => {
    const result = withSummary((summary) => {
      for (const position of summary['positions'] as Record<string, unknown>[]) {
        position['institution'] = null;
        position['name'] = null;
      }
    });
    expect(result.ok).toBe(true);
  });
});

const brl = (amount: number) => ({ amount, currency: 'BRL' }) as const;
const asset = (
  id: string,
  amount: number,
  valuedAt: string,
  {
    kind = 'investment',
    share = '1',
  }: { kind?: 'investment' | 'cash' | 'real_estate'; share?: string } = {},
): HeldAsset => ({
  id,
  share,
  asset: { kind, value: brl(amount), valuedAt: parseCalendarDate(valuedAt) },
});

const typed = '00000000-0000-4000-8000-000000000001';
const nothing: ImportingPerson = { assets: [], links: [] };
const positionLink = (amount: number, valuedAt: string): FeudoLink => ({
  line: 'position',
  reference: investment,
  assetId: typed,
  imported: { value: brl(amount), valuedAt: parseCalendarDate(valuedAt) },
});
const firstPosition = (person: ImportingPerson, from: FeudoFigures = figures) =>
  previewFeudoImport(from, person).positions[0];

describe('previewing positions', () => {
  it('offers each as new, and asks the part of a joint account', () => {
    const preview = previewFeudoImport(figures, nothing);
    expect(preview.positions.map(({ target, share }) => [target, share])).toEqual([
      ['new', '1'],
      ['new', null],
      ['new', '1'],
    ]);
  });

  it('leaves the choice to the person when they already typed one like it', () => {
    expect(firstPosition({ assets: [asset(typed, 100, '2026-01-01')], links: [] })).toMatchObject({
      status: 'new',
      target: null,
    });
  });

  it('leaves out an empty account', () => {
    const empty = {
      ...figures,
      positions: figures.positions.map((position) => ({ ...position, balanceMinor: 0 })),
    };
    expect(firstPosition(nothing, empty)).toMatchObject({ target: 'skip' });
  });

  it('cannot take a currency Arca does not hold', () => {
    const odd = {
      ...figures,
      positions: figures.positions.map((position) => ({ ...position, currency: 'XAU' })),
    };
    expect(firstPosition(nothing, odd)).toMatchObject({ status: 'unsupported', target: 'skip' });
  });

  it.each([
    ['updates the linked asset', 100, '2026-11-01', 100, '2026-11-01', 'update', typed],
    ['keeps an equal one', 4200000, '2026-12-10', 4200000, '2026-12-10', 'unchanged', typed],
    ['leaves a value edited by hand', 150, '2026-11-01', 100, '2026-11-01', 'edited', 'skip'],
    ['leaves a date edited by hand', 100, '2026-11-02', 100, '2026-11-01', 'edited', 'skip'],
    ['ignores an older file', 100, '2026-12-20', 100, '2026-12-20', 'older', 'skip'],
    [
      'takes a balance another import already wrote',
      4200000,
      '2026-12-10',
      100,
      '2026-11-01',
      'unchanged',
      typed,
    ],
  ])('%s', (_case, held, heldAt, imported, importedAt, status, target) => {
    const person = {
      assets: [asset(typed, held, heldAt, { share: '0.5' })],
      links: [positionLink(imported, importedAt)],
    };
    expect(firstPosition(person)).toMatchObject({ status, target, share: '0.5' });
  });

  it('leaves an asset turned into something an account is not', () => {
    const person = {
      assets: [asset(typed, 100, '2026-11-01', { kind: 'real_estate' })],
      links: [positionLink(100, '2026-11-01')],
    };
    expect(firstPosition(person)).toMatchObject({ status: 'edited', target: 'skip' });
  });

  it('offers a removed line as new', () => {
    expect(firstPosition({ assets: [], links: [positionLink(100, '2026-11-01')] })).toMatchObject({
      status: 'new',
      target: 'new',
    });
  });

  it('warns of a bank last read before the newest month the incomes count', () => {
    const stale = {
      ...figures,
      positions: figures.positions.map((position) => ({
        ...position,
        readOn: parseCalendarDate('2026-10-31'),
      })),
    };
    expect(firstPosition(nothing, stale)).toMatchObject({ stale: true });
    expect(firstPosition(nothing)).toMatchObject({ stale: false });
  });
});

const income = (amount: number, kind: 'active' | 'passive' = 'active') => ({
  kind,
  monthly: brl(amount),
  sourceCountry: 'BR',
});
const salaryLink = (amount: number, adjusted = false, month = '2026-11'): FeudoLink => ({
  line: 'income',
  reference: 'income.salary',
  imported: { ...income(amount), month },
  adjusted,
});
const firstIncome = (person: ImportingPerson) => previewFeudoImport(figures, person).incomes[0];

describe('previewing incomes', () => {
  it.each([
    ['income.salary', 'active'],
    ['income.self-employed', 'active'],
    ['income.benefits', 'active'],
    ['income.yields', 'passive'],
    ['income.rent-received', 'passive'],
    ['income.profit-distribution', null],
    ['income.other', null],
  ] as const)('suggests for %s the kind %s, from Brazil', (category, kind) => {
    const [line] = previewFeudoImport(
      { positions: [], incomes: [{ ...salary, category }] },
      nothing,
    ).incomes;
    expect(line).toMatchObject({ kind, sourceCountry: 'BR', target: 'new' });
  });

  it.each([
    ['updates the linked income', [income(100)], salaryLink(100), 'update', 0],
    ['keeps an equal one', [income(920000)], salaryLink(920000), 'unchanged', 0],
    ['leaves an amount adjusted on import', [income(100)], salaryLink(100, true), 'edited', 'skip'],
    ['asks about an amount edited by hand', [income(150)], salaryLink(100), 'unmatched', null],
    ['offers a removed one as new', [], salaryLink(100), 'new', 'new'],
    [
      'asks about a kind edited by hand',
      [income(100, 'passive')],
      salaryLink(100),
      'unmatched',
      null,
    ],
    [
      'asks about a country edited by hand',
      [{ ...income(100), sourceCountry: 'PT' }],
      salaryLink(100),
      'unmatched',
      null,
    ],
    [
      'asks about a removed one while another income could be it',
      [income(5, 'passive')],
      salaryLink(100),
      'unmatched',
      null,
    ],
    ['ignores an older file', [income(100)], salaryLink(100, false, '2026-12'), 'older', 'skip'],
  ])('%s', (_case, incomes, link, status, target) => {
    expect(firstIncome({ assets: [], incomes, links: [link] })).toMatchObject({ status, target });
  });

  it('leaves the choice to the person when they already typed one like it', () => {
    expect(firstIncome({ assets: [], incomes: [income(5)], links: [] })).toMatchObject({
      status: 'new',
      target: null,
    });
  });
});

const countries = new Set(['BR', 'PT']);
const confirmation = (changes: Partial<FeudoConfirmation>): FeudoConfirmation => ({
  revision: 'A'.repeat(43),
  figures,
  positions: [],
  incomes: [],
  ...changes,
});
const reais = (amount: string) => decimalSchema.parse(amount);
const takeSalary = (monthly: string, replaces?: string) => ({
  category: 'income.salary' as const,
  kind: 'active' as const,
  monthly: reais(monthly),
  sourceCountry: 'BR',
  replaces:
    replaces === undefined
      ? null
      : {
          kind: 'active' as const,
          monthly: { amount: reais(replaces), currency: 'BRL' },
          sourceCountry: 'BR',
        },
});
const planned = (changes: Partial<FeudoConfirmation>, person: ImportingPerson) => {
  const result = planFeudoImport(confirmation(changes), person, countries);
  if (!result.ok) throw new Error(result.reason);
  return result.plan;
};

describe('planning what to save', () => {
  it('adds the confirmed positions, each with its link', () => {
    const plan = planned(
      { positions: [{ reference: joint, target: 'new', share: '0.5', liquid: true }] },
      nothing,
    );
    expect(plan.assets).toEqual([
      {
        share: '0.5',
        asset: {
          kind: 'cash',
          value: brl(845000),
          valuedAt: '2026-12-09',
          liquid: true,
        },
      },
    ]);
    expect(plan.positionLinks).toEqual([
      { reference: joint, imported: { value: brl(845000), valuedAt: '2026-12-09' } },
    ]);
    expect(plan.incomes).toBeNull();
  });

  it('updates a linked asset in place, keeping what the file does not say', () => {
    const held = asset(typed, 100, '2026-11-01', { kind: 'cash' });
    const plan = planned(
      { positions: [{ reference: investment, target: typed, share: '1', liquid: false }] },
      { assets: [{ ...held, asset: { ...held.asset, liquid: false } }], links: [] },
    );
    expect(plan.assets).toEqual([
      {
        id: typed,
        share: '1',
        asset: { kind: 'cash', value: brl(4200000), valuedAt: '2026-12-10', liquid: false },
      },
    ]);
  });

  it('clears a liquidity the person says they do not know', () => {
    const held = asset(typed, 100, '2026-11-01', { kind: 'cash' });
    const plan = planned(
      { positions: [{ reference: investment, target: typed, share: '1', liquid: null }] },
      { assets: [{ ...held, asset: { ...held.asset, liquid: true } }], links: [] },
    );
    expect(plan.assets[0]?.asset).not.toHaveProperty('liquid');
  });

  it('remembers an amount the person adjusted', () => {
    const plan = planned({ incomes: [takeSalary('4600')] }, nothing);
    expect(plan.incomes).toEqual([income(460000)]);
    expect(plan.incomeLinks).toEqual([
      {
        line: 'income',
        reference: 'income.salary',
        imported: { ...income(460000), month: '2026-11' },
        adjusted: true,
      },
    ]);
  });

  it('replaces the income the preview showed, and leaves the others', () => {
    const plan = planned(
      {
        incomes: [takeSalary('9200', '1')],
      },
      { assets: [], incomes: [income(5), income(100)], links: [] },
    );
    expect(plan.incomes).toEqual([income(5), income(920000)]);
    expect(plan.incomeLinks[0]?.adjusted).toBe(false);
  });

  it.each([
    ['a position the file does not hold', { reference: 'gone', target: 'new' as const }],
    ['an asset the person does not hold', { reference: investment, target: typed }],
  ])('refuses %s', (_case, line) => {
    expect(
      planFeudoImport(
        confirmation({ positions: [{ ...line, share: '1', liquid: null }] }),
        nothing,
        countries,
      ),
    ).toEqual({ ok: false, reason: 'case_invalid' });
  });

  it('refuses one asset for two lines', () => {
    const line = { target: typed, share: '1', liquid: null };
    expect(
      planFeudoImport(
        confirmation({
          positions: [
            { ...line, reference: investment },
            { ...line, reference: joint },
          ],
        }),
        { assets: [asset(typed, 1, '2026-01-01')], links: [] },
        countries,
      ),
    ).toEqual({ ok: false, reason: 'case_invalid' });
  });

  it('refuses to replace an income that changed since the preview', () => {
    expect(
      planFeudoImport(
        confirmation({
          incomes: [takeSalary('9200', '2')],
        }),
        { assets: [], incomes: [income(100)], links: [] },
        countries,
      ),
    ).toEqual({ ok: false, reason: 'case_invalid' });
  });

  it('refuses a source country the dataset does not have', () => {
    const line = { ...takeSalary('9200'), sourceCountry: 'ZZ' };
    expect(planFeudoImport(confirmation({ incomes: [line] }), nothing, countries)).toEqual({
      ok: false,
      reason: 'case_invalid',
    });
  });

  it('refuses more incomes than a person holds', () => {
    expect(
      planFeudoImport(
        confirmation({ incomes: [takeSalary('9200')] }),
        { assets: [], incomes: Array.from({ length: 20 }, () => income(1)), links: [] },
        countries,
      ),
    ).toEqual({ ok: false, reason: 'case_limit' });
  });
});
