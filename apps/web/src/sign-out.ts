import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { resetAccount } from './api.js';
import { signOut } from './sign-in.js';

export type SignOutState = 'idle' | 'signing-out' | 'failed';

/**
 * Ends the session, then drops everything the app holds of the account, its open vault included,
 * and calls `then` once no trace is left on screen.
 */
export function useSignOut(then?: () => unknown): {
  readonly state: SignOutState;
  readonly leave: () => void;
} {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SignOutState>('idle');
  const leave = () => {
    setState('signing-out');
    signOut()
      .then(() => resetAccount(queryClient))
      .then(() => then?.())
      .then(
        () => {
          setState('idle');
        },
        () => {
          setState('failed');
        },
      );
  };
  return { state, leave };
}
