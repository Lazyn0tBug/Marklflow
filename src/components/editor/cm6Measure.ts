/**
 * **编辑器几何从 CodeMirror 6 视图直接读取**（测量层第 1 条 `editor-lines`）
 *
 * - 零替身 DOM、零 `getComputedStyle`、零 `parseFloat`；
 * - 行号为 1-based（`1..doc.lines`），行首与 `scrollTop` 对齐整像素网格（`snapToPixel`）；
 * - 首行留白（`1ch`）之上保留负像素偏移，与 `engine/src/model/sourceLayout.ts` 完全同构；
 * - 编辑器不在场（`clientWidth <= 0` 或 `contentHeight <= 0`）时返回 `null` / `false`，
 *   遵守 `INV-SYNC-4` 与 `INV-SYNC-13`。
 */

import type {EditorView} from '@codemirror/view';
import {snapToPixel} from '@marklflow/engine/model';
import type {EditorReading} from '../../application/layout/readings';

function isMeasurable(view: EditorView): boolean {
  return view.scrollDOM.clientWidth > 0 && view.contentHeight > 0 && view.state.doc.lines > 0;
}

/**
 * 读取编辑器视口顶的源行、行内像素偏移及视口中心行。
 */
export function measureEditorView(view: EditorView): EditorReading | null {
  if (!isMeasurable(view)) return null;

  const scroller = view.scrollDOM;
  const paddingTop = snapToPixel(view.documentPadding.top);
  const scrollTop = scroller.scrollTop;
  const docY = scrollTop - paddingTop;

  const topBlock = docY <= 0 ? view.lineBlockAt(0) : view.lineBlockAtHeight(docY);
  const line = view.state.doc.lineAt(topBlock.from).number;
  const start = snapToPixel(paddingTop + topBlock.top);
  const lastPixel = Math.max(0, snapToPixel(topBlock.height) - 1);
  const pixel = Math.min(scrollTop - start, lastPixel);

  const centerDocY = scrollTop + scroller.clientHeight / 2 - paddingTop;
  const centerBlock = centerDocY <= 0 ? view.lineBlockAt(0) : view.lineBlockAtHeight(centerDocY);
  const center = view.state.doc.lineAt(centerBlock.from).number;

  return {line, pixel, center};
}

/**
 * 将编辑器滚动位置放置到第 `line` 行行首加上 `pixel`（夹在当前行盒高以内）。
 */
export function placeEditorView(view: EditorView, line: number, pixel: number): boolean {
  if (!isMeasurable(view)) return false;

  const totalLines = view.state.doc.lines;
  const target = Math.max(1, Math.min(Math.floor(line), totalLines));
  const lineInfo = view.state.doc.line(target);
  const block = view.lineBlockAt(lineInfo.from);
  const paddingTop = snapToPixel(view.documentPadding.top);
  const start = snapToPixel(paddingTop + block.top);
  const lastPixel = Math.max(0, snapToPixel(block.height) - 1);

  view.scrollDOM.scrollTop = Math.max(0, start + Math.min(pixel, lastPixel));
  return true;
}
