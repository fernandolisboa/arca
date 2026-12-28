import { z } from 'zod';
import { calendarDateSchema } from '../calendar/calendar-date.js';
import { minorUnitExponents, unitsAmount } from '../money/currency.js';
import { decimalSchema } from '../money/decimal.js';
import { moneySchema } from '../money/money.js';
import {
  type FeudoFigures,
  type FeudoIncomeCategory,
  type FeudoPosition,
  feudoFiguresSchema,
  feudoIncomeCategories,
} from './feudo-summary.js';
import { type HeldAsset, storedMoney } from './questions.js';
import { unitsMoneySchema } from './shown-result.js';
import { type assetKinds, countryCodeSchema, incomeKinds, incomeSchema } from './snapshot.js';
import { storedOwnerShareSchema } from './storage.js';

/*
 * Bringing a Feudo summary into one person's finances (arca#630): each line of the file matched to
 * what the case already has, and the lines the person confirmed turned into the assets and incomes
 * to save. A link remembers which Feudo position or income category a saved line came from and
 * what was saved then, so a later file updates the line, and a line the person changed since is
 * left as they set it.
 */

type Income = z.infer<typeof incomeSchema>;
type AssetKind = (typeof assetKinds)[number];

/** A balance as it was saved on an asset. */
export const importedBalanceSchema = z.strictObject({
  value: moneySchema,
  valuedAt: calendarDateSchema,
});
export type ImportedBalance = z.infer<typeof importedBalanceSchema>;

export type FeudoLink =
  | {
      readonly line: 'position';
      readonly reference: string;
      readonly assetId: string;
      readonly imported: ImportedBalance;
    }
  | {
      readonly line: 'income';
      readonly reference: FeudoIncomeCategory;
      readonly imported: Income;
      /** The person saved another amount than the file's, so a later file never replaces it. */
      readonly adjusted: boolean;
    };

/** What the case holds of the person who imports: their confirmed assets, incomes and links. */
export interface ImportingPerson {
  readonly assets: readonly HeldAsset[];
  /** Absent while unknown. */
  readonly incomes?: readonly Income[];
  readonly links: readonly FeudoLink[];
}

const kindOfCategory: Partial<Record<FeudoIncomeCategory, Income['kind']>> = {
  'income.salary': 'active',
  'income.self-employed': 'active',
  'income.benefits': 'active',
  'income.yields': 'passive',
  'income.rent-received': 'passive',
};

/** The kinds of asset a bank or investment account may already be recorded as. */
const linkableKinds: readonly AssetKind[] = ['cash', 'investment', 'retirement', 'other'];

const suggestedCountry = 'BR';

export const feudoLineStatuses = [
  'new',
  'update',
  'unchanged',
  /** The person changed the saved line since the last import. */
  'edited',
  /** The file is older than what was last imported. */
  'older',
  /** A currency Arca does not hold money in. */
  'unsupported',
] as const;
export type FeudoLineStatus = (typeof feudoLineStatuses)[number];

const choice = <Target extends z.ZodType>(target: Target) =>
  z.union([z.literal('new'), z.literal('skip'), target]);

export const feudoPreviewSchema = z.object({
  positions: z.array(
    z.object({
      reference: z.string(),
      status: z.enum(feudoLineStatuses),
      /** The file's balance; null in a currency Arca does not hold money in. */
      balance: unitsMoneySchema.nullable(),
      /** An asset to update; null while the person must choose between a new one and theirs. */
      target: choice(z.uuid()).nullable(),
      /** Null for a joint account until the person states their part. */
      share: storedOwnerShareSchema.nullable(),
      liquid: z.boolean().nullable(),
      /** The bank was last read before the newest month the incomes count. */
      stale: z.boolean(),
    }),
  ),
  incomes: z.array(
    z.object({
      category: z.enum(feudoIncomeCategories),
      status: z.enum(feudoLineStatuses),
      /** The place in `currentIncomes` of the income to replace; null while the person must choose. */
      target: choice(z.number().int().min(0)).nullable(),
      /** Null when the category suggests none, so the person must choose. */
      kind: z.enum(incomeKinds).nullable(),
      sourceCountry: countryCodeSchema,
      /** The file's monthly average. */
      average: unitsMoneySchema,
      /** The amount to save: the file's average, or the one the person adjusted before. */
      monthly: unitsMoneySchema,
    }),
  ),
  /** The person's confirmed assets an account may be linked to. */
  assets: z.array(
    z.object({
      id: z.uuid(),
      kind: z.string(),
      value: unitsMoneySchema,
      valuedAt: calendarDateSchema,
      share: storedOwnerShareSchema,
    }),
  ),
  currentIncomes: z.array(
    z.object({
      kind: z.enum(incomeKinds),
      monthly: unitsMoneySchema,
      sourceCountry: countryCodeSchema,
    }),
  ),
});
export type FeudoPreview = z.infer<typeof feudoPreviewSchema>;

