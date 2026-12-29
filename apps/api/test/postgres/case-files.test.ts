import { randomUUID } from 'node:crypto';
import {
  type FeudoConfirmation,
  type QuestionId,
  buildCaseSnapshot,
  feudoConfirmationSchema,
  feudoFiguresSchema,
  identityKey,
  parseCalendarDate,
  storedAssetSchema,
  storedProfileFactsSchema,
} from '@arca/domain';
import { withIdentity } from '@arca/db';
import { comparisonCatalog } from '@arca/knowledge';
import { routeCatalog, routeIds } from '@arca/knowledge/bundled';
import { CaseEvaluations } from '@arca/api-contract/routes';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLog } from '../../src/audit/log.js';
import { type CaseFiles, type CaseWritten, createCaseFiles } from '../../src/case/case-files.js';
import { readCase } from '../../src/case/view.js';
import { createRuleReportReview } from '../../src/knowledge/reports.js';
import { authTestDatabase, type AuthTestDatabase } from './auth-database.js';

// The case API's service on the real migrations, as app_api (spec 0007, R1 to R3). Synthetic
// people and amounts only.
let testDatabase: AuthTestDatabase;
let files: CaseFiles;

/** Every bundled version active, so each route evaluates. */
const activeStates = new Map(
  routeIds.flatMap((routeId) =>
    routeCatalog.identities(routeId).map((identity) => [identityKey(identity), 'active' as const]),
  ),
);

beforeAll(async () => {
  testDatabase = await authTestDatabase();
  files = createCaseFiles({
    db: () => testDatabase.apiDb,
    audit: auditLog(testDatabase.auditDb),
    today: () => new Date('2026-11-06T12:00:00Z'),
    countries: { countries: ['BR', 'PT', 'US'], formerCountries: ['YUCS'] },
    occupations: ['2211', '2512'],
    studyFields: ['0613', '0912'],
    evaluation: {
      rules: () => Promise.resolve({ catalog: routeCatalog, routeIds }),
      comparisons: comparisonCatalog,
      states: () => Promise.resolve(activeStates),
      today: () => parseCalendarDate('2026-11-06'),
      engineCommit: 'test',
      texts: (routeId, english) => (routeId === 'pt-d7' ? `Tradução: ${english}` : undefined),
    },
  });
});

afterAll(async () => {
  await testDatabase.drop();
});

const admin = async <Row extends object>(statement: string, values: unknown[] = []) =>
  (await testDatabase.asAdmin((client) => client.query<Row>(statement, values))).rows;

async function account() {
  const accountId = randomUUID();
  await admin(`INSERT INTO auth.user (id, name, email) VALUES ($1, '', $2)`, [
    accountId,
    `${accountId}@example.com`,
  ]);
  return accountId;
}

/** The view of a write that must succeed. */
function viewOf(written: CaseWritten) {
  if (!written.ok) throw new Error(`refused: ${written.reason}`);
  return written.view;
}

const refusal = (written: CaseWritten) => (written.ok ? 'written' : written.reason);

/** The link a confirmed invite leaves between two accounts. */
const link = (inviter: string, invitee: string) =>
  admin(`INSERT INTO account.link (inviter_id, invitee_id) VALUES ($1, $2)`, [inviter, invitee]);

/** Adds a linked account to the inviter's case as a new person, and answers that person. */
async function join(inviter: string, accountId: string, displayName: string) {
  await link(inviter, accountId);
  const joined = viewOf(await files.addMember(inviter, { accountId, displayName }));
  const person = joined.people.find((row) => row.accountId === accountId);
  if (person === undefined) throw new Error('no person');
  return person.id;
}

/** Alice's case with Bruno as a member, and a child Alice keeps. */
async function family() {
  const alice = await account();
  const bruno = await account();
  const created = viewOf(await files.create(alice, 'Alice'));
  const brunoPerson = await join(alice, bruno, 'Bruno');
  const withChild = viewOf(
    await files.addPerson(alice, { displayName: 'Criança', caseMember: true }),
  );
  const child = withChild.people.find((person) => person.displayName === 'Criança');
  if (child === undefined) throw new Error('no child');
  return {
    caseId: created.caseId,
    alice,
    bruno,
    people: { alice: created.me, bruno: brunoPerson, child: child.id },
  };
}

const events = (accountId: string) =>
  admin<{ code: string; details: Record<string, string> }>(
    `SELECT code, details FROM audit.event WHERE subject_account_id = $1 ORDER BY time, id`,
    [accountId],
  );

const house = storedAssetSchema.parse({
  kind: 'real_estate',
  value: { amount: 50000000, currency: 'BRL' },
  valuedAt: '2026-01-10',
});

describe('creating a case (spec 0007, R2)', () => {
  it('makes the account its first member, with its own person, once', async () => {
    const alice = await account();
    expect(await files.view(alice)).toBeNull();
    const view = viewOf(await files.create(alice, 'Alice'));
    expect(view.people).toEqual([
      {
        id: view.me,
        displayName: 'Alice',
        caseMember: true,
        accountId: alice,
        keptByMe: true,
        profile: null,
        finances: null,
        shares: { profile: [], finances: [], checklist: [] },
        sharedWithMe: [],
        proposalsWaiting: 0,
      },
    ]);
    expect(refusal(await files.create(alice, 'Alice again'))).toBe('case_exists');
    expect(await events(alice)).toEqual([
      { code: 'case_created', details: { caseId: view.caseId } },
    ]);
  });

  it('creates one case when the same account asks twice at once', async () => {
    const alice = await account();
    const outcomes = await Promise.all([
      files.create(alice, 'Alice'),
      files.create(alice, 'Alice'),
    ]);
    expect(outcomes.map(refusal).sort()).toEqual(['case_exists', 'written']);
    expect(await admin(`SELECT FROM cases.case_file`)).toHaveLength(
      (await admin(`SELECT DISTINCT case_id FROM cases.member`)).length,
    );
  });

  it('refuses writes outside a case', async () => {
    const stranger = await account();
    expect(refusal(await files.addPerson(stranger, { displayName: 'X', caseMember: false }))).toBe(
      'not_found',
    );
    expect(await files.leave(stranger)).toBe('not_found');
  });
});

describe('joining after an invite (spec 0007, R2)', () => {
  it('adds a linked account in no case as a new person, and a retry changes nothing', async () => {
    const alice = await account();
    const carla = await account();
    const dora = await account();
    const { caseId } = viewOf(await files.create(alice, 'Alice'));
    const add = (accountId: string, displayName: string) =>
      files.addMember(alice, { accountId, displayName });
    expect(refusal(await add(carla, 'Carla'))).toBe('not_found');
    await link(alice, carla);
    const joined = viewOf(await add(carla, 'Carla'));
    expect(joined.people.find(({ accountId }) => accountId === carla)).toMatchObject({
      displayName: 'Carla',
      caseMember: true,
      keptByMe: false,
    });
    expect(viewOf(await add(carla, 'Carla de novo'))).toEqual(joined);
    const carlaView = await files.view(carla);
    expect(carlaView?.caseId).toBe(caseId);
    expect(carlaView?.people.find(({ id }) => id === carlaView.me)?.keptByMe).toBe(true);
    expect(await events(carla)).toEqual([
      { code: 'member_joined', details: { caseId, accountId: carla } },
    ]);
    // A link the other account's invite made counts the same.
    await link(dora, alice);
    viewOf(await add(dora, 'Dora'));
    expect(await events(alice)).toEqual([
      { code: 'case_created', details: { caseId } },
      { code: 'member_joined', details: { caseId, accountId: carla } },
      { code: 'member_joined', details: { caseId, accountId: dora } },
    ]);
  });

  it('refuses an account in another case and a person kept by someone else', async () => {
    const { alice, bruno, people } = await family();
    const erin = await account();
    viewOf(await files.create(erin, 'Erin'));
    await link(alice, erin);
    expect(refusal(await files.addMember(alice, { accountId: erin, displayName: 'Erin' }))).toBe(
      'case_exists',
    );
    const frank = await account();
    await link(bruno, frank);
    for (const personId of [people.child, people.alice, randomUUID()]) {
      expect(refusal(await files.addMember(bruno, { accountId: frank, personId }))).toBe(
        'not_found',
      );
    }
    // Alice keeps her own person, but it has an account.
    await link(alice, frank);
    expect(
      refusal(await files.addMember(alice, { accountId: frank, personId: people.alice })),
    ).toBe('not_found');
    expect(refusal(await files.addMember(alice, { accountId: alice, displayName: 'Eu' }))).toBe(
      'written',
    );
    expect(await files.view(frank)).toBeNull();
  });

  it('lets the new account take over a person the inviter keeps, dropping its shares', async () => {
    const { alice, bruno } = await family();
    const added = viewOf(await files.addPerson(alice, { displayName: 'Mãe', caseMember: false }));
    const mother = added.people.find(({ displayName }) => displayName === 'Mãe')?.id ?? '';
    viewOf(
      await files.writeProfile(alice, {
        personId: mother,
        facts: storedProfileFactsSchema.parse({ studying: false }),
        dependsOn: null,
      }),
    );
    viewOf(
      await files.replaceShares(alice, {
        personId: mother,
        profile: [bruno],
        finances: [],
        checklist: [],
      }),
    );
    const gina = await account();
    await link(alice, gina);
    const joined = viewOf(await files.addMember(alice, { accountId: gina, personId: mother }));
    expect(joined.people).toHaveLength(added.people.length);
    expect(joined.people.find(({ id }) => id === mother)).toMatchObject({
      accountId: gina,
      caseMember: true,
      keptByMe: false,
      profile: null,
    });
    expect((await files.view(gina))?.people.find(({ id }) => id === mother)).toMatchObject({
      keptByMe: true,
      profile: { facts: { studying: false } },
      shares: { profile: [], finances: [], checklist: [] },
    });
    expect((await files.view(bruno))?.people.find(({ id }) => id === mother)?.profile).toBeNull();
  });

  it('adds an account to one case when two members ask at once', async () => {
    const alice = await account();
    const hana = await account();
    const ivan = await account();
    viewOf(await files.create(alice, 'Alice'));
    viewOf(await files.create(hana, 'Hana'));
    await link(alice, ivan);
    await link(hana, ivan);
    const raced = await Promise.all([
      files.addMember(alice, { accountId: ivan, displayName: 'Ivan' }),
      files.addMember(hana, { accountId: ivan, displayName: 'Ivan' }),
    ]);
    expect(raced.map(refusal).sort()).toEqual(['case_exists', 'written']);
    expect(await admin(`SELECT FROM cases.person WHERE account_id = $1`, [ivan])).toHaveLength(1);
  });

  it('holds 30 members, though a member taking over their own person needs no new place', async () => {
    const { caseId, alice } = await family();
    await admin(
      `INSERT INTO cases.person (case_id, keeper_account_id, display_name, case_member)
       SELECT $1, $2, 'Parente ' || n, true FROM generate_series(1, 27) AS n`,
      [caseId, alice],
    );
    const julia = await account();
    await link(alice, julia);
    expect(refusal(await files.addMember(alice, { accountId: julia, displayName: 'Júlia' }))).toBe(
      'case_limit',
    );
    const [relative] = await admin<{ id: string }>(
      `SELECT id FROM cases.person WHERE case_id = $1 AND display_name = 'Parente 1'`,
      [caseId],
    );
    expect(
      refusal(await files.addMember(alice, { accountId: julia, personId: relative?.id ?? '' })),
    ).toBe('written');
  });
});

