import type { IconName, NavCurrent, SpotName } from '@arca/ui';
import type { FileRoutesByFullPath } from './routeTree.gen.js';

/** A path the router has a screen for, so the typecheck fails on a menu entry with no page. */
type ScreenPath = keyof FileRoutesByFullPath;

/** One screen in the menu. `also` lists paths that open a single item of it, such as one report. */
export interface MenuPage {
  readonly id: string;
  readonly path: ScreenPath;
  readonly icon: IconName;
  readonly also?: readonly ScreenPath[];
}

/** A navigation area (ADR-0047): its pages in the order of the journey; the first is where it leads. */
export interface MenuArea {
  readonly id: string;
  readonly icon: IconName;
  /** The drawing at the top of the area's pages; the home draws its own scene instead. */
  readonly spot: SpotName;
  readonly pages: readonly [MenuPage, ...MenuPage[]];
}

/**
 * The menu in five areas, in the order of the journey (ADR-0047). A page's label is
 * `shell.pages.<id>` and an area's `shell.areas.<id>`; an area with one page shows the area's label.
 * URLs never change for the menu: a page keeps the path its screen already has.
 */
export const menuAreas = [
  { id: 'home', icon: 'home', spot: 'ark', pages: [{ id: 'home', path: '/', icon: 'home' }] },
  {
    id: 'family',
    icon: 'family',
    spot: 'people',
    pages: [
      { id: 'people', path: '/family', icon: 'family' },
      { id: 'brief', path: '/family/intake', icon: 'brief' },
      {
        id: 'questionnaire',
        path: '/family/questions',
        icon: 'questionnaire',
        also: ['/family/import'],
      },
    ],
  },
  {
    id: 'destinations',
    icon: 'countries',
    spot: 'places',
    pages: [
      { id: 'compare', path: '/compare', icon: 'countries' },
      { id: 'routes', path: '/family/results', icon: 'routes' },
    ],
  },
  {
    id: 'plan',
    icon: 'plan',
    spot: 'logbook',
    pages: [
      { id: 'familyPlan', path: '/family/plan', icon: 'plan' },
      { id: 'reports', path: '/reports', icon: 'reports', also: ['/report', '/shared-report'] },
      { id: 'documents', path: '/family/documents', icon: 'documents' },
      { id: 'recognition', path: '/recognition', icon: 'profession' },
      { id: 'departure', path: '/departure', icon: 'departure' },
    ],
  },
  {
    id: 'vault',
    icon: 'vault',
    spot: 'chest',
    pages: [{ id: 'vault', path: '/vault', icon: 'vault' }],
  },
] as const satisfies readonly MenuArea[];

export type AreaId = (typeof menuAreas)[number]['id'];
export type PageId = (typeof menuAreas)[number]['pages'][number]['id'];

/** A page an area lists beneath its name; an area with one page is its own link and lists none. */
export type ListedPageId = Exclude<PageId, AreaId>;
type ListedPage = MenuPage & { readonly id: ListedPageId };

/**
 * The pages an area with more than one lists. Their ids never repeat an area's id (a test holds
 * that), which is what lets their labels sit in `shell.pages`.
 */
export function listedPages(area: MenuArea): readonly ListedPage[] {
  return area.pages.length > 1 ? (area.pages as readonly ListedPage[]) : [];
}

export interface MenuPlace {
  readonly area: AreaId;
  readonly page: PageId;
}

/** Whether `path` covers `pathname`: the path itself or anything below it; the home only itself. */
export function covers(path: string, pathname: string): boolean {
  if (path === '/') return pathname === '/';
  return pathname === path || pathname.startsWith(`${path}/`);
}

const withoutTrailingSlash = (pathname: string) =>
  pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

/**
 * The area and page a path belongs to, by the longest page path that covers it, so `/family/plan`
 * is the plan and not the people. Undefined for a screen outside the menu, such as Configurações.
 */
export function locate(pathname: string): MenuPlace | undefined {
  const target = withoutTrailingSlash(pathname);
  let best: (MenuPlace & { readonly length: number }) | undefined;
  for (const area of menuAreas) {
    for (const page of area.pages as readonly (MenuPage & { readonly id: PageId })[]) {
      for (const path of [page.path, ...(page.also ?? [])]) {
        if (covers(path, target) && (best === undefined || path.length > best.length)) {
          best = { area: area.id, page: page.id, length: path.length };
        }
      }
    }
  }
  return best === undefined ? undefined : { area: best.area, page: best.page };
}

/**
 * Where an area's link stands to the page on screen: it leads to the area's first page, so it is
 * that page there, and the current area on its other pages.
 */
export function areaCurrent(area: MenuArea, place: MenuPlace | undefined): NavCurrent {
  if (place?.area !== area.id) return false;
  return place.page === area.pages[0].id ? 'page' : 'area';
}

/** The area a path belongs to, for the top of its page; undefined outside the menu. */
export function areaAt(pathname: string): (typeof menuAreas)[number] | undefined {
  const place = locate(pathname);
  return place === undefined ? undefined : menuAreas.find((area) => area.id === place.area);
}
