/**
 * MarkFlow (墨流) 核心应用容器
 * 遵循《Markdown 编辑器总体设计方案 V0.2.8》
 * 整合：三栏工作台、多文档与大纲、双模公式与图表、流式/分页预览、导出中心与 1.0 审查看板
 */

import {useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect, useId} from 'react';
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
import {noticeStore, type NoticeTone} from './application/notices';
import {CONFIRM_TEXTS, messageText} from './application/messages';
import {reportAsync, reportFailure} from './core/platform/failures';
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
import type {PaneGeometry} from './core/model/paneSplit';
import type {PaperSize} from './core/model/paperSizes';
import {readPaneGeometry} from './core/platform/web/paneGeometry';
import {DocumentTabs} from './components/workspace/DocumentTabs';
import {DocumentSessions} from './application/sessions/documentSessions';
import {saveSource} from './application/workspace/sourceSave';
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
import {type ImportItemResult, type OpenResult} from './application/workspace/sourceImport';
import {
  WorkbenchPreviewRuntime,
  type PreviewView,
} from './core/platform/web/workbenchPreviewRuntime';
import {extractOutline} from './core/parse/markdown';
import {markdownSha256} from './application/tasks/previewIdentity';
import {DOCUMENT_MARKDOWN_MAX} from './core/model/documentSchema';
import {
  editorAlignedLineAt,
  editorGeometry,
  editorTopAt,
  sourceAnchorAt,
  sourceAnchorTop,
  previewBlockAtTop,
  previewSourceBlocks,
  type EditorGeometry,
  type ScrollHandle,
} from './components/workspace/sourceScroll';
import {
  createPositionTruth,
  type PositionTruth,
  type PositionTruthPorts,
  type ScrollOrigin,
} from './application/sync/positionTruth';
import {previewScrollTrusted, contentSyncedSyncAllowed} from './application/sync/contentBaseline';
import {createInputGate, type GateVerdict, type GateView} from './application/input/inputGate';

