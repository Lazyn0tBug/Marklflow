import {expect, it} from 'vitest';
import {readFile} from 'node:fs/promises';

/**
 * **启动时的底色只有一个值** ✓（《启动与加载》§6 ✓）⇒⇒ 三处写着它 ⇒⇒ 桌面主窗口的底色（WebView 还没画页面时）⇒⇒
 * ⇒⇒ `index.html` 的首帧底色（样式表还没到时）⇒⇒ `src/styles/tokens.css` 的 `--mf-app-bg`（应用起来之后）⇒⇒
 * ⇒⇒ 三处不一致 ⇒⇒ 启动时就会闪一下 ⇒⇒ 这里钉住它们相等 ✓。
 */
const read = (path: string) => readFile(new URL('../../' + path, import.meta.url), 'utf8');

it('桌面主窗口、首帧与应用的深色底是同一个颜色', async () => {
  const css = await read('src/styles/tokens.css');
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

it('桌面壳的 CSP 允许运行时内联样式（分页与公式引擎的宿主前提）', async () => {
  // **CSP nonce 的坑** ✓（2026-12-20 C(a) 真机验收发现 ✓）：Tauri 会自动往 style-src 里加 nonce ⇒⇒
  // ⇒⇒ CSP 规范里 nonce 一出现 'unsafe-inline' 即失效 ⇒⇒ 运行时新建的 <style>（Paged.js ✓、MathJax ✓）全被拦 ⇒⇒
  // ⇒⇒ .sheet 为 null ⇒⇒ A4 分页报「Cannot read properties of null (reading 'insertRule')」⇒⇒⇒④
  // ⇒⇒ 修法是官方逃生门 dangerousDisableAssetCspModification 钉住 style-src ⇒⇒ 这里守着它不被删 ✓。
  const conf = JSON.parse(await read('src-tauri/tauri.conf.json')) as {
    app: {security: {csp?: string; dangerousDisableAssetCspModification?: readonly string[]}};
  };
  const styleSrc = /style-src[^;]*/.exec(conf.app.security.csp ?? '')?.[0] ?? '';
  expect(styleSrc).toContain("'unsafe-inline'");
  expect(conf.app.security.dangerousDisableAssetCspModification).toContain('style-src');
});
