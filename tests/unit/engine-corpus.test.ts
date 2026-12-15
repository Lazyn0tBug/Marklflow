import {it, expect} from 'vitest';
import {existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseMarkdownDocument} from '@marklflow/engine/src/render/markdownHtml';
import {prepareExportContent} from '@marklflow/engine/src/export/exportContent';
import {ResourceSet} from '@marklflow/engine/src/export/resourceSet';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';

/**
 * **引擎对拍语料** ✓（[引擎抽取方案](../../docs/design/engine-extraction-plan-2026-12-15.md) §4、R3 ✓；R4 扩到导出产物 ✓）。
 *
 * **钉的是引擎公开面的产物** ✓：任何候选实现（TS / WASM / 原生 ✓）跑同一批语料、对同一批期望产物
 * ⇒⇒ 行为差异是**数据**，不是猜测 ✓。**nonce 归一化** ✓：随机值不属于契约 ⇒⇒ 换成固定记号再比对 ✓。
 * **两条产物路径** ✓：渲染（`parseMarkdownDocument` ✓）与**导出**（`prepareExportContent` 走完整
 * 渲染管线 + 资产组织 ⇒⇒ §3.1 产物契约的对拍面 ✓，R4 验收 ⑥ ✓）各有各的期望产物 ✓。
 * **生成期望产物** ✓：`CORPUS_UPDATE=1 bun run test:unit engine-corpus` ⇒⇒ 人工过目后入库 ✓。
 */
const corpusDir = resolve(process.cwd(), 'tests/fixtures/engine-corpus');
const cases = readdirSync(corpusDir).filter((name) => name.endsWith('.md'));
const normalize = (html: string) =>
  html.replaceAll(/data-mf-origin="[^"]*"/g, 'data-mf-origin="«nonce»"');

for (const name of cases) {
  it('engine corpus: ' + name, () => {
    const markdown = readFileSync(resolve(corpusDir, name), 'utf8');
    const {html} = parseMarkdownDocument(markdown, {mathMode: 'mathml'});
    const normalized = normalize(html);
    const goldenPath = resolve(corpusDir, name.replace(/\.md$/, '.expected.html'));
    if (process.env.CORPUS_UPDATE === '1') {
      writeFileSync(goldenPath, normalized);
      return;
    }
    expect(existsSync(goldenPath), '缺期望产物：CORPUS_UPDATE=1 生成后入库').toBe(true);
    expect(normalized).toBe(readFileSync(goldenPath, 'utf8'));
  });
}

/**
 * **导出产物对拍（单测面）** ✓（R4 验收 ⑥ ✓）：`prepareExportContent` 是冻结输入到产物的完整链
 * ⇒⇒ 渲染、资产组织、内联一起被钉住 ⇒⇒ 任何候选实现换进来，产物差异是**数据** ✓。
 *
 * **宿主边界如实登记** ✓（能力×端口矩阵 ✓）：导出渲染档的宿主要求含 **MathJax 接口与 SVG 测宽** ✓
 * ⇒⇒ `math` / `code-and-diagrams` / `author-html` 样本在 jsdom 跑不动（实测：MathJax 接口不可用 /
 * getComputedTextLength 不存在 / 字形自包含断言 ✓）⇒⇒ 那些样本的导出对拍归
 * **e2e 真宿主**（`tests/e2e/engine-corpus-export.spec.ts` ✓，金样同一份 ✓，2026-12-16 落地 ✓）。
 */
const EXPORT_CASES = ['structure.md', 'front-matter-pagebreak.md'];

for (const name of EXPORT_CASES) {
  it('engine corpus export: ' + name, async () => {
    const doc = createNewDocument(name);
    doc.markdown = readFileSync(resolve(corpusDir, name), 'utf8');
    const artifact = await prepareExportContent(doc, {
      mathMode: 'mathml',
      assets: new ResourceSet(undefined),
    });
    const normalized = normalize(artifact.html);
    const goldenPath = resolve(corpusDir, name.replace(/\.md$/, '.expected-export.html'));
    if (process.env.CORPUS_UPDATE === '1') {
      writeFileSync(goldenPath, normalized);
      return;
    }
    expect(existsSync(goldenPath), '缺期望产物：CORPUS_UPDATE=1 生成后入库').toBe(true);
    expect(normalized).toBe(readFileSync(goldenPath, 'utf8'));
  });
}

it('the corpus is consumed, not decorative', () => {
  // **语料被吃掉** ✓（R3 退出依据 ③ ✓）：夹具数量有下限 ⇒⇒ 语料目录被清空不是静默绿 ✓。
  expect(cases.length).toBeGreaterThanOrEqual(5);
});
