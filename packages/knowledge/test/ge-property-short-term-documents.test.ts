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

interface RawSnapshot {
  members: string[];
  people: { id: string; birthDate: string; citizenships: { acquired: string }[] }[];
  relationships: { kind: string; parent?: string; child?: string; people?: string[] }[];
}

async function checklist(
  caseId: string,
  adjust: (snapshot: RawSnapshot) => void = () => {},
): Promise<Record<string, Record<string, Applies>>> {
  const review = sessionReviews.find(({ id }) => id === reviewId);
  if (review === undefined) throw new Error(`No review ${reviewId}`);
  const version = (await reviewedVersions(dirs, review)).find((found) => found.routeId === routeId);
  if (version === undefined) throw new Error(`No ${routeId} v4`);
  const cases = JSON.parse(
    await readFile(join(dirs.reviewsDir, reviewId, `${routeId}.4.cases.json`), 'utf8'),
  ) as { cases: { id: string; snapshot: RawSnapshot }[] };
  const raw = cases.cases.find(({ id }) => id === caseId)?.snapshot;
  if (raw === undefined) throw new Error(`No case ${caseId}`);
  adjust(raw);
  const snapshot = caseSnapshotSchema.parse(raw);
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

const itemsForEveryMember = [
  'application-dependent',
  'passport-dependent',
  'lawful-stay-dependent',
  'owner-permit-dependent',
  'family-tie-dependent',
  'photograph-dependent',
  'fee-receipt-dependent',
] as const;

/** Who files for a minor and a baby's birthplace are not recorded, so those items read as may apply. */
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
      for (const id of itemsForEveryMember) expect(lists[person]?.[id]).toBe(true);
      expect(lists[person]?.['health-certificate-dependent']).toBe('unknown');
    }
    expect(lists['p2']?.['minor-consent-dependent']).toBe(false);
    expect(lists['p4']?.['minor-consent-dependent']).toBe(false);
    expect(lists['p3']?.['minor-consent-dependent']).toBe('unknown');
    expect(lists['p6']?.['minor-consent-dependent']).toBe('unknown');
    expect(Object.keys(lists).sort()).toEqual(['p1', 'p2', 'p3', 'p4', 'p6']);
  }, 120_000);

  it('a child under 1 may need no proof of lawful stay; an owner under 18 may need consent', async () => {
    const baby = await checklist('brazilian-family-property-funds-covered', (snapshot) => {
      const child = snapshot.people.find(({ id }) => id === 'p6');
      if (child === undefined) throw new Error('No p6');
      child.birthDate = '2026-03-01';
      for (const citizenship of child.citizenships) citizenship.acquired = '2026-03-01';
    });
    expect(baby['p6']?.['lawful-stay-dependent']).toBe('unknown');
    expect(baby['p3']?.['lawful-stay-dependent']).toBe(true);

    const minorOwner = await checklist('brazilian-family-property-funds-covered', (snapshot) => {
      snapshot.members = ['p1'];
      snapshot.relationships = [];
      snapshot.people = snapshot.people.filter(({ id }) => id === 'p1');
      const owner = snapshot.people[0];
      if (owner === undefined) throw new Error('No p1');
      owner.birthDate = '2010-01-01';
      for (const citizenship of owner.citizenships) citizenship.acquired = '2010-01-01';
    });
    expect(minorOwner['p1']?.['minor-consent']).toBe('unknown');
  }, 120_000);
});
