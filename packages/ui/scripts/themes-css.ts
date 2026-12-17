import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  type FontRole,
  type IllustrationPalette,
  type ResolvedMode,
  type ThemeId,
  axes,
  fontFaces,
  fontPairs,
  highContrast,
  illustrationHighContrast,
  illustrations,
  illustrationWithHighContrast,
  mark,
  motion,
  palettes,
  radii,
  shadows,
  textSizes,
  withHighContrast,
} from '../src/theme/index.js';

/** Custom properties are prefixed so Tailwind's `@theme` names can point at them. */
const prefix = '--arca-';

const kebab = (key: string) => key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

type Declarations = Readonly<Record<string, string>>;

function block(selector: string, declarations: Declarations, indent = ''): string {
  const body = Object.entries(declarations)
    .map(([name, value]) => `${indent}  ${name}: ${value};`)
    .join('\n');
  return `${indent}${selector} {\n${body}\n${indent}}`;
}

function prefixed(values: Readonly<Record<string, string>>, group = ''): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`${prefix}${group}${kebab(key)}`, value]),
  );
}

/** The drawings' tokens: `--arca-il-*`, and the area accents as `--arca-area-*`. */
function illustrationDeclarations(illustration: IllustrationPalette): Declarations {
  const { areaFamily, areaDestinations, areaPlan, areaVault, ...drawing } = illustration;
  return {
    ...prefixed({ ...drawing }, 'il-'),
    ...prefixed({ areaFamily, areaDestinations, areaPlan, areaVault }),
  };
}

function paletteDeclarations(theme: ThemeId, mode: ResolvedMode): Declarations {
  return {
    'color-scheme': mode,
    ...prefixed({ ...palettes[theme][mode] }),
    ...prefixed({ ...mark[mode] }, 'mark-'),
    ...illustrationDeclarations(illustrations[theme][mode]),
  };
}

function highContrastDeclarations(theme: ThemeId, mode: ResolvedMode): Declarations {
  const palette = withHighContrast(palettes[theme][mode], highContrast[theme][mode]);
  const { muted, line, second, primary, accent, okInk, warnInk, dangerInk } = palette;
  const { line: ilLine, ...areas } = illustrationHighContrastFor(theme, mode, palette.ink);
  return {
    ...prefixed({ muted, line, second, primary, accent, okInk, warnInk, dangerInk }),
    ...prefixed({ line: ilLine }, 'il-'),
    ...prefixed(areas),
  };
}

function illustrationHighContrastFor(theme: ThemeId, mode: ResolvedMode, ink: string) {
  const { line, areaFamily, areaDestinations, areaPlan, areaVault } = illustrationWithHighContrast(
    illustrations[theme][mode],
    illustrationHighContrast[theme][mode],
    ink,
  );
  return { line, areaFamily, areaDestinations, areaPlan, areaVault };
}

const stack = (role: FontRole) => `'${role.family}', ${role.fallback}`;

function fontDeclarations(id: keyof typeof fontPairs): Declarations {
  const { display, body, numeric } = fontPairs[id];
  return prefixed({
    fontDisplay: stack(display),
    fontDisplayWeight: String(display.weight),
    fontBody: stack(body),
    fontBodyWeight: String(body.weight),
    fontNumeric: stack(numeric),
    fontNumericWeight: String(numeric.weight),
  });
}

const motionOff = prefixed({
  durationFast: '0ms',
  durationBase: '0ms',
  durationSlow: '0ms',
  staggerStep: '0ms',
});

const require = createRequire(import.meta.url);
const subsets = ['latin', 'latin-ext'] as const;

function packageJson(name: string, file: string): unknown {
  return JSON.parse(readFileSync(require.resolve(`${name}/${file}`), 'utf8'));
}

/**
 * The `@font-face` rules of every face (spec 0006, R2 and R4): latin and latin-ext only, each with
 * the `unicode-range` its package's unicode.json gives, so a browser fetches latin-ext only for a
 * page that needs it. A family that ships a single subset has no range, so its one file serves
 * every page. Vite emits the files as hashed assets.
 */