/** The lines the person confirmed, with the file's figures; a line left out is not listed. */
export const feudoConfirmationSchema = z.strictObject({
  figures: feudoFiguresSchema,
  positions: z
    .array(
      z.strictObject({
        reference: z.string(),
        target: z.union([z.literal('new'), z.uuid()]),
        share: storedOwnerShareSchema,
        /** Null leaves it as it is. */
        liquid: z.boolean().nullable(),
      }),
    )
    .max(100),
  incomes: z
    .array(
      z.strictObject({
        category: z.enum(feudoIncomeCategories),
        kind: z.enum(incomeKinds),
        /** In reais, as the file's averages are. */
        monthly: decimalSchema,
        sourceCountry: countryCodeSchema,
        /** The income of the case this one replaces, as the preview showed it; null adds one. */
        replaces: z
          .strictObject({
            kind: z.enum(incomeKinds),
            monthly: z.strictObject({ amount: decimalSchema, currency: z.string() }),
            sourceCountry: countryCodeSchema,
          })
          .nullable(),
      }),
    )
    .max(feudoIncomeCategories.length),
});
export type FeudoConfirmation = z.infer<typeof feudoConfirmationSchema>;

const supported = (currency: string): currency is keyof typeof minorUnitExponents =>
  Object.hasOwn(minorUnitExponents, currency);

const units = ({ amount, currency }: Income['monthly']) => ({
  amount: unitsAmount(amount, currency),
  currency,
});

const sameMoney = (left: Income['monthly'], right: Income['monthly']) =>
  left.amount === right.amount && left.currency === right.currency;

const sameIncome = (left: Income, right: Income) =>
  left.kind === right.kind &&
  left.sourceCountry === right.sourceCountry &&
  sameMoney(left.monthly, right.monthly);

const balanceOf = (
  position: FeudoPosition & { readonly currency: Income['monthly']['currency'] },
) =>
  ({
    value: { amount: position.balanceMinor, currency: position.currency },
    valuedAt: position.readOn,
  }) satisfies ImportedBalance;

const holds = (held: HeldAsset, balance: ImportedBalance) =>
  sameMoney(held.asset.value, balance.value) && held.asset.valuedAt === balance.valuedAt;

const positionLinks = (links: readonly FeudoLink[]) =>
  new Map(links.flatMap((link) => (link.line === 'position' ? [[link.reference, link]] : [])));

