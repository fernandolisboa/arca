import type { VaultEnvelopesResponse } from '@arca/api-contract/client';
import { routes } from '@arca/api-contract/client';
import { EnvelopeNotSealedError, type KeyStorage } from '@arca/platform';
import {
  generateVaultIdentity,
  joinIdentities,
  recipientOf,
  splitIdentities,
  type VaultIdentity,
} from '@arca/vault';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { base64url, fromBase64url } from '../src/base64url.js';
import { lockVault, unlockedVault, type UnlockedVault } from '../src/vault-session.js';
import {
  confirmVaultSecret,
  replaceVaultSecret,
  rotateVault,
  unlockVault,
  type VaultDevice,
} from '../src/vault.js';

const respond = vi.hoisted(() => {
  const respond = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  // The API client keeps the fetch it finds when it loads.
  vi.stubGlobal('fetch', respond);
  return respond;
});
vi.mock('@arca/vault', async (original) => ({
  ...(await original<typeof import('@arca/vault')>()),
  // Without scrypt's seconds of work.
  sealRecoveryEnvelope: (identity: Uint8Array) => Promise.resolve(identity),
  openRecoveryEnvelope: (envelope: Uint8Array) => Promise.resolve(envelope),
}));
vi.mock('../src/step-up.js', async () => {
  const { api } = await import('../src/api.js');
  return {
    openVaultWindow: () => Promise.resolve('synthetic-credential'),
    stepUpFor: () => Promise.resolve(api),
    approvedWith: () => Promise.resolve({ client: api, credentialId: 'synthetic-credential' }),
  };
});
vi.mock('../src/sharing.js', () => ({
  checkedView: () => Promise.resolve({}),
  rotatedSharingState: () => Promise.resolve(null),
}));

const accountId = '00000000-0000-4000-8000-000000000001';
const currentId = '00000000-0000-4000-8000-00000000000a';
const rotatedId = '00000000-0000-4000-8000-00000000000b';
const screen = { signal: new AbortController().signal, onUnanswered: () => undefined };

/** What the device keeps, and what it kept when each request was sent. */
let wrapped: Uint8Array | undefined;
let sent: { path: string; body: unknown; wrapped: VaultIdentity[] }[];
let kept: VaultEnvelopesResponse;
let secretUnsaved: boolean;
let resealDue: boolean;
const identities = () => (wrapped === undefined ? [] : splitIdentities(wrapped));

const keyStorage: KeyStorage = {
  store: (_, secret) => {
    wrapped = secret;
    return Promise.resolve('stored');
  },
  load: () =>
    Promise.resolve(
      wrapped === undefined ? { status: 'not stored' } : { status: 'stored', secret: wrapped },
    ),
  forget: () => {
    wrapped = undefined;
    return Promise.resolve();
  },
};

const device = (prf: boolean): VaultDevice => ({
  passkeys: {} as VaultDevice['passkeys'],
  envelopes: {
    seal: (identity, credentialId) =>
      prf
        ? Promise.resolve({ credentialId, bytes: identity })
        : Promise.reject(new EnvelopeNotSealedError('prf_unavailable')),
    open: ({ bytes }) => Promise.resolve(bytes as VaultIdentity),
  },
  keyStorage,
  relyingPartyId: 'example.test',
});

const recovery = (recipientId: string, identity: VaultIdentity) => ({
  recipientId,
  kind: 'recovery' as const,
  credentialId: null,
  ciphertext: base64url(new Uint8Array(identity)),
});
const passkey = (recipientId: string, identity: VaultIdentity) => ({
  ...recovery(recipientId, identity),
  kind: 'passkey_prf' as const,
  credentialId: 'synthetic-credential',
});

let old: VaultIdentity;
let current: VaultIdentity;
let vault: UnlockedVault;

