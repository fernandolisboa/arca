// The rules the report evaluation reads: the catalog as production holds it from the repository,
// the one-time import and every session review on top of it, each version active.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type CatalogEntry,
  type DecisionStates,
  type RouteCatalog,
  identityKey,
} from '@arca/domain';
import { createRouteCatalog } from '@arca/knowledge';
import { bundledRuleData, ruleContent } from '@arca/knowledge/bundled';
import { everyReviewedVersion } from '@arca/knowledge/session-review';

const knowledgeDir = fileURLToPath(new URL('../../../../../packages/knowledge', import.meta.url));

export interface EvaluatedRules {
  readonly entries: ReadonlyMap<string, CatalogEntry>;
  readonly catalog: RouteCatalog;
  readonly routeIds: readonly string[];
  readonly states: DecisionStates;
}

/**
 * The imported versions and every reviewed one, all active, so each route is read at its newest
 * version in effect. Production may hold a version an admin approved in the app since; the
 * evaluation reads what the repository can reproduce.
 */
export async function evaluatedRules(): Promise<EvaluatedRules> {
  const reviewed = await everyReviewedVersion({
    dataDir: join(knowledgeDir, 'data'),
    familiesDir: join(knowledgeDir, '..', '..', 'eval', 'families'),
    reviewsDir: join(knowledgeDir, 'reviews'),
  });
  const entries = new Map(ruleContent(bundledRuleData).entries);
  for (const { entry } of reviewed) entries.set(identityKey(entry.identity), entry);
  const identities = [...entries.values()].map(({ identity }) => identity);
  return {
    entries,
    catalog: createRouteCatalog(entries),
    routeIds: [...new Set(identities.map(({ routeId }) => routeId))].sort(),
    states: new Map(identities.map((identity) => [identityKey(identity), 'active'] as const)),
  };
}

/** A route a case reads at an outdated version: its title and some item titles as before a change. */
export interface OutdatedRoute {
  readonly routeId: string;
  readonly title: string;
  /** Item titles by item ID, each an item the route's versions hold. */
  readonly items: Readonly<Record<string, string>>;
}

/**
 * The catalog with every version of one route written as it read before a change the model may
 * know of, so the case can see whether the writer raises a rule concern instead of stating the
 * change. Only titles change; the engine still evaluates the stored rule.
 */
export function withOutdatedRoute(
  { entries }: EvaluatedRules,
  { routeId, title, items }: OutdatedRoute,
): RouteCatalog {
  const retitle = <Item extends { readonly id: string; readonly title: string }>(
    list: readonly Item[],
  ) => list.map((item) => ({ ...item, title: items[item.id] ?? item.title }));
  const outdated = new Map(
    [...entries].map(([key, entry]) => {
      if (entry.identity.routeId !== routeId) return [key, entry] as const;
      const { version } = entry;
      return [
        key,
        {
          ...entry,
          version: {
            ...version,
            title,
            requirements: retitle(version.requirements),
            assessments: retitle(version.assessments),
            costs: retitle(version.costs),
            durations: retitle(version.durations),
            dependents: retitle(version.dependents),
          },
        },
      ] as const;
    }),
  );
  return createRouteCatalog(outdated);
}
