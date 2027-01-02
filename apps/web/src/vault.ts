import { ApiError, routes, type VaultEnvelopesResponse } from '@arca/api-contract/client';
import {
  EnvelopeNotOpenedError,
  EnvelopeNotSealedError,
  type KeyContext,
  type KeyStorage,
  type Passkeys,
  type VaultEnvelopes,
} from '@arca/platform';
import {
  WrongRecoverySecret,
  generateRecoverySecret,
  generateVaultIdentity,
  joinIdentities,
  openRecoveryEnvelope,
  recipientOf,
  sealRecoveryEnvelope,
  splitIdentities,
  type VaultIdentity,
} from '@arca/vault';
import { requireAccount, trackAccount } from './account-generation.js';
import { api } from './api.js';
import { base64url, fromBase64url } from './base64url.js';
import { reportCaught } from './monitoring.js';
import { commonFailure, reach } from './requests.js';
import { sha256Of } from './sha256.js';
import { checkedView, forgetVersion, rememberVersion, rotatedSharingState } from './sharing.js';
import { approvedWith, openVaultWindow, stepUpFor } from './step-up.js';
import { signOutWaitMs, within } from './time-limit.js';
import { holdVault, identitiesOf, type UnlockedVault } from './vault-session.js';

/** What the vault screens need from the platform, so a native build can supply its own. */
export interface VaultDevice {
  readonly passkeys: Passkeys;
  readonly envelopes: VaultEnvelopes;
  /** Undefined where the device cannot keep a wrapped identity. */
  readonly keyStorage: KeyStorage | undefined;
  readonly relyingPartyId: string;
}

/** The opened identity is not the recipient the server says is current. */
export class WrongVaultIdentity extends Error {
  override name = 'WrongVaultIdentity';
}

/**
 * The account keeps an identity a rotation replaced that this device has not opened, so a new
 * secret cannot be sealed to it: its documents are opened with it first.
 */
export class RotatedVaultIdentity extends Error {
  override name = 'RotatedVaultIdentity';
}

/** The account keeps no identity a rotation replaced. */
export class NothingRetained extends Error {
  override name = 'NothingRetained';
}

const keyContext = (device: VaultDevice, accountId: string): KeyContext => ({
  accountId,
  relyingPartyId: device.relyingPartyId,
});

const addEnvelope = (recipient: string, credentialId: string, sealed: Uint8Array) =>
  reach(
    api.call(routes.addVaultEnvelope, { recipient, credentialId, ciphertext: base64url(sealed) }),
  );

/** A passkey without PRF keeps the identity wrapped on the device instead (ADR-0018). */
async function sealForPasskey(
  device: VaultDevice,
  identity: VaultIdentity,
  credentialId: string,
): Promise<Uint8Array | undefined> {
  try {
    return (await device.envelopes.seal(identity, credentialId)).bytes;
  } catch (error) {
    if (error instanceof EnvelopeNotSealedError && error.reason === 'prf_unavailable') {
      return undefined;
    }
    throw error;
  }
}

/**
 * Replaces what the device keeps wrapped. Best effort: a store that refuses or never answers only
 * means asking for the secret at the next unlock. An identity whose account left is not stored,
 * and one that was being stored then is deleted after, even if the next account kept its own
 * there: it only has to give its secret again.
 */
async function keepWrapped(
  device: VaultDevice,
  accountId: string,
  identities: readonly VaultIdentity[],
  stays: () => boolean,
): Promise<void> {
  const { keyStorage } = device;
  if (keyStorage === undefined || !stays()) return;
  const storing = keyStorage
    .store(keyContext(device, accountId), joinIdentities(identities))
    .then(async () => {
      if (!stays()) await keyStorage.forget();
    });
  await within(signOutWaitMs, storing).catch(reportCaught);
}

/** Best effort, like {@link keepWrapped}. */
async function forgetWrapped({ keyStorage }: VaultDevice): Promise<void> {
  if (keyStorage === undefined) return;
  await within(signOutWaitMs, keyStorage.forget()).catch(reportCaught);
}

/**
 * The identities the device keeps wrapped, by recipient; none when the store holds nothing it can
 * open or never answers.
 */
