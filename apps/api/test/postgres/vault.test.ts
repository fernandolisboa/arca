import type { AuditEventCode } from '@arca/api-contract/routes';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLog } from '../../src/audit/log.js';
import { accounts, credentialStore } from '../../src/auth/auth.js';
import { createDevices, type Devices } from '../../src/auth/devices.js';
import { createVault, type Vault, type VaultSettings } from '../../src/vault/vault.js';
import { accountFixtures, type Account } from './accounts.js';
import { quietNotifier } from '../notifications.js';
import {
  authTestDatabase,
  lockWaiter,
  silentLogger,
  type AuthTestDatabase,
} from './auth-database.js';

// The vault's server side on the real migrations: app_api under the account's identity, the
// active passkeys read on app_auth (spec 0005, R2). Synthetic data only.
const origin = 'http://localhost:3000';
const rpId = 'localhost';

let testDatabase: AuthTestDatabase;
let fixtures: ReturnType<typeof accountFixtures>;
let vault: Vault;
let unauditedVault: Vault;
let devices: Devices;
let forgetFails = false;

beforeAll(async () => {
  testDatabase = await authTestDatabase();
  fixtures = accountFixtures(testDatabase, rpId);
  const { authDb, apiDb, auditDb } = testDatabase;
  const audit = auditLog(auditDb);
  const credentials = credentialStore(authDb);
  const settings: VaultSettings = {
    db: apiDb,
    activeCredentials: async (accountId) =>
      (await credentials.activeOf(accountId)).map(({ credentialId }) => credentialId),
    emailsOf: (accountIds) => accounts.emailsOf(authDb, accountIds),
    audit,
  };
  vault = createVault(settings);
  unauditedVault = createVault({
    ...settings,
    audit: { ...audit, record: () => Promise.reject(new Error('synthetic audit failure')) },
  });
  devices = createDevices({
    db: authDb,
    audit,
    notifier: quietNotifier,
    logger: silentLogger,
    origin,
  });
});

afterAll(async () => {
  await testDatabase.drop();
});

const recipientText = () =>
  `age1pq1${randomBytes(40)
    .toString('hex')
    .replace(/[1bio]/g, 'q')}`;
const sealed = () => randomBytes(200).toString('base64url');
const credentialOf = (owner: Account, index = 0) =>
  owner.keys[index]?.passkey.credentialId ?? 'missing';

const envelopeRows = (owner: Account) =>
  testDatabase.asAdmin(
    async (client) =>
      (
        await client.query<{ kind: string; credential_id: string | null }>(
          `SELECT kind, credential_id FROM vault.envelope WHERE account_id = $1
            ORDER BY kind, credential_id COLLATE "C"`,
          [owner.accountId],
        )
      ).rows,
  );

const digestOf = (ciphertext: string) =>
  createHash('sha256').update(Buffer.from(ciphertext, 'base64url')).digest('base64url');

/** A new vault whose secret the person kept, unless `keep` is false. */
async function setUp(owner: Account, passkeys = [credentialOf(owner)], keep = true) {
  const recipient = recipientText();
  const recoveryEnvelope = sealed();
  const outcome = await vault.setUp(owner.accountId, {
    recipient,
    passkeyEnvelopes: passkeys.map((credentialId) => ({ credentialId, ciphertext: sealed() })),
    recoveryEnvelope,
  });
  if (outcome === 'created' && keep) {
    await vault.confirmSecret(owner.accountId, { recoveryEnvelope: digestOf(recoveryEnvelope) });
  }
  return { recipient, outcome, recoveryEnvelope };
}

describe('vault set-up and status (spec 0005, R2)', () => {
  it('stores the recipient with its recovery and passkey envelopes, once', async () => {
    const owner = await fixtures.account(2);
    expect(await vault.status(owner.accountId)).toEqual({
      recipient: null,
      resealDue: false,
      secretUnsaved: false,
      rotationDue: false,
    });
    const { recipient, outcome } = await setUp(owner, [
      credentialOf(owner, 0),
      credentialOf(owner, 1),
    ]);
    expect(outcome).toBe('created');
    expect(await vault.status(owner.accountId)).toEqual({
      recipient,
      resealDue: false,
      secretUnsaved: false,
      rotationDue: false,
    });
    expect(await envelopeRows(owner)).toEqual(
      [
        { kind: 'passkey_prf', credential_id: credentialOf(owner, 0) },
        { kind: 'passkey_prf', credential_id: credentialOf(owner, 1) },
        { kind: 'recovery', credential_id: null },
      ].sort((a, b) =>
        // Byte order, as the query's COLLATE "C": a locale may skip the `-` an ID can start with.
        `${a.kind}${a.credential_id ?? ''}` < `${b.kind}${b.credential_id ?? ''}` ? -1 : 1,
      ),
    );
    expect((await setUp(owner)).outcome).toBe('exists');
    expect(await vault.status(owner.accountId)).toEqual({
      recipient,
      resealDue: false,
      secretUnsaved: false,
      rotationDue: false,
    });
  });

  it('lets only one of two concurrent set-ups through', async () => {
    const owner = await fixtures.account(1);
    const outcomes = await Promise.all([setUp(owner), setUp(owner)]);
    expect(outcomes.map(({ outcome }) => outcome).sort()).toEqual(['created', 'exists']);
    expect((await envelopeRows(owner)).length).toBe(2);
  });

  it("refuses an envelope for another account's passkey and stores nothing", async () => {
    const owner = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    expect((await setUp(owner, [credentialOf(stranger)])).outcome).toBe('unknown_passkey');
    expect(await vault.status(owner.accountId)).toEqual({
      recipient: null,
      resealDue: false,
      secretUnsaved: false,
      rotationDue: false,
    });
  });

  it('sets up a vault with the recovery envelope alone, for passkeys without PRF', async () => {
    const owner = await fixtures.account(1);
    expect((await setUp(owner, [])).outcome).toBe('created');
    expect(await envelopeRows(owner)).toEqual([{ kind: 'recovery', credential_id: null }]);
  });
});

