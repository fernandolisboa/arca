import type { RouteResult } from '@arca/api-contract/client';
import type { DocumentWords } from '../knowledge/document-words.js';

export type UnitsMoney = NonNullable<RouteResult['costs'][number]['min']>;

/** How a range of amounts reads: one amount, both bounds, one of them, or none known. */
export type AmountForm =
  | { readonly kind: 'exact'; readonly amount: UnitsMoney }
  | { readonly kind: 'range'; readonly min: UnitsMoney; readonly max: UnitsMoney }
  | { readonly kind: 'from'; readonly min: UnitsMoney }
  | { readonly kind: 'upTo'; readonly max: UnitsMoney }
  | { readonly kind: 'unknown' };

// A decimal string compared to zero only; amounts are never computed here.
const isZero = (money: UnitsMoney | null) => money !== null && Number(money.amount) === 0;

/** The form of a range as its bounds give it. */
export function rangeForm(min: UnitsMoney | null, max: UnitsMoney | null): AmountForm {
  if (min !== null && max !== null) {
    return min.amount === max.amount && min.currency === max.currency
      ? { kind: 'exact', amount: min }
      : { kind: 'range', min, max };
  }
  if (min !== null) return { kind: 'from', min };
  return max === null ? { kind: 'unknown' } : { kind: 'upTo', max };
}

/** The form of a total; a lower bound of zero says nothing, so a range from it reads "até". */
export function amountForm(min: UnitsMoney | null, max: UnitsMoney | null): AmountForm {
  return isZero(min) && !isZero(max) ? rangeForm(null, max) : rangeForm(min, max);
}

type Total = RouteResult['totals'][number];

/** Whether a range holds nothing at all: both bounds known and zero. */
const isNothing = ({ min, max }: Total['certain']) => isZero(min) && isZero(max);

/** A route's totals as the screen shows them: what is certain and what may come on top. */
export function shownTotals(totals: readonly Total[]): {
  readonly certain: readonly AmountForm[];
  readonly extra: readonly AmountForm[];
} {
  return {
    certain: totals
      .filter(({ certain }) => !isNothing(certain))
      .map(({ certain }) => amountForm(certain.min, certain.max)),
    extra: totals
      .filter(({ possibleExtra }) => !isNothing(possibleExtra))
      .map(({ possibleExtra }) => amountForm(possibleExtra.min, possibleExtra.max)),
  };
}

/** The words a range of amounts reads as, in the screen's language. */
export function amountText(form: AmountForm, words: DocumentWords): string {
  const { t, money } = words;
  switch (form.kind) {
    case 'exact':
      return money(form.amount.amount, form.amount.currency);
    case 'range':
      return t('results.amountRange', {
        min: money(form.min.amount, form.min.currency),
        max: money(form.max.amount, form.max.currency),
      });
    case 'from':
      return t('results.amountFrom', { min: money(form.min.amount, form.min.currency) });
    case 'upTo':
      return t('results.amountUpTo', { max: money(form.max.amount, form.max.currency) });
    case 'unknown':
      return t('results.amountUnknown');
  }
}

/** Totals per currency in one short line, certain first, or null when there are none. */
export function totalsText(totals: RouteResult['totals'], words: DocumentWords): string | null {
  const { certain, extra } = shownTotals(totals);
  if (certain.length === 0 && extra.length === 0) return null;
  const amounts = certain.map((form) => amountText(form, words)).join(' + ');
  return words.t('results.totalShort', {
    amount: amounts === '' ? words.t('results.totalMaybeOnly') : amounts,
    more: certain.length > 0 && extra.length > 0 ? 'yes' : 'no',
  });
}

/** A duration's range in the screen's language; equal ends are said once. */
export function durationText(
  { min, max }: { readonly min: string; readonly max: string },
  words: DocumentWords,
): string {
  const from = words.duration(min);
  const to = words.duration(max);
  return from === to ? from : words.t('reports.durationRange', { min: from, max: to });
}
