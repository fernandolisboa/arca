import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Spot, spotNames } from '../src/illustrations/spot.js';
import { EmptyState } from '../src/patterns/empty-state.js';

/** The text a screen reader could reach: every text node outside tags. */
const text = (html: string) =>
  [...html.matchAll(/>([^<]*)</g)]
    .map((match) => match[1])
    .join('')
    .trim();

describe.each(spotNames)('the %s spot', (name) => {
  const html = renderToStaticMarkup(<Spot name={name} />);

  it('is decorative: hidden from screen readers, never focusable, with no words', () => {
    expect(html).toMatch(/^<svg[^>]*aria-hidden="true"/);
    expect(html).toMatch(/^<svg[^>]*focusable="false"/);
    expect(html).not.toMatch(/<(text|title|desc|a)\b|tabindex/);
    expect(text(html)).toBe('');
  });

  it('asks the network for nothing', () => {
    expect(html).not.toMatch(/\b(href|src)=|url\((?!#)/);
  });

  it('takes its colours from the illustration tokens only', () => {
    const classes = [...html.matchAll(/class="([^"]*)"/g)].flatMap((match) =>
      (match[1] ?? '').split(' '),
    );
    const colours = classes.flatMap((name) => /^(?:fill|stroke)-(.+)$/.exec(name)?.slice(1) ?? []);
    expect(colours.length).toBeGreaterThan(0);
    for (const colour of colours) expect(colour).toMatch(/^(il-|area-|none$)/);
    expect(html).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});

describe('Spot', () => {
  it('gives each drawing its own clip, so two on a page do not share an id', () => {
    const html = renderToStaticMarkup(
      <>
        <Spot name="chest" />
        <Spot name="chest" />
      </>,
    );
    const ids = [...html.matchAll(/<clipPath id="([^"]+)"/g)].map((match) => match[1]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});

const words = {
  title: 'Nenhum relatório ainda',
  body: 'O relatório junta o relato e as regras em estratégias.',
  action: 'Abrir o relato',
  bareTitle: 'Vazio',
  bareBody: 'Nada aqui.',
};

describe('EmptyState', () => {
  const html = renderToStaticMarkup(
    <EmptyState
      spot="logbook"
      title={words.title}
      body={words.body}
      action={<a href="/family/intake">{words.action}</a>}
      headingLevel={4}
    />,
  );

  it('names its region by the title and reads title, sentence and action, not the drawing', () => {
    const labelledBy = /<section aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`<h4 id="${labelledBy ?? ''}"`);
    expect(text(html)).toBe(
      'Nenhum relatório aindaO relatório junta o relato e as regras em estratégias.Abrir o relato',
    );
    expect(html).toContain('data-spot="logbook"');
    expect(html).toContain('<a href="/family/intake">');
  });

  it('moves only the drawing in, so the words never fade', () => {
    expect(html).toMatch(/<svg[^>]*class="[^"]*animate-rise/);
    expect(html).not.toMatch(/<(section|div|h4|p)[^>]*animate-/);
  });

  it('defaults to a third-level title and works without an action', () => {
    const bare = renderToStaticMarkup(
      <EmptyState spot="chest" title={words.bareTitle} body={words.bareBody} />,
    );
    expect(bare).toMatch(/<h3 id=/);
    expect(text(bare)).toBe('VazioNada aqui.');
  });
});
