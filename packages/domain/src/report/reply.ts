import { z } from 'zod';
import { countryCodeSchema } from '../case/snapshot.js';
import { maxPlanMoves, maxPlanStages, sameApplication } from '../plan/family-plan.js';
import { canonicalNumber, numbersIn } from '../quote-check/values.js';
import { routeIdSchema } from '../rules/route-version.js';
import { slugSchema } from '../rules/expression.js';
import { type ReportBounds, digestItemIds } from './input.js';

/**
 * What the report writer answers (spec #560): a closed schema of plain texts, references to what
 * it was sent and nothing else. It never states a status, an amount or a rule: code joins those
 * from the engine. Every text is untrusted and checked by {@link checkReply}.
 */

export const maxStrategies = 3;
export const maxAspirations = 12;
export const maxOpenPoints = 5;
export const maxLeads = 5;
export const maxArguments = 8;
export const maxSetAside = 20;

const placeholderSchema = z.string().regex(/^\[P[0-9]{1,3}\]$/);
const text = (max: number) => z.string().min(1).max(max);

/** An argument: a pro, a con, a point of attention or a reason, with the rule items it rests on. */
const argumentSchema = z.strictObject({
  text: text(400),
  basis: z
    .array(z.strictObject({ routeId: routeIdSchema, itemId: slugSchema }))
    .max(5)
    .optional(),
});

export const aspirationKinds = ['goal', 'preference', 'constraint', 'deal_breaker'] as const;

export const reportReplySchema = z.strictObject({
  understood: z.strictObject({
    aspirations: z
      .array(
        z.strictObject({
          text: text(300),
          kind: z.enum(aspirationKinds),
          people: z.array(placeholderSchema).max(20),
        }),
      )
      .max(maxAspirations),
    openPoints: z.array(text(300)).max(maxOpenPoints),
  }),
  strategies: z
    .array(
      z.strictObject({
        title: text(120),
        summary: text(800),
        moves: z
          .array(
            z.strictObject({
              principal: placeholderSchema,
              routeId: routeIdSchema,
              dependents: z.array(placeholderSchema).max(20),
              stage: z.number().int(),
            }),
          )
          .min(1)
          .max(maxPlanMoves),
        pros: z.array(argumentSchema).max(maxArguments),
        cons: z.array(argumentSchema).max(maxArguments),
        attention: z.array(argumentSchema).max(maxArguments),
        /** Indexes into `understood.aspirations`. */
        serves: z.array(z.number().int().min(0)).max(maxAspirations),
      }),
    )
    .min(1)
    .max(maxStrategies),
  /** The index of the recommended strategy. */
  recommended: z.number().int().min(0),
  setAside: z
    .array(z.strictObject({ routeId: routeIdSchema, reason: argumentSchema }))
    .max(maxSetAside),
  leads: z
    .array(
      z.strictObject({
        country: countryCodeSchema,
        /** The visa's common name, such as "Visto D2". */
        name: text(80),
        reason: text(300),
      }),
    )
    .max(maxLeads),
});

export type ReportReply = z.infer<typeof reportReplySchema>;
export type ReplyArgument = z.infer<typeof argumentSchema>;

/** A move of a checked strategy, with snapshot IDs. */
export interface CheckedMove {
  readonly stage: number;
  readonly routeId: string;
  readonly principalId: string;
  readonly dependentIds: readonly string[];
}

export interface CheckedStrategy {
  readonly title: string;
  readonly summary: string;
  readonly moves: readonly CheckedMove[];
  readonly pros: readonly ReplyArgument[];
  readonly cons: readonly ReplyArgument[];
  readonly attention: readonly ReplyArgument[];
  readonly serves: readonly number[];
}

/**
 * A reply that survived the checks. Texts still hold placeholders, which only the document turns
 * into names; `recommended` indexes the strategies kept.
 */
export interface CheckedReply {
  readonly understood: {
    readonly aspirations: readonly {
      readonly text: string;
      readonly kind: (typeof aspirationKinds)[number];
      readonly personIds: readonly string[];
    }[];
    readonly openPoints: readonly string[];
  };
  readonly strategies: readonly CheckedStrategy[];
  readonly recommended: number;
  readonly setAside: readonly { readonly routeId: string; readonly reason: ReplyArgument }[];
  readonly leads: readonly {
    readonly country: string;
    readonly name: string;
    readonly reason: string;
  }[];
}

export const replyFailures = [
  'unparsable',
  'emptied_strategy',
  'recommended_dropped',
  'no_strategy',
] as const;
export type ReplyFailure = (typeof replyFailures)[number];

