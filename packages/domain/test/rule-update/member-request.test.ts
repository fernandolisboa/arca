import { describe, expect, it } from 'vitest';
import {
  type MemberRequestFacts,
  declinable,
  memberRequestFacts,
  memberRequestPending,
  memberRequestState,
  releasable,
} from '../../src/rule-update/member-request.js';

describe("a member's update request (ADR-0031, #462)", () => {
  it.each<[MemberRequestFacts, string, boolean, boolean, boolean]>([
    [{ declined: false, run: null }, 'received', true, true, true],
    [{ declined: false, run: 'running' }, 'released', false, false, true],
    [{ declined: false, run: 'failed' }, 'released', false, true, false],
    [{ declined: false, run: 'stalled' }, 'released', false, true, false],
    [{ declined: false, run: 'finished' }, 'finished', false, false, false],
    [{ declined: true, run: null }, 'declined', false, false, false],
    [{ declined: true, run: 'failed' }, 'declined', false, false, false],
  ])(
    '%o is %s, releasable %s, declinable %s, pending %s',
    (facts, state, canRelease, canDecline, waits) => {
      expect(memberRequestState(facts)).toBe(state);
      expect(releasable(facts)).toBe(canRelease);
      expect(declinable(facts)).toBe(canDecline);
      expect(memberRequestPending(facts)).toBe(waits);
    },
  );
});

describe('memberRequestFacts', () => {
  const at = Date.parse('2026-12-09T10:00:00Z');
  const hour = 3_600_000;
  const released = (ended: boolean, failed?: boolean) => ({
    kind: 'released' as const,
    requestedAt: '2026-12-09T09:30:00Z',
    ended,
    ...(failed === undefined ? {} : { failed }),
  });
  it.each([
    { name: 'nothing yet', events: [], facts: { declined: false, run: null } },
    {
      name: 'declined',
      events: [{ kind: 'declined' as const }],
      facts: { declined: true, run: null },
    },
    { name: 'running', events: [released(false)], facts: { declined: false, run: 'running' } },
    { name: 'finished', events: [released(true)], facts: { declined: false, run: 'finished' } },
    { name: 'failed', events: [released(true, true)], facts: { declined: false, run: 'failed' } },
  ])('$name', ({ events, facts }) => {
    expect(memberRequestFacts(events, at, hour)).toEqual(facts);
  });

  it('reads a release with no end past the live window as stalled', () => {
    expect(memberRequestFacts([released(false)], at + hour, hour)).toEqual({
      declined: false,
      run: 'stalled',
    });
  });
});
