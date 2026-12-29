import { ApiError, type SessionResponse } from '@arca/api-contract/client';
import { QueryClient, type QueryKey } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  devicesQuery,
  departureChecklistsQuery,
  endAccount,
  healthQuery,
  inviteKey,
  resetAccount,
  sessionQuery,
  switchAccount,
} from '../src/api.js';
import { sessionState } from '../src/session-state.js';
import { guardVault } from '../src/vault-guard.js';

const { forgetKey, unsubscribe } = vi.hoisted(() => ({
  forgetKey: vi.fn(() => Promise.resolve()),
  unsubscribe: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock('../src/platform.js', () => ({
  keyStorage: { forget: forgetKey },
  notifications: { unsubscribe },
  notificationsUnavailable: undefined,
}));

const session = (accountId: string): SessionResponse => ({
  accountId,
  email: `${accountId}@example.test`,
  confirmed: true,
  device: { browser: 'chrome', os: 'android' },
  pendingPasskeyUntil: null,
  recoveryPending: false,
  deletionDueAt: null,
  admin: false,
});

const publicKeys: QueryKey[] = [
  healthQuery.queryKey,
  departureChecklistsQuery.queryKey,
  inviteKey('token'),
];
const accountKeys: QueryKey[] = [
  devicesQuery.queryKey,
  ['case'],
  ['case', 'brief'],
  ['case', 'evaluations'],
  ['comparison'],
  ['documents'],
  ['knowledge', 'routes'],
  ['rule-summary', 'route', 1],
  ['settings', 'ai'],
  ['sharing', 'person'],
  ['a query added later'],
];

let queryClient: QueryClient;
const held = (keys: readonly QueryKey[]) =>
  keys.filter((key) => queryClient.getQueryData(key) !== undefined);

/** Reads the session again and answers what the screens make of it. */
async function check(answer: SessionResponse | Error) {
  await queryClient
    .query({
      ...sessionQuery,
      queryFn: () => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)),
    })
    .catch(() => undefined);
  const { data, error } = queryClient.getQueryState(sessionQuery.queryKey) ?? {};
  return sessionState({ data, error: error ?? null });
}

beforeEach(() => {
  vi.clearAllMocks();
  queryClient = new QueryClient();
  guardVault(
    Object.assign(new EventTarget(), { document: new EventTarget() }) as unknown as Window,
    queryClient,
    sessionQuery.queryKey,
    {
      onEnded: () => {
        endAccount(queryClient);
      },
      onSwitched: () => {
        switchAccount(queryClient);
      },
    },
  );
  for (const key of [...publicKeys, ...accountKeys]) queryClient.setQueryData(key, { held: true });
});

describe('what the page holds of an account', () => {
  it('goes on a change of account, all but the public queries', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    queryClient.setQueryData(sessionQuery.queryKey, session('ana'));
    await resetAccount(queryClient);
    expect(held(accountKeys)).toEqual([]);
    expect(held(publicKeys)).toEqual(publicKeys);
    expect(queryClient.getQueryData(sessionQuery.queryKey)).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('goes even when the device refuses to delete the identity', async () => {
    forgetKey.mockRejectedValueOnce(new Error('storage refused'));
    await resetAccount(queryClient);
    expect(held(accountKeys)).toEqual([]);
  });

  it.each([
    ['a lost connection', new TypeError('Failed to fetch')],
    ['a server error', new ApiError(503, 'unavailable')],
  ])('goes when the session ended elsewhere, and %s does not bring it back', async (_, failure) => {
    expect((await check(session('ana'))).data?.accountId).toBe('ana');
    expect((await check(new ApiError(401, 'unauthorized'))).problem).toBe('signed-out');
    expect(held(accountKeys)).toEqual([]);
    expect(forgetKey).toHaveBeenCalledOnce();
    expect(await check(failure)).toEqual({ data: undefined, problem: 'unreachable' });
  });

  it('stays through a failure that says nothing about the session', async () => {
    await check(session('ana'));
    expect((await check(new TypeError('Failed to fetch'))).data?.accountId).toBe('ana');
    expect(held(accountKeys)).toEqual(accountKeys);
  });

  it('goes when another tab signed in to another account, whose device identity stays', async () => {
    await check(session('ana'));
    expect((await check(session('bruno'))).data?.accountId).toBe('bruno');
    expect(held(accountKeys)).toEqual([]);
    expect(held(publicKeys)).toEqual(publicKeys);
    expect(forgetKey).not.toHaveBeenCalled();
  });

  it('stays while the same account keeps its session', async () => {
    await check(session('ana'));
    await check(session('ana'));
    expect(held(accountKeys)).toEqual(accountKeys);
  });
});
