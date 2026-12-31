import { reportCaught } from './monitoring.js';
import { keyStorage } from './platform.js';
import { forgetPush } from './push-device.js';
import { signOutWaitMs, within } from './time-limit.js';
import { dropVault, lockVault, watchVaultActivity } from './vault-session.js';

/**
 * Closes the vault and deletes the identity wrapped on this device: on sign-out, an account
 * change, recovery and a session found revoked (ADR-0018; spec 0005, R5).
 */
export async function forgetVault(): Promise<void> {
  dropVault();
  await keyStorage?.forget();
}

/**
 * What this device keeps of the account outside the page: the vault's identity and the push
 * subscription. Never rejects: the vault is locked first, and a store that refuses to delete,
 * or never answers, is reported and does not hold a sign-out back.
 */
export async function forgetDevice(): Promise<void> {
  await Promise.all([within(signOutWaitMs, forgetVault()).catch(reportCaught), forgetPush()]);
}

/**
 * Wires the vault's closing rules into the page: activity and visibility restart its 15 minutes
 * and leaving the page closes it.
 */
export function guardVault(page: Window): void {
  watchVaultActivity(page);
  page.addEventListener('pagehide', lockVault);
}
