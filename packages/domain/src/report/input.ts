import { ageYears } from '../calendar/age.js';
import { type CalendarDate, compareDates } from '../calendar/calendar-date.js';
import { durationParts, parseDuration } from '../calendar/duration.js';
import { dateRange } from '../calendar/partial-date.js';
import { type RouteResult, bornOnOf, decisiveQuestions, routeResult } from '../case/results.js';
import type { CaseSnapshot, Person } from '../case/snapshot.js';
import { asDataText } from '../data-text.js';
import { anyPlaceholder, maskIntakeText, personPlaceholders } from '../intake/mask.js';
import type { PlanMove } from '../plan/family-plan.js';
import type { CatalogEntry, RouteCatalog } from '../rules/catalog.js';
import type { EvaluationContext } from '../rules/context.js';
import { activeEntryAt, evaluateRoute } from '../rules/engine.js';
import { readsCase } from '../rules/expression.js';
import { canonicalNumber, numbersIn } from '../quote-check/values.js';
import { scaledReadings, visaCode } from './figures.js';

/**
 * What the report writer reads: the public catalog digest, the minimal family digest and the
 * masked brief, built from what the requesting member sees, so a hidden fact is an unknown one.
 * Nothing here holds a name, a birth date, a document or account number, an income or an asset
 * amount; the model refers to people only by placeholder.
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

/** A route as the catalog digest names it: the items a reply may cite as an argument's basis. */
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

/** Every item of a digest route, whatever its kind. */
export const digestItemList = (route: DigestRoute): DigestItem[] => [
  ...route.requirements,
  ...route.assessments,
  ...route.costs,
  ...route.durations,
  ...route.dependentRules,
];

export interface ReportInputArguments {
  /** The case as the requesting member sees it. */
  readonly snapshot: CaseSnapshot;
  readonly catalog: RouteCatalog;
  /** Every route of the catalog, never a list chosen for the family, so the digest stays public. */
  readonly routeIds: readonly string[];
  /** Today's rules and facts; its `today` is the report's date. */
  readonly context: EvaluationContext;
  /** The writer's person in the snapshot, when the account has one. */
  readonly writerId?: string;
  /** Each person's display name by snapshot ID, used only to mask the brief. */
  readonly names: ReadonlyMap<string, string>;
  /** People the requester keeps, as the decisive questions read them. */
  readonly keptPeople: ReadonlySet<string>;
  /** The family plan with snapshot IDs; a move naming someone not in the snapshot is left out. */
  readonly plan: readonly PlanMove[];
  /** An occupation code's English label, from the classification the case uses. */
  readonly occupationLabel: (code: string) => string | undefined;
  /** The member's own text, unmasked; it is masked here before anything else reads it. */
  readonly brief: string;
  /** The screen's locale, the language the report is written in. */
  readonly locale: string;
}

/** What the report writer is sent, and nothing else. */
export interface ReportRequest {
  /** The same bytes for every family until a rule changes, so the prompt cache can hold it. */
  readonly catalogDigest: string;
  readonly familyDigest: string;
  /** The brief masked and framed as data. */
  readonly brief: string;
  readonly locale: string;
}

/**
 * The request, and apart from it what the reply check and the document need to read the reply
 * back: the case itself, which never leaves the server, so a port typed on the request alone
 * cannot send it.
 */
export interface ReportInput {
  readonly request: ReportRequest;
  readonly bounds: ReportBounds;
}

export interface ReportBounds {
  readonly routes: ReadonlyMap<string, DigestRoute>;
  /** Each placeholder sent, to its snapshot ID. */
  readonly placeholders: ReadonlyMap<string, string>;
  /** Every number the input states as a value, never the digits of a placeholder or a code. */
  readonly numbers: ReadonlySet<string>;
  /** The visa codes the catalog's titles and the brief write, whose digits a text may repeat. */
  readonly visaCodes: ReadonlySet<string>;
  readonly locale: string;
  /** The requester's view the input was built from, which the document is built from too. */
  readonly snapshot: CaseSnapshot;
  readonly catalog: RouteCatalog;
  readonly context: EvaluationContext;
  readonly keptPeople: ReadonlySet<string>;
  /** Every route for every member as principal, evaluated today. */
  readonly results: readonly RouteResult[];
}

