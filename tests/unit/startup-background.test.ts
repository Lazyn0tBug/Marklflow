import {expect, it} from 'vitest';
import {readFile} from 'node:fs/promises';

/**
 * **启动时的底色只有一个值** ✓（《启动与加载》§6 ✓）⇒⇒ 三处写着它 ⇒⇒ 桌面主窗口的底色（WebView 还没画页面时）⇒⇒
 * ⇒⇒ `index.html` 的首帧底色（样式表还没到时）⇒⇒ `src/index.css` 的 `--mf-app-bg`（应用起来之后）⇒⇒
 * ⇒⇒ 三处不一致 ⇒⇒ 启动时就会闪一下 ⇒⇒ 这里钉住它们相等 ✓。
 */
const read = (path: string) => readFile(new URL('../../' + path, import.meta.url), 'utf8');

it('桌面主窗口、首帧与应用的深色底是同一个颜色', async () => {
  const css = await read('src/index.css');
  const appBg = /--mf-app-bg:\s*(#[0-9a-fA-F]{6})\s*;/.exec(css)?.[1];
  expect(appBg).toBeDefined();

  const html = await read('index.html');
  const firstFrame =
    /html\s*\{\s*background:\s*var\(--mf-app-bg,\s*(#[0-9a-fA-F]{6})\)\s*;?\s*\}/.exec(html)?.[1];
  expect(firstFrame?.toLowerCase()).toBe(appBg?.toLowerCase());

  const conf = JSON.parse(await read('src-tauri/tauri.conf.json')) as {
    app: {windows: {label: string; backgroundColor?: string}[]};
  };
  const main = conf.app.windows.find((window) => window.label === 'main');
  expect(main?.backgroundColor?.toLowerCase()).toBe(appBg?.toLowerCase());
});
