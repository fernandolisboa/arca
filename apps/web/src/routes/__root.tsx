import {
  AppShell,
  type DockEdge,
  type NavArea,
  type NavCollapse,
  type NavCurrent,
  type ShellLinkProps,
} from '@arca/ui';
import { Link, Outlet, createRootRoute, useLocation, useMatches } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useScreensKey } from '../account.js';
import { appearance, useAppearance } from '../appearance/store.js';
import { useLateScroll } from '../late-scroll.js';
import { areaCurrent, covers, listedPages, locate, menuAreas } from '../navigation.js';
import { PageTitle } from '../page-title.js';
import { useSession } from '../session.js';
import { SignOutProvider, useSignOut } from '../sign-out.js';
import { TourGuide } from '../tour/guide.js';

export const Route = createRootRoute({
  component: Root,
  // What the tab says when no route matches the path.
  staticData: { title: 'notFound.title' },
});

const homePath = '/';
/** Outside the five areas: an admin's Regras follows them (ADR-0047). */
const rulesPage = { id: 'knowledge', href: '/knowledge', icon: 'knowledge' } as const;
const settingsPage = { id: 'settings', href: '/settings', icon: 'settings' } as const;

const isAt = (path: string, pathname: string): NavCurrent =>
  covers(path, pathname) ? 'page' : false;

function ShellLink({ href, ...props }: ShellLinkProps) {
  return <Link to={href} activeOptions={{ exact: true }} {...props} />;
}

function Root() {
  return (
    <PageTitle>
      <SignOutProvider>
        <Shell />
        <TourGuide />
      </SignOutProvider>
    </PageTitle>
  );
}

function Shell() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { resolved } = useAppearance();
  const session = useSession();
  const signOut = useSignOut();
  const signedIn = session.data !== undefined;
  useLateScroll();
  const admin = session.data?.admin === true;

  const place = locate(pathname);

  const screensKey = useScreensKey();
  const fromLink = useMatches({
    select: (matches) => matches.at(-1)?.staticData.fromLink === true,
  });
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
      href: rulesPage.href,
      current: isAt(rulesPage.href, pathname),
      pages: [],
    });
  }

  function onDockEdgeChange(dockEdge: DockEdge) {
    appearance.set('dockEdge', dockEdge);
  }

  function onCollapseChange(collapse: NavCollapse) {
    appearance.set('navCollapse', collapse);
  }

  return (
    <AppShell
      title={<h1 className="truncate font-display text-title">{t('app.name')}</h1>}
      homeHref={homePath}
      skipToContentLabel={t('shell.skipToContent')}
      areas={areas}
      settings={{
        id: settingsPage.id,
        label: t('shell.nav.settings'),
        shortLabel: t('shell.nav.settingsShort'),
        icon: settingsPage.icon,
        href: settingsPage.href,
        current: isAt(settingsPage.href, pathname),
      }}
      {...(signedIn
        ? {
            signOut: {
              label: signOut.label,
              busy: signOut.busy,
              onSelect: () => {
                signOut.leave(fromLink ? 'here' : 'home');
              },
            },
          }
        : {})}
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
        areaPages: (area) => t('shell.areaPages', { area }),
      }}
      link={ShellLink}
    >
      {signedIn && signOut.failed && (
        <p
          role="alert"
          className="sticky top-bar z-10 mb-5 rounded-card bg-danger-bg p-4 text-danger-ink shadow-card"
        >
          {t('session.signOutFailure')}
        </p>
      )}
      <Outlet key={fromLink ? 'link' : screensKey} />
    </AppShell>
  );
}
