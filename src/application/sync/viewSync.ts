/**
 * **位置同步** ✓ ⇒⇒ 纯模块 ⇒⇒ 不碰 DOM ⇒⇒ 测量与放置都是注入的端口 ⇒⇒⇒④
 *
 * **模型** ⇒⇒ 每个 docId 一份**唯一事实**（docId、line、pixel、block、chapter）⇒⇒ 没有历史 ⇒⇒ 不论文档是否在前台都保有 ⇒⇒
 * 两栏是事实的投影 ⇒⇒ 编辑器按 line + pixel 放置，预览按 line 落到含它的块顶 ⇒⇒⇒④（`INV-SYNC-1`）
 *
 * **谁写事实** ⇒⇒ 视图不写 ⇒⇒ 触发发生时由这里经端口测量 ⇒⇒ 事件不携带位置 ⇒⇒⇒④（`INV-SYNC-15`）
 * ⇒⇒ 默认测量编辑器（行号的权威）⇒⇒ 只有用户滚动预览时测量预览的块，把编辑器放到块起始行，再测量编辑器 ⇒⇒⇒④
 *
 * **两个触发** ⇒⇒ 输入视图的视口被用户输入移动（`scrolled`、`edited`、`navigated`）⇒⇒
 * 预览变得可对齐（`content-synced` 由否变是、`preview-alignable`、打开同步）⇒⇒⇒④（`INV-SYNC-18`）
 *
 * **两个 ready** ⇒⇒ 内容同步 ready（由应用按内容身份判定后告知）⇒⇒ 位置同步 ready（没有欠着的放置）⇒⇒
 * 两者都 ready 才响应预览上的输入 ⇒⇒ 不 ready 期间预览上的输入不追认 ⇒⇒⇒④（`INV-SYNC-17`）
 * ⇒⇒ 编辑器上的输入在任何时候都记进事实 ⇒⇒ 那就是当前状态，不会丢 ⇒⇒ ready 后预览按事实对齐 ⇒⇒⇒④
 *
 * **帧末结算** ⇒⇒ `settle` 在帧末做一次 ⇒⇒ 同一帧的多次滚动合并 ⇒⇒⇒④（`INV-SYNC-6` ✓）
 *
 * **触发时测量，帧末放置** ⇒⇒ 事实记的是读者那一刻的位置 ⇒⇒⇒④（`INV-SYNC-15` ✓）
 * ⇒⇒ 布局一变浏览器会把光标滚回来 ⇒⇒ 留到帧末再量 ⇒⇒ 量到的是浏览器改过的位置 ⇒⇒⇒④
 * ⇒⇒ 读者的滚动就此被撤掉 ⇒⇒⇒④
 *
 * **不归它管** ⇒⇒ 输入是否冲突、输入视图是谁（门限的事，这里只收已经筛过的事件）⇒⇒
 * 内容是否同步（应用按内容身份判定）⇒⇒ 大纲的显式选中 ⇒⇒⇒④
 *
 * **依据** ⇒⇒ 总体设计 §4.3.3「唯一事实」、§4.3.6「两个触发与 ready」⇒⇒⇒④
 */

// **预览里的一块是版面读数** ⇒⇒ 类型出自测量层（唯一出处）⇒⇒⇒④（测量层 §5）
import type {PreviewBlock} from '../layout/readings';

/** **会被放置的两栏** ⇒⇒⇒④ */
export type SyncView = 'editor' | 'preview';

/**
 * **唯一事实** ⇒⇒ 只留恢复两栏与大纲所必需的信息 ⇒⇒⇒④（`INV-SYNC-1`）
 */
