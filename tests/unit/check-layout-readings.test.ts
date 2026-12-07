import {expect, it} from 'vitest';
import {checkLayoutReadings} from '../../scripts/check-layout-readings';

/**
 * **上层不许自己量版面**（测量层 §6 L4，`INV-WB-10`）⇒⇒ 这里核的是**规则本身**（喂合成的源码串）⇒⇒
 * 真文件由 `bun run check:layout-readings`（在 `lint` 里）逐文件核，打开时违规数为 0 ⇒⇒ ⇒④
 */

it('rejects measuring in the shell, the application layer and the workbench hooks', () => {
  const measuring = [
    'el.getBoundingClientRect().top',
    'el.getClientRects()',
    'const w = el.offsetWidth;',
    'const h = view.clientHeight;',
    'const top = view.scrollTop;',
    'editor.scrollLeft = 10;',
    'document.elementFromPoint(1, 2)',
  ];
  for (const path of [
    'src/App.tsx',
    'src/application/sync/viewSync.ts',
    'src/presentation/workbench/usePositionEvents.ts',
  ])
    for (const line of measuring)
      expect(checkLayoutReadings(path, line), path + ' ' + line).not.toEqual([]);
});

it('lets the shell read through the ports: method calls are not property reads', () => {
  expect(
    checkLayoutReadings('src/App.tsx', 'const top = previewHandleRef.current?.scrollTop();'),
  ).toEqual([]);
  expect(checkLayoutReadings('src/App.tsx', 'handle.scrollLeft ()')).toEqual([]);
  expect(checkLayoutReadings('src/App.tsx', 'readings.blockAtTop();')).toEqual([]);
});

it('ignores comments that name these APIs while explaining the rule', () => {
  const source = [
    '/** App 不读预览的 scrollTop ⇒⇒ 不调 getBoundingClientRect */',
    'const ok = 1; // 原来这里读 el.offsetWidth',
  ].join('\n');
  expect(checkLayoutReadings('src/App.tsx', source)).toEqual([]);
});

it('leaves the measuring layer and components that place their own overlays alone', () => {
  const line = 'const box = el.getBoundingClientRect(); el.scrollTop = 0;';
  expect(checkLayoutReadings('src/core/platform/web/layout/previewBlocks.ts', line)).toEqual([]);
  expect(checkLayoutReadings('src/components/editor/Editor.tsx', line)).toEqual([]);
  expect(checkLayoutReadings('src/components/toolbar/WorkbenchToolbar.tsx', line)).toEqual([]);
});

it('reports the line and the reason', () => {
  const [failure] = checkLayoutReadings('src/App.tsx', 'const a = 1;\nconst t = view.scrollTop;');
  expect(failure).toContain('src/App.tsx:2');
  expect(failure).toContain('INV-WB-10');
});