async function wrappedIdentities(
  device: VaultDevice,
  accountId: string,
): Promise<ReadonlyMap<string, VaultIdentity>> {
  if (device.keyStorage === undefined) return new Map();
  try {
    const stored = await within(
      signOutWaitMs,
      device.keyStorage.load(keyContext(device, accountId)),
    );
    if (stored.status !== 'stored') return new Map();
    return new Map(
      await Promise.all(
        splitIdentities(stored.secret).map(
          async (identity) => [await recipientOf(identity), identity] as const,
        ),
      ),
    );
  } catch (error) {
    reportCaught(error);
    return new Map();
  }
}

const pause = (milliseconds: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });

/** What a step that makes a new secret needs from the screen that will show it. */
export interface SecretScreen {
  /** Aborted once the screen is gone: a change not sent yet would only end the old secret. */
  readonly signal: AbortSignal;
  /**
   * The change was sent and nobody can say yet whether it was stored. With `askAgain`, asking
   * needs the passkey again, so it waits for the person instead of prompting on its own.
   */
  readonly onUnanswered: (askAgain?: () => void) => void;
}

/** A refusal other than too many requests: asking the same again changes nothing. */
const isFinal = (failure: unknown) =>
  failure instanceof ApiError && failure.status < 500 && failure.status !== 429;

/**
 * Sends a change that carries a new secret and, when it fails, asks whether it was stored anyway:
 * the secret exists only here, so a change that landed must still finish here. Only an answer
 * ends the asking, and "no" is asked again, since the first request may still be running. A
 * refusal is checked too: a browser that re-sends a request on a dead connection gets one for
 * the change it already made.
 */
async function sendNewSecret(
  { signal, onUnanswered }: SecretScreen,
  send: () => Promise<unknown>,
  isStored: () => Promise<boolean>,
): Promise<void> {
  const answer = async (): Promise<boolean> => {
    for (;;) {
      signal.throwIfAborted();
      try {
        return await isStored();
      } catch (failure) {
        if (isFinal(failure)) throw failure;
        if (commonFailure(failure) === 'cancelled') {
          await new Promise<void>(onUnanswered);
          onUnanswered();
          // Straight away: a browser may refuse a passkey prompt long after the tap.
          continue;
        }
        onUnanswered();
        await pause(2000);
      }
    }
  };
  signal.throwIfAborted();
  try {
    await reach(send());
  } catch (error) {
    const refused = error instanceof ApiError && error.status < 500;
    for (const wait of refused ? [0, 1000] : [0, 1000, 3000, 6000]) {
      await pause(wait);
      if (await answer()) return;
    }
    throw error;
  }
}

/**
 * Wraps these identities too, leaving any already there: it may be the identity of a rotation
 * still on its way, or made in another tab. What is all there already is not written again, since
 * a failed write deletes it.
 */
async function wrapAlso(
  device: VaultDevice,
  accountId: string,
  identities: readonly VaultIdentity[],
  stays: () => boolean,
): Promise<void> {
  const here = await wrappedIdentities(device, accountId);
  const all = new Map(here);
  for (const identity of identities) all.set(await recipientOf(identity), identity);
  if (all.size > here.size) await keepWrapped(device, accountId, [...all.values()], stays);
}

/** Drops the wrapped identities a rotation replaced, once a secret the person kept opens them. */
async function dropReplaced(
  device: VaultDevice,
  accountId: string,
  replaced: readonly string[],
  stays: () => boolean,
): Promise<void> {
  const here = await wrappedIdentities(device, accountId);
  const left = [...here].filter(([recipient]) => !replaced.includes(recipient));
  if (left.length === here.size || !stays()) return;
  if (left.length === 0) await forgetWrapped(device);
  else {
    await keepWrapped(
      device,
      accountId,
      left.map(([, identity]) => identity),
      stays,
    );
  }
}

/**
 * Makes sure this device opens the vault without the secret about to be replaced: a cancelled
 * passkey prompt at the unlock leaves it with no envelope and nothing wrapped. Answers whether it
 * keeps identities wrapped, or must now, rather than sealed for the passkey.
 */
async function ensureOpensHere(
  device: VaultDevice,
  vault: UnlockedVault,
  kept: VaultEnvelopesResponse,
  credentialId: string,
  stays: () => boolean,
): Promise<boolean> {
  if ((await wrappedIdentities(device, vault.accountId)).has(vault.recipient)) return true;
  const current = kept.recipients.find((candidate) => candidate.current);
  const hasEnvelope = kept.envelopes.some(
    (envelope) => envelope.recipientId === current?.id && envelope.credentialId === credentialId,
  );
  if (hasEnvelope) return false;
  const sealed = await sealForPasskey(device, vault.identity, credentialId);
  if (sealed === undefined) return true;
  requireAccount(stays);
  await addEnvelope(vault.recipient, credentialId, sealed);
  return false;
}

