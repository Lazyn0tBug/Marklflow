import type {DocumentRecord} from '@marklflow/engine/model';
import type {EditorThemePreference} from '@/src/application/theme/editorTypes';
import {THEME_MODES, type ThemePreference} from '@/src/application/theme/types';
import {
  typographyPreferencesSchema,
  typographyRevisionKey,
  type TypographyPreferences,
} from '@/src/application/theme/typography';

import {initialLayoutState, togglePane, type LayoutState, type Pane} from './layout';
import {initialPreferences, type PreferenceState} from './preferences';
import type {FullscreenChrome} from './preferencesPort';

/**
 * **工作台容器：A 阶段（文档库、档位表）＋ B 阶段前半（布局、偏好）的状态与操作** ✓ ⇒⇒ 纯模块 ⇒⇒ 可单测 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-and-document-2026-12-20.md) §6、§10 ⇒⇒⇒④
 * ⇒⇒ 容器只管状态与转换 ⇒⇒ 规则在 `layout.ts` ⇒⇒ 上层只发操作、不自己判断 ⇒⇒⇒④
 *
 * **状态的几片** ⇒⇒⇒④
 * ⇒⇒ **文档库** ⇒⇒ 存储里有哪些文档、侧栏的顺序 ⇒⇒ 存储的镜像 ⇒⇒⇒④
 * ⇒⇒ **档位表** ⇒⇒ 每份已打开文档的预览档位 ⇒⇒ 缺省 `flow` ⇒⇒⇒④
 * ⇒⇒ **布局** ⇒⇒ 用户的显隐意图 ⇒⇒ 屏幕上有什么是派生的 ⇒⇒⇒④
 * ⇒⇒ **偏好** ⇒⇒ 跨文档的界面选择 ⇒⇒⇒④
 *
 * **不归它管** ⇒⇒ 流程（U9 起）⇒⇒ 版面读数（测量层 §2.1：不存）⇒⇒⇒④
 */

/** **预览的档位** ✓ ⇒⇒⇒④ */
export type PreviewMode = 'flow' | 'a4';

/** **容器的状态** ✓ ⇒⇒⇒④ */
/**
 * **启动那一档** ✓ ⇒⇒ **这一次起成了没有** ⇒⇒⇒④
 *
 * **它不是通知** ⇒⇒ 通知是"运行中出了事" ⇒⇒ 这里是"起没好" ⇒⇒⇒④（工作台模型 §14.1 ✓）
 */
export interface StartupState {
  /** **起成没有** ⇒⇒ `loading` 还在起 · `ready` 起好了 · `failed` 起砸了 ⇒⇒⇒④ */
  readonly status: 'loading' | 'ready' | 'failed';
  /** **起砸了的那一句** ⇒⇒ 没有就是 undefined ⇒⇒⇒④ */
  readonly error: string | undefined;
  /** **存储警告那几条** ⇒⇒⇒④ */
  readonly warnings: readonly string[];
  /** **可恢复的有几份** ⇒⇒⇒④ */
  readonly recoveryCount: number;
  /** **运行环境** ⇒⇒ 启动时测得 ⇒⇒⇒④ */
  readonly desktop: boolean;
}

export interface WorkbenchState {
  /** **文档库** ⇒⇒ 存储里有哪些文档、侧栏的顺序 ⇒⇒ 存储的镜像 ⇒⇒⇒④ */
  readonly library: readonly DocumentRecord[];
  /** **档位表** ⇒⇒ 每份已打开文档的预览档位 ⇒⇒ 缺省 `flow` ⇒⇒⇒④ */
  readonly previewModes: ReadonlyMap<string, PreviewMode>;
  /**
   * **草稿模式表** ✓（`runtime-and-ui.md` §6.3 ✓）：文档 id ⇒ **进入时快照的绑定引用** ✓。
   *
   * **为什么存引用不存布尔** ✓ ⇒⇒ "是否仍在草稿模式"派生为**引用未变** ✓ ⇒⇒
   * **另存换绑即自动失效** ✓（写入已发生、基线已新 ✓）⇒⇒ 不需要清除代码路径 ✓。
   */
  readonly draftModes: ReadonlyMap<string, string>;
  /** **布局** ⇒⇒ 用户的显隐意图 ⇒⇒⇒④ */
  readonly layout: LayoutState;
  /** **偏好** ⇒⇒ 跨文档的界面选择 ⇒⇒⇒④ */
  readonly preferences: PreferenceState;
  /** **启动** ⇒⇒ 这一次起成了没有 ⇒⇒⇒④ */
  readonly startup: StartupState;
}

