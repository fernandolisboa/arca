import { ApiError, type FamilyReport, type ReportStyle } from '@arca/api-contract/client';
import { Button } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { familyReportQuery } from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import { type KnowledgeWords, useKnowledgeWords } from '../knowledge/words.js';
import { Page } from '../page.js';
import { AdoptStrategy } from '../report/adopt.js';
import { usePrintInLight } from '../report/print.js';
import { ReportView } from '../report/report-view.js';
import type { ReportScope } from '../report/sections.js';
import { reportRouteSearch } from '../report/links.js';
import { RewriteReport } from '../report/rewrite.js';
import { recommendedOf } from '../report/shape.js';
import { ReportReaders, ShareReport } from '../report/share.js';
import { ReportSessionGate } from '../report/session-gate.js';

/** The Journey's opening band reaches the shell's edges, past its main padding. */
const shellBleed = '-mx-4 -mt-6 sm:-mx-6 lg:-mx-8 lg:px-8';

export const Route = createFileRoute('/report')({
  validateSearch: reportRouteSearch,
  component: ReportPage,
});

/** One family report as it was written, for its author. */
function ReportPage() {
  const words = useKnowledgeWords();
  return (
    <ReportSessionGate words={words}>
      {({ admin }) => <StoredReport admin={admin} words={words} />}
    </ReportSessionGate>
  );
}

function StoredReport({
  admin,
  words,
}: {
  readonly admin: boolean;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const { id: reportId } = Route.useSearch();
  const report = useQuery({ ...familyReportQuery(reportId), enabled: reportId !== '' });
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
        <p role="alert">{t(missing ? 'reports.notFound' : 'reports.loadFailure')}</p>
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
  return (
    <WrittenReport
      key={report.data.reportId}
      report={report.data}
      admin={admin}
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
  const navigate = useNavigate();
  const [style, setStyle] = useState<ReportStyle>(report.style);
  const scope: ReportScope = {
    document: report.document,
    words,
    actions: {
      admin,
      ruleUpdates: report.ruleUpdates,
      adopt: (strategy) => <AdoptStrategy strategy={strategy} words={words} />,
    },
  };
  usePrintInLight();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        {back}
        <p className="text-small text-muted">
          <ReportReaders readers={report.sharedWith} words={words} />
        </p>
      </div>
      <ReportView
        scope={scope}
        style={style}
        onStyle={setStyle}
        bleed={shellBleed}
        controls={
          <>
            <ShareReport
              reportId={report.reportId}
              title={recommendedOf(report.document)?.title ?? ''}
              words={words}
              variant="button"
            />
            <Button
              variant="secondary"
              onClick={() => {
                window.print();
              }}
            >
              {t('reports.print')}
            </Button>
          </>
        }
        notices={
          report.outOfDate ? (
            <div
              role="status"
              className="flex flex-wrap items-center gap-3 rounded-card bg-warn-bg p-3 text-small text-warn-ink"
            >
              <p className="flex-1">
                {t(report.ruleUpdated ? 'reports.ruleUpdatedNotice' : 'reports.outOfDate')}
              </p>
              <RewriteReport
                style={report.style}
                words={words}
                onStarted={(requestId) => {
                  void navigate({ to: '/reports', search: { request: requestId } });
                }}
              />
            </div>
          ) : undefined
        }
      />
    </div>
  );
}
