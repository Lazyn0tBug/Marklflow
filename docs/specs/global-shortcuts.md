# 全局快捷键规格（Global Shortcuts）

应用层的快捷键注册表定义在 `src/application/workspace/shortcuts.ts`（`GLOBAL_SHORTCUTS` 为代码唯一出处），分发器在 `src/presentation/workbench/useGlobalShortcuts.ts`，由 `tests/unit/shortcuts.test.ts` 与 `tests/e2e/global-shortcuts.spec.ts` 校验行为与实现一致性。

## 核心原则

业界（CodeMirror 6 / ProseMirror 的 keymap、VS Code 的 `when` 子句、web 生态的 tinykeys 一类单监听库）在键盘处理上收敛于同一形状：**声明式注册表 + 单一分发器 + 穿透（fallthrough）**——没有一家把 keydown 吞掉再自己 switch-case。本仓库照此形状，只收敛**全局组合键**；就近所有权的两类不进注册表：

- **编辑器内键**归 CodeMirror 6 的 keymap（需要选区、撤销栈与 IME 上下文，绕开它会破坏这些语义）；
- **局部 Escape / 焦点域键**归各自组件（对话框归还焦点、分体按钮只关自己的菜单——焦点域语义搬进中央路由是复杂度换不来收益）。

## 注册表条目

| id                | 键                                                      | `capture` | `enabled` 谓词     | 动作落点                                     | 语义                                                                                          |
| ----------------- | ------------------------------------------------------- | --------- | ------------------ | -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `save`            | `Ctrl/Cmd+S`                                            | 否        | 非导出模态开着     | `commands.shortcutSave()`                    | 两端同一个键；与保存按钮完全同一动作                                                          |
| `quit`            | `Ctrl/Cmd+Q`                                            | 否        | 桌面端（Web 不拦） | 窗口关闭动作（与窗口 X 同一扇门）            | 脏检查与守卫不因快捷键变松                                                                    |
| `find`            | `Ctrl/Cmd+F`                                            | 是        | 有打开的文档       | 置查找会话为打开（FindBar 自聚焦）           | 截在宿主浏览器查找之前；只翻开关，不改查询与大小写开关                                        |
| `fullscreen`      | Web 与 Windows/Linux = `F11`；macOS 桌面 = `Ctrl+Cmd+F` | 是        | 恒启用             | 全屏原语切换（`docs/specs/command-dock.md`） | 截在宿主默认全屏键之前；**键位集 OS、Web 各自维护一份**，同一个门（2027-01-01）               |
| `exit-fullscreen` | `Esc`（仅全屏中认领）                                   | 否        | 全屏中             | 退出全屏（同一个门）                         | 冒泡相位 ✓ 对话框与焦点域先吃 Esc，注册表只接没人接的那一记；不在全屏时完全穿透（2027-01-02） |

`find` 的"认领恒成立、行动看文档"：空工作台上按 `Ctrl+F` 不开查找条（没有可查找的对象），但同样不穿透给浏览器查找——`Ctrl+F` 在应用里永远意味着"应用自己的查找"。

`matches` 谓词不区分大小写键名（按住 Shift 时 `e.key` 是大写），只认 `Ctrl` 与 `Cmd` 两种修饰；`Ctrl+Cmd+F` 不归 `find`——那是 macOS 桌面的全屏键，`find` 排在注册表前面，不排除就会先认领。

**键位集各归各（OS 兼容性原则 ✓ 2027-01-01）**：功能语义一份（同一动作表、同一个门），键位各随各的宿主——Web 维护浏览器惯例那份（`F11`，两个 OS 同键）；桌面（OS）维护系统惯例那份（macOS = `Ctrl+Cmd+F`，因 `F11` 在 macOS 默认给"显示桌面"；Windows/Linux = `F11`）。键位集住在 `src/application/workspace/shortcuts.ts`（`FULLSCREEN_KEY_SETS` ✓），`matches(event, context)` 按分发时的宿主事实取键 ✓；`quit` 的桌面门同取宿主事实（`host !== 'web'` ✓）。

## 分发器语义

- **一个监听器家族**：capture 相位一个、冒泡相位一个，各只处理自己那半注册表（`capture: true` 的键截在宿主之前，其余走冒泡）。
- **认领归 `matches`，行动归 `enabled`**：首个 `matches` 命中即 `preventDefault`（**认领**这个键——它已是应用自己的键，浏览器不再对它行动）；再过 `enabled` 才派发处理器（**行动**）。`enabled` 不通过时已认领但不派发、终止扫描（如导出模态开着按 `Ctrl+S`：不落盘，也不弹浏览器的"保存网页"对话框；空工作台按 `Ctrl+F`：不开查找条，也不穿透给浏览器查找）。
- **未命中即穿透**：没有任何条目 `matches` 时不碰事件——浏览器默认行为、CodeMirror、各焦点域照常收键。
- **处理器与模态按当下读**：分发器把"当下的处理器表与模态快照"放在 ref 里，每次键盘事件读当轮值，**不捕获渲染期闭包**（曾因此把已输入的查找查询清掉）。
- **不派发的那两种键事件**（2027-01-02）：**IME 组合中不派发**（`isComposing` ✓——候选词上的 Esc/S 不触发任何全局键）；**别人处理过的不接**（`defaultPrevented` ✓——局部焦点域已接的键到此为止）。
- **不做的事**：不吞不注册的键；不做 chord（`Ctrl+K` 一类，现无需求）；不按焦点面板切绑定（现无需求）。

## 不变量

- **INV-SHORT-1**：同一"组合键 + 相位"在注册表内唯一——重复注册是不变量的失败，不是后注册者赢。
- **INV-SHORT-2**：每条注册表项必须有非空 `description`——它同时是单测行为表、e2e 枚举与文档的同一份事实源。
- **INV-SHORT-3**：`capture: true` 仅限必须截在宿主之前的键（现行为 `find` 与 `fullscreen`）——冒泡就够的键去 capture 相位会改变事件时序。
- **INV-SHORT-4**：处理器内不再各自判键——键的匹配只发生在 `matches`；处理器只表达"命中后做什么"。

## 验证

- **单测**（`tests/unit/shortcuts.test.ts`）：谓词行为表（S/Q/F 与干扰键、双修饰排除、两份全屏键谓词）、键位集行为表（三个宿主各验认领）、`enabled` 谓词行为表、INV-SHORT-1/2/3 的注册表不变量（INV-SHORT-1 按三个宿主各验一遍）。
- **e2e**（`tests/e2e/global-shortcuts.spec.ts`）：按注册表枚举 Web 端可观察的条目（`find` 打开查找条并聚焦；`save` 落盘使草稿回到已保存；`fullscreen` 经 F11 进/出文档全屏——Web 键位集就是 F11 ✓）。`quit` 与 macOS 桌面的 `Ctrl+Cmd+F` 是桌面端专属，Web 端无观察点，其行为由单测行为表与桌面端发布验证覆盖。
- **迁移等价**：三条键的行为与迁移前逐一对齐（save 的导出模态守卫、quit 的桌面判定、find 的 capture 与"只翻开关"），既有 e2e（`find-bar.spec.ts`、`save-control.spec.ts`）原样通过即为等价证据。
