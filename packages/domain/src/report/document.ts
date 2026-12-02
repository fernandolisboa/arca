import { z } from 'zod';
import { calendarDateSchema } from '../calendar/calendar-date.js';
import {
  type RouteResult,
  decisiveQuestions,
  routeResult,
  routeStatusOrder,
} from '../case/results.js';
import { questionIds } from '../case/questions.js';
import type { CaseSnapshot } from '../case/snapshot.js';
import { dependentFits, evaluatePlan } from '../plan/family-plan.js';
import { recognitionHolders, type RecognitionTrackView } from '../recognition/tracks.js';
import type { RouteCatalog } from '../rules/catalog.js';
import type { EvaluationContext } from '../rules/context.js';
import { evaluateRoute } from '../rules/engine.js';
import { citations, sourceSchema } from '../rules/route-version.js';
import { type ReportBounds, activeEntryAt } from './input.js';
import { type CheckedReply, type ReplyArgument, aspirationKinds } from './reply.js';

/**
 * The family report as stored (spec #560): a checked reply joined with that day's engine results
 * and display names into one frozen, dated document that the screen, the shares, the link and the
 * generated files all render. Every status, number and source in it comes from the engine and the
 * knowledge base; the model's texts are arguments only.
 */

/** A list the document holds; read-only, as the engine's results are. */
const list = <Item extends z.ZodType>(item: Item) => z.array(item).readonly();

const truthSchema = z.union([z.boolean(), z.literal('unknown')]);
const routeStatusSchema = z.enum(routeStatusOrder as [string, ...string[]]);
const idSchema = z.string().min(1).max(64);
const unitsMoneySchema = z.strictObject({ amount: z.string(), currency: z.string() });
const unitsRangeSchema = z.strictObject({
  min: unitsMoneySchema.nullable(),
  max: unitsMoneySchema.nullable(),
});
const totalSchema = z.strictObject({
  currency: z.string(),
  certain: unitsRangeSchema,
  possibleExtra: unitsRangeSchema,
});
const titleSchema = { title: z.string(), original: z.string().nullable() };
const versionSchema = z.strictObject({ number: z.number().int(), hash: z.string() });
const routeLabelSchema = z.strictObject({ ...titleSchema, country: z.string() }).nullable();

const resultSchema = z.strictObject({
  status: routeStatusSchema,
  version: versionSchema.nullable(),
  stale: z.boolean(),
  newerProposedVersion: z
    .strictObject({ number: z.number().int(), from: calendarDateSchema })
    .nullable(),
  dependents: list(idSchema),
  possibleDependents: list(idSchema),
  unitOpen: z.boolean(),
  requirements: list(
    z.strictObject({
      id: z.string(),
      ...titleSchema,
      result: truthSchema,
      sources: list(sourceSchema),
    }),
  ),
  assessments: list(
    z.strictObject({ id: z.string(), ...titleSchema, sources: list(sourceSchema) }),
  ),
  costs: list(
    z.strictObject({
      costId: z.string(),
      ...titleSchema,
      appliesTo: z.string(),
      personId: idSchema.nullable(),
      applies: truthSchema,
      min: unitsMoneySchema.nullable(),
      max: unitsMoneySchema.nullable(),
      sources: list(sourceSchema),
    }),
  ),
  durations: list(
    z.strictObject({
      id: z.string(),
      ...titleSchema,
      min: z.string(),
      max: z.string(),
      sources: list(sourceSchema),
    }),
  ),
  totals: list(totalSchema),
  missingRates: list(z.strictObject({ from: z.string(), to: z.string() })),
  missingDates: list(z.string()),
});

/** A rule item an argument rests on, with its sources as the knowledge base holds them. */
const basisSchema = z.strictObject({
  routeId: z.string(),
  itemId: z.string(),
  ...titleSchema,
  sources: list(sourceSchema),
});

/** An argument: with no basis, the screen labels it as Arca's own reading. */
const argumentSchema = z.strictObject({ text: z.string(), basis: list(basisSchema) });

