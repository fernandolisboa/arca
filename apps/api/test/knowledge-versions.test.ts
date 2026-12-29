import { comparisonIdentityKey, identityKey, parseCalendarDate } from '@arca/domain';
import { bundledRuleData } from '@arca/knowledge/bundled';
import { createDisplayCatalog } from '@arca/knowledge/display';
import { describe, expect, it } from 'vitest';
import { ComparisonVersionView, VersionView } from '@arca/api-contract/routes';
import { todayInSaoPaulo } from '../src/calendar.js';
import { createKnowledgeVersions } from '../src/knowledge/versions.js';

const displayCatalog = createDisplayCatalog(bundledRuleData);
const entries = displayCatalog.entries();
/** A route with one version, so rejecting it leaves no fallback whatever other routes hold. */
const singleVersionEntry = entries.find(
  ({ identity }) =>
    entries.filter(({ identity: other }) => other.routeId === identity.routeId).length === 1,
);
if (singleVersionEntry === undefined)
  throw new Error('the catalog has no route with a single version');
const versions = createKnowledgeVersions({
  states: () =>
    Promise.resolve(new Map([[identityKey(singleVersionEntry.identity), 'active' as const]])),
  today: () => parseCalendarDate('2026-11-06'),
  rules: () => Promise.resolve(bundledRuleData),
});

describe('the activation screen reads (spec 0007, R7)', () => {
  it('lists every bundled version with its state, the newest first', async () => {
    const listed = await versions.list();
    expect(listed).toHaveLength(entries.length);
    const dates = listed.map(({ effectiveFrom }) => effectiveFrom);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(
      listed.find(
        ({ routeId, number }) =>
          routeId === singleVersionEntry.identity.routeId &&
          number === singleVersionEntry.identity.number,
      ),
    ).toMatchObject({
      state: 'active',
      title: singleVersionEntry.version.title,
      hash: singleVersionEntry.identity.hash,
    });
    expect(listed.filter(({ state }) => state === 'proposed')).toHaveLength(listed.length - 1);
  });

  it('names each route in Portuguese only where a translation ships (ADR-0037)', async () => {
    const { routeId, number } = singleVersionEntry.identity;
    const translated = createKnowledgeVersions({
      states: () => Promise.resolve(new Map()),
      today: () => parseCalendarDate('2026-11-06'),
      rules: () => Promise.resolve(bundledRuleData),
      texts: (route) => (route === routeId ? 'Rota traduzida' : undefined),
    });
    const listed = await translated.list();
    expect(
      listed.find((version) => version.routeId === routeId && version.number === number),
    ).toMatchObject({ title: singleVersionEntry.version.title, localTitle: 'Rota traduzida' });
    expect(listed.filter((version) => version.routeId !== routeId)).not.toContainEqual(
      expect.objectContaining({ localTitle: expect.any(String) as string }),
    );
    expect(VersionView.parse(await translated.view(routeId, number)).localTitle).toBe(
      'Rota traduzida',
    );
    expect((await versions.list())[0]).not.toHaveProperty('localTitle');
  });

  it('marks the EB-5 versions no date from today on selects as superseded', async () => {
    const eb5 = (await versions.list()).filter(({ routeId }) => routeId === 'us-eb5');
    const superseded = eb5
      .filter((version) => version.superseded)
      .map(({ number }) => number)
      .sort((left, right) => left - right);
    expect(superseded).toEqual([1, 2, 3, 4, 5, 7]);
  });

  it("views one version with its state and today's selection", async () => {
    const view = await versions.view(
      singleVersionEntry.identity.routeId,
      singleVersionEntry.identity.number,
    );
    expect(view).toMatchObject({
      routeId: singleVersionEntry.identity.routeId,
      state: 'active',
      rejection: { selected: true, fallback: null },
    });
    expect(await versions.view(singleVersionEntry.identity.routeId, 99)).toBeUndefined();
    expect(await versions.view('qm-none', 1)).toBeUndefined();
  });

  it('answers every bundled version in the shape of the contract', async () => {
    for (const { identity } of displayCatalog.entries()) {
      const view = await versions.view(identity.routeId, identity.number);
      expect(VersionView.safeParse(view).error).toBeUndefined();
      expect(view?.sources.every(({ host }) => host !== null)).toBe(true);
    }
  });

  it('lists every bundled comparison version, proposed until decided (ADR-0026)', async () => {
    const listed = await versions.comparisons();
    expect(listed).toHaveLength(displayCatalog.comparisons().length);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.every(({ state }) => state === 'proposed')).toBe(true);
    const numbers = listed.map(({ number }) => number);
    expect(numbers).toEqual([...numbers].sort((left, right) => right - left));
  });

  it('views every bundled comparison version in the shape of the contract', async () => {
    for (const { identity } of displayCatalog.comparisons()) {
      const view = await versions.comparisonView(identity.comparisonId, identity.number);
      expect(ComparisonVersionView.safeParse(view).error).toBeUndefined();
      expect(
        view?.indicators.flatMap(({ values }) => values).every(({ host }) => host !== null),
      ).toBe(true);
    }
    expect(await versions.comparisonView('destinations', 99)).toBeUndefined();
    expect(await versions.comparisonView('qm-none', 1)).toBeUndefined();
  });

  it('reads a comparison decision only under its own key', async () => {
    const [comparison] = displayCatalog.comparisons();
    if (comparison === undefined) throw new Error('no comparison version');
    const decided = createKnowledgeVersions({
      states: () =>
        Promise.resolve(new Map([[comparisonIdentityKey(comparison.identity), 'active' as const]])),
      today: () => parseCalendarDate('2026-11-06'),
      rules: () => Promise.resolve(bundledRuleData),
    });
    const [listed] = await decided.comparisons();
    expect(listed?.state).toBe('active');
    expect((await decided.list()).every(({ state }) => state === 'proposed')).toBe(true);
  });

  it('takes the date in São Paulo', () => {
    expect(todayInSaoPaulo(new Date('2026-11-07T02:00:00Z'))).toBe('2026-11-06');
    expect(todayInSaoPaulo(new Date('2026-11-07T03:00:00Z'))).toBe('2026-11-07');
  });
});
