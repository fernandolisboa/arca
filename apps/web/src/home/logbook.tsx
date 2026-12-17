import { buttonClass, cardClass, Icon, Mark, ProgressBar, SeaScene } from '@arca/ui';
import { Link } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { textLinkClass } from '../forms/text-link.js';
import { DestinationsCard, FamilyCard, PlanCard, RulesCard, VaultCard } from './area-cards.js';
import { useGreeting } from './greeting.js';
import type { HomeProps } from './home-props.js';
import type { Stage } from './next-step.js';
import type { HomeSummary, StageMark } from './summary.js';

const primaryLink = `${buttonClass('primary')} self-start`;
const kicker = 'text-small font-semibold tracking-wide text-accent uppercase';
const heroTitle = 'font-display text-hero tracking-tight break-words hyphens-auto sm:text-display';

/** Where each step leads; `start` is the first stage before the case exists. */
const nextLinks = {
  start: '/family',
  family: '/family/intake',
  questions: '/family/questions',
  routes: '/family/results',
} as const satisfies Record<Stage | 'start', string>;

/**
 * The Diário de bordo hero (spec 0006, Home): the words beside the sea scene from 1024 px, under
 * it on a phone. The signed-out and unconfirmed homes use it too.
 */
export function LogbookHero({
  titleId,
  children,
}: {
  readonly titleId: string;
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
        <SeaScene />
      </div>
    </section>
  );
}

/** The greeting at the top of the hero: the date as a kicker, then the greeting itself. */
export function HeroGreeting({ id, name }: { readonly id: string; readonly name?: string }) {
  const { date, greeting } = useGreeting(name);
  return (
    <>
      <p className={`${kicker} first-letter:uppercase`}>{date}</p>
      <h2 id={id} className={heroTitle}>
        {greeting}
      </h2>
    </>
  );
}

/** The Diário de bordo home for a confirmed account (ADR-0047). */
export function LogbookHome({ name, view, summary, briefUpdatedAt, admin }: HomeProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const inCase = view !== undefined && view !== null;
  const briefSaved = briefUpdatedAt !== undefined;
  const briefFirst =
    summary !== undefined && summary.step.stage !== 'family' && inCase && !briefSaved;
  return (
    <>
      <LogbookHero titleId={titleId}>
        <HeroGreeting id={titleId} {...(name === undefined ? {} : { name })} />
        {summary !== undefined && <NextStep summary={summary} inCase={inCase} quiet={briefFirst} />}
      </LogbookHero>
      {briefFirst && <BriefCallCard />}
      <div className="grid gap-6 lg:grid-cols-3">
        {summary !== undefined && <Crossing summary={summary} />}
        <DestinationsCard className={summary === undefined ? 'lg:col-span-3' : ''} />
      </div>
      <section
        aria-label={t('home.shortcuts')}
        className="grid grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-6"
      >
        <FamilyCard view={view} briefUpdatedAt={briefUpdatedAt} />
        <PlanCard briefSaved={briefSaved} />
        <VaultCard />
        {admin && <RulesCard />}
      </section>
    </>
  );
}

function NextStep({
  summary,
  inCase,
  quiet,
}: {
  readonly summary: HomeSummary;
  readonly inCase: boolean;
  /** The brief's call leads, so this step's action steps back. */
  readonly quiet: boolean;
}) {
  const { t } = useTranslation();
  const { step } = summary;
  // Before the case exists, the first step is starting it; inside one, telling the story.
  const key = step.stage === 'family' && !inCase ? 'start' : step.stage;
  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      <p className="text-small font-medium text-muted">{t('home.nextStep')}</p>
      <h3 className="font-display text-title tracking-tight">{t(`home.next.${key}.title`)}</h3>
      <p className="max-w-xl text-lead text-muted">
        {t(`home.next.${key}.body`, { left: step.total - step.answered })}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link
          to={nextLinks[key]}
          className={quiet ? buttonClass('secondary') : buttonClass('primary')}
        >
          {t(`home.next.${key}.action`)}
          <Icon name="next" size={18} />
        </Link>
        {key === 'family' && (
          <Link to="/family/questions" className={textLinkClass}>
            {t('home.next.family.secondary')}
          </Link>
        )}
      </div>
    </div>
  );
}

/** The call to tell the family's story, for a case that moved on without a brief. */
function BriefCallCard() {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={`${cardClass} flex flex-col gap-3 p-6 sm:p-8`}>
      <p className={kicker}>{t('home.brief.kicker')}</p>
      <h3 id={titleId} className="font-display text-page-title tracking-tight">
        {t('home.brief.callTitle')}
      </h3>
      <p className="max-w-2xl text-muted">{t('home.brief.callBody')}</p>
      <Link to="/family/intake" className={`${primaryLink} mt-3`}>
        {t('home.brief.write')}
        <Icon name="next" size={18} />
      </Link>
    </section>
  );
}

/** "A travessia": the stages as stamps, then how far each person has got in the questionnaire. */
function Crossing({ summary }: { readonly summary: HomeSummary }) {
  const { t } = useTranslation();
  const titleId = useId();
  const peopleId = useId();
  const current = summary.stages.findIndex(({ state }) => state === 'current') + 1;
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
          {t('home.crossing.position', { current, total: summary.stages.length })}
        </p>
      </div>
      <ol aria-label={t('home.stages.label')} className="grid gap-4 sm:grid-cols-3 sm:gap-3">
        {summary.stages.map((mark, index) => (
          <StageStamp key={mark.stage} mark={mark} position={index + 1} summary={summary} />
        ))}
      </ol>
      {summary.people.length > 0 && (
        <section
          aria-labelledby={peopleId}
          className="flex flex-col gap-4 border-t border-line pt-5"
        >
          <h4 id={peopleId} className={kicker}>
            {t('home.crossing.people')}
          </h4>
          <ul className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
            {summary.people.map((person) => (
              <li key={person.personId}>
                <ProgressBar
                  label={person.name}
                  value={person.answered}
                  max={person.total}
                  valueText={t('home.stages.progress', {
                    answered: person.answered,
                    total: person.total,
                  })}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

const stampRings = {
  done: 'border-2 border-accent text-accent',
  current: 'border-2 border-accent bg-soft',
  later: 'border-2 border-dashed border-line text-muted',
} as const;

function StageStamp({
  mark,
  position,
  summary,
}: {
  readonly mark: StageMark;
  readonly position: number;
  readonly summary: HomeSummary;
}) {
  const { t } = useTranslation();
  const { stage, state } = mark;
  const { answered, total } = summary.step;
  const note =
    state === 'done'
      ? t('home.crossing.done')
      : state === 'later'
        ? t(`home.crossing.after.${stage === 'routes' ? 'routes' : 'questions'}`)
        : stage === 'questions' && total > 0
          ? t('home.crossing.answers', { answered, total })
          : t('home.crossing.here');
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
