import type { SessionResponse } from '@arca/api-contract/client';
import type { QueryClient, QueryKey, QueryState } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { endAccountGeneration } from './account-generation.js';
import {
  departureChecklistsQuery,
  healthQuery,
  inviteSubject,
  onRefused,
  sessionQuery,
} from './api.js';
import { keptFolds } from './kept-folds.js';
import { reportCaught } from './monitoring.js';
import { isSignedOut } from './session-state.js';
import { forgetDevice, forgetVaultOf, forgetVaultOrReport } from './vault-guard.js';
import { lockVault } from './vault-session.js';

/**
 * What belongs to no account and stays cached across one: the service status, the public
 * checklists and the invite a link opened. Everything else goes, so a new query is cleared unless
 * its subject is listed here.
 */
const publicSubjects: ReadonlySet<unknown> = new Set([
  healthQuery.queryKey[0],
  departureChecklistsQuery.queryKey[0],
  inviteSubject,
]);

const isAccountQuery = ({ queryKey: [subject] }: { readonly queryKey: QueryKey }) =>
  subject !== sessionQuery.queryKey[0] && !publicSubjects.has(subject);

/** Tells the browser's other tabs that the account may have changed. It carries nothing. */
const otherTabs = new BroadcastChannel('arca.account');

/** The last account this page showed, kept past its session's end to recognize a different one. */
let shown: string | undefined;

let screens = 0;
const screenListeners = new Set<() => void>();

/** Screens keep typed text and one-time codes in their own state, so they start over. */
function startScreensOver() {
  keptFolds.forget();
  screens += 1;
  for (const listener of screenListeners) listener();
}

/** A key for the screens: it changes when the account they show ends or is replaced. */
export function useScreensKey(): number {
  return useSyncExternalStore(
    (listener) => {
      screenListeners.add(listener);
      return () => screenListeners.delete(listener);
    },
    () => screens,
  );
}

/** Changes of account under way in this tab, which end by asking for the session themselves. */
let changing = 0;

/**
 * This tab changed the account, so nothing cached for the previous one may show: reset, not
 * invalidated, so no screen renders the old data while the new one loads. Its vault closes and is
 * forgotten on this device, and its push subscription ends. The screen that asked stays, since it
 * leads on from here.
 */
async function resetAccount(queryClient: QueryClient): Promise<void> {
  endAccountGeneration();
  otherTabs.postMessage(null);
  changing += 1;
  try {
    await forgetDevice();
  } finally {
    changing -= 1;
  }
  keptFolds.forget();
  // Only the session is fetched again; the rest goes, so a screen still open fetches its own
  // list after the session answers, never with the old one's cookie gone.
  queryClient.removeQueries({ predicate: isAccountQuery });
  await queryClient.resetQueries({ queryKey: sessionQuery.queryKey });
}

/** After a sign-in or a registration in this tab. */
export async function enterAccount(queryClient: QueryClient): Promise<void> {
  shown = undefined;
  await resetAccount(queryClient);
}

/** After the session ended in this tab: by signing out, or with the account or this device. */
export const leaveAccount = resetAccount;

/**
 * The session ended elsewhere, such as in another tab. Its last answer goes too, so a later check
 * that fails for lack of a connection cannot bring the account back.
 */
function endAccount(queryClient: QueryClient): void {
  endAccountGeneration();
  void forgetDevice();
  queryClient.removeQueries({ predicate: isAccountQuery });
  queryClient
    .getQueryCache()
    .find({ queryKey: sessionQuery.queryKey })
    ?.setState({ data: undefined });
  startScreensOver();
}

/**
 * Another tab signed in to a different account. The page's vault closes. What the device keeps
 * already belongs to the new account, except a stray identity of the last one, which is deleted;
 * the screens fetch their own data again.
 */
function switchAccount(queryClient: QueryClient, previous: string): void {
  endAccountGeneration();
  lockVault();
  forgetVaultOf(previous).catch(reportCaught);
  void queryClient.resetQueries({ predicate: isAccountQuery });
  startScreensOver();
}

/**
 * Keeps a page left open from outliving its account. The session is asked again when another tab
 * signs in or out and when the API refuses any call; a session that ended or now belongs to
 * someone else takes everything the page held of the last one with it. A page that loads with the
 * session already over also deletes the vault identity this device keeps, since any sign-in here
 * would; the push subscription stays, so its security notices still reach an expired session.
 */
export function watchAccount(queryClient: QueryClient): () => void {
  const { queryKey } = sessionQuery;
  const askAgain = () => {
    if (changing > 0 || queryClient.getQueryData(queryKey) === undefined) return;
    void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
  };
  const onOtherTab = () => {
    // An answer still on its way predates the change, and a page without a session would wait for it.
    void queryClient.cancelQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey });
  };
  const stopRefused = onRefused(askAgain);
  otherTabs.addEventListener('message', onOtherTab);
  const stopSession = queryClient.getQueryCache().subscribe((event) => {
    const { query } = event;
    const [subject] = query.queryKey as QueryKey;
    if (changing > 0 || subject !== queryKey[0]) return;
    const { data, error, status } = query.state as QueryState<SessionResponse>;
    if (data === undefined) {
      const answered = event.type === 'updated' && event.action.type === 'error';
      if (answered && isSignedOut(error)) void forgetVaultOrReport();
      return;
    }
    if (isSignedOut(error)) {
      endAccount(queryClient);
    } else if (status === 'success' && data.accountId !== shown) {
      const previous = shown;
      shown = data.accountId;
      if (previous !== undefined) switchAccount(queryClient, previous);
    }
  });
  return () => {
    stopRefused();
    otherTabs.removeEventListener('message', onOtherTab);
    stopSession();
  };
}
