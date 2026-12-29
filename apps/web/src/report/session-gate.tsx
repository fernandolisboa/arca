import type { ReactNode } from 'react';
import type { KnowledgeWords } from '../knowledge/words.js';
import { Page, PageLoading } from '../page.js';
import { useSession } from '../session.js';
import { SessionProblemPage } from '../session-problem.js';

/** The report screens' gate: a signed-in member with a confirmed account, or what is missing. */
export function ReportSessionGate({
  words,
  children,
}: {
  readonly words: KnowledgeWords;
  readonly children: (session: { readonly admin: boolean }) => ReactNode;
}) {
  const { t } = words;
  const session = useSession();
  const title = t('reports.title');
  if (session.problem !== undefined) {
    return <SessionProblemPage title={title} session={session} signIn={t('reports.signIn')} />;
  }
  if (session.data === undefined) return <PageLoading title={title} />;
  if (!session.data.confirmed) {
    return (
      <Page narrow title={title}>
        <p>{t('session.unconfirmed')}</p>
      </Page>
    );
  }
  return children(session.data);
}
