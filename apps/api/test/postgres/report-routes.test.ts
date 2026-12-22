import { randomUUID } from 'node:crypto';
import type {
  FamilyReport,
  FamilyReportRequestState,
  FamilyReports,
  ReportAccess,
  SharedFamilyReport,
} from '@arca/api-contract/routes';
import {
  type DecisionState,
  type RouteCatalog,
  type VersionIdentity,
  identityKey,
  parseCalendarDate,
} from '@arca/domain';
import { routeCatalog, routeIds } from '@arca/knowledge/bundled';
import type { Logger } from '@arca/telemetry';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import type { RateLimitOutcome } from '../../src/auth/rate-limit.js';
import { auditLog } from '../../src/audit/log.js';
import { type CaseFiles, createCaseFiles } from '../../src/case/case-files.js';
import { comparisonCatalog } from '@arca/knowledge';
import { knownCodes } from '../../src/case/proposals.js';
import { createFamilyReports, createReportWriter } from '../../src/report/family-reports.js';
import { createRuleRequests } from '../../src/report/rule-requests.js';
import { ruleUpdatedNotices } from '../../src/report/rule-updated.js';
import type { Notification } from '../../src/notification/notification.js';
import { scriptedStrategist } from '../../src/report/scripted-strategist.js';
import { type Strategist, StrategistError } from '../../src/report/strategist.js';
import { noLimits } from '../limits.js';
import { authTestDatabase, type AuthTestDatabase } from './auth-database.js';

// The family report (#564) through the app and the workflow's writer, on the real migrations as
// app_api and app_jobs, with the bundled routes and the scripted strategist. Synthetic people only.
let testDatabase: AuthTestDatabase;

const origin = 'http://arca.test';
const reportCodes = knownCodes(
  { countries: ['BR', 'PT', 'US'], formerCountries: [] },
  ['2211'],
  ['0912'],
);
const story = 'Somos uma família. Queremos abrir um negócio em Portugal. Meu CPF é 123.456.789-09.';

const activeStates = (): Map<string, DecisionState> =>
  new Map(
    routeIds.flatMap((routeId) =>
      routeCatalog
        .identities(routeId)
        .map((identity) => [identityKey(identity), 'active' as const] as const),
    ),
  );

const owner = randomUUID();

