import { z } from 'zod';
import { calendarDateSchema } from '../calendar/calendar-date.js';
import { questionIds } from '../case/questions.js';
import { type RouteResult, bornOnOf, decisiveQuestions, routeResult } from '../case/results.js';
import {
  type RouteTexts,
  costTotalSchema,
  originalTitleSchema,
  routeStatuses,
  shownRoute,
  shownRouteResult,
  shownRouteResultSchema,
  shownRouteSchema,
  shownTitleSchema,
  translatedTitle,
} from '../case/shown-result.js';
import { type CaseSnapshot, countryCodeSchema, maxCasePeople } from '../case/snapshot.js';
import { anyPlaceholder } from '../intake/mask.js';
import { dependentFits, evaluatePlan, maxPlanMoves, maxPlanStages } from '../plan/family-plan.js';
import { type RecognitionTrackView, recognitionHolders } from '../recognition/tracks.js';
import type { RouteCatalog } from '../rules/catalog.js';
import type { EvaluationContext } from '../rules/context.js';
import { activeEntryAt, evaluateRoute } from '../rules/engine.js';
import {
  type RouteVersion,
  citations,
  routeIdSchema,
  sourceSchema,
} from '../rules/route-version.js';
import type { ReportBounds } from './input.js';
import {
  type CheckedReply,
  type ReplyArgument,
  aspirationKinds,
  maxArguments,
  maxAspirations,
  maxConcernReason,
  maxLeads,
  maxOpenPoints,
  maxPlaceholdersPerText,
  maxReplyText,
  maxRuleConcerns,
  maxSetAside,
  maxStrategies,
} from './reply.js';

/**
 * The family report as stored: a checked reply joined with that day's engine results and display
 * names into one frozen, dated document that the screen, the shares, the link and the generated
 * files all render. Every status, number and source in it comes from the engine and the knowledge
 * base; the model's texts are arguments only.
 */

/** A list the document holds, read-only as the engine's results are. */
const list = <Item extends z.ZodType>(item: Item, max: number) => z.array(item).max(max).readonly();

/** A person as the caller stores them, such as a case UUID. */
const personIdSchema = z.string().min(1).max(64);
const maxNameLength = 200;
/** A reply text with its placeholders turned into names, each at most a name long. */
const reportText = z.string().max(maxReplyText + maxPlaceholdersPerText * maxNameLength);
/** Routes outside the strategies: a generous bound on a catalog's routes for every member. */
const maxOtherRoutes = 5000;
const status = z.enum(routeStatuses);
const sources = list(sourceSchema, 50);
const titled = { title: shownTitleSchema, original: originalTitleSchema };

/** A rule item an argument rests on, with its sources as the knowledge base holds them. */
const basisSchema = z.strictObject({
  routeId: routeIdSchema,
  itemId: z.string().max(64),
  ...titled,
  sources,
});

/** An argument: with no basis, the screen labels it as Arca's own reading. */
const argumentSchema = z.strictObject({ text: reportText, basis: list(basisSchema, 5) });
const argumentsSchema = list(argumentSchema, maxArguments);

const failedSchema = list(z.strictObject({ id: z.string().max(64), ...titled, sources }), 50);

const moveSchema = z.strictObject({
  stage: z.int().min(1).max(maxPlanStages),
  dependents: list(
    z.strictObject({ personId: personIdSchema, fit: z.enum(dependentFits) }),
    maxCasePeople,
  ),
  principalGoesFrom: z.int().min(1).max(maxPlanStages).nullable(),
  result: shownRouteResultSchema(personIdSchema),
});

/**
 * A rule Arca suspects is outdated: the route and the version the report evaluated, the item it
 * points at with its title then, and Arca's unconfirmed reason.
 */
const ruleConcernSchema = z.strictObject({
  routeId: routeIdSchema,
  version: z.int().min(1),
  route: shownRouteSchema,
  item: z.strictObject({ itemId: z.string().max(64), ...titled }).nullable(),
  reason: z.string().max(maxConcernReason),
});

