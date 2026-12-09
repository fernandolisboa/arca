import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/runner.ts';
import { retiredRoles, runtimeRoles } from '../../src/db/policy.ts';
import {
  adminTarget,
  containerPolicy,
  dropDatabase,
  freshDatabase,
  migratorTarget,
  realMigrations,
  withClient,
} from './support.ts';

/**
 * The access matrix over the real migrations (spec 0003, R1): which runtime role may touch the
 * auth schema, and how. Read from the catalog, so a grant added by any later migration shows up.
 */
let database: string;
beforeAll(async () => {
  database = await freshDatabase();
  await migrate(migratorTarget(database), await realMigrations(), await containerPolicy());
});
afterAll(async () => {
  await dropDatabase(database);
});

const authTables = [
  'account',
  'erased_account',
  'invite',
  'outbox',
  'passkey',
  'passkey_activation',
  'passkey_capability',
  'passkey_challenge',
  'passkey_client',
  'rate_limit',
  'recovery_code',
  'recovery_link',
  'recovery_lock',
  'registration_context',
  'session',
  'setup',
  'step_up',
  'step_up_challenge',
  'user',
  'verification',
];
const tablePrivileges = [
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'TRUNCATE',
  'REFERENCES',
  'TRIGGER',
];

async function privileges(role: string): Promise<Record<string, string[]>> {
  return withClient(adminTarget(database), async (client) => {
    const schema = await client.query<{ usage: boolean; create: boolean }>(
      `SELECT pg_catalog.has_schema_privilege($1, 'auth', 'USAGE') AS usage,
              pg_catalog.has_schema_privilege($1, 'auth', 'CREATE') AS create`,
      [role],
    );
    const result: Record<string, string[]> = {
      schema: Object.entries(schema.rows[0] ?? {})
        .filter(([, granted]) => granted)
        .map(([privilege]) => privilege.toUpperCase()),
    };
    for (const table of authTables) {
      const granted: string[] = [];
      for (const privilege of tablePrivileges) {
        const row = await client.query<{ granted: boolean }>(
          `SELECT pg_catalog.has_table_privilege($1, pg_catalog.format('auth.%I', $2::text), $3) AS granted`,
          [role, table, privilege],
        );
        if (row.rows[0]?.granted === true) granted.push(privilege);
      }
      result[table] = granted;
    }
    return result;
  });
}

describe('the auth schema access matrix', () => {
  it('has exactly the tables the matrix lists', async () => {
    const tables = await withClient(adminTarget(database), async (client) => {
      const result = await client.query<{ name: string }>(
        `SELECT c.relname AS name FROM pg_catalog.pg_class c
           JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'auth' AND c.relkind IN ('r', 'p', 'v', 'm', 'f') ORDER BY 1`,
      );
      return result.rows.map((row) => row.name);
    });
    expect(tables).toEqual(authTables);
  });

  it('lets app_auth read and write its tables, and nothing more', async () => {
    const dml = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
    expect(await privileges('app_auth')).toEqual({
      schema: ['USAGE'],
      ...Object.fromEntries(authTables.map((table) => [table, dml])),
      erased_account: ['SELECT', 'INSERT', 'DELETE'],
      invite: ['SELECT', 'INSERT', 'DELETE'],
      outbox: ['SELECT', 'INSERT', 'DELETE'],
      passkey_activation: ['SELECT', 'INSERT', 'DELETE'],
      passkey_capability: ['SELECT', 'INSERT'],
      passkey_challenge: ['SELECT', 'INSERT', 'DELETE'],
      passkey_client: ['SELECT', 'INSERT', 'DELETE'],
      recovery_code: ['SELECT', 'INSERT', 'DELETE'],
      recovery_link: ['SELECT', 'INSERT', 'DELETE'],
      recovery_lock: ['SELECT', 'INSERT', 'DELETE'],
      registration_context: ['SELECT', 'INSERT', 'DELETE'],
      setup: ['SELECT', 'INSERT'],
      step_up: ['SELECT', 'INSERT', 'DELETE'],
      step_up_challenge: ['SELECT', 'INSERT', 'DELETE'],
    });
  });

  it.each([
    ['step_up', ['consumed_at']],
    ['recovery_code', ['salt', 'code_hash', 'created_at', 'confirmed_at', 'provisional_until']],
    ['recovery_link', ['token_hash', 'redeemed_at', 'challenge', 'challenge_expires_at']],
    ['recovery_lock', ['failures', 'locked_until']],
    ['invite', ['accepted_at', 'accepted_account_id']],
    ['erased_account', []],
  ])('lets app_auth update only the columns it must on auth.%s', async (table, columns) => {
    const updatable = await withClient(adminTarget(database), async (client) => {
      const result = await client.query<{ name: string }>(
        `SELECT attname AS name FROM pg_catalog.pg_attribute
          WHERE attrelid = pg_catalog.format('auth.%I', $1::text)::regclass
            AND attnum > 0 AND NOT attisdropped
            AND pg_catalog.has_column_privilege('app_auth', attrelid, attnum, 'UPDATE')
          ORDER BY attnum`,
        [table],
      );
      return result.rows.map((row) => row.name);
    });
    expect(updatable).toEqual(columns);
  });

  it.each([...runtimeRoles.filter((role) => role !== 'app_auth'), ...retiredRoles])(
    'gives %s no access to the auth schema',
    async (role) => {
      expect(await privileges(role)).toEqual({
        schema: [],
        ...Object.fromEntries(authTables.map((table) => [table, []])),
      });
    },
  );
});

