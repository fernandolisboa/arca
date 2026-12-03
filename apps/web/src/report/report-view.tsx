import { type ReportDocument, type ReportStyle, reportStyles } from '@arca/api-contract/client';
import { type IconName, LayoutToggle, Tabs, cardClass, tabPanelProps } from '@arca/ui';
import { type ReactNode, useId, useState } from 'react';
import type { KnowledgeWords } from '../knowledge/words.js';
import {
  ArgumentColumns,
  ComparisonTable,
  Leads,
  ModelNotice,
  NextSteps,
  OtherRoutes,
  People,
  type ReportScope,
  SectionTitle,
  SetAside,
  StageTimeline,
  StrategyCard,
  StrategyFigures,
  TotalText,
  Understood,
  sectionIds,
} from './sections.js';
import { eligibleMoves, peopleMoved, recommendedOf, strategiesInOrder } from './shape.js';

/**
 * A family report in one of its styles (#561, #565): each style lays out the same sections over
 * the same stored document, so the content never depends on the style. `controls` are the
 * screen's actions (print, adopt, new report), left out of the printed page.
 */
export function ReportView({
  scope,
  style,
  onStyle,
  controls,
  notices,
}: {
  readonly scope: ReportScope;
  readonly style: ReportStyle;
  readonly onStyle: (style: ReportStyle) => void;
  readonly controls: ReactNode;
  /** Shown under the title, such as the out-of-date notice. */
  readonly notices?: ReactNode;
}) {
  const { t } = scope.words;
  const header = (
    <ReportHeader
      scope={scope}
      dark={style === 'journey'}
      controls={
        <>
          <LayoutToggle
            label={t('reports.styleLabel')}
            options={reportStyles.map((value) => ({
              value,
              label: t('reports.style', { style: value }),
              icon: styleIcons[value],
            }))}
            value={style}
            onChange={onStyle}
          />
          {controls}
        </>
      }
      notices={notices}
    />
  );
  const Layout = layouts[style];
  return (
    <article data-report="" aria-label={t('reports.documentLabel')} className="flex flex-col gap-8">
      <Layout scope={scope} header={header} />
    </article>
  );
}

const styleIcons: Record<ReportStyle, IconName> = {
  dossier: 'list',
  dashboard: 'cards',
  journey: 'plan',
};

interface LayoutProps {
  readonly scope: ReportScope;
  readonly header: ReactNode;
}

const stackClass = 'flex flex-col gap-3';
const tightStackClass = 'flex flex-col gap-2';

const layouts: Record<ReportStyle, (props: LayoutProps) => ReactNode> = {
  dossier: Dossier,
  dashboard: Dashboard,
  journey: Journey,
};

function titleOf(document: ReportDocument, words: KnowledgeWords): string {
  return recommendedOf(document)?.title ?? words.t('reports.untitled');
}

function ReportHeader({
  scope,
  dark,
  controls,
  notices,
}: {
  readonly scope: ReportScope;
  readonly dark: boolean;
  readonly controls: ReactNode;
  readonly notices: ReactNode;
}) {
  const { document, words } = scope;
  const { t } = words;
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <p
            className={`text-small font-semibold tracking-wide uppercase ${dark ? 'text-warn-bg print:text-accent' : 'text-accent'}`}
          >
            {t('reports.kicker', { date: words.date(document.writtenOn) })}
          </p>
          <h2 className="max-w-[24ch] font-display text-page-title tracking-tight break-words">
            {titleOf(document, words)}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">{controls}</div>
      </div>
      {notices}
    </header>
  );
}

