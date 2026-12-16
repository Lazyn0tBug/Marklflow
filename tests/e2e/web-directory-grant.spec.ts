import {test, expect} from './fixtures';

/**
 * Web 端目录授权（设计《本地资源支持》增补，2026-12-16）：待处理的相对引用在状态栏给入口，
 * 一次目录授权 ⇒⇒ 相对引用按桌面同一语义解析（资产集换键换集 ⇒⇒ 预览重跑）。
 *
 * 真实 FSA 对话框不可自动化 ⇒⇒ 用替换式桩（web-unified-save.spec 的同一套做法）：
 * 假 `showDirectoryPicker` 返回假句柄 + 真 `File`（读取链是应用自己的代码 ⇒⇒ 不需要真 FSA ✓）。
 * **开关经参数传入** ✓：init 脚本的闭包不跨进页面（首版就栽在这 ⇒⇒ 页面里装了原生 picker）。
 */

/** 假 picker 的安装体 ✓：`enable: false` 时模拟"浏览器没有 FSA"（Firefox / Safari）✓。 */
const installFakePicker = ({enable}: {enable: boolean}) => {
  const b64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const file = new File([bytes], 'pic.png');
  const notFound = () => {
    const error = new Error('not found');
    error.name = 'NotFoundError';
    throw error;
  };
  const handle = {
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getFileHandle: async (name: string) =>
      name === 'pic.png' ? {getFile: async () => file} : notFound(),
    getDirectoryHandle: async () => notFound(),
  };
  Object.defineProperty(window, 'showDirectoryPicker', {
    value: enable ? async () => handle : undefined,
    configurable: true,
  });
};

test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

test('a pending reference resolves after one directory grant', async ({page}) => {
  await page.addInitScript(installFakePicker, {enable: true});
  await page.goto('/');
  await expect(page.locator('textarea')).toBeVisible();
  await page.locator('textarea').fill('# 引图\n\n![pic](pic.png)\n\n正文。');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  // 入口只在有待处理引用时出现 ✓
  await expect(page.getByText('待处理')).toBeVisible();
  const grant = page.getByRole('button', {name: '关联本地目录'});
  await expect(grant).toBeVisible();
  await grant.click();
  // 授权 ⇒⇒ 换键换集 ⇒⇒ 预览重跑 ⇒⇒ 引用解析成 data: 资产 ✓
  await expect(page.locator('[data-view="html"] img')).toHaveAttribute('src', /^data:image\/png/, {
    timeout: 30000,
  });
  await expect(page.getByText('待处理')).toHaveCount(0);
});

test('without the picker primitive the entry stays hidden and the reference stays pending', async ({
  page,
}) => {
  await page.addInitScript(installFakePicker, {enable: false});
  await page.goto('/');
  await expect(page.locator('textarea')).toBeVisible();
  await page.locator('textarea').fill('# 引图\n\n![pic](pic.png)\n\n正文。');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await expect(page.getByText('待处理')).toBeVisible();
  await expect(page.getByRole('button', {name: '关联本地目录'})).toHaveCount(0);
  await expect(page.locator('[data-view="html"] img')).toHaveAttribute('src', 'pic.png');
});
