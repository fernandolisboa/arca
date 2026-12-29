import { cardClass, Icon, MapScene } from '@arca/ui';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DestinationsCard, FamilyCard, PlanCard, RulesCard, VaultCard } from './area-cards.js';
import { useGreeting, type Greeting } from './greeting.js';
import type { HomeProps } from './home-props.js';
import { BriefCall, heroTitle, NextStep, PeopleProgress, useStageNote } from './parts.js';
import { homeShortcuts, type HomeSummary, type ShortcutArea } from './summary.js';

/** Literal classes, so Tailwind generates them: one column per stop under its island. */
const stopColumns: Readonly<Partial<Record<number, string>>> = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-4',
};

/** The Mapa da travessia home for a confirmed account (ADR-0047). */
export function MapHome({ name, view, summary, briefUpdatedAt, admin }: HomeProps) {
  const { t } = useTranslation();
  const briefSaved = briefUpdatedAt !== undefined;
  const greeting = useGreeting(name);
  const cards: Record<ShortcutArea, ReactNode> = {
    family: <FamilyCard key="family" view={view} briefUpdatedAt={briefUpdatedAt} accented />,
    destinations: <DestinationsCard key="destinations" view={view} accented />,
    plan: <PlanCard key="plan" briefSaved={briefSaved} accented />,
    vault: <VaultCard key="vault" accented />,
  };
  return (
    <>
      <Band greeting={greeting} summary={summary} />
      {summary !== undefined && <Moves summary={summary} />}
      {/* Two to a row, so no card stretches far past its words; an admin's last three share one. */}
      <section
        aria-label={t('home.shortcuts')}
        className={`grid min-w-0 gap-6 sm:grid-cols-2 lg:grid-cols-6 lg:*:col-span-3 ${admin ? 'items-start lg:[&>*:nth-child(n+3)]:col-span-2' : ''}`}
      >
        {homeShortcuts.map((area) => cards[area])}
        {admin && <RulesCard />}
      </section>
    </>
  );
}

/**
 * What to do next beside who has answered. With the brief call leading, the two calls take the
 * row and the people go under both, so neither column trails off.
 */
function Moves({ summary }: { readonly summary: HomeSummary }) {
  const answering = summary.people.length > 0;
  const split = summary.briefCallLeads || answering;
  return (
    <div
      className={`${cardClass} grid min-w-0 items-start gap-8 p-6 sm:p-8 ${split ? 'md:grid-cols-2' : ''}`}
    >
      {summary.briefCallLeads ? (
        <>
          <BriefCall />
          <NextStep summary={summary} quiet />
          {answering && (
            <div className="min-w-0 md:col-span-2">
              <PeopleProgress people={summary.people} />
            </div>
          )}
        </>
      ) : (
        <>
          <NextStep summary={summary} quiet={false} />
          <PeopleProgress people={summary.people} beside />
        </>
      )}
    </div>
  );
}

/** The dark band across the top: the greeting, then the crossing as islands on a route. */
function Band({
  greeting: { date, greeting, night },
  summary,
}: {
  readonly greeting: Greeting;
  readonly summary: HomeSummary | undefined;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      data-band="map"
      className="flex flex-col gap-6 overflow-hidden rounded-card bg-band p-6 text-band-ink sm:p-10"
    >
      <div className="flex flex-col gap-2">
        <p className="text-small font-semibold tracking-wide text-band-light uppercase first-letter:uppercase">
          {date}
        </p>
        <h2 id={titleId} className={heroTitle}>
          {greeting}
        </h2>
        {summary !== undefined && (
          <p className="text-lead text-band-muted">
            {t('home.crossing.position', {
              current: summary.current,
              total: summary.stages.length,
            })}
          </p>
        )}
      </div>
      {summary !== undefined && <Voyage summary={summary} night={night} />}
    </section>
  );
}

const dots = {
  done: 'bg-band-light text-band',
  current: 'border-2 border-band-light',
  later: 'border-2 border-dashed border-band-muted',
} as const;

function Voyage({ summary, night }: { readonly summary: HomeSummary; readonly night: boolean }) {
  const { t } = useTranslation();
  const note = useStageNote();
  const { stages, step } = summary;
  const columns = stopColumns[stages.length] ?? '';
  return (
    <div className="flex flex-col gap-2">
      <div className="hidden sm:block">
        <MapScene stops={stages.map(({ stage, state }) => ({ id: stage, state }))} night={night} />
      </div>
      <ol aria-label={t('home.stages.label')} className={`grid gap-3 sm:gap-4 ${columns}`}>
        {stages.map((mark) => (
          <li
            key={mark.stage}
            aria-current={mark.state === 'current' ? 'step' : undefined}
            className="flex items-center gap-3 sm:flex-col sm:gap-1 sm:text-center"
          >
            <span
              aria-hidden="true"
              className={`flex size-7 shrink-0 items-center justify-center rounded-full sm:hidden ${dots[mark.state]}`}
            >
              {mark.state === 'done' && <Icon name="check" size={16} />}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span
                className={`font-semibold ${mark.state === 'current' ? 'text-band-light' : ''}`}
              >
                {t(`home.stages.${mark.stage}`)}
              </span>
              <span className="text-small text-band-muted">
                {note(mark, step.answered, step.total)}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