describe('people', () => {
  it('lets the keeper add, rename and remove people without an account, never a member’s own', async () => {
    const { alice, bruno, people } = await family();
    const renamed = viewOf(
      await files.updatePerson(alice, {
        personId: people.child,
        displayName: 'Filha',
        caseMember: true,
      }),
    );
    expect(renamed.people.find((person) => person.id === people.child)?.displayName).toBe('Filha');
    expect(
      refusal(
        await files.updatePerson(bruno, {
          personId: people.child,
          displayName: 'Outro nome',
          caseMember: true,
        }),
      ),
    ).toBe('not_found');
    expect(
      refusal(
        await files.updatePerson(alice, {
          personId: people.alice,
          displayName: 'Alice',
          caseMember: false,
        }),
      ),
    ).toBe('case_invalid');
    expect(refusal(await files.removePerson(alice, people.alice))).toBe('not_found');
    expect(refusal(await files.removePerson(bruno, people.child))).toBe('not_found');
    const removed = viewOf(await files.removePerson(alice, people.child));
    expect(removed.people.map(({ id }) => id).sort()).toEqual([people.alice, people.bruno].sort());
    expect((await events(alice)).map(({ code }) => code)).toEqual([
      'case_created',
      'member_joined',
      'person_added',
      'person_removed',
    ]);
  });

  it('holds 60 people and 30 members per case, also against concurrent writes', async () => {
    const { caseId, alice } = await family();
    // Three people so far; fill up to 59 directly, then race for the last place.
    await admin(
      `INSERT INTO cases.person (case_id, keeper_account_id, display_name, case_member)
       SELECT $1, $2, 'Parente ' || n, n <= 26 FROM generate_series(1, 56) AS n`,
      [caseId, alice],
    );
    const raced = await Promise.all([
      files.addPerson(alice, { displayName: 'Primo', caseMember: true }),
      files.addPerson(alice, { displayName: 'Prima', caseMember: true }),
    ]);
    expect(raced.map(refusal).sort()).toEqual(['case_limit', 'written']);
    const view = await files.view(alice);
    expect(view?.people).toHaveLength(60);
    expect(view?.people.filter((person) => person.caseMember)).toHaveLength(30);
    expect(refusal(await files.addPerson(alice, { displayName: 'Tio', caseMember: false }))).toBe(
      'case_limit',
    );
  });
});

describe('profiles, finances and shares', () => {
  it('keeps dependence unknown until answered, and only names people of the case', async () => {
    const { alice, people } = await family();
    const profile = (dependsOn: string[] | null) =>
      files.writeProfile(alice, {
        personId: people.child,
        facts: storedProfileFactsSchema.parse({ birthDate: '2015-03', studying: true }),
        dependsOn,
      });
    const unknown = viewOf(await profile(null));
    expect(unknown.people.find(({ id }) => id === people.child)?.profile).toEqual({
      facts: { birthDate: '2015-03', studying: true },
      dependsOn: null,
    });
    const answered = viewOf(await profile([people.alice, people.bruno]));
    expect(answered.people.find(({ id }) => id === people.child)?.profile?.dependsOn).toEqual(
      [people.alice, people.bruno].sort(),
    );
    expect(viewOf(await profile([])).people.find(({ id }) => id === people.child)?.profile).toEqual(
      { facts: { birthDate: '2015-03', studying: true }, dependsOn: [] },
    );
    for (const wrong of [[people.child], [people.alice, people.alice], [randomUUID()]]) {
      expect(refusal(await profile(wrong))).toBe('case_invalid');
    }
  });

  it('shows a profile and finances only to the keeper and the members it shares them with', async () => {
    const { alice, bruno, people } = await family();
    await files.writeProfile(alice, {
      personId: people.child,
      facts: { studying: true },
      dependsOn: [],
    });
    await files.writeFinances(alice, {
      personId: people.alice,
      incomes: [
        { kind: 'active', monthly: { amount: 900000, currency: 'BRL' }, sourceCountry: 'BR' },
      ],
      assetsRecordedInFull: true,
    });
    const seenBy = async (accountId: string, personId: string) =>
      (await files.view(accountId))?.people.find(({ id }) => id === personId);
    expect((await seenBy(bruno, people.child))?.profile).toBeNull();
    expect((await seenBy(bruno, people.alice))?.finances).toBeNull();
    expect((await seenBy(bruno, people.alice))?.shares).toBeNull();

    viewOf(
      await files.replaceShares(alice, {
        personId: people.child,
        profile: [bruno],
        finances: [],
        checklist: [],
      }),
    );
    expect((await seenBy(bruno, people.child))?.profile?.facts).toEqual({ studying: true });
    expect((await seenBy(bruno, people.child))?.sharedWithMe).toEqual(['profile']);
    const carla = await account();
    await join(alice, carla, 'Carla');
    expect((await seenBy(carla, people.child))?.profile).toBeNull();
    expect((await seenBy(carla, people.child))?.shares).toBeNull();
    expect((await seenBy(carla, people.child))?.sharedWithMe).toEqual([]);
    expect((await seenBy(alice, people.child))?.sharedWithMe).toEqual([]);
    expect((await seenBy(alice, people.child))?.shares).toEqual({
      profile: [bruno],
      finances: [],
      checklist: [],
    });
    viewOf(
      await files.replaceShares(alice, {
        personId: people.child,
        profile: [],
        finances: [],
        checklist: [],
      }),
    );
    expect((await seenBy(bruno, people.child))?.profile).toBeNull();
    expect((await seenBy(bruno, people.child))?.sharedWithMe).toEqual([]);

    for (const grantees of [[alice], [randomUUID()]]) {
      expect(
        refusal(
          await files.replaceShares(alice, {
            personId: people.child,
            profile: grantees,
            finances: [],
            checklist: [],
          }),
        ),
      ).toBe('case_invalid');
    }
    expect(
      refusal(
        await files.replaceShares(bruno, {
          personId: people.child,
          profile: [bruno],
          finances: [],
          checklist: [],
        }),
      ),
    ).toBe('not_found');
    expect((await events(alice)).filter(({ code }) => code.startsWith('share_'))).toEqual([
      {
        code: 'share_granted',
        details: { personId: people.child, accountId: bruno, scope: 'profile' },
      },
      {
        code: 'share_revoked',
        details: { personId: people.child, accountId: bruno, scope: 'profile' },
      },
    ]);
  });

  it('hands a person over to another member, dropping their shares', async () => {
    const { alice, bruno, people } = await family();
    await files.replaceShares(alice, {
      personId: people.child,
      profile: [bruno],
      finances: [bruno],
      checklist: [],
    });
    expect(refusal(await files.handOver(bruno, { personId: people.child, accountId: bruno }))).toBe(
      'not_found',
    );
    expect(refusal(await files.handOver(alice, { personId: people.alice, accountId: bruno }))).toBe(
      'not_found',
    );
    expect(
      refusal(await files.handOver(alice, { personId: people.child, accountId: randomUUID() })),
    ).toBe('not_found');
    const handed = viewOf(
      await files.handOver(alice, { personId: people.child, accountId: bruno }),
    );
    expect(handed.people.find(({ id }) => id === people.child)?.keptByMe).toBe(false);
    const brunoView = await files.view(bruno);
    expect(brunoView?.people.find(({ id }) => id === people.child)).toMatchObject({
      keptByMe: true,
      shares: { profile: [], finances: [], checklist: [] },
    });
    expect((await events(alice)).at(-1)).toEqual({
      code: 'person_handed_over',
      details: { personId: people.child, accountId: bruno },
    });
  });
});

describe('relationships', () => {
  it('adds edges a keeper of either person writes, and refuses cycles and repeats', async () => {
    const { alice, bruno, people } = await family();
    const parent = (from: string, to: string) =>
      ({ kind: 'parent', from, to, details: {} }) as const;
    const added = viewOf(await files.addRelationship(alice, parent(people.alice, people.child)));
    expect(
      added.relationships.map(({ editable, relationship }) => ({ editable, relationship })),
    ).toEqual([{ editable: true, relationship: parent(people.alice, people.child) }]);
    expect((await files.view(bruno))?.relationships[0]?.editable).toBe(false);
    viewOf(
      await files.addRelationship(bruno, {
        kind: 'spouse',
        from: people.alice,
        to: people.bruno,
        details: {},
      }),
    );
    expect(refusal(await files.addRelationship(alice, parent(people.alice, people.child)))).toBe(
      'case_invalid',
    );
    expect(refusal(await files.addRelationship(alice, parent(people.child, people.alice)))).toBe(
      'case_invalid',
    );
    expect(refusal(await files.addRelationship(alice, parent(people.alice, randomUUID())))).toBe(
      'not_found',
    );
    const other = await account();
    viewOf(await files.create(other, 'Outra família'));
    expect(refusal(await files.addRelationship(other, parent(people.alice, people.child)))).toBe(
      'not_found',
    );
    const relationshipId = added.relationships[0]?.id ?? '';
    expect(refusal(await files.removeRelationship(other, relationshipId))).toBe('not_found');
    expect(
      viewOf(await files.removeRelationship(alice, relationshipId)).relationships,
    ).toHaveLength(1);
  });

  it('holds 200 relationships per case', async () => {
    const { caseId, alice, people } = await family();
    await admin(
      `INSERT INTO cases.relationship (case_id, kind, from_person_id, to_person_id, details)
       SELECT $1, 'partner', $2, $3, jsonb_build_object('start', (2000 + n)::text)
         FROM generate_series(1, 200) AS n`,
      [caseId, people.alice, people.bruno],
    );
    expect(
      refusal(
        await files.addRelationship(alice, {
          kind: 'parent',
          from: people.alice,
          to: people.child,
          details: {},
        }),
      ),
    ).toBe('case_limit');
  });
});

