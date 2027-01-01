import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../icon.js';

/** What a scrolling row shows of its content: how far it is scrolled, its width and its content's. */
export interface RowView {
  readonly scrollLeft: number;
  readonly clientWidth: number;
  readonly scrollWidth: number;
}

export interface HiddenEdges {
  readonly start: boolean;
  readonly end: boolean;
}

/** Which edges hide content. A pixel of slack absorbs the fractions a zoomed page scrolls by. */
export function hiddenEdges({ scrollLeft, clientWidth, scrollWidth }: RowView): HiddenEdges {
  return { start: scrollLeft > 1, end: scrollLeft + clientWidth < scrollWidth - 1 };
}

/** The scroll that puts an item in the middle of the row; the browser clamps it at both ends. */
export function centeredScroll(
  item: { readonly left: number; readonly width: number },
  rowWidth: number,
): number {
  return item.left - (rowWidth - item.width) / 2;
}

/**
 * The edges of a sideways row that hide content, keeping its current item or selected tab in view
 * whenever `current` changes.
 */
export function useHiddenEdges(
  rowRef: RefObject<HTMLElement | null>,
  current: string | undefined,
): HiddenEdges {
  const [hidden, setHidden] = useState<HiddenEdges>({ start: false, end: false });
  const update = useCallback(() => {
    const row = rowRef.current;
    if (row === null) return;
    const next = hiddenEdges(row);
    setHidden((now) => (now.start === next.start && now.end === next.end ? now : next));
  }, [rowRef]);
  // Items added or removed change what is hidden without resizing the row.
  useEffect(update);
  useEffect(() => {
    const row = rowRef.current;
    if (row === null) return undefined;
    // The observer also reports once on its own, after the router restored the scroll it had saved.
    const observer = new ResizeObserver(() => {
      const item = row.querySelector<HTMLElement>('[aria-current], [aria-selected="true"]');
      if (item !== null) {
        const { left, width } = item.getBoundingClientRect();
        const start = left - row.getBoundingClientRect().left + row.scrollLeft;
        row.scrollLeft = centeredScroll({ left: start, width }, row.clientWidth);
      }
      update();
    });
    observer.observe(row);
    // A web font that arrives late widens the items, not the row.
    for (const child of row.children) observer.observe(child);
    row.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      row.removeEventListener('scroll', update);
    };
  }, [rowRef, current, update]);
  return hidden;
}

const edges = {
  start: 'left-0 justify-start bg-linear-to-r pl-1',
  end: 'right-0 justify-end bg-linear-to-l pr-1',
} as const;

/** A fade with an arrow over the edge that hides more; the row under it still takes the touch. */
export function MoreEdge({
  edge,
  fadeClass,
}: {
  readonly edge: keyof typeof edges;
  /** The `from-*` colour of the ground the row sits on. */
  readonly fadeClass: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-more-edge={edge}
      className={`pointer-events-none absolute inset-y-0 flex w-12 items-center from-40% to-transparent text-muted ${fadeClass} ${edges[edge]}`}
    >
      <span className={edge === 'start' ? 'rotate-180' : ''}>
        <Icon name="chevron" size={16} />
      </span>
    </span>
  );
}

/**
 * A list on one line that scrolls sideways, saying so at each edge that hides items. `className`
 * styles the list, which must scroll (`overflow-x-auto`). The fades cover the frame around it, so
 * a horizontal margin goes in `frameClassName`: on the list, it would draw items past the arrows.
 */
export function ScrollRow({
  current,
  className,
  frameClassName = '',
  fadeClass = 'from-bg',
  children,
}: {
  /** The id of the `aria-current` item, brought into view when it changes. */
  readonly current?: string | undefined;
  readonly className: string;
  readonly frameClassName?: string;
  readonly fadeClass?: string;
  readonly children: ReactNode;
}) {
  const rowRef = useRef<HTMLUListElement>(null);
  const hidden = useHiddenEdges(rowRef, current);
  return (
    <div className={`relative min-w-0 ${frameClassName}`}>
      <ul ref={rowRef} className={`scroll-px-12 [scrollbar-width:none] ${className}`}>
        {children}
      </ul>
      {hidden.start && <MoreEdge edge="start" fadeClass={fadeClass} />}
      {hidden.end && <MoreEdge edge="end" fadeClass={fadeClass} />}
    </div>
  );
}
