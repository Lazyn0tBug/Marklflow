import {useRef, type ReactNode} from 'react';
import type {ImportItemResult} from '../../application/workspace/sourceImport';
import {MessageResult, useMessageLifecycle} from '../../presentation/messages';

/**
 * **导入结果那一批** ✓ ⇒⇒ 纯呈现 ✓ ⇒⇒ ⇒④
 *
 * **它不持有任何状态** ✓ ⇒⇒ 正在退场、要不要定时自己走 ⇒⇒ 都由**主人**给 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **为什么** ⇒⇒ 那一批归主人 ⇒⇒ 组件自己记"正在退场" ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ ⇒⇒ 换一批 ⇒⇒ 新的那批会带着上一批的退场标志出生 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ 停留资格也一样 ⇒⇒ 资格是**这一批**的性质 ⇒⇒ ⇒④
 *
 * **主人是谁** ⇒⇒ 谁知道这一批是什么、谁决定它什么时候没 ⇒⇒ ⇒④
 */
export function ImportResultNotice({
  items,
  leaving,
  autoHideMs,
  onHide,
  onClose,
}: {
  items: readonly ImportItemResult[];
  /** **正在退场** ✓ ⇒⇒ 主人给 ⇒⇒ ⇒④ */
  leaving: boolean;
  /** **多久自己走** ✓ ⇒⇒ 主人按这一批的资格给 ⇒⇒ 没有就是不走 ⇒⇒ ⇒④ */
  autoHideMs: number | undefined;
  /** **开始退场** ✓ ⇒⇒ 主人记下"正在退场" ⇒⇒ ⇒④ */
  onHide: () => void;
  /** **退场走完** ✓ ⇒⇒ 主人收走这一批 ⇒⇒ ⇒④ */
  onClose: () => void;
}): ReactNode {
  const elementRef = useRef<HTMLDivElement>(null);
  const dismiss = useMessageLifecycle({
    elementRef,
    leaving,
    autoHideMs,
    onHide,
    onExited: onClose,
  });
  return (
    <MessageResult
      elementRef={elementRef}
      leaving={leaving}
      title="导入结果"
      items={items.map((item) => ({
        label: item.name,
        detail: item.message,
        failed: item.status === 'failed',
      }))}
      role={items.some((item) => item.status === 'failed') ? 'alert' : 'status'}
      closeLabel="关闭导入结果"
      onClose={dismiss}
    />
  );
}
