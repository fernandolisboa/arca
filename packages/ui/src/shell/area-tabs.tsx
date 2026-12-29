import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icon.js';
import { NavLink, hasPages, type NavArea, type ShellLink } from './nav.js';

interface AreaTabsProps {
  readonly area: NavArea | undefined;
  /** The accessible name of the row from the area's name, such as "Páginas de Plano". */
  readonly label: (area: string) => string;
  readonly link: ShellLink;
  /** Where the row shows: below 768 px, from 768 px, or both, as `display` classes. */
  readonly className: string;
  readonly inert: boolean;
}

/** What a scrolling row shows of its content: how far it is scrolled, its width and its content's. */
export interface RowView {
  readonly scrollLeft: number;
  readonly clientWidth: number;
  readonly scrollWidth: number;
}

/** Which edges hide tabs. A pixel of slack absorbs the fractions a zoomed page scrolls by. */
export function hiddenTabs({ scrollLeft, clientWidth, scrollWidth }: RowView): {
  readonly start: boolean;
  readonly end: boolean;
} {
  return { start: scrollLeft > 1, end: scrollLeft + clientWidth < scrollWidth - 1 };
}

/** The scroll that puts a tab in the middle of the row; the browser clamps it at both ends. */
export function centeredScroll(
  tab: { readonly left: number; readonly width: number },
  rowWidth: number,
): number {
  return tab.left - (rowWidth - tab.width) / 2;
}

const edges = {
  start: 'left-0 justify-start bg-linear-to-r pl-1',
  end: 'right-0 justify-end bg-linear-to-l pr-1',
} as const;

/** A fade with an arrow over the edge that hides more tabs; the row under it still takes the touch. */
function MoreTabs({ edge }: { readonly edge: keyof typeof edges }) {
  return (
    <span
      aria-hidden="true"
      data-more-tabs={edge}
      className={`pointer-events-none absolute inset-y-0 flex w-12 items-center from-surface from-40% to-transparent text-muted ${edges[edge]}`}
    >
      <span className={edge === 'start' ? 'rotate-180' : ''}>
        <Icon name="chevron" size={16} />
      </span>
    </span>
  );
}

/**
 * The pages of the current area as a row at the top of the content (ADR-0047), for the layouts whose
 * menu shows only the areas. It scrolls sideways when the row is wider than the screen, starting
 * with the page on screen in view; an area with one page has no row.
 */
export function AreaTabs({ area, label, link, className, inert }: AreaTabsProps) {
  const rowRef = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useState({ start: false, end: false });
  const current = area?.pages.find((page) => page.current !== false)?.id;

  useEffect(() => {
    const row = rowRef.current;
    if (row === null) return;
    const update = () => {
      const next = hiddenTabs(row);
      setHidden((now) => (now.start === next.start && now.end === next.end ? now : next));
    };
    // The observer also reports once on its own, after the router restored the scroll it had saved.
    const observer = new ResizeObserver(() => {
      const tab = row.querySelector<HTMLElement>('[aria-current]');
      if (tab !== null) {
        const { left, width } = tab.getBoundingClientRect();
        const start = left - row.getBoundingClientRect().left + row.scrollLeft;
        row.scrollLeft = centeredScroll({ left: start, width }, row.clientWidth);
      }
      update();
    });
    observer.observe(row);
    // A web font that arrives late widens the tabs, not the row.
    if (row.firstElementChild !== null) observer.observe(row.firstElementChild);
    row.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      row.removeEventListener('scroll', update);
    };
  }, [current]);

  if (area === undefined || !hasPages(area)) return null;
  return (
    <div className={`${className} relative border-b border-line bg-surface`}>
      <nav
        ref={rowRef}
        aria-label={label(area.label)}
        inert={inert}
        data-area-tabs=""
        className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]"
      >
        <ul className="flex w-max min-w-full gap-1 px-2 sm:px-4 lg:px-6">
          {area.pages.map((page) => (
            <li key={page.id} className="flex">
              <NavLink item={page} link={link} place="tabs" shape="tab" />
            </li>
          ))}
        </ul>
      </nav>
      {hidden.start && <MoreTabs edge="start" />}
      {hidden.end && <MoreTabs edge="end" />}
    </div>
  );
}
