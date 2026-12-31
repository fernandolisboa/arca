import type { SessionResponse, VaultEnvelopesResponse } from '@arca/api-contract/client';
import { ApiError, routes } from '@arca/api-contract/client';
import { EnvelopeNotSealedError, type KeyStorage } from '@arca/platform';
import {
  generateRecoverySecret,
  generateVaultIdentity,
  recipientOf,
  sealRecoveryEnvelope,
  type VaultIdentity,
} from '@arca/vault';
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { answerCacher } from '../src/account-generation.js';
import { enterAccount, leaveAccount, watchAccount } from '../src/account.js';
import { caseQuery, sessionQuery } from '../src/api.js';
import { base64url } from '../src/base64url.js';
import { lockVault, unlockedVault, type UnlockedVault } from '../src/vault-session.js';
import {
  openRetained,
  rotateVault,
  setUpVault,
  unlockVault,
  type VaultDevice,
} from '../src/vault.js';

const { slot, keyStorage, respond, derivation } = vi.hoisted(() => {
  const respond = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  // The API client keeps the fetch it finds when it loads.
  vi.stubGlobal('fetch', respond);
  vi.stubGlobal('location', { hostname: 'example.test' });
  const slot: { secret: Uint8Array | undefined } = { secret: undefined };
  return {
    respond,
    /** Opening a recovery envelope waits for this, as it does for seconds of scrypt. */
    derivation: { done: Promise.resolve() },
    slot,
    keyStorage: {
      store: vi.fn((_context: unknown, secret: Uint8Array) => {
        slot.secret = secret;
        return Promise.resolve('stored' as const);
      }),
      load: vi.fn<KeyStorage['load']>(() => Promise.resolve({ status: 'not stored' })),
      forget: vi.fn(() => {
        slot.secret = undefined;
        return Promise.resolve();
      }),
    },
  };
});
vi.mock('../src/platform.js', () => ({
  keyStorage,
  notifications: { unsubscribe: () => Promise.resolve(undefined) },
  notificationsUnavailable: undefined,
}));
vi.mock('@arca/vault', async (original) => ({
  ...(await original<typeof import('@arca/vault')>()),
  sealRecoveryEnvelope: (identity: Uint8Array) => Promise.resolve(identity),
  openRecoveryEnvelope: async (envelope: Uint8Array) => {
    await derivation.done;
    return envelope;
  },
}));
vi.mock('../src/step-up.js', async () => {
  const { api } = await import('../src/api.js');
  return {
    openVaultWindow: () => Promise.resolve('credential'),
    approvedWith: () => Promise.resolve({ client: api, credentialId: 'credential' }),
  };
});
vi.mock('../src/sharing.js', () => ({
  checkedView: () => Promise.resolve({}),
  rotatedSharingState: () => Promise.resolve(null),
}));

const ana = '00000000-0000-4000-8000-000000000001';
const bruno = '00000000-0000-4000-8000-000000000002';

const session = (accountId: string): SessionResponse => ({
  accountId,
  email: 'someone@example.test',
  confirmed: true,
  device: { browser: 'chrome', os: 'android' },
  pendingPasskeyUntil: null,
  recoveryPending: false,
  deletionDueAt: null,
  admin: false,
});

let queryClient: QueryClient;

const readSession = (queryFn: () => Promise<SessionResponse>) =>
  queryClient.query({ ...sessionQuery, queryFn }).catch(() => undefined);

const changes: [string, () => Promise<unknown>][] = [
  ['a sign-out in this tab', () => leaveAccount(queryClient)],
  [
    'a session that ended elsewhere',
    () => readSession(() => Promise.reject(new ApiError(401, 'unauthorized'))),
  ],
  ['another account from another tab', () => readSession(() => Promise.resolve(session(bruno)))],
];

