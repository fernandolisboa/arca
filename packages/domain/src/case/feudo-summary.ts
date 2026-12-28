import { z } from 'zod';
import { calendarDateSchema } from '../calendar/calendar-date.js';
import { distinct } from './snapshot.js';

/*
 * The summary file Feudo writes for Arca (Feudo's ADR-0015, format `feudo-arca-summary` v1),
 * validated here as untrusted input. Two differences from Feudo's own schema: `institution` and
 * `name` may be null, which its connection sends when a person did not authorize names, and a
 * `reference` is held to an ID's characters.
 */

export const feudoSummaryFormat = 'feudo-arca-summary';
export const feudoSummaryVersion = 1;

export const feudoIncomeCategories = [
  'income.salary',
  'income.self-employed',
  'income.profit-distribution',
  'income.benefits',
  'income.yields',
  'income.rent-received',
  'income.other',
] as const;
export type FeudoIncomeCategory = (typeof feudoIncomeCategories)[number];

export const maxFeudoPositions = 200;
/** Far above any real file, so a huge one is refused before it is parsed. */
export const maxFeudoFileBytes = 256 * 1024;

const position = z.strictObject({
  /**
   * Feudo's opaque account ID: it tells a later file's line apart. It is sent and stored, so it is
   * held to an ID's characters, which keeps free text out.
   */
  reference: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  kind: z.enum(['cash', 'investment']),
  balanceMinor: z.int().min(0),
  currency: z.string().regex(/^[A-Z]{3}$/),
  /** When Feudo last read the balance from the bank. */
  readOn: calendarDateSchema,
  joint: z.boolean(),
});

const income = z.strictObject({
  category: z.enum(feudoIncomeCategories),
  monthlyAverageMinor: z.int().positive(),
  currency: z.literal('BRL'),
  months: z
    .array(z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/))
    .min(1)
    .max(6),
});

const positions = <Item extends z.ZodType<{ reference: string }>>(item: Item) =>
  z
    .array(item)
    .max(maxFeudoPositions)
    .refine((list) => distinct(list.map(({ reference }) => reference)), {
      message: 'A position is listed once',
    });

const incomes = z
  .array(income)
  .max(feudoIncomeCategories.length)
  .refine((list) => distinct(list.map(({ category }) => category)), {
    message: 'An income category is listed once',
  });

/** What matching and saving read of a summary: no institution, account name or product. */
export const feudoFiguresSchema = z.strictObject({
  positions: positions(position),
  incomes,
});
export type FeudoFigures = z.infer<typeof feudoFiguresSchema>;
export type FeudoPosition = FeudoFigures['positions'][number];

export const feudoSummarySchema = z.strictObject({
  format: z.literal(feudoSummaryFormat),
  version: z.literal(feudoSummaryVersion),
  generatedAt: z.iso.datetime(),
  positions: positions(
    position.extend({
      productType: z.string().max(500).nullable(),
      institution: z.string().max(500).nullable(),
      name: z.string().max(500).nullable(),
    }),
  ),
  incomes,
});
export type FeudoSummary = z.infer<typeof feudoSummarySchema>;

/** The summary without its labels, which never leave the person's device. */
export const feudoFigures = (summary: FeudoSummary): FeudoFigures => ({
  positions: summary.positions.map(
    ({ reference, kind, balanceMinor, currency, readOn, joint }) => ({
      reference,
      kind,
      balanceMinor,
      currency,
      readOn,
      joint,
    }),
  ),
  incomes: summary.incomes,
});

export type ReadSummary =
  | { readonly ok: true; readonly summary: FeudoSummary }
  | { readonly ok: false; readonly reason: 'not_summary' | 'unsupported_version' | 'invalid' };

/** A chosen file's text as a summary, or why it is refused. */
export function readFeudoSummary(text: string): ReadSummary {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not_summary' };
  }
  const header = z
    .object({ format: z.literal(feudoSummaryFormat), version: z.unknown() })
    .safeParse(value);
  if (!header.success) return { ok: false, reason: 'not_summary' };
  if (header.data.version !== feudoSummaryVersion) {
    return { ok: false, reason: 'unsupported_version' };
  }
  const parsed = feudoSummarySchema.safeParse(value);
  return parsed.success ? { ok: true, summary: parsed.data } : { ok: false, reason: 'invalid' };
}