export interface Truth {
  readonly docId: string;
  /** 编辑器视口顶部所落的源行 ⇒⇒ */
  readonly line: number;
  /** 视口顶部在该行行盒内的偏移 ⇒⇒ */
  readonly pixel: number;
  /**
   * **预览视口顶部所在的块（最近一次测量）** ⇒⇒ 内容同步不成立时为 `null` ⇒⇒⇒④
   *
   * **它参与放置** ⇒⇒ 用户滚动预览时 ⇒⇒ 编辑器放到这个块的起始行 ⇒⇒⇒④（总体设计 §4.3.3 ✓）
   */
  readonly block: PreviewBlock | null;
  /** 编辑器视口**中心**所属章节的标题 id ⇒⇒ 无标题区域为 `null` ⇒⇒ */
  readonly chapter: string | null;
}

/** **编辑器的一次测量** ⇒⇒⇒④ */
export interface EditorMeasure {
  readonly line: number;
  readonly pixel: number;
  readonly chapter: string | null;
}

/**
 * **视图提供的端口** ⇒⇒ 只有测量与放置 ⇒⇒ 视图不提交位置 ⇒⇒⇒④
 */
export interface ViewSyncPorts {
  /**
   * **当前是哪份文档** ⇒⇒ 由端口问 ⇒⇒⇒④
   *
   * **为什么不用事件** ⇒⇒ 事件可以忘派 ⇒⇒ 端口问不到就没有 ⇒⇒⇒④
   * ⇒⇒ 事实按 docId 分开 ⇒⇒ 问错就落在别人那份上 ⇒⇒⇒④（`INV-SYNC-1` ✓）
   */
  currentDocId(): string | null;
  /**
   * 量编辑器：视口顶部的行与行内偏移、视口中心所属章节 ⇒⇒
   *
   * **编辑器没有挂载时给 `null`** ⇒⇒ 那一栏没有视口可量 ⇒⇒ 事实不因此被改写 ⇒⇒⇒④
   */
  measureEditor(): EditorMeasure | null;
  /** 量预览：视口顶部所落的块 ⇒⇒ 不可测（隐藏、未挂载）时为 `null` ⇒⇒ */
  measurePreview(): PreviewBlock | null;
  /**
   * **第 line 行属于哪一章** ⇒⇒ 它之前最近的那个标题 ⇒⇒ 之前没有标题给 `null` ⇒⇒
   *
   * **只在编辑器不在场时用** ⇒⇒ 编辑器在场时章节取它视口中心那一行（`measureEditor`）⇒⇒
   * 编辑器不在场时没有视口中心 ⇒⇒ 退而按事实的行算 ⇒⇒⇒④
   */
  chapterAt(line: number): string | null;
  /** 放编辑器：把第 line 行、行内 pixel 处放到视口顶部（pixel 由编辑器夹到当前行高以内）⇒⇒ */
  placeEditor(line: number, pixel: number): void;
  /** 对齐预览：把含第 line 行的块顶放到视口顶部 ⇒⇒ 不可对齐时返回 `false` ⇒⇒ */
  alignPreview(line: number): boolean;
}

/**
 * **事件** ⇒⇒ 都不携带位置 ⇒⇒⇒④
 *
 * **唯一的例外是导航的目标行** ⇒⇒ 它不是量出来的位置，是读者下的命令 ⇒⇒ 只在编辑器不在场、
 * 没有视口可量时才用它写事实 ⇒⇒ 编辑器在场时照旧量编辑器 ⇒⇒⇒④
 */
export type SyncEvent =
  /** 输入视图的视口被用户输入移动了 ⇒⇒ 只有输入视图上的才会被送进来 ⇒⇒ */
  | {readonly type: 'scrolled'; readonly view: SyncView}
  /** 编辑器内容变了（任何来源）⇒⇒ 行号可能变了，内容同步随即不成立 ⇒⇒ */
  | {readonly type: 'edited'}
  /**
   * 大纲点击已把编辑器放到标题行 ⇒⇒ `line` 是点中标题的源行 ⇒⇒
   * 编辑器被隐藏时没有视口可量 ⇒⇒ 事实与预览就落到这一行 ⇒⇒
   */
  | {readonly type: 'navigated'; readonly line: number}
  /** 编辑器自身几何变了（软换行、字体、行高、视口高度）⇒⇒ */
  | {readonly type: 'editor-reshaped'}
  /** 内容同步成立与否 ⇒⇒ 应用按内容身份判定 ⇒⇒ */
  | {readonly type: 'content-synced'; readonly synced: boolean}
  /** 预览有了可测量的映射（从隐藏变为显示、档位切换完成）⇒⇒ */
  | {readonly type: 'preview-alignable'}
  /** 同步开关 ⇒⇒ */
  | {readonly type: 'sync-enabled'; readonly enabled: boolean};

