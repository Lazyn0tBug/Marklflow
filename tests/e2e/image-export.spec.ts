import {test, expect, type Page} from './fixtures';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';
import corpus from '../fixtures/export-source/image-corpus.json' with {type: 'json'};
import {sourceEditor} from './editor';
import {previewShows} from './preview';

/**
 * **图片导出** ✓ ⇒⇒ 两张卡各走**字节类**那条交付路 ✓ ⇒⇒
 *
 * **与 PDF 同一份分页结果** ✓ ⇒⇒ 这里断言的是**产物本身**（PNG 的魔数 ✓、ZIP 里的页图 ✓）
 * ⇒⇒ 而不是一个"生成成功"的提示 ✓ ⇒⇒
 */

/** 打开导出对话框 ⇒⇒ 选中那个目标（图目标再选范围 ✓，2026-12-17 合并 ✓）⇒⇒ 导出 ⇒⇒ 交回那次下载 ✓。 */
async function exportWith(page: Page, target: string, imageScope?: 'whole' | 'pages') {
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: target}).check();
  if (imageScope)
    await page.locator(`input[name="export-image-scope"][value="${imageScope}"]`).check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  return download;
}

/** PNG 的魔数 ✓ ⇒⇒ 断言的是**真的 PNG** ✓ ⇒⇒ 而不是后缀像 PNG ✓ ⇒⇒ */
const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** ZIP 的本地文件头 ✓ ⇒⇒ 契约 `INV-ART-ZIP-1` ✓ ⇒⇒ */
const zipMagic = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/** 一张 32×32 的红图 ✓ ⇒⇒ 文档里放它 ⇒⇒ 那一页就有 void 元素（`<img>` ✓）⇒⇒⇒④ */
const RED_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAK0lEQVR4nO3OIQEAAAwEoetfeovxBoGnq1tKQEBAQEBAQEBAQEBAQEBgHXhUDfhqRFDd3gAAAABJRU5ErkJggg==';

/**
 * **导出那张图里有没有那块红** ✓ ⇒⇒ 文档里的图**真的进去了** ✓ ⇒⇒⇒④
 *
 * **为什么量颜色** ⇒⇒ "不是白图"只说明有墨 ⇒⇒ 说不出那墨是图还是字 ⇒⇒⇒④
 */
async function countRedPixels(page: Page, bytes: Buffer): Promise<number> {
  return await page.evaluate(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      const r = pixels[index] ?? 0;
      const g = pixels[index + 1] ?? 0;
      const b = pixels[index + 2] ?? 0;
      if (r > 180 && g < 90 && b < 90) red += 1;
    }
    return red;
  }, bytes.toString('base64'));
}

/** PNG 的宽高 ✓ ⇒⇒ 从 IHDR 里读 ✓ ⇒⇒ 断言的是**画布有多大** ✓ ⇒⇒ */
function pngSize(bytes: Buffer): {width: number; height: number} {
  return {width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)};
}

/**
 * **这张图上有什么** ✓ ⇒⇒ 回到浏览器里把 PNG 画回画布再逐像素看 ✓ ⇒⇒
 *
 * **为什么这样量** ✓ ⇒⇒ "有没有样式"这件事 ⇒⇒ **看像素**才看得出来 ✓ ⇒⇒
 * ⇒⇒ 样式丢了 ⇒⇒ 页面没有页边距 ⇒⇒ 内容贴着左上角 ⇒⇒ 且只有字是不透明的 ✓ ⇒⇒
 * ⇒⇒ A4 纸面本身带不透明纸色底（`.mf-pagination .pagedjs_sheet` ✓）时，
 * 墨迹按相对左上角纸面底色的像素色差判定（透明底则仍按 alpha > 0）✓ ⇒⇒
 */
