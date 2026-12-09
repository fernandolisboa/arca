import { type Database, withIdentity } from '@arca/db';
import {
  type DecisionStates,
  type RouteCatalog,
  type RouteTexts,
  type VersionIdentity,
  translatedTitle,
} from '@arca/domain';
import type { Logger } from '@arca/telemetry';
import { sql } from 'drizzle-orm';
import type { Notifier } from '../notification/notifier.js';

export interface RuleUpdatedNoticeDependencies {
  /** The app_api pool, under the deciding admin's identity. */
  readonly db: () => Database;
  readonly catalog: () => Promise<Pick<RouteCatalog, 'activeEntry'>>;
  readonly states: () => Promise<DecisionStates>;
  readonly texts?: RouteTexts;
  readonly notifier: Notifier;
  readonly logger: Logger;
}

/**
 * Tells every author of a report that flagged the route, once each, that an admin's activation
 * updated it (#585, ADR-0044). The email names only the route's country and visa title from the
 * public catalog. A failure never undoes the activation; it is logged with no personal data.
 */
export function ruleUpdatedNotices({
  db,
  catalog,
  states,
  texts,
  notifier,
  logger,
}: RuleUpdatedNoticeDependencies) {
  const failed = (error: unknown) => {
    logger.error({
      errorName: `RuleUpdatedNotice:${error instanceof Error ? error.name : 'NonErrorThrown'}`,
    });
  };

  return async (adminId: string, identity: VersionIdentity): Promise<void> => {
    try {
      const entry = (await catalog()).activeEntry(identity, await states());
      if (entry === undefined) return;
      const { title } = translatedTitle(texts, identity.routeId)(entry.version.title);
      const route = { country: entry.version.country, title };
      const authors = await withIdentity(db(), { accountId: adminId }, async (tx) =>
        (
          await tx.execute<{ id: string }>(sql`
            SELECT id FROM cases.rule_concern_authors(${identity.routeId}, ${identity.number})
              AS author(id)`)
        ).rows.map(({ id }) => id),
      );
      const sent = await Promise.allSettled(
        authors.map((author) => notifier.notify(author, { kind: 'rule_updated', route })),
      );
      for (const outcome of sent) if (outcome.status === 'rejected') failed(outcome.reason);
    } catch (error) {
      failed(error);
    }
  };
}