export type ReplyCheck =
  | { readonly ok: true; readonly reply: CheckedReply; readonly dropped: number }
  | { readonly ok: false; readonly failure: ReplyFailure; readonly dropped: number };

const anyBracket = /\[[^\]]*\]/gu;
const urlPatterns = [
  /[a-z][a-z0-9+.-]*:\/\//iu,
  /\bwww\./iu,
  /\b(?:javascript|data|vbscript|mailto|tel|file):/iu,
  /\]\(/u,
  /!\[/u,
  /<\s*\/?\s*[a-z]/iu,
  // A bare host such as `gov.example.pt`: lowercase labels ending in a letters-only label.
  /(?:^|[^\p{L}\p{N}@.-])(?:[a-z0-9-]{2,}\.)+[a-z]{2,24}(?![\p{L}\p{N}])/u,
];

const scaleWords: readonly [RegExp, number][] = [
  [/^\s*(?:mil|thousand|k)\b/iu, 3],
  [/^\s*(?:milh(?:ão|ões|ao|oes)|million(?:s)?|mi)\b/iu, 6],
  [/^\s*(?:bilh(?:ão|ões|ao|oes)|billion(?:s)?|bi)\b/iu, 9],
];

/** A canonical decimal times ten to the `zeros`, moved as text so nothing rounds it. */
function scaled(decimal: string, zeros: number): string {
  const [whole = '', fraction = ''] = decimal.split('.');
  const padded = fraction.padEnd(zeros, '0');
  return canonicalNumber(`${whole}${padded.slice(0, zeros)}.${padded.slice(zeros)}`);
}

const figure = /\d+(?:[.,]\d+)*/gu;

/**
 * Whether every figure a text writes is one the input states, read with a dot, a comma or no
 * decimal mark, and scaled by a word after it ("1,5 milhão"), so a restated amount passes and an
 * invented threshold does not (spec #560; CLAUDE.md rule 3).
 */
export function figuresStated(text: string, numbers: ReadonlySet<string>): boolean {
  for (const match of text.matchAll(figure)) {
    const readings = [...numbersIn(match[0])];
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 12);
    const zeros = scaleWords.find(([word]) => word.test(after))?.[1];
    const candidates =
      zeros === undefined
        ? readings
        : [...readings, ...readings.map((read) => scaled(read, zeros))];
    if (!candidates.some((read) => numbers.has(read))) return false;
  }
  return true;
}

/** Whether a text is safe to show: no link of any kind and only the placeholders that were sent. */
function plainText(text: string, bounds: ReportBounds): boolean {
  if (urlPatterns.some((pattern) => pattern.test(text))) return false;
  return [...text.matchAll(anyBracket)].every(([token]) => bounds.placeholders.has(token));
}

/** A text the report may show: plain, and with only figures the input states. */
function shownText(text: string, bounds: ReportBounds): boolean {
  return plainText(text, bounds) && figuresStated(text.replace(anyBracket, ''), bounds.numbers);
}

/**
 * Checks a reply against what its call sent (spec #560). A text with a link, an unknown
 * placeholder or a figure the input does not state, a reference to a route, item, person or
 * aspiration the call did not send, and a move the family plan's rules refuse are each dropped as
 * an item and counted. A strategy left with no move, a recommended strategy dropped, or a reply
 * left with no strategy fails it.
 */
