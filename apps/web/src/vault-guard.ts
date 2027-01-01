import { reportCaught } from './monitoring.js';
import { keyStorage, relyingPartyId } from './platform.js';
import { forgetPush } from './push-device.js';
import { signOutWaitMs, within } from './time-limit.js';
import { lockVault, watchVaultActivity } from './vault-session.js';

/**
 * Closes the vault and deletes the identity wrapped on this device: on sign-out, an account
 * change, recovery and a session found over (ADR-0018; spec 0005, R5).
 */
export async function forgetVault(): Promise<void> {
  lockVault();
  await keyStorage?.forget();
}

/**
 * Deletes the identity wrapped on this device if it is still this account's: one stored after the
 * account left, while the page was too busy to hear about it. The next account's own stays.
 */
export async function forgetVaultOf(accountId: string): Promise<void> {
  if ((await keyStorage?.load({ accountId, relyingPartyId }))?.status === 'stored')
    await keyStorage?.forget();
}

/**
 * `forgetVault`, but never rejects: the vault is locked first, and a store that refuses to delete,
 * or never answers, is reported and holds nothing back.
 */
export async function forgetVaultOrReport(): Promise<void> {
  await within(signOutWaitMs, forgetVault()).catch(reportCaught);
}

/**
 * What this device keeps of the account outside the page: the vault's identity and the push
 * subscription. Never rejects, so it does not hold a sign-out back.
 */
export async function forgetDevice(): Promise<void> {
  await Promise.all([forgetVaultOrReport(), forgetPush()]);
}

/**
 * Wires the vault's closing rules into the page: activity and visibility restart its 15 minutes
 * and leaving the page closes it.
 */
export function guardVault(page: Window): void {
  watchVaultActivity(page);
  page.addEventListener('pagehide', lockVault);
}
