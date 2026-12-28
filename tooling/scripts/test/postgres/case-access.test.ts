import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/runner.ts';
import { definerRoles, retiredRoles, runtimeRoles } from '../../src/db/policy.ts';
import {
  adminTarget,
  containerPolicy,
  dropDatabase,
  freshDatabase,
  migratorTarget,
  realMigrations,
  roleTarget,
  withClient,
} from './support.ts';

/**
 * The case schema's access matrix (spec 0007, R1): people and relationships to the case's
 * members, profiles and finances to the keeper and whom it shared them with, writes only by the
 * keeper, and erasure confined to the identity. Synthetic people only.
 */
let database: string;

const tables = [
  'answer_proposal',
  'asset',
  'asset_owner',
  'case_file',
  'checklist_mark',
  'comparison_preferences',
  'dependence',
  'family_brief',
  'family_report',
  'feudo_link',
  'member',
  'person',
  'person_finances',
  'person_profile',
  'plan_move',
  'plan_move_dependent',
  'relationship',
  'report_grant',
  'report_request',
  'report_rule_request',
  'rule_report',
  'share',
] as const;

interface Family {
  readonly caseId: string;
  readonly otherCaseId: string;
  /** Alice, Bruno (same case) and Diana (another case). */
  readonly alice: string;
  readonly bruno: string;
  readonly diana: string;
  readonly people: {
    readonly alice: string;
    readonly bruno: string;
    readonly child: string;
    readonly grandparent: string;
    readonly diana: string;
  };
  /** Shared by Alice and Bruno; Alice's alone; Alice's, with Bruno named as a pending co-owner. */
  readonly assets: { readonly joint: string; readonly own: string; readonly proposed: string };
}

/**
 * Alice keeps herself and a child and shares the child's profile with Bruno; Bruno keeps himself
 * and his parent, a relative outside the case. Diana is alone in another case.
 */
async function seedFamily(): Promise<Family> {
  const family: Family = {
    caseId: randomUUID(),
    otherCaseId: randomUUID(),
    alice: randomUUID(),
    bruno: randomUUID(),
    diana: randomUUID(),
    people: {
      alice: randomUUID(),
      bruno: randomUUID(),
      child: randomUUID(),
      grandparent: randomUUID(),
      diana: randomUUID(),
    },
    assets: { joint: randomUUID(), own: randomUUID(), proposed: randomUUID() },
  };
  const { caseId, otherCaseId, alice, bruno, diana, people, assets } = family;
  await withClient(adminTarget(database), async (client) => {
    const run = (text: string, values: unknown[]) => client.query(text, values);
    await run(`INSERT INTO cases.case_file (id) VALUES ($1), ($2)`, [caseId, otherCaseId]);
    await run(
      `INSERT INTO cases.member (account_id, case_id) VALUES ($1, $4), ($2, $4), ($3, $5)`,
      [alice, bruno, diana, caseId, otherCaseId],
    );
    await run(
      `INSERT INTO cases.person (id, case_id, keeper_account_id, account_id, display_name, case_member)
       VALUES ($1, $6, $8, $8, 'Alice', true), ($2, $6, $9, $9, 'Bruno', true),
              ($3, $6, $8, NULL, 'Child', true), ($4, $6, $9, NULL, 'Grandparent', false),
              ($5, $7, $10, $10, 'Diana', true)`,
      [
        people.alice,
        people.bruno,
        people.child,
        people.grandparent,
        people.diana,
        caseId,
        otherCaseId,
        alice,
        bruno,
        diana,
      ],
    );
    for (const person of Object.values(people)) {
      await run(`INSERT INTO cases.person_profile (person_id, facts) VALUES ($1, '{}')`, [person]);
    }
    await run(
      `INSERT INTO cases.person_finances (person_id, incomes) VALUES ($1, '[]'), ($2, '[]')`,
      [people.alice, people.bruno],
    );
    await run(
      `INSERT INTO cases.dependence (case_id, person_id, depends_on_id) VALUES ($1, $2, $3)`,
      [caseId, people.child, people.alice],
    );
    await run(
      `INSERT INTO cases.relationship (case_id, kind, from_person_id, to_person_id)
       VALUES ($1, 'parent', $2, $4), ($1, 'parent', $3, $4), ($1, 'parent', $5, $3)`,
      [caseId, people.alice, people.bruno, people.child, people.grandparent],
    );
    await run(
      `INSERT INTO cases.share (case_id, person_id, grantee_account_id, scope)
       VALUES ($1, $2, $3, 'profile')`,
      [caseId, people.child, bruno],
    );
    for (const id of Object.values(assets)) {
      await run(
        `INSERT INTO cases.asset (id, case_id, kind, value_amount, value_currency, valued_at)
         VALUES ($1, $2, 'real_estate', 500000, 'BRL', '2026-01-01')`,
        [id, caseId],
      );
    }
    await run(
      `INSERT INTO cases.asset_owner (case_id, asset_id, person_id, share, confirmed)
       VALUES ($1, $2, $5, 0.5, true), ($1, $2, $6, 0.5, true), ($1, $3, $5, 1, true),
              ($1, $4, $5, 0.6, true), ($1, $4, $6, 0.4, false)`,
      [caseId, assets.joint, assets.own, assets.proposed, people.alice, people.bruno],
    );
  });
  return family;
}

let family: Family;
beforeAll(async () => {
  database = await freshDatabase();
  await migrate(migratorTarget(database), await realMigrations(), await containerPolicy());
  family = await seedFamily();
});
afterAll(async () => {
  await dropDatabase(database);
});

interface AsOptions {
  /** Commits instead of rolling back, for checks that need the admin's view afterwards. */
  readonly commit?: boolean;
}

/** Runs `work` as the role, in a transaction acting for `account`. */
async function as<T>(
  role: 'app_api' | 'app_jobs',
  account: string | undefined,
  work: (client: pg.Client) => Promise<T>,
  { commit = false }: AsOptions = {},
): Promise<T> {
  return withClient(roleTarget(database, role), async (client) => {
    await client.query('BEGIN');
    try {
      if (account !== undefined) await actFor(client, account);
      const result = await work(client);
      if (commit) await client.query('COMMIT');
      return result;
    } finally {
      if (!commit) await client.query('ROLLBACK');
    }
  });
}

const actFor = (client: pg.Client, account: string) =>
  client.query(`SELECT pg_catalog.set_config('app.account_id', $1, true)`, [account]);

const ids = async (client: pg.Client, sql: string, values: unknown[] = []) =>
  (await client.query<{ id: string }>(sql, values)).rows.map((row) => row.id).sort();

const sorted = (...values: string[]) => [...values].sort();

/** What the identity sees of every table, as IDs. */
async function visible(client: pg.Client) {
  return {
    cases: await ids(client, 'SELECT id FROM cases.case_file'),
    members: await ids(client, 'SELECT account_id AS id FROM cases.member'),
    people: await ids(client, 'SELECT id FROM cases.person'),
    profiles: await ids(client, 'SELECT person_id AS id FROM cases.person_profile'),
    finances: await ids(client, 'SELECT person_id AS id FROM cases.person_finances'),
    dependence: await ids(client, 'SELECT person_id AS id FROM cases.dependence'),
    relationships: (await client.query('SELECT 1 FROM cases.relationship')).rowCount,
    shares: await ids(client, 'SELECT person_id AS id FROM cases.share'),
    assets: await ids(client, 'SELECT id FROM cases.asset'),
    owners: await ids(
      client,
      `SELECT asset_id || ':' || person_id || ':' || confirmed AS id FROM cases.asset_owner`,
    ),
  };
}

const ownerRow = (asset: string, person: string, confirmed: boolean) =>
  `${asset}:${person}:${String(confirmed)}`;

/** Whether a statement is refused, rather than filtered to no rows. */
async function refused(client: pg.Client, sql: string, values: unknown[] = []) {
  await client.query('SAVEPOINT attempt');
  try {
    await client.query(sql, values);
    return 'allowed';
  } catch (error) {
    return (error as { code?: string }).code ?? 'error';
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT attempt');
  }
}

const insufficientPrivilege = '42501';
const foreignKeyViolation = '23503';
const checkViolation = '23514';

async function countAsAdmin(sql: string, values: unknown[] = []) {
  return withClient(adminTarget(database), async (client) => {
    const result = await client.query<{ n: number }>(`SELECT count(*)::int AS n ${sql}`, values);
    return result.rows[0]?.n ?? -1;
  });
}

/** Resolves once the backend waits on a lock, so a race test runs the interleaving it means to. */
async function waitForLock(pid: number | undefined) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const waiting = await countAsAdmin(
      "FROM pg_catalog.pg_stat_activity WHERE pid = $1 AND wait_event_type = 'Lock'",
      [pid],
    );
    if (waiting === 1) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The second transaction never waited on a lock');
}

