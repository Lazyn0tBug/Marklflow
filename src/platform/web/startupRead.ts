/**
 * **启动时提早读库** ✓（《启动与加载》§4 ✓）。
 *
 * **为什么** ⇒⇒ 原先读库要等 React 第一次提交之后的 effect ⇒⇒ 开库、读出、校验与模块求值、第一次渲染**串着走** ⇒⇒
 * ⇒⇒ 开库不依赖 React ⇒⇒ 主入口的第二个导入就把它启动（`beginStartupRead.ts` ✓）⇒⇒
 * ⇒⇒ IndexedDB 在浏览器自己的线程里开 ⇒⇒ 与主包求值、第一次渲染重叠 ✓。
 *
 * **模型** ⇒⇒ 一个槽 ⇒⇒ 启动那次读放进去 ⇒⇒ 启动流程（`loadDocuments`）**第一次**来取就拿走它 ⇒⇒
 * ⇒⇒ 之后槽是空的 ⇒⇒ 再读照常走仓库 ✓ ⇒⇒ **结果只用一次** ⇒⇒ 不会把启动时的旧数据当成后来的读 ✓。
 *
 * **这个模块没有副作用** ⇒⇒ 单测与别的导入者不会因为导入它就去读库 ⇒⇒ 启动读只由主入口那一行触发 ✓。
 */
import type {DocumentLoadResult} from '@marklflow/engine/model';
import {webDocumentRepository} from './documentRepository';

let pending: Promise<DocumentLoadResult> | undefined;
let begun = false;

/** 开始启动那次读 ✓：只开始一次 ✓。 */
export function beginStartupRead(): void {
  if (begun) return;
  begun = true;
  const read = webDocumentRepository.load();
  // 取走它的人会拿到同一个拒绝 ⇒⇒ 走原来的出错路径（`storage-unreadable` ✓）⇒⇒
  // 这里只是别让"还没人取"的那段时间被当成未处理的拒绝报上去 ✓。
  read.catch(() => undefined);
  pending = read;
}

/** 取走启动那次读 ✓：只给第一次 ✓；没开始过或已取走 ⇒⇒ `undefined` ⇒⇒ 调用方照常读 ✓。 */
export function takeStartupRead(): Promise<DocumentLoadResult> | undefined {
  const read = pending;
  pending = undefined;
  return read;
}
