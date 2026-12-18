import type { DestinationComparison, FamilyPlan, FamilyReports } from '@arca/api-contract/client';
import { Bar, Button, cardClass, Icon, Spot, StatusChip } from '@arca/ui';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { comparisonQuery, familyPlanQuery, familyReportsQuery } from '../api.js';
import { FlagLead } from '../country-flag.js';
import { textLinkClass } from '../forms/text-link.js';
import { useKnowledgeWords } from '../knowledge/words.js';
import { useDateFormat } from '../use-date-format.js';
import { RulesCard } from './area-cards.js';
import { othersWithAccount, planFigures, topRanked } from './blocks.js';
import { useGreeting } from './greeting.js';
import type { HomeProps } from './home-props.js';
import { kicker, linkRow, NextMove, PeopleProgress, useStageNote } from './parts.js';
import type { HomeSummary } from './summary.js';

/** The blocks read what their pages read; a few minutes old is fresh enough for a summary. */
const blockStaleMs = 5 * 60_000;
const topDestinations = 3;

/**
 * The Painel sereno home for a confirmed account (ADR-0047): two balanced columns of compact
 * blocks and a small vignette. Each block that reads its own data loads and fails on its own.
 */
export function DashboardHome({ name, view, summary, briefUpdatedAt, admin }: HomeProps) {
  // Undefined while the case loads, so the blocks wait instead of showing the no-case words.
  const inCase = view === undefined ? undefined : view !== null;
  const briefSaved = briefUpdatedAt !== undefined;
  return (
    <>
      <Header name={name} />
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          {summary !== undefined && <NextBlock summary={summary} />}
          <div className="grid items-start gap-6 md:grid-cols-2">
            <DestinationsBlock inCase={inCase} />
            <PlanBlock inCase={inCase} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <FamilyBlock view={view} summary={summary} briefUpdatedAt={briefUpdatedAt} />
          <ReportsBlock inCase={inCase} briefSaved={briefSaved} />
          <VaultBlock />
          {admin && <RulesCard />}
        </div>
      </div>
    </>
  );
}

function Header({ name }: { readonly name: string | undefined }) {
  const titleId = useId();
  const { date, greeting } = useGreeting(name);
  return (
    <section aria-labelledby={titleId} className="flex items-center gap-5">
      <div className="hidden shrink-0 overflow-hidden rounded-card border border-line bg-il-sky sm:block">
        <Spot name="ark" size={104} className="animate-rise" />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-small text-muted first-letter:uppercase">{date}</p>
        <h2
          id={titleId}
          className="font-display text-page-title tracking-tight break-words hyphens-auto sm:text-hero"
        >
          {greeting}
        </h2>
      </div>
    </section>
  );
}

function Block({
  title,
  aside,
  children,
}: {
  readonly title: string;
  /** A short figure or link at the end of the title row. */
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}) {
  const titleId = useId();
  return (
    <article
      aria-labelledby={titleId}
      className={`${cardClass} flex min-w-0 flex-col gap-4 p-6 sm:p-7`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={titleId} className="font-display text-title tracking-tight">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </article>
  );
}

/**
 * A block's own data: a quiet line while it loads, and on failure a line and a retry that touch
 * nothing else on the page.
 */
function Loaded<Data>({
  query,
  children,
}: {
  readonly query: UseQueryResult<Data>;
  readonly children: (data: Data) => ReactNode;
}) {
  const { t } = useTranslation();
  if (query.data !== undefined) return children(query.data);
  if (query.isError) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-muted">
          {t('home.dashboard.failed')}
        </p>
        <Button
          variant="secondary"
          disabled={query.isFetching}
          aria-busy={query.isFetching}
          onClick={() => void query.refetch()}
        >
          {t('home.dashboard.retry')}
        </Button>
      </div>
    );
  }
  return <Loading />;
}

function Loading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="text-muted">
      {t('home.dashboard.loading')}
    </p>
  );
}

