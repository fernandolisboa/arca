import type { DecisionStates, VersionIdentity } from '../rules/catalog.js';
import { stateOf } from '../rules/catalog.js';
import type { ReportRuleConcern } from './document.js';

/** A member's update request a report files for one flagged route (#583). */
export interface ConcernRequest {
  readonly routeId: string;
  /** The version the report evaluated, which the request names. */
  readonly version: number;
  /** Arca's reasons on the route, each once, one per line: the request's note. */
  readonly note: string;
}

/** One request per flagged route, in the order Arca raised them, from the stored concerns. */
export function concernRequests(concerns: readonly ReportRuleConcern[]): readonly ConcernRequest[] {
  const byRoute = Map.groupBy(concerns, ({ routeId }) => routeId);
  return [...byRoute].flatMap(([routeId, raised]) => {
    const [first] = raised;
    if (first === undefined) return [];
    const reasons = [...new Set(raised.map(({ reason }) => reason))];
    return [{ routeId, version: first.version, note: reasons.join('\n') }];
  });
}

/**
 * Whether the route has an active version newer than the one a concern stored, so the flagged rule
 * was updated since the report was written.
 */
export function concernUpdated(
  identities: readonly VersionIdentity[],
  version: number,
  states: DecisionStates,
): boolean {
  return identities.some(
    (identity) => identity.number > version && stateOf(identity, states) === 'active',
  );
}

/** The routes a report flagged whose rule was updated since: each has a newer active version. */
export function updatedConcernRoutes(
  concerns: readonly ReportRuleConcern[],
  identities: (routeId: string) => readonly VersionIdentity[],
  states: DecisionStates,
): ReadonlySet<string> {
  return new Set(
    concerns
      .filter(({ routeId, version }) => concernUpdated(identities(routeId), version, states))
      .map(({ routeId }) => routeId),
  );
}
