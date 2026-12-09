/**
 * MarkFlow (墨流) 核心应用容器
 * 遵循《Markdown 编辑器总体设计方案 V0.2.8》
 * 整合：三栏工作台、多文档与大纲、双模公式与图表、流式/分页预览、导出中心与 1.0 审查看板
 */

import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useLayoutEffect,
  useId,
  useSyncExternalStore,
} from 'react';
import {ChevronRight} from 'lucide-react';
import {Button} from './components/controls/Button';
import {TopBar} from './components/header/TopBar';
import {Sidebar} from './components/workspace/Sidebar';
import {Editor, type EditorHandle} from './components/editor/Editor';
import {ReadingPreview} from './components/preview/ReadingPreview';
import {PagedPreview} from './components/preview/PagedPreview';
import {HtmlToolbar} from './components/preview/HtmlToolbar';
import {StatusBar} from './components/footer/StatusBar';
import {ExportModal} from './components/export/ExportModal';
import {NoticeList} from './components/notice/NoticeList';
import {DemoMessageView, MessageGallery} from './components/message/MessageGallery';
import {useDemoMessages} from './components/message/useDemoMessages';
import {MessageCard, MessageViewport} from './presentation/messages';
import {ImportResultNotice} from './components/message/ImportResultNotice';
import {NOTICE_AUTO_HIDE_MS, noticeStore, type NoticeTone} from './application/notices';
import {CONFIRM_TEXTS, messageText} from './application/messages';
import {reportAsync, reportFailure} from './core/platform/failures';
import type {MessageCategory} from './application/messages';
import {logDirectory} from './core/platform/logDirectory';
import {RoadmapModal} from './components/roadmap/RoadmapModal';
import {WorkbenchToolbar} from './components/toolbar/WorkbenchToolbar';
import {DocumentRecord, IMAGE_QUALITY_DEFAULT, deriveDocumentTitle} from './core/model/document';
import {
  loadDocuments,
  saveDocument,
  deleteDocument,
  createNewDocument,
  getStorageRecoveries,
  recoveryJson,
} from './core/storage/storage';
import {
  readSoftWrapPreference,
  writeSoftWrapPreference,
} from './core/platform/web/editorPreferences';
import {hereSource, markAppReady} from './core/platform/web/capture';
import {ResizablePanes} from './components/workspace/ResizablePanes';
import type {PaperSize} from './core/model/paperSizes';
import {observePaneLayout} from './core/platform/web/layout/paneObservation';
import {DocumentTabs} from './components/workspace/DocumentTabs';
import {DocumentSessions} from './application/sessions/documentSessions';
import {saveSource} from './application/workspace/sourceSave';
import {createDraftPersister} from './application/drafts/draftPersister';
import {createWriteBackServices} from './application/workspace/writeBackServices';
import {createRenderNonce} from './core/platform/crypto';
import {
  withImageQuality,
  withMathMode,
  withPaperSize,
} from './application/workspace/documentOptions';
import {createWebSourceImport} from './core/platform/web/sourceImport';
import {createNativeSourceImport, nativeFileReference} from './core/platform/tauri/sourceImport';
import {
  detectNativeTarget,
  listenNativeDrop,
  releaseNativeFile,
  selectNativeOpen,
  type NativeSelection,
} from './core/platform/tauri/files';
import {isDesktopRuntime} from './core/platform/tauri/runtime';
import {nativeDiskPorts} from './core/platform/tauri/filePorts';
import {webDiskPorts} from './core/platform/web/filePorts';
import {editableHtmlSource} from './core/export/editableSource';
import {exportFile} from './application/exports/exportFile';
import {
  SYNC_FEEDBACK_TEXTS,
  SYNC_FEEDBACK_TONES,
  INPUT_INTERRUPT_TEXTS,
  SAVE_AS_TEXTS,
  SAVE_TO_TEXTS,
  GATE_TEXTS,
  CLOSE_TAB_TEXTS,
} from './application/messages';
import {SaveSplitButton} from './components/header/SaveSplitButton';
import {ConflictDialog} from './components/workspace/ConflictDialog';
import {InputConflictDialog} from './components/workspace/InputConflictDialog';
import {useConflictPrompt} from './components/workspace/conflictPrompt';
import {ConfirmDialog} from './components/workspace/ConfirmDialog';
import {ChannelAlertDialog} from './components/workspace/ChannelAlertDialog';
import {useChannelAlert} from './components/workspace/channelAlert';
import {useConfirmPrompt} from './components/workspace/confirmPrompt';
import {
  DocumentFileContexts,
  releaseDocumentFileContext,
  syncStatus as syncStatusOf,
} from './application/workspace/documentFileContext';
import {DocumentOpener} from './application/workspace/documentOpen';
import {nextDocumentAfterDeletion} from './application/workspace/documentDeletion';
import {DocumentSyncer} from './application/workspace/documentSyncer';
import {DocumentSaveAs} from './application/workspace/documentSaveAs';
import {DocumentSaveTo} from './application/workspace/documentSaveTo';
import {SourceBytes} from './application/workspace/sourceBytes';
import {bindingState, saveControlView} from './application/workspace/saveControl';
import {syncFeedback} from './application/workspace/syncFeedback';
import {isSaveShortcut} from './application/workspace/saveShortcut';
import {closeTabBeforeClose} from './application/workspace/closeTab';
import type {DiskPorts} from './application/workspace/diskPorts';
import {
  importResultsAutoHide,
  type ImportItemResult,
  type OpenResult,
} from './application/workspace/sourceImport';
import {
  WorkbenchPreviewRuntime,
  derivePreviewView,
  type PreviewView,
} from './core/platform/web/workbenchPreviewRuntime';
import {markdownSha256} from './application/tasks/previewIdentity';
import {DOCUMENT_MARKDOWN_MAX} from './core/model/documentSchema';
import type {PreviewReadings} from './application/layout/readings';
import {type ViewSyncPorts} from './application/sync/viewSync';
import {useDocumentDerived} from './presentation/workbench/useDocumentDerived';
import {documentList} from './application/workspace/documentList';
import {createWorkbenchStore} from './application/workbench/store';
import {createFlowRunner, type FlowOutcome} from './application/flows/flowRunner';
import {createFlowEntry, type FlowDialogRequest} from './application/flows/flowEntry';
import {createImportServices} from './application/workspace/importServices';
import {layoutView} from './application/workbench/layout';
import {usePositionSync} from './presentation/workbench/usePositionSync';
import {usePositionTriggers} from './presentation/workbench/usePositionTriggers';
import {usePositionEvents} from './presentation/workbench/usePositionEvents';
import {admitSync} from './application/sync/admission';
import {contentSyncedSyncAllowed} from './application/sync/contentBaseline';
import {useInputGate} from './presentation/workbench/useInputGate';

/** **还没有运行时时的那一份视图** ✓ ⇒⇒ 稳定的 ⇒⇒ 快照不能每次都换 ⇒⇒ ⇒④ */
const EMPTY_PREVIEW_VIEW: PreviewView = {
  documentId: '',
  kind: 'preview.flow',
  state: 'pending',
};