async function measurePng(
  page: Page,
  bytes: Buffer,
): Promise<{
  width: number;
  height: number;
  opaqueRatio: number;
  inkPixels: number;
  inkBox: {minX: number; maxX: number; minY: number; maxY: number};
}> {
  return await page.evaluate(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const bgR = pixels[0] ?? 0;
    const bgG = pixels[1] ?? 0;
    const bgB = pixels[2] ?? 0;
    const bgA = pixels[3] ?? 0;
    let opaque = 0,
      inkPixels = 0,
      minX = canvas.width,
      maxX = -1,
      minY = canvas.height,
      maxY = -1;
    for (let y = 0; y < canvas.height; y++)
      for (let x = 0; x < canvas.width; x++) {
        const index = (y * canvas.width + x) * 4;
        const a = pixels[index + 3] ?? 0;
        if (a > 0) opaque++;
        const isInk =
          bgA === 0
            ? a > 0
            : a > 0 &&
              Math.abs((pixels[index] ?? 0) - bgR) +
                Math.abs((pixels[index + 1] ?? 0) - bgG) +
                Math.abs((pixels[index + 2] ?? 0) - bgB) >
                24;
        if (isInk) {
          inkPixels++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    return {
      width: canvas.width,
      height: canvas.height,
      opaqueRatio: opaque / (canvas.width * canvas.height),
      inkPixels,
      inkBox: {minX, maxX, minY, maxY},
    };
  }, bytes.toString('base64'));
}

// 走浏览器的下载那条路 ✓（不装假的选择器 ✓）⇒⇒ 交回的是真字节 ✓。
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

test('INV-ART-PNG-1 exports the whole document as one PNG through the common workbench entry', async ({
  page,
}, info) => {
  await page.goto('/');
  const doc = '# IMAGE_SOURCE\n\n' + '中文正文。\n\n'.repeat(60);
  await sourceEditor(page).fill(doc);
  await previewShows(page, doc);
  const download = await exportWith(page, '导出图', 'whole');
  const path = info.outputPath('whole.png');
  await (await download).saveAs(path);
  const bytes = await readFile(path);
  // **后缀是 .png 而内容不是 PNG 即违约** ⇒⇒ 契约 `INV-ART-PNG-1` ✓ ⇒⇒
  expect(bytes.subarray(0, 8)).toEqual(pngMagic);
  expect(bytes.length).toBeGreaterThan(1000);
  // **整篇一张是合成的那张** ⇒⇒ 高度超过一页（A4 在 96dpi 下约 1123px ✓）⇒⇒
  expect(pngSize(bytes).height).toBeGreaterThan(1300);
  // **图上是那一页，不是随手截的一团** ✓ ⇒⇒ 样式带进去了 ⇒⇒ 才有页边距与纸面 ✓ ⇒⇒
  // 实测（带样式）：不透明纸面覆盖整页、正文墨迹位于左右页边距内；不带样式：无纸面底且墨迹贴边 ✓ ⇒⇒
  const measured = await measurePng(page, bytes);
  expect(measured.opaqueRatio).toBeGreaterThan(0.2);
  expect(measured.inkPixels).toBeGreaterThan(0);
  expect(measured.inkBox.minX).toBeGreaterThanOrEqual(40);
  expect(measured.inkBox.maxX).toBeLessThanOrEqual(measured.width - 40);
});

test('INV-ART-ZIP-1/INV-ART-ZIP-2 exports one PNG per page in a ZIP with page-ordered names', async ({
  page,
}, info) => {
  await page.goto('/');
  const doc = '# IMAGE_PAGES\n\n' + '中文正文。\n\n'.repeat(400);
  await sourceEditor(page).fill(doc);
  await previewShows(page, doc);
  const download = await exportWith(page, '导出图', 'pages');
  const path = info.outputPath('pages.zip');
  await (await download).saveAs(path);
  const bytes = await readFile(path);
  // **打包类产物能被 ZIP 解包器打开** ⇒⇒ 契约 `INV-ART-ZIP-1` ✓ ⇒⇒
  expect(bytes.subarray(0, 4)).toEqual(zipMagic);
  const zip = await JSZip.loadAsync(bytes);
  const names = Object.keys(zip.files).sort();
  expect(names.length).toBeGreaterThan(1);
  // **条目名是 <基名>_<三位页号>.<扩展名>，序号从 1 起** ⇒⇒ 契约 `INV-ART-ZIP-2` ✓ ⇒⇒
  expect(names[0]).toMatch(/_001\.png$/);
  expect(names[1]).toMatch(/_002\.png$/);
  const first = await zip.file(names[0]!)!.async('nodebuffer');
  // **里面的页图还是 PNG** ⇒⇒ 契约 `INV-ART-PNG-1` ✓ ⇒⇒
  expect(first.subarray(0, 8)).toEqual(pngMagic);
});

test('INV-QUALITY-2/INV-QUALITY-3/INV-QUALITY-4 commits the quality once per drag so one undo restores it', async ({
  page,
}) => {
  await page.goto('/');
  const doc = '# QUALITY\n\n正文';
  await sourceEditor(page).fill(doc);
  await previewShows(page, doc);
  await page.getByRole('button', {name: '设置', exact: true}).click();
  const slider = page.getByLabel('图片导出质量');
  await expect(slider).toHaveValue('80');
  // **滑杆随设置统一住进了更高的面板** ✓ ⇒⇒ 开箱时在折叠线以下（实测 y≈1042 > 视口 720 ✓）
  // ⇒⇒ 裸坐标拖拽会落空（elementFromPoint=null ✓）⇒⇒ 先滚进视口再量 ✓。
  await slider.scrollIntoViewIfNeeded();
  // **拖一次** ✓ ⇒⇒ 中间会经过很多格 ✓ ⇒⇒ 但那是**一个**意图 ✓ ⇒⇒
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, {steps: 8});
  await page.mouse.up();
  await expect(slider).not.toHaveValue('80');
  // **设置是模态窗** ✓ ⇒⇒ 先关掉它 ⇒⇒ 才点得到下面的撤销 ✓
  // ⇒⇒ **壳迁 DialogShell 后面板条件挂载** ✓（2027-01-02 ✓）关掉即卸载 ✓ ⇒⇒
  // 撤销后的值要**重开设置**读 ✓（旧断言吃的是关窗后残留 DOM 的隐藏元素 ✗）。
  await page.keyboard.press('Escape');
  // **一次撤销就回到原处** ✓ ⇒⇒ 若每格都写进文档 ⇒⇒ 撤销只退一格 ⇒⇒
  await page.getByRole('button', {name: '撤销', exact: true}).click();
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await expect(page.getByLabel('图片导出质量')).toHaveValue('80');
});

