import type { InferDataFromTag, QueryClient, QueryKey } from '@tanstack/react-query';

/** Raised each time the account this page works for ends or is replaced. */
let generation = 0;

export function endAccountGeneration(): void {
  generation += 1;
}

/** Called as work starts; the answer tells later whether the account that asked is still here. */
export function trackAccount(): () => boolean {
  const started = generation;
  return () => generation === started;
}

/** The account that started the work left, so what remains of it is not sent. */
export class AccountLeft extends Error {
  override name = 'AccountLeft';
}

/**
 * For work that sends several requests: called before each later one, so none goes out with the
 * next account's session once the page knows of it.
 */
export function requireAccount(stays: () => boolean): void {
  if (!stays()) throw new AccountLeft();
}

/**
 * Called before a write is sent; puts its answer in the cache, unless the account that sent it left
 * meanwhile. Returns whether it did, so a dropped answer leads the next account nowhere.
 */
export function answerCacher(queryClient: QueryClient) {
  const stays = trackAccount();
  return <Key extends QueryKey>(
    { queryKey }: { readonly queryKey: Key },
    answer: InferDataFromTag<unknown, Key>,
  ): boolean => {
    if (!stays()) return false;
    queryClient.setQueryData(queryKey, answer);
    return true;
  };
}