function fontFaceRules(): string[] {
  return fontFaces().flatMap(({ family, source, weight }) => {
    const ranges = packageJson(source.package, 'unicode.json') as Record<string, string>;
    const metadata = packageJson(source.package, 'metadata.json') as {
      subsets: readonly string[];
      variable?: { wght?: { min: string; max: string } };
    };
    const wght = metadata.variable?.wght;
    if (source.kind === 'variable' && wght === undefined) {
      throw new Error(`${source.package} has no wght axis`);
    }
    const shipped = subsets.filter((subset) => metadata.subsets.includes(subset));
    if (!shipped.includes('latin')) throw new Error(`${source.package} has no latin subset`);
    const singleSubset = metadata.subsets.length === 1;
    return shipped.map((subset) => {
      const range = ranges[subset];
      if (range === undefined && !singleSubset) {
        throw new Error(`${source.package} has no ${subset} range`);
      }
      const file =
        source.kind === 'variable'
          ? `${source.id}-${subset}-wght-normal.woff2`
          : `${source.id}-${subset}-${String(weight)}-normal.woff2`;
      require.resolve(`${source.package}/files/${file}`);
      return block('@font-face', {
        'font-family': `'${family}'`,
        'font-style': 'normal',
        'font-display': 'swap',
        'font-weight': wght === undefined ? String(weight) : `${wght.min} ${wght.max}`,
        // Relative to src/themes.css: Vite resolves relative url() paths, not package names.
        src: `url('../node_modules/${source.package}/files/${file}') format('woff2')`,
        ...(range === undefined ? {} : { 'unicode-range': range }),
      });
    });
  });
}

const attr = (axis: keyof typeof axes, value: string) => `[${axes[axis].attribute}="${value}"]`;

/**
 * The whole of `themes.css` (spec 0006, R2), from the theme data. `:root` carries the defaults so a
 * bare `<html>` has every token; attribute blocks override them.
 */
export function renderThemesCss(): string {
  const defaults = {
    theme: axes.theme.default,
    mode: axes.mode.default,
    font: axes.font.default,
    corners: axes.corners.default,
  };
  const parts: string[] = [
    '/* Generated from packages/ui/src/theme by `pnpm --filter @arca/ui themes`. Do not edit. */',
    ...fontFaceRules(),
    block(':root', {
      ...paletteDeclarations(defaults.theme, defaults.mode),
      ...fontDeclarations(defaults.font),
      ...prefixed({ ...radii[defaults.corners] }, 'radius-'),
      ...prefixed({ ...shadows }, 'shadow-'),
      ...prefixed({ ...motion }),
    }),
  ];

  for (const theme of axes.theme.values) {
    const light = paletteDeclarations(theme, 'light');
    const dark = paletteDeclarations(theme, 'dark');
    const on = (mode: string) => `${attr('theme', theme)}${attr('mode', mode)}`;
    const high = attr('contrast', 'high');
    parts.push(
      block(`${on('light')},\n${on('system')}`, light),
      block(on('dark'), dark),
      `@media (prefers-color-scheme: dark) {\n${block(on('system'), dark, '  ')}\n}`,
      block(
        `${on('light')}${high},\n${on('system')}${high}`,
        highContrastDeclarations(theme, 'light'),
      ),
      block(`${on('dark')}${high}`, highContrastDeclarations(theme, 'dark')),
      `@media (prefers-color-scheme: dark) {\n${block(
        `${on('system')}${high}`,
        highContrastDeclarations(theme, 'dark'),
        '  ',
      )}\n}`,
    );
  }

  for (const font of axes.font.values)
    parts.push(block(attr('font', font), fontDeclarations(font)));
  for (const corners of axes.corners.values) {
    parts.push(block(attr('corners', corners), prefixed({ ...radii[corners] }, 'radius-')));
  }
  for (const size of axes.textSize.values) {
    parts.push(block(attr('textSize', size), { 'font-size': textSizes[size] }));
  }
  parts.push(
    block(attr('motion', 'off'), motionOff),
    `@media (prefers-reduced-motion: reduce) {\n${block(':root,\n  [data-motion]', motionOff, '  ')}\n}`,
  );
  return `${parts.join('\n\n')}\n`;
}
