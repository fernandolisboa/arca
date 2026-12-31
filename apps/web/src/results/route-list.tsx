import type { RouteResult } from '@arca/api-contract/client';
import { Disclosure, StatusChip, cardClass } from '@arca/ui';
import type { ReactNode } from 'react';
import { FlagLead } from '../country-flag.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { useKeptFolds } from '../kept-folds.js';
import {
  type RouteRow,
  type Selection,
  openStandings,
  resultsAnchor,
  resultsByStatus,
  rowGroups,
  sharedStatus,
} from './group.js';
import { totalShort } from './route-detail.js';
import { statusTones } from './status-tone.js';

interface RowsProps {
  readonly rows: readonly RouteRow[];
  /** What the list was filtered by; empty for no search. */
  readonly search: string;
  /** The country a link from another screen opened. */
  readonly linkedCountry: string | undefined;
  /** The route the person last opened, whose group stays open. */
  readonly openedRouteId: string | undefined;
  readonly selection: Selection | undefined;
  /** `null` closes the open card on a phone. */
  readonly onSelect: (selection: Selection | null) => void;
  readonly name: (id: string) => string;
  readonly words: KnowledgeWords;
}

/** The ID of a country's first row, which a link from another screen scrolls to. */
function anchors(rows: readonly RouteRow[]): Map<string, string> {
  const first = new Map<string, string>();
  for (const { route, routeId } of rows) {
    if (!first.has(route.country)) first.set(route.country, routeId);
  }
  return new Map([...first].map(([country, routeId]) => [routeId, resultsAnchor(country)]));
}

interface GroupClasses {
  readonly group: string;
  readonly list: string;
  readonly item: (chosen: boolean) => string;
}

const listClasses: GroupClasses = {
  group: 'border-b border-line px-3 py-1 last:border-b-0',
  list: '-mx-3 -mb-1 border-t border-line',
  item: (chosen) =>
    `flex scroll-mt-24 flex-col gap-1 border-b border-line p-3 last:border-b-0 ${chosen ? 'bg-soft' : ''}`,
};

const cardClasses: GroupClasses = {
  group: 'flex flex-col gap-1',
  list: 'flex flex-col gap-3',
  item: () => `${cardClass} flex scroll-mt-24 flex-col gap-3 p-4`,
};

/** The routes under where each stands, each group a list named by that standing, which folds it. */
function RouteGroups({
  rows,
  search,
  linkedCountry,
  openedRouteId,
  selection,
  words,
  classes,
  children,
}: Pick<
  RowsProps,
  'rows' | 'search' | 'linkedCountry' | 'openedRouteId' | 'selection' | 'words'
> & {
  readonly classes: GroupClasses;
  readonly children: (row: RouteRow, chosen: boolean) => ReactNode;
}) {
  const folds = useKeptFolds(search);
  const anchorOf = anchors(rows);
  const groups = rowGroups(rows);
  const open = openStandings(groups, {
    searching: search !== '',
    linkedCountry,
    openedRouteId,
  });
  return groups.map((group) => {
    const title = words.t('results.standing', { standing: group.standing, n: group.rows.length });
    return (
      <Disclosure
        key={group.standing}
        title={title}
        level={4}
        open={folds.isOpen(group.standing, open.has(group.standing))}
        onOpenChange={(next) => {
          folds.set(group.standing, next);
        }}
        region={false}
        className={classes.group}
      >
        <ul aria-label={title} className={classes.list}>
          {group.rows.map((row) => {
            const chosen = selection?.routeId === row.routeId;
            return (
              <li key={row.routeId} id={anchorOf.get(row.routeId)} className={classes.item(chosen)}>
                {children(row, chosen)}
              </li>
            );
          })}
        </ul>
      </Disclosure>
    );
  });
}

/**
 * The results on a wide screen: a route per row, under where it stands, its title across the list
 * and each member as principal below it, with their total cost and status. A status they all share
 * is written once beside the country. The members wrap onto more lines instead of running out of
 * view. A member opens that route for them in the panel beside the list.
 */
