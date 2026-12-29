import type { ReportStyle, SharedFamilyReport } from '@arca/api-contract/client';
import { Button } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { sharedFamilyReportQuery } from '../api.js';
import { type KnowledgeWords, useKnowledgeWords } from '../knowledge/words.js';
import { reportRouteSearch } from '../report/links.js';
import { ReportDownload } from '../report/download.js';
import { usePrintInLight } from '../report/print.js';
import { ReportView } from '../report/report-view.js';
import { ReportSessionGate } from '../report/session-gate.js';
import { StoredReportPage, reportShellBleed } from '../report/stored.js';
import { useDateFormat } from '../use-date-format.js';

export const Route = createFileRoute('/shared-report')({
  validateSearch: reportRouteSearch,
  component: SharedReportPage,
  staticData: { title: 'pageTitle.sharedReport' },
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
  const { id: reportId } = Route.useSearch();
  const report = useQuery({ ...sharedFamilyReportQuery(reportId), enabled: reportId !== '' });
  return (
    <StoredReportPage
      reportId={reportId}
      report={report}
      notFound="reports.reader.notFound"
      words={words}
    >
      {(shared, back) => (
        <ReadReport key={shared.reportId} report={shared} words={words} back={back} />
      )}
    </StoredReportPage>
  );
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
        bleed={reportShellBleed}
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
            <ReportDownload document={report.document} words={words} notice={null} />
          </>
        }
        notices={
          <p role="status" className="rounded-card bg-soft p-3 text-small text-ink">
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
