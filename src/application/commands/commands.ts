import type {CommandPreview, CommandResults, CommandView} from './ports';
import {
  createWriteBackCommands,
  type WriteBackCommandDeps,
  type WriteBackCommands,
} from './writeBackCommands';

/**
 * **命令层** ⇒⇒ 命令 ＝ 入口 ＋ 步骤 ⇒⇒ 编排出 App 之后住这里 ⇒⇒ ⇒④（工作台模型 §15）
 *
 * **模型** ⇒⇒ 一个普通函数一次建好 ⇒⇒ 收协作对象、`runFlow` 与三个端口 ⇒⇒ 交出入口与可复用的步骤 ⇒⇒ ⇒④
 * ⇒⇒ 入口在命令层里调 `runFlow` ⇒⇒ App 只把入口接到按钮、快捷键、菜单 ⇒⇒ ⇒④
 *
 * **必须成立** ⇒⇒ 不引平台层、React、组件、展示层；只有 App 引它（`INV-WB-19`，边界脚本）⇒⇒
 * 入口不读渲染期的值 ⇒⇒ 当前文档、运行环境都在调用或开始时从会话与容器读（`INV-WB-20`）⇒⇒ ⇒④
 *
 * **分批搬进来** ⇒⇒ U14a 写回族 ⇒⇒ U14b 打开与导入 ⇒⇒ U14c 关闭、删除、落盘（§15.7）⇒⇒ ⇒④
 */
export interface CommandDeps extends WriteBackCommandDeps {
  readonly results: CommandResults;
  /** U14b 起用 */
  readonly view?: CommandView;
  /** U14c 起用 */
  readonly preview?: CommandPreview;
}

export type Commands = WriteBackCommands;

export function createCommands(deps: CommandDeps): Commands {
  return {...createWriteBackCommands(deps)};
}

export type {CommandPreview, CommandResults, CommandView} from './ports';
