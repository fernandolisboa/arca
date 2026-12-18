import { axes, axisNames } from '@arca/ui/theme/ids';
import { describe, expect, it } from 'vitest';
import { applyLook, lookAxes, lookIds, lookInUse, looks } from '../src/appearance/looks.js';
import { resolvePreferences, type Preferences } from '../src/appearance/preferences.js';

const ownChoices: Preferences = {
  mode: 'dark',
  navNarrow: 'floating-dock',
  textSize: '125',
  contrast: 'high',
  motion: 'off',
};

describe('applyLook', () => {
  it.each(lookIds)('%s sets its five axes and keeps every other choice', (look) => {
    const applied = applyLook({ ...ownChoices, theme: 'panel', font: 'dyslexic' }, look);
    expect(applied).toEqual({ ...ownChoices, ...looks[look] });
  });

  it('sets exactly the five look axes', () => {
    for (const look of lookIds)
      expect(Object.keys(looks[look]).sort()).toEqual([...lookAxes].sort());
  });
});

describe('lookInUse', () => {
  it.each(lookIds)('names %s right after it is applied', (look) => {
    expect(lookInUse(resolvePreferences(applyLook(ownChoices, look)))).toBe(look);
  });

  it('is the Diário de bordo look with no stored choice', () => {
    expect(lookInUse(resolvePreferences({}))).toBe('logbook');
  });

  it.each(
    lookIds.flatMap((look) =>
      lookAxes.map((axis) => {
        const other = axes[axis].values.find((value) => value !== looks[look][axis]);
        return [look, axis, other] as const;
      }),
    ),
  )(
    'after %s, changing %s by hand is custom and setting it back selects the look again',
    (look, axis, other) => {
      const applied = applyLook({}, look);
      const changed = { ...applied, [axis]: other };
      expect(lookInUse(resolvePreferences(changed))).toBeUndefined();
      expect(lookInUse(resolvePreferences({ ...changed, [axis]: looks[look][axis] }))).toBe(look);
    },
  );

  it('ignores the axes a look does not set', () => {
    const others = axisNames.filter((axis) => !(lookAxes as readonly string[]).includes(axis));
    expect(others).toEqual([
      'mode',
      'navNarrow',
      'dockEdge',
      'navCollapse',
      'navAutoHide',
      'textSize',
      'contrast',
      'motion',
    ]);
    expect(lookInUse(resolvePreferences({ ...applyLook({}, 'map'), ...ownChoices }))).toBe('map');
  });
});

describe('the built-in defaults', () => {
  it('are the Diário de bordo look with the fixed bottom dock on phones', () => {
    for (const axis of lookAxes) expect(axes[axis].default).toBe(looks.logbook[axis]);
    expect(axes.navNarrow.default).toBe('fixed-dock');
  });
});
