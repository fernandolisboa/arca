import {
  ApiError,
  type FamilyReportRequestState,
  type ReportDocument,
  type ReportFailure,
  type WriteFamilyPlanRequest,
} from '@arca/api-contract/client';
import { UnreachableError } from '../requests.js';

export type Strategy = ReportDocument['strategies'][number];
export type ReportMove = Strategy['moves'][number];
export type ReportArgument = Strategy['pros'][number];

/** The strategy the report recommends, which the checked reply always keeps. */
export function recommendedOf(document: ReportDocument): Strategy | undefined {
  return document.strategies.find(({ recommended }) => recommended) ?? document.strategies[0];
}

/** The recommended strategy first, then the alternatives in the report's order. */
export function strategiesInOrder(document: ReportDocument): readonly Strategy[] {
  return document.strategies.toSorted(
    (left, right) => Number(right.recommended) - Number(left.recommended),
  );
}

/** A strategy's moves grouped by stage, first stage first. */
export function stagesOfStrategy(
  strategy: Strategy,
): readonly { readonly stage: number; readonly moves: readonly ReportMove[] }[] {
  return [...Map.groupBy(strategy.moves, ({ stage }) => stage)]
    .sort(([left], [right]) => left - right)
    .map(([stage, moves]) => ({ stage, moves }));
}

/** Everyone a strategy moves, as principal or taken along, each once, in the report's order. */
export function peopleMoved(strategy: Strategy, document: ReportDocument): readonly string[] {
  const moved = new Set(
    strategy.moves.flatMap(({ result, dependents }) => [
      result.principalId,
      ...dependents.filter(({ fit }) => fit !== 'not_covered').map(({ personId }) => personId),
    ]),
  );
  return document.people.map(({ id }) => id).filter((id) => moved.has(id));
}

/** How many of a strategy's moves the engine found eligible, out of all of them. */
export function eligibleMoves(strategy: Strategy): {
  readonly eligible: number;
  readonly of: number;
} {
  return {
    eligible: strategy.moves.filter(({ result }) => result.status === 'eligible').length,
    of: strategy.moves.length,
  };
}

/** A strategy as the family plan's write takes it: each move's stage, route, principal and people. */
export function planMoves(strategy: Strategy): WriteFamilyPlanRequest['moves'] {
  return strategy.moves.map(({ stage, result, dependents }) => ({
    stage,
    routeId: result.routeId,
    principalId: result.principalId,
    dependentIds: dependents.map(({ personId }) => personId),
  }));
}

/** Who the routes of the recommended strategy concern, for the document checklists' links. */
export function checklistLinks(
  document: ReportDocument,
): readonly { readonly routeId: string; readonly personId: string }[] {
  const moves = recommendedOf(document)?.moves ?? [];
  return document.nextSteps.checklists.flatMap((routeId) => {
    const move = moves.find(({ result }) => result.routeId === routeId);
    return move === undefined ? [] : [{ routeId, personId: move.result.principalId }];
  });
}

/** What a request that is still open, or that ended, means for the screen. */
export type RequestView =
  | { readonly kind: 'writing' }
  | { readonly kind: 'stalled' }
  | { readonly kind: 'written'; readonly reportId: string }
  | { readonly kind: 'failed'; readonly failure: ReportFailure | 'deleted' };

export function requestView(state: FamilyReportRequestState): RequestView {
  switch (state.state) {
    case 'running':
      return { kind: 'writing' };
    case 'stalled':
      return { kind: 'stalled' };
    case 'finished':
      return state.reportId === null
        ? { kind: 'failed', failure: 'deleted' }
        : { kind: 'written', reportId: state.reportId };
    case 'failed':
      return { kind: 'failed', failure: state.failure ?? 'failed' };
  }
}

/** Why asking for a report was refused, as the screen words it. */
export type StartRefusal =
  'live' | 'cap' | 'daily' | 'unavailable' | 'notStarted' | 'noCase' | 'unreachable' | 'other';

export function startRefusal(error: unknown): StartRefusal {
  if (error instanceof UnreachableError) return 'unreachable';
  if (!(error instanceof ApiError)) return 'other';
  switch (error.code) {
    case 'report_live':
      return 'live';
    case 'report_cap':
      return 'cap';
    case 'report_unavailable':
      return 'unavailable';
    case 'report_not_started':
      return 'notStarted';
    case 'not_found':
      return 'noCase';
    default:
      return error.status === 429 ? 'daily' : 'other';
  }
}
