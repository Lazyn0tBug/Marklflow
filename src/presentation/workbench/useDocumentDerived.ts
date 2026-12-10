import {useMemo} from 'react';
import {countLines, extractOutline, type HeadingItem} from '../../core/parse/markdown';

/**
 * **当前文档的派生信息** ✓ ⇒⇒ 大纲、行数与状态栏的三个数一处算、一处存 ⇒⇒ ⇒④
 *
 * **为什么是主动测量** ✓ ⇒⇒ 不是各处另存一份 ⇒⇒ 内容变了就重算 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 大纲要从整篇 markdown 解析出来 ⇒⇒ 每帧重算就是每帧解析整篇 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 所以这里按**内容** memo 一次 ⇒⇒ 内容不变就一直用那一份 ⇒⇒ ⇒④
 *
 * **为什么在展示层** ✓ ⇒⇒ 它是 React 的生命周期 ⇒⇒ 应用层的子目录都是纯模块 ⇒⇒ ⇒④
 *
 * **不归它管** ✓ ⇒⇒ 内容身份（全文哈希）不在这里 ⇒⇒ 那是**基线**的判据 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 位置也不在这里 ⇒⇒ 那是**事实**的事 ⇒⇒ ⇒④
 */
export interface DocumentDerived {
  /** **文档的大纲** ✓ ⇒⇒ 章节按源行排 ✓ ⇒⇒ ⇒④ */
  readonly outline: readonly HeadingItem[];
  /** **文档有多少行** ✓ ⇒⇒ 换算行与像素时用它 ✓ ⇒⇒ ⇒④ */
  readonly totalLines: number;
  /** **状态栏那三个数** ⇒⇒ 字符、词、行（U15 从 App 挪来）⇒⇒ 见 `documentStats` ⇒⇒ ⇒④ */
  readonly stats: DocumentStats;
}

/**
 * **状态栏的三个数** ⇒⇒ ⇒④（工作台模型 §15.8，U15）
 *
 * **行数的口径与 `totalLines` 不同** ⇒⇒ 空文档这里是 1、`countLines` 是 0 ⇒⇒ ⇒④
 * ⇒⇒ U15 只搬不改 ⇒⇒ 状态栏保留原口径（原 App 里 `''.split('\n').length`）⇒⇒ 两处统不统一另定 ⇒⇒ ⇒④
 */
export interface DocumentStats {
  readonly characters: number;
  readonly words: number;
  readonly lines: number;
}

/** **纯函数** ⇒⇒ 规则在这里、可直接单测 ⇒⇒ hook 只做记忆 ⇒⇒ */
export function documentStats(markdown: string): DocumentStats {
  return {
    characters: markdown.length,
    words: markdown.trim().split(/\s+/).filter(Boolean).length,
    lines: markdown.split('\n').length,
  };
}

/**
 * **算一次当前文档的派生信息** ✓ ⇒⇒ 键是内容 ⇒⇒ 内容变了就重算 ⇒⇒ ⇒④
 *
 * **没有文档时不算** ✓ ⇒⇒ 没有内容就没有大纲、没有行 ⇒⇒ ⇒④
 */
export function useDocumentDerived(markdown: string | undefined): DocumentDerived {
  return useMemo(() => {
    if (markdown === undefined) return {outline: [], totalLines: 0, stats: documentStats('')};
    return {
      outline: extractOutline(markdown),
      totalLines: countLines(markdown),
      stats: documentStats(markdown),
    };
  }, [markdown]);
}
