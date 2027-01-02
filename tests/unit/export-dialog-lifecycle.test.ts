import {it, expect, vi} from 'vitest';
import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
const state = vi.hoisted(() => ({
  prepare: vi.fn(),
  generateDocx: vi.fn(async () => new Blob(['docx'])),
}));
vi.mock('../../engine/src/export/exportContent', () => ({
  prepareExportContent: state.prepare,
}));
// **DOCX 的字节不归这条用例管** ⇒⇒ 真去生成要 DOM 与压缩器 ⇒⇒ jsdom 里不成 ⇒⇒ 打桩 ✓ ⇒⇒
vi.mock('../../engine/src/export/docxExporter', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@marklflow/engine')>();
  return {...actual, exportDocumentToDocx: state.generateDocx};
});
// **截图那一段打桩** ⇒⇒ 用例只管"失败有没有自己的码" ⇒⇒ 不去真截一次图 ⇒⇒⇒④
vi.mock('../../engine/src/export/imageCapture', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@marklflow/engine')>();
  return {...actual, generateImages: vi.fn(actual.generateImages)};
});
// **web 根的图片导出也打桩** ⇒⇒ 用例只管失败落到哪一层 ⇒⇒⇒④
vi.mock('@/src/platform/web/imageExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/platform/web/imageExport')>();
  return {...actual, generateImageWeb: vi.fn(actual.generateImageWeb)};
});
import {ExportModal} from '../../src/components/export/ExportModal';
import {ResourceSet, createNewDocument, generateImages} from '@marklflow/engine';
import {ImageCaptureError, ImageEncodeError} from '@marklflow/engine/model';

import {diagnosticTrace} from '@/src/platform/web/diagnostics';
import {webExportService} from '@/src/platform/web/exportService';

import {noticeStore} from '../../src/application/notices';

import {generateImageWeb} from '@/src/platform/web/imageExport';
import {htmlArtifact} from './export-fixtures';

/**
 * **等到条件成立** ✓ ⇒⇒ 不靠"数几次微任务" ✓。
 *
 * 固定次数的 `await Promise.resolve()` 是在赌那条异步链恰好那么长 ✓
 * ⇒⇒ 链上多一个 await 就赌输了 ✓ ⇒⇒ 用例偶尔变红 ✓（实测过 ✓）。
 */
async function settle(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error('条件没有在期限内成立\n' + diagnosticTrace());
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
  // **导出目标是单选** ✓ ⇒⇒ 目标的名字是那张卡的**无障碍名** ⇒⇒ 不在按钮文字上 ✓ ⇒⇒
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
          resources: new ResourceSet(undefined),
        }),
      );
    });
    await act(async () => {
      radio('Word 原生文档').click();
    });
    await act(async () => {
      button('立即导出并保存').click();
    });
    /**
     * **点击到 `run` 接手之间隔着根解析** ✓ ⇒⇒ `handleExport` 先等 `rootPromise` ✓
     * ⇒⇒ 那里面是一次**动态 import**（`readRuntimePrefs` ✓）⇒⇒ 整包并行时偶尔还没回来 ✓
     * ⇒⇒ 于是 `run` 还没被调用 ⇒⇒ `busy` 仍是 false ⇒⇒ 这条前置断言偶发变红 ✓（实测过 ✓）。
     * **不数微任务** ✓ ⇒⇒ 等 `busy` 真的变真（`settle` 的纪律 ✓）⇒⇒⇒④
     */
    await act(async () => {
      await settle(() => webExportService.busy);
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
      createElement(ExportModal, {
        isOpen,
        onClose: () => {},
        document: doc,
        mathMode: 'svg',
        resources: new ResourceSet(undefined),
      }),
    );
  const button = (text: string) =>
    [...document.body.querySelectorAll<HTMLButtonElement>('#export-overlay button')].find((node) =>
      node.textContent?.includes(text),
    )!;
  // **导出目标是单选** ✓ ⇒⇒ 目标的名字是那张卡的**无障碍名** ⇒⇒ 不在按钮文字上 ✓ ⇒⇒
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
    // **导出必须真的开始了** ✓ ⇒⇒ 否则这条用例是**空跑通过**（没启动就没有"复活"可言 ✓）
    // ⇒⇒ 与上一条同一个原因：点击到 `run` 接手之间隔着根解析 ⇒⇒⇒④
    await act(async () => {
      await settle(() => webExportService.busy);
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
     * **被驳回的那次确认没有复活** ⇒⇒ 界面不在"等确认"里（没有「确认并导出」）⇒⇒⇒④
     * ⇒⇒ 同意框可以在 ⇒⇒ 那是选 Word 时的**预告**（设计 §4.5.4）⇒⇒ 但必须是没勾的 ⇒⇒⇒④
     */
    expect(button('确认并导出'), 'export trace:\n' + diagnosticTrace()).toBeUndefined();
    const consent = document.body.querySelector<HTMLButtonElement>(
      '#export-overlay #export-docx-consent',
    );
    expect(
      consent?.getAttribute('aria-checked') === 'true',
      'export trace:\n' + diagnosticTrace(),
    ).toBe(false);
  } finally {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
  }
});

