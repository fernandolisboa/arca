import type { FeudoPreview, FeudoSummary, RouteBody, routes } from '@arca/api-contract/client';
import { amountText, amountValue, percentFromShare, shareFromPercent } from '../questions/entry.js';

/*
 * What the person chooses for each line of a Feudo summary, as the screen's fields hold it, and
 * the confirmation those choices send. The API matches and checks everything again.
 */

export type Confirmation = RouteBody<typeof routes.importFeudoSummary>;

// A line's target when it is not an asset or an income of the case; empty while not chosen.
export const addNew = 'new';
export const leaveOut = 'skip';

/** Whether the line's choice saves it. */
export const isChosen = (target: string) => target !== leaveOut && target !== '';

export interface PositionChoice {
  /** An asset's ID, `new`, `skip`, or empty while the person has not chosen. */
  readonly target: string;
  /** A percentage as typed. */
  readonly share: string;
  readonly liquid: 'yes' | 'no' | 'unknown';
}

export interface IncomeChoice {
  /** The place of the case's income to replace, `new`, `skip`, or empty. */
  readonly target: string;
  readonly kind: string;
  /** Reais as typed. */
  readonly monthly: string;
  readonly sourceCountry: string;
}

export interface Choices {
  readonly positions: ReadonlyMap<string, PositionChoice>;
  readonly incomes: ReadonlyMap<string, IncomeChoice>;
}

const liquidity = (value: boolean | null) => (value === null ? 'unknown' : value ? 'yes' : 'no');
const percent = (share: string | null) => (share === null ? '' : percentFromShare(share));

export const initialChoices = (preview: FeudoPreview): Choices => ({
  positions: new Map(
    preview.positions.map(({ reference, target, share, liquid }) => [
      reference,
      { target: target ?? '', share: percent(share), liquid: liquidity(liquid) },
    ]),
  ),
  incomes: new Map(
    preview.incomes.map(({ category, target, kind, monthly, sourceCountry }) => [
      category,
      {
        target: target === null ? '' : String(target),
        kind: kind ?? '',
        monthly: amountText(monthly.amount),
        sourceCountry,
      },
    ]),
  ),
});

/**
 * A position pointed somewhere else takes that asset's share and liquidity, or the file line's own
 * default share.
 */
export function retargetPosition(
  choice: PositionChoice,
  target: string,
  preview: FeudoPreview,
  joint: boolean,
): PositionChoice {
  const asset = preview.assets.find(({ id }) => id === target);
  if (asset !== undefined) {
    return { target, share: percent(asset.share), liquid: liquidity(asset.liquid) };
  }
  return { target, share: joint ? '' : '100', liquid: 'unknown' };
}

/**
 * An income set to replace one of the case takes its kind and country, as the case has them; one
 * that stops replacing it goes back to the file line's.
 */
export function retargetIncome(
  choice: IncomeChoice,
  target: string,
  preview: FeudoPreview,
  line: FeudoPreview['incomes'][number],
): IncomeChoice {
  const existing = (value: string) =>
    isChosen(value) && value !== addNew ? preview.currentIncomes[Number(value)] : undefined;
  const taken = existing(target) ?? (existing(choice.target) === undefined ? undefined : line);
  return taken === undefined
    ? { ...choice, target }
    : { ...choice, target, kind: taken.kind ?? '', sourceCountry: taken.sourceCountry };
}

export function tally(choices: Choices) {
  const targets = [...choices.positions.values(), ...choices.incomes.values()].map(
    ({ target }) => target,
  );
  return {
    chosen: targets.filter(isChosen).length,
    undecided: targets.filter((target) => target === '').length,
  };
}

/** The confirmed lines, with their figures alone; a line left out or undecided is not sent. */
export function confirmationOf(
  figures: Confirmation['figures'],
  { preview, revision }: { readonly preview: FeudoPreview; readonly revision: string },
  choices: Choices,
): Confirmation {
  const positions = [...choices.positions].flatMap(([reference, { target, share, liquid }]) =>
    isChosen(target)
      ? [
          {
            reference,
            target,
            share: shareFromPercent(share) ?? share,
            liquid: liquid === 'unknown' ? null : liquid === 'yes',
          },
        ]
      : [],
  );
  const incomes = preview.incomes.flatMap(({ category }) => {
    const choice = choices.incomes.get(category);
    if (choice === undefined || !isChosen(choice.target)) return [];
    const replaced =
      choice.target === addNew ? undefined : preview.currentIncomes[Number(choice.target)];
    return [
      {
        category,
        kind: choice.kind as 'active' | 'passive',
        monthly: amountValue(choice.monthly),
        sourceCountry: choice.sourceCountry,
        replaces: replaced ?? null,
      },
    ];
  });
  return {
    revision,
    figures: {
      positions: figures.positions.filter(({ reference }) =>
        positions.some((line) => line.reference === reference),
      ),
      incomes: figures.incomes.filter(({ category }) =>
        incomes.some((line) => line.category === category),
      ),
    },
    positions,
    incomes,
  };
}

type Position = FeudoSummary['positions'][number];

/**
 * A position's name as the file gives it; without one, its number among the unnamed positions, for
 * a generic label such as "Conta 1".
 */
export function positionNames(
  positions: readonly Position[],
): ReadonlyMap<string, string | number> {
  let unnamed = 0;
  return new Map(
    positions.map(({ reference, institution, name }) => {
      const parts = [institution, name].filter((part) => part !== null && part !== '');
      return [reference, parts.length > 0 ? parts.join(' · ') : ++unnamed];
    }),
  );
}
