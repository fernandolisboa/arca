import { ApiError, type FamilyReport, type ReportStyle } from '@arca/api-contract/client';
import { Button, buttonClass } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { familyReportQuery, sessionQuery } from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import { type KnowledgeWords, useKnowledgeWords } from '../knowledge/words.js';
import { Page } from '../page.js';
import { AdoptStrategy } from '../report/adopt.js';
import { ReportView } from '../report/report-view.js';
import type { ReportScope } from '../report/sections.js';
import { recommendedOf } from '../report/shape.js';

export function reportSearch(search: Record<string, unknown>): { id: string } {
  return { id: typeof search['id'] === 'string' ? search['id'] : '' };
}

export const Route = createFileRoute('/report')({
  validateSearch: reportSearch,
  component: ReportPage,
});

/** One family report as it was written, for its author (spec #560, #565). */
function ReportPage() {
  const words = useKnowledgeWords();
  const { t } = words;
  const { id: reportId } = Route.useSearch();
  const session = useQuery(sessionQuery);
  const confirmed = session.data?.confirmed === true;
  const report = useQuery({
    ...familyReportQuery(reportId),
    enabled: confirmed && reportId !== '',
  });
  const title = t('reports.title');
  const back = (
    <Link to="/reports" className={`${textLinkClass} self-start print:hidden`}>
      {t('reports.back')}
    </Link>
  );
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
  if (!confirmed) {
    return (
      <Page narrow title={title}>
        <p>{t('session.unconfirmed')}</p>
      </Page>
    );
  }
  if (report.isError || reportId === '') {
    const status =
      reportId === '' ? 404 : report.error instanceof ApiError ? report.error.status : undefined;
    return (
      <Page narrow title={title}>
        <p role="alert">{t(status === 404 ? 'reports.notFound' : 'reports.loadFailure')}</p>
        {status !== 404 && (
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
  return (
    <WrittenReport
      key={report.data.reportId}
      report={report.data}
      admin={session.data.admin}
      words={words}
      back={back}
    />
  );
}

function WrittenReport({
  report,
  admin,
  words,
  back,
}: {
  readonly report: FamilyReport;
  readonly admin: boolean;
  readonly words: KnowledgeWords;
  readonly back: ReactNode;
}) {
  const { t } = words;
  const [style, setStyle] = useState<ReportStyle>(report.style);
  const scope: ReportScope = {
    document: report.document,
    words,
    actions: {
      admin,
      adopt: (strategy) => <AdoptStrategy strategy={strategy} words={words} />,
    },
  };
  const recommended = recommendedOf(report.document);
  return (
    <div className="flex flex-col gap-6">
      {back}
      <ReportView
        scope={scope}
        style={style}
        onStyle={setStyle}
        controls={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                window.print();
              }}
            >
              {t('reports.print')}
            </Button>
            {recommended !== undefined && <AdoptStrategy strategy={recommended} words={words} />}
          </>
        }
        notices={
          report.outOfDate ? (
            <div
              role="status"
              className="flex flex-wrap items-center gap-3 rounded-card bg-warn-bg p-3 text-small text-warn-ink print:hidden"
            >
              <p className="flex-1">{t('reports.outOfDate')}</p>
              <Link to="/reports" search={{ write: true }} className={buttonClass('secondary')}>
                {t('reports.writeNew')}
              </Link>
            </div>
          ) : undefined
        }
      />
    </div>
  );
}
