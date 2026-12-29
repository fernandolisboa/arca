import type { SessionResponse } from '@arca/api-contract/client';
import { axes } from '@arca/ui/theme/ids';
import { expect, test, type Page } from '@playwright/test';
import { family, signedIn } from './case-accounts.js';
import { defaultLayout, horizontalOverflow, open } from './layouts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { reportViolations, watchProblems } from './problems.js';
import { databaseServer, signedOutOrigin } from './servers.js';

/** Every screen a person can open, with the name its browser tab shows (#635). */
const screens = [
  ['/', 'Início'],
  ['/family', 'Pessoas'],
  ['/family/intake', 'Relato'],
  ['/family/questions', 'Questionário'],
  ['/family/import', 'Importar do Feudo'],
  ['/compare', 'Comparar destinos'],
  ['/family/results', 'Rotas'],
  ['/family/plan', 'Plano da família'],
  ['/reports', 'Relatórios'],
  ['/report', 'Relatório da família'],
  ['/shared-report', 'Relatório compartilhado'],
  ['/family/documents', 'Documentos'],
  ['/recognition', 'Revalidação'],
  ['/departure', 'Saída do país'],
  ['/vault', 'Cofre'],
  ['/knowledge', 'Regras'],
  ['/settings', 'Configurações'],
  ['/devices', 'Dispositivos'],
  ['/invites', 'Convites'],
  ['/recovery-kit', 'Seu kit de recuperação'],
  ['/sign-in', 'Entrar'],
  ['/enroll', 'Criar a primeira conta'],
  ['/invite', 'Aceitar o convite'],
  ['/recover', 'Recuperar a conta'],
  ['/family/someday', 'Página não encontrada'],
  ['/pagina-que-nao-existe', 'Página não encontrada'],
] as const;

/** The screens that belong to one account. */
const accountScreens = [
  '/',
  '/family',
  '/family/intake',
  '/family/questions',
  '/family/import',
  '/compare',
  '/family/results',
  '/family/plan',
  '/reports',
  '/report',
  '/shared-report',
  '/family/documents',
  '/recognition',
  '/departure',
  '/vault',
  '/knowledge',
  '/settings?section=account',
  '/devices',
  '/invites',
  '/recovery-kit',
] as const;

/** The pages of an area with more than one, by the tab that marks each. */
const tabbed = [
  ['/family', 'Pessoas'],
  ['/family/intake', 'Relato'],
  ['/family/questions', 'Questionário'],
  ['/compare', 'Comparar destinos'],
  ['/family/results', 'Rotas'],
  ['/family/plan', 'Plano da família'],
  ['/reports', 'Relatórios'],
  ['/family/documents', 'Documentos'],
  ['/recognition', 'Revalidação'],
  ['/departure', 'Saída do país'],
] as const;

const admin: SessionResponse = {
  accountId: '00000000-0000-4000-8000-000000000001',
  email: 'ana@example.test',
  device: { browser: 'chrome', os: 'android' },
  confirmed: true,
  admin: true,
  pendingPasskeyUntil: null,
  recoveryPending: false,
  deletionDueAt: null,
};

const unreachable = (page: Page) =>
  page.getByRole('heading', { name: 'Não conseguimos falar com o Arca' });

test.beforeEach(async ({ page }) => {
  await reportViolations(page);
});