const auditColumns = [
  'id',
  'time',
  'actor_account_id',
  'subject_account_id',
  'code',
  'request_id',
  'details',
];

/** The spent step-up a decision copies (ADR-0022), which app_auth writes again since ADR-0031. */
const decisionStepUpColumns = [
  'credential_id',
  'public_key',
  'action_nonce',
  'server_nonce',
  'authenticator_data',
  'client_data_json',
  'signature',
  'step_up_id',
];

const decisionColumns = [
  'id',
  'kind',
  'subject_kind',
  'route_id',
  'comparison_id',
  'version_number',
  'content_hash',
  'approver_account_id',
  'proof',
  'admin_basis',
  'admin_grant_id',
  ...decisionStepUpColumns,
  'cases_hash',
  'list_id',
  'decided_at',
];

/** The admin role's history (ADR-0027); the database sets `at`. */
const adminGrantColumns = [
  'id',
  'kind',
  'grantee_account_id',
  'actor_account_id',
  'actor_basis',
  'actor_grant_id',
  'removes_grant_id',
  'step_up_id',
  'at',
];

/** Per column, the privileges a role holds on one table, table-level grants included. */
async function columnPrivileges(role: string, table: string, columns: readonly string[]) {
  const [schemaName = ''] = table.split('.');
  return withClient(adminTarget(database), async (client) => {
    const schema = await client.query<{ usage: boolean; create: boolean }>(
      `SELECT pg_catalog.has_schema_privilege($1, $2, 'USAGE') AS usage,
              pg_catalog.has_schema_privilege($1, $2, 'CREATE') AS create`,
      [role, schemaName],
    );
    const granted: Record<string, string[]> = {};
    for (const column of columns) {
      const held: string[] = [];
      for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) {
        const row = await client.query<{ granted: boolean }>(
          `SELECT pg_catalog.has_column_privilege($1, $2, $3, $4) AS granted`,
          [role, table, column, privilege],
        );
        if (row.rows[0]?.granted) held.push(privilege);
      }
      granted[column] = held;
    }
    const tablePrivileges: string[] = [];
    for (const privilege of ['DELETE', 'TRUNCATE', 'TRIGGER']) {
      const row = await client.query<{ granted: boolean }>(
        `SELECT pg_catalog.has_table_privilege($1, $2, $3) AS granted`,
        [role, table, privilege],
      );
      if (row.rows[0]?.granted) tablePrivileges.push(privilege);
    }
    return {
      usage: schema.rows[0]?.usage,
      create: schema.rows[0]?.create,
      columns: granted,
      table: tablePrivileges,
    };
  });
}

const auditPrivileges = (role: string) => columnPrivileges(role, 'audit.event', auditColumns);
const decisionPrivileges = (role: string) =>
  columnPrivileges(role, 'knowledge.decision', decisionColumns);
const adminGrantPrivileges = (role: string) =>
  columnPrivileges(role, 'knowledge.admin_grant', adminGrantColumns);
const summaryColumns = ['content_hash', 'prompt_version', 'model', 'overview', 'watch_points'];
const summaryPrivileges = (role: string) =>
  columnPrivileges(role, 'knowledge.rule_summary', summaryColumns);

const startColumns = ['id', 'route_id', 'version_number', 'started_at'];
const startPrivileges = (role: string) =>
  columnPrivileges(role, 'knowledge.check_start', startColumns);
const progressColumns = ['start_id', 'sequence', 'kind', 'detail', 'recorded_at'];
const progressPrivileges = (role: string) =>
  columnPrivileges(role, 'knowledge.check_progress', progressColumns);
const reportColumns = [
  'id',
  'start_id',
  'route_id',
  'version_number',
  'content_hash',
  'guide_hash',
  'prompt_version',
  'model',
  'checked_at',
  'items',
  'fetch_log',
  'failure',
  'failed',
  'clean',
];
const reportPrivileges = (role: string) =>
  columnPrivileges(role, 'knowledge.independent_check', reportColumns);

