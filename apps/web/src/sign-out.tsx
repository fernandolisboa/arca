import { Button, buttonClass, Sheet } from '@arca/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useBlocker, useLocation, useNavigate, type ShouldBlockFn } from '@tanstack/react-router';
import {
  createContext,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { leaveAccount, useScreensKey } from './account.js';
import { signOut } from './sign-in.js';

interface SignOutControl {
  /** "Sair", or what it says while the session ends. */
  readonly label: string;
  readonly busy: boolean;
  /** The last attempt failed, so the person is still signed in; the next page forgets it. */
  readonly failed: boolean;
  /** Ends the session and opens the home page, or stays `here`, as a link's page does. */
  readonly leave: (then?: 'home' | 'here') => void;
}

const SignOutContext = createContext<SignOutControl | null>(null);
const HoldContext = createContext<() => () => void>(() => () => undefined);

const leavesPage: ShouldBlockFn = ({ current, next }) => current.pathname !== next.pathname;

/**
 * One sign-out for the whole app, whichever button starts it: closes the vault, ends the session,
 * then drops everything the app holds of the account. While a screen holds it, signing out and
 * leaving the page ask first; a reload or a closed tab gets the browser's own question.
 */
export function SignOutProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const screensKey = useScreensKey();
  const place = `${String(screensKey)} ${pathname}`;
  const [seenPlace, setSeenPlace] = useState(place);
  if (seenPlace !== place) {
    setSeenPlace(place);
    setFailed(false);
  }
  const [holds, setHolds] = useState(0);
  const held = holds > 0;
  const [hold] = useState(() => () => {
    setHolds((count) => count + 1);
    return () => {
      setHolds((count) => count - 1);
    };
  });
  const questionRef = useRef<HTMLDialogElement>(null);
  const questionId = useId();
  const blocked = useBlocker({
    shouldBlockFn: leavesPage,
    disabled: !held,
    withResolver: true,
  });
  /** The open question answers "Sair", which wins over a page change asked for meanwhile. */
  const signOutAskedRef = useRef(false);
  const ask = () => {
    if (questionRef.current?.open === false) questionRef.current.showModal();
  };
  // One per blocked page change, not per status: the next one can be blocked while the last is still
  // unanswered. A layout effect, so the question is open before a late `close` of it arrives.
  useLayoutEffect(() => {
    if (blocked.status !== 'blocked') return;
    // A question that opens for a page change carries no "Sair" from the one closed before it.
    if (questionRef.current?.open === false) signOutAskedRef.current = false;
    ask();
  }, [blocked]);
  // The question is about the secret and the account on screen, never what follows them.
  useEffect(() => {
    if (!held) questionRef.current?.close();
  }, [held, screensKey]);

  const leave = async (then: 'home' | 'here') => {
    setBusy(true);
    setFailed(false);
    try {
      await signOut();
      await leaveAccount(queryClient);
      if (then === 'home') await navigate({ to: '/', ignoreBlocker: true });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignOutContext
      value={{
        label: t(busy ? 'session.signingOut' : 'session.signOut'),
        busy,
        failed,
        leave: (then = 'home') => {
          if (!held) {
            void leave(then);
            return;
          }
          signOutAskedRef.current = true;
          ask();
        },
      }}
    >
      <HoldContext value={hold}>{children}</HoldContext>
      <Sheet
        dialogRef={questionRef}
        name={{ labelledBy: questionId }}
        className="sm:w-[min(28rem,calc(100vw-2rem))]"
        onClose={() => {
          // The browser tells a close late: by now the question may be open for another change.
          if (questionRef.current?.open === true) return;
          signOutAskedRef.current = false;
          blocked.reset?.();
        }}
      >
        <div className="flex flex-col gap-4 overflow-y-auto p-5">
          <h2 id={questionId} className="font-display text-lead">
            {t('session.unsavedSecret.title')}
          </h2>
          <p>{t('session.unsavedSecret.body')}</p>
          <Button onClick={() => questionRef.current?.close()}>
            {t('session.unsavedSecret.stay')}
          </Button>
          <button
            type="button"
            className={buttonClass('quiet')}
            onClick={() => {
              // Going on first: closing the question answers "stay" to a page change still waiting.
              if (signOutAskedRef.current) void leave('home');
              else blocked.proceed?.();
              questionRef.current?.close();
            }}
          >
            {t('session.unsavedSecret.leave')}
          </button>
        </div>
      </Sheet>
    </SignOutContext>
  );
}

export function useSignOut(): SignOutControl {
  const control = use(SignOutContext);
  if (control === null) throw new Error('useSignOut needs a SignOutProvider above it');
  return control;
}

/** While `held`, signing out and leaving the page ask first: the screen shows, or is making, a vault secret not saved yet. */
export function useHoldLeaving(held: boolean): void {
  const hold = use(HoldContext);
  useEffect(() => (held ? hold() : undefined), [hold, held]);
}
