import {expect, it} from 'vitest';
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {
  READINGS,
  READING_SOURCE_KINDS,
  READING_SOURCES,
} from '../../src/application/layout/readings';

/**
 * 测量层读数清单与边界校验（无 JSON 契约中间层）：
 * `src/application/layout/readings.ts` 为读数清单唯一事实源。
 */

it('the boundary rule keeps DOM, docs, components and the sync layer out of the layout layer', () => {
  const file = 'src/application/layout/readings.ts';
  expect(
    checkModuleSource(file, "import type {PaneGeometry} from '@marklflow/engine/model'"),
  ).toEqual([]);
  expect(checkModuleSource(file, "import './other'")).toEqual([]);
  expect(
    checkModuleSource(file, "import contract from '../../../docs/contracts/layout-readings.json'"),
  ).not.toEqual([]);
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

it('keeps READINGS, READING_SOURCES, and implementation file paths consistent', () => {
  expect(READINGS.length).toBeGreaterThan(0);
  expect([...READING_SOURCES.keys()]).toEqual(READINGS.map((entry) => entry.id));
  expect(new Set(READINGS.map((entry) => entry.id)).size).toBe(READINGS.length);
  for (const entry of READINGS) {
    expect(READING_SOURCES.get(entry.id)).toBe(entry.source);
    expect(entry.implementation.length, entry.id).toBeGreaterThan(0);
    for (const implPath of entry.implementation) {
      expect(existsSync(resolve(process.cwd(), implPath)), `${entry.id}: ${implPath}`).toBe(true);
    }
  }
});

it('uses every source kind by at least one reading, so no kind is declared ahead of its use', () => {
  const used = new Set(READINGS.map((entry) => entry.source));
  expect(READING_SOURCE_KINDS.filter((kind) => !used.has(kind))).toEqual([]);
});

it('matches the design inventory row by row: §3 lists exactly the READINGS ids, with the same item numbers', () => {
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
  expect(rows).toEqual(READINGS.map((entry) => ({item: entry.item, id: entry.id})));
});
