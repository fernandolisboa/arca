import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addPerson, family, signedIn } from './case-accounts.js';
import { pickCountry } from './country-picker.js';
import { resetRateLimits } from './postgres/accounts.js';
import { sliverPastEdges } from './layouts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});

const step = (page: Page, name: string) => page.getByRole('form', { name });
const group = (scope: Locator, name: string) => scope.getByRole('group', { name });
const radio = (scope: Locator, question: string, answer: string) =>
  group(scope, question).getByRole('radio', { name: answer, exact: true }).check();
const press = (scope: Locator, question: string, button: string) =>
  group(scope, question).getByRole('button', { name: button, exact: true }).click();
const saveAndGo = (scope: Locator, next: string) =>
  scope.getByRole('button', { name: `Salvar e ir para ${next}` }).click();

test('fills a family in step by step, with "Não sei", and reads it back', async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);
  await page.getByRole('link', { name: 'Responder ao questionário' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Questionário' })).toBeVisible();

  const basics = step(page, 'Dados básicos');
  const born = group(basics, 'Quando Ana nasceu?');
  // A half-typed year never goes as "Não sei": the browser keeps the step from being sent.
  await born.getByLabel('Mês').selectOption({ label: 'abril' });
  await saveAndGo(basics, 'Estudos e idiomas');
  await expect(born.getByLabel('Ano')).toHaveJSProperty('validity.valueMissing', true);
  await born.getByLabel('Ano').fill('198');
  await saveAndGo(basics, 'Estudos e idiomas');
  await expect(born.getByLabel('Ano')).toHaveJSProperty('validity.patternMismatch', true);
  await expect(step(page, 'Dados básicos')).toBeVisible();
  await born.getByLabel('Ano').fill('1985');
  await press(basics, 'Quais cidadanias Ana tem ou já teve?', '+ Adicionar cidadania');
  await pickCountry(basics, 'País', 'Brasil');
  await basics.getByLabel('Como conseguiu').selectOption({ label: 'Nascimento' });
  await pickCountry(basics, 'Em que país Ana mora hoje?', 'Brasil');
  await saveAndGo(basics, 'Estudos e idiomas');

  const studies = step(page, 'Estudos e idiomas');
  await studies
    .getByLabel('Qual o maior nível de estudo que Ana concluiu?')
    .selectOption({ label: 'Graduação: bacharelado, licenciatura ou tecnólogo' });
  const courses = 'Que cursos técnicos ou superiores Ana fez?';
  await press(studies, courses, '+ Adicionar curso');
  // A list's items follow its question, so each is found by a field only it has.
  const degree = studies.getByRole('listitem').filter({ hasText: 'Área de formação' });
  await degree
    .getByLabel('Tipo de curso')
    .selectOption({ label: 'Graduação: bacharelado, licenciatura ou tecnólogo' });
  await pickCountry(degree, 'Área de formação', 'Medicina');
  await radio(degree, 'Situação', 'Concluído');
  await pickCountry(degree, 'País da escola', 'Brasil');
  await degree.getByRole('button', { name: 'Pronto' }).click();
  // A course left unfinished may sit above the level finished, since it never raises it.
  await press(studies, courses, '+ Adicionar curso');
  const dropped = studies.getByRole('listitem').filter({ hasText: 'Área de formação' });
  await dropped
    .getByLabel('Tipo de curso')
    .selectOption({ label: 'Pós-graduação: especialização, MBA ou mestrado' });
  await radio(dropped, 'Situação', 'Não concluído');
  await expect(dropped.getByRole('group', { name: 'Quando concluiu' })).toHaveCount(0);
  await dropped.getByRole('button', { name: 'Pronto' }).click();
  await expect(
    group(studies, courses).getByText(
      'Pós-graduação: especialização, MBA ou mestrado · Não concluído',
    ),
  ).toBeVisible();
  await radio(studies, 'Ana está estudando agora?', 'Não');
  await press(studies, 'Que idiomas Ana fala?', '+ Adicionar idioma');
  const spoken = studies.getByRole('listitem').filter({ hasText: 'Idioma' });
  // Only languages with a name in Portuguese are offered, never a bare code.
  await spoken.getByRole('button', { name: /^Idioma / }).click();
  const languages = page.getByRole('dialog', { name: 'Idioma', exact: true });
  await languages.getByRole('searchbox').fill('nd');
  await expect(languages.getByRole('button', { name: 'nd', exact: true })).toHaveCount(0);
  await languages.getByRole('searchbox').fill('português');
  await languages.getByRole('button', { name: 'português', exact: true }).click();
  await spoken.getByLabel('Nível').selectOption({ label: 'Língua materna' });
  await saveAndGo(studies, 'Trabalho');

  const work = step(page, 'Trabalho');
  await press(work, 'Ana tem registro em conselho ou ordem profissional?', 'Não tem registro');
  await press(work, 'Onde Ana trabalha ou já trabalhou?', '+ Adicionar trabalho');
  await work.getByLabel('Nome para reconhecer este trabalho (opcional)').fill('Cliente dos EUA');
  await pickCountry(work, 'Ocupação', 'Desenvolvedores de software');
  await work
    .getByLabel('Forma de trabalho')
    .selectOption({ label: 'Prestando serviço (PJ, freelancer ou autônomo para uma empresa)' });
  await radio(work, 'Cargo de chefia', 'Não sei');
  await radio(work, 'É em tempo integral?', 'Sim');
  await pickCountry(work, 'País da empresa ou do cliente', 'Estados Unidos');
  await pickCountry(work, 'País de onde trabalha', 'Brasil');
  const workStart = group(work, 'Desde quando');
  await workStart.getByLabel('Ano').fill('2022');
  await workStart.getByLabel('Mês').selectOption({ label: 'março' });
  await group(work, 'Até quando').getByLabel('Ainda trabalha aqui').check();
  await press(work, 'Ana tem oferta de emprego em outro país?', 'Não tem oferta');
  // "Voltar" saves the step before going back, so its answers are there on the way forward.
  await work.getByRole('button', { name: 'Voltar' }).click();
  await saveAndGo(step(page, 'Estudos e idiomas'), 'Trabalho');
  await expect(group(work, 'Onde Ana trabalha ou já trabalhou?')).toContainText('Cliente dos EUA');
  await saveAndGo(work, 'Finanças');

  const finances = step(page, 'Finanças');
  const income = 'De onde vem a renda de Ana?';
  await press(finances, income, '+ Adicionar renda');
  const incomes = finances.getByRole('listitem').filter({ has: page.getByLabel('Valor') });
  await incomes.first().getByLabel('Valor').fill('100');
  await press(finances, income, '+ Adicionar renda');
  await incomes.nth(1).getByLabel('Valor').fill('9.000,50');
  // Removing the first income must not hand its typed amount to the one left.
  await incomes.first().getByRole('button', { name: 'Remover' }).click();
  await expect(incomes).toHaveCount(1);
  await expect(incomes.first().getByLabel('Valor')).toHaveValue('9.000,50');
  await radio(finances, 'Tipo', 'De trabalho, como salário ou serviços');
  await pickCountry(finances, 'País de onde vem', 'Brasil');
  await radio(finances, 'Ana depende do dinheiro de alguém do caso?', 'Não depende de ninguém');
  await radio(finances, 'Todos os bens de Ana estão anotados?', 'Sim, todos');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
  await saveAndGo(finances, 'Histórico de imigração');

  const history = step(page, 'Histórico de imigração');
  await press(history, 'Em quais países Ana já morou?', '+ Adicionar país');
  await pickCountry(history, 'País', 'Brasil');
  await history.getByLabel('Situação no país').selectOption({ label: 'Com cidadania do país' });
  await group(history, 'Desde quando').getByLabel('Ano').fill('1985');
  await group(history, 'Até quando').getByLabel('Ainda mora lá').check();
  await press(history, 'Ana já teve visto, residência ou algum problema com imigração?', 'Não sei');
  await saveAndGo(history, 'Família');

  const relatives = step(page, 'Família');
  const children = group(relatives, 'Todos os filhos de Ana estão anotados?');
  await expect(children.getByText('No caso até agora: Criança.').first()).toBeVisible();
  await children.getByRole('radio', { name: 'Sim, todos' }).check();
  await radio(relatives, 'Filiação', 'Biológica');
  await relatives.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Respostas salvas.')).toBeVisible();
  const steps = page.getByRole('navigation', { name: 'Etapas' });
  await expect(steps).toContainText('Finanças (4/4)');

  // "Não sei" leaves the history open, so a new visit starts there.
  await page.reload();
  await expect(step(page, 'Histórico de imigração')).toBeVisible();
  // A phone picks the step from a list; a wide screen shows every step.
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    await steps.getByRole('button', { name: /Finanças/ }).click();
  } else {
    await steps.getByRole('combobox').selectOption('finances');
  }
  // A saved income opens as a summary row.
  await expect(group(step(page, 'Finanças'), income).getByText(/^De trabalho/)).toBeVisible();
  await expect(group(step(page, 'Finanças'), income).getByText(/R\$\s9\.000,50/)).toBeVisible();

  // The summary reads the case back, and a sentence opens the question that sets it.
  await page.getByRole('button', { name: 'Ver o resumo do caso' }).click();
  const ana = page.getByRole('region', { name: 'Ana' });
  await expect(ana.getByText(/^Nascimento de Ana: abril de 1985 \(\d+ anos\)\.$/)).toBeVisible();
  await expect(
    ana.getByText(/^Renda de Ana: R\$\s9\.000,50 por mês, de trabalho \(Brasil\)\.$/),
  ).toBeVisible();
  await expect(
    ana.getByText(
      'Trabalho de Ana (Cliente dos EUA): Desenvolvedores de software, prestando serviço, em tempo integral, empresa ou cliente: Estados Unidos, local de trabalho: Brasil, começou em março de 2022, trabalho atual.',
    ),
  ).toBeVisible();
  await expect(
    ana.getByText(
      'Formação de Ana em Medicina (Graduação: bacharelado, licenciatura ou tecnólogo), país: Brasil.',
    ),
  ).toBeVisible();
  await expect(ana.getByText('Registros profissionais de Ana: nenhum.')).toBeVisible();
  await expect(
    ana.getByText('Residência de Ana: Brasil, com cidadania, desde 1985 até hoje.'),
  ).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Vínculos' })
      .getByText('Ana é mãe ou pai de Criança, filiação biológica.'),
  ).toBeVisible();
  const summary = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(summary.violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual(
    [],
  );
  await ana
    .getByRole('button', {
      name: 'Ainda sem resposta: Ana já teve visto, residência ou algum problema com imigração?',
    })
    .click();
  await expect(step(page, 'Histórico de imigração')).toBeVisible();

  await page
    .getByRole('navigation', { name: 'Respostas de' })
    .getByRole('button', { name: /^Criança/ })
    .click();
  await expect(step(page, 'Dados básicos')).toBeVisible();
  await expect(group(step(page, 'Dados básicos'), 'Quando Criança nasceu?')).toBeVisible();
  expect(problems).toEqual([]);
});