for (const [path, name] of screens) {
  test(`names the browser tab on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(`${name} · Arca`);
  });
}

for (const path of accountScreens) {
  test(`does not ask to sign in on ${path} while the session cannot be read`, async ({ page }) => {
    let failing = true;
    await page.route('**/v1/session', (route) =>
      failing
        ? route.abort('internetdisconnected')
        : route.fulfill({ status: 401, json: { error: { code: 'unauthorized' } } }),
    );
    await page.goto(path);
    await expect(unreachable(page)).toBeVisible();
    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: 'Entrar', exact: true })).toHaveCount(0);
    await expect(main.getByText(/^Entre /)).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBe(0);

    // Back within reach, the same button reads the real answer, with no reload.
    failing = false;
    await main.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(main.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible();
    await expect(unreachable(page)).toHaveCount(0);
  });
}

for (const [path, name] of tabbed) {
  test(`shows the whole current tab on ${path} at 390 px`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, defaultLayout, { path });
    const row = page.locator('[data-area-tabs]');
    const tab = row.getByRole('link', { name, exact: true });
    await expect(tab).toHaveAttribute('aria-current', 'page');
    const cut = () =>
      tab.evaluate((link) => {
        const { left, right } = link.getBoundingClientRect();
        return Math.max(0, -left, right - document.documentElement.clientWidth);
      });
    await expect.poll(cut).toBe(0);
    // Tabs past an edge are announced by a fade with an arrow on that edge.
    const hidden = await row.evaluate((element) => ({
      start: element.scrollLeft > 1,
      end: element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
    }));
    await expect(page.locator('[data-more-tabs="start"]')).toHaveCount(hidden.start ? 1 : 0);
    await expect(page.locator('[data-more-tabs="end"]')).toHaveCount(hidden.end ? 1 : 0);
  });
}

for (const narrow of ['fixed-dock', 'floating-dock'] as const) {
  // The dyslexic font is half as wide again: seven labels only fit in the dock with no grip.
  const fonts = axes.font.values.filter((font) => narrow === 'fixed-dock' || font !== 'dyslexic');
  for (const font of fonts) {
    test(`cuts no label of an admin's ${narrow} at 390 px in ${font}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.route('**/v1/session', (route) => route.fulfill({ json: admin }));
      await open(page, { ...defaultLayout, narrow }, { path: '/settings', extra: { font } });
      const dock = page.getByRole('navigation', { name: 'Navegação principal' });
      await expect(dock.getByRole('link')).toHaveText([
        'Início',
        'Família',
        'Destinos',
        'Plano',
        'Cofre',
        'Regras',
        'Ajustes',
      ]);
      await page.evaluate(() => document.fonts.ready);
      const cut = await dock
        .locator('a > span')
        .evaluateAll((labels) =>
          labels
            .filter((label) => label.scrollWidth > label.clientWidth)
            .map((label) => label.textContent),
        );
      expect(cut).toEqual([]);
    });
  }
}

test('offers the way home from a page that does not exist', async ({ page }) => {
  await page.goto('/pagina-que-nao-existe');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await expect(main.locator('svg[data-spot]')).toHaveCount(1);
  await main.getByRole('link', { name: 'Voltar ao início' }).click();
  await expect(page).toHaveURL(`${signedOutOrigin}/`);
});

test('recovers from a screen that breaks, without a reload', async ({ page }) => {
  await page.route('**/v1/session', (route) => route.fulfill({ json: admin }));
  // Configurações formats dates while it draws, which stands for any defect in a screen.
  await page.addInitScript(() => {
    const { DateTimeFormat } = Intl;
    Object.assign(window, { broken: true });
    Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
      construct(target, args) {
        if ('broken' in window && window.broken === true) throw new Error('broken screen');
        return Reflect.construct(target, args) as Intl.DateTimeFormat;
      },
    });
  });
  await page.goto('/settings?section=account');
  const breakScreens = (broken: boolean) =>
    page.evaluate((value) => Object.assign(window, { broken: value }), broken);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Algo deu errado' })).toBeVisible();
  await expect(page).toHaveTitle('Algo deu errado · Arca');
  await breakScreens(false);
  await main.getByRole('link', { name: 'Voltar ao início' }).click();
  await expect(page).toHaveURL(`${signedOutOrigin}/`);
  await expect(page).toHaveTitle('Início · Arca');

  await breakScreens(true);
  await page.goBack();
  await expect(page).toHaveTitle('Algo deu errado · Arca');
  await breakScreens(false);
  await main.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(main.getByRole('heading', { name: 'Configurações' })).toBeVisible();
  await expect(page).toHaveTitle('Configurações · Arca');
});

