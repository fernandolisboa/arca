import { describe, expect, it } from 'vitest';
import { renderThemesCss } from '../scripts/themes-css.js';
import { axes, illustrations } from '../src/theme/index.js';

const css = renderThemesCss();

/** The declarations of the first rule whose selector list starts with `selector`. */
function rule(selector: string): string {
  const start = css.indexOf(selector);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(css.indexOf('{', start), css.indexOf('}', start));
}

const kebab = (key: string) => key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const drawingTokens = Object.keys(illustrations.paper.light).map((key) =>
  key.startsWith('area') ? `--arca-${kebab(key)}:` : `--arca-il-${kebab(key)}:`,
);
const highContrastTokens = [
  '--arca-il-line:',
  '--arca-area-family:',
  '--arca-area-destinations:',
  '--arca-area-plan:',
  '--arca-area-vault:',
];

describe('themes.css', () => {
  it('matches the theme data; run `pnpm --filter @arca/ui themes` after changing it', async () => {
    await expect(css).toMatchFileSnapshot('../src/themes.css');
  });

  it('gives the drawings every token at the root', () => {
    for (const token of drawingTokens) expect(rule(':root {'), token).toContain(token);
  });

  describe.each(axes.theme.values)('%s', (theme) => {
    const on = (mode: string) => `[data-theme="${theme}"][data-mode="${mode}"]`;

    it.each(['light', 'dark'])('gives the drawings every token in %s mode', (mode) => {
      for (const token of drawingTokens)
        expect(rule(`${on(mode)}${mode === 'light' ? ',' : ' {'}`), token).toContain(token);
    });

    it.each(['light', 'dark'])('sets the outline and accents with high contrast in %s', (mode) => {
      const block = rule(`${on(mode)}[data-contrast="high"]`);
      for (const token of highContrastTokens) expect(block, token).toContain(token);
    });
  });
});
