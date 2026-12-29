import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppShell, type AppShellProps } from '../src/app-shell.js';
import { nextScrolledAway } from '../src/shell/auto-hide.js';
import { nearestEdge } from '../src/shell/dock.js';
import {
  navTargetIds,
  type NavArea,
  type NavItem,
  type ShellLayout,
  type ShellLinkProps,
} from '../src/shell/nav.js';

function Anchor({ href, className, children, ...rest }: ShellLinkProps) {
  return (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  );
}

const home: NavArea = {
  id: 'home',
  label: 'Início',
  icon: 'home',
  href: '/',
  current: 'page',
  pages: [],
};
const settings: NavItem = {
  id: 'settings',
  label: 'Configurações',
  icon: 'settings',
  href: '/configuracoes',
  current: false,
};

/** The plan area while its second page, the reports, is on screen. */
const plan: NavArea = {
  id: 'plan',
  label: 'Plano',
  icon: 'plan',
  href: '/family/plan',
  current: 'area',
  pages: [
    {
      id: 'familyPlan',
      label: 'Plano da família',
      icon: 'plan',
      href: '/family/plan',
      current: false,
    },
    { id: 'reports', label: 'Relatórios', icon: 'reports', href: '/reports', current: 'page' },
  ],
};
const away = (area: NavArea): NavArea => ({ ...area, current: false });
const text = {
  title: 'Arca',
  skip: 'Pular para o conteúdo',
  labels: {
    navigation: 'Navegação principal',
    openMenu: 'Abrir menu',
    closeMenu: 'Fechar menu',
    navigationGroup: 'Navegar',
    accountGroup: 'Sua conta',
    collapseMenu: 'Recolher menu',
    expandMenu: 'Expandir menu',
    home: 'Página inicial',
    areaPages: (area: string) => `Páginas de ${area}`,
  },
};

function render(layout: Partial<ShellLayout>, extra: Partial<AppShellProps> = {}) {
  return renderToStaticMarkup(
    <AppShell
      title={text.title}
      homeHref="/"
      skipToContentLabel={text.skip}
      areas={[home]}
      settings={settings}
      layout={layout}
      labels={text.labels}
      link={Anchor}
      {...extra}
    >
      {text.title}
    </AppShell>,
  );
}

const count = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].length;

const inPlan = (layout: Partial<ShellLayout>) => render(layout, { areas: [away(home), plan] });
const tabRow = (html: string) =>
  /<div class="([^"]*)"><nav aria-label="Páginas de Plano"[^]*?<\/nav>/.exec(html);

