import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  caseSnapshotSchema,
  documentChecklist,
  fxTableSchema,
  parseCalendarDate,
} from '@arca/domain';
import { describe, expect, it } from 'vitest';
import { type ReviewDirs, reviewedVersions, sessionReviews } from '../scripts/session-review.ts';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const dirs: ReviewDirs = {
  dataDir: join(packageDir, 'data'),
  familiesDir: join(packageDir, '..', '..', 'eval', 'families'),
  reviewsDir: join(packageDir, 'reviews'),
};
const reviewId = '2026-12-ge-documents';
const routeId = 'ge-property-short-term';

type Applies = boolean | 'unknown';

async function checklist(caseId: string): Promise<Record<string, Record<string, Applies>>> {
  const review = sessionReviews.find(({ id }) => id === reviewId);
  if (review === undefined) throw new Error(`No review ${reviewId}`);
  const version = (await reviewedVersions(dirs, review)).find((found) => found.routeId === routeId);
  if (version === undefined) throw new Error(`No ${routeId} v4`);
  const cases = JSON.parse(
    await readFile(join(dirs.reviewsDir, reviewId, `${routeId}.4.cases.json`), 'utf8'),
  ) as { cases: { id: string; snapshot: unknown }[] };
  const snapshot = caseSnapshotSchema.parse(cases.cases.find(({ id }) => id === caseId)?.snapshot);
  const result = documentChecklist(snapshot, version.entry, 'p1', {
    rulesAsOf: parseCalendarDate('2026-10-01'),
    factsAsOf: parseCalendarDate('2026-10-01'),
    today: parseCalendarDate('2026-10-01'),
    fx: fxTableSchema.parse({ rates: [] }),
    engineCommit: 'test',
  });
  if (result.kind !== 'listed') throw new Error(result.kind);
  return Object.fromEntries(
    [result.principal, ...result.dependents].map(({ personId, items }) => [
      personId,
      Object.fromEntries(items.map(({ documentId, applies }) => [documentId, applies])),
    ]),
  );
}

const always = [
  'application-dependent',
  'passport-dependent',
  'lawful-stay-dependent',
  'owner-permit-dependent',
  'family-tie-dependent',
  'photograph-dependent',
  'fee-receipt-dependent',
] as const;

/**
 * The Agency's list for the owner and for the owner's spouse and children (art. 12^2 of the Rules
 * approved by Ordinance No 520): every family member hands in the same papers, a child of 1 or more
 * the proof of lawful stay for certain (one born in Georgia under 6 months needs none); a child under 18
 * filed for by a representative under a power of attorney needs the parents' consent, possible
 * since who files is not recorded; a health certificate only if the Agency asks for one.
 */
describe('ge-property-short-term v4 documents by person and age (spec #519)', () => {
  it('the owner, the spouse, an adult child and two minor children', async () => {
    const lists = await checklist('brazilian-family-property-funds-covered');
    expect(lists['p1']).toEqual({
      application: true,
      passport: true,
      'lawful-stay': true,
      'property-ownership': true,
      'property-valuation': true,
      photograph: true,
      'fee-receipt': true,
      'health-certificate': 'unknown',
      'minor-consent': false,
    });
    for (const person of ['p2', 'p3', 'p4', 'p6']) {
      for (const id of always) expect(lists[person]?.[id]).toBe(true);
      expect(lists[person]?.['health-certificate-dependent']).toBe('unknown');
    }
    expect(lists['p2']?.['minor-consent-dependent']).toBe(false);
    expect(lists['p4']?.['minor-consent-dependent']).toBe(false);
    expect(lists['p3']?.['minor-consent-dependent']).toBe('unknown');
    expect(lists['p6']?.['minor-consent-dependent']).toBe('unknown');
    expect(Object.keys(lists).sort()).toEqual(['p1', 'p2', 'p3', 'p4', 'p6']);
  }, 120_000);
});