describe('a new vault recovery secret due (spec 0003, R6)', () => {
  const record = (owner: Account, code: AuditEventCode) =>
    auditLog(testDatabase.auditDb).record({
      code,
      subjectAccountId: owner.accountId,
      actorAccountId: owner.accountId,
      details: {},
    });

  it.each<[string, AuditEventCode[], boolean]>([
    ['right after set-up', [], false],
    ['after a new recovery kit', ['recovery_kit_regenerated'], true],
    ['after an account recovery', ['recovery_completed'], true],
    ['after a recovery that was cancelled', ['recovery_completed', 'recovery_cancelled'], false],
    [
      'after a new kit, even if a later recovery was cancelled',
      ['recovery_kit_regenerated', 'recovery_completed', 'recovery_cancelled'],
      true,
    ],
    [
      'after a recovery that followed a cancelled one',
      ['recovery_completed', 'recovery_cancelled', 'recovery_completed'],
      true,
    ],
    ['once re-sealed', ['recovery_kit_regenerated', 'vault_recovery_resealed'], false],
    [
      'after a kit newer than the re-seal',
      ['vault_recovery_resealed', 'recovery_kit_regenerated'],
      true,
    ],
    [
      'after events that do not touch the secret',
      ['recovery_completed', 'vault_envelopes_fetched'],
      true,
    ],
  ])('%s', async (_, codes, due) => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    for (const code of codes) await record(owner, code);
    expect(await vault.status(owner.accountId)).toMatchObject({ recipient, resealDue: due });
  });

  it("is never due before set-up, nor from another account's events", async () => {
    const owner = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    await record(owner, 'recovery_kit_regenerated');
    expect(await vault.status(owner.accountId)).toEqual({
      recipient: null,
      resealDue: false,
      secretUnsaved: false,
      rotationDue: false,
    });
    const { recipient } = await setUp(stranger);
    await record(owner, 'recovery_completed');
    expect(await vault.status(stranger.accountId)).toEqual({
      recipient,
      resealDue: false,
      secretUnsaved: false,
      rotationDue: false,
    });
  });
});

describe('a vault recovery secret nobody confirmed keeping (#657)', () => {
  const confirm = (owner: Account, ciphertext: string) =>
    vault.confirmSecret(owner.accountId, { recoveryEnvelope: digestOf(ciphertext) });
  const due = async (owner: Account) => {
    const { resealDue, secretUnsaved } = await vault.status(owner.accountId);
    return { resealDue, secretUnsaved };
  };
  const unsaved = { resealDue: false, secretUnsaved: true };
  const kept = { resealDue: false, secretUnsaved: false };

  it('is due from set-up until the person confirms it, more than once', async () => {
    const owner = await fixtures.account(1);
    const { recoveryEnvelope } = await setUp(owner, [credentialOf(owner)], false);
    expect(await due(owner)).toEqual(unsaved);
    expect(await confirm(owner, recoveryEnvelope)).toBe('confirmed');
    expect(await due(owner)).toEqual(kept);
    expect(await confirm(owner, recoveryEnvelope)).toBe('confirmed');
  });

  it('is due again after a re-seal, and the secret it replaced confirms nothing', async () => {
    const owner = await fixtures.account(1);
    const { recoveryEnvelope: old } = await setUp(owner);
    const envelopes = await resealing(owner);
    await vault.resealRecovery(owner.accountId, { envelopes });
    expect(await due(owner)).toEqual(unsaved);
    expect(await confirm(owner, old)).toBe('changed');
    expect(await due(owner)).toEqual(unsaved);
    expect(await confirm(owner, envelopes[0]?.ciphertext ?? '')).toBe('confirmed');
    expect(await due(owner)).toEqual(kept);
  });

  it('is due after a rotation, whose confirmation covers every kept envelope', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    const next = await identity(owner, await currentId(owner));
    await vault.rotate(owner.accountId, next);
    expect(await due(owner)).toEqual(unsaved);
    expect(await confirm(owner, next.keptRecoveryEnvelopes[0]?.ciphertext ?? '')).toBe('changed');
    expect(await confirm(owner, next.recoveryEnvelope)).toBe('confirmed');
    expect(await due(owner)).toEqual(kept);
    expect(
      await fixtures.count(
        'SELECT count(*)::int AS n FROM vault.envelope WHERE account_id = $1 AND secret_unsaved',
        [owner.accountId],
      ),
    ).toBe(0);
  });

  it('stays due apart from a new kit or a recovery, which confirming does not settle', async () => {
    const owner = await fixtures.account(1);
    const { recoveryEnvelope } = await setUp(owner, [credentialOf(owner)], false);
    await auditLog(testDatabase.auditDb).record({
      code: 'recovery_kit_regenerated',
      subjectAccountId: owner.accountId,
      actorAccountId: owner.accountId,
      details: {},
    });
    expect(await due(owner)).toEqual({ resealDue: true, secretUnsaved: true });
    expect(await confirm(owner, recoveryEnvelope)).toBe('confirmed');
    expect(await due(owner)).toEqual({ resealDue: true, secretUnsaved: false });
  });

  it("confirms nothing before set-up, nor another account's secret", async () => {
    const owner = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    const { recoveryEnvelope } = await setUp(stranger, [credentialOf(stranger)], false);
    expect(await confirm(owner, recoveryEnvelope)).toBe('changed');
    await setUp(owner);
    expect(await confirm(owner, recoveryEnvelope)).toBe('changed');
    expect(await due(stranger)).toEqual(unsaved);
  });
});

