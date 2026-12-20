import type {ReactNode} from 'react';
import type {ChromeLayout} from '@/src/application/workbench/windowChrome';
import {Button} from '../controls/Button';
import {FrameBar, FrameBrand, FrameEdge} from '../header/FrameBar';

/**
 * 没有打开的文档时的那一屏（工作台模型 §15.8：U15）
 * 模型：只收插槽与一个入口，通知、消息区、侧栏由 App 拼好放进来，新建走命令层的入口，它的外壳与有文档时那一个本来就不同（常暗底、没有顶栏的文档内容与状态栏的读数），所以不并进 `WorkbenchLayout`
 *
 * **两屏都有外框条** ✓（《启动与加载》§5 ✓）⇒⇒ 自绘外框时系统标题栏没了 ⇒⇒ 这两屏原先拖不动、关不掉 ⇒⇒
 * ⇒⇒ 外框条与四周那条边跟有文档时是同一份 ⇒⇒ 从这一屏换到主界面 ⇒⇒ 外框不跳 ✓。
 *
 * **"正在初始化"那一屏是骨架** ✓ ⇒⇒ 按保存的分栏比例画两栏空的工具条 ⇒⇒ 底下一条空的状态栏 ⇒⇒
 * ⇒⇒ 主界面出来时版面不从"居中一行字"跳成"满屏控件" ⇒⇒ 那句"正在初始化"缩成左栏里一行状态 ✓。
 * 骨架只是样子 ⇒⇒ 不读文档、不起引擎 ⇒⇒ 分栏比例由 App 读好给进来 ✓。
 */
export interface WorkbenchEmptyProps {
  readonly notices: ReactNode;
  readonly messageRegion: ReactNode;
  readonly sidebar: ReactNode;
  /** 启动还没结束，只显示骨架与"正在初始化"。 */
  readonly loading: boolean;
  readonly onCreate: () => void;
  /** **窗口外框的形状** ✓ ⇒⇒ 与顶栏读的是同一份（`useWindowChromeLayout` ✓）。 */
  readonly chrome: ChromeLayout;
  /** **保存的分栏比例** ✓（0.15–0.85）⇒⇒ 骨架两栏照它分 ⇒⇒ 主界面出来时分隔线不挪 ✓。 */
  readonly splitRatio: number;
}

/** 两栏顶上那条空工具条 ✓：高度、底色与编辑器、预览的工具条一致 ✓。 */
const SKELETON_TOOLBAR =
  'w-full min-h-[2.375rem] bg-neutral-900/95 border-b border-neutral-800 shrink-0';

export function WorkbenchEmpty(props: WorkbenchEmptyProps) {
  const percent = Math.round(props.splitRatio * 1000) / 10;
  return (
    <div className="h-screen flex flex-col bg-neutral-950 text-neutral-300 relative overflow-hidden rounded-lg">
      {props.chrome.border ? <FrameEdge /> : null}
      {props.notices}
      <FrameBar chrome={props.chrome}>
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <FrameBrand />
        </div>
      </FrameBar>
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
        <>
          <div className="flex flex-1 min-h-0" data-startup-skeleton="true" aria-busy="true">
            <div
              className="min-w-0 flex flex-col border-r border-neutral-800"
              style={{flexBasis: `${percent}%`}}
            >
              <div className={SKELETON_TOOLBAR} />
              <p role="status" className="px-4 py-3 text-xs text-neutral-500">
                正在初始化 MarkFlow 墨流工作台...
              </p>
            </div>
            <div className="flex-1 min-w-0 flex flex-col">
              <div className={SKELETON_TOOLBAR} />
            </div>
          </div>
          <div className="h-9 bg-neutral-950 border-t border-neutral-800/80 shrink-0" />
        </>
      )}
    </div>
  );
}
