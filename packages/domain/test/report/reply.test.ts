import { describe, expect, it } from 'vitest';
import { figuresStated } from '../../src/report/figures.js';
import { type ReportReply, checkReply } from '../../src/report/reply.js';
import { input } from './fixtures.js';

/** A reply as the writer would answer the synthetic family, every text invented. */
function valid(): ReportReply {
  return {
    understood: {
      aspirations: [
        { text: '[P2] quer abrir um negócio da família.', kind: 'goal', people: ['[P2]'] },
        { text: 'Ir todos juntos.', kind: 'preference', people: [] },
      ],
      openPoints: ['Quanto a família pode investir.'],
    },
    strategies: [
      {
        title: 'Todos juntos pela rota de residência',
        summary: '[P1] pede a residência e leva [P2] e [P3].',
        moves: [
          { principal: '[P1]', routeId: 'qm-sample', dependents: ['[P2]', '[P3]'], stage: 1 },
        ],
        pros: [
          {
            text: 'Cobre filhos solteiros menores de 21 anos.',
            basis: [{ routeId: 'qm-sample', itemId: 'children' }],
          },
        ],
        cons: [
          { text: 'Exige prova de meios.', basis: [{ routeId: 'qm-sample', itemId: 'means' }] },
        ],
        attention: [{ text: 'Os 30 mil do relato podem não bastar.' }],
        serves: [0, 1],
      },
    ],
    recommended: 0,
    setAside: [{ routeId: 'qm-other', reason: { text: 'Não combina com o negócio próprio.' } }],
    leads: [{ country: 'PT', name: 'Visto D2', reason: 'Serve a quem abre um negócio.' }],
  };
}

const bounds = input().bounds;

type Patch = (reply: ReportReply) => void;

const strategy = (reply: ReportReply) => {
  const first = reply.strategies[0];
  if (first === undefined) throw new Error('The fixture has a strategy');
  return first;
};

const pro =
  (text: string, basis?: { routeId: string; itemId: string }[]): Patch =>
  (reply) => {
    strategy(reply).pros.push(basis === undefined ? { text } : { text, basis });
  };

const extraMove =
  (move: ReportReply['strategies'][number]['moves'][number]): Patch =>
  (reply) => {
    strategy(reply).moves.push(move);
  };