test.describe('with a browser in English', () => {
  test.use({ locale: 'en-US' });

  test('asks a small child only what makes sense, and every count agrees', async ({ page }) => {
    const problems = watchProblems(page);
    await signedIn(page);
    await family(page);
    const second = await addPerson(page, 'Davi');
    await second
      .getByLabel('Vínculo', { exact: true })
      .selectOption({ label: 'Davi é filha ou filho de' });
    await second.getByLabel('Com quem').selectOption({ label: 'Ana' });
    await second.getByRole('button', { name: 'Anotar vínculo' }).click();
    await expect(second.getByText('Ana é mãe ou pai de Davi')).toBeVisible();

    await page.goto(`${databaseServer.origin}/family/questions?question=allChildren`);
    const relatives = step(page, 'Família');
    await expect(
      group(relatives, 'Todos os filhos de Ana estão anotados?')
        .getByText('No caso até agora: Criança e Davi.')
        .first(),
    ).toBeVisible();
    const unions = group(relatives, 'Todas as uniões estáveis de Ana estão anotadas?');
    await expect(unions.getByText('Nenhuma união estável anotada ainda.').first()).toBeVisible();
    await expect(unions.getByRole('radio', { name: 'Pode faltar alguma' })).toBeVisible();

    // The adoption's dates show only once the link is an adoption, and go when it no longer is.
    const kind = group(relatives, 'Filiação').first();
    await kind.getByRole('radio', { name: 'Biológica' }).check();
    await expect(relatives.getByRole('group', { name: 'Desde quando' })).toHaveCount(0);
    await expect(relatives.getByRole('group', { name: 'Guarda desde quando' })).toHaveCount(0);
    await kind.getByRole('radio', { name: 'Adotiva' }).check();
    await expect(relatives.getByRole('group', { name: 'Desde quando' })).toHaveCount(2);
    await kind.getByRole('radio', { name: 'Biológica' }).check();
    await expect(relatives.getByRole('group', { name: 'Desde quando' })).toHaveCount(0);

    // A date already saved stays to edit, even right after saving, when the link turns biological.
    await kind.getByRole('radio', { name: 'Adotiva' }).check();
    const since = relatives.getByRole('group', { name: 'Desde quando', exact: true });
    await since.getByLabel('Ano').fill('2019');
    await relatives.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByText('Respostas salvas.')).toBeVisible();
    await kind.getByRole('radio', { name: 'Biológica' }).check();
    await expect(since.getByLabel('Ano')).toHaveValue('2019');
    await expect(relatives.getByRole('group', { name: 'Guarda desde quando' })).toHaveCount(0);

    const people = page.getByRole('navigation', { name: 'Respostas de' });
    const child = people.getByRole('button', { name: /^Criança/ });
    if ((page.viewportSize()?.width ?? 0) < 640) {
      // Narrower than any phone in use, so three people are enough to overflow the row.
      const phone = page.viewportSize() ?? { width: 390, height: 844 };
      await page.setViewportSize({ ...phone, width: 280 });
      await expect(people.locator('[data-more-edge="end"]')).toBeVisible();
      expect(await sliverPastEdges(people)).toBe(0);
      await page.setViewportSize(phone);
    }
    const total = async () => Number(/\/(\d+)/.exec((await child.textContent()) ?? '')?.[1]);
    await child.click();
    const asked = await total();
    const born = group(step(page, 'Dados básicos'), 'Quando Criança nasceu?');
    await born.getByLabel('Ano').fill(String(new Date().getFullYear() - 8));
    await saveAndGo(step(page, 'Dados básicos'), 'Estudos e idiomas');
    await expect(step(page, 'Estudos e idiomas')).toBeVisible();
    expect(await total()).toBe(asked - 3);

    // Folded apart, still there to answer.
    const steps = page.getByRole('navigation', { name: 'Etapas' });
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await steps.getByRole('button', { name: /Família/ }).click();
    } else {
      await steps.getByRole('combobox').selectOption('family');
    }
    const childStep = step(page, 'Família');
    const marriages = group(
      childStep,
      'Todos os casamentos de Criança estão anotados, inclusive os que acabaram?',
    );
    await expect(marriages).toHaveCount(0);
    await childStep.getByRole('button', { name: 'Casamentos, uniões e filhos de Criança' }).click();
    await expect(marriages).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
    const progress = /\d+\/\d+/.exec((await child.textContent()) ?? '')?.[0] ?? '';

    await page.goto(`${databaseServer.origin}/`);
    await expect(page.getByRole('progressbar', { name: 'Criança' })).toHaveAttribute(
      'aria-valuetext',
      progress.replace('/', ' de '),
    );

    await page.goto(`${databaseServer.origin}/family/results`);
    await expect(
      page.getByRole('heading', { level: 4, name: /^Perguntas que mudam o resultado/ }),
    ).toBeVisible();
    await expect(page.locator('main')).not.toContainText('casamentos de Criança');

    // The link Rotas gives opens the fold on the question it names.
    const view = (await (await page.request.get(`${databaseServer.origin}/v1/case`)).json()) as {
      case: { people: { id: string; displayName: string }[] };
    };
    const childId = view.case.people.find(({ displayName }) => displayName === 'Criança')?.id ?? '';
    await page.goto(
      `${databaseServer.origin}/family/questions?person=${childId}&question=allSpouses`,
    );
    await expect(marriages).toBeVisible();
    expect(problems).toEqual([]);
  });
});

