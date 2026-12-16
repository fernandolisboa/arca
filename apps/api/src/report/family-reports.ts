import type {
  FamilyReport,
  FamilyReportListed,
  FamilyReportRequestState,
  FamilyReports,
  ReportFailure,
  StartFamilyReportRequest,
} from '@arca/api-contract/routes';
import { type Database, type Transaction, withIdentity } from '@arca/db';
import {
  type CalendarDate,
  type CheckedReply,
  type KnownCodes,
  type DecisionStates,
  type ReportDocumentArguments,
  type ReportStyle,
  type RouteCatalog,
  checkReply,
  maxReportsPerAuthor,
  moveFingerprintSchema,
  readReportDocument,
  reportDocument,
  reportDocumentSchema,
  reportInput,
  reportOutOfDate,
  reportStyleSchema,
  updatedConcernRoutes,
} from '@arca/domain';
import type { RuleTexts } from '@arca/knowledge';
import type { Logger } from '@arca/telemetry';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { loggedModelCall, parsedWithOneRetry } from '../ai/model-call.js';
import type { AuditLog } from '../audit/log.js';
import { viewedSnapshot } from '../case/case-snapshot.js';
import { evaluationContext } from '../case/evaluations.js';
import { readBrief } from '../case/brief.js';
import { readPlan, snapshotMoves } from '../case/plan.js';
import { readEffectiveCase } from '../case/proposals.js';
import { type CaseRows, lockCase, memberCase } from '../case/view.js';
import {
  type ReportSharing,
  createReportSharing,
  memberNames,
  readersOfOwnReports,
  reportsSharedWith,
} from './report-sharing.js';
import { type RuleRequests, flaggedRouteUpdates } from './rule-requests.js';
import { type Strategist, StrategistError, type StrategistReply } from './strategist.js';

/** A request with no end this long after it was asked for no longer blocks a new one. */
export const reportLiveMinutes = 15;

/** The rules and the day a report is written and judged against: the case evaluations' own. */
export interface ReportEvaluation {
  readonly rules: () => Promise<{
    readonly catalog: RouteCatalog;
    readonly routeIds: readonly string[];
  }>;
  readonly states: () => Promise<DecisionStates>;
  /** Today in São Paulo. */
  readonly today: () => CalendarDate;
  readonly engineCommit: string;
  readonly texts?: RuleTexts;
}

export type StartRefusal = 'not_found' | 'report_live' | 'report_cap' | 'not_started';

/**
 * A member's family reports (#564) and the reports other members shared with them (#568), on the
 * app_api pool under the member's identity.
 */
export interface FamilyReportsService extends ReportSharing {
  /** Stores a request and starts the workflow that writes it. */
  readonly start: (
    accountId: string,
    request: StartFamilyReportRequest,
  ) => Promise<{ readonly requestId: string } | StartRefusal>;
  /** One of the member's requests; null for any other, or outside a case. */
  readonly request: (
    accountId: string,
    requestId: string,
  ) => Promise<FamilyReportRequestState | null>;
  /** The member's reports, newest first, and those shared with them; null outside a case. */
  readonly list: (accountId: string) => Promise<FamilyReports | null>;
  /** One of the member's reports as written; null for any other, or outside a case. */
  readonly read: (accountId: string, reportId: string) => Promise<FamilyReport | null>;
  readonly delete: (accountId: string, reportId: string) => Promise<'deleted' | 'not_found'>;
}

export interface FamilyReportsDependencies {
  /** The app_api pool. */
  readonly db: () => Database;
  readonly audit: Pick<AuditLog, 'record'>;
  readonly evaluation: ReportEvaluation;
  /** Starts the workflow with the request's identifier only. */
  readonly run: (requestId: string) => Promise<void>;
  readonly logger: Logger;
  /** Milliseconds since the epoch, for how a flagged route's update request stands. */
  readonly now: () => number;
  /** The codes an answer may name, to count other members' initial answers (ADR-0045). */
  readonly known: KnownCodes;
}

const route = 'case:family-reports';

interface StoredReport extends Record<string, unknown> {
  id: string;
  written_at: Date | string;
  style: string;
  document: unknown;
  fingerprints: unknown;
  brief_updated_at: Date | string | null;
}

