/**
 * The activation message the comparison shows, at most one: without an active version there is no
 * data for a newer one to replace, so only that is said.
 */
export function activationNotice({
  version,
  pendingNewer,
}: {
  readonly version: object | null;
  readonly pendingNewer: boolean;
}): 'no-version' | 'pending-newer' | undefined {
  if (version === null) return 'no-version';
  return pendingNewer ? 'pending-newer' : undefined;
}
