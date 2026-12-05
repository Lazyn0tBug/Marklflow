/**
 * **位置同步** ✓ ⇒⇒ 纯模块 ⇒⇒ 不碰 DOM ⇒⇒ 测量与放置都是注入的端口 ⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ 每个 docId 一份**唯一事实**（docId、line、pixel、block、chapter）⇒⇒ 没有历史 ⇒⇒ 不论文档是否在前台都保有 ⇒⇒
 * 两栏是事实的投影 ⇒⇒ 编辑器按 line + pixel 放置，预览按 line 落到含它的块顶 ⇒⇒ ⇒④（`INV-SYNC-1`）
 *
 * **谁写事实** ⇒⇒ 视图不写 ⇒⇒ 触发发生时由这里经端口测量 ⇒⇒ 事件不携带位置 ⇒⇒ ⇒④（`INV-SYNC-15`）
 * ⇒⇒ 默认测量编辑器（行号的权威）⇒⇒ 只有用户滚动预览时测量预览的块，把编辑器放到块起始行，再测量编辑器 ⇒⇒ ⇒④
 *
 * **两个触发** ⇒⇒ 输入视图的视口被用户输入移动（`scrolled`、`edited`、`navigated`）⇒⇒
 * 预览变得可对齐（`content-synced` 由否变是、`preview-alignable`、打开同步）⇒⇒ ⇒④（`INV-SYNC-18`）
 *
 * **两个 ready** ⇒⇒ 内容同步 ready（由应用按内容身份判定后告知）⇒⇒ 位置同步 ready（没有欠着的放置）⇒⇒
 * 两者都 ready 才响应预览上的输入 ⇒⇒ 不 ready 期间预览上的输入不追认 ⇒⇒ ⇒④（`INV-SYNC-17`）
 * ⇒⇒ 编辑器上的输入在任何时候都记进事实 ⇒⇒ 那就是当前状态，不会丢 ⇒⇒ ready 后预览按事实对齐 ⇒⇒ ⇒④
 *
 * **帧末结算** ⇒⇒ `dispatch` 只记标记，`settle` 在帧末做一次 ⇒⇒ 同一帧的多次滚动合并 ⇒⇒ ⇒④（`INV-SYNC-6`）
 *
 * **不归它管** ⇒⇒ 输入是否冲突、输入视图是谁（门限的事，这里只收已经筛过的事件）⇒⇒
 * 内容是否同步（应用按内容身份判定）⇒⇒ 大纲的显式选中 ⇒⇒ ⇒④
 *
 * **依据** ⇒⇒ 总体设计 §4.3.3「唯一事实」、§4.3.6「两个触发与 ready」⇒⇒ ⇒④
 */

/** **会被放置的两栏** ⇒⇒ ⇒④ */
export type SyncView = 'editor' | 'preview';

/** **预览里的一块** ⇒⇒ 起始与结束源行 ⇒⇒ ⇒④ */
export interface TruthBlock {
  readonly start: number;
  readonly end: number;
}

/**
 * **唯一事实** ⇒⇒ 只留恢复两栏与大纲所必需的信息 ⇒⇒ ⇒④（`INV-SYNC-1`）
 */
export interface Truth {
  readonly docId: string;
  /** 编辑器视口顶部所落的源行 ⇒⇒ */
  readonly line: number;
  /** 视口顶部在该行行盒内的偏移 ⇒⇒ */
  readonly pixel: number;
  /**
   * **预览视口顶部所在的块（最近一次测量）** ⇒⇒ 内容同步不成立时为 `null` ⇒⇒
   * **不参与放置，目前没有读取方，为扩展保留** ⇒⇒ ⇒④（总体设计 §4.3.3 ✓）
   */
  readonly block: TruthBlock | null;
  /** 编辑器视口**中心**所属章节的标题 id ⇒⇒ 无标题区域为 `null` ⇒⇒ */
  readonly chapter: string | null;
}

/** **编辑器的一次测量** ⇒⇒ ⇒④ */
export interface EditorMeasure {
  readonly line: number;
  readonly pixel: number;
  readonly chapter: string | null;
}

/**
 * **视图提供的端口** ⇒⇒ 只有测量与放置 ⇒⇒ 视图不提交位置 ⇒⇒ ⇒④
 */
export interface ViewSyncPorts {
  /** 量编辑器：视口顶部的行与行内偏移、视口中心所属章节 ⇒⇒ */
  measureEditor(): EditorMeasure;
  /** 量预览：视口顶部所落的块 ⇒⇒ 不可测（隐藏、未挂载）时为 `null` ⇒⇒ */
  measurePreview(): TruthBlock | null;
  /** 放编辑器：把第 line 行、行内 pixel 处放到视口顶部（pixel 由编辑器夹到当前行高以内）⇒⇒ */
  placeEditor(line: number, pixel: number): void;
  /** 对齐预览：把含第 line 行的块顶放到视口顶部 ⇒⇒ 不可对齐时返回 `false` ⇒⇒ */
  alignPreview(line: number): boolean;
}

