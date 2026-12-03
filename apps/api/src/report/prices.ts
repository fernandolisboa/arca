import { claudeModels } from '@arca/api-contract/routes';
import type { ModelPricing, PriceTable } from '@arca/domain';
import { updateModelPrices } from '../knowledge/update/prices.js';

/**
 * What a family report's models cost (#564): the update request's reviewed prices, with the cache
 * write at the one-hour lifetime the report asks for, twice the input price
 * (https://platform.claude.com/docs/en/build-with-claude/prompt-caching#pricing, read 2026-12-03).
 * Every Claude model is priced, so the report evaluation can measure one before the stage offers it.
 */
export const reportModelPrices: PriceTable = new Map(
  claudeModels.flatMap((model) => {
    const pricing = updateModelPrices.get(model);
    return pricing === undefined ? [] : [[model, oneHourWrites(pricing)] as const];
  }),
);

function oneHourWrites({ prices, longPrompt }: ModelPricing): ModelPricing {
  const write = (input: number) => input * 2;
  return {
    prices: { ...prices, cacheWrite: write(prices.input) },
    ...(longPrompt === undefined
      ? {}
      : {
          longPrompt: {
            ...longPrompt,
            prices: { ...longPrompt.prices, cacheWrite: write(longPrompt.prices.input) },
          },
        }),
  };
}
