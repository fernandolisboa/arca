import type { ComponentType, ReactNode } from 'react';
import type { AxisValue } from '../theme/ids.js';
import { iconButtonClass } from '../button.js';
import { Icon, type IconName } from '../icon.js';

/**
 * Where a link stands to the page on screen: `page` when it is that page (`aria-current="page"`),
 * `area` when it leads to the area that holds it (`aria-current="true"`), otherwise `false`.
 */
export type NavCurrent = 'page' | 'area' | false;

/** One destination. The app builds the list, so only pages that exist appear (spec 0006, R8). */
export interface NavItem {
  readonly id: string;
  readonly label: string;
  /** What a dock cell shows when the label is too long for it, such as "Ajustes". */
  readonly shortLabel?: string;
  readonly icon: IconName;
  readonly href: string;
  readonly current: NavCurrent;
}

/**
 * A navigation area (ADR-0047): the link that leads to it, which bars and docks show, and its pages,
 * which the side column and the menu list beneath its name, and the other layouts show as tabs.
 * An entry with fewer than two pages, such as the home or an admin's Regras, is a plain link.
 */
export interface NavArea extends NavItem {
  readonly pages: readonly NavItem[];
}

export const hasPages = (area: NavArea): boolean => area.pages.length > 1;

export interface ShellLinkProps {
  readonly id?: string;
  readonly href: string;
  readonly className: string;
  readonly 'aria-current'?: 'page' | 'true';
  readonly 'aria-label'?: string;
  readonly title?: string;
  readonly onClick?: () => void;
  readonly children: ReactNode;
}

/** The app's router link, so the shell navigates without a page load and without knowing the router. */
export type ShellLink = ComponentType<ShellLinkProps>;

export interface ShellLayout {
  readonly wide: AxisValue<'navWide'>;
  readonly narrow: AxisValue<'navNarrow'>;
  readonly dockEdge: AxisValue<'dockEdge'>;
  /** Icons only in the bars, the side column and the docks; the menu panel is unchanged. */
  readonly collapse: AxisValue<'navCollapse'>;
  /** The bars and docks slide away while the page scrolls down; the side column waits at its edge. */
  readonly autoHide: AxisValue<'navAutoHide'>;
}

export type DockEdge = ShellLayout['dockEdge'];
export type NavCollapse = ShellLayout['collapse'];

export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

export const navRowClass = 'flex min-h-touch min-w-touch items-center gap-3 rounded-control px-3';

const shapes = {
  /** A row in a bar, the side column or the menu: icon beside the label. */
  row: navRowClass,
  /**
   * A dock cell: icon over the label. A phone has no room to spare, so a longer label takes more of
   * it, and the smallest cell stays at 44 px whatever the text size.
   */
  cell: 'flex min-h-dock-cell min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-control text-caption md:px-1',
  /** A page in the area's tab row: the label alone, underlined while it is the page on screen. */
  tab: 'flex min-h-touch min-w-touch items-center justify-center border-b-2 px-3 whitespace-nowrap',
} as const;

export type NavShape = keyof typeof shapes;

/** The copies of the navigation a layout may render; a link's id names its copy, so ids stay unique. */
const places = ['bar', 'side', 'dock', 'floating-dock', 'menu', 'tabs'] as const;

export type NavPlace = (typeof places)[number];

const navLinkId = (place: NavPlace, itemId: string) => `nav-${place}-${itemId}`;

export const menuToggleId = 'nav-menu-toggle';

/**
 * The ids that lead to a destination, in order of preference: its link in each copy of the
 * navigation, then the menu button, which is what shows while the link sits in the closed menu.
 */
export function navTargetIds(itemId: string): string[] {
  return [
    ...places
      .filter((place) => place !== 'menu' && place !== 'tabs')
      .map((place) => navLinkId(place, itemId)),
    menuToggleId,
  ];
}

interface NavLinkProps {
  readonly item: NavItem;
  readonly link: ShellLink;
  readonly place: NavPlace;
  readonly shape: NavShape;
  /** Icon only, with the label as the accessible name (the top bar's gear). */
  readonly iconOnly?: boolean;
  /**
   * The label shows once the top bar is 72rem wide, which grows with the text size; narrower, it is
   * read but not shown, so the name and a full top bar fit.
   */
  readonly compact?: boolean;
  /** The collapsed navigation: the shape stays, the label is read and shown as a tooltip only. */
  readonly hideLabel?: boolean;
  readonly onNavigate?: () => void;
}

const rowTone = (current: NavCurrent) =>
  current === false ? 'text-ink hover:bg-soft' : 'bg-soft text-primary';