/** Each file position against the person's assets. */
function previewPositions(figures: FeudoFigures, person: ImportingPerson) {
  const links = positionLinks(person.links);
  const held = new Map(
    person.assets.flatMap((asset) => (asset.id === undefined ? [] : [[asset.id, asset]])),
  );
  const linked = new Set(
    [...links.values()].flatMap(({ assetId }) => (held.has(assetId) ? [assetId] : [])),
  );
  const lastMonth = figures.incomes
    .flatMap(({ months }) => months)
    .sort()
    .at(-1);
  return figures.positions.map((position): FeudoPreview['positions'][number] => {
    const { reference, currency, joint, kind, readOn } = position;
    const base = {
      reference,
      balance: supported(currency) ? units({ amount: position.balanceMinor, currency }) : null,
      share: joint ? null : '1',
      liquid: null,
      stale: lastMonth !== undefined && readOn.slice(0, 7) < lastMonth,
    };
    if (!supported(currency)) return { ...base, status: 'unsupported', target: 'skip' };
    const link = links.get(reference);
    const asset = link === undefined ? undefined : held.get(link.assetId);
    if (link === undefined || asset === undefined) {
      const similar = person.assets.some(
        (candidate) =>
          candidate.id !== undefined &&
          !linked.has(candidate.id) &&
          candidate.asset.kind === kind &&
          candidate.asset.value.currency === currency,
      );
      const target = position.balanceMinor === 0 ? 'skip' : similar ? null : 'new';
      return { ...base, status: 'new', target };
    }
    const kept = { ...base, share: asset.share, liquid: asset.asset.liquid ?? null };
    if (!holds(asset, link.imported)) return { ...kept, status: 'edited', target: 'skip' };
    if (readOn < link.imported.valuedAt) return { ...kept, status: 'older', target: 'skip' };
    const status = holds(asset, balanceOf({ ...position, currency })) ? 'unchanged' : 'update';
    return { ...kept, status, target: link.assetId };
  });
}

/** Each file income against the person's incomes, each of which answers for at most one line. */
function previewIncomes(figures: FeudoFigures, person: ImportingPerson) {
  const current = person.incomes ?? [];
  const links = new Map(
    person.links.flatMap((link) => (link.line === 'income' ? [[link.reference, link]] : [])),
  );
  const taken = new Set<number>();
  // Every line still as it was saved is claimed first, so no other line takes its place.
  const untouched = new Map(
    figures.incomes.flatMap(({ category }) => {
      const link = links.get(category);
      if (link === undefined) return [];
      const at = current.findIndex(
        (income, index) => !taken.has(index) && sameIncome(income, link.imported),
      );
      if (at < 0) return [];
      taken.add(at);
      return [[category, at] as const];
    }),
  );
  return figures.incomes.map((income): FeudoPreview['incomes'][number] => {
    const { category, currency } = income;
    const file = { amount: income.monthlyAverageMinor, currency };
    const link = links.get(category);
    const kind = link?.imported.kind ?? kindOfCategory[category] ?? null;
    const sourceCountry = link?.imported.sourceCountry ?? suggestedCountry;
    const average = units(file);
    const base = { category, kind, sourceCountry, average, monthly: average };
    const at = untouched.get(category);
    if (link !== undefined && at !== undefined) {
      if (link.adjusted) {
        return { ...base, status: 'edited', target: 'skip', monthly: units(link.imported.monthly) };
      }
      const status = sameMoney(link.imported.monthly, file) ? 'unchanged' : 'update';
      return { ...base, status, target: at };
    }
    const similar = current.some(
      (other, index) =>
        !taken.has(index) &&
        (kind === null || other.kind === kind) &&
        other.sourceCountry === sourceCountry,
    );
    // A linked income that is gone was changed when one like it remains, and removed otherwise.
    if (link !== undefined && similar) return { ...base, status: 'edited', target: 'skip' };
    return { ...base, status: 'new', target: similar ? null : 'new' };
  });
}

/** What the file's lines would do to the person's finances; nothing is saved. */
export function previewFeudoImport(figures: FeudoFigures, person: ImportingPerson): FeudoPreview {
  return {
    positions: previewPositions(figures, person),
    incomes: previewIncomes(figures, person),
    assets: person.assets.flatMap(({ id, asset, share }) =>
      id === undefined || !linkableKinds.includes(asset.kind)
        ? []
        : [
            {
              id,
              kind: asset.kind,
              value: units(asset.value),
              valuedAt: asset.valuedAt,
              share,
            },
          ],
    ),
    currentIncomes: (person.incomes ?? []).map(({ kind, monthly, sourceCountry }) => ({
      kind,
      monthly: units(monthly),
      sourceCountry,
    })),
  };
}

/** A position's link to save; `assetId` is absent for the asset the save is about to add. */
export interface PositionLinkWrite {
  readonly reference: string;
  readonly assetId?: string;
  readonly imported: ImportedBalance;
}

