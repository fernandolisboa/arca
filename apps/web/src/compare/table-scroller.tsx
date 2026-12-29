import { Icon, buttonClass, cardClass } from '@arca/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { type ScrollEdges, scrollEdges } from './scroll-edges.js';
import type { CompareWords } from './words.js';

const noEdges: ScrollEdges = { overflows: false, before: false, after: false };

/**
 * The table's sideways scroll, said out loud: while criteria are out of view, buttons above the
 * table move to them and a shade marks the edge they are past. The country and final score stay
 * put (their cells are sticky), and a focused control is never left under them.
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
      const next = scrollEdges(element);
      setEdges((current) =>
        current.overflows === next.overflows &&
        current.before === next.before &&
        current.after === next.after
          ? current
          : next,
      );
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
  /** A screenful of criteria: what the box shows past the fixed columns. */
  const move = (direction: 1 | -1) => {
    const element = scrollerRef.current;
    if (element === null) return;
    const fixed = [...element.querySelectorAll<HTMLElement>('thead [data-fixed]')].reduce(
      (width, cell) => width + cell.offsetWidth,
      0,
    );
    element.scrollBy({ left: direction * (element.clientWidth - fixed) });
  };
  return (
    <div className="flex flex-col gap-2">
      {edges.overflows && (
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={buttonClass('quiet')}
            disabled={!edges.before}
            onClick={() => {
              move(-1);
            }}
          >
            <Icon name="back" size={16} />
            {t('compare.scrollBack')}
          </button>
          <button
            type="button"
            className={buttonClass('quiet')}
            disabled={!edges.after}
            onClick={() => {
              move(1);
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
          className="group/table relative @container scroll-pl-[30rem] overflow-x-auto scroll-smooth rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:scroll-auto"
        >
          {children}
        </div>
        {edges.after && (
          <span
            aria-hidden="true"
            data-testid="more-criteria"
            className="pointer-events-none absolute inset-y-0 right-0 z-20 w-12 rounded-r-card bg-linear-to-l from-ink/15 to-transparent"
          />
        )}
      </div>
    </div>
  );
}
