// @vitest-environment node
import {it, expect, vi} from 'vitest';
import {
  ExportService,
  type ExportInput,
  type ExportPorts,
} from '../../src/application/exports/exportService';
import type {ExportFile} from '../../src/application/exports/exportFile';
import type {OutputIssue} from '@marklflow/engine/src/model/exportDiagnostics';
import {
  AvifUnsupportedError,
  ImageAssemblyError,
  ImageCaptureError,
  ImageEncodeError,
  ImagePageLimitError,
} from '@marklflow/engine/src/model/exportErrors';
import {htmlArtifact} from './export-fixtures';
import {ResourceSet} from '@marklflow/engine/src/export/resourceSet';
import {request} from './task-fixtures';
function setup() {
  const ports: ExportPorts & {download(blob: Blob, name: string): void} = {
    prepare: vi.fn(async (doc) => htmlArtifact('<h1>CANONICAL HTML</h1>', doc)),
    inspectDocx: vi.fn(() => []),
    encodeEditableSource: vi.fn(async () => 'frozen-source'),
    generatePdfHtml: vi.fn(async () => '<html>frozen</html>'),
    generateMarkdownBundle: vi.fn(async () => new Blob(['zip'])),
    generateHtml: vi.fn(async () => '<html>frozen</html>'),
    generateDocx: vi.fn(async () => new Blob(['docx'])),
    download: vi.fn(),
    selectSave: vi.fn(async (file: ExportFile) => ({
      async save(blob: Blob) {
        ports.download(blob, file.name);
        return 'download-started' as const;
      },
    })),
    deliverPdf: vi.fn(async () => 'handed-off' as const),
    generateImage: vi.fn(async () => new Blob([new Uint8Array([1, 2, 3])])),
    countPages: vi.fn(async () => 1),
  };
  return {ports, service: new ExportService(ports)};
}
function input(format: ExportInput['format'] = 'editable-html'): ExportInput {
  return {
    document: request().document,
    format,
    fileName: ' original ',
    mathMode: 'mathml',
    allowRemoteAssets: false,
    resources: new ResourceSet(undefined),
  };
}
it('holds busy and captures source/options before one HTML preparation', async () => {
  const {ports, service} = setup(),
    source = input(),
    artifact = htmlArtifact('<h1>CANONICAL</h1>', source.document);
  let complete = () => {};
  vi.mocked(ports.prepare).mockReturnValue(
    new Promise((resolve) => {
      complete = () => resolve(artifact);
    }),
  );
  const running = service.run(source);
  source.document.markdown = 'edited';
  source.document.revision = 2;
  source.fileName = 'changed';
  source.mathMode = 'svg';
  source.allowRemoteAssets = true;
  expect(service.busy).toBe(true);
  expect(await service.run(input())).toEqual({status: 'busy'});
  const call = vi.mocked(ports.prepare).mock.calls[0]!;
  expect(call[0].markdown).toBe('# Test');
  expect(call[1]).toMatchObject({mathMode: 'mathml', allowRemoteAssets: false});
  // **端口收到的是冻结形态** ✓（M6c ✓）：不是会话集合本身 ⇒⇒ 接受操作那一刻已固定 ✓。
  expect(call[1].assets).not.toBe(source.resources);
  complete();
  expect(await running).toMatchObject({status: 'completed', documentId: 'A', revision: 1});
  expect(ports.prepare).toHaveBeenCalledOnce();
  expect(ports.generateHtml).toHaveBeenCalledExactlyOnceWith(artifact, {
    editablePayload: 'frozen-source',
  });
  expect(ports.download).toHaveBeenCalledWith(expect.any(Blob), 'original.markflow.html');
  expect(service.busy).toBe(false);
});
it('INV-QUALITY-5 delivers an image export through the same byte path as the other artifacts', async () => {
  const {ports, service} = setup();
  const result = await service.run(input('image-png'));
  expect(result.status).toBe('completed');
  expect(ports.generateImage).toHaveBeenCalledWith(
    expect.objectContaining({html: '<h1>CANONICAL HTML</h1>'}),
    {title: 'original', codec: 'png', scope: 'whole', quality: 80},
  );
  expect(ports.download).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'original.png');
});
it('INV-QUALITY-5 carries the chosen codec into the paged-image export', async () => {
  // **分页图那张卡上的单选** ⇒⇒ 要**真的走到端口** ✓ ⇒⇒
  const {ports, service} = setup();
  await service.run(input('image-pages-avif'));
  expect(ports.generateImage).toHaveBeenCalledWith(expect.anything(), {
    title: 'original',
    codec: 'avif',
    scope: 'pages',
    quality: 80,
  });
});
it('turns the two image refusals into a blocked answer with an actionable line', async () => {
  // **超限与不支持 AVIF** ⇒⇒ 都不是崩溃 ⇒⇒ 各自一句可行动的话 ⇒⇒
  const {ports, service} = setup();
  vi.mocked(ports.generateImage).mockRejectedValueOnce(new ImagePageLimitError(7, 5));
  const limited = await service.run(input('image-png'));
  expect(limited.status).toBe('blocked');
  expect(limited.status === 'blocked' && limited.message).toContain('限 5 页');
  expect(limited.status === 'blocked' && limited.message).toContain('请改用分页图');
  expect(ports.download).not.toHaveBeenCalled();
  vi.mocked(ports.generateImage).mockRejectedValueOnce(new AvifUnsupportedError());
  const unsupported = await service.run(input('image-avif'));
  expect(unsupported.status).toBe('blocked');
  expect(unsupported.status === 'blocked' && unsupported.message).toContain('AVIF');
  expect(unsupported.status === 'blocked' && unsupported.message).toContain('PNG');
  expect(ports.download).not.toHaveBeenCalled();
});
it('gives each capture failure its own machine code', async () => {
  // **捕获没成有四种** ⇒⇒ 各给各的码 ⇒⇒ 日志里分得开 ⇒⇒
  // ⇒⇒ 出处：`docs/reviews/image-export-capture-xml-2026-12-13.md` ⇒⇒
  const {ports, service} = setup();
  const cases = [
    {reason: 'rejected', category: 'export-image-rejected', status: 'failed'},
    {reason: 'blank', category: 'export-image-blank', status: 'blocked'},
    {reason: 'pagination-timeout', category: 'export-image-pagination-timeout', status: 'blocked'},
    {
      reason: 'canvas-unavailable',
      category: 'export-image-canvas-unavailable',
      status: 'failed',
    },
  ] as const;
  for (const one of cases) {
    vi.mocked(ports.generateImage).mockRejectedValueOnce(new ImageCaptureError(one.reason));
    const result = await service.run(input('image-png'));
    expect(result.status, one.reason).toBe(one.status);
    expect(result.status !== 'busy' && result.category, one.reason).toBe(one.category);
  }
  expect(ports.download).not.toHaveBeenCalled();
});
it('gives the encode and assembly layers their own machine codes', async () => {
  // **失败归属到层** ⇒⇒ 编码层与组装层各有各的码 ⇒⇒ 定位不靠读日志正文 ✓ ⇒⇒⇒④
  // ⇒⇒ 出处：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §8（U5 ✓）⇒⇒⇒④
  const {ports, service} = setup();
  const cases = [
    {error: new ImageEncodeError('invalid-bytes'), category: 'export-image-encode-failed'},
    {error: new ImageEncodeError('encoder-unavailable'), category: 'export-image-encode-failed'},
    {error: new ImageAssemblyError('no-pages'), category: 'export-image-assemble-failed'},
    {error: new ImageAssemblyError('pack-failed'), category: 'export-image-assemble-failed'},
  ] as const;
  for (const one of cases) {
    vi.mocked(ports.generateImage).mockRejectedValueOnce(one.error);
    const result = await service.run(input('image-png'));
    expect(result.status, one.category).toBe('failed');
    expect(result.status !== 'busy' && result.category, one.category).toBe(one.category);
  }
  expect(ports.download).not.toHaveBeenCalled();
});