const routesOf = (page: Page) =>
  page.getByRole('region', {
    name: 'Rotas da família, com a situação de cada pessoa como requerente principal',
  });

test('lists every route for the family by its status, with nothing hidden behind it', async ({
  page,
  isMobile,
}) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);
  await page.getByRole('link', { name: 'Ver as rotas para a família' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Rotas para a família' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 4, name: /^Perguntas que mudam o resultado/ }),
  ).toBeVisible();
  // Another test may leave every version but one waiting for activation; those only get a count.
  const list = routesOf(page);
  const waiting = page.getByText(/^Ainda sem versão ativa/);
  await expect(list.or(waiting).first()).toBeVisible();
  if ((await list.count()) > 0) {
    // The questions stay short, so the first route is close to the top.
    const usual = page.viewportSize();
    if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 });
    const first = list.getByRole('listitem').first();
    expect((await first.boundingBox())?.y).toBeLessThan(isMobile ? 2 * 844 : 1.5 * 900);
    if (usual !== null) await page.setViewportSize(usual);
  }
  if ((await list.count()) > 0 && isMobile) {
    // A card per route; the chosen one opens its detail under it.
    const card = list.getByRole('listitem').first();
    await card.getByRole('button', { expanded: false }).click();
    await expect(card.getByText(/como requerente principal/).first()).toBeVisible();
  } else if ((await list.count()) > 0) {
    // Each route shows a status for each member, Ana and her child, and the first opens beside.
    const rows = await list.getByRole('listitem').count();
    expect(rows).toBeGreaterThan(0);
    await expect(list.getByRole('button', { name: /como requerente principal/ })).toHaveCount(
      rows * 2,
    );
    await expect(
      page.getByRole('complementary', { name: 'Detalhes da rota' }).getByRole('heading', {
        level: 3,
      }),
    ).toBeVisible();
  }
  // A route no active version names never shows by its ID.
  await expect(page.locator('main')).not.toContainText('Rota ainda sem versão ativa');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
  await page.getByRole('link', { name: 'Voltar para Comparar destinos' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Comparar destinos' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('"Responder" opens that question for its person, and leads back to the routes', async ({
  page,
}) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);
  // The questionnaire is read once before, so the link below finds it in the cache.
  await page.goto(`${databaseServer.origin}/family/questions`);
  await expect(page.getByRole('heading', { level: 2, name: 'Questionário' })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para a área da família' }).click();
  await page.getByRole('link', { name: 'Ver as rotas para a família' }).click();
  const questions = page.getByRole('region', { name: 'Perguntas que mudam o resultado' });
  await expect(questions.getByRole('link', { name: /^Responder/ })).toHaveCount(4);
  await questions.getByRole('button', { name: /^Mais \d+ perguntas?$/ }).click();

  const asked = 'Todos os pais de Criança estão anotados?';
  await questions.getByRole('link', { name: `Responder ${asked}` }).click();
  const relatives = step(page, 'Família');
  const parents = group(relatives, asked);
  await expect(parents.getByRole('radio').first()).toBeFocused();
  await expect(parents.getByRole('radio').first()).toBeInViewport();
  await expect(
    page.getByRole('navigation', { name: 'Respostas de' }).locator('[aria-current="true"]'),
  ).toContainText('Criança');

  // Only on arrival: coming back from the summary leaves the person where they were.
  await page.getByRole('button', { name: 'Ver o resumo do caso' }).click();
  await page.getByRole('button', { name: 'Voltar às perguntas' }).click();
  await expect(parents).toBeVisible();
  await expect(parents.getByRole('radio').first()).not.toBeFocused();

  await parents.getByRole('radio', { name: 'Sim, todos' }).check();
  await relatives.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Respostas salvas.')).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para as rotas' }).last().click();
  await expect(page.getByRole('heading', { level: 2, name: 'Rotas para a família' })).toBeVisible();
  await expect(questions).not.toContainText(asked);
  expect(problems).toEqual([]);
});

