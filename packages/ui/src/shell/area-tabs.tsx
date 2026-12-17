import { NavLink, hasPages, type NavArea, type ShellLink } from './nav.js';

interface AreaTabsProps {
  readonly area: NavArea | undefined;
  /** The accessible name of the row from the area's name, such as "Páginas de Plano". */
  readonly label: (area: string) => string;
  readonly link: ShellLink;
  /** Where the row shows: below 768 px, from 768 px, or both, as `display` classes. */
  readonly className: string;
  readonly inert: boolean;
}

/**
 * The pages of the current area as a row at the top of the content (ADR-0047), for the layouts whose
 * menu shows only the areas. It scrolls sideways when the row is wider than the screen; an area with
 * one page has no row.
 */
export function AreaTabs({ area, label, link, className, inert }: AreaTabsProps) {
  if (area === undefined || !hasPages(area)) return null;
  return (
    <nav
      aria-label={label(area.label)}
      inert={inert}
      data-area-tabs=""
      className={`${className} overflow-x-auto border-b border-line bg-surface`}
    >
      <ul className="flex w-max min-w-full gap-1 px-2 sm:px-4 lg:px-6">
        {area.pages.map((page) => (
          <li key={page.id} className="flex">
            <NavLink item={page} link={link} place="tabs" shape="tab" />
          </li>
        ))}
      </ul>
    </nav>
  );
}
