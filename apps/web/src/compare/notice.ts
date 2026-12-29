/**
 * The activation message the comparison shows, at most one. Without an active version it says
 * whether one waits for activation (ADR-0026); with one, whether a newer one does.
 */
export function activationNotice({
  version,
  pendingNewer,
}: {
  readonly version: object | null;
  readonly pendingNewer: boolean;
}): 'awaiting-activation' | 'no-data' | 'pending-newer' | undefined {
  if (version === null) return pendingNewer ? 'awaiting-activation' : 'no-data';
  return pendingNewer ? 'pending-newer' : undefined;
}
