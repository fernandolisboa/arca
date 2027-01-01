import type { DestinationComparison, SessionResponse } from '@arca/api-contract/client';
import { createServer, request as forward } from 'node:http';
import type { AddressInfo } from 'node:net';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { family, signedIn } from './case-accounts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { reportViolations, signedOut, watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.beforeEach(async ({ page }) => {
  await reportViolations(page);
});

async function activeServiceWorker(page: Page) {
  return page.evaluate(async () => {
    const { active } = await navigator.serviceWorker.ready;
    if (active?.state === 'activating') {
      await new Promise((resolve) => {
        active.addEventListener('statechange', resolve, { once: true });
      });
    }
    return { state: active?.state, url: active?.scriptURL };
  });
}

test('renders the home page in pt-BR with the API status', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/');

  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  await expect(page).toHaveTitle('Início · Arca');
  await expect(page.getByRole('heading', { level: 1, name: 'Arca' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Status do serviço' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Funcionando com limitações');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect(problems).toEqual([]);
});

test('opens on the Diário de bordo scene, beside the words on a desktop and above them on a phone', async ({
  page,
}) => {
  const problems = watchProblems(page);
  await signedOut(page);
  await page.goto('/');
  const hero = page.getByRole('region', {
    name: 'Assessoria de imigração para a sua família, do planejamento até a chegada.',
  });
  const scene = hero.locator('svg[data-scene="sea"]');
  await expect(scene).toHaveAttribute('aria-hidden', 'true');
  await expect(hero.getByRole('link', { name: 'Entrar' })).toBeVisible();

  const sceneBox = await scene.boundingBox();
  const titleBox = await hero.getByRole('heading', { level: 2 }).boundingBox();
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;
  if (wide) expect(sceneBox?.x).toBeGreaterThan((titleBox?.x ?? 0) + (titleBox?.width ?? 0) - 1);
  else expect(sceneBox?.y ?? 0).toBeLessThan(titleBox?.y ?? 0);
  expect(problems).toEqual([]);
});

test.describe('signed in', () => {
  test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
  test.beforeAll(async () => {
    await resetRateLimits();
  });

  test('shows the next step, the crossing and how far each person has got', async ({ page }) => {
    const problems = watchProblems(page);
    await signedIn(page);
    await family(page);
    await page.goto(databaseServer.origin);

    const hero = page.getByRole('region', { name: /, Ana\.$/ });
    await expect(hero.getByRole('heading', { level: 2 })).toBeVisible();
    await expect(
      hero.getByRole('heading', { level: 3, name: 'Conte o que a família quer' }),
    ).toBeVisible();
    await expect(hero.getByRole('link', { name: 'Escrever o relato' })).toBeVisible();
    await expect(hero.getByRole('link', { name: 'Continuar' })).toHaveCount(0);
    await expect(
      page.getByRole('heading', { level: 3, name: 'Responder ao questionário' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Continuar' })).toHaveAttribute(
      'href',
      '/family/questions',
    );

    const crossing = page.getByRole('region', { name: 'A travessia' });
    await expect(crossing.getByText('Etapa 2 de 3')).toBeVisible();
    const stages = crossing.getByRole('list', { name: 'Etapas do caso' }).getByRole('listitem');
    await expect(stages).toHaveCount(3);
    await expect(stages.nth(0)).toContainText('Feita');
    await expect(stages.nth(1)).toHaveAttribute('aria-current', 'step');
    await expect(stages.nth(1)).toContainText(/\d+ de \d+ respostas/);
    await expect(stages.nth(2)).toContainText('Depois das respostas');

    const people = crossing.getByRole('region', { name: 'Quem já respondeu' });
    for (const name of ['Ana', 'Criança']) {
      await expect(people.getByRole('progressbar', { name })).toHaveAttribute(
        'aria-valuetext',
        /^\d+ de \d+$/,
      );
    }
    const destinations = page.getByRole('article', { name: 'Destinos' });
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      const crossingBox = await crossing.boundingBox();
      const destinationsBox = await destinations.boundingBox();
      expect(destinationsBox?.y ?? 0).toBeCloseTo(crossingBox?.y ?? 1, 0);
      expect(destinationsBox?.x ?? 0).toBeGreaterThan(crossingBox?.x ?? 0);
    }
    await expect(
      page.getByRole('region', { name: 'Atalhos' }).getByRole('article', { name: 'Destinos' }),
    ).toHaveCount(0);

    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
    expect(problems).toEqual([]);
  });
});

async function chooseHomeStyle(
  page: Page,
  style: 'Mapa da travessia' | 'Painel sereno' | 'Diário de bordo',
) {
  await page.goto(`${databaseServer.origin}/settings?section=appearance`);
  await page
    .getByRole('group', { name: 'Estilo do início' })
    .getByRole('radio', { name: new RegExp(`^${style}( Padrão)?$`) })
    .check();
  await page.goto(databaseServer.origin);
}

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
}

/** The same case shows the same next step and stages whatever the home style (ADR-0047). */
async function expectSameStep(page: Page) {
  await expect(
    page.getByRole('heading', { level: 3, name: 'Conte o que a família quer' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 3, name: 'Responder ao questionário' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continuar' })).toHaveAttribute(
    'href',
    '/family/questions',
  );
  const stages = page.getByRole('list', { name: 'Etapas do caso' }).getByRole('listitem');
  await expect(stages).toHaveCount(3);
  await expect(stages.nth(0)).toContainText('Feita');
  await expect(stages.nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(stages.nth(1)).toContainText(/\d+ de \d+ respostas/);
  await expect(stages.nth(2)).toContainText('Depois das respostas');
  for (const name of ['Ana', 'Criança']) {
    await expect(
      page.getByRole('region', { name: 'Quem já respondeu' }).getByRole('progressbar', { name }),
    ).toHaveAttribute('aria-valuetext', /^\d+ de \d+$/);
  }
}

test.describe('home styles', () => {
  test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
  test.beforeAll(async () => {
    await resetRateLimits();
  });

  test('the map shows the crossing as islands on a dark band, still with motion off', async ({
    page,
  }) => {
    const problems = watchProblems(page);
    await signedIn(page);
    await family(page);
    await chooseHomeStyle(page, 'Mapa da travessia');

    const band = page.getByRole('region', { name: /, Ana\.$/ });
    await expect(band).toHaveAttribute('data-band', 'map');
    await expect(band.getByText('Etapa 2 de 3')).toBeVisible();
    await expectSameStep(page);
    const scene = band.locator('svg[data-scene="map"]');
    const wide = (page.viewportSize()?.width ?? 0) >= 640;
    if (wide) {
      await expect(scene).toBeVisible();
      await expect(scene.locator('[data-stop]')).toHaveCount(3);
      await expect(scene.locator('[data-stop="current"]')).toHaveCount(1);
    } else {
      await expect(scene).toBeHidden();
    }
    for (const name of ['Família', 'Destinos', 'Plano', 'Cofre']) {
      await expect(page.getByRole('article', { name, exact: true })).toBeVisible();
    }
    await expect(page.locator('svg[data-scene="sea"]')).toHaveCount(0);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    await expectNoAxeViolations(page);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    if (wide) {
      const leg = page.locator('svg[data-scene="map"] [data-leg="sailed"]');
      await expect(leg).toHaveCount(1);
      expect(await leg.evaluate((path) => getComputedStyle(path).strokeDashoffset)).toMatch(
        /^0(px)?$/,
      );
    }
    await expectNoAxeViolations(page);
    expect(problems).toEqual([]);
  });

  test('the dashboard keeps every block apart, so one failing read blanks nothing else', async ({
    page,
  }) => {
    const problems = watchProblems(page);
    const vaultReads: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/v1/vault')) vaultReads.push(request.url());
    });
    await signedIn(page);
    await family(page);
    await page.route('**/v1/case/plan', (request) =>
      request.fulfill({ status: 500, json: { error: 'internal' } }),
    );
    await chooseHomeStyle(page, 'Painel sereno');

    await expect(page.getByRole('region', { name: /, Ana\.$/ })).toBeVisible();
    await expectSameStep(page);
    const plan = page.getByRole('article', { name: 'Plano da família' });
    await expect(plan.getByRole('alert')).toHaveText('Não deu para carregar esta parte.');
    await expect(plan.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
    await expect(plan.getByRole('link', { name: 'Abrir o plano da família' })).toBeVisible();
    await page.unroute('**/v1/case/plan');
    await plan.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(plan.getByText('Nenhuma mudança no plano ainda.')).toBeVisible();
    await expect(plan.getByRole('alert')).toHaveCount(0);

    const destinations = page.getByRole('article', { name: 'Destinos no topo' });
    await expect(destinations.getByRole('status')).toHaveCount(0);
    await expect(destinations.getByRole('alert')).toHaveCount(0);
    await expect(destinations.getByRole('link', { name: 'Comparar destinos' })).toBeVisible();
    const reports = page.getByRole('article', { name: 'Relatórios' });
    await expect(reports.getByRole('status')).toHaveCount(0);
    await expect(reports.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('article', { name: 'Cofre' }).getByRole('link')).toHaveAttribute(
      'href',
      '/vault',
    );
    await expect(page.locator('svg[data-scene="sea"]')).toHaveCount(0);

    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      const first = await destinations.boundingBox();
      const second = await page
        .getByRole('article', { name: 'Família', exact: true })
        .boundingBox();
      expect(second?.y).toBe(first?.y);
      expect(second?.x ?? 0).toBeGreaterThan((first?.x ?? 0) + (first?.width ?? 0));
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    await expectNoAxeViolations(page);
    // The home never opens or counts the vault.
    expect(vaultReads).toEqual([]);
    // The plan's read fails on purpose; nothing else may.
    expect(problems.filter((problem) => !problem.includes('status of 500'))).toEqual([]);
  });
});

/** The tallest empty stretch of each card on the page, as a share of its height. */
async function emptiestCards(page: Page) {
  const cards = page.getByRole('main').locator('.shadow-card');
  expect(await cards.count()).toBeGreaterThan(3);
  return cards.evaluateAll((all) =>
    all.map((card) => {
      const box = card.getBoundingClientRect();
      const drawn = [...card.querySelectorAll('*')]
        .filter(
          (element) =>
            element.matches('svg, a, button, [role="progressbar"]') ||
            [...element.childNodes].some(
              (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim() !== '',
            ),
        )
        .map((element) => element.getBoundingClientRect())
        .filter(({ height }) => height > 0)
        .sort((a, b) => a.top - b.top);
      let edge = box.top;
      let gap = 0;
      for (const { top, bottom } of drawn) {
        gap = Math.max(gap, top - edge);
        edge = Math.max(edge, bottom);
      }
      gap = Math.max(gap, box.bottom - edge);
      return { card: card.querySelector('h2, h3')?.textContent, share: gap / box.height };
    }),
  );
}

/** The rows of cards that do not end together: a row is the cards that start at the same height. */
function unevenRows(page: Page) {
  return page
    .getByRole('main')
    .locator('.shadow-card')
    .evaluateAll((all) => {
      const rows = new Map<number, number[]>();
      for (const card of all) {
        const { top, bottom } = card.getBoundingClientRect();
        const row = Math.round(top);
        rows.set(row, [...(rows.get(row) ?? []), bottom]);
      }
      return [...rows].filter(([, bottoms]) => Math.max(...bottoms) - Math.min(...bottoms) > 1);
    });
}

const rankedCountries = ['PY', 'PT', 'ES', 'UY', 'IT'].map((country, index) => ({
  country,
  group: 'ranked',
  rank: index + 1,
  total: String(8 - index / 2),
  coverage: 100,
  scores: [],
  routeStatus: null,
  regions: [],
})) as unknown as DestinationComparison['countries'];

test.describe('cards and sky', () => {
  test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
  test.beforeAll(async () => {
    await resetRateLimits();
  });

  test('fills every card in each look, and shows the moon with the good night', async ({
    page,
  }) => {
    // No entrance animation, so a card is measured where the layout puts it.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signedIn(page);
    await family(page);
    // A saved brief is the state with the most on each card.
    await page.goto(`${databaseServer.origin}/family/intake`);
    await page.getByLabel('O relato da sua família').fill('Queremos morar perto do mar.');
    await page.getByRole('button', { name: 'Salvar o relato' }).click();
    await expect(page.getByText('Relato salvo', { exact: false })).toBeVisible();
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    // No comparison version is active here, so the totals are given to the home's own read.
    let ranked = false;
    await page.route('**/v1/comparison', async (route) => {
      const response = await route.fetch();
      const comparison = (await response.json()) as DestinationComparison;
      await route.fulfill({
        response,
        json: ranked ? { ...comparison, countries: rankedCountries } : comparison,
      });
    });
    const wide = (page.viewportSize()?.width ?? 0) >= 1024;
    const emptyCards = async () =>
      wide ? (await emptiestCards(page)).filter(({ share }) => share > 0.36) : [];
    const night = page.locator('main svg [data-sky="night"]');
    for (const style of ['Mapa da travessia', 'Painel sereno', 'Diário de bordo'] as const) {
      await page.clock.setFixedTime(new Date(2026, 11, 29, 9));
      await chooseHomeStyle(page, style);
      await expect(page.getByRole('heading', { level: 2, name: /^Bom dia/ })).toBeVisible();
      await expect(night).toHaveCount(0);

      await page.clock.setFixedTime(new Date(2026, 11, 29, 21));
      await page.reload();
      await expect(page.getByRole('heading', { level: 2, name: /^Boa noite/ })).toBeVisible();
      await expect(night).toHaveCount(1);

      const destinations = page.getByRole('article', { name: /^Destinos/ });
      ranked = false;
      await page.reload();
      await expect(destinations.getByText('Nenhum país tem nota ainda.')).toBeVisible();
      expect(await emptyCards(), `${style}, unranked`).toEqual([]);
      expect(await unevenRows(page), `${style}, unranked`).toEqual([]);
      // The destinations' drawing shows once, whichever size the card draws it in.
      await expect(
        destinations.locator('svg[data-spot="places"]').filter({ visible: true }),
      ).toHaveCount(style === 'Painel sereno' ? 0 : 1);

      ranked = true;
      await page.reload();
      await expect(destinations.getByRole('listitem').first()).toBeVisible();
      expect(await emptyCards(), `${style}, ranked`).toEqual([]);
      expect(await unevenRows(page), `${style}, ranked`).toEqual([]);
    }

    // An admin has one card more, Regras, which changes how the rows fall.
    await page.route('**/v1/session', async (route) => {
      const response = await route.fetch();
      const session = (await response.json()) as SessionResponse;
      await route.fulfill({ response, json: { ...session, admin: true } });
    });
    for (const style of ['Mapa da travessia', 'Painel sereno', 'Diário de bordo'] as const) {
      await chooseHomeStyle(page, style);
      await expect(page.getByRole('article', { name: /^Regras/ })).toBeVisible();
      await expect(
        page
          .getByRole('article', { name: /^Destinos/ })
          .getByRole('listitem')
          .first(),
      ).toBeVisible();
      expect(await emptyCards(), `${style}, admin`).toEqual([]);
      expect(await unevenRows(page), `${style}, admin`).toEqual([]);
    }
  });
});

test('activates the service worker without any violation', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/');
  expect(await activeServiceWorker(page)).toEqual({
    state: 'activated',
    url: 'http://127.0.0.1:4173/sw.js',
  });
  await page.reload();
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(
    'http://127.0.0.1:4173/sw.js',
  );
  await expect(page.getByRole('status')).toHaveText('Funcionando com limitações');
  expect(problems).toEqual([]);
});

test('never caches /v1 responses', async ({ page, context }) => {
  await page.goto('/');
  await activeServiceWorker(page);
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Funcionando com limitações');

  const cached = await page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) paths.push(new URL(request.url).pathname);
    }
    return paths;
  });
  expect(cached).toContain('/index.html');
  expect(cached.filter((path) => path === '/v1' || path.startsWith('/v1/'))).toEqual([]);
  expect(cached.filter((path) => path.endsWith('.map') || path === '/sw.js')).toEqual([]);

  // An excluded prefix never falls back to the shell, with or without a query string.
  for (const path of ['/v1/unknown', '/v1?x=1', '/internal?x=1']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
  await page.goto('/');

  // Offline, the shell still loads from the precache but the API status cannot.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Arca' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(
    'Não conseguimos falar com o serviço agora. Tente de novo em instantes.',
  );
  const retry = page
    .getByRole('region', { name: 'Status do serviço' })
    .getByRole('button', { name: 'Tentar de novo' });
  const box = await retry.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
});