export default function App() {
  const [actionError, setActionError] = useState('');
  /** **导入忙不忙** ⇒⇒ **派生自命令通道的状态** ⇒⇒（工作台模型 §13.6 ✓）⇒⇒ ⇒④ */
  /**
   * **导入结果那一批** ⇒⇒ 主人是这里 ⇒⇒ ⇒④
   *
   * **两段** ⇒⇒ 先"正在退场"、后"收走" ⇒⇒ 与通知存储同一形状 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ **新的一批从"不在退场"开始** ⇒⇒ 不会带着上一批的退场标志出生 ⇒⇒ ⇒④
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
  /*
   * **桌面端那一套** ✓：系统选择器 ✓、拖放 ✓、会话里的文件绑定 ✓。
   *
   * **回调都放在 ref 里** ✓ ⇒ ⇒ 订阅只订一次 ✓ ⇒ ⇒ 拿到的却是当下的那份 ✓
   * ⇒ ⇒ 同一形状 ✓ ⇒ ⇒ 不另立一种写法 ✓。
   */
  const contexts = useRef(new DocumentFileContexts()).current;
  /*
   * **打开与绑定是同一件事** ✓ ⇒ ⇒ 规则在应用层 ✓ ⇒ ⇒ 这里只是把它接起来 ✓。
   * **端口的回调都稳** ✓ ⇒ ⇒ 这个对象建一次就够 ✓ ⇒ ⇒ 批次的状态不丢 ✓。
   */
  /*
   * **平台给的那一半** ✓ ⇒ ⇒ **两端各一套** ✓ ⇒ ⇒ 差异落在实现上 ✓ ⇒ ⇒ 调用点不分叉 ✓（§6.5 ✓）。
   *
   * **放在 ref 里** ✓ ⇒ ⇒ **桌面端判定晚到一步也不影响** ✓ ⇒ ⇒ 服务那一份不用重建 ✓
   * ⇒ ⇒ **同目标串行那把队不丢** ✓。
   */
  const diskPorts = useRef<DiskPorts>(webDiskPorts);
  /*
   * **冲突那一次提问** ✓ ⇒ ⇒ 问的那一方持有它 ✓ ⇒ ⇒ 上下文里不留"待用户决定" ✓（§4.1 ✓）。
   */
  const conflict = useConflictPrompt();
  /*
   * **删除那一次提问** ✓ ⇒ ⇒ 同样由问的那一方持有它 ✓ ⇒ ⇒ 走应用内的对话框 ✓。
   */
  const confirmPrompt = useConfirmPrompt();
  /*
   * **命令盒的告警** ✓ ⇒ ⇒ 被丢弃的那一条 ⇒ ⇒ 弹窗告诉用户 ✓ ⇒ ⇒ ⇒④
   *
   * **只保留最后一条** ✓ ⇒ ⇒ 连按十次只弹一次 ✓ ⇒ ⇒ ⇒④
   */
  const channelAlert = useChannelAlert();
  /*
   * **宿主给的那两个** ✓ ⇒ ⇒ 问用户 ✓、反向同步回填 ✓。
   *
   * **放在 ref 里** ✓ ⇒ ⇒ 服务建一次就够 ✓ ⇒ ⇒ 回调拿到的却是当下的那一份 ✓。
   *
   * **落草稿不在这里** ✓ ⇒ ⇒ **草稿与写回不接成一个流程** ✓ ⇒ ⇒
   * 草稿那边**自己报它自己** ✓（§6.1 ✓、§6.5 ✓）。
   */
  /** **待写字节从哪来** ✓ ⇒ ⇒ 按源格式而异 ✓（§6.1 ✓）。 */
  const sourceBytes = useRef(new SourceBytes({editableHtml: editableHtmlSource})).current;
  /**
   * **显隐、焦点、窄屏、面板几何、偏好** ⇒⇒ 都不在 App 里了 ⇒⇒ ⇒④（工作台模型 §10 ✓）
   *
   * **为什么** ⇒⇒ 那些是工作台的状态 ⇒⇒ 主人是容器 ⇒⇒ App 留一份就又有了第二个主人 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ **窄屏与面板几何是读数** ⇒⇒ 按测量层 §2.1 不存 ⇒⇒ 它们住在观察器那里 ⇒⇒ ⇒④（`INV-WB-9` ✓）
   */

  const sessions = useRef(new DocumentSessions()).current;
  /**
   * **会话变了就重渲染** ✓ ⇒⇒ 订阅会话的版本 ⇒⇒ ⇒④
   *
   * **为什么不用计数器** ✓ ⇒⇒ 计数器要有人记得 `+1` ⇒⇒ 漏一处就显示旧的 ⇒⇒ ⇒④
   */
  const sessionVersion = useSyncExternalStore(
    useCallback((listener: () => void) => sessions.subscribe(listener), [sessions]),
    () => sessions.version(),
  );
  /**
   * **当前是哪一份文档** ✓ ⇒⇒ 从会话派生 ⇒⇒ ⇒④
   *
   * **为什么不是自己存一份** ⇒⇒ 那是会话当前文档的拷贝 ⇒⇒ ⇒④
   */
  const currentDocId = useMemo(() => sessions.activeDocumentId ?? '', [sessionVersion, sessions]);
  /**
   * **打开着的文档** ✓ ⇒⇒ 从会话派生 ⇒⇒ ⇒④
   */
  const tabs = useMemo(() => sessions.documentIds, [sessionVersion, sessions]);
  /**
   * **预览运行时** ✓ ⇒⇒ **状态里那一份** ⇒⇒ ⇒④
   *
   * **为什么在状态里** ⇒⇒ 订阅要在它起来之前就订上 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ **⇒⇒ 放在 ref 里 ⇒⇒ 首帧订不到它** ⇒⇒ ⇒④
   */
  const [runtime, setRuntime] = useState<WorkbenchPreviewRuntime | null>(null);
  /**
   * **界面上那一份预览视图** ✓ ⇒⇒ **直接读运行时那一份** ⇒⇒ ⇒④
   *
   * **为什么不是自己存一份** ⇒⇒ 那是第二个家 ⇒⇒ ⇒④（`INV-WB-3` ✓）
   * ⇒⇒ ⇒⇒ **⇒⇒ 运行时换了视图 ⇒⇒ 这边跟着换** ⇒⇒ ⇒④
   */
  const preview: PreviewView = useSyncExternalStore(
    useCallback(
      (listener: () => void) => (runtime ? runtime.subscribe(listener) : () => {}),
      [runtime],
    ),
    useCallback(() => runtime?.view ?? EMPTY_PREVIEW_VIEW, [runtime]),
  );
  /**
   * **预览引擎起不来** ✓ ⇒⇒ **App 自己那一项** ⇒⇒ ⇒④
   *
   * **为什么不是往预览视图里写** ⇒⇒ 那个视图的主人是运行时 ⇒⇒ ⇒④（文档状态 D-e ✓）
   * ⇒⇒ ⇒⇒ **⇒⇒ 外面写它 ⇒⇒ 订阅就有了写入点** ⇒⇒ ⇒④（`INV-WB-3` ✓）
   */
  const [previewUnavailable, setPreviewUnavailable] = useState<string | undefined>(undefined);
  /**
   * **哪两条流程是"导入"** ✓ ⇒⇒ 它们忙 ⇒⇒ 界面说导入忙 ⇒⇒ ⇒④
   *
   * **为什么列出来** ⇒⇒ 通道里按名字认 ⇒⇒ ⇒④
   */
  const IMPORT_FLOW_NAMES: readonly string[] = ['导入', '打开（本机）'];
  /**
   * **流程里要问的那一句** ⇒⇒ 走应用内的确认框 ⇒⇒ ⇒④
   *
   * **为什么不是流程自己开框** ⇒⇒ 对话框是端口、不是流程的责任 ⇒⇒ ⇒④（§11.3 ✓）
   */
  const askConfirm = useCallback(
    (question: FlowDialogRequest) =>
      confirmPrompt.ask({
        title: question.title,
        description: question.description,
        subject: question.subject,
        confirmLabel: question.confirmLabel,
        cancelLabel: question.cancelLabel ?? CONFIRM_TEXTS.cancel,
      }),
    [confirmPrompt.ask],
  );
  /**
   * **流程运行器** ✓ ⇒⇒ 同一时刻一条 ⇒⇒ ⇒④（工作台模型 §11 ✓）
   *
   * **要问就问端口** ⇒⇒ 关闭与删除要问用户一句 ⇒⇒ ⇒④（U10d ✓）
   */
  const flowRunner = useRef(
    createFlowRunner<FlowDialogRequest, boolean>({
      ask: askConfirm,
    }),
  ).current;
  /**
   * **流程失败了要报** ✓ ⇒⇒ 失败是结果、不是异常 ⇒⇒ ⇒④
   *
   * **为什么调用方要接** ⇒⇒ 盒子把失败收成结果 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ **⇒⇒ 没人接它就没人报** ⇒⇒ ⇒④
   */
  const reportFlowFailure = (outcome: FlowOutcome, category: MessageCategory) => {
    if (outcome.status !== 'failed') return;
    void reportFailure({category, detail: String(outcome.error), cause: outcome.error});
  };
  /**
   * **跑一条流程** ✓ ⇒⇒ 用户发起的 ⇒⇒ 撞上正在跑的 ⇒⇒ **进盒子** ⇒⇒ ⇒④（§11.2 ✓）
   *
   * **规矩住在应用层** ✓ ⇒⇒ 丢弃要告警、等太久要问用户 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ **这里只把它接到告警端口上** ⇒⇒ ⇒④（§13.3 ✓）
   */
  const runFlow = useMemo(
    () => createFlowEntry(flowRunner, {alert: channelAlert.alert}),
    [flowRunner, channelAlert.alert],
  );
  /**
   * **通道的状态** ⇒⇒ **订阅它** ⇒⇒ 状态变了要能重画 ⇒⇒ ⇒④（§11.5 ✓）
   *
   * **快照没变就是同一个对象** ⇒⇒ `useSyncExternalStore` 才不会一直重画 ⇒⇒ ⇒④
   */
  const flowState = useSyncExternalStore(flowRunner.subscribe, flowRunner.state);
  /**
   * **导入忙不忙** ⇒⇒ **有导入在跑或在排队** ⇒⇒ ⇒④（§13.6 ✓）
   *
   * **为什么是派生的** ⇒⇒ 那是通道的状态 ⇒⇒ 不是 App 自己的 ⇒⇒ ⇒④
   */
  const importBusy =
    flowState.current === IMPORT_FLOW_NAMES[0] ||
    flowState.current === IMPORT_FLOW_NAMES[1] ||
    (flowState.waiting !== undefined && IMPORT_FLOW_NAMES.includes(flowState.waiting));
  /**
   * **工作台容器** ✓ ⇒⇒ 文档库、档位表、布局、偏好的主人 ⇒⇒ ⇒④
   *
   * **初值从外面给** ✓ ⇒⇒ 存着的软换行偏好是存储的事 ⇒⇒ 容器不碰存储 ⇒⇒ ⇒④
   */
  const workbench = useRef(
    createWorkbenchStore({
      opened: () => sessions.documentIds,
      initialPreferences: {softWrap: readSoftWrapPreference()},
    }),
  ).current;

  /**
   * **反向同步回填** ✓ ⇒ ⇒ 把文件的当前内容放进草稿 ✓ ⇒ ⇒ 交回落定后的修订 ✓（§6.5 ✓）。
   *
   * **本地改动不保留** ✓ ⇒ ⇒ 那是用户选的那一次 ✓ ⇒ ⇒ **修订照样往前** ✓ ⇒ ⇒ 基线跟着它 ✓。
   */
  const applyPulledToDraft = (documentId: string, markdown: string): number => {
    const current = sessions.read(documentId).document;
    const doc: DocumentRecord = {...current, markdown, revision: current.revision + 1};
    const title = deriveDocumentTitle(markdown);
    if (title) doc.meta = {...doc.meta, title};
    sessions.update(doc);
    workbench.dispatch({type: 'library.stored', doc});
    return doc.revision;
  };
  /**
   * **写回族** ✓ ⇒⇒ **一次装配** ✓ ⇒⇒ 同步、另存为、写到新目标都在那儿 ⇒⇒ ⇒④
   *
   * **运行环境调用时读** ✓ ⇒⇒ `desktop` 启动后才测得 ⇒⇒ ⇒④（§13.4 ✓）
   */
  const writeBack = useRef(
    createWriteBackServices({
      contexts,
      diskPorts: () => diskPorts.current,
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
      createDocument: (title) => createNewDocument(title),
      saveDocument,
      currentDocumentId: () => currentDocId,
      suggestName: (title, format) => exportFile(title, format).name,
    }),
  ).current;
  const {syncer, saver, saveTo} = writeBack;
  const workbenchState = useSyncExternalStore(
    useCallback((listener: () => void) => workbench.subscribe(listener), [workbench]),
    () => workbench.getState(),
  );
  /**
   * **启动那一档** ✓ ⇒⇒ **容器管** ⇒⇒ ⇒④
   *
   * **为什么不是 App 自己的状态** ⇒⇒ 那是"起成了没有" ⇒⇒ 归容器 ⇒⇒ ⇒④（§14.1 ✓）
   *
   * **为什么读在容器订阅之后** ⇒⇒ 那时才有容器可读 ⇒⇒ ⇒④
   */
  const startup = workbenchState.startup;
  const desktop = startup.desktop;
  const storageWarnings = startup.warnings;
  const recoveryCount = startup.recoveryCount;
  const loadError = startup.error ?? '';
  useEffect(() => {
    diskPorts.current = desktop ? nativeDiskPorts : webDiskPorts;
  }, [desktop]);
  /**
   * **面板读数** ✓ ⇒⇒ 窄不窄与面板几何 ⇒⇒ ⇒④
   *
   * **观察器住在平台半边** ✓ ⇒⇒ 缓存与失效同处 ⇒⇒ 上层不存读数 ⇒⇒ ⇒④（测量层 §2.1 ✓）
   */
  const paneObservation = useRef(observePaneLayout()).current;
  const paneReading = useSyncExternalStore(
    useCallback((listener: () => void) => paneObservation.subscribe(listener), [paneObservation]),
    () => paneObservation.current(),
  );
  /**
   * **屏幕上的布局** ✓ ⇒ ⇒ 派生式 ⇒ ⇒ 规则在应用层、这里是接线 ⇒ ⇒ ⇒④（工作台模型 §10.3 ✓）
   *
   * **窄不窄是读数** ⇒ ⇒ 它只当参数进来 ⇒ ⇒ 不存 ⇒ ⇒ ⇒④（测量层 §2.1 ✓）
   */
  const layout = layoutView(workbenchState.layout, paneReading.narrow);
  /**
   * **偏好** ✓ ⇒ ⇒ 容器的那一片 ⇒ ⇒ ⇒④
   */
  const {softWrap, contentMaxWidth, dark: isDark} = workbenchState.preferences;
  /**
   * **侧栏的文档列表** ✓ ⇒⇒ 派生式 ⇒⇒ ⇒④（工作台模型 §7 ✓）
   *
   * **库是存储的镜像（容器的）** ⇒⇒ 已打开的那份取会话（草稿）⇒⇒ ⇒④
   * ⇒⇒ App 不再自己存一份列表 ⇒⇒ 列表只有一个主人 ⇒⇒ ⇒④
   */
  const documents = useMemo(
    () => documentList(workbenchState.library, sessions.openedDocuments()),
    [workbenchState.library, sessionVersion, sessions],
  );
  /**
   * **当前文档的预览档位** ✓ ⇒⇒ 从容器的档位表派生 ⇒⇒ ⇒④
   */
  const previewMode = workbenchState.previewModes.get(currentDocId) ?? 'flow';
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [roadmapModalOpen, setRoadmapModalOpen] = useState<boolean>(false);
  /** 消息视觉页 ✓：点一个用例 ⇒ ⇒ 消息出现在真实的右下区域里 ✓。 */
  const [messageGalleryOpen, setMessageGalleryOpen] = useState<boolean>(false);
  const demoMessages = useDemoMessages();

  /**
   * 通知面的一条 ✓：**不带类别的那种** ✓ ⇒ ⇒ 那是成功或提示 ✓
   * ⇒ ⇒ 失败走 `reportFailure` ✓（那里带类别与诊断 id ✓）⇒ ⇒ 不混 ✓。
   */
  const pushNotice = useCallback((notice: {message: string; tone: NoticeTone}) => {
    noticeStore.push({tone: notice.tone, message: notice.message});
  }, []);

  // 同步滚动（当前章节是派生式，见下面的引擎读数）
  const syncScroll = workbenchState.preferences.syncScroll;
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  /** **编辑器对外的把手** ✓ ⇒ ⇒ 滚动位置归编辑器所有 ✓ ⇒ ⇒ ⇒④ */
  const editorHandleRef = useRef<EditorHandle | null>(null);
  /** **预览对外的把手** ✓ ⇒ ⇒ 滚动位置归预览所有 ✓ ⇒ ⇒ ⇒④ */
  const previewHandleRef = useRef<PreviewReadings | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  /**
   * **工作台那个元素挂上去** ✓ ⇒ ⇒ 观察器与焦点监听都在那儿 ⇒⇒ ⇒④
   *
   * **窄屏由宽度算出** ✓ ⇒ ⇒ 连两个面板的最小宽度都放不下时，一次只显示一个视图 ✓（设计 §6 ✓）。
   *
   * 判据取自既有的面板下限（两个面板各 360px 加分隔条）✓ ⇒ ⇒ 不另拍一个断点 ✓。
   */
  const attachWorkbench = useCallback(
    (element: HTMLDivElement | null) => {
      /**
       * **观察器接手** ⇒⇒ 读数由它缓存与失效 ⇒⇒ App 不存读数 ⇒⇒ ⇒④（测量层 §2.1 ✓）
       */
      paneObservation.attach(element);
      if (!element) return;
      /**
       * **焦点在哪一侧** ✓ ⇒ ⇒ 窄屏时显示那一侧 ✓（设计 §6 ✓）。
       *
       * 编辑器靠 DOM 焦点 ✓（程序性滚动不算 ✓），预览靠指针 ✓（滚动同步不算 ✓）。
       *
       * **焦点是用户的事** ⇒⇒ 它进容器 ⇒⇒ App 只发操作 ⇒⇒ ⇒④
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
  /** 消息区域 ✓：通知列表要知道焦点该落回哪儿 ✓ ⇒ ⇒ 区域由这里给它 ✓。 */
  const messageRegionRef = useRef<HTMLDivElement | null>(null);
  const messageRegionId = useId();
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  /**
   * **请编辑器显示第几行** ✓ ⇒ ⇒ 像素由编辑器自己算 ✓ ⇒ ⇒ ⇒④
   *
   * **位置只此一处** ✓ ⇒⇒ 纵向位置由事实管 ⇒⇒ 这里只发命令 ⇒⇒ ⇒④
   */
  const placeEditor = (line: number) => {
    editorHandleRef.current?.place(line, 0);
  };

  /**
   * **草稿落盘器** ✓ ⇒⇒ 它是主人（计时器自己会写）⇒⇒ ⇒④（工作台模型 §13.1 ✓）
   *
   * **建一次就够** ⇒⇒ 端口的回调在调用时读当下的东西 ⇒⇒ ⇒④
   */
  const drafts = useRef(
    createDraftPersister({
      persist: (doc) => persist(doc),
      schedule: (run, delayMs) => setTimeout(run, delayMs),
      cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    }),
  ).current;

  /**
   * **输入门限** ✓ ⇒⇒ 顶层只有一个 ⇒⇒ 冲突在这里打断用户 ⇒⇒ ⇒④（总体设计 §4.3.1 ✓）
   *
   * **接线在展示层** ✓ ⇒⇒ 规则在 `application/input/` ⇒⇒ 纯的、可单测的 ⇒⇒ ⇒④
   *
   * **输入视图** ⇒⇒ 位置同步只认这个视图上的视口变化 ⇒⇒ ⇒④（`INV-SYNC-7` ✓）
   */
  const gate = useInputGate();
  // 初始化加载文档
  useEffect(() => {
    // 工作台起来了 ✓：崩在这一次提交之前的 ⇒ 类别是"起不来" ✓。
    markAppReady();
    let active = true;
    let pipeline: WorkbenchPreviewRuntime | undefined;
    let unsubscribe = () => {};
    try {
      pipeline = new WorkbenchPreviewRuntime(sessions);
      // **记在状态里 ⇒⇒ 订阅才订得上** ⇒⇒ ⇒④
      setRuntime(pipeline);
    } catch (error) {
      setActionError('预览启动失败，文档仍可编辑与保存：' + String(error));
      // **引擎起不来 ⇒⇒ 界面说清它起不来** ⇒⇒ ⇒④
      setPreviewUnavailable('预览引擎未就绪，请保存文档后重新加载。');
      void reportFailure({category: 'preview-unavailable', detail: String(error), cause: error});
    }
    /**
     * **启动的结果** ✓ ⇒⇒ 一次说完 ⇒⇒ ⇒④
     *
     * **为什么攒到最后** ⇒⇒ 加载、恢复备份、存储警告是一件事的结果 ⇒⇒ ⇒④（§14.1 ✓）
     */
    let warnings: readonly string[] = [];
    let error: string | undefined;
    loadDocuments()
      .then(({documents: docs, warnings: loaded}) => {
        if (!active) return;
        warnings = loaded;
        workbench.dispatch({type: 'library.loaded', documents: docs});
        const first = docs[0];
        if (first) {
          sessions.open(first);
        }
      })
      .catch((cause) => {
        error = String(cause);
        void reportFailure({category: 'storage-unreadable', detail: String(cause), cause});
      })
      .finally(async () => {
        let recoveryCount = 0;
        try {
          recoveryCount = (await getStorageRecoveries()).length;
        } catch (cause) {
          error = error ?? String(cause);
          void reportFailure({category: 'storage-unreadable', detail: String(cause), cause});
        }
        if (!active) return;
        workbench.dispatch({
          type: 'startup.settled',
          status: error === undefined ? 'ready' : 'failed',
          error,
          warnings,
          recoveryCount,
        });
      });
    return () => {
      active = false;
      unsubscribe();
      pipeline?.dispose();
      setRuntime(null);
      drafts.dispose();
    };
  }, []);
  const downloadRecovery = async () => {
    try {
      const entries = await getStorageRecoveries();
      const url = URL.createObjectURL(
        new Blob([recoveryJson({version: 1, entries})], {type: 'application/json'}),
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
  // 通知面：**多条并存** ✓ ⇒ ⇒ 后一条不盖掉前一条 ✓ ⇒ ⇒ 各自可关 ✓。
  // **三个状态各走各的** ✓ ⇒ ⇒ 不再是"谁先来谁显示" ✓ ⇒ ⇒ 后来的不盖掉前面的 ✓
  // ⇒ ⇒ 一个状态顶掉另一个这件事没了 ✓（那正是那条 `||` 短路的病 ✓）。
  /**
   * **等待中的那些** ✓ ⇒⇒ **队列里排着的** ⇒⇒ 显示成"等待中：另存为" ⇒⇒ ⇒④（§13.2 ✓）
   *
   * **它不是错误** ⇒⇒ 单独的 status ⇒⇒ 不进那个 alert ⇒⇒ ⇒④
   */
  const waitingNotice = flowState.waiting ? (
    <p role="status" className="px-4 py-2 text-sm text-neutral-400">
      等待中：{flowState.waiting}
    </p>
  ) : null;
  const recoveryNotice =
    loadError || actionError || storageWarnings.length > 0 || recoveryCount > 0 ? (
      <aside role="alert" className="text-sm bg-amber-950 text-amber-100">
        {actionError && <p className="px-4 py-2">{actionError}</p>}
        {loadError && <p className="px-4 py-2">{loadError}</p>}
        {storageWarnings.length > 0 && <p className="px-4 py-2">{storageWarnings.join('；')}</p>}
        {recoveryCount > 0 && (
          <p className="px-4 py-2">
            发现 {recoveryCount} 项损坏或不支持的存储记录，原始数据已保留。
          </p>
        )}
        {(recoveryCount > 0 || loadError) && (
          <p className="px-4 pb-2">
            <button
              className="mf-button underline"
              onClick={() => {
                reportAsync('storage-unreadable', downloadRecovery());
              }}
            >
              下载恢复备份
            </button>
          </p>
        )}
      </aside>
    ) : null;

  // 当前活动文档
  // **当下是哪一个文档** ✓ ⇒ ⇒ 选目标时要知道拿哪一份比 ✓（直接读 `currentDocId` ⇒⇒ 不用镜像的 ref ✓）。
  const currentSession = sessions.documentIds.includes(currentDocId)
    ? sessions.read(currentDocId)
    : undefined;
  const currentDoc = currentSession?.document;
  /**
   * **公式模式** ✓ ⇒⇒ 派生式 ⇒⇒ 文档自己那份选项 ⇒⇒ ⇒④（工作台模型 §7 ✓）
   *
   * **为什么** ⇒⇒ 真相在文档里 ⇒⇒ 应用另存一份就是第二个家 ⇒⇒ ⇒④
   */
  const mathMode = currentDoc?.options.mathMode ?? 'mathml';
  const isDirty = currentSession?.dirty ?? false;
  /**
   * **这个文档与磁盘的关系** ✓ ⇒ ⇒ 界面读它派生出来的那一个状态 ✓（§8.6 ✓）
   * ⇒ ⇒ 界面不自己判断 ✓ ⇒ ⇒ 各处不各判一遍 ✓。
   */
  const currentContext = currentDoc ? contexts.read(currentDoc.id) : undefined;
  const syncStatus = syncStatusOf(currentContext, currentDoc?.revision ?? 0);
  /**
   * **顶栏那个控件的形状** ✓ ⇒ ⇒ **可用性是派生出来的** ✓ ⇒ ⇒ 界面不自己判 ✓（§8.6 ✓）。
   *
   * **三种关联状态，三个形状** ✓ ⇒ ⇒ **关联状态来自读判断** ✓ ⇒ ⇒ 不是写失败推出来的 ✓（§8.2 ✓）。
   *
   * **Web 端整组灰掉** ✓ ⇒ ⇒ 那里永远选不到新目标 ✓ ⇒ ⇒ 另存为也不在那个菜单里 ✓（§8.2 ✓）。
   */
  const saveView = saveControlView(bindingState(currentContext), desktop);
  const kind = previewMode === 'a4' ? 'preview.a4' : 'preview.flow';
  const previewView: PreviewView = derivePreviewView(
    preview,
    {documentId: currentDocId, kind},
    previewUnavailable,
  );
  /**
   * **编辑器当前 md 的内容身份** ✓ ⇒⇒ 全文 SHA-256 ✓ ⇒⇒ ⇒④
   *
   * **为什么 memo** ✓ ⇒⇒ 全文哈希不便宜 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒④ md 变了才算一次 ✓ ⇒⇒ 滚动时命中缓存 ✓ ⇒⇒ ⇒④
   */
  const editorContentHash = useMemo(
    () => (currentDoc ? markdownSha256(currentDoc.markdown) : ''),
    [currentDoc?.markdown],
  );
  /**
   * **基线成立没有** ✓ ⇒⇒ 两侧看的是**同一份内容** ✓ ⇒⇒ ⇒④
   *
   * **怎么判** ✓ ⇒⇒ 比**内容身份** ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒④ 预览那份产物依据的 md ✓ ⇒⇒ 与编辑器当前 md 同一份 ✓ ⇒⇒ ⇒④
   *
   * **为什么不能只看 state** ✓ ⇒⇒ 编辑之后 ✓ 产物切换之前还有一帧 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 那时 state 仍是 ready 而内容已经变了 ✓ ⇒⇒ ⇒④
   */
  const previewContentSynced = () =>
    previewView.state === 'ready' && previewView.mdHash === editorContentHash;

  const persist = async (doc: DocumentRecord): Promise<boolean> => {
    try {
      await saveSource(sessions, doc, saveDocument);
      /**
       * **库是存储的镜像** ⇒⇒ 存下去了 ⇒⇒ 库里那一条跟上去 ⇒⇒ ⇒④
       * ⇒⇒ 未打开的文档在侧栏里显示的就是存盘的那一份 ⇒⇒ ⇒④
       */
      workbench.dispatch({type: 'library.stored', doc});
      return true;
    } catch (error) {
      // **不再弹窗** ✓ ⇒ ⇒ 不打断正在做的事 ✓ ⇒ ⇒ 原文只进控制台 ✓ ⇒ ⇒ 用户看一句可行动的话 ✓。
      // **这一条是草稿没存住** ✓ ⇒ ⇒ 落 IndexedDB 失败 ✓ ⇒ ⇒ 报 `storage-write-failed` ✓
      // ⇒ ⇒ **不是"保存失败"** ✓ ⇒ ⇒ "保存"现在指写回文件 ✓（§6.4 ✓）⇒ ⇒ 写回失败是另一条 ✓。
      await reportFailure({
        category: 'storage-write-failed',
        message:
          '这次改动没能存下来（' + doc.meta.title + '，Rev ' + doc.revision + '），内容仍在工作区',
        detail: String(error),
        cause: error,
      });
      return false;
    }
  };
  // **草稿落盘那一个入口** ✓ ⇒ ⇒ **它自己自动发生** ✓ ⇒ ⇒ **与写回不接成一个流程** ✓（§6.1 ✓）。
  // ⇒ ⇒ 主人是落盘器 ⇒ ⇒ 计时与快照都在它那儿（工作台模型 §13.1 ✓）⇒ ⇒ ⇒④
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

  /**
   * **记下读者的位置** ✓ ⇒⇒ **稳定的操作** ⇒⇒ 协作对象建一次也能用它 ⇒⇒ ⇒④
   *
   * **当前文档读会话** ⇒⇒ 不读渲染里的那份 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 这是三个追值 ref 能消失的前提 ⇒⇒ ⇒④
   */
  const capturePosition = useCallback(() => {
    const id = sessions.activeDocumentId;
    if (!id || !sessions.documentIds.includes(id)) return;
    const old = sessions.read(id).position,
      editor = editorTextareaRef.current;
    /**
     * **会话只留选择与横向滚动** ⇒⇒ 纵向位置由事实管 ⇒⇒ ⇒④
     *
     * **预览自己的位置不在这儿写** ⇒⇒ 它的写入点只有"同步关着时的滚动" ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 在这儿写 ⇒⇒ 同步开着时也会写 ⇒⇒ 写进去的是编辑器带过来的位置 ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 读者自己的位置就被覆盖了 ⇒⇒ ⇒④
     */
    sessions.setPosition(id, {
      ...old,
      selectionStart: editor?.selectionStart ?? old.selectionStart,
      selectionEnd: editor?.selectionEnd ?? old.selectionEnd,
      editorScrollLeft: editorHandleRef.current?.scrollLeft() ?? old.editorScrollLeft,
    });
  }, [sessions]);
  /**
   * **聚焦一份文档** ✓ ⇒⇒ **稳定的操作** ⇒⇒ ⇒④
   *
   * **库在调用时读** ⇒⇒ 不读渲染里的那份 ⇒⇒ ⇒④
   */
  const selectDocument = useCallback(
    (id: string) => {
      capturePosition();
      const doc = sessions.documentIds.includes(id)
        ? sessions.read(id).document
        : workbench.getState().library.find((value) => value.id === id);
      if (!doc) return;
      try {
        sessions.open(doc);
      } catch (error) {
        setActionError('这个文档没能打开：' + String(error));
        void reportFailure({category: 'document-open-failed', detail: String(error), cause: error});
      }
    },
    [capturePosition, sessions, workbench],
  );
  const removeSession = (id: string) => {
    const active = sessions.activeDocumentId === id;
    if (sessions.documentIds.includes(id)) sessions.close(id, true);
    runtime?.forget(id);
    workbench.dispatch({type: 'mode.dropped', id});
    if (!sessions.documentIds.length) runtime?.clear();
    /*
     * **关掉标签页 ⇒ ⇒ 句柄放掉** ✓ ⇒ ⇒ 绑定不留着 ✓ ⇒ ⇒ 原生侧不留可用的凭据 ✓（M4-8 ✓）。
     * **没有绑定的文档** ⇒ ⇒ 没有句柄可放 ✓ ⇒ ⇒ 这一步是空的 ✓。
     */
    void releaseDocumentFileContext(contexts, id, releaseNativeFile).catch(() => {});
  };
  /**
   * **关闭标签页** ✓ ⇒⇒ **入口进通道** ✓ ⇒⇒ 步骤是普通的 async 函数 ⇒⇒ ⇒④（§13.3、§13.5 ✓）
   *
   * **前提在开始时重判** ⇒⇒ 在盒子里等着的时候那个标签页可能已经关了 ⇒⇒ ⇒④
   */
  const closeTab = async (id: string) => {
    const outcome = await runFlow(
      '关闭',
      async (ports) => {
        // **前提重判** ⇒⇒ 还在才继续 ⇒⇒ ⇒④（§13.5 ✓）
        if (!sessions.documentIds.includes(id)) return;
        const value = sessions.read(id);
        const context = contexts.read(id);
        // **关之前那几步在应用层** ✓ ⇒ ⇒ 这里只管把端口接上 ✓ ⇒ ⇒ 规则只有一处 ✓。
        await closeTabBeforeClose(value.document, syncStatusOf(context, value.document.revision), {
          // **问一句** ✓ ⇒ ⇒ **说清关掉会怎样** ✓ ⇒ ⇒ 用户知道自己在答应什么 ✓。
          confirm: async (reason) =>
            ports.ask({
              title: CONFIRM_TEXTS.closeTab.title,
              description: CLOSE_TAB_TEXTS[reason],
              subject: undefined,
              confirmLabel: CONFIRM_TEXTS.closeTab.confirm,
              cancelLabel: CONFIRM_TEXTS.cancel,
            }),
          persist: async (doc) => {
            // **去抖里那一次不等了** ✓ ⇒ ⇒ 落盘落的是当下这一份 ✓。
            drafts.drop(doc.id);
            return persist(doc);
          },
          /**
           * **写回是步骤** ✓ ⇒⇒ 步骤里不调通道 ⇒⇒ ⇒④（§13.3 ✓）
           *
           * **顺序由盒子保证** ⇒⇒ 另存为切换之前等它 ⇒⇒ ⇒④（M5-11 ✓）
           */
          writeBack: (doc) => writeBackDocument(doc),
        });
        // **关得掉** ✓ ⇒ ⇒ **标签页不会再被困住** ✓ ⇒ ⇒ 写不进去也关 ✓（§16 ✓）。
        if (sessions.activeDocumentId === id) capturePosition();
        removeSession(id);
      },
      // **动的是哪一个标签页** ⇒⇒ 关两个标签页不是同一件事 ⇒⇒ ⇒④
      id,
    );
    reportFlowFailure(outcome, 'app-internal-failed');
  };
  useEffect(() => {
    /**
     * **引擎不在 ⇒⇒ 什么都不做** ⇒⇒ ⇒④
     *
     * **为什么** ⇒⇒ 那句话由"引擎起不来"那一项说 ⇒⇒ ⇒④（文档状态 D-e ✓）
     * ⇒⇒ ⇒⇒ **⇒⇒ 这里写它 ⇒⇒ 就是在订阅之外往视图里写** ⇒⇒ ⇒④（`INV-WB-3` ✓）
     */
    if (!currentDoc || !runtime) return;
    /**
     * **激活失败 ⇒⇒ 运行时自己报** ⇒⇒ ⇒④
     *
     * **为什么外面不接** ⇒⇒ 那个视图是它的 ⇒⇒ ⇒④（文档状态 D-e ✓）
     */
    runtime.activate(currentDoc.id, kind);
    /*
     * **视口与显隐关联内容同步** ✓ ⇒⇒ ⇒④
     *
     * **为什么** ✓ ⇒⇒ 宽度变了 ✓ 大纲展开了 ✓ 面板显隐了 ⇒⇒ 同一份内容的**映射**变了 ✓ ⇒⇒ ⇒④
     * ⇒⇒ ⇒④ 那是**内容同步**的事 ⇒⇒ 由这里重做 ✓ ⇒⇒ ⇒④
     *
     * **位置同步不在这条线上** ✓ ⇒⇒ 它只关联内容同步 ✓ ⇒⇒ ⇒④
     * ⇒⇒ ⇒④ 视口与显隐**不产生**位置同步 ✓ ⇒⇒ ⇒④
     */
  }, [
    currentDocId,
    currentDoc?.revision,
    kind,
    runtime,
    tabs.join('|'),
    // **视口与显隐** ✓ ⇒⇒ 它们改变内容同步要重做的理由 ✓ ⇒⇒ ⇒④
    contentMaxWidth,
    workbenchState.layout.sidebarOpen,
    layout.editorChosen,
    layout.previewChosen,
    softWrap,
  ]);
  useLayoutEffect(() => {
    if (!currentDoc) return;
    const position = sessions.read(currentDoc.id).position,
      editor = editorTextareaRef.current;
    /**
     * **纵向位置不在这里恢复** ⇒⇒ 事实管它 ⇒⇒ ⇒④（`INV-SYNC-1` ✓）
     *
     * **编辑器重新出现时** ⇒⇒ 事实按自己的行与像素放它 ⇒⇒ ⇒④（`INV-SYNC-13` ✓）
     */
    if (editor) {
      editor.setSelectionRange(position.selectionStart, position.selectionEnd);
      // **横向滚动经编辑器读数放回** ⇒⇒ App 不碰 textarea 的滚动 ⇒⇒ ⇒④（测量层 L4，`INV-WB-10`）
      editorHandleRef.current?.placeScrollLeft(position.editorScrollLeft);
    }
  }, [
    currentDocId,
    layout.editorChosen,
    softWrap,
    contentMaxWidth,
    workbenchState.layout.sidebarOpen,
    layout.previewChosen,
  ]);
  // 行数按修订 memo 一份 ✓：滚动事件可达 60Hz ✓，每个事件都把全文切一遍是白扔的垃圾 ✓。
  /**
   * **当前文档的派生信息** ✓ ⇒⇒ 大纲与行数一处算、一处存 ⇒⇒ ⇒④
   *
   * **为什么不在这里各算各的** ⇒⇒ 大纲要解析整篇 markdown ⇒⇒ 每帧算一次就是每帧解析一次 ⇒⇒ ⇒④
   */
  const derived = useDocumentDerived(currentDoc?.markdown);
  const totalLines = derived.totalLines;
  /**
   * **同步关着时预览待在自己的地方** ⇒⇒ 那个地方按文档存 ⇒⇒ ⇒④
   *
   * **为什么不用行** ⇒⇒ 同步关着时没有事实管它 ⇒⇒ ⇒④
   *
   * **只在预览被重建时还原** ✓ ⇒⇒ 还活着就不动它 ⇒⇒ ⇒④
   *
   * **为什么** ⇒⇒ 存档靠 scroll 事件更新（异步）⇒⇒ 预览还活着时拿存档覆盖，
   * ⇒⇒ 会把读者刚滚的那一段写回旧值 ⇒⇒ 实测：写完 scrollTop 立刻改内容，
   * ⇒⇒ 10 次里 4 次被写回加 400 之前的存档（未改动的 HEAD 上同样红）⇒⇒ ⇒④
   * ⇒⇒ 活着时浏览器自己就保持着位置 ⇒⇒ 再写一次是白写，而且是错的 ⇒⇒ ⇒④
   *
   * **怎么认"被重建"** ⇒⇒ 预览是条件渲染 ⇒⇒ 隐藏即卸载、重开换新节点；换 flow/A4 也换 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ **⇒⇒ 那是预览自己的事 ⇒⇒ 归 `usePreviewPlacement`** ⇒⇒ ⇒④
   */
  const restorePreviewTop = () => {
    if (!currentDoc) return undefined;
    // **同步开着 ⇒⇒ 不放** ⇒⇒ 它跟着编辑器走 ⇒⇒ ⇒④
    if (syncScroll) return undefined;
    return sessions.read(currentDoc.id).position.previewScrollTop;
  };
  /**
   * **预览自己的位置，滚动时就记** ⇒⇒ 同步关着时它保留自己的滚动位置 ⇒⇒ ⇒④（设计 §4.3.9 ✓）
   *
   * **为什么不能等切面板才记** ⇒⇒ 位置变化的时刻就是滚动 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 只在离散时刻记 ⇒⇒ 存档与读者当前位置脱节 ⇒⇒ 一恢复就丢位置 ⇒⇒ ⇒④
   */
  const rememberPreviewScroll = () => {
    if (!currentDoc || syncScroll) return;
    // **预览自己的滚动位置经预览读数拿** ⇒⇒ App 不读预览的 scrollTop ⇒⇒ ⇒④（测量层 L3，`INV-WB-10`）
    const top = previewHandleRef.current?.scrollTop();
    if (top === null || top === undefined) return;
    const saved = sessions.read(currentDoc.id).position;
    sessions.setPosition(currentDoc.id, {...saved, previewScrollTop: top});
  };
  /**
   * **大纲当前章节** ⇒ ⇒ 由编辑器视口中心派生 ⇒ ⇒ ⇒④（设计 §4.3.8 ✓）⇒⇒ ⇒④
   *
   * **章节取中心源位置之前最近的那个标题** ⇒ ⇒ 文首无标题区域不假指向第一章 ⇒ ⇒ ⇒④
   */
  const chapterIdOf = (line: number): string | null => {
    if (!currentDoc) return null;
    const outline = derived.outline;
    /**
     * **没有标题在它之前 ⇒⇒ 没有章节** ⇒⇒ 不假指向第一章 ⇒⇒ ⇒④（设计 §4.3.8 ✓）
     */
    const heading = [...outline].reverse().find((value) => value.line <= line);
    return heading?.id ?? null;
  };
  /**
   * **位置同步的唯一事实** ⇒ ⇒ 每份文档一份 ⇒ ⇒ 视图只通知，事实自己测量 ⇒ ⇒ ⇒④
   *
   * **测量与落位都是注入的** ⇒ ⇒ 事实因此不碰 DOM ⇒ ⇒ 可单测 ⇒ ⇒ ⇒④
   *
   * **谁也不写事实** ⇒ ⇒ 视图只说"我变了" ⇒ ⇒ 事实自己量 ⇒ ⇒ ⇒④
   */
  /**
   * **测量与放置的端口** ⇒⇒ 每次渲染一份 ⇒⇒ 读的是当下的文档与派生信息 ⇒⇒ ⇒④
   *
   * **为什么不是建一次就够** ⇒⇒ 端口闭包读的是上一份文档 ⇒⇒ 切 Tab 后位置错 ⇒⇒ ⇒④
   */
  const syncPorts: ViewSyncPorts = {
    /**
     * **当前是哪份文档** ⇒⇒ 端口答 ⇒⇒ ⇒④
     *
     * **为什么不是事件** ⇒⇒ 事件可以忘派 ⇒⇒ 端口问不到就没有 ⇒⇒ ⇒④（`INV-SYNC-1` ✓）
     */
    currentDocId: () => currentDocId || null,
    measureEditor: () => {
      /**
       * **编辑器没挂载 ⇒⇒ 没有视口可量** ⇒⇒ 事实不因此被改写 ⇒⇒ ⇒④
       *
       * **为什么不能给文首** ⇒⇒ 那一栏不在场 ⇒⇒ 它的位置不是事实 ⇒⇒ ⇒④
       */
      const editor = editorHandleRef.current?.measure();
      if (!editor) return null;
      return {line: editor.line, pixel: editor.pixel, chapter: chapterIdOf(editor.center)};
    },
    /**
     * **视口顶在哪一块由预览自己量** ⇒⇒ 经预览读数拿 ⇒⇒ App 不再自己重算块 ⇒⇒ ⇒④（测量层 L3，`INV-WB-10`）
     */
    measurePreview: () => (currentDoc ? (previewHandleRef.current?.blockAtTop() ?? null) : null),
    placeEditor: (line: number, pixel: number) => editorHandleRef.current?.place(line, pixel),
    alignPreview: (line: number) => {
      const handle = previewHandleRef.current;
      if (!handle) return false;
      /**
       * **对不齐由预览自己说** ⇒⇒ 量不出块它报否 ⇒⇒ 欠着 ⇒⇒ 下一次再试 ⇒⇒ ⇒④（`INV-SYNC-17` ✓）
       *
       * **为什么不在这儿再量一遍** ⇒⇒ 预览落位时本来就要量块 ⇒⇒ ⇒④
       */
      return handle.align(line);
    },
  };
  /**
   * **位置同步的引擎** ⇒⇒ 事实 ＋ 帧末结算 ⇒⇒ ⇒④
   *
   * **端口留在应用** ⇒⇒ 它们读应用的手势与派生信息 ⇒⇒ ⇒④
   */
  const {viewSync, scheduleSettle, currentChapter, subscribeChapter} = usePositionSync({
    ports: syncPorts,
    /**
     * **当前是哪份文档** ⇒⇒ 从会话读 ⇒⇒ ⇒④
     *
     * **为什么不是传值** ⇒⇒ 帧末结算在 rAF 里跑 ⇒⇒ 值会被捕获 ⇒⇒ 切 Tab 后结算到旧文档 ⇒⇒ ⇒④
     */
    currentDocId: () => sessions.activeDocumentId ?? '',
    gate,
  });
  /**
   * **当前章节** ✓ ⇒⇒ 从事实读 ⇒⇒ ⇒④（`INV-SYNC-9` ✓）
   *
   * **为什么是派生** ⇒⇒ 章节归事实 ⇒⇒ 应用只读它 ⇒⇒ ⇒④
   * ⇒⇒ 订阅只是重渲染的信号 ⇒⇒ 章节本身是读数 ⇒⇒ ⇒④
   */
  const activeHeadingId = useSyncExternalStore(subscribeChapter, currentChapter, currentChapter);
  /**
   * **位置同步的视图事件** ✓ ⇒⇒ 用户一侧的动作 ⇒⇒ ⇒④
   */
  const positionEvents = usePositionEvents({
    sync: {viewSync, scheduleSettle},
    gate,
    contentSynced: previewContentSynced,
  });
  /**
   * **位置同步的程序侧触发** ⇒⇒ 内容同步成立、文档切换、同步开关 ⇒⇒ ⇒④
   *
   * **端口与门限留在应用** ⇒⇒ 它们读应用的手势与派生信息 ⇒⇒ ⇒④
   */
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
  /**
   * **同步关着 ⇒ ⇒ 预览停在它自己的位置** ✓ ⇒⇒ 按文档存 ✓ ⇒⇒ ⇒④
   *
   * **为什么留在应用** ⇒⇒ 那不是位置同步 ⇒⇒ 是"每份文档的 UI 状态" ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 归 U4"每份文档的 UI 状态"一并设计 ⇒⇒ ⇒④
   *
   * **依赖与前置判断照旧** ⇒⇒ 与内容同步那一个一样 ⇒⇒ 两支本来互斥 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 开着结算、关着恢复 ⇒⇒ 同一次提交里执行 ⇒⇒ 先后不影响结果 ⇒⇒ ⇒④
   *
   * **依赖里多一个开关** ⇒⇒ 关掉同步的那一刻要还原 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 少了它 ⇒⇒ 关同步不重跑 ⇒⇒ 预览停在上一次同步带过来的位置 ⇒⇒ ⇒④
   */
  /**
   * **预览自己那个位置** ✓ ⇒⇒ **由预览自己放回去** ⇒⇒ ⇒④
   *
   * **为什么 App 不再管** ⇒⇒ "预览被重建了没有"是预览自己的事 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ **⇒⇒ 位置还是会话管** ⇒⇒ App 只把那句话递过去 ⇒⇒ ⇒④（`INV-WB-4` ✓）
   */
  /*
   * **视口变化不直接做位置同步** ✓ ⇒⇒ ⇒④
   *
   * **它走内容同步** ✓ ⇒⇒ 宽度变了 ✓ 大纲展开了 ✓ 面板显隐了 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 那是**内容同步**要重做的理由 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 内容同步 ready 之后 ⇒⇒ 位置同步那一支自然重跑 ✓ ⇒⇒ ⇒④
   *
   * **为什么不在这里做** ✓ ⇒⇒ 位置同步只关联内容同步 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 视口变化的当帧就抢着做 ⇒⇒ 与内容同步重做的时机撞车 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 而两栏不是同一份内容时，那个位置是错的 ✓ ⇒⇒ ⇒④
   */

  // 文档切换或加载时，确保当前文档与公式模式跟上
  useEffect(() => {
    if (currentDoc) {
    }
  }, [currentDocId, currentDoc?.id]);

  const applyDocument = (doc: DocumentRecord) => {
    sessions.update(doc);
    /**
     * **库里放每份文档"当前那一份"** ⇒⇒ 侧栏因此与今天一致 ⇒⇒ ⇒④
     * ⇒⇒ 存盘失败时草稿只剩这一份 ⇒⇒ 它不能丢 ⇒⇒ ⇒④
     * ⇒⇒ 已打开的那份由会话派生覆盖 ⇒⇒ 这一写是为**关掉之后**留的 ⇒⇒ ⇒④
     */
    workbench.dispatch({type: 'library.stored', doc});
    queueSave(doc);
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
      /**
       * **编辑就是编辑器上的输入** ⇒ ⇒ 事实要知道内容变了 ⇒ ⇒ ⇒④（`INV-SYNC-15` ✓）
       *
       * **内容一变，预览那份产物就不再是当前内容** ⇒ ⇒ 事实据此不再认它 ⇒ ⇒ ⇒④
       */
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

  // 统一工作台工具栏文本插入
  const handleInsertText = useCallback(
    (before: string, after: string = '', defaultText: string = '') => {
      const textarea = editorTextareaRef.current;
      if (!textarea || !currentDoc) return;

      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const selected = currentDoc.markdown.substring(start, end) || defaultText;

      const replacement = before + selected + after;
      const newValue =
        currentDoc.markdown.substring(0, start) + replacement + currentDoc.markdown.substring(end);

      handleMarkdownChange(newValue);

      setTimeout(() => {
        textarea.focus();
        const newCursorPos = start + before.length + selected.length;
        textarea.setSelectionRange(newCursorPos, newCursorPos);
      }, 0);
    },
    [currentDoc, handleMarkdownChange],
  );

  /**
   * **写回文件** ✓（§6.4 ✓、§6.5 ✓）：**保存 = 写回文件** ✓ ⇒ ⇒ 写的是**冻结的那一份** ✓。
   *
   * **草稿不在这一步落** ✓ ⇒ ⇒ 草稿那边**自己自动落** ✓ ⇒ ⇒ **两边差一个按键也没关系** ✓（§6.1 ✓）。
   *
   * **没有同步目标** ⇒ ⇒ **入口已经灰掉** ✓ ⇒ ⇒ 走不到这一步 ✓（§8.2 ✓）。
   */
  /**
   * **在飞的那一次写回** ✓ ⇒ ⇒ 另存为切换之前要等它 ✓ ⇒ ⇒ **M5-11** ✓。
   *
   * **迟到的那次只影响原上下文** ✓ ⇒ ⇒ 由 `applied` 核对绑定身份保证 ✓ ⇒ ⇒
   * **切换与它不冲突** ✓ ⇒ ⇒ **只是顺序** ✓。
   */
  const writeBackDocument = async (doc: DocumentRecord) => {
    const context = contexts.read(doc.id);
    // **没有同步目标** ⇒ ⇒ **入口已经灰掉** ✓ ⇒ ⇒ 走不到这一步 ✓（§8.2 ✓）。
    if (context === undefined) return undefined;
    let bytes: Uint8Array;
    try {
      // **待写字节随源格式而异** ✓ ⇒ ⇒ **冻结的那一份** ✓ ⇒ ⇒ 草稿与文件差一个按键不会发生 ✓（§6.1 ✓）。
      bytes = await sourceBytes.bytesFor(doc, context.file.sourceFormat);
    } catch (error) {
      await reportFailure({category: 'save-failed', detail: String(error), cause: error});
      return undefined;
    }
    const outcome = await syncer.save({document: doc, bytes});
    // **写回失败** ⇒ ⇒ 报**保存文件错误** ✓ ⇒ ⇒ 草稿不动 ✓ ⇒ ⇒ 状态区那一行说现在是什么状态 ✓（§9 ✓）。
    if (outcome.writeBack.kind === 'failed')
      await reportFailure({
        category: 'save-failed',
        detail: String(outcome.writeBack.error),
        cause: outcome.writeBack.error,
      });
    // **反馈说"刚才那一次"** ✓ ⇒ ⇒ 常驻行说"现在是什么状态" ✓ ⇒ ⇒ 不重复 ✓（§6.1 ✓）。
    const feedback = syncFeedback(outcome);
    if (feedback)
      pushNotice({
        tone: SYNC_FEEDBACK_TONES[feedback.kind],
        message: SYNC_FEEDBACK_TEXTS[feedback.kind],
      });
    return outcome.writeBack;
  };
  /**
   * **"在飞的那一次"没了** ✓ ⇒ ⇒ **通道保证不重叠** ⇒⇒ 顺序有保证 ✓ ⇒⇒ ⇒④（M5-11 ✓）
   */

  /**
   * **写到新目标** ✓（§8.2 ✓）：**关联为空时那一次保存** ✓ ⇒ ⇒ 弹原生对话框 ✓ ⇒ ⇒
   * **文件名留空** ✓ ⇒ ⇒ 用户自己填 ✓ ⇒ ⇒ **写成功即建立关联** ✓ ⇒ ⇒
   * **这一份还是这一份** ✓ ⇒ ⇒ 草稿一个字不动 ✓。
   */
  const saveToNewTarget = async (doc: DocumentRecord) => {
    // **没有绑定 ⇒ ⇒ 载荷类型按 Markdown 算** ✓ ⇒ ⇒ **那是应用里新建的那一份** ✓。
    const suggestion = exportFile(doc.meta.title || doc.id, 'markdown');
    let bytes: Uint8Array;
    try {
      bytes = await sourceBytes.bytesFor(doc, 'markdown');
    } catch (error) {
      await reportFailure({category: 'save-failed', detail: String(error), cause: error});
      return undefined;
    }
    const result = await saveTo.saveTo({
      document: doc,
      bytes,
      suggestedName: suggestion.name,
    });
    if (result.kind === 'cancelled') {
      // **取消不是失败** ✓ ⇒ ⇒ 一句告知 ✓（§9 ✓）。
      pushNotice({tone: 'info', message: SAVE_TO_TEXTS.cancelled});
      return undefined;
    }
    if (result.kind === 'already-bound') {
      pushNotice({tone: 'warning', message: SAVE_TO_TEXTS.alreadyBound});
      return undefined;
    }
    if (result.kind === 'unconfirmed') {
      // **写出去了，但读没有确认** ✓ ⇒ ⇒ **关联不成立** ✓ ⇒ ⇒ 说清那一句 ✓（§8.5 ✓）。
      pushNotice({tone: 'warning', message: SAVE_TO_TEXTS.unconfirmed});
      return undefined;
    }
    if (result.kind === 'failed') {
      await reportFailure({
        category: 'save-failed',
        detail: String(result.error),
        cause: result.error,
      });
      return undefined;
    }
    pushNotice({tone: 'success', message: SAVE_TO_TEXTS.saved});
    return result;
  };

  /**
   * **写回** ✓ ⇒⇒ **入口进通道** ✓ ⇒⇒ 步骤是普通的 async 函数 ⇒⇒ ⇒④（§13.3、§13.5 ✓）
   *
   * **前提** ⇒⇒ 当前文档有同步目标 ⇒⇒ 没有就是"写到新目标" ⇒⇒ ⇒④
   */
  const handleWriteBack = useCallback(async () => {
    const doc = currentDoc;
    if (!doc) return;
    await runFlow('写回', async () => {
      // **去抖里那一次不等了** ✓ ⇒⇒ 写回那一步会落 ⇒⇒ ⇒④
      drafts.drop(doc.id);
      // **关联为空 ⇒ ⇒ 这一次保存是"写到新目标"** ✓ ⇒ ⇒ 写成功即建立关联 ✓（§8.2 ✓）。
      if (contexts.read(doc.id) === undefined) {
        await saveToNewTarget(doc);
        return;
      }
      await writeBackDocument(doc);
    });
  }, [currentDoc, runFlow, drafts]);

  /**
   * **另存为** ✓（§6.2 ✓）：**产生另一个文档** ✓ ⇒ ⇒ 旧文档不受影响 ✓。
   */
  const handleSaveAs = async () => {
    const doc = currentDoc;
    if (!doc) return;
    /**
     * **另存为（入口）** ✓ ⇒⇒ 入口进通道 ⇒⇒ 步骤是普通的 async 函数 ⇒⇒ ⇒④（§13.3、§13.5 ✓）
     *
     * **前提** ⇒⇒ 有当前文档 ⇒⇒ **落盘** ⇒⇒ 另存为 ⇒⇒ ⇒④
     */
    await runFlow('另存为', async () => {
      await drafts.flush(doc);
      // **载荷类型随这份文档** ✓ ⇒ ⇒ 另存的那一份是同一种形状 ✓ ⇒ ⇒ 建议的文件名复用导出契约 ✓（§6.2 ✓）。
      const format = contexts.read(doc.id)?.file.sourceFormat ?? 'markdown';
      const suggestion = exportFile(doc.meta.title || doc.id, format);
      let bytes: Uint8Array;
      try {
        bytes = await sourceBytes.bytesFor(doc, format);
      } catch (error) {
        await reportFailure({category: 'save-failed', detail: String(error), cause: error});
        return;
      }
      const result = await saver.saveAs({
        document: doc,
        bytes,
        suggestedName: suggestion.name,
      });
      if (result.kind === 'cancelled') {
        pushNotice({tone: 'info', message: SAVE_AS_TEXTS.cancelled});
        return;
      }
      if (result.kind === 'already-bound') {
        pushNotice({tone: 'warning', message: SAVE_AS_TEXTS.alreadyBound});
        return;
      }
      if (result.kind === 'unconfirmed') {
        // **写出去了，但读没有确认** ✓ ⇒ ⇒ **关联不成立** ✓ ⇒ ⇒ 说清那一句 ✓（§8.5 ✓）。
        pushNotice({tone: 'warning', message: SAVE_AS_TEXTS.unconfirmed});
        return;
      }
      if (result.kind === 'failed') {
        await reportFailure({
          category: 'save-failed',
          detail: String(result.error),
          cause: result.error,
        });
        return;
      }
      // **等已发出的同步完成再切换** ✓ ⇒ ⇒ **M5-11** ✓ ⇒ ⇒
      // **迟到的那次只影响原上下文** ✓ ⇒ ⇒ 那边自己核对绑定身份 ✓ ⇒ ⇒ **顺序有保证** ✓。
      // ⇒ ⇒ **顺序由通道保证** ⇒⇒ 不用再"等在飞的那一次" ⇒⇒ ⇒④（§13.2 ✓）
      // **成功** ⇒ ⇒ **新文档** ✓ ⇒ ⇒ 初始即已同步 ✓ ⇒ ⇒ **切过去** ✓ ⇒ ⇒ 旧文档一个字不动 ✓（§6.2 ✓）。
      openIntoWorkbench(result.document);
      pushNotice({tone: 'success', message: SAVE_AS_TEXTS.saved});
    });
  };

  /**
   * **快捷键** ✓：`Ctrl/Cmd+S` ✓ ⇒ ⇒ **桌面端与按钮完全相同的动作** ✓（§6.3 ✓）
   * ⇒ ⇒ 写回文件 ✓；**Web 端没有同步目标** ⇒ ⇒ **立即落盘** ✓（§8.2 ✓）。
   */
  const handleShortcutSave = useCallback(async () => {
    const doc = currentDoc;
    if (!doc) return;
    // **去抖里那一次不等了** ✓ ⇒ ⇒ 桌面端由写回那一步落盘 ✓ ⇒ ⇒ 不会存两遍 ✓。
    if (desktop) {
      // **桌面端 ⇒ ⇒ 写回文件** ✓ ⇒ ⇒ 与按钮完全相同的动作 ✓ ⇒ ⇒ 同一个入口 ✓ ⇒⇒ ⇒④
      await handleWriteBack();
      return;
    }
    // **网页端 ⇒ ⇒ 立即落盘** ✓ ⇒ ⇒ **入口进通道** ⇒⇒ ⇒④（§13.5 ✓）
    await runFlow('保存', async () => {
      await drafts.flush(doc);
    });
  }, [currentDoc, desktop, runFlow, handleWriteBack]);

  /**
   * **`Ctrl/Cmd+S`** ✓（设计 §6.3 ✓）：**桌面端与按钮完全相同的动作** ✓ ⇒ ⇒ 写回文件 ✓；
   * **Web 端没有同步目标** ⇒ ⇒ **立即落盘** ✓（§8.2 ✓）。
   */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSaveShortcut(event)) return;
      event.preventDefault();
      if (exportModalOpen) return;
      reportAsync('save-failed', handleShortcutSave());
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleShortcutSave, exportModalOpen]);

  /**
   * **把这一份放进会话与库** ✓ ⇒⇒ 稳定的操作 ⇒⇒ ⇒④
   */
  const openIntoWorkbench = useCallback(
    (doc: DocumentRecord) => {
      capturePosition();
      sessions.open(doc);
      workbench.dispatch({type: 'library.opened', doc});
      workbench.dispatch({type: 'mode.set', id: doc.id, mode: 'flow'});
    },
    [capturePosition, sessions, workbench],
  );
  /**
   * **打开一份文档** ✓ ⇒⇒ 稳定的操作 ⇒⇒ 协作对象建一次也能用它 ⇒⇒ ⇒④
   *
   * **库在调用时读** ⇒⇒ 不读渲染里的那份 ⇒⇒ ⇒④
   */
  const openDocument = useCallback(
    async (doc: DocumentRecord): Promise<OpenResult> => {
      const inSession = sessions.documentIds.includes(doc.id);
      const existing = inSession
        ? sessions.read(doc.id).document
        : workbench.getState().library.find((value) => value.id === doc.id);
      if (inSession || existing) {
        // **聚焦已有那一份** ✓ ⇒ ⇒ **不覆盖草稿** ✓ ⇒ ⇒ 把它给出去 ✓
        // ⇒ ⇒ 好按内容比较基线 ✓（§2.3 ✓、§5.5 ✓）。
        selectDocument(doc.id);
        return {status: 'focused', existing};
      }
      if (sessions.documentIds.length >= 32)
        throw new Error('最多同时打开32个文档，请先关闭一个标签页。');
      await saveDocument(doc);
      // Capture the currently displayed session when the write completes, not when file reading began.
      openIntoWorkbench(doc);
      return {status: 'opened'};
    },
    [openIntoWorkbench, selectDocument, sessions, workbench],
  );
  /**
   * **网页端那一份导入器** ✓ ⇒⇒ 装配 ⇒⇒ 建一次 ⇒⇒ ⇒④
   *
   * **它的回调是稳定的** ⇒⇒ `openDocument` ⇒⇒ ⇒④ ⇒⇒ 不追值 ⇒⇒ ⇒④
   */
  /**
   * **导入那几个协作对象** ✓ ⇒⇒ **一次装配** ⇒⇒ 普通函数 ⇒⇒ 不进容器 ⇒⇒ ⇒④
   *
   * **端口是稳的** ⇒⇒ `openDocument` ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ **平台差异落在工厂上** ⇒⇒ 这一层不关心网页端还是本机端 ⇒⇒ ⇒④
   */
  const importServices = useRef(
    createImportServices<
      NativeSelection,
      ReturnType<typeof createWebSourceImport>,
      ReturnType<typeof createNativeSourceImport>
    >(
      {
        contexts,
        open: openDocument,
        reference: nativeFileReference,
        boundDocument: (reference) => contexts.documentFor(reference),
        detect: (handle) => detectNativeTarget(handle),
        // **这一次没有成为绑定的凭据时才放** ✓ ⇒ ⇒ 原生侧不留无主的凭据 ✓（§5.1 ✓）。
        releaseHandle: (handle) => releaseNativeFile(handle),
      },
      {
        web: (open) => createWebSourceImport(open),
        native: ({boundSelection, open}) => createNativeSourceImport({boundSelection}, open),
      },
    ),
  ).current;
  /**
   * **新建** ✓ ⇒⇒ 一条流程 ⇒⇒ 经运行器 ⇒⇒ ⇒④（工作台模型 §12.4 ✓）
   *
   * **步骤** ⇒⇒ 建一份空文档 ⇒⇒ 走"打开" ⇒⇒ ⇒④
   */
  const handleCreateDoc = () => {
    if (importBusy) return;
    setActionError('');
    void runFlow(
      '新建',
      async () => {
        try {
          await openDocument(createNewDocument('新建 Markdown 文档'));
        } catch (error) {
          setActionError('操作失败，原文档与编辑内容已保留：' + String(error));
          void reportFailure({
            category: 'storage-write-failed',
            detail: String(error),
            cause: error,
          });
        }
      },
      // **每次都是新的一份** ⇒⇒ 目标每次不同 ⇒⇒ 同名不同目标 ⇒⇒ **不合并** ⇒⇒ ⇒④
      createRenderNonce(),
    );
  };
  /**
   * **导入** ✓ ⇒⇒ 一条流程 ⇒⇒ 经运行器 ⇒⇒ ⇒④（工作台模型 §12.4 ✓）
   *
   * **步骤** ⇒⇒ 一批一起处理 ⇒⇒ 逐份走"打开" ⇒⇒ 结果成批显示 ⇒⇒ ⇒④
   */
  const handleImportFiles = async (files: File[]) => {
    const service = importServices.web;
    /**
     * **没有服务就真的做不了** ⇒⇒ ⇒④
     *
     * **为什么不再问"忙不忙"** ⇒⇒ 盒子已经串行了 ⇒⇒ 第二批进盒子、等第一批走完 ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ **⇒⇒ 静默丢掉的那一批没有提示** ⇒⇒ 用户以为导进去了 ⇒⇒ ⇒④
     */
    if (!service) return;
    await runFlow(
      '导入',
      async () => {
        setImportResults([]);
        try {
          const result = await service.run(files);
          if (result.status === 'completed') setImportResults(result.items);
        } catch (error) {
          setImportResults([{name: '导入', status: 'failed', message: String(error)}]);
          void reportFailure({category: 'import-rejected', detail: String(error), cause: error});
        }
      },
      // **每次都是新的一份** ⇒⇒ 目标每次不同 ⇒⇒ 同名不同目标 ⇒⇒ **不合并** ⇒⇒ ⇒④
      createRenderNonce(),
    );
  };
  /*
   * **桌面端：选择器与拖放进同一个批次** ✓ ⇒ ⇒ 去重行为一致 ✓（M4-6 ✓）。
   */
  /**
   * **跑这一批原生文件** ✓ ⇒⇒ 稳定的操作 ⇒⇒ 拖放监听只订一次也能用它 ⇒⇒ ⇒④
   */
  const runNativeBatch = useCallback(
    async (files: readonly NativeSelection[]) => {
      const service = importServices.native;
      if (!service) {
        // **批次还没起来** ✓ ⇒ ⇒ 这一批不用 ✓ ⇒ ⇒ 原生侧已经为它们签发了句柄 ✓
        // ⇒ ⇒ 放掉 ✓ ⇒ ⇒ 原生侧不留无主的凭据 ✓（§5.1 ✓）。
        for (const file of files) void releaseNativeFile(file.key).catch(() => {});
        return;
      }
      if (service.busy) {
        // **上一批还没走完** ✓ ⇒ ⇒ 这一批不用 ✓ ⇒ ⇒ **交给批次去放掉** ✓
        // ⇒ ⇒ 那条规则在应用层 ✓（§5.1 ✓）⇒ ⇒ 这里不碰忙碌状态 ✓。
        await service.run(files);
        return;
      }
      /**
       * **打开（本机）** ✓ ⇒⇒ 一条流程 ⇒⇒ 经运行器 ⇒⇒ ⇒④（工作台模型 §12.4 ✓）
       */
      await runFlow(
        '打开（本机）',
        async () => {
          setImportResults([]);
          try {
            const result = await service.run(files);
            if (result.status === 'completed') {
              setImportResults(result.items);
              // **命中既有绑定的都聚焦** ✓ ⇒ ⇒ 不止第一个 ✓ ⇒ ⇒ 不新建、不覆盖 ✓（M4-4 ✓）。
              for (const item of result.items) {
                if (
                  (item.status === 'focused' ||
                    item.status === 'changed' ||
                    item.status === 'missing') &&
                  item.documentId
                )
                  selectDocument(item.documentId);
              }
            }
          } catch (error) {
            setImportResults([{name: '打开', status: 'failed', message: String(error)}]);
            void reportFailure({category: 'import-rejected', detail: String(error), cause: error});
          }
        },
        // **每次都是新的一份** ⇒⇒ 目标每次不同 ⇒⇒ 同名不同目标 ⇒⇒ **不合并** ⇒⇒ ⇒④
        createRenderNonce(),
      );
    },
    [runFlow, selectDocument],
  );
  const handleOpenNative = async () => {
    if (importBusy) return;
    let files: NativeSelection[] | undefined;
    try {
      files = await selectNativeOpen();
    } catch (error) {
      // **对话框打不开** ✓ ⇒ ⇒ 按机器码说那句话 ✓ ⇒ ⇒ 不是"有个操作没能完成" ✓（§9 ✓）。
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
    // **用户没选** ⇒ ⇒ 什么都不做 ✓ ⇒ ⇒ 不是失败 ✓（§9 ✓）。
    if (!files || !files.length) return;
    await runNativeBatch(files);
  };
  /*
   * **桌面端才有的两件事** ✓：那个"打开"入口 ✓ 与拖放 ✓（§8.1 ✓、§5.4 ✓）。
   *
   * **拖放与选择器进同一个批次** ✓ ⇒ ⇒ 去重行为一致 ✓（M4-6 ✓）。
   * **订阅只订一次** ✓ ⇒ ⇒ 回调走 ref ✓ ⇒ ⇒ 拿到的却是当下的那份 ✓。
   */
  useEffect(() => {
    reportAsync(
      'app-internal-failed',
      isDesktopRuntime().then((value) =>
        workbench.dispatch({type: 'startup.environment', desktop: value}),
      ),
    );
  }, []);
  useEffect(() => {
    if (!desktop) return;
    const opener = importServices.nativeOpener;
    if (!opener) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      const unlisten = await listenNativeDrop((files) => {
        reportAsync('import-rejected', runNativeBatch(files));
      });
      if (cancelled) {
        unlisten();
        return;
      }
      stop = unlisten;
    })().catch((error) => {
      // **自己接住** ✓ ⇒ ⇒ 不留一个没人管的拒绝 ✓ ⇒ ⇒ 那一条拒绝曾让日志只说"出了个拒绝" ✓ ⇒ ⇒
      // **报出来并说清在哪儿** ✓ ⇒ ⇒ 拖放监听没注册上这件事**日志里看得见** ✓ ⇒ ⇒
      // 不用再开控制台找那一行 ✓。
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
  }, [desktop]);
  // 导入的忙碌与结果：**进右下消息区** ✓（设计 §3 ✓）⇒ ⇒ 归属还在这里 ✓
  // ⇒ ⇒ 只是换了个形状与位置 ✓ ⇒ ⇒ 文字与动作照旧 ✓。
  const importMessage = importBusy ? (
    <MessageCard body="正在读取、校验并导入文件…" role="status" />
  ) : importResults.length > 0 ? (
    <ImportResultNotice
      key={importResultBatch.id}
      items={importResults}
      leaving={importResultBatch.leaving}
      /**
       * **停留资格是这一批的性质** ⇒⇒ 主人算 ⇒⇒ 组件不自己算 ⇒⇒ ⇒④
       *
       * **有失败就不自己走** ⇒⇒ 等人处理 ⇒⇒ ⇒④
       */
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
  // 消息区：**两种界面状态共用一处** ✓ ⇒ ⇒ 通知与导入结果始终在同一个区域里 ✓。
  // `tabIndex={-1}` ⇒ ⇒ 消息都收走后，焦点有个落点 ✓（设计 §9 ✓）。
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
  /**
   * 删掉一份文档 ✓。
   *
   * **它不向外抛** ✓ ⇒ ⇒ 界面调用它不会变成一次未处理的拒绝 ✓ ⇒ ⇒
   * 日志里不会出现笼统的 rejection ✓ ⇒ ⇒ 失败是失败，不是崩溃 ✓。
   */
  const handleDeleteDoc = (id: string) => {
    void deleteFlow(id).catch((error) => {
      setActionError('操作失败，原文档与编辑内容已保留：' + String(error));
      void reportFailure({category: 'storage-write-failed', detail: String(error), cause: error});
    });
  };
  /**
   * **删除** ✓ ⇒⇒ **入口进通道** ✓ ⇒⇒ 步骤是普通的 async 函数 ⇒⇒ ⇒④（§13.3、§13.5 ✓）
   *
   * **前提在开始时重判** ⇒⇒ 在盒子里等着的时候那一份可能已经不在库里了 ⇒⇒ ⇒④
   */
  const deleteFlow = async (id: string) => {
    const outcome = await runFlow(
      '删除',
      async (ports) => {
        /**
         * **库在调用时读** ⇒⇒ 在盒子里等着的时候库里可能已经变了 ⇒⇒ ⇒④
         *
         * **为什么不读渲染里那一份** ⇒⇒ 那是那一刻的 ⇒⇒ ⇒④（§13.4 ✓）
         */
        const library = documentList(workbench.getState().library, sessions.openedDocuments());
        // **前提重判** ⇒⇒ 还在库里才继续 ⇒⇒ ⇒④（§13.5 ✓）
        const doc = library.find((value) => value.id === id);
        if (!doc) return;
        // **删之前问一句** ✓ ⇒ ⇒ 走应用内的对话框 ✓ ⇒ ⇒ 不靠宿主的 confirm ✓ ⇒ ⇒
        // 每一处都长一个样 ✓ ⇒ ⇒ 用户知道自己在答应什么 ✓。
        const confirmed = await ports.ask({
          title: CONFIRM_TEXTS.delete.title,
          description: CONFIRM_TEXTS.delete.description,
          subject: doc.meta.title,
          confirmLabel: CONFIRM_TEXTS.delete.confirm,
          cancelLabel: CONFIRM_TEXTS.cancel,
        });
        if (!confirmed) return;
        setActionError('');
        drafts.drop(id);
        await deleteDocument(id);
        removeSession(id);
        workbench.dispatch({type: 'library.removed', id});
        // **删掉的正是当前打开的那一份 ⇒ ⇒ 工作区不能空着** ✓ ⇒ ⇒ 打开列表里的下一个 ✓。
        // **还有别的会话开着** ✓ ⇒ ⇒ 落点已经切过去了 ✓ ⇒ ⇒ 这里不用管 ✓。
        if (sessions.activeDocumentId) return;
        const next = nextDocumentAfterDeletion(library, id);
        if (next) selectDocument(next.id);
      },
      // **动的是哪一份** ⇒⇒ 删两份不是同一件事 ⇒⇒ ⇒④
      id,
    );
    if (outcome.status === 'failed')
      setActionError('操作失败，原文档与编辑内容已保留：' + String(outcome.error));
    reportFlowFailure(outcome, 'storage-write-failed');
  };

  const handleScrollToHeading = (headingId: string, line?: number) => {
    if (!currentDoc) return;
    const target = line ?? derived.outline.find((value) => value.id === headingId)?.line;
    if (!target) return;
    placeEditor(target);
    /*
     * **显式导航** ✓ ⇒⇒ 目标是**一个具体的块** ✓ ⇒⇒ 不是"对齐到编辑器那侧" ✓ ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 预览还没就绪 ⇒⇒ 先记下这个位置 ✓ ⇒⇒ 就绪后落在它上面 ✓ ⇒⇒ ⇒④
     *
     * **大纲只写编辑器** ✓ ⇒⇒ 预览由链的下一跳跟上 ✓ ⇒⇒ 不会一对二 ✓ ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 下一跳的落点取编辑器写完之后的当前视口位置 ✓ ⇒⇒ ⇒④
     */
    /**
     * **导航是命令，不是同步** ✓ ⇒⇒ 大纲不写事实 ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 但编辑器确实动了 ⇒⇒ 事实要重新量 ⇒⇒ 下一跳才跟得上 ⇒⇒ ⇒④
     */
    positionEvents.navigated();
  };
  const handleEditorGeometryChange = positionEvents.onEditorGeometryChange;
  const handleEditorScroll = positionEvents.onEditorScroll;
  /**
   * **预览滚了** ✓ ⇒⇒ 先记下自己的位置 ⇒⇒ 再交给位置同步 ⇒⇒ ⇒④
   *
   * **为什么是这个顺序** ⇒⇒ 位置变化的时刻就是滚动 ⇒⇒ 准入与否都算数 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 与原来一致 ⇒⇒ ⇒④
   */
  const handlePreviewScroll = () => {
    rememberPreviewScroll();
    positionEvents.onPreviewScroll();
  };
  /**
   * **事实给预览的那一行** ✓ ⇒⇒ 排版变了预览自己按它放回 ⇒⇒ ⇒④
   *
   * **同步关着时给不出** ⇒⇒ 预览待在自己的地方 ⇒⇒ 不由事实管 ⇒⇒ ⇒④
   *
   * **为什么由预览自己放** ⇒⇒ 应用放在输入视图上 ⇒⇒ 输入视图被清掉 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 读者刚点进预览、刚滚了一下，那一下就没了 ⇒⇒ ⇒④
   */
  const previewFact = () => {
    if (!syncScroll || !currentDoc) return undefined;
    return {line: viewSync.truth(currentDoc.id).line};
  };
  const changePreviewMode = (mode: 'flow' | 'a4') => {
    capturePosition();
    if (currentDoc) workbench.dispatch({type: 'mode.set', id: currentDoc.id, mode});
  };

  /**
   * **公式模式** ✓ ⇒⇒ **发一个纯操作** ⇒⇒ ⇒④
   *
   * **为什么** ⇒⇒ 规则在应用层 ⇒⇒ App 不自己拼文档 ⇒⇒ ⇒④（§10.3 ✓）
   */
  const handleMathModeToggle = (mode: 'mathml' | 'svg') => {
    if (!currentDoc) return;
    const updated = withMathMode(currentDoc, mode);
    // **没变就是没变** ⇒⇒ 不用写回去 ⇒⇒ ⇒④
    if (updated === currentDoc) return;
    applyDocument(updated);
  };

  /** 纸张尺寸：**改的是当前文档的主题** ✓ ⇒ ⇒ 预览与导出用同一张纸 ✓（设计 §7 ✓）。 */
  const handlePaperSizeChange = (size: PaperSize) => {
    if (!currentDoc) return;
    const updated = withPaperSize(currentDoc, size);
    if (updated === currentDoc) return;
    applyDocument(updated);
  };

  /** **图片质量** ✓ ⇒⇒ **发一个纯操作** ⇒⇒ ⇒④ */
  const handleImageQualityChange = (quality: number) => {
    if (!currentDoc) return;
    const updated = withImageQuality(currentDoc, quality);
    if (updated === currentDoc) return;
    applyDocument(updated);
  };

  // All three panes are independent; the final visible pane cannot be hidden.
  /**
   * **三个开关只发操作** ✓ ⇒ ⇒ 规则在应用层 ⇒ ⇒ App 不自己判断 ⇒ ⇒ ⇒④（工作台模型 §10.3 ✓）
   */
  const handleToggle = (pane: 'sidebar' | 'editor' | 'preview') => {
    capturePosition();
    workbench.dispatch({type: 'layout.toggled', pane, narrow: paneReading.narrow});
  };
  const handleToggleSidebar = () => handleToggle('sidebar');
  const handleToggleEditor = () => handleToggle('editor');
  const handleTogglePreview = () => {
    /*
     * **预览的位置不单独记** ✓ ⇒⇒ 它由**编辑器那侧的行**决定 ✓ ⇒⇒ ⇒④
     * ⇒⇒ 显示时按同一源行对齐 ✓ ⇒⇒ 不还原"隐藏那一刻的像素" ✓ ⇒⇒ ⇒④
     *
     * **为什么不还原那一份像素** ✓ ⇒⇒ 隐藏期间宽度会变 ✓ ⇒⇒ 同一像素已是另一块 ✓ ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 还原它就等于**拿旧位置当新位置** ✓ ⇒⇒ ⇒④
     */
    handleToggle('preview');
  };

  if (!currentDoc)
    return (
      <div className="h-screen flex flex-col bg-neutral-950 text-neutral-300">
        {waitingNotice}
        {recoveryNotice}
        {messageRegion}
        {startup.status !== 'loading' ? (
          <div className="flex flex-1 min-h-0">
            <Sidebar
              documents={documents}
              currentDocId=""
              onSelectDoc={selectDocument}
              onCreateDoc={handleCreateDoc}
              onDeleteDoc={handleDeleteDoc}
              onImportFiles={(files) => {
                reportAsync('import-rejected', handleImportFiles(files));
              }}
              {...(desktop
                ? {
                    onOpenNative: () => {
                      reportAsync('document-open-failed', handleOpenNative());
                    },
                  }
                : {})}
              importBusy={importBusy}
              onScrollToHeading={() => {}}
              currentMarkdown=""
            />
            <main className="flex-1 flex flex-col items-center justify-center gap-4">
              <p>选择文档以打开标签页，或新建文档。</p>
              <Button variant="primary" size="md" onClick={handleCreateDoc}>
                新建独立文档
              </Button>
            </main>
          </div>
        ) : (
          <p role="status">正在初始化 MarkFlow 墨流工作台...</p>
        )}
      </div>
    );

  const lines = currentDoc.markdown.split('\n');
  const charCount = currentDoc.markdown.length;
  const wordCount = currentDoc.markdown.trim().split(/\s+/).filter(Boolean).length;
  const lineCount = lines.length;

  const tabBar = (
    <DocumentTabs
      tabs={tabs.map((id) => {
        const value = sessions.read(id);
        return {id, title: value.document.meta.title, dirty: value.dirty};
      })}
      activeId={currentDocId}
      onActivate={selectDocument}
      onClose={(id) => {
        reportAsync('app-internal-failed', closeTab(id));
      }}
    />
  );

  // `color-scheme` 让原生控件与消息模块的明暗跟着应用的开关走 ✓（设计 §5 ✓）。
  return (
    <div
      className={`isolate h-screen w-screen flex flex-col overflow-hidden ${isDark ? 'dark bg-neutral-950' : 'bg-neutral-100'}`}
      inert={exportModalOpen || undefined}
      style={{colorScheme: isDark ? 'dark' : 'light'}}
    >
      {waitingNotice}
      {recoveryNotice}
      {/* 3-Zone Top Bar */}
      <TopBar
        layout={layout}
        onToggleSidebar={handleToggleSidebar}
        onToggleEditor={handleToggleEditor}
        onTogglePreview={handleTogglePreview}
        softWrap={softWrap}
        onSoftWrapChange={(value) => {
          capturePosition();
          workbench.dispatch({type: 'preference.softWrap', value});
          writeSoftWrapPreference(value);
        }}
        maxWidth={contentMaxWidth}
        onMaxWidthChange={(value) => {
          capturePosition();
          workbench.dispatch({type: 'preference.contentMaxWidth', value});
        }}
        paperSize={currentDoc.theme.paperSize}
        onPaperSizeChange={handlePaperSizeChange}
        imageQuality={currentDoc?.options.imageQuality ?? IMAGE_QUALITY_DEFAULT}
        onImageQualityChange={handleImageQualityChange}
        isDark={isDark}
        onThemeToggle={() =>
          workbench.dispatch({type: 'preference.dark', value: !workbenchState.preferences.dark})
        }
        isDirty={isDirty}
        saveView={saveView}
        onWriteBack={() => reportAsync('save-failed', handleWriteBack())}
        onSaveAs={() => reportAsync('save-failed', handleSaveAs())}
        onOpenExport={() => setExportModalOpen(true)}
        exportButtonRef={exportButtonRef}
        onOpenRoadmap={() => setRoadmapModalOpen(true)}
        onOpenMessages={import.meta.env.DEV ? () => setMessageGalleryOpen(true) : undefined}
        documentTitle={currentDoc.meta.title}
        fileName={currentContext?.file.displayName}
        filePath={currentContext?.file.displayPath}
        syncStatus={syncStatus}
      />

      {/* Main Workbench Layout */}
      <div
        ref={attachWorkbench}
        className="flex-1 flex overflow-x-auto overflow-y-hidden min-h-0 relative"
        data-workbench="true"
      >
        {/* Collapsible Left Sidebar (大纲与多文档工作区) */}
        <div
          data-view="outline"
          inert={!layout.sidebarVisible}
          className={`transition-[width] duration-200 ease-in-out flex shrink-0 ${
            layout.sidebarVisible ? (layout.sidebarTakesAll ? 'w-full' : 'w-64') : 'w-0'
          } overflow-hidden relative`}
        >
          <Sidebar
            documents={documents}
            currentDocId={currentDocId}
            onSelectDoc={selectDocument}
            onCreateDoc={handleCreateDoc}
            onDeleteDoc={handleDeleteDoc}
            onImportFiles={(files) => {
              reportAsync('import-rejected', handleImportFiles(files));
            }}
            {...(desktop
              ? {
                  onOpenNative: () => {
                    reportAsync('document-open-failed', handleOpenNative());
                  },
                }
              : {})}
            importBusy={importBusy}
            onScrollToHeading={handleScrollToHeading}
            currentMarkdown={currentDoc.markdown}
            activeHeadingId={activeHeadingId}
            {...(layout.visibleCount > 1 ? {onToggleCollapse: handleToggleSidebar} : {})}
          />
        </div>

        {/* 侧边点击展开手柄：当大纲/侧栏隐藏时，在左侧边缘提供悬浮/常驻触发展开 */}
        {!workbenchState.layout.sidebarOpen && (
          <button
            onClick={handleToggleSidebar}
            className="mf-button w-5 hover:w-7 h-full bg-neutral-900 border-r border-neutral-800 flex flex-col items-center justify-center gap-2 text-neutral-500 hover:text-primary-ink-highlight hover:bg-neutral-800 transition-all z-20 shrink-0 select-none cursor-pointer group"
            title="侧边点击：展开大纲与文档工作区"
          >
            <ChevronRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-primary-ink transition-transform group-hover:translate-x-0.5" />
            <span className="text-[0.625rem] [writing-mode:vertical-rl] tracking-widest text-neutral-400 group-hover:text-neutral-200 font-medium">
              大纲与文档
            </span>
          </button>
        )}

        {/* Center / Right Content Viewports based on showEditor & showPreview */}
        <div
          className="flex-1 flex flex-col overflow-hidden min-h-0"
          style={{
            display:
              layout.sidebarTakesAll || (!layout.editorShown && !layout.previewShown)
                ? 'none'
                : undefined,
            /**
             * **下限取自量出来的数** ⇒⇒ 两栏并排用那个阈值 ⇒⇒ 一栏用面板自己的下限 ⇒⇒ ⇒④
             *
             * **为什么不再自己乘加** ⇒⇒ `calc()` 的意思由浏览器算 ⇒⇒ 应用只挑用哪个数 ⇒⇒ ⇒④
             */
            minWidth:
              layout.editorShown && layout.previewShown
                ? paneReading.geometry.narrowThreshold
                : layout.editorShown || layout.previewShown
                  ? paneReading.geometry.minimumPaneWidth
                  : 0,
          }}
        >
          {/* Resizing changes workbench geometry only; content max-width remains independent. */}
          <ResizablePanes
            labelledBy={'tab-' + encodeURIComponent(currentDocId)}
            onBeforeResize={capturePosition}
            geometry={paneReading.geometry}
            editor={
              layout.editorShown ? (
                <>
                  {/* 编辑器工具栏：**左置于编辑器这一列** ✓ ⇒ ⇒ 与 HTML 工具栏平齐 ✓。 */}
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
                    canUndo={currentSession?.canUndo ?? false}
                    canRedo={currentSession?.canRedo ?? false}
                    textareaRef={editorTextareaRef}
                    handleRef={editorHandleRef}
                    onScroll={handleEditorScroll}
                    onComposition={positionEvents.onCompositionChange}
                    fact={() => {
                      const truth = viewSync.truth(currentDoc.id);
                      return {line: truth.line, pixel: truth.pixel};
                    }}
                    onGeometryChange={handleEditorGeometryChange}
                    maxWidth={contentMaxWidth}
                  />
                  {tabBar}
                </>
              ) : null
            }
            preview={
              layout.previewShown ? (
                <>
                  {/* HTML 工具栏：**左置工具、右置状态** ✓ ⇒ ⇒ 与编辑器工具栏平齐 ✓。 */}
                  <HtmlToolbar
                    previewMode={previewMode}
                    onPreviewModeChange={changePreviewMode}
                    mathMode={mathMode}
                    onMathModeToggle={handleMathModeToggle}
                    showSync={layout.editorShown}
                    syncScroll={syncScroll}
                    onToggleSyncScroll={() =>
                      workbench.dispatch({
                        type: 'preference.syncScroll',
                        value: !workbenchState.preferences.syncScroll,
                      })
                    }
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
                      restoreTop={restorePreviewTop}
                      containerRef={previewContainerRef}
                      handleRef={previewHandleRef}
                      onScroll={handlePreviewScroll}
                      fact={previewFact}
                      totalLines={totalLines}
                    />
                  )}
                </>
              ) : null
            }
          />
          {!layout.editorShown && tabBar}
        </div>
      </div>

      {/* Bottom Status Bar */}
      <StatusBar
        charCount={charCount}
        wordCount={wordCount}
        lineCount={lineCount}
        mathMode={mathMode}
        revision={currentDoc.revision}
        isDirty={isDirty}
        syncStatus={syncStatus}
        onRetrySync={() => reportAsync('save-failed', handleWriteBack())}
      />

      {/* **冲突那一次提问** ✓ ⇒ ⇒ **走对话框不走通知** ✓ ⇒ ⇒ 决定留在原地 ✓（§8.6 ✓）。 */}
      {conflict.request ? (
        <ConflictDialog
          displayName={conflict.request.displayName}
          onChoose={(choice) => conflict.answer(choice)}
        />
      ) : null}

      {/*
       * **并发输入 ⇒ ⇒ 打断用户** ✓ ⇒ ⇒ 走对话框不走通知 ✓ ⇒ ⇒ 交织的状态不存在 ✓。
       * ⇒⇒ ⇒⇒ 知道了就恢复接受输入 ⇒⇒ ⇒④（总体设计 §4.3.1 ✓、`INV-SYNC-16` ✓）
       */}
      {gate.interrupted ? (
        <InputConflictDialog
          title={INPUT_INTERRUPT_TEXTS.title}
          description={INPUT_INTERRUPT_TEXTS.description}
          acknowledgeLabel={INPUT_INTERRUPT_TEXTS.acknowledge}
          onAcknowledge={() => gate.resume()}
        />
      ) : null}

      {/* **删除那一次提问** ✓ ⇒ ⇒ 走对话框不走通知 ✓ ⇒ ⇒ 决定留在原地 ✓。 */}
      {confirmPrompt.request ? (
        <ConfirmDialog
          title={confirmPrompt.request.title}
          description={confirmPrompt.request.description}
          subject={confirmPrompt.request.subject}
          confirmLabel={confirmPrompt.request.confirmLabel}
          cancelLabel={confirmPrompt.request.cancelLabel}
          onConfirm={() => confirmPrompt.answer(true)}
          onCancel={() => confirmPrompt.answer(false)}
        />
      ) : null}

      {/* **命令盒的告警** ✓ ⇒ ⇒ 被丢弃的那一条 ⇒ ⇒ 弹窗告诉用户 ✓ ⇒ ⇒ ⇒④ */}
      {channelAlert.request ? (
        <ChannelAlertDialog
          request={channelAlert.request}
          onConfirm={() => channelAlert.answer(true)}
          onCancel={() => channelAlert.answer(false)}
        />
      ) : null}

      {/* Export Modal */}
      <ExportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        document={currentDoc}
        mathMode={mathMode}
        onNotice={pushNotice}
        messageRegionId={messageRegionId}
        returnFocusRef={exportButtonRef}
      />

      {/* 消息区：通知与导入结果都在这里 ✓（设计 §3 ✓ ⇒ ⇒ 一个区域 ✓）。 */}
      {messageRegion}

      {/* 消息视觉页 ✓：**只在开发构建里** ✓ ⇒ ⇒ 它是核对用的工具，不是产品功能 ✓。 */}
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

      {/* Version Roadmap & 1.0 Audit Matrix Modal */}
      <RoadmapModal
        isOpen={roadmapModalOpen}
        onClose={() => setRoadmapModalOpen(false)}
        currentDoc={currentDoc}
      />
    </div>
  );
}
