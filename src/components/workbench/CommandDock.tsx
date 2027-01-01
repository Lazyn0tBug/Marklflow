import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import type {ReactNode} from 'react';
import {BookOpen, Expand, ListTree, PenLine, Shrink} from 'lucide-react';
import {
  getDockPlacement,
  getDockRatio,
  setDockPlacement,
  subscribeDockPlacement,
  subscribeDockRatio,
  type DockPlacement,
} from '../../application/workspace/dockStore';
import {defaultFullscreenPort, toggleFullscreen} from '../../platform/fullscreen';
import {reportCapture, rejectionSource} from '../../platform/capture';
import {
  ARC_BOX_PADDING,
  ARC_RADIUS,
  ARC_WIDTH,
  BAND_WIDTH,
  centerOf,
  clamp,
  clampToViewport,
  DIAL_RADIUS,
  DRAG_THRESHOLD,
  defaultDockPlacement,
  HOVER_REVEAL_MS,
  magnetize,
  ORBIT,
  R,
  REST_HIT_RADIUS,
  SEAT,
  STATUS_BAR,
  type Viewport,
} from './dockGeometry';

/**
 * **常驻工具盘** ✓（两层：比例指示 ⇄ 工具环 ✓；规格：`docs/specs/command-dock.md` ✓）。
 *
 * **两层可见** ✓（INV-DOCK-7 ✓）：静息只露比例指示（进度环 + 中心盘 ✓）；指针在指示上
 * 悬停满 `HOVER_REVEAL_MS`（1s）展开工具环 ✓ 离盘即收 ✓；触屏无 hover ⇒⇒ 长按同路 ✓。
 * **隐藏的环不可命中** ✓：`pointer-events-none` + `aria-hidden` + `Tab` 跳过 ⇒⇒
 * 不产生不可见命中面 ✓ 盘外内容的点击与滚轮照常直达 ✓；盘内换层（指示→盘身→座位）
 * 用 `relatedTarget` 判定不算离盘 ✓ 中途不闪收 ✓。
 *
 * **覆盖层零重排** ✓（INV-DOCK-1 ✓）：`position: fixed` ✓ 挂在对话框那层 ✓ 不进 panes 树 ✓
 * ⇒⇒ 编辑器与预览的盒子不因坞产生任何几何事件 ✓。
 *
 * **按住即拖** ✓（iOS 辅助触控同款判别 ✓）：按下后位移超 `DRAG_THRESHOLD` = 拖动 ✓，
 * 原地松开 = 点击 ✓ ⇒⇒ **静息抓指示就能拖** ✓ 不必先展开 ✓（此前"不能拖动"的根因：
 * 可拖面藏在展开层后 ✓）；展开后整张盘身同路 ✓（`touch-action: none` 防触屏手势抢占 ✓）；
 * 中心盘"拖后首击"被吞一次 ⇒⇒ 拖完不误触回顶 ✓；座位按钮拦下指针按下 ⇒⇒ 拖动与点击不冲突 ✓
 * （圆角同时裁剪命中区 ✓ 盘外照旧穿透 ✓）。
 *
 * **座位配置驱动** ✓（INV-DOCK-4 ✓）：座位由配置表声明（可及名、字义、图标、回调 ✓），
 * 角度按 `基角 + i × 360/n` 等分推导 ⇒⇒ 将来加工具 = 加一行配置 ✓ 几何自动重排 ✓；
 * 全屏座位只换字义（进入 ⇄ 退出）✓ 环与盘的几何零变化 ✓。
 *
 * **INV-DOCK-6 落点核对（CI-34 纪律）** ✓：坞不在任何祖先栏内 ⇒⇒ `viewOf` 归类为 `editor` ✓——
 * **与 TopBar 按钮今天的归类完全一致** ✓（顶栏同样不在任何栏内 ✓）；
 * 按钮不产生滚动事件 ⇒⇒ 门限不受扰动 ✓（结论记录于此，实现在 `src/application/input/viewOf.ts` ✓）。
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

/** **几何与落位契约** ✓：全部数值与纯函数在 `./dockGeometry.ts`（规格 §1/§2 唯一出处 ✓
 * 单测 `dock-geometry.test.ts` 逐条钉住 ✓）；本组件只做组合与渲染 ✓。 */

