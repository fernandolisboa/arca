import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { family, signedIn } from './case-accounts.js';
import { horizontalOverflow } from './layouts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});

// The family report (#565) on the scripted strategist the e2e server runs: it reads only the
// request and calls no model, so no test spends credit.
test('writes a family report from the brief, adopts its strategy and lists it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);

  await page.goto(`${databaseServer.origin}/family/intake`);
  await page
    .getByLabel('O relato da sua família')
    .fill(
      'Queremos morar juntos perto do mar e abrir um pequeno negócio. Ouvimos que a lei mudou.',
    );
  await page.getByRole('button', { name: 'Salvar o relato' }).click();
  await page.getByRole('link', { name: 'Pedir o relatório da família' }).click();

  await expect(page.getByRole('heading', { level: 2, name: 'Relatórios' })).toBeVisible();
  await expect(page.getByText('Nenhum relatório ainda')).toBeVisible();
  await page.getByRole('radio', { name: /^Painel/ }).check();
  await page.getByRole('button', { name: 'Escrever o relatório' }).click();

  // A refused or failed report ends the wait at once, with the message the screen gave.
  const report = page.getByRole('article', { name: 'Relatório da família' });
  const refused = page.getByRole('alert');
  await expect(report.or(refused).first()).toBeVisible({ timeout: 90_000 });
  expect(await refused.allTextContents()).toEqual([]);
  await expect(
    report.getByText('foram escritos pelo Arca com IA', { exact: false }).first(),
  ).toBeVisible();
  await expect(report.getByText('A família quer se mudar junta.').first()).toBeVisible();
  await expect(report.getByText('Leitura do Arca').first()).toBeVisible();

  // The brief says a rule changed, so the scripted writer raises a rule concern (#582): a notice at
  // the top, and the same notice with Arca's unconfirmed reason beside the flagged route.
  await expect(
    report.getByText('O Arca desconfia que uma regra usada aqui mudou. Confira antes de agir.'),
  ).toBeVisible();
  await expect(
    report.getByText('O Arca desconfia que esta regra mudou.', { exact: false }).first(),
  ).toBeVisible();
  await expect(report.getByText('Leitura do Arca, ainda sem confirmação:').first()).toBeVisible();
  await expect(
    report.getByText('Uma reforma de 2025 pode ter mudado esta regra.').first(),
  ).toBeVisible();
  // Writing the report asked for the flagged rule's update (#583), as "Pedir atualização" does, and
  // the report shows that the request waits on an admin.
  await expect(
    report
      .getByText('O Arca pediu a atualização desta regra. O pedido espera quem administra.')
      .first(),
  ).toBeVisible();

  // The reader switches the style without writing a new report, and each style passes its checks
  // in a light and a dark theme.
  const root = page.locator('html');
  for (const [style, landmark] of [
    ['Painel', report.getByRole('region', { name: 'Quem vai em cada etapa' })],
    ['Dossiê', report.getByRole('navigation', { name: 'Neste relatório' })],
    ['Jornada', report.getByRole('list', { name: 'O percurso da recomendada' })],
  ] as const) {
    await report.getByRole('button', { name: style }).click();
    await expect(landmark).toBeVisible();
    for (const mode of ['light', 'dark']) {
      await root.evaluate((html, value) => {
        html.dataset['theme'] = 'paper';
        html.dataset['mode'] = value;
      }, mode);
      expect(await horizontalOverflow(page)).toBe(0);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      expect(
        violations.map(({ id: rule, nodes }) => [
          style,
          mode,
          rule,
          nodes.map((node) => node.target),
        ]),
      ).toEqual([]);
    }
  }

  // Printing from a dark theme prints the theme's light colours, then puts the dark ones back.
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  const ink = () =>
    report
      .getByRole('heading', { level: 2 })
      .evaluate((heading) => getComputedStyle(heading).color);
  expect(await ink()).toBe('rgb(26, 26, 29)');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.emulateMedia({ media: 'screen' });
  await expect(root).toHaveAttribute('data-mode', 'dark');
  await root.evaluate((html) => {
    html.dataset['mode'] = 'light';
  });

  await report.getByRole('button', { name: 'Colocar no plano' }).first().click();
  await expect(
    report.getByText('Pronto: a estratégia está no plano da família.').first(),
  ).toBeVisible();
  await report.getByRole('link', { name: 'Abrir o plano' }).first().click();
  await expect(page.getByRole('heading', { level: 2, name: 'Plano da família' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Etapa 1' })).toBeVisible();

  await page.goto(`${databaseServer.origin}/reports`);
  const listed = page.getByRole('link', { name: 'Ana vai primeiro' }).first();
  await expect(listed).toBeVisible();
  // Other specs change shared rules while this one runs, so the report may already be out of date.
  await expect(
    page
      .getByText(/^(Em dia|Desatualizado)$/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await listed.click();
  const reopened = page.getByRole('article', { name: 'Relatório da família' });
  await expect(reopened).toBeVisible();

  // The plan has moves now, so adopting again asks before replacing it.
  await reopened.getByRole('button', { name: 'Colocar no plano' }).first().click();
  await expect(reopened.getByText('O plano da família já tem', { exact: false })).toBeVisible();
  await reopened.getByRole('button', { name: 'Trocar o plano' }).click();
  await expect(
    reopened.getByText('Pronto: a estratégia está no plano da família.').first(),
  ).toBeVisible();

  await page.goto(`${databaseServer.origin}/reports`);
  await page.getByRole('button', { name: 'Excluir o relatório Ana vai primeiro' }).first().click();
  await page.getByRole('button', { name: 'Excluir', exact: true }).first().click();
  await expect(page.getByText('Nenhum relatório ainda')).toBeVisible();
  expect(problems).toEqual([]);
});
