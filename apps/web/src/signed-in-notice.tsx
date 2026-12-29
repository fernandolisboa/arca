import { Button } from '@arca/ui';
import { useTranslation } from 'react-i18next';
import { useSignOut } from './sign-out.js';

/**
 * A link creates a new account, which a browser signed in to another one cannot do (the API
 * answers 409), so the screen offers to sign out instead of starting the passkey prompt.
 */
export function SignedInNotice({ email }: { readonly email: string }) {
  const { t } = useTranslation();
  const { state, leave } = useSignOut();

  return (
    <div className="flex flex-col gap-3">
      <p>{t('linkSession.signedIn', { email })}</p>
      <Button
        disabled={state === 'signing-out'}
        aria-busy={state === 'signing-out'}
        onClick={leave}
      >
        {t('linkSession.signOut')}
      </Button>
      <p role="status" className={state === 'failed' ? 'text-ink' : 'text-muted'}>
        {state === 'signing-out'
          ? t('session.signingOut')
          : state === 'failed'
            ? t('session.signOutFailure')
            : ''}
      </p>
    </div>
  );
}
