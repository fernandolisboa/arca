import type { Transaction } from '@arca/db';
import { recipient } from '@arca/db/vault-schema';
import { and, eq, isNull } from 'drizzle-orm';

export const anyRecipient = (tx: Transaction, accountId: string) =>
  tx
    .select({ id: recipient.id })
    .from(recipient)
    .where(eq(recipient.accountId, accountId))
    .limit(1)
    .then(([found]) => found);

/**
 * Locks the account's current recipient if it is the one the device names, so no rotation or
 * reset runs beside what the caller stores for it; `update` also queues the callers themselves.
 */
export async function lockCurrent(
  tx: Transaction,
  accountId: string,
  named: string,
  strength: 'share' | 'update',
) {
  const [held] = await tx
    .select({ id: recipient.id, recipient: recipient.recipient })
    .from(recipient)
    .where(and(eq(recipient.accountId, accountId), isNull(recipient.rotatedAt)))
    .for(strength);
  if (held !== undefined) return held.recipient === named ? held : 'vault_changed';
  // The lock may have waited for a rotation, whose new recipient that query cannot see.
  return (await anyRecipient(tx, accountId)) === undefined ? 'no_vault' : 'vault_changed';
}