/**
 * **事件** ⇒⇒ 都不携带位置 ⇒⇒ ⇒④
 */
export type SyncEvent =
  /** 输入视图的视口被用户输入移动了 ⇒⇒ 只有输入视图上的才会被送进来 ⇒⇒ */
  | {readonly type: 'scrolled'; readonly view: SyncView}
  /** 编辑器内容变了（任何来源）⇒⇒ 行号可能变了，内容同步随即不成立 ⇒⇒ */
  | {readonly type: 'edited'}
  /** 大纲点击已把编辑器放到标题行 ⇒⇒ */
  | {readonly type: 'navigated'}
  /** 编辑器自身几何变了（软换行、字体、行高、视口高度）⇒⇒ */
  | {readonly type: 'editor-reshaped'}
  /** 内容同步成立与否 ⇒⇒ 应用按内容身份判定 ⇒⇒ */
  | {readonly type: 'content-synced'; readonly synced: boolean}
  /** 预览有了可测量的映射（从隐藏变为显示、档位切换完成）⇒⇒ */
  | {readonly type: 'preview-alignable'}
  /** 同步开关 ⇒⇒ */
  | {readonly type: 'sync-enabled'; readonly enabled: boolean}
  /** 切到另一份文档 ⇒⇒ 两栏按它的事实放置 ⇒⇒ */
  | {readonly type: 'document-switched'; readonly docId: string};

/** **一次结算做了什么** ⇒⇒ ⇒④ */
export interface SettleResult {
  /**
   * 这次放置了哪些栏 ⇒⇒ 放置平常只写非输入视图 ⇒⇒ 只有写到了输入视图（就绪时把预览对齐回去）⇒⇒
   * 应用才清空输入视图 ⇒⇒ 否则用户持续滚动输入视图时（拖滚动条、惯性），另一栏只会跟第一帧 ⇒⇒ ⇒④（`INV-SYNC-7`）
   */
  readonly placed: readonly SyncView[];
  /** 事实的章节变了没有 ⇒⇒ 大纲据此重算当前章节 ⇒⇒ */
  readonly chapterChanged: boolean;
}

export interface ViewSync {
  /** **记下一个事件** ⇒⇒ 不测量、不放置 ⇒⇒ ⇒④ */
  dispatch(event: SyncEvent): void;
  /** **帧末结算** ⇒⇒ 测量、写事实、放置 ⇒⇒ ⇒④ */
  settle(): SettleResult;
  /** **内容同步与位置同步都 ready 吗** ⇒⇒ ⇒④ */
  ready(): boolean;
  /** **读事实** ⇒⇒ 没有记过的文档给文首 ⇒⇒ ⇒④ */
  truth(docId: string): Truth;
}

/** **这一帧攒下的标记** ⇒⇒ 只记发生了什么，不记位置 ⇒⇒ ⇒④ */
interface Pending {
  editorInput: boolean;
  previewScrolled: boolean;
  navigated: boolean;
  editorReshaped: boolean;
  switched: boolean;
}

const nothing = (): Pending => ({
  editorInput: false,
  previewScrolled: false,
  navigated: false,
  editorReshaped: false,
  switched: false,
});

const origin = (docId: string): Truth => ({docId, line: 1, pixel: 0, block: null, chapter: null});

