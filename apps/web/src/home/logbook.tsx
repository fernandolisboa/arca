import { cardClass, Icon, Mark, SeaScene } from '@arca/ui';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DestinationsCard, FamilyCard, PlanCard, RulesCard, VaultCard } from './area-cards.js';
import { useGreeting, type Greeting } from './greeting.js';
import type { HomeProps } from './home-props.js';
import { BriefCall, heroTitle, kicker, NextStep, PeopleProgress, useStageNote } from './parts.js';
import { homeShortcuts, type HomeSummary, type ShortcutArea, type StageMark } from './summary.js';

const besideCrossing: ShortcutArea = 'destinations';
const shortcutRow = homeShortcuts.filter((area) => area !== besideCrossing);

/** The words beside the sea scene from 1024 px, under it on a phone (spec 0006, Home). */
export function LogbookHero({
  titleId,
  night,
  children,
}: {
  readonly titleId: string;
  readonly night: boolean;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={titleId}
      className={`${cardClass} grid overflow-hidden lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]`}
    >
      <div className="order-last flex min-w-0 flex-col items-start gap-3 p-6 sm:p-10 lg:order-first">
        {children}
      </div>
      <div className="h-44 sm:h-64 lg:h-auto lg:min-h-80">
        <SeaScene night={night} />
      </div>
    </section>
  );
}

export function HeroGreeting({
  id,
  greeting: { date, greeting },
}: {
  readonly id: string;
  readonly greeting: Greeting;
}) {
  return (
    <>
      <p className={`${kicker} first-letter:uppercase`}>{date}</p>
      <h2 id={id} className={heroTitle}>
        {greeting}
      </h2>
    </>
  );
}

export function Shortcuts({
  paired = false,
  children,
}: {
  /** Two to a row, for four cards: side by side they get narrow, and the short ones hollow. */
  readonly paired?: boolean;
  readonly children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('home.shortcuts')}
      className={`grid gap-6 ${paired ? 'sm:grid-cols-2' : 'grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))]'}`}
    >
      {children}
    </section>
  );
}

/** The Diário de bordo home for a confirmed account (ADR-0047). */
export function LogbookHome({ name, view, summary, briefUpdatedAt, admin }: HomeProps) {
  const titleId = useId();
  const briefSaved = briefUpdatedAt !== undefined;
  const greeting = useGreeting(name);
  const cards: Record<ShortcutArea, ReactNode> = {
    family: <FamilyCard key="family" view={view} briefUpdatedAt={briefUpdatedAt} />,
    destinations: <DestinationsCard key="destinations" view={view} beside />,
    plan: <PlanCard key="plan" briefSaved={briefSaved} />,
    vault: <VaultCard key="vault" />,
  };
  return (
    <>
      <LogbookHero titleId={titleId} night={greeting.night}>
        <HeroGreeting id={titleId} greeting={greeting} />
        {summary !== undefined && (
          <div className="mt-2">
            {summary.briefCallLeads ? <BriefCall /> : <NextStep summary={summary} quiet={false} />}
          </div>
        )}
      </LogbookHero>
      {summary?.briefCallLeads === true && (
        <div className={`${cardClass} p-6 sm:p-8`}>
          <NextStep summary={summary} quiet />
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        {summary !== undefined && <Crossing summary={summary} />}
        <div className={`grid min-w-0 ${summary === undefined ? 'lg:col-span-3' : ''}`}>
          {cards[besideCrossing]}
        </div>
      </div>
      <Shortcuts paired={admin}>
        {shortcutRow.map((area) => cards[area])}
        {admin && <RulesCard />}
      </Shortcuts>
    </>
  );
}

function Crossing({ summary }: { readonly summary: HomeSummary }) {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={`${cardClass} flex min-w-0 flex-col gap-6 p-6 sm:p-8 lg:col-span-2`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={titleId} className="font-display text-page-title tracking-tight">
          {t('home.crossing.title')}
        </h3>
        <p className="text-small text-muted">
          {t('home.crossing.position', {
            current: summary.current,
            total: summary.stages.length,
          })}
        </p>
      </div>
      <ol aria-label={t('home.stages.label')} className="grid gap-4 sm:grid-cols-3 sm:gap-3">
        {summary.stages.map((mark, index) => (
          <StageStamp
            key={mark.stage}
            mark={mark}
            position={index + 1}
            answered={summary.step.answered}
            total={summary.step.total}
          />
        ))}
      </ol>
      <PeopleProgress people={summary.people} />
    </section>
  );
}

const stampRings = {
  done: 'border-2 border-accent text-accent',
  current: 'border-2 border-accent bg-soft',
  later: 'border-2 border-dashed border-line text-muted',
} as const;

function StageStamp({
  mark: { stage, state },
  position,
  answered,
  total,
}: {
  readonly mark: StageMark;
  readonly position: number;
  readonly answered: number;
  readonly total: number;
}) {
  const { t } = useTranslation();
  const note = useStageNote()({ stage, state }, answered, total);
  return (
    <li
      aria-current={state === 'current' ? 'step' : undefined}
      className="flex items-center gap-4 sm:flex-col sm:items-center sm:gap-3 sm:text-center"
    >
      <span
        aria-hidden="true"
        className={`flex size-14 shrink-0 items-center justify-center rounded-full font-display text-title ${stampRings[state]} ${state === 'later' ? '' : 'animate-stamp'}`}
      >
        {state === 'done' ? (
          <Icon name="check" size={24} />
        ) : state === 'current' ? (
          <Mark size={34} />
        ) : (
          position
        )}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={`font-semibold ${state === 'current' ? 'text-accent' : ''}`}>
          {t(`home.stages.${stage}`)}
        </span>
        <span className="text-small text-muted">{note}</span>
      </span>
    </li>
  );
}
