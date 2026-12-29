import { ApiError, type SessionResponse } from '@arca/api-contract/client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { sessionQuery } from './api.js';

/** Why there is no session to show: the API says so, or nobody could ask it. */
export type SessionProblem = 'signed-out' | 'unreachable';

/** A session, a problem in its place, or neither while the first answer is on its way. */
export type SessionState =
  | { readonly data: SessionResponse; readonly problem: undefined }
  | { readonly data: undefined; readonly problem: SessionProblem }
  | { readonly data: undefined; readonly problem: undefined };

/**
 * Only the API's 401 means signed out. Any other failure says nothing about the person: a session
 * already read stays, so a screen in use survives a lost connection, and without one the API is
 * out of reach.
 */
export function sessionState({
  data,
  error,
}: Pick<UseQueryResult<SessionResponse>, 'data' | 'error'>): SessionState {
  if (error instanceof ApiError && error.status === 401) {
    return { data: undefined, problem: 'signed-out' };
  }
  if (data !== undefined) return { data, problem: undefined };
  if (error !== null) return { data: undefined, problem: 'unreachable' };
  return { data: undefined, problem: undefined };
}

/** The session as every screen reads it, so none mistakes a failure for being signed out. */
export function useSession(): SessionState & { readonly retry: () => void } {
  const session = useQuery(sessionQuery);
  return {
    ...sessionState(session),
    retry: () => void session.refetch(),
  };
}