type Placement = DockPlacement;

/** **座位配置行** ✓：将来加工具 = 加一行 ⇒⇒ 组件结构不动 ✓。 */
interface SeatTool {
  readonly key: string;
  readonly label: string;
  readonly title: string;
  readonly icon: ReactNode;
  readonly onActivate: () => void;
}

/** **图标投影** ✓：`drop-shadow-icon` 令牌（命名投影 ✓ 唯一出处 tokens.css ✓）。 */
const iconClass = 'h-3.5 w-3.5 drop-shadow-icon';

export function CommandDock(props: CommandDockProps) {
  const {ratio} = useSyncExternalStore(subscribeDockRatio, getDockRatio);
  // **位置归 store** ✓：会话级（不持久化 ✓）跨挂载共享 ✓（没记过按默认右下 ✓）。
  const stored = useSyncExternalStore(subscribeDockPlacement, getDockPlacement);
  const [fullscreen, setFullscreen] = useState(false);
  const [drag, setDrag] = useState<{x: number; y: number} | null>(null);
  // **两层显隐** ✓：静息只露比例指示 ✓ 悬停满 1s 展开工具环 ✓。
  const [revealed, setRevealed] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const revealTimer = useRef<number | null>(null);

  // **全屏事实** ✓：订阅端口 ✓（Web 端浏览器原生退出也跟得上 ✓ INV-DOCK-4 ✓）。
  // **SDK 拒绝不逃** ✓（Windows 能力缺失现场 ✓）：走失败出口上报（去重/限流 ✓）
  // 降级为"未全屏" ✓；拒绝文本经 `rejectionSource` 带进落盘日志 ✓。
  useEffect(() => {
    let alive = true;
    void defaultFullscreenPort
      .isFullscreen()
      .then((value) => {
        if (alive) setFullscreen(value);
      })
      .catch((error) => {
        if (alive) void reportCapture('rejection', error, rejectionSource(error));
      });
    const unsubscribe = defaultFullscreenPort.subscribe((value) => {
      if (alive) setFullscreen(value);
    });
    return () => {
      alive = false;
      void unsubscribe
        .then((off) => off())
        .catch((error) => {
          if (alive) void reportCapture('rejection', error, rejectionSource(error));
        });
    };
  }, []);

  // **窗口缩放后重新钳制** ✓（INV-DOCK-5 ✓）：只钳**记过的位置** ✓（`clampToViewport` 纯函数 ✓）。
  // 没记过就不写（修复：曾把钳制后的默认值写进 store ⇒⇒ 缩放一次窗口就把旧默认钉进会话 ✓）；
  // 默认落点渲染时 `centerOf` 本来就按视口算 ✓ 无可钳 ✓。
  // 监听只挂一次 ✓：位置在事件时刻读（`getDockPlacement` ✓ 快捷键派发器同款惯例 ✓）⇒⇒ 不随渲染重挂 ✓。
  useEffect(() => {
    const reclamp = () => {
      const storedPlacement = getDockPlacement();
      if (!storedPlacement) return;
      setDockPlacement(
        clampToViewport(storedPlacement, {
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      );
    };
    window.addEventListener('resize', reclamp);
    return () => window.removeEventListener('resize', reclamp);
  }, []);

  // **展开计时** ✓：进入感应层（或触屏按下）起表 ✓ 满阈值展开 ✓ 离盘撤表 ✓ 卸载清理 ✓。
  const scheduleReveal = () => {
    if (revealTimer.current !== null) window.clearTimeout(revealTimer.current);
    revealTimer.current = window.setTimeout(() => {
      revealTimer.current = null;
      setRevealed(true);
    }, HOVER_REVEAL_MS);
  };
  const cancelReveal = () => {
    if (revealTimer.current !== null) {
      window.clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
  };
  // **离盘判定** ✓：`relatedTarget` 还在盘内（换层：指示→盘身→座位→中心盘）⇒⇒ 不收 ✓；
  // 真离盘（出圆盘或出窗口）⇒⇒ 撤表并收环 ✓。
  const leaveLayer = (event: React.PointerEvent) => {
    const to = event.relatedTarget;
    if (to instanceof Node && rootRef.current?.contains(to)) return;
    cancelReveal();
    setRevealed(false);
  };
  useEffect(() => () => cancelReveal(), []);

  // **渲染坐标** ✓：停靠态按缘换算 ✓ 拖动态用自由坐标 ✓。
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const viewport: Viewport = {width: vw, height: vh};
  const placement: Placement = stored ?? defaultDockPlacement(viewport);
  const snapped = centerOf(placement, viewport);
  const center = drag ?? snapped;
  const left = clamp(center.x - R, 0, vw - 2 * R);
  const top = clamp(center.y - R, 0, vh - STATUS_BAR - 2 * R);

  /** **松手落位** ✓：磁吸判定在 `magnetize` 纯函数（单测钉住 ✓）⇒⇒ 这里只写 store 与清拖动态 ✓。 */
  const settle = (x: number, y: number) => {
    setDockPlacement(magnetize(x, y, viewport));
    setDrag(null);
  };

  // **按住即拖的判别状态** ✓：一次按压一条记录 ✓ 越阈值才算拖 ✓；拖后首击吞一次 ✓。
  const pressRef = useRef<{
    readonly element: HTMLElement;
    readonly grabX: number;
    readonly grabY: number;
    readonly startX: number;
    readonly startY: number;
    moved: boolean;
  } | null>(null);
  const justDragged = useRef(false);

  const beginPress = (event: React.PointerEvent) => {
    // **重入保护** ✓：一次只允许一路按压 ✓（双指/笔+触屏的第二指不做拖动 ✓ 两套监听不打架 ✓）。
    if (pressRef.current) return;
    const element = event.currentTarget as HTMLElement;
    const current = drag ?? snapped;
    const press = {
      element,
      grabX: current.x - event.clientX,
      grabY: current.y - event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    pressRef.current = press;
    justDragged.current = false;
    element.setPointerCapture(event.pointerId);
    const cleanup = () => {
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', cancel);
    };
    const move = (moveEvent: PointerEvent) => {
      if (!press.moved) {
        if (
          Math.hypot(moveEvent.clientX - press.startX, moveEvent.clientY - press.startY) <
          DRAG_THRESHOLD
        ) {
          return;
        }
        press.moved = true;
        justDragged.current = true;
      }
      setDrag({x: moveEvent.clientX + press.grabX, y: moveEvent.clientY + press.grabY});
    };
    const up = (upEvent: PointerEvent) => {
      cleanup();
      element.releasePointerCapture(upEvent.pointerId);
      if (pressRef.current === press) pressRef.current = null;
      if (press.moved) {
        settle(upEvent.clientX + press.grabX, upEvent.clientY + press.grabY);
      } else {
        // **原地松开** ✓：不算拖 ✓ 让位给 click（中心盘 = 回顶 ✓）。
        justDragged.current = false;
      }
    };
    // **手势打断** ✓（触屏/系统接管 ✓）：`pointercancel` 不结算 ✓ 回原停靠位 ✓ 监听照收 ✓。
    const cancel = () => {
      cleanup();
      if (pressRef.current === press) pressRef.current = null;
      setDrag(null);
      justDragged.current = false;
    };
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', cancel);
  };

  /** **进度弧** ✓：**只有一条青弧、无轨道环线**（用户裁决：环线伤观感 ✓）——中线压在盘缘
   * 接缝上（`ARC_RADIUS`/`ARC_WIDTH` ⇒⇒ 18.5–21.5 ✓ 弧盖住接缝 ✓ 弧不在处盘与带同色对同色 ✓）；
   * SVG 画在中心盘按钮**之后** ⇒⇒ 弧盖在盘缘上方 ✓。`stroke-dasharray` 画比例 ✓ -90° 顶部起笔 ✓。 */
  const ringC = 2 * Math.PI * ARC_RADIUS;

  // **座位配置表** ✓（不写死 ✓）：全屏座位只换字义 ✓。
  const seats: SeatTool[] = [
    {
      key: 'outline',
      label: '切换大纲栏',
      title: '大纲',
      icon: <ListTree className={iconClass} />,
      onActivate: props.onToggleOutline,
    },
    {
      key: 'editor',
      label: '切换编辑区',
      title: '编辑器',
      icon: <PenLine className={iconClass} />,
      onActivate: props.onToggleEditor,
    },
    {
      key: 'preview',
      label: '切换预览区',
      title: '预览',
      icon: <BookOpen className={iconClass} />,
      onActivate: props.onTogglePreview,
    },
    {
      key: 'fullscreen',
      label: fullscreen ? '退出全屏' : '进入全屏',
      title: fullscreen ? '退出全屏' : '全屏',
      // **四箭头款** ✓（用户选定 ✓ 2027-01-01 ✓）：外扩 = 进入 ✓ 内收 = 退出 ✓ 顶栏同款 ✓。
      icon: fullscreen ? <Shrink className={iconClass} /> : <Expand className={iconClass} />,
      onActivate: () => void toggleFullscreen(),
    },
  ];
  // **等分推导** ✓：基角 45° 保持四座位的对角布局 ✓ 数量变了几何自动重排 ✓（INV-DOCK-4 ✓）。
  const seatAngle = (index: number) => 45 + (360 / seats.length) * index;
  const seatAt = (angleDeg: number) => ({
    width: SEAT,
    height: SEAT,
    left: R + ORBIT * Math.cos((angleDeg * Math.PI) / 180) - SEAT / 2,
    top: R + ORBIT * Math.sin((angleDeg * Math.PI) / 180) - SEAT / 2,
  });
  // **座位无边界** ✓：1px 灰边框是钉在连续表面上的环线 ✗；深度给图标（drop-shadow ✓）
  // 不给按钮轮廓（盒影 = 每颗按钮外圈一圈晕 ✗ 用户裁决 ✓）。
  const seat =
    'mf-button absolute flex items-center justify-center rounded-full bg-surface text-ink-secondary hover:text-primary-ink transition-colors';

  return (
    <div
      ref={rootRef}
      role="toolbar"
      aria-label="工具坞"
      data-revealed={revealed}
      className="pointer-events-none fixed z-40 rounded-full"
      style={{left, top, width: 2 * R, height: 2 * R}}
    >
      {/* **盘身（工具环层）** ✓：展开才可见可命中 ✓ 隐藏时零命中面 ✓（INV-DOCK-7 ✓）。
          **无底色无描边无盒影** ✓：填充盘面读作"指示环外缘一圈不透明的环" ✗、
          盒影围着整个盘面填背景 ✗ ⇒⇒ 深度只交给环带的 drop-shadow ✓（贴描边走 ✓）。 */}
      <div
        title="拖动工具坞"
        aria-hidden={!revealed}
        onPointerLeave={leaveLayer}
        onPointerDown={beginPress}
        className={`absolute inset-0 rounded-full transition-opacity duration-200 ${
          revealed
            ? 'pointer-events-auto cursor-grab touch-none select-none opacity-100 active:cursor-grabbing'
            : 'pointer-events-none opacity-0'
        }`}
      >
        {/* **环带** ✓：不透明 surface 色**垫圈**（内缘接进度环外缘 ✓ 外缘 54 ✓）⇒⇒ 投影有实体可投
            （半透明描边的投影 = 形状透明度 × 投影透明度 ≈ 12% ⇒⇒ 不可见 ✗）；
            座位坐在带上 ✓ 投影着主题色贴环缘走 ✓。 */}
        <svg
          width={2 * R}
          height={2 * R}
          viewBox={`0 0 ${2 * R} ${2 * R}`}
          className="absolute inset-0 drop-shadow-band"
        >
          <circle
            cx={R}
            cy={R}
            r={ORBIT}
            fill="none"
            strokeWidth={BAND_WIDTH}
            className="stroke-surface"
          />
        </svg>
        {/* **座位** ✓：配置表驱动 ✓ 角度等分 ✓ 指针按下不外泄 ⇒⇒ 拖动与点击不冲突 ✓；
            tabIndex 随显隐 ✓（隐藏时不可聚焦，INV-DOCK-7 ✓ aria-hidden 不影响 Tab 序 ✓）。 */}
        {seats.map((tool, index) => (
          <button
            key={tool.key}
            type="button"
            aria-label={tool.label}
            title={tool.title}
            tabIndex={revealed ? 0 : -1}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={tool.onActivate}
            style={seatAt(seatAngle(index))}
            className={`${seat} mf-button h-7 w-7`}
          >
            {tool.icon}
          </button>
        ))}
      </div>
      {/* **悬停感应层** ✓：透明命中圆 56px（h-14）罩住可见指示（盘 40 + 外环 54）✓
          再大就吃内容了 ✓ 隐藏时让位给盘身 ✓ 触屏长按同路 ✓ 按住即拖的静息拖动面 ✓。 */}
      <div
        onPointerEnter={scheduleReveal}
        onPointerLeave={leaveLayer}
        onPointerDown={(event) => {
          scheduleReveal();
          beginPress(event);
        }}
        className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
          revealed ? 'pointer-events-none' : 'pointer-events-auto touch-none'
        }`}
        style={{width: 2 * REST_HIT_RADIUS, height: 2 * REST_HIT_RADIUS}}
      />
      {/* **中心盘** ✓：静息层的主角 ✓ 恒在场 ✓ 悬停计时入口 ✓ 盘内换层不收环 ✓；
          画在进度弧之前 ⇒⇒ 弧盖在盘缘上方 ✓。
          **无边框** ✓：1px 灰边框紧贴青弧 = 一条多余环线 ✗。
          **投影分态** ✓：**只有静息有光晕**（`shadow-glow-rest` ✓ 孤悬的高度感 ✓）；
          展开态无盘影（盒影从盘缘起笔就是全透明度 ⇒⇒ 垫圈上读作一圈完整青环、内径恰在
          弧外 1px ✗ 用户裁决 ✗）⇒⇒ 深度唯一出处 = 垫圈外缘 `drop-shadow-band` ✓。
          `transition-[box-shadow]` ✓：光晕与垫圈的淡入淡出**同段进行** ✓
          （无过渡则状态翻转瞬间影先跳出来、收起时青环残留 ✗ 四条症状同源 ✓）。
          hover 底色只在静息 ✓（展开时盘面亮一档会让盘比带浅一圈 ⇒⇒ 边界感 ✗）。 */}
      <button
        type="button"
        aria-label="回到顶部"
        title="回到顶部"
        onPointerEnter={scheduleReveal}
        onPointerLeave={leaveLayer}
        onPointerDown={(event) => {
          scheduleReveal();
          beginPress(event);
        }}
        onClick={() => {
          // **拖后首击吞一次** ✓：从中心盘按住拖动的收尾 click 不回顶 ✓ 键盘激活不受影响 ✓。
          if (justDragged.current) {
            justDragged.current = false;
            return;
          }
          props.onBackToTop();
        }}
        className={`mf-button pointer-events-auto absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 touch-none select-none items-center justify-center rounded-full bg-surface text-xs font-medium tabular-nums text-ink transition-[box-shadow] ${
          revealed ? '' : 'shadow-glow-rest hover:bg-surface-hover'
        }`}
        style={{width: 2 * DIAL_RADIUS, height: 2 * DIAL_RADIUS}}
      >
        {Math.round(ratio * 100)}%
      </button>
      {/* **进度弧** ✓：一条青弧、无轨道 ✓ 盖在盘缘接缝上方 ✓（弧不在处接缝同色不可见 ✓）。 */}
      <svg
        width={2 * (ARC_RADIUS + ARC_BOX_PADDING)}
        height={2 * (ARC_RADIUS + ARC_BOX_PADDING)}
        viewBox={`0 0 ${2 * (ARC_RADIUS + ARC_BOX_PADDING)} ${2 * (ARC_RADIUS + ARC_BOX_PADDING)}`}
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-90"
      >
        <circle
          cx={ARC_RADIUS + ARC_BOX_PADDING}
          cy={ARC_RADIUS + ARC_BOX_PADDING}
          r={ARC_RADIUS}
          fill="none"
          strokeWidth={ARC_WIDTH}
          strokeLinecap="round"
          strokeDasharray={`${ratio * ringC} ${ringC}`}
          className="stroke-primary-ink transition-[stroke-dasharray] duration-150"
        />
      </svg>
    </div>
  );
}
