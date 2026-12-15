import {it, expect} from 'vitest';
import {
  ENGINE_DIAGNOSTIC_CODES,
  RESOURCE_READ_REASONS,
} from '@marklflow/engine/src/model/diagnosticCodes';
import {RESOURCE_REASON_TEXTS} from '../../src/application/messages';

/**
 * **诊断码表的契约** ✓（[引擎抽取方案](../../docs/design/engine-extraction-plan-2026-12-15.md) §3.1 第 3 件 ✓）：
 * 码表的**归属与版本化是引擎契约** ✓ ⇒⇒ 本表钉数量与命名空间 ✓ ⇒⇒ 增删改 = 升 `ENGINE_VERSION` ✓；
 * 应用翻译按引擎联合钉完备 ⇒⇒ 漏翻译在编译期红 ✓，这里的运行时对账是第二道 ✓。
 */

it('pins the engine diagnostic code table at 22 codes (14 resource + 8 image)', () => {
  expect(ENGINE_DIAGNOSTIC_CODES).toHaveLength(22);
  expect(RESOURCE_READ_REASONS).toHaveLength(14);
  expect(new Set(ENGINE_DIAGNOSTIC_CODES).size).toBe(22); // 无重复 ✓
  // 图片三族的命名空间形态 ✓：层前缀指得到是哪一层没成 ✓。
  expect(ENGINE_DIAGNOSTIC_CODES.filter((code) => code.startsWith('image-capture:'))).toHaveLength(
    4,
  );
  expect(ENGINE_DIAGNOSTIC_CODES.filter((code) => code.startsWith('image-encode:'))).toHaveLength(
    2,
  );
  expect(ENGINE_DIAGNOSTIC_CODES.filter((code) => code.startsWith('image-assembly:'))).toHaveLength(
    2,
  );
});

it('keeps the app translation keyed by exactly the engine resource codes', () => {
  // **归属已归位** ✓：应用的资源判由键 = 引擎 14 码，一字不多不少 ✓ ⇒⇒
  // 引擎加码 ⇒⇒ 编译红（Record 钉完备 ✓）+ 这条红（运行时对账 ✓）。
  expect([...Object.keys(RESOURCE_REASON_TEXTS)].sort()).toEqual([...RESOURCE_READ_REASONS].sort());
});