export const reportDocumentSchema = z.strictObject({
  schemaVersion: z.literal(2),
  writtenOn: calendarDateSchema,
  people: list(
    z.strictObject({ id: personIdSchema, name: z.string().max(maxNameLength) }),
    maxCasePeople,
  ),
  understood: z.strictObject({
    aspirations: list(
      z.strictObject({
        text: reportText,
        kind: z.enum(aspirationKinds),
        personIds: list(personIdSchema, maxCasePeople),
      }),
      maxAspirations,
    ),
    openPoints: list(reportText, maxOpenPoints),
  }),
  strategies: list(
    z.strictObject({
      title: reportText,
      summary: reportText,
      recommended: z.boolean(),
      moves: list(moveSchema, maxPlanMoves),
      /** Every move's certain and possible costs added per currency, as the family plan adds them. */
      totals: list(costTotalSchema, 50),
      pros: argumentsSchema,
      cons: argumentsSchema,
      attention: argumentsSchema,
      /** Indexes into `understood.aspirations`. */
      serves: list(z.int().min(0), maxAspirations),
    }),
    maxStrategies,
  ),
  setAside: list(
    z.strictObject({
      routeId: routeIdSchema,
      route: shownRouteSchema,
      reason: argumentSchema,
      results: list(
        z.strictObject({ principalId: personIdSchema, status, failed: failedSchema }),
        maxCasePeople,
      ),
    }),
    maxSetAside,
  ),
  /** Routes in no strategy and not set aside, by the engine's status, best first. */
  otherRoutes: list(
    z.strictObject({
      status,
      routes: list(
        z.strictObject({
          routeId: routeIdSchema,
          route: shownRouteSchema,
          principalId: personIdSchema,
          failed: failedSchema,
        }),
        maxOtherRoutes,
      ),
    }),
    routeStatuses.length,
  ),
  /** Visas the knowledge base does not hold: named only, never a requirement or an amount. */
  leads: list(
    z.strictObject({ country: countryCodeSchema, name: reportText, reason: reportText }),
    maxLeads,
  ),
  nextSteps: z.strictObject({
    /** The questions that would settle the recommended strategy's moves. */
    questions: list(
      z.strictObject({
        personId: personIdSchema,
        question: z.enum(questionIds),
        decides: z.int().min(1),
        kept: z.boolean(),
      }),
      200,
    ),
    /** The recommended strategy's routes, each with its document checklist. */
    checklists: list(routeIdSchema, maxPlanMoves),
    recognitionTracks: list(
      z.strictObject({
        trackId: z.string().max(64),
        personIds: list(personIdSchema, maxCasePeople),
      }),
      50,
    ),
    /** Countries the people in the recommended moves leave that have a departure checklist. */
    departureCountries: list(countryCodeSchema, 50),
  }),
  ruleConcerns: list(ruleConcernSchema, maxRuleConcerns),
});

export type ReportDocument = z.infer<typeof reportDocumentSchema>;
export type ReportRuleConcern = ReportDocument['ruleConcerns'][number];

/**
 * A document stored before rule concerns (#582): the same shape, with no concerns. Its JSON Schema
 * is pinned by a snapshot, so a later change to the current schema cannot stop it parsing.
 */
export const firstDocumentSchema = reportDocumentSchema
  .omit({ ruleConcerns: true })
  .extend({ schemaVersion: z.literal(1) });

/** A stored document of any schema version, read as the current one. */
export function readReportDocument(stored: unknown): ReportDocument {
  const first = firstDocumentSchema.safeParse(stored);
  if (first.success) return { ...first.data, schemaVersion: 2, ruleConcerns: [] };
  return reportDocumentSchema.parse(stored);
}

/**
 * How a report is shown: chosen when it is requested and stored with it, never part of the
 * document, so every style renders the same content. The list only grows: adding one is a
 * renderer and an entry here, and an entry is never removed or renamed, so a stored report's
 * style always parses.
 */
export const reportStyles = ['dossier', 'dashboard', 'journey'] as const;
export const reportStyleSchema = z.enum(reportStyles);
export type ReportStyle = z.infer<typeof reportStyleSchema>;

/** The most reports one author keeps; at the cap they delete one before asking for another. */
export const maxReportsPerAuthor = 30;

/** What a move was at writing: its version and status, to tell later whether it changed. */
export const moveFingerprintSchema = z.strictObject({
  routeId: routeIdSchema,
  principalId: personIdSchema,
  dependentIds: list(personIdSchema, maxCasePeople),
  version: z.strictObject({ number: z.int().min(1), hash: z.string().max(64) }).nullable(),
  status,
});

export type MoveFingerprint = z.infer<typeof moveFingerprintSchema>;

export interface ReportDocumentArguments {
  readonly reply: CheckedReply;
  /** The style the report was requested in, stored beside the document. */
  readonly style: ReportStyle;
  /** The bounds of the input the reply answers: the requester's view the document is built from. */
  readonly bounds: ReportBounds;
  /** Each snapshot person's ID as the caller stores it, and their display name that day. */
  readonly people: ReadonlyMap<string, { readonly id: string; readonly name: string }>;
  readonly texts?: RouteTexts;
  readonly recognitionTracks: readonly Pick<
    RecognitionTrackView,
    'id' | 'occupations' | 'studyFields' | 'destinations'
  >[];
  /** The countries with a departure checklist. */
  readonly departureCountries: readonly string[];
}