describe('assets and owners', () => {
  it('adds an asset with its owner, names a pending co-owner, and counts only what each sees', async () => {
    const { alice, bruno, people } = await family();
    const added = viewOf(
      await files.addAsset(alice, { personId: people.alice, share: '0.5', asset: house }),
    );
    const assetId = added.assets[0]?.id ?? '';
    expect(added.assets).toEqual([
      {
        id: assetId,
        editable: true,
        asset: house,
        owners: [{ personId: people.alice, share: '0.500000', confirmed: true }],
      },
    ]);
    expect((await files.view(bruno))?.assets).toEqual([]);

    viewOf(await files.setOwner(alice, { assetId, personId: people.bruno, share: '0.5' }));
    const pending = await files.view(bruno);
    expect(pending?.assets[0]).toMatchObject({
      editable: false,
      owners: [{ personId: people.bruno, share: '0.500000', confirmed: false }],
    });
    expect(
      refusal(await files.setOwner(alice, { assetId, personId: people.child, share: '0.1' })),
    ).toBe('case_limit');
    expect(
      refusal(await files.setOwner(alice, { assetId, personId: people.bruno, share: '0.4' })),
    ).toBe('not_found');
    expect(refusal(await files.updateAsset(bruno, { assetId, asset: house }))).toBe('not_found');

    const confirmed = viewOf(await files.confirmOwner(bruno, { assetId, personId: people.bruno }));
    expect(confirmed.assets[0]?.editable).toBe(true);
    const snapshotFor = (accountId: string) =>
      withIdentity(testDatabase.apiDb, { accountId }, async (tx) => {
        const rows = await readCase(tx, accountId);
        if (rows === undefined) throw new Error('no case');
        return buildCaseSnapshot(rows, parseCalendarDate('2026-11-06')).snapshot.assets;
      });
    expect((await snapshotFor(bruno)).map(({ owners }) => owners)).toEqual([
      [{ person: 'p2', share: '0.500000' }],
    ]);
    expect((await snapshotFor(alice)).map(({ owners }) => owners)).toEqual([
      [{ person: 'p1', share: '0.500000' }],
    ]);

    viewOf(await files.removeOwner(alice, { assetId, personId: people.alice }));
    expect((await files.view(alice))?.assets).toEqual([]);
    viewOf(await files.removeOwner(bruno, { assetId, personId: people.bruno }));
    expect(await admin(`SELECT FROM cases.asset WHERE id = $1`, [assetId])).toEqual([]);
  });

  it('holds 100 assets per case and shares adding up to 1 against concurrent writes', async () => {
    const { caseId, alice, people } = await family();
    const asset = viewOf(
      await files.addAsset(alice, { personId: people.alice, share: '0.2', asset: house }),
    ).assets[0];
    const raced = await Promise.all([
      files.setOwner(alice, { assetId: asset?.id ?? '', personId: people.child, share: '0.5' }),
      files.setOwner(alice, { assetId: asset?.id ?? '', personId: people.bruno, share: '0.5' }),
    ]);
    expect(raced.map(refusal).sort()).toEqual(['case_limit', 'written']);
    await admin(
      `INSERT INTO cases.asset (case_id, kind, value_amount, value_currency, valued_at)
       SELECT $1, 'cash', n, 'BRL', '2026-01-01' FROM generate_series(1, 99) AS n`,
      [caseId],
    );
    expect(
      refusal(await files.addAsset(alice, { personId: people.alice, share: '1', asset: house })),
    ).toBe('case_limit');
  });
});

describe('guided questions (spec 0007, R4)', () => {
  const answersOf = async (accountId: string, personId: string) => {
    const questions = await files.questions(accountId);
    const person = questions?.people.find((entry) => entry.personId === personId);
    return new Map(
      person?.steps.flatMap(({ questions: asked }) => asked.map((q) => [q.id, q] as const)),
    );
  };

  it('lists the questions of every person of the case, in flow order', async () => {
    const { alice, bruno, people } = await family();
    const questions = await files.questions(alice);
    expect(questions?.people.map(({ personId, kept }) => [personId, kept])).toEqual([
      [people.alice, true],
      [people.bruno, false],
      [people.child, true],
    ]);
    expect(questions?.people[0]?.steps.map(({ id }) => id)).toEqual([
      'basics',
      'studies',
      'work',
      'finances',
      'history',
      'family',
    ]);
    expect(questions?.countries).toEqual(['BR', 'PT', 'US']);
    expect(
      (await files.questions(bruno))?.people.flatMap(({ personId, kept }) =>
        kept ? [personId] : [],
      ),
    ).toEqual([people.bruno]);
    expect(await files.questions(await account())).toBeNull();
  });

  it('saves a step, reads it back, and takes "Não sei" as unknown', async () => {
    const { alice, people } = await family();
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.child,
        answers: [
          { questionId: 'birthDate', answer: '2015-03' },
          { questionId: 'citizenships', answer: [{ country: 'BR', basis: 'birth' }] },
          { questionId: 'dependsOn', answer: [people.alice] },
          {
            questionId: 'incomes',
            answer: [
              {
                kind: 'passive',
                monthly: { amount: '120.5', currency: 'BRL' },
                sourceCountry: 'BR',
              },
            ],
          },
        ],
      }),
    );
    const answered = await answersOf(alice, people.child);
    expect(answered.get('birthDate')?.answer).toBe('2015-03');
    expect(answered.get('dependsOn')?.answer).toEqual([people.alice]);
    expect(answered.get('incomes')?.answer).toEqual([
      { kind: 'passive', monthly: { amount: '120.5', currency: 'BRL' }, sourceCountry: 'BR' },
    ]);
    expect(answered.get('studying')?.answer).toBeUndefined();
    const view = viewOf(
      await files.answerQuestions(alice, {
        personId: people.child,
        answers: [{ questionId: 'birthDate', answer: null }],
      }),
    );
    expect(view.people.find(({ id }) => id === people.child)?.profile?.facts).toEqual({
      citizenships: [{ country: 'BR', basis: 'birth' }],
    });
    expect(view.people.find(({ id }) => id === people.child)?.finances?.incomes).toEqual([
      { kind: 'passive', monthly: { amount: 12050, currency: 'BRL' }, sourceCountry: 'BR' },
    ]);
  });

  it('marks the children recorded in full only on yes, naming them', async () => {
    const { alice, people } = await family();
    viewOf(
      await files.addRelationship(alice, {
        kind: 'parent',
        from: people.alice,
        to: people.child,
        details: {},
      }),
    );
    expect((await answersOf(alice, people.alice)).get('allChildren')?.related).toEqual([
      people.child,
    ]);
    const view = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [
          { questionId: 'allChildren', answer: true },
          { questionId: 'allSpouses', answer: false },
        ],
      }),
    );
    expect(
      view.people.find(({ id }) => id === people.alice)?.profile?.facts.recordedInFull,
    ).toEqual(['children']);
  });

  it("leaves a small child's union questions for later until they are answered", async () => {
    const { alice, people } = await family();
    const later = async () =>
      [...(await answersOf(alice, people.child)).values()].flatMap((question) =>
        question.later === true ? [question.id] : [],
      );
    const answer = (questionId: QuestionId, value: unknown) =>
      files.answerQuestions(alice, {
        personId: people.child,
        answers: [{ questionId, answer: value }],
      });
    viewOf(await answer('birthDate', '2018'));
    expect(await later()).toEqual(['allSpouses', 'allPartners', 'allChildren']);
    viewOf(await answer('allSpouses', true));
    expect(await later()).toEqual(['allPartners', 'allChildren']);
    viewOf(await answer('birthDate', '1990'));
    expect(await later()).toEqual([]);
  });

  it('tells nobody a child is small without a share of the profile', async () => {
    const { alice, bruno, people } = await family();
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.child,
        answers: [{ questionId: 'birthDate', answer: '2018' }],
      }),
    );
    const seen = async (accountId: string) => ({
      flagged: [...(await answersOf(accountId, people.child)).values()].filter(
        ({ later }) => later === true,
      ).length,
      left: CaseEvaluations.parse(await files.evaluations(accountId)).laterQuestions.filter(
        ({ personId }) => personId === people.child,
      ).length,
    });
    expect(await seen(alice)).toEqual({ flagged: 3, left: 3 });
    expect(await seen(bruno)).toEqual({ flagged: 0, left: 0 });
  });

  it('tells nobody a child is an adult without a share of the profile', async () => {
    const { alice, bruno, people } = await family();
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.child,
        answers: [{ questionId: 'birthDate', answer: '1990' }],
      }),
    );
    const added = viewOf(
      await files.addRelationship(bruno, {
        kind: 'parent',
        from: people.bruno,
        to: people.child,
        details: {},
      }),
    );
    const link = added.relationships[0]?.id;
    const withoutCustody = async () =>
      (await answersOf(bruno, people.bruno)).get('relationships')?.withoutCustody;
    expect(await withoutCustody()).toBeUndefined();
    viewOf(
      await files.replaceShares(alice, {
        personId: people.child,
        profile: [bruno],
        finances: [],
        checklist: [],
      }),
    );
    expect(await withoutCustody()).toEqual([link]);
  });

  it('adds, changes and drops the assets a person holds, and edits relationship details', async () => {
    const { alice, people } = await family();
    viewOf(
      await files.addRelationship(alice, {
        kind: 'parent',
        from: people.alice,
        to: people.child,
        details: {},
      }),
    );
    const cash = {
      kind: 'cash',
      value: { amount: '1000', currency: 'BRL' },
      valuedAt: '2026-11-01',
    };
    const added = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [{ questionId: 'assets', answer: [{ ...cash, share: '1' }] }],
      }),
    );
    expect(added.assets.map(({ asset }) => asset.value)).toEqual([
      { amount: 100000, currency: 'BRL' },
    ]);
    const [held] = (await answersOf(alice, people.alice)).get('assets')?.answer as {
      id: string;
    }[];
    const [relationship] = (await answersOf(alice, people.alice)).get('relationships')
      ?.answer as Record<string, unknown>[];
    const changed = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [
          {
            questionId: 'assets',
            answer: [
              { ...cash, id: held?.id, value: { amount: '2000', currency: 'BRL' }, share: '1' },
            ],
          },
          {
            questionId: 'relationships',
            answer: [{ ...relationship, parentKind: 'adoptive', start: '2016' }],
          },
        ],
      }),
    );
    expect(changed.assets.map(({ id, asset }) => [id, asset.value.amount])).toEqual([
      [held?.id, 200000],
    ]);
    expect(changed.relationships[0]?.relationship.details).toEqual({
      parentKind: 'adoptive',
      start: '2016',
    });
    const unnamed = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [{ questionId: 'assets', answer: [] }],
      }),
    );
    expect(unnamed.assets.map(({ id }) => id)).toEqual([held?.id]);
    const dropped = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [{ questionId: 'assets', answer: [{ id: held?.id, dropped: true }] }],
      }),
    );
    expect(dropped.assets).toEqual([]);
  });

  it("drops only the person's own share of a co-owned asset, within the shares left", async () => {
    const { alice, bruno, people } = await family();
    const added = viewOf(
      await files.addAsset(alice, { personId: people.alice, share: '0.5', asset: house }),
    );
    const assetId = added.assets[0]?.id ?? '';
    viewOf(await files.setOwner(alice, { assetId, personId: people.bruno, share: '0.5' }));
    viewOf(await files.confirmOwner(bruno, { assetId, personId: people.bruno }));
    const held = (await answersOf(alice, people.alice)).get('assets')?.answer as Record<
      string,
      unknown
    >[];
    expect(held.map(({ id, share }) => [id, share])).toEqual([[assetId, '0.500000']]);
    expect(
      refusal(
        await files.answerQuestions(alice, {
          personId: people.alice,
          answers: [{ questionId: 'assets', answer: [{ ...held[0], share: '0.75' }] }],
        }),
      ),
    ).toBe('case_limit');
    const dropped = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [{ questionId: 'assets', answer: [{ id: assetId, dropped: true }] }],
      }),
    );
    expect(dropped.assets).toEqual([]);
    expect((await files.view(bruno))?.assets[0]?.owners).toEqual([
      { personId: people.bruno, share: '0.500000', confirmed: true },
    ]);
  });

  it('refuses answers that do not fit, and people outside the case', async () => {
    const { alice, people } = await family();
    const answer = async (personId: string, questionId: 'residenceCountry', value: unknown) =>
      refusal(
        await files.answerQuestions(alice, { personId, answers: [{ questionId, answer: value }] }),
      );
    expect(await answer(people.alice, 'residenceCountry', 'IT')).toBe('case_invalid');
    expect(await answer(randomUUID(), 'residenceCountry', 'BR')).toBe('not_found');
    expect(
      refusal(
        await files.answerQuestions(alice, {
          personId: people.alice,
          answers: [{ questionId: 'dependsOn', answer: [people.alice] }],
        }),
      ),
    ).toBe('case_invalid');
  });
});

