import {sourceLineIndexAt} from '@marklflow/engine/src/model/sourceLayout';
import type {SourceGeometry} from '@marklflow/engine/src/model/sourceLayout';
export type EditorGeometry = SourceGeometry;
/**
 * **跨栏共享的行** ⇒⇒ 先算像素，后算行 ⇒⇒⇒④
 *
 * **像素只用来缩小匹配空间** ⇒⇒ 视口顶落在哪一行的行盒里 ⇒⇒ 就是哪一行 ⇒⇒⇒④
 * ⇒⇒ 行首与滚动偏移同网格 ⇒⇒ 一个像素只属于一行 ⇒⇒ 不用容差去猜 ⇒⇒⇒④
 */
export function editorAlignedLineAt(top: number, geometry: EditorGeometry): number {
  return sourceLineIndexAt(top, geometry);
}
