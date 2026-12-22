import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {expect, it} from 'vitest';
import fixture from '../fixtures/file-read-cases.json';
import {readSourceFile} from '@/src/platform/web/sourceImport';
import {FileFailure} from '@/src/platform/fileFailure';
import {IMPORT_BYTE_LIMIT, NATIVE_WRITE_BYTE_LIMIT} from '@/src/application/limits';

/**
 * 跨端文件读取行为与字节上限对账（无 JSON 契约中间层）：
 * - 共享 UTF-8 / BOM 边界样本放在 `tests/fixtures/file-read-cases.json`，Web 与 Rust 测试同读；
 * - 字节上限直接比对 TS `limits.ts` 与 Rust `src-tauri/src/files/mod.rs` 常量。
 */

interface ReadCase {
  id: string;
  bytes: string;
  expect: {kind: 'text'; text: string} | {kind: 'code'; code: string};
}
const cases = (fixture as {cases: ReadCase[]}).cases;
const bytesOf = (hex: string) =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));

function parseRustByteConst(source: string, name: string): number {
  const match = new RegExp(`pub\\s+const\\s+${name}\\s*:\\s*\\w+\\s*=\\s*([^;]+);`).exec(source);
  if (!match?.[1]) throw new Error(`Missing Rust constant ${name} in src-tauri/src/files/mod.rs`);
  return match[1]
    .split('*')
    .map((part) => Number(part.trim().replace(/_/g, '')))
    .reduce((acc, value) => acc * value, 1);
}

it('gives the same result as the native side for the same bytes', async () => {
  expect(cases.length).toBeGreaterThan(0);
  for (const testCase of cases) {
    const file = new File([bytesOf(testCase.bytes)], 'sample.md');
    if (testCase.expect.kind === 'text') {
      expect(await readSourceFile(file), testCase.id).toBe(testCase.expect.text);
    } else {
      const error = await readSourceFile(file).catch((failure) => failure);
      expect(error, testCase.id).toBeInstanceOf(FileFailure);
      expect((error as FileFailure).code, testCase.id).toBe(testCase.expect.code);
    }
  }
});

it('keeps app byte limits directly aligned with native Rust constants', () => {
  const rustFilesMod = readFileSync(resolve(process.cwd(), 'src-tauri/src/files/mod.rs'), 'utf8');
  const rustReadLimit = parseRustByteConst(rustFilesMod, 'READ_LIMIT');
  const rustWriteLimit = parseRustByteConst(rustFilesMod, 'WRITE_LIMIT');
  const rustResourceReadLimit = parseRustByteConst(rustFilesMod, 'RESOURCE_READ_LIMIT');

  expect(IMPORT_BYTE_LIMIT).toBe(rustReadLimit);
  expect(NATIVE_WRITE_BYTE_LIMIT).toBe(rustWriteLimit);
  expect(rustResourceReadLimit).toBe(10 * 1024 * 1024);
});