/**
 * **容器的操作** ✓ ⇒⇒ 有限的集合 ⇒⇒ 状态只经由它们改变 ⇒⇒⇒④
 *
 * **为什么不是任意 setter** ⇒⇒ 那样状态就又有多个写入点 ⇒⇒⇒④
 */
export type WorkbenchOperation =
  /** **文档库整个换掉** ⇒⇒ 存储的结果到了 ⇒⇒⇒④ */
  | {readonly type: 'library.loaded'; readonly documents: readonly DocumentRecord[]}
  /** **新打开了一份** ⇒⇒ 移到最前（已有则先去掉）⇒⇒⇒④ */
  | {readonly type: 'library.opened'; readonly doc: DocumentRecord}
  /** **存下去了** ⇒⇒ 原位替换那一条 ⇒⇒⇒④ */
  | {readonly type: 'library.stored'; readonly doc: DocumentRecord}
  /** **删掉了** ⇒⇒ 去掉那一条 ⇒⇒⇒④ */
  | {readonly type: 'library.removed'; readonly id: string}
  /** **改档位** ⇒⇒ 档位表[docId] = mode ⇒⇒⇒④ */
  | {readonly type: 'mode.set'; readonly id: string; readonly mode: PreviewMode}
  /** **关掉了** ⇒⇒ 去掉档位表[docId] ⇒⇒⇒④ */
  | {readonly type: 'mode.dropped'; readonly id: string}
  /** **进了草稿模式** ✓ ⇒⇒ 快照当下的绑定引用 ✓（离开靠"引用变了"自失效 ✓）。 */
  | {readonly type: 'draft.entered'; readonly id: string; readonly reference: string}
  /** **出了草稿模式** ✓ ⇒⇒ 用户显式恢复同步 ✓（换绑的自失效走派生 ✓，不经这里 ✓）。 */
  | {readonly type: 'draft.exited'; readonly id: string}
  /**
   * **点了一个开关** ⇒⇒ 规则算新的显隐 ⇒⇒⇒④
   *
   * **为什么操作里带着"窄不窄"** ⇒⇒ 那是**当下的读数** ⇒⇒ 规则要靠它判 ⇒⇒⇒④
   * ⇒⇒ **它不是存起来的读数** ⇒⇒ 操作是一次事件的记述 ⇒⇒ 容器不存它 ⇒⇒⇒④（`INV-WB-9` ✓）
   */
  | {readonly type: 'layout.toggled'; readonly pane: Pane; readonly narrow: boolean}
  /** **焦点换了一侧** ⇒⇒ 窄屏时显示那一侧 ⇒⇒⇒④ */
  | {readonly type: 'layout.focused'; readonly view: 'editor' | 'preview'}
  /** **软换行** ⇒⇒⇒④ */
  | {readonly type: 'preference.softWrap'; readonly value: boolean}
  /** **正文的最大宽度** ⇒⇒⇒④ */
  | {readonly type: 'preference.contentMaxWidth'; readonly value: number | 'full'}
  /** **工作界面主题** ⇒⇒⇒④ */
  | {readonly type: 'preference.theme'; readonly value: ThemePreference}
  /** **编辑区主题** */
  | {readonly type: 'preference.editorTheme'; readonly value: EditorThemePreference}
  /** **全应用三域字体配置** */
  | {readonly type: 'preference.typography'; readonly value: TypographyPreferences}
  /** **同步滚动** ⇒⇒⇒④ */
  | {readonly type: 'preference.syncScroll'; readonly value: boolean}
  /** **全屏界面保留度** ✓：全屏时主工具栏与状态栏是否保留 ✓（默认 = 只留盘 ✓）。 */
  | {readonly type: 'preference.fullscreenChrome'; readonly value: FullscreenChrome}
  /**
   * **启动有结果了** ⇒⇒⇒④
   *
   * **为什么一次说完** ⇒⇒ 加载、恢复备份、存储警告是一件事的结果 ⇒⇒⇒④
   */
  | {
      readonly type: 'startup.settled';
      readonly status: 'ready' | 'failed';
      readonly error?: string | undefined;
      readonly warnings: readonly string[];
      readonly recoveryCount: number;
    }
  /** **可恢复条数变了**（用户显式清空恢复槽后刷新提示计数）⇒⇒⇒④ */
  | {readonly type: 'startup.recoveriesUpdated'; readonly recoveryCount: number}
  /** **运行环境测到了** ⇒⇒⇒④ */
  | {readonly type: 'startup.environment'; readonly desktop: boolean};

