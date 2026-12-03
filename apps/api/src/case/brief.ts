import type { FamilyBrief } from '@arca/api-contract/routes';
import type { Transaction } from '@arca/db';
import { sql } from 'drizzle-orm';

/*
 * The family brief (ADR-0043): one row per member, which row-level security shows to its author
 * alone. These run inside the caller's identity transaction.
 */

/** The caller's brief, or null before they write one. */
export async function readBrief(tx: Transaction, accountId: string): Promise<FamilyBrief> {
  const row = (
    await tx.execute<{ text: string; updated_at: Date | string }>(
      sql`SELECT text, updated_at FROM cases.family_brief WHERE account_id = ${accountId}`,
    )
  ).rows[0];
  return {
    brief:
      row === undefined
        ? null
        : { text: row.text, updatedAt: new Date(row.updated_at).toISOString() },
  };
}

/** Writes the caller's brief in their case, replacing the one they had. */
export async function saveBrief(
  tx: Transaction,
  accountId: string,
  caseId: string,
  text: string,
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO cases.family_brief (account_id, case_id, text)
    VALUES (${accountId}, ${caseId}, ${text})
    ON CONFLICT (account_id) DO UPDATE SET text = excluded.text, updated_at = now()`);
}

export async function deleteBrief(tx: Transaction, accountId: string): Promise<void> {
  await tx.execute(sql`DELETE FROM cases.family_brief WHERE account_id = ${accountId}`);
}
