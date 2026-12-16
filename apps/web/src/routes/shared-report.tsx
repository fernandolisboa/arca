import { ApiError, type ReportStyle, type SharedFamilyReport } from '@arca/api-contract/client';
import { Button } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { sharedFamilyReportQuery } from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import { type KnowledgeWords, useKnowledgeWords } from '../knowledge/words.js';
import { Page } from '../page.js';
import { reportRouteSearch } from '../report/links.js';
import { usePrintInLight } from '../report/print.js';
import { ReportView } from '../report/report-view.js';
import { ReportSessionGate } from '../report/session-gate.js';
import { useDateFormat } from '../use-date-format.js';

/** The Journey's opening band reaches the shell's edges, past its main padding. */
const shellBleed = '-mx-4 -mt-6 sm:-mx-6 lg:-mx-8 lg:px-8';

export const Route = createFileRoute('/shared-report')({
  validateSearch: reportRouteSearch,
  component: SharedReportPage,
});

/**
 * A family report another member of the case shared with the reader (#568), as it was written:
 * no out-of-date notice, no actions, nothing recomputed for the reader.
 */
function SharedReportPage() {
  const words = useKnowledgeWords();
  return (
    <ReportSessionGate words={words}>{() => <StoredReport words={words} />}</ReportSessionGate>
  );
}

function StoredReport({ words }: { readonly words: KnowledgeWords }) {
  const { t } = words;
  const { id: reportId } = Route.useSearch();
  const report = useQuery({ ...sharedFamilyReportQuery(reportId), enabled: reportId !== '' });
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
        <p role="alert">{t(missing ? 'reports.reader.notFound' : 'reports.loadFailure')}</p>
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
  if (report.data === undefined) return <Page title={title} />;
  return <ReadReport key={report.data.reportId} report={report.data} words={words} back={back} />;
}

function ReadReport({
  report,
  words,
  back,
}: {
  readonly report: SharedFamilyReport;
  readonly words: KnowledgeWords;
  readonly back: ReactNode;
}) {
  const { t } = words;
  const dates = useDateFormat();
  const [style, setStyle] = useState<ReportStyle>(report.style);
  usePrintInLight();
  return (
    <div className="flex flex-col gap-6">
      {back}
      <ReportView
        scope={{ document: report.document, words, actions: null }}
        style={style}
        onStyle={setStyle}
        bleed={shellBleed}
        controls={
          <Button
            variant="secondary"
            onClick={() => {
              window.print();
            }}
          >
            {t('reports.print')}
          </Button>
        }
        notices={
          <p role="status" className="rounded-card bg-soft p-3 text-small">
            {t('reports.reader.notice', {
              author: report.author,
              date: dates.format(new Date(report.writtenAt)),
            })}
          </p>
        }
      />
    </div>
  );
}