/** A new vault recovery secret, to show once. */
export interface NewSecret {
  readonly secret: string;
  /** The SHA-256 of the current recovery envelope sealed to it, which names it to the server. */
  readonly envelope: string;
  /** The recipients a rotation replaced, whose identities the secret opens too. */
  readonly replaced: readonly string[];
}

const digestOf = async (ciphertext: Uint8Array) =>
  base64url(await sha256Of(new Uint8Array(ciphertext)));

/**
 * Records that the person kept the secret, so the vault stops asking for another one and the
 * device drops what it kept wrapped only until then. Answers whether the secret still opens the
 * vault: another device may have replaced it, or reset the vault.
 */
export async function confirmVaultSecret(
  device: VaultDevice,
  accountId: string,
  { envelope, replaced }: NewSecret,
): Promise<boolean> {
  const stays = trackAccount();
  try {
    await reach(api.call(routes.confirmVaultSecret, { recoveryEnvelope: envelope }));
  } catch (error) {
    if (error instanceof ApiError && error.code === 'vault_changed') return false;
    throw error;
  }
  await dropReplaced(device, accountId, replaced, stays);
  return true;
}

const isCurrentRecipient = (recipient: string) => async () =>
  (await api.call(routes.vaultStatus)).recipient === recipient;

/**
 * First use (spec 0005, R2): a new identity, share key and vault recovery secret; the recovery
 * envelope opened once as a check; an envelope for the passkey that opened the window, or the
 * identity wrapped on a device without PRF; then the upload. Returns the secret to show once.
 */
export async function setUpVault(
  device: VaultDevice,
  accountId: string,
  screen: SecretScreen,
): Promise<NewSecret> {
  const stays = trackAccount();
  const credentialId = await openVaultWindow(device.passkeys);
  const identity = await generateVaultIdentity();
  const secret = generateRecoverySecret();
  const recoveryEnvelope = await sealRecoveryEnvelope(identity, secret);
  await openRecoveryEnvelope(recoveryEnvelope, secret);
  const sealed = await sealForPasskey(device, identity, credentialId);
  const recipient = await recipientOf(identity);
  await sendNewSecret(
    screen,
    () =>
      api.call(routes.setUpVault, {
        recipient,
        passkeyEnvelopes:
          sealed === undefined ? [] : [{ credentialId, ciphertext: base64url(sealed) }],
        recoveryEnvelope: base64url(recoveryEnvelope),
      }),
    isCurrentRecipient(recipient),
  );
  if (sealed === undefined) await keepWrapped(device, accountId, [identity], stays);
  if (stays()) holdVault({ accountId, recipient, identity, retained: [] });
  return { secret, envelope: await digestOf(recoveryEnvelope), replaced: [] };
}

/** The window is open but neither the passkey nor the device opened the vault. */
export interface SecretNeeded {
  /** Opens the vault with the recovery secret, then seals for this passkey where it can. */
  readonly openWithSecret: (secret: string) => Promise<void>;
}

/** What is left when neither the passkey nor the device opened the vault. */
export interface UnopenedVault extends SecretNeeded {
  /**
   * Deletes this vault, which nobody can open, so another can be set up (spec 0005, R2). The
   * server refuses while it holds a document, or once another vault took its place.
   */
  readonly reset: () => Promise<void>;
}

async function check(identity: VaultIdentity, recipient: string): Promise<VaultIdentity> {
  if ((await recipientOf(identity)) !== recipient) throw new WrongVaultIdentity();
  return identity;
}

/** Whether the person kept the latest secret and no other is due; no answer counts as no. */
const isSecretSettled = () =>
  reach(api.call(routes.vaultStatus)).then(
    ({ secretUnsaved, resealDue }) => !secretUnsaved && !resealDue,
    () => false,
  );

const isOfKept = ({ recipients }: VaultEnvelopesResponse, recipient: string) =>
  recipients.some((candidate) => candidate.recipient === recipient);

