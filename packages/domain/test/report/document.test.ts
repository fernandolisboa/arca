import { describe, expect, it } from 'vitest';
import { evaluatePlan } from '../../src/plan/family-plan.js';
import {
  type ReportDocumentArguments,
  reportDocument,
  reportDocumentSchema,
  reportOutOfDate,
} from '../../src/report/document.js';
import { type CheckedReply, type ReportReply, checkReply } from '../../src/report/reply.js';
import { entry } from '../rules/fixtures.js';
import {
  catalog,
  catalogOf,
  family,
  input,
  other,
  people,
  sample,
  statesOf,
  today,
} from './fixtures.js';

const reply: ReportReply = {
  understood: {
    aspirations: [{ text: '[P2] quer abrir um negócio.', kind: 'goal', people: ['[P2]'] }],
    openPoints: [],
  },
  strategies: [
    {
      title: '[P1] vai primeiro',
      summary: '[P1] leva [P2] e [P3]; [P4] fica.',
      moves: [{ principal: '[P1]', routeId: 'qm-sample', dependents: ['[P2]', '[P3]'], stage: 1 }],
      pros: [{ text: 'Cobre o cônjuge.', basis: [{ routeId: 'qm-sample', itemId: 'spouse' }] }],
      cons: [],
      attention: [{ text: 'Leitura própria, sem regra.' }],
      serves: [0],
    },
  ],
  recommended: 0,
  setAside: [],
  leads: [{ country: 'PT', name: 'Visto D2', reason: 'Negócio próprio.' }],
};

const sent = input();

function checked(): CheckedReply {
  const check = checkReply(reply, sent.bounds);
  if (!check.ok) throw new Error('The fixture reply passes the check');
  return check.reply;
}

const doctor = {
  id: 'doctor',
  occupations: ['2211'],
  studyFields: [],
  destinations: [{ country: 'QM', steps: [] }],
};

function written(overrides: Partial<ReportDocumentArguments> = {}) {
  return reportDocument({
    reply: checked(),
    bounds: sent.bounds,
    snapshot: family(),
    catalog,
    context: today,
    people,
    kept: new Set(['p1', 'p2', 'p3']),
    recognitionTracks: [
      doctor,
      { ...doctor, id: 'elsewhere', destinations: [{ country: 'QN', steps: [] }] },
    ],
    departureCountries: ['AR', 'BR'],
    ...overrides,
  });
}