describe('a rotation due (ADR-0018)', () => {
  type Step = AuditEventCode | 'removed' | 'cancelled';
  const record = (owner: Account, step: Step) =>
    auditLog(testDatabase.auditDb).record({
      code: step === 'removed' || step === 'cancelled' ? 'passkey_revoked' : step,
      subjectAccountId: owner.accountId,
      actorAccountId: owner.accountId,
      details:
        step === 'removed' || step === 'cancelled'
          ? { passkeyId: randomUUID(), pending: step === 'cancelled' }
          : {},
    });

  it.each<[string, Step[], boolean]>([
    ['right after set-up', [], false],
    ['after an active passkey was removed', ['removed'], true],
    ['after a pending passkey was cancelled', ['cancelled'], false],
    ['after an account recovery', ['recovery_completed'], true],
    ['after a recovery that was cancelled', ['recovery_completed', 'recovery_cancelled'], false],
    ['after a new recovery kit alone', ['recovery_kit_regenerated'], false],
    ['once rotated', ['removed', 'recovery_completed', 'vault_identity_rotated'], false],
    ['after a removal newer than the rotation', ['vault_identity_rotated', 'removed'], true],
    [
      'after a recovery, even once re-sealed',
      ['recovery_completed', 'vault_recovery_resealed'],
      true,
    ],
  ])('%s', async (_, steps, due) => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    for (const step of steps) await record(owner, step);
    expect(await vault.status(owner.accountId)).toMatchObject({ recipient, rotationDue: due });
  });

  it("is never due before set-up, nor from another account's events", async () => {
    const owner = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    await record(owner, 'removed');
    expect(await vault.status(owner.accountId)).toMatchObject({ rotationDue: false });
    await setUp(stranger);
    await record(owner, 'recovery_completed');
    expect(await vault.status(stranger.accountId)).toMatchObject({ rotationDue: false });
  });
});