const correctionTables = {
  'knowledge.correction_request': [
    'id',
    'route_id',
    'version_number',
    'country_code',
    'item_kind',
    'item_key',
    'request_kind',
    'note',
    'author_account_id',
    'origin',
    'report_id',
    'created_at',
    'content_erased_at',
  ],
  'knowledge.correction_source': [
    'request_id',
    'position',
    'kind',
    'url',
    'text',
    'upload_id',
    'page_url',
  ],
  'knowledge.correction_event': [
    'id',
    'request_id',
    'kind',
    'corrector_key_id',
    'proposed_version',
    'proposed_route_id',
    'explanation',
    'update_request_id',
    'at',
  ],
  'knowledge.correction_upload': [
    'id',
    'author_account_id',
    'pathname',
    'media_type',
    'size',
    'sha256',
    'created_at',
  ],
  'knowledge.corrector_key': [
    'id',
    'kind',
    'key_sha256',
    'revokes_key_id',
    'actor_account_id',
    'step_up_id',
    'at',
  ],
} as const;
const correctionFunctions = [
  'knowledge.file_correction_request(text, integer, text, text, text, jsonb, text)',
  'knowledge.correction_requests(text, integer, text, uuid)',
  'knowledge.close_correction_request(uuid, text, uuid)',
  'knowledge.own_correction_rows(text)',
  'knowledge.start_correction_upload(text, integer, bytea, text)',
  'knowledge.own_correction_upload(uuid, text)',
  'knowledge.attach_correction_file(uuid, integer, uuid, text)',
  'knowledge.correction_files(text, integer, text, uuid)',
  'knowledge.correction_file(uuid, integer, text, uuid)',
  'knowledge.own_correction_upload_rows(text)',
  'knowledge.attach_correction_file_with_page(uuid, integer, uuid, text, text)',
  'knowledge.correction_file_sources(text, integer, text, uuid)',
  'knowledge.correction_page_copies(text[])',
  'knowledge.live_corrector_key()',
  'knowledge.revoke_corrector_key(uuid, text)',
  'knowledge.corrector_requests(uuid, bytea)',
  'knowledge.corrector_request_list(uuid, bytea)',
  'knowledge.corrector_file(uuid, bytea, uuid, integer)',
  'knowledge.answer_correction_request(uuid, bytea, uuid, text, integer, text)',
  'knowledge.correction_events(text, integer, text, uuid)',
  'knowledge.own_corrector_key_rows(text)',
  'knowledge.file_route_request(text, text, jsonb, text)',
  'knowledge.route_requests(text, uuid)',
  'knowledge.corrector_request_queue(uuid, bytea)',
  'knowledge.answer_route_request(uuid, bytea, uuid, text, integer)',
  'knowledge.own_correction_request_rows(text)',
  'knowledge.newest_route_requests(text, uuid)',
  'knowledge.answer_new_route_request(uuid, bytea, uuid, text, integer)',
  'knowledge.admin_basis_holds(text, uuid)',
  'knowledge.corrector_key_holds(uuid, bytea)',
  'knowledge.file_update_request(text, integer, text, jsonb)',
  'knowledge.start_update_upload(text, integer, bytea)',
  'knowledge.attach_update_file(uuid, integer, uuid)',
  'knowledge.member_update_requests(text, uuid, uuid)',
  'knowledge.member_request_ids(uuid[], text, uuid)',
  'knowledge.own_update_requests()',
  'knowledge.release_update_request(uuid, uuid, text, uuid)',
  'knowledge.decline_update_request(uuid, text, text, uuid)',
  'knowledge.member_request_open(uuid)',
  'knowledge.member_request_events(uuid)',
  'knowledge.file_report_update_request(text, integer, text, uuid)',
  'knowledge.update_request_states(uuid[])',
  'knowledge.report_filed_request_ids(uuid[], text, uuid)',
];

/** Every privilege a role holds on the correction request tables, and the functions it may run. */
async function correctionAccess(role: string) {
  const tables: Record<string, unknown> = {};
  for (const [table, columns] of Object.entries(correctionTables)) {
    const { columns: granted, table: whole } = await columnPrivileges(role, table, columns);
    tables[table] = { columns: granted, table: whole };
  }
  const functions = await withClient(adminTarget(database), async (client) => {
    const runs: string[] = [];
    for (const signature of correctionFunctions) {
      const row = await client.query<{ granted: boolean }>(
        `SELECT pg_catalog.has_function_privilege($1, $2, 'EXECUTE') AS granted`,
        [role, signature],
      );
      if (row.rows[0]?.granted) runs.push(signature.slice(0, signature.indexOf('(')));
    }
    return runs;
  });
  return { tables, functions };
}

/** No privilege on any correction table, and on `owned` columns only `privileges`. */
function correctionMatrix(
  owned: Partial<Record<keyof typeof correctionTables, string[]>>,
  table: Partial<Record<keyof typeof correctionTables, string[]>> = {},
) {
  return Object.fromEntries(
    Object.entries(correctionTables).map(([name, columns]) => [
      name,
      {
        columns: onEvery(columns, owned[name as keyof typeof correctionTables] ?? []),
        table: table[name as keyof typeof correctionTables] ?? [],
      },
    ]),
  );
}

