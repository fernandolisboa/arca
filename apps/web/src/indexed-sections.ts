import type { SectionIndexEntry } from '@arca/ui';

/** A section and the group it belongs to, such as a country or a track, for a section index. */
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
