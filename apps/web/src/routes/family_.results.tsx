import { ApiError, type CaseEvaluations, type CaseView } from '@arca/api-contract/client';
import { Button, cardClass } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useLocation } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { caseEvaluationsQuery, caseQuery } from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import { TextField } from '../forms/text-field.js';
import { useKnowledgeWords, type KnowledgeWords } from '../knowledge/words.js';
import { columnsClass, Page, PageLoading, stickyColumnClass } from '../page.js';
import { DecisiveQuestions } from '../results/decisive-questions.js';
import {
  type Selection,
  anchorCountry,
  resultRows,
  rowMatches,
  selectedRoute,
} from '../results/group.js';
import { RouteDetail } from '../results/route-detail.js';
import { RouteCards, RouteList } from '../results/route-list.js';
import { useMediaQuery } from '../use-media-query.js';
import { useSession } from '../session.js';
import { SessionProblemPage } from '../session-problem.js';

export const Route = createFileRoute('/family_/results')({
  component: Results,
  staticData: { title: 'shell.pages.routes' },
});

/** The results screen (spec 0007, R6): every route for each member, and what would settle it. */
function Results() {
  const words = useKnowledgeWords();
  const { t } = words;
  const session = useSession();
  const confirmed = session.data?.confirmed === true;
  const familyCase = useQuery({ ...caseQuery, enabled: confirmed });
  const evaluations = useQuery({ ...caseEvaluationsQuery, enabled: confirmed });
  const title = t('results.title');
  const back = (
    <Link to="/compare" className={textLinkClass}>
      {t('results.back')}
    </Link>
  );
  if (session.problem !== undefined) {
    return <SessionProblemPage title={title} session={session} signIn={t('results.signIn')} />;
  }
  if (session.data === undefined) return <PageLoading title={title} side="detail" above />;
  if (!confirmed) {
    return (
      <Page narrow title={title}>
        <p>{t('session.unconfirmed')}</p>
      </Page>
    );
  }
  const status = evaluations.error instanceof ApiError ? evaluations.error.status : undefined;
  if (familyCase.data?.case === null || status === 404) {
    return (
      <Page narrow title={title}>
        <p>{t('results.noCase')}</p>
        <Link to="/family" className={textLinkClass}>
          {t('family.title')}
        </Link>
      </Page>
    );
  }
  if (familyCase.isError || evaluations.isError) {
    return (
      <Page narrow title={title}>
        <p role="alert">{t(status === 429 ? 'results.tooMany' : 'results.loadFailure')}</p>
        <Button
          onClick={() => {
            void familyCase.refetch();
            void evaluations.refetch();
          }}
        >
          {t('results.retry')}
        </Button>
        {back}
      </Page>
    );
  }
  const view = familyCase.data?.case;
  if (view === undefined || evaluations.data === undefined) {
    return <PageLoading title={title} side="detail" above />;
  }
  return (
    <Page title={title} lead={t('results.lead', { date: words.date(evaluations.data.rulesAsOf) })}>
      <Evaluated
        view={view}
        evaluations={evaluations.data}
        admin={session.data.admin}
        words={words}
      />
      {back}
    </Page>
  );
}

/** Wide enough for the list beside the detail panel. */
const wideQuery = '(min-width: 64rem)';

function Evaluated({
  view,
  evaluations,
  admin,
  words,
}: {
  readonly view: CaseView;
  readonly evaluations: CaseEvaluations;
  readonly admin: boolean;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const wide = useMediaQuery(wideQuery);
  const names = new Map(view.people.map((person) => [person.id, person.displayName]));
  const name = (id: string) => names.get(id) ?? t('results.someone');
  const { rows, unnamed } = resultRows(evaluations.results, words.country, words.language);
  const principals = [...new Set(evaluations.results.map(({ principalId }) => principalId))];
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Selection | null>();
  // Outlives a closed card, so its group does not fold under the person's finger.
  const [openedRouteId, setOpenedRouteId] = useState<string>();
  const choose = (selection: Selection | null) => {
    setChosen(selection);
    if (selection !== null) setOpenedRouteId(selection.routeId);
  };
  const query = search.trim();
  const shown = rows.filter((row) => rowMatches(row, search, words.country));
  const { hash } = useLocation();
  const linked = anchorCountry(hash);
  // A link from another screen, such as the comparison, lands on its country's first route.
  useEffect(() => {
    if (hash !== '') document.getElementById(hash)?.scrollIntoView();
  }, [hash]);
  const selection = selectedRoute(shown, chosen, linked, wide);
  const selectedRow = shown.find(({ routeId }) => routeId === selection?.routeId);
  const detail = selectedRow !== undefined && selection !== undefined && (
    <RouteDetail
      key={selectedRow.routeId}
      row={selectedRow}
      principalId={selection.principalId}
      onPrincipal={(principalId) => {
        setChosen({ routeId: selectedRow.routeId, principalId });
      }}
      inline={!wide}
      name={name}
      words={words}
    />
  );
  const list =
    rows.length === 0 ? (
      unnamed.length === 0 && <p className="text-muted">{t('results.empty')}</p>
    ) : shown.length === 0 ? (
      <p className="text-muted">{t('results.noMatch')}</p>
    ) : wide ? (
      <RouteList
        rows={shown}
        search={query}
        linkedCountry={linked}
        openedRouteId={openedRouteId}
        principals={principals}
        selection={selection}
        onSelect={choose}
        name={name}
        words={words}
      />
    ) : (
      <RouteCards
        rows={shown}
        search={query}
        linkedCountry={linked}
        openedRouteId={openedRouteId}
        selection={selection}
        onSelect={choose}
        name={name}
        words={words}
        detail={detail}
      />
    );
  const questions = <DecisiveQuestions evaluations={evaluations} name={name} words={words} />;
  return (
    <>
      <h3 className="sr-only">{t('results.routesTitle')}</h3>
      {/* Across the page where there is width, so the routes start higher. */}
      {wide && questions}
      <div className={`grid items-start gap-6 ${columnsClass.detail} lg:gap-8`}>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="w-full sm:w-80">
            <TextField
              type="search"
              label={t('results.searchLabel')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
              autoComplete="off"
            />
          </div>
          {!wide && questions}
          {list}
          {unnamed.length > 0 && (
            <p className="text-small text-muted">
              {t('results.unnamed', {
                routes: words.list(
                  unnamed.map(({ country, count }) =>
                    t('results.unnamedCountry', { n: count, country: words.country(country) }),
                  ),
                ),
              })}{' '}
              {admin && (
                <Link to="/knowledge" className={textLinkClass}>
                  {t('results.unnamedAdmin')}
                </Link>
              )}
            </p>
          )}
        </div>
        {wide && shown.length > 0 && (
          <aside
            aria-label={t('results.detailTitle')}
            className={`${cardClass} flex min-w-0 flex-col gap-4 p-4 ${stickyColumnClass}`}
          >
            {detail === false ? <p className="text-muted">{t('results.pickRoute')}</p> : detail}
          </aside>
        )}
      </div>
    </>
  );
}
