import {
  ApiError,
  type FamilyReportListed,
  type FamilyReports,
  type ReportStyle,
  reportStyles,
  routes,
} from '@arca/api-contract/client';
import { Button, ChoiceGroup, StatusChip, cardClass } from '@arca/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import {
  api,
  familyBriefQuery,
  familyReportRequestQuery,
  familyReportsQuery,
  sessionQuery,
} from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import { type KnowledgeWords, useKnowledgeWords } from '../knowledge/words.js';
import { Page } from '../page.js';
import { reach } from '../requests.js';
import { requestView, startRefusal } from '../report/shape.js';

export function reportsSearch(search: Record<string, unknown>): { write?: boolean } {
  return search['write'] === true || search['write'] === 'true' ? { write: true } : {};
}

export const Route = createFileRoute('/reports')({
  validateSearch: reportsSearch,
  component: ReportsPage,
});

/** "Relatórios": the member's family reports, asking for a new one and following its writing. */
function ReportsPage() {
  const words = useKnowledgeWords();
  const { t } = words;
  const session = useQuery(sessionQuery);
  const confirmed = session.data?.confirmed === true;
  const reports = useQuery({ ...familyReportsQuery, enabled: confirmed });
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
  if (!confirmed) {
    return (
      <Page narrow title={title}>
        <p>{t('session.unconfirmed')}</p>
      </Page>
    );
  }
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
  if (reports.data === undefined) return <Page title={title} />;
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
  const [asking, setAsking] = useState(search.write === true);
  const [requestId, setRequestId] = useState<string | null>(reports.live?.requestId ?? null);
  const atCap = reports.reports.length >= reports.cap;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
        {reports.reports.length === 0 ? (
          <EmptyReports words={words} />
        ) : (
          <ReportList reports={reports.reports} words={words} />
        )}
        <p className="text-small text-muted">
          {t('reports.kept', { n: reports.reports.length, cap: reports.cap })}
        </p>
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
    <div className={`${cardClass} flex flex-col gap-3 p-6`}>
      <h3 className="font-display text-lead">{t('reports.emptyTitle')}</h3>
      <p className="text-muted">{t('reports.emptyBody')}</p>
      <Link to="/family/intake" className={`${textLinkClass} self-start`}>
        {t('reports.toBrief')}
      </Link>
    </div>
  );
}

/** The reports as a table on a wide screen and as cards on a phone. */
function ReportList({
  reports,
  words,
}: {
  readonly reports: readonly FamilyReportListed[];
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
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
                <td className="p-3 whitespace-nowrap">{writtenAt(report, words)}</td>
                <td className="p-3">{t('reports.style', { style: report.style })}</td>
                <td className="p-3">
                  <Freshness report={report} words={words} />
                </td>
                <td className="p-3 text-right">
                  <DeleteReport report={report} words={words} />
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
              {t('reports.byYouOn', { date: writtenAt(report, words) })}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Freshness report={report} words={words} />
              <DeleteReport report={report} words={words} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function writtenAt(report: FamilyReportListed, words: KnowledgeWords): string {
  return new Intl.DateTimeFormat(words.language, { dateStyle: 'medium' }).format(
    new Date(report.writtenAt),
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
    <StatusChip
      tone={report.outOfDate ? 'warn' : 'ok'}
      label={words.t(report.outOfDate ? 'reports.stateOld' : 'reports.stateFresh')}
    />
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
    onSettled: () => queryClient.invalidateQueries({ queryKey: familyReportsQuery.queryKey }),
  });
  if (!confirming) {
    return (
      <button
        type="button"
        className={textLinkClass}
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

/** Asks for a report in a chosen style. */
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
  const queryClient = useQueryClient();
  const brief = useQuery(familyBriefQuery);
  const [style, setStyle] = useState<ReportStyle>('dossier');
  const start = useMutation({
    mutationFn: () => reach(api.call(routes.startFamilyReport, { style, locale: 'pt-BR' })),
    onSuccess: ({ requestId }) => {
      void queryClient.invalidateQueries({ queryKey: familyReportsQuery.queryKey });
      onStarted(requestId);
    },
  });
  const refusal = start.error === null ? undefined : startRefusal(start.error);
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
          disabled={start.isPending}
          onClick={() => {
            start.mutate();
          }}
        >
          {t('reports.write')}
        </Button>
      )}
      {refusal !== undefined && (
        <p role="alert" className="text-small text-danger-ink">
          {t(`reports.refusal.${refusal}`)}
        </p>
      )}
      <button type="button" className={`${textLinkClass} self-start`} onClick={onCancel}>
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
  useEffect(() => {
    if (view?.kind !== 'written') return;
    void queryClient.invalidateQueries({ queryKey: familyReportsQuery.queryKey });
    void navigate({ to: '/report', search: { id: view.reportId } });
  }, [view, navigate, queryClient]);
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