describe('the correction request access matrix (ADR-0029)', () => {
  it('gives app_api no table privilege, only the request and export functions', async () => {
    expect(await correctionAccess('app_api')).toEqual({
      tables: correctionMatrix({}),
      functions: [
        'knowledge.file_correction_request',
        'knowledge.correction_requests',
        'knowledge.close_correction_request',
        'knowledge.own_correction_rows',
        'knowledge.start_correction_upload',
        'knowledge.own_correction_upload',
        'knowledge.attach_correction_file',
        'knowledge.correction_files',
        'knowledge.correction_file',
        'knowledge.own_correction_upload_rows',
        'knowledge.attach_correction_file_with_page',
        'knowledge.correction_file_sources',
        'knowledge.live_corrector_key',
        'knowledge.revoke_corrector_key',
        'knowledge.corrector_requests',
        'knowledge.corrector_request_list',
        'knowledge.corrector_file',
        'knowledge.answer_correction_request',
        'knowledge.correction_events',
        'knowledge.own_corrector_key_rows',
        'knowledge.file_route_request',
        'knowledge.route_requests',
        'knowledge.corrector_request_queue',
        'knowledge.answer_route_request',
        'knowledge.own_correction_request_rows',
        'knowledge.newest_route_requests',
        'knowledge.answer_new_route_request',
        'knowledge.file_update_request',
        'knowledge.start_update_upload',
        'knowledge.attach_update_file',
        'knowledge.member_update_requests',
        'knowledge.member_request_ids',
        'knowledge.own_update_requests',
        'knowledge.release_update_request',
        'knowledge.decline_update_request',
        'knowledge.file_report_update_request',
        'knowledge.update_request_states',
        'knowledge.report_filed_request_ids',
      ],
    });
  });

  it('lets app_jobs read every table, delete requests, sources and uploads, clear a note, and read page copies', async () => {
    const request = correctionTables['knowledge.correction_request'];
    expect(await correctionAccess('app_jobs')).toEqual({
      tables: {
        ...correctionMatrix(
          {
            'knowledge.correction_source': ['SELECT'],
            'knowledge.correction_event': ['SELECT'],
            'knowledge.correction_upload': ['SELECT'],
          },
          {
            'knowledge.correction_request': ['DELETE'],
            'knowledge.correction_source': ['DELETE'],
            'knowledge.correction_upload': ['DELETE'],
          },
        ),
        'knowledge.correction_request': {
          columns: Object.fromEntries(
            request.map((column) => [
              column,
              column === 'note' || column === 'content_erased_at'
                ? ['SELECT', 'UPDATE']
                : ['SELECT'],
            ]),
          ),
          table: ['DELETE'],
        },
      },
      functions: ['knowledge.correction_page_copies'],
    });
  });

  it('lets knowledge_definer read and insert, never change or delete, and run its own functions; of the retired corrector keys it reads all but the digest', async () => {
    const access = await correctionAccess('knowledge_definer');
    expect(access.functions).toEqual(correctionFunctions.map((f) => f.slice(0, f.indexOf('('))));
    const matrix = correctionMatrix({
      'knowledge.correction_request': ['SELECT', 'INSERT'],
      'knowledge.correction_source': ['SELECT', 'INSERT'],
      'knowledge.correction_event': ['SELECT', 'INSERT'],
      'knowledge.correction_upload': ['SELECT', 'INSERT'],
    });
    expect(access.tables).toEqual({
      ...matrix,
      'knowledge.corrector_key': {
        columns: {
          ...onEvery(correctionTables['knowledge.corrector_key'], ['SELECT']),
          key_sha256: [],
        },
        table: [],
      },
    });
  });

  it('fails closed on every corrector key, so no key made before ADR-0031 opens a function (#463)', async () => {
    await withClient(adminTarget(database), async (client) => {
      await client.query('BEGIN');
      try {
        await client.query('SET LOCAL ROLE app_api');
        await expect(client.query('SELECT * FROM knowledge.live_corrector_key()')).rejects.toThrow(
          'permission denied',
        );
      } finally {
        await client.query('ROLLBACK');
      }
    });
  });

  it.each([
    ...runtimeRoles.filter((role) => !['app_api', 'app_jobs'].includes(role)),
    ...retiredRoles,
  ])('gives %s no access', async (role) => {
    expect(await correctionAccess(role)).toEqual({ tables: correctionMatrix({}), functions: [] });
  });
});

const aiTables = {
  'knowledge.ai_key': [
    'id',
    'provider',
    'kind',
    'ciphertext',
    'nonce',
    'tag',
    'kek_version',
    'format_version',
    'last_four',
    'removes_key_id',
    'actor_account_id',
    'step_up_id',
    'at',
  ],
  'knowledge.ai_stage_setting': ['id', 'stage', 'model', 'effort', 'at'],
  'knowledge.report_usage': [
    'id',
    'at',
    'model',
    'prompt_version',
    'written',
    'calls',
    'input_tokens',
    'output_tokens',
    'cache_read_tokens',
    'cache_write_tokens',
  ],
} as const;
type AiTable = keyof typeof aiTables;
const setAiStageSignature = 'knowledge.set_ai_stage(text, text, text, text, uuid)';

/** Each AI settings table's column and table privileges, and whether the role runs set_ai_stage. */
async function aiAccess(role: string) {
  const tables: Record<string, unknown> = {};
  for (const [table, columns] of Object.entries(aiTables)) {
    const { columns: held, table: tableHeld } = await columnPrivileges(role, table, columns);
    tables[table] = { columns: held, table: tableHeld };
  }
  const runsSetStage = await withClient(adminTarget(database), async (client) => {
    const row = await client.query<{ granted: boolean }>(
      `SELECT pg_catalog.has_function_privilege($1, $2, 'EXECUTE') AS granted`,
      [role, setAiStageSignature],
    );
    return row.rows[0]?.granted === true;
  });
  return { tables, runsSetStage };
}

/** The given column privileges per table, every other column none, and no table privilege. */
function aiMatrix(granted: Partial<Record<AiTable, Record<string, string[]>>>) {
  return Object.fromEntries(
    (Object.entries(aiTables) as [AiTable, readonly string[]][]).map(([name, columns]) => [
      name,
      {
        columns: Object.fromEntries(
          columns.map((column) => [column, granted[name]?.[column] ?? []]),
        ),
        table: [],
      },
    ]),
  );
}

