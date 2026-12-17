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
  const png = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'pic.png');
  // 子目录 + 真实导出形序言（Illustrator 的 DOCTYPE）⇒⇒ 复刻 a.md / a/1.svg 那一单 ✓。
  const svgText =
    '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';
  const svg = new File([new TextEncoder().encode(svgText)], '1.svg');
  const notFound = () => {
    const error = new Error('not found');
    error.name = 'NotFoundError';
    throw error;
  };
  const subdir = {
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getFileHandle: async (name: string) =>
      name === '1.svg' ? {getFile: async () => svg} : notFound(),
    getDirectoryHandle: async () => notFound(),
  };
  const handle = {
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getFileHandle: async (name: string) =>
      name === 'pic.png' ? {getFile: async () => png} : notFound(),
    getDirectoryHandle: async (name: string) => (name === 'a' ? subdir : notFound()),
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
  await page.locator('textarea').fill('# 引图\n\n![pic](pic.png)\n\n![icon](a/1.svg)\n\n正文。');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  // 入口只在有待处理引用时出现 ✓
  await expect(page.getByText('待处理')).toBeVisible();
  const grant = page.getByRole('button', {name: '关联本地目录'});
  await expect(grant).toBeVisible();
  await grant.click();
  // 授权 ⇒⇒ 换键换集 ⇒⇒ 预览重跑 ⇒⇒ 引用解析成 data: 资产 ✓（位图与子目录 SVG 同链 ✓）
  await expect(page.locator('[data-view="html"] img').first()).toHaveAttribute(
    'src',
    /^data:image\/png/,
    {timeout: 30000},
  );
  await expect(page.locator('[data-view="html"] img').nth(1)).toHaveAttribute(
    'src',
    /^data:image\/svg\+xml/,
    {timeout: 30000},
  );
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

/**
 * **状态栏左侧那几项在一行上** ✓（工作台界面设计 §4 增补，2026-12-17 ✓）
 *
 * **为什么要有这条** ⇒⇒ 那一栏只有 36px 高 ⇒⇒ 竖着放三行 ⇒⇒ 第三行被裁 ⇒⇒
 * ⇒⇒ 被裁的常是「引用待处理」与「同步失败」这两个**常驻状态** ⇒⇒⇒④
 *
 * **怎么验** ⇒⇒ **量那一行** ⇒⇒ 每一项的顶边相同 ⇒⇒ 就是同一行 ⇒⇒
 * ⇒⇒ 竖排时顶边各不相同 ⇒⇒ 这条会红 ⇒⇒⇒④
 */
test('the status bar keeps every left-hand state on one row', async ({page}) => {
  await page.addInitScript(installFakePicker, {enable: false});
  await page.goto('/');
  await expect(page.locator('textarea')).toBeVisible();
  // **四处理而待处理** ⇒⇒ 与实机看到的那个场景一样 ⇒⇒（状态挤在一行上才有意义 ✓）
  await page
    .locator('textarea')
    .fill('# 引图\n\n![a](a.png)\n\n![b](b.png)\n\n![c](c.png)\n\n![d](d.png)\n\n正文。');
  await expect(page.getByText('待处理')).toBeVisible();
  const tops = await page.evaluate(() => {
    const bar = document.querySelector('footer');
    const left = bar?.firstElementChild;
    if (!left) return [];
    return Array.from(left.children).map((child) => Math.round(child.getBoundingClientRect().top));
  });
  expect(tops.length).toBeGreaterThan(1);
  // **同一行 ⇒⇒ 顶边全同** ⇒⇒ 竖排时这一条就红 ⇒⇒⇒④
  expect(new Set(tops).size).toBe(1);
});

// **预览自动抓外链** ✓（增补 2026-12-16）：http 引用零手势进资产 ✓——与目录授权互不依赖 ✓；
// 路由拦截代发字节并带上 CORS 头（引擎远端读取要能读响应体 ✓）。
test('a remote reference is fetched into assets without any grant', async ({page}) => {
  await page.addInitScript(installFakePicker, {enable: false});
  await page.route('**/remote.png', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      headers: {'access-control-allow-origin': '*'},
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
    }),
  );
  await page.goto('/');
  await expect(page.locator('textarea')).toBeVisible();
  await page
    .locator('textarea')
    .fill('# 外链\n\n![r](https://assets.example/remote.png)\n\n正文。');
  await expect(page.locator('[data-view="html"] img')).toHaveAttribute('src', /^data:image\/png/, {
    timeout: 30000,
  });
  await expect(page.getByText('待处理')).toHaveCount(0);
  await expect(page.getByText('未能解析')).toHaveCount(0);
});
