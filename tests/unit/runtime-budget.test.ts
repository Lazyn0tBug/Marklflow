import {expect, it} from 'vitest';
import {runtimeBudget} from '@marklflow/engine/model';

/**
 * 引擎内置运行预算不变量校验（AR03 / AR04，唯一事实源在 `engine/src/model/runtimeBudget.ts`）。
 */
it('enforces the built-in engine runtime deadlines, asset limits, and regression caps', () => {
  expect(runtimeBudget.schemaVersion).toBe(1);
  expect(runtimeBudget.deadlinesMs).toMatchObject({
    assetFetch: 15_000,
    engineStage: 20_000,
    paginationStage: 60_000,
    previewFlowTotal: 90_000,
    previewA4Total: 120_000,
  });
  expect(runtimeBudget.input).toMatchObject({
    htmlImportBytes: 52_428_800,
    singleImageBytes: 10_485_760,
    totalImageBytes: 26_214_400,
    assets: 128,
  });
  expect(runtimeBudget.regression.maxMultiplier).toBe(3);
  expect(runtimeBudget.memory.sessions).toBe(32);
  expect(runtimeBudget.memory.cacheEntries).toBe(16);
});
