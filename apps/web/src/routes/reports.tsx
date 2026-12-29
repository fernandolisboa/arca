import {
  ApiError,
  type FamilyReportListed,
  type FamilyReports,
  type ReportStyle,
  type SharedFamilyReportListed,
  reportStyles,
  routes,
} from '@arca/api-contract/client';
import { Button, ChoiceGroup, EmptyState, StatusChip, buttonClass, cardClass } from '@arca/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useId, useState } from 'react';
import {
  api,
  familyBriefQuery,
  familyReportQuery,
  familyReportRequestQuery,
  familyReportsQuery,
} from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import { type KnowledgeWords, useKnowledgeWords } from '../knowledge/words.js';
import { Page, PageLoading } from '../page.js';
import { reach } from '../requests.js';
import { reportsListSearch } from '../report/links.js';
import { ReportSessionGate } from '../report/session-gate.js';
import { RewriteReport, StartRefusalAlert, useStartReport } from '../report/rewrite.js';
import { ReportReaders, ShareReport } from '../report/share.js';
import { requestView } from '../report/shape.js';
import { useDateFormat } from '../use-date-format.js';

export const Route = createFileRoute('/reports')({
  validateSearch: reportsListSearch,
  component: ReportsPage,
  staticData: { title: 'shell.pages.reports' },
});

/** "Relatórios": the member's family reports, asking for a new one and following its writing. */
function ReportsPage() {
  const words = useKnowledgeWords();
  return <ReportSessionGate words={words}>{() => <ReportsList words={words} />}</ReportSessionGate>;
}

function ReportsList({ words }: { readonly words: KnowledgeWords }) {
  const { t } = words;
  const reports = useQuery(familyReportsQuery);
  const title = t('reports.title');
  if (reports.isError) {
    const noCase = reports.error instanceof ApiError && reports.error.status === 404;
    return (
      <Page narrow title={title}>
        <p role="alert">{t(noCase ? 'reports.noCase' : 'reports.loadFailure')}</p>
        {noCase ? (
          <Link to="/family" className={textLinkClass}>
            {t('reports.toFamily')}
          </Link>
        ) : (
          <Button
            onClick={() => {
              void reports.refetch();
            }}
          >
            {t('reports.retry')}
          </Button>
        )}
      </Page>
    );
  }
  if (reports.data === undefined)
    return <PageLoading title={title} lead={t('reports.lead')} side="end" />;
  return (
    <Page title={title} lead={t('reports.lead')}>
      <ReportsBoard reports={reports.data} words={words} />
    </Page>
  );
}

function ReportsBoard({
  reports,
  words,
}: {
  readonly reports: FamilyReports;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(search.write === true);
  const [requestId, setRequestId] = useState<string | null>(
    search.request ?? reports.live?.requestId ?? null,
  );
  const atCap = reports.reports.length >= reports.cap;
  const mineId = useId();
  const sharedId = useId();
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-8 lg:col-start-1 lg:row-start-1">
        <section aria-labelledby={mineId} className="flex flex-col gap-4">
          <h3 id={mineId} className="font-display text-lead">
            {t('reports.mineTitle')}
          </h3>
          {reports.reports.length === 0 ? (
            <EmptyReports words={words} />
          ) : (
            <ReportList
              reports={reports.reports}
              words={words}
              writing={requestId !== null}
              onStarted={setRequestId}
            />
          )}
          <p className="text-small text-muted">
            {t('reports.kept', { n: reports.reports.length, cap: reports.cap })}
          </p>
        </section>
        <section aria-labelledby={sharedId} className="flex flex-col gap-4">
          <h3 id={sharedId} className="font-display text-lead">
            {t('reports.sharedTitle')}
          </h3>
          {reports.shared.length === 0 ? (
            <p className="text-muted">{t('reports.sharedEmpty')}</p>
          ) : (
            <SharedList reports={reports.shared} words={words} />
          )}
        </section>
      </div>
      <aside
        aria-label={t('reports.newTitle')}
        className={`${cardClass} flex min-w-0 flex-col gap-4 p-4 lg:col-start-2 lg:row-start-1`}
      >
        {requestId !== null ? (
          <Writing
            requestId={requestId}
            words={words}
            onDone={() => {
              setRequestId(null);
              void navigate({ to: '/reports', search: {}, replace: true });
            }}
          />
        ) : asking ? (
          <NewReport
            words={words}
            atCap={atCap}
            onStarted={setRequestId}
            onCancel={() => {
              setAsking(false);
            }}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <h3 className="font-display text-lead">{t('reports.newTitle')}</h3>
            <p className="text-small text-muted">{t('reports.newLead')}</p>
            <Button
              onClick={() => {
                setAsking(true);
              }}
            >
              {t('reports.writeNew')}
            </Button>
          </div>
        )}
      </aside>
    </div>
  );
}

