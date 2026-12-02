import { z } from 'zod';
import { calendarDateSchema } from '../calendar/calendar-date.js';
import { durationSchema } from '../calendar/duration.js';
import { decimalTextSchema } from '../money/decimal.js';
import type { DecisionStates, RouteCatalog } from '../rules/catalog.js';
import { routeIdSchema, sourceSchema } from '../rules/route-version.js';
import type { RouteResult } from './results.js';
import { countryCodeSchema, maxCasePeople } from './snapshot.js';

/**
 * One route result as the screens, the family plan and the family report show it (spec 0007, R6):
 * person IDs as the caller stores them, titles in the screen's language, sources and the closure's
 * sources, and no missing facts, which hold the case's internal IDs.
 */

export const routeStatuses = [
  'unavailable',
  'not_eligible',
  'missing_information',
  'needs_assessment',
  'eligible',
  'pending_activation',
] as const;

export const truthSchema = z.union([z.boolean(), z.literal('unknown')]);
export const currencySchema = z.string().regex(/^[A-Z]{3}$/);
/** An amount in a currency's units, as `unitsAmount` writes it. */
export const unitsMoneySchema = z.object({ amount: decimalTextSchema, currency: currencySchema });
export const shownSourcesSchema = z.array(sourceSchema).max(50).readonly();
const sources = shownSourcesSchema;
/** A version's title, in the screen's language when it has a translation (ADR-0037). */
export const shownTitleSchema = z.string().max(400);
/** The version's own English title, given only when the shown one is a translation. */
export const originalTitleSchema = z.string().max(200).nullable();
const unitsRange = z.object({ min: unitsMoneySchema.nullable(), max: unitsMoneySchema.nullable() });

/** A cost per currency, summed in code: what certainly applies, and what may on top. */
export const costTotalSchema = z.object({
  currency: currencySchema,
  certain: unitsRange,
  possibleExtra: unitsRange,
});

/** The active version's title and country, null while no version is active. */
export const shownRouteSchema = z
  .object({ title: shownTitleSchema, original: originalTitleSchema, country: countryCodeSchema })
  .nullable();

/** The schema of a shown route result whose person IDs `personId` describes. */
export function shownRouteResultSchema<Id extends z.ZodType<string>>(personId: Id) {
  const people = z.array(personId).max(maxCasePeople).readonly();
  return z.object({
    routeId: routeIdSchema,
    principalId: personId,
    status: z.enum(routeStatuses),
    /** A title in the screen's language carries the version's own English beside it. */
    route: shownRouteSchema,
    version: z
      .object({ number: z.int().min(1), hash: z.string().regex(/^[0-9a-f]{64}$/) })
      .nullable(),
    stale: z.boolean(),
    newerProposedVersion: z.object({ number: z.int().min(1), from: calendarDateSchema }).nullable(),
    dependents: people,
    possibleDependents: people,
    unitOpen: z.boolean(),
    requirements: z
      .array(
        z.object({
          id: z.string(),
          title: shownTitleSchema,
          original: originalTitleSchema,
          result: truthSchema,
          sources,
        }),
      )
      .max(50)
      .readonly(),
    assessments: z
      .array(
        z.object({
          id: z.string(),
          title: shownTitleSchema,
          original: originalTitleSchema,
          sources,
        }),
      )
      .max(20)
      .readonly(),
    costs: z
      .array(
        z.object({
          costId: z.string(),
          title: shownTitleSchema,
          original: originalTitleSchema,
          appliesTo: z.enum(['principal', 'each_dependent', 'unit']),
          personId: personId.nullable(),
          applies: truthSchema,
          min: unitsMoneySchema.nullable(),
          max: unitsMoneySchema.nullable(),
          sources,
        }),
      )
      // Up to 50 costs a version, each charged once per person at most.
      .max(50 * maxCasePeople)
      .readonly(),
    durations: z
      .array(
        z.object({
          id: z.string(),
          title: shownTitleSchema,
          original: originalTitleSchema,
          min: durationSchema,
          max: durationSchema,
          sources,
        }),
      )
      .max(20)
      .readonly(),
    /** The cost per currency, summed in code: what certainly applies, and what may on top. */
    totals: z.array(costTotalSchema).max(50).readonly(),
    /** The sources of a closed version's closure, which the screen cites with "Rota encerrada". */
    closureSources: sources,
    /** Rates the exchange table lacks; no one in the family can answer them. */
    missingRates: z
      .array(z.object({ from: currencySchema, to: currencySchema }))
      .max(50)
      .readonly(),
    /** Reference dates the version reads that the case does not set yet. */
    missingDates: z.array(z.string().max(96)).max(20).readonly(),
  });
}

