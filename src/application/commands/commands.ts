import {createCloseCommands, type CloseCommandDeps, type CloseCommands} from './closeCommands';
import {createOpenCommands, type OpenCommandDeps, type OpenCommands} from './openCommands';
import {
  createWriteBackCommands,
  type WriteBackCommandDeps,
  type WriteBackCommands,
} from './writeBackCommands';

/**
 * **命令层** ⇒⇒ 命令 ＝ 入口 ＋ 步骤 ⇒⇒ 编排出 App 之后住这里 ⇒⇒ ⇒④（工作台模型 §15）
 *
 * **模型** ⇒⇒ 一个普通函数一次建好 ⇒⇒ 收协作对象、`runFlow` 与端口 ⇒⇒ 交出入口与可复用的步骤 ⇒⇒ ⇒④
 * ⇒⇒ 入口在命令层里调 `runFlow` ⇒⇒ App 只把入口接到按钮、快捷键、菜单 ⇒⇒ ⇒④
 * ⇒⇒ 族与族之间共享步骤在这里接起来 ⇒⇒ 不经 App：另存为成功后"打开进工作台"⇒⇒
 * 关闭要"写回这一份" ⇒⇒ 删掉当前那一份后"切到某文档" ⇒⇒ ⇒④
 *
 * **必须成立** ⇒⇒ 不引平台层、React、组件、展示层；只有 App 引它（`INV-WB-19`，边界脚本）⇒⇒
 * 入口不读渲染期的值 ⇒⇒ 当前文档、运行环境、是否忙都在调用或开始时读（`INV-WB-20`）⇒⇒ ⇒④
 *
 * **三族都在** ⇒⇒ U14a 写回族 ✓ ⇒⇒ U14b 打开与导入 ✓ ⇒⇒ U14c 关闭、删除、落盘 ✓（§15.7）⇒⇒ ⇒④
 */
export interface CommandDeps
  extends
    Omit<WriteBackCommandDeps, 'openIntoWorkbench'>,
    OpenCommandDeps,
    Omit<CloseCommandDeps, 'writeBackDocument' | 'selectDocument'> {}

export type Commands = WriteBackCommands & OpenCommands & CloseCommands;

export function createCommands(deps: CommandDeps): Commands {
  const open = createOpenCommands(deps);
  const writeBack = createWriteBackCommands({...deps, openIntoWorkbench: open.openIntoWorkbench});
  const close = createCloseCommands({
    ...deps,
    writeBackDocument: writeBack.writeBackDocument,
    selectDocument: open.selectDocument,
  });
  return {...writeBack, ...open, ...close};
}

export {IMPORT_FLOW_NAMES, importBusy} from './openCommands';
export type {NativeImportFile} from './openCommands';
export type {CommandLibrary, CommandPreview, CommandResults, CommandView} from './ports';