describe('vault envelopes (spec 0005, R2)', () => {
  it('serves nothing before set-up', async () => {
    const owner = await fixtures.account(1);
    expect(await vault.envelopes(owner.accountId)).toBeNull();
    expect(await fixtures.events(owner, ['vault_envelopes_fetched'])).toEqual([]);
  });

  it("serves the account's envelopes, records the fetch, and never another account's", async () => {
    const owner = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    await setUp(stranger);
    const found = await vault.envelopes(owner.accountId);
    expect(found?.recipients).toEqual([
      { id: expect.any(String) as string, recipient, current: true },
    ]);
    expect(found?.envelopes.map(({ kind, credentialId }) => ({ kind, credentialId }))).toEqual(
      expect.arrayContaining([
        { kind: 'recovery', credentialId: null },
        { kind: 'passkey_prf', credentialId: credentialOf(owner) },
      ]),
    );
    expect(found?.envelopes).toHaveLength(2);
    expect(
      found?.envelopes.every(({ recipientId }) => recipientId === found.recipients[0]?.id),
    ).toBe(true);
    expect(await fixtures.events(owner, ['vault_envelopes_fetched'])).toEqual([
      { code: 'vault_envelopes_fetched', actor: owner.accountId, details: {} },
    ]);
  });

  it('never serves the envelope of a passkey that is no longer active', async () => {
    const owner = await fixtures.account(2);
    await setUp(owner, [credentialOf(owner, 0), credentialOf(owner, 1)]);
    // An orphan, as a revocation that failed after its envelope step would leave nothing; made
    // here by deleting the passkey behind the vault's back.
    await testDatabase.asAdmin((client) =>
      client.query('DELETE FROM auth.passkey WHERE credential_id = $1', [credentialOf(owner, 1)]),
    );
    const found = await vault.envelopes(owner.accountId);
    expect(found?.envelopes.map(({ credentialId }) => credentialId).sort()).toEqual(
      [credentialOf(owner, 0), null].sort(),
    );
  });

  const addEnvelope = (
    owner: Account,
    recipient: string,
    { credentialId = credentialOf(owner, 1), ciphertext = sealed() } = {},
  ) => vault.addEnvelope(owner.accountId, { recipient, credentialId, ciphertext });

  it("adds a passkey's envelope for the current recipient and keeps one already there", async () => {
    const owner = await fixtures.account(2);
    expect(await addEnvelope(owner, recipientText())).toBe('no_vault');
    const { recipient } = await setUp(owner);
    const first = sealed();
    expect(await addEnvelope(owner, recipient, { ciphertext: first })).toBe('added');
    expect(await addEnvelope(owner, recipient)).toBe('added');
    const found = await vault.envelopes(owner.accountId);
    expect(
      found?.envelopes.filter(({ credentialId }) => credentialId === credentialOf(owner, 1)),
    ).toEqual([expect.objectContaining({ ciphertext: first })]);
  });

  it('refuses an envelope for a vault another device rotated or reset (#666)', async () => {
    const owner = await fixtures.account(2);
    const { recipient } = await setUp(owner);
    const next = await identity(owner, await currentId(owner));
    await vault.rotate(owner.accountId, next);
    expect(await addEnvelope(owner, recipient)).toBe('vault_changed');
    await vault.reset(owner.accountId, { recipient: next.recipient });
    await setUp(owner);
    expect(await addEnvelope(owner, next.recipient)).toBe('vault_changed');
    const found = await vault.envelopes(owner.accountId);
    expect(found?.envelopes.map(({ credentialId }) => credentialId)).not.toContain(
      credentialOf(owner, 1),
    );
  });

  it('refuses an envelope that waited for a rotation to finish', async () => {
    const owner = await fixtures.account(2);
    const { recipient } = await setUp(owner);
    await testDatabase.asAdmin(async (client) => {
      await client.query('BEGIN');
      await client.query(`UPDATE vault.recipient SET rotated_at = now() WHERE account_id = $1`, [
        owner.accountId,
      ]);
      await client.query(`INSERT INTO vault.recipient (account_id, recipient) VALUES ($1, $2)`, [
        owner.accountId,
        recipientText(),
      ]);
      const adding = addEnvelope(owner, recipient);
      await lockWaiter(client);
      await client.query('COMMIT');
      expect(await adding).toBe('vault_changed');
    });
  });

  it("refuses to add an envelope for another account's passkey", async () => {
    const owner = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    expect(await addEnvelope(owner, recipient, { credentialId: credentialOf(stranger) })).toBe(
      'unknown_passkey',
    );
  });
});

describe('passkey revocation and the vault (spec 0005, R2)', () => {
  const revoke = (owner: Account, index: number) =>
    devices.revokePasskey(
      { accountId: owner.accountId, sessionId: '00000000-0000-4000-8000-000000000000' },
      owner.keys[index]?.id ?? '',
      (credentialId) =>
        forgetFails
          ? Promise.reject(new Error('the vault is down'))
          : vault.forgetPasskey(owner.accountId, credentialId),
    );

  it("deletes the passkey's envelope before revoking it", async () => {
    const owner = await fixtures.account(2);
    await setUp(owner, [credentialOf(owner, 0), credentialOf(owner, 1)]);
    expect(await revoke(owner, 1)).toBe('revoked');
    expect(await envelopeRows(owner)).toEqual([
      { kind: 'passkey_prf', credential_id: credentialOf(owner, 0) },
      { kind: 'recovery', credential_id: null },
    ]);
  });

  it('keeps the envelope when the revocation is refused', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    expect(await revoke(owner, 0)).toBe('last_active');
    expect((await envelopeRows(owner)).length).toBe(2);
  });

  it('keeps the passkey when its envelope could not be deleted', async () => {
    const owner = await fixtures.account(2);
    await setUp(owner, [credentialOf(owner, 0), credentialOf(owner, 1)]);
    forgetFails = true;
    try {
      await expect(revoke(owner, 1)).rejects.toThrow('the vault is down');
    } finally {
      forgetFails = false;
    }
    expect(
      await fixtures.count('SELECT count(*)::int AS n FROM auth.passkey WHERE user_id = $1', [
        owner.accountId,
      ]),
    ).toBe(2);
    expect((await envelopeRows(owner)).length).toBe(3);
  });
});

const recipientsOf = (owner: Account) =>
  testDatabase.asAdmin(
    async (client) =>
      (
        await client.query<{ id: string; recipient: string; rotated: boolean }>(
          `SELECT id, recipient, rotated_at IS NOT NULL AS rotated FROM vault.recipient
            WHERE account_id = $1 ORDER BY created_at, rotated_at NULLS LAST`,
          [owner.accountId],
        )
      ).rows,
  );

const currentId = async (owner: Account) =>
  (await recipientsOf(owner)).find(({ rotated }) => !rotated)?.id ?? randomUUID();