export function checkReply(reply: unknown, bounds: ReportBounds): ReplyCheck {
  const parsed = reportReplySchema.safeParse(reply);
  if (!parsed.success) return { ok: false, failure: 'unparsable', dropped: 0 };
  const { understood, strategies, recommended, setAside, leads } = parsed.data;
  let dropped = 0;
  const keep = <Item>(list: readonly Item[], valid: (item: Item) => boolean): Item[] =>
    list.filter((item) => {
      const kept = valid(item);
      if (!kept) dropped += 1;
      return kept;
    });
  const person = (placeholder: string) => bounds.placeholders.get(placeholder);
  const knownBasis = ({ basis }: ReplyArgument) =>
    (basis ?? []).every(({ routeId, itemId }) => {
      const route = bounds.routes.get(routeId);
      return route !== undefined && digestItemIds(route).has(itemId);
    });
  const argumentShown = (item: ReplyArgument) => shownText(item.text, bounds) && knownBasis(item);

  // Aspirations keep their positions in a map, since strategies name them by index.
  const aspirationIndex = new Map<number, number>();
  const aspirations = understood.aspirations.flatMap((aspiration, index) => {
    const valid =
      shownText(aspiration.text, bounds) &&
      aspiration.people.every((placeholder) => person(placeholder) !== undefined);
    if (!valid) {
      dropped += 1;
      return [];
    }
    aspirationIndex.set(index, aspirationIndex.size);
    return [
      {
        text: aspiration.text,
        kind: aspiration.kind,
        personIds: [...new Set(aspiration.people)].flatMap(
          (placeholder) => person(placeholder) ?? [],
        ),
      },
    ];
  });

  const strategyIndex = new Map<number, number>();
  const outcomes = strategies.map((strategy, index): CheckedStrategy | 'emptied' | 'dropped' => {
    if (!shownText(strategy.title, bounds) || !shownText(strategy.summary, bounds)) {
      dropped += 1;
      return 'dropped';
    }
    const moves: CheckedMove[] = [];
    for (const move of strategy.moves) {
      const checked = checkedMove(move, bounds);
      if (checked === undefined || moves.some((other) => sameApplication(other, checked))) {
        dropped += 1;
        continue;
      }
      moves.push(checked);
    }
    if (moves.length === 0) return 'emptied';
    const serves = keep(strategy.serves, (index) => aspirationIndex.has(index)).flatMap(
      (index) => aspirationIndex.get(index) ?? [],
    );
    strategyIndex.set(index, strategyIndex.size);
    return {
      title: strategy.title,
      summary: strategy.summary,
      moves,
      pros: keep(strategy.pros, argumentShown),
      cons: keep(strategy.cons, argumentShown),
      attention: keep(strategy.attention, argumentShown),
      serves: [...new Set(serves)],
    };
  });
  const kept = outcomes.filter((outcome) => typeof outcome !== 'string');
  if (outcomes.includes('emptied')) return { ok: false, failure: 'emptied_strategy', dropped };
  if (kept.length === 0) return { ok: false, failure: 'no_strategy', dropped };
  const recommendedKept = strategyIndex.get(recommended);
  if (recommendedKept === undefined) {
    return {
      ok: false,
      failure: recommended < strategies.length ? 'recommended_dropped' : 'unparsable',
      dropped,
    };
  }

  const inStrategies = new Set(kept.flatMap(({ moves }) => moves.map(({ routeId }) => routeId)));
  const asideRoutes = new Set<string>();
  const asides = keep(setAside, ({ routeId, reason }) => {
    const valid =
      bounds.routes.has(routeId) &&
      !inStrategies.has(routeId) &&
      !asideRoutes.has(routeId) &&
      argumentShown(reason);
    if (valid) asideRoutes.add(routeId);
    return valid;
  });

  const openPoints = keep(understood.openPoints, (point) => shownText(point, bounds));
  const shownLeads = keep(leads, (lead) => leadShown(lead, bounds));
  return {
    ok: true,
    dropped,
    reply: {
      understood: { aspirations, openPoints },
      strategies: kept,
      recommended: recommendedKept,
      setAside: asides,
      leads: shownLeads,
    },
  };
}

/** A visa code such as `D2`, `EB-5` or `H-1B`: letters, then digits, glued or by one hyphen. */
const visaCode = /\p{L}+-?\p{N}+\p{L}*/gu;

/**
 * A lead names a visa to research and why, with no requirement, amount or deadline: its name holds
 * figures only inside a visa code, and its reason holds none.
 */
function leadShown(
  { name, reason }: { readonly name: string; readonly reason: string },
  bounds: ReportBounds,
): boolean {
  const bare = (text: string) => text.replace(anyBracket, '');
  return (
    plainText(name, bounds) &&
    plainText(reason, bounds) &&
    !/\p{N}/u.test(bare(name).replace(visaCode, '')) &&
    !/\p{N}/u.test(bare(reason))
  );
}

/**
 * A move as the family plan's rules allow it: a known route, a member in the planning as
 * principal, other known people taken along once each, and a stage in range.
 */
function checkedMove(
  move: ReportReply['strategies'][number]['moves'][number],
  bounds: ReportBounds,
): CheckedMove | undefined {
  const principalId = bounds.placeholders.get(move.principal);
  if (
    principalId === undefined ||
    !bounds.members.has(move.principal) ||
    !bounds.routes.has(move.routeId) ||
    move.stage < 1 ||
    move.stage > maxPlanStages ||
    new Set(move.dependents).size !== move.dependents.length ||
    move.dependents.includes(move.principal)
  ) {
    return undefined;
  }
  const dependentIds = move.dependents.map((placeholder) => bounds.placeholders.get(placeholder));
  if (dependentIds.some((id) => id === undefined)) return undefined;
  return {
    stage: move.stage,
    routeId: move.routeId,
    principalId,
    dependentIds: dependentIds.filter((id) => id !== undefined),
  };
}