it('saves exact Markdown and resource bundles without preparing rendered HTML', async () => {
  const {ports, service} = setup(),
    source = input('markdown');
  source.document.markdown = 'source\r\n';
  await service.run(source);
  expect(await vi.mocked(ports.download).mock.calls[0]![0].text()).toBe('source\r\n');
  await service.run(input('markdown-bundle'));
  expect(ports.prepare).not.toHaveBeenCalled();
  // **打包同走冻结上下文** ✓（M6c ✓、M6-13 ✓）。
  const bundleCall = vi.mocked(ports.generateMarkdownBundle).mock.calls[0]!;
  expect(bundleCall[0]).toMatchObject({id: 'A'});
  expect(bundleCall[1]).toMatchObject({allowRemoteAssets: false});
  expect(bundleCall[1].assets).toBeDefined();
});
it('INV-ART-PDF-1 routes all content formats from the single HTML contract and reports only browser handoff for PDF', async () => {
  const {ports, service} = setup();
  await service.run(input('reading-html'));
  expect(ports.generateHtml).toHaveBeenCalledWith(
    expect.objectContaining({html: '<h1>CANONICAL HTML</h1>'}),
    {},
  );
  await service.run(input('docx'));
  const docxCall = vi.mocked(ports.prepare).mock.calls.at(-1)!;
  expect(docxCall[0]).toMatchObject({id: 'A'});
  expect(docxCall[1]).toMatchObject({mathMode: 'svg', allowRemoteAssets: false});
  expect(ports.generateDocx).toHaveBeenCalledWith(
    expect.objectContaining({html: '<h1>CANONICAL HTML</h1>'}),
    {allowSourceFallback: false},
  );
  const result = await service.run(input('print-pdf'));
  // **契约 `INV-ART-PDF-1`** ⇒⇒ 交出去了 ≠ 写成了 ⇒⇒ 那是"handed-off" ⇒⇒ 界面不说成功 ✓ ⇒⇒⇒④
  // ⇒⇒⇒④ ⇒⇒ **不承诺取消提示**（浏览器判不出打印还是取消 ✓）⇒⇒⇒④
  // ⇒⇒⇒④ 文案用设计定的那句 ⇒⇒ 出处：导出与打印方案 §51 ✓ ⇒⇒⇒④
  expect(result.status).toBe('handed-off');
  expect(result.status !== 'busy' && result.message).toContain('已提交 PDF 输出请求');
  expect(ports.deliverPdf).toHaveBeenCalledWith(
    '<html>frozen</html>',
    expect.objectContaining({name: 'original.pdf'}),
    'A4',
  );
});
it('INV-ART-PDF-2 reports the PDF receipt from the platform and never turns a failure into a success', async () => {
  // 四个回执各自落到自己的状态 ✓：取消不是完成 ✓，失败不是完成 ✓，**交出去也不是完成** ✓ ⇒⇒⇒④
  // ⇒⇒⇒④ 浏览器判不出打印还是取消 ⇒⇒ 那种只能说"交出去了" ⇒⇒ 界面不说成功 ✓ ⇒⇒⇒④
  for (const [receipt, status] of [
    ['saved', 'completed'],
    ['handed-off', 'handed-off'],
    ['cancelled', 'cancelled'],
    ['failed', 'failed'],
  ] as const) {
    const {ports, service} = setup();
    vi.mocked(ports.deliverPdf).mockResolvedValue(receipt);
    expect(await service.run(input('print-pdf'))).toMatchObject({status});
  }
  // **桌面根分得清取消** ⇒⇒ 那句话就是那一句 ⇒⇒ 不含糊 ✓ ⇒⇒⇒④
  // ⇒⇒⇒④ 取消**不是**"已保存" ⇒⇒⇒④
  const {ports, service} = setup();
  vi.mocked(ports.deliverPdf).mockResolvedValue('cancelled');
  const cancelled = await service.run(input('print-pdf'));
  expect(cancelled.status).toBe('cancelled');
  expect(cancelled.status !== 'busy' && cancelled.message).toContain('已取消保存');
  expect(cancelled.status !== 'busy' && cancelled.message).not.toContain('已保存');
});
it('releases busy on preparation/generation/download/handoff failure without retry', async () => {
  for (const which of ['prepare', 'generateHtml', 'download', 'deliverPdf'] as const) {
    const {ports, service} = setup();
    vi.mocked(ports[which]).mockImplementation(() => {
      throw new Error('injected failure');
    });
    await expect(
      service.run(input(which === 'deliverPdf' ? 'print-pdf' : 'reading-html')),
    ).rejects.toThrow('injected failure');
    expect(ports[which]).toHaveBeenCalledOnce();
    expect(service.busy).toBe(false);
  }
});
it('releases busy on invalid source input', async () => {
  const {service} = setup(),
    source = input();
  source.document.revision = -1;
  await expect(service.run(source)).rejects.toThrow();
  expect(service.busy).toBe(false);
  expect(await service.run(input('markdown'))).toMatchObject({status: 'completed'});
});
it('releases busy after DOCX failure and allows explicit source saving', async () => {
  const {ports, service} = setup();
  vi.mocked(ports.generateDocx).mockRejectedValueOnce(new Error('docx failure'));
  await expect(service.run(input('docx'))).rejects.toThrow('docx failure');
  expect(service.busy).toBe(false);
  await service.run(input('markdown'));
  expect(ports.download).toHaveBeenCalledOnce();
});
it('does not hand off a failed PDF generation', async () => {
  const {ports, service} = setup();
  vi.mocked(ports.generatePdfHtml).mockRejectedValueOnce(new Error('pagination failure'));
  await expect(service.run(input('print-pdf'))).rejects.toThrow('pagination failure');
  expect(ports.deliverPdf).not.toHaveBeenCalled();
  expect(service.busy).toBe(false);
});
it('passes the accepted name after asynchronous HTML preparation', async () => {
  const {ports, service} = setup(),
    source = input('print-pdf'),
    running = service.run(source);
  source.fileName = 'changed';
  await running;
  expect(ports.generatePdfHtml).toHaveBeenCalledWith(
    expect.objectContaining({html: '<h1>CANONICAL HTML</h1>'}),
    {title: 'original'},
  );
});
const notices: OutputIssue[] = [{nodeId: 'line-3', adaptation: 'static', message: 'Formula image'}];
it('holds the same artifact through one confirmation and ignores later edits', async () => {
  const {ports, service} = setup(),
    source = input('docx'),
    artifact = htmlArtifact('<p>FROZEN</p>', source.document);
  vi.mocked(ports.prepare).mockResolvedValue(artifact);
  vi.mocked(ports.inspectDocx).mockReturnValue(notices);
  let accept = (value: boolean) => {
    void value;
  };
  const review = {
      confirmDocx: vi.fn(
        () =>
          new Promise<boolean>((resolve) => {
            accept = resolve;
          }),
      ),
    },
    running = service.run(source, review);
  await Promise.resolve();
  await Promise.resolve();
  expect(review.confirmDocx).toHaveBeenCalledOnce();
  expect(service.busy).toBe(true);
  source.document.markdown = 'later';
  source.fileName = 'later';
  expect(ports.generateDocx).not.toHaveBeenCalled();
  expect(await service.run(input())).toEqual({status: 'busy'});
  accept(true);
  await running;
  expect(ports.prepare).toHaveBeenCalledOnce();
  expect(ports.generateDocx).toHaveBeenCalledExactlyOnceWith(artifact, {allowSourceFallback: true});
  expect(ports.download).toHaveBeenCalledWith(expect.any(Blob), 'original.docx');
});
it('declining or omitting confirmation never delivers fallback output', async () => {
  for (const confirm of [undefined, async () => false]) {
    const {ports, service} = setup();
    vi.mocked(ports.inspectDocx).mockReturnValue(notices);
    expect(
      await service.run(input('docx'), confirm ? {confirmDocx: confirm} : undefined),
    ).toMatchObject({status: 'cancelled'});
    expect(ports.generateDocx).not.toHaveBeenCalled();
    expect(ports.download).not.toHaveBeenCalled();
    expect(service.busy).toBe(false);
  }
});
it('blocks unsupported HTML independently from consent', async () => {
  const {ports, service} = setup(),
    confirmDocx = vi.fn(async () => true);
  vi.mocked(ports.inspectDocx).mockReturnValue([
    {nodeId: 'line-1', adaptation: 'unsupported', message: 'raw MathML'},
  ]);
  expect(await service.run(input('docx'), {confirmDocx})).toMatchObject({status: 'blocked'});
  expect(confirmDocx).not.toHaveBeenCalled();
  expect(ports.generateDocx).not.toHaveBeenCalled();
  expect(service.busy).toBe(false);
});
it('releases busy when the confirmation callback fails', async () => {
  const {ports, service} = setup();
  vi.mocked(ports.inspectDocx).mockReturnValue(notices);
  await expect(
    service.run(input('docx'), {
      confirmDocx: async () => {
        throw new Error('review failed');
      },
    }),
  ).rejects.toThrow('review failed');
  expect(service.busy).toBe(false);
  expect(ports.download).not.toHaveBeenCalled();
});