/**
 * **DOCX 的同意在选格式时就摆出来** ⇒⇒ 勾上之后第一次点击就是最后一次 ⇒⇒⇒④
 * ⇒⇒ 出处：设计 §4.5.4；`docs/reviews/export-pdf-filename-and-export-dialog-2026-12-12.md` §2 ⇒⇒⇒④
 *
 * **公式宿主要给足三样** ⇒⇒ 语义（`.mf-math-semantics math` ✓）、图像后备（`<svg>` ✓）、
 * ⇒⇒ 源式（`data-mf-tex` ✓）⇒⇒⇒④
 * ⇒⇒ 少一样就是**不支持** ⇒⇒ 导出被挡 ⇒⇒ 同意框压根不出现 ⇒⇒ 用例测不到它要测的那件事 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ 这里给的是**降级但能导出**那一种（求和没有原生对应 ⇒⇒ 转成图片 ✓）⇒⇒⇒④
 */
function formulaHost(id: string, tex: string, line: string): string {
  return (
    `<div data-line="${line}"><span data-mf-math-id="${id}" data-mf-tex="${tex}">` +
    '<svg xmlns="http://www.w3.org/2000/svg"></svg>' +
    '<span class="mf-math-semantics" hidden>' +
    '<math xmlns="http://www.w3.org/1998/Math/MathML"><munderover><mo>∑</mo>' +
    '<mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>n</mi></munderover></math>' +
    '</span></span></div>'
  );
}
const oneFormula = formulaHost('math-0', '\\sum_{i=1}^{n} i', '1');
const twoFormulas = oneFormula + formulaHost('math-1', '\\prod_{i=1}^{n} i', '2');
async function openOn(
  doc: ReturnType<typeof createNewDocument>,
  target: string,
  /** **导出图的范围** ✓（2026-12-17 合并 ✓）：选了图卡后第二步选整篇一张 / 每页一张。 */
  imageScope?: 'whole' | 'pages',
) {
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
    document.body.querySelector<HTMLButtonElement>('#export-overlay #export-docx-consent');
  await act(async () => {
    root.render(
      createElement(ExportModal, {
        isOpen: true,
        onClose: () => {},
        document: doc,
        mathMode: 'svg',
        resources: new ResourceSet(undefined),
      }),
    );
  });
  await act(async () => {
    radio(target).click();
  });
  if (imageScope) {
    await act(async () => {
      document.body
        .querySelector<HTMLInputElement>(
          `#export-overlay input[name="export-image-scope"][value="${imageScope}"]`,
        )!
        .click();
    });
  }
  const close = async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  };
  return {button, consent, close};
}
const openOnWord = (doc: ReturnType<typeof createNewDocument>) => openOn(doc, 'Word 原生文档');

