import { createHash } from 'node:crypto';
import type { Transaction } from '@arca/db';
import {
  type FeudoImportPlan,
  type FeudoLink,
  type ImportingPerson,
  importedBalanceSchema,
  importedIncomeSchema,
  feudoIncomeCategories,
} from '@arca/domain';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

/*
 * The links between a person's finances and the Feudo summary lines they came from (ADR-0048).
 * Row-level security shows and writes only the identity's own person's links.
 */

const linkRow = z.discriminatedUnion('line', [
  z.object({
    line: z.literal('position'),
    reference: z.string(),
    assetId: z.uuid(),
    imported: importedBalanceSchema,
  }),
  z.object({
    line: z.literal('income'),
    reference: z.enum(feudoIncomeCategories),
    imported: importedIncomeSchema,
    adjusted: z.boolean(),
  }),
]);

export async function readFeudoLinks(tx: Transaction, personId: string): Promise<FeudoLink[]> {
  const { rows } = await tx.execute<Record<string, unknown>>(sql`
    SELECT line, reference, asset_id AS "assetId", imported, adjusted
      FROM cases.feudo_link WHERE person_id = ${personId} ORDER BY line, reference`);
  return rows.map((row) => linkRow.parse(row));
}

/**
 * A digest of what a summary is matched against, which a save must name so it never applies to
 * finances the preview did not show, such as after a save whose answer was lost.
 */
export function importRevision({ assets, incomes, links }: ImportingPerson): string {
  const held = [...assets].sort((left, right) => (left.id ?? '').localeCompare(right.id ?? ''));
  return createHash('sha256')
    .update(JSON.stringify([held, incomes ?? null, links]))
    .digest('base64url');
}

interface LinkWrite {
  readonly line: FeudoLink['line'];
  readonly reference: string;
  readonly assetId: string | null;
  readonly imported: FeudoLink['imported'];
  readonly adjusted: boolean;
}

async function saveLink(tx: Transaction, caseId: string, personId: string, link: LinkWrite) {
  await tx.execute(sql`
    INSERT INTO cases.feudo_link (case_id, person_id, line, reference, asset_id, imported, adjusted)
    VALUES (${caseId}, ${personId}, ${link.line}, ${link.reference}, ${link.assetId},
            ${JSON.stringify(link.imported)}::jsonb, ${link.adjusted})
    ON CONFLICT (person_id, line, reference) DO UPDATE
      SET asset_id = excluded.asset_id, imported = excluded.imported,
          adjusted = excluded.adjusted, updated_at = now()`);
}

/** Saves the plan's links; `added` holds the IDs of the assets it added, in the plan's order. */
export async function saveFeudoLinks(
  tx: Transaction,
  caseId: string,
  personId: string,
  { positionLinks, incomeLinks }: FeudoImportPlan,
  added: readonly string[],
) {
  let next = 0;
  for (const { reference, assetId: held, imported } of positionLinks) {
    const assetId = held ?? added[next++];
    if (assetId === undefined) throw new Error('An added asset has no ID');
    // An asset answers for one position: a line it was linked to before lets it go.
    await tx.execute(sql`
      DELETE FROM cases.feudo_link
       WHERE person_id = ${personId} AND asset_id = ${assetId} AND reference <> ${reference}`);
    await saveLink(tx, caseId, personId, {
      line: 'position',
      reference,
      assetId,
      imported,
      adjusted: false,
    });
  }
  for (const link of incomeLinks) {
    await saveLink(tx, caseId, personId, { ...link, assetId: null });
  }
}
