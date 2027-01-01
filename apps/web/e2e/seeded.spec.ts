import AxeBuilder from '@axe-core/playwright';
import type {
  DestinationComparison,
  KnowledgeVersions,
  VersionView,
} from '@arca/api-contract/client';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { family, person, signedIn } from './case-accounts.js';
import { seededCredential, virtualAuthenticator, withoutAutofill } from './passkeys.js';
import {
  clearCorrectionRequests,
  clearKnowledgeDecisions,
  linkAccounts,
  resetRateLimits,
  restartSeededCounter,
  runSeed,
  startOverAdmins,
} from './postgres/accounts.js';
import { horizontalOverflow } from './layouts.js';
import { expectSameShapeWhileLoading } from './loading-shape.js';
import { reportViolations, watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');

/** The route these specs review; every other route keeps its stored activations. */
const eb5 = 'us-eb5';

test.beforeEach(async ({ page }) => {
  await reportViolations(page);
});

test('a seeded account signs in with its passkey (spec 0004, R2)', async ({ page }, testInfo) => {
  // One project only: the passkey's counter is shared, and a second fresh authenticator would
  // repeat it.
  test.skip(testInfo.project.name !== 'desktop', 'runs once, on the desktop project');
  // The enrollment tests empty the accounts after CI seeds them, so the seed runs again here.
  const [account] = await runSeed();
  if (account === undefined) throw new Error('the seed lists no account');
  await resetRateLimits();
  const problems = watchProblems(page);
  await virtualAuthenticator(page, seededCredential(account.passkey.label), {
    userId: account.id,
  });
  await withoutAutofill(page);

  await page.goto(`${databaseServer.origin}/sign-in`);
  await page.getByRole('button', { name: 'Entrar com chave de acesso' }).click();
  await expect(page.getByText(`Você entrou como ${account.email}.`)).toBeVisible();
  expect(problems).toEqual([]);
});

// In this file, after the sign-in above: both use the seed passkey, whose counter one shares.
test('the seed admin activates a version, reads and closes its reports, then rejects it (spec 0007, R7 and R8)', async ({
  browser,
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'runs once, on the desktop project');
  const [account] = await runSeed();
  if (account === undefined) throw new Error('the seed lists no account');
  await Promise.all([
    restartSeededCounter(account.id),
    clearKnowledgeDecisions(eb5),
    resetRateLimits(),
  ]);
  const problems = watchProblems(page);
  await virtualAuthenticator(page, seededCredential(account.passkey.label), {
    userId: account.id,
  });
  await withoutAutofill(page);
  await page.goto(`${databaseServer.origin}/sign-in`);
  await page.getByRole('button', { name: 'Entrar com chave de acesso' }).click();
  await expect(page.getByText(`Você entrou como ${account.email}.`)).toBeVisible();
  const { version, fallback } = await eb5InEffect(page);

  for (const width of [820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectSameShapeWhileLoading(page, `${databaseServer.origin}/knowledge`, {
      held: '**/v1/knowledge/versions',
      columns: true,
    });
  }

  await page.goto(`${databaseServer.origin}/settings`);
  await page
    .getByRole('navigation', { name: 'Categorias' })
    .getByRole('link', { name: 'Base de conhecimento' })
    .click();
  await page.getByRole('link', { name: 'Abrir as regras' }).click();
  // A wide screen opens on the countries down the side; the picked one's lists sit side by side.
  const countries = page.getByRole('navigation', { name: 'Países' });
  const usa = countries.getByRole('button', { name: 'Estados Unidos', exact: true });
  await usa.click();
  await expect(usa).toHaveAttribute('aria-pressed', 'true');
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // No tab sits past the right edge, where a phone would cut it.
    // Read at once: resizing swaps the lists, and a tab that goes away cannot be measured alone.
    await expect
      .poll(() =>
        page
          .getByRole('tab')
          .evaluateAll((all) => Math.max(...all.map((tab) => tab.getBoundingClientRect().right))),
      )
      .toBeLessThanOrEqual(width);
    await expectNoAxeViolations(page);
  }
  const proposed = page.getByRole('region', { name: 'Propostas', exact: true });
  await proposed
    .getByRole('button', {
      name: new RegExp(`^EB-5, investidor imigrante .* versão ${version}\\b`),
    })
    .click();
  await expect(
    page.getByRole('heading', { level: 3, name: new RegExp(`EB-5.* versão ${version}\\b`) }),
  ).toBeVisible();
  // The stored title stays in sight under the translated one.
  await expect(page.getByText('EB-5 immigrant investor (permanent residence)')).toBeVisible();
  // The review is a wizard: Next and Back move one step, the step list jumps to any of them.
  await expect(page.getByRole('region', { name: 'O que mudou' })).toBeVisible();
  await page.getByRole('button', { name: 'Próximo: Configurações da versão' }).click();
  await expect(
    page.getByRole('heading', { level: 4, name: 'Configurações da versão' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page.getByRole('region', { name: 'O que mudou' })).toBeVisible();
  await reviewStep(page, 'Requisitos');
  await expect(page.getByRole('region', { name: 'Requisitos' })).toContainText(
    'soma dos bens fáceis de transformar em dinheiro da unidade é maior ou igual a',
  );
  await reviewStep(page, 'Fontes');
  await expect(page.getByRole('region', { name: 'Fontes' })).toContainText('https://');
  // On a phone the step list scrolls on its own; the page never scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await horizontalOverflow(page)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await reviewStep(page, 'Decisão');
  await page.getByRole('button', { name: 'Resumir regra' }).click();
  const summary = page.getByRole('region', { name: 'Resumo feito pelo Arca' });
  await expect(summary.getByText('Resumo de teste de EB-5')).toBeVisible();
  await expect(summary).toContainText('O Arca usa IA e pode errar.');
  // The server keeps the summary, so it is still there after a reload, with no button to ask again.
  // A stored summary starts folded under its title, and the title opens it.
  await page.reload();
  await usa.click();
  await proposed
    .getByRole('button', {
      name: new RegExp(`^EB-5, investidor imigrante .* versão ${version}\\b`),
    })
    .click();
  const summaryToggle = summary.getByRole('button', { name: 'Resumo feito pelo Arca' });
  await expect(summaryToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(summary.getByText('Resumo de teste de EB-5')).toBeHidden();
  await summaryToggle.click();
  await expect(summaryToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(summary.getByText('Resumo de teste de EB-5')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resumir regra' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Etiquetas' })).toContainText('investment');
  await reviewStep(page, 'Decisão');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
  ).toEqual([]);

  // A hand edit whose page does not back it is refused with the reason, and nothing is stored.
  const proposal = page.getByRole('region', { name: 'Revisão da proposta' });
  // With no lists to read, the review waits folded behind its title, still saying where the
  // version came from; editing an item opens it.
  const proposalToggle = proposal.getByRole('button', { name: 'Revisão da proposta' });
  await expect(proposalToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(
    proposal.getByText('Esta versão não veio de um pedido de atualização', { exact: false }),
  ).toBeVisible();
  await proposal.getByRole('button', { name: 'Editar item' }).click();
  await expect(proposalToggle).toHaveAttribute('aria-expanded', 'true');
  await proposal.getByLabel('Endereço da página oficial').fill('https://example.gov/not-cited');
  await proposal.getByLabel('Nome da página').fill('Página sintética');
  await proposal.getByLabel('Trecho da página que confirma o item').fill('Um trecho sintético.');
  await proposal.getByRole('button', { name: 'Conferir e salvar' }).click();
  await expect(proposal.getByText(/^O Arca não salvou\./)).toBeVisible();
  // The page is on no official host of the country, which code names first.
  await expect(
    proposal
      .getByRole('listitem')
      .filter({ hasText: 'An official source is on a pinned official host' }),
  ).toHaveCount(1);

  const stepUp = page.waitForRequest((request) =>
    request.url().endsWith('/v1/auth/step-up/options'),
  );
  const activation = page.waitForRequest((request) =>
    request.url().endsWith('/v1/knowledge/versions/activate'),
  );
  await page.getByRole('button', { name: 'Ativar esta versão' }).click();
  await expect(page.getByText('Para valer, a decisão pede a sua chave de acesso.')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar com a chave de acesso' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Versão ativada.' })).toBeVisible();
  // The passkey approves the content and cases hashes the screen showed (ADR-0031).
  const asked = (await stepUp).postDataJSON() as {
    purpose: string;
    target: { action: string; fields: Record<string, string> };
  };
  expect(asked).toMatchObject({
    purpose: 'knowledge_decision',
    target: { action: 'activateVersion' },
  });
  expect(Object.keys(asked.target.fields).sort()).toEqual(['casesHash', 'contentHash']);
  expect((await activation).postDataJSON()).toEqual({ routeId: eb5, number: Number(version) });
  // The version's own state, then the same state in the route's history below it.
  await expect(page.getByText('Versão ativa', { exact: true })).toHaveCount(2);

  await memberReportsARequirement(browser);
  await page.reload();
  await countries.getByRole('button', { name: 'Estados Unidos', exact: true }).click();
  await page.getByRole('tab', { name: /^Pedidos e avisos/ }).click();
  const reports = page.getByRole('region', { name: 'Avisos de regra errada' });
  await expect(reports).toContainText(new RegExp(`EB-5.* \\(versão ${version}\\), requisito`));
  await expect(reports).toContainText(/valor errado: \d+ avisos?/);
  await expect(reports).not.toContainText('Uma observação sintética');
  for (const close of await reports
    .getByRole('button', { name: 'Já pesquisei, encerrar os avisos' })
    .all()) {
    await close.click();
  }
  await expect(reports).toContainText('Nenhum aviso aberto.');
  await page.getByRole('tab', { name: 'Regras' }).click();
  await page
    .getByRole('region', { name: 'Ativas', exact: true })
    .getByRole('button', {
      name: new RegExp(`^EB-5, investidor imigrante .* versão ${version}\\b`),
    })
    .click();

  await reviewStep(page, 'Decisão');
  await page.getByRole('button', { name: 'Recusar esta versão' }).click();
  await expect(
    page.getByText(
      new RegExp(
        `Hoje a rota usa esta versão\\. Se recusar, ${
          fallback === null ? 'a rota fica sem versão' : `ela passa para a versão ${fallback}`
        }`,
      ),
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar com a chave de acesso' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Versão recusada.' })).toBeVisible();
  await expect(page.getByText('Esta versão foi recusada e não volta a ser usada.')).toBeVisible();
  expect(problems).toEqual([]);
});

