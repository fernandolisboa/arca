import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(import.meta.dirname, '../src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.tsx') ? [path] : [];
  });
}

/** The element whose opening tag holds the text at `index`: the nearest `<Name` before it. */
function enclosingTag(text: string, index: number): string | undefined {
  const before = text.slice(0, index);
  const tags = [...before.matchAll(/<([A-Za-z][\w.]*)/g)];
  return tags.at(-1)?.[1];
}

describe('the text-link style', () => {
  // Spec 0006, Actions and links: links go to another page; an action in place is a quiet button.
  it('is never put on a button or a disclosure toggle', () => {
    const misused = sourceFiles(src).flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return [...text.matchAll(/\btextLinkClass\b/g)]
        .map((match) => ({ tag: enclosingTag(text, match.index), at: match.index }))
        .filter(({ tag }) => tag !== undefined && /^(button|summary)$|Button$/.test(tag))
        .map(
          ({ tag, at }) =>
            `${relative(src, file)}:${text.slice(0, at).split('\n').length} <${tag}>`,
        );
    });
    expect(misused).toEqual([]);
  });
});