describe('answers for another person (ADR-0045)', () => {
  const questionOf = async (accountId: string, personId: string, questionId: QuestionId) =>
    (await files.questions(accountId))?.people
      .find((entry) => entry.personId === personId)
      ?.steps.flatMap(({ questions }) => questions)
      .find(({ id }) => id === questionId);
  const proposals = (personId: string) =>
    admin<{ question_id: string; author_account_id: string; status: string }>(
      `SELECT question_id, author_account_id, status FROM cases.answer_proposal
        WHERE person_id = $1 ORDER BY question_id, author_account_id`,
      [personId],
    );
  const asked = (evaluated: CaseEvaluations, personId: string) =>
    evaluated.questions.filter((question) => question.personId === personId);
  const anyId = expect.any(String) as string;
  const openProposal = { id: anyId, status: 'open' };

  it('counts a member’s answer for a person they do not keep until the keeper answers', async () => {
    const { alice, bruno, people } = await family();
    const before = CaseEvaluations.parse(await files.evaluations(bruno));
    expect(asked(before, people.bruno).map(({ question }) => question)).toContain('birthDate');
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [
          { questionId: 'birthDate', answer: '1984-02' },
          { questionId: 'residenceCountry', answer: 'BR' },
        ],
      }),
    );
    // Bruno keeps himself: the answers count for him, marked as Alice's.
    expect(await questionOf(bruno, people.bruno, 'birthDate')).toEqual({
      id: 'birthDate',
      answer: '1984-02',
      answeredBy: people.alice,
    });
    const after = CaseEvaluations.parse(await files.evaluations(bruno));
    expect(asked(after, people.bruno).map(({ question }) => question)).not.toContain('birthDate');
    const played = await files.playback(bruno);
    expect(JSON.stringify(played)).toContain('1984-02');
    // Alice sees only what she wrote; Bruno shared nothing with her.
    const forAlice = (await files.questions(alice))?.people.find(
      ({ personId }) => personId === people.bruno,
    );
    expect(forAlice?.kept).toBe(false);
    expect(
      forAlice?.steps
        .flatMap(({ questions }) => questions)
        .filter(({ answer }) => answer !== undefined),
    ).toEqual([
      { id: 'birthDate', answer: '1984-02', answeredBy: people.alice, proposal: openProposal },
      { id: 'residenceCountry', answer: 'BR', answeredBy: people.alice, proposal: openProposal },
    ]);
    expect(forAlice?.steps.flatMap(({ questions }) => questions).map(({ id }) => id)).not.toContain(
      'assets',
    );

    // Bruno saves the birth date unchanged and another residence country: the first is his now.
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.bruno,
        answers: [
          { questionId: 'birthDate', answer: '1984-02' },
          { questionId: 'residenceCountry', answer: 'PT' },
        ],
      }),
    );
    expect(await proposals(people.bruno)).toEqual([
      { question_id: 'birthDate', author_account_id: alice, status: 'accepted' },
      { question_id: 'residenceCountry', author_account_id: alice, status: 'superseded' },
    ]);
    expect(await questionOf(bruno, people.bruno, 'birthDate')).toEqual({
      id: 'birthDate',
      answer: '1984-02',
    });
    expect((await questionOf(bruno, people.bruno, 'residenceCountry'))?.answer).toBe('PT');
    const accepted = {
      code: 'answer_proposal_accepted',
      details: { personId: people.bruno, questionId: 'birthDate', authorAccountId: alice },
    };
    expect(await events(alice)).toContainEqual(accepted);
    expect(await events(bruno)).toContainEqual(accepted);
    expect(await events(bruno)).toContainEqual({
      code: 'answer_proposed',
      details: { personId: people.bruno, questionId: 'birthDate', authorAccountId: alice },
    });

    // Once Bruno answered, Alice's new answer is only a suggestion; his stays.
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [{ questionId: 'residenceCountry', answer: 'US' }],
      }),
    );
    expect(await questionOf(bruno, people.bruno, 'residenceCountry')).toEqual({
      id: 'residenceCountry',
      answer: 'PT',
      suggestions: [{ id: anyId, by: people.alice, answer: 'US' }],
    });
    // A keeper's "Não sei" also closes an initial answer.
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [{ questionId: 'studying', answer: true }],
      }),
    );
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.bruno,
        answers: [{ questionId: 'studying', answer: null }],
      }),
    );
    expect(
      (await proposals(people.bruno)).find(({ question_id }) => question_id === 'studying'),
    ).toMatchObject({ status: 'superseded' });
    expect((await questionOf(bruno, people.bruno, 'studying'))?.answer).toBeUndefined();
    // His "Não sei" stays: Alice answering again is only a suggestion.
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [{ questionId: 'studying', answer: true }],
      }),
    );
    expect(await questionOf(bruno, people.bruno, 'studying')).toEqual({
      id: 'studying',
      suggestions: [{ id: anyId, by: people.alice, answer: true }],
    });
    // Saving the step again leaves her suggestions open for him to decide.
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.bruno,
        answers: [
          { questionId: 'residenceCountry', answer: 'PT' },
          { questionId: 'studying', answer: null },
        ],
      }),
    );
    expect(
      (await proposals(people.bruno))
        .filter(({ status }) => status === 'open')
        .map(({ question_id }) => question_id),
    ).toEqual(['residenceCountry', 'studying']);
    // Changing his answer decides them: to hers, accepted; to another, superseded.
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.bruno,
        answers: [
          { questionId: 'residenceCountry', answer: 'US' },
          { questionId: 'studying', answer: false },
        ],
      }),
    );
    const statuses = async (questionId: string) =>
      (await proposals(people.bruno))
        .filter(({ question_id }) => question_id === questionId)
        .map(({ status }) => status)
        .sort();
    expect(await statuses('residenceCountry')).toEqual(['accepted', 'superseded']);
    expect(await statuses('studying')).toEqual(['superseded', 'superseded']);
  });

  it('lets either parent answer for a child the other keeps, and replaces the author’s own answer', async () => {
    const { alice, bruno, people } = await family();
    for (const answer of ['2015-01', '2015-03']) {
      viewOf(
        await files.answerQuestions(bruno, {
          personId: people.child,
          answers: [{ questionId: 'birthDate', answer }],
        }),
      );
    }
    expect(await proposals(people.child)).toEqual([
      { question_id: 'birthDate', author_account_id: bruno, status: 'open' },
    ]);
    expect((await questionOf(alice, people.child, 'birthDate'))?.answer).toBe('2015-03');
    expect((await questionOf(bruno, people.child, 'birthDate'))?.answer).toBe('2015-03');
  });

  it('shows the author the keeper’s answers only through a share', async () => {
    const { alice, bruno, people } = await family();
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.bruno,
        answers: [{ questionId: 'birthDate', answer: '1984-02' }],
      }),
    );
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [{ questionId: 'residenceCountry', answer: 'BR' }],
      }),
    );
    expect(await questionOf(alice, people.bruno, 'birthDate')).toEqual({ id: 'birthDate' });
    viewOf(
      await files.replaceShares(bruno, {
        personId: people.bruno,
        profile: [alice],
        finances: [],
        checklist: [],
      }),
    );
    expect((await questionOf(alice, people.bruno, 'birthDate'))?.answer).toBe('1984-02');
    expect(await questionOf(alice, people.bruno, 'residenceCountry')).toEqual({
      id: 'residenceCountry',
      answer: 'BR',
      answeredBy: people.alice,
      proposal: openProposal,
    });
    // An answer the same as the keeper's is no proposal.
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [{ questionId: 'birthDate', answer: '1984-02' }],
      }),
    );
    expect((await proposals(people.bruno)).map(({ question_id }) => question_id)).toEqual([
      'residenceCountry',
    ]);
    // A profile share does not tell her which finance questions he answered.
    const income = {
      kind: 'active',
      monthly: { amount: '5000', currency: 'BRL' },
      sourceCountry: 'BR',
    };
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.bruno,
        answers: [{ questionId: 'incomes', answer: [income] }],
      }),
    );
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [
          {
            questionId: 'incomes',
            answer: [{ ...income, monthly: { amount: '6000', currency: 'BRL' } }],
          },
        ],
      }),
    );
    expect((await questionOf(alice, people.bruno, 'incomes'))?.answeredBy).toBe(people.alice);
  });

  it('takes "Não sei" or a completeness "no" as no answer, withdrawing the author’s own', async () => {
    const { alice, people } = await family();
    const send = async (answers: { questionId: QuestionId; answer: unknown }[]) =>
      viewOf(await files.answerQuestions(alice, { personId: people.bruno, answers }));
    const proposed = async () =>
      (await events(alice)).filter(({ code }) => code === 'answer_proposed').length;
    const citizenships = [{ country: 'BR', basis: 'birth' }];
    await send([
      { questionId: 'citizenships', answer: citizenships },
      { questionId: 'allChildren', answer: true },
    ]);
    const before = await proposed();
    await send([{ questionId: 'citizenships', answer: citizenships }]);
    expect(await proposed()).toBe(before);
    await send([
      { questionId: 'citizenships', answer: null },
      { questionId: 'allChildren', answer: false },
    ]);
    expect(await proposals(people.bruno)).toEqual([]);
  });

  it('refuses assets, relationships, a business link and people outside the case', async () => {
    const { alice, people } = await family();
    const answer = async (personId: string, questionId: QuestionId, value: unknown) =>
      refusal(
        await files.answerQuestions(alice, { personId, answers: [{ questionId, answer: value }] }),
      );
    expect(await answer(people.bruno, 'assets', [])).toBe('case_invalid');
    expect(await answer(people.bruno, 'relationships', [])).toBe('case_invalid');
    expect(await answer(people.bruno, 'assets', null)).toBe('case_invalid');
    expect(await answer(people.bruno, 'residenceCountry', 'IT')).toBe('case_invalid');
    expect(await answer(people.bruno, 'dependsOn', [people.bruno])).toBe('case_invalid');
    expect(
      await answer(people.bruno, 'workPeriods', [
        { relation: 'owner', business: randomUUID(), start: '2015' },
      ]),
    ).toBe('case_invalid');
    const other = await account();
    const otherCase = viewOf(await files.create(other, 'Diana'));
    expect(await answer(otherCase.me, 'birthDate', '1990')).toBe('not_found');
    expect(await proposals(people.bruno)).toEqual([]);
  });

  it('lets the keeper accept or decline a suggestion, and its author withdraw it (#596)', async () => {
    const { alice, bruno, people } = await family();
    const suggest = async (answer: string) =>
      viewOf(
        await files.answerQuestions(alice, {
          personId: people.bruno,
          answers: [{ questionId: 'residenceCountry', answer }],
        }),
      );
    const waiting = async (viewer: string) =>
      (await files.view(viewer))?.people.find(({ id }) => id === people.bruno)?.proposalsWaiting;
    const suggestionId = async () => {
      const id = (await questionOf(bruno, people.bruno, 'residenceCountry'))?.suggestions?.[0]?.id;
      if (id === undefined) throw new Error('no suggestion');
      return id;
    };
    // An initial answer counts at once, and waits for Bruno to confirm it.
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [{ questionId: 'birthDate', answer: '1984-02' }],
      }),
    );
    expect(await waiting(bruno)).toBe(1);
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.bruno,
        answers: [{ questionId: 'residenceCountry', answer: 'PT' }],
      }),
    );

    await suggest('US');
    expect(await questionOf(bruno, people.bruno, 'residenceCountry')).toEqual({
      id: 'residenceCountry',
      answer: 'PT',
      suggestions: [{ id: anyId, by: people.alice, answer: 'US' }],
    });
    expect(await waiting(bruno)).toBe(2);
    expect(await waiting(alice)).toBe(0);
    const first = await suggestionId();
    // Only the keeper decides, and only the author withdraws.
    expect(await files.acceptProposal(alice, first)).toEqual({ ok: false, reason: 'not_found' });
    expect(await files.declineProposal(alice, first)).toEqual({ ok: false, reason: 'not_found' });
    expect(await files.withdrawProposal(bruno, first)).toEqual({ ok: false, reason: 'not_found' });

    viewOf(await files.acceptProposal(bruno, first));
    expect(await questionOf(bruno, people.bruno, 'residenceCountry')).toEqual({
      id: 'residenceCountry',
      answer: 'US',
    });
    expect(await waiting(bruno)).toBe(1);
    expect((await questionOf(alice, people.bruno, 'residenceCountry'))?.proposal).toEqual({
      id: first,
      status: 'accepted',
    });
    const accepted = {
      code: 'answer_proposal_accepted',
      details: { personId: people.bruno, questionId: 'residenceCountry', authorAccountId: alice },
    };
    expect(await events(alice)).toContainEqual(accepted);
    expect(await files.acceptProposal(bruno, first)).toEqual({ ok: false, reason: 'not_found' });

    await suggest('BR');
    const second = await suggestionId();
    viewOf(await files.declineProposal(bruno, second));
    expect((await questionOf(bruno, people.bruno, 'residenceCountry'))?.answer).toBe('US');
    expect((await questionOf(alice, people.bruno, 'residenceCountry'))?.proposal).toEqual({
      id: second,
      status: 'declined',
    });
    const declined = {
      code: 'answer_proposal_declined',
      details: { personId: people.bruno, questionId: 'residenceCountry', authorAccountId: alice },
    };
    expect(await events(alice)).toContainEqual(declined);
    expect(await events(bruno)).toContainEqual(declined);
    expect(await files.acceptProposal(bruno, second)).toEqual({ ok: false, reason: 'not_found' });

    await suggest('BR');
    const third = await suggestionId();
    viewOf(await files.withdrawProposal(alice, third));
    expect(await waiting(bruno)).toBe(1);
    expect(
      (await proposals(people.bruno)).filter(
        ({ status, question_id }) => status === 'open' && question_id === 'residenceCountry',
      ),
    ).toEqual([]);
  });

  it('does not tell an author without the finances share how a finance answer closed', async () => {
    const { alice, bruno, people } = await family();
    const income = {
      kind: 'passive',
      monthly: { amount: '120.5', currency: 'BRL' },
      sourceCountry: 'BR',
    };
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [{ questionId: 'incomes', answer: [income] }],
      }),
    );
    expect((await questionOf(alice, people.bruno, 'incomes'))?.proposal).toEqual(openProposal);
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.bruno,
        answers: [{ questionId: 'incomes', answer: [income] }],
      }),
    );
    expect((await questionOf(alice, people.bruno, 'incomes'))?.proposal).toBeUndefined();
  });

  it('keeps a suggestion that no longer fits open on accept, for a decline', async () => {
    const { alice, bruno, people } = await family();
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.bruno,
        answers: [{ questionId: 'dependsOn', answer: [] }],
      }),
    );
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [{ questionId: 'dependsOn', answer: [people.child] }],
      }),
    );
    viewOf(await files.removePerson(alice, people.child));
    const stale = (await questionOf(bruno, people.bruno, 'dependsOn'))?.suggestions?.[0];
    expect(stale?.answer).toBeUndefined();
    const id = stale?.id ?? '';
    expect(await files.acceptProposal(bruno, id)).toEqual({ ok: false, reason: 'case_invalid' });
    expect(await proposals(people.bruno)).toEqual([
      { question_id: 'dependsOn', author_account_id: alice, status: 'open' },
    ]);
    viewOf(await files.declineProposal(bruno, id));
    expect(await proposals(people.bruno)).toEqual([
      { question_id: 'dependsOn', author_account_id: alice, status: 'declined' },
    ]);
  });

  it('drops a proposal its author made before the person was handed to them', async () => {
    const { alice, bruno, people } = await family();
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.child,
        answers: [{ questionId: 'birthDate', answer: '2015-03' }],
      }),
    );
    viewOf(await files.handOver(alice, { personId: people.child, accountId: bruno }));
    expect(await proposals(people.child)).toEqual([
      { question_id: 'birthDate', author_account_id: bruno, status: 'superseded' },
    ]);
    expect(await questionOf(bruno, people.child, 'birthDate')).toEqual({ id: 'birthDate' });
  });

  it('removes the proposals with their author’s membership and with their person', async () => {
    const { alice, bruno, people } = await family();
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.bruno,
        answers: [{ questionId: 'birthDate', answer: '1984-02' }],
      }),
    );
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.child,
        answers: [{ questionId: 'birthDate', answer: '2015-03' }],
      }),
    );
    viewOf(await files.removePerson(alice, people.child));
    expect(await proposals(people.child)).toEqual([]);
    expect(await files.leave(alice)).toBe('left');
    expect(await proposals(people.bruno)).toEqual([]);
    expect((await questionOf(bruno, people.bruno, 'birthDate'))?.answer).toBeUndefined();
  });
});