interface StoredRequest extends Record<string, unknown> {
  id: string;
  requested_at: Date | string;
  ended_at: Date | string | null;
  failure: string | null;
  report_id: string | null;
  stalled: boolean;
}

const iso = (at: Date | string) => new Date(at).toISOString();
const sameTime = (a: Date | string | null, b: Date | string | null) =>
  a === null || b === null ? a === b : new Date(a).getTime() === new Date(b).getTime();

const fingerprintsSchema = z.array(moveFingerprintSchema);

/** A stored report as its author's screens show it today, with the flagged routes updated since. */
interface Judged {
  readonly shown: Omit<FamilyReport, 'ruleUpdates' | 'sharedWith'>;
  readonly updated: ReadonlySet<string>;
}

function requestState(row: StoredRequest): FamilyReportRequestState {
  const ended = row.ended_at !== null;
  return {
    requestId: row.id,
    requestedAt: iso(row.requested_at),
    state: ended
      ? row.failure === null
        ? 'finished'
        : 'failed'
      : row.stalled
        ? 'stalled'
        : 'running',
    failure: row.failure as ReportFailure | null,
    reportId: row.report_id,
  };
}

const requestColumns = sql`id, requested_at, ended_at, failure, report_id,
  ended_at IS NULL AND requested_at < now() - make_interval(mins => ${reportLiveMinutes}) AS stalled`;

/** Under the function duration limit (300 s), so a slow pair of calls ends as a failure, never a stall. */
const stepBudgetMs = 270_000;
/** Less than this left in the step, a retry is not started. */
const minimumCallMs = 60_000;

/** The member's brief's last save, which a report is out of date against when it changed. */
async function briefSavedAt(tx: Transaction, accountId: string): Promise<string | null> {
  return (await readBrief(tx, accountId)).brief?.updatedAt ?? null;
}