const onAll = (table: AiTable, privileges: string[], except: readonly string[] = []) =>
  Object.fromEntries(
    aiTables[table].filter((column) => !except.includes(column)).map((c) => [c, privileges]),
  );

describe('the AI settings access matrix (ADR-0031)', () => {
  it('lets app_api read the tables, add a report usage row and run set_ai_stage, and nothing else', async () => {
    expect(await aiAccess('app_api')).toEqual({
      tables: aiMatrix({
        'knowledge.ai_key': onAll('knowledge.ai_key', ['SELECT']),
        'knowledge.ai_stage_setting': onAll('knowledge.ai_stage_setting', ['SELECT']),
        'knowledge.report_usage': {
          ...onAll('knowledge.report_usage', ['SELECT', 'INSERT'], ['id', 'at']),
          id: ['SELECT'],
          at: ['SELECT'],
        },
      }),
      runsSetStage: true,
    });
  });

  it('lets app_jobs read the key and stage tables, without who set a key', async () => {
    expect(await aiAccess('app_jobs')).toEqual({
      tables: aiMatrix({
        'knowledge.ai_key': onAll(
          'knowledge.ai_key',
          ['SELECT'],
          ['actor_account_id', 'step_up_id'],
        ),
        'knowledge.ai_stage_setting': onAll('knowledge.ai_stage_setting', ['SELECT']),
      }),
      runsSetStage: false,
    });
  });

  it('lets app_auth only insert a key row, never its time, and read nothing', async () => {
    expect(await aiAccess('app_auth')).toEqual({
      tables: aiMatrix({ 'knowledge.ai_key': onAll('knowledge.ai_key', ['INSERT'], ['at']) }),
      runsSetStage: false,
    });
  });

  it('lets knowledge_definer only insert a stage row, and touch no key row', async () => {
    expect(await aiAccess('knowledge_definer')).toEqual({
      tables: aiMatrix({
        'knowledge.ai_stage_setting': onAll('knowledge.ai_stage_setting', ['INSERT'], ['at']),
      }),
      runsSetStage: true,
    });
  });

  it.each([
    ...runtimeRoles.filter((role) => !['app_api', 'app_jobs', 'app_auth'].includes(role)),
    ...retiredRoles,
  ])('gives %s no access', async (role) => {
    expect(await aiAccess(role)).toEqual({ tables: aiMatrix({}), runsSetStage: false });
  });
});

const updateTables = {
  'knowledge.update_request': [
    'id',
    'route_id',
    'base_number',
    'country',
    'visa',
    'links',
    'list_pins',
    'requested_at',
  ],
  'knowledge.update_stage': [
    'id',
    'request_id',
    'position',
    'stage',
    'failure',
    'needs_correction',
    'proposal_valid',
    'output',
    'model',
    'input_tokens',
    'output_tokens',
    'cache_read_tokens',
    'cache_write_tokens',
    'web_searches',
    'at',
  ],
  'knowledge.update_end': ['request_id', 'failure', 'content_hash', 'proposal', 'list_hash', 'at'],
  'knowledge.rule_verdict': ['cache_key', 'verdict', 'at'],
} as const;
type UpdateTable = keyof typeof updateTables;
const startUpdateSignature = 'knowledge.start_update_request(text, integer, text, uuid)';
const startNewRouteSignature =
  'knowledge.start_new_route_request(text, text, text[], text[], text, uuid)';

/** Each update request table's privileges, and whether the role runs both start functions. */
async function updateAccess(role: string) {
  const tables: Record<string, unknown> = {};
  for (const [table, columns] of Object.entries(updateTables)) {
    const { columns: held, table: tableHeld } = await columnPrivileges(role, table, columns);
    tables[table] = { columns: held, table: tableHeld };
  }
  const runsStart = await withClient(adminTarget(database), async (client) => {
    const row = await client.query<{ update: boolean; route: boolean }>(
      `SELECT pg_catalog.has_function_privilege($1, $2, 'EXECUTE') AS update,
              pg_catalog.has_function_privilege($1, $3, 'EXECUTE') AS route`,
      [role, startUpdateSignature, startNewRouteSignature],
    );
    const granted = row.rows[0];
    if (granted?.update !== granted?.route) throw new Error('The two start functions differ');
    return granted?.update === true;
  });
  return { tables, runsStart };
}

function updateMatrix(granted: Partial<Record<UpdateTable, Record<string, string[]>>>) {
  return Object.fromEntries(
    (Object.entries(updateTables) as [UpdateTable, readonly string[]][]).map(([name, columns]) => [
      name,
      {
        columns: Object.fromEntries(
          columns.map((column) => [column, granted[name]?.[column] ?? []]),
        ),
        table: [],
      },
    ]),
  );
}

const onEach = (table: UpdateTable, privileges: string[], only?: readonly string[]) =>
  Object.fromEntries(
    updateTables[table]
      .filter((column) => only?.includes(column) ?? true)
      .map((c) => [c, privileges]),
  );
const withInsert = (table: UpdateTable, insert: readonly string[]) =>
  Object.fromEntries(
    updateTables[table].map((c) => [c, insert.includes(c) ? ['SELECT', 'INSERT'] : ['SELECT']]),
  );

