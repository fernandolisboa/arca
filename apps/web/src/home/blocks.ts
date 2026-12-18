import type { CaseView, DestinationComparison, FamilyPlan } from '@arca/api-contract/client';

export type RankedCountry = DestinationComparison['countries'][number] & { readonly total: string };

/** The first ranked countries with a total, in the order the API ranked them. */
export function topRanked(
  comparison: DestinationComparison,
  count: number,
): readonly RankedCountry[] {
  return comparison.countries
    .filter(
      (country): country is RankedCountry => country.group === 'ranked' && country.total !== null,
    )
    .slice(0, count);
}

export interface PlanFigures {
  readonly moves: number;
  /** Distinct plan stages among the moves. */
  readonly stages: number;
  readonly unplanned: number;
}

/** What the plan block counts: no evaluation, only how many moves, stages and unplanned people. */
export function planFigures(plan: FamilyPlan): PlanFigures {
  return {
    moves: plan.moves.length,
    stages: new Set(plan.moves.map((move) => move.stage)).size,
    unplanned: plan.unplanned.length,
  };
}

/** The other people of the case who already have their own account. */
export function othersWithAccount(view: CaseView): number {
  return view.people.filter((person) => person.id !== view.me && person.accountId !== null).length;
}
