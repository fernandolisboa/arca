import type { ReactNode } from 'react';
import { Icon } from '../icon.js';

export interface SourceLineProps {
  /** The source's address. Only `https:` is shown; the visible host comes from it. */
  readonly href: string;
  /** A calendar date, `YYYY-MM-DD`, with no time or time zone. */
  readonly verifiedOn: string;
  readonly locale: string;
  /** The sentence, with `{host}` and `{date}` where the link and the date go. */
  readonly message: string;
}

const calendarDate = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Formats a calendar date for the locale without a time-zone shift: the date is built and formatted
 * in UTC, so 2026-01-01 reads as that day wherever the device is. A date that does not exist, such
 * as 2026-02-30, is shown as written instead of rolling over to another day.
 */
export function formatCalendarDate(value: string, locale: string): string {
  const match = calendarDate.exec(value);
  if (match === null) return value;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeZone: 'UTC' }).format(date);
}

function secureUrl(href: string): URL | null {
  try {
    const url = new URL(href);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** "Fonte: host · verificado em date", under any requirement, fee, threshold or deadline. */
export function SourceLine({ href, verifiedOn, locale, message }: SourceLineProps) {
  const url = secureUrl(href);
  if (url === null) return null;
  const slots: Record<string, ReactNode> = {
    host: (
      <a
        key="host"
        href={url.href}
        rel="noopener noreferrer"
        className="underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {url.hostname}
      </a>
    ),
    date: (
      <time key="date" dateTime={verifiedOn}>
        {formatCalendarDate(verifiedOn, locale)}
      </time>
    ),
  };
  // Odd parts of the split are placeholder names; even parts are the message's own text.
  const parts = message.split(/\{(host|date)\}/);
  return (
    <p className="text-caption text-muted">
      {parts.map((part, index) => (index % 2 === 1 ? slots[part] : part))}
    </p>
  );
}

export interface SourceChipProps {
  /** The source's address. Only `https:` is shown; the chip names its host unless labelled. */
  readonly href: string;
  /** The source's title: the link's tooltip, and read after the host by screen readers. */
  readonly title?: string;
  /** Shown instead of the host where the host already stands beside the chip. */
  readonly label?: string | undefined;
}

/**
 * An official source as a chip that names the page's host and links to it. The host is what the
 * data holds for certain, so the chip never guesses a publisher's name. The date goes beside it.
 */
export function SourceChip({ href, title, label }: SourceChipProps) {
  const url = secureUrl(href);
  if (url === null) return null;
  return (
    <a
      href={url.href}
      rel="noopener noreferrer"
      title={title}
      className="relative inline-flex min-h-8 items-center gap-1 rounded-chip bg-soft px-2.5 py-1 text-caption font-medium text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {label ?? url.hostname}
      {label !== undefined && <span className="sr-only">, {url.hostname}</span>}
      {title !== undefined && <span className="sr-only">, {title}</span>}
      <Icon name="external" size={12} />
    </a>
  );
}

export interface ListedSource {
  readonly url: string;
  readonly title?: string;
  readonly verifiedAt: string;
}

/** One page of a host: the citations that point at it and the days it was read. */
export interface SourcePage {
  readonly url: string;
  readonly titles: readonly string[];
  readonly dates: readonly string[];
}

/** A host's pages, those read on the same days together, so a date is written once for them. */
export interface SourceHost {
  readonly host: string;
  readonly runs: readonly {
    readonly dates: readonly string[];
    readonly pages: readonly SourcePage[];
  }[];
}

interface PageReads {
  readonly titles: Set<string>;
  readonly dates: Set<string>;
}

/** The `https:` sources by host, each distinct address once with every title and date it came with. */
export function groupSources(sources: readonly ListedSource[]): readonly SourceHost[] {
  const hosts = new Map<string, Map<string, PageReads>>();
  for (const source of sources) {
    const url = secureUrl(source.url);
    if (url === null) continue;
    const pages = hosts.get(url.hostname) ?? new Map<string, PageReads>();
    hosts.set(url.hostname, pages);
    const page: PageReads = pages.get(url.href) ?? { titles: new Set(), dates: new Set() };
    pages.set(url.href, page);
    if (source.title !== undefined) page.titles.add(source.title);
    page.dates.add(source.verifiedAt);
  }
  return [...hosts].map(([host, pages]) => {
    const runs = new Map<string, { dates: string[]; pages: SourcePage[] }>();
    for (const [url, { titles, dates }] of pages) {
      const sorted = [...dates].toSorted();
      const key = sorted.join();
      const run = runs.get(key) ?? { dates: sorted, pages: [] };
      runs.set(key, run);
      run.pages.push({ url, titles: [...titles], dates: sorted });
    }
    return { host, runs: [...runs.values()] };
  });
}

/** Calendar dates as the locale lists them, each marked up as a date. */
function CalendarDates({
  dates,
  locale,
}: {
  readonly dates: readonly string[];
  readonly locale: string;
}) {
  const written = dates.map((date) => formatCalendarDate(date, locale));
  const list = new Intl.ListFormat(locale, { type: 'conjunction' });
  let next = 0;
  return list.formatToParts(written).map((part) => {
    if (part.type !== 'element') return part.value;
    const date = dates[next++];
    return (
      <time key={date} dateTime={date}>
        {part.value}
      </time>
    );
  });
}

export interface SourceGroupsProps {
  readonly sources: readonly ListedSource[];
  readonly locale: string;
  /** The list's name for screen readers. */
  readonly label: string;
  /** The sentence about the days, with `{date}` where they go. */
  readonly message: string;
  /** The name of the nth page of a host that has more than one. */
  readonly pageLabel: (n: number) => string;
}

/**
 * Official sources grouped by host: a host with one page is its chip; with more, the host is
 * written once and each page is a numbered chip. Every page is followed by the days it was read,
 * so no source and no date is dropped and no line repeats.
 */
export function SourceGroups({ sources, locale, label, message, pageLabel }: SourceGroupsProps) {
  const hosts = groupSources(sources);
  if (hosts.length === 0) return null;
  const [before, after] = message.split('{date}');
  return (
    <ul aria-label={label} className="flex flex-col gap-1">
      {hosts.map(({ host, runs }) => {
        const pages = runs.flatMap((run) => run.pages);
        const numbered = pages.length > 1;
        return (
          <li
            key={host}
            className={`flex min-w-0 gap-x-2 gap-y-1 ${runs.length > 1 ? 'flex-col items-start' : 'flex-wrap items-center'}`}
          >
            {numbered && (
              <span className="text-caption font-medium [overflow-wrap:anywhere]">{host}</span>
            )}
            {runs.map((run) => (
              // A run's pages stay with its days, so a wrap never puts a page beside another's.
              <span
                key={run.dates.join()}
                className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
              >
                {run.pages.map((page) => (
                  <SourceChip
                    key={page.url}
                    href={page.url}
                    label={numbered ? pageLabel(pages.indexOf(page) + 1) : undefined}
                    {...(page.titles.length === 0 ? {} : { title: page.titles.join('; ') })}
                  />
                ))}
                <span className="text-caption text-muted">
                  {before}
                  <CalendarDates dates={run.dates} locale={locale} />
                  {after}
                </span>
              </span>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