test('asks no custody of a parent link whose child is an adult (#656)', async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);
  const mother = await addPerson(page, 'Helena');
  await mother
    .getByLabel('Vínculo', { exact: true })
    .selectOption({ label: 'Helena é mãe ou pai de' });
  await mother.getByLabel('Com quem').selectOption({ label: 'Ana' });
  await mother.getByRole('button', { name: 'Anotar vínculo' }).click();
  await expect(mother.getByText('Helena é mãe ou pai de Ana')).toBeVisible();

  await page.goto(`${databaseServer.origin}/family/questions`);
  const basics = step(page, 'Dados básicos');
  await group(basics, 'Quando Ana nasceu?').getByLabel('Ano').fill('1985');
  await saveAndGo(basics, 'Estudos e idiomas');
  await expect(step(page, 'Estudos e idiomas')).toBeVisible();
  const view = (await (await page.request.get(`${databaseServer.origin}/v1/case`)).json()) as {
    case: { people: { id: string; displayName: string }[] };
  };
  const ana = view.case.people.find(({ displayName }) => displayName === 'Ana')?.id ?? '';
  await page.goto(`${databaseServer.origin}/family/questions?person=${ana}&question=relationships`);

  const links = group(step(page, 'Família'), 'Conte um pouco mais sobre os vínculos de Ana');
  // Ana's child has no birth date yet, so custody is still asked there, and not of Ana's mother.
  await expect(links.getByRole('group', { name: 'Filiação' })).toHaveCount(2);
  await expect(links.getByRole('group', { name: 'Guarda', exact: true })).toHaveCount(1);
  expect(problems).toEqual([]);
});