export default function App() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [currentDocId, setCurrentDocId] = useState<string>('');
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importResultBatch, setImportResultBatch] = useState<{
    id: number;
    items: ImportItemResult[];
  }>({id: 0, items: []});
  const importResults = importResultBatch.items;
  const setImportResults = useCallback((items: ImportItemResult[]) => {
    setImportResultBatch((previous) => ({id: previous.id + 1, items}));
  }, []);
  const importOpen = useRef<(doc: DocumentRecord) => Promise<OpenResult>>(async () => {
    throw new Error('导入尚未就绪');
  });
  const openSaved = useRef<(doc: DocumentRecord) => void>(() => {});
  const importer = useRef<ReturnType<typeof createWebSourceImport> | null>(null);
  if (!importer.current) importer.current = createWebSourceImport((doc) => importOpen.current(doc));
  /*
   * **桌面端那一套** ✓：系统选择器 ✓、拖放 ✓、会话里的文件绑定 ✓。
   *
   * **回调都放在 ref 里** ✓ ⇒ ⇒ 订阅只订一次 ✓ ⇒ ⇒ 拿到的却是当下的那份 ✓
   * ⇒ ⇒ 与 `importOpen` 同一形状 ✓ ⇒ ⇒ 不另立一种写法 ✓。
   */
  const [desktop, setDesktop] = useState(false);
  const contexts = useRef(new DocumentFileContexts()).current;
  const nativeFlow = useRef<(files: readonly NativeSelection[]) => Promise<void>>(async () => {});
  const nativeImporter = useRef<ReturnType<typeof createNativeSourceImport> | null>(null);
  /*
   * **打开与绑定是同一件事** ✓ ⇒ ⇒ 规则在应用层 ✓ ⇒ ⇒ 这里只是把它接起来 ✓。
   * **端口的回调都稳** ✓ ⇒ ⇒ 这个对象建一次就够 ✓ ⇒ ⇒ 批次的状态不丢 ✓。
   */
  const nativeOpener = useRef<DocumentOpener<NativeSelection> | null>(null);
  if (desktop && !nativeOpener.current)
    nativeOpener.current = new DocumentOpener<NativeSelection>(contexts, {
      open: (doc) => importOpen.current(doc),
      reference: nativeFileReference,
      boundDocument: (reference) => contexts.documentFor(reference),
      detect: (handle) => detectNativeTarget(handle),
      // **这一次没有成为绑定的凭据时才放** ✓ ⇒ ⇒ 原生侧不留无主的凭据 ✓（§5.1 ✓）。
      releaseHandle: (handle) => releaseNativeFile(handle),
    });
  /*
   * **平台给的那一半** ✓ ⇒ ⇒ **两端各一套** ✓ ⇒ ⇒ 差异落在实现上 ✓ ⇒ ⇒ 调用点不分叉 ✓（§6.5 ✓）。
   *
   * **放在 ref 里** ✓ ⇒ ⇒ **桌面端判定晚到一步也不影响** ✓ ⇒ ⇒ 服务那一份不用重建 ✓
   * ⇒ ⇒ **同目标串行那把队不丢** ✓。
   */
  const diskPorts = useRef<DiskPorts>(webDiskPorts);
  useEffect(() => {
    diskPorts.current = desktop ? nativeDiskPorts : webDiskPorts;
  }, [desktop]);
  /*
   * **冲突那一次提问** ✓ ⇒ ⇒ 问的那一方持有它 ✓ ⇒ ⇒ 上下文里不留"待用户决定" ✓（§4.1 ✓）。
   */
  const conflict = useConflictPrompt();
  /*
   * **删除那一次提问** ✓ ⇒ ⇒ 同样由问的那一方持有它 ✓ ⇒ ⇒ 走应用内的对话框 ✓。
   */
  const confirmPrompt = useConfirmPrompt();
  /*
   * **宿主给的那两个** ✓ ⇒ ⇒ 问用户 ✓、反向同步回填 ✓。
   *
   * **放在 ref 里** ✓ ⇒ ⇒ 服务建一次就够 ✓ ⇒ ⇒ 回调拿到的却是当下的那一份 ✓。
   *
   * **落草稿不在这里** ✓ ⇒ ⇒ **草稿与写回不接成一个流程** ✓ ⇒ ⇒
   * 草稿那边**自己报它自己** ✓（§6.1 ✓、§6.5 ✓）。
   */
  /** **当下是哪一个文档** ✓ ⇒ ⇒ 选目标时要知道拿哪一份比 ✓。 */
  const currentDocument = useRef<string>('');
  const applyPulled = useRef<(documentId: string, markdown: string) => number>(() => 0);
  /** **待写字节从哪来** ✓ ⇒ ⇒ 按源格式而异 ✓（§6.1 ✓）。 */
  const sourceBytes = useRef(new SourceBytes({editableHtml: editableHtmlSource})).current;
  const syncer = useRef<DocumentSyncer | null>(null);
  if (!syncer.current)
    syncer.current = new DocumentSyncer(contexts, {
      detect: (handle) => diskPorts.current.sync.detect(handle),
      targetPresent: (handle) => diskPorts.current.sync.targetPresent(handle),
      write: (handle, bytes, intent) => diskPorts.current.sync.write(handle, bytes, intent),
      read: (handle, format) => diskPorts.current.sync.read(handle, format),
      decide: (request) => conflict.ask(request),
      applyPulled: async (documentId, markdown) => applyPulled.current(documentId, markdown),
      /**
       * **门没过 ⇒ ⇒ 问用户一次** ✓（§6.1 ✓）。
       *
       * **只答"是/否"** ✓ ⇒ ⇒ **下一步由应用层选** ✓ ⇒ ⇒ **宿主只管把那句话说出来** ✓。
       */
      askGate: async (reason) =>
        confirmPrompt.ask({
          title: CONFIRM_TEXTS.gate.title,
          description: GATE_TEXTS[reason],
          subject: undefined,
          confirmLabel: CONFIRM_TEXTS.gate.confirm,
          cancelLabel: CONFIRM_TEXTS.cancel,
        }),
      /**
       * **换目标** ✓ ⇒ ⇒ **宿主把这一份写到新目标** ✓ ⇒ ⇒ **那边再过一次门** ✓ ⇒ ⇒
       * **绑定在那边读成功之后才成立** ✓（§4.1 ✓）。
       */
      saveElsewhere: async ({document, bytes}) => {
        const format = contexts.read(document.id)?.file.sourceFormat ?? 'markdown';
        const suggestion = exportFile(document.meta.title || document.id, format);
        const result = await saveTo.current!.saveTo({
          document,
          bytes,
          suggestedName: suggestion.name,
        });
        if (result.kind === 'saved') return {kind: 'written', revision: result.revision};
        // **用户取消 ⇒ ⇒ 那边没成** ✓ ⇒ ⇒ **不是失败** ✓ ⇒ ⇒ 两边都不动 ✓。
        if (result.kind === 'cancelled') return {kind: 'cancelled'};
        return {kind: 'failed', error: new Error('换到新目标也没写成')};
      },
    });
  /**
   * **选一个新目标** ✓ ⇒ ⇒ **跨目录那句话在那儿问** ✓（§6.2 ✓、M5-10 ✓）。
   *
   * **用户说不** ⇒ ⇒ **当没有目标** ✓ ⇒ ⇒ 规则那一侧就是"取消" ✓ ⇒ ⇒ 不写、不建立关联 ✓（§6.2 ✓）。
   *
   * **两条流程共用它** ✓ ⇒ ⇒ **另存为**与**写到新目标**问的是同一句 ✓ ⇒ ⇒ **规则只有一处** ✓。
   */
  const selectSaveTarget = async (suggestedName: string) => {
    const target = await diskPorts.current.saveAs.selectTarget(suggestedName);
    if (target === undefined) return undefined;
    const source = contexts.read(currentDocument.current)?.file.handle;
    // **没有原文件** ⇒ ⇒ 谈不上跨目录 ✓ ⇒ ⇒ 不问 ✓。
    if (source === undefined) return target;
    // **同目录由原生侧答** ✓ ⇒ ⇒ 路径不出原生侧 ✓（§3.4 ✓）。
    if (await diskPorts.current.sameDirectory(source, target.handle)) return target;
    if (
      await confirmPrompt.ask({
        title: CONFIRM_TEXTS.saveAs.title,
        description: SAVE_AS_TEXTS.crossDirectory,
        subject: undefined,
        confirmLabel: CONFIRM_TEXTS.saveAs.confirm,
        cancelLabel: CONFIRM_TEXTS.cancel,
      })
    )
      return target;
    // **不要了** ⇒ ⇒ 放掉这次的授权 ✓ ⇒ ⇒ 原生侧不留无主的凭据 ✓（§5.1 ✓）。
    await diskPorts.current.saveAs.releaseHandle(target.handle).catch(() => {});
    return undefined;
  };
  const saver = useRef<DocumentSaveAs | null>(null);
  if (!saver.current)
    saver.current = new DocumentSaveAs(contexts, {
      selectTarget: selectSaveTarget,
      write: (handle, bytes) => diskPorts.current.saveAs.write(handle, bytes),
      releaseHandle: (handle) => diskPorts.current.saveAs.releaseHandle(handle),
      targetPresent: (handle) => diskPorts.current.saveAs.targetPresent(handle),
      createDocument: async (source) => {
        const created = createNewDocument(source.meta.title || source.id);
        await saveDocument(created);
        return {...created, markdown: source.markdown};
      },
    });
  /** **写到新目标** ✓ ⇒ ⇒ **关联为空时那一次保存** ✓ ⇒ ⇒ **写成功即建立关联** ✓（§8.2 ✓）。 */
  const saveTo = useRef<DocumentSaveTo | null>(null);
  if (!saveTo.current)
    saveTo.current = new DocumentSaveTo(contexts, {
      selectTarget: selectSaveTarget,
      write: (handle, bytes) => diskPorts.current.saveAs.write(handle, bytes),
      releaseHandle: (handle) => diskPorts.current.saveAs.releaseHandle(handle),
      targetPresent: (handle) => diskPorts.current.saveAs.targetPresent(handle),
    });
  const [storageWarnings, setStorageWarnings] = useState<string[]>([]);
  const [recoveryCount, setRecoveryCount] = useState(0);
  const [loadComplete, setLoadComplete] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(true);

  // 3 视图独立控制状态
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [showEditor, setShowEditor] = useState<boolean>(true);
  const [showPreview, setShowPreview] = useState<boolean>(true);
  /**
   * **窄屏** ✓ ⇒ ⇒ 两个面板的最小宽度都放不下时，一次只显示一个视图 ✓（设计 §6 ✓）。
   *
   * **由宽度算出来** ✓ ⇒ ⇒ 不写回任何偏好 ✓ ⇒ ⇒ 窗口变宽回到并排 ✓。
   */
  const [narrow, setNarrow] = useState<boolean>(false);
  /** 窄屏下用户手动展开左栏 ✓ ⇒ ⇒ 与宽屏的左栏偏好分开 ✓。 */
  const [narrowSidebarOpen, setNarrowSidebarOpen] = useState<boolean>(false);
  /** **焦点在哪一侧** ✓ ⇒ ⇒ 窄屏时显示那一侧 ✓（设计 §6 ✓）。 */
  const [focusedView, setFocusedView] = useState<'editor' | 'preview'>('editor');
  /**
   * 面板几何 ✓：**从 CSS 的 token 解析** ✓ ⇒ ⇒ 取值只有一处 ✓（原则 1.4 ✓）。
   */
  const [paneGeometry, setPaneGeometry] = useState<PaneGeometry>({
    minimumPaneWidth: 0,
    splitHandleWidth: 0,
  });
  const [previewMode, setPreviewMode] = useState<'flow' | 'a4'>('flow');
  const [softWrap, setSoftWrap] = useState(readSoftWrapPreference);
  const [contentMaxWidth, setContentMaxWidth] = useState<number | 'full'>(1024);

  const [mathMode, setMathMode] = useState<'mathml' | 'svg'>('mathml');
  const sessions = useRef(new DocumentSessions()).current;
  const runtime = useRef<WorkbenchPreviewRuntime | null>(null);
  const [tabs, setTabs] = useState<string[]>([]);
  const [, sessionChanged] = useState(0);
  const [preview, setPreview] = useState<PreviewView>({
    documentId: '',
    kind: 'preview.flow',
    state: 'pending',
  });
  const tabModes = useRef(new Map<string, 'flow' | 'a4'>());
  const tabHeadings = useRef(new Map<string, string | null>());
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

  // 同步滚动与大纲高亮状态
  const [syncScroll, setSyncScroll] = useState<boolean>(true);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  /** **编辑器对外的把手** ✓ ⇒ ⇒ 滚动位置归编辑器所有 ✓ ⇒ ⇒ ⇒④ */
  const editorHandleRef = useRef<EditorHandle | null>(null);
  /** **预览对外的把手** ✓ ⇒ ⇒ 滚动位置归预览所有 ✓ ⇒ ⇒ ⇒④ */
  const previewHandleRef = useRef<ScrollHandle | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const workbenchObserver = useRef<ResizeObserver | null>(null);
  /**
   * **窄屏由宽度算出** ✓ ⇒ ⇒ 连两个面板的最小宽度都放不下时，一次只显示一个视图 ✓（设计 §6 ✓）。
   *
   * 判据取自既有的面板下限（两个面板各 360px 加分隔条）✓ ⇒ ⇒ 不另拍一个断点 ✓。
   */
  const attachWorkbench = useCallback((element: HTMLDivElement | null) => {
    workbenchObserver.current?.disconnect();
    workbenchObserver.current = null;
    if (!element) return;
    const measure = () => {
      const geometry = readPaneGeometry(element);
      setPaneGeometry(geometry);
      setNarrow(
        element.getBoundingClientRect().width <
          geometry.minimumPaneWidth * 2 + geometry.splitHandleWidth,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    workbenchObserver.current = observer;
    /**
     * **焦点在哪一侧** ✓ ⇒ ⇒ 窄屏时显示那一侧 ✓（设计 §6 ✓）。
     *
     * 编辑器靠 DOM 焦点 ✓（程序性滚动不算 ✓），预览靠指针 ✓（滚动同步不算 ✓）。
     */
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-view=editor]')) setFocusedView('editor');
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-view=html]')) setFocusedView('preview');
    };
    element.addEventListener('focusin', onFocusIn);
    element.addEventListener('pointerdown', onPointerDown);
  }, []);
  /** 消息区域 ✓：通知列表要知道焦点该落回哪儿 ✓ ⇒ ⇒ 区域由这里给它 ✓。 */
  const messageRegionRef = useRef<HTMLDivElement | null>(null);
  const messageRegionId = useId();
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  /**
   * **预览自己的位置** ✓ ⇒⇒ 按**文档**存 ✓ ⇒⇒ ⇒④
   *
   * **为什么按文档存** ✓ ⇒⇒ 切文档时它还留着上一个文档的行 ✓ ⇒⇒ 落到别处 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 与编辑器那侧的 `tabEditorGeometry` 一样按文档存 ✓ ⇒⇒ ⇒④
   */
  const previewLine = useRef(new Map<string, number>());
  const lastEditorGeometry = useRef<EditorGeometry>({lineHeight: 24, paddingTop: 12});
  const tabEditorGeometry = useRef(new Map<string, EditorGeometry>());
  // 滚动的模型：内容是源文档的行序列，视口是内容上的一个窗口，滚动就是移动这个窗口。
  // 状态是应用上次对这个面板做过的一次放置，记两样：
  //   位置——应用自己设的，浏览器会原样报回来，等值比较即可判身份；
  //   行——这次放置对应哪一行（内容坐标），是同步的落点。

  /**
   * **恢复一个面板的位置** ✓ ⇒⇒ **两段** ✓ ⇒⇒ ⇒④
   *
   * **第一段：按像素放** ✓ ⇒⇒ 会话里存的就是像素 ✓ ⇒⇒ 布局没变时最准 ✓ ⇒⇒ ⇒④
   * **第二段：核对那一行还在不在原处** ✓ ⇒⇒ 不在 ⇒⇒ 按锚点校正 ✓ ⇒⇒ ⇒④
   *   ⇒⇒ 布局变了的时候像素指错地方 ✓ ⇒⇒ 那时以锚点为准 ✓ ⇒⇒ ⇒④
   */
  const restorePane = (handle: ScrollHandle | null, pixel: number, line: number | null) => {
    if (!handle) return;
    handle.placePixel(pixel);
    if (line != null && Math.abs(handle.lineAt() - line) > 1) handle.place(line);
  };
  /** **请编辑器显示第几行** ✓ ⇒ ⇒ 像素由编辑器自己算 ✓ ⇒ ⇒ ⇒④ */
  const placeEditor = (top: number, line: number | null) => {
    const editor = editorTextareaRef.current;
    if (!editor) return;
    editorHandleRef.current?.place(line ?? editorAlignedLineAt(top, editorGeometry(editor)));
  };

  const pendingSaves = useRef(
    new Map<string, {timer: ReturnType<typeof setTimeout>; doc: DocumentRecord}>(),
  );

  /**
   * **输入与滚动撞上了怎么办** ✓ ⇒⇒ 判定放在应用侧 ✓ ⇒⇒ ⇒④
   *
   * **合成期间不做位置同步** ✓ ⇒⇒ 输入的那一下更重要 ⇒⇒ ⇒④
   */
  const [composing, setComposing] = useState(false);
  /**
   * **面板正在被拖动** ✓ ⇒⇒ 期间视口在变 ⇒⇒ 那不是读者的滚动 ⇒⇒ ⇒④
   */
  const [resizing, setResizing] = useState(false);
  /**
   * **输入门限** ✓ ⇒⇒ 顶层只有一个 ⇒⇒ 冲突在这里打断用户 ⇒⇒ ⇒④（总体设计 §4.3.1 ✓）
   *
   * **输入视图** ⇒⇒ 位置同步只认这个视图上的视口变化 ⇒⇒ ⇒④（`INV-SYNC-7` ✓）
   */
  const gate = useRef(createInputGate()).current;
  const [inputInterrupted, setInputInterrupted] = useState(false);
  const handleResizeActive = (active: boolean) => {
    setResizing(active);
    if (active || !currentDocId) return;
    /**
     * **拖完了 ⇒ ⇒ 按当前状态重新对齐** ✓ ⇒⇒ 期间那一下不追认 ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 映射变了（预览的内容重排了）⇒⇒ 由编辑器定位置 ⇒⇒ ⇒④
     */
    truthFor(currentDocId).realign();
    scheduleTruthFlush();
  };
  const handleCompositionChange = (active: boolean) => {
    setComposing(active);
    if (!active) {
      // **输入完了 ⇒ ⇒ 位置同步接着走** ✓ ⇒⇒ ⇒④
      scheduleTruthFlush();
    }
  };
  /**
   * **位置同步让位给输入** ✓ ⇒⇒ 合成或拖动期间不做 ⇒⇒ 输入的那一下更重要 ⇒⇒ ⇒④
   */
  const positionSyncAllowedNow = () => !composing && !resizing;
  /**
   * **输入事件进门限** ✓ ⇒⇒ 键、指针、滚轮、合成、失焦 ⇒⇒ ⇒④
   *
   * **视图从落点认** ⇒⇒ 大纲、预览、编辑器 ⇒⇒ ⇒④
   */
  useEffect(() => {
    const viewOf = (target: EventTarget | null): GateView => {
      const element = target instanceof Element ? target : null;
      if (element?.closest('[data-view=outline]')) return 'outline';
      if (element?.closest('[data-view=html]')) return 'preview';
      return 'editor';
    };
    const interrupt = (verdict: GateVerdict) => {
      if (verdict === 'conflict') setInputInterrupted(true);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      interrupt(gate.accept({kind: 'key-down', view: viewOf(event.target), code: event.code}));
    };
    const onKeyUp = (event: KeyboardEvent) => {
      gate.accept({kind: 'key-up', code: event.code});
    };
    const onCompositionStart = (event: CompositionEvent) => {
      interrupt(gate.accept({kind: 'composition-start', view: viewOf(event.target)}));
    };
    const onCompositionEnd = () => {
      gate.accept({kind: 'composition-end'});
    };
    const onPointerDown = (event: PointerEvent) => {
      interrupt(
        gate.accept({
          kind: 'pointer-down',
          view: viewOf(event.target),
          pointerId: event.pointerId,
          buttons: event.buttons,
        }),
      );
    };
    const onPointerUp = (event: PointerEvent) => {
      gate.accept({kind: 'pointer-up', pointerId: event.pointerId});
    };
    const onWheel = (event: WheelEvent) => {
      /**
       * **平台标明的惯性** ⇒⇒ macOS 的 WKWebView 不给这个字段 ⇒⇒ 读不到就不填 ⇒⇒ ⇒④
       */
      const momentum = (event as WheelEvent & {momentum?: boolean}).momentum;
      interrupt(
        gate.accept(
          momentum === undefined
            ? {kind: 'wheel', view: viewOf(event.target)}
            : {kind: 'wheel', view: viewOf(event.target), momentum},
        ),
      );
    };
    const onBlur = () => {
      gate.accept({kind: 'blur'});
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('compositionstart', onCompositionStart);
    window.addEventListener('compositionend', onCompositionEnd);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('wheel', onWheel, {passive: true});
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('compositionstart', onCompositionStart);
      window.removeEventListener('compositionend', onCompositionEnd);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('blur', onBlur);
    };
  }, [gate]);
  /**
   * **位置上报只有这一处** ✓ ⇒⇒ 输入与滚动撞上时只有一处判定 ✓ ⇒⇒ ⇒④
   */
  const reportPosition = (side: 'editor' | 'preview') => {
    if (!positionSyncAllowedNow()) return;
    truthFor(currentDocId).report(side);
    scheduleTruthFlush();
  };

  // 初始化加载文档
  useEffect(() => {
    // 工作台起来了 ✓：崩在这一次提交之前的 ⇒ 类别是"起不来" ✓。
    markAppReady();
    let active = true;
    let pipeline: WorkbenchPreviewRuntime | undefined;
    let unsubscribe = () => {};
    try {
      pipeline = new WorkbenchPreviewRuntime(sessions);
      runtime.current = pipeline;
      const owner = pipeline;
      unsubscribe = owner.subscribe(() => {
        if (active) setPreview(owner.view);
      });
    } catch (error) {
      setActionError('预览启动失败，文档仍可编辑与保存：' + String(error));
      void reportFailure({category: 'preview-unavailable', detail: String(error), cause: error});
    }
    loadDocuments()
      .then(({documents: docs, warnings}) => {
        if (!active) return;
        setStorageWarnings(warnings);
        setDocuments(docs);
        const first = docs[0];
        if (first) {
          sessions.open(first);
          setTabs(sessions.documentIds);
          setCurrentDocId(first.id);
          setMathMode(first.options.mathMode);
        }
      })
      .catch((error) => {
        if (active) setLoadError(String(error));
        void reportFailure({category: 'storage-unreadable', detail: String(error), cause: error});
      })
      .finally(async () => {
        try {
          const entries = await getStorageRecoveries();
          if (active) setRecoveryCount(entries.length);
        } catch (error) {
          if (active) setLoadError(String(error));
          void reportFailure({category: 'storage-unreadable', detail: String(error), cause: error});
        }
        if (active) setLoadComplete(true);
      });
    return () => {
      active = false;
      unsubscribe();
      pipeline?.dispose();
      runtime.current = null;
      for (const entry of pendingSaves.current.values()) clearTimeout(entry.timer);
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
      setLoadError('恢复备份读取失败，原始数据未改写：' + String(error));
      void reportFailure({category: 'storage-unreadable', detail: String(error), cause: error});
    }
  };
  // 通知面：**多条并存** ✓ ⇒ ⇒ 后一条不盖掉前一条 ✓ ⇒ ⇒ 各自可关 ✓。
  // **三个状态各走各的** ✓ ⇒ ⇒ 不再是"谁先来谁显示" ✓ ⇒ ⇒ 后来的不盖掉前面的 ✓
  // ⇒ ⇒ 一个状态顶掉另一个这件事没了 ✓（那正是那条 `||` 短路的病 ✓）。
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
  // **当下是哪一个文档** ✓ ⇒ ⇒ 选目标时要知道拿哪一份比 ✓。
  currentDocument.current = currentDocId;
  const currentSession = sessions.documentIds.includes(currentDocId)
    ? sessions.read(currentDocId)
    : undefined;
  const currentDoc = currentSession?.document;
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
  const previewView: PreviewView =
    preview.documentId === currentDocId && preview.kind === kind
      ? preview
      : {documentId: currentDocId, kind, state: 'pending'};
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
      sessionChanged((value) => value + 1);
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
  const queueSave = (doc: DocumentRecord) => {
    const prior = pendingSaves.current.get(doc.id);
    if (prior) clearTimeout(prior.timer);
    const timer = setTimeout(() => {
      pendingSaves.current.delete(doc.id);
      void persist(doc);
    }, 700);
    pendingSaves.current.set(doc.id, {timer, doc});
  };
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (pendingSaves.current.size || sessions.documentIds.some((id) => sessions.read(id).dirty)) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, []);

  const capturePosition = () => {
    if (!currentDoc || !sessions.documentIds.includes(currentDoc.id)) return;
    tabHeadings.current.set(currentDoc.id, activeHeadingId);
    if (editorTextareaRef.current) {
      lastEditorGeometry.current = editorGeometry(editorTextareaRef.current);
      tabEditorGeometry.current.set(currentDoc.id, lastEditorGeometry.current);
    }
    const old = sessions.read(currentDoc.id).position,
      editor = editorTextareaRef.current,
      view = previewContainerRef.current;
    sessions.setPosition(currentDoc.id, {
      ...old,
      ...(editor
        ? {
            sourceAnchor: sourceAnchorAt(editor.scrollTop, editorGeometry(editor)),
            editorLayoutKey: editorGeometry(editor).layoutKey ?? '',
          }
        : {}),
      selectionStart: editor?.selectionStart ?? old.selectionStart,
      selectionEnd: editor?.selectionEnd ?? old.selectionEnd,
      scrollTop: editor?.scrollTop ?? old.scrollTop,
      scrollLeft: editor?.scrollLeft ?? old.scrollLeft,
      previewScrollTop: view?.scrollTop ?? old.previewScrollTop,
    });
  };
  const selectDocument = (id: string) => {
    capturePosition();
    const doc = sessions.documentIds.includes(id)
      ? sessions.read(id).document
      : documents.find((value) => value.id === id);
    if (!doc) return;
    try {
      sessions.open(doc);
      setTabs(sessions.documentIds);
      setCurrentDocId(id);
      setMathMode(sessions.read(id).document.options.mathMode);
      setPreviewMode(tabModes.current.get(id) ?? 'flow');
      setActiveHeadingId(tabHeadings.current.get(id) ?? null);
    } catch (error) {
      setActionError('这个文档没能打开：' + String(error));
      void reportFailure({category: 'document-open-failed', detail: String(error), cause: error});
    }
  };
  const removeSession = (id: string) => {
    const active = sessions.activeDocumentId === id;
    if (sessions.documentIds.includes(id)) sessions.close(id, true);
    runtime.current?.forget(id);
    tabModes.current.delete(id);
    tabHeadings.current.delete(id);
    tabEditorGeometry.current.delete(id);
    setTabs(sessions.documentIds);
    if (active) {
      const next = sessions.activeDocumentId;
      setCurrentDocId(next ?? '');
      setPreviewMode(next ? (tabModes.current.get(next) ?? 'flow') : 'flow');
      if (next) setMathMode(sessions.read(next).document.options.mathMode);
      setActiveHeadingId(next ? (tabHeadings.current.get(next) ?? null) : null);
    }
    if (!sessions.documentIds.length) runtime.current?.clear();
    /*
     * **关掉标签页 ⇒ ⇒ 句柄放掉** ✓ ⇒ ⇒ 绑定不留着 ✓ ⇒ ⇒ 原生侧不留可用的凭据 ✓（M4-8 ✓）。
     * **没有绑定的文档** ⇒ ⇒ 没有句柄可放 ✓ ⇒ ⇒ 这一步是空的 ✓。
     */
    void releaseDocumentFileContext(contexts, id, releaseNativeFile).catch(() => {});
  };
  const closeTab = async (id: string) => {
    if (!sessions.documentIds.includes(id)) return;
    const value = sessions.read(id);
    const context = contexts.read(id);
    // **关之前那几步在应用层** ✓ ⇒ ⇒ 这里只管把端口接上 ✓ ⇒ ⇒ 规则只有一处 ✓。
    await closeTabBeforeClose(value.document, syncStatusOf(context, value.document.revision), {
      // **问一句** ✓ ⇒ ⇒ **说清关掉会怎样** ✓ ⇒ ⇒ 用户知道自己在答应什么 ✓。
      confirm: async (reason) =>
        confirmPrompt.ask({
          title: CONFIRM_TEXTS.closeTab.title,
          description: CLOSE_TAB_TEXTS[reason],
          subject: undefined,
          confirmLabel: CONFIRM_TEXTS.closeTab.confirm,
          cancelLabel: CONFIRM_TEXTS.cancel,
        }),
      persist: async (doc) => {
        // **去抖里那一次不等了** ✓ ⇒ ⇒ 落盘落的是当下这一份 ✓。
        const pending = pendingSaves.current.get(doc.id);
        if (pending) clearTimeout(pending.timer);
        pendingSaves.current.delete(doc.id);
        return persist(doc);
      },
      // **也在飞** ✓ ⇒ ⇒ 另存为切换之前等它 ✓ ⇒ ⇒ **顺序有保证** ✓（M5-11 ✓）。
      writeBack: (doc) => startWriteBack(doc),
    });
    // **关得掉** ✓ ⇒ ⇒ **标签页不会再被困住** ✓ ⇒ ⇒ 写不进去也关 ✓（§16 ✓）。
    if (id === currentDocId) capturePosition();
    removeSession(id);
  };
  useEffect(() => {
    if (currentDoc && !runtime.current) {
      setPreview({
        documentId: currentDoc.id,
        kind,
        state: 'error',
        error: '预览引擎未就绪，请保存文档后重新加载。',
      });
      return;
    }
    if (currentDoc && runtime.current) {
      try {
        runtime.current.activate(currentDoc.id, kind);
      } catch (error) {
        setPreview({documentId: currentDoc.id, kind, state: 'error', error: String(error)});
      }
    }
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
    tabs.join('|'),
    // **视口与显隐** ✓ ⇒⇒ 它们改变内容同步要重做的理由 ✓ ⇒⇒ ⇒④
    contentMaxWidth,
    sidebarOpen,
    showEditor,
    showPreview,
    softWrap,
  ]);
  useLayoutEffect(() => {
    if (!currentDoc) return;
    const position = sessions.read(currentDoc.id).position,
      editor = editorTextareaRef.current;
    if (editor) {
      const geometry = editorGeometry(editor),
        top =
          position.sourceAnchor && position.editorLayoutKey !== geometry.layoutKey
            ? sourceAnchorTop(position.sourceAnchor, geometry)
            : position.scrollTop;
      editor.setSelectionRange(position.selectionStart, position.selectionEnd);
      restorePane(editorHandleRef.current, position.scrollTop, position.sourceAnchor?.line ?? null);
      editor.scrollLeft = position.scrollLeft;
      lastEditorGeometry.current = geometry;
      tabEditorGeometry.current.set(currentDoc.id, geometry);
    }
  }, [currentDocId, showEditor, softWrap, contentMaxWidth, sidebarOpen, showPreview]);
  // 行数按修订 memo 一份 ✓：滚动事件可达 60Hz ✓，每个事件都把全文切一遍是白扔的垃圾 ✓。
  const totalLines = useMemo(
    () => (currentDoc ? currentDoc.markdown.split('\n').length : 0),
    [currentDoc?.markdown],
  );
  const previewBlocks = () => {
    const view = previewContainerRef.current;
    return view && currentDoc ? previewSourceBlocks(view, totalLines) : [];
  };
  const positionPreview = (line: number) => {
    const view = previewContainerRef.current;
    if (view) {
      if (currentDoc) previewLine.current.set(currentDoc.id, line);
      previewHandleRef.current?.place(line);
    }
  };
  /**
   * **大纲当前章节** ⇒ ⇒ 由编辑器视口中心派生 ⇒ ⇒ ⇒④（设计 §4.3.5 ✓）⇒⇒ ⇒④
   */
  const highlightLine = (line: number) => {
    if (!currentDoc) return;
    const outline = extractOutline(currentDoc.markdown);
    const heading = [...outline].reverse().find((value) => value.line <= line) ?? outline[0];
    setActiveHeadingId(heading?.id ?? null);
  };
  /**
   * **位置同步的唯一事实** ⇒ ⇒ 每份文档一份 ⇒ ⇒ 视图只通知，事实自己测量 ⇒ ⇒ ⇒④
   *
   * **测量与落位都是注入的** ⇒ ⇒ 事实因此不碰 DOM ⇒ ⇒ 可单测 ⇒ ⇒ ⇒④
   *
   * **谁也不写事实** ⇒ ⇒ 视图只说"我变了" ⇒ ⇒ 事实自己量 ⇒ ⇒ ⇒④
   */
  const truths = useRef(new Map<string, PositionTruth>()).current;
  const truthImpl = useRef<PositionTruthPorts | null>(null);
  truthImpl.current = {
    measureEditor: () => {
      const editor = editorTextareaRef.current;
      if (!editor) return {line: 1, pixel: 0, center: 1};
      const geometry = editorGeometry(editor),
        anchor = sourceAnchorAt(editor.scrollTop, geometry);
      return {
        line: anchor.line,
        pixel: anchor.offset,
        center: editorAlignedLineAt(editor.scrollTop + editor.clientHeight / 2, geometry),
      };
    },
    measurePreview: () => {
      const view = previewContainerRef.current;
      if (!view || !currentDoc) return {line: 1, end: 1, pixel: 0};
      const block = previewBlockAtTop(previewSourceBlocks(view, totalLines), view.scrollTop);
      return {
        line: block?.line ?? 1,
        end: block?.end ?? 1,
        pixel: view.scrollTop - (block?.top ?? 0),
      };
    },
    placeEditor: (line: number) => editorHandleRef.current?.place(line),
    placePreview: (line: number) => positionPreview(line),
  };
  const truthPorts: PositionTruthPorts = {
    measureEditor: () => truthImpl.current!.measureEditor(),
    measurePreview: () => truthImpl.current!.measurePreview(),
    placeEditor: (line) => truthImpl.current!.placeEditor(line),
    placePreview: (line) => truthImpl.current!.placePreview(line),
  };
  const truthFor = (docId: string): PositionTruth => {
    const existing = truths.get(docId);
    if (existing) return existing;
    const created = createPositionTruth(truthPorts);
    truths.set(docId, created);
    return created;
  };
  /**
   * **帧末结算** ⇒ ⇒ 一帧只写一次 ⇒ ⇒ 一次只写一栏 ⇒ ⇒ ⇒④
   *
   * **为什么不能在滚动事件里写** ⇒ ⇒ 同一拍里用户先滚编辑器再滚预览 ⇒⇒ ⇒④
   * ⇒⇒ 先处理的那条立刻写出去 ⇒⇒ 后一条的用户滚动就被抹掉 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 帧末才写 ⇒⇒ 写的是**最后一条用户意图** ⇒⇒ ⇒④
   */
  const truthFrame = useRef<number | null>(null);
  const outlineFollow = useRef(false);
  const flushTruth = () => {
    truthFrame.current = null;
    const docId = currentDocId;
    if (!docId) return;
    // **合成期间不落位** ✓ ⇒⇒ 输入的那一下更重要 ⇒⇒ ⇒④
    if (!positionSyncAllowedNow()) return;
    const truth = truthFor(docId),
      placed = truth.flush(),
      follow = outlineFollow.current;
    outlineFollow.current = false;
    /**
     * **预览滚动引起的那次编辑器落位 ⇒ ⇒ 大纲跟的是编辑器中心** ⇒ ⇒ ⇒④
     *
     * **为什么** ⇒⇒ 大纲的当前章节由编辑器视口中心判定 ⇒⇒ ⇒④
     */
    if (placed === 'editor' && follow) highlightLine(truth.read().center);
  };
  const scheduleTruthFlush = () => {
    if (truthFrame.current !== null) return;
    truthFrame.current = requestAnimationFrame(flushTruth);
  };
  useEffect(
    () => () => {
      if (truthFrame.current !== null) cancelAnimationFrame(truthFrame.current);
    },
    [],
  );
  /** **预览自己的位置** ✓ ⇒⇒ 没有就是第一行 ✓ ⇒⇒ ⇒④ */
  const previewOwnLine = () => (currentDoc ? (previewLine.current.get(currentDoc.id) ?? 1) : 1);
  /**
   * **位置同步只做一次** ✓ ⇒⇒ 无论什么触发了重跑 ✓ ⇒⇒ ⇒④
   *
   * **它只关联内容同步** ✓ ⇒⇒ 内容同步 ready 之后才做 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒④ **视口与显隐不在这条线上** ✓ ⇒⇒ 它们走内容同步 ✓ ⇒⇒ ⇒④
   *
   * **为什么依赖里只有内容维度** ✓ ⇒⇒ 文档 ✓ 修订 ✓ 档位 ✓ 产物 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 视口与显隐挂在位置同步上 ⇒⇒ 就是**接错了管道** ✓ ⇒⇒ ⇒④
   *
   * **基线不成立就不做** ✓ ⇒⇒ 两侧不是同一份内容 ⇒⇒ 同一行指的不是同一段文字 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 依赖里有 `previewView.state` ⇒⇒ 就绪后自动重做 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 依赖里有 `previewView.mdHash` ⇒⇒ 内容身份换了就自动重做 ✓ ⇒⇒ ⇒④
   */
  useLayoutEffect(() => {
    if (!currentDoc || !showPreview) return;
    const view = previewContainerRef.current;
    if (!view) return;
    if (!contentSyncedSyncAllowed({contentSynced: previewContentSynced()})) return;
    if (syncScroll && editorTextareaRef.current) {
      /**
       * **内容变了 ⇒ ⇒ 按当前状态重新对齐** ✓ ⇒⇒ ⇒④（设计 §4.3.3 ✓）⇒⇒ ⇒④
       *
       * **这不是一次用户动作** ⇒⇒ 编辑器是内容的权威 ⇒⇒ 由它定位置 ⇒⇒ ⇒④
       */
      truthFor(currentDocId).realign();
      scheduleTruthFlush();
    } else {
      // **同步关着 ⇒ ⇒ 预览停在它自己的位置** ✓ ⇒⇒ 按文档存 ✓ ⇒⇒ ⇒④
      positionPreview(previewOwnLine());
    }
  }, [
    currentDocId,
    previewView.state,
    previewView.referenceId,
    previewView.mdHash,
    showPreview,
    kind,
  ]);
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

  // 文档切换或加载时，确保大纲高亮同步指向当前有效章节
  useEffect(() => {
    if (currentDoc) {
      if (currentDoc.id !== currentDocId) setCurrentDocId(currentDoc.id);
      setMathMode(currentDoc.options.mathMode);
      const outline = extractOutline(currentDoc.markdown);
      const firstHeading = outline[0];
      if (firstHeading) {
        setActiveHeadingId((prev) => {
          const exists = outline.some((h) => h.id === prev);
          return exists ? prev : firstHeading.id;
        });
      } else {
        setActiveHeadingId(null);
      }
    }
  }, [currentDocId, currentDoc?.id, currentDoc?.markdown]);

  const applyDocument = (doc: DocumentRecord) => {
    sessions.update(doc);
    setDocuments((previous) => previous.map((value) => (value.id === doc.id ? doc : value)));
    sessionChanged((value) => value + 1);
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
      applyDocument(doc);
    },
    [currentDoc],
  );
  const history = (direction: 'undo' | 'redo') => {
    if (!currentDoc) return;
    if (sessions[direction](currentDoc.id)) {
      const doc = sessions.read(currentDoc.id).document;
      setDocuments((previous) => previous.map((value) => (value.id === doc.id ? doc : value)));
      sessionChanged((value) => value + 1);
      setMathMode(doc.options.mathMode);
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
   * **立即落盘** ✓：去抖里那一次不等了 ✓ ⇒ ⇒ **两端一样** ✓（§6.4 ✓）。
   */
  const flushDraft = async (doc: DocumentRecord) => {
    const pending = pendingSaves.current.get(doc.id);
    if (pending) clearTimeout(pending.timer);
    pendingSaves.current.delete(doc.id);
    await persist(doc);
  };

  /**
   * **反向同步回填** ✓：把文件的当前内容放进草稿 ✓ ⇒ ⇒ 交回落定后的修订 ✓（§6.5 ✓）。
   *
   * **本地改动不保留** ✓ ⇒ ⇒ 那是用户选的那一次 ✓ ⇒ ⇒ **修订照样往前** ✓ ⇒ ⇒ 基线跟着它 ✓。
   */
  const applyPulledToDraft = (documentId: string, markdown: string): number => {
    const current = sessions.read(documentId).document;
    const doc: DocumentRecord = {...current, markdown, revision: current.revision + 1};
    const title = deriveDocumentTitle(markdown);
    if (title) doc.meta = {...doc.meta, title};
    sessions.update(doc);
    sessionChanged((value) => value + 1);
    setDocuments((previous) => previous.map((value) => (value.id === doc.id ? doc : value)));
    return doc.revision;
  };
  applyPulled.current = applyPulledToDraft;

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
  const pendingWrite = useRef<Promise<unknown> | null>(null);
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
    const outcome = await syncer.current!.save({document: doc, bytes});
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
    sessionChanged((value) => value + 1);
    return outcome.writeBack;
  };
  /**
   * **把这一次记成"在飞"** ✓ ⇒ ⇒ 另存为切换之前等它 ✓ ⇒ ⇒ 顺序有保证 ✓（M5-11 ✓）。
   *
   * **失败也要等完** ✓ ⇒ ⇒ 别让一次失败把切换卡住 ✓ ⇒ ⇒ 失败自己报它自己 ✓。
   */
  const startWriteBack = (doc: DocumentRecord) => {
    const run = writeBackDocument(doc);
    pendingWrite.current = run.catch(() => {});
    return run;
  };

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
    const result = await saveTo.current!.saveTo({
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
    sessionChanged((value) => value + 1);
    return result;
  };

  const handleWriteBack = async () => {
    const doc = currentDoc;
    if (!doc) return;
    // **关联为空 ⇒ ⇒ 这一次保存是"写到新目标"** ✓ ⇒ ⇒ 写成功即建立关联 ✓（§8.2 ✓）。
    if (contexts.read(doc.id) === undefined) {
      await saveToNewTarget(doc);
      return;
    }
    await startWriteBack(doc);
  };

  /**
   * **另存为** ✓（§6.2 ✓）：**产生另一个文档** ✓ ⇒ ⇒ 旧文档不受影响 ✓。
   */
  const handleSaveAs = async () => {
    const doc = currentDoc;
    if (!doc) return;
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
    const result = await saver.current!.saveAs({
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
    if (pendingWrite.current) await pendingWrite.current;
    // **成功** ⇒ ⇒ **新文档** ✓ ⇒ ⇒ 初始即已同步 ✓ ⇒ ⇒ **切过去** ✓ ⇒ ⇒ 旧文档一个字不动 ✓（§6.2 ✓）。
    openSaved.current(result.document);
    pushNotice({tone: 'success', message: SAVE_AS_TEXTS.saved});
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
      // **去抖里那一次不等了** ✓ ⇒ ⇒ 写回那一步落盘 ✓ ⇒ ⇒ 不会存两遍 ✓。
      const pending = pendingSaves.current.get(doc.id);
      if (pending) clearTimeout(pending.timer);
      pendingSaves.current.delete(doc.id);
      await handleWriteBack();
      return;
    }
    await flushDraft(doc);
  }, [currentDoc, desktop]);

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

  openSaved.current = (doc: DocumentRecord) => {
    capturePosition();
    sessions.open(doc);
    setDocuments((previous) => [doc, ...previous.filter((value) => value.id !== doc.id)]);
    setTabs(sessions.documentIds);
    setCurrentDocId(doc.id);
    setMathMode(doc.options.mathMode);
    setPreviewMode('flow');
  };
  const addDocument = async (doc: DocumentRecord): Promise<OpenResult> => {
    const inSession = sessions.documentIds.includes(doc.id);
    const existing = inSession
      ? sessions.read(doc.id).document
      : documents.find((value) => value.id === doc.id);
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
    openSaved.current(doc);
    return {status: 'opened'};
  };
  importOpen.current = addDocument;
  const handleCreateDoc = () => {
    if (importBusy) return;
    setActionError('');
    void addDocument(createNewDocument('新建 Markdown 文档')).catch((error) => {
      setActionError('操作失败，原文档与编辑内容已保留：' + String(error));
      void reportFailure({category: 'storage-write-failed', detail: String(error), cause: error});
    });
  };
  const handleImportFiles = async (files: File[]) => {
    const service = importer.current;
    if (!service || service.busy) return;
    setImportBusy(true);
    setImportResults([]);
    try {
      const result = await service.run(files);
      if (result.status === 'completed') setImportResults(result.items);
    } catch (error) {
      setImportResults([{name: '导入', status: 'failed', message: String(error)}]);
      void reportFailure({category: 'import-rejected', detail: String(error), cause: error});
    } finally {
      setImportBusy(false);
    }
  };
  /*
   * **桌面端：选择器与拖放进同一个批次** ✓ ⇒ ⇒ 去重行为一致 ✓（M4-6 ✓）。
   */
  const runNativeBatch = async (files: readonly NativeSelection[]) => {
    const service = nativeImporter.current;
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
    setImportBusy(true);
    setImportResults([]);
    try {
      const result = await service.run(files);
      if (result.status === 'completed') {
        setImportResults(result.items);
        // **命中既有绑定的都聚焦** ✓ ⇒ ⇒ 不止第一个 ✓ ⇒ ⇒ 不新建、不覆盖 ✓（M4-4 ✓）。
        for (const item of result.items) {
          if (
            (item.status === 'focused' || item.status === 'changed' || item.status === 'missing') &&
            item.documentId
          )
            selectDocument(item.documentId);
        }
      }
    } catch (error) {
      setImportResults([{name: '打开', status: 'failed', message: String(error)}]);
      void reportFailure({category: 'import-rejected', detail: String(error), cause: error});
    } finally {
      setImportBusy(false);
    }
  };
  nativeFlow.current = runNativeBatch;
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
    reportAsync('app-internal-failed', isDesktopRuntime().then(setDesktop));
  }, []);
  useEffect(() => {
    if (!desktop) return;
    const opener = nativeOpener.current;
    if (!opener) return;
    if (!nativeImporter.current)
      nativeImporter.current = createNativeSourceImport(
        {boundSelection: (file) => opener.bound(file)},
        (doc, file) => opener.open(doc, file),
      );
    let stop: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      const unlisten = await listenNativeDrop((files) => {
        reportAsync('import-rejected', nativeFlow.current(files));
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
      onClose={() =>
        setImportResultBatch((current) =>
          current.id === importResultBatch.id ? {id: current.id + 1, items: []} : current,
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
  const deleteFlow = async (id: string) => {
    const doc = documents.find((value) => value.id === id);
    if (!doc) return;
    // **删之前问一句** ✓ ⇒ ⇒ 走应用内的对话框 ✓ ⇒ ⇒ 不靠宿主的 confirm ✓ ⇒ ⇒
    // 每一处都长一个样 ✓ ⇒ ⇒ 用户知道自己在答应什么 ✓。
    const confirmed = await confirmPrompt.ask({
      title: CONFIRM_TEXTS.delete.title,
      description: CONFIRM_TEXTS.delete.description,
      subject: doc.meta.title,
      confirmLabel: CONFIRM_TEXTS.delete.confirm,
      cancelLabel: CONFIRM_TEXTS.cancel,
    });
    if (!confirmed) return;
    setActionError('');
    const pending = pendingSaves.current.get(id);
    if (pending) clearTimeout(pending.timer);
    pendingSaves.current.delete(id);
    await deleteDocument(id);
    removeSession(id);
    setDocuments((previous) => previous.filter((value) => value.id !== id));
    // **删掉的正是当前打开的那一份 ⇒ ⇒ 工作区不能空着** ✓ ⇒ ⇒ 打开列表里的下一个 ✓。
    // **还有别的会话开着** ✓ ⇒ ⇒ 落点已经切过去了 ✓ ⇒ ⇒ 这里不用管 ✓。
    if (sessions.activeDocumentId) return;
    const next = nextDocumentAfterDeletion(documents, id);
    if (next) selectDocument(next.id);
  };

  const handleScrollToHeading = (headingId: string, line?: number) => {
    if (!currentDoc) return;
    const target =
      line ?? extractOutline(currentDoc.markdown).find((value) => value.id === headingId)?.line;
    if (!target) return;
    setActiveHeadingId(headingId);
    const editor = editorTextareaRef.current;
    if (editor) {
      lastEditorGeometry.current = editorGeometry(editor);
      tabEditorGeometry.current.set(currentDoc.id, lastEditorGeometry.current);
    }
    const geometry = editor
      ? editorGeometry(editor)
      : (tabEditorGeometry.current.get(currentDoc.id) ?? {lineHeight: 24, paddingTop: 12});
    const top = editorTopAt(target, geometry);
    placeEditor(top, target);
    const saved = sessions.read(currentDoc.id).position;
    sessions.setPosition(currentDoc.id, {
      ...saved,
      scrollTop: top,
      sourceAnchor: {line: target, offset: 0},
      editorLayoutKey: geometry.layoutKey ?? '',
    });
    /*
     * **显式导航** ✓ ⇒⇒ 目标是**一个具体的块** ✓ ⇒⇒ 不是"对齐到编辑器那侧" ✓ ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 预览还没就绪 ⇒⇒ 先记下这个位置 ✓ ⇒⇒ 就绪后落在它上面 ✓ ⇒⇒ ⇒④
     *
     * **大纲只写编辑器** ✓ ⇒⇒ 预览由链的下一跳跟上 ✓ ⇒⇒ 不会一对二 ✓ ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 下一跳的落点取编辑器写完之后的当前视口位置 ✓ ⇒⇒ ⇒④
     */
    if (currentDoc) previewLine.current.set(currentDoc.id, target);
    /**
     * **导航是命令，不是同步** ✓ ⇒⇒ 大纲不写事实 ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 但编辑器确实动了 ⇒⇒ 事实要重新量 ⇒⇒ 下一跳才跟得上 ⇒⇒ ⇒④
     */
    reportPosition('editor');
  };
  const handleEditorScroll = (report: {origin: ScrollOrigin; line: number; center: number}) => {
    const editor = editorTextareaRef.current;
    if (!editor || !currentDoc) return;
    const geometry = editorGeometry(editor);
    lastEditorGeometry.current = geometry;
    tabEditorGeometry.current.set(currentDoc.id, geometry);
    /*
     * **程序写的滚动不得成为反向同步源** ✓ ⇒ ⇒ 编辑器自己知道那一下是谁写的 ✓ ⇒ ⇒ ⇒④
     * **这里不用再比对位置** ✓ ⇒ ⇒ 位置比对是猜 ✓ ⇒ ⇒ 猜错就是吞掉用户的滚动 ✓ ⇒ ⇒ ⇒④
     */
    if (report.origin !== 'user') return;
    highlightLine(report.center);
    if (!syncScroll) return;
    const view = previewContainerRef.current;
    if (!view) return;
    /*
     * **基线不成立就不做位置同步** ✓ ⇒ ⇒ 没有补偿 ✓ ⇒ ⇒ ⇒④
     *
     * **依据** ✓ ⇒ ⇒ 总体设计 §4.3.6「同步的隔离」✓ ⇒ ⇒ ⇒④
     */
    if (!contentSyncedSyncAllowed({contentSynced: previewContentSynced()})) return;
    /**
     * **只通知，不写** ✓ ⇒⇒ 事实自己量 ⇒⇒ ⇒④
     *
     * **为什么** ⇒⇒ 同一拍里后面还有用户滚动 ⇒⇒ 现在写就把那条抹掉了 ⇒⇒ ⇒④
     */
    reportPosition('editor');
  };
  const handlePreviewScroll = (report: {
    origin: ScrollOrigin;
    line: number;
    center: number;
    generation: string;
  }) => {
    const view = previewContainerRef.current;
    if (!view || !currentDoc) return;
    if (report.origin !== 'user') return;
    /*
     * **预览显示的不是当前内容 ⇒ ⇒ 它报的行号本身不可信** ✓ ⇒ ⇒ ⇒④
     * ⇒⇒ 所以这一下连**记账**与**章节强调**都不做 ✓ ⇒ ⇒ ⇒④
     * ⇒⇒ ⇒④ 这不是位置同步那一条门 ⇒⇒ 是**预览这次滚动采不采信** ✓ ⇒ ⇒ ⇒④
     *
     * **不做会怎样** ✓ ⇒ ⇒ 两边的行号指的不是同一段文字 ⇒ ⇒ 编辑器被放到错的地方 ✓ ⇒ ⇒ ⇒④
     * **没有补偿** ✓ ⇒ ⇒ 这期间不挪动编辑器 ✓ ⇒ ⇒ 就绪后按当前状态重新对齐 ✓ ⇒ ⇒ ⇒④
     * **依据** ✓ ⇒ ⇒ 总体设计 §4.3.6「同步的分工」与「同步的隔离」✓ ⇒ ⇒ ⇒④
     */
    if (!previewScrollTrusted({contentSynced: previewContentSynced()})) return;
    if (!positionSyncAllowedNow()) return;
    const startLine = report.line;
    if (currentDoc) previewLine.current.set(currentDoc.id, startLine);
    const editor = editorTextareaRef.current;
    if (!syncScroll) return;
    if (!editor) {
      const saved = sessions.read(currentDoc.id).position,
        geometry = tabEditorGeometry.current.get(currentDoc.id) ?? {lineHeight: 24, paddingTop: 12},
        top = editorTopAt(startLine, geometry);
      sessions.setPosition(currentDoc.id, {
        ...saved,
        scrollTop: top,
        sourceAnchor: sourceAnchorAt(top, geometry),
        editorLayoutKey: '',
      });
      return;
    }
    /**
     * **用户动了预览 ⇒ ⇒ 事实要知道 ⇒⇒ ⇒④**
     *
     * **大纲跟的是编辑器中心** ⇒⇒ 编辑器还没跟上 ⇒⇒ 等它落位后再算 ⇒⇒ ⇒④
     */
    outlineFollow.current = true;
    reportPosition('preview');
  };
  const changePreviewMode = (mode: 'flow' | 'a4') => {
    capturePosition();
    if (currentDoc) {
      const editor = editorTextareaRef.current;
      const line =
        previewView.state === 'ready' && previewContainerRef.current
          ? (previewBlockAtTop(previewBlocks(), previewContainerRef.current.scrollTop)?.line ?? 1)
          : editor
            ? editorAlignedLineAt(editor.scrollTop, editorGeometry(editor))
            : 1;
      tabModes.current.set(currentDoc.id, mode);
      // **切档 ⇒⇒ 预览的位置由它自己留着** ✓ ⇒⇒ 落回它原来那块 ✓ ⇒⇒ ⇒④
      previewLine.current.set(currentDoc.id, line);
    }
    setPreviewMode(mode);
  };

  /** 分段控件给的是**目标模式** ✓ ⇒ ⇒ 不再自己取反 ✓。 */
  const handleMathModeToggle = (mode: 'mathml' | 'svg') => {
    if (mode === mathMode) return;
    const nextMode = mode;
    setMathMode(nextMode);
    if (currentDoc) {
      const updatedDoc: DocumentRecord = {
        ...currentDoc,
        revision: currentDoc.revision + 1,
        options: {
          ...currentDoc.options,
          mathMode: nextMode,
        },
      };
      applyDocument(updatedDoc);
    }
  };

  /** 纸张尺寸：**改的是当前文档的主题** ✓ ⇒ ⇒ 预览与导出用同一张纸 ✓（设计 §7 ✓）。 */
  const handlePaperSizeChange = (size: PaperSize) => {
    if (!currentDoc || currentDoc.theme.paperSize === size) return;
    const updatedDoc: DocumentRecord = {
      ...currentDoc,
      revision: currentDoc.revision + 1,
      theme: {...currentDoc.theme, paperSize: size},
    };
    applyDocument(updatedDoc);
  };

  const handleImageQualityChange = (quality: number) => {
    if (!currentDoc) return;
    const clamped = Math.max(0, Math.min(100, Math.trunc(quality)));
    if (currentDoc.options.imageQuality === clamped) return;
    const updatedDoc: DocumentRecord = {
      ...currentDoc,
      revision: currentDoc.revision + 1,
      options: {...currentDoc.options, imageQuality: clamped},
    };
    applyDocument(updatedDoc);
  };

  // All three panes are independent; the final visible pane cannot be hidden.
  /**
   * **窄屏一次只显示一个视图** ✓ ⇒ ⇒ 视图没有被取消，只是被并排 ✓（设计 §6 ✓）。
   *
   * 用户显式关掉的那一个仍然关着 ✓ ⇒ ⇒ 布局不改写用户的显隐选择 ✓。
   */
  const narrowSingle = narrow && showEditor && showPreview;
  const displayedView: 'editor' | 'preview' =
    showEditor && showPreview ? focusedView : showEditor ? 'editor' : 'preview';
  const effectiveShowEditor = narrowSingle ? displayedView === 'editor' : showEditor;
  const effectiveShowPreview = narrowSingle ? displayedView === 'preview' : showPreview;
  /** 窄屏下左栏默认收起 ✓ ⇒ ⇒ 顶栏的侧栏开关仍然可达 ✓（设计 §6 ✓）。 */
  const sidebarVisible = narrow ? narrowSidebarOpen : sidebarOpen;
  /** 窄屏下左栏占满整宽 ✓ ⇒ ⇒ 内容区此时不并排显示 ✓。 */
  const sidebarTakesAll = sidebarVisible && (narrow || (!showEditor && !showPreview));

  const visibleCount = Number(sidebarVisible) + Number(showEditor) + Number(showPreview);
  const handleToggleSidebar = () => {
    capturePosition();
    if (narrow) {
      setNarrowSidebarOpen((v) => !v);
      return;
    }
    if (!sidebarOpen || visibleCount > 1) setSidebarOpen((v) => !v);
  };
  const handleToggleEditor = () => {
    capturePosition();
    if (narrow) {
      // 窄屏下这两个按钮是**切换**而不是叠加 ✓ ⇒ ⇒ 点哪一个就显示哪一个 ✓（设计 §6 ✓）。
      setFocusedView('editor');
      if (!showEditor) setShowEditor(true);
      return;
    }
    if (!showEditor || visibleCount > 1) setShowEditor((v) => !v);
  };
  const handleTogglePreview = () => {
    capturePosition();
    /*
     * **预览的位置不单独记** ✓ ⇒⇒ 它由**编辑器那侧的行**决定 ✓ ⇒⇒ ⇒④
     * ⇒⇒ 显示时按同一源行对齐 ✓ ⇒⇒ 不还原"隐藏那一刻的像素" ✓ ⇒⇒ ⇒④
     *
     * **为什么不还原那一份像素** ✓ ⇒⇒ 隐藏期间宽度会变 ✓ ⇒⇒ 同一像素已是另一块 ✓ ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 还原它就等于**拿旧位置当新位置** ✓ ⇒⇒ ⇒④
     */
    if (narrow) {
      setFocusedView('preview');
      if (!showPreview) setShowPreview(true);
      return;
    }
    if (!showPreview || visibleCount > 1) setShowPreview((v) => !v);
  };

  if (!currentDoc)
    return (
      <div className="h-screen flex flex-col bg-neutral-950 text-neutral-300">
        {recoveryNotice}
        {messageRegion}
        {loadComplete ? (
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
      {recoveryNotice}
      {/* 3-Zone Top Bar */}
      <TopBar
        sidebarOpen={sidebarVisible}
        onToggleSidebar={handleToggleSidebar}
        showEditor={showEditor}
        showPreview={showPreview}
        narrow={narrow}
        displayedView={displayedView}
        onToggleEditor={handleToggleEditor}
        onTogglePreview={handleTogglePreview}
        softWrap={softWrap}
        onSoftWrapChange={(value) => {
          capturePosition();
          setSoftWrap(value);
          writeSoftWrapPreference(value);
        }}
        maxWidth={contentMaxWidth}
        onMaxWidthChange={(value) => {
          capturePosition();
          setContentMaxWidth(value);
        }}
        paperSize={currentDoc.theme.paperSize}
        onPaperSizeChange={handlePaperSizeChange}
        imageQuality={currentDoc?.options.imageQuality ?? IMAGE_QUALITY_DEFAULT}
        onImageQualityChange={handleImageQualityChange}
        isDark={isDark}
        onThemeToggle={() => setIsDark((prev) => !prev)}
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
          inert={!sidebarVisible}
          className={`transition-[width] duration-200 ease-in-out flex shrink-0 ${
            sidebarVisible ? (sidebarTakesAll ? 'w-full' : 'w-64') : 'w-0'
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
            {...(visibleCount > 1 ? {onToggleCollapse: handleToggleSidebar} : {})}
          />
        </div>

        {/* 侧边点击展开手柄：当大纲/侧栏隐藏时，在左侧边缘提供悬浮/常驻触发展开 */}
        {!sidebarOpen && (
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
              sidebarTakesAll || (!effectiveShowEditor && !effectiveShowPreview)
                ? 'none'
                : undefined,
            minWidth:
              (Number(effectiveShowEditor) + Number(effectiveShowPreview)) *
                paneGeometry.minimumPaneWidth +
              (effectiveShowEditor && effectiveShowPreview ? paneGeometry.splitHandleWidth : 0),
          }}
        >
          {/* Resizing changes workbench geometry only; content max-width remains independent. */}
          <ResizablePanes
            labelledBy={'tab-' + encodeURIComponent(currentDocId)}
            onBeforeResize={capturePosition}
            onResizeActive={handleResizeActive}
            geometry={paneGeometry}
            editor={
              effectiveShowEditor ? (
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
                    onComposition={handleCompositionChange}
                    maxWidth={contentMaxWidth}
                  />
                  {tabBar}
                </>
              ) : null
            }
            preview={
              effectiveShowPreview ? (
                <>
                  {/* HTML 工具栏：**左置工具、右置状态** ✓ ⇒ ⇒ 与编辑器工具栏平齐 ✓。 */}
                  <HtmlToolbar
                    previewMode={previewMode}
                    onPreviewModeChange={changePreviewMode}
                    mathMode={mathMode}
                    onMathModeToggle={handleMathModeToggle}
                    showSync={effectiveShowEditor}
                    syncScroll={syncScroll}
                    onToggleSyncScroll={() => setSyncScroll((prev) => !prev)}
                  />
                  {previewMode === 'flow' ? (
                    <ReadingPreview
                      view={previewView}
                      theme={currentDoc.theme}
                      maxWidth={contentMaxWidth}
                      containerRef={previewContainerRef}
                      handleRef={previewHandleRef}
                      onScroll={handlePreviewScroll}
                      totalLines={totalLines}
                    />
                  ) : (
                    <PagedPreview
                      view={previewView}
                      containerRef={previewContainerRef}
                      handleRef={previewHandleRef}
                      onScroll={handlePreviewScroll}
                      totalLines={totalLines}
                    />
                  )}
                </>
              ) : null
            }
          />
          {!effectiveShowEditor && tabBar}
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
      {inputInterrupted ? (
        <InputConflictDialog
          title={INPUT_INTERRUPT_TEXTS.title}
          description={INPUT_INTERRUPT_TEXTS.description}
          acknowledgeLabel={INPUT_INTERRUPT_TEXTS.acknowledge}
          onAcknowledge={() => {
            setInputInterrupted(false);
            gate.resume();
          }}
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
