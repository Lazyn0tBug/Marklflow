/**
 * **查找的纯规则** ✓：在全文文本上枚举匹配 ⇒⇒ 无视虚拟滚动 ✓
 * （视口外的文本不在 DOM 里 ⇒⇒ 浏览器查找会漏 ⇒⇒ 应用查找在 `doc` 文本上找 ✓）。
 *
 * **偏移单位** ✓：全文的 UTF-16 下标 ✓ 与 `EditorSelection` 一致 ✓。
 *
 * **大小写不敏感走正则的 `i` 标志** ✓：对原文直接匹配 ✓
 * ⇒⇒ 拒绝"两边各 toLowerCase 再 indexOf"的形状 ✓——小写化会改变某些字符的长度
 * ⇒⇒ 候选偏移与原文错位 ✓（错位就是静默错误 ✓）。
 */

import type {EditorSelection} from '../workspace/editorCommands';

export interface FindOptions {
  /** **区分大小写** ✓：默认不区分 ✓。 */
  readonly caseSensitive: boolean;
}

export interface FindResult {
  /** **按出现顺序排列的匹配** ✓：非重叠 ✓ 起点 ≥ 上一个终点 ✓。 */
  readonly matches: readonly EditorSelection[];
}

export function findMatches(text: string, query: string, options: FindOptions): FindResult {
  if (query === '') return {matches: []};
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(escaped, options.caseSensitive ? 'g' : 'gi');
  const matches: EditorSelection[] = [];
  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    if (start === undefined) continue;
    matches.push({start, end: start + match[0].length});
  }
  return {matches};
}
