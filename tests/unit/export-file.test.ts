// @vitest-environment node
import {it, expect} from 'vitest';
import targets from '../fixtures/export-filename/f0-targets.json' with {type: 'json'};
import {
  exportFile,
  imagePageName,
  resolveFormat,
  type ExportFormat,
  type ExportOptions,
} from '../../src/application/exports/exportFile';
it('normalizes portable Unicode names and output suffixes across formats', () => {
  for (const [input, expected] of [
    ['  中文 方案  ', '中文 方案'],
    ['a.docx.docx', 'a'],
    ['a.markflow.html.HTML', 'a'],
    ['a.pdf.md', 'a'],
    ['', 'MarkFlow-Document'],
    [' ... ', 'MarkFlow-Document'],
    ['.pdf', 'MarkFlow-Document'],
    ['a/b\\c:*?"<>|', 'a_b_c_'],
    ['CON', 'CON_'],
    ['nul.notes', 'nul_.notes'],
    ['e\u0301', 'é'],
  ] as const) {
    expect(exportFile(input, 'docx')).toMatchObject({baseName: expected, name: expected + '.docx'});
  }
});
it('uses the target extension exactly once for every format', () => {
  const extensions: Record<ExportFormat, string> = {
    'editable-html': '.markflow.html',
    'reading-html': '.html',
    docx: '.docx',
    'print-pdf': '.pdf',
    markdown: '.md',
    'markdown-bundle': '.zip',
    'image-png': '.png',
    'image-avif': '.avif',
    'image-pages-png': '.zip',
    'image-pages-avif': '.zip',
  };
  for (const [format, extension] of Object.entries(extensions)) {
    const file = exportFile('中文' + extension + extension, format as ExportFormat);
    expect(file.name).toBe('中文' + extension);
    expect(file.extension).toBe(extension);
    expect(file.mime).toContain('/');
  }
});
it('bounds suggestions without splitting complete graphemes or losing extensions', () => {
  const file = exportFile('😀'.repeat(300), 'editable-html');
  expect(file.baseName).toBe('😀'.repeat(60));
  expect(file.name.length).toBeLessThan(256);
  expect(file.name.endsWith('.markflow.html')).toBe(true);
});

it('keeps every Unicode filename within both UTF-8 and UTF-16 component budgets', () => {
  const formats: ExportFormat[] = [
    'editable-html',
    'reading-html',
    'docx',
    'print-pdf',
    'markdown',
    'markdown-bundle',
  ];
  for (const format of formats)
    for (const text of [
      '中文'.repeat(120),
      '😀'.repeat(120),
      'a'.repeat(300),
      'CON.' + '中文😀'.repeat(100),
    ]) {
      const file = exportFile(text, format);
      expect(new TextEncoder().encode(file.name).length).toBeLessThanOrEqual(255);
      expect(file.name.length).toBeLessThanOrEqual(255);
      expect(file.name.endsWith(file.extension)).toBe(true);
      expect(file.baseName).not.toContain('�');
    }
});

const targetFormats: readonly ExportFormat[] = [
  'editable-html',
  'reading-html',
  'docx',
  'print-pdf',
  'markdown',
  'markdown-bundle',
];
for (const target of targets.cases)
  it('implements frozen target: ' + target.id, () => {
    const format = targetFormats.find((format) => format === target.format);
    if (!format) throw new Error('Unknown fixture format');
    expect(exportFile(target.input, format).name).toBe(target.expectedName);
  });
it('keeps full repeated graphemes at each format byte boundary', () => {
  for (const format of targetFormats)
    for (const cluster of ['🇨🇳', '👨‍👩‍👧‍👦', '👍🏽', 'x\u0308', 'q\u0308']) {
      const normalized = cluster.normalize('NFC'),
        file = exportFile('a' + cluster.repeat(100), format),
        size = new TextEncoder().encode(normalized).length;
      const count = Math.floor((255 - new TextEncoder().encode(file.extension).length - 1) / size);
      expect(file.baseName).toBe('a' + normalized.repeat(count));
      expect(new TextEncoder().encode(file.name).length).toBeLessThanOrEqual(255);
    }
});
it('repairs names and known suffixes exposed by grapheme truncation', () => {
  const huge = 'x' + '\u0308'.repeat(200);
  expect(exportFile('CON' + huge, 'markdown').name).toBe('CON_.md');
  expect(exportFile('a'.repeat(249) + '.md' + huge, 'markdown').name).toBe('a'.repeat(249) + '.md');
});