beforeEach(async () => {
  onTestFinished(lockVault);
  [old, current] = await Promise.all([generateVaultIdentity(), generateVaultIdentity()]);
  const recipient = await recipientOf(current);
  kept = {
    recipients: [
      { id: rotatedId, recipient: await recipientOf(old), current: false },
      { id: currentId, recipient, current: true },
    ],
    envelopes: [recovery(rotatedId, old), recovery(currentId, current)],
  };
  vault = { accountId, recipient, identity: current, retained: [old] };
  wrapped = undefined;
  secretUnsaved = true;
  resealDue = false;
  sent = [];
  respond.mockImplementation((url, init) => {
    const path = new URL(url, 'https://example.test').pathname.replace(/^\/v1/, '');
    if (init?.method !== undefined && init.method.toUpperCase() !== 'GET') {
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      sent.push({ path, body, wrapped: identities() });
    }
    const status = { recipient, resealDue, secretUnsaved, rotationDue: false };
    const answers: Partial<Record<string, unknown>> = {
      [`GET ${routes.vaultEnvelopes.path}`]: kept,
      [`GET ${routes.vaultStatus.path}`]: status,
    };
    return Promise.resolve(Response.json(answers[`${init?.method ?? 'GET'} ${path}`] ?? {}));
  });
});

const sentTo = (path: string) => sent.find((request) => request.path === path);

const on = (used: boolean | VaultDevice) => (typeof used === 'boolean' ? device(used) : used);
const rotation = (used: boolean | VaultDevice) => rotateVault(on(used), vault, screen);
const reseal = (used: boolean | VaultDevice) => replaceVaultSecret(on(used), vault, screen);

describe('a new secret nobody confirmed keeping yet (#666)', () => {
  it('without PRF, a rotation is sent with every identity already wrapped', async () => {
    wrapped = joinIdentities([current]);
    const made = await rotation(false);
    const next = unlockedVault()?.identity;
    expect(sentTo('/vault/rotate')?.wrapped).toEqual([current, next, old]);

    await confirmVaultSecret(device(false), accountId, made);
    expect(identities()).toEqual([next]);
  });

  it('keeps the identity of an earlier rotation that may still be stored', async () => {
    const late = await generateVaultIdentity();
    wrapped = joinIdentities([late, current]);
    await rotation(false);
    expect(identities()).toContainEqual(late);
  });

  it('without PRF, a re-seal is sent with every identity already wrapped', async () => {
    wrapped = joinIdentities([current]);
    const made = await reseal(false);
    expect(sentTo('/vault/recovery-envelopes')?.wrapped).toEqual([current, old]);
    await confirmVaultSecret(device(false), accountId, made);
    expect(identities()).toEqual([current]);
  });

  it.each([
    ['rotation', rotation],
    ['re-seal', reseal],
  ])('with PRF, a %s wraps nothing', async (_, make) => {
    kept.envelopes.push(passkey(currentId, current));
    await confirmVaultSecret(device(true), accountId, await make(true));
    expect(wrapped).toBeUndefined();
  });

  it.each([
    ['rotation', rotation, '/vault/rotate'],
    ['re-seal', reseal, '/vault/recovery-envelopes'],
  ])(
    'a %s first seals the current identity for a passkey that has no envelope',
    async (_, make, path) => {
      await make(true);
      expect(sent.map((request) => request.path)).toEqual(['/vault/envelopes', path]);
      expect(sent[0]?.body).toEqual({
        recipient: vault.recipient,
        credentialId: 'synthetic-credential',
        ciphertext: base64url(new Uint8Array(current)),
      });
      expect(wrapped).toBeUndefined();
    },
  );

  it('without PRF, a re-seal wraps an identity the device did not keep yet', async () => {
    await reseal(false);
    expect(sentTo('/vault/recovery-envelopes')?.wrapped).toEqual([current, old]);
  });

  it.each([
    ['rotation', rotation],
    ['re-seal', reseal],
  ])('a %s is not sent when sealing the current identity is cancelled', async (_, make) => {
    const cancelling = device(true);
    vi.spyOn(cancelling.envelopes, 'seal').mockImplementation((identity, credentialId) =>
      identity === current
        ? Promise.reject(new EnvelopeNotSealedError('cancelled'))
        : Promise.resolve({ credentialId, bytes: identity }),
    );
    await expect(make(cancelling)).rejects.toThrow(EnvelopeNotSealedError);
    expect(sent).toEqual([]);
  });

  it('with a passkey envelope that does not open, a rotation wraps only what it replaces', async () => {
    kept.envelopes.push(passkey(currentId, current));
    wrapped = joinIdentities([current]);
    const made = await rotation(true);
    expect(sentTo('/vault/rotate')?.wrapped).toEqual([current, old]);
    await confirmVaultSecret(device(true), accountId, made);
    expect(wrapped).toBeUndefined();
  });

  it('does not write again what is all wrapped already, since a failed write deletes it', async () => {
    wrapped = joinIdentities([current, old]);
    const before = wrapped;
    await reseal(false);
    expect(wrapped).toBe(before);
  });

  it('confirmed in one tab, keeps the identity another tab is rotating to', async () => {
    wrapped = joinIdentities([current]);
    const made = await reseal(false);
    const next = await generateVaultIdentity();
    wrapped = joinIdentities([next, current, old]);
    await confirmVaultSecret(device(false), accountId, made);
    expect(identities()).toEqual([next, current]);
  });

  it('drops nothing when another secret took its place', async () => {
    const made = await rotation(false);
    const before = identities();
    respond.mockResolvedValue(Response.json({ error: { code: 'vault_changed' } }, { status: 409 }));
    expect(await confirmVaultSecret(device(false), accountId, made)).toBe(false);
    expect(identities()).toEqual(before);
  });
});