const moveSchema = z.strictObject({
  stage: z.number().int(),
  routeId: z.string(),
  route: routeLabelSchema,
  principalId: idSchema,
  dependents: list(z.strictObject({ personId: idSchema, fit: z.enum(dependentFits) })),
  principalGoesFrom: z.number().int().nullable(),
  result: resultSchema,
});

export const reportDocumentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  writtenOn: calendarDateSchema,
  people: list(z.strictObject({ id: idSchema, name: z.string() })),
  understood: z.strictObject({
    aspirations: list(
      z.strictObject({
        text: z.string(),
        kind: z.enum(aspirationKinds),
        personIds: list(idSchema),
      }),
    ),
    openPoints: list(z.string()),
  }),
  strategies: list(
    z.strictObject({
      title: z.string(),
      summary: z.string(),
      recommended: z.boolean(),
      moves: list(moveSchema),
      /** Every move's certain and possible costs added per currency, as the family plan adds them. */
      totals: list(totalSchema),
      pros: list(argumentSchema),
      cons: list(argumentSchema),
      attention: list(argumentSchema),
      /** Indexes into `understood.aspirations`. */
      serves: list(z.number().int()),
    }),
  ),
  setAside: list(
    z.strictObject({
      routeId: z.string(),
      route: routeLabelSchema,
      reason: argumentSchema,
      results: list(z.strictObject({ principalId: idSchema, status: routeStatusSchema })),
    }),
  ),
  /** Routes in no strategy and not set aside, by the engine's status, best first. */
  otherRoutes: list(
    z.strictObject({
      status: routeStatusSchema,
      routes: list(
        z.strictObject({
          routeId: z.string(),
          route: routeLabelSchema,
          principalId: idSchema,
          failed: list(
            z.strictObject({ id: z.string(), ...titleSchema, sources: list(sourceSchema) }),
          ),
        }),
      ),
    }),
  ),
  /** Visas the knowledge base does not hold: named only, never a requirement or an amount. */
  leads: list(z.strictObject({ country: z.string(), name: z.string(), reason: z.string() })),
  nextSteps: z.strictObject({
    /** The questions that would settle the recommended strategy's moves. */
    questions: list(
      z.strictObject({
        personId: idSchema,
        question: z.enum(questionIds),
        decides: z.number().int(),
        kept: z.boolean(),
      }),
    ),
    /** The recommended strategy's routes, each with its document checklist. */
    checklists: list(z.string()),
    recognitionTracks: list(z.strictObject({ trackId: z.string(), personIds: list(idSchema) })),
    /** Countries the people in the recommended moves leave that have a departure checklist. */
    departureCountries: list(z.string()),
  }),
});

export type ReportDocument = z.infer<typeof reportDocumentSchema>;

/** What a move was at writing: its version and status, to tell later whether it changed. */
export const moveFingerprintSchema = z.strictObject({
  routeId: z.string(),
  principalId: idSchema,
  dependentIds: list(idSchema),
  version: versionSchema.nullable(),
  status: routeStatusSchema,
});

export type MoveFingerprint = z.infer<typeof moveFingerprintSchema>;

export interface ReportDocumentArguments {
  readonly reply: CheckedReply;
  readonly bounds: ReportBounds;
  readonly snapshot: CaseSnapshot;
  readonly catalog: RouteCatalog;
  readonly context: EvaluationContext;
  /** Each snapshot person's ID as the caller stores it, and their display name that day. */
  readonly people: ReadonlyMap<string, { readonly id: string; readonly name: string }>;
  readonly kept: ReadonlySet<string>;
  /** A route item's title in the screen's language, when it has one. */
  readonly texts?: (routeId: string, english: string) => string | undefined;
  readonly recognitionTracks: readonly Pick<
    RecognitionTrackView,
    'id' | 'occupations' | 'studyFields' | 'destinations'
  >[];
  /** The countries with a departure checklist. */
  readonly departureCountries: readonly string[];
}

export interface WrittenReport {
  readonly document: ReportDocument;
  readonly fingerprints: readonly MoveFingerprint[];
}

/**
 * Joins a checked reply with the engine (spec #560): each move evaluated with only the people it
 * takes as of the context's day, placeholders turned into the names given, the routes outside the
 * strategies grouped by status, and next steps computed in code.
 */