// In this file, after the tests above, for the same reason.
test('the seed admin reviews, activates and rejects a comparison version (ADR-0026)', async ({
  browser,
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'runs once, on the desktop project');
  // A second account builds a family and saves each comparison change, one answer at a time.
  test.setTimeout(90_000);
  const [account] = await runSeed();
  if (account === undefined) throw new Error('the seed lists no account');
  await Promise.all([
    restartSeededCounter(account.id),
    clearKnowledgeDecisions(eb5),
    resetRateLimits(),
  ]);
  const problems = watchProblems(page);
  await virtualAuthenticator(page, seededCredential(account.passkey.label), {
    userId: account.id,
  });
  await withoutAutofill(page);
  await page.goto(`${databaseServer.origin}/sign-in`);
  await page.getByRole('button', { name: 'Entrar com chave de acesso' }).click();
  await expect(page.getByText(`Você entrou como ${account.email}.`)).toBeVisible();

  await page.goto(`${databaseServer.origin}/knowledge`);
  await page
    .getByRole('navigation', { name: 'Países' })
    .getByRole('button', { name: 'Comparar destinos', exact: true })
    .click();
  const proposed = page.getByRole('region', { name: 'Propostas', exact: true });
  await proposed.getByRole('button', { name: /^Comparar destinos · versão 1\b/ }).click();
  await expect(
    page.getByRole('heading', { level: 3, name: 'Comparar destinos · versão 1' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Critérios' })).toContainText('cost-of-living');
  const indicators = page.getByRole('region', { name: 'Indicadores dos países' });
  await expect(indicators).toContainText('Site: data.worldbank.org');
  await expect(
    indicators.getByRole('table', { name: /^Valores de Intentional homicides/ }),
  ).toContainText('Argentina');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await horizontalOverflow(page)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
  ).toEqual([]);

  const stepUp = page.waitForRequest((request) =>
    request.url().endsWith('/v1/auth/step-up/options'),
  );
  const activation = page.waitForRequest((request) =>
    request.url().endsWith('/v1/knowledge/comparisons/activate'),
  );
  await page.getByRole('button', { name: 'Ativar esta versão' }).click();
  await page.getByRole('button', { name: 'Confirmar com a chave de acesso' }).click();
  await expect(page.getByRole('status')).toHaveText('Versão ativada.');
  expect((await stepUp).postDataJSON()).toMatchObject({
    purpose: 'knowledge_decision',
    target: { action: 'activateComparison' },
  });
  expect((await activation).postDataJSON()).toEqual({ comparisonId: 'destinations', number: 1 });
  await expect(page.getByText('Versão ativa', { exact: true })).toBeVisible();

  await memberCompares(browser);

  await page.getByRole('button', { name: 'Recusar esta versão' }).click();
  await expect(
    page.getByText('Hoje a comparação usa esta versão. Se recusar, ela fica sem dados de países'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar com a chave de acesso' }).click();
  await expect(page.getByRole('status')).toHaveText('Versão recusada.');
  await expect(page.getByText('Esta versão foi recusada e não volta a ser usada.')).toBeVisible();
  expect(problems).toEqual([]);
});

// In this file, after the tests above, for the same reason.
test('the seed admin gives a member of the case the admin role and takes it away (ADR-0027)', async ({
  browser,
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'runs once, on the desktop project');
  const [account] = await runSeed();
  if (account === undefined) throw new Error('the seed lists no account');
  await Promise.all([
    restartSeededCounter(account.id),
    resetRateLimits(),
    startOverAdmins(account.id),
  ]);
  const problems = watchProblems(page);
  await virtualAuthenticator(page, seededCredential(account.passkey.label), {
    userId: account.id,
  });
  await withoutAutofill(page);
  await page.goto(`${databaseServer.origin}/sign-in`);
  await page.getByRole('button', { name: 'Entrar com chave de acesso' }).click();
  await expect(page.getByText(`Você entrou como ${account.email}.`)).toBeVisible();

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  const member = await signedIn(memberPage);
  await linkAccounts(account.id, member);
  await page.goto(`${databaseServer.origin}/family`);
  await page.getByLabel('Seu nome').fill('Ana');
  await page.getByRole('button', { name: 'Começar o caso' }).click();
  await expect(page.getByText('Ana (você)')).toBeVisible();
  const joined = await page.request.post(`${databaseServer.origin}/v1/case/members`, {
    headers: { origin: databaseServer.origin },
    data: { accountId: member, displayName: 'Bruno' },
  });
  expect(joined.status()).toBe(200);
  expect(await rulesLinkAfterReload(memberPage)).toBe(false);

  await page.reload();
  await expect(
    (await person(page, 'Ana (você)')).getByText('Administrador', { exact: true }),
  ).toBeVisible();
  const bruno = await person(page, 'Bruno');
  await expect(bruno.getByText('Administrador', { exact: true })).toHaveCount(0);
  const stepUp = page.waitForRequest((request) =>
    request.url().endsWith('/v1/auth/step-up/options'),
  );
  await bruno.getByRole('button', { name: 'Tornar administrador' }).click();
  await bruno.getByRole('button', { name: 'Sim, tornar administrador' }).click();
  await expect(bruno.getByText('Administrador', { exact: true })).toBeVisible();
  expect((await stepUp).postDataJSON()).toMatchObject({
    purpose: 'admin_grant',
    target: { action: 'grantAdmin', targets: [member] },
  });
  expect(await rulesLinkAfterReload(memberPage)).toBe(true);

  await bruno.getByRole('button', { name: 'Tirar o papel de administrador' }).click();
  await bruno.getByRole('button', { name: 'Sim, tirar o papel de administrador' }).click();
  await expect(bruno.getByRole('button', { name: 'Tornar administrador' })).toBeVisible();
  await expect(bruno.getByText('Administrador', { exact: true })).toHaveCount(0);
  expect(await rulesLinkAfterReload(memberPage)).toBe(false);
  await memberContext.close();
  expect(problems).toEqual([]);
});

test('the seed admin points out an error on a version and closes the request (ADR-0029)', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'runs once, on the desktop project');
  const [account] = await runSeed();
  if (account === undefined) throw new Error('the seed lists no account');
  await Promise.all([
    restartSeededCounter(account.id),
    clearKnowledgeDecisions(eb5),
    clearCorrectionRequests(),
    resetRateLimits(),
  ]);
  const problems = watchProblems(page);
  await virtualAuthenticator(page, seededCredential(account.passkey.label), {
    userId: account.id,
  });
  await withoutAutofill(page);
  await page.goto(`${databaseServer.origin}/sign-in`);
  await page.getByRole('button', { name: 'Entrar com chave de acesso' }).click();
  await expect(page.getByText(`Você entrou como ${account.email}.`)).toBeVisible();
  const { version } = await eb5InEffect(page);

  await page.goto(`${databaseServer.origin}/knowledge`);
  await page
    .getByRole('navigation', { name: 'Países' })
    .getByRole('button', { name: 'Estados Unidos', exact: true })
    .click();
  const proposed = page.getByRole('region', { name: 'Propostas', exact: true });
  await proposed
    .getByRole('button', {
      name: new RegExp(`^EB-5, investidor imigrante .* versão ${version}\\b`),
    })
    .click();
  await page.getByRole('button', { name: 'Apontar erro' }).first().click();
  const form = page.getByRole('form', { name: 'Apontar erro na regra' });
  await expect(form).toContainText('Não coloque dados pessoais');
  await form.getByLabel('O que está errado?').fill('O valor mínimo mudou.');
  await form.getByRole('button', { name: 'Adicionar link' }).click();
  await form.getByLabel('Link').fill('https://www.uscis.gov/eb-5');
  const chooser = page.waitForEvent('filechooser');
  await form.getByRole('button', { name: 'Anexar arquivo' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'eb5-synthetic.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Synthetic copy of an official page.\n'),
  });
  await expect(form).toContainText('Anexado');
  const copyOf = form.getByLabel('Este arquivo é cópia de qual página da regra?');
  await copyOf.selectOption({ index: 1 });
  const pageUrl = await copyOf.inputValue();
  expect(pageUrl).toMatch(/^https:\/\//);
  const filed = page.waitForRequest(
    (request) => request.url().endsWith('/v1/knowledge/corrections') && request.method() === 'POST',
  );
  await form.getByRole('button', { name: 'Enviar pedido' }).click();
  expect((await filed).postDataJSON()).toEqual({
    routeId: eb5,
    versionNumber: Number(version),
    item: { kind: 'version', key: null },
    note: 'O valor mínimo mudou.',
    sources: [
      { kind: 'link', url: 'https://www.uscis.gov/eb-5' },
      { kind: 'file', uploadId: expect.any(String) as unknown, pageUrl },
    ],
  });
  await expect(page.getByText('Pedido enviado.')).toBeVisible();

  const requests = page.getByRole('region', { name: 'Pedidos de correção' });
  await expect(requests).toContainText('Aberto');
  await expect(requests).toContainText('Versão inteira');
  await expect(requests).toContainText('https://www.uscis.gov/eb-5');
  await expect(requests).toContainText('Texto de');
  await expect(requests).toContainText('Cópia da página');
  const saved = page.waitForEvent('download');
  await requests.getByRole('button', { name: 'Baixar arquivo' }).click();
  expect((await saved).suggestedFilename()).toBe('pedido-de-correcao-arquivo-2.txt');

  await expect(requests).toContainText('Aberto');
  await requests.getByRole('button', { name: 'Fechar pedido' }).click();
  await expect(requests).toContainText('Fechado');
  await expect(requests.getByRole('button', { name: 'Fechar pedido' })).toHaveCount(0);
  expect(problems).toEqual([]);
});

/**
 * Reloads the home page and answers whether the session says admin and the navigation shows
 * Regras; the two must agree.
 */
async function rulesLinkAfterReload(page: Page): Promise<boolean> {
  const [session] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/v1/session')),
    page.goto(`${databaseServer.origin}/`),
  ]);
  const { admin } = (await session.json()) as { admin: boolean };
  const rules = page.getByRole('link', { name: 'Regras', exact: true });
  await (admin ? expect(rules.first()).toBeVisible() : expect(rules).toHaveCount(0));
  return admin;
}