test('serves pages from the network, so a header change reaches installed clients', async ({
  page,
  baseURL,
}) => {
  // A proxy in front of the server that can rewrite the CSP, as a header-only deploy would.
  const upstream = new URL(baseURL ?? '');
  let tightened = false;
  const proxy = createServer((incoming, outgoing) => {
    const upstreamRequest = forward(
      {
        host: upstream.hostname,
        port: upstream.port,
        path: incoming.url,
        method: incoming.method,
        headers: incoming.headers,
      },
      (response) => {
        const headers = { ...response.headers };
        const policy = headers['content-security-policy'];
        if (tightened && typeof policy === 'string') {
          headers['content-security-policy'] = `${policy}; upgrade-insecure-requests`;
        }
        outgoing.writeHead(response.statusCode ?? 502, headers);
        response.pipe(outgoing);
      },
    );
    incoming.pipe(upstreamRequest);
  });
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${String((proxy.address() as AddressInfo).port)}`;
  try {
    await page.goto(`${origin}/`);
    await activeServiceWorker(page);
    await page.reload();
    tightened = true;
    const response = await page.reload();
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    expect(response?.headers()['content-security-policy']).toMatch(/upgrade-insecure-requests$/);
  } finally {
    await page.close();
    // The service worker can hold a keep-alive connection open, which would stall close().
    proxy.closeAllConnections();
    await new Promise((resolve) => proxy.close(resolve));
  }
});

test('starts over from the network when the cached app script is not a script', async ({
  page,
}) => {
  await page.goto('/');
  await activeServiceWorker(page);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
  // What a deploy can leave in the precache: index.html stored under the entry script's URL.
  const replaced = await page.evaluate(async () => {
    const script = document.querySelector<HTMLScriptElement>('script[type="module"]');
    if (script === null) return 0;
    const entry = new URL(script.src).pathname;
    let count = 0;
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (new URL(request.url).pathname !== entry) continue;
        await cache.put(
          request,
          new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }),
        );
        count += 1;
      }
    }
    return count;
  });
  expect(replaced).toBe(1);

  const problems = watchProblems(page);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Arca' })).toBeVisible();
  // Only the poisoned entry goes: the offline fallback stays.
  expect(
    await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        if (await (await caches.open(name)).match('/index.html', { ignoreSearch: true })) {
          return true;
        }
      }
      return false;
    }),
  ).toBe(true);
  // The worker stays, so this browser keeps its push subscription.
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toMatch(
    /\/sw\.js$/,
  );
  expect(problems.filter((problem) => !problem.startsWith('Failed to load module script'))).toEqual(
    [],
  );
});

test('reloads once into the new version when a lazy chunk is gone after a deploy', async ({
  browser,
}) => {
  // Without the worker, so every request reaches the route below.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  let refuse = true;
  let refused = 0;
  await page.route(/\/assets\/vault\.lazy-[^/]+\.js$/, async (route) => {
    if (refuse) {
      refuse = false;
      refused += 1;
      await route.fulfill({ status: 404 });
    } else {
      await route.continue();
    }
  });
  const goToVault = () =>
    page.evaluate(() => {
      history.pushState(null, '', '/vault');
      dispatchEvent(new PopStateEvent('popstate'));
    });
  const vault = page.getByRole('heading', { level: 2, name: 'Cofre' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Arca' })).toBeVisible();

  await goToVault();
  await expect(vault).toBeVisible();
  expect(refused).toBe(1);

  // Within 30 seconds, a second failure shows the error instead of reloading again.
  await page.goto('/');
  refuse = true;
  await goToVault();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(refused).toBe(2);
  await context.close();
});
