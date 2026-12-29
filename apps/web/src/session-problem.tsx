import { Button, EmptyState } from '@arca/ui';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { textLinkClass } from './forms/text-link.js';
import { Page } from './page.js';
import type { SessionProblem } from './session-state.js';

interface SessionNoticeProps {
  readonly session: { readonly problem: SessionProblem; readonly retry: () => void };
  /** What signing in shows on this screen, such as "Entre para ver o plano da família." */
  readonly signIn: string;
  readonly headingLevel?: 2 | 3 | 4;
}

/** What a screen says in place of the account's content: sign in, or try again. */
export function SessionNotice({ session, signIn, headingLevel }: SessionNoticeProps) {
  const { t } = useTranslation();
  if (session.problem === 'signed-out') {
    return (
      <>
        <p>{signIn}</p>
        <Link to="/sign-in" className={`${textLinkClass} self-start`}>
          {t('session.signIn')}
        </Link>
      </>
    );
  }
  return (
    <div role="alert">
      <EmptyState
        spot="ark"
        title={t('session.unreachable.title')}
        body={t('session.unreachable.body')}
        action={<Button onClick={session.retry}>{t('session.unreachable.retry')}</Button>}
        {...(headingLevel === undefined ? {} : { headingLevel })}
      />
    </div>
  );
}

/** A whole page without a session, under the page's own title. */
export function SessionProblemPage({
  title,
  ...notice
}: { readonly title: string } & Omit<SessionNoticeProps, 'headingLevel'>) {
  return (
    <Page narrow={notice.session.problem === 'signed-out'} title={title}>
      <SessionNotice {...notice} />
    </Page>
  );
}
