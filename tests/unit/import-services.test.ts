// @vitest-environment node
import {it, expect} from 'vitest';
import {createImportServices} from '../../src/application/workspace/importServices';
import {DocumentFileContexts} from '../../src/application/workspace/documentFileContext';
import type {DocumentRecord} from '@marklflow/engine/src/model/document';

/**
 * **导入那几个协作对象的一次装配** ✓ ⇒⇒ 纯模块 ⇒⇒ 直接调 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-model-2026-12-06.md) §12.2 ⇒⇒⇒④
 */

interface FakeFile {
  readonly key: string;
  readonly reference: string;
  readonly name: string;
  readonly size: number;
}

it('一次装配：三个协作对象各一个，端口都是稳的那个', async () => {
  const opened: string[] = [];
  const boundLookups: string[] = [];
  let webOpen: ((doc: DocumentRecord) => Promise<unknown>) | undefined;
  let nativePorts:
    | {
        boundSelection: (file: FakeFile) => Promise<unknown>;
        open: (doc: DocumentRecord, file: FakeFile) => Promise<unknown>;
      }
    | undefined;

  const services = createImportServices<FakeFile, {kind: 'web'}, {kind: 'native'}>(
    {
      contexts: new DocumentFileContexts(),
      open: async (doc) => {
        opened.push(doc.id);
        return {status: 'opened'};
      },
      reference: (file) => ({
        reference: file.reference,
        handle: file.key,
        displayName: file.key,
        sourceFormat: 'markdown',
      }),
      boundDocument: (reference) => {
        boundLookups.push(reference);
        return undefined;
      },
      detect: async () => 'missing',
      releaseHandle: async () => {},
    },
    {
      web: (open) => {
        webOpen = open;
        return {kind: 'web'};
      },
      native: (ports) => {
        nativePorts = ports;
        return {kind: 'native'};
      },
    },
  );

  expect(services.web.kind).toBe('web');
  expect(services.native.kind).toBe('native');
  expect(services.nativeOpener).toBeDefined();

  // **网页端那一个拿的是装配时给的那个打开** ⇒⇒ 端口是稳的 ⇒⇒⇒④
  await webOpen?.({id: 'a'} as DocumentRecord);
  expect(opened).toEqual(['a']);

  // **本机端那一个靠打开与绑定那一个** ⇒⇒ 绑定查得到 ⇒⇒⇒④
  await nativePorts?.boundSelection({key: 'k', reference: 'r', name: 'k.md', size: 1});
  expect(boundLookups).toEqual(['r']);

  // **它打开的时候走的也是那个打开** ⇒⇒⇒④
  await nativePorts?.open({id: 'b'} as DocumentRecord, {
    key: 'k',
    reference: 'r',
    name: 'k.md',
    size: 1,
  });
  expect(opened).toEqual(['a', 'b']);
});