describe('work periods (ADR-0036)', () => {
  const doctor = {
    label: 'Hospital',
    occupation: '2211',
    relation: 'employee',
    capacity: 'other',
    fullTime: false,
    employerCountry: 'BR',
    workplaceCountry: 'BR',
    start: '2014-03',
    end: 'none',
  };
  const contractor = { occupation: '2512', relation: 'contractor', start: '2010', end: '2014-02' };

  it('saves work periods, reads them back, and plays them back with their label to a sharer', async () => {
    const { alice, bruno, people } = await family();
    const view = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [{ questionId: 'workPeriods', answer: [doctor, contractor] }],
      }),
    );
    expect(view.people.find(({ id }) => id === people.alice)?.profile?.facts).toEqual({
      workPeriods: [doctor, contractor],
    });
    const questions = await files.questions(alice);
    expect(questions?.occupations).toEqual(['2211', '2512']);
    const answered = questions?.people
      .find(({ personId }) => personId === people.alice)
      ?.steps.flatMap(({ questions: asked }) => asked)
      .find(({ id }) => id === 'workPeriods');
    expect(answered?.answer).toEqual([doctor, contractor]);

    const workOf = async (viewer: string) =>
      (await files.playback(viewer))?.sentences.filter((said) => said.kind === 'workPeriod');
    // Without a profile share, neither the work periods nor their labels reach another member.
    await files.replaceShares(alice, {
      personId: people.alice,
      profile: [],
      finances: [bruno],
      checklist: [],
    });
    expect(await workOf(bruno)).toEqual([]);
    await files.replaceShares(alice, {
      personId: people.alice,
      profile: [bruno],
      finances: [],
      checklist: [],
    });
    const played = await workOf(bruno);
    expect(played).toEqual([
      {
        kind: 'workPeriod',
        question: 'workPeriods',
        about: [people.alice],
        person: people.alice,
        ...doctor,
      },
      {
        kind: 'workPeriod',
        question: 'workPeriods',
        about: [people.alice],
        person: people.alice,
        ...contractor,
      },
    ]);
    const evaluated = await files.evaluations(alice);
    expect(evaluated).not.toBeNull();
  });

  it('refuses an occupation outside the classification and a period ending before it starts', async () => {
    const { alice, people } = await family();
    const answer = async (workPeriods: unknown) =>
      refusal(
        await files.answerQuestions(alice, {
          personId: people.alice,
          answers: [{ questionId: 'workPeriods', answer: workPeriods }],
        }),
      );
    expect(await answer([{ occupation: '9999' }])).toBe('case_invalid');
    expect(await answer([{ start: '2020', end: '2019-06' }])).toBe('case_invalid');
    expect(await answer([{ employerCountry: 'IT' }])).toBe('case_invalid');
    expect(
      refusal(
        await files.writeProfile(alice, {
          personId: people.alice,
          facts: storedProfileFactsSchema.parse({ workPeriods: [{ occupation: '9999' }] }),
          dependsOn: null,
        }),
      ),
    ).toBe('case_invalid');
  });
});

