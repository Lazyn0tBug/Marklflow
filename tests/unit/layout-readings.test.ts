import {expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {
  READINGS,
  READING_SOURCE_KINDS,
  READING_SOURCES,
} from '../../src/application/layout/readings';
import contract from '../../docs/contracts/layout-readings.json';

/**
 * **测量层的上半**（测量层 §5，步骤 L1）⇒⇒ 端口类型的唯一出处 ⇒⇒ 读数清单的唯一出处是代码常量（契约 JSON 是对账基准 ✓）⇒⇒⇒④
 *
 * **两类检查互补** ⇒⇒ 下面"边界规则"那几条核的是**规则本身**（喂合成的源码串）⇒⇒
 * 真文件纯不纯由 `check:sync` 里的边界门禁逐文件检查 ⇒⇒⇒④
 */

it('the boundary rule keeps DOM, components and the sync layer out of the layout layer', () => {
  const file = 'src/application/layout/readings.ts';
  expect(
    checkModuleSource(file, "import type {PaneGeometry} from '@marklflow/engine/model'"),
  ).toEqual([]);
  expect(
    checkModuleSource(file, "import contract from '../../../docs/contracts/layout-readings.json'"),
  ).toEqual([]);
  expect(checkModuleSource(file, "import './other'")).toEqual([]);
  expect(checkModuleSource(file, 'document.body')).not.toEqual([]);
  expect(checkModuleSource(file, "import '../../components/editor/Editor'")).not.toEqual([]);
  expect(checkModuleSource(file, "import '../sync/viewSync'")).not.toEqual([]);
});

it('the boundary rule lets the sync layer take its port types from here, and nothing else from the application layer', () => {
  const file = 'src/application/sync/viewSync.ts';
  expect(checkModuleSource(file, "import type {PreviewBlock} from '../layout/readings'")).toEqual(
    [],
  );
  expect(checkModuleSource(file, "import '../input/inputGate'")).not.toEqual([]);
  expect(checkModuleSource(file, "import '../workbench/state'")).not.toEqual([]);
});

it('the boundary rule keeps the input gate away from the layout layer', () => {
  expect(
    checkModuleSource('src/application/input/inputGate.ts', "import '../layout/readings'"),
  ).not.toEqual([]);
});

/**
 * **三方对账**（工程最佳实践 §6：同一件事只写一处，还要有机制盯着差值）⇒⇒⇒④
 * ⇒⇒ 契约是唯一出处 ⇒⇒ 代码由它派生 ⇒⇒ 设计 §3 按 id 引用它 ⇒⇒ 来源的取值只收有读数在用的 ⇒⇒⇒④
 */
it('derives the code inventory from the contract', () => {
  // **常量与契约深相等** ✓（2026-12-19 起常量在代码 ✓，JSON 只当对账基准 ✓）⇒⇒ 改一边不改另一边 ⇒⇒ 红 ✓ ⇒⇒⇒④
  expect(READINGS).toEqual(contract.readings);
  expect([...READING_SOURCES.keys()]).toEqual(contract.readings.map((entry) => entry.id));
  expect(new Set(READINGS.map((entry) => entry.id)).size).toBe(READINGS.length);
});

it('uses every source kind by at least one reading, so no kind is declared ahead of its use', () => {
  const used = new Set(READINGS.map((entry) => entry.source));
  expect(READING_SOURCE_KINDS.filter((kind) => !used.has(kind))).toEqual([]);
});

it('matches the design inventory row by row: §3 lists exactly the contract ids, with the same item numbers', () => {
  const design = readFileSync(
    resolve(process.cwd(), 'docs/design/workbench-and-document-2026-12-20.md'),
    'utf8',
  );
  const section = design.slice(design.indexOf('## 3.'), design.indexOf('\n## 4.'));
  const rows = section
    .split('\n')
    .filter((line) => /^\|\s*[0-9][a-z]?\s*\|/.test(line))
    .map((line) => {
      const cells = line.split('|').map((cell) => cell.trim());
      return {item: cells[1], id: /`([a-z-]+)`/.exec(cells[2] ?? '')?.[1]};
    });
  expect(rows).toEqual(contract.readings.map((entry) => ({item: entry.item, id: entry.id})));
});