test('keeps a custody already answered editable for an adult child (#656)', async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);
  const view = (await (await page.request.get(`${databaseServer.origin}/v1/case`)).json()) as {
    case: { people: { id: string; displayName: string }[] };
  };
  const ana = view.case.people.find(({ displayName }) => displayName === 'Ana')?.id ?? '';
  const relationships = `${databaseServer.origin}/family/questions?person=${ana}&question=relationships`;
  const links = group(step(page, 'Família'), 'Conte um pouco mais sobre os vínculos de Ana');
  const custody = links.getByRole('group', { name: 'Guarda', exact: true });

  // Ana's child has no birth date, so custody is asked and answered.
  await page.goto(relationships);
  await custody.getByRole('radio').first().check();
  await step(page, 'Família').getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Respostas salvas.')).toBeVisible();

  const child = view.case.people.find(({ displayName }) => displayName === 'Criança')?.id ?? '';
  await page.goto(`${databaseServer.origin}/family/questions?person=${child}&question=birthDate`);
  const basics = step(page, 'Dados básicos');
  await group(basics, 'Quando Criança nasceu?').getByLabel('Ano').fill('1990');
  await saveAndGo(basics, 'Estudos e idiomas');
  await expect(step(page, 'Estudos e idiomas')).toBeVisible();

  await page.goto(relationships);
  await expect(custody.getByRole('radio').first()).toBeChecked();
  await custody.getByRole('radio').nth(1).check();
  await step(page, 'Família').getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Respostas salvas.')).toBeVisible();
  await page.reload();
  await expect(custody.getByRole('radio').nth(1)).toBeChecked();
  expect(problems).toEqual([]);
});

