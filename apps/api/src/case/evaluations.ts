import {
  type CalendarDate,
  type DecisionStates,
  type RouteCatalog,
  evaluateRoute,
  orderedDecisiveQuestions,
  routeResult,
  shownRouteResult,
} from '@arca/domain';
import type { RuleTexts } from '@arca/knowledge';
import { viewedSnapshot } from './case-snapshot.js';
import type { CaseRows } from './view.js';

export interface EvaluationSettings {
  readonly catalog: RouteCatalog;
  readonly routeIds: readonly string[];
  readonly states: DecisionStates;
  /** Today in São Paulo: the snapshot's date, the rules' and the facts' (spec 0007, R6). */
  readonly today: CalendarDate;
  readonly engineCommit: string;
  /** Route version titles in the screen's language (ADR-0037); none leaves them in English. */
  readonly texts?: RuleTexts;
}

/**
 * Every route for each member of the case as principal, from what the viewer sees (spec 0007,
 * R6): the snapshot holds only the rows row-level security returned, so a hidden fact is an
 * unknown one. The FX table is empty in this slice. Nothing here is stored or logged. The route
 * parses the answer with the contract's schema before it leaves.
 */
export function caseEvaluations(
  rows: CaseRows,
  { catalog, routeIds, states, today, engineCommit, texts }: EvaluationSettings,
) {
  const { snapshot, uuid, kept } = viewedSnapshot(rows, today);
  const context = evaluationContext({ states, today, engineCommit });
  const results = routeIds.flatMap((routeId) =>
    snapshot.members.map((principal) =>
      routeResult(evaluateRoute(snapshot, catalog, routeId, principal, context), principal),
    ),
  );
  const view = resultView({ catalog, states, texts, uuid });
  const { first, later } = orderedDecisiveQuestions(results, kept, snapshot);
  const named = <Asked extends { readonly personId: string }>(asked: readonly Asked[]) =>
    asked.map((question) => ({ ...question, personId: uuid(question.personId) }));
  return {
    rulesAsOf: today,
    engineCommit,
    results: results.map(view),
    questions: named(first),
    laterQuestions: named(later),
  };
}

/** Today's rules and facts, with no FX table in this slice. */
export const evaluationContext = ({
  states,
  today,
  engineCommit,
}: Pick<EvaluationSettings, 'states' | 'today' | 'engineCommit'>) => ({
  rulesAsOf: today,
  factsAsOf: today,
  today,
  fx: { rates: [] },
  states,
  engineCommit,
});

/** What the screens may see of one route result: case UUIDs, translated titles, sources. */
export const resultView = ({
  catalog,
  states,
  texts,
  uuid,
}: {
  readonly catalog: RouteCatalog;
  readonly states: DecisionStates;
  readonly texts?: RuleTexts | undefined;
  readonly uuid: (opaque: string) => string;
}) => shownRouteResult({ catalog, states, texts, personId: uuid });

export type CaseEvaluationsView = ReturnType<typeof caseEvaluations>;
