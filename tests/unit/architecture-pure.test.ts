// @vitest-environment node
import {it, expect} from 'vitest';
import {
  analyzeMarkdown,
  extractOutline,
  mathExpressions,
} from '@marklflow/engine/src/parse/markdown';
import {documentSchema} from '@marklflow/engine/src/model/documentSchema';
import {inspectStoredCollection} from '@marklflow/engine/src/model/documentRepository';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
it('imports model/parser without a DOM and preserves serializable source ranges', () => {
  expect(typeof globalThis.window).toBe('undefined');
  const md = '# 中文🧪\r\n\r\n$a+b$\r\n';
  const result = analyzeMarkdown(md);
  expect(result.blocks[0]?.sourceRange.start.offset).toBe(0);
  expect(
    md.slice(result.blocks[1]!.sourceRange.start.offset, result.blocks[1]!.sourceRange.end.offset),
  ).toBe('$a+b$');
  expect(structuredClone(result)).toEqual(result);
  expect(extractOutline(md)[0]?.line).toBe(1);
  expect(mathExpressions(md)).toEqual([{value: 'a+b', display: false}]);
  expect(documentSchema.safeParse({}).success).toBe(false);
  expect(inspectStoredCollection({storageVersion: 99, documents: []})).toMatchObject({
    format: 'invalid',
  });
});
it('rejects layer violations including re-exports and computed imports', () => {
  for (const source of [
    "import '../render/htmlPolicy'",
    "export * from '../platform/crypto'",
    "import x from 'dompurify'",
    'import(name)',
  ]) {
    expect(checkModuleSource('engine/src/parse/bad.ts', source).length).toBeGreaterThan(0);
  }
  expect(
    checkModuleSource('src/App.tsx', "import fs from 'node:fs'; process.exit();").length,
  ).toBeGreaterThan(0);
  expect(
    checkModuleSource(
      'engine/src/model/good.ts',
      "import {z} from 'zod'; import type {DocumentRecord} from './document';",
    ),
  ).toEqual([]);
});
it('lets a pure module read a shared contract and still refuses anything else under docs', () => {
  // **契约是数据，不是层** ✓ ⇒⇒ 两端读的是同一份事实 ✓ ⇒⇒ 纯模块可以读它 ✓。
  expect(
    checkModuleSource(
      'engine/src/model/good.ts',
      "import contract from '../../../docs/contracts/file-read.json'",
    ),
  ).toEqual([]);
  expect(
    checkModuleSource(
      'src/application/tasks/good.ts',
      "import budget from '../../../docs/contracts/architecture-runtime-budget.json'",
    ),
  ).toEqual([]);
  // **放行的只是契约** ✓ ⇒⇒ docs 下的别的东西仍然越界 ✓ ⇒⇒ 这条豁免不是个洞 ✓。
  expect(
    checkModuleSource(
      'engine/src/model/bad.ts',
      "import x from '../../../docs/design/local-document-support-2026-11-05.md'",
    ).length,
  ).toBeGreaterThan(0);
  expect(
    checkModuleSource(
      'engine/src/model/bad.ts',
      "import x from '../../../docs/contracts/notes.txt'",
    ).length,
  ).toBeGreaterThan(0);
});
