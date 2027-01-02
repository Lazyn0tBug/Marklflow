/**
 * App：工作台的组合根（工作台模型 §15.5）。
 * 有：协作对象的装配与订阅、命令层三个端口的实现、视图处理函数、平台 effect、拼进骨架的各块 JSX。
 * 不归它管：流程正文（命令层，§15）、工作台状态（容器，§10）、版面读数（测量层，INV-WB-10）。
 */

import {
  Suspense,
  lazy,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useLayoutEffect,
  useId,
  useSyncExternalStore,
} from 'react';
import {WorkbenchEmpty} from './components/workbench/WorkbenchEmpty';
import {WorkbenchLayout} from './components/workbench/WorkbenchLayout';
import {TopBar} from './components/header/TopBar';
import {Sidebar} from './components/workspace/Sidebar';
import {Editor, type EditorHandle} from './components/editor/Editor';
import {FindBar} from './components/find/FindBar';
import {ReadingPreview} from './components/preview/ReadingPreview';
import {PagedPreview} from './components/preview/PagedPreview';
import {HtmlToolbar} from './components/preview/HtmlToolbar';
import {StatusBar} from './components/footer/StatusBar';
import {StatusBoardProvider} from './components/footer/StatusBoardContext';
import {
  StatusBoard,
  diagnosticsStatusItem,
  documentStatusItems,
  draftModeStatusItem,
  draftStatusItem,
  environmentStatusItems,
  paginationStatusItem,
  resourcesStatusItem,
  syncStatusItem,
  type StatusItem,
} from './application/status';
import {NoticeList} from './components/notice/NoticeList';
import {DemoMessageView, MessageGallery} from './components/message/MessageGallery';
import {useDemoMessages} from './components/message/useDemoMessages';
import {MessageCard, MessageViewport} from './presentation/messages';
import {ImportResultNotice} from './components/message/ImportResultNotice';
import {NOTICE_AUTO_HIDE_MS, noticeStore, type NoticeTone} from './application/notices';
import {AUTO_SYNC_TEXTS, CONFIRM_TEXTS, messageText} from './application/messages';
import {reportAsync, reportFailure, reportFailureThrough} from '@/src/platform/failures';
import {createAutoSync} from './application/workspace/autoSync';
import {
  createBindingCoordinator,
  type BindingCoordinator,
} from './application/workspace/bindingPersistence';
import {WorkbenchToolbar} from './components/toolbar/WorkbenchToolbar';
import type {SettingsSection} from './components/settings/SettingsDialog';

const ExportModal = lazy(() =>
  import('./components/export/ExportModal').then((mod) => ({default: mod.ExportModal})),
);
const AboutDialog = lazy(() =>
  import('./components/about/AboutDialog').then((mod) => ({default: mod.AboutDialog})),
);
import {
  DocumentRecord,
  IMAGE_QUALITY_DEFAULT,
  deriveDocumentTitle,
  DOCUMENT_MARKDOWN_MAX,
  insertAtSelection,
} from '@marklflow/engine/model';
import {createNewDocument} from '@marklflow/engine';
import type {
  CodeThemeId,
  DiagramThemeId,
  FormulaThemeId,
  PaperSize,
  PaperThemeId,
} from '@marklflow/engine/model';

import {defaultDocumentStore} from '@/src/platform/documentStore';
import {defaultPreferencesPort} from '@/src/platform/preferences';
import {defaultWorkspaceSessionPort} from '@/src/platform/workspaceSession';
import {defaultThemeHost} from '@/src/platform/theme';
import {pageBuildCommit} from '@/src/platform/buildInfo';
import {copyPlainText, describeUserAgent} from '@/src/platform/clipboard';
import {version as APP_VERSION} from '../package.json';
import {
  defaultEditorThemeRegistry,
  resolveEditorTheme,
} from '@/src/application/theme/editorPalettes/builtInEditorThemes';
import {defaultThemeRegistry, resolveUiTheme} from '@/src/application/theme/registry';
import {toDocumentFontOverrides} from '@/src/application/theme/typography';
import {
  hereSource,
  markAppReady,
  reportCapture,
  reportEvent,
  rejectionSource,
} from '@/src/platform/capture';
import {startupClock} from '@/src/platform/startupTiming';
import {useWindowChromeLayout} from './components/header/useWindowChrome';
import {ResizablePanes} from './components/workspace/ResizablePanes';

import {observePaneLayout, previewScrollRatio} from '@/src/platform/layout';
import {DocumentTabs} from './components/workspace/DocumentTabs';
import {WorkbenchNotices} from './components/notice/WorkbenchNotices';
import {TabStripDock} from './components/workspace/TabStripDock';
import {PanesColumn} from './components/workbench/PanesColumn';
import {DocumentSessions} from './application/sessions/documentSessions';
import {createDraftPersister} from './application/drafts/draftPersister';
import {createWriteBackServices} from './application/workspace/writeBackServices';
import {
  withCodeTheme,
  withDiagramTheme,
  withFormulaTheme,
  withImageQuality,
  withMathMode,
  withPaperSize,
  withPaperTheme,
} from './application/workspace/documentOptions';
import {createHostPlatform, type HostNativeSelection} from '@/src/platform/host';
// 引擎端口装配一次（模块求值即装，先于任何渲染/资产调用）：Web 与桌面原生共用同一套引擎端口装配，
// 引擎不知道宿主，读宿主全局的那一半在共享平台层（docs/design/engine-extraction-plan-2026-12-15.md §3）。
import {createWorkbenchPreviewRuntime, installSharedEnginePorts} from '@/src/platform/rendering';
installSharedEnginePorts();
import {editableHtmlSource} from '@marklflow/engine';
import {exportFile} from './application/exports/exportFile';
import {INPUT_INTERRUPT_TEXTS, SAVE_AS_TEXTS, GATE_TEXTS} from './application/messages';
import {ConflictDialog} from './components/workspace/ConflictDialog';
import {InputConflictDialog} from './components/workspace/InputConflictDialog';
import {useConflictPrompt} from './components/workspace/conflictPrompt';
import {ConfirmDialog} from './components/workspace/ConfirmDialog';
import {ChannelAlertDialog} from './components/workspace/ChannelAlertDialog';
import {useChannelAlert} from './components/workspace/channelAlert';
import {useConfirmPrompt} from './components/workspace/confirmPrompt';
import {
  DocumentFileContexts,
  syncStatus as syncStatusOf,
} from './application/workspace/documentFileContext';
import {SourceBytes} from './application/workspace/sourceBytes';
import {bindingState, saveControlView} from './application/workspace/saveControl';
import {useGlobalShortcuts} from './presentation/workbench/useGlobalShortcuts';
import {resolveFullscreenPort, toggleFullscreen} from '@/src/platform/fullscreen';
import {isMacRuntime} from '@/src/platform/os';
import {setDockRatio} from './application/workspace/dockStore';
import {CommandDock} from './components/workbench/CommandDock';
import {getFindQuery, setFindQuery} from './application/find/findQueryStore';
import {windowChromeActions} from '@/src/platform/windowChrome';
import {
  importResultsAutoHide,
  type ImportItemResult,
  type OpenResult,
} from './application/workspace/sourceImport';
import {derivePreviewView, type PreviewView} from './application/rendering';
import {markdownSha256} from './application/tasks/previewIdentity';

import type {PreviewReadings} from './application/layout/readings';
import {type ViewSyncPorts} from './application/sync/viewSync';
import {useDocumentDerived} from './presentation/workbench/useDocumentDerived';
import {documentList} from './application/workspace/documentList';
import {createWorkbenchStore} from './application/workbench/store';
import {createCommands, importBusy as isImportBusy} from './application/commands/commands';
import {createFlowRunner} from './application/flows/flowRunner';
import {createFlowEntry, type FlowDialogRequest} from './application/flows/flowEntry';
import {layoutView} from './application/workbench/layout';
import {startWorkbench} from './application/workbench/startup';
import {usePositionSync} from './presentation/workbench/usePositionSync';
import {usePositionTriggers} from './presentation/workbench/usePositionTriggers';
import {usePositionEvents} from './presentation/workbench/usePositionEvents';
import {useInputGate} from './presentation/workbench/useInputGate';

