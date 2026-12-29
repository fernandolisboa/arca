import { Icon, buttonClass, cardClass } from '@arca/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { type ScrollEdges, sameEdges, scrollEdges } from './scroll-edges.js';
import type { CompareWords } from './words.js';

const noEdges: ScrollEdges = { overflows: false, before: false, after: false };

/** The width the pinned columns take; the final score's is pinned only where there is room. */
function pinnedWidth(scroller: HTMLElement): number {
  return [...scroller.querySelectorAll<HTMLElement>('thead th')]
    .filter((cell) => getComputedStyle(cell).position === 'sticky')
    .reduce((width, cell) => width + cell.offsetWidth, 0);
}

const actionClass = `${buttonClass('quiet')} aria-disabled:cursor-not-allowed aria-disabled:opacity-60`;

/**
 * The table's sideways scroll, said out loud: while criteria are out of view, buttons above the
 * table move to them and a shade marks the edge they are past. The country and, with room, the
 * final score stay put (their cells are sticky).
 */
export function TableScroller({
  words,
  children,
}: {
  readonly words: CompareWords;
  readonly children: ReactNode;
}) {
  const { t } = words;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState(noEdges);
  useEffect(() => {
    const element = scrollerRef.current;
    if (element === null) return undefined;
    const measure = () => {
      // Keeps a control that gets focus from being brought into view under the pinned columns;
      // set here because their width depends on the text size.
      element.style.scrollPaddingLeft = `${String(pinnedWidth(element))}px`;
      const next = scrollEdges(element);
      setEdges((current) => (sameEdges(current, next) ? current : next));
    };
    // The box and the table inside it: a new column or row changes what is out of view.
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    if (element.firstElementChild !== null) sizes.observe(element.firstElementChild);
    element.addEventListener('scroll', measure, { passive: true });
    return () => {
      sizes.disconnect();
      element.removeEventListener('scroll', measure);
    };
  }, []);
  /** By a screenful of criteria: what the box shows past the pinned columns. */
  const pageSideways = (direction: 1 | -1) => {
    const element = scrollerRef.current;
    if (element === null) return;
    element.scrollBy({ left: direction * (element.clientWidth - pinnedWidth(element)) });
  };
  return (
    <div className="flex flex-col gap-2">
      {edges.overflows && (
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={actionClass}
            aria-disabled={!edges.before}
            onClick={() => {
              if (edges.before) pageSideways(-1);
            }}
          >
            <Icon name="back" size={16} />
            {t('compare.scrollBack')}
          </button>
          <button
            type="button"
            className={actionClass}
            aria-disabled={!edges.after}
            onClick={() => {
              if (edges.after) pageSideways(1);
            }}
          >
            {t('compare.scrollForward')}
            <Icon name="chevron" size={16} />
          </button>
        </div>
      )}
      <div className={`${cardClass} relative`}>
        <div
          ref={scrollerRef}
          role="region"
          aria-label={t('compare.tableRegion')}
          // A box that scrolls must be reachable by keyboard; one that does not is not a stop.
          {...(edges.overflows ? { tabIndex: 0 } : {})}
          data-scrolled={edges.before || undefined}
          className="group/table relative @container overflow-x-auto [--place-width:15rem] scroll-smooth rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:scroll-auto"
        >
          {children}
        </div>
        {edges.after && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-20 w-12 rounded-r-card bg-linear-to-l from-ink/15 to-transparent"
          />
        )}
      </div>
    </div>
  );
}
