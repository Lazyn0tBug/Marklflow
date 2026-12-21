import {parse} from '@babel/parser';
import {readFile} from 'node:fs/promises';
import {resolve, relative, dirname} from 'pathe';
import {builtinModules} from 'node:module';
import {parseSpec, specOf, type SpecCursor} from './lib/specs';
import {walkFiles, portable, ranDirectly} from './lib/paths';
import {EXPORT_FORMATS} from '../engine/src/model/exportFormats';

/**
 * **目录判定一律走段链** ✓（[specs](./lib/specs.ts) ✓，2026-12-16 裁定 ✓）：根是段数组、比对用
 * `after` 链 ⇒⇒ 深度可见 ✓、前缀误配（'engineering' vs 'engine' ✓）从构造上排除 ✓。
 * 路径一律**小写**后比对（与既有约定一致 ✓）⇒⇒ 段常量全小写 ✓。
 */

/** **引擎包命名的头** ✓（§6.1 包化 ✓）：宿主经包名引引擎 ✓。**面收口完成** ✓（2026-12-16 ✓）：
 * 包命名空间只达门面（聚合 + 五个子门面 ✓）⇒⇒ 直捣 `engine/src` 的 deep import 一律红 ✓；
 * 门面断言拦的是"绕开包名直捣内部"的相对形态 ✓。 */
const ENGINE_PKG_HEAD = '@marklflow/engine/';

// ---- 段根清单（小写 ✓） ----
const ENGINE_PURE_ROOTS = [
  ['engine', 'src', 'model'],
  ['engine', 'src', 'parse'],
  ['engine', 'src', 'policy'],
] as const;
// **引擎层** ✓（docs/design/engine-extraction-plan-2026-12-15.md R3/§6.1 ✓）：render+export+storage
// 受与纯层同源的 import 纯度约束（不知道应用 ✓、npm 白名单 ✓），但 **DOM 全局是引擎声明的宿重要求** ✓
// ⇒⇒ domGlobals 检查仍只管 pure 层 ✓（引擎不进 pure 集合 ⇒⇒ 豁免自动成立 ✓）；
// 引擎可引：引擎同层 ✓、纯层 ✓、docs/contracts ✓、`src/styles/`（引擎的展示 CSS ✓）。
const ENGINE_TIER_ROOTS = [
  ['engine', 'src', 'render'],
  ['engine', 'src', 'export'],
  ['engine', 'src', 'storage'],
] as const;
const STYLES_ROOT = ['src', 'styles'] as const;
const PLATFORM_ROOT = ['src', 'platform'] as const;
const PLATFORM_WEB_ROOT = ['src', 'platform', 'web'] as const;
const PLATFORM_TAURI_ROOT = ['src', 'platform', 'tauri'] as const;
const COMPONENTS_ROOT = ['src', 'components'] as const;
const PRESENTATION_ROOT = ['src', 'presentation'] as const;
const ENGINE_RENDER_ENTRIES = new Set(['renderDocument', 'paginateDocument', 'assertArtifact']);
/** **格式无关的导出内核与弹窗主壳** ✓（§8F E1–E4 ✓）：禁止回流具体格式名字面量与 `switch` 分发 ✓。 */
const EXPORT_PLUGIN_AGNOSTIC_FILES = new Set([
  'src/application/exports/exportservice.ts',
  'src/application/exports/exportdialog.ts',
  'src/components/export/exportmodal.tsx',
]);
const EXPORT_FORMAT_LITERALS = new Set<string>(EXPORT_FORMATS);
const EXPORT_MODAL_FORBIDDEN_ENGINE_HELPERS = new Set(['groupDocxIssues']);
const CONTRACT_ROOT = ['docs', 'contracts'] as const;
const taskRoot = ['src', 'application', 'tasks'] as const;
const exportRoot = ['src', 'application', 'exports'] as const;
const syncRoot = ['src', 'application', 'sync'] as const;
// **输入门限** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 只与用户交互、不与组件交互 ⇒⇒ 与同步层互不引用 ⇒⇒（总体设计 §4.3.1 ✓）
const inputRoot = ['src', 'application', 'input'] as const;
// **共享的封闭词表** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 导出层可以用它 ✓ ⇒⇒ **目标路径没有扩展名** ✓ ⇒⇒ 比较时不带 `.ts` ✓
const categoryRoot = ['src', 'application', 'messagecategories'] as const;
// **应用的读取与写回上限** ✓ ⇒⇒ 纯数据单文件 ✓（零 import ✓）⇒⇒ 2026-12-19 自 engine 迁出 ✓
// ⇒⇒ 宿主政策归宿主 ✓ ⇒⇒ 契约 JSON 只是测试对账基准 ✓（见 docs/contracts/file-read.json ✓）
const limitRoot = ['src', 'application', 'limits'] as const;
const sessionRoot = ['src', 'application', 'sessions'] as const;
const workspaceRoot = ['src', 'application', 'workspace'] as const;
// **工作台容器** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 只管状态与转换、不引 React、不碰 DOM ✓ ⇒⇒⇒④
const workbenchRoot = ['src', 'application', 'workbench'] as const;
// **流程运行器** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 只管编排、不碰 DOM、不引 React ✓ ⇒⇒⇒④（工作台模型 §11 ✓）
const flowRoot = ['src', 'application', 'flows'] as const;
// **草稿落盘器** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 只管排队与落盘、不碰 DOM、不引 React ✓ ⇒⇒⇒④（工作台模型 §13.1 ✓）
const draftRoot = ['src', 'application', 'drafts'] as const;
/**
 * **命令层** ✓ ⇒⇒ 纯的 ⇒⇒ 命令 ＝ 入口 ＋ 步骤 ⇒⇒ 编排出 App 之后住这里 ⇒⇒⇒④（工作台模型 §15.1，`INV-WB-19`）
 *
 * **它可以引的比别的纯层多** ⇒⇒ 流程正文要同时用服务、会话、容器、落盘器、命令盒入口、文案 ⇒⇒
 * 所以它在应用层的最上面 ⇒⇒ **只有 App 引它** ⇒⇒ 反向一条都不许 ⇒⇒⇒④
 */