function Section({
  id,
  title,
  lead,
  className = '',
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly lead?: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col gap-4 ${className}`}>
      <SectionTitle id={id} title={title} {...(lead === undefined ? {} : { lead })} />
      {children}
    </section>
  );
}

/** A: an editorial reading with its contents on the side and the strategies side by side. */
function Dossier({ scope, header }: LayoutProps) {
  const { document, words } = scope;
  const { t } = words;
  const recommended = recommendedOf(document);
  const contents = [
    [sectionIds.understood, t('reports.understoodTitle')],
    [sectionIds.strategies, t('reports.strategiesTitle', { n: document.strategies.length })],
    [sectionIds.recommended, t('reports.recommendedTitle')],
    [sectionIds.setAside, t('reports.setAsideTitle')],
    [sectionIds.leads, t('reports.leadsTitle')],
    [sectionIds.next, t('reports.nextTitle')],
  ] as const;
  return (
    <>
      {header}
      {recommended !== undefined && (
        <p className="max-w-3xl text-lead text-muted">{recommended.summary}</p>
      )}
      <People scope={scope} />
      <div className="grid items-start gap-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav
          aria-label={t('reports.contents')}
          className="flex flex-col gap-3 lg:sticky lg:top-20 print:hidden"
        >
          <ul className="flex gap-1 overflow-x-auto lg:flex-col">
            {contents.map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="flex min-h-touch items-center rounded-control px-3 text-small whitespace-nowrap text-muted hover:bg-soft hover:text-ink lg:whitespace-normal"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
          <div className="hidden lg:block">
            <ModelNotice words={words} />
          </div>
        </nav>
        <div className="flex min-w-0 flex-col gap-10">
          <Section
            id={sectionIds.understood}
            title={t('reports.understoodTitle')}
            lead={t('reports.understoodLead')}
          >
            <Understood scope={scope} />
          </Section>
          <Section
            id={sectionIds.strategies}
            title={t('reports.strategiesTitle', { n: document.strategies.length })}
            lead={t('reports.strategiesLead')}
            className="print:break-before-page"
          >
            <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {strategiesInOrder(document).map((strategy, index) => (
                <StrategyCard key={index} strategy={strategy} scope={scope} />
              ))}
            </div>
          </Section>
          {recommended !== undefined && (
            <Section
              id={sectionIds.recommended}
              title={t('reports.recommendedTitle')}
              lead={t('reports.recommendedLead')}
              className="print:break-before-page"
            >
              <StageTimeline strategy={recommended} scope={scope} />
              <ArgumentColumns strategy={recommended} scope={scope} />
            </Section>
          )}
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] print:break-before-page">
            <Section
              id={sectionIds.setAside}
              title={t('reports.setAsideTitle')}
              lead={t('reports.setAsideLead')}
            >
              <div className={`${cardClass} p-4`}>
                <SetAside scope={scope} />
              </div>
            </Section>
            <Section
              id={sectionIds.leads}
              title={t('reports.leadsTitle')}
              lead={t('reports.leadsLead')}
            >
              <Leads scope={scope} />
            </Section>
          </div>
          <OtherRoutes scope={scope} />
          <Section id={sectionIds.next} title={t('reports.nextTitle')} lead={t('reports.nextLead')}>
            <NextSteps scope={scope} />
          </Section>
          <ModelNotice words={words} />
        </div>
      </div>
    </>
  );
}

/** B: a dashboard with figures on top, a tab per strategy and a side column of what to do. */
function Dashboard({ scope, header }: LayoutProps) {
  const { document, words } = scope;
  const { t } = words;
  const strategies = strategiesInOrder(document);
  const tabsId = useId();
  const [picked, setPicked] = useState('0');
  const recommended = recommendedOf(document);
  return (
    <>
      {header}
      {recommended !== undefined && <Figures scope={scope} />}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <section aria-labelledby={sectionIds.strategies} className="flex flex-col gap-4">
            <h3 id={sectionIds.strategies} className="sr-only">
              {t('reports.strategiesTitle', { n: strategies.length })}
            </h3>
            <div className="print:hidden">
              <Tabs
                label={t('reports.strategiesTitle', { n: strategies.length })}
                tabs={strategies.map((strategy, index) => ({
                  value: String(index),
                  label: strategy.recommended
                    ? t('reports.recommendedTab', { title: strategy.title })
                    : strategy.title,
                }))}
                value={picked}
                onChange={setPicked}
                idBase={tabsId}
              />
            </div>
            {strategies.map((strategy, index) => {
              const shown = String(index) === picked;
              return (
                <div
                  key={index}
                  {...(shown ? tabPanelProps(tabsId, String(index)) : {})}
                  className={`flex-col gap-4 outline-none ${shown ? 'flex' : 'hidden print:flex'} ${index > 0 ? 'print:break-before-page' : ''}`}
                >
                  <h4 className="hidden font-display text-lead print:block">{strategy.title}</h4>
                  <p className="max-w-3xl text-muted break-words">{strategy.summary}</p>
                  <StrategyFigures strategy={strategy} scope={scope} />
                  <StageTimeline strategy={strategy} scope={scope} />
                  <ArgumentColumns strategy={strategy} scope={scope} />
                </div>
              );
            })}
          </section>
          {strategies.length > 1 && (
            <Section id="report-compare" title={t('reports.compareTitle')}>
              <div className={`${cardClass} p-2`}>
                <ComparisonTable scope={scope} />
              </div>
            </Section>
          )}
          <div className="grid gap-6 xl:grid-cols-2 print:break-before-page">
            <Section id={sectionIds.setAside} title={t('reports.setAsideTitle')}>
              <div className={`${cardClass} p-4`}>
                <SetAside scope={scope} />
              </div>
            </Section>
            <Section
              id={sectionIds.leads}
              title={t('reports.leadsTitle')}
              lead={t('reports.leadsLead')}
            >
              <Leads scope={scope} />
            </Section>
          </div>
          <OtherRoutes scope={scope} />
          <ModelNotice words={words} />
        </div>
        <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-20">
          <Section id={sectionIds.next} title={t('reports.nextTitle')}>
            <NextSteps scope={scope} columns={stackClass} />
          </Section>
          <Section id={sectionIds.understood} title={t('reports.understoodTitle')}>
            <Understood scope={scope} columns={tightStackClass} />
          </Section>
          <Section id="report-people" title={t('reports.peopleTitle')}>
            <People scope={scope} />
          </Section>
        </aside>
      </div>
    </>
  );
}

/** The recommended strategy's figures in a strip, all from the engine. */
function Figures({ scope }: { readonly scope: ReportScope }) {
  const { document, words } = scope;
  const { t } = words;
  const recommended = recommendedOf(document);
  if (recommended === undefined) return null;
  const { eligible, of } = eligibleMoves(recommended);
  const tiles: readonly [string, ReactNode][] = [
    [t('reports.fees'), <TotalText key="fees" totals={recommended.totals} words={words} />],
    [
      t('reports.peopleMoved'),
      t('reports.nOf', {
        n: peopleMoved(recommended, document).length,
        of: document.people.length,
      }),
    ],
    [t('reports.eligibleMoves'), t('reports.nOf', { n: eligible, of })],
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="flex flex-col gap-1 rounded-card bg-primary p-4 text-on-primary">
        <dt className="text-small opacity-80">{t('reports.recommended')}</dt>
        <dd className="font-display text-lead break-words">{recommended.title}</dd>
      </div>
      {tiles.map(([label, value]) => (
        <div key={label} className={`${cardClass} flex flex-col gap-1 p-4`}>
          <dt className="text-small text-muted">{label}</dt>
          <dd className="font-display text-lead tabular-nums break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** C: a dark opening band, the recommended path, then the strategies face to face. */
function Journey({ scope, header }: LayoutProps) {
  const { document, words } = scope;
  const { t } = words;
  const recommended = recommendedOf(document);
  return (
    <>
      <div className="-mx-4 -mt-6 grid gap-6 bg-primary px-4 py-8 text-on-primary sm:-mx-6 sm:px-6 lg:-mx-8 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,28rem)] lg:px-8 print:m-0 print:bg-transparent print:p-0 print:text-ink">
        <div className="flex min-w-0 flex-col gap-4 [--arca-primary:var(--arca-accent)]">
          {header}
          {recommended !== undefined && (
            <p className="max-w-2xl text-lead opacity-90 break-words">{recommended.summary}</p>
          )}
          <People scope={scope} />
        </div>
        <section
          aria-labelledby={sectionIds.understood}
          className="flex flex-col gap-3 rounded-card bg-surface p-4 text-ink"
        >
          <SectionTitle id={sectionIds.understood} title={t('reports.understoodTitle')} />
          <Understood scope={scope} columns={tightStackClass} />
        </section>
      </div>
      {recommended !== undefined && (
        <Section
          id={sectionIds.recommended}
          title={t('reports.recommendedTitle')}
          lead={t('reports.recommendedLead')}
        >
          <StageTimeline strategy={recommended} scope={scope} />
          <ArgumentColumns strategy={recommended} scope={scope} />
        </Section>
      )}
      {document.strategies.length > 1 && (
        <Section
          id={sectionIds.strategies}
          title={t('reports.compareTitle')}
          lead={t('reports.compareLead')}
          className="print:break-before-page"
        >
          <ComparisonTable scope={scope} />
        </Section>
      )}
      <div className="grid gap-8 lg:grid-cols-2 print:break-before-page">
        <Section
          id={sectionIds.setAside}
          title={t('reports.setAsideTitle')}
          lead={t('reports.setAsideLead')}
        >
          <SetAside scope={scope} />
        </Section>
        <Section
          id={sectionIds.leads}
          title={t('reports.leadsTitle')}
          lead={t('reports.leadsLead')}
        >
          <Leads scope={scope} />
        </Section>
      </div>
      <OtherRoutes scope={scope} />
      <section
        aria-labelledby={sectionIds.next}
        className="flex flex-col gap-4 rounded-card bg-soft p-4 sm:p-6"
      >
        <SectionTitle
          id={sectionIds.next}
          title={t('reports.nextTitle')}
          lead={t('reports.nextLead')}
        />
        <NextSteps scope={scope} />
      </section>
      <ModelNotice words={words} />
    </>
  );
}
