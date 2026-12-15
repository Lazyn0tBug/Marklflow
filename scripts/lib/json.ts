import {readFile} from 'node:fs/promises';
import type {ZodType} from 'zod';

/**
 * **脚本层的 JSON 读取语义操作** ✓（[通用操作清单](../../docs/development/shared-operations-inventory-2026-12-15.md) P2-11 ✓）：
 * 读文件 + `JSON.parse` + **按 schema 收紧**一步到位 ✓ ⇒⇒ 取代各脚本的裸 `as` 断言 ✓（那是骗编译器不是校验 ✓）。
 *
 * **不归它管** ✓：无 schema 的裸读（比较、转存这类用途没有可收紧的形状 ✓，各脚本自留 ✓）。
 */
export async function readJson<T>(file: string, schema: ZodType<T>): Promise<T> {
  return schema.parse(JSON.parse(await readFile(file, 'utf8')));
}
