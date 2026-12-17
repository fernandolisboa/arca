import { createI18n } from '@arca/i18n';
import { describe, expect, it } from 'vitest';
import { listedPages, locate, menuAreas, type MenuPage } from '../src/navigation.js';

describe('locate', () => {
  it.each([
    ['/', 'home', 'home'],
    ['/family', 'family', 'people'],
    ['/family/', 'family', 'people'],
    ['/family/intake', 'family', 'brief'],
    ['/family/questions', 'family', 'questionnaire'],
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

  it('has a pt-BR label for every area and every page of an area with more than one', async () => {
    const i18n = await createI18n();
    const keys = menuAreas.flatMap((area) => [
      `shell.areas.${area.id}`,
      ...listedPages(area).map((page) => `shell.pages.${page.id}`),
    ]);
    expect(keys.filter((key) => !i18n.exists(key))).toEqual([]);
  });
});
