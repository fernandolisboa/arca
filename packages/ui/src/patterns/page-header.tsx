import type { ReactNode } from 'react';
import { Spot, type SpotName } from '../illustrations/spot.js';

export interface PageHeaderProps {
  readonly title: string;
  /** The id the page's landmark is labelled by. */
  readonly titleId: string;
  /** The navigation area the page belongs to, shown above the title; none outside the areas. */
  readonly area?: string | undefined;
  readonly lead?: string | undefined;
  /** The area's spot illustration, at the trailing edge on a wide screen. */
  readonly spot?: SpotName | undefined;
  /** Controls for the whole screen, beside the title. */
  readonly actions?: ReactNode;
  /** Props for the block that holds the words, such as the id a screen hint returns focus to. */
  readonly introId?: string | undefined;
}

/**
 * The top of a page (spec 0006, Page header): the area it belongs to, the title at the display
 * step, the lead, and the area's drawing at the trailing edge. On a phone the drawing is left out,
 * so the title keeps the width; only the drawing moves in, so the words are readable at once.
 */
export function PageHeader({
  title,
  titleId,
  area,
  lead,
  spot,
  actions,
  introId,
}: PageHeaderProps) {
  return (
    <header className="flex items-start gap-4 sm:gap-6">
      <div
        id={introId}
        tabIndex={introId === undefined ? undefined : -1}
        className="flex min-w-0 flex-1 flex-col gap-2 outline-none"
      >
        {area !== undefined && (
          <p className="text-small font-semibold tracking-wide text-accent uppercase">{area}</p>
        )}
        <h2
          id={titleId}
          className="font-display text-page-title tracking-tight text-balance break-words hyphens-auto sm:text-display"
        >
          {title}
        </h2>
        {lead !== undefined && <p className="max-w-prose text-muted sm:text-lead">{lead}</p>}
      </div>
      {actions !== undefined && <div className="shrink-0">{actions}</div>}
      {spot !== undefined && (
        <Spot name={spot} className="hidden size-24 animate-rise md:block lg:size-28" />
      )}
    </header>
  );
}
