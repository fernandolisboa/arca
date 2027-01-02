import { describe, expect, it } from 'vitest';
import {
  generateVaultIdentity,
  InvalidVaultIdentity,
  joinIdentities,
  splitIdentities,
} from '../src/index.js';

describe('identities kept together in one secret (#666)', () => {
  it('come back in order, and one alone is the identity itself', async () => {
    const [first, second] = [await generateVaultIdentity(), await generateVaultIdentity()];
    expect(splitIdentities(joinIdentities([first, second]))).toEqual([first, second]);
    expect(joinIdentities([first])).toEqual(first);
    expect(splitIdentities(first)).toEqual([first]);
  });

  it('are refused when any of them is not whole', async () => {
    const joined = joinIdentities([await generateVaultIdentity(), await generateVaultIdentity()]);
    const withoutShareKey = joined.subarray(0, joined.length - 36);
    for (const broken of [joined.subarray(0, -1), withoutShareKey, new Uint8Array(5)]) {
      expect(() => splitIdentities(broken)).toThrow(InvalidVaultIdentity);
    }
  });
});
