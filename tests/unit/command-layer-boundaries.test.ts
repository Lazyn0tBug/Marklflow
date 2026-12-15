import {expect, it} from 'vitest';
import {checkModuleSource} from '../../scripts/check-module-boundaries';

/**
 * **命令层的边界**（工作台模型 §15.1，`INV-WB-19`）⇒⇒ 喂合成的源码串核规则本身 ⇒⇒ 真文件由 `lint` 逐个核 ⇒⇒⇒④
 */
const commands = 'src/application/commands/writeBackCommands.ts';

it('命令层可以引流程层、工作区、会话、容器、落盘器、导出、文案', () => {
  for (const name of [
    '../flows/flowEntry',
    '../workspace/syncFeedback',
    '../sessions/documentSessions',
    '../workbench/store',
    '../drafts/draftPersister',
    '../exports/exportFile',
    '../messages',
    '../notices',
    '../messageCategories',
    './ports',
    '@marklflow/engine/src/model/document',
  ])
    expect(checkModuleSource(commands, `import {x} from '${name}';`), name).toEqual([]);
});

it('命令层不许引平台层、React、组件、展示层', () => {
  for (const name of [
    '../../core/platform/failures',
    'react',
    '../../components/workspace/ConflictDialog',
    '../../presentation/workbench/useInputGate',
  ])
    expect(checkModuleSource(commands, `import {x} from '${name}';`), name).not.toEqual([]);
});

it('只有 App 引命令层', () => {
  expect(
    checkModuleSource(
      'src/App.tsx',
      "import {createCommands} from './application/commands/commands';",
    ),
  ).toEqual([]);
  for (const [file, name] of [
    ['src/application/workspace/closeTab.ts', '../commands/commands'],
    ['src/components/header/SaveSplitButton.tsx', '../../application/commands/commands'],
    ['src/presentation/workbench/usePositionSync.ts', '../../application/commands/ports'],
  ])
    expect(checkModuleSource(file!, `import {x} from '${name}';`), file).not.toEqual([]);
});