test('keeps everyone’s status in view on Rotas with four people in the plan (#656)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a phone lists the people down each card');
  await signedIn(page);
  await family(page);
  await expect(await addPerson(page, 'Bruno')).toBeVisible();
  await expect(await addPerson(page, 'Carolina Albuquerque')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${databaseServer.origin}/family/results`);
  const list = routesOf(page);
  const waiting = page.getByText(/^Ainda sem versão ativa/);
  await expect(list.or(waiting).first()).toBeVisible();
  test.skip((await list.count()) === 0, 'no route has an active version');
  const first = list.getByRole('listitem').first();
  await expect(first.getByRole('button', { name: /como requerente principal/ })).toHaveCount(4);
  const cut = await list.evaluate((section) => {
    const edge = section.getBoundingClientRect().right;
    return [...section.querySelectorAll('button, button *')].filter(
      (part) => part.getBoundingClientRect().right > edge,
    ).length;
  });
  expect(cut).toBe(0);
  // A status they all share is written once in the row, and each member's button still says it.
  for (const button of await first.getByRole('button').all()) {
    await expect(button).toHaveAccessibleName(
      /como requerente principal: .*(Elegível|elegível|Faltam|Depende|Indisponível)/,
    );
  }
});

test('folds the routes past the first group on Rotas, and a link opens the one it is about', async ({
  page,
}) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);
  await page.goto(`${databaseServer.origin}/family/results`);
  const list = routesOf(page);
  const waiting = page.getByText(/^Ainda sem versão ativa/);
  await expect(list.or(waiting).first()).toBeVisible();
  const open = list.getByRole('button', { name: /^Falta informação para decidir/ });
  test.skip((await open.count()) === 0, 'another test left too few active versions');
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  const japan = list.getByRole('listitem').filter({ hasText: 'Japão' });
  await expect(japan).toHaveCount(0);

  const search = page.getByRole('searchbox', { name: 'Buscar país ou rota' });
  await search.fill('japão');
  await expect(japan.first()).toBeVisible();
  // A group closed in one search does not hide what the next one finds.
  await open.click();
  await expect(japan).toHaveCount(0);
  await search.fill('japã');
  await expect(japan.first()).toBeVisible();
  await search.fill('japão');
  await expect(japan.first()).toBeVisible();
  await search.fill('');
  await expect(japan).toHaveCount(0);

  // A group the person opened is still open when they come back.
  await open.click();
  await expect(japan.first()).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para Comparar destinos' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Comparar destinos' })).toBeVisible();
  await page.goBack();
  await expect(open).toHaveAttribute('aria-expanded', 'true');

  await page.goto(`${databaseServer.origin}/compare`);
  const country = page.getByRole('row').or(page.getByRole('article')).filter({ hasText: 'Japão' });
  await country.getByRole('link', { name: 'Ver as rotas' }).click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await expect(japan.first()).toBeInViewport();

  // Closed, then reached by the same link: it opens again.
  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await page.goBack();
  await country.getByRole('link', { name: 'Ver as rotas' }).click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await expect(japan.first()).toBeInViewport();

  // Clearing a search keeps the route opened in it.
  await page.goto(`${databaseServer.origin}/family/results`);
  await search.fill('japão');
  await japan.first().getByRole('button').first().click();
  await search.fill('');
  await expect(japan.first()).toBeVisible();
  expect(problems).toEqual([]);
});