const commandRoot = ['src', 'application', 'commands'] as const;
const commandImports = [
  commandRoot,
  flowRoot,
  workspaceRoot,
  sessionRoot,
  workbenchRoot,
  draftRoot,
  exportRoot,
] as const;
const commandModules = [
  ['src', 'application', 'messages'],
  categoryRoot,
  ['src', 'application', 'notices'],
] as const;
// **测量层的上半** ⇒⇒ 纯的 ⇒⇒ 版面读数的端口类型与"谁在定" ⇒⇒ 同步层的端口类型出自这里 ⇒⇒⇒④（测量层 §5）
const layoutRoot = ['src', 'application', 'layout'] as const;
// **状态显示台模型与投影** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 不引 React、不碰 DOM、不引平台层 ✓ ⇒⇒⇒④
const statusRoot = ['src', 'application', 'status'] as const;
// **共享渲染编排层（Web 与原生共用）** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 不引 React、不碰 DOM、不引平台层 ✓ ⇒⇒⇒④
const renderingRoot = ['src', 'application', 'rendering'] as const;
// **工作界面主题模型与独立色系表（§8G T1）** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 不引 React、不碰 DOM、不引平台层 ✓ ⇒⇒⇒④
const themeRoot = ['src', 'application', 'theme'] as const;
/** 平台层：端口住在这儿 ✓ ⇒⇒ 它的 console 是**出口本身** ✓ ⇒⇒ 规则不管它 ✓。 */
const cacheRoot = ['src', 'application', 'previewcache'] as const;

/** **目录内判定** ✓（游标链 ✓）：严格在目录**里面**（与旧尾斜杠前缀语义一致 ✓；目录 index 本身不算 ✓）。 */
function inside(path: string, segs: readonly string[]): boolean {
  return descend(path, segs).hit && (descend(path, segs).rest?.length ?? 0) > 0;
}
/** **精确到点判定** ✓（游标链 ✓）：路径正好是这段链（目录 index 或无扩展名模块 ✓）。 */
function at(path: string, segs: readonly string[]): boolean {
  return descend(path, segs).exactly;
}
function descend(path: string, segs: readonly string[]): SpecCursor {
  let cursor = specOf(path);
  for (const seg of segs) cursor = cursor.after(seg);
  return cursor;
}
const insideAny = (path: string, roots: readonly (readonly string[])[]): boolean =>
  roots.some((segs) => inside(path, segs));