/**
 * Unlock (spec 0005, R2): the `vault_unlock` window, then this passkey's envelope through its
 * PRF ceremony, else the identity wrapped on this device, else the recovery secret. The ones a
 * rotation replaced open with it when the device still keeps them all wrapped, which it does only
 * until the secret that opens them is kept. `undefined` once unlocked.
 */
export async function unlockVault(
  device: VaultDevice,
  accountId: string,
): Promise<UnopenedVault | undefined> {
  const stays = trackAccount();
  const credentialId = await openVaultWindow(device.passkeys);
  const kept: VaultEnvelopesResponse = await reach(api.call(routes.vaultEnvelopes));
  const current = kept.recipients.find((candidate) => candidate.current);
  if (current === undefined) throw new Error('the vault has no current recipient');
  const ofCurrent = kept.envelopes.filter((envelope) => envelope.recipientId === current.id);
  const own = ofCurrent.find((envelope) => envelope.credentialId === credentialId);
  const rotated = kept.recipients.filter((candidate) => !candidate.current);
  const here = await wrappedIdentities(device, accountId);
  const replaced = rotated.flatMap(({ recipient }) => here.get(recipient) ?? []);
  // One the server does not know may be of a rotation still on its way, which would seal them anew.
  const mayRotate = [...here.keys()].some((recipient) => !isOfKept(kept, recipient));
  if (replaced.length > 0 && !mayRotate && (await isSecretSettled())) {
    await dropReplaced(
      device,
      accountId,
      rotated.map(({ recipient }) => recipient),
      stays,
    );
  }
  const hold = (identity: VaultIdentity) => {
    const retained = replaced.length === rotated.length ? replaced : [];
    if (stays()) holdVault({ accountId, recipient: current.recipient, identity, retained });
  };

  let sealHere = own === undefined;
  if (own !== undefined) {
    try {
      const bytes = fromBase64url(own.ciphertext);
      hold(await check(await device.envelopes.open({ credentialId, bytes }), current.recipient));
      return undefined;
    } catch (error) {
      const unusable =
        error instanceof WrongVaultIdentity ||
        (error instanceof EnvelopeNotOpenedError && error.reason !== 'cancelled');
      if (!unusable) throw error;
      sealHere = false;
    }
  }

  const wrapped = here.get(current.recipient);
  if (wrapped !== undefined) {
    hold(wrapped);
    return undefined;
  }
  if (here.size > 0 && ![...here.keys()].some((recipient) => isOfKept(kept, recipient))) {
    await forgetWrapped(device);
  }

  const recovery = ofCurrent.find((envelope) => envelope.kind === 'recovery');
  if (recovery === undefined) throw new Error('the current recipient has no recovery envelope');
  return {
    reset: () => resetVault(device, accountId, current.recipient),
    openWithSecret: async (secret) => {
      const identity = await check(
        await openRecoveryEnvelope(fromBase64url(recovery.ciphertext), secret),
        current.recipient,
      );
      if (!stays()) return;
      hold(identity);
      if (!sealHere) {
        await wrapAlso(device, accountId, [identity], stays);
        return;
      }
      // A cancelled PRF prompt leaves the vault open; the envelope waits for the next unlock.
      const sealed = await sealForPasskey(device, identity, credentialId).catch(
        (error: unknown) => {
          if (error instanceof EnvelopeNotSealedError) return null;
          throw error;
        },
      );
      if (sealed === undefined) await wrapAlso(device, accountId, [identity], stays);
      if (sealed instanceof Uint8Array && stays()) {
        await addEnvelope(current.recipient, credentialId, sealed);
      }
    },
  };
}

/** The kept envelopes, opening the `vault_unlock` window again if the unlock's has closed. */
async function keptEnvelopes(device: VaultDevice): Promise<VaultEnvelopesResponse> {
  try {
    return await reach(api.call(routes.vaultEnvelopes));
  } catch (error) {
    if (!(error instanceof ApiError && error.code === 'step_up_required')) throw error;
    await openVaultWindow(device.passkeys);
    return reach(api.call(routes.vaultEnvelopes));
  }
}

/**
 * The identity sealed in each kept recovery envelope: the current one or one this device opened
 * from a rotation, so a new secret can be sealed to every one of them.
 */
