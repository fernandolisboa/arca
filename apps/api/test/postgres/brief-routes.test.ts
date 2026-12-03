import { randomUUID } from 'node:crypto';
import type { FamilyBrief } from '@arca/api-contract/routes';
import { type DecisionState, identityKey, parseCalendarDate } from '@arca/domain';
import { comparisonCatalog } from '@arca/knowledge';
import { routeCatalog, routeIds } from '@arca/knowledge/bundled';
import type { Logger } from '@arca/telemetry';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { auditLog } from '../../src/audit/log.js';
import { type CaseFiles, createCaseFiles } from '../../src/case/case-files.js';
import { noLimits } from '../limits.js';
import { authTestDatabase, type AuthTestDatabase } from './auth-database.js';

// The family brief's routes (ADR-0043) through the app, on the real migrations as app_api.
// Synthetic people and texts only.
let testDatabase: AuthTestDatabase;

const origin = 'http://arca.test';

const routesActive: [string, DecisionState][] = routeIds.flatMap((routeId) =>
  routeCatalog.identities(routeId).map((identity) => [identityKey(identity), 'active' as const]),
);

function setup() {
  const logged: unknown[] = [];
  const limited: string[] = [];
  const logger: Logger = {
    info: (entry) => logged.push(entry),
    error: (entry) => logged.push(entry),
  };
  let caller = '';
  const cases: CaseFiles = createCaseFiles({
    db: () => testDatabase.apiDb,
    audit: auditLog(testDatabase.auditDb),
    today: () => new Date('2026-12-02T12:00:00Z'),
    countries: { countries: ['BR', 'PT', 'US'], formerCountries: [] },
    occupations: ['2211'],
    studyFields: ['0912'],
    evaluation: {
      rules: () => Promise.resolve({ catalog: routeCatalog, routeIds }),
      comparisons: comparisonCatalog,
      states: () => Promise.resolve(new Map(routesActive)),
      today: () => parseCalendarDate('2026-12-02'),
      engineCommit: 'test',
    },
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
          return Promise.resolve({ allowed: true });
        },
      },
    },
    cases,
    accountConfirmed: () => Promise.resolve(true),
  });
  const call = async (
    account: string,
    method: 'GET' | 'PUT' | 'DELETE',
    body?: unknown,
    from = origin,
  ) => {
    caller = account;
    return app.request('/v1/case/brief', {
      method,
      headers: { origin: from, cookie: 'session=1', 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  };
  const brief = async (account: string) => {
    const response = await call(account, 'GET');
    expect(response.status).toBe(200);
    return (await response.json()) as FamilyBrief;
  };
  return { cases, call, brief, logged, limited };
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

/** Alice's case with Bruno as a member. */
async function family(cases: CaseFiles) {
  const alice = await account();
  const bruno = await account();
  const created = await cases.create(alice, 'Alice');
  if (!created.ok) throw new Error(created.reason);
  await testDatabase.asAdmin((client) =>
    client.query(`INSERT INTO account.link (inviter_id, invitee_id) VALUES ($1, $2)`, [
      alice,
      bruno,
    ]),
  );
  const joined = await cases.addMember(alice, { accountId: bruno, displayName: 'Bruno' });
  if (!joined.ok) throw new Error(joined.reason);
  return { alice, bruno };
}

const errorOf = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

const story = 'Somos quatro. Queremos abrir um negócio da família em Portugal.';

describe('the family brief (ADR-0043)', () => {
  it('starts empty, saves, reads back and deletes, counting writes only', async () => {
    const { cases, call, brief, limited } = setup();
    const { alice } = await family(cases);
    expect(await brief(alice)).toEqual({ brief: null });
    expect(limited).toEqual([]);

    const saved = await call(alice, 'PUT', { text: `  ${story}  ` });
    expect(saved.status).toBe(200);
    const written = (await saved.json()) as FamilyBrief;
    expect(written.brief?.text).toBe(story);
    expect(await brief(alice)).toEqual(written);

    const edited = await call(alice, 'PUT', { text: `${story} Temos pressa.` });
    expect(((await edited.json()) as FamilyBrief).brief?.text).toBe(`${story} Temos pressa.`);

    const deleted = await call(alice, 'DELETE', {});
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ brief: null });
    expect(await brief(alice)).toEqual({ brief: null });
    // Deleting again is harmless.
    expect((await call(alice, 'DELETE', {})).status).toBe(200);
    expect(limited).toEqual([
      'case_write_account',
      'case_write_account',
      'case_write_account',
      'case_write_account',
    ]);
  });

  it('keeps each member’s brief to its author', async () => {
    const { cases, call, brief } = setup();
    const { alice, bruno } = await family(cases);
    await call(alice, 'PUT', { text: story });
    expect(await brief(bruno)).toEqual({ brief: null });
    await call(bruno, 'PUT', { text: 'Eu prefiro a Espanha.' });
    expect((await brief(alice)).brief?.text).toBe(story);
    expect((await brief(bruno)).brief?.text).toBe('Eu prefiro a Espanha.');
    // Bruno's delete takes only his own.
    await call(bruno, 'DELETE', {});
    expect((await brief(alice)).brief?.text).toBe(story);
  });

  it('answers not_found outside a case and refuses a text past the cap or empty', async () => {
    const { cases, call } = setup();
    const outsider = await account();
    expect(await errorOf(await call(outsider, 'GET'))).toBe('not_found');
    expect(await errorOf(await call(outsider, 'PUT', { text: story }))).toBe('not_found');
    expect(await errorOf(await call(outsider, 'DELETE', {}))).toBe('not_found');
    const { alice } = await family(cases);
    for (const text of ['   ', 'a'.repeat(4001), 'ﷺ'.repeat(300)]) {
      expect((await call(alice, 'PUT', { text })).status).toBe(400);
    }
    expect((await call(alice, 'PUT', { text: story, extra: 1 })).status).toBe(400);
  });

  it('refuses a signed-out caller and a write from another origin', async () => {
    const { cases, call, brief } = setup();
    for (const [method, body] of [['GET'], ['PUT', { text: story }], ['DELETE', {}]] as const) {
      expect((await call('', method, body)).status).toBe(401);
    }
    const { alice } = await family(cases);
    const elsewhere = 'https://elsewhere.test';
    expect((await call(alice, 'PUT', { text: story }, elsewhere)).status).toBe(403);
    expect((await call(alice, 'DELETE', {}, elsewhere)).status).toBe(403);
    expect(await brief(alice)).toEqual({ brief: null });
  });

  it('goes with the member when they leave the case', async () => {
    const { cases, call, brief } = setup();
    const { alice, bruno } = await family(cases);
    await call(bruno, 'PUT', { text: story });
    expect(await cases.leave(bruno)).toBe('left');
    const rows = await testDatabase.asAdmin((client) =>
      client.query(`SELECT 1 FROM cases.family_brief WHERE account_id = $1`, [bruno]),
    );
    expect(rows.rowCount).toBe(0);
    expect(await brief(alice)).toEqual({ brief: null });
  });

  it('never logs the text', async () => {
    const { cases, call, logged } = setup();
    const { alice } = await family(cases);
    await call(alice, 'PUT', { text: story });
    expect(JSON.stringify(logged)).not.toContain('negócio');
  });
});
