import {parse} from '@babel/parser';
import {readFile, readdir} from 'node:fs/promises';
import {resolve, relative, dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {builtinModules} from 'node:module';
const pureRoots = ['src/core/model/', 'src/core/parse/', 'src/core/policy/'];
const htmlFormats = new Set([
  'src/core/export/htmlexporter.ts',
  'src/core/export/pdfexporter.ts',
  'src/core/export/docxexporter.ts',
  'src/core/export/outputcapabilities.ts',
  'src/core/render/htmlpaginator.ts',
  'src/core/platform/web/pdfdelivery.ts',
]);
const taskRoot = 'src/application/tasks/';
const exportRoot = 'src/application/exports/';
const syncRoot = 'src/application/sync/';
// **输入门限** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 只与用户交互、不与组件交互 ⇒⇒ 与同步层互不引用 ⇒⇒ ⇒⇒（总体设计 §4.3.1 ✓）
const inputRoot = 'src/application/input/';
// **共享的封闭词表** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 导出层可以用它 ✓ ⇒⇒ ⇒⇒
// **目标路径没有扩展名** ✓ ⇒⇒ 比较时不带 `.ts` ✓ ⇒⇒ ⇒⇒
const categoryRoot = 'src/application/messagecategories';
const sessionRoot = 'src/application/sessions/';
const workspaceRoot = 'src/application/workspace/';
// **工作台容器** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 只管状态与转换、不引 React、不碰 DOM ✓ ⇒⇒ ⇒④
const workbenchRoot = 'src/application/workbench/';
// **流程运行器** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 只管编排、不碰 DOM、不引 React ✓ ⇒⇒ ⇒④（工作台模型 §11 ✓）
const flowRoot = 'src/application/flows/';
// **草稿落盘器** ✓ ⇒⇒ 纯的 ✓ ⇒⇒ 只管排队与落盘、不碰 DOM、不引 React ✓ ⇒⇒ ⇒④（工作台模型 §13.1 ✓）
const draftRoot = 'src/application/drafts/';
/**
 * **命令层** ✓ ⇒⇒ 纯的 ⇒⇒ 命令 ＝ 入口 ＋ 步骤 ⇒⇒ 编排出 App 之后住这里 ⇒⇒ ⇒④（工作台模型 §15.1，`INV-WB-19`）
 *
 * **它可以引的比别的纯层多** ⇒⇒ 流程正文要同时用服务、会话、容器、落盘器、命令盒入口、文案 ⇒⇒
 * 所以它在应用层的最上面 ⇒⇒ **只有 App 引它** ⇒⇒ 反向一条都不许 ⇒⇒ ⇒④
 */
const commandRoot = 'src/application/commands/';
const commandImports = [
  commandRoot,
  flowRoot,
  workspaceRoot,
  sessionRoot,
  workbenchRoot,
  draftRoot,
  exportRoot,
];
const commandModules = ['src/application/messages', categoryRoot, 'src/application/notices'];
// **测量层的上半** ⇒⇒ 纯的 ⇒⇒ 版面读数的端口类型与"谁在定" ⇒⇒ 同步层的端口类型出自这里 ⇒⇒ ⇒④（测量层 §5）
const layoutRoot = 'src/application/layout/';
const applicationLayerRoot = 'src/application/';
/** 平台层：端口住在这儿 ✓ ⇒ ⇒ 它的 console 是**出口本身** ✓ ⇒ ⇒ 规则不管它 ✓。 */
const platformLayerRoot = 'src/core/platform/';
const cacheRoot = 'src/application/previewcache/';
/**
 * **契约是数据，不是层** ✓ ⇒ ⇒ 纯模块可以读 `docs/contracts/*.json` ✓
 * ⇒ ⇒ 两端读的是同一份事实 ✓ ⇒ ⇒ 某一层不必再抄一份 ✓ ⇒ ⇒ 抄的那份才是漂移的来源 ✓。
 */
const contractRoot = 'docs/contracts/';
function isContract(target: string) {
  return target.startsWith(contractRoot) && target.endsWith('.json');
}
const builtins = new Set(builtinModules.map((name) => name.replace(/^node:/, '')));
const hostGlobals = new Set(['process', 'Buffer', 'NodeJS', 'Bun', 'require']);
const domGlobals = new Set([
  'window',
  'document',
  'HTMLElement',
  'DOMParser',
  'localStorage',
  'indexedDB',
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
function portable(file: string) {
  return file.replaceAll('\\', '/');
}
export function checkModuleSource(file: string, source: string, root = process.cwd()): string[] {
  const failures: string[] = [],
    path = portable(relative(root, resolve(root, file))).toLowerCase(),
    corePure = pureRoots.some((p) => path.startsWith(p)),
    taskPure = path.startsWith(taskRoot),
    exportPure = path.startsWith(exportRoot),
    sessionPure = path.startsWith(sessionRoot),
    workspacePure = path.startsWith(workspaceRoot),
    cachePure = path.startsWith(cacheRoot),
    syncPure = path.startsWith(syncRoot),
    inputPure = path.startsWith(inputRoot),
    workbenchPure = path.startsWith(workbenchRoot),
    flowPure = path.startsWith(flowRoot),
    draftPure = path.startsWith(draftRoot),
    commandPure = path.startsWith(commandRoot),
    layoutPure = path.startsWith(layoutRoot),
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
      layoutPure,
    pure = corePure || applicationPure,
    applicationLayer = path.startsWith(applicationLayerRoot),
    platformLayer = path.startsWith(platformLayerRoot);
  const tree = parse(source, {
    sourceType: 'module',
    plugins: ['typescript', ...(file.endsWith('tsx') ? ['jsx' as const] : [])],
    createImportExpressions: true,
  });
  const htmlFormat = htmlFormats.has(path);
  function dependency(name: string, typeOnly = false) {
    // **只有 App 引命令层** ⇒⇒ 别的层引它 ⇒⇒ 层次就倒了 ⇒⇒ ⇒④（`INV-WB-19`）
    if (
      name.startsWith('.') &&
      !commandPure &&
      path !== 'src/app.tsx' &&
      portable(relative(root, resolve(root, dirname(file), name)))
        .toLowerCase()
        .startsWith(commandRoot)
    )
      failures.push('only the shell imports the command layer: ' + name);
    if (
      (name === 'file-type' || name.startsWith('file-type/')) &&
      !(path === 'src/core/export/documentassets.ts' && name === 'file-type')
    )
      failures.push('image signature library must stay inside the asset byte boundary: ' + name);
    if (
      (name === 'filenamify' || name.startsWith('filenamify/')) &&
      !(path === 'src/application/exports/exportfile.ts' && name === 'filenamify/browser')
    )
      failures.push('filename library must use the approved adapter browser entry: ' + name);
    if (
      (path.startsWith('src/core/export/') || path === 'src/core/render/htmlpaginator.ts') &&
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
    if (
      name.startsWith('@tauri-apps/') &&
      !['src/core/platform/tauri/', 'src/platform/tauri/'].some((p) => path.startsWith(p))
    )
      failures.push('native SDK must stay inside a platform adapter: ' + name);
    if (!pure) return;
    if (name.startsWith('.')) {
      const target = portable(relative(root, resolve(root, dirname(file), name))).toLowerCase();
      if (
        !isContract(target) &&
        !pureRoots.some((p) => target.startsWith(p)) &&
        !(
          workspacePure &&
          [workspaceRoot, sessionRoot, taskRoot, cacheRoot].some((p) => target.startsWith(p))
        ) &&
        !(sessionPure && (target.startsWith(sessionRoot) || target === cacheRoot + 'contracts')) &&
        !(
          cachePure &&
          (target.startsWith(cacheRoot) ||
            [
              'src/application/tasks/contracts',
              'src/application/tasks/previewidentity',
              'src/application/tasks/budget',
            ].includes(target))
        ) &&
        !(exportPure && (target.startsWith(exportRoot) || target === categoryRoot)) &&
        !(taskPure && target.startsWith(taskRoot)) &&
        // **同一纯层内可以互引** ⇒⇒ 与 task/export/session 同形 ⇒⇒ 跨层仍走白名单 ⇒⇒ ⇒④
        !(inputPure && target.startsWith(inputRoot)) &&
        // **工作台容器那一层也可以** ⇒⇒ 状态与机制都在那儿 ⇒⇒ 同形 ⇒⇒ ⇒④
        !(workbenchPure && target.startsWith(workbenchRoot)) &&
        // **流程运行器那一层也可以** ⇒⇒ 编排与端口都在那儿 ⇒⇒ 同形 ⇒⇒ ⇒④
        !(flowPure && target.startsWith(flowRoot)) &&
        // **草稿落盘器那一层也可以** ⇒⇒ 主人与端口都在那儿 ⇒⇒ 同形 ⇒⇒ ⇒④
        !(draftPure && target.startsWith(draftRoot)) &&
        // **命令层** ⇒⇒ 白名单比别的纯层宽 ⇒⇒ 但平台层、React、组件、展示层仍不许 ⇒⇒ ⇒④
        !(
          commandPure &&
          (commandImports.some((p) => target.startsWith(p)) || commandModules.includes(target))
        ) &&
        // **测量层同层可互引；同步层可引测量层**（端口类型的唯一出处）⇒⇒ 反向不行 ⇒⇒ ⇒④
        !((layoutPure || syncPure) && target.startsWith(layoutRoot))
      )
        failures.push('pure module cannot import ' + name);
    } else if (
      !allowed.has(name) &&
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
      }
      if (node.type === 'TSImportType' && 'argument' in node) {
        const name = literal(node.argument);
        if (name !== undefined) dependency(name, true);
      }
      if (node.type === 'ImportExpression' && 'source' in node) {
        const name = literal(node.source);
        if (name !== undefined) dependency(name);
        else if (pure || htmlFormat)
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
        if (name && (hostGlobals.has(name) || (pure && domGlobals.has(name))))
          failures.push('forbidden environment member: ' + name);
        if (pure && 'computed' in node && node.computed && literal(prop) === undefined)
          failures.push('pure module cannot read computed environment members');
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
          (applicationPure && domGlobals.has(String(node.name)))) &&
        !dataKey
      )
        failures.push('browser/core cannot use host global ' + String(node.name));
      // **平台层之外**都不直连 console / log_event ⇒ ⇒ 一律走消息端口 ✓（设计 §3.4 ✓）。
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
    }
    for (const [key, value] of Object.entries(node))
      if (!['loc', 'extra', 'comments', 'tokens'].includes(key)) visit(value, node, key);
  }
  visit(tree);
  return failures;
}

async function inspect(directory: string): Promise<string[]> {
  const errors: string[] = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const file = directory + '/' + entry.name;
    if (entry.isDirectory()) errors.push(...(await inspect(file)));
    else if (/\.(?:[cm]?ts|tsx)$/i.test(file))
      errors.push(
        ...checkModuleSource(file, await readFile(file, 'utf8')).map(
          (message) => file + ': ' + message,
        ),
      );
  }
  return errors;
}
if (import.meta.url === pathToFileURL(resolve(process.argv[1] || '')).href) {
  const failures = await inspect('src');
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