/** **一次结算做了什么** ⇒⇒⇒④ */
export interface SettleResult {
  /**
   * 这次放置了哪些栏 ⇒⇒ 放置平常只写非输入视图 ⇒⇒ 只有写到了输入视图（就绪时把预览对齐回去）⇒⇒
   * 应用才清空输入视图 ⇒⇒ 否则用户持续滚动输入视图时（拖滚动条、惯性），另一栏只会跟第一帧 ⇒⇒⇒④（`INV-SYNC-7`）
   */
  readonly placed: readonly SyncView[];
  /** 事实的章节变了没有 ⇒⇒ 大纲据此重算当前章节 ⇒⇒ */
  readonly chapterChanged: boolean;
}

export interface ViewSync {
  /**
   * **记下一个事件** ⇒⇒ 触发时经端口测量，写进事实 ⇒⇒ 不放置 ⇒⇒⇒④（`INV-SYNC-15` ✓）
   */
  dispatch(event: SyncEvent): void;
  /** **帧末结算** ⇒⇒ 只做放置 ⇒⇒⇒④ */
  settle(): SettleResult;
  /** **内容同步与位置同步都 ready 吗** ⇒⇒⇒④ */
  ready(): boolean;
  /** **读事实** ⇒⇒ 没有记过的文档给文首 ⇒⇒⇒④ */
  truth(docId: string): Truth;
}

/** **这一帧攒下的标记** ⇒⇒ 只记发生了什么，不记位置 ⇒⇒⇒④ */
interface Pending {
  /** **内容变了** ⇒⇒ 编辑器的位置就是当前状态 ⇒⇒⇒④ */
  edited: boolean;
  /**
   * **本帧最后一次滚动来自哪一栏** ⇒⇒ 帧末写的是**最后一条用户意图** ⇒⇒⇒④
   *
   * **为什么只留最后一个** ⇒⇒ 同一拍里用户先滚编辑器再滚预览 ⇒⇒⇒④
   * ⇒⇒ 先处理的那条会写出去 ⇒⇒ 后一条的用户滚动就被抹掉 ⇒⇒⇒④
   * ⇒⇒ 留下哪一个 ⇒⇒ 留下的那个是**后到的** ⇒⇒⇒④
   */
  scrollView: SyncView | null;
  /** **本帧最后一次导航的目标行** ⇒⇒ 没有导航是 null ⇒⇒ */
  navigated: number | null;
  editorReshaped: boolean;
  switched: boolean;
}

const nothing = (): Pending => ({
  edited: false,
  scrollView: null,
  navigated: null,
  editorReshaped: false,
  switched: false,
});

const origin = (docId: string): Truth => ({docId, line: 1, pixel: 0, block: null, chapter: null});