describe('the update request access matrix (ADR-0031)', () => {
  it('lets app_api read requests, stages and ends and start a request, and nothing else', async () => {
    expect(await updateAccess('app_api')).toEqual({
      tables: updateMatrix({
        'knowledge.update_request': onEach('knowledge.update_request', ['SELECT']),
        'knowledge.update_stage': onEach('knowledge.update_stage', ['SELECT']),
        'knowledge.update_end': onEach('knowledge.update_end', ['SELECT']),
      }),
      runsStart: true,
    });
  });

  it('lets app_jobs read every table and insert stages, ends and verdicts, never their time', async () => {
    expect(await updateAccess('app_jobs')).toEqual({
      tables: updateMatrix({
        'knowledge.update_request': onEach('knowledge.update_request', ['SELECT']),
        'knowledge.update_stage': withInsert(
          'knowledge.update_stage',
          updateTables['knowledge.update_stage'].filter((c) => !['id', 'at'].includes(c)),
        ),
        'knowledge.update_end': withInsert('knowledge.update_end', [
          'request_id',
          'failure',
          'content_hash',
          'proposal',
          'list_hash',
        ]),
        'knowledge.rule_verdict': withInsert('knowledge.rule_verdict', ['cache_key', 'verdict']),
      }),
      runsStart: false,
    });
  });

  it('lets knowledge_definer only insert a request and read what the live check and member releases need', async () => {
    expect(await updateAccess('knowledge_definer')).toEqual({
      tables: updateMatrix({
        'knowledge.update_request': {
          id: ['SELECT'],
          route_id: ['SELECT', 'INSERT'],
          base_number: ['INSERT'],
          country: ['SELECT', 'INSERT'],
          visa: ['INSERT'],
          links: ['INSERT'],
          list_pins: ['INSERT'],
          requested_at: ['SELECT'],
        },
        'knowledge.update_end': onEach(
          'knowledge.update_end',
          ['SELECT'],
          ['request_id', 'failure'],
        ),
      }),
      runsStart: true,
    });
  });

  it.each([
    ...runtimeRoles.filter((role) => !['app_api', 'app_jobs'].includes(role)),
    ...retiredRoles,
  ])('gives %s no access', async (role) => {
    expect(await updateAccess(role)).toEqual({ tables: updateMatrix({}), runsStart: false });
  });
});

const onEvery = (columns: readonly string[], privileges: string[]) =>
  Object.fromEntries(columns.map((column) => [column, privileges]));
const onEveryColumn = (privileges: string[]) => onEvery(auditColumns, privileges);

/** The tables of a schema with whether row-level security is forced, and its foreign keys. */
async function schemaShape(schema: string) {
  return withClient(adminTarget(database), async (client) => {
    const tables = await client.query<{ name: string; forced: boolean }>(
      `SELECT c.relname AS name, c.relrowsecurity AND c.relforcerowsecurity AS forced
         FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $1 AND c.relkind IN ('r', 'p', 'v', 'm', 'f') ORDER BY 1`,
      [schema],
    );
    const foreignKeys = await client.query(
      `SELECT FROM pg_catalog.pg_constraint k
         JOIN pg_catalog.pg_namespace n ON n.oid = k.connamespace
        WHERE n.nspname = $1 AND k.contype = 'f'`,
      [schema],
    );
    return { tables: tables.rows, foreignKeys: foreignKeys.rowCount };
  });
}

const ruleTables = {
  'knowledge.route_version': [
    'route_id',
    'number',
    'content',
    'content_hash',
    'cases',
    'request_id',
    'inserted_at',
  ],
  'knowledge.country_set': ['set_id', 'number', 'content', 'content_hash', 'inserted_at'],
  'knowledge.official_domain_list': [
    'list_id',
    'number',
    'content',
    'content_hash',
    'request_id',
    'inserted_at',
  ],
};

const versionColumns = ruleTables['knowledge.route_version'];
const versionEditColumns = ['route_id', 'number', 'item_key', 'url', 'quote', 'at'];
const editVersionSignature =
  'knowledge.edit_route_version(text, integer, integer, jsonb, text, jsonb, text, text, text, text, uuid)';

async function runsEditVersion(role: string) {
  return withClient(adminTarget(database), async (client) => {
    const row = await client.query<{ granted: boolean }>(
      `SELECT pg_catalog.has_function_privilege($1, $2, 'EXECUTE') AS granted`,
      [role, editVersionSignature],
    );
    return row.rows[0]?.granted === true;
  });
}

