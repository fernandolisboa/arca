import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MapScene, type MapStopState } from '../src/illustrations/map-scene.js';
import { SeaScene } from '../src/illustrations/sea-scene.js';
import { Spot, spotNames } from '../src/illustrations/spot.js';
import { EmptyState } from '../src/patterns/empty-state.js';
import { PageHeader } from '../src/patterns/page-header.js';

/** The text a screen reader could reach: every text node outside tags. */
const text = (html: string) =>
  [...html.matchAll(/>([^<]*)</g)]
    .map((match) => match[1])
    .join('')
    .trim();

function stopsOf(states: readonly MapStopState[]) {
  return states.map((state, index) => ({ id: `stop-${String(index)}`, state }));
}

const drawings = [
  ...spotNames.map((name) => [`the ${name} spot`, <Spot key={name} name={name} />] as const),
  ['the sea scene', <SeaScene key="sea" />] as const,
  ['the map scene', <MapScene key="map" stops={stopsOf(['done', 'current', 'later'])} />] as const,
];

describe.each(drawings)('%s', (_name, drawing) => {
  const html = renderToStaticMarkup(drawing);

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
    for (const colour of colours) expect(colour).toMatch(/^(il-|area-|band(-|$)|none$)/);
    expect(html).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});

describe('MapScene', () => {
  const html = (states: readonly MapStopState[]) =>
    renderToStaticMarkup(<MapScene stops={stopsOf(states)} />);
  const count = (markup: string, pattern: RegExp) => [...markup.matchAll(pattern)].length;

  it('draws one island per stop and the ark only on the current one', () => {
    const markup = html(['done', 'current', 'later']);
    expect(count(markup, /data-stop="/g)).toBe(3);
    expect(count(markup, /animate-bob/g)).toBe(1);
    expect(markup).toMatch(/data-stop="current"[^]*animate-bob/);
  });

  it('draws the sailed legs whole at rest and dots the legs ahead', () => {
    expect(count(html(['done', 'current', 'later']), /data-leg="sailed"/g)).toBe(1);
    expect(count(html(['done', 'done', 'current']), /data-leg="sailed"/g)).toBe(2);
    expect(count(html(['current', 'later', 'later']), /data-leg="sailed"/g)).toBe(0);
    expect(html(['done', 'current', 'later'])).toMatch(/stroke-dasharray="1"[^>]*animate-draw/);
  });

  it('widens with the number of stops, keeping each island the same size', () => {
    expect(html(['current', 'later'])).toMatch(/viewBox="0 0 800 /);
    expect(html(['done', 'done', 'current', 'later'])).toMatch(/viewBox="0 0 1600 /);
  });
});

describe('night sky', () => {
  const scenes = (night: boolean) => [
    renderToStaticMarkup(<SeaScene night={night} />),
    renderToStaticMarkup(<MapScene stops={stopsOf(['done', 'current', 'later'])} night={night} />),
    renderToStaticMarkup(<Spot name="ark" night={night} />),
  ];

  it('shows the moon and stars at night only, and they never move', () => {
    for (const markup of scenes(true)) {
      expect(markup).toContain('data-sky="night"');
      expect(/<g data-sky="night">.*?<\/g><\/g>/.exec(markup)?.[0]).not.toContain('animate');
    }
    for (const markup of scenes(false)) expect(markup).not.toContain('data-sky');
  });

  it('takes the sun away', () => {
    expect(renderToStaticMarkup(<SeaScene night />)).not.toContain('r="38" class="fill-il-light"');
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

const header = {
  titleId: 'page-title',
  introId: 'page-intro',
  area: 'Plano',
  title: 'Saída do país',
  lead: 'O que resolver ao deixar o país.',
  action: 'Imprimir',
  bareId: 'settings-title',
  bareTitle: 'Configurações',
};

describe('PageHeader', () => {
  const full = renderToStaticMarkup(
    <PageHeader
      titleId={header.titleId}
      introId={header.introId}
      areaLabel={header.area}
      title={header.title}
      lead={header.lead}
      spot="logbook"
      actions={<button type="button">{header.action}</button>}
    />,
  );

  it('reads the area, the title and the lead in that order, with one second-level title', () => {
    expect(text(full)).toBe(`${header.area}${header.title}${header.lead}${header.action}`);
    expect(full.match(/<h2 /g)).toHaveLength(1);
    expect(full).toContain(`<h2 id="${header.titleId}"`);
    expect(full).toContain(`<div id="${header.introId}" tabindex="-1"`);
  });

  it('adds no Tab stop of its own: only the screen-wide controls are reached by Tab', () => {
    expect(full.match(/tabindex="(?!-1)/g)).toBeNull();
    expect(full.match(/<(a|button|input|select|textarea)\b/g)).toEqual(['<button']);
  });

  it('sets the title at the display step from 640 px and the page-title step below', () => {
    expect(full).toMatch(/<h2[^>]*class="[^"]*text-page-title[^"]*sm:text-display/);
  });

  it('shows the drawing only on a wide screen and moves only the drawing', () => {
    expect(full).toMatch(/<svg[^>]*data-spot="logbook"[^>]*class="[^"]*hidden[^"]*md:block/);
    expect(full).not.toMatch(/<(header|div|h2|p)[^>]*animate-/);
  });

  it('leaves out the area and the drawing for a page outside the areas', () => {
    const bare = renderToStaticMarkup(
      <PageHeader titleId={header.bareId} title={header.bareTitle} />,
    );
    expect(text(bare)).toBe(header.bareTitle);
    expect(bare).not.toContain('<svg');
    expect(bare).not.toContain('tabindex');
  });
});

describe('PageHeader, compact', () => {
  const compact = renderToStaticMarkup(
    <PageHeader titleId={header.bareId} title={header.title} lead={header.lead} compact />,
  );

  it('keeps the plain title step for a narrow page', () => {
    expect(compact).toMatch(/<h2[^>]*class="font-display text-title"/);
    expect(compact).not.toContain('text-display');
    expect(text(compact)).toBe(`${header.title}${header.lead}`);
  });
});
