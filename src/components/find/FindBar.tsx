import {ArrowDown, ArrowUp, CaseSensitive, X} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useSyncExternalStore} from 'react';
import type {RefObject} from 'react';
import {findMatches} from '../../application/find/findMatches';
import {
  getFindQuery,
  setFindQuery,
  subscribeFindQuery,
} from '../../application/find/findQueryStore';
import type {EditorHandle} from '../editor/Editor';

/**
 * **查找条** ✓（Vim 命令行形态 ✓）：**贴在 tab 条上沿** ✓ 单行整宽 ✓ 键盘驱动 ✓。
 *
 * **定位锚是 tab 条** ✓：挂载在 tab 条的 relative 包裹层里 ✓ `bottom-full` + `inset-x-0` ✓
 * ⇒⇒ **宽度就是当前内容列** ✓（编辑视图显示 ⇒⇒ 编辑列 ✓ 编辑视图隐藏 ⇒⇒ 预览列 ✓
 * ——tab 条本身就在那个列的底部 ✓ `App.tsx` 里 `{!layout.editorShown && tabBar}` ✓）
 * ⇒⇒ 一个挂载点、两种布局都成立 ✓ 不为布局写第二条定位规则 ✓。
 *
 * **不是 `[role=dialog]`** ✓（CI-34 ✓）：它是编辑器的附属工具 ✓ ⇒⇒ `role="search"` ✓
 * ⇒⇒ 门限把它的落点归**编辑器** ✓ ⇒⇒ 跳转产生的滚动照常过准入 ✓。
 *
 * **打开与关闭** ✓：Ctrl/Cmd+F 由全局快捷键注册表分发（`docs/specs/global-shortcuts.md` ✓）✓
 * **这里只管"开着 ⇒⇒ 输入框拿焦点"** ✓；Esc 关闭并把焦点**归还编辑器** ✓
 * （同对话框的焦点归还契约 ✓）；`/` 不作打开键 ✓——Markdown 编辑态里 `/` 是正文字符 ✓。
 *
 * **跳转** ✓：Enter 下一个 ✓ Shift+Enter 上一个 ✓ 到头回绕 ✓
 * ⇒⇒ 跳转经 `revealSelection` 放选区并滚到可见 ✓ **焦点留在查找条** ✓
 * ⇒⇒ 选区变化经同步链带预览与大纲 ✓（`INV-SYNC-10`：导航是命令 ✓）。
 */

export interface FindBarProps {
  /** **此刻的全文** ✓：匹配在它上面枚举 ✓（文档一变重算 ✓）。 */
  readonly value: string;
  readonly handle: RefObject<EditorHandle | null>;
}

export function FindBar(props: FindBarProps) {
  // **打开与否归外部存储管** ✓：落点随布局换树位 ⇒⇒ React 换位即卸载重挂 ✓
  // ⇒⇒ 重挂后从 store 原样恢复 ✓ ⇒⇒ 切布局不杀查找会话 ✓（store 的注释 ✓）。
  const {open, query, caseSensitive} = useSyncExternalStore(subscribeFindQuery, getFindQuery);
  const [current, setCurrent] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  /** **查询会话** ✓：同一查询内 Enter 循环跳转 ✓；查询或文本一变即回到第一个 ✓。 */
  const queryKeyRef = useRef('');

  /** **写回会话** ✓：查询、大小写、开关都从这一处进 store ✓（同值短路 ✓）。 */
  const updateFind = (next: {open?: boolean; query?: string; caseSensitive?: boolean}) => {
    setFindQuery({
      open: next.open ?? open,
      query: next.query ?? query,
      caseSensitive: next.caseSensitive ?? caseSensitive,
    });
  };

  const {matches} = useMemo(
    () => findMatches(props.value, query, {caseSensitive}),
    [props.value, query, caseSensitive],
  );

  // **打开即聚焦** ✓：Ctrl/Cmd+F 由全局注册表分发（`useGlobalShortcuts` ✓ 只翻开关 ✓）
  // ⇒⇒ 这里只管一件事：**会话开着 ⇒⇒ 输入框拿焦点** ✓
  // ⇒⇒ 重挂恢复（切布局换树位 ✓）、快捷键打开、任何打开者 ✓ 都走同一条路 ✓。
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // **高亮层跟随匹配** ✓：关闭即清空 ✓（装饰不是状态 ✓）。
  useEffect(() => {
    props.handle.current?.setFindMatches(open ? matches : []);
  }, [open, matches, props.handle]);

  // **查询会话重置** ✓：查询或文本一变 ⇒⇒ 回到第一个匹配 ✓。
  const queryKey = `${open} ${query} ${caseSensitive} ${props.value.length}`;
  if (queryKeyRef.current !== queryKey) {
    queryKeyRef.current = queryKey;
    if (open && matches.length > 0) setCurrent(0);
  }

  const jump = (index: number) => {
    if (matches.length === 0) return;
    const wrapped = ((index % matches.length) + matches.length) % matches.length;
    setCurrent(wrapped);
    props.handle.current?.revealSelection(matches[wrapped] ?? {start: 0, end: 0});
  };

  const close = () => {
    // **关闭即清空** ✓：查询一并清掉 ✓ ⇒⇒ 预览的高亮跟着退场 ✓ 下次打开从空查询开始 ✓。
    updateFind({open: false, query: ''});
    props.handle.current?.setFindMatches([]);
    props.handle.current?.focusEditor();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      jump(event.shiftKey ? current - 1 : current + 1);
    }
  };

  if (!open) return null;
  return (
    <div
      role="search"
      className="absolute bottom-full inset-x-0 z-30 flex items-center gap-2 border border-edge bg-surface px-2 py-1.5 shadow-lg text-ink"
    >
      <input
        ref={inputRef}
        role="searchbox"
        aria-label="查找"
        placeholder="查找…"
        value={query}
        onChange={(event) => updateFind({query: event.target.value})}
        onKeyDown={onKeyDown}
        className="min-w-0 flex-1 rounded border border-edge bg-editor-bg px-2 py-1 text-sm text-editor-ink outline-none focus:border-primary-surface-edge"
      />
      {/* **计数** ✓：当前/总数 ✓ 无查询或无匹配如实显示 ✓。 */}
      <span className="min-w-14 text-center text-xs text-ink-muted tabular-nums" aria-live="polite">
        {query === '' ? '' : `${matches.length === 0 ? 0 : current + 1}/${matches.length}`}
      </span>
      <button
        type="button"
        aria-label="上一个匹配"
        title="上一个（Shift+Enter）"
        disabled={matches.length === 0}
        onClick={() => jump(current - 1)}
        className="mf-button p-1 disabled:opacity-40"
      >
        <ArrowUp className="w-4 h-4" />
      </button>
      <button
        type="button"
        aria-label="下一个匹配"
        title="下一个（Enter）"
        disabled={matches.length === 0}
        onClick={() => jump(current + 1)}
        className="mf-button p-1 disabled:opacity-40"
      >
        <ArrowDown className="w-4 h-4" />
      </button>
      <button
        type="button"
        aria-label={caseSensitive ? '区分大小写：开' : '区分大小写：关'}
        aria-pressed={caseSensitive}
        title="区分大小写"
        onClick={() => updateFind({caseSensitive: !caseSensitive})}
        className={`mf-button p-1 ${caseSensitive ? 'text-primary-ink' : 'text-ink-muted'}`}
      >
        <CaseSensitive className="w-4 h-4" />
      </button>
      <button
        type="button"
        aria-label="关闭查找"
        title="关闭（Esc）"
        onClick={close}
        className="mf-button p-1 text-ink-muted"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