describe('checkReply (spec #560)', () => {
  it('keeps a valid reply whole, with snapshot IDs in its moves', () => {
    const check = checkReply(valid(), bounds);
    expect(check).toMatchObject({ ok: true, dropped: 0 });
    if (!check.ok) return;
    expect(check.reply.strategies[0]?.moves).toEqual([
      { stage: 1, routeId: 'qm-sample', principalId: 'p1', dependentIds: ['p2', 'p3'] },
    ]);
    expect(check.reply.understood.aspirations[0]?.personIds).toEqual(['p2']);
    expect(check.reply.leads).toHaveLength(1);
  });

  it.each<[string, Patch, number]>([
    ['a number the input states (an age)', pro('[P3] tem 10 anos.'), 0],
    ['an amount restated with a scale word', pro('Cerca de 30 mil reais.'), 0],
    [
      'a move to an unknown route',
      extraMove({ principal: '[P1]', routeId: 'qm-missing', dependents: [], stage: 2 }),
      1,
    ],
    ['a basis on an unknown route', pro('Algo.', [{ routeId: 'qm-missing', itemId: 'fee' }]), 1],
    ['a basis on an unknown item', pro('Algo.', [{ routeId: 'qm-sample', itemId: 'nothing' }]), 1],
    [
      'an aspiration about an unknown person, and the index that named it',
      (reply) => {
        reply.understood.aspirations[1]?.people.push('[P9]');
      },
      2,
    ],
    [
      'an unknown aspiration index',
      (reply) => {
        strategy(reply).serves.push(7);
      },
      1,
    ],
    ['an invented number', pro('A taxa é de 987 euros.'), 1],
    ['an invented threshold in words and figures', pro('Pede 2,5 milhões.'), 1],
    ['an amount restated with thousands dots', pro('Os 30.000 do relato.'), 0],
    ['an invented amount with thousands dots', pro('Exige 10.000 euros.'), 1],
    ['an invented amount grouped by spaces', pro('Exige 1 000 000 euros.'), 1],
    ['a small figure before a scale word', pro('Exige 3 milhões.'), 1],
    ['one before a scale word', pro('Exige 1 milhão.'), 1],
    ['a figure the input holds only unscaled', pro('Taxa de 21 mil.'), 1],
    ['an invented duration with a small figure', pro('Leva 4 anos.'), 1],
    ['full-width digits', pro('Taxa de ９８７ euros.'), 1],
    ['digits of another script', pro('Taxa de ٩٨٧ euros.'), 1],
    ['a duration in words', pro('Leva três anos.'), 1],
    ['an amount in words', pro('Exige quinhentos mil euros.'), 1],
    ['a scale word with no figure', pro('Exige meio milhão.'), 1],
    ['an e-mail address', pro('Escreva para contato@evil.example.'), 1],
    ['a host in capitals', pro('Veja EVIL.COM agora.'), 1],
    ['a host with an ideographic dot', pro('Veja evil。com agora.'), 1],
    ['a bidi override', pro('Texto \u202Einvertido.'), 1],
    ['a URL', pro('Veja https://gov.example/lei.'), 1],
    ['a bare host', pro('Consulte gov.example.pt antes.'), 1],
    ['a host after an ellipsis', pro('Veja ...evil.com agora.'), 1],
    ['a host after a typographic ellipsis', pro('Veja \u2026evil.com agora.'), 1],
    ['a host after a dot', pro('Veja .evil.com agora.'), 1],
    ['a host with a non-ASCII top-level domain', pro('Veja evil.\u0440\u0444 agora.'), 1],
    ['a variation selector', pro('Texto\u{E0100} oculto.'), 1],
    ['a Hangul filler', pro('Texto\u3164oculto.'), 1],
    ['a line break, read as a space', pro('Linha\nnova.'), 0],
    ['a visa code the input writes', pro('Como o D2 citado.'), 0],
    ['an amount shaped like a visa code', pro('Custa R99 por pessoa.'), 1],
    ['an amount shaped like a hyphenated code', pro('Exige US-75 por mês.'), 1],
    ['a threshold in words with "ou mais"', pro('Dezoito ou mais.'), 1],
    ['a minimum in words', pro('Idade mínima de dezoito.'), 1],
    ['a multiple in words', pro('Pede o dobro do salário.'), 1],
    ['an amount with a currency letter and a scale', pro('Custa R50K.'), 1],
    ['a figure before thousands in words', pro('Custa 2 milhares de euros.'), 1],
    ['a figure before a pt-PT billion', pro('Custa 2 biliões.'), 1],
    ['a scale letter after a hyphen', pro('Custa US$ 2-M.'), 1],
    ['an exponent', pro('Custa 2e10.'), 1],
    ['a product', pro('Custa 2\u00d710.'), 1],
    ['a figure before a short unit', pro('Leva 2 dia.'), 0],
    ['a figure with a short scale abbreviation', pro('Investimento de US$ 2M.'), 1],
    ['a figure glued to a scale abbreviation', pro('Custa \u20ac2bn.'), 1],
    ['a figure before "tri"', pro('Custa R$ 2 tri.'), 1],
    ['a figure before trillions', pro('Custa 2 trilh\u00f5es.'), 1],
    ['a figure before decades', pro('Prazo de 2 d\u00e9cadas.'), 1],
    ['a figure grouped by an apostrophe', pro('Custa 2\u2019000 euros.'), 1],
    ['a figure grouped by a middle dot', pro('Custa 2\u00b7000 euros.'), 1],
    ['a US-style thousand in Portuguese', pro('Investimento de US$ 10,000.'), 1],
    ['a US-style thousand in a run of figures', pro('Em 2 10,000 euros.'), 1],
    ['a bound in words', pro('Filhos menores de dezoito.'), 1],
    ['a multiple of a wage in words', pro('Renda de dez sal\u00e1rios m\u00ednimos.'), 1],
    ['a hyphenated duration in words', pro('A five-year visa.'), 1],
    ['an amount in words before a currency code', pro('Custa cinquenta USD.'), 1],
    ['a Markdown link', pro('Veja [a lei](x).'), 1],
    ['a Markdown image', pro('Veja ![logo](x).'), 1],
    ['markup', pro('Leia <a>isto</a>.'), 1],
    ['an unknown placeholder', pro('[P9] vai depois.'), 1],
    ['a masked number', pro('O documento [número] vence.'), 1],
    [
      'an open point with a link',
      (reply) => {
        reply.understood.openPoints.push('www.exemplo.com');
      },
      1,
    ],
    [
      'a principal outside the planning',
      extraMove({ principal: '[P4]', routeId: 'qm-other', dependents: [], stage: 2 }),
      1,
    ],
    [
      'a stage past the last',
      extraMove({ principal: '[P2]', routeId: 'qm-other', dependents: [], stage: 7 }),
      1,
    ],
    [
      'the principal taken along',
      extraMove({ principal: '[P2]', routeId: 'qm-other', dependents: ['[P2]'], stage: 2 }),
      1,
    ],
    [
      'an unknown dependent',
      extraMove({ principal: '[P2]', routeId: 'qm-other', dependents: ['[P8]'], stage: 2 }),
      1,
    ],
    [
      'the same application twice',
      extraMove({ principal: '[P1]', routeId: 'qm-sample', dependents: [], stage: 2 }),
      1,
    ],
    [
      'a set-aside route that a strategy uses',
      (reply) => {
        reply.setAside.push({ routeId: 'qm-sample', reason: { text: 'Custa caro.' } });
      },
      1,
    ],
    [
      'a set-aside route the catalog lacks',
      (reply) => {
        reply.setAside.push({ routeId: 'qm-missing', reason: { text: 'Custa caro.' } });
      },
      1,
    ],
    [
      'a lead whose reason states an amount, even one the input holds',
      (reply) => {
        reply.leads.push({ country: 'ES', name: 'Visto de empreendedor', reason: 'Pede 30 mil.' });
      },
      1,
    ],
    [
      'a lead whose name states an amount',
      (reply) => {
        reply.leads.push({ country: 'ES', name: 'Visto de 30 mil', reason: 'Negócio próprio.' });
      },
      1,
    ],
    [
      'a lead named with an amount glued to letters',
      (reply) => {
        reply.leads.push({ country: 'ES', name: 'Visto EUR500000', reason: 'Negócio próprio.' });
      },
      1,
    ],
    [
      'a lead whose reason states a duration in words',
      (reply) => {
        reply.leads.push({ country: 'ES', name: 'Visto', reason: 'Sai em dois anos.' });
      },
      1,
    ],
    [
      'a lead whose reason states a threshold in words',
      (reply) => {
        reply.leads.push({ country: 'ES', name: 'Visto', reason: 'Para menores de dezoito.' });
      },
      1,
    ],
    [
      'a lead whose reason states a number in words with no unit',
      (reply) => {
        reply.leads.push({ country: 'ES', name: 'Visto', reason: 'Pede dez vezes a renda.' });
      },
      1,
    ],
    [
      'a lead with a link',
      (reply) => {
        reply.leads.push({ country: 'ES', name: 'Visto', reason: 'Veja https://x.example.' });
      },
      1,
    ],
  ])('handles %s', (_label, patch, dropped) => {
    const reply = valid();
    patch(reply);
    const check = checkReply(reply, bounds);
    expect(check).toMatchObject({ ok: true, dropped });
  });

  it('keeps a lead named by a visa code', () => {
    const reply = valid();
    reply.leads = [{ country: 'US', name: 'EB-5 ou H-1B', reason: 'Negócio próprio nos EUA.' }];
    const check = checkReply(reply, bounds);
    expect(check.ok && check.reply.leads).toHaveLength(1);
  });

  it.each<[string, unknown, string]>([
    ['a reply that does not parse', {}, 'unparsable'],
    [
      'a recommendation of a strategy it does not hold',
      ((reply: ReportReply) => {
        reply.recommended = 4;
      }) satisfies Patch,
      'unparsable',
    ],
    [
      'a strategy emptied by drops',
      ((reply: ReportReply) => {
        strategy(reply).moves = [
          { principal: '[P4]', routeId: 'qm-sample', dependents: [], stage: 1 },
        ];
      }) satisfies Patch,
      'emptied_strategy',
    ],
    [
      'a reply left with no strategy',
      ((reply: ReportReply) => {
        strategy(reply).title = 'Veja https://gov.example';
      }) satisfies Patch,
      'no_strategy',
    ],
    [
      'a recommended strategy dropped',
      ((reply: ReportReply) => {
        reply.strategies.push({ ...strategy(reply), title: 'Uma rota de 987 dias' });
        reply.recommended = 1;
      }) satisfies Patch,
      'recommended_dropped',
    ],
  ])('fails %s', (_label, patchOrReply, failure) => {
    const reply =
      typeof patchOrReply === 'function'
        ? (() => {
            const value = valid();
            (patchOrReply as Patch)(value);
            return value;
          })()
        : patchOrReply;
    expect(checkReply(reply, bounds)).toMatchObject({ ok: false, failure });
  });
});