const resetCurrent = async (owner: Account) =>
  vault.reset(owner.accountId, {
    recipient: (await vault.status(owner.accountId)).recipient ?? recipientText(),
  });

const recoveryOf = (owner: Account) =>
  testDatabase.asAdmin(async (client) => {
    const { rows } = await client.query<{ recipientId: string; ciphertext: Buffer }>(
      `SELECT e.recipient_id AS "recipientId", e.ciphertext
         FROM vault.envelope e JOIN vault.recipient r ON r.id = e.recipient_id
        WHERE e.account_id = $1 AND e.kind = 'recovery' ORDER BY r.created_at`,
      [owner.accountId],
    );
    return rows.map(({ recipientId, ciphertext }) => ({
      recipientId,
      ciphertext: ciphertext.toString('base64url'),
    }));
  });

/** Every kept recovery envelope sealed again, over the ones stored now. */
const resealing = async (owner: Account) =>
  (await recoveryOf(owner)).map(({ recipientId, ciphertext }) => ({
    recipientId,
    ciphertext: sealed(),
    replaces: digestOf(ciphertext),
  }));

const stored = (envelopes: Awaited<ReturnType<typeof resealing>>) =>
  envelopes.map(({ recipientId, ciphertext }) => ({ recipientId, ciphertext }));

const identity = async (owner: Account, from: string, passkeys = [credentialOf(owner)]) => ({
  from,
  sharingState: null,
  recipient: recipientText(),
  passkeyEnvelopes: passkeys.map((credentialId) => ({ credentialId, ciphertext: sealed() })),
  recoveryEnvelope: sealed(),
  keptRecoveryEnvelopes: await resealing(owner),
});

