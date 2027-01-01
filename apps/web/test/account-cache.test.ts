import { ApiError, routes, type SessionResponse } from '@arca/api-contract/client';
import { QueryClient, QueryObserver, type QueryKey } from '@tanstack/react-query';
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { enterAccount, leaveAccount, watchAccount } from '../src/account.js';
import {
  api,
  devicesQuery,
  departureChecklistsQuery,
  healthQuery,
  inviteKey,
  sessionQuery,
} from '../src/api.js';
import { keptFolds } from '../src/kept-folds.js';
import { sessionState } from '../src/session-state.js';

const { forgetKey, unsubscribe, respond } = vi.hoisted(() => {
  const respond = vi.fn<(url: string) => Promise<Response>>();
  // The API client keeps the fetch it finds when it loads.
  vi.stubGlobal('fetch', respond);
  return {
    forgetKey: vi.fn(() => Promise.resolve()),
    unsubscribe: vi.fn(() => Promise.resolve(undefined)),
    respond,
  };
});
vi.mock('../src/platform.js', () => ({
  relyingPartyId: 'example.test',
  keyStorage: { forget: forgetKey, load: () => Promise.resolve({ status: 'not stored' }) },
  notifications: { unsubscribe },
  notificationsUnavailable: undefined,
}));

const accountIds = {
  ana: '00000000-0000-4000-8000-000000000001',
  bruno: '00000000-0000-4000-8000-000000000002',
};