describe('the case schema access matrix (spec 0007, R1)', () => {
  it('forces row-level security on every case table', async () => {
    const shape = await withClient(adminTarget(database), async (client) => {
      const result = await client.query<{ name: string; forced: boolean }>(
        `SELECT c.relname AS name, c.relrowsecurity AND c.relforcerowsecurity AS forced
           FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'cases' AND c.relkind IN ('r', 'p', 'v', 'm', 'f') ORDER BY 1`,
      );
      return result.rows;
    });
    expect(shape).toEqual(tables.map((name) => ({ name, forced: true })));
  });

  it('gives app_api reads, the keeper writes and no write that crosses keepers', async () => {
    const granted = await withClient(adminTarget(database), async (client) => {
      const result = await client.query<{ table: string; privilege: string; columns: string[] }>(
        `SELECT c.relname AS table, p.privilege,
                ARRAY(SELECT a.attname::text FROM pg_catalog.pg_attribute a
                       WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
                         AND pg_catalog.has_column_privilege('app_api', c.oid, a.attnum, p.privilege)
                       ORDER BY a.attnum) AS columns
           FROM pg_catalog.pg_class c
           JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          CROSS JOIN (VALUES ('INSERT'), ('UPDATE')) AS p(privilege)
          WHERE n.nspname = 'cases' AND c.relkind = 'r' ORDER BY 1, 2`,
      );
      return Object.fromEntries(
        result.rows
          .filter((row) => row.columns.length > 0)
          .map((row) => [`${row.table} ${row.privilege}`, row.columns]),
      );
    });
    expect(granted).toEqual({
      'asset UPDATE': [
        'kind',
        'value_amount',
        'value_currency',
        'valued_at',
        'liquid',
        'sold',
        'updated_at',
        'country',
        'operating_since',
        'employees',
      ],
      'answer_proposal INSERT': [
        'case_id',
        'person_id',
        'question_id',
        'author_account_id',
        'answer',
      ],
      'answer_proposal UPDATE': ['status', 'decided_at'],
      'asset_owner UPDATE': ['confirmed'],
      'checklist_mark INSERT': [
        'case_id',
        'person_id',
        'route_id',
        'document_id',
        'state',
        'vault_document_id',
        'vault_owner_id',
      ],
      'checklist_mark UPDATE': ['state', 'vault_document_id', 'vault_owner_id', 'updated_at'],
      'comparison_preferences INSERT': ['account_id', 'case_id', 'preferences'],
      'comparison_preferences UPDATE': ['preferences', 'updated_at'],
      'dependence INSERT': ['case_id', 'person_id', 'depends_on_id'],
      'family_brief INSERT': ['account_id', 'case_id', 'text'],
      'family_brief UPDATE': ['text', 'updated_at'],
      'family_report INSERT': [
        'account_id',
        'case_id',
        'style',
        'document',
        'fingerprints',
        'brief_updated_at',
        'model',
        'prompt_version',
        'input_tokens',
        'output_tokens',
        'cache_read_tokens',
        'cache_write_tokens',
        'dropped',
      ],
      'feudo_link INSERT': [
        'case_id',
        'person_id',
        'line',
        'reference',
        'asset_id',
        'imported',
        'adjusted',
      ],
      'feudo_link UPDATE': ['asset_id', 'imported', 'adjusted', 'updated_at'],
      'person INSERT': ['id', 'case_id', 'keeper_account_id', 'display_name', 'case_member'],
      'person UPDATE': ['display_name', 'case_member'],
      'person_finances INSERT': ['person_id', 'incomes', 'assets_recorded_in_full'],
      'person_finances UPDATE': ['incomes', 'assets_recorded_in_full', 'updated_at'],
      'person_profile INSERT': ['person_id', 'facts', 'dependence_answered', 'answered_questions'],
      'person_profile UPDATE': ['facts', 'dependence_answered', 'updated_at', 'answered_questions'],
      'plan_move INSERT': ['case_id', 'position', 'stage', 'route_id', 'principal_id'],
      'plan_move_dependent INSERT': ['move_id', 'case_id', 'person_id'],
      'relationship INSERT': ['id', 'case_id', 'kind', 'from_person_id', 'to_person_id', 'details'],
      'relationship UPDATE': ['details'],
      'report_grant INSERT': ['report_id', 'case_id', 'author_account_id', 'account_id'],
      'report_request INSERT': ['account_id', 'case_id', 'style', 'locale'],
      'report_request UPDATE': ['ended_at', 'failure', 'report_id'],
      'report_rule_request INSERT': [
        'report_id',
        'account_id',
        'route_id',
        'outcome',
        'request_id',
      ],
      'rule_report INSERT': [
        'case_id',
        'reporter_account_id',
        'route_id',
        'version_number',
        'requirement_id',
        'reason',
        'note',
      ],
      'share INSERT': ['case_id', 'person_id', 'grantee_account_id', 'scope'],
    });
  });

  it('lets app_jobs read and delete only members, people, rule reports, comparison preferences, family briefs, family reports, their grants, report requests and their rule requests, and the other roles nothing', async () => {
    const access = await withClient(adminTarget(database), async (client) => {
      const result = await client.query<{ role: string; table: string; privilege: string }>(
        `SELECT r.role, c.relname AS table, p.privilege
           FROM pg_catalog.unnest($1::text[]) AS r(role)
          CROSS JOIN pg_catalog.pg_class c
           JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
                             ('REFERENCES'), ('TRIGGER')) AS p(privilege)
          WHERE n.nspname = 'cases' AND c.relkind = 'r'
            AND (pg_catalog.has_table_privilege(r.role, c.oid, p.privilege)
              OR CASE WHEN p.privilege IN ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
                      THEN pg_catalog.has_any_column_privilege(r.role, c.oid, p.privilege)
                      ELSE false END)
          ORDER BY 1, 2, 3`,
        [[...runtimeRoles.filter((role) => role !== 'app_api'), ...retiredRoles, ...definerRoles]],
      );
      return result.rows.map(({ role, table, privilege }) => `${role} ${table} ${privilege}`);
    });
    expect(access).toEqual([
      'app_jobs answer_proposal DELETE',
      'app_jobs answer_proposal SELECT',
      'app_jobs comparison_preferences DELETE',
      'app_jobs comparison_preferences SELECT',
      'app_jobs family_brief DELETE',
      'app_jobs family_brief SELECT',
      'app_jobs family_report DELETE',
      'app_jobs family_report SELECT',
      'app_jobs member DELETE',
      'app_jobs member SELECT',
      'app_jobs person DELETE',
      'app_jobs person SELECT',
      'app_jobs report_grant DELETE',
      'app_jobs report_grant SELECT',
      'app_jobs report_request DELETE',
      'app_jobs report_request SELECT',
      'app_jobs report_rule_request DELETE',
      'app_jobs report_rule_request SELECT',
      'app_jobs rule_report DELETE',
      'app_jobs rule_report SELECT',
      'cases_definer asset DELETE',
      'cases_definer asset INSERT',
      'cases_definer asset SELECT',
      'cases_definer asset_owner INSERT',
      'cases_definer asset_owner SELECT',
      'cases_definer asset_owner UPDATE',
      'cases_definer case_file DELETE',
      'cases_definer case_file INSERT',
      'cases_definer case_file SELECT',
      'cases_definer family_report SELECT',
      'cases_definer member INSERT',
      'cases_definer member SELECT',
      'cases_definer person INSERT',
      'cases_definer person SELECT',
      'cases_definer person UPDATE',
      'cases_definer rule_report SELECT',
      'cases_definer rule_report UPDATE',
      'cases_definer share DELETE',
      'cases_definer share SELECT',
    ]);
  });

  it('runs the definer functions as cases_definer, callable by app_api only where it needs them', async () => {
    const functions = await withClient(adminTarget(database), async (client) => {
      const result = await client.query<{
        name: string;
        owner: string;
        definer: boolean;
        config: string[];
        callers: string[];
      }>(
        `SELECT p.proname AS name, pg_catalog.pg_get_userbyid(p.proowner) AS owner,
                p.prosecdef AS definer, p.proconfig AS config,
                ARRAY(SELECT r.rolname::text FROM pg_catalog.pg_roles r
                       WHERE r.rolname = ANY ($1::text[])
                         AND pg_catalog.has_function_privilege(r.oid, p.oid, 'EXECUTE')
                       ORDER BY 1) AS callers
           FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'cases' ORDER BY 1`,
        [[...runtimeRoles, ...retiredRoles]],
      );
      return result.rows;
    });
    const definer = {
      owner: 'cases_definer',
      definer: true,
      config: ['search_path=pg_catalog, pg_temp'],
    };
    expect(functions).toEqual([
      { name: 'add_asset', ...definer, callers: ['app_api'] },
      { name: 'close_rule_reports', ...definer, callers: ['app_api'] },
      { name: 'create_case', ...definer, callers: ['app_api'] },
      { name: 'drop_empty_case', ...definer, callers: [] },
      { name: 'drop_unowned_asset', ...definer, callers: [] },
      { name: 'hand_over', ...definer, callers: ['app_api'] },
      { name: 'is_member', ...definer, callers: ['app_api'] },
      { name: 'join_case', ...definer, callers: ['app_api'] },
      { name: 'open_rule_reports', ...definer, callers: ['app_api'] },
      { name: 'rule_concern_authors', ...definer, callers: ['app_api'] },
      { name: 'set_owner', ...definer, callers: ['app_api'] },
    ]);
  });

  it('shows nothing without an identity', async () => {
    for (const role of ['app_api', 'app_jobs'] as const) {
      await as(role, undefined, async (client) => {
        if (role === 'app_jobs') {
          expect(await ids(client, 'SELECT account_id AS id FROM cases.member')).toEqual([]);
          expect(await ids(client, 'SELECT id FROM cases.person')).toEqual([]);
          return;
        }
        expect(await visible(client)).toEqual({
          cases: [],
          members: [],
          people: [],
          profiles: [],
          finances: [],
          dependence: [],
          relationships: 0,
          shares: [],
          assets: [],
          owners: [],
        });
      });
    }
  });

  it('shows a member the case, its people and relationships, and only the facts kept or shared', async () => {
    const { caseId, alice, bruno, people, assets } = family;
    expect(await as('app_api', alice, visible)).toEqual({
      cases: [caseId],
      members: sorted(alice, bruno),
      people: sorted(people.alice, people.bruno, people.child, people.grandparent),
      profiles: sorted(people.alice, people.child),
      finances: [people.alice],
      dependence: [people.child],
      relationships: 3,
      shares: [people.child],
      assets: sorted(assets.joint, assets.own, assets.proposed),
      // Bruno's share of the joint asset, and his pending row, stay Bruno's.
      owners: sorted(
        ownerRow(assets.joint, people.alice, true),
        ownerRow(assets.own, people.alice, true),
        ownerRow(assets.proposed, people.alice, true),
      ),
    });
    expect(await as('app_api', bruno, visible)).toEqual({
      cases: [caseId],
      members: sorted(alice, bruno),
      people: sorted(people.alice, people.bruno, people.child, people.grandparent),
      // The child's profile, and with it the child's dependence, is shared with Bruno.
      profiles: sorted(people.bruno, people.child, people.grandparent),
      finances: [people.bruno],
      dependence: [people.child],
      relationships: 3,
      shares: [people.child],
      // The proposed asset shows to Bruno's keeper through the pending row, to confirm or decline.
      assets: sorted(assets.joint, assets.proposed),
      owners: sorted(
        ownerRow(assets.joint, people.bruno, true),
        ownerRow(assets.proposed, people.bruno, false),
      ),
    });
  });

  it('shows a member of another case nothing of this one', async () => {
    const { otherCaseId, diana, people } = family;
    expect(await as('app_api', diana, visible)).toEqual({
      cases: [otherCaseId],
      members: [diana],
      people: [people.diana],
      profiles: [people.diana],
      finances: [],
      dependence: [],
      relationships: 0,
      shares: [],
      assets: [],
      owners: [],
    });
  });

  it('shows a finances share the shared person’s owner rows and their assets, never a co-owner’s', async () => {
    const { caseId, alice, bruno, people, assets } = family;
    await as('app_api', alice, async (client) => {
      await client.query(
        `INSERT INTO cases.share (case_id, person_id, grantee_account_id, scope)
         VALUES ($1, $2, $3, 'finances')`,
        [caseId, people.alice, bruno],
      );
      await actFor(client, bruno);
      const seen = await visible(client);
      expect(seen.finances).toEqual(sorted(people.alice, people.bruno));
      expect(seen.assets).toEqual(sorted(assets.joint, assets.own, assets.proposed));
      expect(seen.owners).toContain(ownerRow(assets.own, people.alice, true));
      // Revoking hides them again at once.
      await actFor(client, alice);
      await client.query(
        `DELETE FROM cases.share WHERE person_id = $1 AND grantee_account_id = $2 AND scope = 'finances'`,
        [people.alice, bruno],
      );
      await actFor(client, bruno);
      const after = await visible(client);
      expect(after.finances).toEqual([people.bruno]);
      expect(after.assets).toEqual(sorted(assets.joint, assets.proposed));
    });
  });

  it('hides a shared profile at once when the share is revoked', async () => {
    const { alice, bruno, people } = family;
    await as('app_api', alice, async (client) => {
      await client.query(
        `DELETE FROM cases.share WHERE person_id = $1 AND grantee_account_id = $2`,
        [people.child, bruno],
      );
      await actFor(client, bruno);
      const seen = await visible(client);
      expect(seen.profiles).toEqual(sorted(people.bruno, people.grandparent));
      expect(seen.dependence).toEqual([]);
      expect(seen.shares).toEqual([]);
    });
  });

  it('lets only the keeper write a person and the person’s facts', async () => {
    const { caseId, otherCaseId, alice, bruno, people } = family;
    await as('app_api', bruno, async (client) => {
      const changed = async (sql: string, values: unknown[]) =>
        (await client.query(sql, values)).rowCount;
      expect(
        await changed(`UPDATE cases.person SET display_name = 'X' WHERE id = $1`, [people.child]),
      ).toBe(0);
      expect(await changed(`DELETE FROM cases.person WHERE id = $1`, [people.alice])).toBe(0);
      expect(
        await changed(
          `UPDATE cases.person_profile SET facts = '{"studying":true}' WHERE person_id = $1`,
          [people.child],
        ),
      ).toBe(0);
      expect(
        await changed(`DELETE FROM cases.person_finances WHERE person_id = $1`, [people.alice]),
      ).toBe(0);
      expect(
        await changed(`DELETE FROM cases.dependence WHERE person_id = $1`, [people.child]),
      ).toBe(0);
      expect(await changed(`DELETE FROM cases.share WHERE person_id = $1`, [people.child])).toBe(0);
      expect(
        await refused(
          client,
          `INSERT INTO cases.person_finances (person_id, incomes) VALUES ($1, '[]')`,
          [people.child],
        ),
      ).toBe(insufficientPrivilege);
      expect(
        await refused(
          client,
          `INSERT INTO cases.dependence (case_id, person_id, depends_on_id) VALUES ($1, $2, $3)`,
          [caseId, people.child, people.bruno],
        ),
      ).toBe(insufficientPrivilege);
      expect(
        await refused(
          client,
          `INSERT INTO cases.share (case_id, person_id, grantee_account_id, scope) VALUES ($1, $2, $3, 'finances')`,
          [caseId, people.alice, bruno],
        ),
      ).toBe(insufficientPrivilege);
      // A person is added kept by the identity, without an account, in the identity's own case.
      expect(
        await refused(
          client,
          `INSERT INTO cases.person (case_id, keeper_account_id, account_id, display_name, case_member)
           VALUES ($1, $2, $2, 'Someone', true)`,
          [caseId, bruno],
        ),
      ).toBe(insufficientPrivilege);
      expect(
        await refused(
          client,
          `INSERT INTO cases.person (case_id, keeper_account_id, display_name, case_member)
           VALUES ($1, $2, 'Someone', true)`,
          [caseId, alice],
        ),
      ).toBe(insufficientPrivilege);
      expect(
        await refused(
          client,
          `INSERT INTO cases.person (case_id, keeper_account_id, display_name, case_member)
           VALUES ($1, $2, 'Someone', true)`,
          [otherCaseId, bruno],
        ),
      ).toBe(foreignKeyViolation);
      expect(
        await refused(
          client,
          `INSERT INTO cases.person (case_id, keeper_account_id, display_name, case_member)
           VALUES ($1, $2, 'Someone', false)`,
          [caseId, bruno],
        ),
      ).toBe('allowed');
      expect(
        await refused(client, `UPDATE cases.person SET keeper_account_id = $1 WHERE id = $2`, [
          bruno,
          people.child,
        ]),
      ).toBe(insufficientPrivilege);
    });
    await as('app_api', alice, async (client) => {
      expect(
        (
          await client.query(
            `UPDATE cases.person_profile SET facts = '{"studying":true}', dependence_answered = true WHERE person_id = $1`,
            [people.child],
          )
        ).rowCount,
      ).toBe(1);
      expect(
        (await client.query(`DELETE FROM cases.person WHERE id = $1`, [people.child])).rowCount,
      ).toBe(1);
      // Her own person goes only when she leaves the case.
      expect(
        (await client.query(`DELETE FROM cases.person WHERE id = $1`, [people.alice])).rowCount,
      ).toBe(0);
    });
  });

  it('lets the keeper of either person write a relationship, only within the case', async () => {
    const { caseId, otherCaseId, alice, diana, people } = family;
    const edge = (client: pg.Client, inCase: string, from: string, to: string) =>
      refused(
        client,
        `INSERT INTO cases.relationship (case_id, kind, from_person_id, to_person_id)
         VALUES ($1, 'spouse', $2, $3)`,
        [inCase, from, to],
      );
    await as('app_api', alice, async (client) => {
      expect(await edge(client, caseId, people.alice, people.bruno)).toBe('allowed');
      expect(await edge(client, caseId, people.bruno, people.grandparent)).toBe(
        insufficientPrivilege,
      );
      expect(await edge(client, caseId, people.alice, people.diana)).toBe(foreignKeyViolation);
      // Bruno's edge to his parent is only Bruno's to change.
      const changed = await client.query(
        `UPDATE cases.relationship SET details = '{"custody":"none"}' WHERE from_person_id = $1`,
        [people.grandparent],
      );
      expect(changed.rowCount).toBe(0);
    });
    await as('app_api', diana, async (client) => {
      expect(await edge(client, otherCaseId, people.diana, people.alice)).toBe(foreignKeyViolation);
    });
  });

  it('lets a confirmed owner’s keeper change an asset, and a co-owner’s keeper confirm a pending row', async () => {
    const { bruno, alice, people, assets } = family;
    await as('app_api', bruno, async (client) => {
      const value = (asset: string) =>
        client.query(`UPDATE cases.asset SET value_amount = 1 WHERE id = $1`, [asset]);
      expect((await value(assets.own)).rowCount).toBe(0);
      expect((await value(assets.proposed)).rowCount).toBe(0);
      expect((await value(assets.joint)).rowCount).toBe(1);
      expect(
        (
          await client.query(
            `UPDATE cases.asset_owner SET confirmed = true WHERE asset_id = $1 AND person_id = $2`,
            [assets.proposed, people.bruno],
          )
        ).rowCount,
      ).toBe(1);
      expect((await value(assets.proposed)).rowCount).toBe(1);
    });
    await as('app_api', alice, async (client) => {
      expect(
        await refused(
          client,
          `UPDATE cases.asset_owner SET confirmed = false WHERE asset_id = $1 AND person_id = $2`,
          [assets.own, people.alice],
        ),
      ).toBe(insufficientPrivilege);
      expect(
        (
          await client.query(`UPDATE cases.asset_owner SET confirmed = true WHERE person_id = $1`, [
            people.bruno,
          ])
        ).rowCount,
      ).toBe(0);
    });
  });

  it('refuses app_api the rows whose writes cross keepers, which go through cases_definer', async () => {
    const { caseId, alice, people, assets } = family;
    await as('app_api', alice, async (client) => {
      for (const [sql, values] of [
        [`INSERT INTO cases.case_file DEFAULT VALUES`, []],
        [`INSERT INTO cases.member (account_id, case_id) VALUES ($1, $2)`, [randomUUID(), caseId]],
        [
          `INSERT INTO cases.asset (case_id, kind, value_amount, value_currency, valued_at)
           VALUES ($1, 'cash', 1, 'BRL', '2026-01-01')`,
          [caseId],
        ],
        [
          `INSERT INTO cases.asset_owner (case_id, asset_id, person_id, share, confirmed)
           VALUES ($1, $2, $3, 0.1, true)`,
          [caseId, assets.joint, people.child],
        ],
        [`UPDATE cases.asset_owner SET share = 1 WHERE person_id = $1`, [people.alice]],
        [`UPDATE cases.person SET keeper_account_id = $1 WHERE id = $2`, [alice, people.child]],
        [`SELECT cases.drop_empty_case()`, []],
      ] as const) {
        expect(await refused(client, sql, [...values]), sql).toBe(insufficientPrivilege);
      }
    });
  });

  it('keeps names, shares and amounts within their bounds', async () => {
    const { caseId, alice, people } = family;
    await as('app_api', alice, async (client) => {
      const name = (displayName: string) =>
        refused(
          client,
          `INSERT INTO cases.person (case_id, keeper_account_id, display_name, case_member)
           VALUES ($1, $2, $3, true)`,
          [caseId, alice, displayName],
        );
      expect(await name('')).toBe(checkViolation);
      expect(await name(' Padded')).toBe(checkViolation);
      expect(await name('x'.repeat(81))).toBe(checkViolation);
      expect(await name('x'.repeat(80))).toBe('allowed');
      expect(
        await refused(client, `UPDATE cases.person_profile SET facts = '[]' WHERE person_id = $1`, [
          people.alice,
        ]),
      ).toBe(checkViolation);
      expect(
        await refused(
          client,
          `UPDATE cases.person_finances SET incomes = '{}' WHERE person_id = $1`,
          [people.alice],
        ),
      ).toBe(checkViolation);
      expect(
        await refused(
          client,
          `INSERT INTO cases.dependence (case_id, person_id, depends_on_id) VALUES ($1, $2, $2)`,
          [caseId, people.alice],
        ),
      ).toBe(checkViolation);
    });
  });
});

