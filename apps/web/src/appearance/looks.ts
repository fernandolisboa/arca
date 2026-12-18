import type { AxisValue } from '@arca/ui/theme/ids';
import type { Preferences, ResolvedPreferences } from './preferences.js';

/** The five axes a look sets; every other axis is the person's own (spec 0006, Looks). */
export const lookAxes = ['theme', 'font', 'corners', 'navWide', 'homeStyle'] as const;
type LookAxis = (typeof lookAxes)[number];
type LookValues = { readonly [A in LookAxis]: AxisValue<A> };

/** The three looks ("Visuais prontos", ADR-0047), one per prototyped direction. */
export const looks = {
  logbook: {
    theme: 'notebook',
    font: 'retro',
    corners: 'square',
    navWide: 'side',
    homeStyle: 'logbook',
  },
  map: { theme: 'serene', font: 'expressive', corners: 'round', navWide: 'top', homeStyle: 'map' },
  dashboard: {
    theme: 'paper',
    font: 'clean',
    corners: 'soft',
    navWide: 'top',
    homeStyle: 'dashboard',
  },
} as const satisfies Record<string, LookValues>;

export type LookId = keyof typeof looks;
export const lookIds = Object.keys(looks) as LookId[];

/** The preferences after applying a look: its five values, every other choice kept as it was. */
export function applyLook(preferences: Preferences, look: LookId): Preferences {
  return { ...preferences, ...looks[look] };
}

/** The look whose five values all match what is in use, or `undefined` for "Personalizado". */
export function lookInUse(resolved: ResolvedPreferences): LookId | undefined {
  return lookIds.find((id) => lookAxes.every((axis) => resolved[axis] === looks[id][axis]));
}