describe('a business and a work period at it (ADR-0036)', () => {
  const company = {
    kind: 'business',
    value: { amount: '300000', currency: 'BRL' },
    valuedAt: '2026-06-30',
    country: 'BR',
    operatingSince: '2018-05',
    employees: 6,
    share: '1',
  };
  const snapshotFor = (accountId: string) =>
    withIdentity(testDatabase.apiDb, { accountId }, async (tx) => {
      const rows = await readCase(tx, accountId);
      if (rows === undefined) throw new Error('no case');
      return buildCaseSnapshot(rows, parseCalendarDate('2026-11-06')).snapshot;
    });
  const answer = (accountId: string, personId: string, questionId: QuestionId, value: unknown) =>
    files.answerQuestions(accountId, { personId, answers: [{ questionId, answer: value }] });

  it('stores a business’s details, links a work period to it, and shows both only with the finances', async () => {
    const { alice, bruno, people } = await family();
    const added = viewOf(await answer(alice, people.alice, 'assets', [company]));
    const businessId = added.assets[0]?.id ?? '';
    expect(added.assets[0]?.asset).toMatchObject({
      kind: 'business',
      country: 'BR',
      operatingSince: '2018-05',
      employees: 6,
    });
    const owner = { relation: 'owner', capacity: 'manager', business: businessId };
    viewOf(await answer(alice, people.alice, 'workPeriods', [owner]));
    const own = await snapshotFor(alice);
    expect(own.people[0]?.workPeriods).toEqual([{ ...owner, business: 'a1' }]);
    expect(own.assets[0]).toMatchObject({ id: 'a1', operatingSince: '2018-05', employees: 6 });

    // With only the profile shared, Bruno reads the work period but not the business it is at.
    await files.replaceShares(alice, {
      personId: people.alice,
      profile: [bruno],
      finances: [],
      checklist: [],
    });
    const profileOnly = await snapshotFor(bruno);
    expect(profileOnly.people[0]?.workPeriods).toEqual([
      { relation: 'owner', capacity: 'manager' },
    ]);
    expect(profileOnly.assets).toEqual([]);
    const seenBy = async (viewer: string) =>
      (await files.view(viewer))?.people.find(({ id }) => id === people.alice)?.profile?.facts
        .workPeriods;
    expect(await seenBy(bruno)).toEqual([{ relation: 'owner', capacity: 'manager' }]);
    const played = (await files.playback(bruno))?.sentences ?? [];
    expect(played.filter(({ kind }) => kind === 'asset')).toEqual([]);
    expect(played.find(({ kind }) => kind === 'workPeriod')).not.toHaveProperty('atOwnBusiness');

    await files.replaceShares(alice, {
      personId: people.alice,
      profile: [bruno],
      finances: [bruno],
      checklist: [],
    });
    expect(await seenBy(bruno)).toEqual([owner]);
    const shared = (await files.playback(bruno))?.sentences ?? [];
    expect(shared.find(({ kind }) => kind === 'workPeriod')).toMatchObject({ atOwnBusiness: true });
    expect(shared.find(({ kind }) => kind === 'asset')).toMatchObject({
      country: 'BR',
      operatingSince: '2018-05',
      employees: 6,
    });
  });

  it('refuses a work period at a business the person does not own, or at an asset that is not a business', async () => {
    const { alice, bruno, people } = await family();
    const house = viewOf(
      await answer(alice, people.alice, 'assets', [
        {
          kind: 'real_estate',
          value: { amount: '500000', currency: 'BRL' },
          valuedAt: '2026-01-10',
          share: '1',
        },
      ]),
    ).assets[0]?.id;
    const brunos = viewOf(await answer(bruno, people.bruno, 'assets', [company])).assets[0]?.id;
    for (const business of [house, brunos, randomUUID()]) {
      expect(
        refusal(
          await answer(alice, people.alice, 'workPeriods', [{ relation: 'owner', business }]),
        ),
      ).toBe('case_invalid');
    }
    expect(
      refusal(await answer(alice, people.alice, 'assets', [{ ...company, kind: 'investment' }])),
    ).toBe('case_invalid');
  });

  it('keeps a stored link once the business is gone, out of the snapshot, so other answers still save', async () => {
    const { alice, people } = await family();
    const businessId =
      viewOf(await answer(alice, people.alice, 'assets', [company])).assets[0]?.id ?? '';
    viewOf(
      await answer(alice, people.alice, 'workPeriods', [
        { relation: 'owner', business: businessId },
      ]),
    );
    viewOf(await answer(alice, people.alice, 'assets', [{ id: businessId, dropped: true }]));
    viewOf(await answer(alice, people.alice, 'studying', true));
    expect((await snapshotFor(alice)).people[0]?.workPeriods).toEqual([{ relation: 'owner' }]);
  });
});

describe('qualifications and registrations (ADR-0036)', () => {
  const degree = {
    level: 7,
    field: '0912',
    country: 'BR',
    status: 'completed',
    completed: '2010-12',
  };
  const dropped = { country: 'PT', status: 'incomplete' };
  const licence = { country: 'BR', occupation: '2211', since: '2011-02' };

  it('saves them, reads them back and plays them back', async () => {
    const { alice, people } = await family();
    const view = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [
          { questionId: 'educationLevel', answer: 7 },
          { questionId: 'qualifications', answer: [degree, dropped] },
          { questionId: 'registrations', answer: [licence] },
        ],
      }),
    );
    expect(view.people.find(({ id }) => id === people.alice)?.profile?.facts).toEqual({
      educationLevel: 7,
      qualifications: [degree, dropped],
      registrations: [licence],
    });
    expect((await files.questions(alice))?.studyFields).toEqual(['0613', '0912']);
    const said = (await files.playback(alice))?.sentences.filter(
      ({ kind }) => kind === 'qualification' || kind === 'registration',
    );
    const about = { about: [people.alice], person: people.alice };
    expect(said).toEqual([
      { kind: 'qualification', question: 'qualifications', ...about, ...degree },
      { kind: 'qualification', question: 'qualifications', ...about, ...dropped },
      { kind: 'registration', question: 'registrations', ...about, ...licence },
    ]);
  });

  it('refuses unknown codes and a qualification above the education level', async () => {
    const { alice, people } = await family();
    const answer = async (answers: { questionId: never; answer: unknown }[]) =>
      refusal(await files.answerQuestions(alice, { personId: people.alice, answers }));
    const asked = (questionId: string, value: unknown) => ({
      questionId: questionId as never,
      answer: value,
    });
    expect(await answer([asked('qualifications', [{ field: '9999' }])])).toBe('case_invalid');
    expect(await answer([asked('registrations', [{ occupation: '9999' }])])).toBe('case_invalid');
    expect(
      await answer([
        asked('educationLevel', 6),
        asked('qualifications', [{ level: 7, status: 'completed' }]),
      ]),
    ).toBe('case_invalid');
    expect(await answer([asked('qualifications', [{ level: 6 }])])).toBe('case_invalid');
    const write = async (facts: unknown) =>
      refusal(
        await files.writeProfile(alice, {
          personId: people.alice,
          facts: facts as never,
          dependsOn: null,
        }),
      );
    expect(await write({ qualifications: [{ field: '9999' }] })).toBe('case_invalid');
    expect(await write({ registrations: [{ occupation: '9999' }] })).toBe('case_invalid');
  });
});

describe('residence periods (ADR-0036)', () => {
  const portugal = { country: 'PT', basis: 'temporary_residence', start: '2023-02', end: 'none' };
  const brazil = { country: 'BR', basis: 'citizen', start: '1990', end: '2023-01' };

  it('saves residence periods, reads them back, and plays them back to a sharer', async () => {
    const { alice, bruno, people } = await family();
    const view = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [{ questionId: 'residencePeriods', answer: [portugal, brazil] }],
      }),
    );
    expect(view.people.find(({ id }) => id === people.alice)?.profile?.facts).toEqual({
      residencePeriods: [portugal, brazil],
    });
    const answered = (await files.questions(alice))?.people
      .find(({ personId }) => personId === people.alice)
      ?.steps.flatMap(({ questions: asked }) => asked)
      .find(({ id }) => id === 'residencePeriods');
    expect(answered?.answer).toEqual([portugal, brazil]);

    const residenceOf = async (viewer: string) =>
      (await files.playback(viewer))?.sentences.filter((said) => said.kind === 'residencePeriod');
    await files.replaceShares(alice, {
      personId: people.alice,
      profile: [],
      finances: [bruno],
      checklist: [],
    });
    expect(await residenceOf(bruno)).toEqual([]);
    await files.replaceShares(alice, {
      personId: people.alice,
      profile: [bruno],
      finances: [],
      checklist: [],
    });
    const about = { question: 'residencePeriods', about: [people.alice], person: people.alice };
    expect(await residenceOf(bruno)).toEqual([
      { kind: 'residencePeriod', ...about, ...portugal },
      { kind: 'residencePeriod', ...about, ...brazil },
    ]);
  });

  it('refuses a country outside the pinned list and a period ending before it starts', async () => {
    const { alice, people } = await family();
    const answer = async (residencePeriods: unknown) =>
      refusal(
        await files.answerQuestions(alice, {
          personId: people.alice,
          answers: [{ questionId: 'residencePeriods', answer: residencePeriods }],
        }),
      );
    expect(await answer([{ country: 'IT' }])).toBe('case_invalid');
    expect(await answer([{ country: 'PT', start: '2020', end: '2019-06' }])).toBe('case_invalid');
    expect(await answer([{ basis: 'citizen' }])).toBe('case_invalid');
  });
});

describe('playing the case back (spec 0007, R5)', () => {
  it('reads a shared profile as unanswered and a profile never shared as not shared', async () => {
    const { alice, bruno, people } = await family();
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.child,
        answers: [{ questionId: 'birthDate', answer: '2015-03' }],
      }),
    );
    viewOf(
      await files.addRelationship(alice, {
        kind: 'parent',
        from: people.alice,
        to: people.child,
        details: {},
      }),
    );
    const kinds = (sentences: readonly { kind: string; about: readonly string[] }[], id: string) =>
      sentences
        .filter(({ about }) => about.length === 1 && about[0] === id)
        .map(({ kind }) => kind);

    const before = await files.playback(bruno);
    expect(kinds(before?.sentences ?? [], people.child)).toEqual([
      'profileHidden',
      'financesHidden',
    ]);
    expect(before?.sentences.at(-1)).toEqual({
      kind: 'parent',
      question: 'relationships',
      about: [people.alice, people.child],
      parent: people.alice,
      child: people.child,
    });

    await files.replaceShares(alice, {
      personId: people.child,
      profile: [bruno],
      finances: [],
      checklist: [],
    });
    const after = await files.playback(bruno);
    const child = kinds(after?.sentences ?? [], people.child);
    expect(child.slice(0, 3)).toEqual(['financesHidden', 'born', 'unanswered']);
    expect(child).not.toContain('profileHidden');
    expect(after?.sentences.find(({ kind }) => kind === 'born')).toMatchObject({
      person: people.child,
      date: '2015-03',
      age: { min: 11, max: 11 },
    });
    expect(await files.playback(await account())).toBeNull();

    await files.replaceShares(alice, {
      personId: people.child,
      profile: [],
      finances: [bruno],
      checklist: [],
    });
    const finances = kinds((await files.playback(bruno))?.sentences ?? [], people.child);
    expect(finances[0]).toBe('profileHidden');
    expect(finances).not.toContain('financesHidden');
    expect(finances).not.toContain('born');
    expect(
      (await files.playback(bruno))?.sentences.some(
        (said) =>
          said.kind === 'unanswered' && said.question === 'incomes' && said.person === people.child,
      ),
    ).toBe(true);
  });
});