describe('cascades and erasure in the case schema (spec 0007, R1 and R9)', () => {
  it('deletes an asset with its last confirmed owner row, pending rows included, and not before', async () => {
    const own = await seedFamily();
    await as(
      'app_api',
      own.alice,
      async (client) => {
        await client.query(`DELETE FROM cases.asset_owner WHERE person_id = $1`, [
          own.people.alice,
        ]);
      },
      { commit: true },
    );
    const assets = await withClient(adminTarget(database), async (client) =>
      ids(client, 'SELECT id FROM cases.asset WHERE case_id = $1', [own.caseId]),
    );
    expect(assets).toEqual([own.assets.joint]);
    expect(
      await countAsAdmin('FROM cases.asset_owner WHERE asset_id = $1', [own.assets.proposed]),
    ).toBe(0);
  });

  it('lets a member leave, only themselves, taking their people, facts, shares and relationships', async () => {
    const leaving = await seedFamily();
    const { caseId, alice, bruno, people, assets } = leaving;
    const leave = 'DELETE FROM cases.member WHERE account_id = $1';
    await as('app_api', alice, async (client) => {
      expect((await client.query(leave, [bruno])).rowCount).toBe(0);
    });
    await as(
      'app_api',
      bruno,
      async (client) => {
        expect((await client.query(leave, [bruno])).rowCount).toBe(1);
      },
      { commit: true },
    );
    await as('app_api', alice, async (client) => {
      const seen = await visible(client);
      expect(seen.members).toEqual([alice]);
      expect(seen.people).toEqual(sorted(people.alice, people.child));
      expect(seen.relationships).toBe(1);
      expect(seen.shares).toEqual([]);
      expect(seen.assets).toEqual(sorted(assets.joint, assets.own, assets.proposed));
    });
    expect(await countAsAdmin('FROM cases.share WHERE case_id = $1', [caseId])).toBe(0);
    expect(
      await countAsAdmin('FROM cases.person_profile WHERE person_id = $1', [people.grandparent]),
    ).toBe(0);
    expect(await countAsAdmin('FROM cases.asset_owner WHERE person_id = $1', [people.bruno])).toBe(
      0,
    );
    expect(await countAsAdmin('FROM cases.case_file WHERE id = $1', [caseId])).toBe(1);
  });

  it('deletes the case with its last member', async () => {
    const ending = await seedFamily();
    for (const account of [ending.alice, ending.bruno]) {
      await as(
        'app_jobs',
        account,
        (client) => client.query('DELETE FROM cases.member WHERE account_id = $1', [account]),
        { commit: true },
      );
    }
    expect(await countAsAdmin('FROM cases.case_file WHERE id = $1', [ending.caseId])).toBe(0);
    for (const table of [
      'member',
      'person',
      'dependence',
      'asset',
      'asset_owner',
      'relationship',
      'share',
    ]) {
      expect(
        await countAsAdmin(`FROM cases.${table} WHERE case_id = $1`, [ending.caseId]),
        table,
      ).toBe(0);
    }
    expect(await countAsAdmin('FROM cases.case_file WHERE id = $1', [ending.otherCaseId])).toBe(1);
  });

  it('removes an asset, and a case, when its last two rows go in concurrent transactions', async () => {
    const racing = await seedFamily();
    const { assets, people, alice, bruno } = racing;
    /** Deletes in two open transactions, the second while the first has not committed. */
    async function race(
      role: 'app_api' | 'app_jobs',
      first: [string, string, unknown[]],
      second: [string, string, unknown[]],
    ) {
      await withClient(roleTarget(database, role), (one) =>
        withClient(roleTarget(database, role), async (two) => {
          for (const [client, [account, sql, values]] of [
            [one, first],
            [two, second],
          ] as const) {
            await client.query('BEGIN');
            await actFor(client, account);
            if (client === one) await client.query(sql, values);
          }
          const pid = (await two.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]
            ?.pid;
          const waiting = two.query(second[1], second[2]);
          await waitForLock(pid);
          await one.query('COMMIT');
          await waiting;
          await two.query('COMMIT');
        }),
      );
    }
    const removeOwnerRow = 'DELETE FROM cases.asset_owner WHERE asset_id = $1 AND person_id = $2';
    await race(
      'app_api',
      [alice, removeOwnerRow, [assets.joint, people.alice]],
      [bruno, removeOwnerRow, [assets.joint, people.bruno]],
    );
    expect(await countAsAdmin('FROM cases.asset WHERE id = $1', [assets.joint])).toBe(0);
    const leave = 'DELETE FROM cases.member WHERE account_id = $1';
    await race('app_jobs', [alice, leave, [alice]], [bruno, leave, [bruno]]);
    expect(await countAsAdmin('FROM cases.case_file WHERE id = $1', [racing.caseId])).toBe(0);
  });

  it('lets app_jobs under one identity erase nothing another account keeps', async () => {
    const { caseId, alice, people } = family;
    await as('app_jobs', alice, async (client) => {
      expect(await ids(client, 'SELECT id FROM cases.person WHERE case_id = $1', [caseId])).toEqual(
        sorted(people.alice, people.child),
      );
      expect((await client.query('DELETE FROM cases.person')).rowCount).toBe(2);
      expect((await client.query('DELETE FROM cases.member')).rowCount).toBe(1);
      for (const table of ['person_profile', 'asset', 'share']) {
        expect(await refused(client, `SELECT 1 FROM cases.${table}`), table).toBe(
          insufficientPrivilege,
        );
      }
    });
  });
});

