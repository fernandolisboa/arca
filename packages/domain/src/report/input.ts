import { ageYears } from '../calendar/age.js';
import { type CalendarDate, compareDates } from '../calendar/calendar-date.js';
import { durationParts, parseDuration } from '../calendar/duration.js';
import { dateRange } from '../calendar/partial-date.js';
import { type RouteResult, decisiveQuestions, routeResult } from '../case/results.js';
import type { CaseSnapshot, Person } from '../case/snapshot.js';
import { asDataText } from '../data-text.js';
import { maskIntakeText } from '../intake/mask.js';
import type { PlanMove } from '../plan/family-plan.js';
import { type CatalogEntry, type RouteCatalog, selectVersion } from '../rules/catalog.js';
import type { EvaluationContext } from '../rules/context.js';
import { evaluateRoute } from '../rules/engine.js';
import { canonicalNumber, numbersIn } from '../quote-check/values.js';

/**
 * What the family report's writer reads (spec #560): the public catalog digest, the minimal
 * family digest and the masked brief, built from what the requesting member sees, so a hidden
 * fact is an unknown one. Nothing here holds a name, a birth date, a document or account number,
 * an income or an asset amount. The model refers to people only by placeholder.
 */

/** A person's place relative to the brief's writer, read from the case's relationships. */
export const reportRoles = [
  'self',
  'spouse',
  'partner',
  'former_spouse',
  'former_partner',
  'child',
  'parent',
  'grandchild',
  'grandparent',
  'sibling',
  'parent_in_law',
  'child_in_law',
  'other',
] as const;
export type ReportRole = (typeof reportRoles)[number];

/** The items of a route a reply may name as the basis of an argument. */
export interface DigestRoute {
  readonly routeId: string;
  readonly country: string;
  readonly title: string;
  readonly tags: readonly string[];
  readonly open: boolean;
  readonly requirements: readonly DigestItem[];
  readonly assessments: readonly DigestItem[];
  readonly costs: readonly DigestItem[];
  readonly durations: readonly DigestItem[];
  readonly dependentRules: readonly DigestItem[];
}

export interface DigestItem {
  readonly id: string;
  readonly title: string;
}

export interface ReportInputArguments {
  /** The case as the requesting member sees it. */
  readonly snapshot: CaseSnapshot;
  readonly catalog: RouteCatalog;
  readonly routeIds: readonly string[];
  /** Today's rules and facts; its `today` is the report's date. */
  readonly context: EvaluationContext;
  /** The writer's person in the snapshot, when the account has one. */
  readonly writerId?: string;
  /** Each person's display name by snapshot ID, used only to mask the brief. */
  readonly names: ReadonlyMap<string, string>;
  /** People the requester keeps, as the decisive questions read them. */
  readonly kept: ReadonlySet<string>;
  /** The case's family plan, with snapshot IDs. */
  readonly plan: readonly PlanMove[];
  /** An occupation code's English label, from the classification the case uses. */
  readonly occupationLabel: (code: string) => string | undefined;
  /** The member's own text, unmasked; it is masked here before anything else reads it. */
  readonly brief: string;
  /** The screen's locale, the language the report is written in. */
  readonly locale: string;
}

/** The report writer's input, and what the reply check and the document need to read it back. */
export interface ReportInput {
  /** The same bytes for every family until a rule changes, so the prompt cache can hold it. */
  readonly catalogDigest: string;
  readonly familyDigest: string;
  /** The brief masked and framed as data. */
  readonly brief: string;
  readonly locale: string;
  /** What the reply may name, and the facts the document is built from; never sent. */
  readonly bounds: ReportBounds;
}

export interface ReportBounds {
  readonly routes: ReadonlyMap<string, DigestRoute>;
  /** Each placeholder sent, to its snapshot ID. */
  readonly placeholders: ReadonlyMap<string, string>;
  /** The placeholders of the people in the planning, the only possible principals. */
  readonly members: ReadonlySet<string>;
  /** Every number the input states, as `numbersIn` reads it. */
  readonly numbers: ReadonlySet<string>;
  /** Every route for every member as principal, evaluated today. */
  readonly results: readonly RouteResult[];
  readonly today: CalendarDate;
}

const placeholderOf = (index: number) => `[P${String(index + 1)}]`;

