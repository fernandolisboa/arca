import { cardClass, type ListedSource, type SectionIndexEntry } from '@arca/ui';
import { GroupedSources } from './grouped-sources.js';
import type { KnowledgeWords } from './knowledge/words.js';
import type { ReactNode } from 'react';

/** A group of sections, such as a country's or a track's, as a section index lists them. */
export interface IndexedSection {
  readonly id: string;
  /** The group's name, shown before the section's only when the page has more than one group. */
  readonly group: string;
  readonly section: string;
  readonly count: number;
  readonly countLabel: string;
}

export function indexEntries(
  sections: readonly IndexedSection[],
  withGroup: (group: string, section: string) => string,
): readonly SectionIndexEntry[] {
  const grouped = new Set(sections.map(({ group }) => group)).size > 1;
  return sections.map(({ id, group, section, count, countLabel }) => ({
    id,
    label: grouped ? withGroup(group, section) : section,
    count,
    countLabel,
  }));
}

export interface SourcedItem {
  readonly id: string;
  /** A short line over the title, such as the step's number. */
  readonly overline?: string;
  readonly title: string;
  readonly body: string;
  readonly sources: readonly ListedSource[];
}

/**
 * One section of a long page of reviewed items (ADR-0038, ADR-0041): a heading a section index
 * jumps to, then a card per item with its official sources. The cards fill the width.
 */
export function SourcedSection({
  id,
  heading,
  countLabel,
  items,
  words,
}: {
  /** The section's id on the page, which its index entry links to. */
  readonly id: string;
  readonly heading: ReactNode;
  readonly countLabel: string;
  readonly items: readonly SourcedItem[];
  readonly words: KnowledgeWords;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-24 flex-col gap-3">
      <h4
        id={`${id}-title`}
        className="flex flex-wrap items-baseline gap-x-2 font-display text-title"
      >
        {heading}
        <span className="font-sans text-caption font-normal text-muted">{countLabel}</span>
      </h4>
      {/* A wrapping row whose cards grow, so the last one never sits alone beside a void. */}
      <ol className="flex flex-wrap gap-4">
        {items.map((item) => (
          <li
            key={item.id}
            className={`${cardClass} flex min-w-0 grow basis-full flex-col gap-2 p-5 md:basis-[calc(50%-0.5rem)] 2xl:basis-[calc(33.333%-0.667rem)]`}
          >
            {item.overline !== undefined && (
              <p className="text-caption text-muted">{item.overline}</p>
            )}
            <p className="font-semibold">{item.title}</p>
            <p className="max-w-prose text-small">{item.body}</p>
            <div className="mt-auto pt-2">
              <GroupedSources sources={item.sources} words={words} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