describe('rule concerns (#582)', () => {
  type Concern = NonNullable<ReportReply['ruleConcerns']>[number];
  const concern = (patch: Partial<Concern> = {}): Concern => ({
    routeId: 'qm-sample',
    itemId: 'means',
    reason: 'Uma reforma de 2025 pode ter mudado esta regra.',
    ...patch,
  });
  const withConcerns = (...concerns: Concern[]) => {
    const reply = valid();
    reply.ruleConcerns = concerns;
    return checkReply(reply, bounds);
  };

  it('keeps a concern on a route and item the call sent, its reason trimmed', () => {
    const check = withConcerns(concern({ reason: '  A lei mudou em 2025.  ' }));
    expect(check).toMatchObject({ ok: true, dropped: 0 });
    expect(check.ok && check.reply.ruleConcerns).toEqual([
      { routeId: 'qm-sample', itemId: 'means', reason: 'A lei mudou em 2025.' },
    ]);
  });

  it('keeps a concern on a whole route, apart from one on its item', () => {
    const whole = { routeId: 'qm-sample', reason: concern().reason };
    const check = withConcerns(whole, concern());
    expect(check).toMatchObject({ ok: true, dropped: 0 });
    expect(check.ok && check.reply.ruleConcerns).toHaveLength(2);
  });

  it('reads a reply with no concerns as having none', () => {
    const check = checkReply(valid(), bounds);
    expect(check.ok && check.reply.ruleConcerns).toEqual([]);
  });

  it.each<[string, Concern]>([
    ['an unknown route', concern({ routeId: 'qm-missing' })],
    ['an item of no route sent', concern({ itemId: 'nothing' })],
    ['a route ID the schema would refuse', concern({ routeId: 'Not A Route!' })],
    ['a placeholder', concern({ reason: 'A regra mudou para [P1].' })],
    ['a masked word', concern({ reason: 'O [nome] da lei mudou.' })],
    ['a link', concern({ reason: 'Veja https://gov.example/lei.' })],
    ['a bare host', concern({ reason: 'Veja gov.example.it antes.' })],
    ['a figure other than a year', concern({ reason: 'A lei de 2025 limita a 2 gerações.' })],
    ['a figure the input states', concern({ reason: 'Os 30 mil podem não bastar mais.' })],
    ['a year used as an amount', concern({ reason: 'Agora pede 2025 euros.' })],
    ['a year after a currency sign', concern({ reason: 'Agora pede € 1999.' })],
    ['a law number', concern({ reason: 'A Lei 74/2025 mudou isso.' })],
    ['a figure with no year word before it', concern({ reason: 'A renda passou para 2000.' })],
    ['a year-shaped amount before a sign', concern({ reason: 'Agora pede de 2025€.' })],
    ['a year-shaped percentage', concern({ reason: 'Subiu em 2000%.' })],
    ['a year-shaped amount after "de"', concern({ reason: 'A renda mínima agora é de 2000.' })],
    ['a year-shaped amount per month', concern({ reason: 'Desde 2025 pede 1900 mensais.' })],
    ['a year-shaped rate', concern({ reason: 'Agora é em 2000 por mês.' })],
    ['an amount after "até"', concern({ reason: 'A renda pode ter subido até 2000.' })],
    ['a count after "em"', concern({ reason: 'A cota foi reduzida em 1900 vagas.' })],
    ['a year-shaped count', concern({ reason: 'A cota pode ter caído para até 1900 vagas.' })],
    ['a number in words', concern({ reason: 'Agora vale só para duas gerações.' })],
    ['a duration in words', concern({ reason: 'Agora pede três anos de residência.' })],
    ['an empty reason', concern({ reason: '   ' })],
    ['a reason over the length', concern({ reason: `A lei mudou. ${'a'.repeat(160)}` })],
    ['a bidi override', concern({ reason: 'A lei \u202Emudou.' })],
  ])('drops a concern with %s and keeps the reply', (_label, dropped) => {
    expect(withConcerns(concern(), dropped)).toMatchObject({ ok: true, dropped: 1 });
  });

  it.each<[string, unknown]>([
    ['a reason longer than any reply text', { ...concern(), reason: 'a'.repeat(900) }],
    ['a key the schema does not have', { ...concern(), url: 'x' }],
    ['a concern that is not an object', 'reforma'],
    ['a concern that is null', null],
  ])('drops %s without failing the reply', (_label, odd) => {
    const reply = { ...valid(), ruleConcerns: [concern(), odd] };
    expect(checkReply(reply, bounds)).toMatchObject({ ok: true, dropped: 1 });
  });

  it('drops a concern given alone instead of in a list', () => {
    const reply = { ...valid(), ruleConcerns: concern() };
    expect(checkReply(reply, bounds)).toMatchObject({ ok: true, dropped: 1 });
  });

  it('drops a concern on a route no one was evaluated at a version of', () => {
    const unversioned = {
      ...bounds,
      results: bounds.results.map((result) =>
        result.routeId === 'qm-other' ? { ...result, version: null } : result,
      ),
    };
    const reply = valid();
    reply.ruleConcerns = [{ routeId: 'qm-other', reason: 'A rota mudou em 2025.' }];
    expect(checkReply(reply, unversioned)).toMatchObject({ ok: true, dropped: 1 });
    expect(checkReply(reply, bounds)).toMatchObject({ ok: true, dropped: 0 });
  });

  it('drops a second concern on the same route and item', () => {
    const check = withConcerns(concern(), concern({ reason: 'Outra leitura da mesma regra.' }));
    expect(check).toMatchObject({ ok: true, dropped: 1 });
  });

  it('keeps five concerns and drops the sixth', () => {
    const items = ['adult', 'means', 'spouse', 'children', 'parents', 'fee'];
    const check = withConcerns(...items.map((itemId) => concern({ itemId })));
    expect(check).toMatchObject({ ok: true, dropped: 1 });
    expect(check.ok && check.reply.ruleConcerns).toHaveLength(5);
  });

  it('keeps the reply when every concern is dropped', () => {
    const check = withConcerns(concern({ routeId: 'qm-missing' }), concern({ reason: '[P1]' }));
    expect(check).toMatchObject({ ok: true, dropped: 2 });
    expect(check.ok && check.reply.strategies).toHaveLength(1);
  });
});

describe('figuresStated', () => {
  const numbers = new Set(['1500000', '920', '21', '10000']);
  it.each([
    ['1,5 milhão', 'pt-BR', true],
    ['1.500.000', 'pt-BR', true],
    ['R$ 920,00', 'pt-BR', true],
    ['10.000', 'pt-BR', true],
    ['10,000', 'en', true],
    ['21 anos', 'pt-BR', true],
    ['sem números', 'pt-BR', true],
    ['os dois querem ir', 'pt-BR', true],
    ['10,000', 'pt-BR', false],
    ['1.5 milhão', 'pt-BR', false],
    ['22 anos', 'pt-BR', false],
    ['1,6 milhão', 'pt-BR', false],
    ['21 mil', 'pt-BR', false],
    ['10M', 'en', false],
    ['1.500', 'en', false],
  ])('%s in %s → %s', (text, locale, stated) => {
    expect(figuresStated(text, numbers, locale)).toBe(stated);
  });
});