describe('an unlock', () => {
  it.each([
    ['without PRF', false],
    ['with PRF', true],
  ])('%s opens the replaced identities the device keeps wrapped', async (_, prf) => {
    if (prf) kept.envelopes.push(passkey(currentId, current));
    wrapped = joinIdentities([current, old]);
    expect(await unlockVault(device(prf), accountId)).toBeUndefined();
    expect(unlockedVault()).toEqual(vault);
    expect(identities()).toEqual([current, old]);
  });

  it('drops the replaced identities once the secret was kept', async () => {
    secretUnsaved = false;
    wrapped = joinIdentities([current, old]);
    await unlockVault(device(false), accountId);
    expect(identities()).toEqual([current]);
  });

  it('keeps them while a rotation may still be stored', async () => {
    secretUnsaved = false;
    const before = [await generateVaultIdentity(), current, old];
    wrapped = joinIdentities(before);
    await unlockVault(device(false), accountId);
    expect(identities()).toEqual(before);
  });

  it('keeps them while a re-seal is due, which may still be stored', async () => {
    secretUnsaved = false;
    resealDue = true;
    wrapped = joinIdentities([current, old]);
    await unlockVault(device(false), accountId);
    expect(identities()).toEqual([current, old]);
  });

  it('opens the identity still current when the rotation was never stored', async () => {
    wrapped = joinIdentities([await generateVaultIdentity(), current, old]);
    expect(await unlockVault(device(false), accountId)).toBeUndefined();
    expect(unlockedVault()).toEqual(vault);
  });

  it('opens no replaced identity while one is missing, so the screen still offers them', async () => {
    const older = await generateVaultIdentity();
    kept.recipients.push({
      id: '00000000-0000-4000-8000-00000000000c',
      recipient: await recipientOf(older),
      current: false,
    });
    wrapped = joinIdentities([current, old]);
    await unlockVault(device(false), accountId);
    expect(unlockedVault()?.retained).toEqual([]);
  });

  it('with the secret, never overwrites what another tab wrapped meanwhile', async () => {
    const needed = await unlockVault(device(false), accountId);
    const next = await generateVaultIdentity();
    wrapped = joinIdentities([next, old]);
    await needed?.openWithSecret('secret');
    expect(identities()).toEqual([next, old, current]);
  });

  it('forgets an identity of no kept recipient', async () => {
    wrapped = joinIdentities([await generateVaultIdentity()]);
    expect(await unlockVault(device(false), accountId)).toBeDefined();
    expect(wrapped).toBeUndefined();
  });

  it('with the secret, seals for the passkey naming the recipient', async () => {
    const needed = await unlockVault(device(true), accountId);
    await needed?.openWithSecret('secret');
    const body = sentTo('/vault/envelopes')?.body as {
      recipient: string;
      ciphertext: string;
    };
    expect(body.recipient).toBe(vault.recipient);
    expect(fromBase64url(body.ciphertext)).toEqual(new Uint8Array(current));
    expect(wrapped).toBeUndefined();
  });
});
