import { createWebVaultEnvelopes } from '@arca/platform';
import { keyStorage, passkeys, relyingPartyId } from './platform.js';
import type { VaultDevice } from './vault.js';

/** The vault's web adapters, loaded with the vault screen only. */
export const vaultDevice: VaultDevice = {
  passkeys,
  envelopes: createWebVaultEnvelopes(relyingPartyId),
  keyStorage,
  relyingPartyId,
};
