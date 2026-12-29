import { describe, expect, it } from 'vitest';
import { activationNotice } from '../src/compare/notice.js';

describe('the one activation message', () => {
  const version = { number: 1 };

  it.each([
    ['an active version, nothing newer', version, false, undefined],
    ['an active version, a newer one pending', version, true, 'pending-newer'],
    ['no active version, one pending', null, true, 'awaiting-activation'],
    ['no active version, none pending', null, false, 'no-data'],
  ] as const)('%s', (_case, active, pendingNewer, notice) => {
    expect(activationNotice({ version: active, pendingNewer })).toBe(notice);
  });
});