describe('navigation areas', () => {
  it('shows the areas, not their pages, in the top bar and marks the area of the page on screen', () => {
    const html = inPlan({ wide: 'top' });
    const bar = /<header[^]*?<\/header>/.exec(html)?.[0] ?? '';
    expect(bar).toMatch(/href="\/family\/plan"[^>]*aria-current="true"/);
    expect(bar).not.toContain('href="/reports"');
  });

  it('lists each area with its pages beneath in the expanded side column', () => {
    const html = inPlan({ wide: 'side', narrow: 'menu' });
    const column = /<nav[^>]*class="[^"]*w-\[calc\(240px[^]*?<\/nav>/.exec(html)?.[0] ?? '';
    expect(column).toMatch(/<li id="nav-side-plan"[^>]*><span id="nav-side-plan-name"[^>]*>Plano</);
    expect(column).toMatch(/aria-labelledby="nav-side-plan-name"/);
    expect(column).toMatch(/href="\/reports"[^>]*aria-current="page"/);
    expect(column).toContain('href="/family/plan"');
    expect(tabRow(html)).toBeNull();
  });

  it.each([
    ['the top bar', { wide: 'top', narrow: 'menu' }, 'hidden md:flex'],
    [
      'the collapsed side column',
      { wide: 'side', narrow: 'menu', collapse: 'collapsed' },
      'hidden md:flex',
    ],
    ['a wide floating dock', { wide: 'floating-dock', narrow: 'menu' }, 'hidden md:flex'],
    ['a phone dock with the top bar', { narrow: 'fixed-dock', wide: 'top' }, 'flex'],
    ['a phone dock with the side column', { narrow: 'fixed-dock', wide: 'side' }, 'flex md:hidden'],
  ] as const)('shows the pages as tabs in %s', (_, layout, shown) => {
    const row = tabRow(inPlan(layout));
    expect(row?.[1]).toContain(shown);
    expect(row?.[0]).toMatch(/href="\/reports"[^>]*aria-current="page"/);
    expect(row?.[0]).toMatch(/href="\/family\/plan"/);
  });

  it.each([
    ['the menu at both widths', { narrow: 'menu', wide: 'menu' }],
    ['the menu and the expanded side column', { narrow: 'menu', wide: 'side' }],
  ] as const)('shows no tabs where the menu lists the pages: %s', (_, layout) => {
    expect(tabRow(inPlan(layout))).toBeNull();
  });

  it("keeps an admin's Regras after the areas, before Configurações, with no tabs", () => {
    const rules: NavArea = {
      id: 'knowledge',
      label: 'Regras',
      icon: 'knowledge',
      href: '/knowledge',
      current: 'page',
      pages: [],
    };
    const order = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    const withRules = { areas: [away(home), away(plan), rules] };
    const bar = /<header[^]*?<\/header>/.exec(render({ wide: 'top' }, withRules))?.[0] ?? '';
    expect(order(bar).slice(-3)).toEqual(['/family/plan', '/knowledge', '/configuracoes']);
    const dock =
      /<nav[^>]*data-dock="fixed"[^]*?<\/nav>/.exec(
        render({ narrow: 'fixed-dock' }, withRules),
      )?.[0] ?? '';
    expect(order(dock).slice(-2)).toEqual(['/knowledge', '/configuracoes']);
    const side = render({ wide: 'side' }, withRules);
    const column = /<nav[^>]*class="[^"]*w-\[calc\(240px[^]*?<\/nav>/.exec(side)?.[0] ?? '';
    expect(order(column).slice(-2)).toEqual(['/knowledge', '/configuracoes']);
    expect(column).toMatch(/href="\/knowledge"[^>]*aria-current="page"/);
    expect(render({ narrow: 'fixed-dock', wide: 'top' }, withRules)).not.toContain(
      'data-area-tabs',
    );
    expect(navTargetIds('knowledge').some((id) => side.includes(`id="${id}"`))).toBe(true);
  });

  it('sets an area with no pages apart from the group before it', () => {
    const vault: NavArea = { ...away(home), id: 'vault', label: 'Cofre', href: '/vault' };
    const html = render(
      { wide: 'side' },
      { areas: [away(home), plan, vault, { ...vault, id: 'x' }] },
    );
    const column = /<nav[^>]*class="[^"]*w-\[calc\(240px[^]*?<\/nav>/.exec(html)?.[0] ?? '';
    expect(count(column, /<li class="[^"]*border-t[^"]*">/g)).toBe(1);
    expect(column).toMatch(/<li class="[^"]*border-t[^"]*"><a[^>]*href="\/vault"/);
  });

  it('shows no tabs for an area with one page', () => {
    expect(render({ narrow: 'fixed-dock', wide: 'top' })).not.toContain('data-area-tabs');
  });

  it('puts the areas in the phone dock, with the Settings entry last', () => {
    const html = inPlan({ narrow: 'fixed-dock' });
    const dock = /<nav[^>]*data-dock="fixed"[^]*?<\/nav>/.exec(html)?.[0] ?? '';
    expect([...dock.matchAll(/href="([^"]+)"/g)].map((match) => match[1])).toEqual([
      '/',
      '/family/plan',
      '/configuracoes',
    ]);
  });
});

describe('AppShell', () => {
  it('shows the side column on wide screens and the fixed dock on phones by default', () => {
    const html = render({});
    expect(html).not.toContain('aria-label="Abrir menu"');
    expect(html).toContain('data-dock="fixed"');
    expect(html).toMatch(/<nav[^>]*class="[^"]*w-\[calc\(240px/);
    expect(count(html, /href="\/configuracoes"/g)).toBe(2);
  });

  it('shows only the menu button in the menu layout, with the mark and a skip link', () => {
    const html = render({ wide: 'menu', narrow: 'menu' });
    expect(count(html, /aria-label="Abrir menu"/g)).toBe(1);
    expect(html).not.toContain('<nav');
    expect(html).toContain('href="#main-content"');
    expect(html).toContain('fill-(--arca-mark-hull)');
  });

  it('leads from the mark and the name to the home page in the top bar and the side column', () => {
    const brand =
      /<a href="\/"[^>]*title="Página inicial"[^>]*>(<svg[^]*?<\/svg>)<div class="([^"]*)">Arca<\/div><\/a>/g;
    expect(count(render({ wide: 'top' }), brand)).toBe(1);
    expect(count(render({ wide: 'menu', narrow: 'menu' }), brand)).toBe(1);
    expect(count(render({ wide: 'side' }), brand)).toBe(2);
    const collapsed = [...render({ wide: 'side', collapse: 'collapsed' }).matchAll(brand)];
    expect(collapsed.map((match) => match[2])).toEqual(['min-w-0', 'sr-only']);
    expect(collapsed[1]?.[0]).toContain('min-w-touch');
  });

  it('puts the Settings entry last in a dock, after the items', () => {
    const html = render({ narrow: 'fixed-dock' });
    const dock = /<nav[^>]*data-dock="fixed"[^]*?<\/nav>/.exec(html)?.[0] ?? '';
    expect(dock.indexOf('href="/"')).toBeLessThan(dock.indexOf('href="/configuracoes"'));
    expect(dock).toMatch(/href="\/"[^>]*aria-current="page"/);
    expect(dock).toContain('md:hidden');
  });

  it('gives the top bar a gear named by its label', () => {
    const html = render({ wide: 'top' });
    expect(html).toMatch(/href="\/configuracoes"[^>]*aria-label="Configurações"/);
  });

  it('renders the side column with the Settings entry at its foot', () => {
    const html = render({ wide: 'side' });
    const column = /<nav[^>]*class="[^"]*w-\[calc\(240px[^]*?<\/nav>/.exec(html)?.[0] ?? '';
    expect(column.indexOf('href="/"')).toBeGreaterThan(-1);
    expect(column.lastIndexOf('href=')).toBe(column.indexOf('href="/configuracoes"'));
    expect(html).toContain('md:pl-[240px]');
  });

  it('says how tall a bottom dock is, for a bar that sits above it', () => {
    expect(render({ narrow: 'fixed-dock' })).toContain(
      'max-md:[--shell-bottom:calc(var(--spacing-dock)+env(safe-area-inset-bottom))]',
    );
    expect(render({ narrow: 'floating-dock', dockEdge: 'bottom' })).toContain(
      'max-md:[--shell-bottom:calc(var(--spacing-dock)+14px+env(safe-area-inset-bottom))]',
    );
    expect(render({ narrow: 'floating-dock', dockEdge: 'left' })).toContain(
      'max-md:[--shell-bottom:env(safe-area-inset-bottom)]',
    );
  });

  it('keeps content clear of a floating dock on its edge', () => {
    expect(render({ narrow: 'floating-dock', dockEdge: 'left' })).toContain(
      'max-md:pl-[calc(5rem+14px+env(safe-area-inset-left))]',
    );
    expect(render({ wide: 'floating-dock', dockEdge: 'right' })).toContain(
      'md:pr-[calc(5rem+14px+env(safe-area-inset-right))]',
    );
  });

  it('gives every layout a unique target for each area: its link, its group or the menu button', () => {
    const layouts: Partial<ShellLayout>[] = [
      {},
      { wide: 'menu' },
      { wide: 'side', narrow: 'fixed-dock' },
      { wide: 'floating-dock', narrow: 'fixed-dock' },
      { wide: 'floating-dock', narrow: 'floating-dock' },
    ];
    for (const layout of layouts) {
      for (const side of [{}, { collapse: 'collapsed' as const }]) {
        const html = render({ ...layout, ...side }, { areas: [away(home), plan] });
        const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
        expect(new Set(ids).size).toBe(ids.length);
        for (const item of [home, plan, settings]) {
          expect(navTargetIds(item.id).some((id) => ids.includes(id))).toBe(true);
        }
      }
      const ids = [...render(layout).matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
      for (const item of [home, settings]) {
        expect(navTargetIds(item.id).some((id) => ids.includes(id))).toBe(true);
      }
    }
  });

  it('offers the drag grip only when the app saves the dock edge', () => {
    expect(render({ narrow: 'floating-dock' })).not.toContain('data-dock-grip');
    expect(render({ narrow: 'floating-dock' }, { onDockEdgeChange: () => undefined })).toContain(
      'data-dock-grip',
    );
  });
});

describe('collapsed navigation', () => {
  const save = { onCollapseChange: () => undefined };

  it('narrows the side column to icons, keeps every name readable and clears less of the page', () => {
    const html = render({ wide: 'side', collapse: 'collapsed' });
    const column = /<nav[^>]*class="[^"]*w-\[calc\(72px[^]*?<\/nav>/.exec(html)?.[0] ?? '';
    expect(column).toMatch(/href="\/"[^>]*title="Início"/);
    expect(column).toContain('<span class="sr-only">Início</span>');
    expect(html).toContain('md:pl-[72px]');
    expect(html).not.toContain('md:pl-[240px]');
  });

  it('shows the names in a top bar wide enough for them, until collapsed', () => {
    expect(render({ wide: 'top' })).toContain('@6xl:not-sr-only');
    expect(render({ wide: 'top', collapse: 'collapsed' })).not.toContain('@6xl:not-sr-only');
  });

  it('shrinks a collapsed dock to the touch target', () => {
    expect(render({ narrow: 'fixed-dock', collapse: 'collapsed' })).toContain(
      '[--spacing-dock-cell:var(--spacing-touch)]',
    );
    expect(render({ narrow: 'fixed-dock' })).not.toContain('--spacing-dock-cell:');
  });

  it('offers the collapse button in the top bar and the side column once the app saves it', () => {
    expect(render({ wide: 'top' })).not.toContain('title="Recolher menu"');
    expect(render({ wide: 'top' }, save)).toContain('title="Recolher menu"');
    expect(render({ wide: 'side', collapse: 'collapsed' }, save)).toContain(
      'title="Expandir menu"',
    );
    expect(render({ wide: 'menu' }, save)).not.toContain('title="Recolher menu"');
  });
});

describe('auto-hidden navigation', () => {
  it('lays the side column over the page and leaves it waiting at the left edge', () => {
    const html = render({ wide: 'side', autoHide: 'on' });
    expect(html).toContain('data-side-edge');
    expect(html).toMatch(
      /<nav[^>]*data-hidden=""[^>]*-translate-x-full has-\[:focus-visible\]:translate-x-0/,
    );
    expect(html).not.toContain('md:pl-[240px]');
  });

  it('keeps everything in view with auto-hide off', () => {
    const html = render({ wide: 'side', narrow: 'fixed-dock' });
    expect(html).not.toContain('data-hidden');
    expect(html).not.toContain('data-side-edge');
  });

  it('gives touch screens a handle as large as a touch target to bring the side column back', () => {
    expect(render({ wide: 'side', autoHide: 'on' })).toMatch(
      /pointer-coarse:md:block"><button[^>]*aria-label="Abrir menu"[^>]*min-h-touch/,
    );
  });

  it.each([
    [100, 300, true],
    [300, 100, false],
    [300, 304, null],
    [300, 296, null],
    [200, 40, false],
    [0, 60, false],
  ] as const)('scrolling %i → %i leaves the bars away: %s', (from, to, next) => {
    expect(nextScrolledAway(from, to)).toBe(next);
  });
});

describe('nearestEdge', () => {
  it.each([
    [200, 790, 'bottom'],
    [10, 400, 'left'],
    [380, 400, 'right'],
    [10, 795, 'bottom'],
  ] as const)('snaps (%i, %i) to %s', (x, y, edge) => {
    expect(nearestEdge(x, y, 390, 800)).toBe(edge);
  });
});

describe('short labels', () => {
  const short = { settings: { ...settings, shortLabel: 'Ajustes' } };

  it('shows the short label in a dock cell only', () => {
    const html = render({ narrow: 'fixed-dock', wide: 'side' }, short);
    const dock = /<nav[^>]*data-dock="fixed"[^]*?<\/nav>/.exec(html)?.[0] ?? '';
    expect(dock).toContain('>Ajustes<');
    expect(dock).not.toContain('Configurações');
    expect(html.replace(dock, '')).toContain('>Configurações<');
    expect(html.replace(dock, '')).not.toContain('Ajustes');
  });

  it('reads the whole label where a collapsed dock hides it', () => {
    const dock = render({ narrow: 'fixed-dock', wide: 'top', collapse: 'collapsed' }, short);
    expect(dock).not.toContain('Ajustes');
  });
});

describe('signing out', () => {
  const signOut = { label: 'Sair', busy: false, onSelect: () => undefined };
  const buttons = (layout: Partial<ShellLayout>, busy = false) =>
    [
      ...render(layout, { signOut: { ...signOut, busy } }).matchAll(
        /<button(?:(?!<\/button>)[^])*>Sair<\/span><\/button>/g,
      ),
    ].map(([button]) => button);

  it('shows nothing without a session', () => {
    expect(render({ wide: 'side', narrow: 'menu' })).not.toContain('Sair');
  });

  it.each([
    ['the side column', { wide: 'side', narrow: 'fixed-dock' }],
    ['the top bar', { wide: 'top', narrow: 'fixed-dock' }],
  ] as const)('offers the way out once in %s', (_, layout) => {
    expect(buttons(layout)).toHaveLength(1);
  });

  it('keeps its name as a tooltip in the collapsed side column', () => {
    const [button] = buttons({ wide: 'side', narrow: 'fixed-dock', collapse: 'collapsed' });
    expect(button).toContain('title="Sair"');
  });

  it('waits while the session ends', () => {
    const [button] = buttons({ wide: 'side', narrow: 'fixed-dock' }, true);
    expect(button).toMatch(/disabled=""[^>]*aria-busy="true"|aria-busy="true"[^>]*disabled=""/);
  });
});