async function sealedIdentities(vault: UnlockedVault, kept: VaultEnvelopesResponse) {
  const current = kept.recipients.find((candidate) => candidate.current);
  if (current?.recipient !== vault.recipient) throw new WrongVaultIdentity();
  const retained = await Promise.all(
    vault.retained.map(async (identity) => ({ identity, recipient: await recipientOf(identity) })),
  );
  const sealed = kept.envelopes
    .filter(({ kind }) => kind === 'recovery')
    .map(async ({ recipientId, ciphertext }) => {
      const recipient = kept.recipients.find(({ id }) => id === recipientId)?.recipient;
      const identity =
        recipientId === current.id
          ? vault.identity
          : retained.find((candidate) => candidate.recipient === recipient)?.identity;
      if (identity === undefined) throw new RotatedVaultIdentity();
      return { recipientId, identity, replaces: await digestOf(fromBase64url(ciphertext)) };
    });
  return { current, sealed: await Promise.all(sealed) };
}

const sealedTo = (
  secret: string,
  sealed: readonly { recipientId: string; identity: VaultIdentity; replaces: string }[],
) =>
  Promise.all(
    sealed.map(async ({ recipientId, identity, replaces }) => ({
      recipientId,
      replaces,
      ciphertext: base64url(await sealRecoveryEnvelope(identity, secret)),
    })),
  );

/**
 * A new vault recovery secret, after an account recovery or a new recovery kit (spec 0003, R6):
 * every kept identity sealed to it, the current one opened once as a check, then a
 * `sensitive_settings` step-up replaces every recovery envelope, so the old secret opens none.
 * Returns the secret to show once.
 */
export async function replaceVaultSecret(
  device: VaultDevice,
  vault: UnlockedVault,
  screen: SecretScreen,
): Promise<NewSecret> {
  const stays = trackAccount();
  const kept = await keptEnvelopes(device);
  const { current, sealed } = await sealedIdentities(vault, kept);
  const secret = generateRecoverySecret();
  const envelopes = await sealedTo(secret, sealed);
  const own = envelopes.find(({ recipientId }) => recipientId === current.id);
  if (own === undefined) throw new WrongVaultIdentity();
  const ownCiphertext = fromBase64url(own.ciphertext);
  await check(await openRecoveryEnvelope(ownCiphertext, secret), vault.recipient);
  const { client, credentialId } = await approvedWith(device.passkeys, {
    action: routes.resealVaultRecovery.operationId,
    targets: envelopes.map(({ recipientId }) => recipientId),
  });
  // A page lost before the secret is kept would leave these sealed to one nobody saw (#666).
  if (await ensureOpensHere(device, vault, kept, credentialId, stays)) {
    await wrapAlso(device, vault.accountId, identitiesOf(vault), stays);
  }
  // Every envelope is replaced or none, so the current one tells for all.
  await sendNewSecret(
    screen,
    () => client.call(routes.resealVaultRecovery, { envelopes }),
    async () =>
      (await keptEnvelopes(device)).envelopes.some(
        ({ recipientId, kind, ciphertext }) =>
          recipientId === current.id && kind === 'recovery' && ciphertext === own.ciphertext,
      ),
  );
  return {
    secret,
    envelope: await digestOf(ownCiphertext),
    replaced: await Promise.all(vault.retained.map(recipientOf)),
  };
}

/** Deletes the vault; `not_found` means an earlier request, whose answer was lost, already did. */
async function resetVault(
  device: VaultDevice,
  accountId: string,
  recipient: string,
): Promise<void> {
  const stays = trackAccount();
  const approved = await stepUpFor(device.passkeys, {
    action: routes.resetVault.operationId,
    targets: [],
    fields: { recipient },
  });
  try {
    await reach(approved.call(routes.resetVault, { recipient }));
  } catch (error) {
    if (!(error instanceof ApiError && error.code === 'not_found')) throw error;
  }
  forgetVersion(accountId);
  if (stays()) await forgetWrapped(device);
}

/**
 * Opens, on this device, the identities a rotation replaced, so documents still encrypted to
 * them open (ADR-0018): this passkey's envelope for each, else the vault recovery secret.
 * `undefined` once every one is open.
 */