/** Jumps to one step of a version's review from its step list. */
async function reviewStep(page: Page, name: string) {
  await page
    .getByRole('navigation', { name: 'Passos da revisão' })
    .getByRole('button', { name: new RegExp(`^${name}\\b`) })
    .click();
  await expect(page.getByRole('heading', { level: 4, name })).toBeFocused();
}

/** Another account, in its own browser, reports a requirement of the active version (R8). */
async function memberReportsARequirement(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);
  await page.getByRole('link', { name: 'Ver as rotas para a família' }).click();
  // The search opens whichever group holds the route.
  await page.getByRole('searchbox', { name: 'Buscar país ou rota' }).fill('EB-5');
  // The list opens a route for one member in the panel beside it, its titles in Portuguese.
  await page
    .getByRole('region', {
      name: 'Rotas da família, com a situação de cada pessoa como requerente principal',
    })
    .getByRole('button', { name: /^EB-5, investidor imigrante .* como requerente principal/ })
    .first()
    .click();
  const panel = page.getByRole('complementary', { name: 'Detalhes da rota' });
  await expect(
    panel.getByRole('heading', { level: 3, name: /^EB-5, investidor imigrante/ }),
  ).toBeVisible();
  await panel.getByRole('button', { name: 'Avisar regra errada' }).first().click();
  const form = page.getByRole('form', { name: 'Avisar regra errada' });
  await form
    .getByRole('group', { name: 'O que parece errado?' })
    .getByRole('radio', { name: 'O valor está errado', exact: true })
    .check();
  await form.getByLabel('Quer contar mais? (opcional)').fill('Uma observação sintética');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
  await form.getByRole('button', { name: 'Enviar aviso' }).click();
  await expect(
    page.getByText('Aviso enviado. Quem revisa as regras vai conferir esta regra.'),
  ).toBeVisible();
  expect(problems).toEqual([]);
  await context.close();
}

