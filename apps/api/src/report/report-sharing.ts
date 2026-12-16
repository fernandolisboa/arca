import type {
  ReportAccess,
  ReportAccessChange,
  ReportReader,
  SharedFamilyReport,
  SharedFamilyReportListed,
} from '@arca/api-contract/routes';
import { type Database, type Transaction, withIdentity } from '@arca/db';
import { type ReportDocument, readReportDocument, reportStyleSchema } from '@arca/domain';
import { sql } from 'drizzle-orm';
import type { AuditLog } from '../audit/log.js';
import { lockCase, memberCase } from '../case/view.js';

/**
 * Sharing a family report with chosen members of its case (#568, glossary "Shared analysis"): the
 * author gives and takes away access, and a member it names reads the report as it was written.
 * Every read and write runs on the app_api pool under the caller's identity.
 */
export interface ReportSharing {
  /** A report another member shared with the caller; null for any other, or outside a case. */
  readonly readShared: (accountId: string, reportId: string) => Promise<SharedFamilyReport | null>;
  /** Who may read one of the caller's own reports; null for any other, or outside a case. */
  readonly access: (accountId: string, reportId: string) => Promise<ReportAccess | null>;
  /** Null for a report not the caller's, or an account that is not another member of the case. */
  readonly grant: (accountId: string, change: ReportAccessChange) => Promise<ReportAccess | null>;
  /** Null for a report not the caller's; taking away access nobody had changes nothing. */
  readonly revoke: (accountId: string, change: ReportAccessChange) => Promise<ReportAccess | null>;
}

export const iso = (at: Date | string) => new Date(at).toISOString();

/** A report's title in every list: its recommended strategy's. */
export const recommendedTitle = (document: ReportDocument) =>
  document.strategies.find((strategy) => strategy.recommended)?.title ?? '';

/** The members of a case, by account, with their names in the case. */
export async function memberNames(
  tx: Transaction,
  caseId: string,
): Promise<ReadonlyMap<string, string>> {
  const { rows } = await tx.execute<{ account_id: string; display_name: string }>(sql`
    SELECT p.account_id, p.display_name
      FROM cases.member m
      JOIN cases.person p ON p.case_id = m.case_id AND p.account_id = m.account_id
     WHERE m.case_id = ${caseId}
     ORDER BY p.display_name, m.account_id`);
  return new Map(rows.map((row) => [row.account_id, row.display_name]));
}

/** The members each of the author's reports is shared with, in the order they were given it. */
export async function readersOfOwnReports(
  tx: Transaction,
  accountId: string,
  names: ReadonlyMap<string, string>,
): Promise<ReadonlyMap<string, readonly ReportReader[]>> {
  const { rows } = await tx.execute<{ report_id: string; account_id: string }>(sql`
    SELECT report_id, account_id FROM cases.report_grant
     WHERE author_account_id = ${accountId}
     ORDER BY granted_at, account_id`);
  const readers = new Map<string, ReportReader[]>();
  for (const row of rows) {
    const reader = { accountId: row.account_id, name: names.get(row.account_id) ?? '' };
    readers.set(row.report_id, [...(readers.get(row.report_id) ?? []), reader]);
  }
  return readers;
}

interface StoredShared extends Record<string, unknown> {
  id: string;
  account_id: string;
  written_at: Date | string;
  style: string;
  document: unknown;
}

/**
 * The reports of the caller's case another member shared with the caller, newest first; only
 * the columns a reader is shown, never the author's fingerprints, brief time or token counts.
 */
async function sharedRows(tx: Transaction, accountId: string, caseId: string, reportId?: string) {
  const { rows } = await tx.execute<StoredShared>(sql`
    SELECT r.id, r.account_id, r.written_at, r.style, r.document
      FROM cases.family_report r
      JOIN cases.report_grant g ON g.report_id = r.id AND g.account_id = ${accountId}
     WHERE r.case_id = ${caseId} ${reportId === undefined ? sql`` : sql`AND r.id = ${reportId}`}
     ORDER BY r.written_at DESC, r.id`);
  return rows.map((row) => ({
    reportId: row.id,
    writtenAt: iso(row.written_at),
    style: reportStyleSchema.parse(row.style),
    authorAccountId: row.account_id,
    document: readReportDocument(row.document),
  }));
}