/** **造一个位置同步** ⇒⇒ 纯函数 ⇒⇒ 可单测 ⇒⇒ ⇒④ */
export function createViewSync(ports: ViewSyncPorts): ViewSync {
  const truths = new Map<string, Truth>();
  let docId: string | null = null,
    pending = nothing(),
    contentSynced = false,
    /** **欠着一次预览放置** ⇒⇒ 欠着时位置同步不 ready ⇒⇒ ⇒④ */
    previewOwed = false,
    syncEnabled = true;

  const read = (id: string): Truth => truths.get(id) ?? origin(id);
  const write = (patch: Partial<Omit<Truth, 'docId'>>) => {
    if (docId === null) return;
    truths.set(docId, {...read(docId), ...patch});
  };
  /** **量编辑器，写进事实** ⇒⇒ ⇒④ */
  const recordEditor = () => {
    const measured = ports.measureEditor();
    write({line: measured.line, pixel: measured.pixel, chapter: measured.chapter});
  };
  const isReady = () => contentSynced && !previewOwed;

  return {
    dispatch(event: SyncEvent): void {
      switch (event.type) {
        case 'scrolled':
          if (event.view === 'editor') pending.editorInput = true;
          else pending.previewScrolled = true;
          return;
        case 'edited':
          /**
           * **编辑就是编辑器上的输入** ⇒⇒ 并且内容一变，预览那份产物就不再是当前内容 ⇒⇒
           * 这里直接认定内容同步不成立 ⇒⇒ 不等应用下一次告知 ⇒⇒ 堵住"新行号去旧块表里找块"那一帧 ⇒⇒ ⇒④
           */
          pending.editorInput = true;
          contentSynced = false;
          write({block: null});
          return;
        case 'navigated':
          pending.navigated = true;
          return;
        case 'editor-reshaped':
          pending.editorReshaped = true;
          return;
        case 'content-synced':
          // **只认由否变是那一下** ⇒⇒ 应用重复告知"成立"不该反复对齐预览 ⇒⇒ ⇒④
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
        case 'document-switched':
          /**
           * **换文档 ⇒⇒ 上一份文档的事实原样留着** ⇒⇒ 新文档的内容同步尚未成立 ⇒⇒ 欠着一次预览放置 ⇒⇒ ⇒④
           * ⇒⇒ 这一帧里上一份文档留下的标记不用清：预览上的会被 ready 挡住，编辑器上的只是在新文档的位置上再量一次 ⇒⇒ ⇒④
           */
          docId = event.docId;
          pending.switched = true;
          contentSynced = false;
          previewOwed = true;
          write({block: null});
          return;
      }
    },

    settle(): SettleResult {
      const marks = pending;
      pending = nothing();
      if (docId === null) return {placed: [], chapterChanged: false};
      const before = read(docId).chapter,
        wasReady = isReady(),
        placed = new Set<SyncView>();

      if (marks.switched) {
        // **切回文档 ⇒⇒ 编辑器按事实放置，再量一次** ⇒⇒ 位置取自实际排布 ⇒⇒ ⇒④
        const truth = read(docId);
        ports.placeEditor(truth.line, truth.pixel);
        placed.add('editor');
        recordEditor();
      }
      if (marks.navigated) {
        // **导航不记目标** ⇒⇒ 编辑器已经放好 ⇒⇒ 量它就是那份记录 ⇒⇒ ⇒④（`INV-SYNC-10`）
        recordEditor();
        previewOwed = true;
      }
      if (marks.editorInput) {
        // **编辑器上的输入任何时候都记进事实** ⇒⇒ 不 ready 时也不丢 ⇒⇒ ⇒④
        recordEditor();
        previewOwed = true;
      } else if (marks.previewScrolled && syncEnabled && wasReady) {
        /**
         * **用户滚动预览** ⇒⇒ 量预览的块 ⇒⇒ 编辑器放到块起始行 ⇒⇒ 再量编辑器 ⇒⇒ ⇒④
         * ⇒⇒ 预览是用户手里那一栏 ⇒⇒ 不把它再对齐回块顶 ⇒⇒ ⇒④
         */
        const block = ports.measurePreview();
        if (block) {
          write({block});
          ports.placeEditor(block.start, 0);
          placed.add('editor');
          recordEditor();
        }
      }
      if (marks.editorReshaped && !marks.editorInput && !marks.switched) {
        /**
         * **编辑器自己的几何变了** ⇒⇒ 按事实的 line + pixel 放回 ⇒⇒ 事实的行不变 ⇒⇒ 只重量章节 ⇒⇒ ⇒④（`INV-SYNC-13`）
         * ⇒⇒ 同一帧里用户在操作编辑器时不做 ⇒⇒ 用户的输入就是位置 ⇒⇒ ⇒④
         */
        const truth = read(docId);
        ports.placeEditor(truth.line, truth.pixel);
        placed.add('editor');
        write({chapter: ports.measureEditor().chapter});
      }
      if (previewOwed && syncEnabled && contentSynced) {
        /**
         * **按当前状态对齐** ⇒⇒ 先量编辑器写进事实，预览再按事实落位，最后量它的块 ⇒⇒ ⇒④（`INV-SYNC-10`、`INV-SYNC-17`）
         * ⇒⇒ 欠着的这段时间里编辑器可能动过而没有送进来 ⇒⇒ 不量就会对齐到过时的行 ⇒⇒ 不可对齐就继续欠着 ⇒⇒ ⇒④
         */
        recordEditor();
        const truth = read(docId);
        if (ports.alignPreview(truth.line)) {
          write({block: ports.measurePreview()});
          previewOwed = false;
          placed.add('preview');
        }
      }
      return {placed: [...placed], chapterChanged: read(docId).chapter !== before};
    },

    ready: isReady,
    truth: read,
  };
}
