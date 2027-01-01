import {useEffect, useSyncExternalStore, useState} from 'react';
import {BookOpen, ListTree, Maximize2, Minimize2, PenLine} from 'lucide-react';
import {
  getDockPlacement,
  getDockRatio,
  setDockPlacement,
  subscribeDockPlacement,
  subscribeDockRatio,
  type SessionDockPlacement,
} from '../../application/workspace/dockStore';
import {defaultFullscreenPort, toggleFullscreen} from '../../platform/fullscreen';

/**
 * **常驻工具坞** ✓（指示盘 + 工具环 ✓；规格：`docs/specs/command-dock.md` ✓）。
 *
 * **覆盖层零重排** ✓（INV-DOCK-1 ✓）：`position: fixed` ✓ 挂在对话框那层 ✓ 不进 panes 树 ✓
 * ⇒⇒ 编辑器与预览的盒子不因坞产生任何几何事件 ✓。
 * **命中面收缩到可见形状** ✓：根 `pointer-events-none` ✓ 把手/中心盘/座位各自 `auto` ✓
 * ⇒⇒ 方形包围盒不吃内容的点击与滚轮 ✓（`rounded-full` 只是视觉 ✓ 命中测试仍按方形走 ✓）。
 *
 * **INV-DOCK-6 落点核对（CI-34 纪律）** ✓：坞不在任何祖先栏内 ⇒⇒ `viewOf` 归类为 `editor` ✓——
 * **与 TopBar 按钮今天的归类完全一致** ✓（顶栏同样不在任何栏内 ✓）；
 * 按钮不产生滚动事件 ⇒⇒ 门限不受扰动 ✓（结论记录于此，实现在 `src/application/input/viewOf.ts` ✓）。
 *
 * **单一表面自适应** ✓（INV-DOCK-4 ✓）：四个座位钉在固定角度 ✓
 * 模式切换只换全屏座位的字义（进入 ⇄ 退出）✓ 环与盘的几何零变化 ✓。
 *
 * **回顶走唯一落位入口** ✓（INV-DOCK-3 ✓）：中心盘 = `placeEditor(1)` ✓ 经同步链 ✓ 不走裸 scrollTo ✓。
 * **可及名与顶栏错开** ✓：读屏与 e2e 都分得清两个面 ✓。
 */

export interface CommandDockProps {
  /** 回到顶部 ✓（唯一落位入口的接线 ✓）。 */
  readonly onBackToTop: () => void;
  /** 三个视图开关 ✓：与 TopBar 同源的回调 ✓（坞只做"另一个够得着的表面" ✓）。 */
  readonly onToggleOutline: () => void;
  readonly onToggleEditor: () => void;
  readonly onTogglePreview: () => void;
}

/** **坞的几何常量** ✓：包络半径 / 距边距 / 状态栏让位 / 座位轨道半径 / 座位直径。 */
const R = 58;
const EDGE_INSET = 12;
const STATUS_BAR = 32;
const ORBIT = 38;
const SEAT = 28;
const TOP_SAFE = 8;

type Placement = SessionDockPlacement;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** 停靠位置换算成坞中心（拖动中的自由坐标例外 ✓）。 */
const centerOf = (placement: Placement): {x: number; y: number} => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (placement.edge === 'right') {
    return {x: vw - EDGE_INSET - R, y: clamp(placement.offset, TOP_SAFE + R, vh - STATUS_BAR - R)};
  }
  return {y: vh - STATUS_BAR - EDGE_INSET - R, x: clamp(placement.offset, R, vw - R)};
};