/** The reports other members of the case shared with the caller, newest first. */
export async function reportsSharedWith(
  tx: Transaction,
  accountId: string,
  caseId: string,
  names: ReadonlyMap<string, string>,
): Promise<SharedFamilyReportListed[]> {
  return (await sharedRows(tx, accountId, caseId)).map(
    ({ document, authorAccountId, ...shown }) => ({
      ...shown,
      title: recommendedTitle(document),
      author: names.get(authorAccountId) ?? '',
    }),
  );
}

/** The case of one of the caller's own reports; undefined for any other report. */
async function ownReportCase(tx: Transaction, accountId: string, reportId: string) {
  const { rows } = await tx.execute<{ case_id: string }>(sql`
    SELECT case_id FROM cases.family_report WHERE id = ${reportId} AND account_id = ${accountId}`);
  return rows[0]?.case_id;
}

async function accessOf(
  tx: Transaction,
  accountId: string,
  reportId: string,
  names: ReadonlyMap<string, string>,
): Promise<ReportAccess> {
  const { rows } = await tx.execute<{ account_id: string }>(sql`
    SELECT account_id FROM cases.report_grant WHERE report_id = ${reportId}`);
  const shared = new Set(rows.map((row) => row.account_id));
  return {
    people: [...names]
      .filter(([member]) => member !== accountId)
      .map(([member, name]) => ({ accountId: member, name, shared: shared.has(member) })),
  };
}

export interface ReportSharingDependencies {
  /** The app_api pool. */
  readonly db: () => Database;
  readonly audit: Pick<AuditLog, 'record'>;
}

export function createReportSharing({ db, audit }: ReportSharingDependencies): ReportSharing {
  /**
   * Gives or takes away access under the case's lock, which a member leaving also takes, then
   * records the change for the author and the member it names, with identifiers only.
   */
  const change = async (
    accountId: string,
    { reportId, accountId: reader }: ReportAccessChange,
    kind: 'report_shared' | 'report_unshared',
  ) => {
    const outcome = await withIdentity(db(), { accountId }, async (tx) => {
      const caseId = await memberCase(tx, accountId);
      if (caseId === undefined) return null;
      await lockCase(tx, caseId);
      if ((await ownReportCase(tx, accountId, reportId)) !== caseId) return null;
      const names = await memberNames(tx, caseId);
      let changed: boolean;
      if (kind === 'report_shared') {
        if (reader === accountId || !names.has(reader)) return null;
        const { rows } = await tx.execute<{ report_id: string }>(sql`
          INSERT INTO cases.report_grant (report_id, case_id, author_account_id, account_id)
          VALUES (${reportId}, ${caseId}, ${accountId}, ${reader})
          ON CONFLICT DO NOTHING RETURNING report_id`);
        changed = rows.length > 0;
      } else {
        const { rows } = await tx.execute<{ report_id: string }>(sql`
          DELETE FROM cases.report_grant
           WHERE report_id = ${reportId} AND account_id = ${reader}
                 AND author_account_id = ${accountId}
          RETURNING report_id`);
        changed = rows.length > 0;
      }
      return { caseId, changed, access: await accessOf(tx, accountId, reportId, names) };
    });
    if (outcome === null) return null;
    if (outcome.changed) {
      const details = { caseId: outcome.caseId, reportId, accountId: reader };
      for (const subjectAccountId of [accountId, reader]) {
        await audit.record({ code: kind, subjectAccountId, actorAccountId: accountId, details });
      }
    }
    return outcome.access;
  };

  return {
    readShared: (accountId, reportId) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const caseId = await memberCase(tx, accountId);
        if (caseId === undefined) return null;
        const [row] = await sharedRows(tx, accountId, caseId, reportId);
        if (row === undefined) return null;
        const { authorAccountId, ...shown } = row;
        const names = await memberNames(tx, caseId);
        return { ...shown, author: names.get(authorAccountId) ?? '' };
      }),

    access: (accountId, reportId) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const caseId = await memberCase(tx, accountId);
        if (caseId === undefined) return null;
        if ((await ownReportCase(tx, accountId, reportId)) !== caseId) return null;
        return accessOf(tx, accountId, reportId, await memberNames(tx, caseId));
      }),

    grant: (accountId, request) => change(accountId, request, 'report_shared'),
    revoke: (accountId, request) => change(accountId, request, 'report_unshared'),
  };
}
