import type {ReactNode} from 'react';
import {Button} from '../controls/Button';

/**
 * 没有打开的文档时的那一屏（工作台模型 §15.8：U15）
 * 模型：只收插槽与一个入口，通知、消息区、侧栏由 App 拼好放进来，新建走命令层的入口，DOM 与搬之前一字不差，它的外壳与有文档时那一个本来就不同（常暗底、没有顶栏与状态栏），所以不并进 `WorkbenchLayout`
 */
export interface WorkbenchEmptyProps {
  readonly notices: ReactNode;
  readonly messageRegion: ReactNode;
  readonly sidebar: ReactNode;
  /** 启动还没结束，只显示"正在初始化"。 */
  readonly loading: boolean;
  readonly onCreate: () => void;
}

export function WorkbenchEmpty(props: WorkbenchEmptyProps) {
  return (
    <div className="h-screen flex flex-col bg-neutral-950 text-neutral-300">
      {props.notices}
      {props.messageRegion}
      {!props.loading ? (
        <div className="flex flex-1 min-h-0">
          {props.sidebar}
          <main className="flex-1 flex flex-col items-center justify-center gap-4">
            <p>选择文档以打开标签页，或新建文档。</p>
            <Button variant="primary" size="md" onClick={props.onCreate}>
              新建独立文档
            </Button>
          </main>
        </div>
      ) : (
        <p role="status">正在初始化 MarkFlow 墨流工作台...</p>
      )}
    </div>
  );
}
