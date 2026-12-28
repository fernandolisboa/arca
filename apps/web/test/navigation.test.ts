import { createI18n } from '@arca/i18n';
import { describe, expect, it } from 'vitest';
import {
  areaAt,
  areaCurrent,
  listedPages,
  locate,
  menuAreas,
  type MenuPage,
} from '../src/navigation.js';

describe('locate', () => {
  it.each([
    ['/', 'home', 'home'],
    ['/family', 'family', 'people'],
    ['/family/', 'family', 'people'],
    ['/family/intake', 'family', 'brief'],
    ['/family/questions', 'family', 'questionnaire'],
    ['/family/import', 'family', 'questionnaire'],
    ['/compare', 'destinations', 'compare'],
    ['/family/results', 'destinations', 'routes'],
    ['/family/plan', 'plan', 'familyPlan'],
    ['/reports', 'plan', 'reports'],
    ['/report', 'plan', 'reports'],
    ['/shared-report', 'plan', 'reports'],
    ['/family/documents', 'plan', 'documents'],
    ['/recognition', 'plan', 'recognition'],
    ['/departure', 'plan', 'departure'],
    ['/vault', 'vault', 'vault'],
  ] as const)('puts %s in %s, on %s', (path, area, page) => {
    expect(locate(path)).toEqual({ area, page });
  });

  it.each(['/settings', '/knowledge', '/devices', '/sign-in', '/familyx', '/reportsx', '/nowhere'])(
    'leaves %s outside the areas',
    (path) => {
      expect(locate(path)).toBeUndefined();
    },
  );

  it('keeps an unknown path below a page in that page', () => {
    expect(locate('/family/plan/later')).toEqual({ area: 'plan', page: 'familyPlan' });
    expect(locate('/family/someday')).toEqual({ area: 'family', page: 'people' });
  });
});

describe('menuAreas', () => {
  const pages = menuAreas.flatMap((area): readonly MenuPage[] => area.pages);

  it('lists the five areas in the order of the journey', () => {
    expect(menuAreas.map((area) => area.id)).toEqual([
      'home',
      'family',
      'destinations',
      'plan',
      'vault',
    ]);
  });

  it('lists every page of the journey exactly once', () => {
    expect(pages.map((page) => page.id).sort()).toEqual(
      [
        'brief',
        'compare',
        'departure',
        'documents',
        'familyPlan',
        'home',
        'people',
        'questionnaire',
        'recognition',
        'reports',
        'routes',
        'vault',
      ].sort(),
    );
    expect(new Set(pages.map((page) => page.path)).size).toBe(pages.length);
  });

  it('never repeats an area id as a page id of an area with more than one page', () => {
    const areaIds = menuAreas.map((area) => area.id);
    const listed = menuAreas.flatMap((area) => listedPages(area).map((page) => page.id));
    expect(listed.filter((id) => (areaIds as readonly string[]).includes(id))).toEqual([]);
    for (const area of menuAreas) {
      expect(listedPages(area)).toHaveLength(area.pages.length > 1 ? area.pages.length : 0);
    }
  });

  it('has a pt-BR label for every area and every page of an area with more than one', async () => {
    const i18n = await createI18n();
    const keys = menuAreas.flatMap((area) => [
      `shell.areas.${area.id}`,
      ...listedPages(area).map((page) => `shell.pages.${page.id}`),
    ]);
    expect(keys.filter((key) => !i18n.exists(key))).toEqual([]);
  });
});

describe('areaCurrent', () => {
  it.each([
    ['/family/plan', 'plan', 'page'],
    ['/reports', 'plan', 'area'],
    ['/report', 'plan', 'area'],
    ['/family', 'family', 'page'],
    ['/family/questions', 'family', 'area'],
    ['/family/plan', 'family', false],
    ['/', 'home', 'page'],
    ['/settings', 'home', false],
    ['/family/results', 'destinations', 'area'],
  ] as const)('on %s marks %s as %s', (path, id, current) => {
    const area = menuAreas.find((candidate) => candidate.id === id);
    expect(area === undefined ? 'missing' : areaCurrent(area, locate(path))).toBe(current);
  });
});

describe('areaAt', () => {
  it.each([
    ['/family/questions', 'family', 'people'],
    ['/family/results', 'destinations', 'places'],
    ['/departure', 'plan', 'logbook'],
    ['/report', 'plan', 'logbook'],
    ['/vault', 'vault', 'chest'],
  ] as const)('gives %s the area %s and its drawing %s', (path, id, spot) => {
    expect(areaAt(path)).toMatchObject({ id, spot });
  });

  it.each(['/settings', '/devices', '/invites', '/knowledge'])('gives %s no area', (path) => {
    expect(areaAt(path)).toBeUndefined();
  });

  it('draws each area differently', () => {
    const spots = menuAreas.map((area) => area.spot);
    expect(new Set(spots).size).toBe(spots.length);
  });
});
