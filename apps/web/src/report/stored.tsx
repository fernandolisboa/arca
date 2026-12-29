import { ApiError } from '@arca/api-contract/client';
import { Button } from '@arca/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { textLinkClass } from '../forms/text-link.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { Page, PageLoading } from '../page.js';

/** The Journey's opening band reaches the shell's edges, past its main padding. */
export const reportShellBleed = '-mx-4 -mt-6 sm:-mx-6 lg:-mx-8 lg:px-8';

/**
 * A stored report's page while it loads or fails: the author's own and one shared with the reader
 * (#568) load the same way and differ only in their query and what a missing report means.
 */
export function StoredReportPage<Report>({
  reportId,
  report,
  notFound,
  words,
  children,
}: {
  readonly reportId: string;
  readonly report: UseQueryResult<Report>;
  readonly notFound: 'reports.notFound' | 'reports.reader.notFound';
  readonly words: KnowledgeWords;
  readonly children: (report: Report, back: ReactNode) => ReactNode;
}) {
  const { t } = words;
  const title = t('reports.title');
  const back = (
    <Link to="/reports" className={`${textLinkClass} self-start print:hidden`}>
      {t('reports.back')}
    </Link>
  );
  if (report.isError || reportId === '') {
    const status =
      reportId === '' ? 404 : report.error instanceof ApiError ? report.error.status : undefined;
    // An id the API refuses as malformed names no report, so it reads as one that does not exist.
    const missing = status === 404 || status === 400;
    return (
      <Page narrow title={title}>
        <p role="alert">{t(missing ? notFound : 'reports.loadFailure')}</p>
        {!missing && (
          <Button
            onClick={() => {
              void report.refetch();
            }}
          >
            {t('reports.retry')}
          </Button>
        )}
        {back}
      </Page>
    );
  }
  if (report.data === undefined) return <PageLoading title={title} />;
  return children(report.data, back);
}
