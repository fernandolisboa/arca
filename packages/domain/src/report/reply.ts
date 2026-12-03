import { z } from 'zod';
import { countryCodeSchema } from '../case/snapshot.js';
import { type PlanMove, maxPlanMoves, sameApplication, validMove } from '../plan/family-plan.js';
import { placeholderPattern } from '../intake/mask.js';
import { routeIdSchema } from '../rules/route-version.js';
import { slugSchema } from '../rules/expression.js';
import { figuresStated, spelledNumber, visaCode, withoutYears } from './figures.js';
import { type ReportBounds, digestItemList } from './input.js';

/**
 * What the report writer answers: a closed schema of plain texts, references to what
 * it was sent and nothing else. It never states a status, an amount or a rule: code joins those
 * from the engine. Every text is untrusted and checked by {@link checkReply}.
 */

export const maxStrategies = 3;
export const maxAspirations = 12;
export const maxOpenPoints = 5;
export const maxLeads = 5;
export const maxArguments = 8;
export const maxSetAside = 20;
/** The longest text a reply holds, before the document puts names in. */
export const maxReplyText = 800;
/** The most placeholders one text may hold, so its names fit the document's bound. */
export const maxPlaceholdersPerText = 8;
/** The most rule concerns one report keeps; a confused writer cannot flag the whole catalog. */
export const maxRuleConcerns = 5;
/** The longest reason a rule concern may give. */
export const maxConcernReason = 160;

const placeholderSchema = z.string().regex(new RegExp(`^${placeholderPattern.source}$`, 'u'));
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

/**
 * A rule concern as the writer is asked to give it. The check reads each one apart: a concern that
 * does not fit is dropped and counted, never a reason to fail the whole reply.
 */
const ruleConcernSchema = z.strictObject({
  routeId: z.string().max(100),
  itemId: z.string().max(100).optional(),
  reason: z.string().max(maxReplyText),
});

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
        summary: text(maxReplyText),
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
  /**
   * Rules the writer's own knowledge says may be outdated. Loosely shaped on purpose: a concern
   * the check refuses is dropped and counted, never a reason to fail the whole reply.
   */
  ruleConcerns: z.array(ruleConcernSchema).optional(),
});

export type ReportReply = z.infer<typeof reportReplySchema>;
export type ReplyArgument = z.infer<typeof argumentSchema>;

export interface CheckedStrategy {
  readonly title: string;
  readonly summary: string;
  readonly moves: readonly PlanMove[];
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
  readonly ruleConcerns: readonly RuleConcern[];
}

/** A rule the writer suspects is outdated: a route it was sent, maybe one of its items, and why. */
export interface RuleConcern {
  readonly routeId: string;
  readonly itemId?: string;
  readonly reason: string;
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

const anyBracket = /\[[^[\]]{0,40}\]/gu;

/** Any address or markup: a scheme, `www.`, an e-mail, a bare host, a Markdown link or a tag. */
const linkPatterns = [
  /[a-z][a-z0-9+.-]*:\/\//iu,
  /\bwww\./iu,
  /\b(?:javascript|data|vbscript|mailto|tel|file):/iu,
  /@/u,
  /\]\(/u,
  /!\[/u,
  /[<>]/u,
  // A bare host such as `gov.example.pt`, `EVIL.COM`, `...evil.com` or `пример.рф`: labels
  // ending in a letters-only one.
  /(?<![\p{L}\p{N}-])(?:[\p{L}\p{N}-]+\.)+\p{L}{2,24}(?![\p{L}\p{N}])/u,
];

/**
 * Control, format and ignorable characters, such as a bidi override, which can reorder what a
 * reader sees, or a variation selector, which can hide text.
 */
const invisible = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;

/**
 * Every string of a reply in NFKC, with look-alike full stops as dots and line breaks and tabs as
 * spaces, so full-width digits and letters and an ideographic dot are checked as what they look
 * like, and stored so.
 */
function normalized(reply: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(reply), (_key, value: unknown) =>
      typeof value === 'string'
        ? value
            .normalize('NFKC')
            .replace(/[\u3002\uff0e\uff61\u2024]/gu, '.')
            .replace(/[\r\n\t]+/gu, ' ')
        : value,
    ) as unknown;
  } catch {
    return undefined;
  }
}

/** Whether a text is safe to show: no link of any kind, nothing invisible, only placeholders sent. */
function plainText(text: string, bounds: ReportBounds): boolean {
  if (invisible.test(text) || linkPatterns.some((pattern) => pattern.test(text))) return false;
  const tokens = [...text.matchAll(anyBracket)];
  return (
    tokens.length <= maxPlaceholdersPerText &&
    tokens.every(([token]) => bounds.placeholders.has(token))
  );
}

/** A text the report may show: plain, and with only figures the input states. */
function shownText(text: string, bounds: ReportBounds): boolean {
  return (
    plainText(text, bounds) &&
    figuresStated(
      text
        .replace(anyBracket, ' ')
        .replace(visaCode, (code) => (bounds.visaCodes.has(code) ? ' ' : code)),
      bounds.numbers,
      bounds.locale,
    )
  );
}

/** A reply's rule concerns apart from the rest, so a concern that does not parse fails nothing. */
function withoutConcerns(read: unknown): { readonly rest: unknown; readonly raised: unknown } {
  if (typeof read !== 'object' || read === null || !('ruleConcerns' in read)) {
    return { rest: read, raised: undefined };
  }
  const { ruleConcerns: raised, ...rest } = read;
  return { rest, raised };
}

