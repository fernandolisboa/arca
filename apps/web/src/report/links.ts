const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The report's id from the link; anything else reads as no report, so it shows as not found. */
export function reportRouteSearch(search: Record<string, unknown>): { id: string } {
  const id = search['id'];
  return { id: typeof id === 'string' && uuid.test(id) ? id : '' };
}

/**
 * The list's link: `write` opens the form to ask for a new report; `request` follows one already
 * asked for, such as "Escrever de novo" from a report.
 */
export function reportsListSearch(search: Record<string, unknown>): {
  write?: boolean;
  request?: string;
} {
  const request = search['request'];
  return {
    ...(search['write'] === true || search['write'] === 'true' ? { write: true } : {}),
    ...(typeof request === 'string' && uuid.test(request) ? { request } : {}),
  };
}