/**
 * Another account, in its own browser, compares destinations on the active comparison version
 * (#316): with weights that leave only climate counting, Arca's suggested stars rank every country
 * (ADR-0035), the account's own stars win over them, and hiding a country moves the next one up. Every number on the screen comes from the API. A wide screen
 * shows the table, with the weights on top of the columns; a phone shows a card per country.
 */
async function memberCompares(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Comparar destinos', exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: 'Comparar destinos' })).toBeVisible();
  const ranking = page.getByRole('region', { name: 'Seu ranking' });
  const places = ranking.getByRole('rowheader').filter({ hasText: /º lugar/ });
  await expect(places.first()).toHaveText(/^1º lugar /);
  await expectCompactTable(page);
  // Hiding a country and its regions wait in the row's details, which open by keyboard too.
  const openDetails = async (country: string) => {
    await ranking.getByRole('button', { name: `Detalhes de ${country}` }).press('Enter');
  };
  // Each change is saved as it is made; the next step waits for the API's answer.
  const saved = async (change: Promise<unknown>) => {
    const answer = page.waitForResponse((response) =>
      response.url().endsWith('/v1/comparison/preferences'),
    );
    await change;
    expect((await answer).status()).toBe(200);
  };

  const weight = (criterion: string) =>
    ranking.getByRole('combobox', { name: `Peso ${criterion}` });
  // Every criterion but climate is weighed 0; the personal ones now score from suggestions too.
  for (const criterion of [
    'Custo de vida',
    'Segurança',
    'Saúde',
    'Idioma',
    'Escolas',
    'Emprego na sua área',
    'Impostos',
    'Distância do Brasil',
    'Comunidade brasileira',
  ]) {
    await saved(weight(criterion).selectOption('0'));
  }
  await saved(weight('Clima').selectOption('5'));
  // Australia and Paraguay get 5 suggested stars in suggested-ratings/1.json and tie at 10; the
  // country code breaks the tie. A new ratings file may change this order.
  await expect(places.nth(0)).toHaveText(/^1º lugar Austrália/);
  await expect(places.nth(1)).toHaveText(/^2º lugar Paraguai/);
  await expect(ranking).not.toContainText('Poucos dados');

  // A click, not check(): the rated country can move to another group as soon as the API answers.
  const rate = (country: string, stars: string) =>
    saved(
      ranking
        .getByRole('group', { name: `Sua nota para Clima em ${country}` })
        .getByRole('radio', { name: stars })
        .click(),
    );
  await rate('Portugal', '2 estrelas de 5');
  await rate('Uruguai', '5 estrelas de 5');
  // Uruguay now ties them at 10 and comes last of the three by country code.
  await expect(places.nth(2)).toHaveText(/^3º lugar Uruguai/);
  await expect(ranking.getByRole('row').filter({ hasText: '3º lugar Uruguai' })).toContainText(
    'nota final 10 de 10',
  );
  await expect(ranking.getByRole('row').filter({ hasText: 'lugar Portugal' })).toContainText(
    'nota final 2,5 de 10',
  );
  // A country's regions rank with the same weights (ADR-0042): with climate alone, Madeira's
  // suggested 5 stars in regions/1.json lead Portugal. A new regions file may change this.
  await openDetails('Portugal');
  await ranking.getByRole('button', { name: 'Ver as 20 regiões de Portugal' }).click();
  await expect(
    ranking.getByRole('rowheader').filter({ hasText: 'lugar em Portugal' }).first(),
  ).toHaveText(/^1º lugar em Portugal Madeira/);
  await ranking.getByRole('button', { name: 'Esconder as regiões de Portugal' }).click();
  await openDetails('Portugal');

  // A suggestion shows where it comes from, and one tap keeps it as the account's own stars.
  await openDetails('Paraguai');
  await expect(ranking).toContainText('Sugestão do Arca: 5 estrelas');
  await saved(
    ranking.getByRole('button', { name: 'Usar esta nota para Clima em Paraguai' }).click(),
  );
  await expect(
    ranking
      .getByRole('group', { name: 'Sua nota para Clima em Paraguai' })
      .getByRole('radio', { name: '5 estrelas de 5' }),
  ).toBeChecked();

  // The filter narrows the table without changing the ranking.
  await page.getByRole('searchbox', { name: 'Buscar país' }).fill('urug');
  await expect(ranking.getByRole('rowheader')).toHaveText([/^3º lugar Uruguai/]);
  await page.getByRole('searchbox', { name: 'Buscar país' }).fill('');
  await page.getByRole('radio', { name: 'Sem nota' }).check();
  await expect(places).toHaveCount(0);
  await page.getByRole('radio', { name: 'Todos' }).check();

  await openDetails('Uruguai');
  await saved(ranking.getByRole('button', { name: 'Ocultar Uruguai' }).press('Enter'));
  await expect(places.nth(2)).not.toHaveText(/Uruguai/);
  const hidden = page.getByRole('region', { name: 'Países ocultos' });
  await expect(hidden).toContainText('Uruguai');
  // A suggestion becomes a column at its weight, and the last step can be undone.
  // The suggestions wait behind a fold once a ranking shows.
  const own = page.getByRole('region', { name: 'Seus critérios' });
  await expect(own.getByRole('button', { name: 'Pedir sugestões ao Arca' })).toBeHidden();
  await own.getByRole('button', { name: 'Sugestões e critérios próprios' }).click();
  await saved(own.getByRole('button', { name: 'Usar Voo direto para o Brasil' }).click());
  await expect(weight('Voo direto para o Brasil')).toHaveValue('2');
  await saved(own.getByRole('button', { name: 'Desfazer' }).click());
  await expect(weight('Voo direto para o Brasil')).toHaveCount(0);
  await saved(own.getByRole('button', { name: 'Tirar Custo da moradia das sugestões' }).click());
  await expect(own.getByText('Custo da moradia', { exact: true })).toHaveCount(0);
  await saved(own.getByRole('button', { name: 'Desfazer' }).click());
  await expect(own.getByText('Custo da moradia', { exact: true })).toBeVisible();
  // The Arca's suggestions, from the scripted model here, leave out what the screen already has.
  await own.getByRole('button', { name: 'Pedir sugestões ao Arca' }).click();
  await expect(
    own.getByRole('button', { name: 'Usar Licença-maternidade e paternidade' }),
  ).toBeVisible();
  await expect(own.getByRole('button', { name: 'Usar Custo de vida' })).toHaveCount(0);

  // A hidden country stays reachable whatever the filter.
  await page.getByRole('searchbox', { name: 'Buscar país' }).fill('port');
  await expect(hidden).toContainText('Uruguai');
  await page.getByRole('searchbox', { name: 'Buscar país' }).fill('');

  // The choices are the account's own and come back on the next visit.
  await page.reload();
  await expect(places.nth(0)).toHaveText(/^1º lugar Austrália/);
  await expect(weight('Clima')).toHaveValue('5');
  // The table scrolls inside its card; the page itself never scrolls sideways.
  expect(await horizontalOverflow(page)).toBe(0);
  await expectNoAxeViolations(page);

  await page.setViewportSize({ width: 390, height: 844 });
  const cards = ranking.getByRole('heading', { level: 4 });
  await expect(cards.nth(0)).toHaveText('1º lugar Austrália');
  // The ranking starts with its first countries, the others behind a fold that a search ignores.
  const cardsShown = ranking.getByRole('article');
  await expect(cardsShown).toHaveCount(8);
  await page.getByRole('searchbox', { name: 'Buscar país' }).fill('u');
  await expect(ranking.getByRole('button', { name: /^Mais \d+ países$/ })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Buscar país' }).fill('');
  await ranking.getByRole('button', { name: /^Mais \d+ países$/ }).click();
  expect(await cardsShown.count()).toBeGreaterThan(10);
  // Cards stay compact until opened: what keeps the phone page short.
  const heights = await ranking
    .getByRole('article')
    .evaluateAll((all) => all.map((card) => card.getBoundingClientRect().height));
  expect(Math.max(...heights)).toBeLessThanOrEqual(170);
  const suggestions = page.getByRole('button', { name: 'Pedir sugestões ao Arca' });
  await expect(suggestions).toBeHidden();
  await page.getByText('Sugestões e critérios próprios').click();
  await expect(suggestions).toBeVisible();
  // A card opens to each criterion's name with its score, and a criterion to its stars.
  await ranking.getByRole('button', { name: 'Notas por critério: Austrália' }).click();
  const scores = ranking.getByRole('article', { name: /Austrália/ });
  await scores.getByText('Clima', { exact: true }).click();
  await expect(
    scores.getByRole('group', { name: 'Sua nota para Clima em Austrália' }),
  ).toBeVisible();
  expect(await horizontalOverflow(page)).toBe(0);
  await expectNoAxeViolations(page);

  await saved(hidden.getByRole('button', { name: 'Mostrar de novo: Uruguai' }).click());
  await expect(cards.nth(2)).toHaveText('3º lugar Uruguai');
  await expectOneActivationMessage(page);
  expect(problems).toEqual([]);
  await context.close();
}

/**
 * On a 1440 px screen a country takes at most 72 px, and the criteria past the
 * edge are announced: they scroll under the country and its final score, which stay put.
 */
async function expectCompactTable(page: Page) {
  const size = page.viewportSize();
  await page.setViewportSize({ width: 1440, height: 900 });
  const table = page.getByRole('region', { name: 'Tabela de comparação' });
  const rows = table
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: /^Detalhes de / }) });
  const heights = await rows.evaluateAll((all) =>
    all.map((row) => row.getBoundingClientRect().height),
  );
  expect(heights.length).toBeGreaterThan(10);
  expect(Math.max(...heights)).toBeLessThanOrEqual(72);

  const total = table.getByRole('columnheader', { name: 'Nota final' });
  const before = await total.boundingBox();
  const back = page.getByRole('button', { name: 'Critérios anteriores' });
  await expect(back).toBeDisabled();
  await page.getByRole('button', { name: 'Mais critérios' }).click();
  await expect(back).toBeEnabled();
  await expect.poll(async () => (await total.boundingBox())?.x).toBe(before?.x);
  await back.click();
  await expect(back).toBeDisabled();
  await expect(back).toBeFocused();
  expect(await horizontalOverflow(page)).toBe(0);

  const select = await table.getByRole('combobox', { name: 'Peso Clima' }).boundingBox();
  expect(select?.height).toBeGreaterThanOrEqual(44);

  // At the largest text size on the narrowest window with a table, the criteria still show.
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.evaluate(() => {
    document.documentElement.dataset['textSize'] = '150';
  });
  // A focused weight comes into view between the country column and the box's right edge.
  await table.getByRole('combobox', { name: 'Peso Clima' }).focus();
  await expect
    .poll(() =>
      table.evaluate((box) => {
        const left = box.querySelector('thead th')?.getBoundingClientRect().right ?? Infinity;
        const select = document.activeElement?.getBoundingClientRect();
        return (
          select !== undefined &&
          select.x >= left &&
          select.right <= box.getBoundingClientRect().right
        );
      }),
    )
    .toBe(true);
  await page.evaluate(() => {
    document.documentElement.dataset['textSize'] = '100';
  });
  if (size !== null) await page.setViewportSize(size);
}

