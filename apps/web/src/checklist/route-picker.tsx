import { ApiError, routeCountry } from '@arca/api-contract/client';
import { Button, EmptyState, SearchPickButton, buttonClass, cardClass } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useId } from 'react';
import { caseEvaluationsQuery, familyPlanQuery } from '../api.js';
import { CountryFlag, FlagLead } from '../country-flag.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { LoadingBlocks } from '../page.js';
import { type ChecklistPick, planPicks, routePicks } from './picks.js';

const readStaleMs = 60_000;

/**
 * Where Documentos starts: the family plan's routes, one step from their checklist, and a search
 * over every other route.
 */
export function RoutePicker({
  name,
  words,
}: {
  readonly name: (id: string) => string;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  // Each read counts against an hourly limit the plan and the routes screens share.
  const plan = useQuery({ ...familyPlanQuery, staleTime: readStaleMs });
  const evaluations = useQuery({ ...caseEvaluationsQuery, staleTime: readStaleMs });
  if (plan.data === undefined || evaluations.data === undefined) {
    const failed = [plan, evaluations].filter((query) => query.isError);
    if (failed.length === 0) return <LoadingBlocks />;
    const limited = failed.some(({ error }) => error instanceof ApiError && error.status === 429);
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert">{t(limited ? 'checklist.tooMany' : 'checklist.picker.loadFailure')}</p>
        <Button
          onClick={() => {
            for (const query of failed) void query.refetch();
          }}
        >
          {t('checklist.retry')}
        </Button>
      </div>
    );
  }
  const planned = planPicks(plan.data.moves);
  const allRoutes = routePicks(
    evaluations.data.results,
    plan.data.moves,
    words.country,
    words.language,
  );
  if (planned.length === 0) {
    return (
      <div className="w-full">
        <EmptyState
          spot="documents"
          title={t('checklist.noRouteTitle')}
          body={t(allRoutes.length === 0 ? 'checklist.picker.noRoutes' : 'checklist.noRoute')}
          action={
            allRoutes.length === 0 ? (
              <Link to="/family/results" className={buttonClass()}>
                {t('checklist.toRoutes')}
              </Link>
            ) : (
              <RouteSearch picks={allRoutes} label={t('checklist.picker.open')} words={words} />
            )
          }
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-4">
      <PlanRoutes picks={planned} name={name} words={words} />
      <RouteSearch
        picks={allRoutes}
        label={t('checklist.picker.openOther')}
        secondary
        words={words}
      />
    </div>
  );
}

function PlanRoutes({
  picks,
  name,
  words,
}: {
  readonly picks: readonly ChecklistPick[];
  readonly name: (id: string) => string;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex w-full flex-col gap-3">
      <header className="flex flex-col gap-1">
        <h3 id={headingId} className="font-display text-lead">
          {t('checklist.picker.planTitle')}
        </h3>
        <p className="text-small text-muted">{t('checklist.picker.planLead')}</p>
      </header>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {picks.map(({ routeId, principalId, route }) => (
          <li key={`${routeId}:${principalId}`} className="flex min-w-0">
            <Link
              to="/family/documents"
              search={{ route: routeId, person: principalId }}
              className={`${cardClass} flex w-full flex-col gap-1 p-4 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
            >
              <span className="text-small text-muted">
                <FlagLead code={route.country} />
                {words.country(route.country)}
              </span>
              <span className="font-medium break-words">{route.title}</span>
              <span className="text-small">{t('plan.principal', { name: name(principalId) })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The button that opens a search over every route, by its country or its name. */
function RouteSearch({
  picks,
  label,
  secondary = false,
  words,
}: {
  readonly picks: readonly ChecklistPick[];
  readonly label: string;
  readonly secondary?: boolean;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const navigate = useNavigate();
  return (
    <SearchPickButton
      label={t('checklist.picker.title')}
      className={buttonClass(secondary ? 'secondary' : 'primary')}
      layout="list"
      lead={(routeId) => <CountryFlag code={routeCountry(routeId)} />}
      groups={[
        {
          options: picks.map(({ routeId, route }) => ({
            value: routeId,
            label: t('results.routeOption', {
              country: words.country(route.country),
              route: route.title,
            }),
          })),
        },
      ]}
      labels={{
        search: t('checklist.picker.search'),
        none: t('checklist.picker.none'),
        clear: t('countryPicker.clear'),
        close: t('countryPicker.close'),
      }}
      onPick={(routeId) => {
        const pick = picks.find((each) => each.routeId === routeId);
        if (pick === undefined) return;
        void navigate({
          to: '/family/documents',
          search: { route: routeId, person: pick.principalId },
        });
      }}
    >
      {label}
    </SearchPickButton>
  );
}