/** The family reports a member reads, lists, asks for and deletes (#564). */
export function createFamilyReports({
  db,
  audit,
  evaluation,
  run,
  logger,
  now,
  known,
}: FamilyReportsDependencies): FamilyReportsService {
  /**
   * How each stored report stands for its author today: which routes it flagged have a newer active
   * version, and whether it is out of date, because a move's version or status changed, someone
   * left, the brief changed after it was written, or a flagged rule was updated. Nothing is
   * recomputed in the report itself.
   */
  const freshness = async (tx: Transaction, accountId: string, rows: CaseRows) => {
    const [states, { catalog }] = await Promise.all([evaluation.states(), evaluation.rules()]);
    const today = evaluation.today();
    const { snapshot, personIds } = viewedSnapshot(rows, today);
    const todays = {
      snapshot,
      catalog,
      context: evaluationContext({ states, today, engineCommit: evaluation.engineCommit }),
      snapshotIdOf: (id: string) => personIds.get(id),
    };
    const brief = await briefSavedAt(tx, accountId);
    return (report: StoredReport): Judged => {
      const document = readReportDocument(report.document);
      const updated = updatedConcernRoutes(
        document.ruleConcerns,
        (routeId) => catalog.identities(routeId),
        states,
      );
      const outOfDate =
        updated.size > 0 ||
        !sameTime(report.brief_updated_at, brief) ||
        reportOutOfDate(fingerprintsSchema.parse(report.fingerprints), todays);
      return {
        shown: {
          reportId: report.id,
          writtenAt: iso(report.written_at),
          style: reportStyleSchema.parse(report.style),
          outOfDate,
          ruleUpdated: updated.size > 0,
          document,
        },
        updated,
      };
    };
  };

  return {
    ...createReportSharing({ db, audit }),

    async start(accountId, { style, locale }) {
      const outcome = await withIdentity(db(), { accountId }, async (tx) => {
        const caseId = await memberCase(tx, accountId);
        if (caseId === undefined) return 'not_found' as const;
        // One request at a time per member: the lock orders two starts of the same case.
        await lockCase(tx, caseId);
        const { rows: counted } = await tx.execute<{ reports: number; live: number }>(sql`
          SELECT (SELECT count(*)::int FROM cases.family_report
                   WHERE account_id = ${accountId}) AS reports,
                 (SELECT count(*)::int FROM cases.report_request
                   WHERE account_id = ${accountId} AND ended_at IS NULL
                     AND requested_at >= now() - make_interval(mins => ${reportLiveMinutes})) AS live`);
        const [counts] = counted;
        if (counts !== undefined && counts.live > 0) return 'report_live' as const;
        if (counts !== undefined && counts.reports >= maxReportsPerAuthor) {
          return 'report_cap' as const;
        }
        const { rows } = await tx.execute<{ id: string }>(sql`
          INSERT INTO cases.report_request (account_id, case_id, style, locale)
          VALUES (${accountId}, ${caseId}, ${style}, ${locale}) RETURNING id`);
        const requestId = rows[0]?.id;
        if (requestId === undefined) throw new Error('A report request was not stored');
        return { requestId };
      });
      if (typeof outcome === 'string') return outcome;
      try {
        await run(outcome.requestId);
      } catch {
        logger.error({ route, errorCode: 'report_not_started' });
        await withIdentity(db(), { accountId }, (tx) =>
          endRequest(tx, outcome.requestId, { failure: 'not_started' }),
        );
        return 'not_started';
      }
      return outcome;
    },

    request: (accountId, requestId) =>
      withIdentity(db(), { accountId }, async (tx) => {
        if ((await memberCase(tx, accountId)) === undefined) return null;
        const { rows } = await tx.execute<StoredRequest>(
          sql`SELECT ${requestColumns} FROM cases.report_request WHERE id = ${requestId}`,
        );
        const [row] = rows;
        return row === undefined ? null : requestState(row);
      }),

    list: (accountId) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const rows = await readEffectiveCase(tx, accountId, known);
        if (rows === undefined) return null;
        const { rows: reports } = await tx.execute<StoredReport>(sql`
          SELECT id, written_at, style, document, fingerprints, brief_updated_at
            FROM cases.family_report WHERE account_id = ${accountId}
           ORDER BY written_at DESC, id`);
        const judge = await freshness(tx, accountId, rows);
        const names = await memberNames(tx, rows.caseId);
        const readers = await readersOfOwnReports(tx, accountId, names);
        const { rows: live } = await tx.execute<StoredRequest>(sql`
          SELECT ${requestColumns} FROM cases.report_request
           WHERE account_id = ${accountId} AND ended_at IS NULL
             AND requested_at >= now() - make_interval(mins => ${reportLiveMinutes})
           ORDER BY requested_at DESC LIMIT 1`);
        return {
          reports: reports.map((report): FamilyReportListed => {
            const { document, ...shown } = judge(report).shown;
            const recommended = document.strategies.find((strategy) => strategy.recommended);
            return {
              ...shown,
              title: recommended?.title ?? '',
              sharedWith: [...(readers.get(report.id) ?? [])],
            };
          }),
          cap: maxReportsPerAuthor,
          live: live[0] === undefined ? null : requestState(live[0]),
          shared: await reportsSharedWith(tx, accountId, names),
        };
      }),

    read: (accountId, reportId) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const rows = await readEffectiveCase(tx, accountId, known);
        if (rows === undefined) return null;
        const { rows: found } = await tx.execute<StoredReport>(sql`
          SELECT id, written_at, style, document, fingerprints, brief_updated_at
            FROM cases.family_report WHERE id = ${reportId} AND account_id = ${accountId}`);
        const [report] = found;
        if (report === undefined) return null;
        const { shown, updated } = (await freshness(tx, accountId, rows))(report);
        const names = await memberNames(tx, rows.caseId);
        const readers = await readersOfOwnReports(tx, accountId, names);
        return {
          ...shown,
          sharedWith: [...(readers.get(report.id) ?? [])],
          ruleUpdates: await flaggedRouteUpdates(tx, report.id, now(), (routeId) =>
            updated.has(routeId),
          ),
        };
      }),

    async delete(accountId, reportId) {
      const deleted = await withIdentity(db(), { accountId }, async (tx) => {
        const { rows } = await tx.execute<{ case_id: string }>(
          sql`DELETE FROM cases.family_report WHERE id = ${reportId} RETURNING case_id`,
        );
        return rows[0]?.case_id;
      });
      if (deleted === undefined) return 'not_found';
      await audit.record({
        code: 'report_deleted',
        subjectAccountId: accountId,
        actorAccountId: accountId,
        details: { caseId: deleted, reportId },
      });
      return 'deleted';
    },
  };
}

