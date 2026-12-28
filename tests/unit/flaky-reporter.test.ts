// @vitest-environment node
import {expect, it} from 'vitest';
import type {Suite} from '@playwright/test/reporter';
import {flakyCases} from '../e2e/flaky-reporter';

function fakeTest(outcome: string, results: {status: string; error?: {message: string}}[]) {
  return {
    outcome: () => outcome,
    results,
    titlePath: () => ['', 'chromium', 'workbench.spec.ts', 'restores the tab'],
    location: {file: '/repo/tests/e2e/workbench.spec.ts', line: 42},
  };
}

it('lists only the tests that passed on retry, with the first failure', () => {
  const suite = {
    allTests: () => [
      fakeTest('expected', [{status: 'passed'}]),
      fakeTest('flaky', [
        {status: 'failed', error: {message: '\nexpect(received).toBe(expected)\nmore'}},
        {status: 'passed'},
      ]),
      fakeTest('unexpected', [{status: 'failed'}, {status: 'failed'}]),
    ],
  } as unknown as Suite;
  expect(flakyCases(suite, '/repo')).toEqual([
    {
      title: 'workbench.spec.ts › restores the tab',
      file: 'tests/e2e/workbench.spec.ts',
      line: 42,
      firstError: 'expect(received).toBe(expected)',
    },
  ]);
});