const session = (name: keyof typeof accountIds): SessionResponse => ({
  accountId: accountIds[name],
  email: `${name}@example.test`,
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

/** The API as the page's own calls find it: this answer to the session, 401 to anything else. */
function apiAnswers(answer: SessionResponse | 401) {
  respond.mockImplementation((url) =>
    Promise.resolve(
      answer !== 401 && url.endsWith(routes.session.path)
        ? Response.json(answer)
        : Response.json({ error: { code: 'unauthorized', message: '' } }, { status: 401 }),
    ),
  );
}

const anotherTab = new BroadcastChannel('arca.account');
afterAll(() => {
  anotherTab.close();
});

beforeEach(async () => {
  vi.clearAllMocks();
  respond.mockRejectedValue(new TypeError('offline'));
  await enterAccount(new QueryClient());
  vi.clearAllMocks();
  queryClient = new QueryClient();
  onTestFinished(watchAccount(queryClient));
  for (const key of [...publicKeys, ...accountKeys]) queryClient.setQueryData(key, { held: true });
});

/** As a screen does, so the session is read again when it is no longer fresh. */
const watchSession = () => new QueryObserver(queryClient, sessionQuery).subscribe(() => undefined);

/** Answers that say nothing about the session. */
const failures: [string, Error][] = [
  ['a lost connection', new TypeError('Failed to fetch')],
  ['a server error', new ApiError(503, 'unavailable')],
];

describe('what the page holds of an account', () => {
  it('goes on a change of account, all but the public queries', async () => {
    queryClient.setQueryData(sessionQuery.queryKey, session('ana'));
    await leaveAccount(queryClient);
    expect(held(accountKeys)).toEqual([]);
    expect(held(publicKeys)).toEqual(publicKeys);
    expect(queryClient.getQueryData(sessionQuery.queryKey)).toBeUndefined();
  });

  it('goes even when the device refuses to delete the identity', async () => {
    forgetKey.mockRejectedValueOnce(new Error('storage refused'));
    await leaveAccount(queryClient);
    expect(held(accountKeys)).toEqual([]);
  });

  it('goes even when the device never answers', async () => {
    vi.useFakeTimers();
    try {
      forgetKey.mockReturnValueOnce(new Promise(() => undefined));
      const reset = leaveAccount(queryClient);
      await vi.advanceTimersByTimeAsync(3_000);
      await reset;
      expect(held(accountKeys)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(failures)(
    'goes when the session ended elsewhere, and %s does not bring it back',
    async (_, failure) => {
      expect((await check(session('ana'))).data?.accountId).toBe(accountIds.ana);
      keptFolds.set('visit', 'open', true);
      expect((await check(new ApiError(401, 'unauthorized'))).problem).toBe('signed-out');
      expect(held(accountKeys)).toEqual([]);
      expect(keptFolds.of('visit')).toEqual({});
      expect(forgetKey).toHaveBeenCalledOnce();
      expect(await check(failure)).toEqual({ data: undefined, problem: 'unreachable' });
    },
  );

  it('leaves no identity on the device when the page loads with the session already over', async () => {
    apiAnswers(401);
    const stop = watchSession();
    await vi.waitFor(() => {
      expect(forgetKey).toHaveBeenCalledOnce();
    });
    expect(held(publicKeys)).toEqual(publicKeys);
    // Its notices still warn a person whose session only expired.
    expect(unsubscribe).not.toHaveBeenCalled();
    stop();
  });

  it.each(failures)('keeps the device identity when the page loads with %s', async (_, failure) => {
    expect((await check(failure)).problem).toBe('unreachable');
    expect(forgetKey).not.toHaveBeenCalled();
  });

  it('keeps the device identity of a sign-in in another tab, whose news overtakes an old refusal', async () => {
    let refuse: () => void = () => undefined;
    respond.mockReturnValueOnce(
      new Promise((resolve) => {
        refuse = () => {
          resolve(Response.json({ error: { code: 'unauthorized', message: '' } }, { status: 401 }));
        };
      }),
    );
    const stop = watchSession();
    await vi.waitFor(() => {
      expect(respond).toHaveBeenCalledOnce();
    });
    apiAnswers(session('ana'));
    anotherTab.postMessage(null);
    // Long enough for the news to arrive first, as it does when the old answer is held back.
    await new Promise((resolve) => setTimeout(resolve, 50));
    refuse();
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(sessionQuery.queryKey)).toEqual(session('ana'));
    });
    // The old answer, let through above, has been read by now.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(forgetKey).not.toHaveBeenCalled();
    stop();
  });

  it('stays through a failure that says nothing about the session', async () => {
    await check(session('ana'));
    expect((await check(new TypeError('Failed to fetch'))).data?.accountId).toBe(accountIds.ana);
    expect(held(accountKeys)).toEqual(accountKeys);
  });

  it('goes when another tab signed in to another account, whose device identity stays', async () => {
    await check(session('ana'));
    keptFolds.set('visit', 'open', true);
    expect((await check(session('bruno'))).data?.accountId).toBe(accountIds.bruno);
    expect(held(accountKeys)).toEqual([]);
    expect(keptFolds.of('visit')).toEqual({});
    expect(held(publicKeys)).toEqual(publicKeys);
    expect(forgetKey).not.toHaveBeenCalled();
  });

  it('stays while the same account keeps its session', async () => {
    await check(session('ana'));
    await check(session('ana'));
    expect(held(accountKeys)).toEqual(accountKeys);
  });

  it('goes when a different account follows one whose session ended', async () => {
    await check(session('ana'));
    await check(new ApiError(401, 'unauthorized'));
    // A write under way when the session ended may still answer.
    queryClient.setQueryData(['case'], { held: true });
    await check(session('bruno'));
    expect(held(accountKeys)).toEqual([]);
  });

  it('goes when a different account follows a sign-out in this tab', async () => {
    await check(session('ana'));
    await leaveAccount(queryClient);
    queryClient.setQueryData(['case'], { held: true });
    await check(session('bruno'));
    expect(held(accountKeys)).toEqual([]);
  });

  it('waits for the change this tab is making, whatever the API refuses meanwhile', async () => {
    apiAnswers(session('ana'));
    const stop = watchSession();
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(sessionQuery.queryKey)).toEqual(session('ana'));
    });
    let deleted: () => void = () => undefined;
    forgetKey.mockReturnValueOnce(
      new Promise((resolve) => {
        deleted = resolve;
      }),
    );
    apiAnswers(401);
    respond.mockClear();
    const leaving = leaveAccount(queryClient);
    await api.call(routes.getCase).catch(() => undefined);
    expect(respond).toHaveBeenCalledOnce();
    deleted();
    await leaving;
    expect(held(accountKeys)).toEqual([]);
    stop();
  });

  it('goes as soon as another tab says the account changed', async () => {
    apiAnswers(session('ana'));
    const stop = watchSession();
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(sessionQuery.queryKey)).toEqual(session('ana'));
    });
    apiAnswers(session('bruno'));
    anotherTab.postMessage(null);
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(sessionQuery.queryKey)).toEqual(session('bruno'));
    });
    expect(held(accountKeys)).toEqual([]);
    stop();
  });

  it('goes once the API refuses any call, and asks for the session only once', async () => {
    apiAnswers(session('ana'));
    const stop = watchSession();
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(sessionQuery.queryKey)).toEqual(session('ana'));
    });
    respond.mockClear();
    apiAnswers(401);
    await Promise.allSettled([api.call(routes.getCase), api.call(routes.listInvites)]);
    await vi.waitFor(() => {
      expect(held(accountKeys)).toEqual([]);
    });
    const asked = respond.mock.calls.filter(([url]) => url.endsWith(routes.session.path));
    expect(asked).toHaveLength(1);
    stop();
  });
});

describe('the folds a visit kept', () => {
  it.each([
    ['signing in', enterAccount],
    ['signing out', leaveAccount],
  ])('are forgotten on %s', async (_, change) => {
    respond.mockImplementation(() => Promise.resolve(Response.json(session('bruno'))));
    keptFolds.set('visit', 'open', true);
    await change(new QueryClient());
    expect(keptFolds.of('visit')).toEqual({});
  });
});
