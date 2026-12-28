import {test, expect, type Page, type TestInfo} from './fixtures';
import {mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {sourceEditor} from './editor';

/**
 * 视觉验收：按内置「宽度 × 状态」矩阵逐项渲染并附截图证据。
 */

interface SurfaceEntry {
  id: string;
  surface: string;
  width: number;
  state: string;
  note?: string;
}

const contract: {surfaces: readonly SurfaceEntry[]} = {
  surfaces: [
    {
      id: 'export-dialog-1280-default',
      surface: 'export-dialog',
      width: 1280,
      state: 'default',
      note: '导出对话框：默认态（HTML 网页选中）',
    },
    {
      id: 'export-dialog-1280-image-pages',
      surface: 'export-dialog',
      width: 1280,
      state: 'target:image-pages',
      note: '导出对话框：换到导出图并选每页一张',
    },
    {
      id: 'export-dialog-1280-too-long',
      surface: 'export-dialog',
      width: 1280,
      state: 'too-long',
      note: '导出对话框：文档超过五页时禁用整篇一张',
    },
    {
      id: 'export-dialog-390-default',
      surface: 'export-dialog',
      width: 390,
      state: 'default',
      note: '导出对话框：窄屏默认态',
    },
    {
      id: 'export-dialog-390-image-pages',
      surface: 'export-dialog',
      width: 390,
      state: 'target:image-pages',
      note: '导出对话框：窄屏换到导出图并选每页一张',
    },
    {
      id: 'export-dialog-390-too-long',
      surface: 'export-dialog',
      width: 390,
      state: 'too-long',
      note: '导出对话框：窄屏下文档超过五页',
    },
    {
      id: 'top-bar-1280-default',
      surface: 'top-bar',
      width: 1280,
      state: 'default',
      note: '顶栏：网页端无桌面自绘窗口按钮',
    },
  ],
};

/** 短文档 ⇒⇒ 一两页 ✓ ⇒⇒ "整篇一张"那个范围选项**可选** ✓ ⇒⇒ */
const shortSource = '# 卡片布局\n\n正文一段。\n\n'.repeat(3);
/** 长文档 ⇒⇒ 超过五页 ⇒⇒ "整篇一张"那个范围选项**被禁**（理由在选项旁 ✓）⇒⇒ */
const longSource = '# LONG\n\n' + '这一段足够长，长到一页放不下，于是会有很多页。\n\n'.repeat(400);

/**
 * **把某个状态造出来** ✓ ⇒⇒ 状态是**清单里的词** ✓ ⇒⇒
 * 清单里出现不认识的状态 ⇒⇒ 这里**抛错** ⇒⇒ 那道门就红 ✓ ⇒⇒
 */
async function renderExportDialog(page: Page, state: string): Promise<void> {
  if (state !== 'default' && state !== 'target:image-pages' && state !== 'too-long')
    throw new Error(`不认识的状态：${state} ⇒⇒ 清单里写了实现里没有 ⇒⇒`);
  await page.goto('/');
  await sourceEditor(page).fill(state === 'too-long' ? longSource : shortSource);
  await page.getByRole('button', {name: '导出', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '导出与发布文档'});
  await expect(dialog).toBeVisible();
  // **2026-12-17 合并** ✓ ⇒⇒ 图目标一张卡（恒可选 ✓）⇒⇒ 范围选项在详情卡里 ⇒⇒ 选中卡才看得见 ✓。
  if (state === 'target:image-pages' || state === 'too-long')
    await dialog.getByRole('radio', {name: '导出图', exact: true}).check();
  if (state !== 'default') {
    const whole = page.locator('input[name="export-image-scope"][value="whole"]');
    const pages = page.locator('input[name="export-image-scope"][value="pages"]');
    // **"整篇一张"那个选项该不该被禁** ⇒⇒ 是这一档的**判据** ⇒⇒ 不用等固定时长 ✓ ⇒⇒
    if (state === 'too-long') {
      await expect(whole).toBeDisabled({timeout: 90000});
      // **默认落在恒可用的每页一张** ✓ ⇒⇒ 替代在灰选项隔壁 ✓。
      await expect(pages).toBeChecked();
    } else {
      await expect(whole).toBeEnabled({timeout: 90000});
      await expect(pages).toBeChecked();
    }
  }
  await expect(dialog).toBeVisible();
}

/** **取证截图不与挂载期重渲染竞速** ✓（CI-32 ✓）：`toBeVisible` 过后、截图的稳定性等待期间
 *  节点被整节点替换 ⇒⇒ `locator.screenshot` 报 "Element is not attached to the DOM"
 *  （Windows 慢机二现 ✓）。替换是**挂载期的有限过程** ✓ ⇒⇒ 有界重定位必然落到稳定节点 ✓；
 *  重试耗尽仍失败 ⇒⇒ 如实抛出，不洗绿 ✓。 */
async function captureSurface(locator: ReturnType<Page['locator']>, path: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await locator.screenshot({path});
      return;
    } catch (error) {
      if (attempt >= 5) throw error;
      await expect(locator).toBeVisible();
    }
  }
}

/** **一个清单项 ⇒⇒ 一张图** ✓ ⇒⇒ 状态对了 ⇒⇒ 图渲出来 ⇒⇒ */
async function renderSurface(page: Page, entry: SurfaceEntry, info: TestInfo): Promise<void> {
  await page.setViewportSize({width: entry.width, height: 1000});
  const path = join('test-results', 'visual', `${entry.id}.png`);
  mkdirSync(dirname(path), {recursive: true});
  if (entry.surface === 'export-dialog') {
    await renderExportDialog(page, entry.state);
    const dialog = page.getByRole('dialog', {name: '导出与发布文档'});
    await expect(dialog).toBeVisible();
    await captureSurface(dialog, path);
  } else if (entry.surface === 'top-bar') {
    // **顶栏** ✓ ⇒⇒ 桌面自绘外框那一版只在桌面壳里 ⇒⇒ 网页端这一版就是"没漏进去"的证据 ✓ ⇒⇒
    await page.goto('/');
    // **先等装配完成再拍** ✓（CI-32 ✓）：编辑器就绪 ⇒⇒ 挂载期整节点替换结束 ⇒⇒ 节点稳定 ✓
    // （重定位重试只是兜底 ✓，`captureSurface` ✓）。
    await sourceEditor(page).expectVisible();
    const bar = page.locator('[data-top-bar="true"]');
    await expect(bar).toBeVisible();
    await captureSurface(bar, path);
  } else {
    throw new Error(`不认识的面：${entry.surface} ⇒⇒ 清单里写了实现里没有 ⇒⇒`);
  }
  // **附在测试输出上** ✓ ⇒⇒ CI 连同证据一起存档 ✓ ⇒⇒ 本地也能直接翻 ✓ ⇒⇒
  await info.attach(entry.id, {path, contentType: 'image/png'});
}

for (const entry of contract.surfaces)
  test('renders ' + entry.id + (entry.note ? ' — ' + entry.note : ''), async ({page}, info) => {
    await renderSurface(page, entry, info);
  });