test('INV-QUALITY-3 the keyboard path commits once per press, so one undo takes back one press', async ({
  page,
}) => {
  await page.goto('/');
  const doc = '# QUALITY\n\n正文';
  await sourceEditor(page).fill(doc);
  await previewShows(page, doc);
  await page.getByRole('button', {name: '设置', exact: true}).click();
  const slider = page.getByLabel('图片导出质量');
  await expect(slider).toHaveValue('80');
  // **键盘改值** ⇒⇒ 松键时才提交 ⇒⇒⇒④
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveValue('81');
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveValue('82');
  // **设置是模态窗** ⇒⇒ 先关掉它 ⇒⇒ 才点得到下面的撤销 ⇒⇒⇒④
  // （**壳迁 DialogShell 后关掉即卸载** ✓ 撤销后的值重开设置读 ✓ 2027-01-02 ✓）。
  await page.keyboard.press('Escape');
  // **按了几次就退几次** ⇒⇒ 一次撤销退一步 ⇒⇒⇒④
  await page.getByRole('button', {name: '撤销', exact: true}).click();
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await expect(page.getByLabel('图片导出质量')).toHaveValue('81');
  await page.keyboard.press('Escape');
  await page.getByRole('button', {name: '撤销', exact: true}).click();
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await expect(page.getByLabel('图片导出质量')).toHaveValue('80');
});