/**
 * **目标 + 开关 ⇒⇒ 具体产物** ✓ ⇒⇒ 这条映射**只有一处** ✓ ⇒⇒ 它决定对话框上
 * 四张卡与两个开关怎么落到六个产物 ✓ ⇒⇒
 */
it('maps the target and its switch to the concrete product', () => {
  const cases: [ExportOptions, ExportFormat][] = [
    [{target: 'html', includeSourcePayload: true, includeAssets: false}, 'editable-html'],
    [{target: 'html', includeSourcePayload: false, includeAssets: false}, 'reading-html'],
    [{target: 'markdown', includeSourcePayload: false, includeAssets: false}, 'markdown'],
    [{target: 'markdown', includeSourcePayload: false, includeAssets: true}, 'markdown-bundle'],
    [{target: 'docx', includeSourcePayload: false, includeAssets: false}, 'docx'],
    [{target: 'pdf', includeSourcePayload: false, includeAssets: false}, 'print-pdf'],
  ];
  for (const [options, expected] of cases) expect(resolveFormat(options)).toBe(expected);
});
it('ignores the switch that belongs to the other group', () => {
  // **两个开关各只管自己那一组** ✓ ⇒⇒ 交叉勾选**不改变产物** ✓ ⇒⇒
  expect(resolveFormat({target: 'html', includeSourcePayload: true, includeAssets: true})).toBe(
    'editable-html',
  );
  expect(
    resolveFormat({target: 'markdown', includeSourcePayload: true, includeAssets: false}),
  ).toBe('markdown');
});
it('carries the codec of each image card into the product', () => {
  // **两张图卡各带自己的编码选择** ✓ ⇒⇒ 产物要**自己说清**自己是哪种编码 ✓ ⇒⇒
  // ⇒⇒ 否则服务层只能猜 ⇒⇒ 那张卡上的单选就白给了 ✓ ⇒⇒
  const cases: [ExportOptions, ExportFormat][] = [
    [
      {target: 'image-whole', includeSourcePayload: false, includeAssets: false, imageCodec: 'png'},
      'image-png',
    ],
    [
      {
        target: 'image-whole',
        includeSourcePayload: false,
        includeAssets: false,
        imageCodec: 'avif',
      },
      'image-avif',
    ],
    [
      {
        target: 'image-pages',
        includeSourcePayload: false,
        includeAssets: false,
        imageCodec: 'png',
      },
      'image-pages-png',
    ],
    [
      {
        target: 'image-pages',
        includeSourcePayload: false,
        includeAssets: false,
        imageCodec: 'avif',
      },
      'image-pages-avif',
    ],
  ];
  for (const [options, expected] of cases) expect(resolveFormat(options)).toBe(expected);
});

/**
 * **分页图在 zip 里的文件名** ✓ ⇒⇒ `a_001.png` ✓ ⇒⇒ 序号三位补零、从 1 起 ✓ ⇒⇒
 * 后缀跟着编码格式走 ✓ ⇒⇒
 */
it('names the page images by base name and a three-digit page number', () => {
  expect(imagePageName('a', 1, 'png')).toBe('a_001.png');
  expect(imagePageName('a', 12, 'png')).toBe('a_012.png');
  expect(imagePageName('a', 123, 'png')).toBe('a_123.png');
  expect(imagePageName('a', 2, 'avif')).toBe('a_002.avif');
  // **整个条目名要进 255 字节** ✓ ⇒⇒ 基名让出后缀那几字节 ✓ ⇒⇒
  // **拼上就超** ⇒⇒ ZIP 在 Windows 与 macOS 上解不开 ✓ ⇒⇒ ⇒④
  const long = 'x'.repeat(300);
  const name = imagePageName(long, 12, 'png');
  expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(255);
  expect(name.endsWith('_012.png')).toBe(true);
  expect(imagePageName('报告', 3, 'png')).toBe('报告_003.png');
  // **页号从 1 起** ✓ ⇒⇒ 第 0 页不存在 ⇒⇒ 传 0 也落到 1 ✓ ⇒⇒ 不出现 a_000.png ✓
  expect(imagePageName('a', 0, 'png')).toBe('a_001.png');
});