/** **造一个位置同步** ⇒⇒ 纯函数 ⇒⇒ 可单测 ⇒⇒⇒④ */
export function createViewSync(ports: ViewSyncPorts): ViewSync {
  const truths = new Map<string, Truth>();
  let docId: string | null = null,
    pending = nothing(),
    contentSynced = false,
    /** **欠着一次预览放置** ⇒⇒ 欠着时位置同步不 ready ⇒⇒⇒④ */
    previewOwed = false,
    /**
     * **这次欠账是导航欠下的、而编辑器不在场** ⇒⇒ 预览是唯一能执行导航的那一栏 ⇒⇒
     * 同步关着也要落位 ⇒⇒ 落位后清掉 ⇒⇒⇒④
     */
    previewCommanded = false,
    syncEnabled = true,
    /** **事实里的章节变了没有** ⇒⇒ 变了才报给大纲 ⇒⇒⇒④ */
    chapterChanged = false;

  const read = (id: string): Truth => truths.get(id) ?? origin(id);
  const write = (patch: Partial<Omit<Truth, 'docId'>>) => {
    if (docId === null) return;
    truths.set(docId, {...read(docId), ...patch});
  };
  /**
   * **量编辑器，写进事实** ⇒⇒⇒④
   *
   * **量不到就不写** ⇒⇒ 编辑器没挂载时没有视口 ⇒⇒ 事实停在原处 ⇒⇒⇒④
   *
   * **章节变了就记下** ⇒⇒ 大纲据此重算当前章节 ⇒⇒⇒④
   */
  const recordEditor = () => {
    if (docId === null) return;
    const measured = ports.measureEditor();
    if (!measured) return;
    const before = read(docId).chapter;
    write({line: measured.line, pixel: measured.pixel, chapter: measured.chapter});
    if (measured.chapter !== before) chapterChanged = true;
  };
  /** **写章节** ⇒⇒ 变了才记下要报给大纲 ⇒⇒⇒④ */
  const writeChapter = (chapter: string | null) => {
    if (docId === null || chapter === read(docId).chapter) return;
    write({chapter});
    chapterChanged = true;
  };
  const isReady = () => contentSynced && !previewOwed;

  /**
   * **当前是哪份文档** ⇒⇒ 问端口 ⇒⇒⇒④
   *
   * **换文档 ⇒⇒ 事实换一份** ⇒⇒ 内容同步不成立 ⇒⇒ 欠着一次放置 ⇒⇒⇒④
   *
   * **为什么每次都问** ⇒⇒ 调用方可能忘了说 ⇒⇒ 问一次就问对 ⇒⇒⇒④
   * ⇒⇒ 没有这一问 ⇒⇒ 事实停在上一份 ⇒⇒ 结算全部落空 ⇒⇒⇒④
   */
  const resolveDoc = (): string | null => {
    const id = ports.currentDocId();
    if (id === null) {
      docId = null;
      return null;
    }
    if (id === docId) return id;
    docId = id;
    pending.switched = true;
    contentSynced = false;
    previewOwed = true;
    // **上一份文档的导航命令不带到这一份** ⇒⇒ 同步关着时这一份的预览照旧待在自己的地方 ⇒⇒⇒④
    previewCommanded = false;
    write({block: null});
    return id;
  };

  return {
    dispatch(event: SyncEvent): void {
      resolveDoc();
      switch (event.type) {
        case 'scrolled':
          /**
           * **触发时就量** ⇒⇒ 事实记的是读者那一刻的位置 ⇒⇒⇒④（`INV-SYNC-15` ✓）
           *
           * **为什么不留到帧末** ⇒⇒ 布局一变浏览器会把光标滚回来 ⇒⇒⇒④
           * ⇒⇒ 帧末再量 ⇒⇒ 量到的是浏览器改过的位置 ⇒⇒ 读者的滚动就此被撤掉 ⇒⇒⇒④
           */
          if (event.view === 'editor') {
            /**
             * **编辑器上的输入任何时候都记进事实** ⇒⇒ 不 ready 时也不丢 ⇒⇒⇒④（`INV-SYNC-17` ✓）
             *
             * **后到的覆盖先到的** ⇒⇒ 帧末写的是最后一条用户意图 ⇒⇒⇒④
             */
            pending.scrollView = 'editor';
            recordEditor();
            return;
          }
          /**
           * **预览上的输入只在 ready 时算数** ⇒⇒ 不追认 ⇒⇒⇒④（`INV-SYNC-17` ✓）
           *
           * **同步关着时预览自己待着** ⇒⇒ 编辑器不跟 ⇒⇒⇒④（`INV-SYNC-18` ✓）
           */
          if (!isReady() || !syncEnabled) return;
          const block = ports.measurePreview();
          if (!block) return;
          pending.scrollView = 'preview';
          write({block});
          return;
        case 'edited':
          /**
           * **编辑就是编辑器上的输入** ⇒⇒ 并且内容一变，预览那份产物就不再是当前内容 ⇒⇒
           * 这里直接认定内容同步不成立 ⇒⇒ 不等应用下一次告知 ⇒⇒ 堵住"新行号去旧块表里找块"那一帧 ⇒⇒⇒④
           */
          pending.edited = true;
          contentSynced = false;
          write({block: null});
          return;
        case 'navigated':
          pending.navigated = event.line;
          return;
        case 'editor-reshaped':
          pending.editorReshaped = true;
          return;
        case 'content-synced':
          // **只认由否变是那一下** ⇒⇒ 应用重复告知"成立"不该反复对齐预览 ⇒⇒⇒④
          if (event.synced && !contentSynced) previewOwed = true;
          if (!event.synced) write({block: null});
          contentSynced = event.synced;
          return;
        case 'preview-alignable':
          previewOwed = true;
          return;
        case 'sync-enabled':
          if (event.enabled && !syncEnabled) previewOwed = true;
          syncEnabled = event.enabled;
          return;
      }
    },

    settle(): SettleResult {
      const id = resolveDoc();
      const marks = pending;
      pending = nothing();
      if (id === null) return {placed: [], chapterChanged: false};
      const placed = new Set<SyncView>();

      if (marks.switched) {
        // **切回文档 ⇒⇒ 编辑器按事实放置，再量一次** ⇒⇒ 位置取自实际排布 ⇒⇒⇒④
        const truth = read(id);
        ports.placeEditor(truth.line, truth.pixel);
        placed.add('editor');
        recordEditor();
      }
      if (marks.navigated !== null) {
        if (ports.measureEditor()) {
          // **编辑器在场时导航不记目标** ⇒⇒ 编辑器已经放好 ⇒⇒ 量它就是那份记录 ⇒⇒⇒④
          recordEditor();
        } else {
          /**
           * **编辑器不在场** ⇒⇒ 没有视口可量 ⇒⇒ 量不到就不写的话，事实停在旧位置 ⇒⇒
           * 预览随后按旧位置对齐 ⇒⇒ 点大纲没有反应 ⇒⇒ 所以事实记导航目标 ⇒⇒
           * 预览是唯一那一栏 ⇒⇒ 同步关着也替读者执行这次导航 ⇒⇒⇒④
           */
          const line = marks.navigated;
          writeChapter(ports.chapterAt(line));
          write({line, pixel: 0});
          previewCommanded = true;
        }
        previewOwed = true;
      }
      if (marks.edited) {
        /**
         * **编辑就是编辑器上的输入** ⇒⇒ 编辑器的位置就是当前状态 ⇒⇒⇒④
         */
        recordEditor();
        previewOwed = true;
      } else if (marks.scrollView === 'editor') {
        /**
         * **编辑器上的输入** ⇒⇒ 事实在触发时已经写好 ⇒⇒ 这里只欠一次预览对齐 ⇒⇒⇒④
         */
        previewOwed = true;
      } else if (marks.scrollView === 'preview') {
        /**
         * **用户滚动预览** ⇒⇒ 块在触发时已经量好 ⇒⇒ 编辑器放到块起始行 ⇒⇒ 再量编辑器 ⇒⇒⇒④
         * ⇒⇒ 预览是用户手里那一栏 ⇒⇒ 不把它再对齐回块顶 ⇒⇒⇒④
         */
        const block = read(id).block;
        if (block) {
          /**
           * **逻辑位置跟着块走** ⇒⇒ 编辑器不在场时事实也记着这一行 ⇒⇒⇒④
           *
           * **为什么** ⇒⇒ 编辑器回来时按事实放 ⇒⇒ 事实不能停在别人的位置上 ⇒⇒⇒④
           */
          write({line: block.start, pixel: 0});
          ports.placeEditor(block.start, 0);
          placed.add('editor');
          recordEditor();
          /**
           * **编辑器不在场时章节按块的起始行算** ⇒⇒ 没有编辑器视口中心可量 ⇒⇒
           * 不算的话大纲的当前标题停在旧章节 ⇒⇒⇒④
           */
          if (!ports.measureEditor()) writeChapter(ports.chapterAt(block.start));
        }
      }
      if (
        marks.editorReshaped &&
        marks.scrollView !== 'editor' &&
        !marks.edited &&
        !marks.switched
      ) {
        /**
         * **编辑器自己的几何变了** ⇒⇒ 位置由**编辑器自己**按事实放回 ⇒⇒⇒④（`INV-SYNC-13` ✓）
         *
         * **这里只重量章节** ⇒⇒ 行与像素的事实不给它重写 ⇒⇒⇒④（`INV-SYNC-9` ✓）
         * ⇒⇒ 放置是编辑器面板自己的事 ⇒⇒ 应用不重复写一遍 ⇒⇒⇒④
         * ⇒⇒ 两处都写 ⇒⇒ 同一个位置写两次 ⇒⇒⇒④
         *
         * **同一帧里用户在操作编辑器时不做** ⇒⇒ 用户的输入就是位置 ⇒⇒⇒④
         *
         * **量不到就不动它** ⇒⇒ 编辑器不在场 ⇒⇒ 章节无从重算 ⇒⇒⇒④
         */
        const measured = ports.measureEditor();
        if (measured && measured.chapter !== read(id).chapter) {
          write({chapter: measured.chapter});
          chapterChanged = true;
        }
      }
      if (
        previewOwed &&
        (syncEnabled || previewCommanded) &&
        contentSynced &&
        marks.scrollView !== 'preview'
      ) {
        /**
         * **用户这一帧手里是预览 ⇒⇒ 编辑器侧欠的对齐被更新的用户意图取代** ✓
         * （CI-31 四现矩阵 ✓）：上面 scrollView === 'preview' 分支已经把编辑器放到用户的块
         * ⇒⇒ 这里再对齐就会**把预览拽回块顶** ✓ ⇒⇒ 违反"预览是用户手里那一栏" ✓
         * ⇒⇒ 欠账不顺消 ⇒⇒ 用户放手后的下一帧自然对齐 ✓。
         */
        /**
         * **按当前状态对齐** ⇒⇒ 先量编辑器写进事实，预览再按事实落位，最后量它的块 ⇒⇒⇒④（`INV-SYNC-10`、`INV-SYNC-17`）
         * ⇒⇒ 欠着的这段时间里编辑器可能动过而没有送进来 ⇒⇒ 不量就会对齐到过时的行 ⇒⇒ 不可对齐就继续欠着 ⇒⇒⇒④
         */
        recordEditor();
        const truth = read(id);
        if (ports.alignPreview(truth.line)) {
          write({block: ports.measurePreview()});
          previewOwed = false;
          previewCommanded = false;
          placed.add('preview');
        }
      }
      /**
       * **章节变了才报** ⇒⇒ 大纲据此重算当前章节 ⇒⇒⇒④（`INV-SYNC-9` ✓）
       *
       * **报的是这一轮攒下的** ⇒⇒ 触发时的写入也算在内 ⇒⇒⇒④
       */
      const changed = chapterChanged;
      chapterChanged = false;
      return {placed: [...placed], chapterChanged: changed};
    },

    ready: isReady,
    truth: read,
  };
}