test('disables the whole-image scope option and names the limit when the document is too long', async ({
  page,
}) => {
  await page.goto('/');
  const doc =
    '# LONG_DOCUMENT\n\n' + '这一段足够长，长到一页放不下，于是会有很多页。\n\n'.repeat(400);
  await sourceEditor(page).fill(doc);
  await previewShows(page, doc);
  await page.getByRole('button', {name: '导出', exact: true}).click();
  // **导出图那张卡恒可选** ✓（2026-12-17 合并 ✓）⇒⇒ 超限灰的是"整篇一张"那个**范围选项** ✓。
  await page.getByRole('radio', {name: '导出图', exact: true}).check();
  const whole = page.locator('input[name="export-image-scope"][value="whole"]');
  const pages = page.locator('input[name="export-image-scope"][value="pages"]');
  // **超五页即禁** ✓ ⇒⇒ 界面**先说清楚** ⇒⇒ 而不是等导出时才失败 ✓ ⇒⇒
  await expect(whole).toBeDisabled({timeout: 60000});
  // **默认落在恒可用的每页一张** ✓ ⇒⇒ 可用的替代就在灰选项隔壁一眼可见 ✓。
  await expect(pages).toBeChecked();
  // **理由写在选项旁**（详情卡里 ✓）⇒⇒ 带本文页数 ⇒⇒ 不挂在轨外面 ⇒⇒⇒④
  const note = page.locator('[data-export-target-detail]').getByText(/整篇一张限 5 页/);
  await expect(note).toBeVisible();
  // **一次只显示所选那一个的说明** ⇒⇒ 选 PDF/Word/Markdown 时那句不在眼前 ⇒⇒（设计 §4.5.4）⇒⇒⇒④
  for (const other of [/^PDF 文档/, /Word 原生文档/, /^Markdown 源/]) {
    await page.getByRole('radio', {name: other}).check();
    await expect(note).toBeHidden();
  }
  // **选回导出图 ⇒⇒ 理由又可见** ✓ ⇒⇒ 卡不带禁用 ⇒⇒ 任何时候都能进来看选项与理由 ✓。
  await page.getByRole('radio', {name: '导出图', exact: true}).check();
  await expect(note).toBeVisible();
  await expect(pages).toBeChecked();
});

test('exports a document whose pages carry void elements', async ({page}, info) => {
  // **页里有 void 元素** ⇒⇒ `<img>` `<br>` `<hr>` ⇒⇒⇒④
  // ⇒⇒ SVG 是按 XML 解析的 ⇒⇒ 这些元素在 XML 里不合法 ⇒⇒ 整份不被接受 ⇒⇒⇒④
  // ⇒⇒⇒④ 少了这个用例 ⇒⇒ 文档里一有图就炸 ⇒⇒ 而纯段落的文档一直好着 ⇒⇒⇒④
  // ⇒⇒⇒④ 出处：`docs/reviews/image-export-capture-xml-2026-12-13.md` ⇒⇒⇒④
  await page.goto('/');
  const doc =
    '# VOID_ELEMENTS\n\n第一行  \n第二行\n\n---\n\n![图](data:image/png;base64,' +
    RED_PNG +
    ')\n\n正文。\n';
  await sourceEditor(page).fill(doc);
  await previewShows(page, doc);
  const download = await exportWith(page, '导出图', 'whole');
  const path = info.outputPath('void-elements.png');
  await (await download).saveAs(path);
  const bytes = await readFile(path);
  expect(bytes.subarray(0, 8)).toEqual(pngMagic);
  // **不是白图** ⇒⇒ 真的有内容 ⇒⇒⇒④
  const measured = await measurePng(page, bytes);
  expect(measured.opaqueRatio).toBeGreaterThan(0.02);
  expect(measured.inkPixels).toBeGreaterThan(0);
  // **文档里那张图真的进了这张图** ⇒⇒ SVG 那一层不能把 `<img>` 丢掉 ⇒⇒⇒④
  expect(await countRedPixels(page, bytes)).toBeGreaterThan(0);
});