it('holds the single accepted PDF operation through asynchronous platform handoff', async () => {
  const {ports, service} = setup(),
    source = input('print-pdf');
  let release = () => {};
  vi.mocked(ports.deliverPdf).mockReturnValue(
    new Promise<never>((resolve) => {
      release = resolve as unknown as () => void;
    }),
  );
  const running = service.run(source);
  for (let i = 0; i < 8; i++) await Promise.resolve();
  expect(ports.deliverPdf).toHaveBeenCalledExactlyOnceWith(
    '<html>frozen</html>',
    expect.objectContaining({name: 'original.pdf'}),
    'A4',
  );
  expect(service.busy).toBe(true);
  expect(await service.run(input())).toEqual({status: 'busy'});
  source.document.markdown = 'later';
  source.document.revision = 8;
  source.fileName = 'later';
  expect(ports.prepare).toHaveBeenCalledOnce();
  expect(ports.generatePdfHtml).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({html: '<h1>CANONICAL HTML</h1>'}),
    {title: 'original'},
  );
  expect(ports.download).not.toHaveBeenCalled();
  release();
  // **交出去了** ⇒⇒ 不是"写成了" ⇒⇒⇒④
  expect(await running).toMatchObject({status: 'handed-off', documentId: 'A', revision: 1});
  expect(service.busy).toBe(false);
});
it('releases busy on asynchronous PDF handoff failure without a silent retry or download', async () => {
  const {ports, service} = setup();
  let fail = (error: Error) => {
    void error;
  };
  vi.mocked(ports.deliverPdf).mockReturnValue(
    new Promise<never>((_resolve, reject) => {
      fail = reject;
    }),
  );
  const running = service.run(input('print-pdf'));
  for (let i = 0; i < 8; i++) await Promise.resolve();
  expect(service.busy).toBe(true);
  const rejected = expect(running).rejects.toThrow('native handoff failed');
  fail(new Error('native handoff failed'));
  await rejected;
  expect(service.busy).toBe(false);
  expect(ports.deliverPdf).toHaveBeenCalledOnce();
  expect(ports.download).not.toHaveBeenCalled();
  await service.run(input('markdown'));
  expect(ports.download).toHaveBeenCalledOnce();
});