/** **空容器** ✓ ⇒⇒⇒④ */
export function initialWorkbenchState(): WorkbenchState {
  return {
    library: [],
    previewModes: new Map(),
    draftModes: new Map(),
    layout: initialLayoutState(),
    preferences: initialPreferences(),
    startup: {
      status: 'loading',
      error: undefined,
      warnings: [],
      recoveryCount: 0,
      desktop: false,
    },
  };
}

/**
 * **一次操作后的状态** ✓ ⇒⇒ 纯的 ⇒⇒⇒④
 *
 * **它没有副作用** ⇒⇒ 端口的事留给 B 阶段的流程 ⇒⇒⇒④
 *
 * **没变就还是那一份** ⇒⇒ 订阅者的快照因此恒等 ⇒⇒ 界面不会为一次空操作重画 ⇒⇒⇒④
 */
export function reduceWorkbench(
  state: WorkbenchState,
  operation: WorkbenchOperation,
): WorkbenchState {
  switch (operation.type) {
    case 'library.loaded':
      return {...state, library: [...operation.documents]};
    case 'library.opened':
      return {
        ...state,
        library: [operation.doc, ...state.library.filter((entry) => entry.id !== operation.doc.id)],
      };
    case 'library.stored':
      return {
        ...state,
        library: state.library.map((entry) =>
          entry.id === operation.doc.id ? operation.doc : entry,
        ),
      };
    case 'library.removed':
      return {...state, library: state.library.filter((entry) => entry.id !== operation.id)};
    case 'mode.set': {
      const modes = new Map(state.previewModes);
      modes.set(operation.id, operation.mode);
      return {...state, previewModes: modes};
    }
    case 'mode.dropped': {
      const modes = new Map(state.previewModes);
      modes.delete(operation.id);
      return {...state, previewModes: modes};
    }
    case 'draft.entered': {
      const draftModes = new Map(state.draftModes);
      draftModes.set(operation.id, operation.reference);
      return {...state, draftModes};
    }
    case 'draft.exited': {
      if (!state.draftModes.has(operation.id)) return state;
      const draftModes = new Map(state.draftModes);
      draftModes.delete(operation.id);
      return {...state, draftModes};
    }
    case 'layout.toggled': {
      const layout = togglePane(state.layout, operation.pane, operation.narrow);
      return layout === state.layout ? state : {...state, layout};
    }
    case 'layout.focused':
      if (state.layout.focusedView === operation.view) return state;
      return {...state, layout: {...state.layout, focusedView: operation.view}};
    case 'preference.softWrap':
      if (state.preferences.softWrap === operation.value) return state;
      return {...state, preferences: {...state.preferences, softWrap: operation.value}};
    case 'preference.contentMaxWidth':
      if (state.preferences.contentMaxWidth === operation.value) return state;
      return {...state, preferences: {...state.preferences, contentMaxWidth: operation.value}};
    case 'preference.theme':
      if (
        state.preferences.theme.mode === operation.value.mode &&
        state.preferences.theme.themeId === operation.value.themeId
      )
        return state;
      return {...state, preferences: {...state.preferences, theme: operation.value}};
    case 'preference.editorTheme':
      // **覆写也是变化** ✓：只比 themeId 会把同一主题下的配色覆写当空操作丢掉 ✓
      // （实测：改正文墨色后告警不出现、取色框回弹 ✓）
      if (
        state.preferences.editorTheme.themeId === operation.value.themeId &&
        JSON.stringify(state.preferences.editorTheme.customOverrides) ===
          JSON.stringify(operation.value.customOverrides)
      )
        return state;
      return {...state, preferences: {...state.preferences, editorTheme: operation.value}};
    case 'preference.typography':
      if (
        typographyRevisionKey(state.preferences.typography) ===
        typographyRevisionKey(operation.value)
      )
        return state;
      return {...state, preferences: {...state.preferences, typography: operation.value}};
    case 'preference.syncScroll':
      if (state.preferences.syncScroll === operation.value) return state;
      return {...state, preferences: {...state.preferences, syncScroll: operation.value}};
    case 'preference.fullscreenChrome':
      if (
        state.preferences.fullscreenChrome.topBar === operation.value.topBar &&
        state.preferences.fullscreenChrome.statusBar === operation.value.statusBar
      )
        return state;
      return {
        ...state,
        preferences: {...state.preferences, fullscreenChrome: {...operation.value}},
      };
    case 'startup.settled':
      return {
        ...state,
        startup: {
          status: operation.status,
          error: operation.error,
          warnings: [...operation.warnings],
          recoveryCount: operation.recoveryCount,
          desktop: state.startup.desktop,
        },
      };
    case 'startup.recoveriesUpdated':
      if (state.startup.recoveryCount === operation.recoveryCount) return state;
      return {...state, startup: {...state.startup, recoveryCount: operation.recoveryCount}};
    case 'startup.environment':
      if (state.startup.desktop === operation.desktop) return state;
      return {...state, startup: {...state.startup, desktop: operation.desktop}};
  }
}

