import { cardClass, Icon, MapScene } from '@arca/ui';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DestinationsCard, FamilyCard, PlanCard, RulesCard, VaultCard } from './area-cards.js';
import { useGreeting } from './greeting.js';
import type { HomeProps } from './home-props.js';
import { NextMove, PeopleProgress, useStageNote } from './parts.js';
import { homeShortcuts, type HomeSummary, type ShortcutArea } from './summary.js';

/** Literal classes, so Tailwind generates them: one column per stop under its island. */
const stopColumns = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-4',
  5: 'sm:grid-cols-5',
} as const;

/** The Mapa da travessia home for a confirmed account (ADR-0047). */
export function MapHome({ name, view, summary, briefUpdatedAt, admin }: HomeProps) {
  const { t } = useTranslation();
  const briefSaved = briefUpdatedAt !== undefined;
  const cards: Record<ShortcutArea, ReactNode> = {
    family: <FamilyCard key="family" view={view} briefUpdatedAt={briefUpdatedAt} accented />,
    destinations: <DestinationsCard key="destinations" accented />,
    plan: <PlanCard key="plan" briefSaved={briefSaved} accented />,
    vault: <VaultCard key="vault" accented />,
  };
  return (
    <>
      <Band name={name} summary={summary} />
      <div className="grid gap-6 lg:grid-cols-2">
        {summary !== undefined && (
          <div className={`${cardClass} flex min-w-0 flex-col gap-6 p-6 sm:p-8`}>
            <NextMove summary={summary} />
            <PeopleProgress people={summary.people} />
          </div>
        )}
        <section
          aria-label={t('home.shortcuts')}
          className={`grid min-w-0 gap-6 sm:grid-cols-2 ${summary === undefined ? 'lg:col-span-2 lg:grid-cols-4' : ''}`}
        >
          {homeShortcuts.map((area) => cards[area])}
          {admin && <RulesCard />}
        </section>
      </div>
    </>
  );
}

/** The dark band across the top: the greeting, then the crossing as islands on a route. */
function Band({
  name,
  summary,
}: {
  readonly name: string | undefined;
  readonly summary: HomeSummary | undefined;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const { date, greeting } = useGreeting(name);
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
        <h2
          id={titleId}
          className="font-display text-hero tracking-tight break-words hyphens-auto sm:text-display"
        >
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
      {summary !== undefined && <Voyage summary={summary} />}
    </section>
  );
}

const dots = {
  done: 'bg-band-light text-band',
  current: 'border-2 border-band-light',
  later: 'border-2 border-dashed border-band-muted',
} as const;

function Voyage({ summary }: { readonly summary: HomeSummary }) {
  const { t } = useTranslation();
  const note = useStageNote();
  const { stages, step } = summary;
  const columns = stopColumns[stages.length as keyof typeof stopColumns];
  return (
    <div className="flex flex-col gap-2">
      <div className="hidden sm:block">
        <MapScene stops={stages.map(({ stage, state }) => ({ id: stage, state }))} />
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