export function reportDocument(args: ReportDocumentArguments): WrittenReport {
  const { reply, bounds, snapshot, catalog, context } = args;
  const callerId = (id: string) => {
    const found = args.people.get(id)?.id;
    if (found === undefined) throw new RangeError('A person without a caller ID');
    return found;
  };
  const names = new Map(
    [...bounds.placeholders].map(([placeholder, id]) => [
      placeholder,
      args.people.get(id)?.name ?? '',
    ]),
  );
  const named = (text: string) =>
    text.replace(/\[P[0-9]{1,3}\]/gu, (placeholder) => names.get(placeholder) ?? placeholder);
  const translated = (routeId: string) => (english: string) => {
    const shown = args.texts?.(routeId, english);
    return shown === undefined
      ? { title: english, original: null }
      : { title: shown, original: english };
  };
  const routeLabel = (routeId: string) => {
    const entry = activeEntryAt(catalog, routeId, context);
    return entry === undefined
      ? null
      : { ...translated(routeId)(entry.version.title), country: entry.version.country };
  };
  const basisOf = ({ basis }: ReplyArgument) =>
    (basis ?? []).flatMap(({ routeId, itemId }) => {
      const entry = activeEntryAt(catalog, routeId, context);
      if (entry === undefined) return [];
      const { version } = entry;
      const item = [
        ...version.requirements,
        ...version.assessments,
        ...version.costs,
        ...version.durations,
        ...version.dependents,
      ].find(({ id }) => id === itemId);
      if (item === undefined) return [];
      return [
        {
          routeId,
          itemId,
          ...translated(routeId)(item.title),
          sources: citations(version.sources)(item.sources),
        },
      ];
    });
  const shownArgument = (item: ReplyArgument) => ({ text: named(item.text), basis: basisOf(item) });
  const resultView = (result: RouteResult) =>
    resultDocument(result, callerId, translated(result.routeId));

  const strategies = reply.strategies.map((strategy, index) => {
    const plan = evaluatePlan(snapshot, catalog, strategy.moves, context);
    return {
      plan,
      shown: {
        title: named(strategy.title),
        summary: named(strategy.summary),
        recommended: index === reply.recommended,
        moves: plan.moves.map((move) => ({
          stage: move.stage,
          routeId: move.result.routeId,
          route: routeLabel(move.result.routeId),
          principalId: callerId(move.result.principalId),
          dependents: move.dependents.map(({ personId, fit }) => ({
            personId: callerId(personId),
            fit,
          })),
          principalGoesFrom: move.principalGoesFrom,
          result: resultView(move.result),
        })),
        totals: plan.totals,
        pros: strategy.pros.map(shownArgument),
        cons: strategy.cons.map(shownArgument),
        attention: strategy.attention.map(shownArgument),
        serves: [...strategy.serves],
      },
    };
  });

  const inStrategies = new Set(
    reply.strategies.flatMap(({ moves }) => moves.map(({ routeId }) => routeId)),
  );
  const asideRoutes = new Set(reply.setAside.map(({ routeId }) => routeId));
  const others = bounds.results.filter(
    ({ routeId }) => !inStrategies.has(routeId) && !asideRoutes.has(routeId),
  );

  const recommended = strategies[reply.recommended];
  if (recommended === undefined)
    throw new RangeError('A checked reply recommends a strategy it holds');
  const moved = new Set(
    recommended.plan.moves.flatMap(({ result, dependents }) => [
      result.principalId,
      ...dependents.map(({ personId }) => personId),
    ]),
  );
  const destinations = new Set(
    recommended.plan.moves.flatMap(({ result }) => routeLabel(result.routeId)?.country ?? []),
  );
  const bornOn = new Set(
    snapshot.people.filter(({ birthDate }) => birthDate !== undefined).map(({ id }) => id),
  );
  const movedPeople = snapshot.people.filter(({ id }) => moved.has(id));

  const document: ReportDocument = {
    schemaVersion: 1,
    writtenOn: context.today,
    people: snapshot.people.map(({ id }) => ({
      id: callerId(id),
      name: args.people.get(id)?.name ?? '',
    })),
    understood: {
      aspirations: reply.understood.aspirations.map(({ text, kind, personIds }) => ({
        text: named(text),
        kind,
        personIds: personIds.map(callerId),
      })),
      openPoints: reply.understood.openPoints.map(named),
    },
    strategies: strategies.map(({ shown }) => shown),
    setAside: reply.setAside.map(({ routeId, reason }) => ({
      routeId,
      route: routeLabel(routeId),
      reason: shownArgument(reason),
      results: bounds.results
        .filter((result) => result.routeId === routeId)
        .map(({ principalId, status }) => ({ principalId: callerId(principalId), status })),
    })),
    otherRoutes: routeStatusOrder.flatMap((status) => {
      const routes = others
        .filter((result) => result.status === status)
        .map((result) => ({
          routeId: result.routeId,
          route: routeLabel(result.routeId),
          principalId: callerId(result.principalId),
          failed: result.requirements
            .filter(({ result: met }) => met === false)
            .map(({ id, title, sources }) => ({
              id,
              ...translated(result.routeId)(title),
              sources,
            })),
        }));
      return routes.length === 0 ? [] : [{ status, routes }];
    }),
    leads: reply.leads.map(({ country, name, reason }) => ({
      country,
      name: named(name),
      reason: named(reason),
    })),
    nextSteps: {
      questions: decisiveQuestions(
        recommended.plan.moves.map(({ result }) => result),
        args.kept,
        bornOn,
      ).map((question) => ({ ...question, personId: callerId(question.personId) })),
      checklists: [...new Set(recommended.plan.moves.map(({ result }) => result.routeId))],
      recognitionTracks: recognitionHolders(
        { people: movedPeople },
        args.recognitionTracks.filter(({ destinations: tracked }) =>
          tracked.some(({ country }) => destinations.has(country)),
        ),
      ).flatMap(({ trackId, personIds }) =>
        personIds.length === 0 ? [] : [{ trackId, personIds: personIds.map(callerId) }],
      ),
      departureCountries: args.departureCountries.filter((country) =>
        movedPeople.some(({ residenceCountry }) => residenceCountry === country),
      ),
    },
  };

  const fingerprints = new Map<string, MoveFingerprint>();
  for (const { plan } of strategies) {
    for (const { result, dependents } of plan.moves) {
      const print = {
        routeId: result.routeId,
        principalId: callerId(result.principalId),
        dependentIds: dependents.map(({ personId }) => callerId(personId)).sort(),
        version: result.version,
        status: result.status,
      };
      fingerprints.set(
        JSON.stringify([print.routeId, print.principalId, print.dependentIds]),
        print,
      );
    }
  }
  return { document, fingerprints: [...fingerprints.values()] };
}

