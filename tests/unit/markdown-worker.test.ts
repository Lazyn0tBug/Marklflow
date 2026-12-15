// @vitest-environment node
import {it, expect} from 'vitest';
import {
  summarizeMarkdown,
  validateMarkdownSummary,
} from '@marklflow/engine/src/parse/markdownSummary';
import {runMarkdownWorkerTask} from '../../src/application/tasks/markdownWorkerTask';
import {validateMarkdownWorkerArtifact} from '../../src/application/workspace/markdownPreviewValidation';
import {previewRequest, request} from './task-fixtures';
import type {ExecutorMessage} from '../../src/application/tasks/contracts';
const command = () => {
  const r = request();
  return {
    protocolVersion: 1,
    type: 'start',
    request: r,
    execution: {executorId: 'worker', executorGeneration: 1, task: r.identity},
  };
};
it('produces original-source BOM/CRLF/Unicode ranges and outlines from one parse', () => {
  const source = '\ufeff# 中文 🧪\r\n\r\nparagraph $x$\r\n\r\n```ts\r\ncode\r\n```',
    result = summarizeMarkdown(source);
  expect(validateMarkdownSummary(result, source)).toEqual(result);
  expect(result.blocks[0]?.sourceRange.start).toEqual({line: 1, column: 2, offset: 1});
  expect(result.blocks[1]?.sourceRange.start.offset).toBe(source.indexOf('paragraph'));
  expect(
    source.slice(
      result.blocks[2]!.sourceRange.start.offset,
      result.blocks[2]!.sourceRange.end.offset,
    ),
  ).toBe('```ts\r\ncode\r\n```');
  expect(result.outline[0]).toMatchObject({text: '中文 🧪', line: 1});
  expect(() => summarizeMarkdown(source, 1)).toThrow('node limit');
});
it('runs the exact minimal protocol and validates its complete source map without a main-thread reparse', () => {
  const messages: ExecutorMessage[] = [],
    input = command();
  runMarkdownWorkerTask(input, (m) => messages.push(m));
  expect(messages.map((m) => m.type)).toEqual(['start', 'result']);
  const result = messages[1];
  if (result?.type !== 'result') throw new Error('Expected result');
  expect(result.execution).toEqual(input.execution);
  expect(() =>
    validateMarkdownWorkerArtifact(previewRequest(input.request, 'foreground'), result.artifact),
  ).not.toThrow();
  expect(result.artifact.sourceMap[0]?.nodeId).toBe('node-heading-0-6');
});
it('returns attributable input errors for invalid hashes, instance/task identity mismatch and unsupported kinds', () => {
  for (const input of [
    (() => {
      const c = command();
      return {
        ...c,
        request: {...c.request, cacheKey: {...c.request.cacheKey, mdHash: '0'.repeat(64)}},
      };
    })(),
    (() => {
      const c = command();
      return {...c, execution: {...c.execution, task: {...c.execution.task, taskId: 'other'}}};
    })(),
    (() => {
      const c = command(),
        r = request('task-1', 'A', 'preview.a4');
      return {...c, request: {...r, kind: 'invalid'}};
    })(),
  ]) {
    const messages: ExecutorMessage[] = [];
    runMarkdownWorkerTask(input, (m) => messages.push(m));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({type: 'error', code: 'input'});
  }
  const messages: ExecutorMessage[] = [];
  runMarkdownWorkerTask({}, (m) => messages.push(m));
  expect(messages).toEqual([]);
});
it('rejects modified positions, node identities and artifact/source-map mismatches', () => {
  const source = '# Test',
    summary = summarizeMarkdown(source);
  const altered = structuredClone(summary);
  altered.blocks[0]!.sourceRange.end.column++;
  expect(() => validateMarkdownSummary(altered, source)).toThrow();
  const identity = structuredClone(summary);
  identity.blocks[0]!.nodeId = 'bad';
  expect(() => validateMarkdownSummary(identity, source)).toThrow();
  const messages: ExecutorMessage[] = [];
  runMarkdownWorkerTask(command(), (m) => messages.push(m));
  const result = messages[1];
  if (result?.type !== 'result') throw new Error('Expected result');
  result.artifact.sourceMap = [];
  expect(() =>
    validateMarkdownWorkerArtifact(previewRequest(request(), 'foreground'), result.artifact),
  ).toThrow('mapping mismatch');
});
it('handles empty source and CR-only line breaks without normalizing offsets', () => {
  expect(validateMarkdownSummary(summarizeMarkdown(''), '')).toMatchObject({
    blocks: [],
    outline: [],
  });
  const text = '# A\r\rB';
  expect(
    validateMarkdownSummary(summarizeMarkdown(text), text).blocks[1]?.sourceRange.start,
  ).toEqual({line: 3, column: 1, offset: 5});
});

it('rejects a truncated parse summary even when its JSON envelope is valid', () => {
  expect(() =>
    validateMarkdownSummary({schemaVersion: 1, blocks: [], outline: []}, '# Test'),
  ).toThrow('coverage');
});

it('rejects missing or duplicate outline entries for parsed headings', () => {
  const result = summarizeMarkdown('# Test');
  expect(() => validateMarkdownSummary({...result, outline: []}, '# Test')).toThrow('outline');
  expect(() =>
    validateMarkdownSummary({...result, outline: [...result.outline, ...result.outline]}, '# Test'),
  ).toThrow('outline');
});

it('uses the same original-source parse contract for A4 compute tasks', () => {
  const c = command(),
    r = request('task-1', 'A', 'preview.a4'),
    messages: ExecutorMessage[] = [];
  runMarkdownWorkerTask({...c, request: r}, (value) => messages.push(value));
  expect(messages.map((value) => value.type)).toEqual(['start', 'result']);
  const result = messages[1];
  if (result?.type !== 'result') throw new Error('Expected result');
  expect(() =>
    validateMarkdownWorkerArtifact(previewRequest(r, 'foreground'), result.artifact),
  ).not.toThrow();
});