test.describe('signed in', () => {
  test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
  test.beforeAll(async () => {
    await resetRateLimits();
  });

  /** Signed out for real: the home offers the way in, and the API knows no session. */
  async function expectSignedOut(page: Page) {
    await expect(page).toHaveURL(`${databaseServer.origin}/`);
    await expect(
      page.getByRole('main').getByRole('link', { name: 'Entrar', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sair', exact: true })).toHaveCount(0);
    const session = await page.request.get(`${databaseServer.origin}/v1/session`);
    expect(session.status()).toBe(401);
  }

  test('signs out from the side column at 1440 px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const problems = watchProblems(page);
    await signedIn(page);
    await family(page);
    await page.goto(`${databaseServer.origin}/family/results`);
    // The way out takes no room from the list: its last area still shows on a laptop.
    await expect(
      page
        .getByRole('navigation', { name: 'Navegação principal' })
        .getByRole('link', { name: 'Cofre', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    // A request still under way when the session ends would answer 401.
    await page.waitForLoadState('networkidle');
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('button', { name: 'Sair', exact: true })
      .click();
    await expectSignedOut(page);
    expect(problems).toEqual([]);
  });

  test('signs out from the top bar at 1440 px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signedIn(page);
    await open(page, { ...defaultLayout, wide: 'top' }, { path: `${databaseServer.origin}/` });
    await page.getByRole('banner').getByRole('button', { name: 'Sair', exact: true }).click();
    await expectSignedOut(page);
  });

  test('signs out from the menu at 390 px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signedIn(page);
    await open(page, { ...defaultLayout, narrow: 'menu' }, { path: `${databaseServer.origin}/` });
    await page.getByRole('button', { name: 'Abrir menu' }).click();
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expectSignedOut(page);
  });

  test('signs out from Configurações › Conta at 390 px, where the dock has no room', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const problems = watchProblems(page);
    await signedIn(page);
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('link', { name: 'Conta', exact: true }).click();
    await page.getByRole('main').getByRole('button', { name: 'Sair', exact: true }).click();
    await expectSignedOut(page);
    expect(problems).toEqual([]);
  });

  test('says so when signing out fails, and keeps the person signed in', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signedIn(page);
    await page.route('**/v1/auth/sign-out', (route) => route.abort('internetdisconnected'));
    const leave = page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('button', { name: 'Sair', exact: true });
    await leave.click();
    await expect(page.getByRole('alert')).toHaveText('Não deu para sair agora. Tente de novo.');
    await expect(leave).toBeEnabled();
  });

  test('keeps a page on screen when a later session check fails', async ({ page }) => {
    await signedIn(page);
    await family(page);
    await page.route('**/v1/session', (route) => route.abort('internetdisconnected'));
    const checked = page.waitForEvent('requestfailed', (request) =>
      request.url().endsWith('/v1/session'),
    );
    // Coming back to the tab reads the session again.
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true })),
    );
    await checked;
    await expect(page.getByRole('button', { name: 'Adicionar pessoa' })).toBeVisible();
    await expect(unreachable(page)).toHaveCount(0);
  });

  test('goes back to where Rotas was scrolled, and opens a new page at the top', async ({
    page,
  }) => {
    await signedIn(page);
    await family(page);
    const nav = page.getByRole('navigation', { name: 'Navegação principal' });
    await page.goto(`${databaseServer.origin}/family/results`);
    await expect(page.getByRole('heading', { name: 'Rotas para a família' })).toBeVisible();
    const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
    const height = () => page.evaluate(() => document.documentElement.scrollHeight);
    await expect.poll(height).toBeGreaterThan(2000);
    await page.evaluate(() => {
      window.scrollTo(0, 900);
    });
    await expect.poll(scrollY).toBe(900);

    await nav.getByRole('link', { name: 'Cofre', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Cofre' })).toBeVisible();
    expect(await scrollY()).toBe(0);
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Rotas para a família' })).toBeVisible();
    await expect.poll(scrollY).toBe(900);

    // From another document, the page has to load its routes again before it is that tall.
    await page.goto(`${databaseServer.origin}/v1/health`);
    await page.goBack();
    await expect.poll(scrollY).toBe(900);
  });
});
