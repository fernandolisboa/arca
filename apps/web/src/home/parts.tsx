import { buttonClass, Icon, ProgressBar } from '@arca/ui';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { textLinkClass } from '../forms/text-link.js';
import type { Stage } from './next-step.js';
import type { HomeSummary, PersonProgress, StageMark, StepKey } from './summary.js';

// The pieces every home style shares (ADR-0047), so the three never word a fact differently.

export const kicker = 'text-small font-semibold tracking-wide text-accent uppercase';
export const heroTitle =
  'font-display text-hero tracking-tight break-words hyphens-auto sm:text-display';
/** The links at the foot of a card or block, pushed down so a row of cards lines them up. */
export const linkRow = 'mt-auto flex flex-wrap gap-x-6 gap-y-2 pt-2';

const nextLinks = {
  start: '/family',
  family: '/family/intake',
  questions: '/family/questions',
  routes: '/family/results',
} as const satisfies Record<StepKey, string>;

export function NextStep({
  summary,
  quiet,
}: {
  readonly summary: HomeSummary;
  readonly quiet: boolean;
}) {
  const { t } = useTranslation();
  const { step, stepKey } = summary;
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-small font-medium text-muted">{t('home.nextStep')}</p>
      <h3 className="font-display text-title tracking-tight">{t(`home.next.${stepKey}.title`)}</h3>
      <p className="max-w-xl text-lead text-muted">
        {t(`home.next.${stepKey}.body`, { left: step.total - step.answered })}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link
          to={nextLinks[stepKey]}
          className={quiet ? buttonClass('secondary') : buttonClass('primary')}
        >
          {t(`home.next.${stepKey}.action`)}
          <Icon name="next" size={18} />
        </Link>
        {stepKey === 'family' && (
          <Link to="/family/questions" className={textLinkClass}>
            {t('home.next.family.secondary')}
          </Link>
        )}
      </div>
    </div>
  );
}

export function BriefCall() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-small font-medium text-muted">{t('home.brief.kicker')}</p>
      <h3 className="font-display text-title tracking-tight">{t('home.brief.callTitle')}</h3>
      <p className="max-w-xl text-lead text-muted">{t('home.brief.callBody')}</p>
      <Link to="/family/intake" className={`${buttonClass('primary')} mt-3`}>
        {t('home.brief.write')}
        <Icon name="next" size={18} />
      </Link>
    </div>
  );
}

/**
 * The step a confirmed account takes next: the brief call first when the case moved on without
 * one (ADR-0043), with the step after it in a quieter button.
 */
export function NextMove({ summary }: { readonly summary: HomeSummary }) {
  return summary.briefCallLeads ? (
    <div className="flex flex-col gap-8">
      <BriefCall />
      <NextStep summary={summary} quiet />
    </div>
  ) : (
    <NextStep summary={summary} quiet={false} />
  );
}

const besideClasses = { md: 'md:border-t-0 md:pt-0', lg: 'lg:border-t-0 lg:pt-0' } as const;

/** "Quem já respondeu": each kept person's questionnaire, as the Diário shows it. */
export function PeopleProgress({
  people,
  columns = true,
  beside,
}: {
  readonly people: readonly PersonProgress[];
  /** Two columns from 640 px; a narrow block keeps one. */
  readonly columns?: boolean;
  /** Next to the block before it from that width, so no line divides them. */
  readonly beside?: 'md' | 'lg';
}) {
  const { t } = useTranslation();
  const peopleId = useId();
  if (people.length === 0) return null;
  return (
    <section
      aria-labelledby={peopleId}
      className={`flex flex-col gap-4 border-t border-line pt-5 ${beside === undefined ? '' : besideClasses[beside]}`}
    >
      <h4 id={peopleId} className={kicker}>
        {t('home.crossing.people')}
      </h4>
      <ul className={`grid gap-x-10 gap-y-4 ${columns ? 'sm:grid-cols-2' : ''}`}>
        {people.map((person) => (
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
  );
}

const laterNotes = {
  family: 'home.crossing.after.questions',
  questions: 'home.crossing.after.questions',
  routes: 'home.crossing.after.routes',
} as const satisfies Record<Stage, string>;

/** The line under a stage: done, where the family is (with its answers), or what it waits for. */
export function useStageNote() {
  const { t } = useTranslation();
  return ({ stage, state }: StageMark, answered: number, total: number) =>
    state === 'done'
      ? t('home.crossing.done')
      : state === 'later'
        ? t(laterNotes[stage])
        : stage === 'questions' && total > 0
          ? t('home.crossing.answers', { answered, total })
          : t('home.crossing.here');
}
