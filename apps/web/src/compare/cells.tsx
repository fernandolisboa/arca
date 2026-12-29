import { StarRating, buttonClass } from '@arca/ui';
import type { ReactNode } from 'react';
import { type Edit, ratingEdit } from './edits.js';
import type { CompareWords, Criterion } from './words.js';

export const stickyCell = 'sticky left-0 z-10 bg-surface';

/** The first column's content width, from the table's `--place-width`. */
export const placeWidth = 'w-(--place-width)';
/**
 * The final score's column. It stays beside the country while the criteria scroll under both, but
 * only in a box with room left for a criterion: a container query, so it follows the text size.
 * 42rem is the country column (15rem), this one and one criterion; 1.5rem is the cell's padding.
 */
export const stickyTotalCell =
  'bg-surface @min-[42rem]:sticky @min-[42rem]:left-[calc(var(--place-width)+1.5rem)] @min-[42rem]:z-10 @min-[42rem]:group-data-scrolled/table:shadow-[8px_0_8px_-6px_color-mix(in_srgb,var(--color-ink)_35%,transparent)]';
/** An opened row's content: held in view, and no wider than what shows, however far it scrolled. */
export const shownInTable = 'sticky left-3 w-[calc(100cqw-1.5rem)] max-w-5xl';

/**
 * A ranked row's header: the place drawn by CSS beside the name, read once as "1º lugar …".
 * `toggle` sits before them and `below` goes under the name.
 */
export function PlaceHeader({
  rank,
  rankLabel,
  className = '',
  indented = false,
  toggle,
  below,
  children,
}: {
  readonly rank: number | null;
  readonly rankLabel: string;
  readonly className?: string;
  /** A region under its country, set in from it. */
  readonly indented?: boolean;
  readonly toggle?: ReactNode;
  readonly below?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <th scope="row" className={`${stickyCell} px-3 py-2 text-left font-medium ${className}`}>
      <span className={`flex items-center gap-2 ${placeWidth} ${indented ? 'pl-5' : ''}`}>
        {toggle}
        {rank !== null && (
          <span
            aria-hidden="true"
            data-rank={rank}
            className={`w-6 shrink-0 tabular-nums before:content-[attr(data-rank)] ${rank === 1 ? 'text-primary' : 'text-muted'}`}
          />
        )}
        <span className="min-w-0 break-words">
          {rank !== null && <span className="sr-only">{rankLabel} </span>}
          {children}
          {below}
        </span>
      </span>
    </th>
  );
}

/** Takes a country out of the ranking, from its row or card. */
export function HideButton({
  country,
  change,
  words,
}: {
  readonly country: string;
  readonly change: (edit: Edit) => void;
  readonly words: CompareWords;
}) {
  const { t } = words;
  return (
    <button
      type="button"
      className={buttonClass('quiet')}
      aria-label={t('compare.hideLabel', { country: words.country(country) })}
      onClick={() => {
        change({ kind: 'hide', country });
      }}
    >
      {t('compare.hide')}
    </button>
  );
}

/** A country's or region's total out of 10 and how much of the weight it rests on. */
export function TotalCell({
  total,
  coverage,
  words,
}: {
  readonly total: string | null;
  readonly coverage: number;
  readonly words: CompareWords;
}) {
  const { t } = words;
  const shown = total === null ? null : words.decimal(total);
  return (
    <td className={`${stickyTotalCell} px-3 py-2 whitespace-nowrap`}>
      {shown === null ? (
        <span className="text-small text-muted">{t('compare.noTotal')}</span>
      ) : (
        <span className="flex flex-col">
          <span className="font-display text-lead tabular-nums">
            <span aria-hidden="true">{shown}</span>
            <span className="sr-only">{t('compare.totalLabel', { total: shown })}</span>
          </span>
          <span className="text-caption text-muted">
            {t('compare.coverage', { coverage: String(coverage) })}
          </span>
        </span>
      )}
    </td>
  );
}

/** The person's stars for one criterion in one country or region, kept under its code. */
export function StarCell({
  criterion,
  place,
  placeName,
  rating,
  suggested,
  change,
  words,
}: {
  readonly criterion: Criterion;
  readonly place: string;
  readonly placeName: string;
  readonly rating: number | undefined;
  readonly suggested: number | undefined;
  readonly change: (edit: Edit) => void;
  readonly words: CompareWords;
}) {
  const { t } = words;
  const label = words.label(criterion);
  const rate = (stars: number | undefined) => {
    change(ratingEdit(criterion.id, place, stars));
  };
  return (
    <StarRating
      compact
      legend={t('compare.ratingFor', { criterion: label, country: placeName })}
      caption={t('compare.rating')}
      value={rating}
      onChange={rate}
      onClear={() => {
        rate(undefined);
      }}
      starLabel={(n) => t('compare.star', { n })}
      clearLabel={t('compare.clearStarsFor', { criterion: label, country: placeName })}
      suggested={suggested}
    />
  );
}
