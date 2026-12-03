import { aiStageOptions, aiStages, costlierModels } from '@arca/api-contract/routes';
import { describe, expect, it } from 'vitest';
import { updateModelPrices } from '../src/knowledge/update/prices.js';

describe("an update request's model prices (ADR-0031)", () => {
  it('prices every model settings offer, so no cost shows as unknown', () => {
    const offered = aiStages.flatMap((stage) => [...aiStageOptions[stage].models]);
    expect(offered.filter((model) => !updateModelPrices.has(model))).toEqual([]);
  });

  it('holds each cost warning to the input and output prices against the default model', () => {
    const base = updateModelPrices.get(aiStageOptions.research.defaultModel)?.prices;
    for (const [model, factor] of Object.entries(costlierModels)) {
      const prices = updateModelPrices.get(model)?.prices;
      expect(prices?.input).toBe((base?.input ?? Number.NaN) * (factor ?? Number.NaN));
      expect(prices?.output).toBe((base?.output ?? Number.NaN) * (factor ?? Number.NaN));
    }
  });
});
