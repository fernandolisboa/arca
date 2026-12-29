import { axes, palettes } from '@arca/ui/theme';
import { expect, test, type Page } from '@playwright/test';
import { reportViolations, signedOut, watchProblems } from './problems.js';

test.beforeEach(async ({ page }) => {
  await reportViolations(page);
});

async function store(page: Page, value: string) {
  await page.addInitScript((stored) => {
    localStorage.setItem('arca.appearance', stored);
  }, value);
}

/** The attributes and theme color as the boot script left them, before the app's own code ran. */
async function firstPaint(page: Page) {
  const seen: Record<string, string | null>[] = [];
  await page.exposeFunction('arcaRecord', (entry: Record<string, string | null>) => {
    seen.push(entry);
  });
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return;
      const root = document.documentElement;
      const record = (window as unknown as { arcaRecord: (entry: unknown) => void }).arcaRecord;
      record({
        theme: root.getAttribute('data-theme'),
        mode: root.getAttribute('data-mode'),
        font: root.getAttribute('data-font'),
        corners: root.getAttribute('data-corners'),
        wide: root.getAttribute('data-nav-wide'),
        nav: root.getAttribute('data-nav-narrow'),
        motion: root.getAttribute('data-motion'),
        home: root.getAttribute('data-home'),
        color: document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? null,
      });
    });
  });
  await page.goto('/');
  await expect.poll(() => seen.length).toBeGreaterThan(0);
  const first = seen[0] ?? {};
  return { ...first, color: expandShortHex(first['color'] ?? null) };
}

/** The minified stylesheet may shorten `#ffffff` to `#fff`; both are the same theme color. */
function expandShortHex(color: string | null): string | null {
  return color === null ? null : color.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3').toLowerCase();
}

/** What the boot script applies with nothing stored: the Diário de bordo look, fixed dock on phones. */
const defaults = {
  theme: 'notebook',
  mode: axes.mode.default,
  font: 'retro',
  corners: 'square',
  wide: 'side',
  nav: 'fixed-dock',
  home: axes.homeStyle.default,
  color: palettes[axes.theme.default][axes.mode.default].bg.toLowerCase(),
};

test('applies stored choices before the app starts', async ({ page }) => {
  const problems = watchProblems(page);
  await store(
    page,
    JSON.stringify({
      v: 1,
      axes: {
        theme: 'panel',
        mode: 'light',
        font: 'clean',
        corners: 'soft',
        navWide: 'top',
        navNarrow: 'menu',
        homeStyle: 'dashboard',
      },
    }),
  );
  expect(await firstPaint(page)).toEqual({
    theme: 'panel',
    mode: 'light',
    font: 'clean',
    corners: 'soft',
    wide: 'top',
    nav: 'menu',
    motion: 'on',
    home: 'dashboard',
    color: palettes.panel.light.bg.toLowerCase(),
  });
  expect(problems).toEqual([]);
});

test('follows the device in system mode for the theme color', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await store(page, JSON.stringify({ v: 1, axes: { theme: 'serene', mode: 'system' } }));
  await page.goto('/');
  const meta = page.locator('meta[name="theme-color"]');
  await expect(meta).toHaveAttribute('content', palettes.serene.dark.bg.toLowerCase());
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(meta).toHaveAttribute('content', palettes.serene.light.bg.toLowerCase());
});

test('falls back to the defaults on tampered or unknown values', async ({ page }) => {
  const problems = watchProblems(page);
  await store(
    page,
    JSON.stringify({
      v: 1,
      axes: {
        theme: '"><script>alert(1)</script>',
        mode: 'neon',
        motion: 'off',
        homeStyle: 'lighthouse',
      },
    }),
  );
  expect(await firstPaint(page)).toEqual({
    ...defaults,
    motion: 'off',
  });
  expect(problems).toEqual([]);
});

test('opens a first visit in the Diário de bordo look', async ({ page }) => {
  const problems = watchProblems(page);
  expect(await firstPaint(page)).toEqual({ ...defaults, motion: 'on' });
  expect(problems).toEqual([]);
});