export function RouteList({
  rows,
  search,
  linkedCountry,
  openedRouteId,
  principals,
  selection,
  onSelect,
  name,
  words,
}: RowsProps & { readonly principals: readonly string[] }) {
  const { t } = words;
  return (
    <section aria-label={t('results.listLabel')} className={`${cardClass} flex flex-col`}>
      <RouteGroups
        rows={rows}
        search={search}
        linkedCountry={linkedCountry}
        openedRouteId={openedRouteId}
        selection={selection}
        words={words}
        classes={listClasses}
      >
        {(row, chosen) => {
          const shared = sharedStatus(row.results);
          return (
            <>
              <div className="flex flex-col gap-0.5">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <p className="text-small text-muted">
                    <FlagLead code={row.route.country} />
                    {words.country(row.route.country)}
                  </p>
                  {/* Each member's button says it too, so here it is only for the eye. */}
                  {shared !== undefined && (
                    <span aria-hidden="true">
                      <RouteStatusChip status={shared} words={words} />
                    </span>
                  )}
                </div>
                <p className="font-medium break-words">{row.route.title}</p>
              </div>
              <div
                className={`-mx-2 grid gap-1 ${shared === undefined ? 'grid-cols-[repeat(auto-fill,minmax(min(13rem,100%),1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(min(10.5rem,100%),1fr))]'}`}
              >
                {principals.map((principalId) => {
                  const result = row.results.find((each) => each.principalId === principalId);
                  // Holds the member's place, so the rows of a kind read in the same columns.
                  if (result === undefined) return <span key={principalId} />;
                  const pressed = chosen && selection?.principalId === principalId;
                  const total = totalShort(result, words);
                  return (
                    <button
                      key={principalId}
                      type="button"
                      aria-pressed={pressed}
                      onClick={() => {
                        onSelect({ routeId: row.routeId, principalId });
                      }}
                      className={`flex min-h-touch min-w-0 rounded-control px-2 text-left hover:bg-soft ${shared === undefined ? 'flex-wrap content-start items-baseline gap-x-3 gap-y-1 py-2' : 'flex-col py-1'} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${pressed ? 'ring-2 ring-primary' : ''}`}
                    >
                      <span className="sr-only">
                        {t('results.openCell', {
                          route: row.route.title,
                          name: name(principalId),
                        })}
                      </span>
                      <span aria-hidden="true" className="max-w-full text-small break-words">
                        {name(principalId)}
                      </span>
                      {/* Under the name and the cost, though read before the cost. */}
                      {shared === undefined ? (
                        <span className="order-last basis-full">
                          <RouteStatusChip status={result.status} words={words} />
                        </span>
                      ) : (
                        <span className="sr-only">{t('results.status', { status: shared })}</span>
                      )}
                      {total !== null && (
                        <span
                          className={`text-small text-muted tabular-nums ${shared === undefined ? 'ml-auto' : ''}`}
                        >
                          {total}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          );
        }}
      </RouteGroups>
    </section>
  );
}

function RouteStatusChip({
  status,
  words,
}: Pick<RowsProps, 'words'> & { readonly status: RouteResult['status'] }) {
  return <StatusChip tone={statusTones[status]} label={words.t('results.status', { status })} />;
}

/**
 * The results on a phone: a card per route, under where it stands, with who has each status; the
 * chosen card opens its detail right under it, so the list never loses its place.
 */
export function RouteCards({
  rows,
  search,
  linkedCountry,
  openedRouteId,
  selection,
  onSelect,
  name,
  words,
  detail,
}: RowsProps & { readonly detail: ReactNode }) {
  const { t } = words;
  return (
    <section aria-label={t('results.listLabel')} className="flex flex-col gap-3">
      <RouteGroups
        rows={rows}
        search={search}
        linkedCountry={linkedCountry}
        openedRouteId={openedRouteId}
        selection={selection}
        words={words}
        classes={cardClasses}
      >
        {(row, chosen) => (
          <>
            <button
              type="button"
              aria-expanded={chosen}
              onClick={() => {
                const first = row.results[0];
                onSelect(
                  chosen || first === undefined
                    ? null
                    : { routeId: row.routeId, principalId: first.principalId },
                );
              }}
              className="flex min-h-touch flex-col items-start gap-2 rounded-control text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="text-small text-muted">
                <FlagLead code={row.route.country} />
                {words.country(row.route.country)}
              </span>
              <span className="font-medium break-words">{row.route.title}</span>
              <span className="flex flex-col gap-1">
                {resultsByStatus(row.results).map(({ status, principalIds }) => (
                  <span key={status} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <RouteStatusChip status={status} words={words} />
                    <span className="min-w-0 text-small break-words">
                      {words.list(principalIds.map(name))}
                    </span>
                  </span>
                ))}
              </span>
              {!chosen && <span className="text-small text-primary">{t('results.details')}</span>}
            </button>
            {chosen && <div className="border-t border-line pt-3">{detail}</div>}
          </>
        )}
      </RouteGroups>
    </section>
  );
}