export interface FeudoImportPlan {
  /** The person's assets after the import; a new one has no ID. */
  readonly assets: readonly HeldAsset[];
  /** The person's incomes after the import; null when it saves none. */
  readonly incomes: Income[] | null;
  /** In the order of the added assets, for those without an ID. */
  readonly positionLinks: readonly PositionLinkWrite[];
  readonly incomeLinks: readonly Extract<FeudoLink, { line: 'income' }>[];
}

export type PlannedImport =
  | { readonly ok: true; readonly plan: FeudoImportPlan }
  | { readonly ok: false; readonly reason: 'case_invalid' | 'case_limit' };

const maxIncomes = 20;

/**
 * The assets and incomes the confirmed lines give; `case_invalid` when a line names what the file
 * or the case does not hold any more, so the person looks again.
 */
export function planFeudoImport(
  confirmation: FeudoConfirmation,
  person: ImportingPerson,
): PlannedImport {
  const invalid = { ok: false, reason: 'case_invalid' } as const;
  const positions = new Map(
    confirmation.figures.positions.map((position) => [position.reference, position]),
  );
  const assets = new Map(
    person.assets.flatMap((held) => (held.id === undefined ? [] : [[held.id, held]])),
  );
  const added: HeldAsset[] = [];
  const positionWrites: PositionLinkWrite[] = [];
  const saved = new Set<string>();
  const updated = new Set<string>();
  for (const { reference, target, share, liquid } of confirmation.positions) {
    const position = positions.get(reference);
    if (position === undefined || saved.has(reference)) return invalid;
    saved.add(reference);
    const { currency } = position;
    if (!supported(currency)) return invalid;
    const imported = balanceOf({ ...position, currency });
    const liquidity = liquid === null ? {} : { liquid };
    if (target === 'new') {
      added.push({ share, asset: { kind: position.kind, ...imported, ...liquidity } });
      positionWrites.push({ reference, imported });
      continue;
    }
    const held = assets.get(target);
    if (held === undefined || updated.has(target) || !linkableKinds.includes(held.asset.kind)) {
      return invalid;
    }
    updated.add(target);
    assets.set(target, { id: target, share, asset: { ...held.asset, ...imported, ...liquidity } });
    positionWrites.push({ reference, assetId: target, imported });
  }

  const figures = new Map(confirmation.figures.incomes.map((income) => [income.category, income]));
  const incomes: Income[] = [...(person.incomes ?? [])];
  const replaced = new Set<number>();
  const incomeWrites: Extract<FeudoLink, { line: 'income' }>[] = [];
  const categories = new Set<string>();
  for (const { category, kind, monthly, sourceCountry, replaces } of confirmation.incomes) {
    const file = figures.get(category);
    if (file === undefined || categories.has(category)) return invalid;
    categories.add(category);
    const parsed = incomeSchema.safeParse({
      kind,
      sourceCountry,
      monthly: storedMoney({ amount: monthly, currency: file.currency }),
    });
    if (!parsed.success) return invalid;
    const income = parsed.data;
    if (replaces === null) {
      incomes.push(income);
    } else {
      const old = incomeSchema.safeParse({ ...replaces, monthly: storedMoney(replaces.monthly) });
      if (!old.success) return invalid;
      const at = (person.incomes ?? []).findIndex(
        (other, index) => !replaced.has(index) && sameIncome(other, old.data),
      );
      if (at < 0) return invalid;
      replaced.add(at);
      incomes[at] = income;
    }
    incomeWrites.push({
      line: 'income',
      reference: category,
      imported: income,
      adjusted: income.monthly.amount !== file.monthlyAverageMinor,
    });
  }
  if (incomes.length > maxIncomes) return { ok: false, reason: 'case_limit' };

  return {
    ok: true,
    plan: {
      assets: [...assets.values(), ...added],
      incomes: incomeWrites.length === 0 ? null : incomes,
      positionLinks: positionWrites,
      incomeLinks: incomeWrites,
    },
  };
}
