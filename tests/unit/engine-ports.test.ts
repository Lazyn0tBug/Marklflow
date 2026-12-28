import {it, expect, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

/**
 * **引擎端口的装配语义** ✓（[引擎抽取方案](../../docs/design/engine-extraction-plan-2026-12-15.md) §3 ✓）。
 *
 * 端口倒置是纯结构改动 ⇒⇒ 行为由全量既有用例包含 ✓ ⇒⇒ 这里只钉**装配本身**的两条：
 * 装配点存在（应用与测试各一处 ✓）与未安装明确报错（不静默猜宿主 ✓）。
 */

it('宿主与测试的装配点都在（装配存在性）', () => {
  // **静态断言** ✓ ⇒⇒ 对齐 architecture-pure 的模式（测试里做架构断言 ✓）：
  // e2e 包含了"装配可用"，这条兜"装配被静默删掉"——万一某条 e2e 线没走到某个端口成员 ✓。
  const root = process.cwd();
  const app = readFileSync(resolve(root, 'src/App.tsx'), 'utf8');
  const setup = readFileSync(resolve(root, 'tests/setup/engine-ports.ts'), 'utf8');
  expect(app).toContain('installSharedEnginePorts');
  // **测试宿主装的是同一套端口** ✓ ⇒⇒ 断言落在"装了"这件事上 ✓ ⇒⇒
  // ⇒⇒ （那一套里"公式引擎运行时"那条由测试宿主自己落 no-op ✓ ⇒⇒ 见 tests/setup/engine-ports.ts ✓）
  expect(setup).toContain('installEnginePorts');
  expect(setup).toContain('createSharedEnginePorts');
});

it('未安装 ⇒ 明确报错，不静默猜宿主', async () => {
  // **resetModules 后拿一份未安装的模块副本** ✓ ⇒⇒ 不给产品代码加测试钩子 ✓。
  // 放在本文件最后：此后本文件不再使用引擎（副本未安装 ✓）。
  vi.resetModules();
  const fresh = await import('../../engine/src/export/enginePorts');
  expect(() => fresh.enginePorts()).toThrow('引擎端口未安装');
});