describe('vault rotation, re-sealing and reset (spec 0005, R2)', () => {
  it('records the set-up', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    expect(await fixtures.events(owner, ['vault_created'])).toEqual([
      { code: 'vault_created', actor: owner.accountId, details: {} },
    ]);
  });

  it('stores no vault whose set-up could not be recorded', async () => {
    const owner = await fixtures.account(1);
    await expect(
      unauditedVault.setUp(owner.accountId, {
        recipient: recipientText(),
        passkeyEnvelopes: [],
        recoveryEnvelope: sealed(),
      }),
    ).rejects.toThrow('synthetic audit failure');
    expect((await vault.status(owner.accountId)).recipient).toBeNull();
    expect(await envelopeRows(owner)).toEqual([]);
  });

  it('rotates: the new recipient is current and the old one keeps its envelopes', async () => {
    const owner = await fixtures.account(1);
    const { recipient: old } = await setUp(owner);
    const next = await identity(owner, await currentId(owner));
    expect(await vault.rotate(owner.accountId, next)).toBe('rotated');
    expect(
      (await recipientsOf(owner)).map(({ recipient, rotated }) => ({ recipient, rotated })),
    ).toEqual([
      { recipient: old, rotated: true },
      { recipient: next.recipient, rotated: false },
    ]);
    expect(await vault.status(owner.accountId)).toEqual({
      recipient: next.recipient,
      resealDue: false,
      secretUnsaved: true,
      rotationDue: false,
    });
    expect((await envelopeRows(owner)).length).toBe(4);
    const found = await vault.envelopes(owner.accountId);
    expect(found?.recipients.map(({ current }) => current)).toEqual([false, true]);
    expect(await fixtures.events(owner, ['vault_identity_rotated'])).toHaveLength(1);
  });

  it('seals every kept recovery envelope to the new secret in the same rotation', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    await vault.rotate(owner.accountId, await identity(owner, await currentId(owner)));
    const next = await identity(owner, await currentId(owner));
    expect(next.keptRecoveryEnvelopes).toHaveLength(2);
    expect(await vault.rotate(owner.accountId, next)).toBe('rotated');
    const recovery = await recoveryOf(owner);
    const [, , newest] = await recipientsOf(owner);
    expect(recovery).toEqual(
      expect.arrayContaining([
        ...stored(next.keptRecoveryEnvelopes),
        { recipientId: newest?.id, ciphertext: next.recoveryEnvelope },
      ]),
    );
    expect(recovery).toHaveLength(3);
    expect(await fixtures.events(owner, ['vault_recovery_resealed'])).toHaveLength(2);
  });

  it('rotates nothing unless it re-seals exactly the kept recovery envelopes', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    await vault.rotate(owner.accountId, await identity(owner, await currentId(owner)));
    const before = await vault.envelopes(owner.accountId);
    const next = await identity(owner, await currentId(owner));
    for (const keptRecoveryEnvelopes of [
      next.keptRecoveryEnvelopes.slice(1),
      [
        ...next.keptRecoveryEnvelopes,
        { recipientId: randomUUID(), ciphertext: sealed(), replaces: digestOf(sealed()) },
      ],
      next.keptRecoveryEnvelopes.map((kept) => ({ ...kept, replaces: digestOf(sealed()) })),
    ]) {
      expect(await vault.rotate(owner.accountId, { ...next, keptRecoveryEnvelopes })).toBe(
        'changed',
      );
    }
    expect(await recipientsOf(owner)).toHaveLength(2);
    expect(await vault.envelopes(owner.accountId)).toEqual(before);
    expect(await fixtures.events(owner, ['vault_identity_rotated'])).toHaveLength(1);
  });

  it('races a re-seal or a reset against a rotation without a deadlock', async () => {
    for (let round = 0; round < 4; round += 1) {
      const owner = await fixtures.account(1);
      await setUp(owner);
      await vault.rotate(owner.accountId, await identity(owner, await currentId(owner)));
      const next = await identity(owner, await currentId(owner));
      const [rotated, resealed] = await Promise.all([
        vault.rotate(owner.accountId, next),
        vault.resealRecovery(owner.accountId, { envelopes: next.keptRecoveryEnvelopes }),
      ]);
      // Both replace the same envelopes, so whichever commits second changes nothing.
      expect([
        ['rotated', 'changed'],
        ['changed', 'resealed'],
      ]).toContainEqual([rotated, resealed]);

      const before = await recipientsOf(owner);
      const last = await identity(owner, await currentId(owner));
      const { recipient = '' } = before.find(({ rotated }) => !rotated) ?? {};
      const [again, reset] = await Promise.all([
        vault.rotate(owner.accountId, last),
        vault.reset(owner.accountId, { recipient }),
      ]);
      // Whichever commits first replaces the recipient the other one names.
      expect([
        ['rotated', 'changed'],
        ['no_vault', 'reset'],
      ]).toContainEqual([again, reset]);
      expect(await recipientsOf(owner)).toHaveLength(reset === 'reset' ? 0 : before.length + 1);
    }
  });

  it('lets only one of two rotations from the same recipient through', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    const from = await currentId(owner);
    const outcomes = await Promise.all([
      vault.rotate(owner.accountId, await identity(owner, from)),
      vault.rotate(owner.accountId, await identity(owner, from)),
    ]);
    expect([...outcomes].sort()).toEqual(['changed', 'rotated']);
    expect((await recipientsOf(owner)).filter(({ rotated }) => !rotated)).toHaveLength(1);
  });

  it('rotates nothing before set-up or with a stranger passkey', async () => {
    const owner = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    expect(await vault.rotate(owner.accountId, await identity(owner, await currentId(owner)))).toBe(
      'no_vault',
    );
    await setUp(owner);
    expect(
      await vault.rotate(
        owner.accountId,
        await identity(owner, await currentId(owner), [credentialOf(stranger)]),
      ),
    ).toBe('unknown_passkey');
    expect(await recipientsOf(owner)).toHaveLength(1);
  });

  it('refuses a rotation from a recipient another rotation already replaced', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    const stale = await currentId(owner);
    const newer = await identity(owner, stale);
    expect(await vault.rotate(owner.accountId, newer)).toBe('rotated');
    expect(await vault.rotate(owner.accountId, await identity(owner, stale))).toBe('changed');
    expect(await vault.status(owner.accountId)).toEqual({
      recipient: newer.recipient,
      resealDue: false,
      secretUnsaved: true,
      rotationDue: false,
    });
  });

  it('answers changed when another change left no current recipient to rotate', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    await testDatabase.asAdmin((client) =>
      client.query('UPDATE vault.recipient SET rotated_at = now() WHERE account_id = $1', [
        owner.accountId,
      ]),
    );
    expect(await vault.rotate(owner.accountId, await identity(owner, await currentId(owner)))).toBe(
      'changed',
    );
    expect(await recipientsOf(owner)).toHaveLength(1);
  });

  it('re-seals every recovery envelope, a rotated identity included, or none', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    await vault.rotate(owner.accountId, await identity(owner, await currentId(owner)));
    const before = await recoveryOf(owner);
    const resealed = await resealing(owner);
    expect(await vault.resealRecovery(owner.accountId, { envelopes: resealed.slice(1) })).toBe(
      'changed',
    );
    expect(await recoveryOf(owner)).toEqual(before);
    expect(await vault.resealRecovery(owner.accountId, { envelopes: resealed })).toBe('resealed');
    expect(await recoveryOf(owner)).toEqual(stored(resealed));
    // The rotation re-sealed once already.
    expect(await fixtures.events(owner, ['vault_recovery_resealed'])).toHaveLength(2);
  });

  it('re-seals nothing before set-up', async () => {
    const owner = await fixtures.account(1);
    expect(
      await vault.resealRecovery(owner.accountId, {
        envelopes: [
          {
            recipientId: '0b4f6a1e-2c3d-4e5f-8a9b-0c1d2e3f4a5b',
            ciphertext: sealed(),
            replaces: digestOf(sealed()),
          },
        ],
      }),
    ).toBe('no_vault');
  });

  it('refuses a re-seal that arrives after a newer one (#657)', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    const late = await resealing(owner);
    const retry = await resealing(owner);
    expect(await vault.resealRecovery(owner.accountId, { envelopes: retry })).toBe('resealed');
    expect(await vault.resealRecovery(owner.accountId, { envelopes: late })).toBe('changed');
    expect(await recoveryOf(owner)).toEqual(stored(retry));
  });

  it('refuses a reset while the account owns a document, and changes nothing', async () => {
    const owner = await fixtures.account(1);
    await setUp(owner);
    await testDatabase.asAdmin((client) =>
      client.query(
        `INSERT INTO vault.document (owner_id, type_key, size, sha256, object_key, label)
         VALUES ($1, 'passport', 1024, $2, $3, decode('01', 'hex'))`,
        [owner.accountId, randomBytes(32), `documents/${randomUUID()}`],
      ),
    );
    expect(await resetCurrent(owner)).toBe('has_documents');
    expect(await recipientsOf(owner)).toHaveLength(1);
    expect(await envelopeRows(owner)).not.toEqual([]);
    expect(await fixtures.events(owner, ['vault_reset'])).toEqual([]);
  });

  it('refuses a reset of a vault another one took the place of, and changes nothing', async () => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    expect(await vault.reset(owner.accountId, { recipient })).toBe('reset');
    const { recipient: newer } = await setUp(owner);
    expect(await vault.reset(owner.accountId, { recipient })).toBe('changed');
    expect((await vault.status(owner.accountId)).recipient).toBe(newer);
  });

  it("resets the account's vault and nothing of another's, so it can be set up again", async () => {
    const owner = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    expect(await resetCurrent(owner)).toBe('no_vault');
    await setUp(owner);
    await vault.rotate(owner.accountId, await identity(owner, await currentId(owner)));
    await setUp(stranger);
    await testDatabase.asAdmin((client) =>
      client.query(
        `INSERT INTO vault.sharing_state (account_id, version, state, tag) VALUES ($1, 1, $2, $3)`,
        [owner.accountId, Buffer.from('{}'), randomBytes(32)],
      ),
    );
    expect(await resetCurrent(owner)).toBe('reset');
    expect(await recipientsOf(owner)).toEqual([]);
    expect(await envelopeRows(owner)).toEqual([]);
    expect(
      await fixtures.count(
        'SELECT count(*)::int AS n FROM vault.sharing_state WHERE account_id = $1',
        [owner.accountId],
      ),
    ).toBe(0);
    expect(await recipientsOf(stranger)).toHaveLength(1);
    expect(await fixtures.events(owner, ['vault_reset'])).toHaveLength(1);
    expect((await setUp(owner)).outcome).toBe('created');
  });
});

