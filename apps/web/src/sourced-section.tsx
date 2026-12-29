import { cardClass, type ListedSource } from '@arca/ui';
import { GroupedSources } from './grouped-sources.js';
import type { KnowledgeWords } from './knowledge/words.js';
import type { ReactNode } from 'react';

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
      <ol className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {items.map((item) => (
          <li key={item.id} className={`${cardClass} flex min-w-0 flex-col gap-2 p-5`}>
            {item.overline !== undefined && (
              <p className="text-caption text-muted">{item.overline}</p>
            )}
            <p className="font-semibold">{item.title}</p>
            <p className="text-small">{item.body}</p>
            <div className="mt-auto pt-2">
              <GroupedSources sources={item.sources} words={words} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