export async function openRetained(
  device: VaultDevice,
  vault: UnlockedVault,
): Promise<SecretNeeded | undefined> {
  const stays = trackAccount();
  const credentialId = await openVaultWindow(device.passkeys);
  const kept: VaultEnvelopesResponse = await reach(api.call(routes.vaultEnvelopes));
  const rotated = kept.recipients.filter(({ current }) => !current);
  if (rotated.length === 0) throw new NothingRetained();
  const opened: VaultIdentity[] = [];
  const missing: typeof rotated = [];
  for (const candidate of rotated) {
    const own = kept.envelopes.find(
      ({ recipientId, credentialId: id }) => recipientId === candidate.id && id === credentialId,
    );
    const identity =
      own === undefined
        ? undefined
        : await device.envelopes
            .open({ credentialId, bytes: fromBase64url(own.ciphertext) })
            .then((found) => check(found, candidate.recipient))
            .catch(() => undefined);
    if (identity === undefined) missing.push(candidate);
    else opened.push(identity);
  }
  const hold = (more: readonly VaultIdentity[]) => {
    if (stays()) holdVault({ ...vault, retained: [...opened, ...more] });
  };
  if (missing.length === 0) {
    hold([]);
    return undefined;
  }
  return {
    openWithSecret: async (secret) => {
      const more = await Promise.all(
        missing.map(async ({ id, recipient }) => {
          const recovery = kept.envelopes.find(
            ({ recipientId, kind }) => recipientId === id && kind === 'recovery',
          );
          if (recovery === undefined) throw new WrongRecoverySecret();
          return check(
            await openRecoveryEnvelope(fromBase64url(recovery.ciphertext), secret),
            recipient,
          );
        }),
      );
      hold(more);
    },
  };
}

/**
 * Rotation (ADR-0018): a new identity and vault recovery secret, every kept identity sealed to
 * the secret, the verified sharing state re-tagged under the new share key, and an envelope for
 * the approving passkey (or the identity wrapped on a device without PRF), all stored in one
 * `sensitive_settings` step-up. The replaced identity stays open here for the documents still
 * encrypted to it, and wrapped on a device that cannot open it with the passkey until the secret
 * is kept. Returns the secret to show once.
 */
export async function rotateVault(
  device: VaultDevice,
  vault: UnlockedVault,
  screen: SecretScreen,
): Promise<NewSecret> {
  const stays = trackAccount();
  const view = await checkedView(vault);
  const kept = await keptEnvelopes(device);
  const { current, sealed } = await sealedIdentities(vault, kept);
  const identity = await generateVaultIdentity();
  const recipient = await recipientOf(identity);
  const secret = generateRecoverySecret();
  const recoveryEnvelope = await sealRecoveryEnvelope(identity, secret);
  await check(await openRecoveryEnvelope(recoveryEnvelope, secret), recipient);
  const keptRecoveryEnvelopes = await sealedTo(secret, sealed);
  const sharingState = await rotatedSharingState(vault, view, identity, recipient);
  const { client, credentialId } = await approvedWith(device.passkeys, {
    action: routes.rotateVaultIdentity.operationId,
    targets: [current.id],
    fields: { recipient },
  });
  // First, so a retry does not repeat it when the browser refuses the next prompt.
  const keepsWrapped = await ensureOpensHere(device, vault, kept, credentialId, stays);
  const passkeyEnvelope = await sealForPasskey(device, identity, credentialId);
  // Before it is sent: a page lost later, until the secret is kept, still opens them all (#666).
  if (passkeyEnvelope === undefined) {
    await wrapAlso(device, vault.accountId, [identity, ...identitiesOf(vault)], stays);
  } else if (keepsWrapped) {
    await wrapAlso(device, vault.accountId, identitiesOf(vault), stays);
  }
  await sendNewSecret(
    screen,
    () =>
      client.call(routes.rotateVaultIdentity, {
        from: current.id,
        recipient,
        passkeyEnvelopes:
          passkeyEnvelope === undefined
            ? []
            : [{ credentialId, ciphertext: base64url(passkeyEnvelope) }],
        recoveryEnvelope: base64url(recoveryEnvelope),
        sharingState,
        keptRecoveryEnvelopes,
      }),
    isCurrentRecipient(recipient),
  );
  if (sharingState !== null) rememberVersion(vault.accountId, sharingState.sharingState.version);
  if (stays()) {
    holdVault({
      accountId: vault.accountId,
      recipient,
      identity,
      retained: [vault.identity, ...vault.retained],
    });
  }
  return {
    secret,
    envelope: await digestOf(recoveryEnvelope),
    replaced: await Promise.all(identitiesOf(vault).map(recipientOf)),
  };
}