export interface WrittenReport {
  readonly document: ReportDocument;
  readonly style: ReportStyle;
  readonly fingerprints: readonly MoveFingerprint[];
}

/** Every item of a version an argument may rest on, whatever its kind. */
const versionItems = (version: RouteVersion) => [
  ...version.requirements,
  ...version.assessments,
  ...version.costs,
  ...version.durations,
  ...version.dependents,
];

/**
 * Joins a checked reply with the engine: each move evaluated with only the people it takes, as of
 * the input's day and from the same view of the case; placeholders turned into the names given;
 * the routes outside the strategies grouped by status; and next steps computed in code.
 */
export function reportDocument(args: ReportDocumentArguments): WrittenReport {
  const { reply, bounds } = args;
  const { snapshot, catalog, context } = bounds;
  const person = (id: string) => {
    const found = args.people.get(id);
    if (found === undefined) throw new RangeError('A person without a caller ID and a name');
    return found;
  };
  const callerId = (id: string) => person(id).id;
  const named = (text: string) =>
    text.replace(anyPlaceholder, (placeholder) => {
      const id = bounds.placeholders.get(placeholder);
      if (id === undefined) throw new RangeError('A checked text holds a placeholder not sent');
      return person(id).name;
    });
  const settings = { catalog, states: context.states, texts: args.texts };
  const shown = shownRouteResult({ ...settings, personId: callerId });
  const failed = (result: RouteResult) =>
    result.requirements
      .filter(({ result: met }) => met === false)
      .map(({ id, title, sources: cited }) => ({
        id,
        ...translatedTitle(args.texts, result.routeId)(title),
        sources: cited,
      }));
  /** A rule item of today's active version, with its shown title and its sources. */
  const shownItem = (routeId: string, itemId: string) => {
    const version = activeEntryAt(catalog, routeId, context)?.version;
    const item = version && versionItems(version).find(({ id }) => id === itemId);
    if (version === undefined || item === undefined) return undefined;
    return {
      ...translatedTitle(args.texts, routeId)(item.title),
      sources: citations(version.sources)(item.sources),
    };
  };
  const basisOf = ({ basis }: ReplyArgument) =>
    (basis ?? []).flatMap(({ routeId, itemId }) => {
      const item = shownItem(routeId, itemId);
      return item === undefined ? [] : [{ routeId, itemId, ...item }];
    });
  const shownArgument = (item: ReplyArgument) => ({
    text: named(item.text),
    basis: basisOf(item),
  });

  const strategies = reply.strategies.map((strategy, index) => ({
    plan: evaluatePlan(snapshot, catalog, strategy.moves, context),
    strategy,
    recommended: index === reply.recommended,
  }));
  const recommended = strategies.find((each) => each.recommended);
  if (recommended === undefined) {
    throw new RangeError('A checked reply recommends a strategy it holds');
  }

  const placed = new Set([
    ...reply.strategies.flatMap(({ moves }) => moves.map(({ routeId }) => routeId)),
    ...reply.setAside.map(({ routeId }) => routeId),
  ]);
  const movedIds = new Set(
    recommended.strategy.moves.flatMap(({ principalId, dependentIds }) => [
      principalId,
      ...dependentIds,
    ]),
  );
  const moved = snapshot.people.filter(({ id }) => movedIds.has(id));
  const destinations = new Set(
    recommended.plan.moves.flatMap(({ result }) => shownRoute(settings, result)?.country ?? []),
  );

  const document: ReportDocument = {
    schemaVersion: 2,
    writtenOn: context.today,
    people: snapshot.people.map(({ id }) => person(id)),
    understood: {
      aspirations: reply.understood.aspirations.map(({ text, kind, personIds }) => ({
        text: named(text),
        kind,
        personIds: personIds.map(callerId),
      })),
      openPoints: reply.understood.openPoints.map(named),
    },
    strategies: strategies.map(({ plan, strategy, recommended: isRecommended }) => ({
      title: named(strategy.title),
      summary: named(strategy.summary),
      recommended: isRecommended,
      moves: plan.moves.map((move) => ({
        stage: move.stage,
        dependents: move.dependents.map(({ personId, fit }) => ({
          personId: callerId(personId),
          fit,
        })),
        principalGoesFrom: move.principalGoesFrom,
        result: shown(move.result),
      })),
      totals: plan.totals,
      pros: strategy.pros.map(shownArgument),
      cons: strategy.cons.map(shownArgument),
      attention: strategy.attention.map(shownArgument),
      serves: strategy.serves,
    })),
    setAside: reply.setAside.map(({ routeId, reason }) => {
      const results = bounds.results.filter((result) => result.routeId === routeId);
      return {
        routeId,
        route: results[0] === undefined ? null : shownRoute(settings, results[0]),
        reason: shownArgument(reason),
        results: results.map((result) => ({
          principalId: callerId(result.principalId),
          status: result.status,
          failed: failed(result),
        })),
      };
    }),
    otherRoutes: routeStatuses.flatMap((each) => {
      const routes = bounds.results
        .filter((result) => result.status === each && !placed.has(result.routeId))
        .map((result) => ({
          routeId: result.routeId,
          route: shownRoute(settings, result),
          principalId: callerId(result.principalId),
          failed: failed(result),
        }));
      return routes.length === 0 ? [] : [{ status: each, routes }];
    }),
    leads: reply.leads.map(({ country, name, reason }) => ({
      country,
      name: named(name),
      reason: named(reason),
    })),
    nextSteps: {
      questions: decisiveQuestions(
        recommended.plan.moves.map(({ result }) => result),
        bounds.keptPeople,
        bornOnOf(snapshot),
      ).map((question) => ({ ...question, personId: callerId(question.personId) })),
      checklists: [...new Set(recommended.strategy.moves.map(({ routeId }) => routeId))],
      recognitionTracks: recognitionHolders(
        { people: moved },
        args.recognitionTracks.filter(({ destinations: tracked }) =>
          tracked.some(({ country }) => destinations.has(country)),
        ),
      ).flatMap(({ trackId, personIds }) =>
        personIds.length === 0 ? [] : [{ trackId, personIds: personIds.map(callerId) }],
      ),
      departureCountries: args.departureCountries.filter((country) =>
        moved.some(({ residenceCountry }) => residenceCountry === country),
      ),
    },
    ruleConcerns: reply.ruleConcerns.flatMap(({ routeId, itemId, reason }) => {
      // The check keeps only a concern on a route evaluated at a version.
      const evaluated = bounds.results.find(
        (each) => each.routeId === routeId && each.version !== null,
      );
      const number = evaluated?.version?.number;
      if (evaluated === undefined || number === undefined) return [];
      const item = itemId === undefined ? undefined : shownItem(routeId, itemId);
      return [
        {
          routeId,
          version: number,
          route: shownRoute(settings, evaluated),
          item:
            itemId === undefined || item === undefined
              ? null
              : { itemId, title: item.title, original: item.original },
          reason,
        },
      ];
    }),
  };
  return {
    document,
    style: args.style,
    fingerprints: fingerprints(
      strategies.map(({ plan }) => plan),
      callerId,
    ),
  };
}

