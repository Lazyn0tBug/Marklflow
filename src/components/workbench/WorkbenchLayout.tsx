import {ChevronRight} from 'lucide-react';
import {useEffect} from 'react';
import type {ReactNode, Ref} from 'react';

/**
 * 工作台的外壳：插槽式（工作台模型 §15.8，U15）
 * 模型：只管结构：几层 `div`、`flex`、`isolate`、`inert`、`color-scheme`，各块是 `ReactNode` 插槽，由 App 拼好放进来，骨架不知道每块要什么数据，参数不会跟着每块的需要长。
 * 收什么：插槽（通知、顶栏、侧栏、主区、状态栏、浮层），外壳自己的开关（明暗、是否 `inert`、侧栏那一列的宽与展开手柄），不收什么，文档、会话、协作对象，那些只在 App 里拼插槽时用。
 * DOM 与搬之前一字不差：端到端靠这些结构定位（`data-workbench`、`data-view="outline"`），U15 只搬不改。
 */
export interface WorkbenchLayoutProps {
  readonly dark: boolean;
  /** 导出弹窗开着时整个工作台不可交互。 */
  readonly inert: boolean;
  /** 顶栏之上的通知（等待、恢复） */
  readonly notices: ReactNode;
  readonly top: ReactNode;
  /** 工作台那一行的挂载，版面观察器量它。 */
  readonly workbenchRef: Ref<HTMLDivElement>;
  readonly sidebar: ReactNode;
  /** 侧栏那一列，显不显示、占不占满、收起时的展开手柄。 */
  readonly sidebarColumn: {
    readonly visible: boolean;
    readonly takesAll: boolean;
    readonly open: boolean;
    readonly onExpand: () => void;
  };
  /** 编辑器与预览那一列（含它自己的外层），由 App 拼，要吃的东西太多，不进骨架（§15.8） */
  readonly main: ReactNode;
  readonly status: ReactNode;
  /** 对话框、弹窗、消息区，按原来的先后放。 */
  readonly overlays: ReactNode;
  /**
   * **四周画不画那条浅灰边框** ✓ ⇒⇒ 无边框的窗口"浮着" ⇒⇒ 加一条边就稳了 ✓ ⇒⇒
   * ⇒⇒ 只有**应用自己画外框**时才有 ⇒⇒ 系统画外框的那边不重复画 ✓ ⇒⇒
   * ⇒⇒ 画法是**浮在上层的一圈** ⇒⇒ 不占布局 ⇒⇒ 版面读数一个字不变 ✓ ⇒⇒
   */
  readonly frame: boolean;
}

export function WorkbenchLayout(props: WorkbenchLayoutProps) {
  const {dark, sidebarColumn} = props;
  /**
   * **页面底色跟着明暗** ✓ ⇒⇒ 外框裁掉圆角后 ⇒⇒ 角上露出的与面同色 ✓ ⇒⇒
   * ⇒⇒ 角读成圆角 ✓ ⇒⇒（值只写在 CSS 一处 ✓ ⇒⇒ 这里只切档 ✓ ⇒⇒⇒④）
   */
  useEffect(() => {
    document.documentElement.style.setProperty('--mf-app-bg', dark ? '#0a0a0a' : '#f5f5f5');
  }, [dark]);
  // `color-scheme` 让原生控件与消息模块的明暗跟着应用的开关走（设计 §5）。
  return (
    <div
      className={`isolate h-screen w-screen flex flex-col overflow-hidden relative rounded-lg ${dark ? 'dark bg-neutral-950' : 'bg-neutral-100'}`}
      inert={props.inert || undefined}
      style={{colorScheme: dark ? 'dark' : 'light'}}
    >
      {/*
        **那条浅灰边框** ✓ ⇒⇒ 浮在上层的一圈 ⇒⇒ 不吃布局 ⇒⇒ 版面读数不变 ✓ ⇒⇒
        ⇒⇒ `pointer-events-none` ⇒⇒ 它不挡任何点击 ✓ ⇒⇒ 顶栏右端那三个按钮照常可点 ✓ ⇒⇒
        ⇒⇒ **带圆角** ✓ ⇒⇒ 窗体看着才是个"窗体" ✓ ⇒⇒ 与 Win11 那个圆角对得上 ✓ ⇒⇒
        ⇒⇒ **两像素** ✓ ⇒⇒ 一像素那条在深色顶栏上几乎看不见 ⇒⇒ 圆角看不出来 ⇒⇒ 加粗才读得出 ✓ ⇒⇒
        ⇒⇒ **顶边与底边要一样读得出** ✓ ⇒⇒ 顶边压在深色顶栏上 ⇒⇒ 对比更低 ⇒⇒ 颜色要够亮 ✓ ⇒⇒
        ⇒⇒ **`no-print`** ✓ ⇒⇒ 应用自己按 Ctrl+P 时 ⇒⇒ 纸上不该有一圈窗框 ⇒⇒⇒④
        */}
      {props.frame ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-50 rounded-lg border-2 border-neutral-400/70 dark:border-neutral-300/50 no-print"
        />
      ) : null}
      {props.notices}
      {props.top}
      <div
        ref={props.workbenchRef}
        className="flex-1 flex overflow-x-auto overflow-y-hidden min-h-0 relative"
        data-workbench="true"
      >
        {/* 侧栏那一列（大纲与多文档工作区） */}
        <div
          data-view="outline"
          inert={!sidebarColumn.visible}
          className={`transition-[width] duration-200 ease-in-out flex shrink-0 ${
            sidebarColumn.visible ? (sidebarColumn.takesAll ? 'w-full' : 'w-64') : 'w-0'
          } overflow-hidden relative`}
        >
          {props.sidebar}
        </div>

        {/* 展开手柄：侧栏收起时，在左侧边缘提供常驻的展开入口。 */}
        {!sidebarColumn.open && (
          <button
            onClick={sidebarColumn.onExpand}
            className="mf-button w-5 hover:w-7 h-full bg-neutral-900 border-r border-neutral-800 flex flex-col items-center justify-center gap-2 text-neutral-500 hover:text-primary-ink-highlight hover:bg-neutral-800 transition-all z-20 shrink-0 select-none cursor-pointer group"
            title="侧边点击：展开大纲与文档工作区"
          >
            <ChevronRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-primary-ink transition-transform group-hover:translate-x-0.5" />
            <span className="text-[0.625rem] [writing-mode:vertical-rl] tracking-widest text-neutral-400 group-hover:text-neutral-200 font-medium">
              大纲与文档
            </span>
          </button>
        )}

        {props.main}
      </div>
      {props.status}
      {props.overlays}
    </div>
  );
}
