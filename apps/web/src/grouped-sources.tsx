import { type ListedSource, SourceGroups } from '@arca/ui';
import type { KnowledgeWords } from './knowledge/words.js';

/** An item's official pages grouped by host (rule 1), in the screen's language. */
export function GroupedSources({
  sources,
  words,
}: {
  readonly sources: readonly ListedSource[];
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  return (
    <SourceGroups
      sources={sources}
      locale={words.language}
      label={t('sources.label')}
      // The placeholder goes back in, so the list puts the dates in its place.
      message={t('sources.verified', { date: '{date}' })}
      pageLabel={(n) => t('sources.page', { n })}
    />
  );
}