it('shows DOCX consent as soon as Word is chosen and exports on the first click', async () => {
  const doc = createNewDocument('Preconsent');
  state.prepare.mockImplementation(async () => htmlArtifact(oneFormula, doc));
  const view = await openOnWord(doc);
  try {
    await act(async () => {
      await settle(() => view.consent() !== null);
    });
    // **选格式时就摆出来** ⇒⇒ 还没点过导出 ⇒⇒ 没勾就不放行 ⇒⇒⇒④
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
    // **同一组降级项** ⇒⇒ 选格式时的同意作数 ⇒⇒ 不问第二次 ⇒⇒⇒④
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
    // **导出那一刻查到的是另一组** ⇒⇒ 同意不跨到另一组上 ⇒⇒ 照旧当场问 ⇒⇒⇒④
    html = twoFormulas;
    await act(async () => {
      view.button('立即导出并保存')!.click();
    });
    await act(async () => {
      await settle(() => view.button('确认并导出') !== undefined);
    });
    expect(diagnosticTrace()).toContain('review-opened');
    expect(diagnosticTrace()).not.toContain('review-preconsented');
    expect(view.consent()!.getAttribute('aria-checked')).toBe('false');
  } finally {
    await view.close();
    await settle(() => !webExportService.busy);
  }
});

it('reports an image encode failure with its own machine code', async () => {
  // **编码层失败** ⇒⇒ 它的码与捕获层**不同** ⇒⇒ 定位指得到层 ⇒⇒⇒④
  // ⇒⇒ 出处：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §8（U5 ✓）⇒⇒⇒④
  const doc = createNewDocument('EncodeFailure');
  state.prepare.mockImplementation(async () => htmlArtifact(oneFormula, doc));
  vi.mocked(generateImageWeb).mockRejectedValueOnce(new ImageEncodeError('invalid-bytes'));
  noticeStore.clear();
  const seen: (string | undefined)[] = [];
  const stop = noticeStore.subscribe(() => {
    for (const notice of noticeStore.list()) seen.push(notice.category);
  });
  const view = await openOn(doc, '导出图', 'whole');
  try {
    await act(async () => {
      view.button('立即导出并保存')!.click();
    });
    await act(async () => {
      await settle(() => seen.length > 0);
    });
    expect(seen).toContain('export-image-encode-failed');
    expect(seen).not.toContain('export-failed');
  } finally {
    stop();
    noticeStore.clear();
    await view.close();
    await settle(() => !webExportService.busy);
  }
});

it('reports an image capture failure with its own machine code', async () => {
  // **失败也有自己的码** ⇒⇒ 通知上就是那个码 ⇒⇒ 而不是笼统的 export-failed ⇒⇒⇒④
  // ⇒⇒ 这条同时钉住两处：**服务给出的码** ✓ 与**通知面没有把它吞掉** ✓ ⇒⇒⇒④
  // ⇒⇒ 出处：`docs/reviews/image-export-capture-xml-2026-12-13.md` ⇒⇒⇒④
  const doc = createNewDocument('CaptureFailure');
  state.prepare.mockImplementation(async () => htmlArtifact(oneFormula, doc));
  vi.mocked(generateImages).mockRejectedValueOnce(new ImageCaptureError('rejected'));
  noticeStore.clear();
  const seen: (string | undefined)[] = [];
  const stop = noticeStore.subscribe(() => {
    for (const notice of noticeStore.list()) seen.push(notice.category);
  });
  const view = await openOn(doc, '导出图', 'whole');
  try {
    await act(async () => {
      view.button('立即导出并保存')!.click();
    });
    await act(async () => {
      await settle(() => seen.length > 0);
    });
    expect(seen).toContain('export-image-rejected');
    expect(seen).not.toContain('export-failed');
  } finally {
    stop();
    noticeStore.clear();
    await view.close();
    await settle(() => !webExportService.busy);
  }
});
