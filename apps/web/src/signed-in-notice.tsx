import { Button } from '@arca/ui';
import { useTranslation } from 'react-i18next';
import { useSignOut } from './sign-out.js';

/**
 * A link creates a new account, which a browser signed in to another one cannot do (the API
 * answers 409), so the screen offers to sign out instead of starting the passkey prompt.
 */
export function SignedInNotice({ email }: { readonly email: string }) {
  const { t } = useTranslation();
  const { busy, leave } = useSignOut();

  return (
    <div className="flex flex-col items-start gap-3">
      <p>{t('linkSession.signedIn', { email })}</p>
      <Button
        disabled={busy}
        aria-busy={busy}
        onClick={() => {
          leave('here');
        }}
      >
        {t(busy ? 'session.signingOut' : 'linkSession.signOut')}
      </Button>
    </div>
  );
}
