/**
 * The thirteen appearance axes, their identifiers and built-in defaults (spec 0006, Defaults): the
 * Diário de bordo look with the fixed bottom dock on phones. This module imports nothing, so the
 * boot script and the build config can use it without React or CSS.
 */
export const axes = {
  theme: {
    attribute: 'data-theme',
    values: ['paper', 'notebook', 'serene', 'panel'],
    default: 'notebook',
  },
  mode: { attribute: 'data-mode', values: ['light', 'dark', 'system'], default: 'light' },
  font: {
    attribute: 'data-font',
    values: [
      'clean',
      'retro',
      'expressive',
      'editorial',
      'elegant',
      'geometric',
      'friendly',
      'readable',
      'dyslexic',
      'technical',
    ],
    default: 'retro',
  },
  corners: { attribute: 'data-corners', values: ['soft', 'square', 'round'], default: 'square' },
  navWide: {
    attribute: 'data-nav-wide',
    values: ['top', 'menu', 'side', 'floating-dock'],
    default: 'side',
  },
  navNarrow: {
    attribute: 'data-nav-narrow',
    values: ['menu', 'fixed-dock', 'floating-dock'],
    default: 'fixed-dock',
  },
  dockEdge: { attribute: 'data-dock-edge', values: ['bottom', 'left', 'right'], default: 'bottom' },
  navCollapse: {
    attribute: 'data-nav-collapse',
    values: ['expanded', 'collapsed'],
    default: 'expanded',
  },
  navAutoHide: { attribute: 'data-nav-auto-hide', values: ['off', 'on'], default: 'off' },
  textSize: {
    attribute: 'data-text-size',
    values: ['75', '90', '100', '112', '125', '150'],
    default: '100',
  },
  contrast: { attribute: 'data-contrast', values: ['standard', 'high'], default: 'standard' },
  motion: { attribute: 'data-motion', values: ['on', 'off'], default: 'on' },
  homeStyle: {
    attribute: 'data-home',
    values: ['logbook', 'map', 'dashboard'],
    default: 'logbook',
  },
} as const;

export type Axes = typeof axes;
export type AxisName = keyof Axes;
export type AxisValue<A extends AxisName> = Axes[A]['values'][number];

export type ThemeId = AxisValue<'theme'>;
export type FontPairId = AxisValue<'font'>;
export type CornersId = AxisValue<'corners'>;
export type TextSizeId = AxisValue<'textSize'>;
/** The mode a palette is drawn for; `system` resolves to one of these. */
export type ResolvedMode = Exclude<AxisValue<'mode'>, 'system'>;

export const axisNames = Object.keys(axes) as AxisName[];
