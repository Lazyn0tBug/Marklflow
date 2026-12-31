// @vitest-environment node
import {describe, expect, it} from 'vitest';
import {findMatches} from '../../src/application/find/findMatches';

/**
 * **查找的纯规则** ✓：在全文文本上枚举匹配 ✓ 偏移是 UTF-16 下标 ✓（`EditorSelection` 同单位 ✓）。
 */

describe('findMatches', () => {
  it('枚举全部匹配，偏移落在原文上、互不重叠、按顺序排列', () => {
    const text = 'aXbXc';
    const {matches} = findMatches(text, 'X', {caseSensitive: false});
    expect(matches).toEqual([
      {start: 1, end: 2},
      {start: 3, end: 4},
    ]);
  });

  it('大小写不敏感时大小写变体都算；敏感时只有精确的算', () => {
    const text = 'End end END';
    expect(findMatches(text, 'end', {caseSensitive: false}).matches).toHaveLength(3);
    expect(findMatches(text, 'end', {caseSensitive: true}).matches).toEqual([{start: 4, end: 7}]);
  });

  it('空查询与无匹配都返回空数组；查询里的正则元字符按字面量对待', () => {
    expect(findMatches('anything', '', {caseSensitive: false}).matches).toEqual([]);
    expect(findMatches('no dot here', '.', {caseSensitive: false}).matches).toEqual([]);
    const {matches} = findMatches('1. 2. 3.', '.', {caseSensitive: false});
    expect(matches).toEqual([
      {start: 1, end: 2},
      {start: 4, end: 5},
      {start: 7, end: 8},
    ]);
  });

  it('非重叠语义：连续重复字符按先后一段段吃', () => {
    const {matches} = findMatches('aaaa', 'aa', {caseSensitive: false});
    expect(matches).toEqual([
      {start: 0, end: 2},
      {start: 2, end: 4},
    ]);
  });
});
