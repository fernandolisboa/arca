import type { ModelPricing, PriceTable } from '@arca/domain';

const opusPricing: ModelPricing = {
  prices: { input: 4_000_000, cacheWrite: 5_000_000, cacheRead: 200_000, output: 20_000_000 },
};
/** Input tokens only, at the standard rate: Jev 1.16 costs half of it until 2026-12-31. */
const jevPricing: ModelPricing = {
  prices: { input: 42_000, cacheWrite: 0, cacheRead: 0, output: 0 },
};

/**
 * What each model an update request calls costs (ADR-0031), in millionths of a U.S. dollar per
 * million tokens, read on 2026-12-22 from https://platform.claude.com/docs/en/about-claude/pricing
 * and https://docs.typesafe.ai/models.md. The cache write price is the 5-minute one, the lifetime
 * research asks for. A model with no row here shows its cost as unknown, so one that settings no
 * longer offer keeps its row for the calls it already made.
 */
export const updateModelPrices: PriceTable = new Map([
  ['claude-opus-5-6', opusPricing],
  ['claude-opus-5-5', opusPricing],
  [
    'claude-fable-5-2',
    {
      prices: { input: 8_000_000, cacheWrite: 10_000_000, cacheRead: 200_000, output: 40_000_000 },
    },
  ],
  ['jev-1.16.0', jevPricing],
  ['jev-1.14.0', jevPricing],
]);

/** One web search, US$ 10 per thousand, in millionths of a dollar. */
export const webSearchMicroUsd = 10_000;