/**
 * **容器的不变量** ✓ ⇒⇒ 查出来的是**说法**，不是异常 ⇒⇒⇒④
 *
 * **为什么返回说法** ⇒⇒ 违反时要说得清是哪一条 ⇒⇒⇒④
 *
 * **打开了哪些文档由外面给** ⇒⇒ 那是会话的事 ⇒⇒⇒④
 */
export function checkWorkbenchInvariants(
  state: WorkbenchState,
  opened: readonly string[],
): readonly string[] {
  const failures: string[] = [];
  const seen = new Set<string>();
  for (const entry of state.library) {
    if (seen.has(entry.id)) failures.push(`文档库里有两份 ${entry.id}`);
    seen.add(entry.id);
  }
  for (const [id, mode] of state.previewModes) {
    if (!opened.includes(id)) failures.push(`档位表里有没打开的文档 ${id}`);
    if (mode !== 'flow' && mode !== 'a4') failures.push(`档位表里 ${id} 的档位不对`);
  }
  /**
   * **打开着的文档都要在库里** ⇒⇒ 侧栏的列表是"库逐条" ⇒⇒ 不在库的会被藏掉 ⇒⇒⇒④
   */
  for (const id of opened) if (!seen.has(id)) failures.push(`打开着的文档 ${id} 不在库里`);
  /**
   * **至少一个面板可见** ⇒⇒ 关掉最后一个可见的就一个都不剩了 ⇒⇒⇒④（`INV-WB-11` ✓）
   *
   * **为什么只数宽屏那三个位** ⇒⇒ 窄屏的左栏是临时的 ⇒⇒ 它开着的时候内容区还有一侧 ⇒⇒⇒④
   * ⇒⇒ **规则挡住了这条路** ⇒⇒ 显隐操作走不到"全关" ⇒⇒⇒④
   */
  const layout = state.layout;
  if (!layout.sidebarOpen && !layout.editorVisible && !layout.previewVisible)
    failures.push('三个显隐位全是关的：一个面板都不剩');
  /**
   * **焦点总在两个内容视图之一** ⇒⇒ 窄屏才有意义 ⇒⇒⇒④（`INV-WB-12` ✓）
   */
  if (layout.focusedView !== 'editor' && layout.focusedView !== 'preview')
    failures.push(`焦点不在任何一个视图上：${layout.focusedView}`);
  /**
   * **正文的最大宽度要么是"铺满"、要么是一个正数** ⇒⇒⇒④
   */
  const width = state.preferences.contentMaxWidth;
  if (width !== 'full' && (!Number.isFinite(width) || width <= 0))
    failures.push(`正文的最大宽度不对：${width}`);
  const {mode, themeId} = state.preferences.theme;
  if (!THEME_MODES.includes(mode)) failures.push(`工作界面主题模式不对：${String(mode)}`);
  if (!themeId.trim()) failures.push('工作界面主题色系 ID 为空');
  if (!state.preferences.editorTheme.themeId.trim()) failures.push('编辑区主题 ID 为空');
  if (!typographyPreferencesSchema.safeParse(state.preferences.typography).success)
    failures.push('三域字体偏好结构或边界不合法');
  return failures;
}