describe('rule reports (spec 0007, R8)', () => {
  const report = (
    client: pg.Client,
    caseId: string,
    reporter: string,
    note: string | null = null,
  ) =>
    client.query(
      `INSERT INTO cases.rule_report
         (case_id, reporter_account_id, route_id, version_number, requirement_id, reason, note)
       VALUES ($1, $2, 'us-eb5', 1, 'capital', 'outdated', $3) RETURNING id`,
      [caseId, reporter, note],
    );

  it('lets a member report as themselves only, and shows each report to its reporter alone', async () => {
    const { caseId, otherCaseId, alice, bruno } = family;
    await as(
      'app_api',
      alice,
      async (client) => {
        await report(client, caseId, alice, 'Uma observação sintética');
        expect(await refused(client, ...insertAs(caseId, bruno))).toBe(insufficientPrivilege);
        expect(await refused(client, ...insertAs(otherCaseId, alice))).toBe(insufficientPrivilege);
        expect(
          await refused(
            client,
            `INSERT INTO cases.rule_report
               (case_id, reporter_account_id, route_id, version_number, requirement_id, reason, note)
             VALUES ($1, $2, 'us-eb5', 1, 'capital', 'outdated', $3)`,
            [caseId, alice, 'x'.repeat(501)],
          ),
        ).toBe(checkViolation);
        expect(
          await refused(client, `UPDATE cases.rule_report SET state = 'closed', closed_at = now()`),
        ).toBe(insufficientPrivilege);
        expect(await ids(client, 'SELECT note AS id FROM cases.rule_report')).toEqual([
          'Uma observação sintética',
        ]);
      },
      { commit: true },
    );
    expect(
      await as('app_api', bruno, (client) => ids(client, 'SELECT id FROM cases.rule_report')),
    ).toEqual([]);
  });

  it('counts open reports for approvers without a note, case or reporter, and closes them', async () => {
    const { caseId, alice, bruno } = family;
    await as('app_api', bruno, (client) => report(client, caseId, bruno), { commit: true });
    const open = await as('app_api', bruno, async (client) => {
      const result = await client.query<Record<string, unknown>>(
        'SELECT * FROM cases.open_rule_reports()',
      );
      return result.rows;
    });
    expect(open).toEqual([
      {
        route_id: 'us-eb5',
        version_number: 1,
        requirement_id: 'capital',
        reason: 'outdated',
        reports: '2',
      },
    ]);
    const closed = await as(
      'app_api',
      alice,
      async (client) =>
        (
          await client.query<{ n: number }>(
            `SELECT cases.close_rule_reports('us-eb5', 1, NULL) AS n`,
          )
        ).rows[0]?.n,
      { commit: true },
    );
    expect(closed).toBe(2);
    expect(await countAsAdmin(`FROM cases.rule_report WHERE state = 'open'`)).toBe(0);
  });

  it('lets app_jobs erase only the identity’s reports', async () => {
    const { alice, bruno } = family;
    const before = await countAsAdmin(`FROM cases.rule_report`);
    await as(
      'app_jobs',
      alice,
      async (client) => {
        await client.query('DELETE FROM cases.rule_report');
      },
      { commit: true },
    );
    expect(
      await countAsAdmin(`FROM cases.rule_report WHERE reporter_account_id = $1`, [alice]),
    ).toBe(0);
    expect(
      await countAsAdmin(`FROM cases.rule_report WHERE reporter_account_id = $1`, [bruno]),
    ).toBe(1);
    expect(before).toBe(2);
  });

  it('takes a member’s reports when they leave, and keeps the others’', async () => {
    const { caseId, alice, bruno } = await seedFamily();
    for (const reporter of [alice, bruno]) {
      await as('app_api', reporter, (client) => report(client, caseId, reporter), {
        commit: true,
      });
    }
    await as(
      'app_api',
      bruno,
      async (client) => {
        await client.query('DELETE FROM cases.member WHERE account_id = $1', [bruno]);
      },
      { commit: true },
    );
    const reportsOf = (reporter: string) =>
      countAsAdmin('FROM cases.rule_report WHERE case_id = $1 AND reporter_account_id = $2', [
        caseId,
        reporter,
      ]);
    expect(await reportsOf(bruno)).toBe(0);
    expect(await reportsOf(alice)).toBe(1);
  });
});