beforeEach(async () => {
  vi.clearAllMocks();
  derivation.done = Promise.resolve();
  respond.mockRejectedValue(new TypeError('offline'));
  await enterAccount(new QueryClient());
  queryClient = new QueryClient();
  onTestFinished(watchAccount(queryClient));
  onTestFinished(lockVault);
  await readSession(() => Promise.resolve(session(ana)));
  keyStorage.forget.mockClear();
});

describe.each(changes)('a save that answers after %s', (_, change) => {
  it('leaves the cache as it was', async () => {
    const cacheAnswer = answerCacher(queryClient);
    await change();
    expect(cacheAnswer(caseQuery, { case: null })).toBe(false);
    expect(queryClient.getQueryData(caseQuery.queryKey)).toBeUndefined();
  });
});

it('a save that answers while its account stays reaches the cache', () => {
  expect(answerCacher(queryClient)(caseQuery, { case: null })).toBe(true);
  expect(queryClient.getQueryData(caseQuery.queryKey)).toEqual({ case: null });
});

/** A device whose passkey has no PRF, so the identity is kept wrapped on it. */
const device: VaultDevice = {
  passkeys: {} as VaultDevice['passkeys'],
  envelopes: {
    seal: () => Promise.reject(new EnvelopeNotSealedError('prf_unavailable')),
    open: () => Promise.reject(new Error('no passkey envelope')),
  },
  keyStorage,
  relyingPartyId: 'example.test',
};
const screen = { signal: new AbortController().signal, onUnanswered: () => undefined };
const secret = generateRecoverySecret();
const currentId = '00000000-0000-4000-8000-00000000000a';
const rotatedId = '00000000-0000-4000-8000-00000000000b';

async function recovery(
  recipientId: string,
  identity: VaultIdentity,
): Promise<VaultEnvelopesResponse['envelopes'][number]> {
  const ciphertext = base64url(await sealRecoveryEnvelope(identity, secret));
  return { recipientId, kind: 'recovery', credentialId: null, ciphertext };
}

const answers = (path: string, answer: unknown) => {
  respond.mockImplementation((url) =>
    Promise.resolve(Response.json(url.endsWith(path) ? answer : {})),
  );
};

interface Kept {
  readonly vault: UnlockedVault;
  readonly rotated: VaultIdentity;
}

/** The account's vault: a current identity and one a rotation replaced. */
async function keptVault(): Promise<Kept> {
  const [identity, rotated] = await Promise.all([generateVaultIdentity(), generateVaultIdentity()]);
  const recipient = await recipientOf(identity);
  const kept: VaultEnvelopesResponse = {
    recipients: [
      { id: currentId, recipient, current: true },
      { id: rotatedId, recipient: await recipientOf(rotated), current: false },
    ],
    envelopes: await Promise.all([recovery(currentId, identity), recovery(rotatedId, rotated)]),
  };
  answers(routes.vaultEnvelopes.path, kept);
  return { vault: { accountId: ana, recipient, identity, retained: [] }, rotated };
}

/** Each step up to its key derivation, as a function that starts it. */
const steps: [string, (kept: Kept) => Promise<() => Promise<unknown>>][] = [
  ['set-up', () => Promise.resolve(() => setUpVault(device, ana, screen))],
  [
    'unlock with the recovery secret',
    async () => {
      const needed = await unlockVault(device, ana);
      return () => needed?.openWithSecret(secret) ?? Promise.resolve();
    },
  ],
  [
    'rotation',
    ({ vault, rotated }) =>
      Promise.resolve(() => rotateVault(device, { ...vault, retained: [rotated] }, screen)),
  ],
  [
    'opening of the replaced identities',
    async ({ vault }) => {
      const needed = await openRetained(device, vault);
      return () => needed?.openWithSecret(secret) ?? Promise.resolve();
    },
  ],
];

