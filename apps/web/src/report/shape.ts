import {
  type FamilyReportRequestState,
  type ReportDocument,
  type ReportFailure,
} from '@arca/api-contract/client';
import type { DocumentWords } from '../knowledge/document-words.js';
import { failureOf } from '../requests.js';
import { amountText, rangeForm } from '../results/amount.js';

export type Strategy = ReportDocument['strategies'][number];
export type ReportMove = Strategy['moves'][number];
export type ReportArgument = Strategy['pros'][number];

/** A duration's range as the report reads it; equal ends are said once. */
export function durationText(
  { min, max }: { readonly min: string; readonly max: string },
  words: DocumentWords,
): string {
  const from = words.duration(min);
  const to = words.duration(max);
  return from === to ? from : words.t('reports.durationRange', { min: from, max: to });
}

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

/**
 * Who a strategy moves, from the fits the engine stored: principals and covered dependents go;
 * dependents the engine could not settle may go, and are counted apart.
 */
export function peopleMoved(
  strategy: Strategy,
  document: ReportDocument,
): { readonly going: readonly string[]; readonly maybe: readonly string[] } {
  const going = new Set(
    strategy.moves.flatMap(({ result, dependents }) => [
      result.principalId,
      ...dependents.filter(({ fit }) => fit === 'covered').map(({ personId }) => personId),
    ]),
  );
  const maybe = new Set(
    strategy.moves.flatMap(({ dependents }) =>
      dependents
        .filter(({ fit }) => fit === 'possible' || fit === 'unknown')
        .map(({ personId }) => personId),
    ),
  );
  const ids = document.people.map(({ id }) => id);
  return {
    going: ids.filter((id) => going.has(id)),
    maybe: ids.filter((id) => maybe.has(id) && !going.has(id)),
  };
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

/** A person's name as the document stored it. */
export function nameOf(document: ReportDocument, words: DocumentWords) {
  const names = new Map(document.people.map(({ id, name }) => [id, name]));
  return (id: string) => names.get(id) ?? words.t('results.someone');
}

/** Who a move takes, and who it may take. */
export function whoLine(move: ReportMove, name: (id: string) => string, words: DocumentWords) {
  const principal = name(move.result.principalId);
  const namesOf = (fits: readonly string[]) =>
    move.dependents.filter(({ fit }) => fits.includes(fit)).map(({ personId }) => name(personId));
  const taken = namesOf(['covered']);
  const maybe = namesOf(['possible', 'unknown']);
  const line =
    taken.length === 0
      ? words.t('reports.goesAlone', { name: principal })
      : words.t('reports.takes', { name: principal, names: words.list(taken) });
  return maybe.length === 0
    ? line
    : words.t('reports.maybeTaken', { line, names: words.list(maybe) });
}

/** What a move leaves open: who it does not take or may not take, and its unsettled rules. */
export function moveOutline(move: ReportMove) {
  const { dependents, result } = move;
  return {
    notCovered: dependents.filter(({ fit }) => fit === 'not_covered'),
    maybeCovered: dependents.filter(({ fit }) => fit === 'possible' || fit === 'unknown'),
    unknown: result.requirements.filter((requirement) => requirement.result === 'unknown'),
    failed: result.requirements.filter((requirement) => requirement.result === false),
  };
}

export type RuleSource = ReportMove['result']['requirements'][number]['sources'][number];

/** Every rule of a move with its sources: requirements, the costs that may apply, durations. */
export function moveRules(
  move: ReportMove,
  words: DocumentWords,
): readonly {
  readonly key: string;
  readonly line: string;
  readonly sources: readonly RuleSource[];
}[] {
  const { result } = move;
  return [
    ...result.requirements.map((item) => ({
      key: `r:${item.id}`,
      line: item.title,
      sources: item.sources,
    })),
    ...result.costs
      .filter((cost) => cost.applies !== false)
      .map((cost) => ({
        key: `c:${cost.costId}:${cost.personId ?? ''}`,
        line: words.t('reports.costLine', {
          title: cost.title,
          amount: amountText(rangeForm(cost.min, cost.max), words),
        }),
        sources: cost.sources,
      })),
    ...result.durations.map((item) => ({
      key: `d:${item.id}`,
      line: item.title,
      sources: item.sources,
    })),
  ];
}

type NextQuestion = ReportDocument['nextSteps']['questions'][number];

/** A next-step question as the reader reads it: asked of the person, or of whoever keeps them. */
export function questionLine(
  question: NextQuestion,
  name: (id: string) => string,
  words: DocumentWords,
): string {
  const asked = words.t(`questions.asked.${question.question}`, { name: name(question.personId) });
  return question.kept
    ? asked
    : words.t('results.askKeeper', { name: name(question.personId), question: asked });
}

/** Who the recognition tracks of the next steps concern, each once. */
export function recognitionNames(
  document: ReportDocument,
  name: (id: string) => string,
): readonly string[] {
  return [
    ...new Set(
      document.nextSteps.recognitionTracks.flatMap(({ personIds }) => personIds.map(name)),
    ),
  ];
}

/** The title of a recommended route's document checklist step. */
export function checklistTitle(
  document: ReportDocument,
  routeId: string,
  words: DocumentWords,
): string {
  const move = recommendedOf(document)?.moves.find(({ result }) => result.routeId === routeId);
  return words.t('reports.next.checklist', { route: move?.result.route?.title ?? routeId });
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

export type ReportRuleConcern = ReportDocument['ruleConcerns'][number];

/** The rule concerns Arca raised on one route. */
export function concernsOn(
  document: ReportDocument,
  routeId: string,
): readonly ReportRuleConcern[] {
  return document.ruleConcerns.filter((concern) => concern.routeId === routeId);
}

/** The flagged routes, each once, in the order Arca raised them. */
export function flaggedRoutes(document: ReportDocument): readonly ReportRuleConcern[] {
  return document.ruleConcerns.filter(
    (concern, index, all) => all.findIndex(({ routeId }) => routeId === concern.routeId) === index,
  );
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
  return failureOf<StartRefusal>(error, {
    codes: {
      report_live: 'live',
      report_cap: 'cap',
      report_unavailable: 'unavailable',
      report_not_started: 'notStarted',
      not_found: 'noCase',
    },
    statuses: { 429: 'daily' },
  });
}
