import {expect, it} from 'vitest';
import {contractImports} from '../../scripts/check-contract-imports';

/**
 * **契约 JSON 导入那道门** ✓ ⇒⇒ 它盯的是"浏览器与 node 读得了它"这条规矩 ✓ ⇒⇒⇒④
 *
 * **它能听出两种坏处** ✓ ⇒⇒ 少了属性 ✓ ⇒⇒ 引的不是契约 ✓ ⇒⇒⇒④
 */

it('带着属性的那一种过了', () => {
  const source =
    "import contract from '../../../docs/contracts/paper-sizes.json' with {type: 'json'};";
  expect(contractImports(source)).toEqual({missing: [], total: 1});
});

it('少了属性的当场说出来', () => {
  const source = "import contract from '../../../docs/contracts/paper-sizes.json';";
  const result = contractImports(source);
  expect(result.total).toBe(1);
  expect(result.missing[0]).toContain('paper-sizes.json');
});

it('引的不是契约就不归它管', () => {
  expect(contractImports("import x from './other.json';")).toEqual({missing: [], total: 0});
});

it('一处引契约却带着属性时不算缺', () => {
  const source = [
    "import a from '../../docs/contracts/one.json' with {type: 'json'};",
    "import b from '../../docs/contracts/two.json' with { type: 'json' };",
  ].join('\n');
  expect(contractImports(source).missing).toEqual([]);
});