describe('the rule tables access matrix (ADR-0031)', () => {
  it('lets app_api only read the rule rows and hand edits, and store an edit through the function', async () => {
    for (const [table, columns] of Object.entries(ruleTables)) {
      expect(await columnPrivileges('app_api', table, columns), table).toEqual({
        usage: true,
        create: false,
        columns: onEvery(columns, ['SELECT']),
        table: [],
      });
    }
    expect(
      (await columnPrivileges('app_api', 'knowledge.version_edit', versionEditColumns)).columns,
    ).toEqual(onEvery(versionEditColumns, ['SELECT']));
    expect(await runsEditVersion('app_api')).toBe(true);
  });

  it('lets app_jobs read the rule rows and insert a proposed version and first list, never their time', async () => {
    for (const [table, columns] of Object.entries(ruleTables)) {
      const inserts = table !== 'knowledge.country_set';
      expect(await columnPrivileges('app_jobs', table, columns), table).toEqual({
        usage: true,
        create: false,
        columns: {
          ...onEvery(columns, inserts ? ['SELECT', 'INSERT'] : ['SELECT']),
          inserted_at: ['SELECT'],
        },
        table: [],
      });
    }
    expect(
      (await columnPrivileges('app_jobs', 'knowledge.version_edit', versionEditColumns)).columns,
    ).toEqual(onEvery(versionEditColumns, []));
    expect(await runsEditVersion('app_jobs')).toBe(false);
  });

  it('lets knowledge_definer insert an edited version and its edit row, and read only numbers', async () => {
    expect(
      (await columnPrivileges('knowledge_definer', 'knowledge.route_version', versionColumns))
        .columns,
    ).toEqual({
      ...onEvery(versionColumns, []),
      route_id: ['SELECT', 'INSERT'],
      number: ['SELECT', 'INSERT'],
      content: ['INSERT'],
      content_hash: ['INSERT'],
      cases: ['INSERT'],
    });
    expect(
      (await columnPrivileges('knowledge_definer', 'knowledge.version_edit', versionEditColumns))
        .columns,
    ).toEqual({ ...onEvery(versionEditColumns, ['INSERT']), at: [] });
  });

  it.each([
    ...runtimeRoles.filter((role) => !['app_api', 'app_jobs'].includes(role)),
    ...retiredRoles,
  ])('gives %s no access to the rule rows', async (role) => {
    for (const [table, columns] of Object.entries({
      ...ruleTables,
      'knowledge.version_edit': versionEditColumns,
    })) {
      const privileges = await columnPrivileges(role, table, columns);
      expect(privileges.columns, table).toEqual(onEvery(columns, []));
      expect(privileges.table, table).toEqual([]);
    }
    expect(await runsEditVersion(role)).toBe(false);
  });

  it('leaves the migrator, which owns them, able to read and insert, never to change, delete or truncate', async () => {
    for (const [table, columns] of Object.entries(ruleTables)) {
      expect(await columnPrivileges('app_migrator', table, columns), table).toEqual({
        usage: true,
        create: true,
        columns: onEvery(columns, ['SELECT', 'INSERT']),
        table: [],
      });
    }
  });

  it.each(Object.keys(ruleTables))('refuses changing or deleting a row of %s', async (table) => {
    await withClient(migratorTarget(database), async (client) => {
      await expect(client.query(`UPDATE ${table} SET number = number`)).rejects.toThrow(
        /permission denied/,
      );
      await expect(client.query(`DELETE FROM ${table}`)).rejects.toThrow(/permission denied/);
      await expect(client.query(`TRUNCATE ${table}`)).rejects.toThrow(/permission denied/);
    });
  });
});

describe('the audit schema access matrix (spec 0003, R7)', () => {
  it('has only the event table, with no foreign keys and forced row-level security', async () => {
    expect(await schemaShape('audit')).toEqual({
      tables: [{ name: 'event', forced: true }],
      foreignKeys: 0,
    });
  });

  it('lets app_audit insert every column but the ID and the time, and nothing else', async () => {
    expect(await auditPrivileges('app_audit')).toEqual({
      usage: true,
      create: false,
      columns: {
        ...onEveryColumn(['INSERT']),
        id: [],
        time: [],
      },
      table: [],
    });
  });

  it('lets app_api only read', async () => {
    expect(await auditPrivileges('app_api')).toEqual({
      usage: true,
      create: false,
      columns: onEveryColumn(['SELECT']),
      table: [],
    });
  });

  it.each([
    ...runtimeRoles.filter((role) => !['app_audit', 'app_api'].includes(role)),
    ...retiredRoles,
  ])('gives %s no access to the audit schema', async (role) => {
    expect(await auditPrivileges(role)).toEqual({
      usage: false,
      create: false,
      columns: onEveryColumn([]),
      table: [],
    });
  });
});