describe('reportDocument (spec #560)', () => {
  it('takes every status, number and source from the engine, for the people each move takes', () => {
    const { document } = written();
    const plan = evaluatePlan(
      family(),
      catalog,
      [{ stage: 1, routeId: 'qm-sample', principalId: 'p1', dependentIds: ['p2', 'p3'] }],
      today,
    );
    const [move] = document.strategies[0]?.moves ?? [];
    const [engine] = plan.moves;
    expect(move?.result.status).toBe(engine?.result.status);
    expect(move?.result.totals).toEqual(engine?.result.totals);
    expect(move?.result.requirements.map(({ id, result }) => [id, result])).toEqual(
      engine?.result.requirements.map(({ id, result }) => [id, result]),
    );
    expect(move?.result.dependents).toEqual(['case-p2', 'case-p3']);
    expect(move?.route).toEqual({ title: 'Sample residence route', original: null, country: 'QM' });
    expect(document.strategies[0]?.totals).toEqual(plan.totals);
    expect(document.strategies[0]?.pros[0]?.basis[0]?.sources[0]?.url).toBe(
      'https://www.gov.example/law',
    );
    expect(document.strategies[0]?.attention[0]?.basis).toEqual([]);
  });

  it('turns placeholders into the names given, and person IDs into the caller’s', () => {
    const { document } = written();
    expect(document.strategies[0]?.title).toBe('Joana Quintela vai primeiro');
    expect(document.strategies[0]?.summary).toBe(
      'Joana Quintela leva Otávio Quintela e Lia; Dirce Mourão fica.',
    );
    expect(document.understood.aspirations[0]).toEqual({
      text: 'Otávio Quintela quer abrir um negócio.',
      kind: 'goal',
      personIds: ['case-p2'],
    });
    expect(document.people.map(({ id }) => id)).toEqual([
      'case-p1',
      'case-p2',
      'case-p3',
      'case-p4',
    ]);
  });

  it('groups the routes outside the strategies by status, with the failed requirements', () => {
    const { document } = written();
    expect(
      document.otherRoutes.flatMap(({ routes }) => routes.map(({ routeId }) => routeId)),
    ).toEqual(['qm-other', 'qm-other', 'qm-other']);
    const child = document.otherRoutes
      .flatMap(({ status, routes }) => routes.map((route) => ({ status, ...route })))
      .find(({ principalId }) => principalId === 'case-p3');
    expect(child?.status).toBe('not_eligible');
    expect(child?.failed.map(({ id }) => id)).toContain('adult');
  });

  it('computes next steps in code', () => {
    const { document } = written();
    expect(document.nextSteps.checklists).toEqual(['qm-sample']);
    expect(document.nextSteps.recognitionTracks).toEqual([
      { trackId: 'doctor', personIds: ['case-p1'] },
    ]);
    expect(document.nextSteps.departureCountries).toEqual(['BR']);
    expect(document.leads).toEqual([
      { country: 'PT', name: 'Visto D2', reason: 'Negócio próprio.' },
    ]);
  });

  it('parses with its own schema and round-trips through JSON unchanged', () => {
    const { document } = written();
    const copy: unknown = JSON.parse(JSON.stringify(document));
    expect(reportDocumentSchema.parse(copy)).toEqual(document);
  });

  it('carries a translated title beside its English', () => {
    const { document } = written({
      texts: (_routeId, english) => (english === 'Spouse' ? 'Cônjuge' : undefined),
    });
    expect(document.strategies[0]?.pros[0]?.basis[0]).toMatchObject({
      title: 'Cônjuge',
      original: 'Spouse',
    });
  });
});

describe('reportOutOfDate', () => {
  const snapshotIdOf = (callerId: string) => [...people].find(([, { id }]) => id === callerId)?.[0];

  it('says a report is current while nothing changed, and out of date after a rule or fact did', () => {
    const { document, fingerprints } = written();
    const before = JSON.stringify(document);
    expect(fingerprints).toEqual([
      {
        routeId: 'qm-sample',
        principalId: 'case-p1',
        dependentIds: ['case-p2', 'case-p3'],
        version: { number: 1, hash: 'hash-1' },
        status: expect.any(String) as string,
      },
    ]);
    expect(
      reportOutOfDate(fingerprints, { snapshot: family(), catalog, context: today, snapshotIdOf }),
    ).toBe(false);

    const revised = entry({ number: 2, effectiveFrom: '2026-01-01' });
    const entries = [sample, revised, other];
    expect(
      reportOutOfDate(fingerprints, {
        snapshot: family(),
        catalog: catalogOf(entries),
        context: { ...today, states: statesOf(entries) },
        snapshotIdOf,
      }),
    ).toBe(true);

    const base = family();
    const younger = {
      ...base,
      people: base.people.map((person) =>
        person.id === 'p1' ? { ...person, birthDate: undefined } : person,
      ),
    };
    expect(
      reportOutOfDate(fingerprints, { snapshot: younger, catalog, context: today, snapshotIdOf }),
    ).toBe(true);
    expect(JSON.stringify(document)).toBe(before);
  });

  it('is out of date when someone a move names left the case', () => {
    const { fingerprints } = written();
    expect(
      reportOutOfDate(fingerprints, {
        snapshot: family(),
        catalog,
        context: today,
        snapshotIdOf: (id) => (id === 'case-p3' ? undefined : snapshotIdOf(id)),
      }),
    ).toBe(true);
  });
});
