import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { sessionQuery } from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { Page } from '../page.js';

/** The report screens' gate: a signed-in member with a confirmed account, or what is missing. */
export function ReportSessionGate({
  words,
  children,
}: {
  readonly words: KnowledgeWords;
  readonly children: (session: { readonly admin: boolean }) => ReactNode;
}) {
  const { t } = words;
  const session = useQuery(sessionQuery);
  const title = t('reports.title');
  if (session.isError) {
    return (
      <Page narrow title={title}>
        <p>{t('reports.signIn')}</p>
        <Link to="/sign-in" className={textLinkClass}>
          {t('session.signIn')}
        </Link>
      </Page>
    );
  }
  if (!session.isSuccess) return <Page title={title} />;
  if (!session.data.confirmed) {
    return (
      <Page narrow title={title}>
        <p>{t('session.unconfirmed')}</p>
      </Page>
    );
  }
  return children(session.data);
}