function setup({
  strategist = scriptedStrategist,
  refused,
  now = () => 0,
  filing = 'allowed',
  newerActive = false,
}: {
  readonly strategist?: Strategist;
  readonly refused?: string;
  readonly now?: () => number;
  /** Whether a report's update request passes "Pedir atualização"'s confirmation and limit. */
  readonly filing?: 'allowed' | 'limited' | 'unconfirmed';
  /** Whether each route has an active version newer than the one a report evaluates. */
  readonly newerActive?: boolean;
} = {}) {
  const logged: unknown[] = [];
  const notified: string[] = [];
  const limited: string[] = [];
  const started: string[] = [];
  const logger: Logger = {
    info: (entry) => logged.push(entry),
    error: (entry) => logged.push(entry),
  };
  const states = activeStates();
  /** Versions a test adds to the catalog, effective only in the future. */
  const added: VersionIdentity[] = [];
  const catalog: RouteCatalog = {
    identities: (routeId) => [
      ...routeCatalog.identities(routeId),
      ...added.filter((each) => each.routeId === routeId),
    ],
    activeEntry: (identity, decided) => routeCatalog.activeEntry(identity, decided),
  };
  const evaluation = {
    rules: () => Promise.resolve({ catalog, routeIds }),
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
  const newer = (routeId: string) => {
    const identities = routeCatalog.identities(routeId);
    const newest = identities.reduce((top, each) => Math.max(top, each.number), 0);
    const next = identities.find(({ number }) => number === newest);
    return next === undefined ? [] : [{ ...next, number: newest + 1, hash: 'newer' }];
  };
  const ruleRequests = createRuleRequests({
    db: () => testDatabase.apiDb,
    identities: (routeId) =>
      Promise.resolve([
        ...routeCatalog.identities(routeId),
        ...(newerActive ? newer(routeId) : []),
      ]),
    states: () =>
      Promise.resolve(
        newerActive
          ? new Map([
              ...states,
              ...routeIds.flatMap((routeId) =>
                newer(routeId).map((each) => [identityKey(each), 'active' as const] as const),
              ),
            ])
          : states,
      ),
    confirmed: () => Promise.resolve(filing !== 'unconfirmed'),
    allowed: () => Promise.resolve(filing !== 'limited'),
    audit: auditLog(testDatabase.auditDb),
    notify: (accountId, kind) => {
      notified.push(`${accountId}:${kind}`);
      return Promise.resolve();
    },
    ownerList: [owner],
    logger,
    route: 'workflow:write-report',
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
    ruleRequests,
    logger,
    now,
    known: reportCodes,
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
        now: () => Date.now(),
        known: reportCodes,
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
  return {
    cases,
    call,
    ok,
    start,
    written,
    writer,
    started,
    states,
    added,
    logged,
    limited,
    notified,
  };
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
          model: 'claude-opus-5-6',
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
          model: 'claude-opus-5-6',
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
          now: () => Date.now(),
          known: reportCodes,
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
      now: () => Date.now(),
      known: reportCodes,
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

describe('sharing a report with chosen members of the case (#568)', () => {
  /** Alice's report, and Carla, a third member of the case. */
  async function shared() {
    const harness = setup();
    const { alice, bruno } = await family(harness.cases);
    const carla = await account();
    await testDatabase.asAdmin((client) =>
      client.query(`INSERT INTO account.link (inviter_id, invitee_id) VALUES ($1, $2)`, [
        alice,
        carla,
      ]),
    );
    const joined = await harness.cases.addMember(alice, {
      accountId: carla,
      displayName: 'Carla Quintela',
    });
    if (!joined.ok) throw new Error(joined.reason);
    const { reportId } = await harness.written(alice);
    return { ...harness, alice, bruno, carla, reportId: String(reportId) };
  }

  it('lets the author choose readers among the members, who then read it as written', async () => {
    const { call, ok, alice, bruno, carla, reportId } = await shared();
    const access = await ok<ReportAccess>(
      await call(alice, 'GET', `/case/report/access?reportId=${reportId}`),
    );
    expect(access.people).toEqual([
      { accountId: bruno, name: 'Bruno Quintela', shared: false },
      { accountId: carla, name: 'Carla Quintela', shared: false },
    ]);
    const given = await ok<ReportAccess>(
      await call(alice, 'POST', '/case/report/access', { reportId, accountId: bruno }),
    );
    expect(given.people.find((person) => person.accountId === bruno)?.shared).toBe(true);
    // Giving it again changes nothing.
    await ok(await call(alice, 'POST', '/case/report/access', { reportId, accountId: bruno }));
    expect(await count('FROM cases.report_grant WHERE report_id = $1', [reportId])).toBe(1);

    const mine = await ok<FamilyReport>(
      await call(alice, 'GET', `/case/report?reportId=${reportId}`),
    );
    expect(mine.sharedWith).toEqual([{ accountId: bruno, name: 'Bruno Quintela' }]);
    const aliceList = await ok<FamilyReports>(await call(alice, 'GET', '/case/reports'));
    expect(aliceList.reports[0]?.sharedWith).toEqual([
      { accountId: bruno, name: 'Bruno Quintela' },
    ]);
    expect(aliceList.shared).toEqual([]);

    const brunoList = await ok<FamilyReports>(await call(bruno, 'GET', '/case/reports'));
    expect(brunoList.reports).toEqual([]);
    expect(brunoList.shared).toEqual([
      {
        reportId,
        writtenAt: mine.writtenAt,
        title: aliceList.reports[0]?.title,
        style: 'dossier',
        author: 'Alice Quintela',
      },
    ]);
    const read = await ok<SharedFamilyReport>(
      await call(bruno, 'GET', `/case/report/shared?reportId=${reportId}`),
    );
    expect(read).toEqual({
      reportId,
      writtenAt: mine.writtenAt,
      style: 'dossier',
      author: 'Alice Quintela',
      document: mine.document,
    });
    // The reader gets no author's view, no sharing and no delete; Carla, not chosen, gets nothing.
    expect(await errorOf(await call(bruno, 'GET', `/case/report?reportId=${reportId}`))).toBe(
      'not_found',
    );
    expect(
      await errorOf(await call(bruno, 'GET', `/case/report/access?reportId=${reportId}`)),
    ).toBe('not_found');
    expect(
      await errorOf(
        await call(bruno, 'POST', '/case/report/access', { reportId, accountId: carla }),
      ),
    ).toBe('not_found');
    expect(await errorOf(await call(bruno, 'DELETE', '/case/report', { reportId }))).toBe(
      'not_found',
    );
    expect(
      await errorOf(await call(carla, 'GET', `/case/report/shared?reportId=${reportId}`)),
    ).toBe('not_found');
    expect((await ok<FamilyReports>(await call(carla, 'GET', '/case/reports'))).shared).toEqual([]);
    // The author's own report is not "shared with" them.
    expect(
      await errorOf(await call(alice, 'GET', `/case/report/shared?reportId=${reportId}`)),
    ).toBe('not_found');

    const events = await testDatabase.asAdmin((client) =>
      client.query<{ subject: string; actor: string; details: unknown }>(
        `SELECT subject_account_id AS subject, actor_account_id AS actor, details FROM audit.event
          WHERE code = 'report_shared' AND actor_account_id = $1`,
        [alice],
      ),
    );
    expect(events.rows).toHaveLength(2);
    expect(new Set(events.rows.map(({ subject }) => subject))).toEqual(new Set([alice, bruno]));
    for (const row of events.rows) {
      expect(row.actor).toBe(alice);
      expect(row.details).toMatchObject({ reportId, accountId: bruno });
    }
  });

  it('refuses the author themselves, an outsider and a report that is not theirs', async () => {
    const { call, alice, bruno, reportId } = await shared();
    const outsider = await account();
    for (const accountId of [alice, outsider]) {
      expect(
        await errorOf(await call(alice, 'POST', '/case/report/access', { reportId, accountId })),
      ).toBe('not_found');
    }
    expect(
      await errorOf(
        await call(alice, 'POST', '/case/report/access', {
          reportId: randomUUID(),
          accountId: bruno,
        }),
      ),
    ).toBe('not_found');
    expect(await count('FROM cases.report_grant WHERE author_account_id = $1', [alice])).toBe(0);
    const change = { reportId, accountId: bruno };
    expect((await call('', 'GET', `/case/report/access?reportId=${reportId}`)).status).toBe(401);
    expect((await call('', 'POST', '/case/report/access', change)).status).toBe(401);
    expect((await call('', 'DELETE', '/case/report/access', change)).status).toBe(401);
    expect((await call('', 'GET', `/case/report/shared?reportId=${reportId}`)).status).toBe(401);
  });

  it('takes the report away at once when the author removes the access', async () => {
    const { call, ok, alice, bruno, reportId } = await shared();
    await ok(await call(alice, 'POST', '/case/report/access', { reportId, accountId: bruno }));
    const removed = await ok<ReportAccess>(
      await call(alice, 'DELETE', '/case/report/access', { reportId, accountId: bruno }),
    );
    expect(removed.people.every((person) => !person.shared)).toBe(true);
    expect(
      await errorOf(await call(bruno, 'GET', `/case/report/shared?reportId=${reportId}`)),
    ).toBe('not_found');
    expect((await ok<FamilyReports>(await call(bruno, 'GET', '/case/reports'))).shared).toEqual([]);
    const unshared = `FROM audit.event WHERE code = 'report_unshared' AND actor_account_id = $1`;
    expect(await count(unshared, [alice])).toBe(2);
    // Removing an access nobody has changes nothing and records nothing.
    await ok(await call(alice, 'DELETE', '/case/report/access', { reportId, accountId: bruno }));
    expect(await count(unshared, [alice])).toBe(2);
  });

  it('ends the access when the reader leaves, and the grants when the report or its author goes', async () => {
    const { cases, call, ok, alice, bruno, carla, reportId, written } = await shared();
    await ok(await call(alice, 'POST', '/case/report/access', { reportId, accountId: bruno }));
    await ok(await call(alice, 'POST', '/case/report/access', { reportId, accountId: carla }));
    expect(await cases.leave(carla)).toBe('left');
    expect(await count('FROM cases.report_grant WHERE account_id = $1', [carla])).toBe(0);

    await ok(await call(alice, 'DELETE', '/case/report', { reportId }));
    expect(await count('FROM cases.report_grant WHERE author_account_id = $1', [alice])).toBe(0);

    const second = String((await written(alice)).reportId);
    await ok(
      await call(alice, 'POST', '/case/report/access', { reportId: second, accountId: bruno }),
    );
    expect(await cases.leave(alice)).toBe('left');
    expect(await count('FROM cases.report_grant WHERE author_account_id = $1', [alice])).toBe(0);
    expect(await errorOf(await call(bruno, 'GET', `/case/report/shared?reportId=${second}`))).toBe(
      'not_found',
    );
  });
});

describe("a report's rule concerns file members' update requests (#583)", () => {
  const changed = `${story} Ouvi dizer que a lei mudou.`;

  /** Alice's report on a brief that says a rule changed, and what it filed for its flagged route. */
  async function flagged(context: ReturnType<typeof setup>) {
    const { cases, call, ok, written } = context;
    const { alice } = await family(cases);
    await cases.writeBrief(alice, changed);
    const { reportId } = await written(alice);
    const report = await ok<FamilyReport>(
      await call(alice, 'GET', `/case/report?reportId=${String(reportId)}`),
    );
    const [concern] = report.document.ruleConcerns;
    if (concern === undefined) throw new Error('The scripted writer raises a concern');
    return { alice, reportId: String(reportId), report, concern };
  }

  const requestsOf = (routeId: string) =>
    testDatabase.asAdmin(async (client) => {
      const { rows } = await client.query<{
        id: string;
        author_account_id: string;
        version_number: number;
        origin: string;
        report_id: string | null;
        note: string | null;
      }>(
        `SELECT id, author_account_id, version_number, origin, report_id, note
           FROM knowledge.correction_request WHERE route_id = $1 AND request_kind = 'update'
          ORDER BY created_at`,
        [routeId],
      );
      return rows;
    });

  const clearRequests = () =>
    testDatabase.asAdmin((client) =>
      client.query(`DELETE FROM knowledge.correction_request WHERE request_kind = 'update'`),
    );

  it('files one request with origin report, its reason as the note, and shows it waiting', async () => {
    await clearRequests();
    const context = setup();
    const { alice, reportId, report, concern } = await flagged(context);
    const filed = await requestsOf(concern.routeId);
    expect(filed).toEqual([
      expect.objectContaining({
        author_account_id: alice,
        version_number: concern.version,
        origin: 'report',
        report_id: reportId,
        note: concern.reason,
      }),
    ]);
    expect(report.ruleUpdates).toEqual([
      { routeId: concern.routeId, outcome: 'filed', state: 'received' },
    ]);
    expect(context.notified).toEqual([`${owner}:update_requested`]);
    // Once the flagged route's version is no longer the newest active one, the report says so.
    const rule = routeCatalog
      .identities(concern.routeId)
      .find(({ number }) => number === concern.version);
    if (rule === undefined) throw new Error('The concern names a catalog version');
    const newer = {
      ...rule,
      number: 1 + Math.max(...routeCatalog.identities(concern.routeId).map(({ number }) => number)),
      effectiveFrom: parseCalendarDate('2099-01-01'),
      hash: 'newer',
    };
    context.added.push(newer);
    context.states.set(identityKey(newer), 'active');
    expect(
      (
        await context.ok<FamilyReport>(
          await context.call(alice, 'GET', `/case/report?reportId=${reportId}`),
        )
      ).ruleUpdates,
    ).toEqual([{ routeId: concern.routeId, outcome: 'filed', state: 'updated' }]);
    const audited = await testDatabase.asAdmin(async (client) => {
      const { rows } = await client.query<{ details: Record<string, unknown> }>(
        `SELECT details FROM audit.event WHERE code = 'update_filed' AND subject_account_id = $1`,
        [alice],
      );
      return rows.map(({ details }) => details);
    });
    expect(audited).toEqual([
      { requestId: filed[0]?.id, routeId: concern.routeId, number: concern.version, reportId },
    ]);
    // Nothing of the case is stored on the request: no name, no brief.
    expect(JSON.stringify(filed)).not.toMatch(/Quintela|negócio|123\.456/u);
  });

  it('reads a report as out of date once a flagged rule has a newer active version (#584)', async () => {
    await clearRequests();
    const context = setup();
    const { alice, reportId, report, concern } = await flagged(context);
    expect(report).toMatchObject({ outOfDate: false, ruleUpdated: false });
    const versions = routeCatalog.identities(concern.routeId);
    const rule = versions.find(({ number }) => number === concern.version);
    if (rule === undefined) throw new Error('The concern names a catalog version');
    const newer = {
      ...rule,
      number: 1 + Math.max(...versions.map(({ number }) => number)),
      effectiveFrom: parseCalendarDate('2099-01-01'),
      hash: 'newer-584',
    };
    context.added.push(newer);
    // Proposed, the newer version changes nothing.
    context.states.set(identityKey(newer), 'proposed');
    const proposed = await context.ok<FamilyReport>(
      await context.call(alice, 'GET', `/case/report?reportId=${reportId}`),
    );
    expect(proposed).toMatchObject({ outOfDate: false, ruleUpdated: false });
    context.states.set(identityKey(newer), 'active');
    const updated = await context.ok<FamilyReport>(
      await context.call(alice, 'GET', `/case/report?reportId=${reportId}`),
    );
    expect(updated).toMatchObject({ outOfDate: true, ruleUpdated: true });
    const listed = await context.ok<FamilyReports>(
      await context.call(alice, 'GET', '/case/reports'),
    );
    expect(
      listed.reports.map(({ outOfDate, ruleUpdated }) => ({ outOfDate, ruleUpdated })),
    ).toEqual([{ outOfDate: true, ruleUpdated: true }]);
  });

  it('links the waiting request on a second report instead of filing another', async () => {
    await clearRequests();
    const context = setup();
    const { alice, concern } = await flagged(context);
    const [first] = await requestsOf(concern.routeId);
    const { reportId } = await context.written(alice);
    const second = await context.ok<FamilyReport>(
      await context.call(alice, 'GET', `/case/report?reportId=${String(reportId)}`),
    );
    expect(second.ruleUpdates).toEqual([
      { routeId: concern.routeId, outcome: 'linked', state: 'received' },
    ]);
    expect(await requestsOf(concern.routeId)).toHaveLength(1);
    const linked = await count(
      `FROM cases.report_rule_request WHERE report_id = $1 AND request_id = $2`,
      [reportId, first?.id],
    );
    expect(linked).toBe(1);
    expect(context.notified).toHaveLength(1);
  });

  it('files nothing when a newer version of the route is already active', async () => {
    await clearRequests();
    const { concern, report } = await flagged(setup({ newerActive: true }));
    expect(report.ruleUpdates).toEqual([
      { routeId: concern.routeId, outcome: 'current', state: null },
    ]);
    expect(await requestsOf(concern.routeId)).toEqual([]);
  });

  it.each(['limited', 'unconfirmed'] as const)(
    'keeps the report when the filing is refused (%s)',
    async (filing) => {
      await clearRequests();
      const context = setup({ filing });
      const { concern, report } = await flagged(context);
      expect(report.ruleUpdates).toEqual([
        { routeId: concern.routeId, outcome: 'refused', state: null },
      ]);
      expect(await requestsOf(concern.routeId)).toEqual([]);
      expect(context.notified).toEqual([]);
    },
  );

  it('keeps the request when the report is deleted, and shows the link to its author only', async () => {
    await clearRequests();
    const context = setup();
    const { alice, reportId, concern } = await flagged(context);
    const bruno = (
      await testDatabase.asAdmin((client) =>
        client.query<{ account_id: string }>(
          `SELECT account_id FROM cases.member WHERE account_id <> $1
             AND case_id = (SELECT case_id FROM cases.family_report WHERE id = $2)`,
          [alice, reportId],
        ),
      )
    ).rows[0]?.account_id;
    const seen = await testDatabase.asAdmin(async (client) => {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_api');
      await client.query(`SELECT set_config('app.account_id', $1, true)`, [bruno]);
      const { rows } = await client.query<Record<string, unknown>>(
        `SELECT * FROM cases.report_rule_request`,
      );
      await client.query('ROLLBACK');
      return rows;
    });
    expect(seen).toEqual([]);
    const deleted = await context.call(alice, 'DELETE', '/case/report', { reportId });
    expect(deleted.status).toBe(200);
    expect(await count(`FROM cases.report_rule_request WHERE report_id = $1`, [reportId])).toBe(0);
    expect(await requestsOf(concern.routeId)).toHaveLength(1);
  });

  it('emails each author of a report that flagged the route once when an admin activates a newer version (#585)', async () => {
    await clearRequests();
    const context = setup();
    const { alice, concern } = await flagged(context);
    // A second report of Alice's on the same route still sends her one email.
    await context.written(alice);
    const { alice: dora } = await flagged(context);
    // An author whose report raised no concern hears nothing.
    const { alice: caio } = await family(context.cases);
    await context.written(caio);
    const rule = routeCatalog
      .identities(concern.routeId)
      .find(({ number }) => number === concern.version);
    if (rule === undefined) throw new Error('The concern names a catalog version');
    const sent: { accountId: string; notification: Notification }[] = [];
    const logged: unknown[] = [];
    const newer = { ...rule, number: concern.version + 1, hash: 'newer-585' };
    const states = activeStates();
    const notices = ruleUpdatedNotices({
      db: () => testDatabase.apiDb,
      catalog: () =>
        Promise.resolve({
          identities: (routeId: string) => [
            ...routeCatalog.identities(routeId).filter(({ number }) => number <= concern.version),
            ...(routeId === newer.routeId ? [newer] : []),
          ],
          // The newer version stands for the stored one, whose content it keeps.
          activeEntry: (identity: VersionIdentity, decided: ReadonlyMap<string, DecisionState>) =>
            decided.get(identityKey(identity)) === 'active'
              ? routeCatalog.activeEntry(rule, activeStates())
              : undefined,
        }),
      states: () => Promise.resolve(states),
      notifier: {
        notify: (accountId, notification) => {
          sent.push({ accountId, notification });
          return Promise.resolve();
        },
      },
      logger: { info: (entry) => logged.push(entry), error: (entry) => logged.push(entry) },
    });
    const admin = await account();
    // Not active yet: nobody is told.
    await notices(admin, newer);
    expect(sent).toEqual([]);
    states.set(identityKey(newer), 'active');
    // The version the reports evaluated, activated again while a newer one is active: nobody.
    await notices(admin, rule);
    expect(sent).toEqual([]);
    await notices(admin, newer);
    // Earlier tests' reports flag the route too; each author is told once.
    const told = sent.map(({ accountId }) => accountId);
    expect(new Set(told).size).toBe(told.length);
    expect(told).toEqual(expect.arrayContaining([alice, dora]));
    const entry = routeCatalog.activeEntry(rule, activeStates());
    for (const { notification } of sent) {
      expect(notification).toEqual({
        kind: 'rule_updated',
        route: { country: entry?.version.country, title: entry?.version.title },
      });
    }
    expect(sent.map(({ accountId }) => accountId)).not.toContain(caio);
    expect(logged).toEqual([{ errorName: 'RuleUpdatedNotice:NotActive' }]);
  });

  it('answers no author to a call without an identity (#585)', async () => {
    const context = setup();
    const { alice, concern } = await flagged(context);
    const authors = async (identity: boolean) =>
      (
        await testDatabase.apiDb.transaction(async (tx) => {
          if (identity) await tx.execute(sql`SELECT set_config('app.account_id', ${alice}, true)`);
          return tx.execute<{ id: string }>(
            sql`SELECT id FROM cases.rule_concern_authors(${concern.routeId}, ${concern.version + 1}) AS author(id)`,
          );
        })
      ).rows.map(({ id }) => id);
    expect(await authors(true)).toContain(alice);
    expect(await authors(false)).toEqual([]);
  });
});
