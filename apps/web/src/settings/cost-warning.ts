import {
  aiStageOptions,
  costlierModels,
  type AiStage,
  type CostlierModel,
} from '@arca/api-contract/client';

/** What a stage's chosen model costs over the stage's default, when it costs clearly more. */
export function costWarning(stage: AiStage, model: string): CostlierModel | undefined {
  const costlier = costlierModels.get(model);
  return costlier?.base === aiStageOptions[stage].defaultModel ? costlier : undefined;
}
