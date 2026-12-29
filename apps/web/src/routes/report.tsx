import type { FamilyReport, ReportStyle } from '@arca/api-contract/client';
import { Button } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { familyReportQuery } from '../api.js';
import { type KnowledgeWords, useKnowledgeWords } from '../knowledge/words.js';
import { AdoptStrategy } from '../report/adopt.js';
import { ReportDownload } from '../report/download.js';
import { usePrintInLight } from '../report/print.js';
import { ReportView } from '../report/report-view.js';
import type { ReportScope } from '../report/sections.js';
import { reportRouteSearch } from '../report/links.js';
import { RewriteReport } from '../report/rewrite.js';
import { recommendedOf } from '../report/shape.js';
import { ReportReaders, ShareReport } from '../report/share.js';
import { ReportSessionGate } from '../report/session-gate.js';
import { StoredReportPage, reportShellBleed } from '../report/stored.js';

export const Route = createFileRoute('/report')({
  validateSearch: reportRouteSearch,
  component: ReportPage,
  staticData: { title: 'pageTitle.report' },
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
  const { id: reportId } = Route.useSearch();
  const report = useQuery({ ...familyReportQuery(reportId), enabled: reportId !== '' });
  return (
    <StoredReportPage reportId={reportId} report={report} notFound="reports.notFound" words={words}>
      {(stored, back) => (
        <WrittenReport
          key={stored.reportId}
          report={stored}
          admin={admin}
          words={words}
          back={back}
        />
      )}
    </StoredReportPage>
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
  const staleNotice = report.outOfDate
    ? t(report.ruleUpdated ? 'reports.ruleUpdatedNotice' : 'reports.outOfDate')
    : null;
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
        bleed={reportShellBleed}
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
            <ReportDownload document={report.document} words={words} notice={staleNotice} />
          </>
        }
        notices={
          staleNotice !== null ? (
            <div
              role="status"
              className="flex flex-wrap items-center gap-3 rounded-card bg-warn-bg p-3 text-small text-warn-ink"
            >
              <p className="flex-1">{staleNotice}</p>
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
