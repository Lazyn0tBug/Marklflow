// @vitest-environment node
import {expect, it} from 'vitest';
import {resolveSteps, summaryMarkdown, summaryText} from '../../scripts/run-lane';
import {LANES} from '../../scripts/lanes';

it('expands a lane into its steps in order', () => {
  expect(resolveSteps(['native']).steps).toEqual([...LANES.native.steps]);
});

it('runs a step shared by two lanes only once', () => {
  const {steps} = resolveSteps(['static', 'native']);
  expect(steps.filter((step) => step === 'format:check:rust')).toHaveLength(1);
});

it('reports names it does not know', () => {
  expect(resolveSteps(['static', 'nope']).unknown).toEqual(['nope']);
});

it('names every failed step in the verdict, not only the first', () => {
  const results = [
    {step: 'format:check:rust', ok: false, seconds: 1},
    {step: 'test:rust', ok: true, seconds: 2},
    {step: 'clippy:rust', ok: false, seconds: 3},
  ];
  expect(summaryText('native', results)).toContain('2 步失败 —— format:check:rust, clippy:rust');
  const markdown = summaryMarkdown('native', results);
  expect(markdown).toContain('2 步失败');
  expect(markdown).toContain('| ❌ | `clippy:rust` |');
});
