import type { SessionResponse } from '@arca/api-contract/client';
import { axes } from '@arca/ui/theme/ids';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessible } from './accessible.js';
import { family, signedIn } from './case-accounts.js';
import { defaultLayout, horizontalOverflow, open } from './layouts.js';
import { expectSameShapeWhileLoading } from './loading-shape.js';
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
    const edges = row.locator('..');
    await expect(edges.locator('[data-more-edge="start"]')).toHaveCount(hidden.start ? 1 : 0);
    await expect(edges.locator('[data-more-edge="end"]')).toHaveCount(hidden.end ? 1 : 0);
  });
}

for (const narrow of ['fixed-dock', 'floating-dock'] as const) {
  for (const font of axes.font.values) {
    test(`cuts no label of an admin's ${narrow} at 390 px in ${font}, at any text size`, async ({
      page,
    }) => {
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
      for (const size of axes.textSize.values) {
        await page.locator('html').evaluate(
          (html, [attribute, value]) => {
            html.setAttribute(attribute, value);
          },
          [axes.textSize.attribute, size] as const,
        );
        const cut = await dock
          .locator('a > span')
          .evaluateAll((labels) =>
            labels
              .filter((label) => label.scrollWidth > label.clientWidth)
              .map((label) => label.textContent),
          );
        expect(cut, `at ${size}%`).toEqual([]);
        expect(await horizontalOverflow(page), `at ${size}%`).toBe(0);
      }
    });
  }
}

test('recovers the account itself once the connection is back, without a reload', async ({
  page,
}) => {
  let failing = true;
  await page.route('**/v1/session', (route) =>
    failing ? route.abort('internetdisconnected') : route.fulfill({ json: admin }),
  );
  await page.goto('/settings?section=account');
  await expect(unreachable(page)).toBeVisible();
  await expectAccessible(page);
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  failing = false;
  await page.getByRole('main').getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByText(`Você entrou como ${admin.email}.`)).toBeVisible();
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
});

test('does not bring an ended session back when the connection drops afterwards', async ({
  page,
}) => {
  let answer: 'session' | 'ended' | 'offline' = 'session';
  await page.route('**/v1/session', (route) => {
    if (answer === 'offline') return route.abort('internetdisconnected');
    return answer === 'session'
      ? route.fulfill({ json: admin })
      : route.fulfill({ status: 401, json: { error: { code: 'unauthorized' } } });
  });
  // Coming back to the tab reads the session again.
  const comeBack = () =>
    page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await page.goto('/settings?section=account');
  const email = page.getByText(`Você entrou como ${admin.email}.`);
  await expect(email).toBeVisible();

  answer = 'ended';
  await comeBack();
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible();
  answer = 'offline';
  await comeBack();
  await expect(unreachable(page)).toBeVisible();
  await expect(email).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toHaveCount(0);
});

