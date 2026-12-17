import type { ReactNode } from 'react';
import { Spot, type SpotName } from '../illustrations/spot.js';

export interface PageHeaderProps {
  readonly title: string;
  /** The id the page's landmark is labelled by. */
  readonly titleId: string;
  /** The label of the navigation area the page belongs to, above the title; none outside the areas. */
  readonly areaLabel?: string | undefined;
  readonly lead?: string | undefined;
  /** The area's spot illustration, at the trailing edge on a wide screen. */
  readonly spot?: SpotName | undefined;
  /** Controls for the whole screen, beside the title. */
  readonly actions?: ReactNode;
  /** The id of the block that holds the words, such as the one a screen hint returns focus to. */
  readonly introId?: string | undefined;
  /** A plain title at the title step, for the short forms of a narrow page. */
  readonly compact?: boolean;
}

/** The top of a page (spec 0006, Page header); only the drawing moves in, so the words read at once. */
export function PageHeader({
  title,
  titleId,
  areaLabel,
  lead,
  spot,
  actions,
  introId,
  compact = false,
}: PageHeaderProps) {
  return (
    <header
      className={`flex flex-col sm:flex-row sm:items-start ${compact ? 'gap-3' : 'gap-4 sm:gap-6'}`}
    >
      <div
        id={introId}
        tabIndex={introId === undefined ? undefined : -1}
        className="flex min-w-0 flex-1 flex-col gap-2 outline-none"
      >
        {areaLabel !== undefined && (
          <p className="text-small font-semibold tracking-wide text-accent uppercase">
            {areaLabel}
          </p>
        )}
        <h2
          id={titleId}
          className={
            compact
              ? 'font-display text-title'
              : 'font-display text-page-title tracking-tight text-balance break-words hyphens-auto sm:text-display'
          }
        >
          {title}
        </h2>
        {lead !== undefined && (
          <p className={compact ? 'max-w-prose text-muted' : 'max-w-prose text-muted sm:text-lead'}>
            {lead}
          </p>
        )}
      </div>
      {actions !== undefined && <div className="shrink-0">{actions}</div>}
      {spot !== undefined && <Spot name={spot} className="hidden animate-rise md:block" />}
    </header>
  );
}