/** Ends a live request with its report or a failure; a request already ended stays as it was. */
async function endRequest(
  tx: Transaction,
  requestId: string,
  end: { readonly reportId: string } | { readonly failure: ReportFailure },
): Promise<void> {
  await tx.execute(sql`
    UPDATE cases.report_request
       SET ended_at = now(),
           report_id = ${'reportId' in end ? end.reportId : null},
           failure = ${'failure' in end ? end.failure : null}
     WHERE id = ${requestId} AND ended_at IS NULL`);
}

export interface ReportWriterDependencies {
  /** The app_api pool, which reads and writes under the requesting account's identity. */
  readonly db: () => Database;
  /** The app_jobs pool, which reads only whose request it is. */
  readonly jobsDb: () => Database;
  readonly audit: Pick<AuditLog, 'record'>;
  readonly evaluation: ReportEvaluation;
  readonly strategist: Strategist;
  /** An occupation code's label, which the family digest names occupations by. */
  readonly occupationLabel: (code: string) => string | undefined;
  readonly recognitionTracks: ReportDocumentArguments['recognitionTracks'];
  /** The countries with a departure checklist. */
  readonly departureCountries: readonly string[];
  /** Files the update requests of a stored report's rule concerns (#583). */
  readonly ruleRequests: Pick<RuleRequests, 'file'>;
  readonly logger: Logger;
  /** Monotonic milliseconds, for the model call's latency. */
  readonly now: () => number;
  /** The codes an answer may name, to count other members' initial answers (ADR-0045). */
  readonly known: KnownCodes;
}

/** The calls' token counts summed; a count any call left out is unknown, never a guess. */
function usageOf(calls: readonly StrategistReply[]) {
  const sum = (count: (call: StrategistReply) => number | undefined) =>
    calls.some((call) => count(call) === undefined)
      ? null
      : calls.reduce((total, call) => total + (count(call) ?? 0), 0);
  return {
    inputTokens: sum((call) => call.inputTokens),
    outputTokens: sum((call) => call.outputTokens),
    cacheReadTokens: sum((call) => call.cacheReadTokens),
    cacheWriteTokens: sum((call) => call.cacheWriteTokens),
  };
}

/** A request that ends with this failure; the model call itself failed with a `StrategistError`. */
export class ReportFailed extends Error {
  readonly failure: ReportFailure;
  constructor(failure: ReportFailure) {
    super(failure);
    this.failure = failure;
  }
}

export const writerRoute = 'workflow:write-report';

/**
 * The model's reply that passed the check, asked for again once when one does not; every call
 * made, answered, is pushed to `calls`. The report writer's call, and the report evaluation's.
 */
export async function checkedReportReply(
  { strategist, logger, now }: Pick<ReportWriterDependencies, 'strategist' | 'logger' | 'now'>,
  request: Parameters<Strategist['write']>[0],
  bounds: Parameters<typeof checkReply>[1],
  calls: StrategistReply[],
): Promise<{ readonly reply: CheckedReply; readonly dropped: number }> {
  let failure: ReportFailure = 'unparsable';
  let dropped = 0;
  const deadline = now() + stepBudgetMs;
  let attempt = 0;
  const reply = await parsedWithOneRetry<CheckedReply>(
    async () => {
      const timeoutMs = deadline - now();
      // A retry that could not finish in the step ends the request with the first failure.
      if (attempt > 0 && timeoutMs < minimumCallMs) throw new ReportFailed(failure);
      attempt += 1;
      failure = 'unparsable';
      const answer = await loggedModelCall(
        () => strategist.write(request, { timeoutMs }),
        { route: writerRoute, logger, now },
        (error) => (error instanceof StrategistError ? error : new StrategistError('failed')),
      );
      calls.push(answer);
      return answer.reply;
    },
    (reply) => {
      const check = checkReply(reply, bounds);
      dropped = check.dropped;
      if (check.ok) return check.reply;
      failure = check.failure;
      logger.error({ route: writerRoute, errorCode: `report_${check.failure}` });
      return undefined;
    },
    {
      isUnparsable: (error) => error instanceof StrategistError && error.code === 'unparsable',
      unparsable: () => new ReportFailed(failure),
      onUnparsable: () => undefined,
    },
  );
  return { reply, dropped };
}

