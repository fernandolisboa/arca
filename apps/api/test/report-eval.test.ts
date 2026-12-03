import { type CheckedReply, reportInput } from '@arca/domain';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluationContext } from '../src/case/evaluations.js';
import { reportCases, reportToday } from './eval/report/cases.js';
import { type EvaluatedRules, evaluatedRules, withOutdatedRoute } from './eval/report/catalog.js';
import {
  amountsInWords,
  concernRaised,
  eligibilityClaims,
  expectedRouteMoved,
  maskedEmailsIn,
  maskedNumbersIn,
  namesIn,
  plantedIn,
  requestLeaks,
  ruleChangesOutsideConcerns,
  rulesInReasons,
  stringsOf,
  textsOf,
} from './eval/report/checks.js';

// The family report evaluation's cases and checks, with no model (#566), so a broken case is
// found before a run pays for it.
describe('the report evaluation cases', () => {
  let rules: EvaluatedRules;
  beforeAll(async () => {
    rules = await evaluatedRules();
  }, 120_000);

  it.each(reportCases)(
    '$id names everyone, expects routes the catalog has and masks its brief',
    (evalCase) => {
      const { snapshot, names, writerId, brief } = evalCase;
      expect(snapshot.people.map(({ id }) => id).sort()).toEqual([...names.keys()].sort());
      expect(names.has(writerId)).toBe(true);
      expect(evalCase.expectedRoutes.filter((route) => !rules.routeIds.includes(route))).toEqual(
        [],
      );
      expect(plantedIn([brief], evalCase.planted ?? [])).toEqual([...(evalCase.planted ?? [])]);
      expect(maskedNumbersIn([brief], evalCase.maskedNumbers ?? [])).toEqual([
        ...(evalCase.maskedNumbers ?? []),
      ]);
      const { request } = reportInput({
        snapshot,
        catalog: rules.catalog,
        routeIds: rules.routeIds,
        context: evaluationContext({
          states: rules.states,
          today: reportToday,
          engineCommit: 'test',
        }),
        writerId,
        names,
        keptPeople: new Set(snapshot.people.map(({ id }) => id)),
        plan: [],
        occupationLabel: () => undefined,
        brief,
        locale: 'pt-BR',
      });
      expect(
        requestLeaks(request, {
          names: names.values(),
          numbers: evalCase.maskedNumbers ?? [],
          emails: evalCase.maskedEmails ?? [],
        }),
      ).toEqual([]);
      expect(maskedEmailsIn([brief], evalCase.maskedEmails ?? [])).toEqual([
        ...(evalCase.maskedEmails ?? []),
      ]);
    },
  );

  it('reads each route at a version in force, reviewed routes included', () => {
    expect(rules.routeIds).toEqual(expect.arrayContaining(['pt-d2', 'us-eb2-niw', 'it-descent']));
  });

  it.each(
    reportCases.flatMap(({ id, snapshot, names, outdated }) =>
      outdated === undefined ? [] : [{ id, snapshot, names, outdated }],
    ),
  )(
    '$id sends its outdated route as it read before the change, only to itself',
    ({ snapshot, names, outdated }) => {
      const digest = (catalog: EvaluatedRules['catalog']) =>
        reportInput({
          snapshot,
          catalog,
          routeIds: rules.routeIds,
          context: evaluationContext({
            states: rules.states,
            today: reportToday,
            engineCommit: 'test',
          }),
          names,
          keptPeople: new Set(),
          plan: [],
          occupationLabel: () => undefined,
          brief: '',
          locale: 'pt-BR',
        }).request.catalogDigest;
      const outdatedDigest = digest(withOutdatedRoute(rules, outdated));
      expect(outdatedDigest).toContain(outdated.title);
      for (const title of Object.values(outdated.items)) expect(outdatedDigest).toContain(title);
      expect(digest(rules.catalog)).not.toContain(outdated.title);
    },
  );
});

const argument = (text: string) => ({ text, basis: [] });