test('exporting AVIF either yields real AVIF bytes or says plainly that it cannot', async ({
  page,
}, info) => {
  // **流程用例** ⇒⇒ 只断言**产物的契约** ⇒⇒ 不重复过程 ⇒⇒⇒④
  // ⇒⇒⇒④（`INV-TEST-1` ✓）⇒⇒⇒④
  // **样本是共用的那一份** ⇒⇒ 与层用例同一份 ⇒⇒⇒④（D6 ✓ ⇒⇒ `INV-TEST-3` ✓）⇒⇒⇒④
  // **契约是二选一** ⇒⇒ 浏览器能不能编 AVIF 是环境事实 ⇒⇒⇒④（D4 ✓）⇒⇒⇒④
  await page.goto('/');
  await sourceEditor(page).fill(corpus.markdown);
  await previewShows(page, corpus.markdown);
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: '导出图', exact: true}).check();
  await page.locator('input[name="export-image-scope"][value="whole"]').check();
  await page.getByRole('radio', {name: /AVIF/}).check();
  // **两条路竞速** ⇒⇒ 编出来了 ⇒⇒ 有下载 ✓；编不出 ⇒⇒ 有那句提示 ✓ ⇒⇒⇒④
  // ⇒⇒⇒④ 不用等满下载超时 ⇒⇒ 用例不白等 ✓ ⇒⇒⇒④
  const raced = Promise.race([
    page
      .waitForEvent('download', {timeout: 25000})
      .then((file) => ({kind: 'download' as const, file})),
    page
      .getByText(/export-avif-unsupported/)
      .waitFor({timeout: 25000})
      .then(() => ({kind: 'refused' as const})),
  ]);
  // **先点导出** ⇒⇒ 两条路才有得竞速 ✓ ⇒⇒⇒④
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const outcome = await raced;
  if (outcome.kind === 'download') {
    // **编出来了** ⇒⇒ 产物**确实是 AVIF** ⇒⇒ 契约 `INV-ART-AVIF-1` ✓ ⇒⇒⇒④
    const file = outcome.file;
    const path = info.outputPath('whole.avif');
    await file.saveAs(path);
    const bytes = await readFile(path);
    const head = new TextDecoder().decode(bytes.subarray(0, 64));
    expect(head.slice(4, 8), '不是 ftyp 盒').toBe('ftyp');
    expect(head, '没有 avif 品牌').toContain('avif');
    // **绝不是一个改了后缀的 PNG** ⇒⇒ 契约 `INV-ART-AVIF-2` ✓ ⇒⇒⇒④
    expect(bytes.subarray(0, 8)).not.toEqual(pngMagic);
    // **后缀是产物契约里的那个** ⇒⇒⇒④
    expect(file.suggestedFilename()).toMatch(/\.avif$/);
  } else {
    // **编不出来** ⇒⇒ 那是**明说** ⇒⇒ 机器码就是契约的一部分 ⇒⇒⇒④
    // ⇒⇒⇒④（`INV-ART-AVIF-2` ✓）⇒⇒⇒④
    await expect(page.getByText(/export-avif-unsupported/)).toBeVisible();
    // **说的是用户能行动的那一句** ⇒⇒ 改选 PNG ✓ ⇒⇒⇒④
    await expect(page.getByText(/不支持 AVIF 编码/)).toBeVisible();
    await expect(page.getByText(/改选 PNG/)).toBeVisible();
  }
});

test('shows the selected target description and options, and only those', async ({page}) => {
  // **一次只显示一套** ✓ ⇒⇒ 选哪个 ⇒⇒ 下面就是哪个的说明与选项 ✓ ⇒⇒
  await page.goto('/');
  const doc = '# DETAIL\n\n正文';
  await sourceEditor(page).fill(doc);
  await previewShows(page, doc);
  await page.getByRole('button', {name: '导出', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '导出与发布文档'});
  // HTML 目标 ⇒⇒ 它的开关在 ⇒⇒ 别的开关不在 ⇒⇒
  await expect(dialog.getByRole('checkbox', {name: /带源载荷/})).toBeVisible();
  await expect(dialog.getByRole('checkbox', {name: /连图片与资源一起打包/})).toHaveCount(0);
  // 换到 Markdown 目标 ⇒⇒ 换成**它**的开关 ⇒⇒
  await dialog.getByRole('radio', {name: /^Markdown 源/}).check();
  await expect(dialog.getByRole('checkbox', {name: /连图片与资源一起打包/})).toBeVisible();
  await expect(dialog.getByRole('checkbox', {name: /带源载荷/})).toHaveCount(0);
  // 换到导出图目标 ⇒⇒ 换成**它**的范围与格式单选（两个二级选项 ✓，2026-12-17 合并 ✓）⇒⇒
  await dialog.getByRole('radio', {name: '导出图', exact: true}).check();
  await expect(dialog.getByRole('radiogroup', {name: '导出图 的范围'})).toBeVisible();
  await expect(dialog.getByRole('radiogroup', {name: '导出图 的图片格式'})).toBeVisible();
  await expect(dialog.getByRole('checkbox', {name: /连图片与资源一起打包/})).toHaveCount(0);
});
