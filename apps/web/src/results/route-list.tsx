import { StatusChip, cardClass } from '@arca/ui';
import { type ReactNode, useId } from 'react';
import { FlagLead } from '../country-flag.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { type RouteRow, type Selection, resultsAnchor, rowGroups } from './group.js';
import { totalShort } from './route-detail.js';
import { statusTones } from './status-tone.js';

interface RowsProps {
  readonly rows: readonly RouteRow[];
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

/**
 * The results on a wide screen: a route per row, under where it stands, its title across the list
 * and each member as principal below it, with their status and total cost. The members wrap onto
 * more lines instead of running out of view, and keep the same places from row to row. A member
 * opens that route for them in the panel beside the list.
 */
export function RouteList({
  rows,
  principals,
  selection,
  onSelect,
  name,
  words,
}: RowsProps & { readonly principals: readonly string[] }) {
  const { t } = words;
  const headingId = useId();
  const anchorOf = anchors(rows);
  return (
    <section aria-label={t('results.tableCaption')} className={`${cardClass} flex flex-col`}>
      {rowGroups(rows).map((group) => (
        <div key={group.standing} className="border-b border-line last:border-b-0">
          <h4
            id={`${headingId}-${group.standing}`}
            className="border-b border-line px-3 pt-4 pb-2 text-small font-medium"
          >
            {t('results.standing', { standing: group.standing, n: group.rows.length })}
          </h4>
          <ul aria-labelledby={`${headingId}-${group.standing}`}>
            {group.rows.map((row) => {
              const chosen = selection?.routeId === row.routeId;
              return (
                <li
                  key={row.routeId}
                  id={anchorOf.get(row.routeId)}
                  className={`flex scroll-mt-24 flex-col gap-1 border-b border-line p-3 last:border-b-0 ${chosen ? 'bg-soft' : ''}`}
                >
                  <p className="flex flex-col gap-0.5">
                    <span className="text-small text-muted">
                      <FlagLead code={row.route.country} />
                      {words.country(row.route.country)}
                    </span>
                    <span className="font-medium break-words">{row.route.title}</span>
                  </p>
                  <div className="-mx-2 grid grid-cols-[repeat(auto-fill,minmax(min(11rem,100%),1fr))] gap-1">
                    {principals.map((principalId) => {
                      const result = row.results.find((each) => each.principalId === principalId);
                      // Holds the member's place, so every row reads in the same columns.
                      if (result === undefined) return <span key={principalId} />;
                      const pressed = chosen && selection.principalId === principalId;
                      const total = totalShort(result, words);
                      return (
                        <button
                          key={principalId}
                          type="button"
                          aria-pressed={pressed}
                          onClick={() => {
                            onSelect({ routeId: row.routeId, principalId });
                          }}
                          className={`flex min-h-touch min-w-0 flex-col items-start gap-1 rounded-control p-2 text-left hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${pressed ? 'ring-2 ring-primary' : ''}`}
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
                          <StatusChip
                            tone={statusTones[result.status]}
                            label={t('results.status', { status: result.status })}
                          />
                          {total !== null && (
                            <span className="text-small text-muted tabular-nums">{total}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * The results on a phone: a card per route, under where it stands, with each member's status; the
 * chosen card opens its detail right under it, so the list never loses its place.
 */
export function RouteCards({
  rows,
  selection,
  onSelect,
  name,
  words,
  detail,
}: RowsProps & { readonly detail: ReactNode }) {
  const { t } = words;
  const headingId = useId();
  const anchorOf = anchors(rows);
  return (
    <section aria-label={t('results.tableCaption')} className="flex flex-col gap-6">
      {rowGroups(rows).map((group) => (
        <div key={group.standing} className="flex flex-col gap-3">
          <h4 id={`${headingId}-${group.standing}`} className="text-small font-medium">
            {t('results.standing', { standing: group.standing, n: group.rows.length })}
          </h4>
          <ul aria-labelledby={`${headingId}-${group.standing}`} className="flex flex-col gap-3">
            {group.rows.map((row) => {
              const chosen = selection?.routeId === row.routeId;
              return (
                <li
                  key={row.routeId}
                  id={anchorOf.get(row.routeId)}
                  className={`${cardClass} flex scroll-mt-24 flex-col gap-3 p-4`}
                >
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
                      {row.results.map((result) => (
                        <span
                          key={result.principalId}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <span className="text-small">{name(result.principalId)}</span>
                          <StatusChip
                            tone={statusTones[result.status]}
                            label={t('results.status', { status: result.status })}
                          />
                        </span>
                      ))}
                    </span>
                    {!chosen && (
                      <span className="text-small text-primary">{t('results.details')}</span>
                    )}
                  </button>
                  {chosen && <div className="border-t border-line pt-3">{detail}</div>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
