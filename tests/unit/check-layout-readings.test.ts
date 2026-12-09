import {readFileSync} from 'node:fs';
import {expect, it} from 'vitest';
import {checkAppShape, checkLayoutReadings, domMethods} from '../../scripts/check-layout-readings';

/**
 * **上层不许自己量版面**（测量层 §6 L4，`INV-WB-10`）⇒⇒ 这里核的是**规则本身**（喂合成的源码串）⇒⇒
 * 真文件由 `bun run check:layout-readings`（在 `lint` 里）逐文件核，打开时违规数为 0 ⇒⇒ ⇒④
 */

const governedPaths = [
  'src/App.tsx',
  'src/application/sync/viewSync.ts',
  'src/presentation/workbench/usePositionEvents.ts',
];

it('rejects measuring in the shell, the application layer and the workbench hooks', () => {
  const measuring = [
    'el.getBoundingClientRect().top',
    'el.getClientRects()',
    'el.getBoxQuads()',
    'const w = getComputedStyle(el).width;',
    'const w = el.offsetWidth;',
    'const p = el.offsetParent;',
    'const h = view.clientHeight;',
    'const top = view.scrollTop;',
    'editor.scrollLeft = 10;',
    'const y = window.scrollY;',
    'const w = window.innerWidth;',
    'const z = window.visualViewport;',
    'const w = entry.contentRect.width;',
    'const r = entry.boundingClientRect;',
    'document.elementFromPoint(1, 2)',
  ];
  for (const path of governedPaths)
    for (const line of measuring)
      expect(checkLayoutReadings(path, line), path + ' ' + line).not.toEqual([]);
});

it('rejects writing scroll positions through DOM methods, in any form', () => {
  for (const line of [
    'preview.scrollTo({top: 10});',
    'preview.scrollTo?.(0, 10);',
    'preview.scrollBy(0, 10);',
    'heading.scrollIntoView();',
    'const go = preview.scrollTo;',
  ])
    expect(checkLayoutReadings('src/App.tsx', line), line).not.toEqual([]);
});

it('catches the side doors: destructuring and bracket access', () => {
  expect(checkLayoutReadings('src/App.tsx', 'const {offsetWidth} = el;')).not.toEqual([]);
  expect(checkLayoutReadings('src/App.tsx', "const top = el['scrollTop'];")).not.toEqual([]);
});

it('lets the shell read through the ports: call forms of property names are port methods', () => {
  for (const line of [
    'const top = previewHandleRef.current?.scrollTop();',
    'handle.scrollLeft ()',
    'handle.scrollLeft?.()',
    'readings.blockAtTop();',
    'const left = position.editorScrollLeft;',
  ])
    expect(checkLayoutReadings('src/App.tsx', line), line).toEqual([]);
});

it('keeps port method names apart from DOM methods, so a call form is never ambiguous', () => {
  const source = readFileSync(process.cwd() + '/src/application/layout/readings.ts', 'utf8'),
    portMethods = [...source.matchAll(/^\s+(\w+)\(/gm)]
      .map((match) => match[1])
      .filter((name): name is string => name !== undefined),
    banned = new Set(domMethods.flatMap((group) => group.names));
  expect(portMethods).toContain('scrollTop');
  expect(portMethods.filter((name) => banned.has(name))).toEqual([]);
});

it('ignores comments that name these APIs while explaining the rule', () => {
  const source = [
    '/** App 不读预览的 scrollTop ⇒⇒ 不调 getBoundingClientRect、scrollTo */',
    'const ok = 1; // 原来这里读 el.offsetWidth',
  ].join('\n');
  expect(checkLayoutReadings('src/App.tsx', source)).toEqual([]);
});

it('leaves the measuring layer and components that place their own overlays alone', () => {
  const line = 'const box = el.getBoundingClientRect(); el.scrollTop = 0; el.scrollTo(0, 0);';
  expect(checkLayoutReadings('src/core/platform/web/layout/previewBlocks.ts', line)).toEqual([]);
  expect(checkLayoutReadings('src/components/editor/Editor.tsx', line)).toEqual([]);
  expect(checkLayoutReadings('src/components/toolbar/WorkbenchToolbar.tsx', line)).toEqual([]);
});

it('reports the line and the reason', () => {
  const [failure] = checkLayoutReadings('src/App.tsx', 'const a = 1;\nconst t = view.scrollTop;');
  expect(failure).toContain('src/App.tsx:2');
  expect(failure).toContain('INV-WB-10');
});

/**
 * **App 的形状**（工作台模型 §14.3）⇒⇒ 状态与 ref 的名字都要在名单里 ⇒⇒ ⇒④
 */
it('App 的状态与 ref 只许名单里的名字', () => {
  expect(
    checkAppShape('src/App.tsx', "const [actionError, setActionError] = useState('');"),
  ).toEqual([]);
  expect(
    checkAppShape(
      'src/App.tsx',
      'const runtime = useRef(new WorkbenchPreviewRuntime(sessions)).current;',
    ),
  ).toEqual([]);
  // **运行时不再是状态** ⇒⇒ 它是协作对象 ⇒⇒
  expect(checkAppShape('src/App.tsx', 'const [runtime, setRuntime] = useState(null);')).not.toEqual(
    [],
  );
  // **端口的当前那一份没有了** ⇒⇒ 派生自容器、调用时读 ⇒⇒
  expect(checkAppShape('src/App.tsx', 'const diskPorts = useRef(webDiskPorts);')).not.toEqual([]);
  // **别的文件不管** ⇒⇒
  expect(checkAppShape('src/components/Foo.tsx', 'const [x, setX] = useState(0);')).toEqual([]);
});