describe('the family plan (ADR-0040)', () => {
  const addMove = async (
    client: pg.Client,
    caseId: string,
    principal: string,
    taken: readonly string[] = [],
  ) => {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO cases.plan_move (case_id, position, stage, route_id, principal_id)
       VALUES ($1, 0, 1, 'qm-sample', $2) RETURNING id`,
      [caseId, principal],
    );
    const moveId = inserted.rows[0]?.id ?? '';
    for (const person of taken) {
      await client.query(
        `INSERT INTO cases.plan_move_dependent (move_id, case_id, person_id) VALUES ($1, $2, $3)`,
        [moveId, caseId, person],
      );
    }
    return moveId;
  };
  const moves = (client: pg.Client) =>
    ids(client, "SELECT principal_id || ':' || stage AS id FROM cases.plan_move");
  const taken = (client: pg.Client) =>
    ids(client, 'SELECT person_id AS id FROM cases.plan_move_dependent');

  it('lets every member of the case read, add and delete the plan, and nobody else', async () => {
    const { caseId, otherCaseId, alice, bruno, diana, people } = await seedFamily();
    const kept = await as(
      'app_api',
      alice,
      (client) => addMove(client, caseId, people.bruno, [people.child, people.grandparent]),
      { commit: true },
    );
    await as('app_api', bruno, async (client) => {
      expect(await moves(client)).toEqual([`${people.bruno}:1`]);
      expect(await taken(client)).toEqual(sorted(people.child, people.grandparent));
      expect(await refused(client, 'UPDATE cases.plan_move SET stage = 2')).toBe(
        insufficientPrivilege,
      );
      const deleted = await client.query('DELETE FROM cases.plan_move WHERE case_id = $1', [
        caseId,
      ]);
      expect(deleted.rowCount).toBe(1);
      expect(await taken(client)).toEqual([]);
    });
    await as('app_api', diana, async (client) => {
      expect(await moves(client)).toEqual([]);
      expect(await taken(client)).toEqual([]);
      expect(
        await refused(
          client,
          `INSERT INTO cases.plan_move_dependent (move_id, case_id, person_id) VALUES ($1, $2, $3)`,
          [kept, caseId, people.alice],
        ),
      ).toBe(insufficientPrivilege);
      expect((await client.query('DELETE FROM cases.plan_move_dependent')).rowCount).toBe(0);
      // A move of another case cannot be named under her own.
      expect(
        await refused(
          client,
          `INSERT INTO cases.plan_move_dependent (move_id, case_id, person_id) VALUES ($1, $2, $3)`,
          [kept, otherCaseId, people.alice],
        ),
      ).toBe(foreignKeyViolation);
      expect(
        await refused(
          client,
          `INSERT INTO cases.plan_move (case_id, position, stage, route_id, principal_id)
           VALUES ($1, 1, 1, 'qm-sample', $2)`,
          [caseId, people.alice],
        ),
      ).toBe(insufficientPrivilege);
      const deleted = await client.query('DELETE FROM cases.plan_move');
      expect(deleted.rowCount).toBe(0);
      // Her own case cannot name a person of another case.
      expect(
        await refused(
          client,
          `INSERT INTO cases.plan_move (case_id, position, stage, route_id, principal_id)
           VALUES ($1, 0, 1, 'qm-sample', $2)`,
          [otherCaseId, people.alice],
        ),
      ).toBe(foreignKeyViolation);
    });
    expect(await as('app_api', undefined, moves)).toEqual([]);
    expect(await countAsAdmin('FROM cases.plan_move_dependent WHERE move_id = $1', [kept])).toBe(2);
  });

  it('goes with the people it names', async () => {
    const { caseId, alice, people } = await seedFamily();
    await as('app_api', alice, (client) => addMove(client, caseId, people.alice, [people.child]), {
      commit: true,
    });
    await as(
      'app_api',
      alice,
      (client) => client.query('DELETE FROM cases.person WHERE id = $1', [people.child]),
      { commit: true },
    );
    expect(await countAsAdmin('FROM cases.plan_move_dependent WHERE case_id = $1', [caseId])).toBe(
      0,
    );
    expect(await countAsAdmin('FROM cases.plan_move WHERE case_id = $1', [caseId])).toBe(1);
  });

  it('refuses a stage or a place outside the plan’s bounds', async () => {
    const { caseId, alice, people } = await seedFamily();
    await as('app_api', alice, async (client) => {
      for (const [position, stage] of [
        [20, 1],
        [0, 0],
        [0, 7],
      ]) {
        expect(
          await refused(
            client,
            `INSERT INTO cases.plan_move (case_id, position, stage, route_id, principal_id)
             VALUES ($1, $2, $3, 'qm-sample', $4)`,
            [caseId, position, stage, people.alice],
          ),
        ).toBe(checkViolation);
      }
    });
  });
});

describe('comparison preferences (ADR-0026)', () => {
  const preferences = (weight: number) =>
    JSON.stringify({ weights: { climate: weight }, ratings: {}, ownCriteria: [], hidden: [] });
  const save = (client: pg.Client, caseId: string, account: string, weight: number) =>
    client.query(
      `INSERT INTO cases.comparison_preferences (account_id, case_id, preferences)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (account_id) DO UPDATE SET preferences = excluded.preferences, updated_at = now()`,
      [account, caseId, preferences(weight)],
    );
  const weights = (client: pg.Client) =>
    ids(
      client,
      `SELECT account_id || ':' || (preferences->'weights'->>'climate') AS id
         FROM cases.comparison_preferences`,
    );

  it('lets a member write only their own row, and shows each row to its member alone', async () => {
    const { caseId, otherCaseId, alice, bruno, diana } = await seedFamily();
    await as('app_api', alice, (client) => save(client, caseId, alice, 4), { commit: true });
    await as('app_api', bruno, (client) => save(client, caseId, bruno, 1), { commit: true });
    await as('app_api', diana, (client) => save(client, otherCaseId, diana, 2), { commit: true });
    await as('app_api', alice, async (client) => {
      expect(await weights(client)).toEqual([`${alice}:4`]);
      expect(await refused(client, ...insertPreferencesAs(caseId, bruno))).toBe(
        insufficientPrivilege,
      );
      expect(await refused(client, ...insertPreferencesAs(otherCaseId, alice))).toBe(
        insufficientPrivilege,
      );
      const updated = await client.query(
        `UPDATE cases.comparison_preferences SET preferences = '{}' WHERE account_id <> $1`,
        [alice],
      );
      expect(updated.rowCount).toBe(0);
      expect(
        await refused(client, `UPDATE cases.comparison_preferences SET account_id = $1`, [bruno]),
      ).toBe(insufficientPrivilege);
      expect(await refused(client, 'DELETE FROM cases.comparison_preferences')).toBe(
        insufficientPrivilege,
      );
      expect(
        await refused(
          client,
          `UPDATE cases.comparison_preferences SET preferences = '[]'::jsonb WHERE account_id = $1`,
          [alice],
        ),
      ).toBe(checkViolation);
    });
    for (const [account, expected] of [
      [bruno, `${bruno}:1`],
      [diana, `${diana}:2`],
    ] as const) {
      expect(await as('app_api', account, weights)).toEqual([expected]);
    }
    expect(await as('app_api', undefined, weights)).toEqual([]);
  });

  it('lets app_jobs erase only the identity’s row', async () => {
    const { caseId, alice, bruno } = await seedFamily();
    for (const account of [alice, bruno]) {
      await as('app_api', account, (client) => save(client, caseId, account, 3), { commit: true });
    }
    await as(
      'app_jobs',
      alice,
      async (client) => {
        expect(await weights(client)).toEqual([`${alice}:3`]);
        await client.query('DELETE FROM cases.comparison_preferences');
      },
      { commit: true },
    );
    const rowsOf = (account: string) =>
      countAsAdmin('FROM cases.comparison_preferences WHERE account_id = $1', [account]);
    expect(await rowsOf(alice)).toBe(0);
    expect(await rowsOf(bruno)).toBe(1);
  });

  it('takes a member’s row when they leave, and keeps the others’', async () => {
    const { caseId, alice, bruno } = await seedFamily();
    for (const account of [alice, bruno]) {
      await as('app_api', account, (client) => save(client, caseId, account, 3), { commit: true });
    }
    await as(
      'app_api',
      bruno,
      async (client) => {
        await client.query('DELETE FROM cases.member WHERE account_id = $1', [bruno]);
      },
      { commit: true },
    );
    const rowsOf = (account: string) =>
      countAsAdmin('FROM cases.comparison_preferences WHERE account_id = $1', [account]);
    expect(await rowsOf(bruno)).toBe(0);
    expect(await rowsOf(alice)).toBe(1);
  });
});

describe('family briefs (ADR-0043)', () => {
  const save = (client: pg.Client, caseId: string, account: string, text: string) =>
    client.query(
      `INSERT INTO cases.family_brief (account_id, case_id, text) VALUES ($1, $2, $3)
       ON CONFLICT (account_id) DO UPDATE SET text = excluded.text, updated_at = now()`,
      [account, caseId, text],
    );
  const texts = (client: pg.Client) =>
    ids(client, `SELECT account_id || ':' || text AS id FROM cases.family_brief`);

  // Policies key on the identity alone, so no role in the app, admin included, widens them.
  it('lets a member write and delete only their own brief, and shows it to them alone', async () => {
    const { caseId, otherCaseId, alice, bruno, diana } = await seedFamily();
    await as('app_api', alice, (client) => save(client, caseId, alice, 'a'), { commit: true });
    await as('app_api', bruno, (client) => save(client, caseId, bruno, 'b'), { commit: true });
    await as('app_api', diana, (client) => save(client, otherCaseId, diana, 'd'), { commit: true });
    await as('app_api', alice, async (client) => {
      expect(await texts(client)).toEqual([`${alice}:a`]);
      expect(await refused(client, ...insertBriefAs(caseId, bruno))).toBe(insufficientPrivilege);
      expect(await refused(client, ...insertBriefAs(otherCaseId, alice))).toBe(
        insufficientPrivilege,
      );
      const updated = await client.query(
        `UPDATE cases.family_brief SET text = 'x' WHERE account_id <> $1`,
        [alice],
      );
      expect(updated.rowCount).toBe(0);
      const deleted = await client.query(`DELETE FROM cases.family_brief WHERE account_id <> $1`, [
        alice,
      ]);
      expect(deleted.rowCount).toBe(0);
      expect(await refused(client, `UPDATE cases.family_brief SET account_id = $1`, [bruno])).toBe(
        insufficientPrivilege,
      );
      expect(
        await refused(client, `UPDATE cases.family_brief SET text = '' WHERE account_id = $1`, [
          alice,
        ]),
      ).toBe(checkViolation);
      expect(await refused(client, `UPDATE cases.family_brief SET text = repeat('a', 4001)`)).toBe(
        checkViolation,
      );
    });
    // An admin of the app, Diana here, still reads only her own.
    await withClient(adminTarget(database), (client) =>
      client.query(
        `INSERT INTO knowledge.admin_grant (kind, grantee_account_id, actor_account_id, actor_basis, step_up_id)
         VALUES ('grant', $1, $2, 'owner_list', $3)`,
        [diana, alice, randomUUID()],
      ),
    );
    for (const [account, expected] of [
      [bruno, `${bruno}:b`],
      [diana, `${diana}:d`],
    ] as const) {
      expect(await as('app_api', account, texts)).toEqual([expected]);
    }
    expect(await as('app_api', undefined, texts)).toEqual([]);
    await as(
      'app_api',
      alice,
      async (client) => {
        await client.query('DELETE FROM cases.family_brief');
      },
      { commit: true },
    );
    const rowsOf = (account: string) =>
      countAsAdmin('FROM cases.family_brief WHERE account_id = $1', [account]);
    expect(await rowsOf(alice)).toBe(0);
    expect(await rowsOf(bruno)).toBe(1);
  });

  it('lets app_jobs erase only the identity’s brief, and takes it when its member leaves', async () => {
    const { caseId, alice, bruno } = await seedFamily();
    for (const account of [alice, bruno]) {
      await as('app_api', account, (client) => save(client, caseId, account, 'x'), {
        commit: true,
      });
    }
    await as(
      'app_jobs',
      alice,
      async (client) => {
        expect(await texts(client)).toEqual([`${alice}:x`]);
        await client.query('DELETE FROM cases.family_brief');
      },
      { commit: true },
    );
    const rowsOf = (account: string) =>
      countAsAdmin('FROM cases.family_brief WHERE account_id = $1', [account]);
    expect(await rowsOf(alice)).toBe(0);
    expect(await rowsOf(bruno)).toBe(1);
    await as(
      'app_api',
      bruno,
      async (client) => {
        await client.query('DELETE FROM cases.member WHERE account_id = $1', [bruno]);
      },
      { commit: true },
    );
    expect(await rowsOf(bruno)).toBe(0);
  });
});

describe('answer proposals (ADR-0045)', () => {
  const propose = (client: pg.Client, family: Family, person: string, author: string) =>
    client.query<{ id: string }>(
      `INSERT INTO cases.answer_proposal (case_id, person_id, question_id, author_account_id, answer)
       VALUES ($1, $2, 'birthDate', $3, '{"questionId": "birthDate", "answer": "1984"}')
       RETURNING id`,
      [family.caseId, person, author],
    );
  const seen = (client: pg.Client) =>
    ids(
      client,
      `SELECT person_id || ':' || author_account_id || ':' || status AS id FROM cases.answer_proposal`,
    );

  it('shows a third member of the case none of the others’ proposals, though they may propose', async () => {
    const family = await seedFamily();
    const { caseId, alice, bruno, people } = family;
    const carla = randomUUID();
    await withClient(adminTarget(database), (client) =>
      client.query(`INSERT INTO cases.member (account_id, case_id) VALUES ($1, $2)`, [
        carla,
        caseId,
      ]),
    );
    await as('app_api', alice, (client) => propose(client, family, people.bruno, alice), {
      commit: true,
    });
    await as('app_api', bruno, (client) => propose(client, family, people.child, bruno), {
      commit: true,
    });
    await as('app_api', carla, async (client) => {
      expect(await seen(client)).toEqual([]);
      const closed = await client.query(
        `UPDATE cases.answer_proposal SET status = 'declined', decided_at = now()`,
      );
      expect(closed.rowCount).toBe(0);
      expect((await client.query('DELETE FROM cases.answer_proposal')).rowCount).toBe(0);
      await propose(client, family, people.bruno, carla);
      expect(await seen(client)).toEqual([`${people.bruno}:${carla}:open`]);
    });
  });

  it('lets a member propose for a person they do not keep, read by the author and the keeper alone', async () => {
    const family = await seedFamily();
    const { caseId, alice, bruno, diana, people } = family;
    // Alice for Bruno and for his parent; Bruno for Alice's child.
    await as(
      'app_api',
      alice,
      async (client) => {
        await propose(client, family, people.bruno, alice);
        await propose(client, family, people.grandparent, alice);
      },
      { commit: true },
    );
    await as('app_api', bruno, (client) => propose(client, family, people.child, bruno), {
      commit: true,
    });
    await as('app_api', alice, async (client) => {
      expect(await seen(client)).toEqual(
        sorted(
          `${people.bruno}:${alice}:open`,
          `${people.grandparent}:${alice}:open`,
          `${people.child}:${bruno}:open`,
        ),
      );
      // Not for a person she keeps, not as someone else, not in another case, not closed.
      expect(await refused(client, ...proposeAs(caseId, people.child, alice))).toBe(
        insufficientPrivilege,
      );
      expect(await refused(client, ...proposeAs(caseId, people.alice, bruno))).toBe(
        insufficientPrivilege,
      );
      expect(await refused(client, ...proposeAs(family.otherCaseId, people.diana, alice))).toBe(
        insufficientPrivilege,
      );
      expect(await refused(client, ...proposeAs(caseId, people.diana, alice))).toBe(
        foreignKeyViolation,
      );
      expect(
        await refused(
          client,
          `INSERT INTO cases.answer_proposal (case_id, person_id, question_id, author_account_id, answer)
           VALUES ($1, $2, 'studying', $3, '{"questionId": "birthDate", "answer": true}')`,
          [caseId, people.bruno, alice],
        ),
      ).toBe(checkViolation);
      // She cannot change her own answer in place, nor close it.
      expect(await refused(client, `UPDATE cases.answer_proposal SET answer = '{}'`)).toBe(
        insufficientPrivilege,
      );
      const closed = await client.query(
        `UPDATE cases.answer_proposal SET status = 'accepted', decided_at = now()
          WHERE author_account_id = $1`,
        [alice],
      );
      expect(closed.rowCount).toBe(0);
      // She closes Bruno's proposal on her child, and deletes only her own.
      const decided = await client.query(
        `UPDATE cases.answer_proposal SET status = 'declined', decided_at = now()
          WHERE person_id = $1`,
        [people.child],
      );
      expect(decided.rowCount).toBe(1);
      const reopened = await client.query(
        `UPDATE cases.answer_proposal SET status = 'open', decided_at = NULL WHERE person_id = $1`,
        [people.child],
      );
      expect(reopened.rowCount).toBe(0);
      const deleted = await client.query('DELETE FROM cases.answer_proposal');
      expect(deleted.rowCount).toBe(2);
    });
    await as('app_api', bruno, async (client) => {
      expect(await seen(client)).toEqual(
        sorted(
          `${people.bruno}:${alice}:open`,
          `${people.grandparent}:${alice}:open`,
          `${people.child}:${bruno}:open`,
        ),
      );
    });
    // Diana, in another case, and an anonymous request see none.
    expect(await as('app_api', diana, seen)).toEqual([]);
    expect(await as('app_api', undefined, seen)).toEqual([]);
  });

  it('lets app_jobs erase only the identity’s proposals, and takes them with the person and the member', async () => {
    const family = await seedFamily();
    const { alice, bruno, people } = family;
    await as(
      'app_api',
      alice,
      async (client) => {
        await propose(client, family, people.bruno, alice);
        await propose(client, family, people.grandparent, alice);
      },
      { commit: true },
    );
    await as('app_api', bruno, (client) => propose(client, family, people.child, bruno), {
      commit: true,
    });
    const rowsBy = (account: string) =>
      countAsAdmin('FROM cases.answer_proposal WHERE author_account_id = $1', [account]);
    await as(
      'app_api',
      bruno,
      (client) => client.query('DELETE FROM cases.person WHERE id = $1', [people.grandparent]),
      { commit: true },
    );
    expect(await rowsBy(alice)).toBe(1);
    await as(
      'app_jobs',
      bruno,
      async (client) => {
        expect(await seen(client)).toEqual([`${people.child}:${bruno}:open`]);
        await client.query('DELETE FROM cases.answer_proposal');
      },
      { commit: true },
    );
    expect(await rowsBy(bruno)).toBe(0);
    expect(await rowsBy(alice)).toBe(1);
    await as(
      'app_api',
      alice,
      (client) => client.query('DELETE FROM cases.member WHERE account_id = $1', [alice]),
      { commit: true },
    );
    expect(await rowsBy(alice)).toBe(0);
  });
});

describe('family reports (#564)', () => {
  const write = (client: pg.Client, caseId: string, account: string) =>
    client.query<{ id: string }>(
      `INSERT INTO cases.family_report (account_id, case_id, style, document, fingerprints,
         model, prompt_version, dropped)
       VALUES ($1, $2, 'dossier', '{"schemaVersion": 1}', '[]', 'fake', 'report-1', 0)
       RETURNING id`,
      [account, caseId],
    );
  const ask = (client: pg.Client, caseId: string, account: string) =>
    client.query<{ id: string }>(
      `INSERT INTO cases.report_request (account_id, case_id, style, locale)
       VALUES ($1, $2, 'journey', 'pt-BR') RETURNING id`,
      [account, caseId],
    );
  const owners = (client: pg.Client, table: 'family_report' | 'report_request') =>
    ids(client, `SELECT account_id::text AS id FROM cases.${table}`);
  const seedReports = async () => {
    const family = await seedFamily();
    const { caseId, otherCaseId, alice, bruno, diana } = family;
    for (const [account, caseOf] of [
      [alice, caseId],
      [bruno, caseId],
      [diana, otherCaseId],
    ] as const) {
      await as(
        'app_api',
        account,
        async (client) => {
          await write(client, caseOf, account);
          await ask(client, caseOf, account);
        },
        { commit: true },
      );
    }
    return family;
  };
  const rowsOf = (table: 'family_report' | 'report_request', account: string) =>
    countAsAdmin(`FROM cases.${table} WHERE account_id = $1`, [account]);

  // Policies key on the identity alone, so no role in the app, admin included, widens them.
  it('shows each report and request to its author alone, an admin included, and lets nobody change a report', async () => {
    const { caseId, otherCaseId, alice, bruno, diana } = await seedReports();
    await as('app_api', alice, async (client) => {
      for (const table of ['family_report', 'report_request'] as const) {
        expect(await owners(client, table)).toEqual([alice]);
      }
      expect(await refused(client, ...insertReportAs(caseId, bruno))).toBe(insufficientPrivilege);
      expect(await refused(client, ...insertReportAs(otherCaseId, alice))).toBe(
        insufficientPrivilege,
      );
      for (const [caseOf, author] of [
        [caseId, bruno],
        [otherCaseId, alice],
      ] as const) {
        expect(
          await refused(
            client,
            `INSERT INTO cases.report_request (account_id, case_id, style, locale)
             VALUES ($1, $2, 'dossier', 'pt-BR')`,
            [author, caseOf],
          ),
        ).toBe(insufficientPrivilege);
      }
      expect(await refused(client, `UPDATE cases.family_report SET style = 'journey'`)).toBe(
        insufficientPrivilege,
      );
      expect(
        await refused(client, `UPDATE cases.report_request SET account_id = $1`, [bruno]),
      ).toBe(insufficientPrivilege);
      const ended = await client.query(
        `UPDATE cases.report_request SET ended_at = now() WHERE account_id <> $1`,
        [alice],
      );
      expect(ended.rowCount).toBe(0);
      const deleted = await client.query(`DELETE FROM cases.family_report WHERE account_id <> $1`, [
        alice,
      ]);
      expect(deleted.rowCount).toBe(0);
      expect(await refused(client, `DELETE FROM cases.report_request`)).toBe(insufficientPrivilege);
      expect(await refused(client, `UPDATE cases.report_request SET failure = 'unparsable'`)).toBe(
        checkViolation,
      );
    });
    await withClient(adminTarget(database), (client) =>
      client.query(
        `INSERT INTO knowledge.admin_grant (kind, grantee_account_id, actor_account_id, actor_basis, step_up_id)
         VALUES ('grant', $1, $2, 'owner_list', $3)`,
        [diana, alice, randomUUID()],
      ),
    );
    for (const table of ['family_report', 'report_request'] as const) {
      expect(await as('app_api', diana, (client) => owners(client, table))).toEqual([diana]);
      expect(await as('app_api', undefined, (client) => owners(client, table))).toEqual([]);
    }
    await as(
      'app_api',
      alice,
      async (client) => {
        await client.query('DELETE FROM cases.family_report');
      },
      { commit: true },
    );
    expect(await rowsOf('family_report', alice)).toBe(0);
    expect(await rowsOf('family_report', bruno)).toBe(1);
    // The request outlives its report, which it no longer names.
    expect(await countAsAdmin('FROM cases.report_request WHERE report_id IS NOT NULL')).toBe(0);
  });

  it('lets app_jobs find any request’s author, read only identifiers, and erase only the identity’s rows', async () => {
    const { alice, bruno, diana } = await seedReports();
    await as('app_jobs', undefined, async (client) => {
      // Other tests' rows share the database, so this looks at the seeded accounts only.
      const found = await ids(
        client,
        'SELECT account_id::text AS id FROM cases.report_request WHERE account_id = ANY($1::uuid[])',
        [[alice, bruno, diana]],
      );
      expect(found).toEqual(sorted(alice, bruno, diana));
      expect(await refused(client, 'SELECT style FROM cases.report_request')).toBe(
        insufficientPrivilege,
      );
      expect(await refused(client, 'SELECT document FROM cases.family_report')).toBe(
        insufficientPrivilege,
      );
      expect(await owners(client, 'family_report')).toEqual([]);
    });
    await as(
      'app_jobs',
      alice,
      async (client) => {
        expect(await owners(client, 'family_report')).toEqual([alice]);
        await client.query('DELETE FROM cases.family_report');
        await client.query('DELETE FROM cases.report_request');
      },
      { commit: true },
    );
    for (const table of ['family_report', 'report_request'] as const) {
      expect(await rowsOf(table, alice)).toBe(0);
      expect(await rowsOf(table, bruno)).toBe(1);
    }
  });

  it('keeps a report’s rule requests for its author alone, on their own report, unchangeable, and gone with the report', async () => {
    const { alice, bruno, diana } = await seedReports();
    const reportOf = async (account: string) =>
      (
        await withClient(adminTarget(database), (client) =>
          client.query<{ id: string }>('SELECT id FROM cases.family_report WHERE account_id = $1', [
            account,
          ]),
        )
      ).rows[0]?.id ?? '';
    const [aliceReport, brunoReport] = [await reportOf(alice), await reportOf(bruno)];
    const link = (reportId: string, account: string): [string, unknown[]] => [
      `INSERT INTO cases.report_rule_request (report_id, account_id, route_id, outcome, request_id)
       VALUES ($1, $2, 'qm-sample', 'filed', $3)`,
      [reportId, account, randomUUID()],
    ];
    await as(
      'app_api',
      alice,
      async (client) => {
        await client.query(...link(aliceReport, alice));
        expect(await refused(client, ...link(brunoReport, alice))).toBe(insufficientPrivilege);
        expect(await refused(client, ...link(brunoReport, bruno))).toBe(insufficientPrivilege);
        expect(
          await refused(client, `UPDATE cases.report_rule_request SET outcome = 'refused'`),
        ).toBe(insufficientPrivilege);
        expect(await refused(client, 'DELETE FROM cases.report_rule_request')).toBe(
          insufficientPrivilege,
        );
      },
      { commit: true },
    );
    const visible = (account: string | undefined) =>
      as('app_api', account, (client) =>
        ids(client, 'SELECT account_id::text AS id FROM cases.report_rule_request'),
      );
    expect(await visible(alice)).toEqual([alice]);
    expect(await visible(bruno)).toEqual([]);
    expect(await visible(diana)).toEqual([]);
    expect(await visible(undefined)).toEqual([]);
    await as(
      'app_jobs',
      bruno,
      async (client) => {
        await client.query('DELETE FROM cases.report_rule_request');
      },
      { commit: true },
    );
    expect(
      await countAsAdmin('FROM cases.report_rule_request WHERE account_id = $1', [alice]),
    ).toBe(1);
    await as(
      'app_api',
      alice,
      async (client) => {
        await client.query('DELETE FROM cases.family_report WHERE id = $1', [aliceReport]);
      },
      { commit: true },
    );
    expect(
      await countAsAdmin('FROM cases.report_rule_request WHERE account_id = $1', [alice]),
    ).toBe(0);
  });

  it('takes a member’s reports and requests when they leave, and keeps the others’', async () => {
    const { alice, bruno } = await seedReports();
    await as(
      'app_api',
      bruno,
      async (client) => {
        await client.query('DELETE FROM cases.member WHERE account_id = $1', [bruno]);
      },
      { commit: true },
    );
    for (const table of ['family_report', 'report_request'] as const) {
      expect(await rowsOf(table, bruno)).toBe(0);
      expect(await rowsOf(table, alice)).toBe(1);
    }
  });
});

describe('family report grants (#568)', () => {
  /** Alice's and Bruno's reports in one case, and Diana's in another. */
  const seedReports = async () => {
    const family = await seedFamily();
    const { caseId, otherCaseId, alice, bruno, diana } = family;
    const reports: Record<string, string> = {};
    for (const [account, caseOf] of [
      [alice, caseId],
      [bruno, caseId],
      [diana, otherCaseId],
    ] as const) {
      await as(
        'app_api',
        account,
        async (client) => {
          const { rows } = await client.query<{ id: string }>(
            `INSERT INTO cases.family_report (account_id, case_id, style, document, fingerprints,
               model, prompt_version, dropped)
             VALUES ($1, $2, 'dossier', '{"schemaVersion": 1}', '[]', 'fake', 'report-1', 0)
             RETURNING id`,
            [account, caseOf],
          );
          reports[account] = rows[0]?.id ?? '';
          await client.query(
            `INSERT INTO cases.report_request (account_id, case_id, style, locale)
             VALUES ($1, $2, 'journey', 'pt-BR')`,
            [account, caseOf],
          );
          await client.query(
            `INSERT INTO cases.family_brief (account_id, case_id, text) VALUES ($1, $2, 'Um relato.')`,
            [account, caseOf],
          );
        },
        { commit: true },
      );
    }
    const report = (account: string) => reports[account] ?? '';
    return { ...family, report };
  };
  const grant = (
    reportId: string,
    caseId: string,
    author: string,
    reader: string,
  ): [string, unknown[]] => [
    `INSERT INTO cases.report_grant (report_id, case_id, author_account_id, account_id)
     VALUES ($1, $2, $3, $4)`,
    [reportId, caseId, author, reader],
  ];
  const authors = (client: pg.Client, table: 'family_report' | 'report_request' | 'family_brief') =>
    ids(client, `SELECT account_id::text AS id FROM cases.${table}`);
  const readers = (client: pg.Client) =>
    ids(client, 'SELECT account_id::text AS id FROM cases.report_grant');
  const grantsOf = (reportId: string) =>
    countAsAdmin('FROM cases.report_grant WHERE report_id = $1', [reportId]);

  it('lets only the author share their report, with another member of its case, and nobody change a grant', async () => {
    const { caseId, otherCaseId, alice, bruno, diana, report } = await seedReports();
    await as(
      'app_api',
      alice,
      async (client) => {
        await client.query(...grant(report(alice), caseId, alice, bruno));
        // Someone else's report, a grant named as another author, the author themselves, an
        // account of another case and a report of another case are all refused.
        expect(await refused(client, ...grant(report(bruno), caseId, alice, bruno))).toBe(
          foreignKeyViolation,
        );
        expect(await refused(client, ...grant(report(bruno), caseId, bruno, alice))).toBe(
          insufficientPrivilege,
        );
        expect(await refused(client, ...grant(report(alice), caseId, alice, alice))).toBe(
          checkViolation,
        );
        expect(await refused(client, ...grant(report(alice), caseId, alice, diana))).toBe(
          foreignKeyViolation,
        );
        expect(await refused(client, ...grant(report(diana), otherCaseId, diana, alice))).toBe(
          insufficientPrivilege,
        );
        expect(
          await refused(client, 'UPDATE cases.report_grant SET account_id = $1', [diana]),
        ).toBe(insufficientPrivilege);
      },
      { commit: true },
    );
    await as('app_api', bruno, async (client) => {
      expect(await refused(client, ...grant(report(alice), caseId, alice, bruno))).toBe(
        insufficientPrivilege,
      );
      const deleted = await client.query('DELETE FROM cases.report_grant');
      expect(deleted.rowCount).toBe(0);
    });
    expect(await grantsOf(report(alice))).toBe(1);
  });

  it('widens the report alone to its reader: never the brief, the requests, or anyone else', async () => {
    const { caseId, alice, bruno, diana, report } = await seedReports();
    await as(
      'app_api',
      alice,
      (client) => client.query(...grant(report(alice), caseId, alice, bruno)),
      {
        commit: true,
      },
    );
    await as('app_api', bruno, async (client) => {
      expect(await authors(client, 'family_report')).toEqual(sorted(alice, bruno));
      expect(await authors(client, 'report_request')).toEqual([bruno]);
      expect(await authors(client, 'family_brief')).toEqual([bruno]);
      expect(await readers(client)).toEqual([bruno]);
      // Reading is all: the reader deletes nothing of the author's.
      const deleted = await client.query('DELETE FROM cases.family_report WHERE account_id = $1', [
        alice,
      ]);
      expect(deleted.rowCount).toBe(0);
    });
    await as('app_api', alice, async (client) => {
      expect(await authors(client, 'family_report')).toEqual([alice]);
      expect(await readers(client)).toEqual([bruno]);
    });
    await as('app_api', diana, async (client) => {
      expect(await authors(client, 'family_report')).toEqual([diana]);
      expect(await readers(client)).toEqual([]);
    });
    await as('app_api', undefined, async (client) => {
      expect(await authors(client, 'family_report')).toEqual([]);
      expect(await readers(client)).toEqual([]);
    });
  });

  it('takes the report away at once when the author removes the grant or the reader leaves', async () => {
    const { caseId, alice, bruno, report } = await seedReports();
    const share = () =>
      as(
        'app_api',
        alice,
        (client) => client.query(...grant(report(alice), caseId, alice, bruno)),
        {
          commit: true,
        },
      );
    const brunoSees = () => as('app_api', bruno, (client) => authors(client, 'family_report'));
    await share();
    await as(
      'app_api',
      alice,
      async (client) => {
        expect((await client.query('DELETE FROM cases.report_grant')).rowCount).toBe(1);
      },
      { commit: true },
    );
    expect(await brunoSees()).toEqual([bruno]);
    await share();
    await as(
      'app_api',
      bruno,
      (client) => client.query('DELETE FROM cases.member WHERE account_id = $1', [bruno]),
      { commit: true },
    );
    expect(await grantsOf(report(alice))).toBe(0);
    expect(await countAsAdmin('FROM cases.family_report WHERE id = $1', [report(alice)])).toBe(1);
  });

  it('goes with the report, and with the author leaving', async () => {
    const { caseId, alice, bruno, report } = await seedReports();
    await as(
      'app_api',
      bruno,
      (client) => client.query(...grant(report(bruno), caseId, bruno, alice)),
      { commit: true },
    );
    await as(
      'app_api',
      bruno,
      (client) => client.query('DELETE FROM cases.family_report WHERE id = $1', [report(bruno)]),
      { commit: true },
    );
    expect(await grantsOf(report(bruno))).toBe(0);
    await as(
      'app_api',
      alice,
      (client) => client.query(...grant(report(alice), caseId, alice, bruno)),
      { commit: true },
    );
    await as(
      'app_api',
      alice,
      (client) => client.query('DELETE FROM cases.member WHERE account_id = $1', [alice]),
      { commit: true },
    );
    expect(await grantsOf(report(alice))).toBe(0);
  });

  it('lets app_jobs read and erase only the grants that name the identity, on either side', async () => {
    const { caseId, alice, bruno, report } = await seedReports();
    await as(
      'app_api',
      alice,
      (client) => client.query(...grant(report(alice), caseId, alice, bruno)),
      {
        commit: true,
      },
    );
    await as(
      'app_api',
      bruno,
      (client) => client.query(...grant(report(bruno), caseId, bruno, alice)),
      {
        commit: true,
      },
    );
    await as('app_jobs', undefined, async (client) => {
      expect(await readers(client)).toEqual([]);
    });
    await as(
      'app_jobs',
      alice,
      async (client) => {
        expect(await readers(client)).toEqual(sorted(alice, bruno));
        await client.query('DELETE FROM cases.report_grant');
      },
      { commit: true },
    );
    expect(await grantsOf(report(alice))).toBe(0);
    expect(await grantsOf(report(bruno))).toBe(0);
  });
});

describe('checklist marks (spec #519)', () => {
  const markChild = (
    client: pg.Client,
    { caseId, people }: Family,
    owner: { document: string; account: string } | null = null,
  ) =>
    client.query(
      `INSERT INTO cases.checklist_mark
         (case_id, person_id, route_id, document_id, state, vault_document_id, vault_owner_id)
       VALUES ($1, $2, 'pt-d7', 'birth-certificate', 'had', $3, $4)`,
      [caseId, people.child, owner?.document ?? null, owner?.account ?? null],
    );
  const marks = (client: pg.Client) =>
    ids(client, `SELECT person_id || ':' || document_id AS id FROM cases.checklist_mark`);
  /** A confirmed vault document of the account's, which only the admin may plant. */
  const vaultDocument = async (account: string) =>
    withClient(adminTarget(database), async (client) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO vault.document (owner_id, type_key, size, sha256, object_key, label, confirmed_at)
         VALUES ($1, 'other', 1, decode(repeat('ab', 32), 'hex'), 'documents/' || gen_random_uuid(),
                 decode('01', 'hex'), now())
         RETURNING id`,
        [account],
      );
      return result.rows[0]?.id ?? '';
    });

  it('lets only the keeper write a mark, linking only their own document', async () => {
    const family = await seedFamily();
    const { alice, bruno, people } = family;
    const own = await vaultDocument(alice);
    const brunos = await vaultDocument(bruno);
    await as(
      'app_api',
      alice,
      (client) => markChild(client, family, { document: own, account: alice }),
      {
        commit: true,
      },
    );
    await as('app_api', alice, async (client) => {
      expect(
        await refused(
          client,
          `UPDATE cases.checklist_mark SET vault_document_id = $1, vault_owner_id = $2`,
          [brunos, bruno],
        ),
      ).toBe(insufficientPrivilege);
      expect(await refused(client, `UPDATE cases.checklist_mark SET state = 'missing'`)).toBe(
        checkViolation,
      );
      expect(
        await refused(
          client,
          `INSERT INTO cases.checklist_mark
             (case_id, person_id, route_id, document_id, state, vault_document_id, vault_owner_id)
           VALUES ($1, $2, 'pt-d7', 'passport', 'had', $3, $4)`,
          [family.caseId, people.child, brunos, bruno],
        ),
      ).toBe(insufficientPrivilege);
      expect(
        await refused(
          client,
          `INSERT INTO cases.checklist_mark (case_id, person_id, route_id, document_id, state)
           VALUES ($1, $2, 'pt-d7', 'passport', 'had')`,
          [family.caseId, people.bruno],
        ),
      ).toBe(insufficientPrivilege);
    });
    await as('app_api', bruno, async (client) => {
      expect(
        await refused(
          client,
          `INSERT INTO cases.checklist_mark (case_id, person_id, route_id, document_id, state)
           VALUES ($1, $2, 'pt-d7', 'passport', 'had')`,
          [family.caseId, people.child],
        ),
      ).toBe(insufficientPrivilege);
      const updated = await client.query(`UPDATE cases.checklist_mark SET state = 'missing'`);
      expect(updated.rowCount).toBe(0);
      const deleted = await client.query('DELETE FROM cases.checklist_mark');
      expect(deleted.rowCount).toBe(0);
    });
    expect(
      await countAsAdmin(`FROM cases.checklist_mark WHERE person_id = $1 AND state = 'had'`, [
        people.child,
      ]),
    ).toBe(1);
  });

  it('shows a mark to its keeper and to a member the checklist is shared with, and to no one else', async () => {
    const family = await seedFamily();
    const { caseId, alice, bruno, diana, people } = family;
    await as('app_api', alice, (client) => markChild(client, family), { commit: true });
    const mark = `${people.child}:birth-certificate`;
    expect(await as('app_api', alice, marks)).toEqual([mark]);
    // The child's profile is shared with Bruno, which shows no marks.
    expect(await as('app_api', bruno, marks)).toEqual([]);
    await withClient(adminTarget(database), (client) =>
      client.query(
        `INSERT INTO cases.share (case_id, person_id, grantee_account_id, scope)
         VALUES ($1, $2, $3, 'checklist')`,
        [caseId, people.child, bruno],
      ),
    );
    expect(await as('app_api', bruno, marks)).toEqual([mark]);
    // The checklist share reads, never writes.
    await as('app_api', bruno, async (client) => {
      expect(
        await refused(
          client,
          `INSERT INTO cases.checklist_mark (case_id, person_id, route_id, document_id, state)
           VALUES ($1, $2, 'pt-d7', 'passport', 'had')`,
          [caseId, people.child],
        ),
      ).toBe(insufficientPrivilege);
      expect(
        (await client.query(`UPDATE cases.checklist_mark SET state = 'missing'`)).rowCount,
      ).toBe(0);
      expect((await client.query('DELETE FROM cases.checklist_mark')).rowCount).toBe(0);
    });
    expect(await as('app_api', diana, marks)).toEqual([]);
    expect(await as('app_api', undefined, marks)).toEqual([]);
    expect(
      await as('app_jobs', alice, (client) =>
        refused(client, 'SELECT 1 FROM cases.checklist_mark'),
      ),
    ).toBe(insufficientPrivilege);
  });

  it('goes with its person, and clears only the link when the linked document goes', async () => {
    const family = await seedFamily();
    const { alice, people } = family;
    const own = await vaultDocument(alice);
    await as(
      'app_api',
      alice,
      (client) => markChild(client, family, { document: own, account: alice }),
      {
        commit: true,
      },
    );
    await withClient(adminTarget(database), (client) =>
      client.query('DELETE FROM vault.document WHERE id = $1', [own]),
    );
    expect(
      await countAsAdmin(
        `FROM cases.checklist_mark WHERE person_id = $1 AND vault_document_id IS NULL AND vault_owner_id IS NULL`,
        [people.child],
      ),
    ).toBe(1);
    await as(
      'app_api',
      alice,
      (client) => client.query('DELETE FROM cases.member WHERE account_id = $1', [alice]),
      {
        commit: true,
      },
    );
    expect(
      await countAsAdmin('FROM cases.checklist_mark WHERE person_id = $1', [people.child]),
    ).toBe(0);
  });
});

