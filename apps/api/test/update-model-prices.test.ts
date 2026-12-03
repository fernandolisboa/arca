import { aiStageOptions, aiStages, costlierModels } from '@arca/api-contract/routes';
import { describe, expect, it } from 'vitest';
import { updateModelPrices } from '../src/knowledge/update/prices.js';

describe("an update request's model prices (ADR-0031)", () => {
  it('prices every model settings offer, so no cost shows as unknown', () => {
    const offered = aiStages.flatMap((stage) => [...aiStageOptions[stage].models]);
    expect(offered.filter((model) => !updateModelPrices.has(model))).toEqual([]);
  });

  it('holds each cost warning to the input and output prices against its base', () => {
    for (const [model, { base, factor }] of costlierModels) {
      const prices = updateModelPrices.get(model)?.prices;
      const basePrices = updateModelPrices.get(base)?.prices;
      expect(prices?.input).toBe((basePrices?.input ?? Number.NaN) * factor);
      expect(prices?.output).toBe((basePrices?.output ?? Number.NaN) * factor);
    }
  });
});