const tabTone = (current: NavCurrent) =>
  current === false
    ? 'border-transparent text-muted hover:text-ink'
    : 'border-primary font-medium text-primary';

function ariaCurrent(current: NavCurrent): { 'aria-current'?: 'page' | 'true' } {
  if (current === false) return {};
  return { 'aria-current': current === 'page' ? 'page' : 'true' };
}

function labelClass(compact: boolean, hideLabel: boolean): string {
  if (hideLabel) return 'sr-only';
  return compact ? 'sr-only @6xl:not-sr-only @6xl:truncate' : 'max-w-full truncate';
}

export function NavLink({
  item,
  link: Link,
  place,
  shape,
  iconOnly = false,
  compact = false,
  hideLabel = false,
  onNavigate,
}: NavLinkProps) {
  const tab = shape === 'tab';
  const tone = tab ? tabTone(item.current) : rowTone(item.current);
  const shown = shape === 'cell' && !hideLabel ? (item.shortLabel ?? item.label) : item.label;
  return (
    <Link
      id={navLinkId(place, item.id)}
      href={item.href}
      className={[
        iconOnly ? iconButtonClass : `${shapes[shape]} ${focusRing}`,
        hideLabel ? 'justify-center' : '',
        tone,
        'transition-colors',
      ].join(' ')}
      {...ariaCurrent(item.current)}
      {...(iconOnly ? { 'aria-label': item.label } : {})}
      {...(iconOnly || hideLabel ? { title: item.label } : {})}
      {...(onNavigate === undefined ? {} : { onClick: onNavigate })}
    >
      {!tab && <Icon name={item.icon} />}
      {!iconOnly && <span className={labelClass(compact, hideLabel)}>{shown}</span>}
    </Link>
  );
}

interface NavListProps {
  readonly items: readonly NavItem[];
  readonly link: ShellLink;
  readonly place: NavPlace;
  readonly shape: NavShape;
  readonly direction: 'row' | 'column';
  readonly compact?: boolean;
  readonly hideLabel?: boolean;
  readonly onNavigate?: () => void;
}

export function NavList({
  items,
  link,
  place,
  shape,
  direction,
  compact,
  hideLabel,
  onNavigate,
}: NavListProps) {
  return (
    <ul
      className={`flex ${shape === 'cell' ? 'md:gap-1' : 'gap-1'} ${direction === 'row' ? 'flex-row' : 'flex-col'}`}
    >
      {items.map((item) => (
        <li key={item.id} className={shape === 'cell' ? 'flex min-w-0 flex-auto' : undefined}>
          <NavLink
            item={item}
            link={link}
            place={place}
            shape={shape}
            {...(compact === undefined ? {} : { compact })}
            {...(hideLabel === undefined ? {} : { hideLabel })}
            {...(onNavigate === undefined ? {} : { onNavigate })}
          />
        </li>
      ))}
    </ul>
  );
}

interface NavTreeProps {
  readonly areas: readonly NavArea[];
  readonly link: ShellLink;
  readonly place: 'side' | 'menu';
  readonly onNavigate?: () => void;
}

/** A rule above an area with no pages, so it does not read as one more page of the group before it. */
const afterGroup = 'mt-2 border-t border-line pt-2';

const followsGroup = (areas: readonly NavArea[], index: number) => {
  const before = areas[index - 1];
  return before !== undefined && hasPages(before);
};

/**
 * The areas with their pages beneath (the expanded side column and the menu panel): an area with
 * pages is its name over their links, an area with one page is a link. The group carries the
 * area's id, so the tour can point at it.
 */
export function NavTree({ areas, link, place, onNavigate }: NavTreeProps) {
  const navigate = onNavigate === undefined ? {} : { onNavigate };
  return (
    <ul className="flex flex-col gap-1">
      {areas.map((area, index) =>
        hasPages(area) ? (
          <li key={area.id} id={navLinkId(place, area.id)} className="pt-2">
            <span
              id={`${navLinkId(place, area.id)}-name`}
              className={`block px-3 pb-1 text-caption font-medium tracking-wide uppercase ${area.current === false ? 'text-muted' : 'text-primary'}`}
            >
              {area.label}
            </span>
            <ul
              aria-labelledby={`${navLinkId(place, area.id)}-name`}
              className="flex flex-col gap-1"
            >
              {area.pages.map((page) => (
                <li key={page.id}>
                  <NavLink item={page} link={link} place={place} shape="row" {...navigate} />
                </li>
              ))}
            </ul>
          </li>
        ) : (
          <li key={area.id} className={followsGroup(areas, index) ? afterGroup : undefined}>
            <NavLink item={area} link={link} place={place} shape="row" {...navigate} />
          </li>
        ),
      )}
    </ul>
  );
}