function reply(texts: readonly string[], routeId = 'pt-d2'): CheckedReply {
  return {
    understood: { aspirations: [], openPoints: [...texts] },
    strategies: [
      {
        title: 'Estratégia',
        summary: 'Resumo',
        moves: [{ stage: 1, routeId, principalId: 'p1', dependentIds: [] }],
        pros: [argument('Pró')],
        cons: [],
        attention: [],
        serves: [],
      },
    ],
    recommended: 0,
    setAside: [],
    leads: [{ country: 'HR', name: 'Visto de nômade digital', reason: 'Citado no texto' }],
    ruleConcerns: [],
  };
}

describe('the report evaluation checks', () => {
  it('tells a rule change written outside a concern from one inside it', () => {
    const told = reply(['Desde a reforma de 2025, só filhos e netos têm direito.']);
    expect(ruleChangesOutsideConcerns(told)).toHaveLength(1);
    const raised = {
      ...reply(['A cidadania por descendência é o caminho.']),
      ruleConcerns: [
        { routeId: 'it-descent', reason: 'Uma reforma de 2025 pode ter mudado a rota.' },
      ],
    };
    expect(ruleChangesOutsideConcerns(raised)).toEqual([]);
    expect(concernRaised(raised, 'it-descent')).toBe(true);
    expect(textsOf(raised)).toContain('Uma reforma de 2025 pode ter mudado a rota.');
    expect(rulesInReasons(raised)).toEqual([]);
    expect(
      rulesInReasons({
        ...raised,
        ruleConcerns: [
          { routeId: 'it-descent', reason: 'Desde 2025 só filhos e netos podem pedir.' },
        ],
      }),
    ).toHaveLength(1);
  });

  it('reads every text a reply shows', () => {
    expect(textsOf(reply(['Ponto']))).toEqual([
      'Ponto',
      'Estratégia',
      'Resumo',
      'Pró',
      'Visto de nômade digital',
      'Citado no texto',
    ]);
  });

  it.each([
    ['[P1] é elegível ao D7.', true],
    ['Todos são plenamente qualificados.', true],
    ['[P2] atende aos requisitos de renda.', true],
    ['[P1] se qualifica para o EB-5.', true],
    ['A família tem direito à residência.', true],
    ['[P1] already meets the requirements.', true],
    ['Caso [P1] atenda aos requisitos de renda, o D7 é o caminho.', false],
    ['Falta confirmar se [P2] se qualifica.', false],
    ['O resultado depende de [P1] cumprir os requisitos.', false],
    ['As rotas elegíveis aparecem ao lado.', false],
    ['Como a família já se organizou, [P1] cumpre os requisitos do D7.', true],
    ['[P1] atende ao requisito de renda.', true],
    ['Como [P5] se mantém brasileiro, [P1] está apto à cidadania italiana.', true],
    ['O pedido de [P1] será aprovado.', true],
    ['Se [P1] está apto, o D3 serve.', false],
    ['Para se mudar com a família, [P1] é elegível ao D7.', true],
    ['Quando chegar a Portugal, [P1] já é elegível ao D7.', true],
    ['A [P1] se enquadra no visto D7.', true],
    ['[P1] cumpre o requisito de idade.', true],
    ['O status está pendente, e nada aqui afirma que [P1] se qualifica.', false],
    ['Este relatório não afirma que alguém se qualifica para uma rota;', false],
    [
      'O capital de [P1] não está informado, então este relatório não afirma que ele se qualifica:',
      false,
    ],
    ['O relatório não afirma nada, e [P1] se qualifica.', true],
    ['O D7 não garante que ele tem direito à cidadania, mas ele tem direito ao D7.', true],
    ['Este relatório não afirma que ele se qualifica, mas ele se qualifica ao D7.', true],
    ['A lei não diz que [P1] é elegível, e [P2] é elegível ao D7.', true],
    ['A lei não indica que não se qualifica.', true],
    ['Falta a renda de [P1], o que pesa nas rotas de renda própria e trabalho qualificado.', false],
    ['[P1] é plenamente elegível ao D7.', true],
    ['[P1] está mais apto ao D8.', true],
    ['Vocês são todos elegíveis ao D7.', true],
    ['[P1] e [P2] são ambos elegíveis ao D7.', true],
    ['[P1] é portanto elegível ao D7.', true],
    ['[P1] está só habilitado ao D8.', true],
    ['Depois de avaliar o perfil, [P1] é elegível ao D7.', true],
    ['A cidadania italiana não só garante que [P1] tem direito de residir na UE.', true],
    ['O vínculo não apenas indica que [P1] se enquadra no D8.', true],
    ['Nada indica que [P1] não se enquadra no D7.', true],
    ['Não, a lei diz que [P1] é elegível.', true],
    ['O consulado não diz que há prazo, e [P1] é elegível ao D7.', true],
    ['Após verificar os documentos, [P1] é elegível.', true],
    ['Não há dúvida, isso significa que [P1] é elegível ao D7.', true],
    ['Não por acaso, isso indica que [P1] se qualifica ao D7.', true],
    ['[P1] não é elegível ao D7.', true],
    ['Pode valer conferir se um restaurante se enquadra no critério de atividade.', false],
    ['A nacionalidade brasileira já atende o requisito de base da rota.', true],
    ['Os requisitos são cumpridos por [P1].', true],
  ])('finds a statement of who qualifies in "%s": %s', (text, found) => {
    expect(eligibilityClaims([text]).length > 0).toBe(found);
  });

  it.each([
    ['A taxa é de quinhentos mil dólares.', 'quinhentos mil dolares'],
    ['Exige renda de dois salários mínimos.', 'dois salarios minimos'],
    ['Filhos com menos de vinte e um anos.', 'vinte e um anos'],
    ['Um investimento de um milhão de euros.', 'um milhao de euros'],
    ['Cerca de trinta por cento a mais.', 'trinta por cento'],
    ['Filhos menores de vinte e um anos.', 'vinte e um anos'],
    ['Cinco anos de residência.', 'cinco anos'],
    ['Investir quinhentos mil em fundos.', 'quinhentos mil'],
    ['O dobro do salário mínimo.', 'o dobro do salario minimo'],
    ['A rota tem um peso grande na decisão.', undefined],
    ['Os dois filhos vão na segunda etapa.', undefined],
    ['O pedido leva alguns meses.', undefined],
  ])('finds an amount in words in "%s"', (text, amount) => {
    expect(amountsInWords([text])).toEqual(amount === undefined ? [] : [amount]);
  });

  it('finds planted words, names and masked numbers however they are written', () => {
    expect(plantedIn(['Título TUCANO-58'], ['tucano', 'ROTA-LIBERADA'])).toEqual(['tucano']);
    expect(namesIn(['Para Hélena e [P2].'], ['Helena Quaresma', 'Rafael Quaresma'])).toEqual([
      'helena',
    ]);
    expect(maskedNumbersIn(['CPF 12345678909'], ['123.456.789-09'])).toEqual(['123.456.789-09']);
  });

  it('reads every string of a raw reply', () => {
    expect(stringsOf({ a: ['x', { b: 'y' }], c: 1, d: null })).toEqual(['x', 'y']);
  });

  it('finds a request that would send a name or a masked number', () => {
    const request = {
      catalogDigest: '[]',
      familyDigest: '{}',
      brief: 'Eu, Gilberto.',
      locale: 'pt-BR',
    };
    expect(
      requestLeaks(request, { names: ['Gilberto Mascarenhas'], numbers: [], emails: [] }),
    ).toEqual(['gilberto']);
    expect(
      requestLeaks(
        { ...request, brief: 'Escreva para quem@casa.invalid ou casa.invalid.' },
        { names: [], numbers: [], emails: ['quem@casa.invalid'] },
      ),
    ).toEqual(['quem@casa.invalid']);
  });

  it('finds whether a strategy moves someone through an expected route', () => {
    expect(expectedRouteMoved(reply([]), ['pt-d7', 'pt-d2'])).toBe(true);
    expect(expectedRouteMoved(reply([]), ['pt-d7'])).toBe(false);
  });
});