describe.each(steps)('a vault %s', (_, start) => {
  it('opens the vault while its account stays', async () => {
    const finish = await start(await keptVault());
    await finish();
    expect(unlockedVault()?.accountId).toBe(ana);
  });

  it.each(changes)('holds and stores nothing after %s', async (_change, change) => {
    const finish = await start(await keptVault());
    let derived: () => void = () => undefined;
    derivation.done = new Promise((resolve) => {
      derived = resolve;
    });
    const finishing = finish();
    await change();
    derived();
    await finishing;
    expect(unlockedVault()).toBeUndefined();
    expect(keyStorage.store).not.toHaveBeenCalled();
  });
});

it('an unlock with the identity kept on the device holds nothing after a sign-out', async () => {
  const { vault } = await keptVault();
  let load: () => void = () => undefined;
  keyStorage.load.mockReturnValueOnce(
    new Promise((resolve) => {
      load = () => {
        resolve({ status: 'stored', secret: vault.identity });
      };
    }),
  );
  const unlocking = unlockVault(device, ana);
  await vi.waitFor(() => {
    expect(keyStorage.load).toHaveBeenCalled();
  });
  await leaveAccount(queryClient);
  load();
  await unlocking;
  expect(unlockedVault()).toBeUndefined();
});

it('an identity the device was still storing at the sign-out is deleted once stored', async () => {
  await keptVault();
  const needed = await unlockVault(device, ana);
  let store: () => void = () => undefined;
  keyStorage.store.mockImplementationOnce(
    (_context, identity) =>
      new Promise((resolve) => {
        store = () => {
          slot.secret = identity;
          resolve('stored');
        };
      }),
  );
  const opening = needed?.openWithSecret(secret);
  await vi.waitFor(() => {
    expect(keyStorage.store).toHaveBeenCalled();
  });
  await leaveAccount(queryClient);
  store();
  await opening;
  expect(slot.secret).toBeUndefined();
  expect(unlockedVault()).toBeUndefined();
});

it('an identity stored while the sign-out is still deleting is deleted again', async () => {
  await keptVault();
  const needed = await unlockVault(device, ana);
  let forgotten: () => void = () => undefined;
  let store: () => void = () => undefined;
  keyStorage.store.mockImplementationOnce(
    (_context, identity) =>
      new Promise((resolve) => {
        store = () => {
          slot.secret = identity;
          resolve('stored');
        };
      }),
  );
  const opening = needed?.openWithSecret(secret);
  await vi.waitFor(() => {
    expect(keyStorage.store).toHaveBeenCalled();
  });
  keyStorage.forget.mockReturnValueOnce(
    new Promise((resolve) => {
      forgotten = resolve;
    }),
  );
  const leaving = leaveAccount(queryClient);
  store();
  await opening;
  forgotten();
  await leaving;
  expect(slot.secret).toBeUndefined();
});

it.each([
  ['of the account that left is deleted', 'stored', 1],
  ['of the new account stays', 'not stored', 0],
] as const)('on a switch from another tab, an identity %s', async (_, status, deletions) => {
  keyStorage.load.mockResolvedValueOnce(
    status === 'stored' ? { status, secret: new Uint8Array() } : { status },
  );
  await readSession(() => Promise.resolve(session(bruno)));
  await vi.waitFor(() => {
    expect(keyStorage.load).toHaveBeenCalledWith({
      accountId: ana,
      relyingPartyId: 'example.test',
    });
  });
  await Promise.resolve();
  expect(keyStorage.forget).toHaveBeenCalledTimes(deletions);
});

it('every screen caches a write through the check, so none can skip it', () => {
  const sources = import.meta.glob<string>('../src/**/*.{ts,tsx}', {
    eager: true,
    query: '?raw',
    import: 'default',
  });
  const direct = Object.keys(sources).filter((path) => sources[path]?.includes('.setQueryData('));
  // The comparison's saver checks the account itself.
  expect(direct.sort()).toEqual([
    '../src/account-generation.ts',
    '../src/compare/use-comparison.ts',
  ]);
});
