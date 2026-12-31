import type {DocumentDeleteOptions, DocumentRecord} from '@marklflow/engine/model';

import type {MessageCategory} from '../messages';
import type {NoticeTone} from '../notices';
import type {ImportItemResult} from '../workspace/sourceImport';

/**
 * 命令层的三个端口：App 实现（工作台模型 §15.2、§15.3）
 * 模型：命令层是纯的，界面局部状态（通知、错误行、导入结果）与平台层的失败上报都引不到，步骤只说"出了什么结果"，怎么显示归 App。
 */

/** 结果端口：四个出口，不加第五种，文案在步骤里拼好（§15.2） */
export interface CommandResults {
  /** 通知区的一条（原 `pushNotice`） */
  notice(notice: {tone: NoticeTone; message: string}): void;
  /** 操作错误那一行，空串＝清掉（原 `setActionError`） */
  actionError(message: string): void;
  /** 导入、打开的逐项结果，两段式（原 `setImportResults`，§12.3） */
  importResults(items: ImportItemResult[]): void;
  /**
   * 失败上报，带类别与诊断（原 `reportFailure`，在平台层），可以是异步的，步骤等它报完再往下，与原来 `await reportFailure` 的先后一致。
   */
  failure(report: {
    category: MessageCategory;
    /** 给用户的那句话，不给就用类别自己的文案（U14c 补：落盘失败要说是哪一份、第几版） */
    message?: string;
    detail?: string;
    cause?: unknown;
    /**
     * **定位串** ✓（2026-12-16 审计 ✓）：逐项失败那类 ⇒⇒ "哪一项、什么判由"进日志
     * ⇒⇒ 日志里指出是哪一个 ⇒⇒（与失败出口 `FailureInput.source` 同语义 ✓）。
     */
    source?: string;
  }): void | Promise<void>;
}

/** 视图端口：只有一个方法，流程正文碰编辑器把手的只有它（§15.3） */
export interface CommandView {
  /** 把当前文档的选区与横向滚动记进会话（原 `capturePosition`） */
  capturePosition(): void;
}

/** 预览的窄端口：运行时在平台层，移出工作台时要它忘掉那一份（§15.3） */
export interface CommandPreview {
  forget(id: string): void;
  clear(): void;
}

/** 文档库的窄端口：存储层（IndexedDB）不是纯的，命令层只收这三样（§15.4） */
export interface CommandLibrary {
  /** 存下去（原 `saveDocument`） */
  save(doc: DocumentRecord): Promise<void>;
  /** 建一份空文档（原 `createNewDocument`） */
  create(title: string): DocumentRecord;
  /** 删掉（原 `deleteDocument`，U14c）；附加语义（回收站）由原生实现消费，Web 实现忽略 */
  remove(id: string, options?: DocumentDeleteOptions): Promise<void>;
}
