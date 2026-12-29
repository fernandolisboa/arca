import { describe, expect, it } from 'vitest';
import { indexEntries, type IndexedSection } from '../src/indexed-sections.js';

const section = (id: string, group: string): IndexedSection => ({
  id,
  group,
  section: id,
  count: 2,
  countLabel: '2 itens',
});

const withGroup = (group: string, name: string) => `${group}: ${name}`;

describe('indexEntries', () => {
  it.each([
    ['one group', [section('a', 'Um'), section('b', 'Um')], ['a', 'b']],
    ['two groups', [section('a', 'Um'), section('b', 'Dois')], ['Um: a', 'Dois: b']],
  ])('names the group only when there is more than one: %s', (_, sections, labels) => {
    expect(indexEntries(sections, withGroup).map(({ label }) => label)).toEqual(labels);
  });
});
