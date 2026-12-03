import { aiStageOptions } from '@arca/api-contract/routes';
import { describe, expect, it } from 'vitest';
import { updateModelPrices } from '../src/knowledge/update/prices.js';
import { reportModelPrices } from '../src/report/prices.js';

describe("a family report's model prices (#564)", () => {
  it('prices every model the report stage offers', () => {
    expect(aiStageOptions.report.models.filter((model) => !reportModelPrices.has(model))).toEqual(
      [],
    );
  });

  it('prices the one-hour cache writes the report asks for at twice the input', () => {
    for (const model of aiStageOptions.report.models) {
      const update = updateModelPrices.get(model)?.prices;
      expect(reportModelPrices.get(model)?.prices).toEqual({
        ...update,
        cacheWrite: (update?.input ?? 0) * 2,
      });
    }
  });
});