test('offers the way home from a page that does not exist', async ({ page }) => {
  await page.goto('/pagina-que-nao-existe');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await expect(main.locator('svg[data-spot]')).toHaveCount(1);
  await expectAccessible(page);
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
  await expectAccessible(page);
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

  test('reaches devices, invites and the recovery kit from Conta', async ({ page }) => {
    await signedIn(page);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${databaseServer.origin}/settings?section=account`);
      await expect(page.getByRole('button', { name: 'Excluir minha conta' })).toBeVisible();
      await expectAccessible(page);
      for (const [link, heading] of [
        ['Dispositivos', 'Dispositivos'],
        ['Convites', 'Convites'],
        ['Seu kit de recuperação', 'Seu kit de recuperação'],
      ] as const) {
        await page.goto(`${databaseServer.origin}/settings?section=account`);
        await page
          .getByRole('navigation', { name: 'Mais da sua conta' })
          .getByRole('link', { name: link })
          .click();
        await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
      }
    }
  });

  test('says so when signing out fails, and forgets it once the person is out', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 500 });
    await signedIn(page);
    await page.goto(`${databaseServer.origin}/settings?section=account`);
    await page.route('**/v1/auth/sign-out', (route) => route.abort('internetdisconnected'));
    const leave = page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('button', { name: 'Sair', exact: true });
    await expect(page.getByRole('button', { name: 'Excluir minha conta' })).toBeVisible();
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await leave.click();
    const alert = page.getByRole('alert');
    await expect(alert).toHaveText('Não deu para sair agora. Tente de novo.');
    await expect(alert).toBeInViewport({ ratio: 1 });
    await expect(leave).toBeEnabled();

    await page.unroute('**/v1/auth/sign-out');
    await page.getByRole('main').getByRole('button', { name: 'Sair', exact: true }).click();
    await expectSignedOut(page);
    await expect(alert).toHaveCount(0);
  });

  test('keeps the width and the columns of a page while it loads', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signedIn(page);
    await family(page);
    for (const [path, columns] of [
      ['/family', false],
      ['/family/intake', true],
      ['/family/questions', false],
      ['/family/results', true],
      ['/family/plan', true],
      ['/compare', false],
      ['/reports', true],
      ['/departure', true],
      ['/recognition', true],
      ['/family/documents', false],
      ['/invites', true],
      ['/devices', true],
    ] as const) {
      await expectSameShapeWhileLoading(page, databaseServer.origin + path, {
        held: '**/v1/session',
        columns,
      });
    }
  });

  test('says so on the page the person moved to when signing out fails late', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signedIn(page);
    let fail: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      fail = resolve;
    });
    await page.route('**/v1/auth/sign-out', async (route) => {
      await held;
      await route.abort('internetdisconnected');
    });
    const menu = page.getByRole('navigation', { name: 'Navegação principal' });
    const asked = page.waitForRequest('**/v1/auth/sign-out');
    await menu.getByRole('button', { name: 'Sair', exact: true }).click();
    await asked;
    await menu.getByRole('link', { name: 'Relatórios', exact: true }).click();
    await expect(page).toHaveTitle('Relatórios · Arca');
    fail();
    const failure = page.getByText('Não deu para sair agora. Tente de novo.');
    await expect(failure).toBeVisible();
    await menu.getByRole('link', { name: 'Configurações', exact: true }).click();
    await expect(page).toHaveTitle('Configurações · Arca');
    await expect(failure).toHaveCount(0);
  });

  for (const [how, seesTheEnd] of [
    ['after this tab saw the session end', true],
    ['before this tab saw the session end', false],
  ] as const) {
    test(`shows nothing of an account to the next one, signed in from another tab ${how}`, async ({
      context,
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await signedIn(page);
      await page.goto(`${databaseServer.origin}/recovery-kit`);
      await page.getByRole('button', { name: 'Mostrar meu código' }).click();
      const code = page.getByRole('group', { name: 'Código de recuperação' });
      await expect(code).toBeVisible();

      const otherTab = await context.newPage();
      await otherTab.setViewportSize({ width: 1440, height: 900 });
      await otherTab.goto(`${databaseServer.origin}/`);
      if (!seesTheEnd) await page.route('**/v1/session', (route) => route.abort());
      await otherTab
        .getByRole('navigation', { name: 'Navegação principal' })
        .getByRole('button', { name: 'Sair', exact: true })
        .click();
      await expectSignedOut(otherTab);
      if (seesTheEnd) await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
      else await page.unroute('**/v1/session');

      await signedIn(otherTab);
      // The first tab stays in view all along, so only the other one's word can have told it.
      await expect(page.getByRole('button', { name: 'Mostrar meu código' })).toBeVisible();
      await expect(code).toHaveCount(0);
    });
  }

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
    const waiting = page.getByRole('button', { name: /^Falta informação para decidir/ });
    await expect.poll(height).toBeGreaterThan(1200);
    // A folded group the person opened is open again on the way back, so the page is as tall.
    if ((await waiting.count()) > 0) await waiting.click();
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
    await page.mouse.wheel(0, -500);
    await expect.poll(scrollY).toBe(400);
    await page.goto(`${databaseServer.origin}/v1/health`);
    await page.goBack();
    await expect.poll(scrollY).toBe(400);
  });
});
