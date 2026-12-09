import type { FlaggedRouteUpdate } from '@arca/api-contract/routes';
import { type Database, type Transaction, withIdentity } from '@arca/db';
import {
  type ConcernRequest,
  type DecisionStates,
  type MemberRequestEvent,
  type ReportRuleConcern,
  type VersionIdentity,
  concernRequests,
  concernUpdated,
  memberRequestFacts,
  memberRequestState,
} from '@arca/domain';
import type { Logger } from '@arca/telemetry';
import { sql } from 'drizzle-orm';
import type { AccountNotice } from '../auth/account-notices.js';
import type { AuditLog } from '../audit/log.js';
import { noticeUpdateFiled, recordUpdateFiled } from '../knowledge/corrections.js';
import { updateLiveMs } from '../knowledge/update/requests.js';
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
  readonly ownerList: readonly string[];
  readonly logger: Logger;
  /** The route its failures are logged under. */
  readonly route: string;
}

interface StoredLink extends Record<string, unknown> {
  route_id: string;
  outcome: Outcome;
  request_id: string | null;
}

/**
 * The member's update requests a family report files for its rule concerns (#583, ADR-0031): one
 * per flagged route, under the author's identity, with "Pedir atualização"'s confirmation, limit,
 * audit and owner-list notice. Arca's reason is the request's note and reaches no model. Nothing
 * here fails the report: a filing that cannot be made is kept as refused.
 */
export function createRuleRequests(dependencies: RuleRequestDependencies) {
  const { db, audit, logger, route } = dependencies;

  return {
    async file(
      accountId: string,
      reportId: string,
      concerns: readonly ReportRuleConcern[],
    ): Promise<void> {
      const keep = (tx: Transaction, routeId: string, outcome: Outcome, requestId: string | null) =>
        tx.execute(sql`
          INSERT INTO cases.report_rule_request (report_id, account_id, route_id, outcome, request_id)
          VALUES (${reportId}, ${accountId}, ${routeId}, ${outcome}, ${requestId})`);
      const keepAlone = (routeId: string, outcome: Outcome) =>
        withIdentity(db(), { accountId }, (tx) => keep(tx, routeId, outcome, null));

      const fileOne = ({ routeId, version, note }: ConcernRequest) =>
        withIdentity(db(), { accountId }, async (tx) => {
          const { rows } = await tx.execute<{
            id: string | null;
            outcome: 'filed' | 'linked' | 'running';
          }>(sql`
            SELECT id, outcome FROM knowledge.file_report_update_request(${routeId}, ${version},
              ${note}, ${reportId})`);
          const [answer] = rows;
          if (answer === undefined) throw new Error('The filing answered nothing');
          // Kept first: its policy admits only the author's own report, or the filing rolls back.
          await keep(tx, routeId, answer.outcome, answer.id);
          if (answer.outcome === 'filed') {
            if (answer.id === null) throw new Error('A filed request has no ID');
            // Recorded before the filing commits, so a request no event records is never kept.
            await recordUpdateFiled(audit, accountId, {
              requestId: answer.id,
              routeId,
              number: version,
              reportId,
            });
          }
          return answer.outcome;
        });

      const outcomeOf = async (
        request: ConcernRequest,
        states: DecisionStates,
      ): Promise<Outcome | 'filing'> => {
        if (
          concernUpdated(await dependencies.identities(request.routeId), request.version, states)
        ) {
          return 'current';
        }
        const confirmed = await dependencies.confirmed(accountId);
        return confirmed && (await dependencies.allowed(accountId)) ? 'filing' : 'refused';
      };

      const requests = concernRequests(concerns);
      if (requests.length === 0) return;
      const states = await dependencies.states().catch(() => undefined);
      let filed = false;
      for (const request of requests) {
        try {
          const outcome = states === undefined ? 'refused' : await outcomeOf(request, states);
          if (outcome === 'filing') {
            filed = (await fileOne(request)) === 'filed' || filed;
          } else {
            await keepAlone(request.routeId, outcome);
          }
        } catch {
          logger.error({ route, errorCode: 'report_rule_request_failed' });
          await keepAlone(request.routeId, 'refused').catch(() => undefined);
        }
      }
      if (filed) await noticeUpdateFiled(dependencies.ownerList, dependencies.notify);
    },
  };
}

export type RuleRequests = ReturnType<typeof createRuleRequests>;

/**
 * What a report did for each flagged route, with each request's state at `now`, for its author;
 * `updated` for a route `updated` names, whose rule has a newer active version.
 */
export async function flaggedRouteUpdates(
  tx: Transaction,
  reportId: string,
  now: number,
  updated: (routeId: string) => boolean,
): Promise<FlaggedRouteUpdate[]> {
  const { rows: links } = await tx.execute<StoredLink>(sql`
    SELECT route_id, outcome, request_id FROM cases.report_rule_request
     WHERE report_id = ${reportId} ORDER BY created_at, route_id`);
  const ids = links.flatMap(({ request_id: id }) => (id === null ? [] : [id]));
  const { rows: states } =
    ids.length === 0
      ? { rows: [] }
      : await tx.execute<{ id: string; events: MemberRequestEvent[] }>(sql`
          SELECT id, events FROM knowledge.update_request_states(${uuidArray(ids)})`);
  const eventsOf = new Map(states.map(({ id, events }) => [id, events]));
  return links.map((link) => {
    const events = link.request_id === null ? undefined : eventsOf.get(link.request_id);
    const state = updated(link.route_id)
      ? 'updated'
      : events === undefined
        ? null
        : memberRequestState(memberRequestFacts(events, now, updateLiveMs));
    return { routeId: link.route_id, outcome: link.outcome, state };
  });
}