/** What the step read under the member's identity before the model call. */
interface Prepared {
  readonly caseId: string;
  readonly style: ReportStyle;
  readonly locale: string;
  readonly rows: CaseRows;
  readonly plan: Awaited<ReturnType<typeof readPlan>>;
  readonly brief: { readonly text: string; readonly updatedAt: Date | string } | null;
}

/**
 * Writes one requested report (#564), the workflow step's whole work: reads the case under the
 * requesting account's identity, never with a role that bypasses row-level security; builds the
 * input; calls the strategist, asking again once when the reply fails its check; builds the
 * frozen document from the engine; and stores it for its author. No transaction stays open
 * during the model call. Nothing of the brief, the request or the reply is logged.
 */
export function createReportWriter(dependencies: ReportWriterDependencies) {
  const { db, jobsDb, audit, evaluation, known } = dependencies;

  const prepare = (accountId: string, requestId: string) =>
    withIdentity(db(), { accountId }, async (tx): Promise<Prepared | 'ended' | 'not_found'> => {
      const { rows: requests } = await tx.execute<{
        style: string;
        locale: string;
        case_id: string;
      }>(
        sql`SELECT style, locale, case_id FROM cases.report_request
             WHERE id = ${requestId} AND ended_at IS NULL`,
      );
      const [request] = requests;
      if (request === undefined) return 'ended';
      const rows = await readEffectiveCase(tx, accountId, known);
      if (rows?.caseId !== request.case_id) return 'not_found';
      const { brief } = await readBrief(tx, accountId);
      return {
        caseId: rows.caseId,
        style: reportStyleSchema.parse(request.style),
        locale: request.locale,
        rows,
        plan: await readPlan(tx, rows.caseId),
        brief,
      };
    });

  /** The usage of every call the request made, written or not, for the admin's cost view. */
  const recordUsage = async (
    tx: Transaction,
    calls: readonly StrategistReply[],
    written: boolean,
  ) => {
    const [first] = calls;
    if (first === undefined) return;
    const used = usageOf(calls);
    await tx.execute(sql`
      INSERT INTO knowledge.report_usage (model, prompt_version, written, calls, input_tokens,
                                          output_tokens, cache_read_tokens, cache_write_tokens)
      VALUES (${first.model}, ${first.promptVersion}, ${written}, ${calls.length},
              ${used.inputTokens}, ${used.outputTokens}, ${used.cacheReadTokens},
              ${used.cacheWriteTokens})`);
  };

  const fail = (
    accountId: string,
    requestId: string,
    failure: ReportFailure,
    calls: readonly StrategistReply[],
  ) =>
    withIdentity(db(), { accountId }, async (tx) => {
      await endRequest(tx, requestId, { failure });
      await recordUsage(tx, calls, false);
    });

  const write = async (accountId: string, requestId: string, prepared: Prepared) => {
    const calls: StrategistReply[] = [];
    try {
      const [states, { catalog, routeIds }] = await Promise.all([
        evaluation.states(),
        evaluation.rules(),
      ]);
      const today = evaluation.today();
      const { rows } = prepared;
      const { snapshot, personIds, uuid, kept } = viewedSnapshot(rows, today);
      const snapshotIdOf = (id: string) => personIds.get(id);
      const writer = rows.people.find((person) => person.accountId === accountId);
      const writerId = writer === undefined ? undefined : snapshotIdOf(writer.id);
      const names = new Map(
        rows.people.flatMap(({ id, displayName }) => {
          const opaque = snapshotIdOf(id);
          return opaque === undefined ? [] : [[opaque, displayName] as const];
        }),
      );
      const input = reportInput({
        snapshot,
        catalog,
        routeIds,
        context: evaluationContext({ states, today, engineCommit: evaluation.engineCommit }),
        ...(writerId === undefined ? {} : { writerId }),
        names,
        keptPeople: kept,
        plan: snapshotMoves(prepared.plan, personIds, snapshot.members),
        occupationLabel: dependencies.occupationLabel,
        brief: prepared.brief?.text ?? '',
        locale: prepared.locale,
      });
      const { reply, dropped } = await checkedReportReply(
        dependencies,
        input.request,
        input.bounds,
        calls,
      );
      const written = reportDocument({
        reply,
        style: prepared.style,
        bounds: input.bounds,
        people: new Map(
          [...names].map(([opaque, name]) => [opaque, { id: uuid(opaque), name }] as const),
        ),
        ...(evaluation.texts === undefined ? {} : { texts: evaluation.texts }),
        recognitionTracks: dependencies.recognitionTracks,
        departureCountries: dependencies.departureCountries,
      });
      const document = reportDocumentSchema.parse(written.document);
      const outcome = await withIdentity(db(), { accountId }, async (tx) => {
        const caseId = await memberCase(tx, accountId);
        if (caseId !== prepared.caseId) return 'not_found' as const;
        await lockCase(tx, caseId);
        // The request may have ended during the model call, as when its start failed after queuing.
        const { rows: open } = await tx.execute<{ open: number }>(sql`
          SELECT 1 AS open FROM cases.report_request
           WHERE id = ${requestId} AND ended_at IS NULL FOR UPDATE`);
        if (open.length === 0) return 'not_found' as const;
        const { rows: counted } = await tx.execute<{ reports: number }>(sql`
          SELECT count(*)::int AS reports FROM cases.family_report WHERE account_id = ${accountId}`);
        if ((counted[0]?.reports ?? 0) >= maxReportsPerAuthor) return 'report_cap' as const;
        const [last] = calls.slice(-1);
        if (last === undefined) throw new Error('A report was checked with no call');
        const used = usageOf(calls);
        const { rows: inserted } = await tx.execute<{ id: string }>(sql`
          INSERT INTO cases.family_report (account_id, case_id, style, document, fingerprints,
                                           brief_updated_at, model, prompt_version, input_tokens,
                                           output_tokens, cache_read_tokens, cache_write_tokens,
                                           dropped)
          VALUES (${accountId}, ${caseId}, ${written.style}, ${JSON.stringify(document)}::jsonb,
                  ${JSON.stringify(written.fingerprints)}::jsonb,
                  ${prepared.brief === null ? null : iso(prepared.brief.updatedAt)}, ${last.model},
                  ${last.promptVersion}, ${used.inputTokens}, ${used.outputTokens},
                  ${used.cacheReadTokens}, ${used.cacheWriteTokens}, ${dropped})
          RETURNING id`);
        const reportId = inserted[0]?.id;
        if (reportId === undefined) throw new Error('A report was not stored');
        await endRequest(tx, requestId, { reportId });
        await recordUsage(tx, calls, true);
        return { caseId, reportId, strategies: document.strategies.length, dropped };
      });
      if (typeof outcome === 'string') {
        await fail(accountId, requestId, outcome, calls);
        return;
      }
      await audit.record({
        code: 'report_written',
        subjectAccountId: accountId,
        actorAccountId: accountId,
        details: outcome,
      });
      // The report is stored: a filing that fails is kept as refused and never fails it.
      await dependencies.ruleRequests
        .file(accountId, outcome.reportId, document.ruleConcerns)
        .catch(() => {
          dependencies.logger.error({
            route: writerRoute,
            errorCode: 'report_rule_request_failed',
          });
        });
    } catch (error) {
      if (error instanceof ReportFailed) {
        await fail(accountId, requestId, error.failure, calls);
        return;
      }
      if (error instanceof StrategistError) {
        await fail(accountId, requestId, error.code, calls);
        return;
      }
      // Anything else may hold case data: it ends the request and travels on by class only.
      await fail(accountId, requestId, 'failed', calls).catch(() => undefined);
      throw error;
    }
  };

  return {
    /** Writes the request's report, or ends it with a failure; a request already ended is left. */
    async write(requestId: string): Promise<void> {
      const { rows } = await jobsDb().execute<{ account_id: string }>(
        sql`SELECT account_id FROM cases.report_request WHERE id = ${requestId}`,
      );
      const accountId = rows[0]?.account_id;
      if (accountId === undefined) return;
      const prepared = await prepare(accountId, requestId);
      if (prepared === 'ended') return;
      if (prepared === 'not_found') {
        await fail(accountId, requestId, 'not_found', []);
        return;
      }
      await write(accountId, requestId, prepared);
    },
  };
}

export type ReportWriter = ReturnType<typeof createReportWriter>;
