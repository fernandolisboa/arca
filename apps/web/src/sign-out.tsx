import { Button, buttonClass, Sheet } from '@arca/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { createContext, use, useEffect, useId, useRef, useState, type ReactNode } from 'react';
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

/** What a person would lose for good by signing out before writing it down. */
type Unsaved = 'vaultSecret' | 'recoveryCode';

const HoldContext = createContext<(unsaved: Unsaved) => () => void>(() => () => undefined);

/**
 * One sign-out for the whole app, whichever button starts it: closes the vault, ends the session,
 * then drops everything the app holds of the account. While a screen holds it, it asks first.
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
  const [holds, setHolds] = useState<readonly { readonly unsaved: Unsaved }[]>([]);
  const [hold] = useState(() => (unsaved: Unsaved) => {
    const entry = { unsaved };
    setHolds((all) => [...all, entry]);
    return () => {
      setHolds((all) => all.filter((other) => other !== entry));
    };
  });
  const questionRef = useRef<HTMLDialogElement>(null);
  const questionId = useId();
  // The question is about the account that was on screen, never the one that follows it.
  useEffect(() => {
    questionRef.current?.close();
  }, [screensKey]);

  const leave = async (then: 'home' | 'here') => {
    setBusy(true);
    setFailed(false);
    try {
      await signOut();
      await leaveAccount(queryClient);
      if (then === 'home') await navigate({ to: '/' });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const unsaved = holds[0]?.unsaved ?? 'vaultSecret';
  return (
    <SignOutContext
      value={{
        label: t(busy ? 'session.signingOut' : 'session.signOut'),
        busy,
        failed,
        leave: (then = 'home') => {
          if (holds.length > 0) questionRef.current?.showModal();
          else void leave(then);
        },
      }}
    >
      <HoldContext value={hold}>{children}</HoldContext>
      <Sheet
        dialogRef={questionRef}
        name={{ labelledBy: questionId }}
        className="sm:w-[min(28rem,calc(100vw-2rem))]"
      >
        <div className="flex flex-col gap-4 overflow-y-auto p-5">
          <h2 id={questionId} className="font-display text-lead">
            {t(`session.unsaved.${unsaved}.title`)}
          </h2>
          <p>{t(`session.unsaved.${unsaved}.body`)}</p>
          <Button onClick={() => questionRef.current?.close()}>{t('session.unsaved.stay')}</Button>
          <button
            type="button"
            className={buttonClass('quiet')}
            onClick={() => {
              questionRef.current?.close();
              void leave('home');
            }}
          >
            {t('session.unsaved.leave')}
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

/** While `held`, signing out asks first: the screen shows, or is making, something not saved yet. */
export function useHoldSignOut(unsaved: Unsaved, held: boolean): void {
  const hold = use(HoldContext);
  useEffect(() => {
    if (held) return hold(unsaved);
    return undefined;
  }, [hold, held, unsaved]);
}
