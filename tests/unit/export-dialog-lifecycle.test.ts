import {it, expect, vi} from 'vitest';
import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
const state = vi.hoisted(() => ({prepare: vi.fn()}));
vi.mock('../../src/core/export/exportContent', () => ({prepareExportContent: state.prepare}));
import {ExportModal} from '../../src/components/export/ExportModal';
import {diagnosticTrace} from '../../src/core/platform/web/diagnostics';
import {webExportService} from '../../src/core/platform/web/exportService';
import {createNewDocument} from '../../src/core/storage/storage';
import {htmlArtifact} from './export-fixtures';

/**
 * **等到条件成立** ✓ ⇒ ⇒ 不靠"数几次微任务" ✓。
 *
 * 固定次数的 `await Promise.resolve()` 是在赌那条异步链恰好那么长 ✓
 * ⇒ ⇒ 链上多一个 await 就赌输了 ✓ ⇒ ⇒ 用例偶尔变红 ✓（实测过 ✓）。
 */
async function settle(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error('条件没有在期限内成立');
}

it('does not leave export busy if the dialog unmounts before preparation asks for confirmation', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host),
    doc = createNewDocument('Closing');
  let mounted = true;
  let resolve = (value: ReturnType<typeof htmlArtifact>) => {
    void value;
  };
  state.prepare.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const button = (text: string) =>
    [...document.body.querySelectorAll<HTMLButtonElement>('#export-overlay button')].find((node) =>
      node.textContent?.includes(text),
    )!;
  // **导出目标是单选** ✓ ⇒⇒ 目标的名字是那张卡的**无障碍名** ⇒⇒ 不在按钮文字上 ✓ ⇒⇒ ⇒⇒
  const radio = (text: string) =>
    [...document.body.querySelectorAll<HTMLElement>('#export-overlay [role="radio"]')].find(
      (node) => node.getAttribute('aria-label')?.includes(text),
    )!;
  try {
    await act(async () => {
      root.render(
        createElement(ExportModal, {
          isOpen: true,
          onClose: () => {},
          document: doc,
          mathMode: 'svg',
        }),
      );
    });
    await act(async () => {
      radio('Word 原生文档').click();
    });
    await act(async () => {
      button('立即导出并保存').click();
    });
    expect(webExportService.busy, 'export trace:\n' + diagnosticTrace()).toBe(true);
    await act(async () => {
      root.unmount();
      mounted = false;
    });
    await act(async () => {
      resolve(
        htmlArtifact(
          '<span data-mf-math-id="math-0"><svg xmlns="http://www.w3.org/2000/svg"></svg></span>',
          doc,
        ),
      );
      await settle(() => !webExportService.busy);
    });
    expect(webExportService.busy, 'export trace:\n' + diagnosticTrace()).toBe(false);
  } finally {
    if (mounted) await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('does not revive a dismissed confirmation when the dialog is reopened during preparation', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host),
    doc = createNewDocument('Reopened');
  let resolve = (value: ReturnType<typeof htmlArtifact>) => {
    void value;
  };
  state.prepare.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const render = (isOpen: boolean) =>
    root.render(
      createElement(ExportModal, {isOpen, onClose: () => {}, document: doc, mathMode: 'svg'}),
    );
  const button = (text: string) =>
    [...document.body.querySelectorAll<HTMLButtonElement>('#export-overlay button')].find((node) =>
      node.textContent?.includes(text),
    )!;
  // **导出目标是单选** ✓ ⇒⇒ 目标的名字是那张卡的**无障碍名** ⇒⇒ 不在按钮文字上 ✓ ⇒⇒ ⇒⇒
  const radio = (text: string) =>
    [...document.body.querySelectorAll<HTMLElement>('#export-overlay [role="radio"]')].find(
      (node) => node.getAttribute('aria-label')?.includes(text),
    )!;
  try {
    await act(async () => {
      render(true);
    });
    await act(async () => {
      radio('Word 原生文档').click();
    });
    await act(async () => {
      button('立即导出并保存').click();
    });
    await act(async () => {
      render(false);
    });
    await act(async () => {
      render(true);
    });
    await act(async () => {
      resolve(
        htmlArtifact(
          '<span data-mf-math-id="math-0"><svg xmlns="http://www.w3.org/2000/svg"></svg></span>',
          doc,
        ),
      );
      await settle(() => !webExportService.busy);
    });
    expect(webExportService.busy, 'export trace:\n' + diagnosticTrace()).toBe(false);
    /**
     * **被驳回的那次确认没有复活** ⇒⇒ 界面不在"等确认"里（没有「确认并导出」）⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 同意框可以在 ⇒⇒ 那是选 Word 时的**预告**（设计 §4.5.4）⇒⇒ 但必须是没勾的 ⇒⇒ ⇒④
     */
    expect(button('确认并导出'), 'export trace:\n' + diagnosticTrace()).toBeUndefined();
    const consent = document.body.querySelector<HTMLInputElement>(
      '#export-overlay #export-docx-consent',
    );
    expect(consent?.checked ?? false, 'export trace:\n' + diagnosticTrace()).toBe(false);
  } finally {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
  }
});