/**
 * The catalog digest: each route with an active version in effect today, by route ID, with its
 * country, title, tags and the IDs and titles of its items. No expressions, source addresses or
 * dates, so it changes only when a rule does.
 */
export function catalogRoutes(
  catalog: RouteCatalog,
  routeIds: readonly string[],
  context: Pick<EvaluationContext, 'rulesAsOf' | 'states'>,
): DigestRoute[] {
  return [...new Set(routeIds)].sort().flatMap((routeId) => {
    const entry = activeEntryAt(catalog, routeId, context);
    return entry === undefined ? [] : [digestRoute(entry)];
  });
}

/** The active version selection picks for a route at `rulesAsOf`, if any. */
export function activeEntryAt(
  catalog: RouteCatalog,
  routeId: string,
  { rulesAsOf, states }: Pick<EvaluationContext, 'rulesAsOf' | 'states'>,
): CatalogEntry | undefined {
  const selection = selectVersion(catalog.identities(routeId), rulesAsOf, states);
  if (selection?.state !== 'active') return undefined;
  return catalog.activeEntry(selection.identity, states);
}

const items = (list: readonly DigestItem[]): DigestItem[] =>
  list.map(({ id, title }) => ({ id, title }));

function digestRoute({ version }: CatalogEntry): DigestRoute {
  return {
    routeId: version.routeId,
    country: version.country,
    title: version.title,
    tags: [...version.tags],
    open: version.status === 'open',
    requirements: items(version.requirements),
    assessments: items(version.assessments),
    costs: items(version.costs),
    durations: items(version.durations),
    dependentRules: items(version.dependents),
  };
}

/** Every item ID a route's digest names, which a reply's basis may cite. */
export function digestItemIds(route: DigestRoute): ReadonlySet<string> {
  return new Set(
    [
      route.requirements,
      route.assessments,
      route.costs,
      route.durations,
      route.dependentRules,
    ].flatMap((list) => list.map(({ id }) => id)),
  );
}

/** Builds the report writer's input from what the requesting member sees (spec #560). */
export function reportInput(args: ReportInputArguments): ReportInput {
  const { snapshot, catalog, context } = args;
  const routes = catalogRoutes(catalog, args.routeIds, context);
  const catalogDigest = JSON.stringify(routes);
  const placeholders = new Map(snapshot.people.map(({ id }, index) => [id, placeholderOf(index)]));
  const ref = (id: string) => {
    const placeholder = placeholders.get(id);
    if (placeholder === undefined) throw new RangeError('A person not in the snapshot');
    return placeholder;
  };
  const results = routes.flatMap(({ routeId }) =>
    snapshot.members.map((principal) =>
      routeResult(evaluateRoute(snapshot, catalog, routeId, principal, context), principal),
    ),
  );
  const bornOn = new Set(
    snapshot.people.filter(({ birthDate }) => birthDate !== undefined).map(({ id }) => id),
  );
  const familyDigest = JSON.stringify({
    people: snapshot.people.map((person) => ({
      ref: ref(person.id),
      role: args.writerId === undefined ? null : roleOf(snapshot, args.writerId, person.id),
      age: age(person, context.today),
      citizenships: (person.citizenships ?? []).map(({ country }) => country),
      residenceCountry: person.residenceCountry ?? null,
      educationLevel: person.educationLevel ?? null,
      occupations: occupations(person).map((code) => ({
        code,
        label: args.occupationLabel(code) ?? null,
      })),
      inPlanning: snapshot.members.includes(person.id),
    })),
    relationships: snapshot.relationships.map((edge) =>
      edge.kind === 'parent'
        ? { kind: 'parent', parent: ref(edge.parent), child: ref(edge.child) }
        : {
            kind: edge.kind,
            people: edge.people.map(ref),
            ended: edge.end === undefined ? null : edge.end !== 'none',
          },
    ),
    results: results.map((result) => ({
      routeId: result.routeId,
      principal: ref(result.principalId),
      status: result.status,
      requirements: result.requirements.map(({ id, result: met }) => ({ id, met })),
      assessments: result.assessments.map(({ id }) => id),
      dependents: result.dependents.map(ref),
      possibleDependents: result.possibleDependents.map(ref),
      totals: result.totals,
      durations: result.durations.map(({ id, min, max }) => ({ id, min, max })),
    })),
    questions: decisiveQuestions(results, args.kept, bornOn).map(
      ({ personId, question, decides }) => ({ person: ref(personId), question, decides }),
    ),
    plan: args.plan.map((move) => ({
      stage: move.stage,
      routeId: move.routeId,
      principal: ref(move.principalId),
      dependents: move.dependentIds.map(ref),
    })),
  });
  const masked = maskIntakeText(
    args.brief,
    snapshot.people.map(({ id }) => ({ id, displayName: args.names.get(id) ?? '' })),
    args.writerId,
  ).masked;
  const brief = asDataText(masked);
  return {
    catalogDigest,
    familyDigest,
    brief,
    locale: args.locale,
    bounds: {
      routes: new Map(routes.map((route) => [route.routeId, route])),
      placeholders: new Map([...placeholders].map(([id, placeholder]) => [placeholder, id])),
      members: new Set(snapshot.members.map(ref)),
      numbers: new Set([
        ...numbersIn(catalogDigest),
        ...numbersIn(familyDigest),
        ...numbersIn(brief),
        ...durationNumbers(results),
      ]),
      results,
      today: context.today,
    },
  };
}

