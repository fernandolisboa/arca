import { randomUUID } from 'node:crypto';
import type {
  FamilyReport,
  FamilyReportRequestState,
  FamilyReports,
} from '@arca/api-contract/routes';
import { type DecisionState, identityKey, parseCalendarDate } from '@arca/domain';
import { routeCatalog, routeIds } from '@arca/knowledge/bundled';
import type { Logger } from '@arca/telemetry';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import type { RateLimitOutcome } from '../../src/auth/rate-limit.js';
import { auditLog } from '../../src/audit/log.js';
import { type CaseFiles, createCaseFiles } from '../../src/case/case-files.js';
import { comparisonCatalog } from '@arca/knowledge';
import { createFamilyReports, createReportWriter } from '../../src/report/family-reports.js';
import { scriptedStrategist } from '../../src/report/scripted-strategist.js';
import { type Strategist, StrategistError } from '../../src/report/strategist.js';
import { noLimits } from '../limits.js';
import { authTestDatabase, type AuthTestDatabase } from './auth-database.js';

// The family report (#564) through the app and the workflow's writer, on the real migrations as
// app_api and app_jobs, with the bundled routes and the scripted strategist. Synthetic people only.
let testDatabase: AuthTestDatabase;

const origin = 'http://arca.test';
const story = 'Somos uma família. Queremos abrir um negócio em Portugal. Meu CPF é 123.456.789-09.';

const activeStates = (): Map<string, DecisionState> =>
  new Map(
    routeIds.flatMap((routeId) =>
      routeCatalog
        .identities(routeId)
        .map((identity) => [identityKey(identity), 'active' as const] as const),
    ),
  );

