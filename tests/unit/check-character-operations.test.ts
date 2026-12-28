import {it, expect} from 'vitest';
import {
  checkCharacterOperations,
  checkDataUriRegexSync,
} from '../../scripts/check-character-operations';

/**
 * **字符层操作的名单制门禁** ✓（清单 P0-P2 ✓，2026-12-15 ✓）：提取只是清理一次 ⇒⇒ 门禁才是保持 ✓。
 */

it('名单内的模式在普通文件里红，并指到行', () => {
  const failures = checkCharacterOperations(
    'src/application/someModule.ts',
    [
      'const raw = atob(payload);',
      "const p = path.split(sep).join('/');",
      "const uri = 'data:' + mime + ';base64,' + b64;",
    ].join('\n'),
  );
  expect(failures).toHaveLength(3);
  expect(failures[0]).toContain('somemodule.ts:1');
  expect(failures[1]).toContain('somemodule.ts:2');
  expect(failures[2]).toContain('somemodule.ts:3');
});

it('实现点白名单放行；注释里的名字不算', () => {
  // 实现点文件：本体随便写 ✓。
  expect(
    checkCharacterOperations(
      'engine/src/export/documentAssets.ts',
      'const x = atob(a); const y = btoa(b);',
    ),
  ).toEqual([]);
  // 普通文件：注释里写到这些名字是在讲道理 ✓。
  expect(
    checkCharacterOperations(
      'engine/src/model/x.ts',
      '// 旧的 atob( 循环已收编 ✓\nconst clean = 1;',
    ),
  ).toEqual([]);
});

it('scripts 只受分隔符与 unescape 两条管；tests 不管；unescape 全禁', () => {
  // atob 在 scripts 不红（名单未覆盖 scripts ✓）。
  expect(checkCharacterOperations('scripts/x.ts', 'const b = atob(s);')).toEqual([]);
  // 分隔符与 unescape 在 scripts 红 ✓。
  expect(checkCharacterOperations('scripts/x.ts', "p.replaceAll('\\\\', '/')")).toHaveLength(1);
  expect(checkCharacterOperations('scripts/x.ts', 'const u = unescape(s);')).toHaveLength(1);
});

it('三处判形正则的 mime 集合逐字一致（对真仓库对账）', async () => {
  expect(await checkDataUriRegexSync('.')).toEqual([]);
});
