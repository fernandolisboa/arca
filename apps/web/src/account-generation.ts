import type { InferDataFromTag, QueryClient, QueryKey } from '@tanstack/react-query';

/** Raised each time the account this page works for ends or is replaced. */
let generation = 0;

export function endAccountGeneration(): void {
  generation += 1;
}

/** Taken as work starts; tells, once it finishes, whether the account that asked is still here. */
export function accountStays(): () => boolean {
  const started = generation;
  return () => generation === started;
}

/**
 * Taken before a write is sent; puts its answer in the cache, unless the account that sent it left
 * meanwhile. Returns whether it did, so a dropped answer leads the next account nowhere.
 */
export function answerKeeper(queryClient: QueryClient) {
  const stays = accountStays();
  return <Key extends QueryKey>(
    { queryKey }: { readonly queryKey: Key },
    answer: InferDataFromTag<unknown, Key>,
  ): boolean => {
    if (!stays()) return false;
    queryClient.setQueryData(queryKey, answer);
    return true;
  };
}
