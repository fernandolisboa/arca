import type { CaseView } from '@arca/api-contract/client';
import { cardClass, Icon, Spot, type SpotName } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { knowledgeVersionsQuery } from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import { useDateFormat } from '../use-date-format.js';
import { othersWithAccount } from './blocks.js';
import { inCaseOf } from './home-props.js';
import { linkRow } from './parts.js';
import { TopDestinations } from './top-destinations.js';
import type { ShortcutArea } from './summary.js';

/** The Mapa da travessia marks each card with its area's colour: a strip along the top edge. */
const accentEdges = {
  family: 'border-t-4 border-t-area-family',
  destinations: 'border-t-4 border-t-area-destinations',
  plan: 'border-t-4 border-t-area-plan',
  vault: 'border-t-4 border-t-area-vault',
} as const satisfies Record<ShortcutArea, string>;

export interface AreaCardStyle {
  /** Draw the area's accent along the card's top edge. */
  readonly accented?: boolean;
}

function AreaCard({
  title,
  spot,
  area,
  accented = false,
  children,
}: {
  readonly title: string;
  /** Without one, the card shows the rules icon: only Regras is outside the areas. */
  readonly spot?: SpotName;
  readonly area?: ShortcutArea;
  readonly accented?: boolean | undefined;
  readonly children: ReactNode;
}) {
  const titleId = useId();
  const edge = accented && area !== undefined ? accentEdges[area] : '';
  return (
    <article
      aria-labelledby={titleId}
      className={`${cardClass} ${edge} group flex min-w-0 flex-col gap-3 p-6 sm:p-7`}
    >
      <div className="flex items-start justify-between gap-4">
        <h3 id={titleId} className="font-display text-title tracking-tight">
          {title}
        </h3>
        {spot === undefined ? (
          <span
            aria-hidden="true"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-soft text-ink"
          >
            <Icon name="knowledge" />
          </span>
        ) : (
          // Hidden from 640 px while the card draws the same picture large.
          <span className="shrink-0 sm:group-has-data-large-art:hidden">
            <Spot name={spot} size={64} className="animate-rise" />
          </span>
        )}
      </div>
      {children}
    </article>
  );
}

function Figure({ value, unit }: { readonly value: number; readonly unit: string }) {
  return (
    <p className="font-display text-page-title tracking-tight">
      <span className="font-numeric">{value}</span>{' '}
      <span className="font-sans text-body font-medium tracking-normal text-muted">{unit}</span>
    </p>
  );
}

export function FamilyCard({
  view,
  briefUpdatedAt,
  accented,
}: AreaCardStyle & {
  readonly view: CaseView | null | undefined;
  readonly briefUpdatedAt: string | undefined;
}) {
  const { t } = useTranslation();
  const when = useDateFormat();
  const inCase = view !== undefined && view !== null;
  const withAccount = inCase ? othersWithAccount(view) : 0;
  return (
    <AreaCard title={t('home.family.title')} spot="people" area="family" accented={accented}>
      {inCase && (
        <Figure
          value={view.people.length}
          unit={t('home.family.people', { count: view.people.length })}
        />
      )}
      {view === null && <p className="text-muted">{t('home.family.empty')}</p>}
      {inCase && <p className="text-muted">{t('home.family.accounts', { count: withAccount })}</p>}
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
    </AreaCard>
  );
}

export function DestinationsCard({
  view,
  accented,
  beside = false,
}: AreaCardStyle & {
  readonly view: CaseView | null | undefined;
  /** Beside the crossing: more countries, and a drawing while there are too few to fill it. */
  readonly beside?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <AreaCard
      title={t('home.destinations.title')}
      spot="places"
      area="destinations"
      accented={accented}
    >
      <TopDestinations
        inCase={inCaseOf(view)}
        count={beside ? 5 : 3}
        art={
          beside && (
            <span data-large-art className="self-center max-sm:hidden">
              <Spot name="places" size={160} />
            </span>
          )
        }
      />
      <div className={linkRow}>
        <Link to="/compare" className={textLinkClass}>
          {t('home.destinations.compare')}
        </Link>
        <Link to="/family/results" className={textLinkClass}>
          {t('home.destinations.routes')}
        </Link>
      </div>
    </AreaCard>
  );
}

export function PlanCard({
  briefSaved,
  accented,
}: AreaCardStyle & { readonly briefSaved: boolean }) {
  const { t } = useTranslation();
  return (
    <AreaCard title={t('home.plan.title')} spot="logbook" area="plan" accented={accented}>
      <p className="text-muted">{briefSaved ? t('home.reports.body') : t('home.plan.body')}</p>
      <div className={linkRow}>
        {briefSaved && (
          <Link to="/reports" search={{ write: true }} className={textLinkClass}>
            {t('home.reports.write')}
          </Link>
        )}
        <Link to="/family/plan" className={textLinkClass}>
          {t('home.plan.open')}
        </Link>
      </div>
    </AreaCard>
  );
}

export function VaultCard({ accented }: AreaCardStyle) {
  const { t } = useTranslation();
  return (
    <AreaCard title={t('home.vault.title')} spot="chest" area="vault" accented={accented}>
      <p className="text-muted">{t('home.vault.body')}</p>
      <div className={linkRow}>
        <Link to="/vault" className={textLinkClass}>
          {t('home.vault.open')}
        </Link>
      </div>
    </AreaCard>
  );
}

export function RulesCard() {
  const { t } = useTranslation();
  const versions = useQuery(knowledgeVersionsQuery);
  const pending = versions.data?.versions.filter((version) => version.state === 'proposed').length;
  return (
    <AreaCard title={t('home.rules.title')}>
      {pending !== undefined && (
        <Figure value={pending} unit={t('home.rules.pending', { count: pending })} />
      )}
      <p className="text-muted">{t('home.rules.body')}</p>
      <div className={linkRow}>
        <Link to="/knowledge" className={textLinkClass}>
          {t('home.rules.open')}
        </Link>
      </div>
    </AreaCard>
  );
}