/**
 * **引擎门面** ✓（R4 门面族 ✓，[引擎抽取方案](../../docs/design/engine-extraction-plan-2026-12-15.md) §3.1/§6.1 ✓）：
 * 逻辑上**一个门面契约** ✓，物理上是**门面族**——`engine` 根的门面文件（聚合 `index`、子门面
 * `scheduling/ports/model/parse` ✓），**不含 `engine/src` 内部** ✓（段链判定：after('engine') 后剩余首段不是 'src' ✓）。
 */
function isEngineFacade(path: string): boolean {
  const rest = specOf(path).after('engine').rest;
  return rest !== null && rest[0] !== 'src';
}

const htmlFormats = new Set([
  'engine/src/export/htmlexporter.ts',
  'engine/src/export/pdfexporter.ts',
  'engine/src/export/docxexporter.ts',
  'engine/src/export/outputcapabilities.ts',
  'engine/src/render/htmlpaginator.ts',
  'src/platform/web/pdfdelivery.ts',
]);

/**
 * **契约是数据，不是层** ✓ ⇒⇒ 纯模块可以读 `docs/contracts/*.json` ✓
 * ⇒⇒ 两端读的是同一份事实 ⇒⇒ 某一层不必再抄一份 ✓ ⇒⇒ 抄的那份才是漂移的来源 ✓。
 */
function isContract(target: string) {
  return inside(target, CONTRACT_ROOT) && target.endsWith('.json');
}

/**
 * **`@/` 仓库根锚点 → 根相对目标** ✓（import 约定 ✓，§6.1 ✓）。
 * **剥的是 `@/` 两个字符** ✓：只剥 `@` 会留下前导斜杠 ⇒⇒ 所有前缀比对**静默失配** ✓
 * （2026-12-15 实际踩过：豁免条款全对、就是比对不上 ✓）⇒⇒ 集中在一个具名函数 ✓。
 */
export function aliasTarget(name: string): string | undefined {
  return name.startsWith('@/') ? name.slice(2).toLowerCase() : undefined;
}

const builtins = new Set(builtinModules.map((name) => name.replace(/^node:/, '')));
const hostGlobals = new Set(['process', 'Buffer', 'NodeJS', 'Bun', 'require']);
const domGlobals = new Set([
  'window',
  'document',
  'HTMLElement',
  'DOMParser',
  'XMLSerializer',
  'Image',
  'getComputedStyle',
  'localStorage',
  'indexedDB',
]);
// **引擎的 DOM 域** ✓（2026-12-16 分域显性化 ✓；S6 收窄 12 → 10 ✓）：R3 的"engineTier 允许 DOM 全局"从政策注释
// 升为**名单**——DOM 全局只许出现在这些**声明的 DOM 绑定文件**里 ✓；新文件要用 DOM ⇒⇒ 显式登记
// （登记即决策 ✓）。域外的一切引擎代码 = 非 DOM 半 ✓（`documentRenderer.ts` 走 `dom.parseHtml` 端口、`mathRender.ts` 经 `ensureMathJax()` 取运行时句柄 ✓）。
const ENGINE_DOM_BOUND = new Set([
  // 截图 / 栅格化：canvas 与 iframe 是操作对象本身 ✓。
  'engine/src/export/imagecapture.ts',
  'engine/src/export/docxexporter.ts',
  // 测量挂载 / 打印舞台 / Paged.js 宿主操作 ✓。
  'engine/src/export/htmlexporter.ts',
  'engine/src/render/htmlpaginator.ts',
  // 适配器持有真实 DOM 实例（MathJax / mermaid 的宿主交互 ✓）。
  'engine/src/render/mathjaxadapter.ts',
  'engine/src/render/mermaidrender.ts',
  // Paged.js 宿主适配器 ✓（`HTMLElement` 类型面即其领域 ✓）。
  'engine/src/render/pagedjsadapter.ts',
  // 打印/布局等待 ✓（真 `document` 与 `Image` 解码是等待对象本身 ✓）。
  'engine/src/export/documentprint.ts',
  // **检查域**（解析形态但消费活 DOM API：matches/closest/namespaceURI/childNodes ✓——
  // 无无头消费方，导出检查恒在 DOM 宿主 ✓；端口化会重建 DOM 镜像 ⇒⇒ 不做 ✓）。
  'engine/src/export/outputcapabilities.ts',
  'engine/src/export/mathmltoooml.ts',
]);
const allowed = new Set([
  'zod',
  'css-tree',
  'unified',
  'remark-parse',
  'remark-frontmatter',
  'remark-gfm',
  'remark-math',
  'unist-util-visit',
]);
// **引擎依赖清单** ✓（引擎抽取 R3 ✓）：**只对引擎层放行** ✓——纯层的 `allowed` 不因引擎扩容
// ⇒⇒ parse 引 dompurify 仍然红 ✓（architecture-pure 盯着它 ✓）。
const engineAllowed = new Set([
  'pagedjs',
  'mermaid',
  'rehype-raw',
  'rehype-stringify',
  'remark-rehype',
  'jszip',
  'file-type',
  'parse5',
  'docx',
]);