/**
 * The catalog digest's routes: each route with an active version in effect today, by route ID,
 * with its country, title, tags and the IDs and titles of its items. No expressions, source
 * addresses or dates, so it changes only when a rule does.
 */
function catalogRoutes(
  catalog: RouteCatalog,
  routeIds: readonly string[],
  context: EvaluationContext,
): DigestRoute[] {
  return [...new Set(routeIds)].sort().flatMap((routeId) => {
    const entry = activeEntryAt(catalog, routeId, context);
    return entry === undefined ? [] : [digestRoute(entry)];
  });
}

const digestItems = (list: readonly DigestItem[]): DigestItem[] =>
  list.map(({ id, title }) => ({ id, title }));

function digestRoute({ version }: CatalogEntry): DigestRoute {
  return {
    routeId: version.routeId,
    country: version.country,
    title: version.title,
    tags: [...version.tags],
    open: version.status === 'open',
    requirements: digestItems(version.requirements),
    assessments: digestItems(version.assessments),
    costs: digestItems(version.costs),
    durations: digestItems(version.durations),
    dependentRules: digestItems(version.dependents),
  };
}

/** Builds the report writer's input from what the requesting member sees. */
export function reportInput(args: ReportInputArguments): ReportInput {
  const { snapshot, catalog, context } = args;
  const routes = catalogRoutes(catalog, args.routeIds, context);
  const catalogDigest = JSON.stringify(routes);
  const totalsShown = new Set(
    routes
      .filter(({ routeId }) =>
        activeEntryAt(catalog, routeId, context)?.version.costs.every(
          ({ amount }) => !readsCase(amount),
        ),
      )
      .map(({ routeId }) => routeId),
  );
  const placeholders = personPlaceholders(snapshot.people.map(({ id }) => id));
  const placeholderOf = (id: string) => {
    const placeholder = placeholders.get(id);
    if (placeholder === undefined) throw new RangeError('A person not in the snapshot');
    return placeholder;
  };
  const results = routes.flatMap(({ routeId }) =>
    snapshot.members.map((principal) =>
      routeResult(evaluateRoute(snapshot, catalog, routeId, principal, context), principal),
    ),
  );
  // A total summed from a cost that reads the case could restate an income or an asset.
  const sentTotals = (result: RouteResult) =>
    totalsShown.has(result.routeId) ? result.totals : null;
  const plan = args.plan.filter((move) =>
    [move.principalId, ...move.dependentIds].every((id) => placeholders.has(id)),
  );
  const people = snapshot.people.map((person) => ({
    ref: placeholderOf(person.id),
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
  }));
  const familyDigest = JSON.stringify({
    people,
    relationships: snapshot.relationships.map((edge) =>
      edge.kind === 'parent'
        ? { kind: 'parent', parent: placeholderOf(edge.parent), child: placeholderOf(edge.child) }
        : {
            kind: edge.kind,
            people: edge.people.map(placeholderOf),
            ended: edge.end === undefined ? null : edge.end !== 'none',
          },
    ),
    results: results.map((result) => ({
      routeId: result.routeId,
      principal: placeholderOf(result.principalId),
      status: result.status,
      requirements: result.requirements.map(({ id, result: met }) => ({ id, met })),
      assessments: result.assessments.map(({ id }) => id),
      dependents: result.dependents.map(placeholderOf),
      possibleDependents: result.possibleDependents.map(placeholderOf),
      totals: sentTotals(result),
      durations: result.durations.map(({ id, min, max }) => ({ id, min, max })),
    })),
    questions: decisiveQuestions(results, args.keptPeople, bornOnOf(snapshot)).map(
      ({ personId, question, decides }) => ({ person: placeholderOf(personId), question, decides }),
    ),
    plan: plan.map((move) => ({
      stage: move.stage,
      routeId: move.routeId,
      principal: placeholderOf(move.principalId),
      dependents: move.dependentIds.map(placeholderOf),
    })),
  });
  const masked = maskIntakeText(
    args.brief,
    snapshot.people.map(({ id }) => ({ id, displayName: args.names.get(id) ?? '' })),
    args.writerId,
  ).masked;
  return {
    request: { catalogDigest, familyDigest, brief: asDataText(masked), locale: args.locale },
    bounds: {
      routes: new Map(routes.map((route) => [route.routeId, route])),
      placeholders: new Map([...placeholders].map(([id, placeholder]) => [placeholder, id])),
      numbers: statedNumbers({
        routes,
        people,
        totals: results.flatMap((result) => sentTotals(result) ?? []),
        results,
        stages: plan.map(({ stage }) => stage),
        maskedBrief: masked,
      }),
      visaCodes: new Set(
        [
          ...routes.flatMap((route) => [
            route.title,
            ...digestItemList(route).map(({ title }) => title),
          ]),
          masked,
        ].flatMap((text) => [...text.matchAll(visaCode)].map(([code]) => code)),
      ),
      locale: args.locale,
      snapshot,
      catalog,
      context,
      keptPeople: args.keptPeople,
      results,
    },
  };
}

