import {readdir, readFile} from 'node:fs/promises';
import {extname, join} from 'node:path';

/**
 * **旧的位置机制不许留在代码里** ✓ ⇒⇒ 事实是唯一的位置 ⇒⇒ ⇒④（总体设计 §4.3.3 ✓）
 *
 * **为什么要有这道门** ⇒⇒ 两套模型并存时旧的那套会**静默地赢** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 例如会话里存的像素位置在面板重新出现时盖掉事实 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 门禁让"留了旧机制"在提交前就红 ⇒⇒ ⇒④（滚动同步重建计划 U5 ✓）
 */

/** **已经退役的名字** ⇒⇒ 出现即是旧机制还在 ⇒⇒ ⇒④ */
const retired = [
  'ScrollOwner',
  'createScrollOwner',
  'originOf',
  'notePlacement',
  'ScrollPlacement',
  'positionTruth',
  'PositionTruth',
  'sourceAnchorAt',
  'sourceAnchorTop',
  'SourceAnchor',
  'layoutKey',
  'editorLayoutKey',
  'restorePane',
  'lastEditorGeometry',
  'tabEditorGeometry',
  'directScroll',
  'markScrollIntent',
  'document-switched',
  'previewLine',
  'positionSyncAllowedNow',
  'positionSyncAllowedByInput',
  'previewScrollTrusted',
  'inputConflictNotice',
  'setResizing',
];

/**
 * **位置同步的端口必须答"当前是哪份文档"** ⇒⇒ 事件可以忘派 ⇒⇒ 端口问不到就没有 ⇒⇒ ⇒④
 *
 * **为什么单列一条** ⇒⇒ 这一条是"事实落空"那类缺陷的结构性保证 ⇒⇒ ⇒④（`INV-SYNC-1` ✓）
 */
const required = [
  {file: 'src/application/sync/viewSync.ts', text: 'currentDocId(): string | null'},
  /**
   * **应用端也要答** ⇒⇒ 端口答错 ⇒⇒ 事实落到别的文档上 ⇒⇒ ⇒④
   */
  {file: 'src/App.tsx', text: 'currentDocId: () => currentDocId'},
];

const roots = ['src', 'tests', 'scripts'];
const failures: string[] = [];

async function files(directory: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...(await files(path)));
    else if (/\.(?:ts|tsx)$/i.test(extname(entry.name))) found.push(path);
  }
  return found;
}

for (const root of roots) {
  for (const path of await files(root)) {
    if (path.endsWith('check-sync-model.ts')) continue;
    const source = await readFile(path, 'utf8');
    for (const name of retired)
      if (source.includes(name)) failures.push(`${path} 还有旧机制：${name}`);
  }
}

for (const {file, text} of required) {
  const source = await readFile(file, 'utf8');
  if (!source.includes(text)) failures.push(`${file} 少了契约：${text}`);
}

if (failures.length) {
  console.error('旧的位置机制不该留在代码里：\n' + failures.join('\n'));
  process.exitCode = 1;
}