// **引擎公开面 = 门面** ✓（R4 ✓，§3.1 ✓）：`@marklflow/engine` 包命名空间一个入口 ⇒⇒
// 绕开包名的直捣路径由门面断言拦 ✓（`enginePublicModules` 白名单特批已随门面落地移除 ✓）。
export function checkModuleSource(file: string, source: string, root = process.cwd()): string[] {
  const failures: string[] = [],
    path = portable(relative(root, resolve(root, file))).toLowerCase(),
    corePure = insideAny(path, ENGINE_PURE_ROOTS),
    taskPure = inside(path, taskRoot),
    exportPure = inside(path, exportRoot),
    sessionPure = inside(path, sessionRoot),
    workspacePure = inside(path, workspaceRoot),
    cachePure = inside(path, cacheRoot),
    syncPure = inside(path, syncRoot),
    inputPure = inside(path, inputRoot),
    workbenchPure = inside(path, workbenchRoot),
    flowPure = inside(path, flowRoot),
    draftPure = inside(path, draftRoot),
    commandPure = inside(path, commandRoot),
    layoutPure = inside(path, layoutRoot),
    statusPure = inside(path, statusRoot),
    renderingPure = inside(path, renderingRoot),
    themePure = inside(path, themeRoot),
    applicationPure =
      taskPure ||
      exportPure ||
      sessionPure ||
      workspacePure ||
      cachePure ||
      syncPure ||
      inputPure ||
      workbenchPure ||
      flowPure ||
      draftPure ||
      commandPure ||
      layoutPure ||
      statusPure ||
      renderingPure ||
      themePure,
    pure = corePure || applicationPure,
    // **引擎层** ✓：受 import 纯度约束 ✓，但不是 pure 层 ⇒⇒ domGlobals 不查（R3 ✓）。
    engineTier = insideAny(path, ENGINE_TIER_ROOTS),
    platformLayer = inside(path, PLATFORM_ROOT),
    uiLayer =
      inside(path, COMPONENTS_ROOT) ||
      inside(path, PRESENTATION_ROOT) ||
      path === 'src/app.tsx' ||
      path === 'src/main.tsx';
  const tree = parse(source, {
    sourceType: 'module',
    plugins: ['typescript', ...(file.endsWith('tsx') ? ['jsx' as const] : [])],
    createImportExpressions: true,
  });
  const htmlFormat = htmlFormats.has(path);
  function dependency(name: string, typeOnly = false) {
    // **统一目标解析** ✓（§6.1 包化 ✓）：三种形态归一为仓库根相对目标 ⇒⇒ 同一套规则 ✓——
    // ① `@marklflow/engine/…` 包命名空间（`parseSpec` 的 package 头判定 ✓）→ `engine/…` ✓；
    // ② `@/` 仓库根锚点 ✓；③ 相对导入 ✓。
    const parsedName = parseSpec(name);
    const engineNs =
      parsedName.kind === 'package' && parsedName.head === ENGINE_PKG_HEAD
        ? parsedName.segments.length > 0
          ? 'engine/' + parsedName.segments.join('/')
          : 'engine'
        : undefined;
    const alias = aliasTarget(name);
    const target =
      engineNs ??
      alias ??
      (name.startsWith('.')
        ? portable(relative(root, resolve(root, dirname(file), name))).toLowerCase()
        : undefined);
    // **只有 App 引命令层** ⇒⇒ 别的层引它 ⇒⇒ 层次就倒了 ⇒⇒⇒④（`INV-WB-19`）
    if (
      target !== undefined &&
      !commandPure &&
      path !== 'src/app.tsx' &&
      inside(target, commandRoot)
    )
      failures.push('only the shell imports the command layer: ' + name);
    // **UI 壳 / 组件 / 表现层不直连具体 platform/{web,tauri} 实现** ✓（S1–S5 统一收口 ✓）：
    // 跨端共用原语与宿主适配统一经中立 `src/platform/*.ts` 入口或纯应用层端口消费 ✓。
    if (
      target !== undefined &&
      uiLayer &&
      (inside(target, PLATFORM_WEB_ROOT) || inside(target, PLATFORM_TAURI_ROOT))
    )
      failures.push(
        'UI shell/components/presentation cannot import concrete platform/web or platform/tauri modules directly; consume neutral src/platform/* facades or pure application ports instead: ' +
          name,
      );
    if (
      (name === 'file-type' || name.startsWith('file-type/')) &&
      !(path === 'engine/src/export/documentassets.ts' && name === 'file-type')
    )
      failures.push('image signature library must stay inside the asset byte boundary: ' + name);
    if (
      (name === 'filenamify' || name.startsWith('filenamify/')) &&
      !(path === 'src/application/exports/exportfile.ts' && name === 'filenamify/browser')
    )
      failures.push('filename library must use the approved adapter browser entry: ' + name);
    if (
      (inside(path, ['engine', 'src', 'export']) ||
        path === 'engine/src/render/htmlpaginator.ts') &&
      /(?:^|\/)pdfDelivery(?:\.[cm]?[jt]s)?$/i.test(name)
    )
      failures.push('HTML generation cannot depend on platform PDF delivery: ' + name);
    if (
      htmlFormat &&
      (/(?:^|\/)(?:remark-[^/]*|rehype-[^/]*|unified|mathjax|mermaid)(?:\/|$)/.test(name) ||
        /(?:parse\/|documentRenderer|documentPaginator|mathRender|mathJaxAdapter|exportContent|markdownBundle|sourceAttachment|storage|model\/document(?:\.[cm]?[jt]s)?$)/i.test(
          name,
        ))
    )
      failures.push('HTML format adapter cannot depend on source parsing/preparation: ' + name);
    if (name.startsWith('node:') || builtins.has(name) || name === 'bun' || name.startsWith('bun:'))
      failures.push('browser/core cannot import ' + name);
    if (name.startsWith('@tauri-apps/') && !inside(path, PLATFORM_TAURI_ROOT))
      failures.push('native SDK must stay inside a platform adapter: ' + name);
    // **面收口断言（2026-12-16 ✓）**：包命名空间直捣 `engine/src` 一律红 ✓——宿主只见门面 ✓；
    // 测试的 `vi.mock` 相对路径不是 import 声明 ⇒⇒ 不在管辖内 ✓。
    if (engineNs !== undefined && engineNs.startsWith('engine/src') && !isEngineFacade(path))
      failures.push(
        'engine internals are only reachable through the @marklflow/engine facades: ' + name,
      );
    if (target !== undefined && engineNs === undefined) {
      // **R4 门面断言（包化后 §6.1 ✓）**：引擎的 render/export 内部只经 `@marklflow/engine` 包命名空间可达 ✓
      // （相对 / `@/` 形态直捣 `engine/**` 一律红 ✓）。
      if (
        !engineTier &&
        !corePure &&
        !isEngineFacade(path) &&
        insideAny(target, [
          ['engine', 'src', 'render'],
          ['engine', 'src', 'export'],
        ])
      )
        failures.push(
          'engine internals are only reachable through the @marklflow/engine package: ' + name,
        );
    }
    if (!pure && !engineTier) return;
    if (target !== undefined) {
      if (
        !isContract(target) &&
        // **引擎门面是纯层的正向依赖** ✓（R4 ✓）：应用各层可消费门面（聚合或子门面 ✓）——内部路径由上面的门面断言拦 ✓。
        !isEngineFacade(target) &&
        !insideAny(target, ENGINE_PURE_ROOTS) &&
        // **引擎层可引引擎同层（render/export/storage ✓）与自己的展示样式** ✓（R3/§6.1 ✓）；
        // `src/styles/` 是引擎的 CSS 事实源 ✓（storage 已随包化入引擎层 ✓）。
        !(engineTier && (insideAny(target, ENGINE_TIER_ROOTS) || inside(target, STYLES_ROOT))) &&
        !(
          workspacePure &&
          ([workspaceRoot, sessionRoot, taskRoot, cacheRoot].some((p) => inside(target, p)) ||
            at(target, limitRoot))
        ) &&
        !(
          sessionPure &&
          (inside(target, sessionRoot) || at(target, [...cacheRoot, 'contracts']))
        ) &&
        !(
          cachePure &&
          (inside(target, cacheRoot) ||
            [
              'src/application/tasks/contracts',
              'src/application/tasks/previewidentity',
              'src/application/tasks/budget',
            ].includes(target))
        ) &&
        !(exportPure && (inside(target, exportRoot) || at(target, categoryRoot))) &&
        !(taskPure && inside(target, taskRoot)) &&
        // **同一纯层内可以互引** ⇒⇒ 与 task/export/session 同形 ⇒⇒ 跨层仍走白名单 ⇒⇒⇒④
        !(inputPure && inside(target, inputRoot)) &&
        // **工作台容器那一层也可以（并可引主题纯层模型）** ⇒⇒ 状态与机制都在那儿 ⇒⇒ 同形 ⇒⇒⇒④
        !(workbenchPure && (inside(target, workbenchRoot) || inside(target, themeRoot))) &&
        // **工作界面主题纯层同层互引** ⇒⇒ 不碰平台、DOM 与组件 ✓
        !(themePure && inside(target, themeRoot)) &&
        // **流程运行器那一层也可以** ⇒⇒ 编排与端口都在那儿 ⇒⇒ 同形 ⇒⇒⇒④
        !(flowPure && inside(target, flowRoot)) &&
        // **草稿落盘器那一层也可以** ⇒⇒ 主人与端口都在那儿 ⇒⇒ 同形 ⇒⇒⇒④
        !(draftPure && inside(target, draftRoot)) &&
        // **命令层** ⇒⇒ 白名单比别的纯层宽 ⇒⇒ 但平台层、React、组件、展示层仍不许 ⇒⇒⇒④
        !(
          commandPure &&
          (commandImports.some((p) => inside(target, p)) ||
            commandModules.some((p) => at(target, p)))
        ) &&
        // **测量层同层可互引；同步层可引测量层**（端口类型的唯一出处）⇒⇒ 反向不行 ⇒⇒⇒④
        !((layoutPure || syncPure) && inside(target, layoutRoot)) &&
        // **状态显示台纯层**：同层互引 + 读取共享文案与工作区只读状态类型 ⇒⇒ 不碰平台与组件 ✓
        !(
          statusPure &&
          (inside(target, statusRoot) ||
            at(target, ['src', 'application', 'messages']) ||
            inside(target, workspaceRoot))
        ) &&
        // **共享渲染编排纯层**：同层互引 + 调度/会话/缓存/工作区预览验证纯层 ⇒⇒ 不碰平台、DOM 与组件 ✓
        !(
          renderingPure &&
          [renderingRoot, taskRoot, sessionRoot, cacheRoot, workspaceRoot].some((p) =>
            inside(target, p),
          )
        )
      )
        failures.push('pure module cannot import ' + name);
    } else if (
      !allowed.has(name) &&
      !(engineTier && engineAllowed.has(name)) &&
      !(path === 'src/application/exports/exportfile.ts' && name === 'filenamify/browser') &&
      !(path === 'src/application/tasks/previewidentity.ts' && name === 'hash.js') &&
      !(typeOnly && ['mdast', 'hast', 'unist'].includes(name))
    )
      failures.push('pure dependency not approved: ' + name);
  }
  function literal(value: unknown): string | undefined {
    return value &&
      typeof value === 'object' &&
      'type' in value &&
      value.type === 'StringLiteral' &&
      'value' in value &&
      typeof value.value === 'string'
      ? value.value
      : undefined;
  }
  function visit(node: unknown, parent: object | undefined = undefined, position = ''): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((item) => visit(item, parent, position));
      return;
    }
    if ('type' in node) {
      if (
        ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(
          String(node.type),
        ) &&
        'source' in node
      ) {
        const name = literal(node.source);
        if (name !== undefined)
          dependency(
            name,
            ('importKind' in node && node.importKind === 'type') ||
              ('exportKind' in node && node.exportKind === 'type'),
          );
        // **表现层与 UI 壳不绕过共享渲染层直调引擎渲染入口** ✓（S5 ✓）：统一经 `PreviewRendererPort` ✓。
        if (
          node.type === 'ImportDeclaration' &&
          uiLayer &&
          name === '@marklflow/engine' &&
          'specifiers' in node &&
          Array.isArray(node.specifiers)
        ) {
          for (const spec of node.specifiers) {
            if (
              spec &&
              typeof spec === 'object' &&
              'type' in spec &&
              spec.type === 'ImportSpecifier' &&
              'imported' in spec &&
              spec.imported &&
              typeof spec.imported === 'object' &&
              'name' in spec.imported &&
              typeof spec.imported.name === 'string' &&
              ENGINE_RENDER_ENTRIES.has(spec.imported.name)
            )
              failures.push(
                'UI shell/components/presentation cannot bypass the shared rendering layer to import engine render entrypoint: ' +
                  spec.imported.name,
              );
          }
        }
        // **ExportModal 主壳不直引格式专有引擎辅助函数** ✓（§8F E4 ✓）：应下沉至 `src/components/export/plugins/*` ✓。
        if (
          node.type === 'ImportDeclaration' &&
          path === 'src/components/export/exportmodal.tsx' &&
          name === '@marklflow/engine' &&
          'specifiers' in node &&
          Array.isArray(node.specifiers)
        ) {
          for (const spec of node.specifiers) {
            if (
              spec &&
              typeof spec === 'object' &&
              'type' in spec &&
              spec.type === 'ImportSpecifier' &&
              'imported' in spec &&
              spec.imported &&
              typeof spec.imported === 'object' &&
              'name' in spec.imported &&
              typeof spec.imported.name === 'string' &&
              EXPORT_MODAL_FORBIDDEN_ENGINE_HELPERS.has(spec.imported.name)
            )
              failures.push(
                'ExportModal host shell cannot import format-specific engine helpers (move them into src/components/export/plugins/*): ' +
                  spec.imported.name,
              );
          }
        }
      }
      if (node.type === 'TSImportType' && 'argument' in node) {
        const name = literal(node.argument);
        if (name !== undefined) dependency(name, true);
      }
      if (node.type === 'ImportExpression' && 'source' in node) {
        const name = literal(node.source);
        if (name !== undefined) dependency(name);
        else if (pure || htmlFormat || engineTier)
          failures.push('pure/HTML format module cannot use computed dynamic import');
      }
      if (
        ['MemberExpression', 'OptionalMemberExpression'].includes(String(node.type)) &&
        'object' in node &&
        node.object &&
        typeof node.object === 'object' &&
        'type' in node.object &&
        node.object.type === 'Identifier' &&
        'name' in node.object &&
        ['globalThis', 'self', 'window'].includes(String(node.object.name)) &&
        'property' in node
      ) {
        const prop = node.property;
        const name =
          literal(prop) ??
          (prop &&
          typeof prop === 'object' &&
          'type' in prop &&
          prop.type === 'Identifier' &&
          'name' in prop
            ? String(prop.name)
            : undefined);
        if (
          name &&
          (hostGlobals.has(name) ||
            (pure && domGlobals.has(name)) ||
            (engineTier && domGlobals.has(name) && !ENGINE_DOM_BOUND.has(path)))
        )
          failures.push('forbidden environment member: ' + name);
        if (pure && 'computed' in node && node.computed && literal(prop) === undefined)
          failures.push('pure module cannot read computed environment members');
      }
      // **命令层禁止读取平台运行态 `.desktop` 分支** ✓（S4 ✓）：必须经声明式宿主能力端口注入 ✓。
      if (
        commandPure &&
        ['MemberExpression', 'OptionalMemberExpression'].includes(String(node.type)) &&
        'property' in node
      ) {
        const prop = node.property;
        const propName =
          literal(prop) ??
          (prop &&
          typeof prop === 'object' &&
          'type' in prop &&
          prop.type === 'Identifier' &&
          'name' in prop
            ? String(prop.name)
            : undefined);
        if (propName === 'desktop')
          failures.push(
            'command layer must consume declarative host capability ports instead of branching on desktop flags',
          );
      }
      const parentType = parent && 'type' in parent ? parent.type : undefined,
        computed = parent && 'computed' in parent ? parent.computed : false;
      const dataKey =
        (position === 'key' &&
          ['ObjectProperty', 'ObjectMethod', 'TSPropertySignature'].includes(String(parentType)) &&
          !computed) ||
        (position === 'property' &&
          ['MemberExpression', 'OptionalMemberExpression'].includes(String(parentType)) &&
          !computed);
      if (
        node.type === 'Identifier' &&
        'name' in node &&
        (hostGlobals.has(String(node.name)) ||
          (applicationPure && domGlobals.has(String(node.name))) ||
          (engineTier && domGlobals.has(String(node.name)) && !ENGINE_DOM_BOUND.has(path))) &&
        !dataKey
      )
        failures.push(
          ENGINE_DOM_BOUND.has(path)
            ? 'browser/core cannot use host global ' + String(node.name)
            : 'DOM globals stay inside the declared DOM domain (register or use the dom port): ' +
                String(node.name),
        );
      // **平台层之外**都不直连 console / log_event ⇒⇒ 一律走消息端口 ✓（设计 §3.4 ✓）。
      // 按 AST 判定 ⇒ 注释与字符串里的同名字样不算 ✓。
      if (
        !platformLayer &&
        ['MemberExpression', 'OptionalMemberExpression'].includes(String(node.type)) &&
        'object' in node &&
        node.object &&
        typeof node.object === 'object' &&
        'type' in node.object &&
        node.object.type === 'Identifier' &&
        'name' in node.object &&
        String(node.object.name) === 'console'
      )
        failures.push('report through the message port, not console');
      if (
        !platformLayer &&
        node.type === 'StringLiteral' &&
        'value' in node &&
        node.value === 'log_event'
      )
        failures.push('report through the message port, not log_event');
      // **导出内核 / 对话框模型 / 弹窗主壳必须保持格式无关** ✓（§8F E4 防回流门禁 ✓）。
      if (EXPORT_PLUGIN_AGNOSTIC_FILES.has(path)) {
        if (node.type === 'SwitchStatement')
          failures.push(
            'export kernel/dialog/modal cannot use switch dispatch (register format plugins instead)',
          );
        if (
          node.type === 'StringLiteral' &&
          'value' in node &&
          typeof node.value === 'string' &&
          EXPORT_FORMAT_LITERALS.has(node.value)
        )
          failures.push(
            'export kernel/dialog/modal cannot hardcode format literal (move format-specific logic into export plugins): ' +
              node.value,
          );
      }
    }
    for (const [key, value] of Object.entries(node))
      if (!['loc', 'extra', 'comments', 'tokens'].includes(key)) visit(value, node, key);
  }
  visit(tree);
  return failures;
}

async function inspect(directory: string): Promise<string[]> {
  const errors: string[] = [];
  for (const found of walkFiles(directory, {ext: ['.ts', '.tsx', '.mts', '.cts']})) {
    const file = portable(found);
    errors.push(
      ...checkModuleSource(file, await readFile(file, 'utf8')).map(
        (message) => file + ': ' + message,
      ),
    );
  }
  return errors;
}
if (ranDirectly(import.meta.url)) {
  // **引擎搬出 src 后由这里接管** ✓（§6.1 ✓）：import 纯度 / DOM 全局 / console 纪律对 engine 同样生效 ✓。
  const failures = [...(await inspect('src')), ...(await inspect('engine'))];
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