/** A version title in the screen's language, when there is one (ADR-0037). */
export type RouteTexts = (routeId: string, english: string) => string | undefined;

export interface ShowSettings {
  readonly catalog: RouteCatalog;
  readonly states: DecisionStates;
  readonly texts?: RouteTexts | undefined;
}

/** A title in the screen's language, with the version's own English beside it when translated. */
export const translatedTitle =
  (texts: RouteTexts | undefined, routeId: string) =>
  (english: string): { readonly title: string; readonly original: string | null } => {
    const shown = texts?.(routeId, english);
    return shown === undefined
      ? { title: english, original: null }
      : { title: shown, original: english };
  };

/** The active version a result evaluated, so only its title, country and closure are shown. */
function evaluatedEntry(
  { catalog, states }: ShowSettings,
  result: Pick<RouteResult, 'routeId' | 'status' | 'version'>,
) {
  const { version } = result;
  if (version === null || result.status === 'pending_activation') return undefined;
  const identity = catalog
    .identities(result.routeId)
    .find(({ number, hash }) => number === version.number && hash === version.hash);
  return identity === undefined ? undefined : catalog.activeEntry(identity, states);
}

/** The title and country of the active version a result evaluated (CLAUDE.md rule 5). */
export function shownRoute(
  settings: ShowSettings,
  result: Pick<RouteResult, 'routeId' | 'status' | 'version'>,
): z.infer<typeof shownRouteSchema> {
  const entry = evaluatedEntry(settings, result);
  return entry === undefined
    ? null
    : {
        ...translatedTitle(settings.texts, result.routeId)(entry.version.title),
        country: entry.version.country,
      };
}

/** A route result laid out for showing, with each person ID mapped by `personId`. */
export const shownRouteResult =
  (settings: ShowSettings & { readonly personId: (id: string) => string }) =>
  (result: RouteResult) => {
    const { personId } = settings;
    const translated = translatedTitle(settings.texts, result.routeId);
    const titled = <Item extends { readonly title: string }>(item: Item) => ({
      ...item,
      ...translated(item.title),
    });
    const entry = evaluatedEntry(settings, result);
    // Named field by field, so the missing facts, with their case-internal IDs, stay here.
    return {
      routeId: result.routeId,
      principalId: personId(result.principalId),
      status: result.status,
      route: shownRoute(settings, result),
      version: result.version,
      stale: result.stale,
      newerProposedVersion: result.newerProposedVersion,
      dependents: result.dependents.map(personId),
      possibleDependents: result.possibleDependents.map(personId),
      unitOpen: result.unitOpen,
      requirements: result.requirements.map(titled),
      assessments: result.assessments.map(titled),
      costs: result.costs.map((cost) => ({
        costId: cost.costId,
        ...translated(cost.title),
        appliesTo: cost.appliesTo,
        personId: cost.personId === null ? null : personId(cost.personId),
        applies: cost.applies,
        min: cost.min,
        max: cost.max,
        sources: cost.sources,
      })),
      durations: result.durations.map(titled),
      totals: result.totals,
      closureSources:
        entry?.version.status === 'closed'
          ? (entry.version.closureSources ?? []).flatMap((id) =>
              entry.version.sources.filter((source) => source.id === id),
            )
          : [],
      missingRates: result.missingRates,
      missingDates: result.missingDates,
    };
  };

export type ShownRouteResult = ReturnType<ReturnType<typeof shownRouteResult>>;
