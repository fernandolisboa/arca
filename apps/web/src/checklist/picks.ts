import { type FamilyPlan, type RouteResult, bestRouteStatus } from '@arca/api-contract/client';
import { byCountryThenTitle } from '../results/group.js';

/** A route's checklist as Documentos offers it: the route and whom to open it for. */
export interface ChecklistPick {
  readonly routeId: string;
  readonly principalId: string;
  readonly route: NonNullable<RouteResult['route']>;
}

/** Whether a result has a checklist: a route with no rule in force has none to show. */
export const hasChecklist = ({ status }: Pick<RouteResult, 'status'>) =>
  status !== 'unavailable' && status !== 'pending_activation';

function pickOf(result: RouteResult): ChecklistPick | undefined {
  const { routeId, principalId, route } = result;
  return route === null || !hasChecklist(result) ? undefined : { routeId, principalId, route };
}

/** The family plan's routes, first stage first, each for the principal the plan names. */
export function planPicks(moves: FamilyPlan['moves']): readonly ChecklistPick[] {
  return moves
    .toSorted((left, right) => left.stage - right.stage)
    .flatMap(({ result }) => pickOf(result) ?? []);
}

/**
 * Every route with a checklist, by country and title. It opens for the principal the family plan
 * names for it, else for whoever stands best on it; the checklist lets the person change that.
 */
export function routePicks(
  results: readonly RouteResult[],
  moves: FamilyPlan['moves'],
  countryName: (code: string) => string,
  locale: string,
): readonly ChecklistPick[] {
  const planned = planPicks(moves);
  const picks = [...Map.groupBy(results, ({ routeId }) => routeId)].flatMap(
    ([routeId, routeResults]) => {
      const withChecklist = routeResults.filter(hasChecklist);
      const best = bestRouteStatus(withChecklist.map(({ status }) => status));
      const inPlan = planned.find((pick) => pick.routeId === routeId)?.principalId;
      const result =
        withChecklist.find(({ principalId }) => principalId === inPlan) ??
        withChecklist.find(({ status }) => status === best);
      return (result && pickOf(result)) ?? [];
    },
  );
  return picks.sort(byCountryThenTitle(countryName, locale));
}