export default function App() {
  const [actionError, setActionError] = useState('');
  /**
   * 导入结果那一批：主人是这里。
   * 两段：先"正在退场"、后"收走"，与通知存储同一形状，新的一批从"不在退场"开始，不会带着上一批的退场标志出生。
   */
  const [importResultBatch, setImportResultBatch] = useState<{
    id: number;
    items: ImportItemResult[];
    leaving: boolean;
  }>({id: 0, items: [], leaving: false});
  const importResults = importResultBatch.items;
  const setImportResults = useCallback((items: ImportItemResult[]) => {
    setImportResultBatch((previous) => ({id: previous.id + 1, items, leaving: false}));
  }, []);
  const contexts = useRef(new DocumentFileContexts()).current;
  /** 文件关联上下文变化即重渲染：异步启动恢复、侧栏重开恢复与目标在场刷新都经它反映到顶栏与底栏。 */
  useSyncExternalStore(
    useCallback((listener: () => void) => contexts.subscribe(listener), [contexts]),
    () => contexts.version(),
  );
  /** 冲突那一次提问：问的那一方持有它，上下文里不留"待用户决定"（§4.1）。 */
  const conflict = useConflictPrompt();
  /** 删除那一次提问：同样由问的那一方持有它，走应用内的对话框。 */
  const confirmPrompt = useConfirmPrompt();
  /** 命令盒的告警：被丢弃的那一条，弹窗告诉用户。 只保留最后一条：连按十次只弹一次。 */
  const channelAlert = useChannelAlert();
  /** 待写字节从哪来：按源格式而异（§6.1）。 */
  const sourceBytes = useRef(new SourceBytes({editableHtml: editableHtmlSource})).current;

  const sessions = useRef(new DocumentSessions()).current;
  /** 会话变了就重渲染：订阅会话的版本。 为什么不用计数器：计数器要有人记得 `+1`，漏一处就显示旧的。 */
  const sessionVersion = useSyncExternalStore(
    useCallback((listener: () => void) => sessions.subscribe(listener), [sessions]),
    () => sessions.version(),
  );
  /** 当前是哪一份文档：从会话派生。 为什么不是自己存一份：那是会话当前文档的拷贝。 */
  const currentDocId = useMemo(() => sessions.activeDocumentId ?? '', [sessionVersion, sessions]);
  /** 打开着的文档：从会话派生。 */
  const tabs = useMemo(() => sessions.documentIds, [sessionVersion, sessions]);
  /**
   * 预览运行时：协作对象，从第一帧就在（工作台模型 §14.3）
   * 为什么能放 ref：它是个壳，构造不建 worker，订阅与视图首帧就有，引擎在挂载 effect 里 `start()`、清理时 `stop()`，对象的存在不再跟着 worker 的生命周期走。
   * 资产集提供者（设计《本地资源支持》§2 组织修订）：集合按绑定句柄键控——换绑即换集，
   * 旧字节自然淘汰（M6-11 的廉价实现）；未绑定的文档共用一份"无端口"集合 ⇒ 相对引用记为待处理（M6-3）。
   * 目录授权是第二条来源（增补"Web 端目录授权" ✓，2026-12-16）：待处理时补一次授权 ⇒⇒ 相对引用照桌面解析 ✓。
   */
  const host = useRef(createHostPlatform()).current;
  const resourceSets = useRef(host.createResourceSets(contexts)).current;
  const runtime = useRef(
    createWorkbenchPreviewRuntime(sessions, {
      resourceSets: (documentId) => resourceSets.for(documentId),
    }),
  ).current;
  /** 状态显示台：协作对象，负责聚合各领域状态通道并向底栏解耦投影。 */
  const statusBoard = useRef(new StatusBoard()).current;
  /** 界面上那一份预览视图：直接读运行时那一份。 为什么不是自己存一份：那是第二个家（`INV-WB-3`），运行时换了视图，这边跟着换。 */
  const preview: PreviewView = useSyncExternalStore(
    useCallback((listener: () => void) => runtime.subscribe(listener), [runtime]),
    () => runtime.view,
  );
  /**
   * 预览引擎起不来：App 自己那一项。
   * 为什么不是往预览视图里写：那个视图的主人是运行时（文档状态 D-e），外面写它，订阅就有了写入点（`INV-WB-3`）
   */
  const [previewUnavailable, setPreviewUnavailable] = useState<string | undefined>(undefined);
  /** 流程里要问的那一句：走应用内的确认框。 为什么不是流程自己开框：对话框是端口、不是流程的责任（§11.3） */
  const askConfirm = useCallback(
    (question: FlowDialogRequest) =>
      confirmPrompt.ask({
        title: question.title,
        description: question.description,
        subject: question.subject,
        confirmLabel: question.confirmLabel,
        cancelLabel: question.cancelLabel ?? CONFIRM_TEXTS.cancel,
        checkbox: question.checkbox,
      }),
    [confirmPrompt.ask],
  );
  /** 流程运行器：同一时刻一条（工作台模型 §11） 要问就问端口：关闭与删除要问用户一句（U10d） */
  const flowRunner = useRef(
    createFlowRunner<FlowDialogRequest, boolean>({
      ask: askConfirm,
    }),
  ).current;
  /** 流程失败了要报：失败是结果、不是异常。 为什么调用方要接：盒子把失败收成结果，没人接它就没人报。 */
  /**
   * 跑一条流程：用户发起的，撞上正在跑的，进盒子（§11.2）
   * 规矩住在应用层：丢弃要告警、等太久要问用户，这里只把它接到告警端口上（§13.3）
   */
  const runFlow = useMemo(
    () => createFlowEntry(flowRunner, {alert: channelAlert.alert}),
    [flowRunner, channelAlert.alert],
  );
  /** 通道的状态：订阅它，状态变了要能重画（§11.5） 快照没变就是同一个对象：`useSyncExternalStore` 才不会一直重画。 */
  const flowState = useSyncExternalStore(flowRunner.subscribe, flowRunner.state);
  /** 导入忙不忙：有导入在跑或在排队（§13.6） 为什么是派生的：那是通道的状态，不是 App 自己的。 */
  const importBusy = isImportBusy(flowState);
  /** 工作台容器：文档库、档位表、布局、偏好的主人。 初值从外面给：存着的偏好与会话是存储的事，容器不碰存储。 */
  const workbench = useRef(
    (() => {
      const initial = defaultPreferencesPort.readAll();
      const initialSession = defaultWorkspaceSessionPort.read();
      return createWorkbenchStore({
        opened: () => sessions.documentIds,
        initialLayout: {
          sidebarOpen: initialSession.sidebarOpen,
        },
        initialPreferences: {
          softWrap: initial.softWrap,
          contentMaxWidth: initial.contentMaxWidth,
          syncScroll: initial.syncScroll,
          theme: initial.theme,
          editorTheme: initial.editorTheme,
          typography: initial.typography,
        },
      });
    })(),
  ).current;

  /** 按当前文档字体默认偏好构造新文档（不改写既有文档的自定义排版）。 */
  const createDefaultNewDocument = (title?: string): DocumentRecord => {
    const doc = createNewDocument(title);
    const docPrefs = workbench.getState().preferences.typography.document;
    return {
      ...doc,
      theme: {
        ...doc.theme,
        fontFamily: docPrefs.defaultFamily,
        fontSize: docPrefs.defaultFontSize,
        lineHeight: docPrefs.defaultLineHeight,
      },
    };
  };

  /** 反向同步回填：把文件的当前内容放进草稿，交回落定后的修订（§6.5）。 本地改动不保留：那是用户选的那一次，修订照样往前，基线跟着它。 */
  const applyPulledToDraft = (documentId: string, markdown: string): number => {
    const current = sessions.read(documentId).document;
    const doc: DocumentRecord = {...current, markdown, revision: current.revision + 1};
    const title = deriveDocumentTitle(markdown);
    if (title) doc.meta = {...doc.meta, title};
    sessions.update(doc);
    workbench.dispatch({type: 'library.stored', doc});
    drafts.queue(doc);
    return doc.revision;
  };
  /** 写回族：一次装配，同步、另存为、写到新目标都在那儿。 运行环境调用时读：`desktop` 启动后才测得（§13.4） */
  const writeBack = useRef(
    createWriteBackServices({
      contexts,
      /** 端口调用时选：派生自容器的运行环境，不留 ref（工作台模型 §13.4、§14.3）；运行环境测得之前读到 `false`，选网页那套。 */
      diskPorts: () => host.diskPorts(workbench.getState().startup.desktop),
      decide: (request) => conflict.ask(request),
      askGate: async (reason) =>
        confirmPrompt.ask({
          title: CONFIRM_TEXTS.gate.title,
          description: GATE_TEXTS[reason],
          subject: undefined,
          confirmLabel: CONFIRM_TEXTS.gate.confirm,
          cancelLabel: CONFIRM_TEXTS.cancel,
        }),
      confirmCrossDirectory: async () =>
        confirmPrompt.ask({
          title: CONFIRM_TEXTS.saveAs.title,
          description: SAVE_AS_TEXTS.crossDirectory,
          subject: undefined,
          confirmLabel: CONFIRM_TEXTS.saveAs.confirm,
          cancelLabel: CONFIRM_TEXTS.cancel,
        }),
      applyPulled: applyPulledToDraft,
      sourceBytes,
      createDocument: (title) => createDefaultNewDocument(title),
      saveDocument: defaultDocumentStore.saveDocument,
      currentDocumentId: () => sessions.activeDocumentId,
      suggestName: (title, format) => exportFile(title, format).name,
    }),
  ).current;
  const workbenchState = useSyncExternalStore(
    useCallback((listener: () => void) => workbench.subscribe(listener), [workbench]),
    () => workbench.getState(),
  );
  /** 启动那一档：容器管。 为什么不是 App 自己的状态：那是"起成了没有"，归容器（§14.1） 为什么读在容器订阅之后：那时才有容器可读。 */
  const startup = workbenchState.startup;
  const hostCapabilities = host.capabilities(startup.desktop);
  const storageWarnings = startup.warnings;
  const recoveryCount = startup.recoveryCount;
  const loadError = startup.error ?? '';
  /** 面板读数：窄不窄与面板几何。 观察器住在平台半边：缓存与失效同处，上层不存读数（测量层 §2.1） */
  const paneObservation = useRef(observePaneLayout()).current;
  const paneReading = useSyncExternalStore(
    useCallback((listener: () => void) => paneObservation.subscribe(listener), [paneObservation]),
    () => paneObservation.current(),
  );
  /** 屏幕上的布局：派生式，规则在应用层、这里是接线（工作台模型 §10.3） 窄不窄是读数：它只当参数进来，不存（测量层 §2.1） */
  const layout = layoutView(workbenchState.layout, paneReading.narrow);
  /** 偏好：容器的那一片。 */
  const {
    softWrap,
    contentMaxWidth,
    theme: themePreference,
    editorTheme: editorThemePreference,
    typography,
  } = workbenchState.preferences;
  const systemColorScheme = useSyncExternalStore(
    defaultThemeHost.subscribeSystemColorScheme,
    defaultThemeHost.readSystemColorScheme,
  );
  const resolvedTheme = useMemo(
    () => resolveUiTheme(themePreference, systemColorScheme),
    [themePreference, systemColorScheme],
  );
  const resolvedEditorTheme = useMemo(
    () => resolveEditorTheme(editorThemePreference, resolvedTheme.colorScheme),
    [editorThemePreference, resolvedTheme.colorScheme],
  );
  const editorTypographyKey = useMemo(() => JSON.stringify(typography.editor), [typography.editor]);
  const uiTypographyKey = useMemo(() => JSON.stringify(typography.ui), [typography.ui]);
  const documentFontOverrides = useMemo(() => toDocumentFontOverrides(typography), [typography]);
  const isDark = resolvedTheme.colorScheme === 'dark';
  useEffect(() => {
    defaultThemeHost.applyTheme(resolvedTheme);
    defaultThemeHost.applyEditorTheme(resolvedEditorTheme);
  }, [resolvedTheme, resolvedEditorTheme]);
  useEffect(() => {
    defaultThemeHost.applyTypography(typography);
  }, [typography]);
  /**
   * 侧栏的文档列表：派生式（工作台模型 §7）
   * 库是存储的镜像（容器的），已打开的那份取会话（草稿），App 不再自己存一份列表，列表只有一个主人。
   */
  const documents = useMemo(
    () => documentList(workbenchState.library, sessions.openedDocuments()),
    [workbenchState.library, sessionVersion, sessions],
  );
  /**
   * 分页溢出读数直报预览运行时（工作台模型 §14.3）：
   * 运行时去重后通知订阅者，状态显示台经 `preview.pagination` 通道直接反映，App 零新增 state。
   */
  const reportPagedOverflow = useCallback(
    (pages: readonly number[]) => runtime.reportOverflow(pages),
    [runtime],
  );
  useEffect(() => {
    const read = () => {
      const docId = sessions.activeDocumentId ?? '';
      if (!docId) return null;
      const mode = workbench.getState().previewModes.get(docId) ?? 'flow';
      if (mode !== 'a4') return null;
      const doc = sessions.documentIds.includes(docId) ? sessions.read(docId).document : undefined;
      const view = derivePreviewView(
        runtime.view,
        {
          documentId: docId,
          kind: 'preview.a4',
          configStale: doc !== undefined && !runtime.isConfigCurrent(doc),
        },
        previewUnavailable,
      );
      return paginationStatusItem({
        state: view.state,
        total: view.rendered?.total ?? 0,
        error: view.error,
        overflow: view.overflowPages,
      });
    };
    return statusBoard.register('preview.pagination', read, (notify) => {
      const offRuntime = runtime.subscribe(notify);
      const offWorkbench = workbench.subscribe(notify);
      const offSessions = sessions.subscribe(notify);
      return () => {
        offRuntime();
        offWorkbench();
        offSessions();
      };
    });
  }, [statusBoard, runtime, workbench, sessions, previewUnavailable]);

  /** **渲染诊断的聚合披露** ✓：只住状态台（持久 ✓）与消息区（瞬时 ✓）⇒⇒ 视口与导出保持纯文档 ✓（2026-12-23 设计 ✓）。 */
  useEffect(() => {
    const read = () => {
      const docId = sessions.activeDocumentId ?? '';
      if (!docId) return null;
      const mode = workbench.getState().previewModes.get(docId) ?? 'flow';
      const view = derivePreviewView(
        runtime.view,
        {documentId: docId, kind: mode === 'a4' ? 'preview.a4' : 'preview.flow'},
        previewUnavailable,
      );
      return diagnosticsStatusItem(view.rendered?.diagnostics);
    };
    return statusBoard.register('preview.diagnostics', read, (notify) => {
      const offRuntime = runtime.subscribe(notify);
      const offWorkbench = workbench.subscribe(notify);
      const offSessions = sessions.subscribe(notify);
      return () => {
        offRuntime();
        offWorkbench();
        offSessions();
      };
    });
  }, [statusBoard, runtime, workbench, sessions, previewUnavailable]);

  const previewMode = workbenchState.previewModes.get(currentDocId) ?? 'flow';
  /**
   * **草稿模式这一位** ✓（`runtime-and-ui.md` §6.3 ✓）：**进入时快照的绑定引用还在** ✓
   * ⇒⇒ 模式还在 ✓ ⇒⇒ 另存换绑即自失效 ✓。
   */
  const draftModeReference = workbenchState.draftModes.get(currentDocId);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  /**
   * **导出对话框一经打开就驻留** ✓：格式选择跟着对话框走（关闭 ≠ 忘掉），只把同意与草稿复位；
   * chunk 仍按需懒加载（首次打开才拉），之后组件驻留、`isOpen` 只管可见 ⇒⇒ 分包与契约两头都保住 ✓。
   */
  const [exportModalLatched, setExportModalLatched] = useState<boolean>(false);
  const [aboutDialogOpen, setAboutDialogOpen] = useState<boolean>(false);
  /**
   * **全屏事实** ✓：顶栏的钮按它换图标 ✓——与坞坐位共享**同一份账本** ✓
   * （`resolveFullscreenPort` 记忆化单例 ✓ 多订阅者本就支持 ✓）。
   */
  const [fullscreen, setFullscreen] = useState<boolean>(false);
  const [settingsRequest, setSettingsRequest] = useState<{
    section: SettingsSection;
    seq: number;
  }>({section: 'workbench', seq: 0});
  const openSettingsSection = useCallback((section: SettingsSection) => {
    setSettingsRequest((prev) => ({section, seq: prev.seq + 1}));
  }, []);
  /** 消息视觉页：点一个用例，消息出现在真实的右下区域里。 */
  const [messageGalleryOpen, setMessageGalleryOpen] = useState<boolean>(false);
  /**
   * **窗口外框的形状与样子** ✓ ⇒⇒ 原生侧那处判断 ＋ 配置说了算的那一套 ✓ ⇒⇒
   * ⇒⇒ 顶栏据此画拖拽区与窗口按钮 ✓ ⇒⇒ 外壳据此画不画那条浅灰边框 ✓ ⇒⇒
   * ⇒⇒ 这里只读不算 ✓ ⇒⇒ 算的那处在平台层 ✓ ⇒⇒（《自绘窗口外框》§4 ✓）
   */
  const windowChrome = useWindowChromeLayout();
  useEffect(() => {
    void host.windowAppearance
      .syncAppearance({
        scheme: resolvedTheme.colorScheme,
        backgroundHex: resolvedTheme.tokens.appBg,
        roundedCorners: windowChrome.border,
      })
      .catch(
        (error) =>
          void reportFailure({
            category: 'invoke-rejected',
            source: 'window-appearance:sync',
            detail: String(error),
            cause: error,
          }),
      );
  }, [host, resolvedTheme.colorScheme, resolvedTheme.tokens.appBg, windowChrome.border]);
  // **顶栏的全屏订阅** ✓：首读取事实、再订翻转 ✓——与坞的订阅共享同一份账本 ✓
  // （多订阅者本就支持 ✓）；拒绝走捕获出口 ✓（INV-LOG-6：每条记录可定位 ✓）。
  useEffect(() => {
    let alive = true;
    let unsubscribe: () => void = () => {};
    void (async () => {
      try {
        const port = await resolveFullscreenPort();
        setFullscreen(await port.isFullscreen());
        const off = await port.subscribe((value) => {
          if (alive) setFullscreen(value);
        });
        if (alive) unsubscribe = off;
        else off();
      } catch (error) {
        if (alive) void reportCapture('rejection', error, rejectionSource(error));
      }
    })();
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);
  const demoMessages = useDemoMessages();

  /** 通知面的一条：不带类别的那种，那是成功或提示，失败走 `reportFailure`（那里带类别与诊断 id），不混。 */
  const pushNotice = useCallback((notice: {message: string; tone: NoticeTone}) => {
    noticeStore.push({tone: notice.tone, message: notice.message});
  }, []);

  const syncScroll = workbenchState.preferences.syncScroll;
  /** 编辑器对外的把手：滚动位置归编辑器所有。 */
  const editorHandleRef = useRef<EditorHandle | null>(null);
  /** 预览对外的把手：滚动位置归预览所有。 */
  const previewHandleRef = useRef<PreviewReadings | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  /**
   * 工作台那个元素挂上去：观察器与焦点监听都在那儿。
   * 窄屏由宽度算出：连两个面板的最小宽度都放不下时，一次只显示一个视图（设计 §6）。
   * 判据取自既有的面板下限（两个面板各 360px 加分隔条），不另拍一个断点。
   */
  const attachWorkbench = useCallback(
    (element: HTMLDivElement | null) => {
      /** 观察器接手：读数由它缓存与失效，App 不存读数（测量层 §2.1） */
      paneObservation.attach(element);
      if (!element) return;
      /**
       * 焦点在哪一侧：窄屏时显示那一侧（设计 §6）。
       * 编辑器靠 DOM 焦点（程序性滚动不算），预览靠指针（滚动同步不算）。
       * 焦点是用户的事：它进容器，App 只发操作。
       */
      const onFocusIn = (event: FocusEvent) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest('[data-view=editor]'))
          workbench.dispatch({type: 'layout.focused', view: 'editor'});
      };
      const onPointerDown = (event: PointerEvent) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest('[data-view=html]'))
          workbench.dispatch({type: 'layout.focused', view: 'preview'});
      };
      element.addEventListener('focusin', onFocusIn);
      element.addEventListener('pointerdown', onPointerDown);
    },
    [paneObservation, workbench],
  );
  /** 消息区域：通知列表要知道焦点该落回哪儿，区域由这里给它。 */
  const messageRegionRef = useRef<HTMLDivElement | null>(null);
  const messageRegionId = useId();
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  /** 请编辑器显示第几行：像素由编辑器自己算。 位置只此一处：纵向位置由事实管，这里只发命令。 */
  const placeEditor = (line: number) => {
    editorHandleRef.current?.place(line, 0);
  };

  /** 草稿落盘器：它是主人（计时器自己会写）（工作台模型 §13.1） 建一次就够：端口的回调在调用时读当下的东西。 */
  const drafts = useRef(
    createDraftPersister({
      // 落盘在命令层：调用时取，标上类型断开与命令层的循环推断（工作台模型 §15.4）
      persist: (doc: DocumentRecord): Promise<boolean> => commands.persist(doc),
      schedule: (run, delayMs) => setTimeout(run, delayMs),
      cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    }),
  ).current;

  /** 导入那几个协作对象：一次装配，普通函数，不进容器。平台差异收口在 HostPlatform 内部。 */
  const importServices = useRef(
    host.createImportServices({
      contexts,
      // 打开在命令层：调用时取，两边各只建一次（工作台模型 §15.4）
      open: (doc: DocumentRecord): Promise<OpenResult> => commands.openDocument(doc),
    }),
  ).current;
  /**
   * 命令层：编排出 App 之后住这里，App 只把入口接到按钮与快捷键（工作台模型 §15）
   * 结果端口由 App 实现：通知、错误行、导入结果是界面局部状态，失败上报在平台层（§15.2）
   */
  const commands = useRef(
    createCommands({
      sessions,
      workbench,
      supportsDiskWriteBack: () =>
        host.capabilities(workbench.getState().startup.desktop).supportsDiskWriteBack,
      supportsTrash: () => host.capabilities(workbench.getState().startup.desktop).supportsTrash,
      drafts,
      contexts,
      sourceBytes,
      services: writeBack,
      runFlow,
      results: {
        notice: (notice) => pushNotice(notice),
        actionError: (message) => setActionError(message),
        importResults: (items) => setImportResults(items),
        /** 定位串由 `reportFailureThrough` 按调用栈取，落在命令层里调它的那一行（工作台模型 §15.2）。 */
        failure: (report) => reportFailureThrough(report),
      },
      flows: flowRunner,
      // 视图端口：只有这一个方法，它要编辑器把手（§15.3）
      view: {capturePosition: () => capturePosition()},
      // 文档库的窄端口：存储层不是纯的（§15.4）
      library: {
        save: defaultDocumentStore.saveDocument,
        create: (title) => createDefaultNewDocument(title),
        remove: defaultDocumentStore.deleteDocument,
      },
      imports: {web: importServices.web, native: importServices.native},
      releaseNativeFile: (key) => host.releaseNativeFile(key),
      removeNativeBinding: (id) =>
        workbench.getState().startup.desktop ? host.bindings.remove(id) : Promise.resolve(),
      removeDirectoryGrant: (id) =>
        host.capabilities(workbench.getState().startup.desktop).supportsDirectoryGrants
          ? host.removeDirectoryGrant(id)
          : Promise.resolve(),
      onDocumentSelected: (id) => {
        void bindingCoordinator.ensureDocument(id);
      },
      // **草稿模式里另存的收尾** ✓（`runtime-and-ui.md` §6.3 ✓）：沙盒作废、原文档回退磁盘基线 ✓。
      exitDraftSandbox: async (id) => {
        if (!workbench.getState().draftModes.has(id)) return;
        workbench.dispatch({type: 'draft.exited', id});
        const outcome = await writeBack.syncer.reloadDocument(id);
        if (outcome.kind === 'reloaded')
          pushNotice({tone: 'info', message: AUTO_SYNC_TEXTS.reverted});
      },
      // 预览的窄端口：移出工作台时要它忘掉那一份（§15.3）
      preview: {forget: (id) => runtime.forget(id), clear: () => runtime.clear()},
    }),
  ).current;

  /** **自动同步的失败去重** ✓：连败只报头一次 ✓（规格 §6.1 ✓）。 */
  const autoSyncFailures = useRef(new Set<string>());
  /**
   * **自动同步的排程器** ✓（`runtime-and-ui.md` §6.1 ✓）：编辑落定 3s 防抖写回 ✓。
   *
   * **草稿模式不排程** ✓：沙盒冻结 ✓（引用快照还在 ⇒⇒ 模式还在 ✓）。
   * **组合中推迟** ✓：编辑器把手答 ✓。**失败静默** ✓：连败只报头一次 ✓。
   */
  const autoSync = useRef(
    createAutoSync(
      {
        isBound: (id) => {
          const context = contexts.read(id);
          if (context === undefined) return false;
          const entry = workbench.getState().draftModes.get(id);
          return entry === undefined || entry !== context.file.reference;
        },
        isComposing: () => editorHandleRef.current?.isComposing() ?? false,
        arm: (ms, fire) => {
          const timer = setTimeout(fire, ms);
          return () => clearTimeout(timer);
        },
      },
      async (id) => {
        if (!sessions.documentIds.includes(id)) return;
        // **静默是禁止的** ✓：那一发有任何意外掷出 ⇒⇒ 也按失败走 ✓（连败只报头一次 ✓）——
        // 不然用户看到的就是"不同步、也没提示" ✓。
        let outcome: 'ok' | 'failed';
        try {
          outcome = await commands.autoSyncDocument(sessions.read(id).document);
        } catch (error) {
          outcome = 'failed';
          void reportFailure({category: 'save-failed', detail: String(error), cause: error});
        }
        if (outcome === 'failed') {
          if (!autoSyncFailures.current.has(id)) {
            autoSyncFailures.current.add(id);
            pushNotice({tone: 'warning', message: AUTO_SYNC_TEXTS.failed});
            void reportFailure({category: 'save-failed', detail: 'auto-sync failed: ' + id});
          }
        } else {
          autoSyncFailures.current.delete(id);
        }
      },
    ),
  ).current;

  /** 本地文件绑定持久化、启动/侧栏恢复与聚焦巡检协作对象（`runtime-and-ui.md` §6.2 / §6.6）。 */
  const bindingCoordinator = useRef<BindingCoordinator>(
    createBindingCoordinator({
      isDesktop: () => workbench.getState().startup.desktop,
      contexts,
      store: host.bindings,
      openDocumentIds: () => sessions.documentIds,
      activeDocumentId: () => sessions.activeDocumentId,
      readSession: (id) => {
        if (!sessions.documentIds.includes(id)) return undefined;
        const value = sessions.read(id);
        return {revision: value.document.revision, dirty: value.dirty};
      },
      draftModeReference: (id) => workbench.getState().draftModes.get(id),
      detect: (handle) => host.diskPorts(true).sync.detect(handle),
      reloadDocument: (docId) => writeBack.syncer.reloadDocument(docId),
      flushPendingAutoSync: () => autoSync.flushPending(),
      refreshPreview: (id, active) => {
        runtime.forget(id);
        if (active) {
          const mode = workbench.getState().previewModes.get(id) ?? 'flow';
          runtime.activate(id, mode === 'a4' ? 'preview.a4' : 'preview.flow');
        }
      },
      onNotice: (outcome) => {
        if (outcome === 'reloaded') {
          pushNotice({tone: 'info', message: AUTO_SYNC_TEXTS.pulled});
        } else {
          pushNotice({
            tone: 'warning',
            message: outcome === 'kept' ? AUTO_SYNC_TEXTS.kept : AUTO_SYNC_TEXTS.missing,
          });
        }
      },
      onError: (error) => {
        void reportFailure({
          category: 'native-internal-failed',
          detail: String(error),
          cause: error,
        });
      },
    }),
  ).current;

  /** 桌面端绑定与同步基线落原生账本（路径与摘要不出 Rust，恢复本身不触发回写）。 */
  useEffect(
    () =>
      contexts.onPersist(({context}) => {
        void bindingCoordinator.persistContext(context);
      }),
    [bindingCoordinator, contexts],
  );

  /** 启动就绪且确认桌面宿主后恢复库内全部持久化本地文件关联并清理孤立条目。 */
  useEffect(() => {
    if (!startup.desktop || startup.status !== 'ready') return;
    const ids = workbench.getState().library.map((doc) => doc.id);
    void bindingCoordinator.restoreStartup(ids);
  }, [bindingCoordinator, startup.desktop, startup.status, workbench]);

  useEffect(() => {
    if (!hostCapabilities.supportsNativeOpen) return;
    const onFocus = () => void bindingCoordinator.auditAllOpen();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [bindingCoordinator, hostCapabilities.supportsNativeOpen]);

  /**
   * 输入门限：顶层只有一个，冲突在这里打断用户（总体设计 §4.3.1）
   * 接线在展示层：规则在 `application/input/`，纯的、可单测的。
   * 输入视图：位置同步只认这个视图上的视口变化（`INV-SYNC-7`）
   */
  const gate = useInputGate();
  // 启动：生命周期（引擎起停、落盘器释放）在这里，流程在 `startWorkbench`（工作台模型 §15.9）。
  useEffect(() => {
    // 第一次提交 ✓ ⇒⇒ 这时屏幕上是"正在初始化" ⇒⇒ 打点 `first_commit`（《启动与加载》§2）。
    startupClock.mark('first_commit');
    // 工作台起来了：崩在这一次提交之前的，类别是"起不来"。
    markAppReady();
    try {
      // 起引擎：壳早就在，这里只起 worker，起不来壳仍不在跑。
      runtime.start();
    } catch (error) {
      setActionError('预览启动失败，文档仍可编辑与保存：' + String(error));
      // 引擎起不来：界面说清它起不来。
      setPreviewUnavailable('预览引擎未就绪，请保存文档后重新加载。');
      void reportFailure({category: 'preview-unavailable', detail: String(error), cause: error});
    }
    // 只接端口；结算一次、取消后不再写（`INV-WB-21`）。
    const run = startWorkbench({
      load: defaultDocumentStore.loadDocuments,
      recoveries: async () => (await defaultDocumentStore.getStorageRecoveries()).length,
      dispatch: (operation) => workbench.dispatch(operation),
      open: (record) => sessions.open(record),
      activate: (id) => sessions.activate(id),
      session: defaultWorkspaceSessionPort.read(),
      report: (failure) => void reportFailure(failure),
      // 启动降级警告：横幅之外日志补一条（端口注释 ✓）⇒⇒ 不进通知面 ⇒⇒ 不双报；
      // 原始告警文本仅进控制台 detail，落盘 source 固定为受控机器标识，不泄露文件名。
      warn: (warning) =>
        void reportFailure({
          category: 'storage-degraded',
          detail: warning,
          source: 'workspace:load_warning',
        }),
    });
    return () => {
      run.cancel();
      runtime.stop();
      drafts.dispose();
    };
  }, []);
  /** 启动就绪后持续保存轻量工作区会话快照（多标签、激活文档、各篇预览档位、侧栏展开状态）。 */
  useEffect(() => {
    if (startup.status !== 'ready') return;
    const previewModes: Record<string, 'flow' | 'a4'> = {};
    for (const id of tabs) {
      const mode = workbenchState.previewModes.get(id);
      if (mode === 'flow' || mode === 'a4') previewModes[id] = mode;
    }
    defaultWorkspaceSessionPort.write({
      version: 1,
      openDocumentIds: tabs,
      activeDocumentId: currentDocId || null,
      previewModes,
      sidebarOpen: workbenchState.layout.sidebarOpen,
    });
  }, [
    startup.status,
    tabs,
    currentDocId,
    workbenchState.previewModes,
    workbenchState.layout.sidebarOpen,
  ]);
  const downloadRecovery = async () => {
    try {
      const entries = await defaultDocumentStore.getStorageRecoveries();
      const url = URL.createObjectURL(
        new Blob([defaultDocumentStore.serializeRecoveries({version: 1, entries})], {
          type: 'application/json',
        }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = 'markflow-recovery.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setActionError('恢复备份读取失败，原始数据未改写：' + String(error));
      void reportFailure({category: 'storage-unreadable', detail: String(error), cause: error});
    }
  };
  const clearRecoveries = async () => {
    const confirmed = await confirmPrompt.ask({
      title: CONFIRM_TEXTS.clearRecoveries.title,
      description: CONFIRM_TEXTS.clearRecoveries.description,
      subject: undefined,
      confirmLabel: CONFIRM_TEXTS.clearRecoveries.confirm,
      cancelLabel: CONFIRM_TEXTS.cancel,
    });
    if (!confirmed) return;
    try {
      await defaultDocumentStore.clearStorageRecoveries();
      const remaining = (await defaultDocumentStore.getStorageRecoveries()).length;
      workbench.dispatch({type: 'startup.recoveriesUpdated', recoveryCount: remaining});
      pushNotice({
        tone: 'info',
        message:
          remaining === 0 ? '已清除恢复提示' : '已清除恢复副本，但仍有独立旧版存储记录保留未动',
      });
    } catch (error) {
      setActionError('清除恢复提示失败，原始数据未改写：' + String(error));
      void reportFailure({category: 'storage-write-failed', detail: String(error), cause: error});
    }
  };
  // 通知面：多条并存，后一条不盖掉前一条，各自可关。
  // 三个状态各走各的，不再是"谁先来谁显示"（那正是那条 `||` 短路的病）。
  // 渲染与样式归 `WorkbenchNotices` ✓ App 传事实与命令 ✓（失败上报的分类是接线，留在 App）。
  const notices = (
    <WorkbenchNotices
      waiting={flowState.waiting}
      loadError={loadError}
      actionError={actionError}
      storageWarnings={storageWarnings}
      recoveryCount={recoveryCount}
      onDownloadRecovery={() => {
        reportAsync('storage-unreadable', downloadRecovery());
      }}
      onClearRecoveries={() => {
        reportAsync('storage-write-failed', clearRecoveries());
      }}
    />
  );

  const currentSession = sessions.documentIds.includes(currentDocId)
    ? sessions.read(currentDocId)
    : undefined;
  const currentDoc = currentSession?.document;
  /** 公式模式：派生式，文档自己那份选项（工作台模型 §7） 为什么：真相在文档里，应用另存一份就是第二个家。 */
  const mathMode = currentDoc?.options.mathMode ?? 'mathml';
  const isDirty = currentSession?.dirty ?? false;
  /** 这个文档与磁盘的关系：界面读它派生出来的那一个状态（§8.6），界面不自己判断，各处不各判一遍。 */
  const currentContext = currentDoc ? contexts.read(currentDoc.id) : undefined;
  /**
   * **草稿模式这一位** ✓（`runtime-and-ui.md` §6.3 ✓）：**进入时快照的绑定引用还在** ✓
   * ⇒⇒ 模式还在 ✓ ⇒⇒ 另存换绑即自失效 ✓。
   */
  const draftModeActive =
    draftModeReference !== undefined && draftModeReference === currentContext?.file.reference;
  /**
   * **启动结束的那一刻** ✓ ⇒⇒ 有文档可显示 ⇒⇒ 或者加载结束了（空库、出错都算）⇒⇒ 打 `main_ui` 并报一次 ✓。
   * 量的是**提交** ⇒⇒ 不是像素上屏 ⇒⇒ 两者差一帧左右 ✓；之后再变不再报（钟自己只报一次）✓。
   */
  const startupDone = currentDoc !== undefined || startup.status !== 'loading';
  useEffect(() => {
    if (startupDone) startupClock.report((event) => void reportEvent(event));
  }, [startupDone]);
  const syncStatus = syncStatusOf(currentContext, currentDoc?.revision ?? 0);
  /**
   * 顶栏那个控件的形状：可用性是派生出来的，界面不自己判（§8.6）。
   * 三种关联状态：三个形状，关联状态来自读判断，不是写失败推出来的（§8.2）。
   * Web 端整组灰掉：那里永远选不到新目标，另存为也不在那个菜单里（§8.2）。
   */
  const saveView = saveControlView(
    bindingState(currentContext),
    hostCapabilities.supportsDiskWriteBack,
  );
  const kind = previewMode === 'a4' ? 'preview.a4' : 'preview.flow';
  const previewView: PreviewView = derivePreviewView(
    preview,
    {
      documentId: currentDocId,
      kind,
      configStale: currentDoc !== undefined && !runtime.isConfigCurrent(currentDoc),
    },
    previewUnavailable,
  );
  /** 编辑器当前 md 的内容身份：全文 SHA-256。 为什么 memo：全文哈希不便宜，md 变了才算一次，滚动时命中缓存。 */
  const editorContentHash = useMemo(
    () => (currentDoc ? markdownSha256(currentDoc.markdown) : ''),
    [currentDoc?.markdown],
  );
  /**
   * 基线成立没有：两侧看的是同一份内容。
   * 怎么判：比内容身份，预览那份产物依据的 md，与编辑器当前 md 同一份。
   * 为什么不能只看 state：编辑之后、产物切换之前还有一帧，那时 state 仍是 ready 而内容已经变了。
   */
  const previewContentSynced = () =>
    previewView.state === 'ready' && previewView.mdHash === editorContentHash;

  /**
   * **渲染时的瞬时披露** ✓：横幅不进文档 html ✓ ⇒⇒ 消息区报一次头 ✓（2026-12-23 设计 ✓）。
   * **签名去重** ✓：同一批诊断只报一次 ✓（打字连发不刷屏 ✓——与 resourceSignatures 同一口径 ✓）。
   */
  const diagnosticsSignature = (previewView.rendered?.diagnostics ?? [])
    .map((d) => d.nodeId + ':' + d.message)
    .join('|');
  const [reportedDiagnosticsSignature, setReportedDiagnosticsSignature] = useState('');
  useEffect(() => {
    if (!diagnosticsSignature || diagnosticsSignature === reportedDiagnosticsSignature) return;
    setReportedDiagnosticsSignature(diagnosticsSignature);
    const count = previewView.rendered?.diagnostics?.length ?? 0;
    pushNotice({tone: 'warning', message: `本文档有 ${count} 处内容兼容性提示，详见状态栏`});
  }, [diagnosticsSignature, reportedDiagnosticsSignature, previewView, pushNotice]);

  // 草稿落盘那一个入口：它自己自动发生，与写回不接成一个流程（§6.1）。
  // 主人是落盘器，计时与快照都在它那儿（工作台模型 §13.1）
  const queueSave = (doc: DocumentRecord) => {
    drafts.queue(doc);
  };
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (drafts.hasPending() || sessions.documentIds.some((id) => sessions.read(id).dirty)) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, []);

  /** 记下读者的位置：稳定的操作，协作对象建一次也能用它。 当前文档读会话，不读渲染里的那份。 */
  const capturePosition = useCallback(() => {
    const id = sessions.activeDocumentId;
    if (!id || !sessions.documentIds.includes(id)) return;
    const old = sessions.read(id).position,
      selection = editorHandleRef.current?.selection();
    /**
     * 会话只留选择与横向滚动：纵向位置由事实管。
     * 预览自己的位置不在这儿写：它的写入点只有"同步关着时的滚动"，在这儿写，同步开着时也会写，写进去的是编辑器带过来的位置，读者自己的位置就被覆盖了。
     */
    sessions.setPosition(id, {
      ...old,
      selectionStart: selection?.start ?? old.selectionStart,
      selectionEnd: selection?.end ?? old.selectionEnd,
      editorScrollLeft: editorHandleRef.current?.scrollLeft() ?? old.editorScrollLeft,
    });
  }, [sessions]);
  useEffect(() => {
    /**
     * 引擎不在：运行时自己什么都不做，那句话由"引擎起不来"那一项说（文档状态 D-e）
     * 依赖一个顺序：挂载 effect（`runtime.start()`）声明在这条之前，同一次提交里先跑，StrictMode 也是先清完再按声明顺序重跑，所以激活不会早于起引擎，这是 React 保证的顺序。
     */
    if (!currentDoc) return;
    /** 激活失败：运行时自己报；正文编辑经 V1 防抖与 IME 门控合并，切 Tab/模式/配置立即提交（§8H P1）。 */
    runtime.scheduleActivation(currentDoc.id, kind);
    /**
     * 视口与显隐关联内容同步。
     * 为什么：宽度变了、大纲展开了、面板显隐了，同一份内容的映射变了，那是内容同步的事，由这里重做。
     * 位置同步不在这条线上：它只关联内容同步，视口与显隐不产生位置同步。
     */
  }, [
    currentDocId,
    currentDoc?.revision,
    kind,
    // 壳是稳的：列在这里只为依赖写全，它不会变。
    runtime,
    tabs.join('|'),
    // 视口与显隐：它们改变内容同步要重做的理由。
    contentMaxWidth,
    workbenchState.layout.sidebarOpen,
    layout.editorChosen,
    layout.previewChosen,
    softWrap,
  ]);
  useLayoutEffect(() => {
    if (!currentDoc) return;
    const position = sessions.read(currentDoc.id).position,
      editor = editorHandleRef.current;
    /** 纵向位置不在这里恢复：事实管它（`INV-SYNC-1`） 编辑器重新出现时：事实按自己的行与像素放它（`INV-SYNC-13`） */
    if (editor) {
      // 选区经编辑命令放回、不抢焦点：App 不拿 textarea（CM6 迁移第 1 步）
      editor.restoreSelection({start: position.selectionStart, end: position.selectionEnd});
      // 横向滚动经编辑器读数放回：App 不碰 textarea 的滚动（测量层 L4，`INV-WB-10`）
      editor.placeScrollLeft(position.editorScrollLeft);
    }
  }, [
    currentDocId,
    layout.editorChosen,
    softWrap,
    contentMaxWidth,
    workbenchState.layout.sidebarOpen,
    layout.previewChosen,
  ]);
  /**
   * 当前文档的派生信息：大纲与行数一处算、一处存，按修订 memo。
   * 为什么不在这里各算各的：大纲要解析整篇 markdown，滚动事件可达 60Hz，每帧算一次就是每帧解析一次。
   */
  const derived = useDocumentDerived(currentDoc?.markdown);
  const totalLines = derived.totalLines;
  /**
   * 同步关着时预览待在自己的地方：那个地方按文档存。
   * 为什么不用行：同步关着时没有事实管它。
   * 只在预览被重建时还原：还活着就不动它。
   * 为什么：存档靠 scroll 事件更新（异步），预览还活着时拿存档覆盖，会把读者刚滚的那一段写回旧值，实测：写完 scrollTop 立刻改内容，10 次里 4 次被写回加 400 之前的存档（未改动的 HEAD 上同样红），活着时浏览器自己就保持着位置，再写一次是白写，而且是错的。
   * 怎么认"被重建"：预览是条件渲染，隐藏即卸载、重开换新节点；换 flow/A4 也换，那是预览自己的事，归 `usePreviewPlacement`
   */
  const restorePreviewTop = () => {
    if (!currentDoc) return undefined;
    // 同步开着：不放，它跟着编辑器走。
    if (syncScroll) return undefined;
    return sessions.read(currentDoc.id).position.previewScrollTop;
  };
  /**
   * 预览自己的位置：滚动时就记，同步关着时它保留自己的滚动位置（设计 §4.3.9）
   * 为什么不能等切面板才记：位置变化的时刻就是滚动，只在离散时刻记，存档与读者当前位置脱节，一恢复就丢位置。
   */
  const rememberPreviewScroll = () => {
    if (!currentDoc || syncScroll) return;
    // 预览自己的滚动位置经预览读数拿：App 不读预览的 scrollTop（测量层 L3，`INV-WB-10`）
    const top = previewHandleRef.current?.scrollTop();
    if (top === null || top === undefined) return;
    const saved = sessions.read(currentDoc.id).position;
    sessions.setPosition(currentDoc.id, {...saved, previewScrollTop: top});
  };
  /**
   * 大纲当前章节：由**编辑器视口顶行**派生（设计 §4.3.8 的锚点 2027-01-02 由视口中心改为顶行）⇒⇒
   * 导航本来就居顶 ⇒⇒ 高亮与落位同锚 ⇒⇒ 点谁亮谁 ✓ 短章节不再在中心锚下抖动 ✓；
   * 章节取顶行源位置之前最近的那个标题：文首无标题区域不假指向第一章。
   */
  const chapterIdOf = (line: number): string | null => {
    if (!currentDoc) return null;
    const outline = derived.outline;
    /** 没有标题在它之前：没有章节，不假指向第一章（设计 §4.3.8） */
    const heading = [...outline].reverse().find((value) => value.line <= line);
    return heading?.id ?? null;
  };
  /**
   * 位置同步的唯一事实：每份文档一份，视图只通知，事实自己测量。
   * 测量与落位都是注入的：事实因此不碰 DOM，可单测。
   * 谁也不写事实：视图只说"我变了"，事实自己量。
   */
  /** 测量与放置的端口：每次渲染一份，读的是当下的文档与派生信息。 为什么不是建一次就够：端口闭包读的是上一份文档，切 Tab 后位置错。 */
  const syncPorts: ViewSyncPorts = {
    /** 当前是哪份文档：端口答。 为什么不是事件：事件可以忘派，端口问不到就没有（`INV-SYNC-1`） */
    currentDocId: () => currentDocId || null,
    measureEditor: () => {
      /** 编辑器没挂载：没有视口可量，事实不因此被改写。 为什么不能给文首：那一栏不在场，它的位置不是事实。 */
      const editor = editorHandleRef.current?.measure();
      if (!editor) return null;
      return {line: editor.line, pixel: editor.pixel, chapter: chapterIdOf(editor.line)};
    },
    /** 视口顶在哪一块由预览自己量：经预览读数拿，App 不再自己重算块（测量层 L3，`INV-WB-10`） */
    measurePreview: () => (currentDoc ? (previewHandleRef.current?.blockAtTop() ?? null) : null),
    /** 某一行属于哪一章：编辑器不在场时位置同步靠它算大纲的当前标题，与编辑器那条用同一个映射。 */
    chapterAt: chapterIdOf,
    placeEditor: (line: number, pixel: number) => editorHandleRef.current?.place(line, pixel),
    alignPreview: (line: number) => {
      const handle = previewHandleRef.current;
      if (!handle) return false;
      /** 对不齐由预览自己说：量不出块它报否，欠着，下一次再试（`INV-SYNC-17`） 为什么不在这儿再量一遍：预览落位时本来就要量块。 */
      return handle.align(line);
    },
  };
  /** 位置同步的引擎：事实 ＋ 帧末结算。 端口留在应用：它们读应用的手势与派生信息。 */
  const {viewSync, scheduleSettle, currentChapter, subscribeChapter} = usePositionSync({
    ports: syncPorts,
    /** 当前是哪份文档：从会话读。 为什么不是传值：帧末结算在 rAF 里跑，值会被捕获，切 Tab 后结算到旧文档。 */
    currentDocId: () => sessions.activeDocumentId ?? '',
    gate,
  });
  /** 当前章节：从事实读（`INV-SYNC-9`） 为什么是派生：章节归事实，应用只读它，订阅只是重渲染的信号，章节本身是读数。 */
  const activeHeadingId = useSyncExternalStore(subscribeChapter, currentChapter, currentChapter);
  /** 位置同步的视图事件：用户一侧的动作。 */
  const positionEvents = usePositionEvents({
    sync: {viewSync, scheduleSettle},
    gate,
    contentSynced: previewContentSynced,
  });
  /** 位置同步的程序侧触发：内容同步成立、文档切换、同步开关。 端口与门限留在应用：它们读应用的手势与派生信息。 */
  usePositionTriggers({
    sync: {viewSync, scheduleSettle},
    doc: {id: currentDocId, loaded: Boolean(currentDoc)},
    preview: {
      view: previewView,
      contentSynced: previewContentSynced(),
      container: () => previewContainerRef.current,
      shown: layout.previewChosen,
    },
    syncScroll,
    kind,
  });

  useEffect(() => {
    if (currentDoc) {
    }
  }, [currentDocId, currentDoc?.id]);

  const applyDocument = (doc: DocumentRecord, options?: {recordUndo?: boolean}) => {
    sessions.update(doc, options);
    /** 库里放每份文档"当前那一份"：侧栏因此与今天一致，存盘失败时草稿只剩这一份，它不能丢，已打开的那份由会话派生覆盖，这一写是为关掉之后留的。 */
    workbench.dispatch({type: 'library.stored', doc});
    queueSave(doc);
    /** **自动同步的排程点只有这一个** ✓：打字、撤销、样式改动都从这里过 ✓（§6.1 ✓）。 */
    autoSync.schedule(doc.id);
  };

  /**
   * **草稿模式的 toggle** ✓（`runtime-and-ui.md` §6.3 ✓）：
   * 进入无确认（非破坏 ✓）；恢复时干净直接取磁盘 ✓，有草稿先一次确认 ✓（丢弃是破坏性的 ✓）⇒⇒
   * 取磁盘走 `reloadDocument`（与聚焦拉入同一扇门 ✓）。
   */
  const handleToggleDraftMode = async () => {
    if (!currentDoc) return;
    const context = contexts.read(currentDoc.id);
    if (context === undefined) return;
    if (!draftModeActive) {
      workbench.dispatch({
        type: 'draft.entered',
        id: currentDoc.id,
        reference: context.file.reference,
      });
      return;
    }
    if (sessions.read(currentDoc.id).dirty) {
      const proceed = await confirmPrompt.ask({
        title: CONFIRM_TEXTS.draftRestore.title,
        description: CONFIRM_TEXTS.draftRestore.description,
        subject: undefined,
        confirmLabel: CONFIRM_TEXTS.draftRestore.confirm,
        cancelLabel: CONFIRM_TEXTS.cancel,
      });
      if (!proceed) return;
    }
    workbench.dispatch({type: 'draft.exited', id: currentDoc.id});
    const outcome = await writeBack.syncer.reloadDocument(currentDoc.id);
    if (outcome.kind === 'reloaded') pushNotice({tone: 'info', message: AUTO_SYNC_TEXTS.pulled});
  };
  const handleMarkdownChange = useCallback(
    (markdown: string) => {
      if (!currentDoc) return;
      if (markdown.length > DOCUMENT_MARKDOWN_MAX) {
        setActionError(messageText('input-too-large', {limitChars: DOCUMENT_MARKDOWN_MAX}));
        void reportFailure({category: 'input-too-large'});
        return;
      }
      const doc = {...currentDoc, revision: currentDoc.revision + 1, markdown};
      const title = deriveDocumentTitle(markdown);
      if (title) doc.meta = {...doc.meta, title};
      /** 编辑就是编辑器上的输入：事实要知道内容变了（`INV-SYNC-15`） 内容一变：预览那份产物就不再是当前内容，事实据此不再认它。 */
      viewSync.dispatch({type: 'edited'});
      applyDocument(doc);
    },
    [currentDoc],
  );
  const history = (direction: 'undo' | 'redo') => {
    if (!currentDoc) return;
    if (sessions[direction](currentDoc.id)) {
      const doc = sessions.read(currentDoc.id).document;
      workbench.dispatch({type: 'library.stored', doc});
      queueSave(doc);
    }
  };
  const handleUndo = () => history('undo');
  const handleRedo = () => history('redo');

  const handleInsertText = useCallback(
    (before: string, after: string = '', defaultText: string = '') => {
      const selection = editorHandleRef.current?.selection();
      if (!selection || !currentDoc) return;

      const {start, end} = selection;
      // **插入的规则只有一处** ✓ ⇒⇒ 与快捷键共用它 ✓ ⇒⇒⇒④
      const insertion = insertAtSelection(
        currentDoc.markdown,
        start,
        end,
        before,
        after,
        defaultText,
      );

      handleMarkdownChange(insertion.text);

      // 等这次修订渲染进编辑器再放光标：放早了会被新值覆盖
      setTimeout(() => editorHandleRef.current?.caretAt(insertion.cursor), 0);
    },
    [currentDoc, handleMarkdownChange],
  );

  /**
   * **全局快捷键** ✓（规格：`docs/specs/global-shortcuts.md` ✓）：S/Q/F/F11 由注册表分发 ✓
   * App 只提供"命中后做什么"（INV-SHORT-4 ✓）；键的匹配、模态谓词与相位都归注册表 ✓。
   * 平台与模态是调用时的事实 ✓（INV-WB-20 ✓）：分发器每帧拿当轮上下文 ✓。
   */
  useGlobalShortcuts(
    {
      find: () => {
        // **只翻开关** ✓：读当下的会话 ✓ 已输入的查询与大小写开关原样保留 ✓。
        setFindQuery({...getFindQuery(), open: true});
      },
      save: () => {
        reportAsync('save-failed', commands.shortcutSave());
      },
      quit: () => {
        reportAsync(
          'app-internal-failed',
          windowChromeActions().then((actions) => actions.close()),
        );
      },
      fullscreen: () => {
        // **按当下事实翻** ✓：读事实而非本地期望 ✓（Web 端浏览器可原生退出 ✓）。
        void toggleFullscreen();
      },
      'exit-fullscreen': () => {
        // **Esc 退出门** ✓（2027-01-02 ✓）：toggleFullscreen 幂等 ✓（已退出时 exit 落空 ✓）。
        void toggleFullscreen();
      },
    },
    {
      // **宿主是调用时的事实** ✓（INV-WB-20 ✓）：键位集按它各归各 ✓
      // （Web = F11 ✓ macOS 桌面 = Ctrl+Cmd+F ✓ Windows/Linux 桌面 = F11 ✓）。
      host: startup.desktop ? (isMacRuntime() ? 'desktop-mac' : 'desktop-other') : 'web',
      exportModalOpen,
      hasDocument: currentDoc !== undefined,
      fullscreen,
    },
  );

  /**
   * 打开（本机）的对话框：选文件是平台的事，留在 App，选完交给命令层（工作台模型 §15.5），与原生拖放汇到同一个入口 `commands.openNative`，命令层不知道文件是选来的还是拖进来的。
   */
  const handleOpenNative = async () => {
    if (importBusy) return;
    let files: HostNativeSelection[] | undefined;
    try {
      files = await host.selectNativeOpen();
    } catch (error) {
      // 对话框打不开：按机器码说那句话，不是"有个操作没能完成"（§9）。
      setImportResults([
        {
          name: '打开',
          status: 'failed',
          message: error instanceof Error ? error.message : String(error),
        },
      ]);
      void reportFailure({category: 'import-rejected', detail: String(error), cause: error});
      return;
    }
    // 用户没选：什么都不做，不是失败（§9）。
    if (!files || !files.length) return;
    await commands.openNative(files);
  };
  /** 宿主运行形态探测与桌面本机图形适配器装配：由 HostPlatform 统一承接，结果入工作台容器。 */
  useEffect(() => {
    reportAsync(
      'app-internal-failed',
      host.detectDesktop().then(async (value) => {
        workbench.dispatch({type: 'startup.environment', desktop: value});
        if (!value) return;
        const installed = await host.installNativeDiagrams();
        if (!installed) return;
        const activeId = sessions.activeDocumentId;
        if (!activeId) return;
        runtime.forget(activeId);
        const mode = workbench.getState().previewModes.get(activeId) ?? 'flow';
        runtime.activate(activeId, mode === 'a4' ? 'preview.a4' : 'preview.flow');
      }),
    );
  }, [host, runtime, sessions, workbench]);
  /**
   * Web 端目录授权的启动恢复 ✓（增补"Web 端目录授权" ✓，2026-12-16）：历史授权里权限仍在的
   * 直接激活 ⇒⇒ 免一次手势 ✓；权限回落的留存不激活 ⇒⇒ 状态栏入口再现 ✓。
   */
  useEffect(() => {
    if (!hostCapabilities.supportsDirectoryGrants) return;
    reportAsync('app-internal-failed', host.restoreDirectoryGrants());
  }, [hostCapabilities.supportsDirectoryGrants, host]);
  /** 启动就绪后裁剪不再属于当前文档库的 Web 目录授权孤儿记录，避免 IndexedDB 持续堆积。 */
  useEffect(() => {
    if (!hostCapabilities.supportsDirectoryGrants || startup.status !== 'ready') return;
    const ids = workbench.getState().library.map((doc) => doc.id);
    reportAsync('app-internal-failed', host.pruneDirectoryGrants(ids));
  }, [hostCapabilities.supportsDirectoryGrants, startup.status, host, workbench]);
  /**
   * **授权后的换集重跑** ✓（增补"Web 端目录授权" ✓，2026-12-16）：授权成功 ⇒⇒ 资产集换键换集
   * ⇒⇒ forget 删渲染配置版本 ⇒⇒ cacheKey 变 ⇒⇒ 不命中缓存 ⇒⇒ finalize 现取新集合重解析 ✓。
   * 按钮与拖拽两个入口共用这一段 ✓。
   */
  const applyGrant = (docId: string) => {
    runtime.forget(docId);
    runtime.activate(docId, previewMode === 'a4' ? 'preview.a4' : 'preview.flow');
  };
  const grantDirectory = async () => {
    if (!currentDoc) return;
    const docId = currentDoc.id;
    if (await host.pickDirectoryGrant(docId)) applyGrant(docId);
  };
  /**
   * **文件夹拖进预览 = 授权** ✓（增补 2026-12-16）：比点按钮顺手 ✓ ⇒⇒ 仅在支持目录拖拽的宿主生效；
   * `getAsFileSystemHandle` 缺席时条目被跳过 ✓；没文档就没得授 ✓。
   */
  /** 预览列内才拦 ✓（2026-12-17 改委托）：挂在分页容器上 ⇒⇒ 靠 `[data-view=html]` 判落点 ⇒⇒ 别处保持浏览器默认 ✓。 */
  const insidePreviewDrop = (event: React.DragEvent): boolean =>
    event.target instanceof Element && event.target.closest('[data-view=html]') != null;
  const dragOverPreview: React.DragEventHandler = (event) => {
    // 拦下 dragover 才允许后续 drop ✓。
    if (hostCapabilities.supportsDirectoryDrop && currentDoc && insidePreviewDrop(event))
      event.preventDefault();
  };
  const dropDirectory: React.DragEventHandler = (event) => {
    if (!hostCapabilities.supportsDirectoryDrop || !currentDoc || !insidePreviewDrop(event)) return;
    event.preventDefault();
    const docId = currentDoc.id;
    void reportAsync(
      'app-internal-failed',
      (async () => {
        if (await host.adoptDroppedDirectory(event.nativeEvent, docId)) applyGrant(docId);
      })(),
    );
  };
  useEffect(() => {
    if (!hostCapabilities.supportsNativeDrop) return;
    const opener = importServices.nativeOpener;
    if (!opener) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      const unlisten = await host.listenNativeDrop((files) => {
        reportAsync('import-rejected', commands.openNative(files));
      });
      if (cancelled) {
        unlisten();
        return;
      }
      stop = unlisten;
    })().catch((error) => {
      // 自己接住：不留一个没人管的拒绝，那一条拒绝曾让日志只说"出了个拒绝"，报出来并说清在哪儿，拖放监听没注册上这件事日志里看得见，不用再开控制台找那一行。
      void reportFailure({
        category: 'rejection',
        detail: String(error),
        cause: error,
        source: hereSource(),
      });
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [hostCapabilities.supportsNativeDrop, host]);
  // 导入的忙碌与结果：进右下消息区（设计 §3）。
  const importMessage = importBusy ? (
    <MessageCard body="正在读取、校验并导入文件…" role="status" />
  ) : importResults.length > 0 ? (
    <ImportResultNotice
      key={importResultBatch.id}
      items={importResults}
      leaving={importResultBatch.leaving}
      /** 停留资格是这一批的性质：主人算，组件不自己算。 有失败就不自己走：等人处理。 */
      autoHideMs={importResultsAutoHide(importResults) ? NOTICE_AUTO_HIDE_MS : undefined}
      onHide={() =>
        setImportResultBatch((current) =>
          current.id === importResultBatch.id ? {...current, leaving: true} : current,
        )
      }
      onClose={() =>
        setImportResultBatch((current) =>
          current.id === importResultBatch.id
            ? {id: current.id + 1, items: [], leaving: false}
            : current,
        )
      }
    />
  ) : null;
  // 消息区：两种界面状态共用一处，通知与导入结果始终在同一个区域里。
  // `tabIndex={-1}`，消息都收走后，焦点有个落点（设计 §9）。
  // 生命周期适配器通过最近的消息区域恢复焦点，不从按钮点击后的焦点反推区域。
  const messageRegion = (
    <MessageViewport
      id={messageRegionId}
      elementRef={messageRegionRef}
      colorScheme={isDark ? 'dark' : 'light'}
    >
      {demoMessages.demos.map((demo) => (
        <DemoMessageView
          key={demo.id}
          demo={demo}
          onDismiss={demoMessages.dismiss}
          onExited={demoMessages.remove}
        />
      ))}
      <NoticeList />
      {importMessage}
    </MessageViewport>
  );

  const handleScrollToHeading = (headingId: string, line?: number) => {
    if (!currentDoc) return;
    const target = line ?? derived.outline.find((value) => value.id === headingId)?.line;
    if (!target) return;
    placeEditor(target);
    /**
     * 显式导航：目标是一个具体的块，不是"对齐到编辑器那侧"，预览还没就绪，先记下这个位置，就绪后落在它上面。
     * 大纲只写编辑器：预览由链的下一跳跟上，不会一对二，下一跳的落点取编辑器写完之后的当前视口位置。
     */
    /** 导航是命令：不是同步，大纲不写事实，但编辑器确实动了，事实要重新量，下一跳才跟得上。 */
    /** 编辑器被隐藏时：没有视口可量，带上标题的行，事实与预览落到它。 */
    positionEvents.navigated(target);
  };
  const handleEditorGeometryChange = positionEvents.onEditorGeometryChange;
  const handleEditorScroll = () => {
    positionEvents.onEditorScroll();
    // **仅编辑时的坞比例** ✓（INV-DOCK-2 ✓）：预览隐藏 ⇒⇒ 行比 = 事实行 ÷ 总行数 ✓
    // 双栏时不写 ✓——编辑滚动是同步的回声 ✓ 比例归预览面管 ✓ 两面互不覆盖 ✓。
    if (currentDoc && !layout.previewShown) {
      const {line} = viewSync.truth(currentDoc.id);
      setDockRatio(totalLines > 0 ? line / totalLines : 0);
    }
  };
  // **换文档比例归零** ✓（INV-DOCK-2 ✓）：新文档从顶部开始 ✓ 不带着上一份的百分比 ✓。
  useEffect(() => {
    setDockRatio(0);
  }, [currentDocId]);

  /** 预览滚了：先记下自己的位置，再交给位置同步。 为什么是这个顺序：位置变化的时刻就是滚动，准入与否都算数，与原来一致。 */
  const handlePreviewScroll = () => {
    rememberPreviewScroll();
    positionEvents.onPreviewScroll();
    // **工具坞的比例** ✓（INV-DOCK-2 ✓、INV-WB-10 ✓）：量法在测量层 ✓ 上层只拿比值 ✓。
    const preview = previewContainerRef.current;
    if (preview) setDockRatio(previewScrollRatio(preview));
  };
  /**
   * 事实给预览的那一行：排版变了预览自己按它放回。
   * 同步关着时给不出：预览待在自己的地方，不由事实管。
   * 为什么由预览自己放：应用放在输入视图上，输入视图被清掉，读者刚点进预览、刚滚了一下，那一下就没了。
   */
  const previewFact = () => {
    if (!syncScroll || !currentDoc) return undefined;
    return {line: viewSync.truth(currentDoc.id).line};
  };
  const changePreviewMode = (mode: 'flow' | 'a4') => {
    capturePosition();
    if (currentDoc) workbench.dispatch({type: 'mode.set', id: currentDoc.id, mode});
  };

  /** 公式模式：发一个纯操作。 为什么：规则在应用层，App 不自己拼文档（§10.3） */
  const handleMathModeToggle = (mode: 'mathml' | 'svg') => {
    if (!currentDoc) return;
    const updated = withMathMode(currentDoc, mode);
    // 没变就是没变：不用写回去。
    if (updated === currentDoc) return;
    applyDocument(updated);
  };

  /** 纸张尺寸：改的是当前文档的主题，预览与导出用同一张纸（设计 §7）。 */
  const handlePaperSizeChange = (size: PaperSize) => {
    if (!currentDoc) return;
    const updated = withPaperSize(currentDoc, size);
    if (updated === currentDoc) return;
    applyDocument(updated);
  };

  /** 图片质量：发一个纯操作。 */
  const handleImageQualityChange = (quality: number) => {
    if (!currentDoc) return;
    const updated = withImageQuality(currentDoc, quality);
    if (updated === currentDoc) return;
    applyDocument(updated);
  };

  /** 文档呈现样式（浅色纸面 / 代码块 / Mermaid）：归属文档且不污染文字撤销栈（§8A D2 / §8H P5）。 */
  const handlePaperThemeChange = (paperTheme: PaperThemeId) => {
    if (!currentDoc) return;
    const updated = withPaperTheme(currentDoc, paperTheme);
    if (updated === currentDoc) return;
    applyDocument(updated, {recordUndo: false});
  };

  const handleCodeThemeChange = (codeTheme: CodeThemeId) => {
    if (!currentDoc) return;
    const updated = withCodeTheme(currentDoc, codeTheme);
    if (updated === currentDoc) return;
    applyDocument(updated, {recordUndo: false});
  };

  const handleFormulaThemeChange = (formulaTheme: FormulaThemeId) => {
    if (!currentDoc) return;
    const updated = withFormulaTheme(currentDoc, formulaTheme);
    if (updated === currentDoc) return;
    applyDocument(updated, {recordUndo: false});
  };

  const handleDiagramThemeChange = (diagramTheme: DiagramThemeId) => {
    if (!currentDoc) return;
    const updated = withDiagramTheme(currentDoc, diagramTheme);
    if (updated === currentDoc) return;
    applyDocument(updated, {recordUndo: false});
  };

  /** 三个开关只发操作：规则在应用层，App 不自己判断（工作台模型 §10.3） */
  const handleToggle = (pane: 'sidebar' | 'editor' | 'preview') => {
    capturePosition();
    workbench.dispatch({type: 'layout.toggled', pane, narrow: paneReading.narrow});
    // **切到仅编辑时比例立即跟上** ✓（INV-DOCK-2 ✓）：读派发后的同步事实 ✓ 不等第一次滚动 ✓。
    const after = layoutView(workbench.getState().layout, paneReading.narrow);
    if (currentDoc && !after.previewShown) {
      const {line} = viewSync.truth(currentDoc.id);
      setDockRatio(totalLines > 0 ? line / totalLines : 0);
    }
  };
  const handleToggleSidebar = () => handleToggle('sidebar');
  const handleToggleEditor = () => handleToggle('editor');
  const handleTogglePreview = () => {
    /**
     * 预览的位置不单独记：它由编辑器那侧的行决定，显示时按同一源行对齐，不还原"隐藏那一刻的像素"。
     * 为什么不还原那一份像素：隐藏期间宽度会变，同一像素已是另一块，还原它就等于拿旧位置当新位置。
     */
    handleToggle('preview');
  };

  /** 左栏只接一次：空工作区与有文档两屏共用这一份。 */
  const sidebar = (
    <Sidebar
      documents={documents}
      currentDocId={currentDoc ? currentDocId : ''}
      onSelectDoc={commands.selectDocument}
      onCreateDoc={() => void commands.createDocument()}
      onDeleteDoc={(id) => void commands.deleteDocument(id)}
      onImportFiles={(files) => {
        reportAsync('import-rejected', commands.importFiles(files));
      }}
      {...(hostCapabilities.supportsNativeOpen
        ? {
            onOpenNative: () => {
              reportAsync('document-open-failed', handleOpenNative());
            },
          }
        : {})}
      importBusy={importBusy}
      onScrollToHeading={currentDoc ? handleScrollToHeading : () => {}}
      currentMarkdown={currentDoc?.markdown ?? ''}
      {...(currentDoc ? {activeHeadingId} : {})}
      {...(currentDoc && layout.visibleCount > 1 ? {onToggleCollapse: handleToggleSidebar} : {})}
      uiTypographyKey={uiTypographyKey}
    />
  );

  /**
   * 没有打开的文档时的那一屏：外壳与有文档时不同，单独一个组件（工作台模型 §15.8），所有 hook 都在上面调过了，这里提前返回不碰 hook 的次序。
   */
  if (!currentDoc)
    return (
      <WorkbenchEmpty
        notices={notices}
        messageRegion={messageRegion}
        sidebar={sidebar}
        loading={startup.status === 'loading'}
        onCreate={() => void commands.createDocument()}
        chrome={windowChrome}
        splitRatio={defaultPreferencesPort.readSplitRatio()}
      />
    );

  /** tab 条与查找条一体 ✓：`TabStripDock` 给锚 ✓ 查找条自停靠 ✓（App 不写定位样式 ✓）。 */
  const tabBar = (
    <TabStripDock
      tabBar={
        <DocumentTabs
          tabs={tabs.map((id) => {
            const value = sessions.read(id);
            return {id, title: value.document.meta.title, dirty: value.dirty};
          })}
          activeId={currentDocId}
          onActivate={commands.selectDocument}
          onClose={(id) => {
            reportAsync('app-internal-failed', commands.closeTab(id));
          }}
        />
      }
      dock={<FindBar value={currentDoc.markdown} handle={editorHandleRef} />}
    />
  );

  const topBar = (
    <TopBar
      layout={layout}
      onToggleSidebar={handleToggleSidebar}
      onToggleEditor={handleToggleEditor}
      onTogglePreview={handleTogglePreview}
      softWrap={softWrap}
      onSoftWrapChange={(value) => {
        capturePosition();
        workbench.dispatch({type: 'preference.softWrap', value});
        defaultPreferencesPort.writeSoftWrap(value);
      }}
      maxWidth={contentMaxWidth}
      onMaxWidthChange={(value) => {
        capturePosition();
        workbench.dispatch({type: 'preference.contentMaxWidth', value});
        defaultPreferencesPort.writeContentMaxWidth(value);
      }}
      paperSize={currentDoc.theme.paperSize}
      onPaperSizeChange={handlePaperSizeChange}
      imageQuality={currentDoc?.options.imageQuality ?? IMAGE_QUALITY_DEFAULT}
      onImageQualityChange={handleImageQualityChange}
      paperTheme={currentDoc.theme.paperTheme}
      codeTheme={currentDoc.theme.codeTheme}
      formulaTheme={currentDoc.theme.formulaTheme}
      diagramTheme={currentDoc.theme.diagramTheme}
      onPaperThemeChange={handlePaperThemeChange}
      onCodeThemeChange={handleCodeThemeChange}
      onFormulaThemeChange={handleFormulaThemeChange}
      onDiagramThemeChange={handleDiagramThemeChange}
      settingsRequest={settingsRequest}
      themePreference={themePreference}
      resolvedColorScheme={resolvedTheme.colorScheme}
      availableThemes={defaultThemeRegistry.list()}
      onThemeChange={(nextTheme) => {
        workbench.dispatch({type: 'preference.theme', value: nextTheme});
        defaultPreferencesPort.writeTheme(nextTheme);
      }}
      editorThemePreference={editorThemePreference}
      availableEditorThemes={defaultEditorThemeRegistry.list()}
      resolvedEditorTheme={resolvedEditorTheme}
      onEditorThemeChange={(nextEditorTheme) => {
        workbench.dispatch({type: 'preference.editorTheme', value: nextEditorTheme});
        defaultPreferencesPort.writeEditorTheme(nextEditorTheme);
      }}
      typography={typography}
      onTypographyChange={(nextTypography) => {
        if (JSON.stringify(nextTypography.editor) !== editorTypographyKey) {
          capturePosition();
        }
        workbench.dispatch({type: 'preference.typography', value: nextTypography});
        defaultPreferencesPort.writeTypography(nextTypography);
      }}
      loadSystemFonts={host.listSystemFonts}
      isDirty={isDirty}
      saveView={saveView}
      onWriteBack={() => reportAsync('save-failed', commands.writeBack())}
      onSaveAs={() => reportAsync('save-failed', commands.saveAs())}
      /** **草稿模式三件** ✓（`runtime-and-ui.md` §6.3 ✓）：有绑定才有得关 ✓。 */
      draftModeAvailable={currentContext !== undefined}
      draftModeActive={draftModeActive}
      onToggleDraftMode={() => void handleToggleDraftMode()}
      onOpenExport={() => {
        setExportModalLatched(true);
        setExportModalOpen(true);
      }}
      exportButtonRef={exportButtonRef}
      fullscreen={fullscreen}
      onToggleFullscreen={() => void toggleFullscreen()}
      fullscreenChrome={workbenchState.preferences.fullscreenChrome}
      onFullscreenChromeChange={(nextFullscreenChrome) => {
        workbench.dispatch({type: 'preference.fullscreenChrome', value: nextFullscreenChrome});
        defaultPreferencesPort.writeFullscreenChrome(nextFullscreenChrome);
      }}
      onOpenAbout={() => setAboutDialogOpen(true)}
      onOpenMessages={import.meta.env.DEV ? () => setMessageGalleryOpen(true) : undefined}
      documentTitle={currentDoc.meta.title}
      fileName={currentContext?.file.displayName}
      filePath={currentContext?.file.displayPath}
      syncStatus={syncStatus}
      chrome={windowChrome}
    />
  );

  /** 编辑器与预览那一列：留在 App，要吃二十多个 prop，拆出去就是新的 App（工作台模型 §15.8）
   * 落位策略与样式归 `PanesColumn` ✓ App 只声明状态 ✓。 */
  const panes = (
    <PanesColumn
      editorShown={layout.editorShown}
      previewShown={layout.previewShown}
      sidebarTakesAll={layout.sidebarTakesAll}
      geometry={paneReading.geometry}
      onDragOver={dragOverPreview}
      onDrop={dropDirectory}
    >
      <ResizablePanes
        labelledBy={'tab-' + encodeURIComponent(currentDocId)}
        onBeforeResize={capturePosition}
        geometry={paneReading.geometry}
        splitPreferences={defaultPreferencesPort}
        editor={
          layout.editorShown ? (
            <>
              {/* 编辑器工具栏：左置于编辑器这一列，与 HTML 工具栏平齐。 */}
              <WorkbenchToolbar
                onInsertText={handleInsertText}
                onUndo={handleUndo}
                onRedo={handleRedo}
                canUndo={currentSession?.canUndo ?? false}
                canRedo={currentSession?.canRedo ?? false}
              />
              <Editor
                sessionId={currentDoc.id}
                softWrap={softWrap}
                value={currentDoc.markdown}
                onChange={handleMarkdownChange}
                onUndo={handleUndo}
                onRedo={handleRedo}
                handleRef={editorHandleRef}
                onScroll={handleEditorScroll}
                onComposition={(composing) => {
                  positionEvents.onCompositionChange(composing);
                  runtime.setComposing(composing);
                }}
                fact={() => {
                  const truth = viewSync.truth(currentDoc.id);
                  return {line: truth.line, pixel: truth.pixel};
                }}
                onGeometryChange={handleEditorGeometryChange}
                maxWidth={contentMaxWidth}
                typographyKey={editorTypographyKey}
              />
              {tabBar}
            </>
          ) : null
        }
        preview={
          layout.previewShown ? (
            <>
              {/* HTML 工具栏：左置工具、右置状态，与编辑器工具栏平齐。 */}
              <HtmlToolbar
                previewMode={previewMode}
                onPreviewModeChange={changePreviewMode}
                mathMode={mathMode}
                onMathModeToggle={handleMathModeToggle}
                onOpenPresentationSettings={() => openSettingsSection('presentation')}
                showSync={layout.editorShown}
                syncScroll={syncScroll}
                onToggleSyncScroll={() => {
                  const next = !workbench.getState().preferences.syncScroll;
                  workbench.dispatch({
                    type: 'preference.syncScroll',
                    value: next,
                  });
                  defaultPreferencesPort.writeSyncScroll(next);
                }}
              />
              {previewMode === 'flow' ? (
                <ReadingPreview
                  view={previewView}
                  restoreTop={restorePreviewTop}
                  theme={currentDoc.theme}
                  maxWidth={contentMaxWidth}
                  containerRef={previewContainerRef}
                  handleRef={previewHandleRef}
                  onScroll={handlePreviewScroll}
                  fact={previewFact}
                  totalLines={totalLines}
                />
              ) : (
                <PagedPreview
                  view={previewView}
                  theme={currentDoc.theme}
                  restoreTop={restorePreviewTop}
                  containerRef={previewContainerRef}
                  handleRef={previewHandleRef}
                  onScroll={handlePreviewScroll}
                  fact={previewFact}
                  totalLines={totalLines}
                  onOverflowChange={reportPagedOverflow}
                />
              )}
            </>
          ) : null
        }
      />
      {!layout.editorShown && tabBar}
    </PanesColumn>
  );

  const statusItems: StatusItem[] = [
    ...environmentStatusItems(),
    draftStatusItem({isDirty}),
    ...[
      resourcesStatusItem({
        // 引用资源那一行读资产集的最新结论（设计《本地资源支持》§9、M6-2 / M6-3）。
        resources: resourceSets.for(currentDoc.id).latest,
        // 补授权入口仅在支持目录授权选择器的宿主呈现。
        onGrantDirectory: hostCapabilities.canPickDirectoryGrant
          ? () => void grantDirectory()
          : undefined,
      }),
      draftModeStatusItem(draftModeActive),
      syncStatusItem({
        syncStatus,
        onRetrySync: () => reportAsync('save-failed', commands.writeBack()),
      }),
    ].filter((item): item is StatusItem => item !== null),
    ...documentStatusItems({
      charCount: derived.stats.characters,
      wordCount: derived.stats.words,
      lineCount: derived.stats.lines,
      mathMode,
      revision: currentDoc.revision,
    }),
  ];

  const statusBar = <StatusBar board={statusBoard} items={statusItems} />;

  /** 浮层：对话框、弹窗、消息区，按原来的先后；开关与请求是 App 的界面局部状态。 */
  const overlays = (
    <>
      {/* **常驻工具坞** ✓（INV-DOCK-1 ✓）：视口级覆盖层 ✓ 与对话框同层 ✓
          开关回调与 TopBar 同源 ✓ 回顶走唯一落位入口 ✓（App 零定位 CSS ✓）。 */}
      {currentDoc ? (
        <CommandDock
          fullscreen={fullscreen}
          onBackToTop={() => placeEditor(1)}
          onToggleOutline={handleToggleSidebar}
          onToggleEditor={handleToggleEditor}
          onTogglePreview={handleTogglePreview}
        />
      ) : null}
      {/* 冲突那一次提问：走对话框不走通知，决定留在原地（§8.6）。 */}
      {conflict.request ? (
        <ConflictDialog
          displayName={conflict.request.displayName}
          onChoose={(choice) => conflict.answer(choice)}
        />
      ) : null}

      {/* 并发输入：打断用户，走对话框不走通知，交织的状态不存在。知道了就恢复接受输入（总体设计 §4.3.1、`INV-SYNC-16`） */}
      {gate.interrupted ? (
        <InputConflictDialog
          title={INPUT_INTERRUPT_TEXTS.title}
          description={INPUT_INTERRUPT_TEXTS.description}
          acknowledgeLabel={INPUT_INTERRUPT_TEXTS.acknowledge}
          onAcknowledge={() => gate.resume()}
        />
      ) : null}

      {/* 删除那一次提问：走对话框不走通知，决定留在原地。 */}
      {confirmPrompt.request ? (
        <ConfirmDialog
          title={confirmPrompt.request.title}
          description={confirmPrompt.request.description}
          subject={confirmPrompt.request.subject}
          confirmLabel={confirmPrompt.request.confirmLabel}
          cancelLabel={confirmPrompt.request.cancelLabel}
          checkbox={confirmPrompt.request.checkbox}
          onConfirm={() => confirmPrompt.answer(true)}
          onCancel={() => confirmPrompt.answer(false)}
        />
      ) : null}

      {/* 命令盒的告警：被丢弃的那一条，弹窗告诉用户。 */}
      {channelAlert.request ? (
        <ChannelAlertDialog
          request={channelAlert.request}
          onConfirm={() => channelAlert.answer(true)}
          onCancel={() => channelAlert.answer(false)}
        />
      ) : null}

      {exportModalLatched ? (
        <Suspense fallback={null}>
          <ExportModal
            isOpen={exportModalOpen}
            onClose={() => setExportModalOpen(false)}
            document={currentDoc}
            mathMode={mathMode}
            resources={resourceSets.for(currentDoc.id)}
            documentFonts={documentFontOverrides}
            onNotice={pushNotice}
            messageRegionId={messageRegionId}
            returnFocusRef={exportButtonRef}
          />
        </Suspense>
      ) : null}

      {/* 消息区：通知与导入结果都在这里（设计 §3，一个区域）。 */}
      {messageRegion}

      {/* 消息视觉页：只在开发构建里，它是核对用的工具，不是产品功能。 */}
      {import.meta.env.DEV && messageGalleryOpen ? (
        <MessageGallery
          demos={demoMessages.demos}
          onPick={demoMessages.pick}
          onClear={demoMessages.clear}
          onClose={() => {
            setMessageGalleryOpen(false);
            demoMessages.clear();
          }}
        />
      ) : null}

      {aboutDialogOpen ? (
        <Suspense fallback={null}>
          <AboutDialog
            version={APP_VERSION}
            buildCommit={pageBuildCommit}
            runtime={startup.desktop ? 'desktop' : 'web'}
            userAgent={describeUserAgent()}
            copyText={copyPlainText}
            onClose={() => setAboutDialogOpen(false)}
          />
        </Suspense>
      ) : null}
    </>
  );

  return (
    <StatusBoardProvider board={statusBoard}>
      <WorkbenchLayout
        dark={isDark}
        inert={exportModalOpen}
        frame={windowChrome.border}
        notices={notices}
        // **全屏显示可配置** ✓（2027-01-02 ✓）：默认只留盘 ✓（坞是退出门 ✓）；
        // 设置「工作台 → 全屏显示」可让顶栏/状态栏在全屏时保留 ✓。
        top={fullscreen && !workbenchState.preferences.fullscreenChrome.topBar ? undefined : topBar}
        workbenchRef={attachWorkbench}
        sidebar={sidebar}
        sidebarColumn={{
          visible: layout.sidebarVisible,
          takesAll: layout.sidebarTakesAll,
          open: workbenchState.layout.sidebarOpen,
          onExpand: handleToggleSidebar,
        }}
        main={panes}
        status={
          fullscreen && !workbenchState.preferences.fullscreenChrome.statusBar
            ? undefined
            : statusBar
        }
        overlays={overlays}
      />
    </StatusBoardProvider>
  );
}