function resultDocument(
  result: RouteResult,
  callerId: (id: string) => string,
  translated: (english: string) => { title: string; original: string | null },
): ReportDocument['strategies'][number]['moves'][number]['result'] {
  const titled = <Item extends { readonly title: string }>({ title, ...rest }: Item) => ({
    ...rest,
    ...translated(title),
  });
  return {
    status: result.status,
    version: result.version,
    stale: result.stale,
    newerProposedVersion: result.newerProposedVersion,
    dependents: result.dependents.map(callerId),
    possibleDependents: result.possibleDependents.map(callerId),
    unitOpen: result.unitOpen,
    requirements: result.requirements.map(titled),
    assessments: result.assessments.map(titled),
    costs: result.costs.map((cost) => ({
      ...titled(cost),
      personId: cost.personId === null ? null : callerId(cost.personId),
    })),
    durations: result.durations.map(titled),
    totals: result.totals,
    missingRates: result.missingRates,
    missingDates: result.missingDates,
  };
}

export interface TodaysCase {
  readonly snapshot: CaseSnapshot;
  readonly catalog: RouteCatalog;
  readonly context: EvaluationContext;
  /** A caller ID's person in today's snapshot, if they are still in the case. */
  readonly snapshotIdOf: (callerId: string) => string | undefined;
}

/**
 * Whether a report is out of date (spec #560): some move, evaluated today exactly as it was at
 * writing, has another version or status, or names someone no longer in the case or the planning.
 * A changed brief also makes a report out of date, which the caller tells from its own times.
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
