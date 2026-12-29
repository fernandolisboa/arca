import { ApiError, type SessionResponse } from '@arca/api-contract/client';
import { describe, expect, it } from 'vitest';
import { sessionState } from '../src/session-state.js';

const data: SessionResponse = {
  accountId: '00000000-0000-4000-8000-000000000001',
  email: 'ana@example.test',
  confirmed: true,
  device: { browser: 'chrome', os: 'android' },
  pendingPasskeyUntil: null,
  recoveryPending: false,
  deletionDueAt: null,
  admin: false,
};

describe('sessionState', () => {
  const signedOut = new ApiError(401, 'unauthorized');
  const broken = new ApiError(503, 'unavailable');
  const offline = new TypeError('Failed to fetch');

  it('has neither a session nor a problem before the first answer', () => {
    expect(sessionState({ data: undefined, error: null })).toEqual({
      data: undefined,
      problem: undefined,
    });
  });

  it.each([
    ['the first answer', undefined],
    ['a session that ended', data],
  ])('takes only a 401 for signed out: %s', (_, held) => {
    expect(sessionState({ data: held, error: signedOut })).toEqual({
      data: undefined,
      problem: 'signed-out',
    });
  });

  it.each([
    ['a server error', broken],
    ['no connection', offline],
  ])('is out of reach on %s, and keeps a session already read', (_, error) => {
    expect(sessionState({ data: undefined, error })).toEqual({
      data: undefined,
      problem: 'unreachable',
    });
    expect(sessionState({ data, error })).toEqual({ data, problem: undefined });
  });
});
