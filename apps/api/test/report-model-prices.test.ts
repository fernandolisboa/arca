import { aiStageOptions, aiStages, claudeModels } from '@arca/api-contract/routes';
import { describe, expect, it } from 'vitest';
import { updateModelPrices } from '../src/knowledge/update/prices.js';
import { reportModelPrices } from '../src/report/prices.js';

describe("a family report's model prices (#564)", () => {
  it('prices every model the report stage offers', () => {
    expect(aiStageOptions.report.models.filter((model) => !reportModelPrices.has(model))).toEqual(
      [],
    );
  });

  it('knows every model a Claude stage offers', () => {
    const offered = aiStages.flatMap((stage) =>
      aiStageOptions[stage].provider === 'anthropic' ? [...aiStageOptions[stage].models] : [],
    );
    expect(offered.filter((model) => !claudeModels.some((known) => known === model))).toEqual([]);
  });

  it('prices the one-hour cache writes the report asks for at twice the input', () => {
    for (const model of claudeModels) {
      const update = updateModelPrices.get(model)?.prices;
      expect(reportModelPrices.get(model)?.prices).toEqual({
        ...update,
        cacheWrite: (update?.input ?? 0) * 2,
      });
    }
  });
});