type Age = number | { readonly min: number; readonly max: number } | null;

/**
 * The numbers the input states as values: the catalog's titles, the ages, the cost totals sent,
 * the durations (also as months or years, so "P1Y6M" may be restated as 18 months), the plan's
 * stages and the brief, with "30 mil" also read as 30000. Placeholders, levels, codes and counts
 * state no number.
 */
function statedNumbers({
  routes,
  people,
  totals,
  results,
  stages,
  maskedBrief,
}: {
  readonly routes: readonly DigestRoute[];
  readonly people: readonly { readonly age: Age }[];
  readonly totals: RouteResult['totals'];
  readonly results: readonly RouteResult[];
  readonly stages: readonly number[];
  readonly maskedBrief: string;
}): ReadonlySet<string> {
  const titles = routes.flatMap((route) => [
    route.title,
    ...digestItemList(route).map(({ title }) => title),
  ]);
  const ages = people.flatMap(({ age: years }) =>
    years === null ? [] : typeof years === 'number' ? [years] : [years.min, years.max],
  );
  const amounts = totals.flatMap(({ certain, possibleExtra }) =>
    [certain.min, certain.max, possibleExtra.min, possibleExtra.max].flatMap(
      (money) => money?.amount ?? [],
    ),
  );
  const brief = maskedBrief.replace(anyPlaceholder, ' ').replace(visaCode, ' ');
  return new Set([
    ...titles.flatMap((title) => [...numbersIn(title.replace(visaCode, ' '))]),
    ...ages.map(String),
    ...amounts.map(canonicalNumber),
    ...durationNumbers(results),
    ...stages.map(String),
    ...numbersIn(brief),
    ...scaledReadings(brief),
  ]);
}

/** Whole years of age today: one number, or a range when only the year or month is known. */
function age(person: Person, today: CalendarDate): Age {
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

/** Each duration's parts, its total in months, and in years when the months make whole years. */
function durationNumbers(results: readonly RouteResult[]): string[] {
  return results.flatMap(({ durations }) =>
    durations.flatMap(({ min, max }) =>
      [min, max].flatMap((duration) => {
        const { years, months, days } = durationParts(parseDuration(duration));
        const total = years * 12 + months;
        return [years, months, days, total, ...(total % 12 === 0 ? [total / 12] : [])]
          .filter((value) => value > 0)
          .map(String);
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
