import type {DocumentRecord} from '@marklflow/engine/model';
import {documentSchema} from '@marklflow/engine/model';

import type {PreviewReference} from '../previewCache/contracts';
type PreviewKind = PreviewReference['key']['previewKind'];
type PreviewReferences = Partial<Record<PreviewKind, PreviewReference>>;
/**
 * **会话只留选择与横向滚动** ⇒⇒ 纵向位置由事实管 ⇒⇒⇒④
 *
 * **预览自己的位置** ⇒⇒ 同步关着时它待在自己的地方 ⇒⇒⇒④
 */
export interface EditorPosition {
  selectionStart: number;
  selectionEnd: number;
  /**
   * **快照字段，不是 DOM 属性** ⇒⇒ 名字与 `previewScrollTop` 同形，带上"谁的" ⇒⇒⇒④（测量层 L4）
   * ⇒⇒ 原名 `scrollLeft` 与 DOM 属性同名 ⇒⇒ 门禁按属性名查，分不出是读快照还是读盒子 ⇒⇒ 改名比登记例外干净 ⇒⇒⇒④
   */
  editorScrollLeft: number;
  previewScrollTop: number;
}
export interface DocumentSession {
  document: DocumentRecord;
  position: EditorPosition;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  previewReferences: PreviewReferences;
}
interface Entry {
  document: DocumentRecord;
  position: EditorPosition;
  savedRevision: number;
  undo: DocumentRecord[];
  redo: DocumentRecord[];
  previewReferences: PreviewReferences;
}
const origin = (): EditorPosition => ({
  selectionStart: 0,
  selectionEnd: 0,
  editorScrollLeft: 0,
  previewScrollTop: 0,
});
/** In-memory editing only. No storage, rendering, task cancellation or UI ownership. */
export class DocumentSessions {
  private entries = new Map<string, Entry>();
  private active: string | undefined;
  private listeners = new Set<() => void>();
  private revision = 0;
  /**
   * **订阅会话的变动** ✓ ⇒⇒ React 外面读当前状态靠它 ⇒⇒⇒④
   *
   * **为什么不用计数器** ✓ ⇒⇒ 计数器要有人记得 `+1` ⇒⇒ 漏一处就显示旧的 ⇒⇒⇒④
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  /**
   * **会话的版本** ✓ ⇒⇒ `useSyncExternalStore` 的快照 ⇒⇒ 没变就恒等 ⇒⇒⇒④
   *
   * **为什么用版本号** ⇒⇒ 会话是可变对象 ⇒⇒ 快照要是内容就每次都不同 ⇒⇒⇒④
   */
  version(): number {
    return this.revision;
  }
  /**
   * **有变动 ⇒⇒ 版本加一 ⇒⇒ 告诉订阅者** ✓ ⇒⇒⇒④
   *
   * **哪些变动不加** ⇒⇒ 选区、横向滚动、预览自己的位置、产物的簿记 ⇒⇒⇒④
   * ⇒⇒ 加了的话，同步关着时每次滚动都要重渲染 ⇒⇒⇒④
   */
  private bump(): void {
    this.revision += 1;
    for (const listener of [...this.listeners]) listener();
  }
  get activeDocumentId(): string | undefined {
    return this.active;
  }
  get documentIds(): string[] {
    return [...this.entries.keys()];
  }
  /**
   * **已打开的文档** ⇒⇒ 那是会话的主人性质 ⇒⇒⇒④
   *
   * **为什么不克隆** ⇒⇒ 列表每渲染一次就要 ⇒⇒ 克隆整份文档太贵 ⇒⇒⇒④
   * ⇒⇒ 文档是**替换**不是**就地改**（`update` 与 `move` 都换新对象）⇒⇒ 交出去是安全的 ⇒⇒⇒④
   */
  openedDocuments(): readonly DocumentRecord[] {
    return [...this.entries.values()].map((entry) => entry.document);
  }
  private entry(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) throw new Error('Unknown document session');
    return entry;
  }
  private view(entry: Entry): DocumentSession {
    return structuredClone({
      document: entry.document,
      position: entry.position,
      dirty: entry.document.revision !== entry.savedRevision,
      canUndo: entry.undo.length > 0,
      canRedo: entry.redo.length > 0,
      previewReferences: entry.previewReferences,
    });
  }
  read(id: string): DocumentSession {
    return this.view(this.entry(id));
  }
  open(input: DocumentRecord, unsaved = false): DocumentSession {
    // Opening the same document focuses the existing draft, never replaces it with disk data.
    if (this.entries.has(input.id)) {
      this.activate(input.id);
      return this.read(input.id);
    }
    const doc = documentSchema.parse(input);
    if (!Number.isSafeInteger(doc.revision)) throw new Error('Invalid document revision');
    if (this.entries.size >= 32) throw new Error('Too many open documents');
    this.entries.set(doc.id, {
      document: doc,
      position: origin(),
      savedRevision: unsaved ? -1 : doc.revision,
      undo: [],
      redo: [],
      previewReferences: {},
    });
    this.active = doc.id;
    this.bump();
    return this.read(doc.id);
  }
  setPreviewReference(
    id: string,
    kind: PreviewKind,
    reference: PreviewReference | undefined,
  ): void {
    const entry = this.entry(id);
    if (reference && (reference.key.documentId !== id || reference.key.previewKind !== kind))
      throw new Error('Preview reference does not belong to this session');
    if (reference) entry.previewReferences[kind] = structuredClone(reference);
    else delete entry.previewReferences[kind];
  }
  activate(id: string): void {
    this.entry(id);
    this.active = id;
    this.bump();
  }
  setPosition(id: string, position: EditorPosition): void {
    const entry = this.entry(id);
    if (
      [
        position.selectionStart,
        position.selectionEnd,
        position.editorScrollLeft,
        position.previewScrollTop,
      ].some((value) => !Number.isFinite(value) || value < 0) ||
      !Number.isInteger(position.selectionStart) ||
      !Number.isInteger(position.selectionEnd) ||
      position.selectionStart > position.selectionEnd
    )
      throw new Error('Invalid editor position');
    entry.position = {
      ...structuredClone(position),
      selectionStart: Math.min(position.selectionStart, entry.document.markdown.length),
      selectionEnd: Math.min(position.selectionEnd, entry.document.markdown.length),
    };
  }
  /** Caller supplies a complete next revision, using the existing DocumentRecord contract. */
  update(input: DocumentRecord, options: {recordUndo?: boolean} = {}): void {
    const entry = this.entry(input.id),
      doc = documentSchema.parse(input);
    if (doc.revision !== entry.document.revision + 1 || !Number.isSafeInteger(doc.revision))
      throw new Error('Expected next document revision');
    if (options.recordUndo !== false) {
      entry.undo.push(entry.document);
      if (entry.undo.length > 100) entry.undo.shift();
      entry.redo = [];
    }
    entry.document = doc;
    this.setPosition(doc.id, entry.position);
    this.bump();
  }
  private move(id: string, direction: 'undo' | 'redo'): boolean {
    const entry = this.entry(id),
      source = entry[direction],
      previous = source.at(-1);
    if (!previous) return false;
    const revision = entry.document.revision + 1;
    if (!Number.isSafeInteger(revision)) throw new Error('Document revision exhausted');
    source.pop();
    entry[direction === 'undo' ? 'redo' : 'undo'].push(entry.document);
    // 文档呈现主题（纸面/代码块/图示/公式）独立于文字撤销栈（§8A D2 / §8H P5），撤销/重做正文不意外回退外观选择。
    entry.document = {
      ...previous,
      revision,
      meta: {...previous.meta, updatedAt: entry.document.meta.updatedAt},
      theme: {
        ...previous.theme,
        paperTheme: entry.document.theme.paperTheme,
        codeTheme: entry.document.theme.codeTheme,
        diagramTheme: entry.document.theme.diagramTheme,
        formulaTheme: entry.document.theme.formulaTheme,
      },
    };
    this.setPosition(id, entry.position);
    this.bump();
    return true;
  }
  undo(id: string): boolean {
    return this.move(id, 'undo');
  }
  redo(id: string): boolean {
    return this.move(id, 'redo');
  }
  /** Accept only the current revision; a late save must not clear a newer draft. */
  markSaved(id: string, revision: number): boolean {
    const entry = this.entry(id);
    if (revision !== entry.document.revision) return false;
    entry.savedRevision = revision;
    this.bump();
    return true;
  }
  close(id: string, discardUnsaved = false): 'closed' | 'unsaved' {
    const entry = this.entry(id);
    if (entry.document.revision !== entry.savedRevision && !discardUnsaved) return 'unsaved';
    const ids = this.documentIds,
      index = ids.indexOf(id);
    this.entries.delete(id);
    if (this.active === id) this.active = ids[index + 1] ?? ids[index - 1];
    this.bump();
    return 'closed';
  }
}