/**
 * **DOCX 的同意在选格式时就摆出来** ⇒⇒ 勾上之后第一次点击就是最后一次 ⇒⇒ ⇒④
 * ⇒⇒ 出处：设计 §4.5.4；`docs/reviews/export-pdf-filename-and-export-dialog-2026-12-12.md` §2 ⇒⇒ ⇒④
 */
const oneFormula =
  '<span data-mf-math-id="math-0"><svg xmlns="http://www.w3.org/2000/svg"></svg></span>';
const twoFormulas =
  oneFormula +
  '<span data-mf-math-id="math-1"><svg xmlns="http://www.w3.org/2000/svg"></svg></span>';
async function openOnWord(doc: ReturnType<typeof createNewDocument>) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const button = (text: string) =>
    [...document.body.querySelectorAll<HTMLButtonElement>('#export-overlay button')].find((node) =>
      node.textContent?.includes(text),
    );
  const radio = (text: string) =>
    [...document.body.querySelectorAll<HTMLElement>('#export-overlay [role="radio"]')].find(
      (node) => node.getAttribute('aria-label')?.includes(text),
    )!;
  const consent = () =>
    document.body.querySelector<HTMLInputElement>('#export-overlay #export-docx-consent');
  await act(async () => {
    root.render(
      createElement(ExportModal, {isOpen: true, onClose: () => {}, document: doc, mathMode: 'svg'}),
    );
  });
  await act(async () => {
    radio('Word 原生文档').click();
  });
  const close = async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  };
  return {button, consent, close};
}

it('shows DOCX consent as soon as Word is chosen and exports on the first click', async () => {
  const doc = createNewDocument('Preconsent');
  state.prepare.mockImplementation(async () => htmlArtifact(oneFormula, doc));
  const view = await openOnWord(doc);
  try {
    await act(async () => {
      await settle(() => view.consent() !== null);
    });
    // **选格式时就摆出来** ⇒⇒ 还没点过导出 ⇒⇒ 没勾就不放行 ⇒⇒ ⇒④
    expect(view.button('确认并导出')).toBeUndefined();
    expect(view.button('立即导出并保存')!.disabled).toBe(true);
    await act(async () => {
      view.consent()!.click();
    });
    expect(view.button('立即导出并保存')!.disabled).toBe(false);
    await act(async () => {
      view.button('立即导出并保存')!.click();
    });
    await act(async () => {
      await settle(() => diagnosticTrace().includes('run-finished'));
    });
    // **同一组降级项** ⇒⇒ 选格式时的同意作数 ⇒⇒ 不问第二次 ⇒⇒ ⇒④
    expect(diagnosticTrace()).toContain('review-preconsented');
    expect(diagnosticTrace()).not.toContain('review-opened');
  } finally {
    await view.close();
  }
});

it('asks again when the issues found at export are not the ones agreed to', async () => {
  const doc = createNewDocument('Changed');
  let html = oneFormula;
  state.prepare.mockImplementation(async () => htmlArtifact(html, doc));
  const view = await openOnWord(doc);
  try {
    await act(async () => {
      await settle(() => view.consent() !== null);
    });
    await act(async () => {
      view.consent()!.click();
    });
    // **导出那一刻查到的是另一组** ⇒⇒ 同意不跨到另一组上 ⇒⇒ 照旧当场问 ⇒⇒ ⇒④
    html = twoFormulas;
    await act(async () => {
      view.button('立即导出并保存')!.click();
    });
    await act(async () => {
      await settle(() => view.button('确认并导出') !== undefined);
    });
    expect(diagnosticTrace()).toContain('review-opened');
    expect(diagnosticTrace()).not.toContain('review-preconsented');
    expect(view.consent()!.checked).toBe(false);
  } finally {
    await view.close();
    await settle(() => !webExportService.busy);
  }
});
