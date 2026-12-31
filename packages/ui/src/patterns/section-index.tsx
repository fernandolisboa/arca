import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { axes } from '../theme/ids.js';
import { ScrollRow } from './scroll-row.js';

export interface SectionIndexEntry {
  /** The id of the section's element on the page; its heading takes focus after a jump. */
  readonly id: string;
  readonly label: string;
  /** A small number beside the label, such as how many items the section holds. */
  readonly count?: number;
  /** What the number means, read by screen readers in place of the bare number. */
  readonly countLabel?: string;
}

export interface SectionIndexProps {
  /** The navigation's name, such as "Seções da lista". */
  readonly label: string;
  readonly entries: readonly SectionIndexEntry[];
}

/**
 * The id of the section in view: the first, in page order, that crosses a band near the top of
 * the screen. The one the person picked wins while it stays in the band, since two may sit side
 * by side. A page scrolled to its end marks the last, since a short one may never reach the band.
 * Without an observer (a test, an old browser) it stays on the first.
 */
function useSectionInView(ids: readonly string[]): [string | undefined, (id: string) => void] {
  const [current, setCurrent] = useState<string | undefined>(ids[0]);
  const pickedRef = useRef<string>(undefined);
  const key = ids.join('\n');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    // The ids come from `key`, so a new array with the same ids keeps the observer.
    const ordered = key.split('\n');
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const { id } = entry.target;
          if (entry.isIntersecting) visible.add(id);
          // A pick ends once its section has been in the band and left it.
          else if (visible.delete(id) && id === pickedRef.current) pickedRef.current = undefined;
        }
        const first =
          pickedRef.current !== undefined && visible.has(pickedRef.current)
            ? pickedRef.current
            : ordered.find((id) => visible.has(id));
        if (first !== undefined && !atEnd()) setCurrent(first);
      },
      { rootMargin: '-15% 0px -65% 0px' },
    );
    for (const id of ordered) {
      const element = document.getElementById(id);
      if (element !== null) observer.observe(element);
    }
    const onScroll = () => {
      const last = ordered.at(-1);
      if (atEnd() && last !== undefined) setCurrent(last);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [key]);
  const pick = (id: string) => {
    pickedRef.current = id;
    setCurrent(id);
  };
  return [current, pick];
}

function atEnd(): boolean {
  const root = document.documentElement;
  return window.scrollY > 0 && window.innerHeight + window.scrollY >= root.scrollHeight - 2;
}

function motionOff(): boolean {
  return (
    document.documentElement.getAttribute(axes.motion.attribute) === 'off' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Moves to a section and puts focus on its heading, so a keyboard or screen reader continues from
 * there. The heading takes focus without scrolling again, after the scroll has started.
 */
function jumpTo(id: string) {
  const section = document.getElementById(id);
  if (section === null) return;
  section.scrollIntoView({ behavior: motionOff() ? 'auto' : 'smooth', block: 'start' });
  const heading = section.querySelector<HTMLElement>('h1, h2, h3, h4, h5, h6');
  if (heading === null) return;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}

/** Room for the focus ring at the ends of the phone's row; the wide screen's column needs none. */
const rowFrame = '-mx-1 lg:mx-0';

/**
 * The sections of a long page as links, marking the one in view (`aria-current="location"`): a
 * column beside the page on a wide screen, a row that scrolls sideways above it on a phone. Each
 * section on the page needs `scroll-mt-*` so the sticky shell does not cover its heading. Each
 * link is positioned, so its hidden count stays inside the row's scroll instead of widening the page.
 */
export function SectionIndex({ label, entries }: SectionIndexProps) {
  const [current, pick] = useSectionInView(entries.map((entry) => entry.id));
  const onClick = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    // A modified click keeps the browser's own behaviour, such as opening a new tab.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    pick(id);
    jumpTo(id);
  };
  return (
    <nav aria-label={label}>
      <ScrollRow
        current={current}
        frameClassName={rowFrame}
        className="flex gap-2 overflow-x-auto px-1 py-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:p-0"
      >
        {entries.map((entry) => {
          const active = entry.id === current;
          return (
            <li key={entry.id} className="shrink-0 lg:shrink">
              <a
                href={`#${entry.id}`}
                aria-current={active ? 'location' : undefined}
                onClick={(event) => {
                  onClick(event, entry.id);
                }}
                className={`relative flex min-h-11 items-center justify-between gap-3 rounded-chip border px-3 py-2 text-small whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:rounded-control lg:border-transparent lg:whitespace-normal ${
                  active
                    ? 'border-primary bg-soft font-semibold text-ink'
                    : 'border-line text-muted hover:bg-soft hover:text-ink'
                }`}
              >
                <span>{entry.label}</span>
                {entry.count !== undefined && (
                  <span className="text-caption tabular-nums">
                    <span aria-hidden="true">{entry.count}</span>
                    {entry.countLabel !== undefined && (
                      <span className="sr-only">{entry.countLabel}</span>
                    )}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ScrollRow>
    </nav>
  );
}
