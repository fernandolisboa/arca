import type { VaultIdentity } from '@arca/vault';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dropVault,
  lockVault,
  startVaultStep,
  unlockedVault,
  vaultActivity,
  vaultIdleMinutes,
} from '../src/vault-session.js';

const minutes = (count: number) => count * 60_000;
const vault = {
  accountId: '7b1c2d3e-4f50-4617-8a9b-0c1d2e3f4a5b',
  recipient: 'age1pq1synthetic',
  identity: new Uint8Array(8) as VaultIdentity,
  retained: [],
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  lockVault();
  vi.useRealTimers();
});

describe('the unlocked vault (spec 0005, R2)', () => {
  it('closes after 15 minutes without activity', () => {
    expect(vaultIdleMinutes).toBe(15);
    startVaultStep().hold(vault);
    vi.advanceTimersByTime(minutes(15) - 1);
    expect(unlockedVault()).toBe(vault);
    vi.advanceTimersByTime(1);
    expect(unlockedVault()).toBeUndefined();
  });

  it('stays open while there is activity', () => {
    startVaultStep().hold(vault);
    for (let step = 0; step < 4; step += 1) {
      vi.advanceTimersByTime(minutes(10));
      vaultActivity();
    }
    expect(unlockedVault()).toBe(vault);
  });

  it('closes on the first activity after the deadline, when a timer fired late', () => {
    const start = Date.now();
    startVaultStep().hold(vault, start);
    vaultActivity(start + minutes(15));
    expect(unlockedVault()).toBeUndefined();
  });

  it('closes by hand', () => {
    startVaultStep().hold(vault);
    lockVault();
    expect(unlockedVault()).toBeUndefined();
  });

  it('is not opened by a step still running when the account left (#657)', () => {
    const step = startVaultStep();
    step.hold(vault);
    dropVault();
    expect(unlockedVault()).toBeUndefined();
    expect(step.left()).toBe(true);
    step.hold(vault);
    expect(unlockedVault()).toBeUndefined();
    // The next account's step, or this one's after a sign-out that failed, opens it.
    startVaultStep().hold(vault);
    expect(unlockedVault()).toBe(vault);
  });

  it('is still opened by a step that outlasts the idle close', () => {
    const step = startVaultStep();
    lockVault();
    step.hold(vault);
    expect(unlockedVault()).toBe(vault);
  });
});
