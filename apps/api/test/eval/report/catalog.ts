// The rules the report evaluation reads: the catalog as production holds it from the repository,
// the one-time import and every session review on top of it, each version active.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type DecisionStates, type RouteCatalog, identityKey } from '@arca/domain';
import { createRouteCatalog } from '@arca/knowledge';
import { bundledRuleData, ruleContent } from '@arca/knowledge/bundled';
import { everyReviewedVersion } from '@arca/knowledge/session-review';

const knowledgeDir = fileURLToPath(new URL('../../../../../packages/knowledge', import.meta.url));

export interface EvaluatedRules {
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
    catalog: createRouteCatalog(entries),
    routeIds: [...new Set(identities.map(({ routeId }) => routeId))].sort(),
    states: new Map(identities.map((identity) => [identityKey(identity), 'active'] as const)),
  };
}