/** A block's body: its data once in a case, the area's own words outside one, or a wait. */
function CaseData<Data>({
  inCase,
  query,
  outside,
  children,
}: {
  readonly inCase: boolean | undefined;
  readonly query: UseQueryResult<Data>;
  readonly outside: string;
  readonly children: (data: Data) => ReactNode;
}) {
  if (inCase === undefined) return <Loading />;
  if (!inCase) return <p className="text-muted">{outside}</p>;
  return <Loaded query={query}>{children}</Loaded>;
}

const stageDots = {
  done: 'bg-primary text-on-primary',
  current: 'border-2 border-accent text-accent',
  later: 'border border-line text-muted',
} as const;

function NextBlock({ summary }: { readonly summary: HomeSummary }) {
  const { t } = useTranslation();
  const note = useStageNote();
  return (
    <div className={`${cardClass} grid min-w-0 gap-8 p-6 sm:p-8 md:grid-cols-2`}>
      <NextMove summary={summary} />
      <div className="flex flex-col gap-2 self-center">
        <p className="text-small text-muted">
          {t('home.crossing.position', {
            current: summary.current,
            total: summary.stages.length,
          })}
        </p>
        <ol aria-label={t('home.stages.label')} className="flex flex-col gap-1">
          {summary.stages.map((mark, index) => (
            <li
              key={mark.stage}
              aria-current={mark.state === 'current' ? 'step' : undefined}
              className={`flex items-center gap-3 rounded-control px-3 py-2 ${mark.state === 'current' ? 'bg-soft' : ''}`}
            >
              <span
                aria-hidden="true"
                className={`flex size-7 shrink-0 items-center justify-center rounded-full text-small ${stageDots[mark.state]}`}
              >
                {mark.state === 'done' ? <Icon name="check" size={16} /> : index + 1}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className={mark.state === 'current' ? 'font-semibold' : ''}>
                  {t(`home.stages.${mark.stage}`)}
                </span>
                <span className="text-small text-muted">
                  {note(mark, summary.step.answered, summary.step.total)}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function DestinationsBlock({ inCase }: { readonly inCase: boolean | undefined }) {
  const { t } = useTranslation();
  const comparison = useQuery({
    ...comparisonQuery,
    enabled: inCase === true,
    staleTime: blockStaleMs,
  });
  return (
    <Block title={t('home.dashboard.destinations')}>
      <CaseData inCase={inCase} query={comparison} outside={t('home.destinations.body')}>
        {(data) => <TopDestinations comparison={data} />}
      </CaseData>
      <div className={linkRow}>
        <Link to="/compare" className={textLinkClass}>
          {t('home.destinations.compare')}
        </Link>
        <Link to="/family/results" className={textLinkClass}>
          {t('home.destinations.routes')}
        </Link>
      </div>
    </Block>
  );
}

function TopDestinations({ comparison }: { readonly comparison: DestinationComparison }) {
  const words = useKnowledgeWords();
  const { t } = words;
  const top = topRanked(comparison, topDestinations);
  if (top.length === 0) return <p className="text-muted">{t('home.dashboard.noRanking')}</p>;
  return (
    <ol className="flex flex-col gap-3">
      {top.map((country, index) => {
        const total = words.decimal(country.total);
        return (
          <li key={country.country} className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 font-medium">
                <FlagLead code={country.country} />
                {words.country(country.country)}
              </span>
              <span className="font-display text-lead tabular-nums">
                <span aria-hidden="true">{total}</span>
                <span className="sr-only">{t('compare.totalLabel', { total })}</span>
              </span>
            </span>
            <Bar ratio={Number(country.total) / 10} lead={country.rank === 1} row={index} />
          </li>
        );
      })}
    </ol>
  );
}

function PlanBlock({ inCase }: { readonly inCase: boolean | undefined }) {
  const { t } = useTranslation();
  const plan = useQuery({ ...familyPlanQuery, enabled: inCase === true, staleTime: blockStaleMs });
  return (
    <Block title={t('home.dashboard.plan')}>
      <CaseData inCase={inCase} query={plan} outside={t('home.plan.body')}>
        {(data) => <PlanSummary plan={data} />}
      </CaseData>
      <div className={linkRow}>
        <Link to="/family/plan" className={textLinkClass}>
          {t('home.plan.open')}
        </Link>
      </div>
    </Block>
  );
}

function PlanSummary({ plan }: { readonly plan: FamilyPlan }) {
  const { t } = useTranslation();
  const { moves, stages, unplanned } = planFigures(plan);
  if (moves === 0) return <p className="text-muted">{t('home.dashboard.planEmpty')}</p>;
  return (
    <div className="flex flex-col gap-1">
      <p className="font-display text-title tracking-tight">
        {t('home.dashboard.moves', { count: moves, stages })}
      </p>
      <p className="text-muted">{t('home.dashboard.unplanned', { count: unplanned })}</p>
    </div>
  );
}

function FamilyBlock({
  view,
  summary,
  briefUpdatedAt,
}: Pick<HomeProps, 'view' | 'summary' | 'briefUpdatedAt'>) {
  const { t } = useTranslation();
  const when = useDateFormat();
  const inCase = view !== undefined && view !== null;
  const withAccount = inCase ? othersWithAccount(view) : 0;
  return (
    <Block
      title={t('home.family.title')}
      aside={
        inCase && (
          <p className="text-small text-muted">
            {view.people.length} {t('home.family.people', { count: view.people.length })}
          </p>
        )
      }
    >
      {view === null && <p className="text-muted">{t('home.family.empty')}</p>}
      {inCase && <p className="text-muted">{t('home.family.accounts', { count: withAccount })}</p>}
      {summary !== undefined && <PeopleProgress people={summary.people} columns={false} />}
      {briefUpdatedAt !== undefined && (
        <p className="text-small text-muted">
          {t('home.brief.updated', { when: when.format(new Date(briefUpdatedAt)) })}
        </p>
      )}
      <div className={linkRow}>
        <Link to="/invites" className={textLinkClass}>
          {t('home.family.invite')}
        </Link>
        {briefUpdatedAt !== undefined && (
          <Link to="/family/intake" className={textLinkClass}>
            {t('home.brief.edit')}
          </Link>
        )}
      </div>
    </Block>
  );
}

function ReportsBlock({
  inCase,
  briefSaved,
}: {
  readonly inCase: boolean | undefined;
  readonly briefSaved: boolean;
}) {
  const { t } = useTranslation();
  const reports = useQuery({
    ...familyReportsQuery,
    enabled: inCase === true,
    staleTime: blockStaleMs,
  });
  return (
    <Block title={t('home.dashboard.reports')}>
      <CaseData inCase={inCase} query={reports} outside={t('home.reports.body')}>
        {(data) => <LatestReport reports={data} />}
      </CaseData>
      <div className={linkRow}>
        <Link to="/reports" className={textLinkClass}>
          {t('home.dashboard.allReports')}
        </Link>
        {briefSaved && (
          <Link to="/reports" search={{ write: true }} className={textLinkClass}>
            {t('home.reports.write')}
          </Link>
        )}
      </div>
    </Block>
  );
}

function LatestReport({ reports }: { readonly reports: FamilyReports }) {
  const { t } = useTranslation();
  const when = useDateFormat();
  const latest = reports.reports[0];
  return (
    <div className="flex flex-col gap-2">
      {reports.live?.state === 'running' && (
        <p className="text-muted">{t('home.dashboard.writing')}</p>
      )}
      {latest === undefined ? (
        <p className="text-muted">{t('home.reports.body')}</p>
      ) : (
        <>
          <p className={kicker}>{t('home.dashboard.latest')}</p>
          <p className="font-semibold">{latest.title}</p>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-small text-muted">{when.format(new Date(latest.writtenAt))}</p>
            <StatusChip
              tone={latest.outOfDate ? 'warn' : 'ok'}
              label={t(latest.outOfDate ? 'reports.stateOld' : 'reports.stateFresh')}
            />
          </div>
        </>
      )}
    </div>
  );
}

/** The vault is never unlocked or counted from the home: only the way in. */
function VaultBlock() {
  const { t } = useTranslation();
  return (
    <Block title={t('home.vault.title')}>
      <p className="text-muted">{t('home.vault.body')}</p>
      <div className={linkRow}>
        <Link to="/vault" className={textLinkClass}>
          {t('home.vault.open')}
        </Link>
      </div>
    </Block>
  );
}