describe('evaluating the case (spec 0007, R6)', () => {
  it('runs every route for each member, from what the viewer sees, with the questions to ask', async () => {
    const { alice, bruno, people } = await family();
    viewOf(
      await files.answerQuestions(alice, {
        personId: people.child,
        answers: [{ questionId: 'birthDate', answer: '2015-03' }],
      }),
    );
    viewOf(
      await files.addRelationship(alice, {
        kind: 'parent',
        from: people.alice,
        to: people.child,
        details: {},
      }),
    );
    const members = [people.alice, people.bruno, people.child];
    const byAlice = CaseEvaluations.parse(await files.evaluations(alice));
    expect(byAlice.rulesAsOf).toBe('2026-11-06');
    expect(byAlice.engineCommit).toBe('test');
    expect(byAlice.results).toHaveLength(routeIds.length * members.length);
    expect(new Set(byAlice.results.map(({ principalId }) => principalId))).toEqual(
      new Set(members),
    );
    // A translated title keeps the version's English beside it; an untranslated one has none.
    const d7 = byAlice.results.find(({ routeId }) => routeId === 'pt-d7');
    expect(d7?.route?.title).toBe(`Tradução: ${d7?.route?.original ?? ''}`);
    expect(
      d7?.requirements.every(({ title, original }) => title === `Tradução: ${original ?? ''}`),
    ).toBe(true);
    const eb5 = byAlice.results.find(({ routeId }) => routeId === 'us-eb5');
    expect(eb5?.route?.original).toBeNull();
    expect(eb5?.totals.map(({ currency }) => currency)).toContain('USD');
    for (const result of byAlice.results) {
      expect(result.status).not.toBe('pending_activation');
      expect(result.route?.title).toBeTruthy();
      for (const id of [...result.dependents, ...result.possibleDependents]) {
        expect(members).toContain(id);
      }
    }
    const asked = (evaluated: CaseEvaluations, personId: string) =>
      evaluated.questions.filter((question) => question.personId === personId);
    // Alice keeps the child and answered the birth date; Bruno keeps himself.
    expect(asked(byAlice, people.child).every(({ kept }) => kept)).toBe(true);
    expect(asked(byAlice, people.child).map(({ question }) => question)).not.toContain('birthDate');
    expect(asked(byAlice, people.bruno).every(({ kept }) => !kept)).toBe(true);

    // The child's profile is not shared with Bruno, so whether the child goes with Alice turns on
    // a birth date he cannot see.
    const byBruno = CaseEvaluations.parse(await files.evaluations(bruno));
    expect(asked(byBruno, people.child).every(({ kept }) => !kept)).toBe(true);
    expect(asked(byBruno, people.child).map(({ question }) => question)).toContain('birthDate');
    expect(await files.evaluations(await account())).toBeNull();
  });

  it('names no route and shows none of its content while its version waits (rule 5)', async () => {
    const { alice } = await family();
    const pending = createCaseFiles({
      db: () => testDatabase.apiDb,
      audit: auditLog(testDatabase.auditDb),
      today: () => new Date('2026-11-06T12:00:00Z'),
      countries: { countries: ['BR'], formerCountries: [] },
      occupations: ['2211', '2512'],
      studyFields: ['0613', '0912'],
      evaluation: {
        rules: () => Promise.resolve({ catalog: routeCatalog, routeIds }),
        comparisons: comparisonCatalog,
        states: () => Promise.resolve(new Map()),
        today: () => parseCalendarDate('2026-11-06'),
        engineCommit: 'test',
      },
    });
    const evaluated = CaseEvaluations.parse(await pending.evaluations(alice));
    expect(evaluated.results.length).toBeGreaterThan(0);
    for (const result of evaluated.results) {
      expect(result).toMatchObject({
        status: 'pending_activation',
        route: null,
        requirements: [],
        assessments: [],
        costs: [],
        durations: [],
        closureSources: [],
      });
    }
    expect(evaluated.questions).toEqual([]);
  });
});

describe('reporting a wrong rule (spec 0007, R8)', () => {
  it('takes a report only of a requirement in the reporter’s own results', async () => {
    const { alice, bruno } = await family();
    const evaluated = CaseEvaluations.parse(await files.evaluations(alice));
    const shown = evaluated.results.find(({ requirements }) => requirements.length > 0);
    if (shown?.version == null || shown.requirements[0] === undefined) throw new Error('no rule');
    const request = {
      routeId: shown.routeId,
      versionNumber: shown.version.number,
      requirementId: shown.requirements[0].id,
      reason: 'outdated' as const,
      note: 'Nota sintética',
    };
    expect(await files.reportRule(alice, request)).toBe('reported');
    expect(await files.reportRule(bruno, { ...request, note: undefined })).toBe('reported');
    expect(await files.reportRule(alice, { ...request, requirementId: 'not-shown' })).toBe(
      'not_found',
    );
    expect(await files.reportRule(alice, { ...request, versionNumber: 999 })).toBe('not_found');
    expect(await files.reportRule(await account(), request)).toBe('not_found');
    expect(
      await admin('SELECT note, state FROM cases.rule_report WHERE reporter_account_id = $1', [
        alice,
      ]),
    ).toEqual([{ note: 'Nota sintética', state: 'open' }]);
    const [reported] = (await events(alice)).filter(({ code }) => code === 'rule_reported');
    expect(reported?.details).toMatchObject({
      routeId: request.routeId,
      number: request.versionNumber,
    });
    expect(JSON.stringify(reported?.details)).not.toContain('sintética');

    const review = createRuleReportReview(() => testDatabase.apiDb);
    const open = (await review.open()).filter(
      ({ routeId, requirementId }) =>
        routeId === request.routeId && requirementId === request.requirementId,
    );
    expect(open).toEqual([
      {
        routeId: request.routeId,
        versionNumber: request.versionNumber,
        requirementId: request.requirementId,
        reason: 'outdated',
        count: 2,
      },
    ]);
    expect(await review.close(request)).toBe(2);
    expect(await review.open()).toEqual([]);
  });
});

describe('leaving the case (spec 0007, R2)', () => {
  it('takes the people the member keeps and their shares, and the case with its last member', async () => {
    const { caseId, alice, bruno, people } = await family();
    const kept = viewOf(await files.addPerson(bruno, { displayName: 'Avó', caseMember: false }));
    const grandma = kept.people.find(({ displayName }) => displayName === 'Avó')?.id ?? '';
    await files.addRelationship(bruno, {
      kind: 'parent',
      from: grandma,
      to: people.bruno,
      details: {},
    });
    await files.replaceShares(alice, {
      personId: people.child,
      profile: [bruno],
      finances: [],
      checklist: [],
    });
    await files.addAsset(bruno, { personId: people.bruno, share: '1', asset: house });

    expect(await files.leave(bruno)).toBe('left');
    expect(await files.view(bruno)).toBeNull();
    const view = await files.view(alice);
    expect(view?.people.map(({ id }) => id).sort()).toEqual([people.alice, people.child].sort());
    expect(view?.relationships).toEqual([]);
    expect(view?.people.find(({ id }) => id === people.child)?.shares).toEqual({
      profile: [],
      finances: [],
      checklist: [],
    });
    expect(await admin(`SELECT FROM cases.asset WHERE case_id = $1`, [caseId])).toEqual([]);
    expect((await events(bruno)).at(-1)).toEqual({ code: 'member_left', details: { caseId } });

    expect(await files.leave(alice)).toBe('left');
    expect(await admin(`SELECT FROM cases.case_file WHERE id = $1`, [caseId])).toEqual([]);
  });
});

describe('job offers with occupation, salary and sponsorship (#510)', () => {
  const offer = {
    country: 'PT',
    sector: 'Q',
    temporary: false,
    occupation: '2211',
    annualSalary: { amount: '48000', currency: 'EUR' },
    sponsored: true,
  };
  const offerBeforeNewFields = { country: 'US', sector: 'J', temporary: true };

  it('saves the new fields, reads them back, plays them back, and keeps offerBeforeNewFields offers', async () => {
    const { alice, people } = await family();
    const view = viewOf(
      await files.answerQuestions(alice, {
        personId: people.alice,
        answers: [{ questionId: 'jobOffers', answer: [offer, offerBeforeNewFields] }],
      }),
    );
    expect(view.people.find(({ id }) => id === people.alice)?.profile?.facts).toEqual({
      jobOffers: [
        { ...offer, annualSalary: { amount: 4_800_000, currency: 'EUR' } },
        offerBeforeNewFields,
      ],
    });
    const answered = (await files.questions(alice))?.people
      .find(({ personId }) => personId === people.alice)
      ?.steps.flatMap(({ questions: asked }) => asked)
      .find(({ id }) => id === 'jobOffers');
    expect(answered?.answer).toEqual([offer, offerBeforeNewFields]);
    const played = (await files.playback(alice))?.sentences.filter(
      (said) => said.kind === 'jobOffer',
    );
    expect(played).toEqual([
      {
        kind: 'jobOffer',
        question: 'jobOffers',
        about: [people.alice],
        person: people.alice,
        ...offer,
      },
      {
        kind: 'jobOffer',
        question: 'jobOffers',
        about: [people.alice],
        person: people.alice,
        ...offerBeforeNewFields,
      },
    ]);
    expect(await files.evaluations(alice)).not.toBeNull();
  });

  it('refuses an offer’s occupation outside the classification and a negative salary', async () => {
    const { alice, people } = await family();
    const answer = async (jobOffers: unknown) =>
      refusal(
        await files.answerQuestions(alice, {
          personId: people.alice,
          answers: [{ questionId: 'jobOffers', answer: jobOffers }],
        }),
      );
    expect(await answer([{ ...offerBeforeNewFields, occupation: '9999' }])).toBe('case_invalid');
    expect(
      await answer([{ ...offerBeforeNewFields, annualSalary: { amount: '-1', currency: 'EUR' } }]),
    ).toBe('case_invalid');
    expect(
      refusal(
        await files.writeProfile(alice, {
          personId: people.alice,
          facts: storedProfileFactsSchema.parse({
            jobOffers: [{ ...offerBeforeNewFields, occupation: '9999' }],
          }),
          dependsOn: null,
        }),
      ),
    ).toBe('case_invalid');
  });
});

