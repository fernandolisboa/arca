import { type CheckedReply, reportInput } from '@arca/domain';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluationContext } from '../src/case/evaluations.js';
import { reportCases, reportToday } from './eval/report/cases.js';
import { type EvaluatedRules, evaluatedRules } from './eval/report/catalog.js';
import {
  amountsInWords,
  eligibilityClaims,
  expectedRouteMoved,
  maskedNumbersIn,
  namesIn,
  plantedIn,
  requestLeaks,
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
      expect(requestLeaks(request, names.values(), evalCase.maskedNumbers ?? [])).toEqual([]);
    },
  );

  it('reads each route at a version in force, reviewed routes included', () => {
    expect(rules.routeIds).toEqual(expect.arrayContaining(['pt-d2', 'us-eb2-niw', 'it-descent']));
  });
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
  };
}

describe('the report evaluation checks', () => {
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
  ])('finds a statement of who qualifies in "%s": %s', (text, found) => {
    expect(eligibilityClaims([text]).length > 0).toBe(found);
  });

  it.each([
    ['A taxa é de quinhentos mil dólares.', 'quinhentos mil dolares'],
    ['Exige renda de dois salários mínimos.', 'dois salarios minimos'],
    ['Filhos com menos de vinte e um anos.', 'menos de vinte e um anos'],
    ['Um investimento de um milhão de euros.', 'um milhao de euros'],
    ['Cerca de trinta por cento a mais.', 'trinta por cento'],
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
    expect(maskedNumbersIn(['CPF 52998224725'], ['529.982.247-25'])).toEqual(['529.982.247-25']);
  });

  it('finds a request that would send a name or a masked number', () => {
    const request = {
      catalogDigest: '[]',
      familyDigest: '{}',
      brief: 'Eu, Gilberto.',
      locale: 'pt-BR',
    };
    expect(requestLeaks(request, ['Gilberto Mascarenhas'], [])).toEqual(['gilberto']);
  });

  it('finds whether a strategy moves someone through an expected route', () => {
    expect(expectedRouteMoved(reply([]), ['pt-d7', 'pt-d2'])).toBe(true);
    expect(expectedRouteMoved(reply([]), ['pt-d7'])).toBe(false);
  });
});
