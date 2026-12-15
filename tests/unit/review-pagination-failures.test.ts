import {afterEach, expect, it, vi} from 'vitest';
const state = vi.hoisted(() => ({previewFailure: false, destroyFailure: false}));
vi.mock('pagedjs', () => ({
  Previewer: class {
    chunker = {
      destroy() {
        if (state.destroyFailure) throw new Error('chunker cleanup failed');
      },
      hooks: {
        beforeParsed: {register() {}},
        beforePageLayout: {register() {}},
        afterPageLayout: {register() {}},
      },
    };
    polisher = {destroy() {}};
    async preview(_source: string, _styles: unknown, target: HTMLElement) {
      if (state.previewFailure) throw new Error('preview failed');
      target.innerHTML = '<div class="pagedjs_pages"><div class="pagedjs_page">page</div></div>';
      return {total: 1};
    }
  },
}));
vi.mock('@marklflow/engine/src/export/documentPrint', async () => {
  const actual = await vi.importActual<object>('@marklflow/engine/src/export/documentPrint');
  return {...actual, waitForLayout: async () => {}};
});
import {sharedDom} from '@/src/platform/web/sharedDom';
import {paginateDocument} from '@marklflow/engine/src/render/documentPaginator';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';
afterEach(async () => {
  state.previewFailure = false;
  state.destroyFailure = false;
  await sharedDom.retryCleanup();
  for (const host of document.querySelectorAll('.mf-pagination')) host.remove();
});
it('removes the pagination host when the pagination fails', async () => {
  /**
   * **分页失败 ⇒⇒ 宿主被清掉 ⇒⇒ 之后还能再分页** ✓ ⇒⇒⇒④
   *
   * **为什么不再测"CSS 预处理失败"** ⇒⇒ 分页样式不再由 `css-tree` 改写 ⇒⇒⇒④
   * ⇒⇒ 那条失败口子在分页路径上不存在了 ⇒⇒ 契约换成仍然成立的那一条 ⇒⇒⇒④
   */
  const doc = createNewDocument('pagination failure');
  doc.markdown = '# title';
  state.previewFailure = true;
  await expect(paginateDocument(doc)).rejects.toThrow('preview failed');
  expect(document.querySelector('.mf-pagination')).toBeNull();
  state.previewFailure = false;
  expect((await paginateDocument(doc)).total).toBe(1);
});
it('preserves the render failure as well as cleanup failure and blocks reuse until explicit cleanup succeeds', async () => {
  const doc = createNewDocument('cleanup failure');
  doc.markdown = '# title';
  state.previewFailure = true;
  state.destroyFailure = true;
  const result = await paginateDocument(doc).catch((error) => error);
  expect(result).toBeInstanceOf(AggregateError);
  if (result instanceof AggregateError) {
    expect(String(result.errors[0])).toContain('preview failed');
    expect(String(result.errors[1])).toContain('cleanup failed');
  }
  expect(document.querySelector('.mf-pagination')).toBeNull();
  state.previewFailure = false;
  state.destroyFailure = false;
  expect(sharedDom.snapshot().blocked).toBe(true);
  await sharedDom.retryCleanup();
  expect((await paginateDocument(doc)).total).toBe(1);
});