/** One fingerprint per distinct move of the strategies: route, principal and people taken. */
function fingerprints(
  plans: readonly ReturnType<typeof evaluatePlan>[],
  callerId: (id: string) => string,
): MoveFingerprint[] {
  const byMove = new Map<string, MoveFingerprint>();
  for (const { moves } of plans) {
    for (const { result, dependents } of moves) {
      const print = {
        routeId: result.routeId,
        principalId: callerId(result.principalId),
        dependentIds: dependents.map(({ personId }) => callerId(personId)).sort(),
        version: result.version,
        status: result.status,
      };
      byMove.set(JSON.stringify([print.routeId, print.principalId, print.dependentIds]), print);
    }
  }
  return [...byMove.values()];
}

/** The author's view of the case today, which a report's freshness is judged against. */
export interface TodaysCase {
  readonly snapshot: CaseSnapshot;
  readonly catalog: RouteCatalog;
  readonly context: EvaluationContext;
  /** A caller ID's person in today's snapshot, if they are still in the case. */
  readonly snapshotIdOf: (callerId: string) => string | undefined;
}

/**
 * Whether a report is out of date: some move, evaluated today exactly as it was at writing, has
 * another version or status, or names someone no longer in the case or the planning. A changed
 * brief also makes a report out of date, which the caller tells from its own times.
 */
export function reportOutOfDate(
  fingerprints: readonly MoveFingerprint[],
  { snapshot, catalog, context, snapshotIdOf }: TodaysCase,
): boolean {
  return fingerprints.some((print) => {
    const principalId = snapshotIdOf(print.principalId);
    const dependentIds = print.dependentIds.map(snapshotIdOf);
    if (
      principalId === undefined ||
      !snapshot.members.includes(principalId) ||
      dependentIds.some((id) => id === undefined || id === principalId)
    ) {
      return true;
    }
    const today = routeResult(
      evaluateRoute(snapshot, catalog, print.routeId, principalId, {
        ...context,
        chosenDependents: dependentIds.filter((id) => id !== undefined),
      }),
      principalId,
    );
    return (
      today.status !== print.status ||
      today.version?.number !== print.version?.number ||
      today.version?.hash !== print.version?.hash
    );
  });
}
