import type { DestinationComparison } from '@arca/api-contract/client';
import { Bar, Icon, StatusChip, cardClass, buttonClass } from '@arca/ui';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { FlagLead } from '../country-flag.js';
import { textLinkClass } from '../forms/text-link.js';
import { resultsAnchor } from '../results/group.js';
import { statusTones } from '../results/status-tone.js';
import { CriterionLine } from './criterion-lines.js';
import type { Edit, Preferences } from './edits.js';
import { RegionList } from './regions.js';
import type { CompareWords, ComparedCountry, Criterion } from './words.js';

/**
 * One country of the comparison: its place, total and coverage as the API computed them, the
 * person's best route status there, and each criterion's score with what it comes from.
 */
export function CountryCard({
  country,
  row,
  criteria,
  preferences,
  change,
  words,
}: {
  readonly country: ComparedCountry;
  /** Its place in the list, counted from 0, for the bar's staggered growth. */
  readonly row: number;
  readonly criteria: DestinationComparison['criteria'];
  readonly preferences: Preferences;
  readonly change: (edit: Edit) => void;
  readonly words: CompareWords;
}) {
  const { t } = words;
  const nameId = useId();
  const detailsId = useId();
  const [open, setOpen] = useState(false);
  const name = words.country(country.country);
  const scores = new Map(country.scores.map((score) => [score.criterion, score]));
  // The weights the person just chose decide what is listed; the scores catch up with the API.
  const weightOf = (criterion: Criterion) => preferences.weights[criterion.id] ?? criterion.weight;
  const counted = criteria.filter((criterion) => weightOf(criterion) > 0);
  const total = country.total === null ? null : words.decimal(country.total);
  return (
    <li>
      <article aria-labelledby={nameId} className={`${cardClass} flex flex-col gap-1 px-4 py-2.5`}>
        <div className="flex items-baseline gap-3">
          {country.rank !== null && (
            <span
              aria-hidden="true"
              className={`font-display text-lead tabular-nums ${country.rank === 1 ? 'text-primary' : 'text-muted'}`}
            >
              {country.rank}
            </span>
          )}
          <h4 id={nameId} className="min-w-0 flex-1 font-display text-lead break-words">
            {country.rank !== null && (
              <span className="sr-only">{t('compare.place', { rank: String(country.rank) })} </span>
            )}
            <FlagLead code={country.country} />
            {name}
          </h4>
          {total === null ? (
            <span className="text-small text-muted">{t('compare.noTotal')}</span>
          ) : (
            <span className="shrink-0 font-display text-lead tabular-nums">
              <span aria-hidden="true">
                {total}
                <span className="ml-1 font-sans text-small text-muted">{t('compare.outOf')}</span>
              </span>
              <span className="sr-only">{t('compare.totalLabel', { total })}</span>
            </span>
          )}
        </div>
        {country.total !== null && (
          <Bar ratio={Number(country.total) / 10} lead={country.rank === 1} row={row} />
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {country.routeStatus !== null && (
            <StatusChip
              tone={statusTones[country.routeStatus]}
              label={t('results.status', { status: country.routeStatus })}
            />
          )}
          <span className="text-caption text-muted">
            {t('compare.coverage', { coverage: String(country.coverage) })}
            {country.regions.length > 0 && (
              <> · {t('compare.regions.count', { n: country.regions.length })}</>
            )}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Link
            to="/family/results"
            hash={resultsAnchor(country.country)}
            className={textLinkClass}
          >
            {t('compare.routes')}
          </Link>
          <button
            type="button"
            className={`${buttonClass('quiet')} text-small`}
            aria-label={t('compare.detailsLabel', { criteria: counted.length, country: name })}
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => {
              setOpen(!open);
            }}
          >
            {t('compare.details', { criteria: counted.length })}
            <span
              data-open={open || undefined}
              className="inline-flex transition-transform duration-(--arca-duration-base) ease-out data-open:rotate-90"
            >
              <Icon name="chevron" size={16} />
            </span>
          </button>
        </div>
        <div id={detailsId} hidden={!open} className="flex flex-col gap-2">
          {open && (
            <>
              {counted.length > 0 && (
                <ul className="flex flex-col divide-y divide-line border-t border-line">
                  {counted.map((criterion) => (
                    <CriterionLine
                      key={criterion.id}
                      criterion={criterion}
                      weight={weightOf(criterion)}
                      score={scores.get(criterion.id)}
                      rating={preferences.ratings[criterion.id]?.[country.country]}
                      place={country.country}
                      placeName={name}
                      change={change}
                      words={words}
                    />
                  ))}
                </ul>
              )}
              {counted.length < criteria.length && (
                <p className="text-small text-muted">{t('compare.zeroLeftOut')}</p>
              )}
              {country.regions.length > 0 && (
                <RegionList
                  country={country}
                  criteria={counted}
                  weightOf={weightOf}
                  preferences={preferences}
                  change={change}
                  words={words}
                />
              )}
              <button
                type="button"
                className={buttonClass('quiet')}
                aria-label={t('compare.hideLabel', { country: name })}
                onClick={() => {
                  change({ kind: 'hide', country: country.country });
                }}
              >
                {t('compare.hide')}
              </button>
            </>
          )}
        </div>
      </article>
    </li>
  );
}