function EmptyReports({ words }: { readonly words: KnowledgeWords }) {
  const { t } = words;
  return (
    <EmptyState
      spot="logbook"
      headingLevel={4}
      title={t('reports.emptyTitle')}
      body={t('reports.emptyBody')}
      action={
        <Link to="/family/intake" className={buttonClass()}>
          {t('reports.toBrief')}
        </Link>
      }
    />
  );
}

/** The reports as a table on a wide screen and as cards on a phone. */
function ReportList({
  reports,
  words,
  writing,
  onStarted,
}: {
  readonly reports: readonly FamilyReportListed[];
  readonly words: KnowledgeWords;
  /** A report is being written, so none is offered to be written again. */
  readonly writing: boolean;
  readonly onStarted: (requestId: string) => void;
}) {
  const { t } = words;
  const dates = useDateFormat();
  const writtenAt = (report: FamilyReportListed) => dates.format(new Date(report.writtenAt));
  return (
    <>
      <div className={`${cardClass} hidden overflow-x-auto md:block`}>
        <table className="w-full border-collapse text-small">
          <caption className="sr-only">{t('reports.listCaption')}</caption>
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className="p-3 font-medium">
                {t('reports.column.title')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('reports.column.author')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('reports.column.date')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('reports.column.style')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('reports.column.state')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('reports.readers')}
              </th>
              <th scope="col" className="p-3">
                <span className="sr-only">{t('reports.column.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {reports.map((report) => (
              <tr key={report.reportId} className="border-t border-line align-top">
                <td className="p-3">
                  <Link
                    to="/report"
                    search={{ id: report.reportId }}
                    className={`${textLinkClass} font-medium`}
                  >
                    {report.title}
                  </Link>
                </td>
                <td className="p-3">{t('reports.you')}</td>
                <td className="p-3 whitespace-nowrap">{writtenAt(report)}</td>
                <td className="p-3">{t('reports.style', { style: report.style })}</td>
                <td className="p-3">
                  <Freshness report={report} words={words} />
                </td>
                <td className="p-3">
                  <ReportReaders readers={report.sharedWith} words={words} />
                </td>
                <td className="p-3">
                  <div className="flex flex-wrap items-start justify-end gap-3">
                    {report.outOfDate && !writing && (
                      <RewriteReport style={report.style} words={words} onStarted={onStarted} />
                    )}
                    <ShareReport reportId={report.reportId} title={report.title} words={words} />
                    <DeleteReport report={report} words={words} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {reports.map((report) => (
          <li key={report.reportId} className={`${cardClass} flex flex-col gap-2 p-4`}>
            <Link
              to="/report"
              search={{ id: report.reportId }}
              className={`${textLinkClass} font-medium`}
            >
              {report.title}
            </Link>
            <p className="text-small text-muted">
              {t('reports.byYouOn', { date: writtenAt(report) })}
            </p>
            <p className="text-small text-muted">
              <ReportReaders readers={report.sharedWith} words={words} />
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Freshness report={report} words={words} />
              <div className="flex flex-wrap items-center gap-3">
                <ShareReport reportId={report.reportId} title={report.title} words={words} />
                <DeleteReport report={report} words={words} />
              </div>
            </div>
            {report.outOfDate && !writing && (
              <RewriteReport style={report.style} words={words} onStarted={onStarted} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Reports other members shared with the viewer: read only, opened signed in, with no link. */
function SharedList({
  reports,
  words,
}: {
  readonly reports: readonly SharedFamilyReportListed[];
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const dates = useDateFormat();
  const writtenAt = (report: SharedFamilyReportListed) => dates.format(new Date(report.writtenAt));
  const open = (report: SharedFamilyReportListed) => (
    <Link
      to="/shared-report"
      search={{ id: report.reportId }}
      className={`${textLinkClass} font-medium`}
    >
      {report.title}
    </Link>
  );
  return (
    <>
      <div className={`${cardClass} hidden overflow-x-auto md:block`}>
        <table className="w-full border-collapse text-small">
          <caption className="sr-only">{t('reports.sharedCaption')}</caption>
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className="p-3 font-medium">
                {t('reports.column.title')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('reports.column.author')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('reports.column.date')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('reports.column.style')}
              </th>
            </tr>
          </thead>
          <tbody>
            {reports.map((report) => (
              <tr key={report.reportId} className="border-t border-line align-top">
                <td className="p-3">{open(report)}</td>
                <td className="p-3">{report.author}</td>
                <td className="p-3 whitespace-nowrap">{writtenAt(report)}</td>
                <td className="p-3">{t('reports.style', { style: report.style })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {reports.map((report) => (
          <li key={report.reportId} className={`${cardClass} flex flex-col gap-2 p-4`}>
            {open(report)}
            <p className="text-small text-muted">
              {t('reports.byOn', { author: report.author, date: writtenAt(report) })}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

function Freshness({
  report,
  words,
}: {
  readonly report: FamilyReportListed;
  readonly words: KnowledgeWords;
}) {
  return (
    <div className="flex flex-col items-start gap-1">
      <StatusChip
        tone={report.outOfDate ? 'warn' : 'ok'}
        label={words.t(report.outOfDate ? 'reports.stateOld' : 'reports.stateFresh')}
      />
      {report.ruleUpdated && (
        <p className="text-small text-muted">{words.t('reports.ruleUpdated')}</p>
      )}
    </div>
  );
}

/** Deletes a report after the author confirms in place. */
function DeleteReport({
  report,
  words,
}: {
  readonly report: FamilyReportListed;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => reach(api.call(routes.deleteFamilyReport, { reportId: report.reportId })),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: familyReportQuery(report.reportId).queryKey });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: familyReportsQuery.queryKey }),
  });
  if (!confirming) {
    return (
      <button
        type="button"
        className={buttonClass('quiet-danger')}
        aria-label={t('reports.deleteNamed', { title: report.title })}
        onClick={() => {
          setConfirming(true);
        }}
      >
        {t('reports.delete')}
      </button>
    );
  }
  return (
    <div
      role="group"
      aria-label={t('reports.deleteConfirm')}
      className="flex flex-col items-end gap-2"
    >
      <p className="text-small">{t('reports.deleteConfirm')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          disabled={remove.isPending}
          onClick={() => {
            remove.mutate();
          }}
        >
          {t('reports.deleteYes')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setConfirming(false);
          }}
        >
          {t('reports.deleteNo')}
        </Button>
      </div>
      {remove.isError && (
        <p role="alert" className="text-small text-danger-ink">
          {t('reports.deleteFailure')}
        </p>
      )}
    </div>
  );
}

function NewReport({
  words,
  atCap,
  onStarted,
  onCancel,
}: {
  readonly words: KnowledgeWords;
  readonly atCap: boolean;
  readonly onStarted: (requestId: string) => void;
  readonly onCancel: () => void;
}) {
  const { t } = words;
  const brief = useQuery(familyBriefQuery);
  const [style, setStyle] = useState<ReportStyle>('dossier');
  const { start, pending, refusal } = useStartReport(words, onStarted);
  return (
    <div className="flex flex-col gap-4">
      <h3 className="font-display text-lead">{t('reports.newTitle')}</h3>
      {brief.data?.brief === null && (
        <p className="rounded-card bg-warn-bg p-3 text-small text-warn-ink">
          {t('reports.noBrief')}{' '}
          <Link to="/family/intake" className={textLinkClass}>
            {t('reports.toBrief')}
          </Link>
        </p>
      )}
      <ChoiceGroup
        legend={t('reports.styleLegend')}
        description={t('reports.styleHint')}
        choices={reportStyles.map((value) => ({
          value,
          label: t('reports.styleChoice', { style: value }),
        }))}
        value={style}
        onChange={setStyle}
      />
      {atCap ? (
        <p role="alert" className="text-small text-danger-ink">
          {t('reports.refusal.cap')}
        </p>
      ) : (
        <Button
          disabled={pending}
          onClick={() => {
            start(style);
          }}
        >
          {t('reports.write')}
        </Button>
      )}
      <StartRefusalAlert refusal={refusal} words={words} />
      <button type="button" className={buttonClass('quiet')} onClick={onCancel}>
        {t('reports.cancel')}
      </button>
    </div>
  );
}

/** Follows a report being written, then opens it, or says plainly why it ended without one. */
function Writing({
  requestId,
  words,
  onDone,
}: {
  readonly requestId: string;
  readonly words: KnowledgeWords;
  readonly onDone: () => void;
}) {
  const { t } = words;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const request = useQuery(familyReportRequestQuery(requestId));
  const view = request.data === undefined ? undefined : requestView(request.data);
  const writtenId = view?.kind === 'written' ? view.reportId : undefined;
  useEffect(() => {
    if (writtenId === undefined) return;
    void queryClient.invalidateQueries({ queryKey: familyReportsQuery.queryKey });
    // Replaced, so Back from the new report returns past the wait instead of into it again.
    void navigate({ to: '/report', search: { id: writtenId }, replace: true });
  }, [writtenId, navigate, queryClient]);
  if (request.isError) {
    return (
      <div className="flex flex-col gap-3">
        <p role="alert">{t('reports.followFailure')}</p>
        <Button variant="secondary" onClick={onDone}>
          {t('reports.close')}
        </Button>
      </div>
    );
  }
  if (view === undefined || view.kind === 'writing' || view.kind === 'written') {
    return (
      <div role="status" className="flex flex-col gap-3">
        <h3 className="font-display text-lead">{t('reports.writingTitle')}</h3>
        <p className="text-small text-muted">{t('reports.writingBody')}</p>
        <span aria-hidden="true" className="h-1 w-full overflow-hidden rounded-full bg-soft">
          <span className="block h-full w-1/3 animate-pulse rounded-full bg-primary" />
        </span>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p role="alert">
        {view.kind === 'stalled'
          ? t('reports.stalled')
          : t('reports.failure', { code: view.failure })}
      </p>
      <Button variant="secondary" onClick={onDone}>
        {t('reports.close')}
      </Button>
    </div>
  );
}
