import {describe, expect, it} from 'vitest';
import {
  contractGaps,
  idInNamingPosition,
  snakeRequirementId,
  stringLiterals,
  stripComments,
  tableRequirements,
} from '../../scripts/check-contracts';

/**
 * **契约那道门自己** ✓ ⇒⇒
 *
 * **为什么要有这一组** ⇒⇒ 门自己**没有人盯** ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 门绿着不代表它在查 ⇒⇒⇒④ ⇒⇒⇒④ 这组用例盯的是**它会不会红** ✓ ⇒⇒⇒④
 *
 * **出处**：`scripts/check-contracts.ts` ✓ ⇒⇒⇒④
 */

/** **一份只带一条要求的契约** ✓ ⇒⇒ 用来看门怎么说 ✓ ⇒⇒⇒④ */
function contract(id: string, checkedBy: string[]) {
  return {version: 1, scope: '测试', requirements: [{id, text: '一句话', checkedBy}]};
}

/** **文件都在、随叫随到** ✓ ⇒⇒⇒④ */
const has = () => true;
/** **文件内容由那张表给** ✓ ⇒⇒⇒④ */
function reader(files: Record<string, string>) {
  return (path: string) => files[path] ?? '';
}

describe('契约那道门的判定', () => {
  it('accepts a requirement whose id sits in a test title', () => {
    const gaps = contractGaps(
      contract('INV-X-1', ['tests/unit/some.test.ts']),
      'docs/contracts/some.json',
      has,
      reader({'tests/unit/some.test.ts': "it('INV-X-1 一句话', () => {});"}),
    );
    expect(gaps).toEqual([]);
  });

  it('reports a requirement whose id only sits in a comment', () => {
    // **注释不是强制点** ⇒⇒ 注释留着、断言删了 ⇒⇒ 门必须红 ✓ ⇒⇒⇒④
    const gaps = contractGaps(
      contract('INV-X-1', ['tests/unit/some.test.ts']),
      'docs/contracts/some.json',
      has,
      reader({
        'tests/unit/some.test.ts': "// 契约 `INV-X-1`\nit('一句话', () => {});",
      }),
    );
    expect(gaps.join('\n')).toContain('INV-X-1');
    expect(gaps.join('\n')).toContain('命名位置');
  });

  it('reports a requirement whose id is not mentioned at all', () => {
    const gaps = contractGaps(
      contract('INV-X-1', ['tests/unit/some.test.ts']),
      'docs/contracts/some.json',
      has,
      reader({'tests/unit/some.test.ts': "it('一句话', () => {});"}),
    );
    expect(gaps.join('\n')).toContain('没有引用那个编号');
  });

  it('reports an enforcement point that does not exist', () => {
    const gaps = contractGaps(
      contract('INV-X-1', ['tests/unit/gone.test.ts']),
      'docs/contracts/some.json',
      () => false,
      reader({}),
    );
    expect(gaps.join('\n')).toContain('强制点不存在');
  });

  it('does not count a manual checklist as an automatic enforcement point', () => {
    // **人工验收的清单** ⇒⇒ 它证明的是"有人被要求核对" ⇒⇒⇒④
    // ⇒⇒⇒④ ⇒⇒ 不是"核对过了" ⇒⇒⇒④ ⇒⇒ 所以它**不算**命名位置 ✓ ⇒⇒⇒④
    const gaps = contractGaps(
      contract('INV-X-1', ['docs/acceptance/checklist.md']),
      'docs/contracts/some.json',
      has,
      reader({'docs/acceptance/checklist.md': '（契约 `INV-X-1` ✓）'}),
    );
    expect(gaps.join('\n')).toContain('只有人工验收的强制点');
  });

  it('counts a Rust function name that carries the id', () => {
    expect(snakeRequirementId('INV-ART-PDF-2')).toBe('inv_art_pdf_2');
    expect(
      idInNamingPosition(
        'src-tauri/src/files/pdf.rs',
        'fn inv_art_pdf_2_the_native_side_reports_the_cancel() {}',
        'INV-ART-PDF-2',
      ),
    ).toBe(true);
    expect(
      idInNamingPosition(
        'src-tauri/src/files/pdf.rs',
        'fn the_native_side_reports_the_cancel() {}',
        'INV-ART-PDF-2',
      ),
    ).toBe(false);
  });
});

describe('注释与字符串的分辨', () => {
  it('does not treat a slash inside a string as a comment', () => {
    // **网址里的 `//`** ⇒⇒ 那不是注释 ⇒⇒⇒④
    expect(stripComments("const u = 'https://x.test'; // 真的注释")).toContain('https://x.test');
    expect(stripComments("const u = 'https://x.test'; // 真的注释")).not.toContain('真的注释');
  });

  it('keeps block comments out of the strings', () => {
    expect(stringLiterals("/* 'INV-X-1' */ it('一句话', () => {})")).toEqual(['一句话']);
  });

  it('finds the id in a template literal', () => {
    expect(
      stringLiterals('test(`INV-X-1 一句话`, () => {})').some((literal) =>
        literal.includes('INV-X-1'),
      ),
    ).toBe(true);
  });
});
describe('tableRequirements：册表解析', () => {
  const exists = (path: string) => path.startsWith('tests/');
  const nl = String.fromCharCode(10);
  it('三格契约行解析出编号与强制点，路径去重', () => {
    const md = '| `INV-EDIT-1` | 规则 | `tests/unit/a.test.ts`, `tests/e2e/b.spec.ts` |' + nl;
    const {requirements, withoutPaths} = tableRequirements(md, exists);
    expect(requirements).toEqual([
      {id: 'INV-EDIT-1', checkedBy: ['tests/unit/a.test.ts', 'tests/e2e/b.spec.ts']},
    ]);
    expect(withoutPaths).toBe(0);
  });
  it('编号不在第一格的事实行不纳门', () => {
    const md = '| **事实** | `src/x.ts` | 说明（`INV-EDIT-1`） |' + nl;
    expect(tableRequirements(md, exists).requirements).toEqual([]);
  });
  it('裸文件名解析不到整行跳过并计数，不静默', () => {
    const md =
      '| `INV-SYNC-1` | 规则 | `viewSync.ts` |' + nl + '| `INV-EDIT-2` | 规则 | 无路径 |' + nl;
    const {requirements, withoutPaths} = tableRequirements(md, exists);
    expect(requirements).toEqual([]);
    expect(withoutPaths).toBe(2);
  });
  it('豁免标记后的表整张不纳门', () => {
    const md =
      '<!-- 契约门：不纳 -->' + nl + '| `INV-SYNC-1` | 规则 | `tests/unit/a.test.ts` |' + nl;
    expect(tableRequirements(md, exists).requirements).toEqual([]);
  });
  it('非契约族（IMG/WB 等不变量清单）不纳门', () => {
    const md = '| `INV-IMG-1` | 规则 | `tests/unit/a.test.ts` |' + nl;
    expect(tableRequirements(md, exists).requirements).toEqual([]);
  });
});