it('chooses the byte destination after the content exists and cancels without writing', async () => {
  const {ports, service} = setup();
  vi.mocked(ports.selectSave).mockResolvedValue(undefined);
  const running = service.run(input());
  expect(service.busy).toBe(true);
  expect(await running).toMatchObject({status: 'cancelled'});
  expect(ports.selectSave).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({name: 'original.markflow.html'}),
  );
  // The content is produced first, so the picker and the write share one gesture.
  expect(vi.mocked(ports.prepare).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(ports.selectSave).mock.invocationCallOrder[0]!,
  );
  expect(ports.download).not.toHaveBeenCalled();
  expect(service.busy).toBe(false);
});
it('freezes the source while selecting and holds busy until a confirmed file commit', async () => {
  const {ports, service} = setup(),
    source = input('markdown');
  let select = (value: Awaited<ReturnType<ExportPorts['selectSave']>>) => {
      void value;
    },
    commit = () => {};
  const save = vi.fn(async (blob: Blob) => {
    expect(await blob.text()).toBe('# Test');
    await new Promise<void>((resolve) => {
      commit = resolve;
    });
    return 'saved' as const;
  });
  vi.mocked(ports.selectSave).mockReturnValue(
    new Promise((resolve) => {
      select = resolve;
    }),
  );
  const running = service.run(source);
  source.document.markdown = 'later';
  source.fileName = 'later';
  expect(await service.run(input())).toEqual({status: 'busy'});
  select({save});
  for (let i = 0; i < 8; i++) await Promise.resolve();
  expect(service.busy).toBe(true);
  expect(save).toHaveBeenCalledOnce();
  commit();
  expect(await running).toMatchObject({
    status: 'completed',
    revision: 1,
    message: expect.stringContaining('已保存文件'),
  });
  expect(service.busy).toBe(false);
  expect(ports.download).not.toHaveBeenCalled();
});
it('keeps PDF on its native HTML port without a byte destination', async () => {
  const {ports, service} = setup();
  await service.run(input('print-pdf'));
  expect(ports.selectSave).not.toHaveBeenCalled();
  expect(ports.deliverPdf).toHaveBeenCalledOnce();
});
it('names the actual destination when the chosen path did not receive the bytes', async () => {
  const {ports, service} = setup();
  vi.mocked(ports.selectSave).mockResolvedValue({save: async () => 'recovered-download'});
  const result = await service.run(input('markdown'));
  expect(result.status).toBe('completed');
  expect(result.status === 'completed' && result.message).toContain(
    '所选位置未生成文件，已改为浏览器下载',
  );
});
it('does not write a selected target when DOCX confirmation is declined', async () => {
  const {ports, service} = setup(),
    save = vi.fn();
  vi.mocked(ports.selectSave).mockResolvedValue({save});
  vi.mocked(ports.inspectDocx).mockReturnValue(notices);
  expect(await service.run(input('docx'), {confirmDocx: async () => false})).toMatchObject({
    status: 'cancelled',
  });
  expect(save).not.toHaveBeenCalled();
});
it('releases busy on selection or file commit failure without a fallback download', async () => {
  for (const phase of ['select', 'save']) {
    const {ports, service} = setup();
    if (phase === 'select') vi.mocked(ports.selectSave).mockRejectedValue(new Error('save denied'));
    else
      vi.mocked(ports.selectSave).mockResolvedValue({
        save: async () => {
          throw new Error('save denied');
        },
      });
    await expect(service.run(input('markdown'))).rejects.toThrow('save denied');
    expect(service.busy).toBe(false);
    expect(ports.download).not.toHaveBeenCalled();
  }
});
