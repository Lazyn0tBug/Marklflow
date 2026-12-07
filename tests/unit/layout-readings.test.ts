import {expect, it} from 'vitest';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {READING_SOURCES, type ReadingId} from '../../src/application/layout/readings';

/**
 * **测量层的上半**（测量层 §5，步骤 L1）⇒⇒ 纯 ⇒⇒ 端口类型的唯一出处 ⇒⇒ 每条读数登记了"谁在定" ⇒⇒ ⇒④
 */

it('is pure: no DOM, no components, no sync layer', () => {
  const file = 'src/application/layout/readings.ts';
  expect(
    checkModuleSource(file, "import type {PaneGeometry} from '../../core/model/paneSplit'"),
  ).toEqual([]);
  expect(checkModuleSource(file, "import './other'")).toEqual([]);
  expect(checkModuleSource(file, 'document.body')).not.toEqual([]);
  expect(checkModuleSource(file, "import '../../components/editor/Editor'")).not.toEqual([]);
  expect(checkModuleSource(file, "import '../sync/viewSync'")).not.toEqual([]);
});

it('lets the sync layer take its port types from here, and nothing else from the application layer', () => {
  const file = 'src/application/sync/viewSync.ts';
  expect(checkModuleSource(file, "import type {PreviewBlock} from '../layout/readings'")).toEqual(
    [],
  );
  expect(checkModuleSource(file, "import '../input/inputGate'")).not.toEqual([]);
  expect(checkModuleSource(file, "import '../workbench/state'")).not.toEqual([]);
});

it('keeps the input gate away from the layout layer', () => {
  expect(
    checkModuleSource('src/application/input/inputGate.ts', "import '../layout/readings'"),
  ).not.toEqual([]);
});

it('registers who decides every reading in the inventory', () => {
  const inventory: readonly ReadingId[] = [
    'editor-lines',
    'preview-blocks',
    'pane-geometry',
    'print-paper',
    'screen-pages',
    'ink-center',
    'rendered-pixels',
  ];
  expect(Object.keys(READING_SOURCES).sort()).toEqual([...inventory].sort());
});
