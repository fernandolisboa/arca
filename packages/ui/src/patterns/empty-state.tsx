import { type ReactNode, useId } from 'react';
import { Spot, type SpotName } from '../illustrations/spot.js';
import { cardClass } from './card.js';

export interface EmptyStateProps {
  readonly spot: SpotName;
  readonly title: string;
  /** One sentence: what goes here. */
  readonly body: string;
  /** The primary action that fills the list: a button, or a link styled as one. */
  readonly action?: ReactNode;
  /** The title's level under the heading it sits beneath; defaults to 3. */
  readonly headingLevel?: 2 | 3 | 4;
}

/**
 * An empty list (spec 0006, Shared patterns): a spot illustration, a title, one sentence and the
 * action that fills it. On a phone it stacks; wider, the drawing sits beside the words, so the
 * card fills its row instead of leaving half of it blank. Only the drawing moves in, so the words
 * are readable, and measurable, from the first frame.
 */
export function EmptyState({ spot, title, body, action, headingLevel = 3 }: EmptyStateProps) {
  const titleId = useId();
  const Heading = `h${String(headingLevel)}` as 'h2' | 'h3' | 'h4';
  return (
    <section
      aria-labelledby={titleId}
      className={`${cardClass} grid justify-items-center gap-4 p-6 text-center sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:justify-items-start sm:gap-6 sm:text-left lg:gap-10 lg:px-10`}
    >
      <Spot name={spot} className="size-24 animate-rise sm:size-28 lg:size-36" />
      <div className="flex min-w-0 flex-col items-center gap-3 sm:items-start">
        <Heading
          id={titleId}
          className={`font-display break-words ${headingLevel === 4 ? 'text-lead' : 'text-title'}`}
        >
          {title}
        </Heading>
        <p className="max-w-prose text-muted">{body}</p>
        {action}
      </div>
    </section>
  );
}
