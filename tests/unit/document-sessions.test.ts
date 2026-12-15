import {describe, it, expect} from 'vitest';
import {DocumentSessions} from '../../src/application/sessions/documentSessions';
import {request} from './task-fixtures';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
const doc = (id: string) => structuredClone(request('task', id).document);
describe('document sessions', () => {
  it('focuses duplicate opens without replacing dirty content, history or position', () => {
    const s = new DocumentSessions(),
      a = doc('A');
    s.open(a);
    s.update({...a, markdown: 'draft', revision: 2});
    s.setPosition('A', {
      selectionStart: 2,
      selectionEnd: 4,
      editorScrollLeft: 3,
      previewScrollTop: 80,
    });
    s.open(doc('B'));
    s.open(a);
    expect(s.documentIds).toEqual(['A', 'B']);
    expect(s.activeDocumentId).toBe('A');
    expect(s.read('A')).toMatchObject({
      document: {markdown: 'draft'},
      dirty: true,
      canUndo: true,
      position: {previewScrollTop: 80, selectionEnd: 4},
    });
  });
  it('INV-SESSION-1 isolates content, options, undo/redo and positions across activation', () => {
    const s = new DocumentSessions(),
      a = doc('A'),
      b = doc('B');
    s.open(a);
    s.open(b);
    s.update({...a, revision: 2, markdown: 'A2', options: {...a.options, mathMode: 'svg'}});
    s.update({...b, revision: 2, markdown: 'B2'});
    s.setPosition('B', {
      selectionStart: 1,
      selectionEnd: 2,
      editorScrollLeft: 0,
      previewScrollTop: 30,
    });
    s.activate('A');
    expect(s.undo('A')).toBe(true);
    expect(s.read('A').document).toMatchObject({
      markdown: a.markdown,
      revision: 3,
      options: {mathMode: 'mathml'},
    });
    expect(s.read('B')).toMatchObject({
      document: {markdown: 'B2', revision: 2},
      position: {previewScrollTop: 30},
      canUndo: true,
    });
    expect(s.redo('A')).toBe(true);
    expect(s.read('A').document).toMatchObject({
      markdown: 'A2',
      revision: 4,
      options: {mathMode: 'svg'},
    });
    expect(s.activeDocumentId).toBe('A');
  });
  it('refuses dirty close and stale save acknowledgement without losing any draft', () => {
    const s = new DocumentSessions(),
      a = doc('A');
    s.open(a);
    s.update({...a, revision: 2, markdown: 'draft'});
    expect(s.markSaved('A', 1)).toBe(false);
    expect(s.close('A')).toBe('unsaved');
    expect(s.activeDocumentId).toBe('A');
    expect(s.read('A').document.markdown).toBe('draft');
    expect(s.markSaved('A', 2)).toBe(true);
    expect(s.close('A')).toBe('closed');
    expect(s.activeDocumentId).toBeUndefined();
  });
  it('requires explicit discard for new unsaved documents and selects a remaining neighbour', () => {
    const s = new DocumentSessions();
    s.open(doc('A'));
    s.open(doc('B'), true);
    s.open(doc('C'));
    s.activate('B');
    expect(s.close('B')).toBe('unsaved');
    expect(s.close('B', true)).toBe('closed');
    expect(s.activeDocumentId).toBe('C');
    s.close('A');
    expect(s.activeDocumentId).toBe('C');
    s.close('C');
    expect(s.documentIds).toEqual([]);
  });
  it('INV-SESSION-4 owns inputs and snapshots and rejects invalid updates atomically', () => {
    const s = new DocumentSessions(),
      a = doc('A');
    s.open(a);
    a.theme.fontSize = 18;
    const read = s.read('A');
    read.document.markdown = 'external';
    read.position.previewScrollTop = 99;
    expect(s.read('A').document.markdown).not.toBe('external');
    expect(s.read('A').document.theme.fontSize).toBe(15);
    expect(s.read('A').position.previewScrollTop).toBe(0);
    const before = s.read('A');
    expect(() => s.open({...doc('invalid'), revision: Number.MAX_SAFE_INTEGER + 1})).toThrow();
    expect(s.documentIds).toEqual(['A']);
    expect(() => s.update({...before.document, revision: 7})).toThrow();
    expect(() =>
      s.update({
        ...before.document,
        revision: 2,
        meta: {...before.document.meta, createdAt: 'invalid'},
      }),
    ).toThrow();
    expect(s.read('A')).toEqual(before);
    expect(() => s.activate('missing')).toThrow();
    expect(s.activeDocumentId).toBe('A');
  });
  it('INV-SESSION-2/INV-SESSION-3 clears redo after editing and keeps revisions monotonic with bounded history', () => {
    const s = new DocumentSessions(),
      a = doc('A');
    s.open(a);
    for (let i = 2; i <= 103; i++)
      s.update({...s.read('A').document, revision: i, markdown: String(i)});
    let count = 0;
    while (s.undo('A')) count++;
    expect(count).toBe(100);
    expect(s.read('A').document.revision).toBe(203);
    s.update({...s.read('A').document, revision: 204, markdown: 'branch'});
    expect(s.redo('A')).toBe(false);
    expect(s.read('A').dirty).toBe(true);
  });
  it('INV-SESSION-5 validates positions, clamps selection after shorter edits and limits open documents', () => {
    const s = new DocumentSessions();
    s.open(doc('A'));
    s.setPosition('A', {
      selectionStart: 0,
      selectionEnd: 1000,
      editorScrollLeft: 0,
      previewScrollTop: 2,
    });
    s.update({...s.read('A').document, revision: 2, markdown: 'x'});
    expect(s.read('A').position.selectionEnd).toBe(1);
    expect(() =>
      s.setPosition('A', {
        selectionStart: 0,
        selectionEnd: 0,
        editorScrollLeft: 0,
        previewScrollTop: NaN,
      }),
    ).toThrow();
    for (let i = 1; i < 32; i++) s.open(doc(String(i)));
    expect(() => s.open(doc('overflow'))).toThrow();
    expect(s.documentIds).toHaveLength(32);
    expect(s.activeDocumentId).toBe('31');
  });
  it('keeps only the selection and the horizontal scroll, with isolated session snapshots', () => {
    const s = new DocumentSessions(),
      a = doc('A'),
      b = doc('B');
    s.open(a);
    s.open(b);
    const position = {
      selectionStart: 3,
      selectionEnd: 7,
      editorScrollLeft: 4,
      previewScrollTop: 80,
    };
    s.setPosition('A', position);
    position.previewScrollTop = 99;
    const read = s.read('A');
    expect(read.position.previewScrollTop).toBe(80);
    read.position.previewScrollTop = 100;
    expect(s.read('A').position.previewScrollTop).toBe(80);
    s.setPosition('B', {
      selectionStart: 0,
      selectionEnd: 0,
      editorScrollLeft: 0,
      previewScrollTop: 24,
    });
    expect(s.read('A').position).toMatchObject({
      previewScrollTop: 80,
      editorScrollLeft: 4,
    });
  });
  it('keeps sessions free of storage, rendering and task governance dependencies', () => {
    for (const source of [
      "import '../tasks/identity'",
      "import '../../core/platform/web/exportService'",
      "import React from 'react'",
      "document.createElement('a')",
    ])
      expect(
        checkModuleSource('src/application/sessions/sample.ts', source).length,
      ).toBeGreaterThan(0);
    expect(
      checkModuleSource(
        'src/application/sessions/sample.ts',
        "import type {DocumentRecord} from '@marklflow/engine/src/model/document'",
      ),
    ).toEqual([]);
  });

  it('订阅会话的变动：React 看得见的变动加版本，快照类的��加', () => {
    const s = new DocumentSessions(),
      a = doc('A');
    const seen: number[] = [];
    const unsubscribe = s.subscribe(() => seen.push(s.version()));
    const before = s.version();
    s.open(a);
    expect(s.version()).toBeGreaterThan(before);
    expect(seen.length).toBeGreaterThan(0);

    const afterOpen = s.version();
    // **选区与预览自己的位置是快照** ⇒⇒ 界面不读 ⇒⇒ 不加版本 ⇒⇒⇒④
    s.setPosition('A', {
      selectionStart: 0,
      selectionEnd: 1,
      editorScrollLeft: 0,
      previewScrollTop: 10,
    });
    expect(s.version()).toBe(afterOpen);

    // **改内容、撤销、标记已存 ⇒⇒ React 看得见 ⇒⇒ 加版本** ⇒⇒⇒④
    s.update({...a, revision: 2});
    expect(s.version()).toBeGreaterThan(afterOpen);
    const afterUpdate = s.version();
    s.undo('A');
    expect(s.version()).toBeGreaterThan(afterUpdate);

    unsubscribe();
    const afterUnsubscribe = s.version();
    s.activate('A');
    expect(seen.length).toBeGreaterThan(0);
    expect(s.version()).toBeGreaterThanOrEqual(afterUnsubscribe);
  });
});
