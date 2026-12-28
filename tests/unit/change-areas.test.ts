// @vitest-environment node
import {expect, it} from 'vitest';
import {classifyChanges, lanesFor} from '../../scripts/lib/changes';

it('runs only the static and unit lanes for docs and unit tests', () => {
  const areas = classifyChanges(['docs/ci.md', 'CHANGELOG.md', 'tests/unit/view-sync.test.ts']);
  expect(areas).toMatchObject({rust: false, e2e: false});
  expect(lanesFor(areas, {e2e: true})).toEqual(['static', 'unit']);
});

it('adds the native lanes for Rust and the web lanes for the front end', () => {
  expect(classifyChanges(['src-tauri/src/lib.rs'])).toMatchObject({rust: true, e2e: false});
  expect(classifyChanges(['src/App.tsx'])).toMatchObject({rust: false, e2e: true});
  expect(classifyChanges(['engine/src/index.ts', 'tests/e2e/workbench.spec.ts'])).toMatchObject({
    e2e: true,
  });
  expect(lanesFor(classifyChanges(['src-tauri/Cargo.toml', 'src/App.tsx']), {e2e: false})).toEqual([
    'static',
    'unit',
    'build',
    'native',
    'windows',
  ]);
});

it('runs everything when the workflow, the gate list or dependencies change', () => {
  for (const file of ['.github/workflows/ci.yml', 'package.json', 'bun.lock', 'scripts/lanes.ts'])
    expect(classifyChanges([file])).toMatchObject({rust: true, e2e: true});
});

it('runs everything for a path it does not recognise', () => {
  const areas = classifyChanges(['docs/ci.md', 'somewhere/new.txt']);
  expect(areas).toMatchObject({rust: true, e2e: true});
  expect(areas.reasons.join()).toContain('somewhere/new.txt');
});

it('keeps the end-to-end lane out unless asked for', () => {
  expect(lanesFor(classifyChanges(['src/App.tsx']), {e2e: false})).toEqual([
    'static',
    'unit',
    'build',
  ]);
  expect(lanesFor(classifyChanges(['src/App.tsx']), {e2e: true})).toEqual([
    'static',
    'unit',
    'build',
    'e2e',
  ]);
});
