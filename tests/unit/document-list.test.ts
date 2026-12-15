import {expect, it} from 'vitest';
import {documentList} from '../../src/application/workspace/documentList';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';

/**
 * **侧栏的文档列表** ✓ ⇒⇒ 派生式 ✓ ⇒⇒⇒④（工作台模型 §7 ✓）
 *
 * **判据** ⇒⇒ 库逐条；已打开的取会话那份；顺序取自库 ⇒⇒⇒④
 */
it('takes the library order and prefers the session copy of an opened document', () => {
  const first = createNewDocument('first'),
    second = createNewDocument('second'),
    third = createNewDocument('third');
  /** **会话那份是草稿** ⇒⇒ 标题与修订都可能比库里新 ⇒⇒⇒④ */
  const draft = {...second, revision: second.revision + 1, markdown: '# 草稿\n'};
  const list = documentList([first, second, third], [draft]);
  expect(list.map((doc) => doc.id)).toEqual([first.id, second.id, third.id]);
  expect(list[1]).toBe(draft);
  expect(list[0]).toBe(first);
});

it('keeps the library copy for a document that is not opened', () => {
  const doc = createNewDocument('closed');
  const list = documentList([doc], []);
  expect(list).toEqual([doc]);
});

it('does not repeat a document that is both in the library and opened', () => {
  const doc = createNewDocument('both');
  const list = documentList([doc], [doc]);
  expect(list).toHaveLength(1);
  expect(list[0]?.id).toBe(doc.id);
});