const stateBytes = (pins: Record<string, string>) =>
  Buffer.from(JSON.stringify({ documents: {}, format: 1, pins })).toString('base64url');

const tagged = (version: number, pins: Record<string, string> = {}) => ({
  version,
  state: stateBytes(pins),
  tag: randomBytes(32).toString('base64url'),
});

const linkAccounts = (inviterId: string, inviteeId: string) =>
  testDatabase.asAdmin((client) =>
    client.query(`INSERT INTO account.link (inviter_id, invitee_id) VALUES ($1, $2)`, [
      inviterId,
      inviteeId,
    ]),
  );

describe('the sharing state (spec 0005, R4; ADR-0018)', () => {
  it('stores a first state, then only over the version the device read', async () => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    expect(await vault.sharingState(owner.accountId)).toBeNull();
    const first = tagged(1);
    const store = (expectedVersion: number | null, sharingState: ReturnType<typeof tagged>) =>
      vault.storeSharingState(owner.accountId, { recipient, expectedVersion, sharingState });
    expect(await store(null, first)).toBe('stored');
    expect(await vault.sharingState(owner.accountId)).toEqual(first);
    expect(await store(null, tagged(1))).toBe('changed');
    const second = tagged(2);
    expect(await store(1, second)).toBe('stored');
    expect(await store(1, tagged(3))).toBe('changed');
    expect(await vault.sharingState(owner.accountId)).toEqual(second);
  });

  it('lets only one of two stores over the same version through', async () => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    const store = (sharingState: ReturnType<typeof tagged>) =>
      vault.storeSharingState(owner.accountId, { recipient, expectedVersion: null, sharingState });
    expect((await Promise.all([store(tagged(1)), store(tagged(1))])).sort()).toEqual([
      'changed',
      'stored',
    ]);
  });

  it('stores nothing before set-up, nor for a recipient that is not current', async () => {
    const owner = await fixtures.account(1);
    const request = { recipient: recipientText(), expectedVersion: null, sharingState: tagged(1) };
    expect(await vault.storeSharingState(owner.accountId, request)).toBe('no_vault');
    const { recipient } = await setUp(owner);
    expect(await vault.storeSharingState(owner.accountId, request)).toBe('vault_changed');
    expect(await vault.rotate(owner.accountId, await identity(owner, await currentId(owner)))).toBe(
      'rotated',
    );
    expect(await vault.storeSharingState(owner.accountId, { ...request, recipient })).toBe(
      'vault_changed',
    );
    expect(await vault.sharingState(owner.accountId)).toBeNull();
  });

  it("records a linked person's changed pin, and not a new one or an unlinked one", async () => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    const [kept, changed, unlinked] = [randomUUID(), randomUUID(), randomUUID()];
    await linkAccounts(owner.accountId, kept);
    await linkAccounts(changed, owner.accountId);
    const store = (expectedVersion: number | null, sharingState: ReturnType<typeof tagged>) =>
      vault.storeSharingState(owner.accountId, { recipient, expectedVersion, sharingState });
    const [one, two] = [recipientText(), recipientText()];
    expect(await store(null, tagged(1, { [kept]: one, [unlinked]: one }))).toBe('stored');
    expect(await store(1, tagged(2, { [kept]: one, [changed]: one, [unlinked]: one }))).toBe(
      'stored',
    );
    expect(await fixtures.events(owner, ['recipient_pin_changed'])).toEqual([]);
    expect(await store(2, tagged(3, { [kept]: one, [changed]: two, [unlinked]: two }))).toBe(
      'stored',
    );
    expect(await fixtures.events(owner, ['recipient_pin_changed'])).toEqual([
      { code: 'recipient_pin_changed', actor: owner.accountId, details: { accountId: changed } },
    ]);
  });

  it('rotates only with the stored state re-tagged, and rolls the rotation back otherwise', async () => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    await vault.storeSharingState(owner.accountId, {
      recipient,
      expectedVersion: null,
      sharingState: tagged(1),
    });
    const from = await currentId(owner);
    expect(await vault.rotate(owner.accountId, await identity(owner, from))).toBe(
      'sharing_state_changed',
    );
    const stale = { expectedVersion: null, sharingState: tagged(2) };
    expect(
      await vault.rotate(owner.accountId, {
        ...(await identity(owner, from)),
        sharingState: stale,
      }),
    ).toBe('sharing_state_changed');
    expect(await vault.status(owner.accountId)).toEqual({
      recipient,
      resealDue: false,
      secretUnsaved: false,
      rotationDue: false,
    });
    const retagged = tagged(2);
    const next = {
      ...(await identity(owner, from)),
      sharingState: { expectedVersion: 1, sharingState: retagged },
    };
    expect(await vault.rotate(owner.accountId, next)).toBe('rotated');
    expect(await vault.sharingState(owner.accountId)).toEqual(retagged);
    expect(await vault.status(owner.accountId)).toEqual({
      recipient: next.recipient,
      resealDue: false,
      secretUnsaved: true,
      rotationDue: false,
    });
  });

  it('never leaves a state under a rotated identity when a store races a rotation', async () => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    const next = await identity(owner, await currentId(owner));
    const [stored, rotated] = await Promise.all([
      vault.storeSharingState(owner.accountId, {
        recipient,
        expectedVersion: null,
        sharingState: tagged(1),
      }),
      vault.rotate(owner.accountId, next),
    ]);
    // Whichever locked the recipient first wins; the other refuses and changes nothing.
    expect([
      ['stored', 'sharing_state_changed'],
      ['vault_changed', 'rotated'],
    ]).toContainEqual([stored, rotated]);
    expect((await vault.sharingState(owner.accountId)) === null).toBe(rotated === 'rotated');
  });

  it('leaves no state behind when a store races a reset', async () => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    const [stored, reset] = await Promise.all([
      vault.storeSharingState(owner.accountId, {
        recipient,
        expectedVersion: null,
        sharingState: tagged(1),
      }),
      vault.reset(owner.accountId, { recipient }),
    ]);
    expect(['stored', 'no_vault']).toContain(stored);
    expect(reset).toBe('reset');
    expect(await vault.sharingState(owner.accountId)).toBeNull();
  });

  it("serves only the account's own state", async () => {
    const owner = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    await vault.storeSharingState(owner.accountId, {
      recipient,
      expectedVersion: null,
      sharingState: tagged(1),
    });
    expect(await vault.sharingState(stranger.accountId)).toBeNull();
  });

  it('is deleted with the vault by a reset', async () => {
    const owner = await fixtures.account(1);
    const { recipient } = await setUp(owner);
    await vault.storeSharingState(owner.accountId, {
      recipient,
      expectedVersion: null,
      sharingState: tagged(1),
    });
    expect(await resetCurrent(owner)).toBe('reset');
    expect(await vault.sharingState(owner.accountId)).toBeNull();
  });
});

describe('account links (spec 0005, R4)', () => {
  it('lists either side of a link with its email and current recipient, by email', async () => {
    const owner = await fixtures.account(1);
    const invitee = await fixtures.account(1);
    const inviter = await fixtures.account(1);
    const stranger = await fixtures.account(1);
    await setUp(stranger);
    await linkAccounts(owner.accountId, invitee.accountId);
    await linkAccounts(inviter.accountId, owner.accountId);
    await setUp(invitee);
    expect(
      await vault.rotate(invitee.accountId, await identity(invitee, await currentId(invitee))),
    ).toBe('rotated');
    const { recipient } = await vault.status(invitee.accountId);
    const expected = [
      { accountId: invitee.accountId, email: invitee.email, recipient },
      { accountId: inviter.accountId, email: inviter.email, recipient: null },
    ].sort((a, b) => (a.email < b.email ? -1 : 1));
    expect(await vault.links(owner.accountId)).toEqual(expected);
    expect(await vault.links(stranger.accountId)).toEqual([]);
  });
});
