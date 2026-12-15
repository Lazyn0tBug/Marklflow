import {readFile} from 'node:fs/promises';
import {z} from 'zod';
import {compareBaselines} from './architecture-baseline-contract';
import {readJson} from './lib/json';
const current = process.argv[2];
if (!current) throw new Error('Usage: bun run check:architecture-baseline <measurement.json>');
// 裸读留给比较用途（无 schema 可收紧 ✓）；带 schema 的收编进 readJson ✓（清单 P2-11 ✓）。
const read = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, 'utf8'));
const budget = await readJson(
  'docs/contracts/architecture-runtime-budget.json',
  z.object({regression: z.unknown()}),
);
const results = compareBaselines(
  await read('docs/acceptance/architecture-a0-baseline.json'),
  await read(current),
  budget.regression,
);
console.log(JSON.stringify(results, null, 2));
if (results.some((row) => row.checks.some((check) => !check.passed))) process.exitCode = 1;
