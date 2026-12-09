import type { FlaggedRouteUpdate } from '@arca/api-contract/routes';
import { type Database, type Transaction, withIdentity } from '@arca/db';
import {
  type DecisionStates,
  type ReportRuleConcern,
  type VersionIdentity,
  concernRequests,
  concernUpdated,
  memberRequestState,
} from '@arca/domain';
import type { Logger } from '@arca/telemetry';
import { sql } from 'drizzle-orm';
import type { AccountNotice } from '../auth/account-notices.js';
import type { AuditLog } from '../audit/log.js';
import { type StoredMemberEvent, memberRequestFacts } from '../knowledge/corrections.js';
import { uuidArray } from '../sql-arrays.js';

type Outcome = FlaggedRouteUpdate['outcome'];

export interface RuleRequestDependencies {
  /** The app_api pool, under the report author's identity. */
  readonly db: () => Database;
  readonly identities: (routeId: string) => Promise<readonly VersionIdentity[]>;
  readonly states: () => Promise<DecisionStates>;
  /** Whether the account is confirmed, as "Pedir atualização" requires (spec 0003, R2). */
  readonly confirmed: (accountId: string) => Promise<boolean>;
  /** Counts one filing against "Pedir atualização"'s own limit; false over it. */
  readonly allowed: (accountId: string) => Promise<boolean>;
  readonly audit: Pick<AuditLog, 'record'>;
  readonly notify: AccountNotice<'update_requested'>;
  /** The owner-list admins, who get the email a member's request sends. */
  readonly ownerList: readonly string[];
  readonly logger: Logger;
}

/** A filed or linked request's ID as the report keeps it, with what it did for the route. */
interface StoredLink extends Record<string, unknown> {
  route_id: string;
  outcome: Outcome;
  request_id: string | null;
}

const route = 'workflow:write-report';

/**
 * The member's update requests a family report files for its rule concerns (#583, ADR-0031): one
 * per flagged route, under the author's identity, with "Pedir atualização"'s confirmation, limit,
 * owner-list email and audit. Arca's reason is the request's note and reaches no model. Nothing
 * here fails the report: a filing that cannot be made is kept as refused.
 */
export function createRuleRequests(dependencies: RuleRequestDependencies) {
  const { db, audit, logger } = dependencies;

  const keep = (
    accountId: string,
    reportId: string,
    routeId: string,
    outcome: Outcome,
    requestId: string | null,
    tx?: Transaction,
  ) => {
    const insert = (into: Transaction) =>
      into.execute(sql`
        INSERT INTO cases.report_rule_request (report_id, account_id, route_id, outcome, request_id)
        VALUES (${reportId}, ${accountId}, ${routeId}, ${outcome}, ${requestId})`);
    return tx === undefined ? withIdentity(db(), { accountId }, insert) : insert(tx);
  };

  /** Files or links one route's request and keeps the outcome in the same transaction. */
  const fileOne = (
    accountId: string,
    reportId: string,
    { routeId, version, note }: { routeId: string; version: number; note: string },
  ) =>
    withIdentity(db(), { accountId }, async (tx) => {
      const { rows } = await tx.execute<{
        id: string | null;
        outcome: 'filed' | 'linked' | 'running';
      }>(
        sql`SELECT id, outcome FROM knowledge.file_report_update_request(${routeId}, ${version},
              ${note}, ${reportId})`,
      );
      const [answer] = rows;
      if (answer === undefined) throw new Error('The filing answered nothing');
      if (answer.outcome === 'filed') {
        if (answer.id === null) throw new Error('A filed request has no ID');
        // Recorded before the filing commits, so a request no event records is never kept.
        await audit.record({
          code: 'update_filed',
          subjectAccountId: accountId,
          actorAccountId: accountId,
          details: { requestId: answer.id, routeId, number: version, reportId },
        });
      }
      await keep(accountId, reportId, routeId, answer.outcome, answer.id, tx);
      return answer.outcome;
    });

  return {
    /** Files, links or skips each flagged route's update request for a stored report. */
    async file(
      accountId: string,
      reportId: string,
      concerns: readonly ReportRuleConcern[],
    ): Promise<void> {
      const requests = concernRequests(concerns);
      if (requests.length === 0) return;
      let states: DecisionStates | undefined;
      let confirmed = false;
      try {
        [states, confirmed] = await Promise.all([
          dependencies.states(),
          dependencies.confirmed(accountId),
        ]);
      } catch {
        logger.error({ route, errorCode: 'report_rule_request_unread' });
      }
      let filed = false;
      for (const request of requests) {
        try {
          if (
            states !== undefined &&
            concernUpdated(await dependencies.identities(request.routeId), request.version, states)
          ) {
            await keep(accountId, reportId, request.routeId, 'current', null);
            continue;
          }
          if (states === undefined || !confirmed || !(await dependencies.allowed(accountId))) {
            await keep(accountId, reportId, request.routeId, 'refused', null);
            continue;
          }
          filed = (await fileOne(accountId, reportId, request)) === 'filed' || filed;
        } catch {
          logger.error({ route, errorCode: 'report_rule_request_failed' });
          await keep(accountId, reportId, request.routeId, 'refused', null).catch(() => undefined);
        }
      }
      if (filed) {
        await Promise.all(
          dependencies.ownerList.map((ownerId) => dependencies.notify(ownerId, 'update_requested')),
        );
      }
    },
  };
}

export type RuleRequests = ReturnType<typeof createRuleRequests>;

/** What a report did for each flagged route, with each request's state at `now`, for its author. */
export async function flaggedRouteUpdates(
  tx: Transaction,
  reportId: string,
  now: number,
): Promise<FlaggedRouteUpdate[]> {
  const { rows: links } = await tx.execute<StoredLink>(sql`
    SELECT route_id, outcome, request_id FROM cases.report_rule_request
     WHERE report_id = ${reportId} ORDER BY created_at, route_id`);
  const ids = links.flatMap(({ request_id: id }) => (id === null ? [] : [id]));
  const { rows: states } =
    ids.length === 0
      ? { rows: [] }
      : await tx.execute<{ id: string; events: StoredMemberEvent[] }>(sql`
          SELECT id, events FROM knowledge.update_request_states(${uuidArray(ids)})`);
  const eventsOf = new Map(states.map(({ id, events }) => [id, events]));
  return links.map((link) => {
    const events = link.request_id === null ? undefined : eventsOf.get(link.request_id);
    return {
      routeId: link.route_id,
      outcome: link.outcome,
      state: events === undefined ? null : memberRequestState(memberRequestFacts(events, now)),
    };
  });
}
