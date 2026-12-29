import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { createContext, use, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { resetAccount } from './api.js';
import { signOut } from './sign-in.js';

interface SignOutControl {
  /** "Sair", or what it says while the session ends. */
  readonly label: string;
  readonly busy: boolean;
  /** The last attempt failed on this page, so the person is still signed in. */
  readonly failed: boolean;
  /** Ends the session and opens the home page, or stays `here`, as a link's page does. */
  readonly leave: (then?: 'home' | 'here') => void;
}

const SignOutContext = createContext<SignOutControl | null>(null);

/**
 * One sign-out for the whole app, whichever button starts it: closes the vault, ends the session,
 * then drops everything the app holds of the account.
 */
export function SignOutProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [busy, setBusy] = useState(false);
  const [failedOn, setFailedOn] = useState<string>();

  const leave = async (then: 'home' | 'here') => {
    setBusy(true);
    setFailedOn(undefined);
    try {
      await signOut();
      await resetAccount(queryClient);
      if (then === 'home') await navigate({ to: '/' });
    } catch {
      setFailedOn(pathname);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignOutContext
      value={{
        label: t(busy ? 'session.signingOut' : 'session.signOut'),
        busy,
        failed: failedOn === pathname,
        leave: (then = 'home') => void leave(then),
      }}
    >
      {children}
    </SignOutContext>
  );
}

export function useSignOut(): SignOutControl {
  const control = use(SignOutContext);
  if (control === null) throw new Error('useSignOut needs a SignOutProvider above it');
  return control;
}