describe('the knowledge schema access matrix (spec 0007, R7)', () => {
  it('has only the admin grant, AI settings, report usage, decision, rule summary, check, correction request, corrector key, rule and update request tables, with forced row-level security', async () => {
    expect(await schemaShape('knowledge')).toEqual({
      tables: [
        { name: 'admin_grant', forced: true },
        { name: 'ai_key', forced: true },
        { name: 'ai_stage_setting', forced: true },
        { name: 'check_progress', forced: true },
        { name: 'check_start', forced: true },
        { name: 'correction_event', forced: true },
        { name: 'correction_request', forced: true },
        { name: 'correction_source', forced: true },
        { name: 'correction_upload', forced: true },
        { name: 'corrector_key', forced: true },
        { name: 'country_set', forced: true },
        { name: 'decision', forced: true },
        { name: 'independent_check', forced: true },
        { name: 'official_domain_list', forced: true },
        { name: 'report_usage', forced: true },
        { name: 'route_version', forced: true },
        { name: 'rule_summary', forced: true },
        { name: 'rule_verdict', forced: true },
        { name: 'update_end', forced: true },
        { name: 'update_request', forced: true },
        { name: 'update_stage', forced: true },
        { name: 'version_edit', forced: true },
      ],
      // A correction request's sources and events, which go with it, a file source's upload, the
      // corrector key an event names and the key a revocation ends (ADR-0029), the AI key a
      // removal ends, an update request's stages and end, the request a proposed version or first
      // official-domain list names, the version a hand edit stored and the update request a
      // member's request released (ADR-0031).
      foreignKeys: 12,
    });
  });

  it('lets app_auth insert a decision with its step-up, never its time, and nothing else (ADR-0031)', async () => {
    expect(await decisionPrivileges('app_auth')).toEqual({
      usage: true,
      create: false,
      columns: { ...onEvery(decisionColumns, ['INSERT']), decided_at: [] },
      table: [],
    });
  });

  it('lets the migrator, which owns the table, store only a session review activation (ADR-0032)', async () => {
    expect(await decisionPrivileges('app_migrator')).toEqual({
      usage: true,
      create: true,
      columns: onEvery(decisionColumns, ['SELECT', 'INSERT']),
      table: [],
    });
    const insert = (proof: string, extra = { columns: '', values: '' }) =>
      `INSERT INTO knowledge.decision (kind, subject_kind, route_id, version_number, content_hash,
         proof${extra.columns})
       VALUES ('activate', 'route', 'qm-sample', 1, '${'a'.repeat(64)}', '${proof}'${extra.values})`;
    await withClient(migratorTarget(database), async (client) => {
      await expect(
        client.query(
          insert('session', {
            columns: ', approver_account_id, admin_basis',
            values: `, '00000000-5eed-4000-8000-000000000001', 'owner_list'`,
          }),
        ),
      ).rejects.toThrow(/row-level security/);
      await client.query('BEGIN');
      await expect(
        client.query(
          insert('session_review', { columns: ', cases_hash', values: `, '${'d'.repeat(64)}'` }),
        ),
      ).resolves.toMatchObject({ rowCount: 1 });
      await client.query('ROLLBACK');
      for (const change of [
        'UPDATE knowledge.decision SET kind = kind',
        'DELETE FROM knowledge.decision',
        'TRUNCATE knowledge.decision',
      ]) {
        await expect(client.query(change)).rejects.toThrow(/permission denied/);
      }
    });
  });

  it('lets app_api only read', async () => {
    expect(await decisionPrivileges('app_api')).toEqual({
      usage: true,
      create: false,
      columns: onEvery(decisionColumns, ['SELECT']),
      table: [],
    });
  });

  it('lets app_auth read the admin grants and insert every column but the time, and nothing else (ADR-0027)', async () => {
    expect(await adminGrantPrivileges('app_auth')).toEqual({
      usage: true,
      create: false,
      columns: { ...onEvery(adminGrantColumns, ['SELECT', 'INSERT']), at: ['SELECT'] },
      table: [],
    });
  });

  it('lets app_api only read the admin grants', async () => {
    expect(await adminGrantPrivileges('app_api')).toEqual({
      usage: true,
      create: false,
      columns: onEvery(adminGrantColumns, ['SELECT']),
      table: [],
    });
  });

  it('lets app_api read and insert rule summaries, never change or delete one (ADR-0025)', async () => {
    expect(await summaryPrivileges('app_api')).toEqual({
      usage: true,
      create: false,
      columns: onEvery(summaryColumns, ['SELECT', 'INSERT']),
      table: [],
    });
  });

  it('gives app_auth no access to rule summaries', async () => {
    expect((await summaryPrivileges('app_auth')).columns).toEqual(onEvery(summaryColumns, []));
    expect((await summaryPrivileges('app_auth')).table).toEqual([]);
  });

  it.each(runtimeRoles)(
    "gives %s no access to the retired check's starts, reports or progress (ADR-0031)",
    async (role) => {
      for (const [privileges, columns] of [
        [await startPrivileges(role), startColumns],
        [await reportPrivileges(role), reportColumns],
        [await progressPrivileges(role), progressColumns],
      ] as const) {
        expect(privileges.columns).toEqual(onEvery(columns, []));
        expect(privileges.table).toEqual([]);
      }
    },
  );

  it('gives app_jobs no access to decisions, admin grants or rule summaries', async () => {
    for (const privileges of [
      await decisionPrivileges('app_jobs'),
      await adminGrantPrivileges('app_jobs'),
      await summaryPrivileges('app_jobs'),
    ]) {
      expect(privileges.columns).toEqual(
        Object.fromEntries(Object.keys(privileges.columns).map((column) => [column, []])),
      );
      expect(privileges.table).toEqual([]);
    }
  });

  it.each([
    ...runtimeRoles.filter((role) => !['app_auth', 'app_api', 'app_jobs'].includes(role)),
    ...retiredRoles,
  ])('gives %s no access to the knowledge schema', async (role) => {
    expect(await decisionPrivileges(role)).toEqual({
      usage: false,
      create: false,
      columns: onEvery(decisionColumns, []),
      table: [],
    });
    expect(await summaryPrivileges(role)).toEqual({
      usage: false,
      create: false,
      columns: onEvery(summaryColumns, []),
      table: [],
    });
    expect(await reportPrivileges(role)).toEqual({
      usage: false,
      create: false,
      columns: onEvery(reportColumns, []),
      table: [],
    });
    expect(await adminGrantPrivileges(role)).toEqual({
      usage: false,
      create: false,
      columns: onEvery(adminGrantColumns, []),
      table: [],
    });
  });
});