/** Whole years of age today: one number, or a range when only the year or month is known. */
function age(person: Person, today: CalendarDate): number | { min: number; max: number } | null {
  if (person.birthDate === undefined) return null;
  const { min, max } = dateRange(person.birthDate);
  if (compareDates(min, today) > 0) return null;
  const oldest = ageYears(min, today, 'feb-28');
  const youngest = compareDates(max, today) > 0 ? 0 : ageYears(max, today, 'feb-28');
  return oldest === youngest ? oldest : { min: youngest, max: oldest };
}

/** The occupations a person's work, offers and registrations name, once each, sorted. */
function occupations(person: Person): string[] {
  return [
    ...new Set(
      [
        ...(person.workPeriods ?? []),
        ...(person.jobOffers ?? []),
        ...(person.registrations ?? []),
      ].flatMap(({ occupation }) => occupation ?? []),
    ),
  ].sort();
}

/**
 * A duration as the reply may restate it: months as years, or years and months as months
 * ("P1Y6M" as 18 months), so a faithful restatement is not taken for an invented number.
 */
function durationNumbers(results: readonly RouteResult[]): string[] {
  return results.flatMap(({ durations }) =>
    durations.flatMap(({ min, max }) =>
      [min, max].flatMap((duration) => {
        const { years, months } = durationParts(parseDuration(duration));
        const total = years * 12 + months;
        return [String(total), ...(total % 12 === 0 ? [String(total / 12)] : [])].map(
          canonicalNumber,
        );
      }),
    ),
  );
}

interface Link {
  readonly to: string;
  readonly step: 'spouse' | 'partner' | 'former_spouse' | 'former_partner' | 'child' | 'parent';
}

function links(snapshot: CaseSnapshot, id: string): Link[] {
  return snapshot.relationships.flatMap((edge): Link[] => {
    if (edge.kind === 'parent') {
      if (edge.parent === id) return [{ to: edge.child, step: 'child' }];
      return edge.child === id ? [{ to: edge.parent, step: 'parent' }] : [];
    }
    const [a, b] = edge.people;
    const other = a === id ? b : b === id ? a : undefined;
    if (other === undefined) return [];
    const ended = edge.end !== undefined && edge.end !== 'none';
    return [{ to: other, step: ended ? `former_${edge.kind}` : edge.kind }];
  });
}

const twoSteps: Readonly<Record<string, ReportRole>> = {
  'child.child': 'grandchild',
  'parent.parent': 'grandparent',
  'parent.child': 'sibling',
  'spouse.parent': 'parent_in_law',
  'partner.parent': 'parent_in_law',
  'child.spouse': 'child_in_law',
  'child.partner': 'child_in_law',
};

/** A person's role relative to the writer, by the shortest link: one step, then two. */
export function roleOf(snapshot: CaseSnapshot, writerId: string, personId: string): ReportRole {
  if (personId === writerId) return 'self';
  const first = links(snapshot, writerId);
  const direct = first.find(({ to }) => to === personId);
  if (direct !== undefined) return direct.step;
  for (const { to, step } of first) {
    const second = links(snapshot, to).find((link) => link.to === personId);
    const role = second === undefined ? undefined : twoSteps[`${step}.${second.step}`];
    if (role !== undefined) return role;
  }
  return 'other';
}
