import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {expect, it} from 'vitest';
import {PAPER_SIZES, PAPER_SIZE_NAMES, paperCssSize} from '@marklflow/engine/model';

/**
 * 纸张尺寸跨端直接对账（无 JSON 契约中间层，INV-PAPER-1）：
 * 直接解析 `src-tauri/src/paper.rs` 的 `size_mm` 分支，确保引擎常量与原生侧逐项一致。
 */

function parseRustPaperSizes(source: string): Record<string, {widthMm: number; heightMm: number}> {
  const sizes: Record<string, {widthMm: number; heightMm: number}> = {};
  const pattern =
    /"([A-Z0-9]+)"\s*=>\s*Some\(PaperSize\s*\{\s*width_mm:\s*([\d.]+),\s*height_mm:\s*([\d.]+),?\s*\}\)/g;
  for (const match of source.matchAll(pattern)) {
    sizes[match[1]!] = {widthMm: Number(match[2]), heightMm: Number(match[3])};
  }
  return sizes;
}

it('INV-PAPER-1 keeps engine PAPER_SIZES directly aligned with native Rust paper.rs', () => {
  const rustSource = readFileSync(resolve(process.cwd(), 'src-tauri/src/paper.rs'), 'utf8');
  const rustSizes = parseRustPaperSizes(rustSource);

  expect(PAPER_SIZES).toEqual(rustSizes);
  expect([...PAPER_SIZE_NAMES].sort()).toEqual(Object.keys(rustSizes).sort());
  expect(paperCssSize('A4')).toEqual({width: '210mm', height: '297mm'});
  expect(paperCssSize('A3')).toEqual({width: '297mm', height: '420mm'});
  expect(paperCssSize('B5')).toEqual({width: '176mm', height: '250mm'});
});
