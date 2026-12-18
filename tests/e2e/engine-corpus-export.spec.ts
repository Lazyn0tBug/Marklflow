import {test, expect} from './fixtures';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {measuredDiagramWidth, normalizeCorpusHtml} from '../fixtures/engine-corpus/normalize';

/**
 * **引擎语料的导出对拍——真宿主面** ✓（[引擎抽取方案](../../docs/design/engine-extraction-plan-2026-12-15.md) R4 验收 ⑥ ✓）。
 *
 * **为什么在 e2e** ✓：math / code-and-diagrams / author-html 三样本的导出档要 **MathJax 接口与
 * SVG 测宽**（能力×端口矩阵 ✓）⇒⇒ jsdom 供不动（实测 ✓）⇒⇒ 单测面只拍轻样本（engine-corpus ✓），
 * 这三支归真浏览器 ✓。**金样同一份** ✓（`tests/fixtures/engine-corpus/*.expected-export.html` ✓、
 * 归一化同一条 ✓）⇒⇒ 两面拍的是同一契约 ✓。
 * **生成期望产物** ✓：`CORPUS_UPDATE=1 bun run test:e2e:export` ⇒⇒ 人工过目后入库 ✓。
 */
const corpusDir = resolve(process.cwd(), 'tests/fixtures/engine-corpus');
const SAMPLES = ['math.md', 'code-and-diagrams.md', 'author-html.md'];

test('engine corpus export: heavy samples produce golden artifacts in the real browser host', async ({
  page,
}) => {
  // **真宿主走 dev 服务（4175）** ✓：探针 client 是模块源（`?raw` ✓、'@/' 别名 ✓）⇒⇒
  // vite dev 转换后进浏览器（4176 是 worker-probe 的专用构建，不含本页 ✓）。
  await page.goto('http://127.0.0.1:4175/tests/fixtures/architecture/engine-corpus-probe.html');
  const output = page.locator('[data-state]');
  await expect(output).toHaveAttribute('data-state', 'ready', {timeout: 40000});
  const results = (await page.evaluate(
    () => (window as unknown as {__mfCorpus?: Record<string, string>}).__mfCorpus,
  ))!;
  for (const name of SAMPLES) {
    const produced = results[name] ?? '';
    // **测宽是能力** ✓ ⇒⇒ 有图的样本必须量得出宽度 ✓ ⇒⇒ 而"量到多少"不是契约 ✓
    // ⇒⇒ 那个读数随宿主字体变 ✓ ⇒⇒ 归一化把它换成固定记号 ✓（见 `normalize.ts` ✓）。
    if (produced.includes('data-mf-diagram="mermaid"')) {
      const width = measuredDiagramWidth(produced);
      expect(width, '图必须量得出宽度').not.toBeNull();
      expect(width ?? 0, '量出来的宽度必须是正的').toBeGreaterThan(0);
    }
    const goldenPath = resolve(corpusDir, name.replace(/\.md$/, '.expected-export.html'));
    const normalized = normalizeCorpusHtml(produced);
    if (process.env.CORPUS_UPDATE === '1') {
      writeFileSync(goldenPath, normalized);
      continue;
    }
    expect(existsSync(goldenPath), '缺期望产物：CORPUS_UPDATE=1 生成后入库').toBe(true);
    expect(normalized, name).toBe(readFileSync(goldenPath, 'utf-8'));
  }
});