/** Without an active version, a pending one is said once, not beside a second message. */
async function expectOneActivationMessage(page: Page) {
  const comparison = (url: URL) => url.pathname === '/v1/comparison';
  await page.route(comparison, async (route) => {
    const response = await route.fetch();
    const answer = (await response.json()) as DestinationComparison;
    await route.fulfill({ response, json: { ...answer, version: null, pendingNewer: true } });
  });
  await page.reload();
  await expect(page.getByText(/^Os critérios dos países ainda aguardam ativação/)).toBeVisible();
  await expect(page.getByText(/^Há dados mais novos/)).toHaveCount(0);
  await page.unroute(comparison);
}

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
}

/**
 * The EB-5 version the server selects today and the one it would fall back to on rejection, from
 * the admin's own API: evaluations run on the real clock, so a version dated in the future takes
 * over on its date.
 */
async function eb5InEffect(page: Page): Promise<{ version: string; fallback: string | null }> {
  const api = `${databaseServer.origin}/v1/knowledge/versions`;
  const list = await page.request.get(api);
  expect(list.status()).toBe(200);
  const { versions } = (await list.json()) as KnowledgeVersions;
  for (const { routeId, number } of versions) {
    if (routeId !== eb5) continue;
    const view = await page.request.get(`${api}/view`, {
      params: { routeId, number: String(number) },
    });
    expect(view.status()).toBe(200);
    const { rejection } = (await view.json()) as VersionView;
    if (rejection.selected) {
      return {
        version: String(number),
        fallback: rejection.fallback === null ? null : String(rejection.fallback.number),
      };
    }
  }
  throw new Error('no EB-5 version is in effect today');
}