describe('Feudo import links (ADR-0048)', () => {
  const link = (
    caseId: string,
    person: string,
    line: 'position' | 'income',
    asset: string | null = null,
  ): [string, unknown[]] => [
    `INSERT INTO cases.feudo_link (case_id, person_id, line, reference, asset_id, imported)
     VALUES ($1, $2, $3, $4, $5, '{}')`,
    [caseId, person, line, `${line}-reference`, asset],
  ];
  const links = (client: pg.Client) =>
    ids(client, `SELECT person_id || ':' || line AS id FROM cases.feudo_link`);

  it('shows and lets each account write only its own person’s links, a kept person’s included', async () => {
    const { caseId, alice, bruno, people, assets } = await seedFamily();
    await as(
      'app_api',
      alice,
      async (client) => {
        await client.query(...link(caseId, people.alice, 'position', assets.joint));
        await client.query(...link(caseId, people.alice, 'income'));
        // Alice keeps the child, and still may not link anything to them: an import is your own.
        for (const person of [people.child, people.bruno]) {
          expect(await refused(client, ...link(caseId, person, 'income'))).toBe(
            insufficientPrivilege,
          );
        }
        expect(await refused(client, ...link(caseId, people.alice, 'position'))).toBe(
          checkViolation,
        );
        expect(
          await refused(client, 'UPDATE cases.feudo_link SET person_id = $1', [people.child]),
        ).toBe(insufficientPrivilege);
      },
      { commit: true },
    );
    await as('app_api', bruno, async (client) => {
      expect(await links(client)).toEqual([]);
      expect((await client.query(`UPDATE cases.feudo_link SET adjusted = true`)).rowCount).toBe(0);
      expect((await client.query('DELETE FROM cases.feudo_link')).rowCount).toBe(0);
      expect(await refused(client, ...link(caseId, people.bruno, 'position', assets.own))).toBe(
        foreignKeyViolation,
      );
    });
    expect(await as('app_api', alice, links)).toEqual(
      sorted(`${people.alice}:position`, `${people.alice}:income`),
    );
    expect(await as('app_api', undefined, links)).toEqual([]);
  });

  it('goes with the asset it names, and with its person', async () => {
    const { caseId, alice, people, assets } = await seedFamily();
    await as(
      'app_api',
      alice,
      async (client) => {
        await client.query(...link(caseId, people.alice, 'position', assets.own));
        await client.query(...link(caseId, people.alice, 'income'));
      },
      { commit: true },
    );
    const mine = () => countAsAdmin('FROM cases.feudo_link WHERE person_id = $1', [people.alice]);
    await withClient(adminTarget(database), (client) =>
      client.query('DELETE FROM cases.asset WHERE id = $1', [assets.own]),
    );
    expect(await mine()).toBe(1);
    await as(
      'app_api',
      alice,
      (client) => client.query('DELETE FROM cases.member WHERE account_id = $1', [alice]),
      { commit: true },
    );
    expect(await mine()).toBe(0);
  });
});

