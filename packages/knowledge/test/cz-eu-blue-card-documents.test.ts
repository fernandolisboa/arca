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
const reviewId = '2026-12-cz-documents';
const routeId = 'cz-eu-blue-card';

type Applies = boolean | 'unknown';

interface RawSnapshot {
  members: string[];
  people: {
    id: string;
    birthDate: string;
    residenceCountry?: string;
    citizenships: { acquired: string }[];
  }[];
  relationships: { kind: string; parent?: string; child?: string; people?: string[] }[];
}

async function checklist(
  caseId: string,
  adjust?: (snapshot: RawSnapshot) => void,
): Promise<Record<string, Record<string, Applies>>> {
  const review = sessionReviews.find(({ id }) => id === reviewId);
  if (review === undefined) throw new Error(`No review ${reviewId}`);
  const version = (await reviewedVersions(dirs, review)).find((found) => found.routeId === routeId);
  if (version === undefined) throw new Error(`No ${routeId} v6`);
  const cases = JSON.parse(
    await readFile(join(dirs.reviewsDir, reviewId, `${routeId}.6.cases.json`), 'utf8'),
  ) as { cases: { id: string; snapshot: RawSnapshot }[] };
  const raw = cases.cases.find(({ id }) => id === caseId)?.snapshot;
  if (raw === undefined) throw new Error(`No case ${caseId}`);
  adjust?.(raw);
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

const dependentDocumentIds = ['application', 'passport', 'photographs', 'accommodation'] as const;

/** Residence, a regulated job, another EU permit and what the office asks are not all recorded, so those read as may apply. */
describe('cz-eu-blue-card v6 documents by person and age (spec #519)', () => {
  it('the principal, the spouse, two children under 15 and a parent of 70', async () => {
    const lists = await checklist('brazilian-family-with-children-and-parents');
    expect(lists['p1']).toEqual({
      application: true,
      passport: true,
      photographs: true,
      accommodation: true,
      'criminal-record': true,
      'employment-contract': true,
      qualification: true,
      funds: 'unknown',
      'regulated-profession': 'unknown',
      'other-eu-blue-card': 'unknown',
      'travel-health-insurance': 'unknown',
      'other-criminal-records': 'unknown',
      'infection-measures': 'unknown',
    });
    for (const person of ['p2', 'p3', 'p5', 'p7']) {
      for (const id of dependentDocumentIds) expect(lists[person]?.[`${id}-dependent`]).toBe(true);
      expect(lists[person]?.['family-tie-dependent']).toBe(true);
      expect(lists[person]?.['family-income-dependent']).toBe(true);
    }
    for (const adult of ['p2', 'p7']) {
      expect(lists[adult]?.['criminal-record-dependent']).toBe(true);
      expect(lists[adult]?.['child-consent-dependent']).toBe(false);
      expect(lists[adult]?.['other-criminal-records-dependent']).toBe('unknown');
    }
    for (const child of ['p3', 'p5']) {
      expect(lists[child]?.['criminal-record-dependent']).toBe(false);
      expect(lists[child]?.['child-consent-dependent']).toBe('unknown');
      expect(lists[child]?.['other-criminal-records-dependent']).toBe(false);
    }
    expect(lists['p4']?.['passport-dependent']).toBe('unknown');
    expect(Object.keys(lists).sort()).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p7', 'p8']);
  }, 120_000);

  it('living in Brazil: travel insurance before the visa, no other EU permit', async () => {
    const lists = await checklist('brazilian-family-with-children-and-parents', (snapshot) => {
      for (const person of snapshot.people) person.residenceCountry = 'BR';
    });
    expect(lists['p1']?.['travel-health-insurance']).toBe(true);
    expect(lists['p1']?.['other-eu-blue-card']).toBe(false);
    expect(lists['p2']?.['travel-health-insurance-dependent']).toBe(true);
    expect(lists['p2']?.['other-eu-permit-dependent']).toBe(false);
  }, 120_000);

  it('living in Germany: the other Blue Card and permit may apply, insurance may not', async () => {
    const lists = await checklist('brazilian-family-with-children-and-parents', (snapshot) => {
      for (const person of snapshot.people) person.residenceCountry = 'DE';
    });
    expect(lists['p1']?.['other-eu-blue-card']).toBe('unknown');
    expect(lists['p1']?.['travel-health-insurance']).toBe('unknown');
    expect(lists['p2']?.['other-eu-permit-dependent']).toBe('unknown');
  }, 120_000);

  it('the age cut-offs: a criminal record from 15, a consent only under 18 (the possible adult child turns 18)', async () => {
    const lists = await checklist('brazilian-family-with-children-and-parents', (snapshot) => {
      for (const [id, birthDate] of [
        ['p3', '2011-10-01'],
        ['p4', '2008-10-01'],
      ] as const) {
        const person = snapshot.people.find((found) => found.id === id);
        if (person === undefined) throw new Error(`No ${id}`);
        person.birthDate = birthDate;
        for (const citizenship of person.citizenships) citizenship.acquired = birthDate;
      }
    });
    expect(lists['p3']?.['criminal-record-dependent']).toBe(true);
    expect(lists['p3']?.['child-consent-dependent']).toBe('unknown');
    expect(lists['p4']?.['child-consent-dependent']).toBe(false);
    expect(lists['p4']?.['criminal-record-dependent']).toBe('unknown');
  }, 120_000);
});
