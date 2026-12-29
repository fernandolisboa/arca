import { type ReportDocument, type ReportStyle, reportStyles } from '@arca/api-contract/client';
import {
  type IconName,
  LayoutToggle,
  SectionIndex,
  Tabs,
  cardClass,
  tabPanelProps,
} from '@arca/ui';
import { type ReactNode, useId, useState } from 'react';
import type { KnowledgeWords } from '../knowledge/words.js';
import {
  ArgumentColumns,
  ComparisonTable,
  ConcernNotice,
  JourneyPath,
  Leads,
  ModelNotice,
  NextSteps,
  OtherRoutes,
  People,
  PersonLanes,
  type ReportScope,
  SectionTitle,
  SetAside,
  StageTimeline,
  StrategyCard,
  StrategyDetails,
  StrategyFigures,
  Understood,
  sectionIds,
} from './sections.js';
import { recommendedOf, strategiesInOrder } from './shape.js';

/** A section's id is where a link lands; its heading, which names it, needs one of its own. */
const headingId = (id: string) => `${id}-heading`;

/**
 * Each style lays out the same sections over the same stored document, so the content never
 * depends on the style. `controls` are left out of the printed page; `bleed` lets the page stretch
 * the Journey's opening band to its own edges.
 */
export function ReportView({
  scope,
  style,
  onStyle,
  controls,
  notices,
  bleed = '',
}: {
  readonly scope: ReportScope;
  readonly style: ReportStyle;
  readonly onStyle: (style: ReportStyle) => void;
  readonly controls: ReactNode;
  readonly notices?: ReactNode;
  readonly bleed?: string;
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
      <Layout scope={scope} header={header} bleed={bleed} />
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
  readonly bleed: string;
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
      <ConcernNotice scope={scope} />
      <ModelNotice words={words} />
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
    <section
      id={id}
      aria-labelledby={headingId(id)}
      className={`flex min-w-0 scroll-mt-24 flex-col gap-4 ${className}`}
    >
      <SectionTitle id={headingId(id)} title={title} {...(lead === undefined ? {} : { lead })} />
      {children}
    </section>
  );
}

function Dossier({ scope, header }: LayoutProps) {
  const { document, words } = scope;
  const { t } = words;
  const recommended = recommendedOf(document);
  const contents = [
    { id: sectionIds.understood, label: t('reports.understoodTitle') },
    {
      id: sectionIds.strategies,
      label: t('reports.strategiesTitle', { n: document.strategies.length }),
    },
    { id: sectionIds.recommended, label: t('reports.recommendedTitle') },
    { id: sectionIds.setAside, label: t('reports.setAsideTitle') },
    { id: sectionIds.leads, label: t('reports.leadsTitle') },
    { id: sectionIds.next, label: t('reports.nextTitle') },
  ].filter(({ id }) => id !== sectionIds.recommended || recommended !== undefined);
  return (
    <>
      {header}
      {recommended !== undefined && (
        <p className="max-w-3xl text-lead text-muted">{recommended.summary}</p>
      )}
      <People scope={scope} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <div className="min-w-0 lg:sticky lg:top-20 print:hidden">
          <SectionIndex label={t('reports.contents')} entries={contents} />
        </div>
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
                <StrategyCard
                  key={index}
                  strategy={strategy}
                  scope={scope}
                  className={index > 0 ? 'print:break-before-page' : ''}
                />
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
        </div>
      </div>
    </>
  );
}

function Dashboard({ scope, header }: LayoutProps) {
  const { document, words } = scope;
  const { t } = words;
  const strategies = strategiesInOrder(document);
  const tabsId = useId();
  const [picked, setPicked] = useState('0');
  return (
    <>
      {header}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <section
            id={sectionIds.strategies}
            aria-labelledby={headingId(sectionIds.strategies)}
            className="flex scroll-mt-24 flex-col gap-4"
          >
            <h3 id={headingId(sectionIds.strategies)} className="sr-only">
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
                  <StrategyFigures strategy={strategy} scope={scope} />
                  <p className="max-w-3xl text-muted break-words">{strategy.summary}</p>
                  <PersonLanes strategy={strategy} scope={scope} />
                  <StageTimeline strategy={strategy} scope={scope} />
                  <ArgumentColumns strategy={strategy} scope={scope} />
                  {!strategy.recommended && scope.actions !== null && (
                    <div className="self-start print:hidden">{scope.actions.adopt(strategy)}</div>
                  )}
                </div>
              );
            })}
          </section>
          {strategies.length > 1 && (
            <Section id={sectionIds.compare} title={t('reports.compareTitle')}>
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
        </div>
        <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-20">
          <Section id={sectionIds.next} title={t('reports.nextTitle')}>
            <NextSteps scope={scope} columns={stackClass} />
          </Section>
          <Section id={sectionIds.understood} title={t('reports.understoodTitle')}>
            <Understood scope={scope} columns={tightStackClass} />
          </Section>
          <Section id={sectionIds.people} title={t('reports.peopleTitle')}>
            <People scope={scope} />
          </Section>
        </aside>
      </div>
    </>
  );
}

function Journey({ scope, header, bleed }: LayoutProps) {
  const { document, words } = scope;
  const { t } = words;
  const recommended = recommendedOf(document);
  return (
    <>
      <div
        className={`grid gap-6 bg-primary px-4 py-8 text-on-primary sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,28rem)] print:m-0 print:bg-transparent print:p-0 print:text-ink ${bleed === '' ? 'rounded-card' : bleed}`}
      >
        <div className="flex min-w-0 flex-col gap-4 [--arca-primary:var(--arca-accent)]">
          {header}
          {recommended !== undefined && (
            <p className="max-w-2xl text-lead opacity-90 break-words">{recommended.summary}</p>
          )}
          <People scope={scope} />
        </div>
        <section
          id={sectionIds.understood}
          aria-labelledby={headingId(sectionIds.understood)}
          className="flex scroll-mt-24 flex-col gap-3 rounded-card bg-surface p-4 text-ink"
        >
          <SectionTitle
            id={headingId(sectionIds.understood)}
            title={t('reports.understoodTitle')}
          />
          <Understood scope={scope} columns={tightStackClass} />
        </section>
      </div>
      {recommended !== undefined && (
        <Section
          id={sectionIds.recommended}
          title={t('reports.recommendedTitle')}
          lead={t('reports.recommendedLead')}
        >
          <div className={`${cardClass} p-4`}>
            <JourneyPath strategy={recommended} scope={scope} />
          </div>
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
          {strategiesInOrder(document)
            .filter(({ recommended }) => !recommended)
            .map((strategy, index) => (
              <div key={index} className="flex flex-col gap-2 print:break-before-page">
                <h4 className="font-display text-lead break-words">{strategy.title}</h4>
                <StrategyDetails strategy={strategy} scope={scope} />
              </div>
            ))}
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
        id={sectionIds.next}
        aria-labelledby={headingId(sectionIds.next)}
        className="flex scroll-mt-24 flex-col gap-4 rounded-card bg-soft p-4 sm:p-6"
      >
        <SectionTitle
          id={headingId(sectionIds.next)}
          title={t('reports.nextTitle')}
          lead={t('reports.nextLead')}
        />
        <NextSteps scope={scope} />
      </section>
    </>
  );
}