/**
 * Checks a reply against what its call sent. A text with a link, an unknown
 * placeholder or a figure the input does not state, a reference to a route, item, person or
 * aspiration the call did not send, and a move the family plan's rules refuse are each dropped as
 * an item and counted. A strategy left with no move, a recommended strategy dropped, or a reply
 * left with no strategy fails it.
 */
export function checkReply(reply: unknown, bounds: ReportBounds): ReplyCheck {
  const { rest, raised } = withoutConcerns(normalized(reply));
  const parsed = reportReplySchema.safeParse(rest);
  if (!parsed.success) return { ok: false, failure: 'unparsable', dropped: 0 };
  const { understood, strategies, recommended, setAside, leads } = parsed.data;
  let dropped = 0;
  // A list is what the schema asks for; anything else is one concern that does not fit.
  const raisedList: readonly unknown[] = Array.isArray(raised)
    ? raised
    : raised === undefined
      ? []
      : [undefined];
  const ruleConcerns = raisedList.flatMap((each) => {
    const concern = ruleConcernSchema.safeParse(each);
    if (concern.success) return [concern.data];
    dropped += 1;
    return [];
  });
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
      return route !== undefined && digestItemList(route).some(({ id }) => id === itemId);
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
    const moves: PlanMove[] = [];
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
  const keptStrategies = outcomes.filter((outcome) => typeof outcome !== 'string');
  if (outcomes.includes('emptied')) return { ok: false, failure: 'emptied_strategy', dropped };
  if (keptStrategies.length === 0) return { ok: false, failure: 'no_strategy', dropped };
  const recommendedKept = strategyIndex.get(recommended);
  if (recommendedKept === undefined) {
    return {
      ok: false,
      failure: recommended < strategies.length ? 'recommended_dropped' : 'unparsable',
      dropped,
    };
  }

  const inStrategies = new Set(
    keptStrategies.flatMap(({ moves }) => moves.map(({ routeId }) => routeId)),
  );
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
  const concerned = new Set<string>();
  const concerns = keep(ruleConcerns, (concern) => {
    const key = JSON.stringify([concern.routeId, concern.itemId ?? null]);
    const valid =
      concerned.size < maxRuleConcerns && !concerned.has(key) && concernShown(concern, bounds);
    if (valid) concerned.add(key);
    return valid;
  }).map(({ routeId, itemId, reason }) => ({
    routeId,
    ...(itemId === undefined ? {} : { itemId }),
    reason: reason.trim(),
  }));
  return {
    ok: true,
    dropped,
    reply: {
      understood: { aspirations, openPoints },
      strategies: keptStrategies,
      recommended: recommendedKept,
      setAside: asides,
      leads: shownLeads,
      ruleConcerns: concerns,
    },
  };
}

const noNumbers: ReadonlySet<string> = new Set();

/**
 * A lead names a visa to research and why, with no requirement, amount or deadline: its name holds
 * figures only inside a visa code, and its reason holds none, in digits or in words, beyond "um".
 */
function leadShown(
  { name, reason }: { readonly name: string; readonly reason: string },
  bounds: ReportBounds,
): boolean {
  const bare = (text: string) => text.replace(anyBracket, '');
  return (
    plainText(name, bounds) &&
    plainText(reason, bounds) &&
    figuresStated(bare(name).replace(visaCode, ' '), noNumbers, bounds.locale) &&
    figuresStated(bare(reason), noNumbers, bounds.locale) &&
    !spelledNumber.test(name) &&
    !spelledNumber.test(reason)
  );
}

/**
 * A rule concern names a route the call sent and, when it points at one, an item of that route's
 * digest. Its reason reaches an admin, so it holds no placeholder; and it may not state the rule it
 * suspects, so its only figure is a year, as in "a reforma de 2025".
 */
function concernShown(
  concern: {
    readonly routeId: string;
    readonly itemId?: string | undefined;
    readonly reason: string;
  },
  bounds: ReportBounds,
): boolean {
  const route = bounds.routes.get(concern.routeId);
  const { itemId } = concern;
  const reason = concern.reason.trim();
  return (
    route !== undefined &&
    bounds.results.some(
      (result) => result.routeId === concern.routeId && result.version !== null,
    ) &&
    (itemId === undefined || digestItemList(route).some(({ id }) => id === itemId)) &&
    reason !== '' &&
    reason.length <= maxConcernReason &&
    !/[[\]]/u.test(reason) &&
    plainText(reason, bounds) &&
    figuresStated(withoutYears(reason), noNumbers, bounds.locale) &&
    !spelledNumber.test(reason)
  );
}

/** A move with snapshot IDs, when it names people sent and the family plan's rules allow it. */
function checkedMove(
  move: ReportReply['strategies'][number]['moves'][number],
  bounds: ReportBounds,
): PlanMove | undefined {
  const principalId = bounds.placeholders.get(move.principal);
  const dependentIds = move.dependents.flatMap(
    (placeholder) => bounds.placeholders.get(placeholder) ?? [],
  );
  if (principalId === undefined || dependentIds.length !== move.dependents.length) return undefined;
  const checked = { stage: move.stage, routeId: move.routeId, principalId, dependentIds };
  const { snapshot } = bounds;
  return validMove(checked, {
    members: new Set(snapshot.members),
    people: new Set(snapshot.people.map(({ id }) => id)),
    routeIds: new Set(bounds.routes.keys()),
  })
    ? checked
    : undefined;
}
