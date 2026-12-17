import { createServer, request as forward } from 'node:http';
import type { AddressInfo } from 'node:net';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { family, signedIn } from './case-accounts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { reportViolations, watchProblems } from './problems.js';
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
  await expect(page).toHaveTitle('Arca');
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
  const retry = page.getByRole('button', { name: 'Tentar de novo' });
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