export function CommandDock(props: CommandDockProps) {
  const {ratio} = useSyncExternalStore(subscribeDockRatio, getDockRatio);
  // **位置归 store** ✓：坞与会话写入方共享一份 ✓（会话给过就按会话 ✓ 没给按默认 ✓）。
  const stored = useSyncExternalStore(subscribeDockPlacement, getDockPlacement);
  const [fullscreen, setFullscreen] = useState(false);
  const [drag, setDrag] = useState<{x: number; y: number} | null>(null);

  /** **组件默认** ✓：会话没记过位置时的落点 ✓（右缘、视口 0.35 高 ✓）。 */
  const defaultPlacement: Placement = {
    edge: 'right',
    offset: typeof window === 'undefined' ? 300 : window.innerHeight * 0.35,
  };
  const placement: Placement = stored ?? defaultPlacement;

  // **全屏事实** ✓：订阅端口 ✓（Web 端浏览器原生退出也跟得上 ✓ INV-DOCK-4 ✓）。
  useEffect(() => {
    let alive = true;
    void defaultFullscreenPort.isFullscreen().then((value) => {
      if (alive) setFullscreen(value);
    });
    const unsubscribe = defaultFullscreenPort.subscribe((value) => {
      if (alive) setFullscreen(value);
    });
    return () => {
      alive = false;
      void unsubscribe.then((off) => off());
    };
  }, []);

  // **窗口缩放后重新钳制** ✓（INV-DOCK-5 ✓）：缘上的偏移量钳回新的视口边界 ✓ 记过就写回 store ✓。
  // 监听只挂一次 ✓：位置在事件时刻读（`getDockPlacement` ✓ 快捷键派发器同款惯例 ✓）⇒⇒
  // 不随渲染重挂（滚动时比例更新会让坞重渲染 ✓ 监听抖动零 ✓）。
  useEffect(() => {
    const reclamp = () => {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const current = getDockPlacement() ?? {edge: 'right' as const, offset: vh * 0.35};
      setDockPlacement(
        current.edge === 'right'
          ? {edge: 'right', offset: clamp(current.offset, TOP_SAFE + R, vh - STATUS_BAR - R)}
          : {edge: 'bottom', offset: clamp(current.offset, R, vw - R)},
      );
    };
    window.addEventListener('resize', reclamp);
    return () => window.removeEventListener('resize', reclamp);
  }, []);

  // **渲染坐标** ✓：停靠态按缘换算 ✓ 拖动态用自由坐标 ✓。
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const snapped = centerOf(placement);
  const center = drag ?? snapped;
  const left = clamp(center.x - R, 0, vw - 2 * R);
  const top = clamp(center.y - R, 0, vh - STATUS_BAR - 2 * R);

  /** **松手吸附** ✓：比较中心到右缘与下缘的距离 ✓ 取更近的那条 ✓ 另一轴钳制 ✓ 记入 store ✓。 */
  const settle = (x: number, y: number) => {
    const toRight = Math.abs(x - (vw - EDGE_INSET - R));
    const toBottom = Math.abs(y - (vh - STATUS_BAR - EDGE_INSET - R));
    setDockPlacement(
      toRight <= toBottom ? {edge: 'right', offset: y} : {edge: 'bottom', offset: x},
    );
    setDrag(null);
  };

  const beginDrag = (event: React.PointerEvent) => {
    const current = drag ?? snapped;
    const grabX = current.x - event.clientX;
    const grabY = current.y - event.clientY;
    const grip = event.currentTarget as HTMLElement;
    grip.setPointerCapture(event.pointerId);
    const cleanup = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', cancel);
    };
    const move = (moveEvent: PointerEvent) => {
      setDrag({x: moveEvent.clientX + grabX, y: moveEvent.clientY + grabY});
    };
    const up = (upEvent: PointerEvent) => {
      cleanup();
      grip.releasePointerCapture(upEvent.pointerId);
      settle(upEvent.clientX + grabX, upEvent.clientY + grabY);
    };
    // **手势打断** ✓（触屏/系统接管 ✓）：`pointercancel` 不结算 ✓ 回原停靠位 ✓ 监听照收 ✓。
    const cancel = () => {
      cleanup();
      setDrag(null);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', cancel);
  };

  /** **进度环** ✓：`stroke-dasharray` 画比例 ✓ 旋转 -90° 从顶部起笔 ✓。 */
  const ringR = 22;
  const ringC = 2 * Math.PI * ringR;

  const seat =
    'mf-button pointer-events-auto absolute flex items-center justify-center rounded-full border border-edge bg-surface text-ink-secondary shadow-md hover:text-primary-ink transition-colors';
  const seatAt = (angleDeg: number) => ({
    width: SEAT,
    height: SEAT,
    left: R + ORBIT * Math.cos((angleDeg * Math.PI) / 180) - SEAT / 2,
    top: R + ORBIT * Math.sin((angleDeg * Math.PI) / 180) - SEAT / 2,
  });

  return (
    <div
      role="toolbar"
      aria-label="工具坞"
      className="pointer-events-none fixed z-40 rounded-full"
      style={{left, top, width: 2 * R, height: 2 * R}}
    >
      {/* **拖动把手** ✓：坞外一圈细把 ✓ 按钮不参与拖动 ✓ 点击与拖拽不冲突 ✓。 */}
      <div
        aria-hidden
        onPointerDown={beginDrag}
        title="拖动工具坞"
        className="pointer-events-auto absolute left-1/2 -top-2 h-1.5 w-10 -translate-x-1/2 cursor-grab rounded-full bg-ink-subtle/40 active:cursor-grabbing"
      />
      {/* **进度环 + 中心盘** ✓：环画比例 ✓ 盘点回顶 ✓。 */}
      <svg
        width={2 * ringR + 8}
        height={2 * ringR + 8}
        viewBox={`0 0 ${2 * ringR + 8} ${2 * ringR + 8}`}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-90"
      >
        <circle
          cx={ringR + 4}
          cy={ringR + 4}
          r={ringR}
          fill="none"
          strokeWidth={3}
          className="stroke-edge"
        />
        <circle
          cx={ringR + 4}
          cy={ringR + 4}
          r={ringR}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={`${ratio * ringC} ${ringC}`}
          className="stroke-primary-ink transition-[stroke-dasharray] duration-150"
        />
      </svg>
      <button
        type="button"
        aria-label="回到顶部"
        title="回到顶部"
        onClick={props.onBackToTop}
        className="mf-button pointer-events-auto absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-edge bg-surface text-xs font-medium tabular-nums text-ink shadow-md hover:border-primary-surface-edge"
      >
        {Math.round(ratio * 100)}%
      </button>
      {/* **四个座位** ✓：角度固定 ✓ 全屏座位只换字义 ✓（INV-DOCK-4 ✓）。 */}
      <button
        type="button"
        aria-label="切换大纲栏"
        title="大纲"
        onClick={props.onToggleOutline}
        style={seatAt(45)}
        className={`${seat} mf-button h-7 w-7`}
      >
        <ListTree className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label="切换编辑区"
        title="编辑器"
        onClick={props.onToggleEditor}
        style={seatAt(135)}
        className={`${seat} mf-button h-7 w-7`}
      >
        <PenLine className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label="切换预览区"
        title="预览"
        onClick={props.onTogglePreview}
        style={seatAt(225)}
        className={`${seat} mf-button h-7 w-7`}
      >
        <BookOpen className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label={fullscreen ? '退出全屏' : '进入全屏'}
        title={fullscreen ? '退出全屏' : '全屏'}
        onClick={() => void toggleFullscreen()}
        style={seatAt(315)}
        className={`${seat} mf-button h-7 w-7`}
      >
        {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
