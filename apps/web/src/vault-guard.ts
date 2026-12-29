import type { SessionResponse } from '@arca/api-contract/client';
import type { QueryClient, QueryKey, QueryState } from '@tanstack/react-query';
import { reportCaught } from './monitoring.js';
import { keyStorage } from './platform.js';
import { forgetPush } from './push-device.js';
import { isSignedOut } from './session-state.js';
import { lockVault, watchVaultActivity } from './vault-session.js';

/**
 * Closes the vault and deletes the identity wrapped on this device: on sign-out, an account
 * change, recovery and a session found revoked (ADR-0018; spec 0005, R5).
 */
export async function forgetVault(): Promise<void> {
  lockVault();
  await keyStorage?.forget();
}

/**
 * What this device keeps of the account outside the page: the vault's identity and the push
 * subscription. Never rejects: the vault is locked first, and a store that refuses to delete is
 * reported, not allowed to hold a sign-out back.
 */
export async function forgetDevice(): Promise<void> {
  await Promise.all([forgetVault().catch(reportCaught), forgetPush()]);
}

interface AccountRules {
  /** The session ended elsewhere: everything of the account goes from this page. */
  readonly onEnded: () => void;
  /** Another tab signed in to a different account: this page drops what it held of the last one. */
  readonly onSwitched: () => void;
}

/**
 * Wires the vault's closing rules into the page: activity and visibility restart its 15 minutes
 * and leaving the page closes it. Also watches whose session it is, so a page left open never
 * keeps an account past its session.
 */
export function guardVault(
  page: Window,
  queryClient: QueryClient,
  sessionKey: QueryKey,
  { onEnded, onSwitched }: AccountRules,
): void {
  watchVaultActivity(page);
  page.addEventListener('pagehide', lockVault);
  let account: string | undefined;
  queryClient.getQueryCache().subscribe(({ query }) => {
    if (JSON.stringify(query.queryKey) !== JSON.stringify(sessionKey)) return;
    const { data, error, status } = query.state as QueryState<SessionResponse>;
    if (data === undefined) {
      account = undefined;
    } else if (isSignedOut(error)) {
      account = undefined;
      onEnded();
    } else if (status === 'success') {
      const previous = account;
      account = data.accountId;
      if (previous !== undefined && previous !== account) onSwitched();
    }
  });
}