function insertPreferencesAs(caseId: string, account: string): [string, unknown[]] {
  return [
    `INSERT INTO cases.comparison_preferences (account_id, case_id, preferences)
     VALUES ($1, $2, '{}')`,
    [account, caseId],
  ];
}

function insertBriefAs(caseId: string, account: string): [string, unknown[]] {
  return [
    `INSERT INTO cases.family_brief (account_id, case_id, text) VALUES ($1, $2, 'x')`,
    [account, caseId],
  ];
}

function insertReportAs(caseId: string, account: string): [string, unknown[]] {
  return [
    `INSERT INTO cases.family_report (account_id, case_id, style, document, fingerprints,
       model, prompt_version, dropped)
     VALUES ($1, $2, 'dossier', '{}', '[]', 'fake', 'report-1', 0)`,
    [account, caseId],
  ];
}

function insertAs(caseId: string, reporter: string): [string, unknown[]] {
  return [
    `INSERT INTO cases.rule_report
       (case_id, reporter_account_id, route_id, version_number, requirement_id, reason)
     VALUES ($1, $2, 'us-eb5', 1, 'capital', 'outdated')`,
    [caseId, reporter],
  ];
}

function proposeAs(caseId: string, person: string, author: string): [string, unknown[]] {
  return [
    `INSERT INTO cases.answer_proposal (case_id, person_id, question_id, author_account_id, answer)
     VALUES ($1, $2, 'birthDate', $3, '{"questionId": "birthDate", "answer": "1984"}')`,
    [caseId, person, author],
  ];
}
