/**
 * A synthetic family report document: invented people, an invented route pair and invented
 * amounts and sources. It is the JSON the API answers, before the client's schema reads it.
 */
export const people = {
  ana: '11111111-1111-4111-8111-111111111111',
  bruno: '22222222-2222-4222-8222-222222222222',
  caio: '33333333-3333-4333-8333-333333333333',
} as const;

const source = {
  id: 's1',
  url: 'https://gov.example/visa',
  title: 'Visa page',
  kind: 'official',
  verifiedAt: '2026-11-20',
};

const euros = (amount: string) => ({ amount, currency: 'EUR' });

function result(
  routeId: string,
  principalId: string,
  status: 'eligible' | 'missing_information',
  dependents: readonly string[],
) {
  return {
    routeId,
    principalId,
    status,
    route: { title: `Rota ${routeId}`, original: null, country: 'PT' },
    version: { number: 1, hash: 'a'.repeat(64) },
    stale: false,
    newerProposedVersion: null,
    dependents,
    possibleDependents: [],
    unitOpen: false,
    requirements: [
      {
        id: 'income',
        title: 'Renda mínima',
        original: null,
        result: status === 'eligible' ? true : 'unknown',
        sources: [source],
      },
    ],
    assessments: [],
    costs: [
      {
        costId: 'fee',
        title: 'Taxa do pedido',
        original: null,
        appliesTo: 'principal',
        personId: principalId,
        applies: true,
        min: euros('100'),
        max: euros('100'),
        sources: [source],
      },
    ],
    durations: [
      {
        id: 'processing',
        title: 'Análise',
        original: null,
        min: 'P2M',
        max: 'P4M',
        sources: [source],
      },
    ],
    totals: [
      {
        currency: 'EUR',
        certain: { min: euros('100'), max: euros('100') },
        possibleExtra: { min: euros('0'), max: euros('0') },
      },
    ],
    closureSources: [],
    missingRates: [],
    missingDates: [],
  };
}

const argument = (text: string, basis = false) => ({
  text,
  basis: basis
    ? [
        {
          routeId: 'pt-a',
          itemId: 'income',
          title: 'Renda mínima',
          original: null,
          sources: [source],
        },
      ]
    : [],
});

export const reportDocument = {
  schemaVersion: 2,
  writtenOn: '2026-12-03',
  people: [
    { id: people.ana, name: 'Ana' },
    { id: people.bruno, name: 'Bruno' },
    { id: people.caio, name: 'Caio' },
  ],
  understood: {
    aspirations: [
      { text: 'Morar perto do mar.', kind: 'goal', personIds: [] },
      { text: 'Não se separar.', kind: 'deal_breaker', personIds: [] },
    ],
    openPoints: ['Quando vender a casa.'],
  },
  strategies: [
    {
      title: 'Bruno abre o caminho',
      summary: 'Bruno vai antes, Ana e Caio depois.',
      recommended: false,
      moves: [
        {
          stage: 1,
          dependents: [],
          principalGoesFrom: null,
          result: result('pt-b', people.bruno, 'missing_information', []),
        },
      ],
      totals: [],
      pros: [],
      cons: [argument('A família fica separada.')],
      attention: [],
      serves: [0],
    },
    {
      title: 'Todos juntos com Ana',
      summary: 'Ana pede e leva Bruno e Caio.',
      recommended: true,
      moves: [
        {
          stage: 2,
          dependents: [{ personId: people.caio, fit: 'possible' }],
          principalGoesFrom: null,
          result: result('pt-b', people.ana, 'missing_information', [people.caio]),
        },
        {
          stage: 1,
          dependents: [
            { personId: people.bruno, fit: 'covered' },
            { personId: people.caio, fit: 'not_covered' },
          ],
          principalGoesFrom: null,
          result: result('pt-a', people.ana, 'eligible', [people.bruno]),
        },
      ],
      totals: [
        {
          currency: 'EUR',
          certain: { min: euros('200'), max: euros('200') },
          possibleExtra: { min: euros('0'), max: euros('0') },
        },
      ],
      pros: [argument('A renda já atende.', true)],
      cons: [],
      attention: [argument('Confira os prazos.')],
      serves: [0, 1],
    },
  ],
  setAside: [],
  otherRoutes: [],
  leads: [{ country: 'ES', name: 'Visto de exemplo', reason: 'Combina com abrir um negócio.' }],
  nextSteps: {
    questions: [{ personId: people.ana, question: 'workPeriods', decides: 1, kept: true }],
    checklists: ['pt-a', 'pt-b'],
    recognitionTracks: [],
    departureCountries: ['BR'],
  },
  ruleConcerns: [
    {
      routeId: 'pt-a',
      version: 1,
      route: { title: 'Rota A', original: null, country: 'PT' },
      item: { itemId: 'income', title: 'Renda mínima', original: null },
      reason: 'Uma reforma de 2025 pode ter mudado esta regra.',
    },
    {
      routeId: 'pt-a',
      version: 1,
      route: { title: 'Rota A', original: null, country: 'PT' },
      item: null,
      reason: 'A rota pode ter mudado.',
    },
  ],
};