function setup({
  strategist = scriptedStrategist,
  refused,
  now = () => 0,
}: {
  readonly strategist?: Strategist;
  readonly refused?: string;
  readonly now?: () => number;
} = {}) {
  const logged: unknown[] = [];
  const limited: string[] = [];
  const started: string[] = [];
  const logger: Logger = {
    info: (entry) => logged.push(entry),
    error: (entry) => logged.push(entry),
  };
  const states = activeStates();
  const evaluation = {
    rules: () => Promise.resolve({ catalog: routeCatalog, routeIds }),
    states: () => Promise.resolve(states),
    today: () => parseCalendarDate('2026-12-03'),
    engineCommit: 'test',
  };
  let caller = '';
  const cases: CaseFiles = createCaseFiles({
    db: () => testDatabase.apiDb,
    audit: auditLog(testDatabase.auditDb),
    today: () => new Date('2026-12-03T12:00:00Z'),
    countries: { countries: ['BR', 'PT', 'US'], formerCountries: [] },
    occupations: ['2211'],
    studyFields: ['0912'],
    evaluation: { ...evaluation, comparisons: comparisonCatalog },
  });
  const writer = createReportWriter({
    db: () => testDatabase.apiDb,
    jobsDb: () => testDatabase.jobsDb,
    audit: auditLog(testDatabase.auditDb),
    evaluation,
    strategist,
    occupationLabel: () => undefined,
    recognitionTracks: [],
    departureCountries: ['BR'],
    logger,
    now,
  });
  const app = createApp({
    checkDatabase: () => Promise.resolve('ok'),
    logger,
    origin,
    auth: {
      handle: () => Promise.resolve(Response.json({})),
      signedIn: () =>
        Promise.resolve(caller === '' ? null : { accountId: caller, sessionId: randomUUID() }),
      refresh: () =>
        Promise.resolve({
          session: {
            accountId: caller,
            email: 'member@example.com',
            confirmed: true,
            device: { browser: 'firefox' as const, os: 'linux' as const },
          },
          setCookies: [],
        }),
    },
    authLimits: {
      ...noLimits,
      limiter: {
        hit: (rule) => {
          limited.push(rule.name);
          return Promise.resolve<RateLimitOutcome>(
            rule.name === refused ? { allowed: false, retryAfterSeconds: 60 } : { allowed: true },
          );
        },
      },
    },
    cases,
    familyReports: {
      service: createFamilyReports({
        db: () => testDatabase.apiDb,
        audit: auditLog(testDatabase.auditDb),
        evaluation,
        run: (requestId) => {
          started.push(requestId);
          return Promise.resolve();
        },
        logger,
      }),
      writes: true,
    },
    accountConfirmed: () => Promise.resolve(true),
  });
  const call = async (
    account: string,
    method: 'GET' | 'POST' | 'DELETE' | 'PUT',
    path: string,
    body?: unknown,
  ) => {
    caller = account;
    return app.request(`/v1${path}`, {
      method,
      headers: { origin, cookie: 'session=1', 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  };
  const ok = async <T>(response: Response): Promise<T> => {
    expect(response.status).toBe(200);
    return (await response.json()) as T;
  };
  const start = (account: string) =>
    call(account, 'POST', '/case/reports', { style: 'dossier', locale: 'pt-BR' });
  /** Asks for a report and runs the workflow's step, as the workflow would. */
  const written = async (account: string) => {
    const { requestId } = await ok<{ requestId: string }>(await start(account));
    await writer.write(requestId);
    return ok<FamilyReportRequestState>(
      await call(account, 'GET', `/case/reports/request?requestId=${requestId}`),
    );
  };
  return { cases, call, ok, start, written, writer, started, states, logged, limited };
}

beforeAll(async () => {
  testDatabase = await authTestDatabase();
});

afterAll(async () => {
  await testDatabase.drop();
});

async function account() {
  const accountId = randomUUID();
  await testDatabase.asAdmin((client) =>
    client.query(`INSERT INTO auth.user (id, name, email) VALUES ($1, '', $2)`, [
      accountId,
      `${accountId}@example.com`,
    ]),
  );
  return accountId;
}

/** Alice's case with Bruno as a member, both in the planning, and Alice's brief. */
async function family(cases: CaseFiles) {
  const alice = await account();
  const bruno = await account();
  const created = await cases.create(alice, 'Alice Quintela');
  if (!created.ok) throw new Error(created.reason);
  await testDatabase.asAdmin((client) =>
    client.query(`INSERT INTO account.link (inviter_id, invitee_id) VALUES ($1, $2)`, [
      alice,
      bruno,
    ]),
  );
  const joined = await cases.addMember(alice, { accountId: bruno, displayName: 'Bruno Quintela' });
  if (!joined.ok) throw new Error(joined.reason);
  await cases.writeBrief(alice, story);
  return { alice, bruno };
}

const errorOf = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

const count = (from: string, values: unknown[] = []) =>
  testDatabase.asAdmin(async (client) => {
    const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n ${from}`, values);
    return rows[0]?.n ?? 0;
  });

describe('the family report (#564)', () => {
  it('writes a report from a request and reads it back as written', async () => {
    const { cases, call, ok, written, started, limited, logged } = setup();
    const { alice } = await family(cases);
    const request = await written(alice);
    expect(started).toEqual([request.requestId]);
    expect(request).toMatchObject({ state: 'finished', failure: null });
    expect(limited).toContain('family_report_day');

    const reports = await ok<FamilyReports>(await call(alice, 'GET', '/case/reports'));
    expect(reports.cap).toBe(30);
    expect(reports.live).toBeNull();
    expect(reports.reports).toHaveLength(1);
    const [listed] = reports.reports;
    expect(listed).toMatchObject({
      reportId: request.reportId,
      style: 'dossier',
      outOfDate: false,
    });
    // The model's placeholders became the names of that day, only in code.
    expect(listed?.title).toMatch(/Quintela vai primeiro$/u);

    const report = await ok<FamilyReport>(
      await call(alice, 'GET', `/case/report?reportId=${String(request.reportId)}`),
    );
    expect(report.document.writtenOn).toBe('2026-12-03');
    expect(report.document.strategies[0]?.recommended).toBe(true);
    expect(report.document.strategies[0]?.moves[0]?.result.routeId).toBeTruthy();
    expect(report.outOfDate).toBe(false);

    const stored = await testDatabase.asAdmin((client) =>
      client.query<{ model: string; prompt_version: string; dropped: number }>(
        `SELECT model, prompt_version, dropped FROM cases.family_report WHERE id = $1`,
        [request.reportId],
      ),
    );
    expect(stored.rows).toEqual([{ model: 'fake', prompt_version: 'report-4', dropped: 0 }]);
    expect(await count(`FROM knowledge.report_usage WHERE written AND calls = 1`)).toBeGreaterThan(
      0,
    );
    // Nothing of the brief, masked or not, nor any name reaches a log line.
    const lines = JSON.stringify(logged);
    expect(lines).not.toContain('negócio');
    expect(lines).not.toContain('Quintela');
  });

  it('keeps a report as written after a rule or a brief change, and says it is out of date', async () => {
    const { cases, call, ok, written, states } = setup();
    const { alice } = await family(cases);
    const { reportId } = await written(alice);
    const path = `/case/report?reportId=${String(reportId)}`;
    const before = await ok<FamilyReport>(await call(alice, 'GET', path));
    expect(before.outOfDate).toBe(false);

    // The brief changes: the report does not, and it reads as out of date.
    await cases.writeBrief(alice, `${story} Temos pressa.`);
    const afterBrief = await ok<FamilyReport>(await call(alice, 'GET', path));
    expect(afterBrief.document).toEqual(before.document);
    expect(afterBrief.outOfDate).toBe(true);

    // A rule change alone, on a second report: the move's version is no longer active.
    const second = await written(alice);
    const secondPath = `/case/report?reportId=${String(second.reportId)}`;
    const fresh = await ok<FamilyReport>(await call(alice, 'GET', secondPath));
    expect(fresh.outOfDate).toBe(false);
    const routeId = fresh.document.strategies[0]?.moves[0]?.result.routeId ?? '';
    for (const identity of routeCatalog.identities(routeId)) states.delete(identityKey(identity));
    const afterRule = await ok<FamilyReport>(await call(alice, 'GET', secondPath));
    expect(afterRule.document).toEqual(fresh.document);
    expect(afterRule.outOfDate).toBe(true);
    const listed = await ok<FamilyReports>(await call(alice, 'GET', '/case/reports'));
    expect(listed.reports.map(({ outOfDate }) => outOfDate)).toEqual([true, true]);
  });

  it('refuses a start over the daily limit before anything is stored or started', async () => {
    const { cases, start, started } = setup({ refused: 'family_report_day' });
    const { alice } = await family(cases);
    const response = await start(alice);
    expect(response.status).toBe(429);
    expect(started).toEqual([]);
    expect(await count('FROM cases.report_request WHERE account_id = $1', [alice])).toBe(0);
  });

  it('shows a report and a request to their author alone', async () => {
    const { cases, call, written } = setup();
    const { alice, bruno } = await family(cases);
    const { requestId, reportId } = await written(alice);
    expect(
      await errorOf(await call(bruno, 'GET', `/case/report?reportId=${String(reportId)}`)),
    ).toBe('not_found');
    expect(
      await errorOf(await call(bruno, 'GET', `/case/reports/request?requestId=${requestId}`)),
    ).toBe('not_found');
    expect(
      await errorOf(await call(bruno, 'DELETE', '/case/report', { reportId: String(reportId) })),
    ).toBe('not_found');
    const listed = (await (await call(bruno, 'GET', '/case/reports')).json()) as FamilyReports;
    expect(listed.reports).toEqual([]);
    const outsider = await account();
    expect(await errorOf(await call(outsider, 'GET', '/case/reports'))).toBe('not_found');
    expect(
      await errorOf(
        await call(outsider, 'POST', '/case/reports', { style: 'dossier', locale: 'pt-BR' }),
      ),
    ).toBe('not_found');
    expect((await call('', 'GET', '/case/reports')).status).toBe(401);
  });

  it('allows one live request, and a stalled one blocks nothing', async () => {
    const { cases, call, start, ok } = setup();
    const { alice } = await family(cases);
    const { requestId } = await ok<{ requestId: string }>(await start(alice));
    const second = await start(alice);
    expect(second.status).toBe(409);
    expect(await errorOf(second)).toBe('report_live');
    const listed = await ok<FamilyReports>(await call(alice, 'GET', '/case/reports'));
    expect(listed.live).toMatchObject({ requestId, state: 'running' });

    await testDatabase.asAdmin((client) =>
      client.query(
        `UPDATE cases.report_request SET requested_at = now() - interval '16 minutes' WHERE id = $1`,
        [requestId],
      ),
    );
    const state = await ok<FamilyReportRequestState>(
      await call(alice, 'GET', `/case/reports/request?requestId=${requestId}`),
    );
    expect(state.state).toBe('stalled');
    expect((await start(alice)).status).toBe(200);
  });

  it('refuses a request at the cap of 30 reports until one is deleted', async () => {
    const { cases, call, start, ok, written } = setup();
    const { alice } = await family(cases);
    const { reportId } = await written(alice);
    await testDatabase.asAdmin((client) =>
      client.query(
        `INSERT INTO cases.family_report (account_id, case_id, style, document, fingerprints, model,
                                          prompt_version, dropped)
         SELECT account_id, case_id, style, document, fingerprints, model, prompt_version, dropped
           FROM cases.family_report, generate_series(1, 29) WHERE id = $1`,
        [reportId],
      ),
    );
    const refused = await start(alice);
    expect(refused.status).toBe(409);
    expect(await errorOf(refused)).toBe('report_cap');

    const deleted = await call(alice, 'DELETE', '/case/report', { reportId: String(reportId) });
    expect(deleted.status).toBe(200);
    expect(await count(`FROM cases.family_report WHERE id = $1`, [reportId])).toBe(0);
    // The request that wrote it keeps its end, with no report.
    expect(
      await count(`FROM cases.report_request WHERE ended_at IS NOT NULL AND report_id IS NULL`),
    ).toBe(1);
    expect((await call(alice, 'GET', `/case/report?reportId=${String(reportId)}`)).status).toBe(
      404,
    );
    expect((await start(alice)).status).toBe(200);
    expect(
      (await ok<FamilyReports>(await call(alice, 'GET', '/case/reports'))).reports,
    ).toHaveLength(29);
  });

  it('asks again once for a reply that fails, then ends the request with its code', async () => {
    let calls = 0;
    const garbled: Strategist = {
      write: () => {
        calls += 1;
        return Promise.resolve({
          reply: { strategies: 'none' },
          model: 'claude-opus-5-5',
          promptVersion: 'report-1',
          inputTokens: 100,
          outputTokens: 10,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        });
      },
    };
    const { cases, written } = setup({ strategist: garbled });
    const { alice } = await family(cases);
    const before = await count(`FROM knowledge.report_usage WHERE NOT written`);
    const request = await written(alice);
    expect(calls).toBe(2);
    expect(request).toMatchObject({ state: 'failed', failure: 'unparsable', reportId: null });
    expect(await count(`FROM knowledge.report_usage WHERE NOT written AND calls = 2`)).toBe(
      before + 1,
    );
  });

  it('starts no second call that the step could not finish, and gives each call the time left', async () => {
    let clock = 0;
    const limits: number[] = [];
    const slowGarbled: Strategist = {
      write: (_request, { timeoutMs }) => {
        limits.push(timeoutMs);
        clock += 230_000;
        return Promise.resolve({
          reply: { strategies: 'none' },
          model: 'claude-opus-5-5',
          promptVersion: 'report-1',
        });
      },
    };
    const { cases, written } = setup({ strategist: slowGarbled, now: () => clock });
    const { alice } = await family(cases);
    expect(await written(alice)).toMatchObject({ state: 'failed', failure: 'unparsable' });
    expect(limits).toEqual([270_000]);
  });

  it('ends the request with a timeout code, asking nothing again', async () => {
    let calls = 0;
    const slow: Strategist = {
      write: () => {
        calls += 1;
        return Promise.reject(new StrategistError('timeout'));
      },
    };
    const { cases, written } = setup({ strategist: slow });
    const { alice } = await family(cases);
    expect(await written(alice)).toMatchObject({ state: 'failed', failure: 'timeout' });
    expect(calls).toBe(1);
  });

  it('answers 503 where no report writer is configured, and still reads stored reports', async () => {
    const { cases } = setup();
    const { alice } = await family(cases);
    const app = createApp({
      checkDatabase: () => Promise.resolve('ok'),
      logger: { info: () => undefined, error: () => undefined },
      origin,
      auth: {
        handle: () => Promise.resolve(Response.json({})),
        signedIn: () => Promise.resolve({ accountId: alice, sessionId: randomUUID() }),
        refresh: () => Promise.reject(new Error('unused')),
      },
      authLimits: noLimits,
      cases,
      familyReports: {
        service: createFamilyReports({
          db: () => testDatabase.apiDb,
          audit: auditLog(testDatabase.auditDb),
          evaluation: {
            rules: () => Promise.resolve({ catalog: routeCatalog, routeIds }),
            states: () => Promise.resolve(activeStates()),
            today: () => parseCalendarDate('2026-12-03'),
            engineCommit: 'test',
          },
          run: () => Promise.reject(new Error('never started')),
          logger: { info: () => undefined, error: () => undefined },
        }),
        writes: false,
      },
      accountConfirmed: () => Promise.resolve(true),
    });
    const headers = { origin, cookie: 'session=1', 'content-type': 'application/json' };
    const refused = await app.request('/v1/case/reports', {
      method: 'POST',
      headers,
      body: JSON.stringify({ style: 'journey', locale: 'pt-BR' }),
    });
    expect(refused.status).toBe(503);
    expect(await errorOf(refused)).toBe('report_unavailable');
    expect((await app.request('/v1/case/reports', { headers })).status).toBe(200);
  });

  it('ends a request whose workflow did not start, so it blocks nothing', async () => {
    const { cases } = setup();
    const { alice } = await family(cases);
    const service = createFamilyReports({
      db: () => testDatabase.apiDb,
      audit: auditLog(testDatabase.auditDb),
      evaluation: {
        rules: () => Promise.resolve({ catalog: routeCatalog, routeIds }),
        states: () => Promise.resolve(activeStates()),
        today: () => parseCalendarDate('2026-12-03'),
        engineCommit: 'test',
      },
      run: () => Promise.reject(new Error('never started')),
      logger: { info: () => undefined, error: () => undefined },
    });
    expect(await service.start(alice, { style: 'dossier', locale: 'pt-BR' })).toBe('not_started');
    expect(await service.start(alice, { style: 'dossier', locale: 'pt-BR' })).toBe('not_started');
    expect(
      await count(`FROM cases.report_request WHERE account_id = $1 AND failure = 'not_started'`, [
        alice,
      ]),
    ).toBe(2);
  });

  it('goes with the member when they leave the case', async () => {
    const { cases, written } = setup();
    const { alice } = await family(cases);
    await written(alice);
    expect(await cases.leave(alice)).toBe('left');
    expect(await count(`FROM cases.family_report WHERE account_id = $1`, [alice])).toBe(0);
    expect(await count(`FROM cases.report_request WHERE account_id = $1`, [alice])).toBe(0);
  });
});