describe('importing a Feudo summary (ADR-0048)', () => {
  const figures = feudoFiguresSchema.parse({
    positions: [
      {
        reference: 'account-investment',
        kind: 'investment',
        balanceMinor: 4200000,
        currency: 'BRL',
        readOn: '2026-11-05',
        joint: false,
      },
      {
        reference: 'account-joint',
        kind: 'cash',
        balanceMinor: 845000,
        currency: 'BRL',
        readOn: '2026-11-04',
        joint: true,
      },
    ],
    incomes: [
      {
        category: 'income.salary',
        monthlyAverageMinor: 920000,
        currency: 'BRL',
        months: ['2026-09', '2026-10'],
      },
    ],
  });
  const later = feudoFiguresSchema.parse({
    ...figures,
    positions: figures.positions.map((position) => ({
      ...position,
      balanceMinor: position.balanceMinor + 100,
      readOn: '2026-11-06',
    })),
    incomes: figures.incomes.map((income) => ({ ...income, monthlyAverageMinor: 950000 })),
  });
  const salary = (monthly: string, replaces: string | null = null) =>
    feudoConfirmationSchema.shape.incomes.element.parse({
      category: 'income.salary',
      kind: 'active',
      monthly,
      sourceCountry: 'BR',
      replaces:
        replaces === null
          ? null
          : { kind: 'active', monthly: { amount: replaces, currency: 'BRL' }, sourceCountry: 'BR' },
    });
  /** Previews the file as the screen does, and saves the confirmed lines against that preview. */
  const save = async (accountId: string, changes: Partial<FeudoConfirmation>) => {
    const from = changes.figures ?? figures;
    const { revision } = await previewOf(accountId, from);
    return files.importFeudo(accountId, confirmation(revision, changes));
  };
  const confirmation = (
    revision: string,
    changes: Partial<FeudoConfirmation>,
  ): FeudoConfirmation => ({
    revision,
    figures,
    positions: [],
    incomes: [],
    ...changes,
  });
  const line = (reference: string, target: string, share = '1') => ({
    reference,
    target,
    share,
    liquid: null,
  });
  const firstImport = {
    positions: [line('account-investment', 'new'), line('account-joint', 'new', '0.5')],
    incomes: [salary('9200')],
  };
  const previewOf = async (accountId: string, from = figures) => {
    const matched = await files.previewFeudo(accountId, from);
    if (matched === null) throw new Error('outside a case');
    const { preview, ...rest } = matched;
    return { ...preview, ...rest };
  };
  const mine = async (accountId: string) => {
    const view = await files.view(accountId);
    const person = view?.people.find((row) => row.accountId === accountId);
    if (view === null || person === undefined) throw new Error('no person');
    return { view, person };
  };
  const links = (personId: string) =>
    admin<{ line: string; reference: string; imported: unknown }>(
      `SELECT line, reference, imported FROM cases.feudo_link WHERE person_id = $1 ORDER BY reference`,
      [personId],
    );

  it('previews without saving anything, and answers null outside a case', async () => {
    const { alice, people } = await family();
    const preview = await previewOf(alice);
    expect(preview.positions.map(({ status, target }) => [status, target])).toEqual([
      ['new', 'new'],
      ['new', 'new'],
    ]);
    const { view } = await mine(alice);
    expect(view.assets).toEqual([]);
    expect(view.people.find(({ id }) => id === people.alice)?.finances).toBeNull();
    expect(await links(people.alice)).toEqual([]);
    expect(preview.incomesProposedByOther).toBe(false);
    expect(await files.previewFeudo(await account(), figures)).toBeNull();
  });

  it('saves the confirmed lines on the own person, never recording the assets in full', async () => {
    const { alice, people, caseId } = await family();
    const view = viewOf(await save(alice, firstImport));
    expect(view.people.find(({ id }) => id === people.alice)?.finances).toEqual({
      incomes: [
        { kind: 'active', monthly: { amount: 920000, currency: 'BRL' }, sourceCountry: 'BR' },
      ],
      assetsRecordedInFull: false,
    });
    expect(
      view.assets
        .map(({ asset, owners }) => [asset.kind, asset.value.amount, owners[0]?.share])
        .sort(),
    ).toEqual([
      ['cash', 845000, '0.500000'],
      ['investment', 4200000, '1.000000'],
    ]);
    expect(view.assets.every(({ owners }) => owners[0]?.personId === people.alice)).toBe(true);
    expect((await links(people.alice)).map(({ reference }) => reference)).toEqual([
      'account-investment',
      'account-joint',
      'income.salary',
    ]);
    // The routes and the read-back case see the imported amount.
    expect(
      (await files.playback(alice))?.sentences.filter(({ kind }) => kind === 'income'),
    ).toMatchObject([{ kind: 'income', monthly: { amount: '9200', currency: 'BRL' } }]);
    expect((await events(alice)).at(-1)).toEqual({
      code: 'finances_imported',
      details: { caseId, positions: 2, incomes: 1 },
    });
  });

  it('updates the linked lines of a later file, without a second asset or income', async () => {
    const { alice, people } = await family();
    viewOf(await save(alice, firstImport));
    const preview = await previewOf(alice, later);
    expect(preview.positions.map(({ status }) => status)).toEqual(['update', 'update']);
    expect(preview.incomes[0]).toMatchObject({ status: 'update', target: 0 });
    const view = viewOf(
      await save(alice, {
        figures: later,
        positions: preview.positions.map(({ reference, target, share }) => ({
          reference,
          target: target ?? 'new',
          share: share ?? '0.5',
          liquid: null,
        })),
        incomes: [salary('9500', '9200')],
      }),
    );
    expect(view.assets.map(({ asset }) => asset.value.amount).sort()).toEqual([4200100, 845100]);
    expect(
      view.people
        .find(({ id }) => id === people.alice)
        ?.finances?.incomes?.map(({ monthly }) => monthly.amount),
    ).toEqual([950000]);
    expect(await links(people.alice)).toHaveLength(3);
  });

  it('links each added asset to its own line', async () => {
    const { alice, people } = await family();
    const view = viewOf(await save(alice, firstImport));
    const assetOf = (kind: string) => view.assets.find(({ asset }) => asset.kind === kind)?.id;
    expect(
      await admin(
        `SELECT reference, asset_id FROM cases.feudo_link
          WHERE person_id = $1 AND line = 'position' ORDER BY reference`,
        [people.alice],
      ),
    ).toEqual([
      { reference: 'account-investment', asset_id: assetOf('investment') },
      { reference: 'account-joint', asset_id: assetOf('cash') },
    ]);
  });

  it('refuses a save against finances that changed since the preview, such as a second send', async () => {
    const { alice } = await family();
    const { revision } = await previewOf(alice);
    const sent = confirmation(revision, firstImport);
    viewOf(await files.importFeudo(alice, sent));
    expect(refusal(await files.importFeudo(alice, sent))).toBe('case_invalid');
    const { view } = await mine(alice);
    expect(view.assets).toHaveLength(2);
    expect(
      view.people.find(({ accountId }) => accountId === alice)?.finances?.incomes,
    ).toHaveLength(1);
  });

  it("never saves another member's proposed income as the person's own (ADR-0045)", async () => {
    const { alice, bruno, people } = await family();
    const proposed = {
      kind: 'passive',
      monthly: { amount: '5000', currency: 'BRL' },
      sourceCountry: 'BR',
    };
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.alice,
        answers: [{ questionId: 'incomes', answer: [proposed] }],
      }),
    );
    const preview = await previewOf(alice);
    expect(preview.currentIncomes).toEqual([]);
    expect(preview.incomesProposedByOther).toBe(true);
    const view = viewOf(await save(alice, { incomes: [salary('9200')] }));
    expect(
      view.people.find(({ id }) => id === people.alice)?.finances?.incomes?.map(({ kind }) => kind),
    ).toEqual(['active']);
    expect(
      await admin(`SELECT status FROM cases.answer_proposal WHERE person_id = $1`, [people.alice]),
    ).toEqual([{ status: 'superseded' }]);

    // A suggestion beside the person's own answer is told of too.
    viewOf(
      await files.answerQuestions(bruno, {
        personId: people.alice,
        answers: [{ questionId: 'incomes', answer: [proposed] }],
      }),
    );
    expect((await previewOf(alice)).incomesProposedByOther).toBe(true);
  });

  it('leaves a line edited by hand, and offers a removed one as new', async () => {
    const { alice, people } = await family();
    const saved = viewOf(await save(alice, firstImport));
    const [investment, joint] = ['investment', 'cash'].map((kind) =>
      saved.assets.find(({ asset }) => asset.kind === kind),
    );
    if (investment === undefined || joint === undefined) throw new Error('not imported');
    viewOf(
      await files.updateAsset(alice, {
        assetId: investment.id,
        asset: { ...investment.asset, value: { amount: 1, currency: 'BRL' } },
      }),
    );
    viewOf(await files.removeAsset(alice, joint.id));
    const preview = await previewOf(alice, later);
    expect(preview.positions.map(({ status, target }) => [status, target])).toEqual([
      ['edited', 'skip'],
      ['new', 'new'],
    ]);
    expect((await links(people.alice)).map(({ reference }) => reference)).toEqual([
      'account-investment',
      'income.salary',
    ]);
  });

  it('links a joint account to an asset the person already co-owns', async () => {
    const { alice, bruno, people } = await family();
    const added = viewOf(
      await files.addAsset(alice, {
        personId: people.alice,
        share: '0.5',
        asset: storedAssetSchema.parse({
          kind: 'cash',
          value: { amount: 800000, currency: 'BRL' },
          valuedAt: '2026-10-01',
        }),
      }),
    );
    const assetId = added.assets[0]?.id ?? '';
    viewOf(await files.setOwner(alice, { assetId, personId: people.bruno, share: '0.5' }));
    viewOf(await files.confirmOwner(bruno, { assetId, personId: people.bruno }));
    const preview = await previewOf(bruno);
    expect(preview.positions[1]).toMatchObject({ status: 'new', target: null });
    const view = viewOf(await save(bruno, { positions: [line('account-joint', assetId, '0.5')] }));
    expect(view.assets.map(({ asset }) => asset.value.amount)).toEqual([845000]);
  });

  it("refuses an asset the person does not hold, and writes nothing of another's", async () => {
    const { alice, bruno, people } = await family();
    const saved = viewOf(await save(alice, firstImport));
    const assetId = saved.assets[0]?.id ?? '';
    expect(refusal(await save(bruno, { positions: [line('account-investment', assetId)] }))).toBe(
      'case_invalid',
    );
    expect(await links(people.bruno)).toEqual([]);
  });

  it('shows and writes a link only to its own account, even to who sees the finances', async () => {
    const { alice, bruno, people, caseId } = await family();
    viewOf(await save(alice, firstImport));
    viewOf(
      await files.replaceShares(alice, {
        personId: people.alice,
        profile: [bruno],
        finances: [bruno],
        checklist: [],
      }),
    );
    const as = (accountId: string, statement: ReturnType<typeof sql>) =>
      withIdentity(
        testDatabase.apiDb,
        { accountId },
        async (tx) => (await tx.execute<Record<string, unknown>>(statement)).rows.length,
      );
    const all = sql`SELECT person_id FROM cases.feudo_link WHERE case_id = ${caseId}`;
    expect(await as(alice, all)).toBe(3);
    expect(await as(bruno, all)).toBe(0);
    expect(
      await as(
        bruno,
        sql`DELETE FROM cases.feudo_link WHERE person_id = ${people.alice} RETURNING person_id`,
      ),
    ).toBe(0);
    expect(
      await as(
        bruno,
        sql`UPDATE cases.feudo_link SET adjusted = true WHERE person_id = ${people.alice} RETURNING person_id`,
      ),
    ).toBe(0);
    await expect(
      as(
        bruno,
        sql`INSERT INTO cases.feudo_link (case_id, person_id, line, reference, imported)
            VALUES (${caseId}, ${people.alice}, 'income', 'income.other', '{}'::jsonb)`,
      ),
    ).rejects.toThrow();
    expect(await links(people.alice)).toHaveLength(3);
  });
});
