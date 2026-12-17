import {
  AppShell,
  type DockEdge,
  type NavArea,
  type NavCollapse,
  type NavCurrent,
  type ShellLinkProps,
} from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, createRootRoute, useLocation } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { sessionQuery } from '../api.js';
import { appearance, useAppearance } from '../appearance/store.js';
import { listedPages, locate, menuAreas, type MenuPlace } from '../navigation.js';
import { TourGuide } from '../tour/guide.js';

export const Route = createRootRoute({ component: Root });

const homePath = '/';
/** Outside the five areas, where they were before them: an admin's Regras after the areas. */
const rulesPage = { id: 'knowledge', to: '/knowledge', icon: 'knowledge' } as const;
const settingsPage = { id: 'settings', to: '/settings', icon: 'settings' } as const;

const isAt = (path: string, pathname: string): NavCurrent =>
  pathname === path || pathname.startsWith(`${path}/`) ? 'page' : false;

/** An area's link leads to its first page, so it is that page when the person is there. */
function areaCurrent(area: (typeof menuAreas)[number], place: MenuPlace | undefined): NavCurrent {
  if (place?.area !== area.id) return false;
  return place.page === area.pages[0].id ? 'page' : 'area';
}

function ShellLink({ href, ...props }: ShellLinkProps) {
  return <Link to={href} activeOptions={{ exact: true }} {...props} />;
}

function Root() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { resolved } = useAppearance();
  const session = useQuery(sessionQuery);
  const admin = session.data?.admin === true;

  const place = locate(pathname);

  const areas: NavArea[] = menuAreas.map((area) => ({
    id: area.id,
    label: t(`shell.areas.${area.id}`),
    icon: area.icon,
    href: area.pages[0].path,
    current: areaCurrent(area, place),
    pages: listedPages(area).map((page) => ({
      id: page.id,
      label: t(`shell.pages.${page.id}`),
      icon: page.icon,
      href: page.path,
      current: place?.page === page.id ? 'page' : false,
    })),
  }));
  if (admin) {
    areas.push({
      id: rulesPage.id,
      label: t('shell.nav.knowledge'),
      icon: rulesPage.icon,
      href: rulesPage.to,
      current: isAt(rulesPage.to, pathname),
      pages: [],
    });
  }
  const currentArea = areas.find((area) => area.current !== false);

  function onDockEdgeChange(dockEdge: DockEdge) {
    appearance.set('dockEdge', dockEdge);
  }

  function onCollapseChange(collapse: NavCollapse) {
    appearance.set('navCollapse', collapse);
  }

  return (
    <>
      <AppShell
        title={<h1 className="truncate font-display text-title">{t('app.name')}</h1>}
        homeHref={homePath}
        skipToContentLabel={t('shell.skipToContent')}
        areas={areas}
        settings={{
          id: settingsPage.id,
          label: t('shell.nav.settings'),
          icon: settingsPage.icon,
          href: settingsPage.to,
          current: isAt(settingsPage.to, pathname),
        }}
        layout={{
          wide: resolved.navWide,
          narrow: resolved.navNarrow,
          dockEdge: resolved.dockEdge,
          collapse: resolved.navCollapse,
          autoHide: resolved.navAutoHide,
        }}
        onDockEdgeChange={onDockEdgeChange}
        onCollapseChange={onCollapseChange}
        labels={{
          navigation: t('shell.navigation'),
          openMenu: t('shell.openMenu'),
          closeMenu: t('shell.closeMenu'),
          navigationGroup: t('shell.navigationGroup'),
          accountGroup: t('shell.accountGroup'),
          collapseMenu: t('shell.collapseMenu'),
          expandMenu: t('shell.expandMenu'),
          home: t('shell.home'),
          areaPages: t('shell.areaPages', { area: currentArea?.label ?? '' }),
        }}
        link={ShellLink}
      >
        <Outlet />
      </AppShell>
      <TourGuide />
    </>
  );
}