test('applies a look in one tap and derives the one in use', async ({ page }) => {
  const problems = watchProblems(page);
  await store(
    page,
    JSON.stringify({ v: 1, axes: { mode: 'dark', navNarrow: 'menu', motion: 'off' } }),
  );
  await page.goto('/settings?section=appearance');
  const html = page.locator('html');
  const looks = page.getByRole('group', { name: 'Visuais prontos' });
  await expect(looks.getByRole('radio', { name: 'Diário de bordo' })).toBeChecked();

  await looks.getByRole('radio', { name: 'Mapa da travessia' }).check();
  for (const [attribute, value] of [
    ['data-theme', 'serene'],
    ['data-font', 'expressive'],
    ['data-corners', 'round'],
    ['data-nav-wide', 'top'],
    ['data-home', 'map'],
    ['data-mode', 'dark'],
    ['data-nav-narrow', 'menu'],
    ['data-motion', 'off'],
  ] as const) {
    await expect(html).toHaveAttribute(attribute, value);
  }

  await page
    .getByRole('group', { name: 'Cantos' })
    .getByRole('radio', { name: 'Retos', exact: true })
    .check();
  await expect(looks.getByText('Personalizado')).toBeVisible();
  await expect(looks.getByRole('radio', { checked: true })).toHaveCount(0);

  await page
    .getByRole('group', { name: 'Cantos' })
    .getByRole('radio', { name: 'Arredondados', exact: true })
    .check();
  await expect(looks.getByRole('radio', { name: 'Mapa da travessia' })).toBeChecked();
  await expect(looks.getByText('Personalizado')).toHaveCount(0);

  const stored = await page.evaluate(() => localStorage.getItem('arca.appearance'));
  expect(JSON.parse(stored ?? '{}')).toEqual({
    v: 1,
    axes: {
      mode: 'dark',
      navNarrow: 'menu',
      motion: 'off',
      theme: 'serene',
      font: 'expressive',
      corners: 'round',
      navWide: 'top',
      homeStyle: 'map',
    },
  });
  expect(problems).toEqual([]);
});

test('keeps the home style chosen in Settings across a reload', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/settings?section=appearance');
  const style = page.getByRole('group', { name: 'Estilo do início' });
  await expect(style.getByRole('radio', { name: 'Padrão (Diário de bordo)' })).toBeChecked();
  await style.getByRole('radio', { name: 'Mapa da travessia' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-home', 'map');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-home', 'map');
  await expect(
    page.getByRole('group', { name: 'Estilo do início' }).getByRole('radio', {
      name: 'Mapa da travessia',
    }),
  ).toBeChecked();
  await signedOut(page);
  await page.goto('/');
  await expect(page.locator('svg[data-scene="sea"]')).toHaveCount(1);
  expect(problems).toEqual([]);
});

test('ships the boot script as a small precached file without React', async ({ page }) => {
  await page.goto('/');
  const script = page.locator('head script[src="/appearance-boot.js"]');
  await expect(script).toHaveCount(1);
  // After the stylesheet, so the boot script reads the resolved background for theme-color.
  await expect(
    page.locator('head link[rel="stylesheet"] ~ script[src="/appearance-boot.js"]'),
  ).toHaveCount(1);
  expect(await script.getAttribute('type')).toBeNull();
  expect(await page.locator('script:not([src])').count()).toBe(0);

  const source = await (await page.request.get('/appearance-boot.js')).text();
  expect(source.length).toBeLessThan(4096);
  expect(source).not.toMatch(/react/i);

  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        for (const name of await caches.keys()) {
          for (const request of await (await caches.open(name)).keys()) {
            if (new URL(request.url).pathname === '/appearance-boot.js') return true;
          }
        }
        return false;
      }),
    )
    .toBe(true);
});

test('follows a change made in another tab', async ({ context }) => {
  const first = await context.newPage();
  const second = await context.newPage();
  await first.goto('/');
  await second.goto('/');
  await first.evaluate(() => {
    localStorage.setItem(
      'arca.appearance',
      JSON.stringify({ v: 1, axes: { theme: 'panel', mode: 'light' } }),
    );
  });
  await expect(second.locator('html')).toHaveAttribute('data-theme', 'panel');
  await expect(second.locator('meta[name="theme-color"]')).toHaveAttribute(
    'content',
    palettes.panel.light.bg.toLowerCase(),
  );
  await first.evaluate(() => {
    localStorage.removeItem('arca.appearance');
  });
  await expect(second.locator('html')).toHaveAttribute('data-theme', axes.theme.default);
});

test('uses the defaults when storage is off', async ({ page }) => {
  const problems = watchProblems(page);
  await page.addInitScript(() => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    Storage.prototype.getItem = blocked;
    Storage.prototype.setItem = blocked;
    Storage.prototype.removeItem = blocked;
  });
  expect(await firstPaint(page)).toEqual({
    ...defaults,
    motion: 'on',
  });
  await expect(page.getByRole('heading', { level: 1, name: 'Arca' })).toBeVisible();
  expect(problems).toEqual([]);
});
