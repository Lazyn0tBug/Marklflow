import {test, expect, type Page, type TestInfo} from './fixtures';
import {mkdirSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

/**
 * **视觉验收** ✓ ⇒⇒ 按 `docs/contracts/visual-surfaces.json` 那张清单逐项渲染 ✓ ⇒⇒ ⇒⇒
 *
 * **为什么它是门** ✓ ⇒⇒ 清单里有的项**渲染不出来** ⇒⇒ 这道门就红 ✓ ⇒⇒ ⇒⇒
 * ⇒⇒ 界面改了 ⇒⇒ 清单没加项 ⇒⇒ **那处改动就没有证据** ⇒⇒ ⇒⇒
 *
 * **它证明什么** ✓ ⇒⇒ 只证明"**该看的都渲染出来了**" ✓ ⇒⇒ ⇒⇒
 * ⇒⇒ 好不好 ⇒⇒ 仍要人看那些图 ✓ ⇒⇒ ⇒⇒
 */

interface SurfaceEntry {
  id: string;
  surface: string;
  width: number;
  state: string;
  note?: string;
}

const contract = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../docs/contracts/visual-surfaces.json'),
    'utf8',
  ),
) as {surfaces: SurfaceEntry[]};

/** 短文档 ⇒⇒ 一两页 ✓ ⇒⇒ 导出图那个目标**可选** ✓ ⇒⇒ ⇒⇒ */
const shortSource = '# 卡片布局\n\n正文一段。\n\n'.repeat(3);
/** 长文档 ⇒⇒ 超过五页 ✓ ⇒⇒ 导出图那个目标**被禁** ✓ ⇒⇒ ⇒⇒ */
const longSource = '# LONG\n\n' + '这一段足够长，长到一页放不下，于是会有很多页。\n\n'.repeat(400);

/**
 * **把某个状态造出来** ✓ ⇒⇒ 状态是**清单里的词** ✓ ⇒⇒ ⇒⇒
 * 清单里出现不认识的状态 ⇒⇒ 这里**抛错** ⇒⇒ 那道门就红 ✓ ⇒⇒ ⇒⇒
 */
async function renderExportDialog(page: Page, state: string): Promise<void> {
  if (state !== 'default' && state !== 'target:image-pages' && state !== 'too-long')
    throw new Error(`不认识的状态：${state} ⇒⇒ 清单里写了实现里没有 ⇒⇒`);
  await page.goto('/');
  await page.locator('textarea').fill(state === 'too-long' ? longSource : shortSource);
  await page.getByRole('button', {name: '导出', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '导出与发布文档'});
  await expect(dialog).toBeVisible();
  const wholeImage = page.getByRole('radio', {name: '导出图（整篇一张）'});
  // **那个目标该不该被禁** ⇒⇒ 是这一档的**判据** ⇒⇒ 不用等固定时长 ✓ ⇒⇒ ⇒⇒
  if (state === 'too-long') await expect(wholeImage).toBeDisabled({timeout: 90000});
  else await expect(wholeImage).toBeEnabled({timeout: 90000});
  if (state === 'target:image-pages')
    await page.getByRole('radio', {name: /^导出分页图（每页一张）/}).check();
  await expect(dialog).toBeVisible();
}

/** **一个清单项 ⇒⇒ 一张图** ✓ ⇒⇒ 状态对了 ⇒⇒ 图渲出来 ⇒⇒ ⇒⇒ */
async function renderSurface(page: Page, entry: SurfaceEntry, info: TestInfo): Promise<void> {
  await page.setViewportSize({width: entry.width, height: 1000});
  if (entry.surface !== 'export-dialog')
    throw new Error(`不认识的面：${entry.surface} ⇒⇒ 清单里写了实现里没有 ⇒⇒`);
  await renderExportDialog(page, entry.state);
  const dialog = page.getByRole('dialog', {name: '导出与发布文档'});
  await expect(dialog).toBeVisible();
  const path = join('test-results', 'visual', `${entry.id}.png`);
  mkdirSync(dirname(path), {recursive: true});
  await dialog.screenshot({path});
  // **附在测试输出上** ✓ ⇒⇒ CI 连同证据一起存档 ✓ ⇒⇒ 本地也能直接翻 ✓ ⇒⇒ ⇒⇒
  await info.attach(entry.id, {path, contentType: 'image/png'});
}

for (const entry of contract.surfaces)
  test('renders ' + entry.id + (entry.note ? ' — ' + entry.note : ''), async ({page}, info) => {
    await renderSurface(page, entry, info);
  });
