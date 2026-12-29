import { useQuery } from '@tanstack/react-query';
import { sessionQuery } from './api.js';
import { sessionState, type SessionState } from './session-state.js';

/** The session as every screen reads it, so none mistakes a failure for being signed out. */
export function useSession(): SessionState & {
  readonly isPending: boolean;
  readonly retry: () => void;
} {
  const session = useQuery(sessionQuery);
  return {
    ...sessionState(session),
    isPending: session.isPending,
    retry: () => void session.refetch(),
  };
}
