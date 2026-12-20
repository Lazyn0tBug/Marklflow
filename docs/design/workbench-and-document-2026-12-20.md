# 工作台与文档（册A）

职责：工作台与文档域的现行规则一份事实 ⇒⇒ 编辑器、会话与保存、工作台模型与状态、文档绑定与同步、大纲折叠、界面布局预览、本地资源、桌面壳与路线。状态：**现行规则**（2026-12-20 由 27 份设计档按《交付纲要》迁并而成，源档随迁删除、git 历史可回溯）。退出条件：随规则演进更新。

编号纪律：`INV-*` 编号稳定不复用 ⇒⇒ 代码按号引用 ⇒⇒ 复审按号逐条对。族与落点：INV-WB 1..21（A3）、INV-SYNC **判定十条**（A3.12，状态判定）与 **验收二十条**（A3.13，视图同步唯一事实源——两族同前缀，注意区分）、INV-OUTLINE（A5 契约节）、INV-CHROME（A6 外框）、INV-PREVIEW / INV-PCACHE（A6 预览契约）、INV-EDIT / INV-TB / INV-SELECT / INV-BOX（A1）、INV-SESSION / INV-SAVEUI / INV-SAVE / INV-DRAFT / INV-CLOSE / INV-STORE / INV-IMPORT / INV-THEME（A2）。各章小节沿用源档 § 号原样（外部代码与测试按号引用），空位号是未迁小节。

章目录：A1 编辑器 / A2 会话与保存契约族 / A3 模型与状态 / A4 文档绑定与同步 / A5 大纲折叠 / A6 界面·布局·预览 / A7 本地资源 / A8 桌面壳与路线。

## A1 编辑器

本章收编辑器面上的契约：快捷键、命令盒、工具栏插入动作、原生选择载荷，以及承载它们的界面原语层。

### 编辑器快捷键

**职责**：编辑器那几个快捷键 ⇒⇒ 按那个键会发生什么 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/editor-shortcuts.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：编辑器那几个快捷键 ⇒⇒ 按那个键会发生什么 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**快捷键** ⇒⇒ 工具栏那些插入动作在 `toolbar-insertions.json` 里 ⇒⇒ 撤销栈本身在 `document-session.json` 里 ⇒⇒ ⇒④

**规则清单**

| 编号         | 规则                                                                        | 强制点                                                                      |
| ------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `INV-EDIT-1` | **撤销是 Ctrl/Cmd+Z** ⇒⇒ 撤的是**应用自己那份历史** ⇒⇒ 不是浏览器那份 ⇒⇒ ⇒④ | `tests/unit/editor-shortcuts.test.ts`, `tests/e2e/editor-shortcuts.spec.ts` |
| `INV-EDIT-2` | **按住 Shift 那个键是大写的** ⇒⇒ 重做照样认 ⇒⇒ ⇒④                           | `tests/unit/editor-shortcuts.test.ts`, `tests/e2e/editor-shortcuts.spec.ts` |
| `INV-EDIT-3` | **Windows 上重做也是 Ctrl+Y** ⇒⇒ 那个键在那儿也要能用 ⇒⇒ ⇒④                 | `tests/unit/editor-shortcuts.test.ts`, `tests/e2e/editor-shortcuts.spec.ts` |

**补充**：版本 `1`。

### 命令盒

**职责**：命令盒 ⇒⇒ 长度为一的队列 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/command-box.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。命令盒与工作台模型章同题：**模型定义见 A3「工作台模型」章**，本节只留规则表。

**范围与边界**

- 管：命令盒 ⇒⇒ 长度为一的队列 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**盒子** ⇒⇒ 写回那族在 `write-back-status.json` ✓ ⇒⇒ 导入在 `source-import.json` ✓ ⇒⇒⇒⇒⇒④ ⇒⇒ **一条流程跑完后，盒子里的那条才跑** ⇒⇒⇒⇒⇒④

**规则清单**

| 编号        | 规则                                                          | 强制点                                                                    |
| ----------- | ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `INV-BOX-1` | **同一时刻一条** ⇒⇒ 一条执行 ＋ 至多一条在盒子里等 ⇒⇒⇒⇒⇒④     | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-channel.spec.ts`     |
| `INV-BOX-2` | **盒子满了 ⇒⇒ 新来的那一条被丢弃** ⇒⇒ 盒子里的那条不动 ⇒⇒⇒⇒⇒④ | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-channel.spec.ts`     |
| `INV-BOX-3` | **同名同目标 ⇒⇒ 合并成一条** ⇒⇒ 不入盒、不占位 ⇒⇒⇒⇒⇒④         | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-channel.spec.ts`     |
| `INV-BOX-4` | **盒子里那一条有时限** ⇒⇒ 到点丢弃 ⇒⇒⇒⇒⇒④                     | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-box-timeout.spec.ts` |
| `INV-BOX-5` | **等对话框的时间不算在时限里** ⇒⇒⇒⇒⇒④                         | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-box-timeout.spec.ts` |
| `INV-BOX-6` | **执行超上限 ⇒⇒ 只记诊断、不中止** ⇒⇒⇒⇒⇒④                     | `tests/unit/flow-runner.test.ts`                                          |
| `INV-BOX-7` | **流程里再进 ⇒⇒ 抛错** ⇒⇒⇒⇒⇒④                                 | `tests/unit/flow-runner.test.ts`                                          |
| `INV-BOX-8` | **被丢掉的那一条要告诉用户** ⇒⇒⇒⇒⇒④                           | `tests/e2e/command-channel.spec.ts`                                       |

**补充**：版本 `1`。

### 工具栏插入动作

**职责**：工具栏的插入动作 ⇒⇒ 每个动作往源文里放的那一段 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/toolbar-insertions.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：工具栏的插入动作 ⇒⇒ 每个动作往源文里放的那一段 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**插入的那一段** ⇒⇒ 工具栏的全部动作（22 个 ✓）里未覆盖的那些（15 个 ✓）⇒⇒⇒④ ⇒⇒ 撤销/重做/快捷键各有自己的用例 ✓ ⇒⇒ 不在这份里 ⇒⇒⇒④

**规则清单**

| 编号       | 规则                                                                                                                                                                                     | 强制点                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `INV-TB-2` | **插入是替换选区** ⇒⇒ 没选中放**默认文本** ✓ ⇒⇒ 选中了放**选中的那段** ✓ ⇒⇒ 前后两段原样 ✓ ⇒⇒ 光标落在插入那段之后 ✓ ⇒⇒⇒④ ⇒⇒ **工具栏与快捷键共用这一条规则** ✓ ⇒⇒ 不两处各写一遍 ✓ ⇒⇒⇒④ | `tests/unit/source-insert.test.ts`, `tests/e2e/toolbar-insertions.spec.ts` |
| `INV-TB-1` | **每个插入动作往源文里放的那一段** ⇒⇒ 与这份清单一样 ⇒⇒⇒④ ⇒⇒ 没选中时放**默认文本** ✓ ⇒⇒⇒④ ⇒⇒ 走选择器的动作（插入表格 ✓）⇒⇒ 那是**两跳** ⇒⇒ 第二跳写在 `then` ✓ ⇒⇒⇒④                    | `tests/e2e/toolbar-insertions.spec.ts`                                     |

**补充**

版本 `1`。

**cases**：

````json
[
  {
    "action": "一级标题",
    "expect": "# 一级标题"
  },
  {
    "action": "二级标题",
    "expect": "## 二级标题"
  },
  {
    "action": "三级标题",
    "expect": "### 三级标题"
  },
  {
    "action": "粗体",
    "expect": "**粗体文本**"
  },
  {
    "action": "斜体",
    "expect": "*斜体文本*"
  },
  {
    "action": "删除线",
    "expect": "~~删除线文本~~"
  },
  {
    "action": "行内代码",
    "expect": "`code`"
  },
  {
    "action": "引用块",
    "expect": "> 引用说明文字"
  },
  {
    "action": "无序列表",
    "expect": "- 列表项"
  },
  {
    "action": "有序列表",
    "expect": "1. 列表项"
  },
  {
    "action": "任务清单",
    "expect": "- [ ] 待办任务"
  },
  {
    "action": "行内数学公式",
    "expect": "$E = mc^2$"
  },
  {
    "action": "独立数学公式块",
    "expect": "$$\n\\frac{d\\rho}{dt}"
  },
  {
    "action": "Mermaid 架构/时序图",
    "expect": "```mermaid"
  },
  {
    "action": "Graphviz DOT 拓扑图",
    "expect": "```dot"
  },
  {
    "action": "插入超链接",
    "expect": "[链接描述](https://example.com)"
  },
  {
    "action": "分页符",
    "expect": "---pagebreak---"
  },
  {
    "action": "插入表格",
    "then": "3×3 标准",
    "expect": "| 表头 1 | 表头 2 | 表头 3 |"
  }
]
````

### 原生选择载荷

**职责**：原生给页面的选择载荷 ⇒⇒ 字段两边一致 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/selection-payload.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：原生给页面的选择载荷 ⇒⇒ 字段两边一致 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**选择载荷的字段** ⇒⇒ 那份载荷是打开与导入那条路的入口 ✓ ⇒⇒⇒④ 授权、路径与写回在本地文档支持那份里 ⇒⇒⇒④

**规则清单**

| 编号           | 规则                                                                                                                                                          | 强制点                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `INV-SELECT-1` | **选择载荷的字段两边一致** ⇒⇒ key / name / size / reference ⇒⇒⇒④ 页面侧是**严格解析** ⇒⇒⇒④ ⇒⇒ 原生那边多一个字段 ⇒⇒ **整条载荷被拒** ⇒⇒ 导入在真机上坏掉 ⇒⇒⇒④ | `tests/unit/selection-payload.test.ts`, `src-tauri/src/files/access.rs` |

**补充**

版本 `1`。

**fields**：

```json
["key", "name", "size", "reference"]
```

### 界面原语层

**职责**：界面层（工具外壳）的原语、色彩与单位契约。范围不含文档层（纸的世界）、原生层、导出字节；不引入运行时 UI 框架（借鉴单选组的 ARIA 与漫游焦点行为，**不抄它的样式**）。规则正文唯一出处为本册契约表；长期维护，随规则演进更新。

#### 角色 token 表

主设计「**单一**低饱和青绿色作为主操作、焦点和当前选中强调」⇒⇒ 「单一」说的是**色相** ⇒⇒ 同一个色相可以有若干档 ⇒⇒ 档位要有**角色** ⇒⇒ 按用途归成三个家族。值全部**照抄 Tailwind v4 那一档的原文** ⇒⇒ **不新造颜色** ⇒⇒ 为什么照抄原文而不是写十六进制：Tailwind v4 的青绿是 oklch 写的 ⇒⇒ 里面有**超出色域**的档 ⇒⇒ 浏览器会做色域映射 ⇒⇒ 同一个颜色写成十六进制会**渲染得不一样**。

| 家族                                       | 角色 token                      | 值                           | 现在的出处                                          |
| ------------------------------------------ | ------------------------------- | ---------------------------- | --------------------------------------------------- |
| **动作**（主操作）                         | `--color-primary`               | `oklch(0.6 0.118 184.704)`   | `bg-teal-600`、`border-teal-600`                    |
|                                            | `--color-primary-bright`        | `oklch(0.704 0.14 182.503)`  | `bg-teal-500`（悬停）                               |
|                                            | `--color-primary-deep`          | `oklch(0.511 0.096 186.391)` | `border-teal-700`、`bg-teal-700`                    |
| **墨**（深色面上的文字与图标，越突出越亮） | `--color-primary-ink`           | `oklch(0.777 0.152 181.912)` | `text-teal-400`、`ring-teal-400`、`border-teal-400` |
|                                            | `--color-primary-ink-highlight` | `oklch(0.855 0.138 181.071)` | `text-teal-300`、`hover:text-teal-300`              |
|                                            | `--color-primary-ink-current`   | `oklch(0.91 0.096 180.426)`  | `text-teal-200`                                     |
|                                            | `--color-primary-ink-bright`    | `oklch(0.953 0.051 180.801)` | `text-teal-100`                                     |
| **面**（强调底与边）                       | `--color-primary-surface`       | `oklch(0.386 0.063 188.416)` | `bg-teal-900`、`bg-teal-500/10`                     |
|                                            | `--color-primary-surface-deep`  | `oklch(0.277 0.046 192.524)` | `bg-teal-950`                                       |
|                                            | `--color-primary-surface-edge`  | `oklch(0.437 0.078 188.216)` | `border-teal-800`                                   |

**规则**：

1. **界面层不再直接写 `teal-N`** ⇒⇒ 只用角色类（`bg-primary`、`text-primary-ink`、`border-primary-surface-edge` …）⇒⇒
2. 角色 token **只在 `src/index.css` 一处** ⇒⇒ 与间距契约的「面板几何只有一处出处」同一条规矩 ⇒⇒
3. **文档层的颜色不动** ⇒⇒ `src/styles/document.css` 的 `--mf-primary` 是纸的世界 ⇒⇒ 与界面层分开 ⇒⇒

#### 原语契约

**Button**

- **变体**：`primary`（主操作，青绿底）、`secondary`（中性底）、`outline`（描边）、`danger`（破坏性：删除与覆盖 ✓）、`ghost`（无底，图标按钮）⇒⇒⇒④
- **尺寸**：`sm`（并排的次要动作 ✓）、`md`（默认 ✓）、`lg`（主操作 ✓）、`icon`（图标按钮 ✓）⇒⇒⇒④
- **状态**：hover、focus-visible、disabled、loading ⇒⇒ 基础状态里与按钮相关的四态 ✓ ⇒⇒
- **焦点**：可见焦点环用 `--color-primary-ink` ✓ ⇒⇒ 与「焦点和当前选中强调」同一条 ✓ ⇒⇒
- **图标**：图标与文字的间距固定 0.5rem ✓ ⇒⇒ 尺寸随字号 ⇒⇒
- **状态只有一处** ✓ ⇒⇒ **焦点环 ✓ 过渡 ✓ 禁用** 收成一条契约（`.mf-button` ✓）✓ ⇒⇒ 界面层每个按钮都带上它 ✓ ⇒⇒ **成了门** ✓ ⇒⇒⇒④
- **只收普通的动作按钮** ✓ ⇒⇒ 「一个标签 + 一个动作」✓ ⇒⇒⇒④
  ⇒⇒ **标签页 ✓ 选择卡 ✓ 分裂按钮 ✓ 外壳那些按钮** ⇒⇒ **不收** ✓ ⇒⇒ 它们各有各的形状与节奏 ✓ ⇒⇒ 收进来就是把原语做成一只口袋 ✓ ⇒⇒⇒④
  ⇒⇒ 外壳那些按钮的节奏是 `px-2.5 py-1` 那一档 ✓ ⇒⇒ 原语是 `px-3 py-2` 那一档 ✓ ⇒⇒ **两者不是一件事** ✓ ⇒⇒⇒④

**Input**

- 文本与数字（宽度选择是 `<select>` ⇒⇒ **保持原生** ⇒⇒ 见下「明确不做的」✓）
- 状态：focus、disabled、invalid（`aria-invalid` ⇒⇒ 错误文案由调用方给 ✓ ⇒⇒）
- 标签与控件的关联由调用方用 `<label htmlFor>` 建立 ⇒⇒ 原语不猜 ✓ ⇒⇒

**Dialog 外壳**

四个弹窗共用一个外壳 ⇒⇒ 承担：遮罩、ESC、焦点陷阱、焦点归还 ⇒⇒

- **跨区域协调**是应用自有的规矩 ⇒⇒ **导出框的 Tab 循环要跨到消息区**、**ESC 在消息区里不得关掉导出框** ⇒⇒
  ⇒⇒ 因此**不引 Radix 的 focus scope**（它会把焦点圈死在弹窗内 ⇒⇒ 与这条规矩直接冲突 ⇒⇒）
  ⇒⇒ 外壳留一个**协调挂载点** ⇒⇒ 导出框把消息区挂上去 ⇒⇒ 别的弹窗不挂 ⇒⇒

**明确不做的**

| 不做                                         | 理由                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------- |
| `<select>` 换 Radix Select                   | 原生控件的键盘与移动端语义不必重造 ⇒⇒ 只统一外观 ⇒⇒                                   |
| 引入 Tooltip 组件                            | 现在用原生 `title` ⇒⇒ 原生提示够用 ⇒⇒ 不为它引入动效 ⇒⇒                               |
| 替换 Tabs / 分栏 / A4 预览 / 编辑器 / 消息岛 | 工作台特有 ⇒⇒ 不在原语层 ⇒⇒                                                           |
| 引入运行时 UI 框架                           | 见本节引言 ⇒⇒                                                                         |
| **提供多个 Button 原语**                     | 状态会跟着复制成多份 ⇒⇒ 一个事实一处存放就破了 ⇒⇒ 那是**一个原语的两档节奏**的事 ⇒⇒⇒④ |

**尺寸与单位**

沿用间距契约 ⇒⇒ **界面层固定尺寸一律 rem**（发丝线 1px、用户可设的宽度与实测值除外）⇒⇒

- 原语层不写 px ⇒⇒ 圆角、间距、高度全部 rem ✓ ⇒⇒ 与既有 `text-[0.6875rem]` 的写法一致 ✓ ⇒⇒
- 控件高度用 rem 刻度（`h-8` = 2rem）⇒⇒ 用户放大系统字号时控件跟着放大 ✓ ⇒⇒

#### 门清单

| 断言                            | 出处                                                    |
| ------------------------------- | ------------------------------------------------------- |
| 界面层无 `teal-N` 直写          | `scripts/check-interface-palette.ts` ✓ 已接进 lint 链 ✓ |
| 十个角色 token 与那一档逐值相等 | 同上（同一个脚本的两条断言 ✓）                          |
| 界面层每个按钮都带状态契约      | `scripts/check-interface-buttons.ts` ✓ 已接进 lint 链 ✓ |
| 四个弹窗共用一个外壳            | 结构断言（同一份遮罩类串只出现一次）                    |
| 四个弹窗都处理 ESC、都归还焦点  | 端到端：开弹窗 → ESC → 焦点回到触发按钮                 |
| 焦点环用 `--color-primary-ink`  | 样式断言                                                |

## A2 会话与保存契约族

本章收一份文档从打开到落盘再到恢复的契约：会话、保存按钮可用性、写回保存族、草稿落盘、关闭标签页、存储与恢复、源文件导入、文档主题规格。

### 文档会话

**职责**：会话 ⇒⇒ 每个文档一份 ⇒⇒ 内容、选项、撤销栈、位置 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/document-session.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：会话 ⇒⇒ 每个文档一份 ⇒⇒ 内容、选项、撤销栈、位置 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**会话这一层** ⇒⇒ 落盘在 `draft-persist.json` ✓ ⇒⇒ 写回在 `write-back-status.json` ✓ ⇒⇒⇒④

**规则清单**

| 编号            | 规则                                                        | 强制点                                                                       |
| --------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `INV-SESSION-1` | **每个文档一份会话** ⇒⇒ 内容、选项、撤销栈、位置都不串 ⇒⇒⇒④ | `tests/unit/document-sessions.test.ts`, `tests/e2e/review-workbench.spec.ts` |
| `INV-SESSION-2` | **编辑之后 redo 清空** ⇒⇒⇒④                                 | `tests/unit/document-sessions.test.ts`                                       |
| `INV-SESSION-3` | **修订号单调** ⇒⇒ 历史有上限 ⇒⇒⇒④                           | `tests/unit/document-sessions.test.ts`                                       |
| `INV-SESSION-4` | **输入与快照归会话所有** ⇒⇒ 不合法的更新**整条拒收** ⇒⇒⇒④   | `tests/unit/document-sessions.test.ts`                                       |
| `INV-SESSION-5` | **编辑之后选区被夹到新长度** ⇒⇒⇒④                           | `tests/unit/document-sessions.test.ts`                                       |

**补充**：版本 `1`。

### 保存按钮可用性

**职责**：保存那两个按钮 ⇒⇒ 什么时候能按、什么时候灰着 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/save-control.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：保存那两个按钮 ⇒⇒ 什么时候能按、什么时候灰着 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**那两个按钮的可用性** ⇒⇒ 状态怎么判在 `sync-status.json` ✓ ⇒⇒ 写回那族在 `write-back-status.json` ✓ ⇒⇒ ⇒④

**规则清单**

| 编号            | 规则                                           | 强制点                            |
| --------------- | ---------------------------------------------- | --------------------------------- |
| `INV-SAVEUI-1`  | **没有绑定就是空** ⇒⇒ ⇒④                       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-2`  | **读判断答在就是有效** ⇒⇒ ⇒④                   | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-3`  | **读判断答不在就是无效** ⇒⇒ ⇒④                 | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-4`  | **还没失效过按有效算，它是点时事实** ⇒⇒ ⇒④     | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-5`  | **关联有效时两个都可用** ⇒⇒ ⇒④                 | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-6`  | **关联为空时保存可用，另存为灰掉** ⇒⇒ ⇒④       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-7`  | **关联无效时保存置灰，另存为可用** ⇒⇒ ⇒④       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-8`  | **Web 端整组灰掉** ⇒⇒ ⇒④                       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-9`  | **Web 端即便有关联也整组灰掉** ⇒⇒ ⇒④           | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-10` | **那三种状态都传给界面，提示文案据此给** ⇒⇒ ⇒④ | `tests/unit/save-control.test.ts` |

**补充**：版本 `1`。

### 写回保存族（存到本机文件）

**职责**：写回那一族 ⇒⇒ 写回、写到新目标、另存为 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/save-family.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：写回那一族 ⇒⇒ 写回、写到新目标、另存为 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**存到文件** ⇒⇒ 草稿落盘在 `draft-persist.json` ✓ ⇒⇒ 导出那条路在 `export-artifacts.json` ✓ ⇒⇒⇒④ ⇒⇒ **这一族要有一个本机文件目标** ⇒⇒ 网页端没有 只在桌面端走得到

**规则清单**

| 编号          | 规则                                                      | 强制点                                   |
| ------------- | --------------------------------------------------------- | ---------------------------------------- |
| `INV-SAVE-1`  | **有同步目标 ⇒⇒ 写回那个文件** ⇒⇒⇒④                       | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-2`  | **写回失败 ⇒⇒ 报「保存失败」** ⇒⇒ 原文件未动 ⇒⇒⇒④         | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-3`  | **开始时读的是那一份当下的内容** ⇒⇒ 不是按下时的 ⇒⇒⇒④     | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-4`  | **同名同目标合并 ⇒⇒ 只写一次** ⇒⇒⇒④                       | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-5`  | **写成功就把这一份绑上那个文件** ⇒⇒⇒④                     | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-6`  | **用户取消 ⇒⇒ 不写也不建立关联** ⇒⇒⇒④                     | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-7`  | **那个文件已经开着 ⇒⇒ 不抢** ⇒⇒⇒④                         | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-8`  | **写不进去 ⇒⇒ 不建立关联** ⇒⇒⇒④                           | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-9`  | **跨目录 ⇒⇒ 问一句** ⇒⇒ 同目录不问 ⇒⇒⇒④                   | `tests/unit/write-back-services.test.ts` |
| `INV-SAVE-10` | **另存成功 ⇒⇒ 新建一个文档绑新文件、初始即已同步** ⇒⇒⇒④   | `tests/unit/document-save-as.test.ts`    |
| `INV-SAVE-11` | **另存取消 ⇒⇒ 不新建文档，旧文档一个字不动** ⇒⇒⇒④         | `tests/unit/document-save-as.test.ts`    |
| `INV-SAVE-12` | **旧文档继续同步它自己的文件** ⇒⇒ 两边互不相关 ⇒⇒⇒④       | `tests/unit/document-save-as.test.ts`    |
| `INV-SAVE-13` | **新文档的修订钉在冻结的那一版** ⇒⇒ 不是宿主给的那个 ⇒⇒⇒④ | `tests/unit/document-save-as.test.ts`    |

**补充**：版本 `1`。

### 草稿落盘

**职责**：草稿落盘 ⇒⇒ 你的改动存住了吗 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/draft-persist.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：草稿落盘 ⇒⇒ 你的改动存住了吗 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**草稿这一侧** ⇒⇒ 写回文件那族在 `write-back-status.json` ✓ ⇒⇒⇒④ ⇒⇒ 落盘器在 `src/application/drafts/draftPersister.ts` ✓ ⇒⇒⇒④

**规则清单**

| 编号          | 规则                                                      | 强制点                                                                   |
| ------------- | --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `INV-DRAFT-1` | **编辑停下来才落** ⇒⇒ 去抖 700ms ⇒⇒⇒④                     | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-2` | **同一份文档至多一条待落盘** ⇒⇒ 重排即重置计时 ⇒⇒⇒④       | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-3` | **到点了落的是排队那一刻那一份** ⇒⇒⇒④                     | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-4` | **立刻落 ⇒⇒ 落传入的那一份** ⇒⇒ 不是快照 ⇒⇒⇒④             | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-5` | **撤掉 ⇒⇒ 不落** ⇒⇒⇒④                                     | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-6` | **落盘失败的那份不丢** ⇒⇒ 仍在会话里 ⇒⇒ 下次编辑再排 ⇒⇒⇒④ | `tests/unit/draft-persister.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-DRAFT-7` | **收摊 ⇒⇒ 撤掉还没落的计时** ⇒⇒⇒④                         | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-8` | **有没有待落的** ⇒⇒ 离开页面前的提醒读它 ⇒⇒⇒④             | `tests/unit/draft-persister.test.ts`                                     |

**补充**：版本 `1`。

### 关闭标签页

**职责**：关掉一个标签页 ⇒⇒ 问什么、落什么、写不写 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/close-tab.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：关掉一个标签页 ⇒⇒ 问什么、落什么、写不写 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**关掉那一下** ⇒⇒ 写入那族在 `write-back-status.json` ✓ ⇒⇒ 草稿落盘在 `src/application/drafts/` ✓ ⇒⇒⇒④ ⇒⇒ 问句那句话在 `src/application/messages.ts` 的 `CLOSE_TAB_TEXTS` ✓ ⇒⇒⇒④ ⇒⇒ **网页端没有可写的目标** ⇒⇒⇒④ ⇒⇒ **问的那一路只在桌面端走得到** ⇒⇒

**规则清单**

| 编号          | 规则                                                                      | 强制点                                                             |
| ------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `INV-CLOSE-1` | **关掉之前先落草稿** ⇒⇒ 落不住也**不拦** ⇒⇒ 关得掉 ⇒⇒ 内容还在工作区 ⇒⇒⇒④ | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-CLOSE-2` | **没要写回的不问** ⇒⇒ 刚打开未改动的文件不问 ⇒⇒ 没有同步目标也不问 ⇒⇒⇒④   | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-CLOSE-3` | **问的是写回文件那件** ⇒⇒ 不是草稿那件 ⇒⇒ 草稿自己报它自己 ⇒⇒⇒④           | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-CLOSE-4` | **说否 = 放弃 = 不写回直接关** ⇒⇒ 两边都不动 ⇒⇒ 不提示第二次 ⇒⇒⇒④         | `tests/unit/close-tab.test.ts`                                     |
| `INV-CLOSE-5` | **写不进去也关** ⇒⇒ 草稿还在它自己的存放处 ⇒⇒ 标签页不会被困住 ⇒⇒⇒④       | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-CLOSE-6` | **只有一种结果** ⇒⇒ 没有「关不掉」的状态 ⇒⇒ 关得掉 ⇒⇒⇒④                   | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |

**补充**：版本 `1`。

### 存储与恢复

**职责**：存储与恢复 ⇒⇒ 你的文档还在吗、坏了怎么办 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/storage-recovery.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：存储与恢复 ⇒⇒ 你的文档还在吗、坏了怎么办 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**存与取** ⇒⇒ 写回文件那族在 `write-back-status.json` ✓ ⇒⇒ 草稿落盘在 `draft-persist.json` ✓ ⇒⇒⇒④

**规则清单**

| 编号          | 规则                                                        | 强制点                                                                              |
| ------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `INV-STORE-1` | **坏记录隔离** ⇒⇒ 不静默替换原来的字节 ⇒⇒⇒④                 | `tests/unit/architecture-storage.test.ts`, `tests/e2e/architecture-storage.spec.ts` |
| `INV-STORE-2` | **重复的文档标识 ⇒⇒ 隔离** ⇒⇒ 不静默丢掉一条 ⇒⇒⇒④           | `tests/unit/architecture-storage.test.ts`                                           |
| `INV-STORE-3` | **过期的修订 ⇒⇒ 拒绝写入** ⇒⇒ 不覆盖较新的那份 ⇒⇒⇒④         | `tests/unit/architecture-storage.test.ts`                                           |
| `INV-STORE-4` | **同一修订不同内容 ⇒⇒ 拒绝写入** ⇒⇒ 幂等重试照样接受 ✓ ⇒⇒⇒④ | `tests/unit/review-architecture-storage.test.ts`                                    |
| `INV-STORE-5` | **恢复条目 ⇒⇒ 原始字节还在** ⇒⇒ 人能下载 ⇒⇒⇒④               | `tests/unit/architecture-storage.test.ts`, `tests/e2e/architecture-storage.spec.ts` |
| `INV-STORE-6` | **未知的存储版本 ⇒⇒ 拒绝猜着迁移** ⇒⇒ 不重置它 ⇒⇒⇒④         | `tests/unit/architecture-storage.test.ts`, `tests/e2e/architecture-storage.spec.ts` |
| `INV-STORE-7` | **隔离区写满 ⇒⇒ 不动原件** ⇒⇒ 临时的备份仍可下载 ✓ ⇒⇒⇒④     | `tests/unit/architecture-storage.test.ts`                                           |
| `INV-STORE-8` | **坏的恢复索引 ⇒⇒ 不覆盖它** ⇒⇒ 两份原始来源仍给得出 ✓ ⇒⇒⇒④ | `tests/unit/architecture-storage.test.ts`                                           |

**补充**：版本 `1`。

### 源文件导入

**职责**：导入 ⇒⇒ 一批文件变成工作区里的文档 ⇒⇒ 这件事必须成立的几条 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/source-import.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：导入 ⇒⇒ 一批文件变成工作区里的文档 ⇒⇒ 这件事必须成立的几条 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**导入这一批的结果** ⇒⇒ 打开与聚焦的语义在本地文档支持那份里 ⇒⇒⇒④ 文件读写机制在原生侧 `files/` ⇒⇒⇒④ 浏览器那一份的读法在 `core/platform/web/sourceImport.ts` ⇒⇒⇒④

**规则清单**

| 编号           | 规则                                                                                             | 强制点                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `INV-IMPORT-1` | **一项一条结果** ⇒⇒ 一批里有的成了有的没成 ⇒⇒ 结果的条数与选中的条数一样 ⇒⇒ 批次形状不变         | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-2` | **失败的项不进工作区** ⇒⇒ 不建绑定 ⇒⇒ 工作区里原有的草稿不动 ⇒⇒⇒④ 这是数据安全那一条 ⇒⇒⇒④        | `tests/unit/source-import-save.test.ts`, `tests/e2e/source-import.spec.ts` |
| `INV-IMPORT-3` | **聚焦已有文档时不覆盖它** ⇒⇒ 同一个文件再次选中 ⇒⇒ 聚焦那个文档 ⇒⇒ 导入的内容不覆盖它 ⇒⇒        | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-4` | **没采用的句柄都放掉** ⇒⇒ 原生侧不留无主的凭据 ⇒⇒ 打开成功的那一项不放（它是那个文档的绑定 ✓）⇒⇒ | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-5` | **不按上限截断** ⇒⇒ 超过源文上限或后缀不受支持 ⇒⇒ 拒掉这一项 ⇒⇒ 不放进工作区 ⇒⇒                  | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-6` | **磁盘上的文件变了就说变了** ⇒⇒ 不静默覆盖工作区里的草稿 ⇒⇒ 重新载入由用户决定 ⇒⇒                | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-7` | **写回按打开时那一款行尾** ⇒⇒ CRLF 文件不被改成 LF ⇒⇒ ⇒④                                         | `tests/unit/line-ending.test.ts`, `tests/unit/source-bytes.test.ts`        |
| `INV-IMPORT-8` | **同一个文件只有一个文档** ⇒⇒ **名字按小写找** ⇒⇒ 大小写不敏感的文件系统上也是一份 ⇒⇒ ⇒④         | `tests/unit/source-import-save.test.ts`                                    |

**补充**：版本 `1`。

### 文档主题规格

**职责**：文档的主题 ⇒⇒ 字体、字号、行高、主色、纸张、页边距 ⇒⇒ 一份事实。规则正文唯一出处为本册契约表（`docs/design/contracts/document-theme.json` 骨架仍供 `check:contracts` 门禁校验强制点）；长期维护，随规则演进更新。

**范围与边界**

- 管：文档的主题 ⇒⇒ 字体、字号、行高、主色、纸张、页边距 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**主题这份规格** ⇒⇒ 纸张尺寸本身在 `paper-sizes.json` ✓ ⇒⇒⇒④

**规则清单**

| 编号          | 规则                                                         | 强制点                            |
| ------------- | ------------------------------------------------------------ | --------------------------------- |
| `INV-THEME-1` | **值域有界** ⇒⇒ 字号 9..40 ⇒⇒ 行高 1..3 ⇒⇒ 页边距 0..60 ⇒⇒⇒④ | `tests/unit/theme-schema.test.ts` |
| `INV-THEME-2` | **主色只认 HEX/RGB** ⇒⇒⇒④                                    | `tests/unit/theme-schema.test.ts` |
| `INV-THEME-3` | **字体、纸张主题、纸张尺寸是封闭词表** ⇒⇒⇒④                  | `tests/unit/theme-schema.test.ts` |
| `INV-THEME-4` | **纸张尺寸与那份契约一致** ⇒⇒⇒④                              | `tests/unit/theme-schema.test.ts` |

**补充**：版本 `1`。

## A3 模型与状态

**源档与吸收方式** ⇒⇒ 本章吸收四份源档：工作台模型（本册 A3）（骨架与 A–E 阶段落地）、文档状态（本册 A3）（分类规则与五决定）、写回目标状态（本册 A3.11）、同步状态（本册 A3.12）。A3.13 一节整节原样迁入；其余为现行形状的压缩保留，不变量编号一个不改。

**编号纪律** ⇒⇒ 不变量编号稳定、不复用，代码按编号引用 ⇒⇒ `INV-WB-1..6` 居文档状态 §5，`INV-WB-7..21` 居工作台模型（§8、§10、§11、§13、§15），同一个族连续编号 ⇒⇒ `INV-SYNC` 是**两个族**：判定十条（A3.12）与视图同步验收二十条（A3.13），编号撞号、族不同，引用时说清是哪一族。

**反例（为什么有这一章）** ⇒⇒ 病根是"同一件事存在两个家"：滚动同步重建之前"读者的位置"存了六份；文档记录两个家七处写（一次编辑要同时写会话与 `setDocuments`，漏一处就分叉，分叉的后果带着撤销栈与脏标记，不只是"显示旧了"）；每份文档的界面状态三张平行表（`position`、`tabModes`、`tabHeadings`，生命周期各不相同）；大纲章节的拷贝链比看上去长一节（文首无标题时大纲高亮第一章、点视口滚不到的标题时界面与事实分叉）；同步关着时预览自己的位置有两个条件不一的写入点。逐个去挖，挖完一份还有下一份 ⇒⇒ 所以立一条分类规则，让拷贝按规则自己现形。

**迁移单元** ⇒⇒ U5–U13 已落 ⇒⇒ 改行为的与只改"谁存"的分开提交（U6b 章节与预览位置两处行为对齐、U11a 预览错误归属，各自单独提交）⇒⇒ U7 之后 `setDocuments`、`setTabs`、`setCurrentDocId`、`sessionChanged`、`tabHeadings`、`currentDocIdRef`、`currentDocument` 全部消失、逐项核对过。

### A3.1 分类规则与骨架前提

**一条规则管全部状态（文档状态 §2.1）** ⇒⇒ 总体设计 §4.3.3 的纪律"位置只此一处"推广成**每样状态一个主人** ⇒⇒ 每样状态只能是**主人 / 派生 / 订阅 / 快照**之一 ⇒⇒ 判据只看"有没有独立写入点"，不看存没存：

| 类别     | 定义                                                 | 存吗                                   | 例子                                                         |
| -------- | ---------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------ |
| **主人** | 状态的唯一来源 ⇒⇒ 只经由操作改变                     | 存一份                                 | 文档记录、事实、标签页顺序                                   |
| **派生** | 由主人算出 ⇒⇒ 可以 memo ⇒⇒ 不能有独立写入点          | **不存**                               | `currentDoc`、`kind`、大纲、当前文档的档位与章节、`mathMode` |
| **订阅** | 别的主人的视图 ⇒⇒ React 经 `useSyncExternalStore` 读 | **不存**                               | 运行时的预览视图                                             |
| **快照** | 为持久化或还原，在约定时刻写入                       | 存 ⇒⇒ **只有一个写入点**，写入时机写明 | 选区、横向滚动、预览自己的位置                               |

- **memo 不是拷贝** ⇒⇒ `useDocumentDerived`、`editorContentHash` 没有独立写入点 ⇒⇒ 主人变了就重算。
- **怎么用** ⇒⇒ 映射表加"类别"一列 ⇒⇒ 每行先定类别、再定主人 ⇒⇒ 凡是"派生"或"订阅"却有写入点的行就是要删的拷贝 ⇒⇒ 拷贝从"靠挖"变成"按表核对"。

**已定的前提（工作台模型 §2）**

- **D1** 状态容器：外部 store ＋ `useSyncExternalStore` ⇒⇒ **D2** ~~用户发起的流程拒绝、程序发起的排队~~ ⇒⇒ **已由命令盒取代**（长度为一，见 A3.7）⇒⇒ **D3** 对话框是流程里 `await` 的端口 ⇒⇒ **D4** 预览运行时是独立的主人。
- **D-a** 已打开文档归会话 ⇒⇒ 文档库归容器 ⇒⇒ **D-b** 档位归容器、章节归事实 ⇒⇒ **D-d** 预览自己的位置只留一个写入点 ⇒⇒ 五决定的裁决见 A3.3。

**映射表里另外两种行（工作台模型 §2.1）** ⇒⇒ App 里有些 `useRef` 不是状态、分类规则管不到 ⇒⇒ 单独标出，免得被误当成拷贝或漏掉：

| 标记         | 是什么                                               | 怎么处理                                       |
| ------------ | ---------------------------------------------------- | ---------------------------------------------- |
| **装配**     | 协作对象的实例（导入器、打开器、同步器、另存为……）   | 不是状态 ⇒⇒ 由一个普通函数一次建好 ⇒⇒ 不进容器 |
| **视图把手** | DOM 元素与组件把手（`editorTextareaRef` 等）、观察者 | 不是状态 ⇒⇒ 留在展示层 ⇒⇒ 不进映射表的迁移范围 |

⇒⇒ **界面局部** ⇒⇒ 只属于一个组件的临时状态（对话框开没开、按钮忙不忙）⇒⇒ 类别是主人、主人是那个组件 ⇒⇒ 终态门禁允许它留在 App 或下放到子组件（见 A3.9）。

### A3.2 状态清单与主人清单

**状态清单：每项一个主人（文档状态 §3）**

| 状态                                               | 现在在哪                                                                | 类别 | 主人                                                         |
| -------------------------------------------------- | ----------------------------------------------------------------------- | ---- | ------------------------------------------------------------ |
| 已打开文档的记录（内容、修订、选项）、历史、脏标记 | 会话 ＋ App 的 `documents` 里重叠的那部分                               | 主人 | **会话**（D-a）                                              |
| 打开的文档与顺序、当前是哪一份                     | 会话 `documentIds`、`activeDocumentId` ＋ App 的 `tabs`、`currentDocId` | 主人 | **会话**（D-a）                                              |
| 文档库（存储里有哪些文档，侧栏用，含未打开的）     | App 的 `documents`                                                      | 主人 | **容器**（D-a）⇒⇒ 侧栏条目：已打开的从会话派生、未打开的取库 |
| 每份文档的预览档位                                 | `tabModes` ref ＋ `previewMode` state                                   | 主人 | **容器的每文档表**（D-b）                                    |
| 每份文档的大纲当前章节                             | `tabHeadings` ref ＋ `activeHeadingId` ＋ 事实                          | 主人 | **事实**（D-b）                                              |
| 每份文档的选区与横向滚动                           | 会话 `position`                                                         | 快照 | 会话（维持）                                                 |
| 每份文档的纵向位置                                 | 事实（位置同步）                                                        | 主人 | 事实（维持）                                                 |
| 同步关着时预览自己的位置                           | 会话 `position.previewScrollTop`                                        | 快照 | 会话 ⇒⇒ **只留一个写入点**（D-d）                            |
| 撤销/重做历史、脏标记                              | 会话                                                                    | 主人 | 会话（维持）                                                 |
| 预览视图                                           | 运行时 ＋ App 的 `preview` state                                        | 订阅 | 运行时 ⇒⇒ 错误归属见 A3.3 D-e、A3.8                          |

**主人清单（工作台模型 §3，按主人看）**

| 主人           | 在哪                                               | 管什么                                                                                         |
| -------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **会话**       | `src/application/sessions/documentSessions.ts`     | 已打开文档的当前内容、历史、脏标记、打开顺序、当前文档；快照（选区、横向滚动、预览自己的位置） |
| **容器**       | `src/application/workbench/`                       | A：文档库、档位表 ⇒⇒ B 起：布局、流程 ⇒⇒                                                       |
| **事实**       | `src/application/sync/viewSync.ts`                 | 每份文档的纵向位置与章节（`INV-SYNC-1`，视图同步族）                                           |
| **门限**       | `src/application/input/inputGate.ts`               | 当前用户操作                                                                                   |
| **运行时**     | `src/core/platform/web/workbenchPreviewRuntime.ts` | 预览视图（被订阅，D4；U13 起是个壳，见 A3.9）                                                  |
| **文件上下文** | `DocumentFileContexts`                             | 文档与本机文件的绑定                                                                           |
| **源字节**     | `SourceBytes`                                      | 导入源的原始字节                                                                               |
| **存储**       | IndexedDB（`saveSource`、`loadDocuments`）         | 持久化的文档 ⇒⇒ 文档库是它在内存里的镜像                                                       |
| **偏好**       | `readSoftWrapPreference` 等                        | 跨会话的界面偏好（B 阶段已定并入容器布局，见 A3.6）                                            |

### A3.3 五决定（文档状态 §4，均已裁）

#### D-a 文档记录的主人是谁（已裁：会话）

⇒⇒ **会话的历史就是记录** ⇒⇒ 撤销/重做栈存完整的 `DocumentRecord` ⇒⇒ `update` 把旧记录压栈、换上新记录 ⇒⇒ 当前内容就是历史的头；脏标记是派生的（`document.revision !== savedRevision`）、选区按记录夹紧、预览运行时从会话读（`new WorkbenchPreviewRuntime(sessions)`）、打开顺序与当前文档也已在会话里 ⇒⇒ 把"头"挪进容器、历史留在会话等于把一条历史劈成两半、每次撤销两边写 ⇒⇒ 正是要消灭的"两个家"。
⇒⇒ **还要分清两个集合** ⇒⇒ `documents` 是**文档库**（加载时拿到全部存储的文档，侧栏用，含没打开的）⇒⇒ 会话只管**打开了的** ⇒⇒ 拷贝只在两者**重叠**处（已打开文档在库里那一条重复了会话的头，所以每次编辑两处成对写）。

| 状态                                                   | 主人                                                                       | 类别               |
| ------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------ |
| 已打开文档的当前内容、历史、脏标记、打开顺序、当前文档 | **会话**（不动）                                                           | 主人               |
| 文档库：存储里有哪些文档                               | **容器** ⇒⇒ 只在存储结果到来时写（加载、持久化成功、新建或导入入库、删除） | 主人（存储的镜像） |
| 侧栏条目                                               | 已打开的从会话派生（标题、脏标记）⇒⇒ 未打开的取库                          | 派生               |
| `currentDocId`、`tabs`                                 | 从会话派生                                                                 | 派生               |

⇒⇒ 会话补一个订阅接口（D1，见 A3.5）⇒⇒ `sessionChanged` 计数器消失；会话与预览运行时都不动 ⇒⇒ 成对写入不需要"迁移"，只是删掉重叠写、库里重叠部分改派生。

#### D-b 每份文档的界面状态放哪（已裁）

⇒⇒ **预览档位**归容器的每文档表 ⇒⇒ 它是界面状态、不是文档历史，混进会话会让会话变成"什么都存" ⇒⇒ 生命周期由容器统一管（关文档时容器跟着会话的关闭去掉那一项）。
⇒⇒ **大纲章节归事实**、不进容器 ⇒⇒ 事实已经按 docId 保有 `chapter`（不论是否在前台），再存一份就是拷贝 ⇒⇒ `tabHeadings` **删除、不是迁移**，`activeHeadingId` 由当前文档的 `truth(id).chapter` 派生 ⇒⇒ 不碰事实那一层（只把 `usePositionSync` 的出口从回调换成"当前章节"）⇒⇒ **点击标题后以测量结果为准**——不在点击那刻先显示被点的那个，否则又是两个写者。
⇒⇒ **选区与横向滚动**留在会话 ⇒⇒ 它们是编辑器的快照。

#### D-c 当前值怎么来（结论）

⇒⇒ 当前值由**唯一那一份**派生（A3.1 规则的直接推论）⇒⇒ `previewMode` ＝ 当前文档的那份档位、`activeHeadingId` ＝ 当前文档事实的章节、`mathMode` ＝ 当前文档的选项、`tabs` ＝ 会话的打开顺序、`currentDocId` ＝ 会话的当前文档 ⇒⇒ 切文档时不再逐个 `set` ⇒⇒ 换当前文档派生值自动跟着变 ⇒⇒ **去掉一整类"忘了同步"的缺陷**。

#### D-d 同步关着时预览自己的位置：只留一个写入点（已裁）

⇒⇒ 问题不是"什么时候采样"（滚动时采样早已实现）⇒⇒ 而是**两个写入点、条件不一**：`rememberPreviewScroll` 只在同步关着时写、`capturePosition` 无条件写（切面板、切档位、切文档、拖分隔条时）⇒⇒ 同步开着时预览按事实放，`capturePosition` 把"跟随事实的位置"写进"预览自己的位置"，关掉同步后还原出来的不是它自己上次待的地方。
⇒⇒ **结论** ⇒⇒ 只留"同步关着时的滚动"这一个写入点 ⇒⇒ `capturePosition` 不再写 `previewScrollTop` ⇒⇒ 写在会话的 `position.previewScrollTop`（已有）⇒⇒ 它是快照、不进容器。

#### D-e 预览视图里的错误归谁（已裁，2026-12-09）

⇒⇒ `preview` 是运行时视图的订阅 ⇒⇒ App 在运行时缺席或激活抛错时自己往里写错误，订阅就有了写入点 ⇒⇒ **违反 `INV-WB-3`** ⇒⇒ 终裁见 A3.8「预览错误归属」（工作台模型 §13.7）⇒⇒ 会改行为、单独提交（U11a）。

### A3.4 映射表：规矩与现行形状（U5，压缩）

⇒⇒ **规矩** ⇒⇒ 每行只归一个单元 ⇒⇒ 单元收尾时把"状态"一列改成"已迁" ⇒⇒ **表外的东西碰到了就补一行，不默默处理**。
⇒⇒ **核对** ⇒⇒ 2026-12-06 的 App 里 `useState` 30 个、`useRef` 27 个（含 `useRef(...).current` 的实例）都在上表里 ⇒⇒ 2026-12-08 按代码重核、行号按当日刷新、补表外五行（`nativeImporter` 死代码单列一行删掉；`pendingSaves` 与 `pendingWrite` 拆成主人与补丁两行）。
⇒⇒ **现行形状** ⇒⇒ 除"维持"各行外全部已迁 ⇒⇒ 完整 40 余行表（每行的行号、类别、去向、单元）留在源档 §4，这里只留还"活着"的那些行：

- **留在 App（界面局部或装配）** ⇒⇒ `conflict`、`confirmPrompt`（对话框，已是端口形状）；`importResultBatch`（导入流程的结果，两段式，不进容器）；`actionError`（"那一次操作没成"）；`exportModalOpen`、`roadmapModalOpen`、`messageGalleryOpen` 三个弹窗开关（下放只会让开关搬家）；`demoMessages`（消息样例，开发用）。
- **协作对象维持** ⇒⇒ `gate`（门限）、`contexts`（文件上下文）、`sourceBytes`（源字节）、`workbench`（容器）、`flowRunner` 与 `importServices`、`runtime`（运行时是个壳，App 用 ref 持有，见 A3.9）、`paneObservation`（平台半边的面板观察器）。
- **派生维持** ⇒⇒ `derived`、`editorContentHash`（memo）。
- **事实维持** ⇒⇒ `viewSync`、`scheduleSettle`（`usePositionSync`）。
- **视图把手不迁** ⇒⇒ `editorTextareaRef`、`editorHandleRef`、`previewHandleRef`、`previewContainerRef`、`messageRegionRef`、`exportButtonRef`。

### A3.5 A 阶段：会话订阅、容器与派生（U6/U6b/U7）

#### 会话的订阅接口（源 §5）

⇒⇒ 会话本来就是 React 外的主人 ⇒⇒ 原靠 `sessionChanged` 计数器手工让 React 重渲染（六处 `+1`，漏一处就显示旧的）⇒⇒ 接口加在 `DocumentSessions` 上（纯，`application/sessions/` 里）：

```ts
subscribe(listener: () => void): () => void; // 返回退订
version(): number; // useSyncExternalStore 的快照
```

- **哪些变动加版本** ⇒⇒ React 看得见的：`open`、`activate`、`update`、`undo`、`redo`、`close`、`markSaved`。
- **哪些不加** ⇒⇒ `setPosition`、`setPreviewReference` ⇒⇒ 它们是快照或运行时的簿记、界面不读 ⇒⇒ 加了会在同步关着时每次滚动都重渲染（`rememberPreviewScroll` 每帧写一次）。
- **为什么用版本号做快照** ⇒⇒ 会话是可变对象 ⇒⇒ `useSyncExternalStore` 要求快照在没变时恒等 ⇒⇒ 版本号满足 ⇒⇒ 读内容仍走 `read(id)`。

#### 容器（源 §6）

```ts
interface WorkbenchState {
  /** 文档库：存储里有哪些文档，侧栏顺序 ⇒⇒ 存储的镜像 */
  readonly library: readonly DocumentRecord[];
  /** 档位表：每份已打开文档的预览档位 ⇒⇒ 缺省 'flow' */
  readonly previewModes: ReadonlyMap<string, 'flow' | 'a4'>;
}
```

⇒⇒ B 起加布局、流程 ⇒⇒ 那时再扩这个类型。**文档库只在存储结果到来时写**（文档状态 D-a）⇒⇒ 对照原来的六处 `setDocuments`：

| 操作              | 改什么                   | 对应原来的                        |
| ----------------- | ------------------------ | --------------------------------- |
| `library.loaded`  | 整个替换                 | 加载                              |
| `library.opened`  | 移到最前（已有则先去掉） | 打开、导入、新建                  |
| `library.stored`  | 原位替换那一条           | 持久化成功（原来没有这一处）      |
| `library.removed` | 去掉那一条               | 删除                              |
| `mode.set`        | 档位表[docId] = mode     | `changePreviewMode`               |
| `mode.dropped`    | 去掉档位表[docId]        | `removeSession`（跟着会话的关闭） |

⇒⇒ **另外三处 `setDocuments` 消失**（编辑、撤销重做、拉入外部改动）⇒⇒ 它们写的是已打开文档在库里的那一条 ⇒⇒ 那一条改为从会话派生、不再写。
⇒⇒ **`library.stored` 是新的一处** ⇒⇒ 已打开文档关掉之后，侧栏要显示它最后存下的样子 ⇒⇒ 差异只在"改了没存就丢弃关闭"这种情形 ⇒⇒ 那时显示存下的版本才是对的 ⇒⇒ 若端到端有出入，按偏差记。
⇒⇒ **转换是纯的** ⇒⇒ `reduce(state, op) → state` ⇒⇒ A 阶段没有副作用（副作用从 B 的流程开始）⇒⇒ **容器机制** ⇒⇒ `getState()`、`subscribe(listener)`、`dispatch(op)` ⇒⇒ 每次 `dispatch` 后在开发与测试构建里查不变量（§8）。

#### 派生式（源 §7）

| 派生值            | 怎么算                                                           |
| ----------------- | ---------------------------------------------------------------- |
| `currentDocId`    | `sessions.activeDocumentId ?? ''`                                |
| `tabs`            | `sessions.documentIds`                                           |
| `currentDoc`      | 当前文档在会话里的 `document`                                    |
| `previewMode`     | `previewModes.get(currentDocId) ?? 'flow'`                       |
| `mathMode`        | `currentDoc.options.mathMode`                                    |
| `activeHeadingId` | 当前文档事实的 `chapter`（`usePositionSync` 对外给"当前章节"）   |
| 侧栏条目          | 文档库逐条：已打开的取会话（`document`、`dirty`）⇒⇒ 未打开的取库 |

⇒⇒ **U7 核对点** ⇒⇒ 原代码 `:905` 的 `if (currentDoc.id !== currentDocId)` 说明两者曾可能分叉 ⇒⇒ 改派生后这段自然消失 ⇒⇒ 删之前确认没有别的写入依赖它。

#### A 阶段的不变量（源 §8）

⇒⇒ 沿用文档状态的 `INV-WB-1`–`6`（见 A3.2 与 A3.9 之后的 INV 表）⇒⇒ 这里加两条 A 阶段要查的 ⇒⇒ 编号接着排、不复用：

| 编号       | 内容                                                | 谁查                           |
| ---------- | --------------------------------------------------- | ------------------------------ |
| `INV-WB-7` | 档位表的键都是会话里打开着的文档 ⇒⇒ 关文档即去掉 ⇒⇒ | 容器 ＋ 会话的联合检查（单测） |
| `INV-WB-8` | 会话的当前文档要么是打开着的某一份，要么为空 ⇒⇒     | 会话（单测）                   |

⇒⇒ **`INV-WB-1`、`INV-WB-3` 在 A 阶段怎么查** ⇒⇒ 单测：编辑、撤销、拉入之后，文档库不变、侧栏条目从会话读到新内容 ⇒⇒ 结构：U7 之后 App 里不再有 `setDocuments`、`setTabs`、`setCurrentDocId`。

### A3.6 B 阶段：布局（U8）

#### 布局的状态（源 §10.1）

```ts
interface LayoutState {
  /** 宽屏的左栏：用户的显隐选择 */
  readonly sidebarOpen: boolean;
  /** 窄屏的左栏：临时的，与宽屏的偏好分开 */
  readonly narrowSidebarOpen: boolean;
  readonly editorVisible: boolean;
  readonly previewVisible: boolean;
  /** 焦点在哪一侧：窄屏时显示那一侧 */
  readonly focusedView: 'editor' | 'preview';
}
```

⇒⇒ **只存用户的显隐意图** ⇒⇒ 窄屏不是"关掉一个" ⇒⇒ 它是"并排放不下，先显示一个" ⇒⇒ **所以"显隐的三个位"与"显示哪一个"是两回事** ⇒⇒ 前者存状态 ⇒⇒ 后者每次按当下的宽度算 ⇒⇒ **宽屏与窄屏的左栏分开** ⇒⇒ 窄屏的左栏是临时的（窗口一宽就没了）、与宽屏的偏好不是一回事。

#### 偏好的归属（源 §10.2，设计点 B 的决定）

⇒⇒ **并入容器** ⇒⇒ `softWrap`、`contentMaxWidth`、`dark`、`syncScroll` 都是**跨文档的界面选择** ⇒⇒ 归容器的 `preferences` 一片 ⇒⇒ **存盘仍是端口的事**（容器不碰存储，上层在派发之后调端口）⇒⇒ **为什么不是各自的组件** ⇒⇒ 它们在工作台这一层可见 ⇒⇒ 组件自己存就又有了第二个主人。

#### 纯规则（源 §10.3，`src/application/workbench/layout.ts`）

⇒⇒ **两个纯函数** ⇒⇒ 一个算"现在屏幕上有什么"、一个算"点一下会怎样"：

| 函数                               | 做什么                                                       |
| ---------------------------------- | ------------------------------------------------------------ |
| `layoutView(layout, narrow)`       | 派生：左栏可见、两个视图显示哪个、按钮点亮哪个、可见的有几个 |
| `togglePane(layout, pane, narrow)` | 三个开关的判断 ⇒⇒ 纯的 ⇒⇒ 可单测                             |

⇒⇒ **宽屏的规则** ⇒⇒ 最后一个可见的面板不能被关掉 ⇒⇒ 关掉它就一个都不剩 ⇒⇒ **窄屏的规则** ⇒⇒ 两个视图开关是**切换**而不是叠加 ⇒⇒ 点哪一个就显示哪一个 ⇒⇒ 被显式关掉的那一个被叫回来 ⇒⇒ **顶栏不再自己算** ⇒⇒ 它读 `layoutView` 的结果（顶栏与 App 各算一遍就有两份规则）。

#### 读数怎么进来（源 §10.4）

⇒⇒ **窄不窄是读数** ⇒⇒ 按测量层（本册 A6·测量层 §2.1）**不存**（`INV-WB-9`，编号属测量层那份）⇒⇒ **观察器在平台半边**（`core/platform/web/layout/paneObservation.ts`）⇒⇒ 它缓存那一次测量并负责失效 ⇒⇒ 缓存与失效同处 ⇒⇒ **规则把"窄不窄"当参数** ⇒⇒ 容器不存读数 ⇒⇒ 操作里带的是**当下的那一个** ⇒⇒ 操作是一次事件的记述、不是存起来的读数 ⇒⇒ **面板几何不进容器** ⇒⇒ 它只用来写样式。

#### 不变量（源 §10.5）

| 编号        | 内容                                                                        | 谁查                          |
| ----------- | --------------------------------------------------------------------------- | ----------------------------- |
| `INV-WB-11` | 三个显隐位不全是关 ⇒⇒ 至少一个面板可见 ⇒⇒ 关掉最后一个可见的会被规则挡住 ⇒⇒ | 容器（单测）                  |
| `INV-WB-12` | 窄屏不改写用户的显隐意图 ⇒⇒ 窄屏只决定显示哪一侧 ⇒⇒ 变宽后回到并排 ⇒⇒       | 规则单测                      |
| `INV-WB-13` | 显隐、焦点与偏好只有容器一个主人 ⇒⇒ 上层不另存一份 ⇒⇒                       | 结构（App 里没有那些 setter） |

### A3.7 命令盒：现行行为规则全集（U9，源 §11）

#### 流程是什么（源 §11.1）

⇒⇒ **多步操作，同一时刻一条** ⇒⇒ 流程只发操作、等端口 ⇒⇒ 不直接改 React 状态 ⇒⇒ **为什么** ⇒⇒ 状态活在渲染闭包里、逻辑却是异步跨渲染的 ⇒⇒ 每多一条流程就多一个追值的 ref。

#### 命令盒的定义（源 §11.2，2026-12-10 明确）

- 命令盒 ＝ **长度为一的队列** ⇒⇒ 一条在执行 ＋ 盒子里至多一条在等。
- **操作命令不排队** ⇒⇒ 不会有第二条在等 ⇒⇒ 第三条起一律丢弃并告警。
- 盒子不是队列的缩小版 ⇒⇒ 它只记住"下一个意图" ⇒⇒ 按下去的不都算数。
- **措辞** ⇒⇒ 一律叫"命令盒"、说"进盒子／被丢弃" ⇒⇒ 不再说"命令通道""排队"。
- **一个盒子** ⇒⇒ 所有流程进同一个盒子 ⇒⇒ **其余的丢弃** ⇒⇒ 现行口径（2026-12-09 偏离后）：连按十次 ⇒⇒ 建两份（第一条跑、第二条进盒子）、其余丢弃并告警。
- **为什么不是排队** ⇒⇒ 排队意味着"按下去的都算数" ⇒⇒ 那不是人的意图 ⇒⇒ "丢弃 ＋ 告警"比"排队"更贴近人按按钮的直觉 ⇒⇒ **不重新拒绝**：用户与程序一视同仁，差别只在**进盒子还是被丢弃**。

**三种到位的方式** ⇒⇒ ① **立刻执行**（盒子空着 ⇒⇒ 马上跑）⇒⇒ ② **进盒子等**（盒子空着但在跑 ⇒⇒ 进去等 ⇒⇒ **有时限**）⇒⇒ ③ **被丢弃**（盒子已经满了 ⇒⇒ **弹窗告诉用户**）。

**盒子的时限（默认 10 秒，可配）**

- 在盒子里等的那一条到点还没轮到 ⇒⇒ **丢弃并弹窗** ⇒⇒ 超时那一种让用户决定要不要再等一次（选「再等」回到盒子里重新计时）。
- **这 10 秒量的是什么** ⇒⇒ **进盒以后、前面那条自己在跑的时间** ⇒⇒ **等用户回答的时间不算**（前面那条在问用户 ⇒⇒ 盒子里那一条的计时暂停 ⇒⇒ 问完了从剩下的那段续上）⇒⇒ **与执行上限同一把尺** ⇒⇒ **被轮到时它的计时器清掉**。
- **为什么从进盒子起算是对的** ⇒⇒ 时限本意是"别让用户干等" ⇒⇒ 而他干等了多久 ⇒⇒ 正好就是从按下按钮算起。
- **前面那条自己跑满 10 秒 ⇒⇒ 后面那条被问一句，那是设计内的行为**、不是故障 ⇒⇒ 弹窗说"前面的操作还没结束。要不要再等一次？"——那句话是准确的。
- **测试取 0.5 秒** ⇒⇒ 单测直接调那条规矩；端到端走夹具页（自带一个半秒的盒子）。
- 改这一处的经过与证据 ⇒⇒ 见 `docs/ci-incidents.md` **CI-25**。

**占盒与破例**

- **流程里的对话框占着盒子** ⇒⇒ 关闭要问"要写回吗"、删除要问"确定吗"，那个框开着的时候盒子被占着 ⇒⇒ **别的命令进不了盒子 ⇒⇒ 被丢弃并弹窗告警** ⇒⇒ 这是"同一时刻一条"的直接后果（记在这里，免得以后被当 bug 改回去）。
- **弹窗只保留最后一条** ⇒⇒ 连按十次只弹一次 ⇒⇒ **它是破例**：这个应用的告知走通知区、不打断手头的事，这一条打断（同样记下来，免得以后被当 bug 改回去）。
- **不因超时打断** ⇒⇒ 写到一半中止会留下半截文件 ⇒⇒ 流程里等对话框是正常的 ⇒⇒ 执行超过上限只记一条诊断 ⇒⇒ 计时扣除等对话框的时间。

**入口与合并**

- **开始时重判前提** ⇒⇒ **在盒子里等着的时候**状态可能变了（要关的已经关了）⇒⇒ 流程的第一步按当下的会话与容器判断 ⇒⇒ 不成立就什么也不做。
- **同名同目标合并** ⇒⇒ 同一件事不做两遍 ⇒⇒ 正在跑的或盒子里的那一条同名同目标 ⇒⇒ 这一条不入盒 ⇒⇒ **"每次都是新的一份"的那几条不参与合并**（新建、导入、打开本机 ⇒⇒ 目标每次不同）⇒⇒ **合并会把第二次静默吞掉** ⇒⇒ 用户什么反馈都收不到。
- **流程里不进盒子** ⇒⇒ 它会排在自己后面等自己 ⇒⇒ 死锁 ⇒⇒ **重入即抛错** ⇒⇒ 步骤是普通函数、流程之间复用。
- **草稿落盘不进盒子** ⇒⇒ 它不是用户看得见的命令 ⇒⇒ 进了就会排在开着的对话框后面 ⇒⇒ 归草稿落盘器（见 A3.8）。

| 编号        | 内容                                                                                                       | 谁查                 |
| ----------- | ---------------------------------------------------------------------------------------------------------- | -------------------- |
| `INV-WB-14` | 同一时刻至多一条在执行 ⇒⇒ 盒子里至多一条 ⇒⇒ 其余的丢弃并告警                                               | 运行器（单测）       |
| `INV-WB-15` | 流程执行中不进盒子 ⇒⇒ 重入即抛错 ⇒⇒                                                                        | 运行器（单测）       |
| `INV-WB-16` | 在盒子里等超时的流程不执行、一定有通知 ⇒⇒ 执行中的流程不因超时中止 ⇒⇒ **等用户回答的时间不算进盒子的时限** | 运行器（假时钟单测） |

#### 对话框端口（源 §11.3，D3）

⇒⇒ **对话框是流程里 `await` 的一个端口** ⇒⇒ 流程写成直线 ⇒⇒ 对话框关掉就是端口返回 ⇒⇒ **运行器不解释对话框的内容**（只把"问"递出去、把"答案"递回来）⇒⇒ **一道题一次** ⇒⇒ 上一道还没答又来一道 ⇒⇒ 先把它答成取消 ⇒⇒ 不静默丢掉用户的选择（`confirmPrompt.ts` / `conflictPrompt.ts` 已是这个形状）。

#### 失败与取消之后（源 §11.4）

| 发生了什么       | 状态必须变成                                       | 为什么                               |
| ---------------- | -------------------------------------------------- | ------------------------------------ |
| 流程走完         | 没有流程在跑 ⇒⇒ 盒子里那一条接着跑                 | 同一时刻一条 ⇒⇒ 走完才能走下一条     |
| 流程抛错         | 同上 ⇒⇒ **失败被记成结果**，不是异常               | 失败也是一次正常的结束 ⇒⇒ 状态得一致 |
| 对话框中途被取消 | 流程拿到"取消"这个答案 ⇒⇒ 走它自己的取消分支       | 取消是答案，不是异常 ⇒⇒ 端口返回即可 |
| 在盒子里等超时   | 那条不执行、出盒 ⇒⇒ **调用方拿到"超时"、界面弹窗** | 有时限的丢弃 ⇒⇒ 不是静默丢弃         |
| 盒子满了         | 那条不执行 ⇒⇒ **调用方拿到"丢弃"、界面弹窗**       | 一次只下一个命令 ⇒⇒ 多余的丢掉       |

⇒⇒ **"状态一致"的意思** ⇒⇒ 跑完之后 ⇒⇒ 没有流程在跑、盒子继续、订阅者被告知。

#### 运行器的状态（源 §11.5）

| 有什么               | 谁读                    | 为什么                                                     |
| -------------------- | ----------------------- | ---------------------------------------------------------- |
| **当前在跑的那一条** | 界面（显示"进行中"）    | 同一时刻一条 ⇒⇒ 界面要能说得出是哪一条                     |
| **盒子里那一条**     | 界面（显示"等待中：…"） | 盒子里只有一条 ⇒⇒ 界面说得出在等谁                         |
| **订阅**             | 界面                    | 状态变了要重画 ⇒⇒ 与容器同一形状（`useSyncExternalStore`） |

⇒⇒ **运行器只管编排** ⇒⇒ 它不持有业务状态 ⇒⇒ 流程要改什么就发操作给容器。
⇒⇒ **不在 U9 里**（源 §11.6）⇒⇒ 不接 App（U9 只落运行器与它的单测）；流程的具体步骤归 U10a–U10d；对话框的词表归各条流程；取消一条正在跑的流程 U9 不做（中途取消对话框是**答案**、不是取消流程）。

### A3.8 装配、草稿落盘器与写回族（U10a–U11b，源 §12–13）

#### 追值 ref 与装配函数（源 §12.1–12.2）

⇒⇒ `importOpen`、`openSaved`、`nativeFlow` 三个 ref 追的都是**渲染里的闭包**（协作对象建一次、回调却要拿当下的那份）⇒⇒ **追值 ref 是症状、病根是"回调按值捕获"** ⇒⇒ 去处：`importOpen` 与 `openSaved` 是**同一件事**（"把这一份放进会话与库"）⇒⇒ 成容器与会话上的一个**稳定的打开操作**（读当下的库与会话）；`nativeFlow` 成**一条流程**、经运行器。
⇒⇒ **装配函数** ⇒⇒ 协作对象由一个普通函数一次建好 ⇒⇒ 不是状态、不进容器 ⇒⇒ **端口必须稳**：端口闭包里的东西要在**调用时**读（库与会话走 `getState()`／`sessions`，当前文档读会话的 `activeDocumentId`，不读渲染里的那份）。
⇒⇒ **`importResultBatch` 的归属**（源 §12.3）⇒⇒ 它是导入那条流程的结果、不是工作台的状态 ⇒⇒ 不进容器（容器管的是工作台：文档、档位、布局、偏好）⇒⇒ **两段式** ⇒⇒ 先"正在退场"、后"收走" ⇒⇒ 与通知存储同一形状。

#### 三条流程的步骤（源 §12.4）

| 流程     | 步骤                                                                                      |
| -------- | ----------------------------------------------------------------------------------------- |
| **新建** | 建一份空文档 ⇒⇒ 走"打开"                                                                  |
| **打开** | 已在会话或库里 ⇒⇒ 聚焦已有那一份（不覆盖草稿）；否则 ⇒⇒ 落盘 ⇒⇒ 进会话与库 ⇒⇒ 档位 `flow` |
| **导入** | 选文件/拖放 ⇒⇒ 一批一起处理 ⇒⇒ 逐份走"打开" ⇒⇒ 结果成批显示                               |

⇒⇒ **三条都是用户发起的** ⇒⇒ 撞上正在跑的流程 ⇒⇒ **进盒子**（2026-12-09 起，取代"被拒"）⇒⇒ **被丢掉的那一条要有说法**："没有执行：前面的操作还没结束"。

#### 草稿落盘器（源 §13.1，U10b 已落）

⇒⇒ 主人住在 `src/application/drafts/draftPersister.ts` ⇒⇒ App 的六处改成调它 ⇒⇒ **落盘器只管去抖与落盘** ⇒⇒ 它不知道命令盒、也不知道对话框 ⇒⇒ 边界脚本明写加一条（那一层不许引平台层与 DOM）。
⇒⇒ **`pendingSaves` 不是临时串行化** ⇒⇒ 它是按文档分开的 700ms 去抖计时器 ＋ 那一份的快照 ⇒⇒ 计时器自己会写 ⇒⇒ **独立写入者 ⇒⇒ 按分类规则是主人** ⇒⇒ **不经命令盒**（进了就会排在对话框后面，违反总体设计 §6.1"草稿自己自动落、与写回不接成一个流程"）。

| 有什么                 | 说明                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| **状态**               | 每份文档至多一条"待落盘"：计时器 ＋ 快照 ⇒⇒ 落盘失败的那份不丢（仍在会话里，下次编辑再排） |
| `queue(doc)`           | 编辑后排一次 ⇒⇒ 同一份文档重排即重置计时                                                   |
| `flush(id)`            | 去抖不等了、立即落 ⇒⇒ Ctrl+S（网页）、另存为之前、关闭之前                                 |
| `drop(id)`             | 撤掉待落的那条 ⇒⇒ Ctrl+S（桌面，写回那一步会落）、删除                                     |
| `hasPending()` ＋ 订阅 | 离开页面前的提醒读它                                                                       |
| **端口**               | 落盘（`persist`）、计时（假时钟可测）                                                      |

⇒⇒ 住哪：新纯目录 `src/application/drafts/` ⇒⇒ 计时与落盘都是端口；读写它的五处（离开提醒、关闭、立即落盘、Ctrl+S、删除）都改成调它的操作。

| 编号        | 内容                                                                        | 谁查                   |
| ----------- | --------------------------------------------------------------------------- | ---------------------- |
| `INV-WB-17` | 草稿落盘不经命令盒 ⇒⇒ 任何对话框开着时，计时到点照样落 ⇒⇒                   | 结构 ＋ 单测           |
| `INV-WB-18` | 关闭或删除之后，落盘器里没有那份文档的条目（关闭先 `flush`、删除 `drop`）⇒⇒ | 落盘器 ＋ 会话联合单测 |

⇒⇒ **候选不走（U10b 收尾结论）** ⇒⇒ 落盘器手里正是"还没存住的那一份"，若它也保管存失败的那份、库就可以只放已存住的——这一步不走：判据那条用例（`workbench-tabs.spec.ts:317`，关掉不丢、重新打开还在）是绿的、现有行为成立；走那一步要改库的含义（库是存储的镜像，牵动 U7 那条偏差）；落盘器再保管一份就是**第二个主人**、与"一份内容一个事实"相冲 ⇒⇒ 要走的时候再走，判据仍是那条用例。

#### 命令盒的落地形状（源 §13.2，U10c 已落）

⇒⇒ 规则见 A3.7，这里只留对代码的形状：运行器的队列数组改成**一个槽**、去掉拒绝分支、加盒内时限（默认 10 秒可配，时限沿用 `application/tasks/deadlines.ts` 的词汇：`now()` ＋ `schedule(delayMs, cb) → cancel`）、加重入检测与同名同目标合并（流程带 `target`）⇒⇒ 结果多了两种：**丢弃**（盒子满了）与**超时**（等太久）⇒⇒ **重入只认同步那一段**（外面点按钮撞上正在跑的要进盒子；只有流程自己调盒子才是重入）。
⇒⇒ **告警弹窗是新的一类**（`components/workspace/channelAlert.ts` ＋ `ChannelAlertDialog.tsx`）⇒⇒ 丢弃 ⇒⇒ **告知**（一个"知道了"）；等太久 ⇒⇒ **让用户决定要不要再等一次**。
⇒⇒ **端到端** ⇒⇒ 夹具页 `tests/fixtures/flows/command-box.html` **自带一个半秒的盒子**、用的是产品那些件（运行器、入口那条规矩、告警提示器、那个弹窗）⇒⇒ 为什么是夹具页：应用那份的时限是 10 秒、网页端没有一条流程跑得满 10 秒。
⇒⇒ **`pendingWrite` 消失** ⇒⇒ 它保证"另存为切换之前等写回完"（M5-11）⇒⇒ 盒子保证不重叠 ⇒⇒ 这条在结构上成立。

#### 流程与步骤（源 §13.3）

⇒⇒ **只有入口进盒子** ⇒⇒ 入口是按钮、快捷键、菜单 ⇒⇒ 一个入口一次 `runFlow` ⇒⇒ **步骤是普通的 async 函数**、流程之间复用、步骤里不调 `runFlow`（`INV-WB-15`）⇒⇒ **入口那条规矩住在应用层** `application/flows/flowEntry.ts`（丢弃要告警、等太久要问用户）。
⇒⇒ **为什么抽出来** ⇒⇒ 它原来住在 App 的一个 `useCallback` 里 ⇒⇒ 那就只能靠端到端碰 ⇒⇒ 而"等太久"那条在网页端碰不到（时限 10 秒）⇒⇒ 抽出来它能被直接调、阈值可以取 0.5 秒。
⇒⇒ **为什么要立这条** ⇒⇒ 关闭会写回 ⇒⇒ 写回可能写到新目标（`saveElsewhere`，走另存为那套）⇒⇒ 每层都进盒子 ⇒⇒ 内层排在外层后面 ⇒⇒ 死锁。

| 步骤           | 做什么                                                                        |
| -------------- | ----------------------------------------------------------------------------- |
| **落盘**       | 落盘器的 `flush`                                                              |
| **写回**       | 取冻结那一份的字节 ⇒⇒ `syncer.save` ⇒⇒ 失败报保存错误 ⇒⇒ 给"刚才那一次"的反馈 |
| **选新目标**   | 选目标 ⇒⇒ 跨目录问一句（另存为与写到新目标共用）                              |
| **另存为**     | 选新目标 ⇒⇒ 写 ⇒⇒ 成功则打开新文档                                            |
| **移出工作台** | 落盘器 `drop` ⇒⇒ 会话关闭 ⇒⇒ 容器去掉档位                                     |

#### 写回族的装配（源 §13.4，U10c 已落）

⇒⇒ `syncer`／`saver`／`saveTo` 由 `application/workspace/writeBackServices.ts` 一个函数一次建好 ⇒⇒ **装配函数住在它装配的规则旁边**（定为规则 ⇒⇒ 边界脚本不许流程层引工作区层）⇒⇒ **`diskPorts` 调用时读**（U12 之后运行环境在容器的 `startup.desktop`，U13 起装配直接读容器、不留 ref）⇒⇒ **`applyPulled` 消失**（装配直接引用"拉入草稿"这个稳定操作）⇒⇒ 对话框（`conflict`、`confirmPrompt`）已是端口形状、维持。
⇒⇒ **外部改动不是独立流程** ⇒⇒ `DocumentSyncer` 只有 `save` 一个入口 ⇒⇒ 检测外部改动、冲突对话框、拉入、写到新目标都是写回里的分支 ⇒⇒ **没有程序自己发起的"拉入"**。

#### 各入口的步骤（源 §13.5，U10d 已落）

| 入口                         | 步骤                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ctrl+S（桌面）／写回按钮** | 前提：当前文档有同步目标 ⇒⇒ 落盘器 `drop` ⇒⇒ 写回                                                                                              |
| **Ctrl+S（网页）**           | 前提：有当前文档 ⇒⇒ 落盘                                                                                                                       |
| **另存为**                   | 前提：有当前文档 ⇒⇒ 落盘 ⇒⇒ **网页端没有这个入口**（整组恒灰、那一项不在菜单里）⇒⇒ 那条流程只在桌面端存在 ⇒⇒ 另存为（等写回由盒子保证，M5-11） |
| **关闭**                     | 前提：仍打开着 ⇒⇒ `closeTabBeforeClose`（落盘、确认、写回都是步骤）⇒⇒ 移出工作台                                                               |
| **删除**                     | 前提：仍在库里 ⇒⇒ 确认 ⇒⇒ 移出工作台 ⇒⇒ 库删除                                                                                                 |

⇒⇒ **每条的前提都在开始时重判**（在盒子里等着的时候可能已经不成立）⇒⇒ 提问走运行器的那个端口 ⇒⇒ **关两个标签页不是同一件事**（入口带目标、同名同目标才合并）⇒⇒ 库在调用时读 ⇒⇒ **失败是结果** ⇒⇒ 盒子把失败收成结果 ⇒⇒ **调用方要接住它**，没人接就没人报。
⇒⇒ **写回 B 阶段偏差（源 §13.6，四条已收口）** ⇒⇒ `importBusy` 已落为派生（派生自命令盒状态"有导入在跑或在盒子里"、与"等待中"的显示同一次订阅）；装配函数住在规则旁边定为规则；U10a 三条流程"撞上即被拒"随命令盒改为进盒子（U10c 落）；`nativeImporter` 死代码删除（U10b）。

#### 预览错误归属（源 §13.7，设计点 D-e，2026-12-09 已裁）

⇒⇒ **预览视图只有一个家：运行时**
⇒⇒ **① 激活失败 ⇒⇒ 运行时自己报** ⇒⇒ `activate` 接住抛错、放进自己的视图、通知订阅者。
⇒⇒ **② 运行时缺席 ⇒⇒ 那不是"预览视图里的错误"** ⇒⇒ 那是"预览引擎起不来" ⇒⇒ 它归 App 自己那一项 ⇒⇒ **不进预览视图**。
⇒⇒ **界面上那一份视图是派生的** ⇒⇒ `derivePreviewView` ⇒⇒ 三种情形：眼下那一份／还没轮到／引擎起不来 ⇒⇒ **App 不再往预览视图里写** ⇒⇒ `INV-WB-3`（派生与订阅没有写入点）恢复成立。
⇒⇒ 源 §13.8 其余三项均已收口：`positionedNode` 下放 `usePreviewPlacement`（U11b 落）；CI-21 已裁（见 A3.9）；App 引平台层已裁（见 A3.9）；"不引 DOM 测量"的门禁接在 L4 的 `check-layout-readings` 上、不另起一套。

### A3.9 D 阶段：启动、通知与终态门禁（U12/U13，源 §14）

#### 启动归容器（源 §14.1，U12 已落）

⇒⇒ **启动是一次性的过程 ⇒⇒ 它的结果不是通知** ⇒⇒ 通知是"运行中出了事"、启动的结果是"这一次起成了没有" ⇒⇒ 启动那几样归容器的一档：

| 那一档里有什么  | 是什么                           | 谁读                          |
| --------------- | -------------------------------- | ----------------------------- |
| `status`        | `loading` ／ `ready` ／ `failed` | App（起没好之前不渲染工作台） |
| `error`         | 读不出来的那一句                 | 启动横幅                      |
| `warnings`      | 存储警告那几条                   | 启动横幅                      |
| `recoveryCount` | 可恢复的有几份                   | 启动横幅 ＋ 恢复备份的入口    |
| `desktop`       | 运行环境（启动时测得）           | 顶栏与侧栏的形状              |

⇒⇒ **失败各归各的表面** ⇒⇒ `storage-unreadable`（读不出来）**留在启动横幅**；`storage-corrupted`（恢复备份）**留在那条横幅**；`preview-unavailable`（预览起不来）**留在预览面板** ⇒⇒ 三处都不在 `notifiesUser` 里 ⇒⇒ **一条事实、三处各自**。
⇒⇒ 离开页面前的提醒已由草稿落盘器的 `hasPending` 落地（U12 不再做这一件）；恢复备份的下载是**一个动作**、不是状态。
⇒⇒ **CI-21（源 §14.2，一句）** ⇒⇒ 未定位的偶发失败恰在 U12 要动的通知 ⇒⇒ 探针已武装（夹具上 `window.__probeState()` ＋ 变异观察器，只在 `?probe=1` 时装上）⇒⇒ **没结论就不迁**、先记故障档案。

#### 终态门禁条款（源 §14.3，U13）

⇒⇒ **三条** ⇒⇒ ① **App 不直接调模型所管状态的 `set*`** ⇒⇒ ② **App 的 `useState` 只存界面局部临时状态** ⇒⇒ ③ **App 不持有业务 ref**。
⇒⇒ **"业务 ref"只有两类** ⇒⇒ **协作对象**（装配出来的、不含界面状态的那种）与**视图把手**（DOM 节点、预览读数）⇒⇒ **没有第三类**（2026-12-10 改）：原第三类"端口的当前那一份"（如 `diskPorts`）的值是**派生的**——选哪一套只看运行环境、U12 后在容器 ⇒⇒ ref 与同步它的 effect 都多余、装配里调用时读容器即可 ⇒⇒ 行为不变（运行环境测得之前读到 `false`、选网页那套，与原 ref 初值一样），还少了"effect 跑完之前那一小段读到旧值"的窗口。
⇒⇒ **运行时是个壳**（2026-12-10 定）⇒⇒ 壳从第一帧就在：构造不建 worker，订阅、视图、产物缓存、渲染配置版本首帧就有、跨起停都在，App 用 ref 持有 ⇒⇒ 引擎由它起停：挂载 effect 里 `start()`、清理时 `stop()`，每次 `start()` 新建一代内层运行时（内层 `dispose` 是终态、不能复用）⇒⇒ 没在跑时什么也不做（`activate`、`clear` 不抛错、不写视图）⇒⇒ "引擎起不来"仍归 App（`start()` 抛错、App 接住设 `previewUnavailable`，壳不存失败状态——D-e 不改）⇒⇒ 激活不会早于起引擎（挂载 effect 声明在激活 effect 之前，React 保证顺序，不另做"起来后补做激活"）⇒⇒ 停掉的那一代晚到的结算无害（`refresh` 只读当前这一代，不记"第几代"）。
⇒⇒ 为什么当初要把运行时放进状态：构造即建 worker、worker 要在清理时释放、要经得起 StrictMode 挂两次 ⇒⇒ 那个"它来了"的信号是在给绑在一起的两件事补一根线 ⇒⇒ 壳的定案取消了这根线。
⇒⇒ **门禁的形式** ⇒⇒ 一个脚本、接在 L4 的 `check-layout-readings` 上、**不另起一套** ⇒⇒ **名单只住在门禁脚本里**：脚本是唯一的事实，文档那一份是抄给人看的、抄本会烂。
⇒⇒ **三个开关留在 App** ⇒⇒ 下放子组件只会让开关搬家、不会让它有主人 ⇒⇒ 两个渲染分支已合成一条 return（没有文档时是 `emptyWorkspace`、有文档时是工作台，`<Sidebar>` 只接一次）。
⇒⇒ **App 引平台层**（源 §14.4）⇒⇒ **App 是组合根 ⇒⇒ 它可以装配平台半边** ⇒⇒ "不引平台层"管的是应用层（`src/application` 不许引平台半边，边界脚本已判）⇒⇒ U13 的门禁不重复造这条、扩在 L4 那条上。
⇒⇒ C 阶段的偏差（源 §14.5）已逐条落在设计里（草稿落盘器、命令盒与它的合并、预览错误归属、预览自己那份视图）⇒⇒ D 阶段自己那条：预览"被重建了没有"那个标记**只在真的放了位置之后才记**。

### A3.10 E 阶段：命令层、结果端口与视图端口（U14a–c，源 §15）

#### 落点：新开一层 `src/application/commands/`（源 §15.1）

⇒⇒ 流程正文（新建、导入、写回、另存为……）原先还在 App ⇒⇒ 它要同时用到：工作区的服务、会话、容器、草稿落盘器、命令盒的入口、提示文案 ⇒⇒ 现有纯目录没有一个能全引（工作区只许引工作区、会话、任务、产物缓存；流程层只许引流程层；放宽工作区的白名单等于让服务层知道容器与命令盒、层次就塌）⇒⇒ **所以新开一层：命令层** ⇒⇒ 名字跟命令盒走：**命令 ＝ 入口 ＋ 步骤**。

| 命令层可以引                                                                                                                                                 | 不可以引                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| 流程层（`runFlow` 的类型、`FlowDialogRequest`）、工作区、会话、容器、草稿落盘器、提示文案（`messages`、`messageCategories`、`notices`）、`core/model` 等纯根 | 平台层（`core/platform/`）、React、组件、展示层 |

⇒⇒ **谁引命令层** ⇒⇒ 只有 App（组合根）⇒⇒ 别的层不引它、它在应用层的最上面 ⇒⇒ 边界脚本加一条（与 `drafts`、`flows` 同形：`commandRoot`、`commandPure`、白名单）。

#### 结果端口：步骤只说"出了什么结果"（源 §15.2）

⇒⇒ 流程正文里给界面的反馈有四种出口 ⇒⇒ 前三种是 App 的界面局部状态、第四种是平台层的函数（命令层是纯的、引不到）⇒⇒ 都做成一个端口、App 实现：

```ts
interface CommandResults {
  /** 通知区的一条（原 pushNotice） */
  notice(notice: {tone: NoticeTone; message: string}): void;
  /** 操作错误那一行；空串＝清掉（原 setActionError） */
  actionError(message: string): void;
  /** 导入、打开的逐项结果，两段式（原 setImportResults，源 §12.3） */
  importResults(items: ImportItemResult[]): void;
  /** 失败上报，带类别与诊断（原 reportFailure，平台层） */
  failure(report: {
    category: MessageCategory;
    message?: string; // U14c 补：落盘失败要说是哪一份、第几版
    detail?: string;
    cause?: unknown;
  }): void | Promise<void>;
}
```

- **文案在步骤里拼** ⇒⇒ 文案本来就住应用层 ⇒⇒ 步骤拼好交出去、App 只管显示 ⇒⇒ 不在 App 里再做一层"结果 → 文案"的映射。
- **不加第五种** ⇒⇒ 有新的反馈形式时先问它是不是这四种之一。
- **`failure` 可以是异步的** ⇒⇒ 步骤 `await` 它、与原来 `await reportFailure` 的先后一致；`message` 是第四种多一个字段（落盘失败要说是哪一份、第几版）、不是第五种出口。
- **定位串要跳两帧** ⇒⇒ `reportFailureThrough` 放在**平台层**（与 `reportFailure`、`reportAsync` 同住；放在 App 里端口实现是组件体内的箭头函数、没法直接测）⇒⇒ 栈从上往下：①`reportFailureThrough` 自己 ②App 的端口实现（转发者）③命令层里调 `results.failure` 的那一行，要的是 ③ ⇒⇒ **约定只给"恰好隔一层的转发者"用**、转发者自己不再包第二层 ⇒⇒ **单测要比行号**：调用处自己用 `new Error().stack` 记下那一行、断言日志里的定位就是它，变异（跳一帧）必须红。

#### 视图端口：只有一个方法（源 §15.3）

```ts
interface CommandView {
  /** 把当前文档的选区与横向滚动记进会话（原 capturePosition） */
  capturePosition(): void;
}
```

⇒⇒ **为什么只有一个** ⇒⇒ 逐个核过 ⇒⇒ 流程正文碰编辑器把手的只有 `capturePosition` ⇒⇒ `selectDocument`、`openIntoWorkbench` 进命令层、**第一步调 `view.capturePosition()`**、端口的形状不变 ⇒⇒ **预览运行时也是一个端口** ⇒⇒ 命令层收一个窄端口 `{forget(id), clear()}`。

#### 装配（源 §15.4）

⇒⇒ **一个普通函数，一次建好** ⇒⇒ `createCommands(deps): Commands` ⇒⇒ App 里 `useRef(createCommands(...)).current`、与别的协作对象同形：

| 收什么（deps）                                                                                                                                       | 给什么（Commands）                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 协作对象：`sessions`、`workbench`、`drafts`、`contexts`、`sourceBytes`、写回族服务、导入服务 ⇒⇒ `runFlow`（命令盒入口）⇒⇒ 三个端口：结果、视图、预览 | 入口：新建、导入、打开（本机）、原生批量、写回、另存为、Ctrl+S、关闭、删除、切到某文档 ⇒⇒ 步骤：落盘（给草稿落盘器当 `persist`） |

- **入口在命令层里调 `runFlow`** ⇒⇒ App 只把入口接到按钮、快捷键、菜单。
- **渲染期的值不进来** ⇒⇒ 当前文档、运行环境都在步骤开始时从会话与容器读（A3.7"开始时重判前提"）⇒⇒ `importBusy` 这类派生的守卫也改成开始时读命令盒的状态。
- **U14b 补的四样依赖**（按代码核过）：`library: {save, create}` 窄端口（打开要存、新建要建一份空文档，原函数在 `core/storage/` 不是纯的、引不到）；`imports: {web, native}`（导入服务的两个执行者，结构类型、不引平台层的工厂）；`flows`（命令盒的 `state()`——"导入在跑就不新建"在调用时读命令盒，`importBusy(state)` 住命令层、App 渲染时也用它）；`releaseNativeFile(key)`（本机文件没人接手时放掉凭据，原函数在平台层）。
- **不加端口的一处** ⇒⇒ 命令盒的 target 由 `createRenderNonce()` 改为**命令层里的计数**（只为每次按下各算各的、不被合并，本会话里唯一就够、行为不变）。
- **互相要的都改成调用时取** ⇒⇒ 导入服务的 `open` 改为 `(doc) => commands.openDocument(doc)`；落盘器的 `persist` 端口改为 `(doc) => commands.persist(doc)`。
- **族与族之间共享步骤在命令层里接** ⇒⇒ 另存为成功后用"打开进工作台" ⇒⇒ `createCommands` 先建打开族、再把它的 `openIntoWorkbench` 交给写回族 ⇒⇒ 不经 App。

#### 留在 App 的（源 §15.5）

⇒⇒ 装配与订阅：三个端口的实现（显示通知、错误行、导入结果；`capturePosition` 读编辑器把手）⇒⇒ 视图处理函数（面板开关、模式切换等一两行的）⇒⇒ 平台 effect（原生拖放的监听，回调里调命令层的入口）⇒⇒ 渲染（U15 拆）。
⇒⇒ **选文件的对话框留在 App** ⇒⇒ 打开（本机）的对话框是平台的事、与原生拖放的监听同一类 ⇒⇒ 选完、拖完都交给同一个入口 `commands.openNative(files)` ⇒⇒ 命令层不知道文件是选来的还是拖进来的 ⇒⇒ 对话框本身打不开的那次上报也留在 App。

#### 不变量（源 §15.6）

| 编号        | 内容                                                                    | 谁查                                                          |
| ----------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| `INV-WB-19` | 命令层不引平台层、React、组件、展示层 ⇒⇒ 别的层不引命令层 ⇒⇒            | 边界脚本                                                      |
| `INV-WB-20` | 命令层的入口不读渲染期的值 ⇒⇒ 当前文档、运行环境、是否忙都在开始时读 ⇒⇒ | 单测（排队后状态变了的用例）＋ 结构（装配只收协作对象与端口） |

#### 单元与落地（源 §15.7）

⇒⇒ U14a：命令层骨架（目录、边界、`createCommands`、三个端口）＋ 写回族（写回、写到新目标、另存为、Ctrl+S、写回按钮）；U14b：打开与导入（切到某文档、打开进工作台、新建、导入、打开本机、原生批量）；U14c：关闭、删除、落盘（`persist` 给落盘器）、`removeSession` ⇒⇒ **骨架随 U14a 落**（第一批搬进来的就是用它的，骨架不会空着）。
⇒⇒ **三族都已落地** ⇒⇒ `writeBackCommands`、`openCommands`、`closeCommands` ⇒⇒ U14c 补的两处形状：文档库的窄端口多了 `remove`、端口挪到 `ports.ts` 三族共用一个 `CommandLibrary`（各族只用自己那几样；为什么共用：`CommandDeps` 同时继承三族的依赖、同名属性类型不同就合不起来）。

#### U15 渲染骨架（源 §15.8，一句）

⇒⇒ 骨架用插槽不用数据（`components/workbench/WorkbenchLayout.tsx` 只收 `ReactNode` 插槽与两三个开关；空工作区外壳不重复、各一个组件 `WorkbenchEmpty.tsx`，App 在所有 hook 之后提前返回），编辑器与预览两格、四个对话框与导出/路线图弹窗、顶栏状态栏留在 App 收成局部常量；字数行数进 `useDocumentDerived`（状态栏那个数单列一个字段、保留原口径）⇒⇒ **换的是结构、不是行数**（实际只少 16 行，`return` 从 280 行的一棵树变成一个骨架加七个插槽）。

#### U17 启动流程（源 §15.9，一句 ＋ `INV-WB-21`）

⇒⇒ 启动那条加载、恢复、结算的链搬出 App 成纯函数 `startWorkbench`（`application/workbench/startup.ts`；启动不是用户发起的、**不进命令盒**）⇒⇒ 生命周期（`markAppReady()`、`runtime.start()/stop()`、`drafts.dispose()`）留在 App ⇒⇒ `cancel` 替代原来的 `active` 标志、端口都是窄的（单测用假端口记调用顺序）⇒⇒ 恢复备份的下载要 DOM（`Blob`、`<a download>`）、留在 App ⇒⇒ 行为逐条照旧：加载成功 ⇒⇒ `library.loaded` ⇒⇒ 有文档就打开第一份；加载失败仍查备份；查备份失败错误只在之前没有时记（加载那一句优先）、份数记 0；最后发一次 `startup.settled`（有错误 `failed`、否则 `ready`）；取消之后不进库、不打开、不结算、**上报照发**。

| 编号        | 内容                                                                      | 谁查 |
| ----------- | ------------------------------------------------------------------------- | ---- |
| `INV-WB-21` | 启动只结算一次 ⇒⇒ 取消之后不再写容器与会话 ⇒⇒ 结算前每个分支都先报再记 ⇒⇒ | 单测 |

⇒⇒ 要测的七个分支：成功有文档、成功无文档、加载失败、查备份失败、两者都失败（错误取加载那一句）、加载完成前取消、加载完成后查备份前取消 ⇒⇒ 每条都比对端口的调用序列。

### A3.11 状态域：写回目标状态（源：write-back-status-2026-12-19）

⇒⇒ **职责** ⇒⇒ 写回目标的状态 ⇒⇒ **五个封闭状态** ⇒⇒ 跨语言一份事实 ⇒⇒ 原生侧归类、应用侧按状态选处理。
⇒⇒ **边界** ⇒⇒ 只管**状态的名字与含义**（那是跨语言的那一份）⇒⇒ 检测与处理分开：原生侧一处分类、应用侧一处处理 ⇒⇒ 写出字节、复核摘要、原子替换那些**机制**不在这里 ⇒⇒ 那是 `files/io.rs` 的事。

`statuses`（五封闭状态）：

```json
[
  {
    "id": "ready",
    "meaning": "在、还是那一版、可以写",
    "outcome": "写进去了 ⇒⇒ 这一次成了"
  },
  {
    "id": "changed",
    "meaning": "在、但被外部改过",
    "outcome": "交给用户决定 ⇒⇒ 不动它"
  },
  {
    "id": "missing",
    "meaning": "不在了",
    "outcome": "提示是否继续 ⇒⇒ 用户说了继续才创建"
  },
  {
    "id": "unwritable",
    "meaning": "在、但写不进去（没权限 / 被占用）",
    "outcome": "提示是否另存"
  },
  {
    "id": "invalid",
    "meaning": "授权没了（句柄失效）",
    "outcome": "与写不进去同一支 ⇒⇒ 提示是否另存"
  }
]
```

⇒⇒ **两侧名单（enforcement）** ⇒⇒ web：`tests/unit/write-back-status.test.ts`；native：`src-tauri/src/files/access.rs` ⇒⇒ **两侧各跑一遍同一份名单 ⇒⇒ 一边多一个状态 ⇒⇒ 那边就红** ⇒⇒ **与 `scripts/check-message-vocabulary.ts` 同一手法**（两侧对账 ⇒⇒ 不漂）。
⇒⇒ **事实源** ⇒⇒ `docs/design/contracts/write-back-status.json`（`check:contracts` 门禁校验强制点）⇒⇒ 规则文字与 JSON 逐字一致、对账以 JSON 为准 ⇒⇒ `version: 1`。

### A3.12 状态域：同步状态（源：sync-status-2026-12-19，判定十条）

⇒⇒ **先分清两个族（与下一节并排看）** ⇒⇒ `INV-SYNC-1..10`（本节）是**"那个文件现在是什么状态"的判定十条**；`INV-SYNC-1..20`（下一节，自总体设计 V0.2.11 §4.3 迁入）是**视图同步的验收二十条** ⇒⇒ 编号撞号、族不同 ⇒⇒ 引用时说清是哪一族。
⇒⇒ **职责与边界** ⇒⇒ 那个文件现在是什么状态 ⇒⇒ 同步状态那一族、一份事实 ⇒⇒ 只管**状态怎么判**与**状态区那几行** ⇒⇒ 关标签要问的那件在 `close-tab.json`、写回那族在 `write-back-status.json`。

| 编号          | 规则                                             | 强制点                                                                           |
| ------------- | ------------------------------------------------ | -------------------------------------------------------------------------------- |
| `INV-SYNC-1`  | **刚打开不显示未同步** ⇒⇒ ⇒④                     | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-2`  | **目标不在了就说目标不在了，不说已同步** ⇒⇒ ⇒④   | `tests/unit/document-file-context.test.ts`, `tests/unit/sync-status-row.test.ts` |
| `INV-SYNC-3`  | **写回失败优先于基线** ⇒⇒ 基线相等也说失败 ⇒⇒ ⇒④ | `tests/unit/document-file-context.test.ts`, `tests/unit/sync-status-row.test.ts` |
| `INV-SYNC-4`  | **写回成功或反向同步都把失败清掉** ⇒⇒ ⇒④         | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-5`  | **没有「改绑」这个动作** ⇒⇒ ⇒④                   | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-6`  | **同一个文件再来一次是聚焦，不是新建** ⇒⇒ ⇒④     | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-7`  | **关掉文档，句柄跟着放掉** ⇒⇒ ⇒④                 | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-8`  | **上下文里不留摘要副本** ⇒⇒ ⇒④                   | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-9`  | **没有同步目标时那一行整行不显示** ⇒⇒ ⇒④         | `tests/unit/sync-status-row.test.ts`                                             |
| `INV-SYNC-10` | **已同步与未同步各说各的** ⇒⇒ ⇒④                 | `tests/unit/sync-status-row.test.ts`                                             |

⇒⇒ 规则文字与 JSON 逐字一致；对账以 `docs/design/contracts/sync-status.json` 为准（`check:contracts` 门禁校验强制点）⇒⇒ `version: 1`。

### A3.13 视图同步（验收二十条，整节原样迁入）

⇒⇒ 以下整节自 工作台模型（本册 A3） §16 **原样迁入、一个字未改**（它是唯一事实源、代码按号引用）⇒⇒ 与上一节的判定十条是两个族。

### 16. 视图同步（2026-12-20 自总体设计 V0.2.11 §4.3 迁入）

⇒⇒ **来源** ⇒⇒ 原文是总体设计 V0.2.11 的 §4.3（2026-12-05 回填版）与其验收条目里的 `INV-SYNC` 族 ⇒⇒ 总体设计删除后**本节是视图同步口径的唯一落点** ⇒⇒⇒④
⇒⇒ **编号对照** ⇒⇒ 原文 §4.3.n 对应本节 §16.(n+1)、原文 §4.3 节头对应 §16.1 ⇒⇒ 原文里的内部互引已改指本节小节 ⇒⇒ 配套文档（preview-placement-race（随 1.0.0 清理移出主树，git 历史可回溯）、measure-not-replicate（随 1.0.0 清理移出主树，git 历史可回溯）、document-info-layer（随 1.0.0 清理移出主树，git 历史可回溯）、app-layer-slimming（随 1.0.0 清理移出主树，git 历史可回溯）、[ci-incidents](../ci-incidents.md)）对"总体设计 §4.3"的引用同日改指本节 ⇒⇒⇒④
⇒⇒ **只迁规则、不迁执行流水** ⇒⇒ `INV-SYNC` 编号原样保留、不并入 `INV-WB` ⇒⇒⇒④

#### 16.1 节头与约定（原文 §4.3 节头）

⇒⇒ 大纲、编辑器、HTML 预览三栏共享同一份内容 ⇒⇒ **视图同步是它们之间的联动规则** ⇒⇒ `INV-SYNC-n` 编号由代码按号引用 ⇒⇒⇒④
⇒⇒ **两条现行约定** ⇒⇒ offset 用 JS UTF-16 代码单元、line/column 从 1 起 ⇒⇒ 须验中文/emoji/换行的映射 ⇒⇒ 节点 ID 一次修订内唯一、重解析尽力匹配、**不承诺永久稳定** ⇒⇒ 语法错误定位到源区块、保留可编辑 ⇒⇒ 单图表失败不阻止阅读 ⇒⇒⇒④
⇒⇒ **2026-12-05 修订说明** ⇒⇒ 不再从滚动事件判断来源 ⇒⇒ 状态空间收敛 ⇒⇒⇒④

#### 16.2 前提：单一操作与顶层门限（原文 §4.3.1）

⇒⇒ **任一时刻只有一个用户操作** ⇒⇒ 由顶层输入门限保证 ⇒⇒ 并发输入弹出对话框打断 ⇒⇒ 不判断、不合并 ⇒⇒⇒④
⇒⇒ **输入分三路** ⇒⇒ 键盘、指针、滚轮 ⇒⇒ 修饰键不算一路 ⇒⇒ 两根手指是两路 ⇒⇒⇒④
⇒⇒ **非组合多键（B+D）一律隔离** ⇒⇒ 滚键用 `KeyboardEvent.repeat` 区分 ⇒⇒ 两条判定规则、**不定时间常数** ⇒⇒⇒④
⇒⇒ **已知限制** ⇒⇒ 重复延迟内的 B+D、以及关闭系统按键重复时，拦不下 ⇒⇒⇒④
⇒⇒ **滚轮串** ⇒⇒ 从第一下到 100ms 静默算一路进行中 ⇒⇒ 任何两路交叠、不分先后，都打断 ⇒⇒ 100ms 取自 Chromium/WebKit 引擎锁定窗口（`INV-SYNC-16`）⇒⇒⇒④
⇒⇒ **判断只看输入信号、不看视图** ⇒⇒ 仅平台标明惯性（`WheelEvent.momentum`）不算输入 ⇒⇒⇒④
⇒⇒ **门限只管冲突、不管意图** ⇒⇒ 意图由位置同步的"输入视图"判据答 ⇒⇒ 惯性期间滚动被准入是已接受的后果 ⇒⇒⇒④
⇒⇒ **输入视图** ⇒⇒ 由最近被接受的输入落点决定 ⇒⇒ 放置写到输入视图（就绪对齐预览）才清空 ⇒⇒⇒④

#### 16.3 三栏与权威（原文 §4.3.2）

⇒⇒ **编辑器持内容**、是事实默认的测量来源 ⇒⇒ **预览是派生** ⇒⇒ **大纲是标题索引** ⇒⇒ 三栏不互相写位置 ⇒⇒⇒④
⇒⇒ **三条同步路径** ⇒⇒⇒④

| 路径        | 性质 |
| ----------- | ---- |
| 编辑器→预览 | 写   |
| 预览→编辑器 | 写   |
| 编辑器→大纲 | 读   |

⇒⇒ **大纲→编辑器不是同步路径、是导航** ⇒⇒⇒④
⇒⇒ **每次只有一个视图被操作 ⇒⇒ 事实只写一次** ⇒⇒⇒④
⇒⇒ **同步联动 1.0 必需、默认开启** ⇒⇒ "同步滚动"开关只暂停两条写边 ⇒⇒ 大纲定位仍可用 ⇒⇒ 重开时预览对齐编辑器 ⇒⇒ 此处 HTML 指应用内阅读/A4 预览 ⇒⇒⇒④
⇒⇒ **用户动作×三栏行为表**覆盖五种动作 ⇒⇒ 大纲选中、编辑器滚动、预览滚动、编辑、拖宽度 ⇒⇒ 每种动作的事实怎么写归 §16.4 ⇒⇒⇒④

#### 16.4 唯一事实（原文 §4.3.3）

⇒⇒ **位置事实每个 docId 一份、五个字段** ⇒⇒ `docId`、`line`、`pixel`、`block`、`chapter` ⇒⇒ 测量来源：line/pixel 取编辑器行盒、block 取预览块顶、chapter 取编辑器视口中心（与 §16.5、§16.9 的细则一致）⇒⇒⇒④
⇒⇒ **没有历史** ⇒⇒ 切回文档两栏按它放置 ⇒⇒ **编辑器自己放回自己、当拍**（2026-12-12 补，依据 [故障档案](../ci-incidents.md) CI-22）⇒⇒ 读者改的内容不放（帧末才改写 ⇒⇒ 放回会撤掉读者输入）⇒⇒⇒④
⇒⇒ **只属于位置同步** ⇒⇒ 不含内容基线、选区、横向滚动、同步关闭时预览的位置 ⇒⇒ 内容同步不成立时 `block` 置 null ⇒⇒⇒④
⇒⇒ **由上层测量、视图不提交** ⇒⇒ 触发时测量、帧末放置 ⇒⇒ 测量不能留到帧末（否则量到浏览器改过的位置）⇒⇒ 同一帧内后到的触发覆盖先到的（`INV-SYNC-1`、`INV-SYNC-6`）⇒⇒⇒④
⇒⇒ **当前文档由端口询问** ⇒⇒ 不靠切换事件 ⇒⇒ 忘派会静默落空 ⇒⇒⇒④
⇒⇒ **编辑器未挂载量不到 ⇒⇒ 不改写** ⇒⇒⇒④
⇒⇒ **两栏是事实的投影**（pixel 夹到当前行高以内）⇒⇒ 事实取代会话像素、锚点、面板记账等其他位置副本 ⇒⇒⇒④

#### 16.5 共享坐标：源行与块边界（原文 §4.3.4）

⇒⇒ 以 IR 的 `sourceRange`/`data-node-id` 建双向区块映射 ⇒⇒ 跨栏对齐按"视口顶部对应的源行" ⇒⇒ 优先源行锚点 ⇒⇒ **不用全文滚动比例** ⇒⇒⇒④
⇒⇒ **两侧可命中的位置不同 ⇒⇒ 共享坐标取块起始源行**（`INV-SYNC-3`）⇒⇒⇒④
⇒⇒ **位置取自实际排布**（编辑器行盒、预览块顶的实像素）⇒⇒ 不用几何模型推算（`INV-SYNC-4`）⇒⇒⇒④
⇒⇒ **先算像素、后算行** ⇒⇒ 判定用**包含**、不用邻近与容差（`INV-SYNC-14`）⇒⇒⇒④
⇒⇒ **行首与块顶落在浏览器的像素网格上**（scrollTop 取整问题）⇒⇒ 代价是与真实行首差 ≤ 半像素 ⇒⇒⇒④
⇒⇒ **落位精确命中、不在块之间插值**（插值会把行距当段距）（`INV-SYNC-5`）⇒⇒⇒④
⇒⇒ **源行与块是多对一** ⇒⇒ 这是块级近似的代价 ⇒⇒ 非文本块只保证区块内近似 ⇒⇒ 折叠需展开 ⇒⇒ 文尾在合法最大滚动位置定位、不加伪正文 ⇒⇒⇒④

#### 16.6 操作与视口：有限的变化来源（原文 §4.3.5）

⇒⇒ **用户操作是有限集合** ⇒⇒ 操作×输入视图×两栏视口的影响表覆盖：滚动编辑器、滚动预览、编辑、点大纲、拖宽度与改窗宽、切文档与档位与同步开关 ⇒⇒⇒④
⇒⇒ **两栏视口的变化来源各自封闭、互不监听** ⇒⇒⇒④
⇒⇒ 编辑器视口只因这些而变：用户输入、大纲点击、跟随预览、切文档恢复 ⇒⇒⇒④
⇒⇒ 预览视口只因这些而变：用户输入、对齐编辑器 ⇒⇒⇒④
⇒⇒ **除此之外无事件移动视口** ⇒⇒⇒④
⇒⇒ **拖动宽度不改变视口** ⇒⇒ 预览页面尺寸不变、编辑器保持视口顶部逻辑行 ⇒⇒ 既不引发内容同步、也不引发位置同步（`INV-SYNC-19`）⇒⇒⇒④

#### 16.7 两个触发与 ready（原文 §4.3.6）

⇒⇒ **位置同步只有两个触发** ⇒⇒ ①用户输入移动了输入视图的视口 ⇒⇒ ②预览变得可对齐（内容就绪、从隐藏到显示、档位切换）（`INV-SYNC-18`）⇒⇒ 触发只表明"要对齐"、不携带位置 ⇒⇒ 落位按 §16.4 的规则结算 ⇒⇒⇒④
⇒⇒ **键盘落点** ⇒⇒ 两栏滚动区都可聚焦 ⇒⇒ 落点不在时兜底记成编辑器、该次视口变化不算数（2026-12-12 补）⇒⇒⇒④
⇒⇒ **程序放置不是输入** ⇒⇒ 只写非输入视图 ⇒⇒ 写到输入视图的唯一情形随即清空（`INV-SYNC-7`）⇒⇒⇒④
⇒⇒ **内容同步与位置同步各有 ready**（位置 ready ＝ 没有欠着的放置）⇒⇒ 两者都 ready 才响应输入 ⇒⇒ 不追认 ⇒⇒ 变 ready 时按当前状态重新对齐（`INV-SYNC-17`）⇒⇒⇒④
⇒⇒ **ready 只约束跨栏** ⇒⇒ 编辑器自身滚动与大纲派生不受影响 ⇒⇒⇒④
⇒⇒ **放置不在事件回调里发生** ⇒⇒ 帧末做一次 ⇒⇒ 不启平滑动画 ⇒⇒⇒④

#### 16.8 内容同步的基线（原文 §4.3.7）

⇒⇒ **视图同步分两层** ⇒⇒ 内容同步（预览显示哪份内容 ⇒⇒ 由生产过程保证、产物按内容身份寻址）与位置同步（两栏对齐同一内容的同一行）⇒⇒⇒④
⇒⇒ **位置同步以内容同步为基线** ⇒⇒ 基线不成立时不做、**没有补偿**（`INV-SYNC-11`）⇒⇒⇒④
⇒⇒ **基线判据是内容身份**（全文哈希 `mdHash`）⇒⇒ **不是"状态是 ready"**（编辑后产物切换前有一帧状态仍是 ready）（`INV-SYNC-12`）⇒⇒⇒④
⇒⇒ **基线只答成立与否** ⇒⇒ 不判断产物是否追平 ⇒⇒ 缓存内容与视图同步事实各自一处、不互相推导 ⇒⇒⇒④
⇒⇒ HTML 落后时显示侧提示"更新中"、此期间不做位置同步 ⇒⇒ 生产侧产物不得携带旧内容块的位置 ⇒⇒ 图片/字体/公式/图表资源高度变化归内容同步 ⇒⇒ 预览最大宽度改变页面尺寸也归内容同步 ⇒⇒⇒④

#### 16.9 大纲：派生与导航（原文 §4.3.8）

⇒⇒ **大纲当前章节只由编辑器视口中心判定** ⇒⇒ 编辑器视口变化（含高度）时重算 ⇒⇒ 滚动预览时大纲仍强调编辑器中心章节——单一数据源的代价（`INV-SYNC-9`）⇒⇒⇒④
⇒⇒ **中央＝可用内容视口的垂直中心、不是光标** ⇒⇒ 章节取中心源位置之前最近的标题、按层级定最深所属 ⇒⇒ 文首无标题区不假指第一章 ⇒⇒ 重复标题用节点身份/源位置区分 ⇒⇒⇒④
⇒⇒ **对齐参照点是视口顶部、大纲参照点是编辑器中心** ⇒⇒ 两者不互相推导 ⇒⇒⇒④
⇒⇒ **大纲点击是导航**（`INV-SYNC-2`、`INV-SYNC-10`）⇒⇒ 应用把编辑器放到标题行 ⇒⇒ 预览由编辑器→预览跟上 ⇒⇒ 不记目标 ⇒⇒⇒④
⇒⇒ **显式选中与滚动派生的当前章节分开存储** ⇒⇒ 定位完成显示选中项 ⇒⇒ 下一次输入再按中心更新 ⇒⇒⇒④
⇒⇒ **表达** ⇒⇒ 稳定行高加粗/背景边框/`aria-current`、不放大字号 ⇒⇒ 自动揭示不抢焦点 ⇒⇒ 滚动大纲列表浏览不触发跳转、仅激活标题才导航 ⇒⇒⇒④

#### 16.10 面板（原文 §4.3.9）

⇒⇒ **编辑器几何变化**（软换行、字体加载、行高样式）⇒⇒ 按事实的 line ＋ pixel 重新放置自己、**不另存锚点**（`INV-SYNC-13`）⇒⇒ 视口高度变化只重测 chapter ⇒⇒ 用户操作编辑器时不做保持 ⇒⇒⇒④
⇒⇒ **已知后果（暂留标记）** ⇒⇒ 放回写的可能恰是输入视图 ⇒⇒ 浏览器带来的滚动按输入视图准入、事实被改写成等价值（行守恒、像素按同规则夹小）⇒⇒ 无可见后果 ⇒⇒⇒④
⇒⇒ **⇒⇒ 残余风险** ⇒⇒ 浏览器夹 scrollTop（文档尾重排变矮）时行会被改写 ⇒⇒ 要消掉就得恢复来源标记 ⇒⇒ 与 §16.7（原文 §4.3.6）对立 ⇒⇒ 本轮不做 ⇒⇒⇒④
⇒⇒ **预览没有自己的位置** ⇒⇒ 同步开启时从事实推出 ⇒⇒ 同步关闭时按文档存放自己的滚动位置 ⇒⇒ **写入点唯一**（同步关闭时的那一次滚动）⇒⇒ 关掉同步那一刻还原 ⇒⇒⇒④
⇒⇒ **浏览器滚动锚定开着**（实测关掉它拖宽度会漂 4.5 行）⇒⇒ 两个预览容器写明 `overflow-anchor: auto`（`INV-SYNC-20`）⇒⇒ 它只兜读者滚动之后的内容位移 ⇒⇒ 不兜容器自身内边距的变化（`.mf-view` 的 `--mf-view-padding` 按 `mf-pane` 容器查询取 12/18/24px）⇒⇒ 那一类由预览按事实行核对位置来管 ⇒⇒ 细则见 preview-placement-race（随 1.0.0 清理移出主树，git 历史可回溯） ⇒⇒⇒④
⇒⇒ **A4** ⇒⇒ 分页区块到源节点及分片位置的映射 ⇒⇒ 中心落在页边距/页间空白时选最近内容 ⇒⇒ 编辑器→A4 的同步不在滚动时触发重新分页 ⇒⇒ 隐藏视图不执行滚动与尺寸测量 ⇒⇒ 重新显示、布局就绪后按当前状态对齐 ⇒⇒ 切文档隔离 ⇒⇒ 当前文档由端口询问 ⇒⇒⇒④

#### 16.11 验收条目：INV-SYNC 1–20（原文 §4.3.10）

⇒⇒ **清单管理规则**（原文照录）⇒⇒⇒④

> 本节的不变量清单是视图同步的事实来源 ⇒⇒ 每条在代码里有一处强制点 ⇒⇒ **编号稳定、不复用** ⇒⇒ 改事实改文字不改号，删掉的事实保留编号并标"已废弃" ⇒⇒ 代码里引用这些编号，比对就是逐条对号。

⇒⇒ **引用覆盖** ⇒⇒ 1–7、9–18 共 17 条有代码/测试按号引用（含 `scripts/check-sync-model.ts` 门禁脚本引用 `INV-SYNC-1`）⇒⇒ 8 已废弃、仅测试按废弃编号提及 ⇒⇒ 19、20 暂无按号引用、但描述的是现行事实（19 由 §16.6 正文与预览页面布局实现承载；20 由面板代码与 preview-placement-race（随 1.0.0 清理移出主树，git 历史可回溯） 承载）⇒⇒⇒④

| 编号          | 定义（原文照录）                                                                                                                                                                                                                                                     | 强制点（原文）                      | 代码引用（2026-12-20 抽查证据）                                                                                                                                                                                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INV-SYNC-1`  | 位置同步的唯一事实每个 docId 一份，只含 docId、line、pixel、block、chapter；没有历史；三栏之间不另存位置；当前文档由端口询问                                                                                                                                         | 同步规则模块（`currentDocId` 端口） | viewSync.ts:5/36/69、usePositionTriggers.ts:107、usePositionSync.ts:85、App.tsx:632/693、Editor.tsx:176、check-sync-model.ts:43、document-file-context.test.ts:23、view-sync.test.ts:318、workbench-tabs.spec.ts:133 等                                                                   |
| `INV-SYNC-2`  | 大纲点击只写编辑器；下一跳取编辑器写完之后的当前视口                                                                                                                                                                                                                 | `handleScrollToHeading`             | document-file-context.test.ts:39、view-sync.test.ts:226、sync-status-row.test.ts:54                                                                                                                                                                                                       |
| `INV-SYNC-3`  | 共享坐标是块起始源行；两栏按视口顶部对齐到该行                                                                                                                                                                                                                       | 编辑器行判定、`previewSourceBlocks` | document-file-context.test.ts:102、sync-status-row.test.ts:66/75                                                                                                                                                                                                                          |
| `INV-SYNC-4`  | 位置取自实际排布，不用几何模型推算                                                                                                                                                                                                                                   | 编辑器行盒、预览块顶                | Editor.tsx:267、readings.ts:45、document-file-context.test.ts:114                                                                                                                                                                                                                         |
| `INV-SYNC-5`  | 落位精确命中，不在块之间插值                                                                                                                                                                                                                                         | 编辑器落位、`previewPlacementTop`   | document-file-context.test.ts:64                                                                                                                                                                                                                                                          |
| `INV-SYNC-6`  | 放置（写滚动位置）不在事件回调里，帧末做一次；事实在触发时测量写入；同一帧内后到的触发覆盖先到的                                                                                                                                                                     | 同步规则模块的帧末结算              | viewSync.ts:17、document-file-context.test.ts:53、view-sync.test.ts:158                                                                                                                                                                                                                   |
| `INV-SYNC-7`  | 位置同步只响应输入视图上的视口变化；程序放置只写非输入视图，写到输入视图时清空输入视图；放置不成为同步的源                                                                                                                                                           | 输入门限、准入 `admitSync`          | viewSync.ts:109、admission.ts:13/24/52、inputGate.ts:22、App.tsx:440、Editor.tsx:48、PagedPreview.tsx:11、ReadingPreview.tsx:15、document-file-context.test.ts:74、input-gate-single-operation.test.ts:11、workbench-source-scroll.spec.ts:350/383、workbench-tabs.spec.ts:133/214/400 等 |
| `INV-SYNC-8`  | ~~面板不保留更早的位置；只认当前视口与自己刚写下未回报的那一次~~ **已废弃**（2026-12-05，由 `INV-SYNC-7` 改写取代，面板不再记账）                                                                                                                                    | —                                   | 仅 document-file-context.test.ts:93 按废弃编号引用                                                                                                                                                                                                                                        |
| `INV-SYNC-9`  | 大纲当前章节只由编辑器视口中心判定；编辑器视口变化（含高度）时重算                                                                                                                                                                                                   | 大纲派生                            | usePositionSync.ts:48/117、App.tsx:718、Editor.tsx:59/136/158、viewSync.ts:333/361、sync-status-row.test.ts:86                                                                                                                                                                            |
| `INV-SYNC-10` | 导航不记目标；就绪后按当前状态对齐，不追认                                                                                                                                                                                                                           | 同步规则模块                        | usePositionTriggers.ts:119、viewSync.ts:291/349、view-sync.test.ts:226 区段、sync-status-row.test.ts:94                                                                                                                                                                                   |
| `INV-SYNC-11` | 基线不成立不做位置同步；没有补偿                                                                                                                                                                                                                                     | `contentSyncedSyncAllowed`          | admission.ts:13/30/54、usePositionEvents.ts:85、view-sync.test.ts:174                                                                                                                                                                                                                     |
| `INV-SYNC-12` | 基线判据是内容身份，不是"状态是 ready"                                                                                                                                                                                                                               | 产物上的 `mdHash`                   | view-sync.test.ts:212                                                                                                                                                                                                                                                                     |
| `INV-SYNC-13` | 编辑器几何变了按事实的 line 与 pixel 重新放置（pixel 夹到当前行高以内），不另存锚点；放回引起的那次滚动按输入视图准入（已知后果见 §16.10）                                                                                                                           | 编辑器面板                          | viewSync.ts:331、usePositionEvents.ts:107、App.tsx:632、Editor.tsx:53/169/185/281/288、readings.ts:41、sourceLayout.ts:95、view-sync.test.ts:247/259、source-layout-placement.test.ts:6、workbench-tabs.spec.ts:206/425                                                                   |
| `INV-SYNC-14` | 行首与块顶落在浏览器的像素网格上；判定用包含，不用邻近与容差                                                                                                                                                                                                         | `snapToPixel`、`sourceLineIndexAt`  | sourceLayout.ts:84、source-layout-placement.test.ts:6                                                                                                                                                                                                                                     |
| `INV-SYNC-15` | 视图不写事实；事实由上层在触发时测量，触发不携带位置                                                                                                                                                                                                                 | 同步规则模块                        | viewSync.ts:7/19/118/219、App.tsx:762、Editor.tsx:198/338、usePositionEvents.ts:109、view-sync.test.ts:132                                                                                                                                                                                |
| `INV-SYNC-16` | 任一时刻只有一个用户操作；并发输入弹出对话框打断用户；门限只与用户交互，不与组件交互；滚轮串也是一路，任何两路交叠不分先后都打断，判断不看视图；只有平台标明的惯性滚轮不算输入；两个普通键同时按着以自动重复（`KeyboardEvent.repeat`）为证打断，滚键放行，组合键放行 | 输入门限                            | inputGate.ts:6、App.tsx:1313、InputConflictDialog.tsx:6、input-gate-single-operation.test.ts:11/96、input-conflict-dialog.test.ts:8、workbench-source-scroll.spec.ts:1362                                                                                                                 |
| `INV-SYNC-17` | 内容同步与位置同步各有 ready；两者都 ready 才响应输入；不 ready 期间的输入不追认，ready 时按当前状态重新对齐                                                                                                                                                         | 同步规则模块                        | viewSync.ts:14/226/235/237/349、admission.ts:13/30/55、usePositionTriggers.ts:70、App.tsx:707、usePreviewPlacement.ts:131、readings.ts:79、view-sync.test.ts:186                                                                                                                          |
| `INV-SYNC-18` | 位置同步只有两个触发：输入视图的视口被用户输入移动；预览变得可对齐（内容就绪、显示、档位切换）                                                                                                                                                                       | 同步规则模块                        | viewSync.ts:11/237、usePositionTriggers.ts:87/117、view-sync.test.ts:111/121/287、workbench-source-scroll.spec.ts:739                                                                                                                                                                     |
| `INV-SYNC-19` | 拖动宽度不改变视口：预览页面尺寸不变，编辑器保持视口顶部逻辑行；不引发内容同步与位置同步                                                                                                                                                                             | 编辑器面板、预览页面布局            | **暂无按号引用** ⇒⇒ 事实由 §16.6（原文 §4.3.5）正文与预览页面布局实现承载                                                                                                                                                                                                                 |
| `INV-SYNC-20` | 浏览器滚动锚定开着（两个预览容器写明 `overflow-anchor: auto`）；它只兜住读者滚动之后的内容位移；容器自身内边距的变化它不补偿，那一类由预览按事实行核对位置来管                                                                                                       | 两个面板                            | **暂无按号引用** ⇒⇒ 由面板代码承载 ⇒⇒ 细则在 preview-placement-race（随 1.0.0 清理移出主树，git 历史可回溯）                                                                                                                                                                              |

## A4 文档绑定与同步

> 本半章吸收《本地文档支持设计》（源档已并入本章，git 历史可回溯）的活规则；§ 号与该档一致（§7 已拆出、§16 未用，编号不漂移）。本地资源（M6：相对图片的解析、目录授权、预算、资产快照）在《本地资源支持设计》（本册 A7`），不在本半章。第 3 章由两半章拼成（本半章＝绑定与同步域；另一半见 A3a 半章）。

### 0. 决策摘要

| 项                 | 决定                                                                                                                                                                                                 | 理由                                                                                                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 文件通道           | 只有 `files/` 的受守卫命令，**不引入 JS 插件通道**                                                                                                                                                   | 插件命令的授权靠能力清单，而本项目的隔离层是 Rust 来源守卫；加第二道闸会让隔离结论与已验收证据分叉                                                                                                   |
| 打开的文件是否可写 | **可写**。用户选中文件即表达编辑意图；写能力只在用户显式触发保存时使用                                                                                                                               | "读写角色分离"改为约束**不同的文件**（只读选择的文件不会被写），而不是同一文件的两种操作                                                                                                             |
| 文件引用           | **原生侧维护的"规范名 → 随机 token"映射**，会话内有效；不做路径摘要                                                                                                                                  | 路径熵低，摘要可被字典枚举还原；字符串规范化在大小写不敏感文件系统上会误折叠两个不同文件                                                                                                             |
| 引用的用途         | **归属与聚焦**：认出"这个文件是不是已经开着"，并决定它对应哪份内容；同步永远按原生侧保存的实际路径执行                                                                                               | 前端 token 不参与寻址，避免"用标识推路径"这条错误路径                                                                                                                                                |
| 内容归属           | **原生端按文件引用归属**，不按内容摘要                                                                                                                                                               | 一个文件恒对应同一份内容；文件内容变了也不改归属，只是变成"磁盘已变化"（§5.2）                                                                                                                       |
| 文件访问           | **访问由操作系统授予，原生侧只遵从** ✓ ⇒⇒ 应用层没有"权限""角色"这些概念 ✓ ⇒⇒ 应用层只说"写到这个文件"，成不成由原生侧回答 ✓                                                                         | 授权不是应用层的事：用户在系统对话框里选中文件的那一刻，访问就已经给了                                                                                                                               |
| 绑定的存放         | **会话内状态**，不进 `DocumentRecord.meta`，不持久化                                                                                                                                                 | 文档记录会作为载荷外传，本机路径不该跟着走                                                                                                                                                           |
| 未同步的判定       | `lastSyncedRevision`：打开时按"草稿内容与文件当前内容是否相同"定（相同 = `document.revision`，不同 = null），同步成功后置为 `document.revision`；未同步 = `document.revision !== lastSyncedRevision` | 与既有 `DocumentSession.savedRevision`/`dirty` 同形，不新造第二套"脏"语义                                                                                                                            |
| 本地资源           | **不在本文**，见《本地资源支持设计》                                                                                                                                                                 | 相对图片的解析、目录授权、预算与资产快照是另一件事；混在这里会让文档的重心偏离"打开与保存本地文件"                                                                                                   |
| 文档与磁盘的关系   | **一个上下文，两个面**（file 文件 / sync 同步）⇒⇒ **只在读与写的那一刻变** ⇒⇒ **没有第三种变化** ✓                                                                                                   | M4/M5/M6 是三个功能依次叠上去，于是绑定成了字段袋、规则逐条追加。改成按面分组后，一次转移 = 一组字段的变化，可审、可测；**resources 面等 M6 实施时再加**——应用层不留用不上的概念（《概念裁剪》§1 ✓） |
| 文档存在哪里       | **草稿（IndexedDB）是唯一的存放处，自动持久化，永远只有一份**。本地文件是这份草稿的一个**同步目标** ⇒⇒ **草稿的存放与本地文件是两件事** ✓ ⇒⇒ **不接成一个流程** ✓                                    | 本地文件不是"另一种存储"，而是同一份草稿的镜像。**草稿落盘自动、同步手动**（§6.4）⇒⇒ "保存"只指写回文件 ⇒⇒ 只有桌面端有                                                                              |
| 界面上的状态       | **两个维度** ✓：草稿维度（已更新 / 已保存）与同步维度（无目标 / 已同步 / 未同步 / 同步失败）✓ ⇒⇒ 两行措辞各说各的 ✓                                                                                  | 本地文件支持是 Web 端草稿的延伸 ✓ ⇒⇒ 草稿在两端都是唯一的存放处 ✓ ⇒⇒ 它的状态可以、也应该表达 ✓ ⇒⇒ 只是不能与文件的同步状态混着说 ✓ ⇒⇒ 界面唯一要报的**失败**是**保存文件错误**（同步失败）✓         |
| 另存为             | 写新文件 + **新文档**，与旧文档无关                                                                                                                                                                  | 旧文档继续同步它自己的文件；新文档从一开始就是"已同步"                                                                                                                                               |
| 同步               | **与本地文件只有读与写两种交道** ✓ ⇒⇒ 写有**一道永远不可绕过的检测** ✓ ⇒⇒ 读在分叉处问一次（三选一 ✓）⇒⇒ **不做行级冲突解决** ✓                                                                      | 冲突消解是三个选择：**覆盖**（正向，草稿胜出）、**重载**（反向，草稿取文件的版本，**本地改动不保留**）、**取消**（两边都不动）。写回按 G4 **在提交前复核**（目标没再变才提交）                       |
| 磁盘内容的摘要     | **只存原生侧**（它拥有路径与字节）。应用侧连摘要值都拿不到，只问一句"还是上次同步的那一版吗"                                                                                                         | 两份摘要必须同步，同步失败就变成误判；而问一句是非，比拿一个值再比较更不容易出错                                                                                                                     |
| 跨运行时原语       | **每个运行时一份实现，一个事实一处存放**：应用侧 `src/platform/crypto.ts`（原 `src/core/platform/` 路径随平台层上移）；原生侧提升为共享 hash 模块                                                    | 摘要现在有两份实现（TS 的 `sha256Hex`、Rust 里私有的 `file_sha256`），再加一份就是第三份                                                                                                             |

### 1. 依据与范围

#### 1.1 已有依据（不重述，只列约束）

| 依据           | 位置                                                                                                                                    | 对本设计生效的约束                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 来源守卫       | `src-tauri/src/source_guard.rs`                                                                                                         | 隔离层是守卫本身；应用自定义命令对本地来源默认放行，ACL 不构成隔离；身份是 (window label, webview label) 配对，默认拒绝                                                                                                                                                                                                                                                                                                                                               |
| 原生 I/O 原语  | `src-tauri/src/files/`                                                                                                                  | 受守卫命令现有**十个**（`select_native_open` / `select_native_save` / `read_native_text` / `write_native_bytes` / `write_native_sync` / `detect_native_target` / `is_native_target_present` / `is_native_same_directory` / `print_native_pdf` / `release_native_file`）；路径只在原生侧；句柄以不透明 key 表示；读限 50MiB、写限 100MiB；写入为同目录临时文件 + rename 提交；**原文件写回单独一条命令**（`write_native_sync`）⇒⇒ 复核是它自带的 ⇒⇒ 前端不能选择不复核 |
| 守卫证据的落点 | `files/ipc.rs` 的 `in_command_span` 接线 + `commands::WebCommand` 枚举 + `lib.rs` 的 `generate_handler!` 注册 + `probe.rs` 的运行期取证 | 新增受保护命令要过这四处；`source_guard.rs` 本身**不需要改**（它只有身份模型与纯函数判定）                                                                                                                                                                                                                                                                                                                                                                            |
| 导入批次       | `src/application/workspace/sourceImport.ts`                                                                                             | 一次用户选择 = 一个批次，按选择顺序处理；去重现只有一条通道（同名 + 内容 SHA-256），HTML 路径不去重                                                                                                                                                                                                                                                                                                                                                                   |
| 会话的"脏"     | `src/application/sessions/documentSessions.ts`                                                                                          | `dirty = document.revision !== savedRevision`；`open(input, unsaved)` 把 `savedRevision` 置为 `doc.revision`。本设计的"未同步"照此形状                                                                                                                                                                                                                                                                                                                                |
| 文档模型       | `src/core/model/document.ts`、`documentSchema.ts`                                                                                       | `DocumentRecord` 是可携带载荷；`meta` 是 passthrough（额外字段会被保留），所以绑定不进文档的理由是**载荷会外传**，不是 schema 拒绝                                                                                                                                                                                                                                                                                                                                    |
| 草稿保存       | `src/application/workspace/sourceSave.ts`                                                                                               | 草稿持久化与同步到文件是两件事；**草稿那一半自动发生**（§6.4）⇒⇒ 它不再挂在"保存"按钮上                                                                                                                                                                                                                                                                                                                                                                               |
| 导出契约       | `src/application/exports/exportService.ts`                                                                                              | 单次 prepare、一次确认、独立回执；导出不改源绑定                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 日志契约       | `src-tauri/src/logging/`、`docs/design/log-base-plan-2026-11-03.md`                                                                     | 命令名由 `WebCommand` 枚举给出；命令 span 内记 `source_decision` 与 `operation_result`；页面可回传事件是**封闭枚举**（`page_ready` / `call_started` / `call_finished` / `page_error`）                                                                                                                                                                                                                                                                                |
| 阶段门槛       | 本册 A8                                                                                                                                 | M4/M5 的验收栏；证据纪律                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 跨运行时原语   | `src/core/platform/crypto.ts`、`src-tauri/src/pdf_print.rs`                                                                             | 应用侧摘要只有 `sha256Hex` 一处；原生侧摘要在 `pdf_print.rs` 里是私有的 `file_sha256`，要提升为共享模块（§3.4）                                                                                                                                                                                                                                                                                                                                                       |

#### 1.2 本文覆盖

M4（打开与拖放接会话）与 M5（原文件保存）的**产品语义、状态模型、访问模型、UI 规格、验收条目**。不改写既有契约，只在其上补足实现前必须定下的设计。

本地资源（M6）不在本文，见《本地资源支持设计》。本文只保留与它共享的一处：**隔离边界里的目录授权条款**（§10）。上下文此刻只有 file 与 sync 两个面（§4.1、§4.3），`resources` 面与 `refresh-assets` 变化等 M6 实施时再进上下文；状态区的待处理资源计数同属那边。

> 注记：原生 I/O 适配层（M3）仅独立落地，尚未与打开、原位保存、统一导出的生产组合接线。

#### 1.3 不变量

1. 应用层不持有路径。路径只在原生侧；前端只拿不透明 key、文件引用 token 与展示用字符串。
2. 绑定是**会话内状态**，不是文档数据。不进 `DocumentRecord.meta`，不落盘。
3. 草稿自动持久化不覆盖同步目标；同步到文件只能是显式动作。
4. 不新增隔离层。文件能力仍只经 `files/` 的受守卫命令。
5. 不引入第二个文件通道（JS 插件、Node fs、原生扩展）。
6. 取消不是失败；失败不改上下文、不清未同步提示。
7. Web 和 Tauri 共用打开、导入与写回的应用流程。普通 Web 文件选择载入工作区副本，**那边永远没有可写的本地文件** ⇒⇒ 写回那一项恒灰 ⇒⇒ 界面不显示一个做不了的动作。Tauri 侧由 Rust 写回。
8. 文档正文里的引用串**不因本地解析而被改写**。同步到文件的是源快照，不是渲染结果。

#### 1.4 与文件系统打交道的四条线

**这张图是"事"的划分，不是"层"的划分** ✓ ⇒⇒ 规则仍然住在应用层 ✓ ⇒⇒ 平台差异仍然在端口的实现上 ✓ ⇒⇒ **图不改变代码住哪** ✓。

| 线       | 做什么                                                                                | 落在哪                                                                       |
| -------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **草稿** | 内容与它在浏览器存储里的副本 ✓ ⇒⇒ **自动** ✓ ⇒⇒ 与本地文件无关 ✓                      | `src/core/storage/storage.ts` ✓                                              |
| **读**   | 本地文件 → 草稿 ✓ ⇒⇒ 导入与打开 ✓ ⇒⇒ 读完**建立关联** ✓ ⇒⇒ 还答**"那个目标还在吗"** ✓ | `src/application/workspace/{sourceImport,documentOpen}.ts` ✓                 |
| **写**   | 草稿 → 本地文件 ✓ ⇒⇒ 含**那道门** ✓ ⇒⇒ 写成功**建立关联** ✓ ⇒⇒ **写完跟一次验证读** ✓ | `src/application/workspace/{documentSyncer,sourceBytes,documentSaveAs}.ts` ✓ |
| **界面** | 三条线各自状态的**派生** ✓ ⇒⇒ 按钮能不能点 ✓ ⇒⇒ 那一次的结果怎么显示 ✓                | `src/components/**` ✓、`saveControl.ts` ✓、`syncFeedback.ts` ✓               |

**"关联"不是第四条线** ✓ ⇒⇒ 它是**读成功之后的副效应** ✓ ⇒⇒ **写成功不是关联** ✓ ⇒⇒ **没有"改绑"这个动作** ✓ ⇒⇒⇒ 想让这份草稿落到另一个文件 ⇒⇒ **那是一次写** ✓ ⇒⇒ （§4.1 ✓、§6.1 ✓）。

**关联的有效性只来自读判断** ✓ ⇒⇒ **"那个目标还在吗"** ✓ ⇒⇒ 原生侧答 ✓ ⇒⇒ 应用侧据它派生 ✓ ⇒⇒⇒ **不是写的结果** ✓ ⇒⇒ **每一次写之后都跟一次验证读** ✓ ⇒⇒⇒ 写完成的定义里就含着它 ✓ ⇒⇒⇒ 写失败 ⇒⇒ 也要有那一次读 ✓ ⇒⇒⇒ 因为有效性不是失败给的 ✓（§8.2 ✓）。

**这样分的好处** ✓ ⇒⇒ **"重新关联"那种幽灵没有位置可站** ✓ ⇒⇒ 因为没有一条线负责"指到另一个文件" ✓ ⇒⇒⇒ 而界面那部分**只读派生** ✓ ⇒⇒ 不自己判 ✓（§8.6 ✓）。

### 2. 语义模型

#### 2.1 五个用户动作

| 动作       | 作用对象                                                   | 与磁盘的关系                                                                                                   | 是否改变工作区         |
| ---------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------- |
| **打开**   | 本地磁盘上的 `.md` / `.markdown` / `.txt` / 可编辑 `.html` | 经共用导入流程载入为草稿。Tauri 原生入口可在成功后将该文件设为**同步目标**，Web 普通文件选择只载入副本         | 新增文档或聚焦已有文档 |
| **保存**   | 当前文档                                                   | **写回同步目标**（§6.4 ✓）⇒⇒ **只有 Tauri 形态有** ✓ ⇒⇒ 草稿落盘那一半**自动发生** ✓ ⇒⇒ 不是这个动作的一部分 ✓ | 否                     |
| **另存为** | 当前文档                                                   | 写出到新路径，并**新建一个文档**绑定它；旧文档不受影响                                                         | 新增文档               |
| **导入**   | 以副本载入的外部载荷（含自包含 HTML）                      | **不建立**同步目标                                                                                             | 新增文档               |
| **导出**   | 面向受众格式的产物（HTML / DOCX / PDF / MD / ZIP）         | 写产物文件，不写源                                                                                             | 否                     |

关键区分：**草稿是唯一的存放处**，自动持久化；文件只是同步目标。**草稿落盘自动、同步手动**（§6.4）⇒⇒ 落盘不需要用户动作 ⇒⇒ 需要用户动作的只有**写回文件**那一步 ⇒⇒ 它有后果（覆盖磁盘上的文件）⇒⇒ 不能自动 ⇒⇒ 只有桌面端有。

**"保存"与"另存为"合成一个入口** ✓（§8.2 ✓）⇒⇒ **入口合并，动作不合并** ✓ ⇒⇒ 两者的语义仍然不同 ✓ ⇒⇒ 写回是**写回当前绑定的文件** ✓ ⇒⇒ 另存为是**挑新路径并新建一个文档** ✓。**没有关联时**（导入的文档 ✓）⇒⇒ **`保存` 那一项可用** ✓ ⇒⇒ 它会弹原生对话框、文件名留空 ✓ ⇒⇒ **写成功之后那次读成功了才是关联** ✓ ⇒⇒⇒ **`另存为…` 那一项灰掉** ✓ ⇒⇒ 它做的事与 `保存` 一样 ✓ ⇒⇒ **不重复给入口** ✓ ⇒⇒ **不需要再问一次要不要另存** ✓ ⇒⇒ **不是自动变成另存为** ✓（三种关联状态的形状见 §8.2 ✓） ⇒⇒ 也不需要提示 ✓。

**另存为产生的是另一个文档**：新文件绑定新文档，新文档一开始就是"已同步"；旧文档继续同步它自己的文件（或没有同步目标），两边互不影响。HTML 输入限于含有效源载荷的自包含 HTML。

#### 2.2 草稿持久化与原文件同步

草稿只有一份。工作台分别记录本次草稿持久化与原文件写回结果（§6.1）。状态区**分两行**分别表达两个维度：**草稿维度**（已更新 / 已保存）与**同步维度**（下表五种）✓ ⇒⇒ 两行措辞各说各的 ✓ ⇒⇒ 一行说草稿、一行说文件 ✓。

**草稿维度为什么还在** ✓：**本地文件支持是 Web 端 IndexedDB 草稿的延伸** ✓ ⇒⇒ 草稿在两端都是唯一的存放处 ✓ ⇒⇒ 它的状态可以、也应该表达 ✓ ⇒⇒ 只是不能与文件的同步状态混着说 ✓ ⇒⇒ 因此写"草稿已更新 / 草稿已保存" ✓ ⇒⇒ 不写没有主语的"已更新 / 已保存" ✓。

草稿保存的成败仍通过**本次操作反馈**表达 ✓ ⇒⇒ 常驻那一行说的是**状态** ✓ ⇒⇒ 两者不重复 ✓。

| 状态       | 含义                                                                               |
| ---------- | ---------------------------------------------------------------------------------- |
| 无同步目标 | 这个文档不与任何文件同步（导入的、Web 端的草稿）                                   |
| 目标已不在 | **那个目标不在了** ✓（读判断给的 ✓）⇒⇒ **说清为什么保存灰着** ✓ ⇒⇒ 另存为是出路 ✓  |
| 已同步     | 草稿与同步目标一致                                                                 |
| 未同步     | 草稿比同步目标新（当前修订 ≠ 上次同步的修订）                                      |
| 同步失败   | 上一次同步没成功（原生侧写入失败等）。冲突里选"取消"不算失败——文档只是仍处于未同步 |

草稿持久化失败时提示草稿未保存 ✓。原文件写回失败时提示原文件未写回 ✓。**这是两件事** ✓ ⇒⇒ 各报各的 ✓ ⇒⇒ 草稿那边没存住**不决定**写回的结果 ✓（§6.1 ✓）⇒⇒ 不接成一个流程 ✓。

#### 2.3 未同步的判定

上下文记录 `lastSyncedRevision`：上次与文件一致时的文档修订。

- **打开时**按"草稿内容与文件当前内容是否相同"定：相同 ⇒ 置为 `document.revision`（此刻一致）；不同 ⇒ 记 null（此刻不一致），按未同步显示；
- **同步成功后**置为 `document.revision`；
- 判定：`document.revision !== lastSyncedRevision` ⇒ **未同步**。

打开时无法证明草稿与文件当前内容相同 ⇒⇒ 记 null ⇒⇒ 按未同步显示 ✓。**重新关联这个概念没有** ⇒⇒ 因此没有"重新关联后"这一支 ✓。

这与既有 `DocumentSession.dirty = document.revision !== savedRevision` 同形，只是基线从"应用草稿"换成"同步目标"。不另设 dirty 布尔量。

**同步维度的五种说法怎么派生** ✓（§2.2 ✓）：**按这个顺序问** ✓ ⇒⇒ **先问有没有同步目标** ✓ ⇒⇒ 没有 ⇒ `none` ✓（那一行整行不显示 ✓，§8.4 ✓）；**再问那个目标还在不在** ✓ ⇒⇒ **读判断答"不在"** ⇒⇒ `target-missing` ✓ ⇒⇒ **说清为什么保存灰着** ✓ ⇒⇒ **不撒谎** ✓（§8.2 ✓）；**再问上一次写回是不是失败了** ✓ ⇒⇒ 是 ⇒ `failed` ✓（**取消不算失败** ✓ ⇒⇒ 取消后仍然是未同步 ✓）；**最后比基线** ✓ ⇒⇒ 相等 ⇒ `synced` ✓；不等 ⇒ `unsynced` ✓。

⇒⇒ **目标不在了排在失败前面** ✓ ⇒⇒ 因为那是**现在的事实** ✓ ⇒⇒ 而失败说的是**上一次** ✓ ⇒⇒ **更可行动的那一句在前** ✓。

⇒⇒ **失败优先于基线** ✓ ⇒⇒ 写回失败时即便基线恰好相等也要说失败 ✓ ⇒⇒ 因为文件里确实没有那一版 ✓ ⇒⇒ 而"已同步"会骗用户 ✓。**失败只在有同步目标时才有** ✓ ⇒⇒ 无目标时永远不是失败 ✓。

### 3. 访问与文件引用

#### 3.1 Tauri 原生文件通道

原生文件能力只经 `files/` 的受守卫命令：

| 命令                       | 作用                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 角色    |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `select_native_open`       | 系统文件选择器 + 签发句柄                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 读 + 写 |
| `select_native_save`       | 系统保存对话框 + 签发句柄                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 读 + 写 |
| `read_native_text`         | 按 key 读文本（限 50MiB，严格 UTF-8）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 读      |
| `detect_native_target`     | 按 key 问一句：**那个目标现在是什么状态** ✓ ⇒⇒ 答的是**那个封闭的小集合**里的一个 ✓（`ready` / `changed` / `missing` / `unwritable` / `invalid` ✓）⇒⇒ **检测与归类在原生侧** ✓ ⇒⇒ **应用侧按状态选处理** ✓ ⇒⇒ **那两条分支因此走得到** ✓ ⇒⇒ 摘要值不出原生侧（§3.4）                                                                                                                                                                                                                                                                                      | 读      |
| `is_native_target_present` | 按 key 问一句：**那个目标还在吗** ✓ ⇒⇒ **关联的有效性归它答** ✓ ⇒⇒ **不是写失败的结果** ✓ ⇒⇒ **它只看它在不在** ✓ ⇒⇒ **便宜** ✓ ⇒⇒ **写完那一次验证读走它** ✓ ⇒⇒ 与 `detect_native_target` **不是同一件事** ✓ ⇒⇒ 那一句要读整个文件比摘要 ✓ ⇒⇒ 贵 ✓                                                                                                                                                                                                                                                                                                       |
| `is_native_same_directory` | 按两个 key 问一句：**这两个文件在同一个目录里吗**。**只回是或不是** ⇒⇒ 路径不出原生侧 ⇒⇒ 应用层据此提示相对图片引用会按新位置解释（§6.2）                                                                                                                                                                                                                                                                                                                                                                                                                 | 读      |
| `write_native_bytes`       | 按选择器授予的目标写字节（限 100MiB，同目录临时提交）。**只写选择器刚给的目标** ✓ ⇒⇒ 那里没有"应用手上那一版" ✓ ⇒⇒ 无从复核 ✓                                                                                                                                                                                                                                                                                                                                                                                                                             | 写      |
| `write_native_sync`        | **写回原文件** ✓：**与通用字节写入分开** ✓ ⇒⇒ 复核是这条命令自带的 ✓ ⇒⇒ 前端不能选择不复核 ✓。按句柄和冻结请求提交，**期望摘要由原生侧从授权取** ✓ ⇒⇒ 前端不传 ✓。提交前复核目标当前摘要 ✓ ⇒⇒ 不匹配 ⇒⇒ **不写它** ✓。**两种基准** ✓ ⇒⇒ 普通写回比"应用手上那一版" ✓；覆盖写回比"用户看到的那一版" ✓ ⇒⇒ **那一份由原生侧在报告冲突时记下** ✓ ⇒⇒ 前端只说"这次是覆盖" ✓ ⇒⇒ **前端仍拿不到摘要值** ✓。**它答一个状态** ✓（§6.1 ✓）⇒⇒ `ready` / `changed` / `missing` / `unwritable` / `invalid` ✓ ⇒⇒ **检测与归类在原生侧** ✓ ⇒⇒ **处理在应用侧按状态选** ✓ | 写      |
| `release_native_file`      | 放掉句柄                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | —       |

**目标的状态集合** ✓：**一个封闭的小集合** ✓ ⇒⇒ **五个** ✓ ⇒⇒
`ready`（在、还是那一版、写进去了 ✓）/ `changed`（在、但被外部改过 ✓）/ `missing`（不在了 ✓）/ `unwritable`（在、但写不进去 ✓）/ `invalid`（授权没了 ✓）✓ ⇒⇒
**原生侧只做检测与归类** ✓ ⇒⇒ **应用侧按状态选处理** ✓ ⇒⇒ **两件事分开** ✓ ⇒⇒
**不是每个状态各写一堆逻辑** ✓ ⇒⇒ **一处分类，一处处理** ✓（§6.1 ✓）。

**真失败仍然是失败** ✓ ⇒⇒ 归不进状态的那些码（上限 ✓、守卫拒绝 ✓、内部不可用 ✓）走失败那条路 ✓ ⇒⇒
**上限这类要带参数的事实仍然是失败** ✓（§9 ✓）。

**原文件同步写入由 Rust 复核。** 原生问答用于选择交互分支，写入权限与磁盘版本由提交入口核对。**原文件写回只能走 `write_native_sync`** ✓ ⇒⇒ 不得经通用字节写入入口（`write_native_bytes`）绕过 G4 ✓ ⇒⇒ 那条命令只写选择器刚给的目标 ✓ ⇒⇒ 那里没有基线 ✓ ⇒⇒ 无从复核 ✓ ⇒⇒ 复核不能交给前端选 ✓。

`print_native_pdf` 同在此文件、同受守卫，但属 PDF 交付路径，约束见导出契约，不在本文范围。

**冲突检测必须在原生侧完成。** §6.1 要问的是"文件还是上次同步的那一版吗"，这条判断若放在应用侧（先把摘要读上来再比）就等于让摘要值跨过原生侧 boundary，与 §3.4 相悖。所以原生侧提供的是一句问答（`detect_native_target`），应用侧既拿不到摘要，也不需要自己比。

**不引入 JS 插件通道。** 插件命令（文件读写、对话框）的授权由应用能力清单承担，而本项目的隔离层是 Rust 来源守卫；引入插件通道等于再加一道闸，且新增的那道正是本仓已判定"不构成隔离"的 ACL 层（探针阶段记录 D0-3）。

#### 3.2 访问的形态（操作系统授予，原生侧遵从）

**访问不是应用层的概念** ✓ ⇒⇒ 用户在系统对话框里选中文件的那一刻，操作系统就把访问给了 ✓ ⇒⇒ 原生侧只**遵从** ✓ ⇒⇒ 应用层没有"权限""角色"这些词 ✓ ⇒⇒ 应用层只说"写到这个文件"，成不成由原生侧回答并给出原因码 ✓（§9 ✓）。

- **句柄**是原生侧给的不透明 key ✓：与路径无算术关系 ✓ ⇒⇒ 前端拿它无法反推路径 ✓ ⇒⇒ 前端也不能自己命名路径 ✓（§10 第 6 条 ✓）。
- **写能力来自"用户选中即表达编辑意图"** ✓ ⇒⇒ 打开时签发的句柄**具备读与写两种能力** ✓ ⇒⇒ 写只在用户显式触发保存/另存为时使用 ✓ ⇒⇒ 建立句柄本身不写任何字节 ✓。约束由"同一文件的读写分离"改为"**不同文件**之间的分离"——只读选择的文件不会被写 ✓。
  - 原生侧改动：`FileAccess::path(key, writable)` 的角色判定由"必须相等"改为"要写必须可写；要读时可写蕴含可读"（当前实现 `grant.writable != writable` 会把可写句柄挡在读路径外）。
- **句柄在进程内有效** ✓ ⇒⇒ 进程结束即失效，不落盘 ✓。
- **不用了就放掉** ✓：走 `release_native_file` ✓ ⇒⇒ 立即禁止新操作并作废该句柄下的排队操作 ✓。最终提交准入指 Rust 在同目标串行边界内完成末次复核后、调用替换前登记的状态。该登记与放掉使用同一裁决。工作台取消一次尚未提交的覆盖时（**退化后没有确认标识可失效** ⇒⇒ 取消的方式就是**不再发出那个写回请求** ✓）。若已有写入请求发出，等待其实际回执后再切换绑定并放掉句柄。若独立的放掉或失效先发生，Rust 按下述规则处理。放掉先发生时，尚未进入最终提交的写入取消并清理临时文件。写入先进入最终提交时，允许完成并返回原目标的实际结果，放掉在该操作结束后回收内部资源。

#### 3.3 文件引用（会话内）

**引用是什么**

- 引用 = **这个文件的规范名的会话内别名**，由原生侧签发，随进程消亡。规范名由操作系统给出（canonicalize：解析符号链接与相对分量）；**规范名一致就是同一个文件**。
- 引用唯一回答一个问题：**这个文件是不是已经开着**（§5.2、§5.3）。
- 规范名本身不出原生侧。前端拿的是随机 token，不是路径（§1.3 #1）。token 是随机的，不是规范名的摘要。
- 引用**不是能力**。访问句柄才是能力（读、写、会失效）；引用只是"同一个"的标记。

**为什么不做路径摘要**

- 路径熵低（家目录 + 少数文件名），摘要可被字典枚举还原，等于把"路径不出原生侧"削弱成"需要暴力枚举才能反推"；
- 字符串规范化规则在大小写不敏感文件系统上会误折叠（`A.md` 与 `a.md` 在 Linux 是两个文件，在 Windows/macOS 常常是同一个），而跨平台规范化规则又被本设计明确拒绝制定。

**两条寿命**

- 访问句柄：能力，随进程失效，放掉即失效。
- 文件引用：别名，随进程失效；**放掉句柄不注销引用**——引用要活过访问的结束，否则关掉标签页再打开同一个文件就找不到 IndexedDB 里那份内容（§5.2 ✓）。

**不承诺什么**

**这些不是应用层要承诺的事** ✓ ⇒⇒ 跨会话由 §13 一条声明（本期不做）✓ ⇒⇒ 跨改名、跨替换、大小写折叠都是原生侧"规范名由操作系统给出"的结果 ✓ ⇒⇒ 应用层不承诺、也不需要知道 ✓ ⇒⇒ 说到底：**改名不等于留着旧概念** ✓（《概念裁剪》§2 ✓）。

**将来的方向（只定方向，不定实现）**

- 本地持久化一份绑定记录：原生侧 `绑定 id → 规范名`，应用侧 `绑定 id → 文档 id + 修订基线`。
- 跨会话的"是不是同一个文件"由原生侧比较规范名得出，应用侧不碰路径。
- **这条路不需要 OS 级文件身份**（`st_dev + st_ino` / 卷序列号 + 文件索引）。只有需求升级为"文件被改名或被替换后仍要认出"时才需要，而编辑器不做这件事。§13「不做跨重启的绑定恢复」仍然成立。
- 本地那份与 Web 那份的关系（同步、镜像、还是单写）届时再定。

> 术语消歧：本文的"**文件引用**"与来源守卫语境下的"**宿主身份**"（window/webview label 配对）不是同一维度。宿主身份决定"哪个 webview 在说话"，文件引用决定"这是哪个文件"。

#### 3.4 跨运行时原语：一处实现、一处事实

摘要、字节比较、预算记账这类跨运行时用到的原语，**每个运行时只留一份实现，同一个事实也只存一处**。

| 原语           | 应用侧                                                                                         | 原生侧                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 字节摘要       | `src/core/platform/crypto.ts` 的 `sha256Hex`（SubtleCrypto，回落 hash.js）——资产校验已经在用它 | `sha2` 已是依赖；把 `pdf_print.rs` 里私有的 `file_sha256` 提升为共享模块（如 `src-tauri/src/hash.rs`），供 PDF 留证与文件摘要命令共用 |
| 磁盘内容的摘要 | **不存**，也拿不到值。只问一句"还是上次同步的那一版吗"                                         | 随句柄保存（它拥有路径与字节）                                                                                                        |
| 字节比较       | 不做                                                                                           | 提交前的复核与冲突判定都在原生侧                                                                                                      |
| 预算记账       | 只声明上限                                                                                     | 剩余预算由原生侧算（只有它知道读了多少），应用侧把剩余量作为参数传下去（《本地资源支持设计》§6）                                      |

规则：**应用侧不留原生侧拥有的事实的副本。** 副本要同步；同步一旦失败，它会以"误判冲突"或"误判未变化"的形式出现在用户眼前——§6.1 的同步判定与 §5.2 的"磁盘已变化"判定都建立在这类事实上。

### 4. 文档绑定模型

#### 4.1 文档-文件上下文

一个文档与磁盘的关系，是**一份上下文**，不是一袋字段。上下文分两个面：文件（file）、一致性（sync）。**没有 resources 面**——M6 还没实施，应用层不留用不上的概念（《概念裁剪》§1 ✓）。

```ts
interface DocumentFileContext {
  documentId: string;
  file: {
    reference: string; // 文件引用：规范名的会话内别名（原生侧随机 token，§3.3）
    handle: string; // 访问句柄（原生侧给出；读与写都用它）
    displayName: string; // 文件名（原生侧给出）
    displayPath?: string; // 人类可读的定位串（可选，仅展示）
    sourceFormat: 'markdown' | 'editable-html';
    // **"那个目标还在吗"** 的答案 ✓ ⇒⇒ 读判断给的 ✓ ⇒⇒ **不是副本** ✓（§3.4 ✓）
    targetPresent?: boolean;
  };
  sync: {
    lastSyncedRevision: number | null; // 上次与文件一致时的修订；无法证明一致时为 null
    failure: null | {
      // 上一次写回没成功（§2.2 的"同步失败" ✓）
      kind: 'write-failed';
    };
  };
}
```

- 存放位置：应用层会话状态，**不持久化**。
- **绑定不是应用维护的关系** ✓ ⇒⇒ **它是读成功之后的副效应** ✓ ⇒⇒ **写成功不是关联** ✓ ⇒⇒ 打开读成功 ⇒⇒ 绑上那个文件 ✓ ⇒⇒ 写成功 ⇒⇒ **接着读** ✓ ⇒⇒ **读成功了才绑上写进去的那个文件** ✓ ⇒⇒ **没有"改绑"这个动作** ✓ ⇒⇒ 想让这份草稿落到另一个文件 ⇒⇒ **那是一次写** ✓ ⇒⇒ **不是先改绑、再写** ✓。
- `displayPath` 是展示串，不是标识符，不可用于寻址，也不再回传原生侧。
- **上下文里没有摘要**：磁盘上是什么由原生侧回答（§3.4）。
- **上下文里没有"冲突待决定"**：冲突是**同步操作内部的一次提问** ✓ ⇒⇒ 三个答案各落到一项写回结果上 ✓（§6.5 ✓）⇒⇒ 应用层没有要回答的问题 ⇒⇒ 不留这个状态 ✓（《概念裁剪》§1 ✓）。
- `sync.failure` **是最近一次写回的结果** ✓（§6.5 的五种结果之一 ✓）⇒⇒ **只有写回失败才有** ✓ ⇒⇒ **冲突里选"取消"不算失败** ✓（§2.2 ✓）⇒⇒ 文档只是仍处于未同步 ✓ ⇒⇒ 取消**不写这个字段** ✓。**成功写回或反向同步把它清掉** ✓ ⇒⇒ 它是"上一次"的状态 ✓ ⇒⇒ 不是永久标记 ✓。
- **`file.targetPresent` 是读判断给的答案** ✓ ⇒⇒ **"那个目标还在吗"** ✓ ⇒⇒ **只有原生侧答得了** ✓ ⇒⇒ 应用侧只是**存下那个答案** ✓ ⇒⇒ **不是自己判的** ✓（§1.2 ✓）⇒⇒ **不是摘要那种副本** ✓（§3.4 ✓）⇒⇒ **每次写之后跟一次验证读** ⇒⇒ **每次写完都刷新** ✓ ⇒⇒ **写失败时也刷新** ✓ ⇒⇒⇒ **关联的有效性不来自写的成败** ✓ ⇒⇒ **顶栏那三种形状由它派生** ✓（§8.2 ✓）⇒⇒ **它是点时事实** ✓ ⇒⇒ 没有后台监视 ✓（§13 ✓）⇒⇒ 过期了就等下一次碰到它才知道 ✓ ⇒⇒ **不撒谎** ✓。

#### 4.2 为什么不进文档

`DocumentRecord` 会作为载荷被携带（导入的自包含 HTML 里就有完整文档记录），导出时也会把资产清单整体嵌进产物。把路径或 key 写进去，等于让本机路径随文档离开这台机器，也让"源附件里的路径"看起来像访问凭据。（`documentSchema` 的 `meta` 是 passthrough，额外字段会被保留——所以挡住它的不是 schema，是载荷会外传这件事。）

#### 4.3 上下文的两种变化

**应用与本地文件只有两种交道：读与写。** ⇒⇒ 上下文的每一次变化都是这两种之一 ⇒⇒ 没有第三种 ⇒⇒ **"重新关联"不是其中任何一种** ⇒⇒ **它不是延期，是没有这个概念** 。

每个变化写明读什么、写什么、哪些不变量保持。

| 变化        | 触发             | 读                     | 写                                                                                                                                                                                                                     | 不变量                                                                 |
| ----------- | ---------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `read`      | 打开一个本地文件 | 文件的当前内容         | 归属按文件引用（§3.3）：命中已有内容则展示那一份，否则以文件当前内容新建；file 就位；`sync.lastSyncedRevision` 按草稿内容与文件当前内容是否相同定（§2.3）；**顺便答一句"那个目标还在吗"** ⇒⇒ `file.targetPresent` 就位 | 打开不同步（§5.1）；打开不覆盖草稿；两者一致时不显示未同步（§2.3）     |
| `write`     | 显式保存         | 当前源快照             | **写回文件**；成功后 `sync.lastSyncedRevision` = 写出的冻结修订；**之后跟一次验证读** ⇒⇒ `file.targetPresent` 刷新                                                                                                     | 失败不改草稿，只报**保存文件错误**；取消不算失败（§6.5 ✓）             |
| `write-new` | 另存为           | 选择结果、冻结的源快照 | 写出新文件 ⇒⇒ **接着读一次** ✓ ⇒⇒ **读成功了才绑上它** ⇒⇒⇒ 并**新建文档** ⇒⇒⇒ `file.targetPresent` = 那次读的答案                                                                                                      | 旧文档不受影响；新文档初始即已同步（§2.1）；取消不新建、不写（§6.2 ✓） |
| `release`   | 关闭标签页       | —                      | 放掉句柄；这一份不再有本地文件                                                                                                                                                                                         | 草稿留在**它自己的存放处**（§6.4 ✓）；关闭不丢内容                     |

上表是全部。`refresh-assets` 属 resources 面，M6 实施时随那个面一起进上下文（《本地资源支持设计》§8 ✓）。

**每一次写之后都跟一次验证读** ✓ ⇒⇒ 写 ⇒⇒ **验证读** ✓ ⇒⇒ 那次读答**"那个目标还在吗"** ✓ ⇒⇒ **关联的有效性由它刷新** ✓ ⇒⇒⇒ 写成功 ⇒⇒ 关联有效 ✓；写失败 ⇒⇒ **也要问一次** ✓ ⇒⇒⇒ 因为有效性不来自写 ✓ ⇒⇒⇒ 写完了 ⇒⇒ 界面上的那个判断是**刚读出来的** ✓ ⇒⇒⇒ 不是上一次读到的旧值 ✓ ⇒⇒⇒ **依赖关系清晰** ✓（§6.1 ✓、§8.2 ✓）。

**写成功不是关联** ✓ ⇒⇒ **关联始终基于读成功** ✓ ⇒⇒ 写 ⇒⇒ **接着读** ✓ ⇒⇒ **读成功了才是关联** ✓ ⇒⇒⇒ 读没确认（不在 ✓ / 答不上 ✓）⇒⇒ **没有关联** ✓ ⇒⇒⇒ 这一份还在原地 ✓ ⇒⇒⇒ **用户知道那一句** ✓ ⇒⇒⇒ **不拿"写成功了所以它在"当答案** ✓（§4.1 ✓、§8.2 ✓）。

**分支都长在那两条主干上，不另成变化** ✓ ⇒⇒ 读分叉 ⇒（草稿没改 ⇒ 取文件的版本 ✓；草稿也改 ⇒ 三选一 ✓）；写进门 ⇒（§6.1 ✓）⇒⇒ 目标不可用 ⇒⇒ 提示换目标 ✓ ⇒⇒ 换完**再进门** ✓ ⇒⇒ **门永远不可绕过** ✓。

**冲突消解不是一条变化** ✓ ⇒⇒ 它是读与写在分叉处的组合 ✓ ⇒⇒ 覆盖（写，草稿胜出）/ **重载**（取文件的版本 ✓ ⇒⇒ **本地改动不保留** ✓）/ 取消（两边都不动）✓ ⇒⇒ 三个答案各落到一项写回结果上 ✓（§6.5 ✓）⇒⇒ **上下文里不留"冲突待决定"** ✓ ⇒⇒ 上表因此是四条而不是五条 ✓

**落草稿不在这张表里** ✓ ⇒⇒ **它不改上下文的任何一面** ✓ ⇒⇒ 它**自动发生** ✓（§6.4 ✓）⇒⇒ **它与本地文件是两件事** ✓ ⇒⇒ **不接成一个流程** ✓ ⇒⇒ 草稿那边没存住 ⇒⇒ 它自己报它自己 ✓（§9 ✓）⇒⇒ **不影响写回** ✓ ⇒⇒ **用户动作"保存" = 一次写** ✓ ⇒⇒ 那个动作只在 Tauri 形态有 ✓ ⇒⇒ 因为只有那里能写回 ✓。

换文档时上下文的 `documentId` 变了 ⇒ 两个面全部重置（§2.2、§5.2）；侧栏页签切换不换文档，上下文保留。

### 5. M4：打开与拖放接会话

#### 5.1 流程

```
用户触发打开或导入
  → Web 浏览器选择器或拖放 / Tauri 原生选择器或拖放
  → 平台适配提供所选项及读取能力，Tauri 另提供会话句柄与文件引用
  → 共用 SourceImport 批次（Tauri 读原生文件时调用 read_native_text）
       逐个文件：读文本（各端自己的读端口解出文本：原生侧在 files/，
                浏览器侧在 readSourceFile）→ 扩展名/NUL/源文上限校验
                → schema 解析 → 资产校验 → open（新增或聚焦）
  → 逐项处理：仅有原文件关联意图且有原生句柄时，成功后建立绑定
  → Tauri 放掉未被采用的句柄
```

- 打开与导入共用批次、校验和会话接入。区别在于是否采用原文件绑定。重复打开同一原文件按文件引用聚焦，不同引用不得因内容相同而合并绑定。普通 Web 导入沿用现有工作区去重规则。
- **来源不同就是不同的文件** ✓ ⇒⇒ 文件系统不认"同名同 hash" ✓ ⇒⇒ 任何编辑器也不认 ✓ ⇒⇒ **内容相同不得用来合并来源不同的文件** ✓ ⇒⇒ 原生路径上**引用是唯一的合并依据** ✓ ⇒⇒ 两个不同的原生文件即使同名同内容，也是两个文档、两个绑定 ✓ ⇒⇒ 原生路径**不用**内容哈希那条代理 ✓。
- **归属按引用，不按内容** ✓ ⇒⇒ 一个文件恒对应同一份内容 ✓ ⇒⇒ 再次打开同一个文件，展示 IndexedDB 里存的那一份 ✓ ⇒⇒ 不新建 ✓ ⇒⇒ 文件内容在应用外变了也不改归属 ✓ ⇒⇒ 那时提示"磁盘上的文件已变化"（§5.2）✓ ⇒⇒ 草稿不被覆盖 ✓。
- Web 端没有文件引用 ✓ ⇒⇒ 那条"同名 + 内容"只能是**代理** ✓ ⇒⇒ 它可能把两个内容相同的不同文件并成一个 ✓ ⇒⇒ **这是 Web 端能力缺席的代价** ✓ ⇒⇒ 明确记为已知近似 ✓ ⇒⇒ 原生路径不适用这条代理 ✓。
- 校验与内容去重复用 `SourceImport` 已有的实现，**不在 UI 侧另写一套**。
- 原生读取的字节上限（50MiB）与 Web 端 `SourceImport` 的上限（`50 * 1024 * 1024`）字节一致，两端不会因为来源不同而给出不同的可导入集合。
- **字节层的验证在各自那一侧** ✓ ⇒⇒ **Tauri 形态下原生侧完全承担读写的验证** ✓ ⇒⇒ 前端一个字节都不碰 ✓ ⇒⇒ 调用者准入在 `source_guard.rs` ✓ ⇒⇒ 判文件内容的在 `files/`（大小 ✓、普通文件 ✓、严格 UTF-8 ✓、剥 BOM ✓、写入的上限与拒绝链接 ✓）⇒⇒ **命令契约不动** ✓ ⇒⇒ 浏览器构建自己验自己的那份 ✓（没有原生侧可依靠 ✓）⇒⇒ 两端因此各有一处解码 ✓ ⇒⇒ 但规则一致 ✓。
- **将来**：文件层的规则可以住进一个 crate，两个目标各编译一次（原生侧 Rust、浏览器侧 wasm），两种形态共用一份；**暂不考虑设计与实现** ✓。
- 批次内某一项失败不影响其他项。
- 打开**不**自动触发同步，也不改变草稿状态。

**三类 key 的处置**：绑定采用的保留；去重命中（未建新绑定）的立即释放；导入失败的立即释放。

#### 5.2 聚焦与"磁盘已变化"

同一 `fileIdentity` 已有绑定时：**聚焦该标签页**，不新建文档，不覆盖磁盘内容，不清未同步提示。

聚焦时向原生侧问一句：**这个文件还是打开时的那份吗**。原生侧用句柄里保存的摘要回答，应用侧不留副本（§3.4）。

- 是 ⇒ 直接聚焦；
- 否 ⇒ 提示"磁盘上的文件已变化"，由用户决定是否重新载入；**不静默覆盖**内存中的修改。

**归属命中、但绑定已释放**时（上一次的绑定随标签页关闭而释放）：**展示 IndexedDB 里存的那一份**，不新建、不覆盖草稿，并建立新的绑定（§4.3 的 `read` ✓）。此时两份内容都在应用手上 ⇒⇒ 直接比较草稿内容与文件当前内容 ⇒⇒ 相同则基线 = 草稿修订（§2.3）⇒⇒ 不同则基线 = null ⇒⇒ 按未同步显示 ⇒⇒ 是否重新载入由用户决定。

"未同步"与"磁盘已变化"是两个独立条件：前者来自修订比较（应用侧），后者来自原生侧的问答（§3.4），或在归属命中时来自两份内容的比较。

#### 5.3 去重的优先级

现有 `SourceImport` 的去重是"同名 + 内容 SHA-256"（`documentKey`），HTML 路径完全不去重。这与文件引用是**两个维度**，需要定优先级：

1. **原生端按引用归属**：同一 `reference` ⇒ 同一份内容（同一文档 id）✓ ⇒⇒ 绑定还在就聚焦那个标签页 ✓ ⇒⇒ 句柄已放掉就展示 IndexedDB 里那一份并重新绑定 ✓ ⇒⇒ **不按内容摘要归属** ✓ ⇒⇒ 磁盘内容变了也不改归属 ✓（§5.1 ✓）。
2. **内容哈希降为二级，且仅限 Web 端**：同名同内容 ⇒ 复用同一文档 id（既有行为，保留）⇒⇒ **原生端没有这一条** ✓ ⇒⇒ 原生端由引用决定一切 ✓（§5.1 ✓）。
3. **HTML 路径**：不走去重，按 §5.1 正常新建（可编辑 HTML 的内容键与文件引用不可比）。

实现落点：`SourceImportPorts` 增加一个引用端口（或在 `open` 端口旁增加 `focus` 端口），`ImportItemResult` 增加"磁盘已变化，需确认"这一态。`src/application/workspace/sourceImport.ts` 因此**在改动面内**。

#### 5.4 拖放

拖放与文件选择进入**同一个** `SourceImport` 批次，不另开一条路径。拖放同样只拿到句柄与引用，不拿路径。

拖放产生的文件引用必须与选择器一致（同一原生来源），否则"拖进来的是刚才打开的那个文件"这种去重会失效。

**拖放要页面能听见原生那个事件** ✓ ⇒⇒ 桌面包的能力清单里**只放行事件监听那两条** ✓ ⇒⇒ **文件系统、对话框、远端一概不放行** ✓ ⇒⇒ 页面自己碰不到路径与内容 ✓ ⇒⇒ 对话框与文件读写**仍由原生侧做** ✓ ⇒⇒ 授权只在我们自己那条命令上 ✓ ⇒⇒ **那份清单不能没有** ✓ ⇒⇒ 少了它，监听注册不上 ⇒⇒ 原生侧一直发、页面从来没听 ⇒⇒ **拖放一直是死的** ✓ ⇒⇒ 而日志只说得出"出了个拒绝" ✓ ⇒⇒⇒ 所以单测把它钉住 ✓。

### 6. M5：同步

#### 6.1 读与写

**与本地文件的交道只有两种：读与写。** ⇒⇒ 下面两条主干 + 一道门，就是全部 ✓。

**读** ✓：读本地文件的当前内容 ✓ ⇒⇒ 正常 ⇒⇒ 继续 ✓；不正常 ⇒⇒ 报错 ⇒⇒ 放弃 ✓。

- **读到的是上次那一版** ⇒⇒ 与基线一致 ⇒⇒ 继续 ✓。
- **读到的是被外部改过的那一版** ⇒⇒ **分叉** ⇒⇒ **草稿自上次同步后没有改动**（`document.revision === lastSyncedRevision`）⇒⇒ 那不是冲突，是一次更新：**取文件的版本**（反向同步 ✓），`lastSyncedRevision` 随之更新 ✓ ⇒⇒ **没有人在场** ⇒⇒ **本地没有改动可丢** ⇒⇒ 反馈**不说**"本地改动不保留" ✓；**草稿也改过** ⇒⇒ 冲突 ⇒⇒ **问用户一次** ✓ ⇒⇒ **三个选择** ✓：
  - **覆盖**（写，草稿胜出）：按下面那两个基准走 ✓ ⇒⇒ 变了就重新提示，不静默覆盖 ✓ ⇒⇒ 结果是**已写回** ✓；
  - **重载**（取文件的版本，文件胜出）：**本地改动不保留** ✓ ⇒⇒ 那是**有人交出了自己的改动** ✓ ⇒⇒ 反馈**必须说清这一句** ✓ ⇒⇒ 结果是**重载** ✓ ⇒⇒ **不能记作已写回** ✓；
  - **取消**：两边都不动 ✓ ⇒⇒ 草稿保留本地改动 ✓，文件保留外部改动 ✓，文档仍是"未同步" ✓，下次保存还会再问 ✓ ⇒⇒ 结果是**取消** ✓ ⇒⇒ **不算失败** ✓。

**写** ✓：**每一次写都要进门** ✓ ⇒⇒ **门是永恒的关卡，每次都一样** ✓ ⇒⇒ **从选定文件到写入之间，必须经过它** ✓ ⇒⇒ **永远不可绕过** ✓ ⇒⇒ 前端不能选择不复核 ✓ ⇒⇒ 门在原生侧写回命令内部 ✓（§3.1 ✓）：

1. 进入写检测 ⇒⇒ **原生侧答一个状态** ✓ ⇒⇒ **正常** ⇒⇒ 写进去 ✓ ⇒⇒ **文件 = 草稿** ✓ ⇒⇒ `lastSyncedRevision` = 写出的冻结修订 ✓ ⇒⇒ 继续 ✓。
2. 不正常 ⇒⇒ **按状态选处理** ✓ ⇒⇒ 一个状态一个分支 ✓ ⇒⇒ **检测与处理分开** ✓ ⇒⇒ 两种：
   - **不可写**（`unwritable` ✓ / `invalid` ✓）⇒⇒ **提示是否另存** ✓ ⇒⇒ **是** ⇒⇒ 换目标 ⇒⇒ **再进写检测** ✓ ⇒⇒ **否** ⇒⇒ 放弃 ✓；
   - **不存在**（`missing` ✓）⇒⇒ **提示是否继续** ✓ ⇒⇒ **是** ⇒⇒ **再进写检测** ✓ ⇒⇒ 那一次**允许目标不存在** ✓ ⇒⇒ **其余复核照旧** ✓ ⇒⇒ **否** ⇒⇒ 放弃 ✓。
   - **被外部改过**（`changed` ✓）⇒⇒ **重新提示** ✓ ⇒⇒ 不静默覆盖 ✓（§6.1 ✓）。

⇒⇒ **两个分支都回到门** ✓ ⇒⇒ 换到哪里都要过一次门 ✓ ⇒⇒ **门永远不可绕过** ✓。
⇒⇒ **门只在用户点了 `保存` 或 `另存为…` 之后才启动** ✓ ⇒⇒ **绝不自动** ✓ ⇒⇒ **绝不后台** ✓ ⇒⇒ 与 §6.4"同步绝不定时自动"同一条 ✓ ⇒⇒⇒ **`另存为`那一次写也要过门** ✓ ⇒⇒ **只是它没有基准可复核** ✓ ⇒⇒ 那里是刚选的目标 ⇒⇒ 没有"上次那一版" ✓ ⇒⇒⇒ **门是同一道门** ✓ ⇒⇒ 复核的是"那个目标还在不在、能不能写" ✓ ⇒⇒⇒ 写回与另存为的差别只在**有没有基准** ✓ ⇒⇒ 不在门本身上 ✓。
⇒⇒ **重进一次不会让门变松** ✓ ⇒⇒ 门每次都一样 ✓ ⇒⇒ **每一次重进之前都有一次用户的选择** ✓ ⇒⇒ **它不会自己转起来** ✓ ⇒⇒ **不需要计数器** ✓ ⇒⇒ 界是用户 ✓。

**那五个状态是跨语言的一份事实** ✓ ⇒⇒ `ready` / `changed` / `missing` / `unwritable` / `invalid` ✓ ⇒⇒ 原生侧是 Rust 枚举 ✓、应用侧是一份名单 ✓ ⇒⇒ 那是**三份手抄的同一件事** ✓ ⇒⇒ **一处存放** ⇒⇒ `docs/design/contracts/write-back-status.json` ✓ ⇒⇒ **两侧各跑一遍那份名单** ⇒⇒ 一边多一个状态 ⇒⇒ 那边就红 ✓ ⇒⇒ 与 `scripts/check-message-vocabulary.ts` 同一手法（两侧对账 ⇒⇒ 不漂）✓ ⇒⇒ 应用侧那份名单**归属应用层** ✓ ⇒⇒ 平台层从那里取 ✓ ⇒⇒ **不另抄** ✓。

**写完之后跟一次验证读** ✓ ⇒⇒ 写 ⇒⇒ **验证读**（"那个目标还在吗" ✓）⇒⇒ **关联的有效性归它答** ✓ ⇒⇒⇒ 写成功 ⇒⇒ 关联有效 ✓；写失败 ⇒⇒ **也要有那一次读** ✓ ⇒⇒⇒ 因为有效性不来自写的成败 ✓ ⇒⇒⇒ **写完成的定义里含着这一次读** ✓ ⇒⇒⇒ 界面上的判断是**刚读出来的** ✓ ⇒⇒⇒ 不是上一次读到的旧值 ✓ ⇒⇒⇒ **虽然多一步，但依赖关系清晰** ✓（§4.3 ✓、§8.2 ✓）。

**写成功不是关联** ✓ ⇒⇒ **关联始终基于读成功** ✓ ⇒⇒ 写成功 ⇒⇒ **接着读** ✓ ⇒⇒ **读成功了才绑上那个文件** ✓ ⇒⇒⇒ 读没确认 ⇒⇒ **不建立关联** ✓ ⇒⇒⇒ 这一份还在原地 ✓ ⇒⇒⇒ **那一句要说给用户** ✓（§4.1 ✓）。

**写不进去**（原生侧报错 ✓）⇒⇒ 报**保存文件错误** ✓ ⇒⇒ 草稿不动 ✓ ⇒⇒ **关联的有效性交给那次验证读** ✓ ⇒⇒ 目标没了 ⇒⇒ 关联无效 ⇒⇒ `保存` 置灰 ✓ ⇒⇒ **不是失败推出来的** ✓。

**一次写 = 一个源快照** ✓：冻结文档 ID、修订、待写源字节与当前上下文的 identity（§4.3 ✓）⇒⇒ 之后编辑器的改动**不影响这一次** ✓ ⇒⇒ 写回去的是冻结的那一份 ✓ ⇒⇒ 草稿与文件不会差一个按键 ✓。对同一目标串行处理 ✓ ⇒⇒ 两个写不会交错写同一个文件 ✓。回填结果前核对文档 ID 与绑定实例 ✓ ⇒⇒ 失效结果只报告原目标的实际结果 ✓ ⇒⇒ 不能更新当前上下文 ✓。

**写回这一步只有 Tauri 形态有** ✓ ⇒⇒ Web 形态没有写回 ⇒⇒ 那一步记为**不适用** ✓。

**草稿的存放与本地文件是两件事** ✓ ⇒⇒ 落草稿自动发生 ✓（§6.4 ✓）⇒⇒ **不接成一个流程** ✓ ⇒⇒ 草稿那边没存住 ⇒⇒ **它自己报它自己** ✓（§9 ✓）⇒⇒ **不影响写回** ✓ ⇒⇒ **写回不保证草稿已落盘** ✓ ⇒⇒ 两边差一个按键也没关系 ✓ ⇒⇒ 草稿那一维是**常驻状态** ✓ ⇒⇒ 写回的反馈**只说文件那一句** ✓ ⇒⇒ **没有"草稿没存住所以没试"这种结果** ✓（§6.5 ✓）。

**覆盖写回的基准从哪来（M5-b 要解决的）** ✓：**摘要不出原生侧** ✓ ⇒⇒ 应用侧拿不到"用户看到的那一版"的值 ✓ ⇒⇒ **原生侧自己记着** ✓ ⇒⇒ 原生侧在**报告冲突的那一刻**（`detect_native_target` 答"变了"时）把当时看到的摘要记下来 ✓ ⇒⇒ 覆盖写回时用它当基准 ✓ ⇒⇒ **这不是令牌** ✓ ⇒⇒ 没有签发、消费、失效、不可复用 ✓ ⇒⇒ 只是"上次看到的那一版"这一条事实 ✓ ⇒⇒ 用户取消就丢掉 ✓ ⇒⇒ 换掉目标就丢掉 ✓。

⇒⇒ **普通写回与覆盖写回调的是同一条命令，但基准不同** ✓ ⇒⇒ 命令要能表达"这次是覆盖" ✓ ⇒⇒ **不是前端传期望摘要** ✓ ⇒⇒ 是前端说"这次按冲突那次看到的版本覆盖" ✓ ⇒⇒ 原生侧据此选基准 ✓ ⇒⇒ **前端仍然拿不到摘要值** ✓ ⇒⇒ 没有第二份事实会漂 ✓（§3.4 ✓）。

**G4 提交前复核（退化后的形态）。** 复核只做一件事：**比较目标当前的摘要与某一份"应该是它"的摘要**。两份摘要都在原生侧 ⇒⇒ 前端不传期望摘要 ⇒⇒ 应用侧没有第二份事实会漂（§3.4）。

**复核在写回命令内部** ✓ ⇒⇒ **不是一次独立问答** ✓ ⇒⇒ 问答与应用侧往返之间目标可能又变 ✓ ⇒⇒ 那种复核拦不住 ✓ ⇒⇒ **复核的最后一刻在临时文件写完之后、rename 之前** ✓ ⇒⇒ 检查与替换的间隔最短 ✓。

**两种写回，两个基准** ✓：

| 写回                           | 基准                                       | 拦的是什么                                   |
| ------------------------------ | ------------------------------------------ | -------------------------------------------- |
| **普通写回**（正向同步）       | 授权里记的**"应用手上那一版"**             | 读进来之后被外部改了 ⇒⇒ 不写它 ⇒⇒ 报冲突     |
| **覆盖写回**（用户选了"覆盖"） | **用户看到的那一版**（冲突时观察到的摘要） | 用户点确认之后又被改了 ⇒⇒ 不写它 ⇒⇒ 重新提示 |

**两个基准都是原生侧自己有的** ✓ ⇒⇒ 前端不传 ✓ ⇒⇒ 前端不能选择不复核 ✓ ⇒⇒ 复核是写回命令自带的 ✓。

**覆盖写回要记住"用户看到的那一版"** ✓ ⇒⇒ 原生侧在报告冲突时把当时看到的摘要记下来 ✓ ⇒⇒ **这不是令牌** ✓ ⇒⇒ 没有签发、没有消费、没有失效、没有不可复用 ✓ ⇒⇒ 只是"上次看到的那一版"这一条事实 ✓ ⇒⇒ 用户取消就丢掉 ✓ ⇒⇒ 换掉目标（另存为 ✓）就丢掉 ✓ ⇒⇒ 覆盖写回时用它当基准 ✓ ⇒⇒ 变了 ⇒⇒ 重新提示 ✓。

**为什么不是一次性令牌**：令牌要签发、消费、失效、不可复用，要与应用侧的文档 ID、绑定实例、待写修订三处对齐，还要处理用户取消或换掉目标时撤下确认——代价远大于它解决的问题。退化后**覆盖从一个决定变成"决定 + 一次复核"** ⇒⇒ 复核用的就是原生侧已有的那份摘要 ⇒⇒ 原生侧只有一处会算摘要的地方 ⇒⇒ 没有第二份事实会漂。

**放弃了什么（明确记下）**：对象身份（卷与文件 ID / 设备与 inode）不引入 ⇒⇒ 相同路径换成另一个文件、字节也相同时，按"没变"处理（这与"归属按引用、不按内容"是一致的：引用变了才是另一个文件）。一次性确认令牌不引入 ⇒⇒ 覆盖写回不是"只尝试一次"的受控提交 ⇒⇒ 若提交失败，用户需要重新走一次保存。**验收以提交前复核为准**（外部进程仍可能在最后复核后修改目标）。

**覆盖不是无条件写入**：用户在对话框里点了"覆盖"之后、真正写入之前，文件可能又变了 ⇒⇒ 覆盖写回带基准 ⇒⇒ 变了就重新提示，不静默覆盖。

**搁置**：冲突里"把草稿另存到第三个文件、两边都留下"这个出口本期不做（§13）；本期只有上面三个选择。

写入内容随源格式而异：Markdown 文档写原始 Markdown 字节，不写渲染结果；可编辑 HTML 文档写其源载荷，不写 Markdown 覆盖。

**字节保真（已知限制）**：原生读取会剥掉 UTF-8 BOM，编辑器的值把 CRLF 规范化为 LF，因此同步出去的文件是**无 BOM 的 LF**。对原本是 CRLF 的 Windows 文件，这是一次全文件差异。本期不保真换行风格，也不弹提示——但这条要写进设计，别在验收时当缺陷。

**写回结果只有五种** ✓（分类与上下文怎么变见 §6.5 ✓）：**不适用**（没有目标 ✓）、**已写回** ✓、**重载** ✓、**取消** ✓、**失败** ✓。⇒⇒ **它们由 §6.1 的两条主干与分支推出来** ✓ ⇒⇒ 不另立一张清单 ✓。冲突后选择重载时记录其结果并更新同步基线，**不能记作已写回** ✓。已写回结果只确认实际提交的修订与绑定 ✓。Web 无目标时写回**不适用** ✓（§2.1 ✓）。**常驻状态区分两行表达** ✓（§2.2 ✓、§8.4 ✓）：草稿维度与同步维度各说各的 ✓ ⇒⇒ 草稿那一行说它自己的自动落盘 ✓ ⇒⇒ 同步那一行说文件 ✓ ⇒⇒ 操作反馈说"刚才那一次" ⇒⇒ **只说文件那一次** ✓ ⇒⇒ 常驻行说"现在是什么状态" ✓ ⇒⇒ 不重复 ✓。

#### 6.2 另存为

另存为**产生另一个文档**：

1. `select_native_save`（带建议文件名，文件名规则复用导出契约的完整名与扩展名）。
2. 用户取消 ⇒ 无新句柄，无任何状态变化。
3. 写出成功后**新建一个文档**绑定该文件，初始 `lastSyncedRevision` = 写出的修订（即已同步），并切换过去。**旧文档不受影响**：它继续同步它自己的文件（或没有同步目标），两边互不相关。

**跨目录的相对引用（已知限制）**：正文里的相对图片引用（如 `![](images/a.png)`）在源快照语义下**不被改写**。另存到另一个目录后，这些引用在新位置会失效。写入的 .md 仍然只含相对引用，路径语义由新目录决定。

因此另存为必须提示这一点，并提供两个可选项（本期只提示，不自动处理）：

- 接受：新目录下的相对引用按新位置解释（可能裂图）；
- 或先在原目录另存，再手动搬运资源。

把资源一并写出（定义资源目录布局）或把引用改写为绝对/内联，属于后续能力，本期不做（§13）。

另存为是显式选择新源文件目标的操作，成功后按 §2.1 创建并绑定新文档。本期另存为的原文件绑定由 Tauri 提供。Web 继续通过导出下载源文件副本，下载不会建立可写回的本地绑定。导出由独立导出流程交付冻结产物，包括 Markdown 源输出，均不建立或改变当前文档的绑定和同步基线。

**另存为的形状（M5-b）** ✓：**它是一次 `write-new`** ✓（§4.3 ✓）⇒⇒ **不是"改指绑定"** ✓ ⇒⇒ 产生**另一个文档** ✓ ⇒⇒ 旧文档不受影响 ✓ ⇒⇒ 两边互不相关 ✓。

- **选目标** ✓：Tauri 侧 `select_native_save` ✓（带建议文件名 ✓）⇒⇒ Web 侧**没有这一步** ✓ ⇒⇒ Web 的另存为就是导出下载 ✓ ⇒⇒ 不建立绑定 ✓。
- **写出去** ✓：走**通用字节写入**（`write_native_bytes` ✓）⇒⇒ **不是 `write_native_sync`** ✓ ⇒⇒ 因为目标是**新选的** ✓ ⇒⇒ 那里没有"应用手上那一版" ✓ ⇒⇒ 无从复核 ✓ ⇒⇒ 而且**本来就要盖掉它** ✓ ⇒⇒ 用户在系统对话框里已经确认过 ✓。
- **取消** ✓：没有句柄 ⇒⇒ **不新建文档** ✓ ⇒⇒ 旧文档的标题与状态**全部不变** ✓（M5-4 ✓）。
- **成功** ✓：**新建**一个文档 ✓ ⇒⇒ 绑定新文件 ✓ ⇒⇒ 初始 `lastSyncedRevision` = 写出的修订 ✓ ⇒⇒ **初始即已同步** ✓（M5-5 ✓）⇒⇒ 切换过去 ✓ ⇒⇒ 旧文档**继续同步它自己的文件** ✓ ⇒⇒ 再次打开新文件聚焦新文档 ✓。

**另存期间继续编辑** ⇒⇒ **只记录实际写出的冻结修订** ✓ ⇒⇒ 冻结之后的那次编辑**仍然算未同步** ✓（M5-12 ✓）⇒⇒ 与同步期间的新编辑同理 ✓。

**同步期间发起另存为** ⇒⇒ **等已发出的同步完成再切换** ✓ ⇒⇒ 迟到结果只影响原上下文 ✓ ⇒⇒ 原上下文可能已经不在了 ⇒⇒ 那就只报告原目标的实际结果 ✓ ⇒⇒ 不更新当前上下文 ✓（M5-11 ✓）。

#### 6.3 显式动作与快捷键

快捷键（`Ctrl/Cmd+S` 保存、`Ctrl/Cmd+Shift+S` 另存为、`Ctrl/Cmd+O` 打开）**只触发与按钮完全相同的动作**，不构成第二条路径。

#### 6.4 "保存"在两端不是同一个动作

**草稿落盘是自动的** ✓ ⇒⇒ 编辑后自动落 IndexedDB ✓ ⇒⇒ **两端都一样** ✓ ⇒⇒ 不需要按钮来触发 ✓ ⇒⇒ **落盘那一半从"保存"里拆出来** ✓ ⇒⇒ 落盘是它自己的事 ✓ ⇒⇒ 不再是任何按钮的一部分 ✓。

**"保存"现在只指写回文件** ✓ ⇒⇒ **只有那里能写回磁盘** ✓ ⇒⇒ Web 形态**没有"保存"这个动作** ✓ ⇒⇒ 顶栏**那个控件仍在，但整组灰掉** ✓ ⇒⇒ 理由与桌面端**同一条**（没有同步目标 ⇒ 写回不可用 ✓）⇒⇒ **界面两形态一致** ✓（§8.2 ✓）。

**为什么同步不能自动** ✓：**写回会覆盖磁盘上的文件** ✓ ⇒⇒ 那是有后果的动作 ✓ ⇒⇒ **必须由用户显式触发** ✓ ⇒⇒ 不能交给定时器 ✓ ⇒⇒ 草稿自动、同步手动 ✓ ⇒⇒ 这两件事的**后果不同** ✓ ⇒⇒ 所以它们的**触发方式也不同** ✓。

**Web 形态的 `Ctrl/Cmd+S`** ⇒⇒ 没有"保存"可触发 ⇒⇒ **它仍是"立即落盘"** ✓ ⇒⇒ 把待落盘的草稿立刻写下去 ✓ ⇒⇒ 绕过去抖的等待 ✓ ⇒⇒ 这是"确保落盘了"的出口 ✓ ⇒⇒ **不是保存按钮的替代** ✓ ⇒⇒ 不违反"取消按钮" ✓ ⇒⇒ 界面不显示按钮 ✓ ⇒⇒ 快捷键仍在 ✓ ⇒⇒ 它做的是**落盘**那件事 ✓ ⇒⇒ 不是写回 ✓。

|                | 草稿落 IndexedDB                                      | 写回文件                                   |
| -------------- | ----------------------------------------------------- | ------------------------------------------ |
| **Web 形态**   | **自动** ✓ ⇒⇒ 去抖后落盘 ✓ ⇒⇒ `Ctrl/Cmd+S` 立即落盘 ✓ | 不存在 ✓                                   |
| **Tauri 形态** | **自动** ✓ ⇒⇒ 同上 ✓                                  | **只由"保存"按钮触发** ✓ ⇒⇒ 绝不定时自动 ✓ |

**按钮的文案与提示** ✓：Tauri 端按钮仍叫**"保存"** ✓（用户熟悉这个动作 ✓）⇒⇒ 提示写清它做什么 ✓（"写回文件" ✓）⇒⇒ **不叫"同步"** ✓ ⇒⇒ 那是实现里的说法 ✓ ⇒⇒ 用户不需要那个词 ✓。

**状态区仍显示两个维度** ✓（§2.2）✓：草稿维度（已更新 / 已保存）与同步维度 ✓ ⇒⇒ 两端同一套文案 ✓ ⇒⇒ 措辞各归各的 ✓ ⇒⇒ 草稿那一行说草稿、同步那一行说文件 ✓ ⇒⇒ 不用含混的"已保存" ✓。**草稿维度不受"取消按钮"影响** ✓ ⇒⇒ 它说的是**状态** ✓ ⇒⇒ 落盘自动发生 ✓ ⇒⇒ 状态照旧有 ✓。

#### 6.5 M5-b 的形状：规则在应用层，与磁盘打交道的那一半在原生侧

**三个问句，各有一个答案。**

**问句一：同步这一步的规则住在哪一层？** ⇒⇒ **应用层** ✓ ⇒⇒ 一个纯模块 ✓ ⇒⇒ 不必起浏览器、不必开桌面外壳就能盯住 ✓ ⇒⇒ 与 `documentOpen.ts` 同一范式 ✓（宿主只给端口 ✓ ⇒⇒ 平台差异留在平台那一侧 ✓ ⇒⇒ 这里只有规则 ✓）。**原生侧不判"该同步还是该反向"** ✓ ⇒⇒ 它只回答"磁盘上那份是什么"与"写进去没有" ✓。

**问句二：两端的行为差在哪？** ⇒⇒ 差在**与磁盘打交道的那一半** ✓：

|                           | Web 形态                                   | Tauri 形态                                                            |
| ------------------------- | ------------------------------------------ | --------------------------------------------------------------------- |
| **落草稿**（IndexedDB）   | 应用层 ✓                                   | 应用层 ✓                                                              |
| **读本地文件**            | 浏览器 `File` 对象（**唯一的导入原语** ✓） | 原生侧 `read_native_text` ✓ 受守卫 ✓                                  |
| **写回文件**              | **没有** ✓ ⇒⇒ 只能导出下载 ✓               | 原生侧 `write_native_sync` ✓ 受守卫 ✓ ⇒⇒ **复核在它内部** ✓（§6.1 ✓） |
| **问"那个目标什么状态"**  | **没有** ✓ ⇒⇒ 没有句柄可问 ✓               | 原生侧 `detect_native_target` ✓ 受守卫 ✓                              |
| **选文件 / 另存为对话框** | 浏览器下载 ✓                               | 原生侧 `select_native_open` / `select_native_save` ✓ 受守卫 ✓         |

⇒⇒ **草稿那一步不是原生侧的事** ✓ ⇒⇒ 它是浏览器存储 ✓ ⇒⇒ 与原生侧无关 ✓ ⇒⇒ 把"保存"整体归给原生侧，Web 端就无从落草稿 ✓ ⇒⇒ 所以**草稿落盘（应用层，两端都有）+ 写回（只有 Tauri 形态有）** ✓ ⇒⇒ **落盘自动、同步手动** ✓（§6.4 ✓）。

⇒⇒ **Web 形态没有"保存"这个动作** ✓（§6.4 ✓）⇒⇒ 没有同步目标 ✓ ⇒⇒ 不弹任何对话框 ✓ ⇒⇒ **整条同步逻辑在 Web 形态下不跑** ✓ ⇒⇒ 所以它是**一个平台端口** ✓ ⇒⇒ 应用层不判 `isTauri` ✓ ⇒⇒ 与 `documentOpen.ts` 的 `sameVersion` 同一处理 ✓（Web 侧那个实现答不了就抛 ✓ ⇒⇒ 这里按"变了"处理 ✓）。

**问句三：冲突三选一的状态存在哪？** ⇒⇒ **哪里都不存** ✓ ⇒⇒ 冲突是**同步操作内部的一次提问** ✓ ⇒⇒ 提问与作答都在这一次操作里完成 ✓ ⇒⇒ **三个答案各落到一项写回结果上** ✓（覆盖 ⇒ 已写回 ✓、重载 ⇒ 重载 ✓、取消 ⇒ 取消 ✓）⇒⇒ 应用层没有"待用户决定"这个状态要留 ✓ ⇒⇒ 原生侧也不持有它 ✓ ⇒⇒ 原生侧只回答事实 ✓。**问句三的答案因此是：它不是一个状态** ✓。

**端口形状** ✓（纯模块拿端口，宿主给实现 ✓）：

| 端口                           | 问什么                                           | Tauri 侧                                                                                                                  | Web 侧             |
| ------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `detect(handle)`               | **那个目标是什么状态** ✓ ⇒⇒ 答那个集合里的一个 ✓ | `detect_native_target` ✓                                                                                                  | **没有** ✓ ⇒⇒ 抛 ✓ |
| `write(handle, bytes, intent)` | 把这批字节写进去                                 | `write_native_sync` ✓ ⇒⇒ **复核在它内部** ✓ ⇒⇒ **它也答一个状态** ✓ ⇒⇒ `intent` 说"这次是覆盖" ✓ 或"这次允许目标不存在" ✓ | **没有** ✓ ⇒⇒ 抛 ✓ |
| `read(handle, format)`         | 磁盘上那份的**源快照**是什么                     | `read_native_text` ✓ ⇒⇒ 可编辑 HTML 解出载荷 ✓                                                                            | **没有** ✓ ⇒⇒ 抛 ✓ |
| `selectTarget(name)`           | 另存为选一个新目标                               | `select_native_save` ✓ ⇒⇒ **给出文件引用** ✓                                                                              | **没有** ✓ ⇒⇒ 抛 ✓ |
| `writeBytes(handle, bytes)`    | 把这批字节写进新目标                             | `write_native_bytes` ✓ ⇒⇒ **不复核** ✓ ⇒⇒ 那里没有基线 ✓                                                                  | **没有** ✓ ⇒⇒ 抛 ✓ |
| `releaseHandle(handle)`        | 放掉这次没有用上的授权                           | `release_native_file` ✓                                                                                                   | **没有** ✓ ⇒⇒ 抛 ✓ |
| `sameDirectory(first, second)` | 这两个文件在不在同一个目录                       | `is_native_same_directory` ✓ ⇒⇒ **路径不出原生侧** ✓                                                                      | **没有** ✓ ⇒⇒ 抛 ✓ |

**写回结果的分类** ✓（**由 §6.1 的两条主干与分支推出来** ✓ ⇒⇒ 不另立一份清单 ✓ ⇒⇒ 别的章节引用它 ✓ ⇒⇒ 只有这一份 ✓）：

| 结果             | 什么时候                                                                                                                                      | 上下文怎么变                                                             | 反馈要说的                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `not-applicable` | **没有同步目标** ✓ ⇒⇒ 写回**不适用** ✓ ⇒⇒ **入口已经灰掉** ✓（§8.2 ✓）⇒⇒ **走不到这一步** ✓ ⇒⇒ 只剩**渲染时还有目标、点击时已经没了**这一支 ✓ | 不变                                                                     | 不适用 ✓（**不提示** ✓ ⇒⇒ 不需要问要不要另存 ✓）                 |
| `written`        | **文件 = 草稿** ✓（普通写回 ✓ 与用户选覆盖 ✓ 都落这里 ✓）                                                                                     | `lastSyncedRevision` = 写出的冻结修订 ✓；`failure` 清掉 ✓                | 已写回文件 ✓                                                     |
| `reloaded`       | **草稿 = 文件** ✓（自动反向同步 ✓ 与用户选重载 ✓ 都落这里 ✓）                                                                                 | 草稿取文件的版本 ✓；`lastSyncedRevision` = 该版本 ✓；`failure` 清掉 ✓    | **自动的那次不说"本地改动不保留"** ✓；**用户选重载的那次要说** ✓ |
| `cancelled`      | 用户选了取消                                                                                                                                  | **两边都不动** ✓ ⇒⇒ 仍是未同步 ✓ ⇒⇒ `failure` 不写 ✓ ⇒⇒ 下次保存还会问 ✓ | 两边都没动，下次再问 ✓                                           |
| `failed`         | 写不进去（IO ✓ / 句柄失效 ✓）✓ ⇒⇒ **目标没了不是失败** ✓ ⇒⇒ 它进门那一条 ✓ ⇒⇒ 门没过 ⇒⇒ 那是失败 ✓                                            | **草稿不动** ✓ ⇒⇒ 绑定不变 ✓ ⇒⇒ `failure` 写下 ✓ ⇒⇒ 报**保存文件错误** ✓ | 保存文件错误，草稿还在工作区 ✓                                   |

**"冲突待决定"不在清单里** ✓ ⇒⇒ 它是**问题**，不是结果 ✓ ⇒⇒ 三个答案各自有地方落 ✓ ⇒⇒ 所以不需要一个状态来记"正等着用户" ✓。

**"覆盖"与"普通写回"合成一项** ✓ ⇒⇒ 它们在上下文上的效果**完全一样**（文件 = 草稿 ✓ ⇒⇒ 基线 = 写出的修订 ✓）⇒⇒ 区别只在**基准** ✓ ⇒⇒ 而基准是**原生侧的事** ✓ ⇒⇒ 前端只说"这次是覆盖" ✓（端口的 `intent` ✓）⇒⇒ **前端不能选择不复核** ✓（§6.1 ✓）⇒⇒ 所以应用层不需要两个结果 ✓。

**"自动反向同步"与"用户选重载"也合成一项** ✓ ⇒⇒ 上下文效果**完全一样**（草稿 = 文件 ✓ ⇒⇒ 基线 = 那一版 ✓）⇒⇒ 区别只在**有没有人在场** ✓ ⇒⇒ 而问的那一方**就是提供 `decide` 端口的那一方** ✓ ⇒⇒ **它自己知道** ✓ ⇒⇒ 应用层不需要两个结果 ✓。**但反馈必须分清** ✓ ⇒⇒ 自动那次**没有本地改动可丢** ✓ ⇒⇒ 不说那句 ✓；用户选重载那次**本地改动没了** ✓ ⇒⇒ **必须说** ✓ ⇒⇒ 所以**结果里带上问过没有、问了什么** ✓（`conflict` ✓）⇒⇒ 反馈那一层据此说清 ✓。

**草稿与写回不是一件事** ✓ ⇒⇒ **不是"两样结果"，是没有一个合并的结果** ✓ ⇒⇒ 写回的反馈**只说文件** ✓ ⇒⇒ 草稿那一维是**常驻状态** ✓ ⇒⇒ 落草稿失败 ⇒⇒ **它自己报它自己** ✓ ⇒⇒ **不决定写回的结果** ✓ ⇒⇒ **不接成一个流程** ✓（§6.1 ✓）。

**草稿与文件不接成一个流程** ✓ ⇒⇒ 落草稿是它自己的事 ✓（§6.1 ✓）⇒⇒ **草稿失败不决定写回的结果** ✓ ⇒⇒ **写回不保证草稿已落盘** ✓ ⇒⇒ 两边差一个按键也没关系 ✓。

**一次保存 = 一个源快照** ✓ ⇒⇒ 冻结文档 ID、修订、待写字节 ✓ ⇒⇒ 冻结之后编辑器的改动**不影响这次保存** ✓ ⇒⇒ 写回去的是冻结的那一份 ✓ ⇒⇒ 草稿与文件不会差一个按键 ✓。

**按文档 ID 回填** ✓ ⇒⇒ 切换标签页期间完成的同步 ✓ ⇒⇒ 只更新它自己的那个文档 ✓ ⇒⇒ **不串到当前标签页** ✓ ⇒⇒ 同步期间的新编辑**仍然算未同步** ✓ ⇒⇒ 因为基线记的是写出的那个冻结修订 ✓。

**保存期间发起另存为** ⇒⇒ 等已发出的同步完成再切换 ✓ ⇒⇒ 迟到结果只影响原上下文 ✓ ⇒⇒ 原上下文可能已经不在了 ⇒⇒ 那就只报告原目标的实际结果 ✓ ⇒⇒ 不更新当前上下文 ✓。

**序列化** ✓ ⇒⇒ **对同一目标串行处理** ✓ ⇒⇒ 两个保存不会交错写同一个文件 ✓ ⇒⇒ 原生侧同目标串行边界内也只做一次最终提交 ✓（§6.1 ✓）。

**同步那一行的五种说法** ✓（§2.2 ✓）：`none`（无目标）、`target-missing`（目标没了 ✓）、`synced`、`unsynced`、`failed`（同步失败）✓ ⇒⇒ **"同步失败"这一态到这里才有** ✓ ⇒⇒ 上下文里那个 `SyncStatus` 类型要长出第五个值 ✓ ⇒⇒ 它由**最近一次写回结果**与**读判断**派生 ✓ ⇒⇒ 不是冲突 ✓ ⇒⇒ 冲突有它自己的呈现 ✓（对话框 ✓）。

### 7. M6：本地资源（已拆出）

resources 面（M6）已拆到**《本地资源支持设计》**（本册 A7）：解析与内联的落点、资产键、绝对路径引用、路径解析与目录授权、预算与外链、资源类型边界、重新读取资源，以及 M6 的验收条目、实施步骤与代码落点，都在那边。

本文保留与它共享的部分：上下文的 `resources` 面与 `refresh-assets` 变化（§4.1、§4.3）、状态区的待处理资源计数（§8.6）、隔离边界里的目录授权条款（§10）。

### 8. UI 规格

#### 8.1 入口

文档相关的入口**留在侧栏**（现状位置：`Sidebar.tsx` 的"新建/导入"操作条），不另在顶栏开一套：

| 环境   | 操作条                       | 下拉项                                            |
| ------ | ---------------------------- | ------------------------------------------------- |
| 桌面端 | **打开**（系统选择器）/ 导入 | 打开本地文件… / 导入自包含 HTML…                  |
| Web 端 | **打开文件**（浏览器选择器） | 载入工作区副本，可通过共用导入入口处理自包含 HTML |

Web 复用现有单一文件输入。桌面通过原生选择器授予本地能力，两端交给同一 `SourceImport` 按扩展名分流。原生选择器过滤器包含 `md`、`markdown`、`txt`、`html`、`htm`。

> 注意：文件对话框会展示 `.html`，但只有**含自包含载荷**的 `.html` 能被解码；普通手写 HTML 会在导入时报"HTML 没有有效源载荷"。这个差异要在选择器附近有一句说明，或在失败提示里讲清楚。

#### 8.2 顶栏

- **桌面端**：**一个分裂按钮** ✓ ⇒⇒ **主区 = `保存`** ✓ ⇒⇒ 点击 = **写回文件** ✓（§6.4 ✓）⇒⇒ **箭头 = 菜单** ✓ ⇒⇒ 菜单里是**另存为…** ✓ ⇒⇒ 写回是高频动作 ⇒⇒ **不该多一次点击** ✓。
- **三种关联状态，三个形状** ✓ ⇒⇒ **"保存"始终是"把这一份写到一个本地文件"** ✓ ⇒⇒ 区别只在**写到哪里** ✓ ⇒⇒ **"另存为"是"写到另一个本地文件"** ✓ ⇒⇒⇒ 它俩都是写 ✓ ⇒⇒⇒ 所以"能不能用"由**关联状态**与**能不能选到一个新目标**共同决定 ✓ ⇒⇒⇒ **关联状态不是应用自己维护的** ✓ ⇒⇒ 它是**读判断的派生** ✓ ⇒⇒⇒ **每次写完都刷新一次** ✓ ⇒⇒⇒ **"空" = 还没有文件面** ✓ ⇒⇒ **"有效" = `file.targetPresent` 为真** ✓ ⇒⇒ **"无效" = 它为假** ✓ ⇒⇒⇒ 三种都是**派生出来的** ✓ ⇒⇒：

| 关联状态                   | `保存`                                                                                                                        | `另存为…`                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **空**（还没有本地文件）   | **可用** ✓ ⇒⇒ 点击弹原生对话框 ✓ ⇒⇒ **文件名留空** ✓ ⇒⇒ 用户自己填 ✓ ⇒⇒ 写成功 ⇒⇒ **接着读** ✓ ⇒⇒ **读成功了关联才成立** ✓ ⇒⇒ | **不可用** ✓ ⇒⇒ 它做的事与 `保存` **完全一样** ✓ ⇒⇒ **不重复给入口** ✓ |
| **有效**                   | **可用** ✓ ⇒⇒ 写回那个文件 ✓                                                                                                  | **可用** ✓ ⇒⇒ 写到新文件 ⇒⇒ **另一个文档** ✓                           |
| **无效**（本地文件不存在） | **置灰** ✓ ⇒⇒ 写不进去 ⇒⇒ **不给一个必然失败的按钮** ✓ ⇒⇒ 状态区那一行说清为什么 ✓                                            | **可用** ✓ ⇒⇒ 那是出路 ✓ ⇒⇒ 写到新文件 ⇒⇒ **另一个文档** ✓             |

- **"关联无效"是读侧的一句问答** ✓ ⇒⇒ **"那个目标还在吗"** ✓ ⇒⇒ 原生侧答 ✓ ⇒⇒ 应用侧据它派生 ✓ ⇒⇒ **不是写失败的结果** ✓ ⇒⇒ **写失败不产生新的一类** ✓ ⇒⇒⇒ 同一件事由读侧答一次即可 ✓ ⇒⇒ **不是应用自己判断** ✓（§1.2 ✓）。
  - **什么时候问** ✓ ⇒⇒ **每一次读** ✓ ⇒⇒ 打开时 ✓ ⇒⇒ 冲突那次读 ✓ ⇒⇒⇒ **每一次写之后必跟一次验证读** ✓ ⇒⇒⇒ 写失败 ⇒⇒ **也要补问一次** ✓ ⇒⇒ **写完成的定义里含着它** ✓ ⇒⇒ **没有后台监视** ✓（§13 ✓）⇒⇒ 它是**点时事实** ✓ ⇒⇒ 界面按它派生 ✓ ⇒⇒ 过期了就等下一次碰到它才知道 ✓ ⇒⇒ **不撒谎** ✓ ⇒⇒ 置灰是**上一次读到时的判断** ✓ ⇒⇒ **写完之后那个判断一定是刚读出来的** ✓。
- **Web 端永远没有"能选到一个新目标"** ✓ ⇒⇒ `保存` 无事可做 ⇒⇒ **整组灰掉** ✓（§6.4 ✓）⇒⇒ 理由与桌面端**同一条** ✓ ⇒⇒ **界面两形态一致** ✓。
- **状态在动作之前就说清** ✓ ⇒⇒ 不提示、不自动改 ✓ ⇒⇒ 不是"先接受一个没意义的动作、再问要不要换个意思" ✓ ⇒⇒ **同一份派生，两处呈现** ✓（状态区那一行不显示 ✓ ⇒⇒ 按钮也灰 ✓ ⇒⇒ §2.3 ✓）。

#### 8.3 文档标题区

- 已关联：显示文件名；`displayPath` 存在时以次要样式显示定位串。
- 未关联：显示标题，不显示路径占位。
- 未同步：标题旁显示标记，悬浮提示"本地文件有未同步的修改（Ctrl/Cmd+S）"。
- 不在标题上显示"已保存至磁盘"这类含混措辞：草稿与原文件两个维度分别表达。

#### 8.4 状态区

状态区按 §2.2 显示**两行** ✓：草稿维度（已更新 / 已保存）与同步维度（无同步目标 / 已同步 / 未同步 / 同步失败）✓ ⇒⇒ **有同步目标时两行都在** ✓ ⇒⇒ 没有同步目标时只显示草稿那一行 ✓ ⇒⇒ 操作反馈按 §6.1 分别表达草稿持久化和写回结果 ✓ ⇒⇒ 反馈说"刚才那一次"，常驻行说"现在是什么状态" ✓ ⇒⇒ 不重复 ✓。

#### 8.5 提示文案

| 情形                                         | 文案要点                                                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 用户取消选择 / 另存为                        | 中性陈述，不出现"失败"                                                                                                               |
| 写回那一项灰掉（没有同步目标）               | 说明这一份还没有关联本地文件；**不弹提示** ✓ ⇒⇒ 菜单里的"另存为"可选 ✓                                                               |
| 写盘失败                                     | 说明原文件未被改动                                                                                                                   |
| 同步时发现文件已被外部改动                   | 说明应用外有改动，请选择**覆盖**（用草稿覆盖文件）、**重载**（用文件覆盖草稿，**本地改动不保留**）或**取消**（两边都不动，下次再问） |
| 保存文件错误                                 | 说明草稿已在本地工作区，失败的是文件；给出重试入口                                                                                   |
| 另存为跨目录                                 | 提醒相对图片引用会按新位置解释                                                                                                       |
| 目标已不可用（写检测答"不可写"或"不存在" ✓） | 说明那个文件不能写进去了，可另存为                                                                                                   |
| 来源守卫拒绝                                 | 友好提示，不暴露内部标识                                                                                                             |
| 资源不可用                                   | 指出是哪一处引用、为什么不可用（《本地资源支持设计》§9）                                                                             |

**文本配置。** **配置项的形状取决于具体需求，不预先定** ✓ ⇒⇒ **但文案不硬编码在组件里** ✓ ⇒⇒ 文案进应用那一份文案表 ✓ ⇒⇒ 缺项回退内置默认 ✓。在现有应用文案表集中配置，按稳定原因码和场景映射。至少提供打开拒绝、大小或编码不符、句柄失效、保存冲突、确认失效或文件再次变化、写入失败、资产越界与超限的标题、说明和操作标签。保存冲突提供覆盖、重载、取消的文案，确认失效提示重新检查后再确认。顶栏分裂按钮的文案：主区"保存"，菜单里"保存（写回文件）"与"另存为…"。尺寸等可展示参数由实际限制填入。缺项回退至内置默认文案，内部路径、句柄标识和原始异常不进入文案。Rust 输出机器码与允许展示的参数。权限、确认次数和提交准入规则由原生实现强制执行，文案配置不影响判定。

**上限这类参数：谁拥有谁给出** ✓ ⇒⇒ **表里不写死数字** ✓ ⇒⇒ 用户看得到"多少" ✓ ⇒⇒ 没有上限时退回一句概括的 ✓。三处来源：

| 参数                      | 谁拥有                                                                                                  | 怎么到文案                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 原生侧的读 / 写上限       | 原生侧（`READ_LIMIT` / `WRITE_LIMIT`）                                                                  | 随机器码给出（载荷里的 `limitBytes`）✓ ⇒⇒ 前端不复制一份 ✓ |
| 应用侧守的导入 / 写入上限 | **契约**（`docs/contracts/file-read.json` ✓）⇒⇒ 应用侧从它读 ✓                                          | 调用文案时给出 ✓ ⇒⇒ 原生侧的那份常量由测试盯住与契约相等 ✓ |
| 源文上限                  | 冻结的运行预算契约（`taskBudget.input.markdownUtf8Bytes` ✓）与文档模型上限（`DOCUMENT_MARKDOWN_MAX` ✓） | 同上 ✓                                                     |

**资产预算（项数 / 单项 / 合计）在 M6 实施时加** ✓ ⇒⇒ 那时它归《本地资源支持设计》✓ ⇒⇒ 参数形状随那边定 ✓（§1.3 的原则 ✓）。

#### 8.6 视图模型：界面读上下文的哪些字段

界面不自己判断，只读由上下文派生出来的视图模型。每一处显示都写明它读什么，避免各处各判一遍。

| 界面位置         | 读什么                                                                                                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 顶栏那个分裂按钮 | **主区 = 写回文件** ✓（§6.4 ✓）⇒⇒ **箭头 = 菜单** ✓ ⇒⇒ 菜单里**另存为…** ✓ ⇒⇒ **可用性由派生出来的那一个形状给** ✓ ⇒⇒ **界面不自己判** ✓（§8.6 ✓）⇒⇒ Web 端**整组恒灰** ✓（那里永远没有同步目标 ✓ ⇒⇒ 另存为也不在那个菜单里 ✓） |
| 关联有效性       | `file.targetPresent` ✓ ⇒⇒ **那是读判断的答案** ✓ ⇒⇒ **界面只读它** ✓ ⇒⇒ 不自己问、不自己判 ✓ ⇒⇒ 那个形状由它**派生** ✓（§8.2 ✓）⇒⇒ **每次写完它就新** ✓ ⇒⇒ 不是上一次读到的旧值 ✓                                               |
| 关闭标签页       | 派生出来的那一个理由（**草稿没存住** ✓ / **文件没写回** ✓）⇒⇒ **问的是写那一件** ✓ ⇒⇒ **放弃 = 不写回直接关** ✓ ⇒⇒ 草稿在它自己的存放处 ⇒⇒ 关掉不丢 ✓                                                                           |
| 标题区           | `file.displayName` / `file.displayPath`；未同步标记 = 当前修订 ≠ `sync.lastSyncedRevision`                                                                                                                                      |
| 状态区           | **两行** ✓：草稿维度（已更新 / 已保存）与同步维度（无同步目标 / 已同步 / 未同步 / 同步失败，§2.2）✓ ⇒⇒ 两行各读各的字段 ✓ ⇒⇒ 措辞互不混淆 ✓。**同步那一行读派生出来的那一个状态** ✓ ⇒⇒ 界面不自己判 ✓（§2.3 的派生顺序 ✓）      |
| 冲突提示         | **由同步操作在冲突那一刻唤起** ✓ ⇒⇒ 不是常驻状态 ✓ ⇒⇒ 三个按钮：**覆盖**、**重载**、**取消** ✓ ⇒⇒ 三个答案各落到一项写回结果上 ✓（§6.5 ✓）                                                                                      |
| 同步失败         | `sync.failure` 存在时才出现；说明**草稿已在本地工作区、失败的是文件** ✓（§2.2 ✓）⇒⇒ 给重试入口 ✓ ⇒⇒ **不是一条通知** ✓ ⇒⇒ 它是常驻状态 ✓ ⇒⇒ 不进通知集合 ✓                                                                      |

界面不读摘要，也不读路径以外的事实：那些由原生侧回答（§3.4）。

**冲突提示与通知的分工** ✓：**冲突走对话框** ✓（覆盖/重载/取消三个按钮 ✓）⇒⇒ **不走通知** ✓ ⇒⇒ 因为它要用户**做决定** ✓ ⇒⇒ 通知是"告知" ✓ ⇒⇒ 决定要留在原地 ✓。**同步失败走常驻状态 + 操作反馈** ✓ ⇒⇒ 不走对话框 ✓ ⇒⇒ 它不需要决定 ✓ ⇒⇒ 只需要知道与重试 ✓。**原生侧答"变了"就是"目标又变了"** ✓ ⇒⇒ 它**引发一次新的冲突提示** ✓ ⇒⇒ 不是失败 ✓ ⇒⇒ 不进通知集合 ✓。

### 9. 回执与错误

**这一节的形态由日志基座规范** ✓ ⇒⇒ **这里只说本设计新增的类别与文案** ✓ ⇒⇒ 机制不在这里定 ✓。
**统一语义** ✓（[日志基座设计]（`docs/design/log-base-plan-2026-11-03.md`）§3–§5 ✓、[应用消息方案]（`docs/design/app-messaging-plan-2026-11-07.md`）✓）：
**一次失败 ⇒ 一次报告 ⇒ 三个去处** ✓（用户可见的通知 ✓ / 原生日志 ✓ / 控制台 ✓）⇒⇒ **类别是封闭词表里的一个** ✓
⇒⇒ **只传类别，不传原始异常** ✓ ⇒⇒ 应用层不碰 console、不碰 log_event ✓ ⇒⇒ **两端发的是同一批标识** ✓
⇒⇒ 应用只按标识分流 ✓ ⇒⇒ **不必知道这个标识是哪一端给的** ✓ ⇒⇒ 同一件事就是同一个标识 ✓ ⇒⇒ 这就是这一层要的幂等 ✓。

⇒⇒ **往后只讨论"日志与消息"的语义** ✓ ⇒⇒ 具体形态（日志基座 ✓、消息方案 ✓）已经在那里规范好了 ✓ ⇒⇒ 本文不重复那份形状 ✓ ⇒⇒ 只在需要新增类别或文案时动它 ✓。

原生命令的返回在应用层分三类，不混用：

| 类别 | 判定                                     | 对状态的影响                                           |
| ---- | ---------------------------------------- | ------------------------------------------------------ |
| 取消 | 用户在系统对话框取消（原生侧返回"未选"） | 无                                                     |
| 失败 | 操作未完成且原因不是取消                 | 上下文与未同步状态不变                                 |
| 拒绝 | 来源守卫拒绝                             | 与失败同样处理，文案区分（内部条件，不是用户操作问题） |

**取消在原生侧是可区分的**：`blocking_pick_files` / `blocking_save_file` 返回"未选"，与错误是两条路径。但要在应用层保住这个区分，需要两处改动：

1. **稳定码枚举化**。现在原生侧把所有 IO 失败塌缩成一个码（`files/io.rs` 的 `io_error()` → `native-io-failed`），前端只能靠**子串匹配**识别拒绝（`files.ts:15` 的 `String(error).includes(SOURCE_DENIED)`）。应改为：前端拿到结构化的机器码 + 友好文案两层，拒绝不再靠子串；原生侧细分失败原因（目标不存在 / 权限 / IO / 超限 / 目标不是普通文件），否则 UI 无法区分"文件被移走"与"磁盘写不进去"。
   **稳定机器码清单**（原生侧给出；两边必须同步改）。**码按性质分四类** ✓，"不是错误"的那两类不在这张表里 ✓：

| 类                           | 机器码                                 | 含义                                 | 用户看到                     |
| ---------------------------- | -------------------------------------- | ------------------------------------ | ---------------------------- |
| **拒绝**                     | `native-source-denied`                 | 来源守卫拒绝                         | 当前窗口无权使用原生文件能力 |
| **失败（用户可行动）**       | `native-target-missing`                | 目标不存在                           | 文件已被移走或重命名         |
|                              | `native-permission-denied`             | 权限不足                             | 没有权限访问这个文件         |
|                              | `native-io-failed`                     | 其余 IO 失败                         | 文件读写失败                 |
|                              | `native-dialog-failed`                 | 系统对话框自身故障（**与取消不同**） | 系统文件对话框打不开         |
|                              | `file-too-large`                       | 超过大小上限                         | 文件超过可处理的大小上限     |
|                              | `invalid-utf8`                         | 不是合法 UTF-8 文本                  | 文件不是合法的 UTF-8 文本    |
|                              | `not-a-file` / `not-a-regular-target`  | 目标不是普通文件                     | 目标不是一个普通文件         |
|                              | `unknown-file-key`                     | 句柄不存在或已放掉                   | 这个文件已经不再可访问       |
|                              | `print-failed`                         | 打印失败                             | 打印失败                     |
| **内部失活（不是用户的错）** | `file-capability-mismatch`             | 应用把只读的句柄当可写的用           | 通用失败文案                 |
|                              | `native-internal-failed`               | 内部状态不可用（互斥锁中毒）         | 通用失败文案                 |
|                              | `invalid-file-name` / `invalid-target` | 名字或路径不可用                     | 通用失败文案                 |

**只有"用户可行动或可理解"那一类进前端的文案表** ✓；内部失活那类**不是用户造成的** ⇒ 用户看一句通用失败即可 ✓，机器码仍留在错误对象上给日志与诊断 ✓。

**取消不是错误**：选择器返回"未选"（`Ok(None)`），没有机器码 ✓（§12.5 把 macOS / Linux 的对话框语义留给 M10 验证 ✓）。
**G4 专用结果码。** 下列稳定码同样纳入 §8.5 文案配置。同步问答保持布尔语义，写回入口返回已提交或冲突。**提交前复核发现目标又变了 ⇒⇒ 原生侧答"变了"** ✓（那个码**留在原生侧** ✓）⇒⇒ **文件原样不动** ✓ ⇒⇒ 草稿也不动 ✓ ⇒⇒ 交给用户决定 ✓（§6.1 ✓）。句柄已放掉沿用 `unknown-file-key`。不回传路径或摘要。**没有"确认标识"这一类码**（退化后没有令牌可失效）。验收覆盖：目标在写入前被再次改动（⇒ 答"变了" ⇒ 重新提示）、句柄放掉、写入失败时文件内容不变。
**回执不是错误**："印出来了但没提交"是回执（`not-committed`）✓，不是失败 ✓，不进失败码表 ✓。

**打印路径的失败原因不是码**：那是诊断句（"打印宿主创建失败"）✓ ⇒ 命令边界只给固定码 `print-failed` ✓ ⇒ 诊断句留在原生侧 ✓：探针按它取证 ✓（它直接读实现层的回执 ✓），应用层看不到它 ✓（与今天一致 ✓）。

2. **跨平台语义需验证**。Linux（xdg portal）与 macOS 的对话框实现有可能把"对话框失败"也折叠成"未选"。§12.5 把 macOS/Linux 推给 M10，但"取消必须是取消"这条语义不能默认成立——需在对应平台各验一次。

"关联已失效"只在读/写失败且原因为"目标不存在"时标记；不做后台监视（§13）。

### 10. 隔离与安全边界

1. 文件能力只有 `files/` 一个来源，受 `source_guard` 单闸保护。
2. 不新增能力清单文件；新增受保护命令不改变允许范围（仍是 main/main），只扩大命令集合。
3. 不引入全盘读取范围：读取范围是用户本次选择的文件及另有原生句柄的目录。目录授权按《本地资源支持设计》§5 发放。
4. 句柄与文件引用 token 都不落盘、不进文档、不进日志（除必要的命令名与字节数）。
5. 路径不出原生侧；日志不记路径。
6. 应用不引入任意路径读写命令（"前端给个路径就读写"是禁止的形态）。
7. 目录授权及同一对象句柄读取按《本地资源支持设计》§5 执行。

### 11. 可观测性

- **同步与读取的结果已经有日志**：`write_native_bytes` / `read_native_text` 等命令在命令 span 内记 `source_decision` 与 `operation_result`（含字节数与原因码）。这部分不需要新做。
- **形态归日志基座** ✓ ⇒⇒ 页面侧经 `page_error` 回传 ✓ ⇒⇒ **两端进同一份日志** ✓ ⇒⇒ 类别出自同一份封闭词表 ✓ ⇒⇒ **类别与定位串进日志，原文留控制台** ✓（[日志基座设计]（`docs/design/log-base-plan-2026-11-03.md`）§4 / §5.2 ✓）⇒⇒ **本文只谈语义，不谈形状** ✓。
- **绑定的建立与释放是应用层状态**，原生侧的页面可回传事件是封闭枚举（`page_ready` / `call_started` / `call_finished` / `page_error`），没有承载位；原生侧也不知道绑定（绑定是应用层概念）。
  ⇒ **本期不把绑定生命周期记进原生日志。** 若要可观测性，先扩日志契约（`log-base-plan` §5.1 / §5.2 的 span 词汇与事件集），那是独立一步，不在本设计内。

### 12. 验收

沿用 arch 的证据纪律：每阶段保存基线 SHA、实际变更、验证命令与输出、计数、真实文件路径与 SHA-256、未验项；自动替身、真实系统保存、干净机器开箱分别记录。

#### 12.1 M4（打开与拖放接会话）

| 编号  | 断言                                                                                                                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M4-1  | 打开本地 `.md` 成功载入工作区，标题与内容一致；绑定就位；草稿内容与文件当前内容相同时 `lastSyncedRevision = document.revision`（**此时不显示未同步**） |
| M4-2  | 打开可编辑 `.html` 走 HTML 载荷路径，不按 Markdown 导入；普通手写 `.html` 给出可理解的失败提示                                                         |
| M4-3  | 非法 UTF-8 / 含 NUL / 超限文件被拒，且不建立绑定                                                                                                       |
| M4-4  | 同一文件重复打开：绑定还在则聚焦既有标签页；句柄已放掉则展示 IndexedDB 里那一份并重新绑定。两种情况都不新建、不覆盖草稿；草稿已分叉时未同步提示保留    |
| M4-5  | 多选批次中一项失败，其余项仍完成；失败项不建绑定，其句柄被放掉                                                                                         |
| M4-6  | 拖放与选择器进入同一批次，去重行为一致                                                                                                                 |
| M4-7  | 打开后不发生任何同步                                                                                                                                   |
| M4-8  | 关闭标签页后句柄被放掉                                                                                                                                 |
| M4-9  | 磁盘内容在应用外被改过时，再次打开同一文件**仍是同一份内容**（归属按引用），给出"已变化"提示，且不静默覆盖内存中的修改                                 |
| M4-10 | 打开时的句柄具备写能力：同步走同一次打开的句柄，无需再次选择                                                                                           |

#### 12.2 M5（原文件保存）

| 编号  | 断言                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M5-1  | 显式保存把源快照同步进文件，内容为源快照而非渲染结果；写入内容为无 BOM 的 LF（既有归一化，见 §6.1）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| M5-2  | 同步成功后未同步标记消失；状态区**分两行**表达草稿维度与同步维度（§2.2、§8.4），两行措辞互不混说                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| M5-3  | 同步失败时文件内容不变（对比前后 SHA-256），草稿已落、未同步标记保留，界面报**保存文件错误**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| M5-4  | 另存为取消后不新建文档，旧文档的标题与状态全部不变                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| M5-5  | 另存为成功后**新建**一个文档绑定新文件，初始即已同步；旧文档不受影响，继续同步它自己的文件；再次打开新文件聚焦新文档                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| M5-6  | 切换标签页期间完成的同步，按文档 ID 确认，不串到当前标签页                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| M5-7  | **"保存"与"另存为"合成一个分裂按钮** ✓（§8.2 ✓）⇒⇒ 主区 `保存` = 写回文件 ✓ ⇒⇒ 箭头 = 菜单 ✓ ⇒⇒ 菜单里另存为… ✓ ⇒⇒ **三种关联状态三个形状** ✓ ⇒⇒ **关联为空 ⇒⇒ `保存` 可用** ✓ ⇒⇒ 点击弹原生对话框、文件名留空 ✓ ⇒⇒ **另存为…灰掉** ✓（不重复给入口 ✓）⇒⇒ **关联有效 ⇒⇒ 两个都可用** ✓ ⇒⇒ **关联无效 ⇒⇒ `保存` 置灰** ✓ ⇒⇒ **另存为…可用** ✓ ⇒⇒ **那个状态来自读侧问答** ✓（"那个目标还在吗" ✓ §3.1 ✓）⇒⇒ **不靠写失败推出来** ✓ ⇒⇒ **每次写完都刷新一次** ✓ ⇒⇒ **不提示、不自动改** ✓。**Web 端也有这个控件** ✓ ⇒⇒ **整组灰掉** ✓ ⇒⇒ 理由与桌面端同一条（永远选不到新目标 ✓）⇒⇒ **界面两形态一致** ✓ ⇒⇒ `Ctrl/Cmd+S` 仍能立即落盘 ✓ ⇒⇒ **不弹任何对话框** ✓ ⇒⇒ 写回那一步记为不适用 ✓ |
| M5-8  | 关闭标签页时**只问写回文件那件** ✓；刚打开未改动的文件关闭**不**提示 ✓；提示问的是**写回文件**那件 ✓ ⇒⇒ **放弃 = 不写回直接关** ✓ ⇒⇒ 草稿不丢 ✓ ⇒⇒ **写不进去也关得掉** ✓ ⇒⇒ **标签页不会被困住** ✓ ⇒⇒ **草稿没存住不在这儿问** ✓ ⇒⇒ 那一条自己报它自己 ✓                                                                                                                                                                                                                                                                                                                                                                                                                              |
| M5-9  | 同步时发现文件已被外部改动、而草稿也改过 ⇒ 提示，**三个选择**：覆盖经 G4 复核（**带基准复核**，目标没再变）成功后文件内容逐字节等于冻结草稿；重载后草稿内容逐字节等于文件、文件的外部改动胜出且**本地改动不保留**（反馈要说清这一句）；取消后两边各留各的，文档仍未同步且下一次保存仍然提示                                                                                                                                                                                                                                                                                                                                                                                            |
| M5-10 | 另存为跨目录时提示相对图片引用会按新位置解释                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| M5-11 | 同步期间发起另存为，等已发出的同步完成再切换；迟到结果只影响原上下文，同步期间的新编辑仍算未同步                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| M5-12 | 打开时无法证明草稿与文件当前内容相同时，lastSyncedRevision 为 null，按未同步显示。另存期间继续编辑时，只记录实际写出的冻结修订                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| M5-13 | 文件被外部改动、而草稿**未**改动时，保存走**反向同步**（把文件的版本读回草稿），不算冲突、不弹提示                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| M5-17 | **同步维度的五种说法按固定顺序派生** ✓（§2.3 ✓）：先看有没有同步目标 ⇒ 没有就是"无目标" ⇒⇒ 那一行整行不显示 ✓；再看那个目标还在不在 ⇒ 读判断答"不在" ⇒ 就是"目标已不在" ⇒⇒ **说清为什么保存灰着** ✓；再看上一次写回是不是失败了 ⇒ 是就是"同步失败" ✓；最后比基线 ⇒ 相等是"已同步"、不等是"未同步" ✓。**冲突里选取消不算失败** ✓ ⇒⇒ 取消后仍然是"未同步" ✓。**写回失败优先于基线** ✓ ⇒⇒ 失败时即便基线恰好相等也不说"已同步" ✓                                                                                                                                                                                                                                                          |
| M5-18 | **Web 形态下整条同步逻辑不跑** ✓ ⇒⇒ 保存只落草稿 ✓ ⇒⇒ 不弹任何对话框 ✓ ⇒⇒ 不问"文件变没变" ✓ ⇒⇒ 没有句柄可问 ✓ ⇒⇒ **应用层不判平台** ✓ ⇒⇒ 那是端口的实现差异 ✓（§6.5 ✓）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| M5-19 | **覆盖写回的基准由原生侧记着** ✓ ⇒⇒ 原生侧在报告冲突那一刻记下当时看到的摘要 ✓ ⇒⇒ 应用侧**拿不到那个值** ✓ ⇒⇒ 前端只说"这次按冲突那次看到的版本覆盖" ✓ ⇒⇒ **前端不传期望摘要** ✓ ⇒⇒ 目标在用户决定期间又变了 ⇒⇒ **原生侧答"变了"** ✓ ⇒⇒ 那个码**不再跨边界** ✓ ⇒⇒ **不写它** ✓ ⇒⇒ 重新提示而不是覆盖 ✓                                                                                                                                                                                                                                                                                                                                                                                 |
| M5-20 | **每一次写之后都跟一次验证读** ✓（§6.1 ✓、§8.2 ✓）⇒⇒ 写成功 ⇒⇒ 关联有效 ✓；写失败 ⇒⇒ **也要有那一次读** ✓ ⇒⇒⇒ 目标没了 ⇒⇒ 关联无效 ⇒⇒ `保存` 置灰 ✓ ⇒⇒⇒ **关联的有效性不来自写的成败** ✓ ⇒⇒⇒ 写完之后的那个判断是**刚读出来的** ✓ ⇒⇒⇒ 不是上一次读到的旧值 ✓ ⇒⇒ **写成功不是关联** ✓ ⇒⇒ **读成功了才建立关联** ✓ ⇒⇒⇒ 读没确认 ⇒⇒ **不建立关联** ✓ ⇒⇒⇒ 这一份还在原地 ✓ ⇒⇒⇒ **那一句要说给用户** ✓                                                                                                                                                                                                                                                                                      |

#### 12.3 M6（本地资源）

M6 的验收条目在《本地资源支持设计》§10，不在本文。

#### 12.4 上下文的变化（单元，`document-file-context`）

| 编号  | 断言                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M5-14 | 上下文里**没有**摘要副本：同步冲突与"磁盘已变化"都由原生侧回答；待处理资源计数由快照派生，不另存（《本地资源支持设计》§2）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| M5-15 | **四条变化**各自的不变量成立（§4.3 表）：**落盘不是变化**（它不改上下文且自动发生 ✓ §6.4 ✓）、打开不同步、打开不覆盖草稿、草稿与文件一致时不显示未同步、失败不改上下文、换文档两面重置                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| M5-16 | **冲突消解的三个选择各有确定结果** ✓（§6.1 ✓ ⇒⇒ 它是读与写在分叉处的组合 ✓ ⇒⇒ 不是一条独立的变化 ✓）：覆盖（经 G4 带基准复核并提交，文件=冻结草稿；期间目标又变了则原生侧**答"变了"**且**不写它** ⇒ 重新提示而不是覆盖 ⇒⇒ 结果是**已写回** ✓）、重载（反向同步，草稿=文件 ⇒⇒ **本地改动不保留** ✓ ⇒⇒ 结果是**重载** ✓ ⇒⇒ **不能记作已写回** ✓）、取消（两边不动，仍未同步 ⇒⇒ 结果是**取消** ✓ ⇒⇒ **不算失败** ✓）。**上下文里没有"冲突待决定"** ✓ ⇒⇒ `sync` 面只有 `lastSyncedRevision` 与 `failure` ✓。**五种写回结果** ✓（§6.5 ✓）：不适用（⇒ **写回不适用** ✓，**入口已灰掉** ✓，**不提示** ✓）/ 已写回（普通写回与覆盖共用 ✓）/ 重载（自动反向同步与用户选重载共用 ✓，**反馈要说清本地改动不保留** ✓）/ 取消（**用户的每一次"不"都落这里** ✓ ⇒⇒ **不算失败** ✓）/ 失败 ✓。**"保存"与"另存为"合成一个分裂按钮** ✓（§8.2 ✓）⇒⇒ 入口合并、动作不合并 ✓ ⇒⇒ 没有同步目标时**写回那项灰掉** ✓ ⇒⇒ **不需要提示要不要另存** ✓ |

#### 12.5 跨平台

以上断言在 Windows 宿主先做；macOS / Linux 的系统对话框差异按 M10 的范围声明，未验不标通过。**特别要验**：取消在 macOS/Linux 上仍是"取消"而不是"失败"（§9）。

### 13. 明确不做

- 不引入全盘读取范围（能力清单的通配 scope）。
- 不引入 JS 插件文件通道。
- 不做跨重启的绑定恢复，也不做跨会话的文件引用匹配。
- 不做后台磁盘监视；文件的变化靠打开时问一句（§5.2），资源的变化靠显式重读（《本地资源支持设计》§8）。
- 不做"应用给个路径就读写"的命令形态。
- 不在路径上做跨平台规范化规则的通用库；规范化由原生侧完成。
- 冲突里"把草稿另存到第三个文件、两边都留下"的出口本期不做（§6.1）；本期只有覆盖、重载、取消三个选择。

### 14. 对既有代码的落点（实施时的改动面，实施前需再次核对）

路径沿用源档记法；平台层上移后 `src/core/platform/` 对应现居的 `src/platform/`（§0「跨运行时原语」行）。

| 位置                                                                                                                                                             | 改动性质                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src-tauri/src/files/`                                                                                                                                           | 访问角色语义（可写蕴含可读）；新增"规范名 → 文件引用 token"映射；**状态问答 `detect_native_target`**（§3.1、§6.1 ✓）与 **G4 提交前复核的同步写入**；**同目录问答 `is_native_same_directory`**（§6.2 ✓）；**路径的摘要随句柄保存**（§3.4）；命令名进 `WebCommand` 枚举；IO 失败原因码细分（目录级授权与资源读取命令见《本地资源支持设计》§12）；**新增读判断 `is_native_target_present`**（§3.1 ✓）—— **"那个目标还在吗"** ✓ ⇒⇒ 关联的有效性归它答 ✓ ⇒⇒ **不是写失败的结果** ✓ ⇒⇒ **检测与写回答同一个状态集合** ✓ ⇒⇒ **应用侧按状态选处理** ✓ ⇒⇒ **那两条分支因此走得到** ✓ ⇒⇒ **每一次写之后跟一次验证读** ✓ ⇒⇒ 写完成的定义里就含着它 ✓                                                                      |
| `src-tauri/src/hash.rs`（新）                                                                                                                                    | 把 `pdf_print.rs` 里私有的 `file_sha256` 提升为共享模块：PDF 留证与文件摘要命令共用一份实现（§3.4）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/core/platform/tauri/files.ts`                                                                                                                               | `selectedSchema` 增加 `reference` 字段；同步问答的端口（`isNativeSynced`）；**错误码结构化透传**（不再靠子串匹配）。写回原文件的端口（调 `write_native_sync` ✓ ⇒⇒ 走复核那条路 ✓ ⇒⇒ **不复核**的那条不在这儿 ✓ ⇒⇒ 前端没有"要不要复核"的开关 ✓）；**另存为那三个端口**（选目标带上 `reference` ✓、按句柄写字节 ✓、同目录问答 ✓ ⇒⇒ §6.2 ✓）；**读判断端口 `isNativeTargetPresent`** ✓ ⇒⇒ **"那个目标还在吗"** ✓ ⇒⇒ **每一次写之后都问一次** ✓ ⇒⇒ 问不到就抛 ✓ ⇒⇒ **应用层按"答不上"处理** ✓；`displayPath` **不在这儿** ✓ ⇒⇒ 展示串不是标识符 ✓（§3.3 ✓）（目录选择与资源读取端口见《本地资源支持设计》§12）                                                                                                    |
| `src/application/workspace/sourceImport.ts`                                                                                                                      | 增加引用端口（或 focus 端口）；`ImportItemResult` 增加"需确认"态；去重优先级（§5.3）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 资源管线（`documentAssets.ts` / `documentPaginator.ts` / `exportContent.ts` / `markdownBundle.ts` / `exportService.ts` 两侧实现 / `workbenchPreviewRuntime.ts`） | **见《本地资源支持设计》§12**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/application/workspace/`（新）                                                                                                                               | 文档-文件上下文：状态、**四种变化**（读 / 写 / 写到新目标 / 放掉 ✓）、视图模型（§4.1、§4.3、§8.6 ✓）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `src/application/workspace/documentSyncer.ts`（新，M5-b1）                                                                                                       | **应用层同步** ✓：一个纯模块 ✓ ⇒⇒ 规则在这儿 ✓ ⇒⇒ **宿主只给端口** ✓（`detect` / `write` / `read` / `targetPresent` ✓）⇒⇒ **那两个答状态** ✓ ⇒⇒ **应用侧按状态选处理** ✓。**五种写回结果** ✓（§6.5 ✓）⇒⇒ **草稿结果与写回结果分开记** ✓ ⇒⇒ **草稿那边自己报它自己** ✓。冻结与回填 ✓、对同一目标串行 ✓、反向同步 ✓、冲突三选一 ✓。**冲突不是状态** ✓ ⇒⇒ 三个选择各落到一项写回结果上 ✓ ⇒⇒ **上下文里不留"待用户决定"** ✓ ⇒⇒ `sync.failure` 记最近一次写回的结果 ✓（§4.1 ✓）                                                                                                                                                                                                                                     |
| `src/application/workspace/documentFileContext.ts`                                                                                                               | 上下文长出 `sync.failure` ✓（§4.1 ✓）⇒⇒ `syncStatus` 的派生按 §2.3 的顺序 ✓ ⇒⇒ **失败优先于基线** ✓ ⇒⇒ **取消不算失败** ✓。**去掉 `sync.conflict`** ✓ ⇒⇒ sync 面只剩 `lastSyncedRevision` 与 `failure` ✓。`FileReference.sourceFormat` 改用 `core/model` 的 `SourceFormat` ✓ ⇒⇒ **载荷类型一处定义** ✓。**长出 `file.targetPresent`** ✓ ⇒⇒ 那是**读判断的答案** ✓ ⇒⇒ **每次写之后跟一次验证读** ⇒⇒ **每次写完都刷新** ✓ ⇒⇒ 写失败时也刷新 ✓ ⇒⇒⇒ **关联的有效性不来自写的成败** ✓ ⇒⇒ **顶栏那三种形状由它派生** ✓（§8.2 ✓）                                                                                                                                                                                     |
| `src/application/workspace/sourceBytes.ts`（新，M5-b2-5a）                                                                                                       | **待写字节的来源** ✓（§6.1 ✓）：**写入内容随源格式而异** ✓ ⇒⇒ Markdown 写原始 Markdown 字节 ✓ ⇒⇒ 不写渲染结果 ✓；可编辑 HTML 写它的源载荷 ✓ ⇒⇒ 不拿 Markdown 覆盖 ✓。**宿主只给"渲染"那一半** ✓ ⇒⇒ 应用层不碰 DOM ✓ ⇒⇒ 纯模块守得住 ✓。**写回与另存为共用它** ✓ ⇒⇒ 两条路写出的形状不会分叉 ✓                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/application/workspace/diskPorts.ts`（新，M5-b2-5b）                                                                                                         | **平台给的那一半** ✓ ⇒⇒ **只有磁盘** ✓ ⇒⇒ 落草稿、问用户、回填那三个**平台给不了** ✓ ⇒⇒ 宿主自己给 ✓ ⇒⇒ **两端各一套** ✓ ⇒⇒ 差异落在**实现**上 ✓ ⇒⇒ **应用层不判平台** ✓                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/application/workspace/saveShortcut.ts`（新，M5-b2-5c）                                                                                                      | **那一个快捷键** ✓（§6.3 ✓）⇒⇒ **`Ctrl/Cmd+S`** ✓ ⇒⇒ 两端同一个键 ✓ ⇒⇒ **别的键一律不管** ✓ ⇒⇒ 不会抢别的快捷键 ✓                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `src/application/workspace/closeTab.ts`（新，M5-b2-5e）                                                                                                          | **关闭标签页那一次** ✓（M5-8 ✓）⇒⇒ **两个维度各有各的缘由** ✓ ⇒⇒ 草稿没存住要问 ✓ ⇒⇒ 文件没写回也要问 ✓ ⇒⇒ **刚打开未改动的直接关** ✓ ⇒⇒ **规则住在应用层** ✓ ⇒⇒ 不必起浏览器就能盯住 ✓ ⇒⇒ 问一句 ✓、先落草稿 ✓、再写回文件 ✓ ⇒⇒ **落不住或写不回去就不关** ✓ ⇒⇒ 标签页与草稿都还在 ✓ ⇒⇒ 用户能重试 ✓                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/core/platform/web/`                                                                                                                                         | **同步的那三个端口在 Web 侧没有实现** ✓ ⇒⇒ 只有"导入原语" ✓ ⇒⇒ **整条同步逻辑在 Web 形态下不跑** ✓（§6.5 ✓、M5-18 ✓）⇒⇒ **应用层不判平台** ✓。**`web/sync.ts` 改成 `web/filePorts.ts`** ✓ ⇒⇒ Web 形态的端口集中在一处 ✓ ⇒⇒ 答不了就抛的那几个与端口包放在一起 ✓ ⇒⇒ 落草稿、问用户、回填那三个**平台给不了** ✓ ⇒⇒ 宿主自己给 ✓                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/core/platform/tauri/filePorts.ts`（新，M5-b2-5b）                                                                                                           | **桌面端给工作区那一层的端口** ✓ ⇒⇒ 同步那三个 ✓ ⇒⇒ 另存为那三个 ✓ ⇒⇒ **只有磁盘那一半** ✓ ⇒⇒ 落草稿、问用户、回填那三个**宿主自己给** ✓。**写回走受守卫的同步入口** ✓ ⇒⇒ **覆盖与否由原生侧选基准** ✓ ⇒⇒ 前端拿不到摘要值 ✓（§6.1 ✓）。**另存为选完目标给出文件引用** ✓ ⇒⇒ 新文档绑的是那个文件 ✓（M5-5 ✓）                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/core/platform/web/filePorts.ts`（新，M5-b2-5b）                                                                                                             | **Web 形态那一套** ✓ ⇒⇒ **答不了就抛** ✓ ⇒⇒ 整条同步逻辑不跑 ✓ ⇒⇒ **另存为同样答不了** ✓ ⇒⇒ 那一条走导出下载 ✓ ⇒⇒ 不在这个菜单里 ✓（§8.2 ✓）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/core/policy/sourceFormat.ts`（新，M5-b2-5b）                                                                                                                | **扩展名 ⇒ 载荷类型** ✓ ⇒⇒ **一处决定** ✓ ⇒⇒ 打开时用它 ✓ ⇒⇒ 另存为选完目标也用它 ✓ ⇒⇒ **同一个文件前后拿到同一个格式** ✓ ⇒⇒ 写回时选对那一份字节 ✓（§6.1 ✓）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/core/export/editableSource.ts`（新，M5-b2-5b）                                                                                                              | **可编辑 HTML 的那一份** ✓（Q3 ✓）⇒⇒ **沿用导出侧的源载荷生成路径** ✓ ⇒⇒ 与导出那份同一套 ✓ ⇒⇒ **产出的是一个装着源载荷的 HTML** ✓ ⇒⇒ 再打开它仍能解出载荷 ✓ ⇒⇒ **原位保存不毁掉那个文件** ✓                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/App.tsx`                                                                                                                                                    | 上下文建立与释放编排、**草稿自动落盘**（去抖 ✓）、**保存 = 写回文件**（只有 Tauri 形态 ✓，§6.4 ✓）、快捷键（Web 端的 `Ctrl/Cmd+S` = 立即落盘 ✓）、关闭标签页时的释放。**三个服务建一次就够** ✓（`DocumentSyncer` ✓ / `DocumentSaveAs` ✓ / `SourceBytes` ✓）⇒⇒ **端口那三个由宿主给** ✓ ⇒⇒ 落草稿 ✓、问用户 ✓、回填 ✓。**平台那一半放在 ref 里** ✓ ⇒⇒ 桌面端判定晚到一步也不影响 ✓ ⇒⇒ **同目标串行那把队不丢** ✓。**写回动作** ✓ ⇒⇒ 冻结文档与字节 ✓ ⇒⇒ 草稿先落盘 ✓ ⇒⇒ 之后才写文件 ✓ ⇒⇒ **反馈说"刚才那一次"** ✓ ⇒⇒ 常驻行说"现在是什么状态" ✓ ⇒⇒ 不重复 ✓（§6.1 ✓）。**冲突那一次提问走对话框不走通知** ✓（§8.6 ✓）。**每一次写之后跟一次验证读** ✓ ⇒⇒ 写完刷新 `file.targetPresent` ✓ ⇒⇒ **写失败时也刷** ✓ |
| `src/components/workspace/Sidebar.tsx`                                                                                                                           | 打开/导入入口、状态维度文案                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `src/components/header/TopBar.tsx`                                                                                                                               | **换成那个分裂按钮** ✓（§8.2 ✓）⇒⇒ 顶栏自己那个"保存"按钮**去掉** ✓ ⇒⇒ **主区 = 写回文件** ✓ ⇒⇒ **箭头 = 菜单** ✓ ⇒⇒ **可用性由派生好的形状给** ✓ ⇒⇒ 组件不自己判 ✓（§8.6 ✓）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/components/workspace/DocumentTabs.tsx`                                                                                                                      | 未同步标记                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `src/components/footer/StatusBar.tsx`                                                                                                                            | 同步状态（待处理资源数见《本地资源支持设计》）**失败那一行 + 重试入口** ✓（§8.6 ✓）⇒⇒ **失败是常驻状态** ✓ ⇒⇒ **不是一条通知** ✓ ⇒⇒ 给重试入口 ✓                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src-tauri/src/source_guard.rs`                                                                                                                                  | **不改**（宿主身份模型与纯函数判定已足够）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `src-tauri/src/logging/`                                                                                                                                         | **不改**（绑定事件本期不进原生日志，见 §11）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/core/model/document.ts`                                                                                                                                     | 增加 `SourceFormat` ✓（`markdown` / `editable-html` ✓）⇒⇒ **载荷类型一处定义** ✓ ⇒⇒ 纯模块、平台层、应用层用同一份 ✓ ⇒⇒ **没有第三种"不知道"** ✓                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/core/model/documentSchema.ts`                                                                                                                               | **不改**（绑定不进文档 schema；资产键见《本地资源支持设计》）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/core/model/limits.ts`（新）                                                                                                                                 | 应用自己守的上限与字节格式化 ✓ ⇒⇒ 纯模块 ⇒⇒ 批次与平台层都能用 ✓（边界规则 ✓）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

### 15. 待定问题

| 编号 | 问题                                     | 影响                            | 处置                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---- | ---------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1   | `displayPath` 是否提供                   | 标题区信息量                    | 可选；默认不提供，先不做                                                                                                                                                                                                                                                                                                                                                                                                  |
| Q2   | 已写回修订在标签页复制 / 分裂时的处理    | 修订与写回的一致性              | 复制不继承写回状态                                                                                                                                                                                                                                                                                                                                                                                                        |
| Q3   | 可编辑 HTML 原位保存的源载荷格式         | M5-1 对 HTML 文档的成立与否     | **已定** ✓：沿用导出侧的源载荷生成路径 ✓（`src/core/export/editableSource.ts` ✓）⇒⇒ 产出的是一个**装着源载荷的 HTML** ✓ ⇒⇒ 再打开它仍能解出载荷 ✓ ⇒⇒ 原位保存不毁掉那个文件 ✓                                                                                                                                                                                                                                             |
| Q4   | CRLF/BOM 是否要保真                      | 写回产生全文件差异              | 本期声明为已知限制（§6.1）；保真需要额外的换行风格探测，属后续                                                                                                                                                                                                                                                                                                                                                            |
| Q5   | Web 端草稿在"页面即将消失"时的落盘可靠性 | 关掉标签页时那一次编辑会不会丢  | **补强项，不挡 M5** ✓ ⇒⇒ **缩短去抖是纯应用侧可控的** ✓ ⇒⇒ 主力兜底不依赖浏览器行为 ✓ ⇒⇒ 浏览器事件只是补充 ✓ ⇒⇒ 查证结果只影响权重 ✓ ⇒⇒ 不影响要不要做 ✓（遗留待查清单随 1.0.0 清理移出主树，git 历史可回溯）                                                                                                                                                                                                            |
| Q6   | **要不要有一套统一的界面有效性判断**     | 页面元素的可点/不可点由什么决定 | **本期只做局部** ✓ ⇒⇒ 每个控件各自问那一个派生状态 ✓（顶栏那个控件问"有没有同步目标" ✓，§8.6 ✓）⇒⇒ **不是一套通用机制** ✓ ⇒⇒ **要不要统一，属后续** ✓ ⇒⇒ 判据：**同一个问题被问了两遍** ⇒⇒ 才值得抽出来 ✓ ⇒⇒ 各控件各问各的 ⇒⇒ **现状：那个目标还在吗，已经被问了两遍** ✓（`bindingState` ✓ 与 `syncStatus` ✓ 各问一次 ✓）⇒⇒ **判据到了** ✓ ⇒⇒ **要么统一成一处派生，要么说清为什么这两处不算同一个问题** ✓ ⇒⇒ **待定** ✓ |

目录授权的粒度（单次选择目录 vs 目录 + 子目录）随 M6 移入《本地资源支持设计》§14。

本节问题编号封闭；实施中出现的新问题记入阶段记录，不另开编号轮次。

### 17. 实施步骤

M4/M5 是上下文的 **identity 面与 sync 面**（§4.1），不是两个功能依次叠上去。下面按面分组：同一面内的小步共享一份上下文，**每完成一个面就交付一个可用的切片**——identity 面完成即可"打开本地文件并安全地读"，sync 面完成即可"把改动同步进文件"。resources 面（本地图片能显示、产物自包含）在《本地资源支持设计》里单独排期。

每个小步沿用 §12 的验收编号，先跑相关单测或集成，再补该步需要的真实桌面证据。阶段收口时核对 §12 全部适用条目。

| 步骤                                            | 面        | 实现范围                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 退出依据                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M4a 原生打开与授权（已实施 ⇒ 17.2）             | identity  | 确定选择器和拖放的原生授权入口。实现会话文件身份、可写授权蕴含读取、内容与大小检查、失败回收，维护原生注册和来源守卫证据。**细分 IO 失败原因码并结构化透传**，拒绝不再靠子串匹配（§9）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 定向 Rust 测试与 Windows 选择器和拖放实测。M4-3、M4-6、M4-10 的端口证据，来源守卫按 §10 核对。读取侧的原因码与拒绝稳定码可区分。目录授权随 M6a 接入（《本地资源支持设计》）                                                                                                                                                                    |
| M4b 接入会话（已实施 ⇒ 17.2）                   | identity  | 统一选择与拖放批次。分流 Markdown 和可编辑 HTML，按文件引用聚焦已有 Tab，处理部分失败和授权回收。落实关闭与重启后的上下文状态                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 定向会话及桌面回归 M4-1 至 M4-9。**UI 断言**：侧栏打开/导入入口、标题区的未写回标记、状态区两个维度                                                                                                                                                                                                                                            |
| M5a 同步原语与共享摘要（已实施 ⇒ 17.2）         | sync      | `is_native_synced` 问答 ✓、共享 hash 模块 ✓、路径摘要随授权保存 ✓、`commit_bytes` 同目录临时提交与清理 ✓ ⇒⇒ **新增受保护命令 `write_native_sync`** ✓ ⇒⇒ 原文件写回只能走它 ✓ ⇒⇒ **复核在命令内部** ✓（临时文件写完后、rename 之前 ✓）⇒⇒ **期望摘要由原生侧从授权取** ✓ ⇒⇒ 前端不传 ✓ ⇒⇒ 通用入口 `write_native_bytes` 只写选择器刚给的目标 ✓ ⇒⇒ 那里无从复核 ✓ ⇒⇒ **不匹配就报 `write-target-changed` 且不写它** ✓ ⇒⇒ 新机器码两侧词表对齐 ✓                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Rust 定向测试：复核拦下"目标被外部改过"一例 ✓、期望摘要来自授权一例 ✓ ⇒⇒ **逐条破坏验过它们会红** ✓。原生侧全量与 clippy 通过 ✓。**未验证**：真机上的同步写回（桌面端跑一次才算 ✓ ⇒ 17.2）                                                                                                                                                     |
| **M5-b1** 应用层同步与冲突状态（已实施 ⇒ 17.2） | sync      | **纯模块**（`src/application/workspace/` ✓ ⇒⇒ 不必起浏览器就能盯住 ✓）⇒⇒ 一个 `DocumentSyncer` ✓ ⇒⇒ **规则在这儿** ✓ ⇒⇒ **宿主只给端口** ✓（`detect` / `write` / `read` ✓ ⇒⇒ Web 侧那两个"没有" ⇒⇒ 抛 ✓ ⇒⇒ **整条同步逻辑在 Web 形态下不跑** ✓）⇒⇒ **检测与写回答同一个状态集合** ✓ ⇒⇒ **应用侧按状态选处理** ✓ ⇒⇒ **那两条分支因此走得到** ✓。上下文长出 `sync.failure` ✓ ⇒⇒ 派生顺序按 §2.3 ✓。**五种写回结果** ✓（§6.5 ✓）⇒⇒ **草稿不在写回这一侧了** ✓ ⇒⇒ 草稿那边**自己报它自己** ✓。冻结文档 ID、修订、待写字节 ✓ ⇒⇒ 按文档 ID 回填 ✓ ⇒⇒ 不串到当前标签页 ✓。**对同一目标串行** ✓。**覆盖写回的基准** ⇒⇒ 原生侧在报告冲突时记下当时看到的那一份 ✓ ⇒⇒ 命令要能表达"这次是覆盖" ✓ ⇒⇒ **前端仍拿不到摘要值** ✓                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 单测：五种结果各一例 ✓、自动反向同步一例 ✓、用户选重载一例 ✓、取消一例 ✓、失败一例 ✓、Web 形态不跑一例 ✓、冻结与回填一例 ✓、串行一例 ✓ ⇒⇒ **逐条破坏验过它们会红** ✓。桌面回归 M5-3、M5-13                                                                                                                                                     |
| **M5-b2** 界面那一层（已实施 ⇒ 17.2）           | sync      | **顶栏一个分裂按钮** ✓（§8.2 ✓）：主区 `保存` = **写回文件** ✓（§6.4 ✓）⇒⇒ **箭头 = 菜单** ✓ ⇒⇒ 菜单里**另存为…** ✓ ⇒⇒ **三种关联状态三个形状** ✓ ⇒⇒ **关联为空 ⇒⇒ 主区可用** ✓（点了选一个目标 ✓）⇒⇒ **另存为灰掉** ✓ ⇒⇒ **关联无效 ⇒⇒ 主区灰掉** ✓ ⇒⇒ **另存为可用** ✓ ⇒⇒ **不提示要不要另存** ✓；**Web 端也有这个控件但整组灰掉** ✓ ⇒⇒ **界面两形态一致** ✓ ⇒⇒ 草稿自动落盘 ✓ ⇒⇒ `Ctrl/Cmd+S` = 立即落盘 ✓。**冲突三选一对话框** ✓（覆盖/重载/取消 ✓）⇒⇒ **走对话框不走通知** ✓（§8.6 ✓）。**同步失败** ✓ ⇒⇒ 常驻状态 + 操作反馈 ✓ ⇒⇒ 说明草稿已在工作区 ✓。另存为新建文档 ✓、取消不新建 ✓。关闭未同步标签页的提示 ✓。**分五轮做** ✓（**一轮一层** ✓ ⇒⇒ 每轮单独验 ✓）：**b2-1** 写回结果的反馈文案 ✓（六种结果各一句或一句都不说 ✓ ⇒⇒ **失败不重复报告** ✓ ⇒⇒ **"本地改动不保留"只在用户选重载时说** ✓ ⇒⇒ 纯应用层 ✓）；**b2-2** 另存为的规则 ✓（取消不新建 ✓ ⇒⇒ 成功新建且初始即已同步 ✓ ⇒⇒ **修订钉在冻结那一版** ✓ ⇒⇒ 旧文档不受影响 ✓ ⇒⇒ 纯应用层 ✓）；**b2-3** 平台层 ✓（选目标带上**引用** ✓ ⇒⇒ 按句柄写字节 ✓ ⇒⇒ **同目录由原生侧答** ✓ ⇒⇒ **修掉"文件还不存在时引用不稳"那个缺陷** ✓）；**b2-4** 界面层 ✓（分裂按钮 ✓ ⇒⇒ **可用性由 `saveControlView` 一处派生** ✓ ⇒⇒ 组件不自己判 ✓ ⇒⇒ 状态区失败行 ✓ ⇒⇒ 冲突三按钮 ✓）；**b2-5** 接线层 ✓（**拆成五轮** ✓ ⇒⇒ 一轮一件 ✓ ⇒⇒ 彼此独立、失败形态各不相同 ✓）：**b2-5a** 待写字节的来源 ✓（**写入内容随源格式而异** ✓ ⇒⇒ Markdown 写原始 Markdown 字节 ✓ ⇒⇒ 可编辑 HTML 写它的源载荷 ✓ ⇒⇒ 宿主只给"渲染"那一半 ✓ ⇒⇒ 纯应用层 ✓）；**b2-5b** 端口工厂 ✓（**端口分成磁盘那一半与应用那三个** ✓ ⇒⇒ **两端各一套** ✓ ⇒⇒ 差异落在实现上 ✓ ⇒⇒ **Web 那三个答不了就抛** ✓ ⇒⇒ 载荷类型一处决定 ✓ ⇒⇒ 可编辑 HTML 走导出侧的源载荷路径 ✓）；**b2-5c** 接线与顶栏 ✓（**三个服务建一次就够** ✓ ⇒⇒ **顶栏换成分裂按钮** ✓ ⇒⇒ **写回真的通到磁盘** ✓ ⇒⇒ **快捷键落定** ✓ ⇒⇒ **冲突那一次提问挂上了** ✓ ⇒⇒ **补上读回那一份的载荷类型** ✓）；**b2-5d** 冲突对话框与快捷键 ✓；**b2-5e** 关闭标签页提示 ✓（**只问写回文件那件** ✓ ⇒⇒ **刚打开未改动的直接关** ✓ ⇒⇒ **规则住在应用层** ✓ ⇒⇒ **放弃 = 不写回直接关** ✓ ⇒⇒ **写不回去也关得掉** ✓） | 定向会话测试与桌面回归 M5-1、M5-2、M5-4、M5-5、M5-7、M5-8、M5-10。**UI 断言**：Tauri 端顶栏主区 = 写回文件、**关联为空时主区可用且另存为灰掉** ✓、**关联无效时主区灰掉而另存为可用** ✓、**Web 端顶栏这个控件在但整组灰掉** ✓、冲突三个选项各一条、另存为新建文档、关闭只问写回那件、保存文件错误文案、状态区说清"那个文件不在了"               |
| **M5-b3** 收口（已实施 ⇒ 17.2）                 | sync      | 现行模型（§4 / §6）落地的代码跟进 ✓ ⇒⇒ **拆成八轮** ✓（**一轮一层** ✓ ⇒⇒ 每轮单独验 ✓ ⇒⇒ **彼此独立、失败形态各不相同** ✓ ⇒⇒ **一层不等于一块** ✓）：**b3-1** 原生层 ✓ ⇒⇒ **目标状态集合** ✓（`ready` / `changed` / `missing` / `unwritable` / `invalid` ✓）⇒⇒ **检测与归类只有一处** ✓ ⇒⇒ 那句检测问答由回布尔改成**答状态** ✓（`detect_native_target` ✓）⇒⇒ **不在了与写不进去了也在里面** ✓ ⇒⇒ 写回那条也答它 ✓ ⇒⇒ **允许目标不存在但复核不变松** ✓；**b3-2** 平台层 ✓ ⇒⇒ 端口答状态 ✓ ⇒⇒ **真失败由端口抛出来** ✓ ⇒⇒ **机器码不出这一层** ✓ ⇒⇒ 状态到结果的映射只有一处 ✓ ⇒⇒ 两端各一套 ✓；**b3-3** 规则层 ✓ ⇒⇒ 上下文带**读判断的答案** ✓ ⇒⇒ **每一次写之后跟一次验证读** ✓ ⇒⇒ **关联的有效性由读判断给** ✓ ⇒⇒ **写回结果从六种变五种** ✓ ⇒⇒ `persistDraft` 去掉 ✓ ⇒⇒ 草稿那边**自己报它自己** ✓ ⇒⇒ **写回不保证草稿已落盘** ✓；**b3-4** 规则层 ✓ ⇒⇒ **拆掉重新关联那条路** ✓ ⇒⇒ **写到新目标**取而代之 ✓ ⇒⇒ **写成功之后那次读成功了才是关联** ✓ ⇒⇒ **写成功不是关联** ✓ ⇒⇒ 顶栏按**三种关联状态**重做 ✓；**b3-5** 规则层 ✓ ⇒⇒ **门按状态选处理** ✓ ⇒⇒ **目标没了 ⇒⇒ 提示是否继续 ⇒⇒ 再进一次门** ✓ ⇒⇒ **写不进去 ⇒⇒ 提示是否另存 ⇒⇒ 换目标** ✓ ⇒⇒ **每一次重进之前都有一次用户的选择** ✓ ⇒⇒ **用户的每一次不落 `cancelled`** ✓ ⇒⇒ **不算失败** ✓ ⇒⇒ 门那两句文案进那一份词表 ✓；**b3-6** 界面层 ✓ ⇒⇒ 分裂按钮**三种形状** ✓ ⇒⇒ 状态区多说一句**那个文件不在了** ✓ ⇒⇒ 关闭那一步**只问写回那件** ✓ ⇒⇒ **放弃 = 不写回直接关** ✓ ⇒⇒ **写不回去也关得掉** ✓ ⇒⇒ **标签页不会再被困住** ✓；**b3-7** 接线层 ✓ ⇒⇒ App 的端口接上 ✓ ⇒⇒ 写完刷新关联的有效性 ✓ ⇒⇒ 关联为空时那一次保存走**写到新目标** ✓ ⇒⇒ 关闭那一步接新的语义 ✓；**b3-8** 收口 ✓ ⇒⇒ **三档全绿** ✓（前端 / e2e / Rust 与 clippy）⇒⇒ **逐条破坏验过它们会红** ✓ ⇒⇒ **审查发现的三处都改掉** ✓（门那两条分支走不到 ✓ / 用户的不被记成失败 ✓ / 文档里六种那几处漂移 ✓）⇒⇒ **设计同步改正** ✓（§17.2 的实施状态 ✓、§2.2 / §2.3 / §3.1 / §4.1 / §4.3 / §6.1 / §6.5 / §8.2 / §12.2 / §14 / §17 ✓）。                                                                                                                           | 桌面回归 M5-6、M5-9、M5-11、M5-12、M5-15、M5-16、M5-20。**原生侧定向测试**：报告冲突时记下当时看到的那一份 ✓、覆盖写回拿它当基准 ✓、不匹配 ⇒ 不写它 ✓、**目标没了答状态而不是报错** ✓、**允许目标不存在但复核不变松** ✓。**未验证**：**真机上的写回** ⇒⇒ 门那两条分支在桌面形态下**只有单测** ⇒⇒ e2e 跑不了原生 ⇒⇒ 记为待补证据（**M5-b4** ✓） |
| **M5-b4** 真机证据（待做 ⇒ 17.3）               | sync      | **桌面端跑一次** ✓ ⇒⇒ 这一轮**没有自动证据能替代它** ✓（e2e 跑不了原生 ✓）⇒⇒ **拆成六条** ✓（**一条一次** ✓ ⇒⇒ 每条留一份证据 ✓）：**b4-1** **写回落到磁盘** ✓（真机跑一次才算 ✓）⇒⇒ M5-1 / M5-2 / M5-3 ✓；**b4-2** **门那两条分支** ✓ ⇒⇒ 目标没了 ⇒ 提示是否继续 ⇒ 写进去并创建 ✓ ⇒⇒ 写不进去 ⇒ 提示是否另存 ⇒ 换目标 ✓ ⇒⇒ M5-20 ✓；**b4-3** **状态区那句话** ✓ ⇒⇒ 目标不在了那一行说清为什么 ✓ ⇒⇒ 保存灰着而另存为可用 ✓ ⇒⇒ M5-7 ✓；**b4-4** **关闭只问写回那件** ✓ ⇒⇒ 放弃就关 ✓ ⇒⇒ 写不回去也关得掉 ✓ ⇒⇒ M5-8 ✓；**b4-5** **冲突三选一** ✓ ⇒⇒ 覆盖 / 重载 / 取消在真机上的选择 ✓ ⇒⇒ M5-9 / M5-16 ✓；**b4-6** **另存为与归属** ✓ ⇒⇒ 新文档在真机上的绑定 ✓ ⇒⇒ 同步期间发起另存为的归属 ✓ ⇒⇒ M5-5 / M5-11 ✓。跑法与要留的证据见 §17.3。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 每条留一份证据 ✓ ⇒⇒ 记平台 ✓、记命令 ✓、记结果 ✓ ⇒⇒ **失败就记为未验** ✓ ⇒⇒ 不按已验计入 ✓ ⇒⇒ 记完写进 §17.2 ✓。⇒⇒ **都归 §12.5 的桌面证据** ✓ ⇒⇒ **不在这一轮做** ✓ ⇒⇒ **做完了这六条，§12 的桌面那几条才算收口** ✓ ⇒⇒ **单平台通过只计入该平台证据** ✓。                                                                                     |
| M6                                              | resources | 见《本地资源支持设计》§13                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | M6 的验收条目与退出依据在那边                                                                                                                                                                                                                                                                                                                  |

#### 17.1 Guard 任务与验收

| Guard                                                                                                                                                                                                                                                                                                                                                                                                                | 落点                                                                 | 验收场景                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 命令来源                                                                                                                                                                                                                                                                                                                                                                                                          | M4a 建立并核对基线，M5a 对新增命令复用（M6a 见《本地资源支持设计》） | 主工作台有权限的同一命令成功，预览、浮窗及输出宿主调用被拒绝。记录实际拒绝层，验证命令注册、来源和运行期证据                                                            |
| G2 文件授权与释放                                                                                                                                                                                                                                                                                                                                                                                                    | M4a 授权，M4b 绑定回收，M5a 保存入口复核                             | 未知、只读、已释放和旧会话 key 不能写，另存为仅限新选目标。覆盖排队、临时写入、最终提交三种释放时序，核对取消、清理与真实回执                                           |
| G3 读取与内容约束                                                                                                                                                                                                                                                                                                                                                                                                    | M4a 读取，M4b 导入结果                                               | 按实际打开的对象验证普通文件和身份，读取期间执行字节上限及编码校验。超限、非法编码和读失败不覆盖草稿，未采用授权被回收                                                  |
| G4 保存目标与冲突                                                                                                                                                                                                                                                                                                                                                                                                    | M5a Rust 提交前复核 ✓，M5b 用户确认                                  | **写回在提交前复核** ✓ ⇒⇒ 目标被外部改过 ⇒⇒ **不写它** ⇒⇒ 报 `write-target-changed` ✓ ⇒⇒ 文件原样 ✓ ⇒⇒ 重新提示，不覆盖 ✓。**复核在命令内部** ✓ ⇒⇒ 前端不能选择不复核 ✓ |
| G5 提交与清理                                                                                                                                                                                                                                                                                                                                                                                                        | M5a                                                                  | 模拟临时写入失败和替换失败，核对原文件和临时文件状态。真实平台覆盖文件占用。仅提交成功返回成功回执                                                                      |
| G6 回执归属                                                                                                                                                                                                                                                                                                                                                                                                          | M5b                                                                  | 保存期间继续编辑、切换 Tab 或另存为，回执仅更新原文档、原绑定的实际同步修订。新的编辑仍未同步                                                                           |
| G7（目录边界）与 G8（批量预算与归属）随 M6 移入《本地资源支持设计》。                                                                                                                                                                                                                                                                                                                                                |
| 先验收 M4 的打开链，再以 M5 的原生与工作台联合用例验收写回，M6 单独验收目录授权与资产（《本地资源支持设计》）。上述条目均是设计要求，已实施记录仍按实际证据标记。                                                                                                                                                                                                                                                    |
| M4b 用同一文件样本验证 Web 与 Tauri 的共用批次流程，覆盖有效与无效混合批次、重复打开，以及仅在采用原生绑定时保留授权。M5b 验证两端共用同一保存入口，覆盖无绑定成功、**关联为空时选目标再写成功** ✓、写回失败与**门那两条分支** ✓、以及在途编辑后的修订归属。**草稿不再决定写回** ✓ ⇒⇒ 草稿失败时写回照常发生 ✓（§6.1 ✓）。另存为验证新目标与新文档的绑定，导出验证原绑定和同步基线保持原状。G1–G6 仍按上表分别验收。 |

#### 17.2 实施状态（压缩行）

- **已实施（自动证据齐）** ✓：M4a、M4b、M5a、M5-b1、M5-b2（b2-1…b2-5e 五轮）、M5-b3（b3-1…b3-8 八轮，收口三档全绿：前端 / e2e / Rust 与 clippy；逐条破坏验过会红）。
- **仍未验证（回写锚点，必须存活）** ✓：**真机上的写回** ✓（一直如此 ✓）⇒⇒ 门那两条分支在桌面形态下**只有单测** ✓ ⇒⇒ e2e 跑不了原生 ✓ ⇒⇒ **没有自动证据能替代它** ✓ ⇒⇒ **记为待补证据** ✓（**M5-b4** ✓，六条见 §17.3）。
- **待验（属 M4a 的退出依据）**：结构化失败的**线上形状** ⇒ 前端拿到的是对象（`{code}`）而不是字符串，序列化形状已有 Rust 断言 ⇒⇒ 真机确认一次：让一个文件命令失败，看前端拿到的确实是 `{code:…}` ✓（随 §12.5 的桌面证据一并做 ✓）。
- **未验证**：拖放的真机行为（macOS / Windows / Linux 的差异）只能在桌面上验 ⇒ 记为待补证据（跨平台语义按 M10）。
- **平台记法** ✓：阶段收口按 §12.5 分别记录平台范围、复用证据及待补项 ✓；单平台通过只计入该平台证据 ✓；macOS / Linux 的对话框取消语义（§9）在 Windows 阶段**记为未验项**，由 M10 补齐，不得在 M8 / M9 收口时按已验计入 ✓。
- **未定案（讨论收编）**：冲突覆盖的恢复点——方向接受，落在冲突解决一侧，**备份只在冲突解决时才产生**（正向覆盖销毁的是**文件当前的内容**，反向重载销毁的是**草稿当前的内容**，取消不销毁 ⇒ 不产生备份）；**备份要有回来的路**（文件侧回原路径需要授权，草稿侧直接放回草稿）；**边界**——不进 `DocumentRecord`（§4.2 的理由 ✓）、永不进导出与载荷、不参与同步状态、**不替代会话里的 undo**；**槽位按文档还是按文件**——倾向按文档（恢复的是内容，内容跟着文档走），**未决**。只记录，不深入设计。
- **排期**：按 file → sync（sync 依赖 file 面的句柄与引用）；resources 面在《本地资源支持设计》里单独排期，若要早暴露风险，可把它的能力门验证提前做一次。

#### 17.3 桌面证据清单（待跑）

**逐步说明另有一份** ✓ ⇒⇒ **《M5-b4 原文件保存：桌面端手动验收说明》**（`docs/acceptance/m5-b4-desktop-verification-2026-11-10.md`）✓ ⇒⇒ **怎么起步、每一步怎么操作、记什么** ✓ ⇒⇒ **这里只放摘要** ✓。

M5-b4 的六条要在桌面上各跑一次 ✓ ⇒⇒ **e2e 跑不了原生** ✓ ⇒⇒ 这里写清每一条**怎么跑**与**要留什么** ✓ ⇒⇒ 跑完把结果写进 §17.2 ✓。

**要留下的是证据不是结论** ✓ ⇒⇒ 每条记**平台** ✓、记**步骤** ✓、记**看到的现象** ✓ ⇒⇒ **失败就记为未验** ✓ ⇒⇒ 不按已验计入 ✓ ⇒⇒ **单平台通过只计入该平台证据** ✓。

**每条先做能自动做的那一半** ✓ ⇒⇒ **自动证据写在下表的"已有"那一栏** ✓ ⇒⇒ **真机那一次只补剩下的** ✓ ⇒⇒ **不重复验已经有的** ✓。

| 条                        | 怎么跑                                                                                                                                                                  | 要看到的                                                                                                                                                                                                                                                                                                                       | 已有（自动）                                                                                                                                                                                                                                                                                                                                              | 证据                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **b4-1** 写回落到磁盘     | 桌面端打开一个本地 `.md` ⇒ 在编辑器里改一处 ⇒ 按 `Ctrl/Cmd+S` ⇒ 用别的应用打开同一个文件看内容                                                                          | 磁盘上就是**那一份** ✓、没有 BOM ✓、状态区那行说**已同步** ✓、再打开不提示"已变化" ✓                                                                                                                                                                                                                                           | 原生侧**命令体的那一半**（`FileAccess::write` ✓ ⇒ 落盘逐字节一致 ✓ ⇒ 基线跟着更新 ✓ ⇒ 下一句检测答"就绪" ✓）✓；应用侧**写出去的是冻结的那一批字节** ✓                                                                                                                                                                                                     | 平台 ✓、文件路径 ✓、写前写后的内容 ✓、状态区那一行 ✓                           |
| **b4-2** 门那两条分支     | **其一** ✓：把那个文件在文件管理器里删掉 ⇒ 改一处 ⇒ 按 `Ctrl/Cmd+S` ⇒ 答"继续" ⇒ 再看那个位置 ⇒ **其二** ✓：把那个文件设成只读或占着它 ⇒ 同上 ⇒ 答"另存" ⇒ 选一个新位置 | **目标没了** ⇒⇒ 问的是**"那个文件已经不在了，要继续写过去吗"** ✓ ⇒⇒ 答继续 ⇒⇒ **它被重新创建出来** ✓ ⇒⇒ 内容就是那一份 ✓ ⇒⇒ 状态区那行变成**已同步** ✓；**写不进去** ⇒⇒ 问的是**"那个文件写不进去了，要另存到一个新文件吗"** ✓ ⇒⇒ 答另存 ⇒⇒ **原生保存对话框** ✓ ⇒⇒ 写过去 ✓ ⇒⇒ **这一份关联到新文件** ✓ ⇒⇒ 旧文件一个字没动 ✓ | 原生侧**分类按系统给的错误码直接判** ✓（不在了 ✓ / 写不进去了 ✓ / 别的仍然是失败 ✓）✓；**原生探针页的"再问一句"改答状态** ✓ ⇒⇒ 文件被删掉时**报告说"不在了"** ✓ ⇒⇒ **不是"被改过"** ✓ ⇒⇒ **不是报错** ✓；应用侧**检测答"不在了"进那一条** ✓ ⇒⇒ 问"是否继续" ⇒⇒ 再进一次门 ✓ ⇒⇒ 写进去并创建 ✓；**检测答"写不进去"进那一条** ✓ ⇒⇒ 问"是否另存" ⇒⇒ 换目标 ✓ | 平台 ✓、两条分支各一次的现象 ✓、新建出来的那个文件的内容 ✓、旧文件的字节摘要 ✓ |
| **b4-3** 状态区那句话     | 让那个文件在应用外消失 ⇒ 切回这个标签页 ⇒ 看底部状态区那一行 ⇒ 再打开另一个有绑定的标签页对照                                                                           | 目标不在了那一行说**"那个本地文件已经不在了，请另存为"** ✓ ⇒⇒ **不与"已同步"混着说** ✓ ⇒⇒ 顶栏的**保存**灰着 ✓ ⇒⇒ 菜单里的**另存为…**可用 ✓ ⇒⇒ 别的标签页那行不受影响 ✓                                                                                                                                                        | 派生那条 ✓（读判断答不在 ⇒ 状态是**目标已不在** ✓ ⇒⇒ **不是已同步** ✓ ⇒⇒ 刷新回来就是有效 ✓）；状态区渲染那条 ✓（那一行说清为什么 ✓ ⇒⇒ **不与别的说法混着** ✓ ⇒⇒ 失败那一句不在这儿 ✓）；顶栏那三种形状 ✓（无效 ⇒ 保存灰着而另存为可用 ✓）                                                                                                                | 平台 ✓、消失前后的那一行 ✓、顶栏两个入口的可用状态 ✓                           |
| **b4-4** 关闭只问写回那件 | 打开一个本地文件 ⇒ 改一处**不要保存** ⇒ 关闭那个标签页 ⇒ 答**不** ⇒ 再改一处 ⇒ 关闭 ⇒ 答**是** ⇒ 再把那文件设成只读 ⇒ 关闭 ⇒ 答**是**                                   | 有没写回的改动时**只问一句** ✓ ⇒⇒ 问的是**"这份文档还有没写回文件的改动。要写回文件后关闭标签页吗？"** ✓ ⇒⇒ 答否 ⇒⇒ **不写回直接关** ✓ ⇒⇒ 答是 ⇒⇒ 写回然后关 ✓ ⇒⇒ **写不回去也关得掉** ✓ ⇒⇒ 标签页不会被困住 ✓ ⇒⇒ 关掉之后草稿还在工作区 ✓                                                                                     | 关闭那一步的规则 ✓（只问写那件 ✓ ⇒⇒ 答否就是不写回直接关 ✓ ⇒⇒ 落草稿落不住也不拦 ✓ ⇒⇒ 写不回去也关 ✓）；**目标不在了就不问** ✓（保存那个入口是灰的 ⇒⇒ 没有写可做 ⇒⇒ 不问 ✓）；Web 形态的 e2e ✓（问只问写那件 ✓ / 草稿落不住时报出来但不困住标签页 ✓）✓                                                                                                    | 平台 ✓、两三种关闭情形的现象 ✓、关掉后工作区里那份还在 ✓                       |
| **b4-5** 冲突三选一       | 用别的应用改那个文件的内容 ⇒ 回到这个标签页再改一处 ⇒ 按 `Ctrl/Cmd+S` ⇒ **覆盖** ⇒ 另做一次同样的事 ⇒ **重载** ⇒ 再做一次 ⇒ **取消**                                    | 弹出的是**对话框** ✓ ⇒⇒ 三个选择各说清它做什么 ✓ ⇒⇒ 覆盖 ⇒⇒ 文件内容**逐字节等于冻结的那份草稿** ✓ ⇒⇒ 状态区说**已同步** ✓ ⇒⇒ 重载 ⇒⇒ 草稿**被文件那份替换** ✓ ⇒⇒ 反馈里**明说本地改动不保留** ✓ ⇒⇒ 取消 ⇒⇒ **两边都没动** ✓ ⇒⇒ 状态区说**未同步**而不是失败 ✓ ⇒⇒ 下次保存**还会再问** ✓                                       | 三个选择各落到自己那一个结果上 ✓（覆盖⇒已写回 ✓ / 重载⇒重载 ✓ / 取消⇒取消 ✓）；重载那一次**明说本地改动不保留** ✓ 而自动反向同步那一次不说 ✓；覆盖的基准由原生侧记着 ✓ ⇒⇒ 拿它复核 ✓ ⇒⇒ 目标又变了**不写它** ✓ ⇒⇒ 重新提示而不是覆盖 ✓；取消**不写失败字段** ✓ ⇒⇒ 状态区说未同步 ✓                                                                        | 平台 ✓、三次各的现象 ✓、覆盖后文件的字节摘要 ✓、重载后编辑器里的内容 ✓         |
| **b4-6** 另存为与归属     | 打开一个本地文件 ⇒ 改一处 ⇒ 按 `Ctrl/Cmd+S`（**别等它写完**）⇒ 立刻点**另存为…** ⇒ 选一个新位置 ⇒ 看两个标签页各自的状态                                                | 另存为**弹原生保存对话框** ✓ ⇒⇒ 写过去 ✓ ⇒⇒ **新文档打开** ✓ ⇒⇒ **新文档初始即已同步** ✓ ⇒⇒ **旧文档一个字不动** ✓ ⇒⇒ **旧文档还是它自己的那个文件** ✓ ⇒⇒ 切换**等已发出的那次写回完** ✓ ⇒⇒ 迟到的那次**只更新原上下文** ✓ ⇒⇒ 切换期间的新编辑**仍算未同步** ✓                                                                 | 另存为那一条 ✓（取消不新建 ✓ ⇒⇒ 成功新建且初始即已同步 ✓ ⇒⇒ 旧文档不受影响 ✓）；**迟到的那次只更新原上下文** ✓（绑定换了之后那次写回不碰新上下文 ✓ ⇒⇒ 基线不变 ✓）；**切换之前等在飞的那一次** ✓（接线那一层 ✓ ⇒⇒ 失败也要等完 ✓ ⇒⇒ 失败自己报它自己 ✓）                                                                                                  | 平台 ✓、两个标签页各自的状态 ✓、新文件的内容 ✓、旧文件的字节摘要 ✓             |

- **仍未验证** ✓：**桌面上那六次** ✓ ⇒⇒ **没有自动证据能替代它** ✓ ⇒⇒ **按 §17.3 的跑法做** ✓ ⇒⇒ **每条留一份证据** ✓ ⇒⇒ **失败就记为未验** ✓ ⇒⇒ 不按已验计入 ✓。
- **没改的那一处** ✓：**打开那一路把"目标没了"也说成"磁盘上的文件已变化"** ✓ ⇒⇒ 现在原生侧分得开了 ✓ ⇒⇒ 但那要改 `BoundSelection` 的形状与导入结果的文案 ✓ ⇒⇒ **不在这一轮** ✓ ⇒⇒ 记在这里 ✓。

## A5 大纲折叠

> 来源：outline-collapse 现档（源档已并入本章，git 历史可回溯）§0–§7、§10 与文末 INV-OUTLINE 契约节，全部吸收；§号沿用源档原号（现档本就缺 §1、§8、§9）。源档另有一节「§13 Future：搜索大纲（暂不实施）」，按分册分工未吸收。

### A5 §0 决策摘要

| 项               | 决定                                                                                                       | 理由                                                                                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 折叠单位         | **有子标题的标题**（树节点）。叶子标题没有折叠按钮                                                         | 折叠是"收起一段"，没有子项就没有可收起的内容；不给叶子加一个永远无效的按钮                                                                                              |
| 树的定义         | 某标题的父节点 = **它前面最近的、level 更小的**标题；没有则它是根。跳级不报错（H1 后的 H3 直接挂在 H1 下） | 与 Markdown 标题层级语义一致；跳级不产生空洞层级                                                                                                                        |
| 默认状态         | 按**树深度**判定（根 = 0）：**深度 ≥ 3 默认收起**，深度 ≤ 2 默认展开                                       | 对 H1 起的文档，等价于"H1–H3 展开、H4 及更深收起"；但用深度而不是 level，层级整体偏移两级的文档（Word/Confluence 导出常见）不会整篇塌成空骨架                           |
| 显式操作的键     | **稳定键** = 标题文本 + 该文本在文档中按出现顺序的序号；**不用** `createHeadingId`                         | 标题 id 内嵌行号（`src/core/parse/markdown.ts:25-28`），在任意位置插入一行会让其后所有标题的 id 全变 ⇒ 用 id 记显式值等于"编辑一次清空全表"，与显式值存在的目的直接相反 |
| 状态归属         | 仅当前激活文档的视图状态，切换 Tab 时清空                                                                  | 与《本地文档支持设计》§4.2 的"绑定不入文档"同理：这是临时视图状态                                                                                                       |
| 搜索时的折叠     | **忽略折叠状态**，命中的标题全部可见；此时不渲染折叠按钮                                                   | 搜索的语义是"找出全部命中"。若折叠仍生效，用户会看到"搜到了却看不见"；搜索结果本身已是筛选后的子集，折叠无对象可收                                                      |
| 跳转与展开       | **用户主动点击标题跳转时，展开其全部祖先**；滚动引起的高亮变化**不展开**                                   | 高亮随编辑器滚动持续变化（每次滚动都更新）。若高亮变化就展开祖先，用户向下滚动时大纲会一路自动展开，折叠就白做了。而"点搜索命中跳过去"是明确意图，展开路径是用户要的    |
| 高亮标题与折叠   | 滚动使高亮落在收起分支内时，**不展开**；改为在"其子树包含当前高亮"的折叠按钮上做强调标记                   | 同上。高亮行不在 DOM 里时，`[aria-current=location]` 的计数会变成 0（§1 约束表已列）                                                                                    |
| 全部展开/折叠    | 工具区一个按钮，在"全部展开"与"全部折叠"之间切换                                                           | 长文档需要整体收起的场合；一个按钮两态比两个按钮省位置                                                                                                                  |
| 行结构           | 一行 = `div` + **两个兄弟 button**（折叠按钮、跳转按钮），不嵌套                                           | HTML 不允许 button 嵌套；折叠按钮必须是独立可聚焦元素才有正确的键盘与读屏语义                                                                                           |
| 缩进             | 仍按 **level**（`(level-1)*10px`），不改成树深度；缩进落在行 div 上，**折叠按钮随层次右移**                | 树深度与 level 在跳级标题处不同；沿用 level 保持既有观感与既有断言。缩进在标记之前，层级才在左侧留白里看得见                                                            |
| 快捷键           | **不做**                                                                                                   | 折叠是次要操作；键盘用户可用 Tab 到折叠按钮                                                                                                                             |
| 代码结构         | **数据 + 视图 + 响应**：状态机在纯模块里，组件只渲染                                                       | 规则原先散在父组件、子组件与一个 ref 之间；组件里散着分支，与迁移计划 §3.1「组件调用应用服务，不散布分支」相悖                                                          |
| 上一修订的同名组 | 是**状态的一部分**，不是 effect 维护的 ref                                                                 | 规则与它的输入放在一起，"什么时候清理"不再隐式                                                                                                                          |

### A5 §2 折叠语义

#### A4 §2.1 树

扁平列表按 §0 的规则叠成树。**子树的定义统一以此为准**：一个节点的子树 = 它自己 + 它的全部后代（经由 §0 的父节点关系传递）。不再另给"其后连续的更深层标题"这一定义——两者在跳级序列上会得出不同结论。

#### A4 §2.2 折叠与可见性

- 一个节点**可折叠** ⟺ 它有子节点。
- 节点处于**收起**状态时，保留该节点的标题行和展开按钮，仅隐藏后代。后代仍可被搜索命中。若祖先也已收起，则该节点随祖先隐藏。
- 叶子节点没有折叠按钮，也永远不是收起状态。

#### A4 §2.3 默认状态与显式覆盖

对每个可折叠节点，取值顺序：

1. 用户对该节点有过显式操作 ⇒ 用显式值；
2. 否则 ⇒ **树深度 ≥ 3 为收起**，否则展开。

**稳定键**（§0）：`标题文本 + 该文本在文档中按出现顺序的序号`（同名第 n 次）。它与行号无关，因此：

- 唯一标题在上方增删普通行后保留覆盖。标题改名或消失时删除旧覆盖。
- 同名序号只区分当前修订中的节点。Markdown 修订变化时，清除上一修订或当前修订中出现同名的组的覆盖，其余唯一标题沿用现有键。首版接受同名组较早恢复默认，避免把覆盖转移到另一节。

### A5 §3 数据 + 视图 + 响应

大纲的状态机不再散在组件里。分成三层：**数据**（一份状态）、**动作**（外部世界与用户意图的入口）、**视图**（纯函数，把状态变成要渲染的东西）；**响应**由 React 的 `useReducer` + `useMemo` 承担。

#### A4 §3.1 分层与落点

| 层         | 位置                                              | 职责                                                                                   |
| ---------- | ------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 树运算     | `engine/src/parse/outlineTree.ts`（既有）         | 叠树、稳定键、可见行、生效收起集合、收起祖先、祖先键、可折叠集合——都是纯函数，不含规则 |
| 数据与规则 | `src/application/workspace/outlineState.ts`（新） | reducer（动作 → 新状态）与 `outlineView`（状态 → 视图模型）                            |
| 渲染       | `src/components/workspace/Sidebar.tsx`            | 只做渲染与事件映射：不持有规则，不算派生值                                             |

组件里不再出现"用 effect + ref 维护上一修订"这类写法：它变成状态的一部分。

#### A4 §3.2 数据

```ts
interface OutlineState {
  docId: string; // 状态属于哪个文档
  items: readonly HeadingItem[]; // 标题提取的结果
  filter: string; // 搜索词
  overrides: ReadonlyMap<string, boolean>; // 显式覆盖（稳定键 → 是否收起）
  duplicates: ReadonlySet<string>; // 当前修订里出现至少两次的标题文本
  previousDuplicates: ReadonlySet<string>; // 上一修订的同名文本
}
```

#### A4 §3.3 动作

```ts
type OutlineAction =
  | {type: 'sync'; docId: string; items: readonly HeadingItem[]}
  | {type: 'filter'; value: string}
  | {type: 'toggle'; key: string}
  | {type: 'toggle-all'}
  | {type: 'jump'; itemId: string};
```

外部世界对组件只有"我变了"这一件事，所以只有一条 `sync`：换文档与内容变化都由它进入，reducer 内部判断是哪一种。

#### A4 §3.4 reducer 的规则

| 动作         | 规则                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `sync`       | `docId` 变了 ⇒ 覆盖清零；重算同名组；用（当前 ∪ 上一修订）的同名文本清理覆盖；`previousDuplicates` ← 旧的同名组，`duplicates` ← 新的 |
| `filter`     | 只改搜索词                                                                                                                           |
| `toggle`     | 该键的覆盖取"当前生效值的反面"（生效值 = 深度默认 + 覆盖，reducer 自己算得出）                                                       |
| `toggle-all` | 全部可折叠节点的覆盖取同一个值（全部收起 / 全部展开）                                                                                |
| `jump`       | 该标题的祖先键的覆盖置为 false（展开路径）                                                                                           |

这五条就是原先散在组件里的规则。收进 reducer 之后，"上一修订"是数据的一部分，不需要 effect 去维护它。

#### A4 §3.5 视图模型

```ts
interface OutlineRow {
  item: HeadingItem;
  key: string;          // 稳定键
  hasChildren: boolean; // 有子标题
  foldable: boolean;    // 是否渲染折叠按钮（叶子或搜索态为 false）
  collapsed: boolean;   // 收起中
  marked: boolean;      // 收起的、且其子树包含当前高亮
}
interface OutlineView {
  rows: OutlineRow[];
  allExpanded: boolean;
  empty: 'none' | 'no-match' | null;
}
outlineView(state, currentDocId, activeHeadingId): OutlineView
```

视图是纯函数：建**一次**树，算生效收起集合，算可见行，套搜索筛选，把标记打进行里。

- 状态里的 `docId` 与当前文档不符时，覆盖视为空 ⇒ 换文档的第一帧就不会显示旧文档的折叠（零陈旧帧）；reducer 随后把覆盖清零，于是切回旧文档也是默认状态。
- 搜索时忽略折叠、不渲染折叠按钮（`foldable` 为 false）。
- 侧栏自己的"文档/大纲"页签切换不换文档，折叠状态保留。

#### A4 §3.6 响应层

组件里只有三件事：`useReducer` 持有状态、`useMemo` 算视图、把事件映射成动作。视图与状态都是纯的 ⇒ 规则可以直接单测，不必起浏览器。

#### A4 §3.7 迁移必须保持的行为（不变量）

重构只改结构，不改行为。以下八条与文末大纲契约规则的 INV-OUTLINE-1..8 及对应测试配对钉住：

1. 深度 ≥ 3 的分支默认收起，叶子没有折叠按钮；
2. 收起只隐藏后代，标题行与折叠按钮保留；
3. 唯一标题的覆盖跨"上方插入内容"保留；同名组在修订变化时清理且不转移；
4. 搜索时忽略折叠、命中项全可见、不渲染折叠按钮；清空搜索后折叠原样恢复；
5. 主动跳转展开祖先；滚动引起的高亮变化不展开；
6. 换文档清零（切回旧文档也是默认状态）；侧栏页签切换保留；
7. 折叠按钮的 `title`/`aria-label` 不以标题原文开头；
8. 高亮落在收起分支内时，高亮行不在 DOM 里，收起祖先的按钮带标记。

### A5 §4 交互规格

#### A4 §4.1 一行的结构

```
┌────────────────────────────────────────────┐
│     [⊞] │ 三级标题                   ●     │   ← 折叠按钮 │ 跳转按钮
└────────────────────────────────────────────┘
        ↑ 这一段随层次右移
```

- 两个按钮是**兄弟**，不是嵌套。
- **折叠按钮随层次右移**：缩进落在行 div 的 `padding-left` 上，折叠按钮在缩进之后。层级因此在左侧留白里可见，而不是只靠文字的缩进。
- 折叠按钮：`aria-expanded`（展开为 `true`）、`aria-label`（`展开 三级标题（第 12 行）` / `折叠 三级标题（第 12 行）`）、`title`（同义文案）。
  - **折叠按钮的 `title` 与 `aria-label` 都不得以标题原文开头**（否则会撞上 §1 表里 `button[title^="章节5 (第"]` 这类选择器，Playwright 的 strict 模式会因多命中直接失败）。
  - 文案里带行号，使同名标题的按钮可区分。
- 跳转按钮：保留现有 `title`（`标题文本 (第 N 行)`）、保留 `aria-current="location"`（且**仅**它带）、保留高亮圆点、保留点击跳转。
- 高亮行与悬停态的背景从跳转按钮移到外层 `div`，使两段行共享同一底色。
- **行上不显示级别徽标**（H1 / H2 / H3 这样的小标签）：缩进已经表达了层级，再挂一个级别标签是多余的，也不是通行的大纲样式。级别是 Markdown 源的信息，在大纲的行上没有位置。

#### A4 §4.2 图标

折叠按钮用 `SquarePlus`（收起）/ `SquareMinus`（展开）：**方框里的加号/减号**——经典的树节点记号。

- 不用裸的 `+` / `-`：它们贴在标题文字旁边会被读成列表符号或负号（章节序号是"1"时尤其容易误读）。方框把它圈成一个控件，不会跟内容混在一起。
- 不用尖角（`ChevronRight` / `ChevronDown`）：尖角要靠"朝右=收起、朝下=展开"的方向约定才读得懂；方框里的加减号不依赖方向约定。

工具区按钮用 `ChevronsUpDown`；均为仓库既有的 `lucide-react` 图标，不引入新图标集。

#### A4 §4.3 布局与类名约束

```
行 div：display:flex; align-items:center; gap:0        ← gap 固定为 0，保证位移可确定
  padding-left:(level-1)*10px                           ← 缩进在标记之前，折叠按钮随层次右移
  折叠按钮 / 占位：统一槽宽，图标 14px           ← 无子节点时放同宽的空占位
  跳转按钮：flex:1 1 0; min-width:0; padding-left:8px    ← 固定空隙，不随层次变
```

- 缩进挂在**行 div** 的 `padding-left`：折叠按钮要随层次右移，缩进必须在它之前；跳转按钮自己的 `padding-left` 是固定的 8px（标记与文字之间的空隙）；
- 跳转按钮需要 `min-width:0` 与 `flex:1 1 0`，内层文本保留 `truncate`，否则长标题不会省略而是撑破行宽；
- 折叠槽统一为 24px，图标宽 14px。按钮命中区占满槽宽和行高，行高至少 24px。叶子及搜索结果使用同宽占位。
- 折叠图标按**光学对齐**与标题对齐：偏移写在 `--mf-icon-optical-offset`（`src/index.css`），**数值在运行时量出来**（`src/core/platform/web/textMetrics.ts`），不写死常数——换引擎、换字号、换字体都不用再标定。
  - 量法三样都取自实际渲染：① **基线**从 DOM 量（塞一个零尺寸 inline-block，用 `vertical-align: baseline`，它的底边落在基线上；不能用 canvas 的 `fontBoundingBox`，浏览器行盒用的字体度量与它差 1px，照抄会把基线算错、连符号都反）；② **墨迹盒**从 canvas 量（`actualBoundingBoxAscent/Descent`，与实际渲染吻合）；③ **图标当前位置**从折叠槽量（图形在图标框里居中，槽的位置不受偏移影响）。
  - 样本文本取第一行的标题：偏移必须所有行一致，否则各行的图标会彼此错开；取实际文本又保证量到的墨迹与画出来的一致。
  - 实测：12px 与 16px 下，图标与文字的墨迹**完全重合**（中心差 0.0px）。
- 折叠按钮须提供可见的键盘焦点样式。

#### A4 §4.4 跳转时展开祖先

用户点击某标题跳转时，展开该标题的**全部祖先**（写入显式值）。这条规则同时覆盖两种入口：

- 在大纲里直接点某个可见标题；
- 在搜索结果里点一个命中项时保留搜索词，立即跳转并记录祖先展开。搜索结果仍只显示命中项，清空搜索后显示展开路径。

滚动引起的高亮变化**不**触发展开（§0）。

### A5 §5 搜索与折叠

- 搜索词非空时：可见行 = 命中的标题（沿用现有的扁平筛选语义，不改成"命中项及其祖先"）；**不施加**折叠，命中项全部可见；**不渲染**折叠按钮（此时没有可折叠的对象）。
- 行结构在搜索态保持一致：折叠槽仍占 24px，避免清空搜索后文字横向跳动。
- 搜索词清空后：按最新覆盖恢复折叠显示，包括搜索期间点击命中项展开的祖先及批量操作。
- 现有筛选语义（只显示命中的标题）保持不变，不在本次改动范围。

### A5 §6 高亮与折叠

- 高亮标题被收起祖先挡住时，**不展开**它。此时该标题在渲染结果里不存在，`activeItemRef` 为空，大纲列表的"滚动到高亮项"逻辑自然不动作；`[aria-current=location]` 的计数为 0（§1 约束表已列这一前提）。
- 替代反馈：其子树包含当前高亮的**收起节点**，其折叠按钮用强调色（teal）标出，提示用户"当前章节在这个收起分支里"。
- 该强调色**不承担** `aria-current` 的语义；高亮可见时计数仍为 1。
- 实现上不要用选择器兜底去找"当前高亮行"：它此刻本就不在 DOM 里，查不到是正确状态，不是缺陷。

#### A4 §6.1 高亮在收起分支里时：够得到它

颜色标记只回答"那边有个东西"，不回答"我在哪儿"。补一条：

- **够得到**：大纲能滚到那个收起分支。高亮落在收起分支内时，"滚动到高亮项"改为"滚动到收起它的那个祖先"，于是用户看见的是分支的入口，点一下就展开。

**仍然不自动展开。** 展开是用户自己的决定；滚动到祖先并把它的按钮标出来，是**指路**，不是替他决定。

**不另加位置提示行。** 曾经设计过在大纲顶部加一行「当前章节位于〈祖先标题〉」，实施后判定为多余：入口行本来就在屏上、还带强调标记，把它的标题再写一遍没有新增信息，却占了一行位置、多了一处会闪烁的界面元素。位置由入口行本身承担。

##### A4 §6.1.1 "够得到"的具体规则

- 高亮**可见**时：滚动到高亮行（现状不变）。
- 高亮**被挡住**时：滚动到**最外层那个收起祖先**的那一行。那一行一定可见——更深的收起祖先被外层挡住，不在屏上；最外层那个的祖先都没有收起，它留在列表里，天然是一个可点的入口。
  - 取最外层而不是最近的那个：收起只隐藏后代，所以更深的收起祖先**连同它自己的行**一起被外层挡住，指不到。
- 该祖先行的折叠按钮带 §6 的强调标记，指路与可见性互相印证。

##### A4 §6.1.2 与 §4.4 的分工

| 动作                           | 展开祖先 | 定位                                   |
| ------------------------------ | -------- | -------------------------------------- |
| 点击大纲标题（§4.4）           | 是       | 定位到该标题                           |
| 高亮变化后的自动滚动（§6.1.1） | **否**   | 定位到高亮行，或到挡住它的那个收起祖先 |

展开是用户的决定：点击标题是用户明确要求"到那里去"，顺带展开祖先是达成它的必要手段；高亮自动滚动只是"指路"，替用户展开就越界了。

##### A4 §6.1.3 实现约束

- 入口行是**派生量**：由（折叠状态 + 当前高亮 ID）算出，**不进状态机**，因此**不新增 reducer 动作**。（这条不改变任何折叠状态。）
- "滚动到高亮项"那个 DOM 效果的依赖要**加上折叠状态**：否则用户手动收起或展开之后，滚动定位不会重新计算，入口与实际收起情况会脱节。
- 落在收起分支内时高亮行**不在 DOM 里**（§6 已述），所以定位只能指向祖先行；两者互斥，不存在"既滚到高亮又滚到祖先"的情形。

### A5 §7 全部展开 / 折叠

工具区（搜索框旁）一个按钮，图标 `ChevronsUpDown`：

- 当前**全部展开**时 → 动作是"全部折叠"；
- 否则 → 动作是"全部展开"。

作用范围是当前大纲里**所有可折叠节点**（含被收起的），并以显式值写入（覆盖默认）。判定用的是全部可折叠节点，不是当前可见行。按钮的 `title` 与 `aria-label` 随当前动作变化。

搜索期间该按钮仍在，行为不变（作用于全部节点）。

### A5 §10 不做与已知取舍

- 不做折叠状态的持久化、不做按文档分别记忆。
- 不做键盘快捷键。
- 不改标题 id 的生成方式（`createHeadingId` 仍含行号）；折叠状态改用稳定键，绕开它的漂移。
- 不把折叠状态写进文档或导出产物。
- 标题文本右移 24px 是本设计接受的观感代价（§4.3）。
- 每一行多一个可聚焦按钮，键盘用户的 Tab 位翻倍；这是"折叠按钮必须是独立可聚焦元素"这条决定的代价，不另做快捷键补偿。
- 收起分支里的高亮**不自动展开**（§6.1）：入口可达，展开仍由用户点。

### A4 契约：大纲（INV-OUTLINE）

范围与边界：

- 管：大纲 ⇒⇒ 收不收、跳不跳、挡没挡 ⇒⇒ 一份事实。
- 不管：只管**大纲这一侧** ⇒⇒ 标题怎么从源文里出来在 `core/parse/markdown.ts`。

规则清单（强制点与 `docs/design/contracts/outline.json` 骨架逐条对应，`check:contracts` 门禁校验）：

| 编号            | 规则                                                                 | 强制点                                                                                                      |
| --------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `INV-OUTLINE-1` | **深度 ≥ 3 的分支默认收起**（根的深度是 0）                          | `tests/unit/outline-state.test.ts`, `tests/unit/outline-tree.test.ts`, `tests/e2e/outline-collapse.spec.ts` |
| `INV-OUTLINE-2` | **收起只隐藏后代** ⇒ 标题行与折叠按钮保留                            | `tests/unit/outline-state.test.ts`, `tests/unit/outline-tree.test.ts`, `tests/e2e/outline-collapse.spec.ts` |
| `INV-OUTLINE-3` | **搜索期间忽略折叠** ⇒ 命中的都可见、不渲染折叠按钮                  | `tests/unit/outline-state.test.ts`, `tests/e2e/outline-collapse.spec.ts`                                    |
| `INV-OUTLINE-4` | **换文档 ⇒ 覆盖清零** ⇒ 搜索词保留                                   | `tests/unit/outline-state.test.ts`, `tests/e2e/outline-collapse.spec.ts`                                    |
| `INV-OUTLINE-5` | **同名标题变歧义 ⇒ 丢弃它的覆盖** ⇒ 不挪到别处                       | `tests/unit/outline-state.test.ts`, `tests/unit/outline-tree.test.ts`                                       |
| `INV-OUTLINE-6` | **跳到一个标题 ⇒ 把它的祖先写为展开**                                | `tests/unit/outline-state.test.ts`, `tests/e2e/outline-collapse.spec.ts`                                    |
| `INV-OUTLINE-7` | **高亮被收起挡住 ⇒ 给出入口行** ⇒ 入口是**挡住它的那层祖先**         | `tests/unit/outline-state.test.ts`, `tests/unit/outline-tree.test.ts`, `tests/e2e/outline-collapse.spec.ts` |
| `INV-OUTLINE-8` | **状态属于别的文档 ⇒ 覆盖视为空** ⇒ 换文档的第一帧不显示旧文档的折叠 | `tests/unit/outline-state.test.ts`                                                                          |

补充：契约版本 `1`；契约 JSON 在 `docs/design/contracts/outline.json`（供 `check:contracts` 门禁校验强制点）。规则正文唯一出处为本册契约表。

---

## A6 界面·布局·预览

> 来源与分节：本节吸收六份源档，小节标题带源档短名与原 § 号——**界面**（《工作台界面设计》§1–§7，含 §4 尾 2026-12-17 状态栏增补段，引作「§4 增补」，随迁保真）、**测量层**（《测量与布局层》§1–§10）、**外框**（《窗口外框》7.md` §2–§7）、**启动**（《启动链路》 §1–§8）、**摆放**（《预览位置》）、**缓存**（《预览缓存》）。`preview-optimization-plan` 不在本节（其未来优化归架构说明）。

### A6·界面 §1 范围与基线

本方案收敛为四项最小变更。当前生产界面是唯一界面基线；废弃的工作台 HTML 原型只留作设计依据的历史，不作为布局、断点或功能迁移与验收的依据。

1. 将"流式 / 分页"移到 HTML 视图自己的控件条，与现有同步状态按钮并列（详见 §2）。
2. 将"打开""新建"放在左栏"文档 / 大纲"页签上方。
3. 优化文字、图标和 tips，使现有操作适应多种分辨率。
4. 用现代 CSS 改善现有布局与组件尺寸自适应，解决挤压、断字、遮挡和越界。

不再实施文件操作统一菜单、编辑工具菜单化、MathML/SVG 迁移、分页符迁移、额外文档切换入口或设置/About 重组。三视图、主题、保存和导出沿用现有入口和样式，只做必要显示适配。原有导入、删除、Tab、宽度设置、自动换行及其他功能不因本方案改变归属或语义。

编辑侧配合同一组四项：不再设计新的编辑器工具体系，原型及菜单化提案不作为布局、断点或功能迁移依据。保留原来的工具位置、分组、顺序与直接操作，只对显示拥挤做必要适配。前两项的具体设计见 §2 与 §3，编辑工具主要涉及后两项，以及并列控件所需的局部布局配合。

不新增"段落/格式/插入"菜单，不把 H1/H2/H3、列表或常用格式命令移入新菜单，不新增编辑器局部主栏或文档切换器。编辑器下方 Tab、自动换行、宽度设置与分隔条继续沿用现状。MathML/SVG、分页符、设置/About 的入口不迁移或重组。

### A6·界面 §2 流式 / 分页与同步状态并列

只迁移现有"流式 / 分页"控件，复用已有模式状态与回调；不创建新的查看模式或新的渲染入口。

**落点：HTML 视图自己那一列的顶上一条工具栏**——与编辑器工具栏**同一行高、同一起点**，两个视图的内容区起点一致。它分两半：

- **工具（左置）**：模式分段（流式 / 分页）、公式引擎分段（MathML / SVG）。这两项都是这台视图的操作，两个分段共用同一套形态（§4 的规则）。
- **状态（右置）**：同步滚动按钮与状态标识。它是编辑器与预览之间的**关系**，不是操作——没有编辑器就没有对象，编辑器不在场时这一项不出现。

顶栏因此只留**跨视图的**入口（视图开关、设置、审查看板、主题、保存、导出），**全部右置**；文档名在左侧放得下；公式引擎切换随它归位的 HTML 视图一起离开顶栏。

控件归各自控制的视图，随该视图显隐，不随今天恰好承载它的容器显隐：

- 流式 / 分页是 HTML 视图的查看方式，放在 HTML 视图那一列的工具栏上，随 HTML 视图显隐；编辑器隐藏时它仍然可用。
- 公式引擎切换（MathML / SVG）同样归 HTML 视图，跟着这条工具栏走，不再留在顶栏。
- 同步滚动按钮与状态标识是**状态**，右置在同一条工具栏上：它控制编辑器与预览的联动，随编辑器显隐——只有 HTML 视图时没有可跟随的对象，此时不出现。
- 撤销 / 重做是编辑器动作，留在编辑器工具栏右组原位，不随 HTML 视图移动。

当前模式开关在 TopBar；同步按钮与同步状态位于 WorkbenchToolbar 右侧。实现只做上述迁移所需的局部布局调整，不借机重构整条工具栏，也不设置两套同步控制。

- 宽度充足时，"同步状态"与"流式 / 分页"同排显示；空间不足时允许整组换行，不能把"分页"拆成竖排。
- HTML 隐藏时，控件条随视图隐藏；恢复后保留现有模式。
- 切换只改变查看模式，不修改 Markdown、不插入分页符，也不自动导出。A4 视图仍不是导出的必经步骤。
- 同步状态保持原有操作与联动，不由流式/A4 切换隐式改变。

### A6·界面 §3 打开 / 新建位于文档 / 大纲上方

在左侧栏顶部、"文档 / 大纲"页签上方放置现有动作条（新建、打开，以及桌面端的导入）。切换文档/大纲页签时，这一操作行保持位置稳定，下面仍为原来的页签及内容区域。

**整条动作条一起上移**——新建与打开仍然并排，侧栏不多出一行（页签下面直接是文档列表）。

- 不改成新的文件菜单，不重排保存、导出、导入或文档管理流程，不复制同一操作的常驻按钮。
- 复用现有新建和打开处理逻辑、平台能力判定及忙碌/禁用条件。当前 Sidebar 的打开入口由可选 onOpen 注入：桌面端是系统选择器，Web 换成浏览器选择器（同一枚按钮，按平台给不同的能力与文案）——不凭布局新增一个平台没有的入口。忙碌文案（"处理中…"）与禁用条件照旧。
- 打开/导入失败不覆盖现有文档，重复打开聚焦已有会话，未保存保护和绑定规则不变。
- 左栏隐藏时操作行随其隐藏；三视图显隐继续由用户控制，不因窗口变窄自动展开或关闭左栏。
- **左栏的收纳入口只有一处**：侧栏右侧边缘的把手。页签行右侧那枚与顶栏左上角那枚都撤掉；顶栏右组里的"大纲"开关是始终可达的入口（§4）。
- **窄屏另有一条**（见 §6 的窄屏规则）：左栏自动收起，主区一次只显示一个内容视图，跟随焦点所在的那一侧，顶栏的视图开关在该状态下是切换而不是叠加；这些都由宽度**算出**，不写回显隐偏好。

### A6·界面 §4 文字、图标与 tips

保留现有 neutral/teal 主题、图标体系与操作风格，不换一套视觉语言。先消除同义冗长文案和重复说明，再减少留白或调整分行，不靠缩小整页或字号硬塞按钮。

- 操作名简短一致，"流式""分页""打开""新建"保持可辨认。已选中、已关闭、忙碌和不可用状态不能只靠颜色区分。
- 按钮与图标组作为整体，文字不按单字符换行，图标不被压扁。紧凑时可省略非必要辅助说明；只有图标语义足够明确时才省略按钮文字，并保留可访问名称。
- tips 说明动作、当前状态、禁用原因及已有快捷键，不编造新快捷键，也不成为理解按钮的唯一途径。
- 键盘聚焦也能获取必要提示，触屏不能依赖悬停才发现核心操作；提示不得被容器裁切或持续遮住相邻主按钮。复用已有提示实现，确有缺口时局部补齐，不引入通用提示平台。

**成对控件的形态与命名**（同一组里必须一致）：

| 类别     | 形态                                           | 命名                         | 本次的三对                |
| -------- | ---------------------------------------------- | ---------------------------- | ------------------------- |
| 二选一   | **分段**：两个选项并排可见、同一套底板与选中态 | 平行（同样长度、同类词）     | 流式 / 分页；MathML / SVG |
| 各自开关 | **独立按钮**：图标 + 文字 + 圆点指示           | 平行（都叫"这块面板是什么"） | 大纲 / 编辑器 / 预览      |

不成对的地方就只有一个选项：不给一个选项配图标而另一个不配；toggle 把另一个选项藏起来，用户不知道还有它——二选一都用分段。

编辑侧的工具显示遵循同一组要求：

- 沿用现有主题、图标和按钮风格；名称、图标、tips 表达同一动作，不用换图标来重新定义熟悉的操作。
- 对按钮组设置不缩断约束，避免中文单字竖排、图标被压扁、菜单触发区域过窄；不强制把所有控件压在一行。
- 按工具容器实际宽度调整间距、辅助说明和必要分行，优先 CSS 容器查询、Flex/Grid 与逻辑尺寸属性。保留现有稳定分组，不能仅因视口较窄而取消直接入口或另建菜单体系。
- 仅在确有需要且图标含义明确时省略辅助文字，完整动作名、当前状态和禁用原因仍可通过可访问名称、键盘可达提示获得；不能仅靠 hover 或颜色理解操作。
- 菜单和 tips 沿用既有浮层边界，避免 overflow、包含块或层叠上下文裁切。局部内容需要滚动时边界明确，不把整页宽度撑开。
- 编辑器内容的最大宽度、自动换行与面板宽度分别遵循现有配置；不借响应式覆盖用户偏好。视图不因断点被取消（窄屏按 §6 的规则不并排，不是取消）。
- 分页符按钮现用剪刀图标，读者只会理解为"裁剪"。换用语义为"一页被横线分开"的图标（lucide-react 0.546.0 无 PageBreak / FileBreak，取 Rows2），名称统一为"分页符"：图标提示、可访问名称与本文档用同一个词；tips 写明"在此处插入分页符（A4 硬分页）"，syntax 仍显示 `---pagebreak---`。按钮保持纯图标，不新增文字标签。该按钮位于横向可滚动工具组的末尾，窄窗下可能被滚出视野，实施时确认其可发现性。

**§4 增补（2026-12-17）**（随迁保真，原文照录）：

> 2026-12-17 补一处（桌面端实机看到）：状态栏**左侧**那几项（本地缓存 ✓ 日志 ✓ 草稿 ✓ 引用 ✓ 同步 ✓）原本是**竖着排**的 ⇒⇒ 那一栏只有 36px 高 ⇒⇒ 三项同时在场时**第三行被裁掉** ⇒⇒ 被裁的常是「引用待处理」与「同步失败」这两个**常驻状态**
> ⇒⇒ 改成**一行** ⇒⇒ 窄窗按优先级省略次要项：**常驻说明**（本地缓存 ✓ 日志 ✓）先让位只剩图标 ⇒⇒ **状态**（引用 ✓ 同步 ✓ 草稿 ✓）永远看得见 ⇒⇒ 完整话在 `title` 里

### A6·界面 §5 既有编辑能力与编辑状态保护

| 能力                                            | 本次处理                                                                                     |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| H1–H6、粗体、斜体、删除线、行内代码、引用、列表 | 原按钮/现有下拉与快捷键保留，仅调整必要的文字、间距和组内收缩规则                            |
| 链接、表格矩阵及预设、LaTeX、Mermaid、DOT 插入  | 保留现有入口和插入行为，不借适配新增库或更换实现                                             |
| 撤销/重做                                       | 保留现有文档历史、禁用条件和位置，不把包含选项的 DocumentRecord 历史缩成文本历史             |
| 分页符与 Markdown 普通分隔线                    | 输出准备与编辑语义仍有区别，但本轮不移动或新增插入入口；流式/A4 是查看方式，不等同插入分页符 |
| 同步状态                                        | 复用现有按钮与状态，配合流式/A4 在 HTML 上方并列；不重写联动或复制同步状态                   |
| 输入、选区与底部 Tab                            | 不改变输入模型、语法高亮、IME、Tab/快捷键、会话切换、未保存提示及各文档位置恢复              |

不切换 CM6、不接 Vim、不改解析器、缓存、任务调度或存储。《CM6+Vim 可行性文档》（`cm6-vim-feasibility-and-cost-2026-11-01.md`）是独立议题，与本次尺寸适配无实施依赖。

只调整 DOM 布局与样式时，仍需保留原有选区、输入焦点、IME 组合状态、滚动位置和事件接线；不能因分行或尺寸变化卸载重建编辑器、重置选中文档或创建新的历史项。

编辑操作与查看操作仍有明确副作用边界：格式按钮修改源文，流式/A4 只改查看模式，同步按钮只控制既有联动。无需为了本轮显示优化建立新的编辑适配器、全局命令总线或状态副本。

### A6·界面 §6 现代 CSS 与组件尺寸适配

仅调整现有布局、尺寸约束和显示规则，不按断点替用户**取消**任何开启的视图；至少一个视图可见的约定不变。沿用现有面板最小宽度、内容最大宽度及分隔条偏好，不采用废弃原型的 24rem、68rem、96rem 等数值作为生产约束。

三视图显隐与内容宽度的完整规则（弹窗机制、七种非空组合、本地偏好、max-width 默认 1024）收在本册「A6·测量层 §10」；本节只保留约束表述与窄屏断点数值，不另写一份。

窄屏规则：**整个工作台连两个面板的最小宽度都放不下时**（两个面板各 360px 加分隔条 8px ⇒ 728px，取自 `src/core/model/paneSplit.ts` 的既有下限，不另拍一个数），改为一次显示一个内容视图：

- 显示哪一个**跟随焦点**：焦点在编辑器就显示编辑器，焦点在预览就显示预览；没有焦点记录时默认编辑器。
- 视图**不被取消**，只是不并排；用户显式关掉的那一个仍然关着，不会被布局改回来。
- 顶栏的「编辑器 / HTML 预览」在窄屏下是**切换**而不是叠加：点哪一个就显示哪一个。
- 左栏自动收起，顶栏的侧栏开关保持可达；展开后仍按既有宽度规则显示。
- 这些都由宽度**算出**——不写回显隐偏好，窗口变宽回到并排。

| 区域             | 最小必要的适配策略                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 应用栏和工具行   | Flex/Grid 排版，允许必要分行；按钮组不缩断，文档名和辅助文字可收缩、省略并可查全称                                        |
| HTML 局部工具    | 按所在容器宽度适配，优先容器查询；同步与模式组可整体换行，保持各自顺序和完整名称                                          |
| 左栏操作行       | 随左栏宽度分配空间；页签下方列表/大纲独立滚动，操作行不被长内容挤走                                                       |
| 工作台           | 使用 min-inline-size: 0、min-block-size: 0 正确释放可收缩空间；低于既有面板总下限时，仅工作台内部横向滚动，视图不自动隐藏 |
| 导出及设置弹层   | 宽度受视口约束，高度使用动态视口单位配合上限；标题/操作区可达，中间内容滚动，窄时现有选项可转单列                         |
| 右下消息与导出窗 | 保留既有 body Portal、层级及焦点/点击隔离；调整尺寸和间距，窄/矮窗为消息与主要按钮留出必要空间，不让两者互相遮挡          |

使用逻辑属性、CSS 变量、min()/max()/clamp() 约束宽高与间距，保持稳定可读字号、可达命中区和可见焦点。容器查询服务于组件空间；媒体查询处理视口高度、输入方式、减少动态效果等环境差异。已有实现足够时直接沿用，不为使用新技术而重写。

弹层与消息的具体避让方式在真实工作台上确定，不采纳废弃原型的固定阈值或另建碰撞调度器。保持统一右下消息区、导出窗口不自动关闭，不改消息队列、生命周期或计时。设置继续默认收起并以弹窗打开，入口不重组。

### A6·界面 §7 纸张尺寸可配置

"分页"这个名字本来就只说"要不要分页"，没说"用哪种纸"——纸张尺寸可以是**另一个参数**。

- **归文档所有**：它是交付物的属性。主题里的 `paperSize`（字段本来就在），导出产物带着它（往返恢复），预览与各格式导出用同一尺寸。
- **封闭词表**：**A4 / A3 / B5**，每种纸一套物理尺寸与 96dpi 像素尺寸，定义只有一处（原则 1.7 的同一套做法）。
- **配置入口：设置对话框**——用户最容易认出"纸张"这个概念的地方；那里已有内容宽度与自动换行，加上"纸张大小"一项，并注明它改的是**当前文档**。
- **影响面**：分页预览、HTML 导出的 `@page`、打印 PDF、DOCX 的页面尺寸——只改预览不改导出就是所见非所得，四处一起改。
- **页边距不随纸张自动变**：换纸只改一件事；每种纸给一套**默认**页边距，新建文档时用。
- **不需要数据迁移**：已有文档的 `paperSize` 本来就是 `'A4'`，schema 只是放宽允许值。

已实施：尺寸表只有一处（`engine/src/model/paperSizes.ts`，引擎抽包后自 `src/core/model/` 迁入），预览分页、HTML 导出、打印 PDF、DOCX 与打印宿主框都从文档读；设置对话框里可切 A4 / A3 / B5（改的是当前文档）；组件 `A4PagePreview` 更名为 `PagedPreview`。

### A6·测量层 §1 来历

《测量，不复刻》的原则立起来了，门禁也加上了，但那些"怎么量"散在五个文件里。一次排查（那 6 像素）先后用到过四种量法：读盒子、浏览器排版的替身、探针元素、canvas 墨迹盒——每一种都用对了，但**没有一个地方说得出"应用到底需要哪些版面读数"**。于是 M3（《测量，不复刻》§3.2 的 E1–E3）只能按"评估项"评估，而按项评估 ≠ 按读数评估；真正要回答的是：**哪一条读数、能不能原生给、证据是什么**。

**这一层就是那个地方**：上层的工作在这一层思考、设计、执行。不是"几个通用的函数"——函数是机制，这一层是**课题**：我们要哪些读数、这些读数由谁定。

**为什么在 M3、U7 之前做**：两者都要用到这些读数；不先归一处，就各做一遍，之后再归拢又是一遍。先把**工作内容**（要哪些读数、各自的端口、谁在定）写清，M3 按读数出结论，U7 按端口接线，都不重复。

### A6·测量层 §2 这一层是什么

**一句话**：应用需要的版面读数归一处；读数由谁定（今天浏览器，将来也许是平台或某个库）也在这一层说。

**用词**：叫**版面读数**，不叫"事实"。本仓库里"事实"是位置同步的专名（每份文档一份、存下来的主人，`INV-SYNC-1`）；读数正相反：每次现量、从不存。同一个词会让评审说不清。

**四条性质**：

| 性质                             | 意思                                                                   | 为什么                                                                   |
| -------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **接口按读数组织**               | 上层问"预览视口顶在哪一块"，不问"给我一个矩形"                         | 按机制组织的接口，调用方仍要自己知道机制 ⇒ 那就没有上层                  |
| **两半**                         | 上半纯（端口类型 ＋ 每条"谁在定"）放应用层；下半是浏览器的实现放平台层 | 本仓库的规矩：应用层不碰 DOM，平台层才碰（`check-module-boundaries.ts`） |
| **第一份产物是清单**             | 那张"应用需要哪些版面读数"的表就在这一层                               | M3 缺的正是它；它也是归拢次序的依据                                      |
| **读数是订阅，本层不存**（§2.1） | 端口是函数，调用时现量，不提供"读数快照"                               | 存下来就是拷贝，正是工作台模型要消灭的                                   |

**它不是工具箱**：测量只是它的一半，另一半是"我们要哪些读数、谁在定"。

**纪律已经在文档与门禁里**：原则在 [设计原则](design-principles.md) §1.11 与《测量，不复刻》§2，门禁在 `scripts/check-css-knowledge.ts`——这一层不再重复一遍，同一件事只写一处。

#### A5·测量层 §2.1 读数不存

按本册 A3 的分类规则，版面读数是浏览器（或平台）那位主人的**订阅**，不存。

- **唯一允许的缓存**：一次测量的结果，由观察器明确负责失效（如 `sourceMeasure.ts` 的"被叫醒过才重量"）——缓存与失效写在同一处，失效条件写明。
- **不允许**：上层把读数存进状态、会话或容器。例外只有快照（如"同步关着时预览自己的位置"，单写入点，归会话）——那是快照，不是读数。
- **面板读数的缓存落在哪儿**（U8）：观察器住在平台半边（`core/platform/web/layout/paneObservation.ts`），它缓存那一次测量并由自己的 `ResizeObserver` 负责失效——缓存与失效同处。上层经 `useSyncExternalStore` 订阅，不另存一份。规则把它当参数：窄不窄不进容器的状态，显隐的纯规则（`application/workbench/layout.ts`）收它当入参。

**不变量**（编号沿用工作台模型的序列，定义源在本节）：

| 编号        | 内容                                                                   |
| ----------- | ---------------------------------------------------------------------- |
| `INV-WB-9`  | 版面读数不存 ⇒ 只有观察器负责失效的那一次测量可以缓存 ⇒ 缓存与失效同处 |
| `INV-WB-10` | 上层只经本层端口拿版面读数 ⇒ 不自己量（门禁见 §6 L4）                  |

### A6·测量层 §3 读数清单

**"量法有没有标准"与"浏览器实现了没有"是两问**，还要再分出第三问：**"读数的含义是不是我们的模型"**。含义是我们的、量法是标准的，结论是"标准够用"；三问混成一问会误判。每条的结论见 §7，六条**都不换**。

| #   | id                | 读数                                   | 含义是谁的                          | 量法有没有标准                                | 实现                                                | 今天的做法                                                                                        | 上层在哪问                                      |
| --- | ----------------- | -------------------------------------- | ----------------------------------- | --------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1   | `editor-lines`    | 编辑器的行 ↔ 像素（量、放）            | 标准的（行、像素）                  | **没有** —— textarea 不暴露行盒，规范不承诺   | —                                                   | 浏览器排版的替身 ＋ 读盒子（`sourceMeasure.ts`）                                                  | `viewSync` 的 `measureEditor` / `placeEditor`   |
| 2   | `preview-blocks`  | 预览的块（视口顶在哪一块、某行落在哪） | **我们的**（块 = 带源码行号的元素） | **有**：CSSOM View（读盒子、滚动偏移）        | 有                                                  | 读盒子（`layout/previewBlocks.ts`）⇒ 流式与分页共用一份落位与核对（`usePreviewPlacement.ts`，L3） | `viewSync` 的 `measurePreview` / `alignPreview` |
| 3   | `pane-geometry`   | 面板几何（下限、分隔条、窄屏阈值）     | 我们的（阈值是我们的表达式）        | **有**：CSSOM（计算值）                       | 有                                                  | 探针原语（`layout/lengthProbe.ts`）⇒ 端口实现 `layout/paneReadings.ts`（L2）                      | `App.tsx`                                       |
| 4a  | `print-paper`     | 纸张与打印框（打印）                   | 标准的（毫米）                      | **有**：CSS Paged Media（`@page`、`break-*`） | 打印引擎有                                          | 分页舞台与打印框都写毫米（M2、L2）⇒ 纸张由 `@page` 交给打印引擎                                   | 打印宿主                                        |
| 4b  | `screen-pages`    | 屏幕上的分页                           | 标准的（页）                        | **没有**（Paged Media 只管打印）              | 屏幕上不分页                                        | paged.js（第三方的 Paged Media 补丁）                                                             | `htmlPaginator`                                 |
| 5   | `ink-center`      | 文字的墨迹中心（光学对齐）             | 标准的（字形）                      | **有**：CSS Inline Layout 4 的 `text-box`     | 有（版本记在 `src/index.css:55`），**这一处不适用** | canvas ＋ 基线探针（`textMetrics.ts`）                                                            | `Sidebar.tsx`                                   |
| 6   | `rendered-pixels` | 渲染出来的像素（图片导出）             | 标准的（像素）                      | 网页端**没有**免授权的接口；桌面端由平台给    | 桌面端平台有                                        | 第三次渲染：iframe ＋ paged.js ＋ SVG `foreignObject` 光栅化（`imageCapture.ts`）                 | 导出服务                                        |

**2026-12-19 起常量在代码**：`src/application/layout/readings.ts` 的 `LAYOUT_READINGS_CONTRACT`（七条）是唯一出处；契约 `docs/contracts/layout-readings.json` 降为测试对账基准；本表按 `id` 引用它、只写讨论；单测两侧深相等（编号与 `id` 一一对应）。**维护口径**：本表与 `readings.ts`、`layout-readings.json` 三方对账——"讨论"列可动，`id` 与来源不能动。

归拢前的重复（已由 L2/L3 收掉）：第 2 条曾有两个实现（流式与分页各一份量块与落位，实测逐行相同 153 行、占较小者 75%；另有 `App.tsx:860` 在端口里自己重算块、`:812` 自己读预览的 `scrollTop`）；第 3 条的探针有两个用户（面板下限与窄屏阈值）；第 4a 条是 M2 的漏网之鱼（同一张纸两处换算会漂）。第 1、4b、5、6 条各只有一处实现，归拢不动它们，换不换由 M3 回答。

### A6·测量层 §4 业界与标准怎么做的（可借鉴、可引用）

**没有"测量层"这个现成范式**，但有四个相邻的成熟做法，其中两个直接回答 M3 的问句：

| 先例                                            | 它是什么                                                                                      | 与我们像在哪                                                                      | 差别                                           |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------- |
| **Floating UI**（Popper 的继任者）              | 专门的一层：对外是**域形状的 API**，对内是测量与定位；`autoUpdate` 监听滚动与尺寸、重排后重量 | 形状相同：域形状的接口 ＋ 内部管测量与叫醒——我们的 `usePreviewPlacement` 是同一族 | 它服务一个领域（浮层定位）；我们这一层服务六条 |
| **测量 hook**（`@react-hook/use-measure` 一类） | 因为三条理由才存在：不要在渲染期量、用观察器叫醒、测量结果可能过期                            | 我们的"采样窗口 ＋ 退避"是这个家族的常见做法                                      | 它只给尺寸与位置，不给"读数的含义"             |
| **ProseMirror / CodeMirror 6 / Monaco**         | 文档**就是 DOM**，所以直接给"位置 ↔ 坐标"的映射                                               | 直接回答第 1 条（E3）                                                             | 依赖具体库，不是浏览器标准                     |
| **Figma / Google Docs**                         | 文档正文**不由浏览器排版**，排版引擎是自己的                                                  | 回答"读数从哪来"的最彻底答案                                                      | 最贵                                           |

**Auto Layout / Yoga** 也是同一模式：声明关系、引擎算、你**问它要 frame**——"不自己算，问排版引擎要"在原生侧也是通行做法。

**标准依据**（写进端口的模块头，按读数引用）：CSSOM View（盒子、滚动偏移、`ResizeObserver`）、CSSOM（计算值）、CSS Paged Media（打印分页）、CSS Inline Layout 4（`text-box`）。

**三条结论**：

1. **形状有先例**——域形状的接口 ＋ 内部管测量与叫醒，方向对得上。
2. **第 1 条有现成的候选**——"换成每行都是 DOM 的编辑器"是业界通行的解法；那是**产品决策**，不是"等标准"，由 M3 给证据。
3. **替身站得住**——textarea 的每行几何没有标准，M1 的做法不是权宜之计，不急于换。

**要核实再写进代码**：按仓库规矩不猜 API。`computedStyleMap`（CSS Typed OM）规范里有、浏览器实现不一致；第三方库与平台截图接口的确切名字与可用性，M3 做探针时核。

### A6·测量层 §5 端口形状（草案）

- **按读数组织，按领域分组**：上层只看见读数，看不见探针、替身、观察器。
- **是端口（函数），不是状态对象**：调用时现量（§2.1）。五类读数生命周期各不相同（编辑器每帧、面板随尺寸、纸张近乎常量、墨迹按元素）——一个聚合快照会把它们钉在同一时刻。
- **上半就是端口类型的唯一出处**：`viewSync` 的 `EditorMeasure`、`TruthBlock` 搬到这里，`viewSync` 从这里引用，不另写一份平行类型。

```ts
// src/application/layout/ —— 纯的：端口类型 ＋ 每条"谁在定"（新纯目录，边界脚本明写加一条）

/** **编辑器读数**（第 1 条）⇒ 行 ↔ 像素 ⇒ 量不到返回 null */
export interface EditorReadings {
  measure(): EditorMeasure | null;
  place(line: number, pixel: number): void;
}

/** **预览读数**（第 2 条）⇒ 视口顶在哪一块、把某行放到视口顶 */
export interface PreviewReadings {
  blockAtTop(): TruthBlock | null;
  align(line: number): boolean;
  /** 预览自己的滚动位置 ⇒ 只供"同步关着时"的快照写入点读 */
  scrollTop(): number | null;
}

/** **面板读数**（第 3 条）⇒ 下限、分隔条、窄不窄 */
export interface PaneReadings {
  geometry(): PaneGeometry | null;
  narrow(): boolean | null;
}

// **每条读数今天由谁定** ⇒ 来源的取值见 readings.ts 的 READING_SOURCE_KINDS
// 每条读数的来源见契约 docs/contracts/layout-readings.json ⇒ 设计里不再抄成员清单（同一件事只写一处）
```

- **来源的取值只收有读数在用的**：打印引擎（L2 收回打印框时加）、平台接口（M3 若选平台截图时加）都等到有读数用它的那一步；单测核"每个取值至少一条读数在用"。
- 第 4a、4b、5、6 条的端口在用到它们的步骤里补（L2、M3）；骨架只先定第 1–3 条。
- **不做什么**：不做"通用的测量接口"（`measure(what)` 返回长度、盒子、墨迹盒三种形状——那还是工具箱）。
- **接口贴着标准，不贴着我们的实现**：标准或某个库将来给了编辑器的行几何，接口不该变。

### A6·测量层 §6 归拢次序（L1–L4，由清单给出）

| 步骤   | 做什么                                                                                                                                                                          | 为什么是它                                      | 证据                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------- |
| **L1** | **骨架**：`src/application/layout/` 端口类型（第 1–3 条）＋ 每条"谁在定"；`viewSync` 改从这里引用 `EditorMeasure`、`TruthBlock`；平台半边的目录 `src/core/platform/web/layout/` | M3 与 U7 的输入；不改产品行为                   | 类型检查、边界脚本加一条、全量端到端                                 |
| **L2** | **补第 4a 条、收第 3 条**：打印框写毫米、换算交给浏览器 ⇒ 探针收成一个原语，面板下限与窄屏阈值共用；`App.tsx:402` 改经面板读数                                                  | 两项都小；4a 是 M2 的漏网，同一张纸两处换算会漂 | 端到端：A4 打印框与分页舞台同尺寸；窄屏切换                          |
| **L3** | **收第 2 条**：预览的块与落位，两份实现并成一份，放进平台半边 ⇒ `App.tsx:860`（端口里重算块）、`:812`（读预览 `scrollTop`）改经预览读数                                         | 75% 重复 ⇒ 两份会各自漂 ⇒ U7 要接的正是这个端口 | 实测 153/204 行相同 ⇒ 端到端：流式与 A4 的同步、落位、同步关着时保位 |
| **L4** | **门禁**：上层不许自己实现版面读数                                                                                                                                              | 让这一层有牙齿 ⇒ M3 换来源时上层不动            | 打开时违规数为 0 ⇒ 与 `check-css-knowledge.ts` 同形                  |

**L4 的门禁怎么写才能机械判定**——按目录 ＋ 接口 ＋ 白名单：

- **按目录**：`src/App.tsx`、`src/application/`、`src/presentation/workbench/` 里不得出现 `getBoundingClientRect`、`offsetTop`、`offsetLeft`、`offsetWidth`、`offsetHeight`，不得读编辑器或预览容器的 `scrollTop`。
- **白名单**：组件给**自己的**浮层定位不是版面读数（`ExportTargetStrip`、`WorkbenchToolbar`、`ResizablePanes`）——它们本就不在上面的目录里；若将来进来，逐条登记。
- 打开时违规数为 0（L2、L3 已把 App 那三处收回）。

**落定要点**（L1–L4 与 U8 实施后的现状；过程记录与验证流水已删）：

- **L1**：`src/application/layout/readings.ts` 落地——端口 `EditorReadings`、`PreviewReadings`、`PaneReadings`，登记 `READING_SOURCES`（七条读数，4a/4b 分开）；`viewSync` 删掉自带的 `TruthBlock` 改引测量层的 `PreviewBlock`；`EditorHandle` 改为 `EditorReadings` 的别名（形状只在测量层写一处）；`src/application/layout/` 登记为纯目录（同层可互引、同步层可引它，反向与其他层不行）。与草案的偏差：`EditorMeasure` 仍留 `viewSync`——它带 `chapter`，章节由大纲派生，不是版面读数（测量层给的是 `EditorReading`：行、行内偏移、中心行；中心行到章节仍是 `viewSync` 的端口胶水）；编辑器读数的实现住在编辑器组件里（替身要由 React 渲染）；来源取值只收有读数在用的，现为 7 个。
- **L2**：平台半边 `src/core/platform/web/layout/` 建起——`lengthProbe.ts`（探针原语：表达式写进零高子元素的 `inline-size`、读盒子宽度、常驻复用、读不到返回 null）与 `paneReadings.ts`（下限、分隔条、阈值共用一个探针；窄不窄比的是工作台盒子与阈值，两个数都是浏览器给的）；App 窄屏判定改经 `createPaneReadings`，量不到时保持上一次的值；打印框 `printFrameStyle` 写纸张毫米，`paperPixels` 删除；契约来源 `own-conversion` → `browser-print`。舞台宽度提为 `paginationStageStyle`，舞台与打印宿主都取 `paperCssSize`——"同一张纸两处"改成构造上不可漂。
- **L3**：块的读数搬到 `core/platform/web/layout/previewBlocks.ts`；流式与分页两份逐行相同的落位与核对并成一份 `components/preview/usePreviewPlacement.ts`（两种预览只差"内容节点何时挂上"，由 `contentKey` 表达）；预览把手改为测量层的 `PreviewReadings`（`blockAtTop`、`align`、`scrollTop`、`placePixel`），删掉 `ScrollHandle`；App 的 `measurePreview`、`rememberPreviewScroll`、`alignPreview` 改经端口。偏差：端口加了 `placePixel`——"同步关着时预览自己的位置"那份快照要原样放回，它也是预览一侧的放置，写进端口、注明只供快照还原。
- **L4**：门禁 `scripts/check-layout-readings.ts`（与 `check-css-knowledge.ts` 同形：遍历 `src`、逐文件查、例外逐条登记且必须写为什么），接进 `lint`（`bun run check:layout-readings`），随 `check:sync` 跑；管辖 `src/App.tsx`、`src/application/`、`src/presentation/workbench/`（测量层的平台半边与各组件不在内）。规则比上表写的宽：实际不许的是读盒子（含 `getClientRects`）、`offset*`、`client*`、`scroll*` 的属性读写、按坐标找元素（`elementFromPoint` 一类）——只靠 `scrollTop` 一项，`scrollLeft`、`clientHeight` 就能从侧门进来。**名单两张**：DOM 方法（读盒子 `getBoundingClientRect`/`getClientRects`/`getBoxQuads`、读计算样式 `getComputedStyle`、写滚动 `scrollTo`/`scrollBy`/`scrollIntoView`、按坐标找元素）怎么出现都不许（调用、取引用、字符串都算）；DOM 版面属性（`offset*` 含 `offsetParent`、`client*`、`scroll*` 含 `scrollX/Y`、视口 `inner*/outer*`、`visualViewport`、`devicePixelRatio`、观察器条目里的盒子）读、写、解构、`el['…']` 都不许，只放过调用形。"端口的方法调用不算"的根据：这些名字在 DOM 里只是属性、从不被调用，`x.scrollTop()` 只能是端口；`scrollTo` 在 DOM 里本来就是方法，不享受放过——**端口的方法不许与 DOM 方法同名**（单测从 `readings.ts` 取端口方法名逐个核；将来端口要"放到某处"就叫 `place…`，不叫 `scrollTo`）。仍查不到的（写明，不假装）：拼出来的名字、经别名传进来的函数、`matchMedia`（那是断点知识，归 `check-css-knowledge` 的话题）——靠审查。编辑器端口加 `scrollLeft()`、`placeScrollLeft(left)`；会话快照字段 `EditorPosition.scrollLeft` 改名 `editorScrollLeft`（与 `previewScrollTop` 同形；会话只在内存里，没有存储格式要迁）。
- **U8**：第 3 条（面板几何）的读数缓存落平台半边观察器 `core/platform/web/layout/paneObservation.ts`——它缓存那一次测量、由自己的 `ResizeObserver` 负责失效（缓存与失效同处）；App 经 `useSyncExternalStore` 订阅，不再把"窄不窄"与面板几何存进自己的状态；显隐的纯规则（`application/workbench/layout.ts`）把"窄不窄"当**参数**收（容器里没有读数）；`layout.toggled` 操作带着当次的那一个读数——操作是一次事件的记述，不是存起来的读数。

### A6·测量层 §7 M3 建在这一层上（结论）

《测量，不复刻》§3.2 的 E1–E3 是**评估项**，在这一层变成**逐条读数的结论**。每条三问：含义是谁的、量法有没有标准、实现可不可用；外加：有没有可引用的第三方成果。

**M3 的结论（2026-12-08）：六条都不换**，来源写死在契约里：

| 读数                | 原 E 项 | 结论                                                 | 证据（平台、读数、依据）                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | ------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 编辑器的行 ↔ 像素 | E3      | **维持替身（M1）**                                   | 参照《CM6 与 Vim 可行性与成本》重评：换编辑器是**独立产品决策**（不应顺带塞进导出或 Tauri 迁移；不要求当前立刻替换 textarea）。其八条事实（IME、撤销与历史协调、Vim 跨 Tab、包体…）仍无答案，该文档明说未装 CM6/Vim、未跑样例——**版面读数不是阻塞项**                                                                                                                                                                                                       |
| 2 预览的块          | —       | **标准够用，不换**                                   | 无需探针：含义是我们的（块 ＝ 带源码行号的元素）、量法是 CSSOM View                                                                                                                                                                                                                                                                                                                                                                                         |
| 3 面板几何          | —       | **标准够用，不换**                                   | 无需探针：CSSOM 计算值 ＋ 探针把表达式交给浏览器                                                                                                                                                                                                                                                                                                                                                                                                            |
| 4a 打印             | E1      | **维持现做法**（paged.js 预分页 → 逐页交给打印引擎） | **Windows 已经是原生打印**——`ICoreWebView2_7::PrintToPdf`，静默、无面板（`src-tauri/src/print_com.rs`）；**macOS 没有静默打印**（`platform.rs:33` 的 `IS_AVAILABLE` 只在 Windows 为真）。而"引擎原生分页"与 4b 冲突：屏幕与 PDF 必须同一份分页（《测量，不复刻》§3.2 E1：两次必须一致），引擎的分页与 paged.js 的不会一致                                                                                                                                   |
| 4b 屏幕分页         | —       | **保留 paged.js**                                    | 无需探针：屏幕上没有分页标准，不在它上面叠我们自己的推导，跟踪标准即可                                                                                                                                                                                                                                                                                                                                                                                      |
| 5 墨迹中心          | —       | **维持 canvas 墨迹盒**                               | **本机实测**（Playwright 自带 Chromium 156，标题"第一部分 总体规定"，12px）：`text-box: trim-both cap alphabetic` 的盒高 **8.45px**，而 CJK 墨迹约 **10.9px**——墨迹**高出盒子 1.22px**、低于盒子 1.25px；**把 `overflow` 改成 `visible` 再量，读数不变**（不是裁剪造成的，是盒子装不下字形）；`trim-both text alphabetic` 盒高 12px、下沿仍超 1.25px，也不行；**`ideographic` 不被支持**（计算值回落成 `cap alphabetic`，机制级证据）——**本机没有可用的边** |
| 6 渲染出来的像素    | E2      | **维持第三次渲染**                                   | 平台截图给的是"**屏幕上那一页**"，而 `imageCapture.ts` 的 `INV-IMG-1` 要求"图片与 PDF 取**同一份分页结果**、不重新分页"——换平台截图就破了那条不变量；平台接口名见仓库（`CapturePreviewAsync` / `takeSnapshot`），**"能否限定到一页的区域"本机未实测**（无 Windows；macOS 的 WKWebView 无法自动驱动）                                                                                                                                                        |

- **第 5 条的旧结论被细化**：仓库记的是"cap 边会切 CJK 字形顶部、ideographic 边没生效"（`src/index.css:54-60`）；现在有了机制与读数——盒子装不下字形，与裁剪方式无关。若将来浏览器支持 `ideographic`（盒高按 CJK 的 em 框），可重评。
- **六条都不换** ⇒ 契约里的 `source` 一个都不改 ⇒ 这一层的来源就此写定 ⇒ U7 在一个稳的底上做。
- **结论落在这一层**：与实现同处 ⇒ 换来源时上层一行不动。

### A6·测量层 §8 U7 建在这一层上

U7 要把位置同步引擎改从会话读当前文档、把章节出口换成"当前章节"，它接的正是第 1、2 条的端口。L1、L3 之后 `viewSync` 的端口实现直接取本层的 `EditorReadings`、`PreviewReadings`，`App.tsx` 不再写 `measurePreview`、`alignPreview` 的胶水——U7 只做"谁存"那一件事，不在 U7 里再碰"怎么量"。顺序：L1 → L2 → L3 → L4 → M3 → U7（M3 是评估、不改产品代码；若要提前，U7 可与 M3 交错，但都排在 L4 之后）。

**U7 实施（2026-12-08）压一句**：分三步——U7a 文档列表归容器（App 的 `documents` state 与 `setDocuments` 消失，列表改派生 `application/workspace/documentList.ts`，写入走容器的四个库操作；容器"库"放每份文档**当前那一份**，为的是存盘失败时草稿不丢，由 `workbench-tabs.spec.ts` "关掉不丢、重新打开还在"钉住）、U7b 章节与公式模式改派生（章节出口从 `onChapterChanged` 事件换成 `currentChapter` 读数 ＋ `subscribeChapter` 信号，`tabHeadings` 删除，`mathMode` 改为 `doc.options.mathMode` 的派生）、U7c 引擎从会话读当前文档（`currentDocIdRef` 与 `currentDocument` 镜像 ref 消失）；已知未达成项：`setDocuments` 与 `sessions.update` 仍成对写入（会话一份编辑状态、库一份文档记录）——要成对消失就得让库只存"存住了的那一份"，而那正是内容丢失的那一条。

### A6·测量层 §9 不做什么

- **不重做浏览器**：这一层问浏览器要读数，不复刻它的规则。
- **不改位置同步的事实、门限、准入**：这里改的是"读数从哪儿来"，不是"位置怎么同步"。
- **不把测量做成通用框架**：七条读数的原语各不相同，硬抽象会变成工具箱。
- **不存读数**（§2.1）。
- **不写没核过的 API 名**：方向性结论可以写，API 名字要核过再写。

### A6·测量层 §10 三视图显隐与内容宽度（2026-12-20 自总体设计 V0.2.11 §4.5.6a 迁入）

总体设计 V0.2.11 §4.5.6a（行 534–559）随 1.0.0 清理移出主树后，这组布局事实落在本节。分工互指：工作台界面约束的表述与窄屏断点数值（728px 取自 `paneSplit.ts` 既有下限）在本册「A5·界面 §6」，不另写一份；本节收弹窗机制与布局事实本身。

规则（原 §4.5.6a 现行条目）：

1. **"视图与布局"弹窗**：原生 `dialog`/`showModal` 打开，焦点管理齐全，Esc 与点遮罩关闭，关闭后焦点还原。
2. **三视图七种非空组合**；**最后一个视图不可隐藏**。
3. **窄屏一次一个内容视图**：整个工作台放不下两个面板时只显示一个内容视图，显示哪一个跟随焦点（断点数值与既有下限见本册「A5·界面 §6」）。
4. **偏好存本地、不写入文档**：视图显隐、分隔比例、两个最大宽度、同步开关都存本地偏好，不写进文档文件。
5. **内容最大宽度 max-width 默认 1024px**，可设正整数或"不限制"；非法值校验后保留原值。
6. **宽度只控工作台视图**：上述最大宽度不覆盖 A4 纸宽与导出 HTML 的主题宽度。

### A6·外框 §0 来历（一句话）

用户在 Windows 上看到应用顶部的系统标题栏与整体界面割裂；查过之后有一件很硬的事实：**Tauri v2 没有 Windows 标题栏取色与改色的接口**（原生标题栏的颜色由 DWM 与系统主题决定，改不了）——"让外框和应用一致"在保留原生标题栏的前提下做不到，只能换掉它。它牵三处：**窗口本身**（原生那侧怎么设）、**页面**（顶栏怎么当标题栏）、**权限**（自绘按钮要放行哪些能力）；三处各写一遍就是三个答案，那个模式（自绘 / 覆盖 / 原生）只有一处判，两边都从那一处取。

### A6·外框 §2 这一层是什么

**一句话**：窗口外框的形状由原生侧一处决定；页面只读结果，照着画。

- **分两半**：原生那半改窗口（边框、阴影、标题栏样式）；页面那半画顶栏（拖拽区、三个按钮、给系统红绿灯留位）。
- **两边之间只传一个词**：`custom` / `overlay` / `native`——三个词封闭，两边用同一个词。
- **它在平台层**：原生 SDK 只留在 `src/platform/tauri/`，界面层只碰平台层导出的函数（`check-module-boundaries.ts`）。

#### A5·外框 §2.1 不变量

编号沿用仓库既有序列的写法，代码里按编号引用：

| 编号           | 内容                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------ |
| `INV-CHROME-1` | 窗口外框的形状由原生侧一处决定 ⇒ 页面只读结果 ⇒ 页面不复制平台规则                         |
| `INV-CHROME-2` | 三种模式各对应一份界面画法 ⇒ 那份画法是纯的 ⇒ 单测不用碰原生                               |
| `INV-CHROME-3` | 覆盖式下系统红绿灯还在 ⇒ 页面给它留位、不画自己的按钮；但拖拽区仍由页面给                  |
| `INV-CHROME-4` | 自绘时那三个窗口按钮由页面给 ⇒ 相应权限在能力清单里放行 ⇒ 清单里不放文件系统与对话框       |
| `INV-CHROME-5` | 窗口用哪套样式由**配置**说了算 ⇒ 两套 class 都写在按钮上 ⇒ 按钮自己不判 ⇒ 写错的值按默认走 |

### A6·外框 §3 平台策略

**一处判断，两处消费**：`src-tauri/src/chrome.rs` 的 `mode()`——改窗口与报给页面的是同一个答案。

| 平台    | 模式      | 窗口怎么设                              | 为什么                                                                                                                                                                                 |
| ------- | --------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows | `custom`  | `decorations = false`、`shadow = false` | **发布目标是 Windows** ⇒ 去掉系统标题栏 ⇒ 顶栏自己就是标题栏 ⇒ 边缘缩放由 tauri-runtime-wry 原生处理（PR #9862 起）；`shadow = false` 是为了去掉无边框窗口在 Win11 上那条 **1px 白边** |
| macOS   | `overlay` | `titleBarStyle = Overlay`、标题置空     | **红绿灯是 macOS 的惯用 affordance** ⇒ 换掉它反而是倒退 ⇒ 标题栏压在内容上 ⇒ 顶栏左侧给它留位；`Overlay` 下系统不提供拖拽 ⇒ 拖拽区仍由页面给                                           |
| Linux   | `native`  | 不动                                    | **GTK 下无边框窗口八个方向都不能边缘缩放**（tauri#16266）⇒ 那个代价比"外框不一致"更大                                                                                                  |

**为什么不给 Linux 也自绘**：缩放比外框更要紧；何况发布目标是 Windows——macOS/Linux 上有"只在那个平台才有的东西"也不合本仓库的规矩。

#### A5·外框 §3.1 为什么不用平台配置文件

Tauri 支持 `tauri.windows.conf.json` / `tauri.macos.conf.json`，看着正是这件事该用的地方。但它的合并走 `json_patch::merge`（RFC 7386），**数组整体替换**——用它就得把窗口定义（宽高、标题、最小尺寸……）复制一份，那就是"一个事实两处存放"，与[设计原则](design-principles.md) §1.1 冲突。所以决定放 Rust：**一处判断，配置不动，窗口定义不动**。

#### A5·外框 §3.2 窗口出生时就是那个样子（2026-12-18 改）

- 原先由 `tauri.conf.json` 建出带系统标题栏的主窗口，到 `setup` 里才 `set_decorations(false)`——中间读配置、起日志那一段窗口已经显示着，Windows 上启动时**先看到系统标题栏、再看到它消失**。
- 现在配置里的主窗口只是**模板**（`"create": false`），`setup` 里由 `chrome::build_main_window` 照它建；外框设置挂在建窗口那一步上（`decorations`、`shadow`、macOS 的 `title_bar_style`）——窗口出生时就是那个样子。窗口定义仍只在配置里一处（宽高、标题、最小尺寸、底色都照模板），§3.1 的理由不变。**模板不能被 Tauri 自己再建一次**，否则同名的第二个窗口建不出来——`chrome.rs` 的单测钉住 `create: false` 与 label。
- **外框答案在页面脚本之前就到**：同一步挂一条初始化脚本，`window.__MARKFLOW_WINDOW_CHROME__ = {mode, style}`（只读、冻结）；页面 `readInjectedWindowChrome()` 同步读，第一次渲染就按它画——窗口按钮不再晚一拍跳出来。只挂主文档：预览的 iframe 里没有，浏览器里也没有——那时退回异步的 `get_platform_info`，两处报的是同一个 `mode()` 与 `effective_style()`。初始化脚本由 WebView 在文档创建时执行，不走页面的 `script-src`，CSP 不用动。

#### A5·外框 §3.3 失败怎么办

- 带外框设置的那次建不出来 ⇒ `tracing::warn!`，照模板原样再建一次，窗口保留系统外框，告诉页面是 `native`——**应用照常起**。
- 原样那次也建不出来 ⇒ 应用本来就起不来，交给 `setup` 报错。
- 理由：外框不对是难看，不是不能用；启动失败是更糟的结果。
- 页面读不到模式 ⇒ 退到 `native`，不画自己的按钮；失败同样有日志（`readWindowChromeMode`）。

### A6·外框 §4 页面那一侧

**平台层算，界面层照做**：`chromeLayout(mode)` 是纯函数，答三个问题——

| 问题               | `custom` | `overlay` | `native` |
| ------------------ | -------- | --------- | -------- |
| 顶栏是拖拽区吗     | 是       | 是        | 否       |
| 画那三个按钮吗     | 是       | 否        | 否       |
| 左侧给红绿灯留位吗 | 否       | 是        | 否       |

- **拖拽用手写，不挂 `data-tauri-drag-region`**：那个属性**只对直接挂载的元素生效**、子元素要逐个挂（官方文档明写）；顶栏里交互元素很多，手写一条守卫更省事，顺带做双击最大化。**守卫命中交互元素就放手**——顶栏里那堆按钮不能被拖拽吃掉。
- **那三个按钮**（最小化 / 最大化-还原 / 关闭）贴着窗口右上角（抵掉顶栏自己的右内边距），跟系统那三个一个位置。最大化图标跟着窗口状态走，状态从窗口自己那儿问，页面不自己记一份。按钮带着 `mf-button` 状态契约（`check-interface-buttons.ts`），颜色走角色类，不直写 `teal-N`（`check-interface-palette.ts`）。

#### A5·外框 §4.2 两套样式：**配置说了算**

**形状与样子是两件事**：形状（自绘 / 覆盖 / 原生）由平台决定，样子（哪一套配色）由配置决定，两个字段分开。

| `conf/markflow.toml` 的 `[window] style` | 按钮                                             | 那条浅灰边框                                     |
| ---------------------------------------- | ------------------------------------------------ | ------------------------------------------------ |
| `app`（**默认**）                        | **应用自己的角色色**（teal 墨）                  | **画**（无边框的窗口"浮着"，加一条边就稳了）     |
| `windows`                                | Windows 惯例（透明底、悬停变灰、关闭键悬停变红） | **也画**（那条边是**窗体**的一部分，与配色无关） |

- **两套 class 都写在按钮上**，选哪一套是上面那个决定，按钮自己不判（`INV-CHROME-5`）。
- **改了要重启**：配置是启动时读的（同其余各段）。
- **写错的值按 `app` 走**：那是"配置写错了"，不是"没有第三种样式"（`config.rs` 的 `effective_style`）。
- **原生那侧不解释样式**：怎么画由页面决定，解释是一处职责（同 `ExportConfig::effective_root` 的口径）。
- **它读得到那份配置**：`tauri dev` 的当前目录是 `src-tauri/`，仓库根那份 `conf/` 一开始读不到（`config_source=missing`）。开发期的根改成**"有 `conf/` 的那一层祖先"**——配置与日志都落在仓库根，与运行期配置契约 §2 对上。

#### A5·外框 §4.3 那条浅灰边框怎么画

- **浮在上层的一圈**：`pointer-events-none` 的 `absolute inset-0` 边框，**不吃布局**——版面读数一个字不变（测量层 §5）。
- **带圆角**：窗体看着才是个"窗体"；圆角大小对着 Win11 那一档（`rounded-lg`，8px）。
- **两像素**：一像素那条在深色顶栏上几乎看不见、圆角读不出来，加粗才读得出（2026-12-17 真机看出来的）。
- **只与应用自己画外框时有关**：系统画外框的那边（Linux）不重复画；**与样式配置无关**，哪套配色都要有这条边。
- 颜色走中性那一档：浅色下 `neutral-400/70`，深色下 `neutral-300/50`——顶边压在深色顶栏上对比更低，颜色要够亮，两边一样读得出。

### A6·外框 §5 权限

自绘按钮要动窗口，那几条能力得放行；能力清单是**放行面**，改它就得说清理由。

| 权限                                | 为什么               |
| ----------------------------------- | -------------------- |
| `core:window:allow-start-dragging`  | 顶栏拖拽             |
| `core:window:allow-minimize`        | 最小化               |
| `core:window:allow-toggle-maximize` | 最大化 / 还原        |
| `core:window:allow-close`           | 关闭                 |
| `core:window:allow-is-maximized`    | 最大化图标跟着状态走 |

- **仍然不放行**：`fs:`、`dialog:`、`http:`、`core:default`——页面自己碰不到文件、对话框与远端（`tests/unit/tauri-capability.test.ts` 钉住这份清单）。
- **隔离前提不动**：ACL 不是本仓库的隔离层，来源守卫才是（`scripts/check-native-isolation.ts`）；窗口控制不碰文件与授权。

### A6·外框 §6 已知代价

- **失去**：原生阴影与 Win11 圆角（`shadow = false` 的代价）；右上角系统菜单（Alt+Space 无效）；任务栏缩略图上的原生标题；Win11 悬停最大化按钮的 Snap Layouts 飞出。
- **保留**：拖动、双击最大化、三键、**边缘缩放**、拖放文件进窗口。
- **回退**：把 `chrome::shape` 改成原样返回——一处回退，配置与页面都不动。

### A6·外框 §7 验收

**自动**：`bun run check:sync`（类型、排版、门、单测、构建、端到端）与 `bun run check:rust`（格式、测试、clippy 两套特性）。

**§7.1 机器已验**（2026-12-17，Windows 11 真机，经 WebView2 远程调试口读几何与状态）：无系统标题栏（顶栏盒子在窗口 `(0,0)`）；三键贴窗口右上角（各 44×52，最后一个右边缘 = 窗口右边缘）；最大化/还原与关闭正常；双击顶栏 = 最大化（`mousedown` 的 `detail === 2`）；网页端视觉清单新增 `top-bar-1280-default`（无窗口按钮）；拖拽与按钮的原生调用没有报失败（能力清单放行了那几条，日志无对应失败条目）。

**§7.2 还要人跑的（未决，保留为待办行）**——桌面外壳不在端到端覆盖内（e2e 跑在浏览器里），自动化环境里合成的鼠标事件进不了 WebView2 的输入面，系统那条拖动循环与缩放带没法由脚本驱动；顶栏拖动走的正是官方那套 `startDragging()`（与 `data-tauri-drag-region` 同一个原生命令），机制本身没有另发明：

1. 顶栏空白处按住拖动 ⇒ 窗口跟着动，顶栏里的按钮**仍可点**。
2. **拖窗口边缘 ⇒ 仍能缩放**（无边框窗口的关键回归点）。
3. 拖文件进窗口 ⇒ 仍能授权落文档。
4. 打印与导出预览 ⇒ 顶栏**不出现**在产物里（header 已带 `no-print`）。

### A6·启动 §1 来历与启动链

桌面版量到的数：加载数据 **104 ms（热）/ 921 ms（冷）**；先是"正在初始化"那一屏，然后才是主界面；开发服务器那一轮更慢。一次启动经过这几步（时刻都从页面导航算起）：

| 段             | 到这一刻为止发生了什么                                                        |
| -------------- | ----------------------------------------------------------------------------- |
| `script`       | 主入口的第一个模块开始执行 ⇒ 之前是 WebView 起来、取回并解析脚本              |
| `modules`      | `main.tsx` 静态导入的模块全部执行完 ⇒ 这一段是模块求值（主包约 1.9 MB）       |
| `first_commit` | React 第一次提交 ⇒ 屏幕上是"正在初始化"                                       |
| `db_open`      | 存储打开 ⇒ IndexedDB 开库、数一次、看一眼 localStorage                        |
| `read`         | 文档集合读出来（`getAll`）⇒ 资产是 base64 内联在记录里 ⇒ 图片多时这一段跟着长 |
| `checked`      | 每条记录过一遍 zod 校验                                                       |
| `main_ui`      | 启动结束 ⇒ 有文档可显示（或加载结束：空库、出错）的那次提交                   |

冷热差八百多毫秒，但**一个总数说不出差在哪一段**——所以第一步是打点，后面几步按数据决定。

### A6·启动 §2 打点

**一条事件**：启动结束时报一次 `startup_timing`，原生侧把它记进同一份日志，一段一个字段。

```
event=web_event … page_event=startup_timing ms_script=… ms_modules=… ms_first_commit=… ms_db_open=… ms_read=… ms_checked=… ms_main_ui=… documents=7 bytes=524288
```

- **时刻是从导航起的整毫秒**：相减就是每段耗时；没走到的段不带（不写成 0）。
- **`documents` 与 `bytes`**：文档个数，正文字符数加资产字节数——足够看出"是不是图片撑大的"；**不带标题、正文、路径**。
- **不借用 `source`**：那个字段是"定位串"，塞计时会把两种东西混进一个字段。事件种类与字段都是封闭的，原生侧（`src-tauri/src/logging/web.rs`）与页面侧（`src/application/messages.ts`）**一起改**。
- **只跟这一种事件走**：别的事件带 `timings` 或 `documents` 整条拒收；`startup_timing` 不带 `timings` 也拒收。
- **同一组时刻进 DevTools**：`performance.mark('markflow:startup:<段>')`，相邻两段一条 `performance.measure`，Performance 面板里直接看得到。
- **钟是最早执行的应用模块**：`main.tsx` 第一个导入 `src/platform/web/startupTiming.ts`，它只依赖类型，一执行就记 `script`。
- **每段只记第一次、只报一次**：之后的 `load()` 不是启动，不覆盖。
- **`main_ui` 量的是提交**，不是像素上屏——两者差一帧左右。

钉住：`tests/unit/startup-timing.test.ts`、原生侧 `logging::web::tests::startup_timings_*`、开发服务器那份日志 `tests/unit/dev-log.test.ts`。

### A6·启动 §3 公式运行时按需取

已做：MathJax 不再用阻塞的 `<script>` 进页面。桌面版量不出差别；网页版是关键路径上的一次网络请求。

### A6·启动 §4 提早读

读库不必等 React——原先要等第一次提交之后的 effect 才开始，开库、读出、校验与模块求值、第一次渲染串着走。

- **主入口的第二个导入开始读**：`src/platform/web/beginStartupRead.ts`，导入即调 `beginStartupRead()`，紧跟在钟后面。
- **一个槽、只给一次**：`src/platform/web/startupRead.ts`——`loadDocuments()` 第一次来取就拿走它，之后照常读仓库；启动时那份结果不会被当成后来的读。
- **槽本身没有副作用**：单测或别的导入者导入它不会去读库；副作用单独一个文件——因为"在其余导入求值之前执行一行"只能靠导入次序。
- **开库在第一个 `await` 之前发出**：模块图的求值是一整段同步，中间不跑微任务；若 `load()` 先 `await` 写入队列，`indexedDB.open` 要等所有模块求值完才发，提早就白提早了。所以 `load()` 先发起开库再等写入，**读集合仍排在已有写入之后**。
- **失败走原路**：提早那次读被拒绝，取走它的启动流程拿到同一个拒绝，照旧报 `storage-unreadable`；没人取之前不算未处理的拒绝。
- **不做动态导入 App**：那样第一帧更早，但主包要拆、错误边界的"起不来"判定要跟着改——收益等打点数据说话。

钉住：`tests/unit/startup-read.test.ts`（只给一次、导入槽不读库、拒绝的去向、开库在第一个 `await` 之前）。

### A6·启动 §5 骨架与共用外框条

原先"正在初始化"是深色底上左上角一行字，主界面出来时版面从一行字跳成满屏控件。还有一处是缺陷：自绘外框之后系统标题栏没了，拖动与三个窗口按钮只在顶栏里，而顶栏只在**有文档**时画——"正在初始化"与"没有打开文件"那两屏**拖不动、关不掉**。

- **外框条从顶栏抽出来**：`src/components/header/FrameBar.tsx`——`FrameBar`（拖动、双击最大化/还原、三个窗口按钮）、`FrameBrand`（品牌）、`FrameEdge`（四周那条边）；顶栏、加载屏、"没有打开文件"三屏共用。
- **DOM 与抽之前一字不差**：同一个 `<header data-top-bar>`、同一串 class，视觉面与端到端照旧定位；那两屏各自也只有这一条，同一时刻屏幕上只有一个 `data-top-bar`。
- **形状照旧只读 `chrome`**：三屏读的是 App 里同一份 `useWindowChromeLayout()`，不自己探测平台（`INV-CHROME-1`）。
- **骨架**：按保存的分栏比例（`readSplitPreference`）画两栏，各一条与编辑器、预览同高同色的空工具条，底下一行空状态栏；"正在初始化"缩成左栏里一行 `role="status"`，骨架容器 `aria-busy`。
- **骨架只是近似**：不画侧栏，主界面开着侧栏时分隔线会挪一点——比例按主界面的约束再算一遍不值得。
- **外框条第一帧就是对的形状**：原生侧建窗口时注入外框模式，见本册「A5·启动 §7」。

钉住：`tests/unit/workbench-empty.test.ts`（两屏都有外框条与窗口按钮、骨架按比例、拖动与双击、原生外框不画按钮）。

### A6·启动 §6 深色底

默认深色且不落盘（`preferences.ts` 的 `dark: true`），每次启动都是深色；启动时先白一下再变深是多余的。白底来自两处：

- **WebView 还没画页面时**：窗口与 WebView 的默认底色是白的——`src-tauri/tauri.conf.json` 主窗口加 `"backgroundColor": "#0a0a0a"`。
- **页面到了、样式表还没到时**：`index.html` 里内联一条 `html { background: var(--mf-app-bg, #0a0a0a) }`——开发服务器那一轮样式由脚本注入，这一段更长。
- **只设 `html`、走同一个变量**：内联那条不在层里，优先于 `src/index.css` 里 `@layer base` 的那条；写死颜色会把浅色模式的底也盖住——用变量，变量还没有时取深色，切到浅色时照样跟着 `--mf-app-bg` 走。不碰 `body`：它的底色由类名给，圆角处露出的颜色不变。
- **CSP 允许**：`style-src 'self' 'unsafe-inline'`，正式与开发两份都有。
- **三处同一个值**：主窗口、首帧、`--mf-app-bg`——`tests/unit/startup-background.test.ts` 钉住它们相等。

### A6·启动 §7 主窗口出生时就是自绘外框

前四步之后桌面上还有一处闪动：主窗口先带着 Windows 系统标题栏出来，原生侧 `setup` 里才把它去掉；外框条的窗口按钮又要等一次异步读才出现。

- **配置里的主窗口改成模板**：`"create": false`，`setup` 里照它建，`decorations`、`shadow` 在建之前就定了，不再先建后改（本册「A5·外框 §3.2」）。
- **外框模式随窗口一起到**：初始化脚本挂一份只读的 `{mode, style}`，`useWindowChromeLayout` 的初值就是它——骨架、"没有打开文件"、主界面三屏第一帧就有拖动与窗口按钮；没有那一份时才走原来的异步读。
- **不是"藏到准备好才显示"**：窗口在原生侧读完配置、起完日志后才建，那几毫秒里本来就没有可看的东西；建出来之后照常马上显示，页面加载那段仍看得到骨架。

钉住：`src-tauri/src/chrome.rs`（注入脚本的样子、配置里的主窗口只是模板）、`tests/unit/window-chrome.test.ts`（同步读、浏览器里没有、不认识的值不认）、`tests/unit/window-chrome-layout.test.ts`（有注入时第一帧就是自绘且不问原生、没有时照旧问）。

### A6·启动 §8 不做的与以后再看的

- **图片拆到单独的存储**（数据库升到 v2 并迁移）：只有 `read` 段确实被资产撑大才值得，等数据。
- **不做**：窗口准备好之前藏起来（冷启动时用户看到的是"什么都没有"）；上一份文档的 localStorage 快照（第二个真相来源）。

### A6·摆放 契约：预览摆放位置（INV-PREVIEW）

职责：预览放在哪——放不放、谁来放、读者滚了算谁的，一份事实。状态：**现行规则**。契约 JSON 骨架在 `docs/design/contracts/preview-placement.json`（与正文同目录），供 `check:contracts` 门禁校验强制点。

范围与边界：

- 管：预览放在哪——放不放、谁来放、读者滚了算谁的。
- 不管：只管**位置**——渲染与分页在 `paginated-pages.json`，同步滚动在 `layout-readings.json`。

规则清单（三列同构）：

| 编号            | 规则                                                        | 强制点                                                                                |
| --------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `INV-PREVIEW-1` | **排版变了 ⇒ 按事实给的那一行放回** ⇒ 预览自己放自己        | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-2` | **事实给不出那一行 ⇒ 不放** ⇒ 同步关着时预览待在自己的地方  | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-3` | **内容变了 ⇒ 不放** ⇒ 那一行已经不是那一行 ⇒ 由事实重新对齐 | `tests/unit/preview-restoration.test.ts`                                              |
| `INV-PREVIEW-4` | **产物还没到（内容身份为空）⇒ 那不是内容变了** ⇒ 放得回去   | `tests/unit/preview-restoration.test.ts`                                              |
| `INV-PREVIEW-5` | **读者动了视口 ⇒ 收手** ⇒ 不跟他抢                          | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-6` | **浏览器锚定的补偿 ⇒ 不算读者动** ⇒ 与内容同向且不超过它    | `tests/unit/preview-restoration.test.ts`                                              |
| `INV-PREVIEW-7` | **漂了 ⇒ 再放一次**                                         | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-8` | **没放过 ⇒ 不再核对**                                       | `tests/unit/preview-restoration.test.ts`                                              |

补充：契约版本 `1`。规则正文唯一出处为本册契约表。

### A6·缓存 契约：预览缓存与失效（INV-PCACHE）

职责：预览的缓存——什么时候重算、什么时候不算，一份事实。状态：**现行规则**。契约 JSON 骨架在 `docs/design/contracts/preview-cache.json`，供 `check:contracts` 门禁校验强制点。

范围与边界：

- 管：预览的缓存——什么时候重算、什么时候不算。
- 不管：只管**缓存身份与失效**——分页产物在 `paginated-pages.json`，预览位置在 `preview-placement.json`。

规则清单（三列同构）：

| 编号           | 规则                                                       | 强制点                                                                                                                          |
| -------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `INV-PCACHE-1` | **缓存的身份 ⇒ 文档 ＋ 模式 ＋ Markdown 哈希 ＋ 配置版本** | `tests/unit/preview-activation.test.ts`, `tests/unit/tasks-preview-identity.test.ts`, `tests/unit/memory-preview-cache.test.ts` |
| `INV-PCACHE-2` | **内容变了 ⇒ 缓存失效**                                    | `tests/unit/preview-activation.test.ts`, `tests/unit/tasks-preview-identity.test.ts`                                            |
| `INV-PCACHE-3` | **配置变了 ⇒ 缓存失效**                                    | `tests/unit/preview-activation.test.ts`, `tests/unit/tasks-preview-identity.test.ts`                                            |
| `INV-PCACHE-4` | **算完了的那份 ⇒ 直接用缓存引用，不重算**                  | `tests/unit/preview-activation.test.ts`, `tests/unit/memory-preview-cache.test.ts`                                              |
| `INV-PCACHE-5` | **切走 ⇒ 还没算完的那条被丢掉**                            | `tests/unit/preview-activation.test.ts`                                                                                         |
| `INV-PCACHE-6` | **容量按字节算 ⇒ LRU 淘汰**                                | `tests/unit/memory-preview-cache.test.ts`                                                                                       |
| `INV-PCACHE-7` | **认不出的信封、伪造的哈希 ⇒ 拒收**                        | `tests/unit/tasks-preview-identity.test.ts`, `tests/unit/memory-preview-cache.test.ts`                                          |

补充：契约版本 `1`。规则正文唯一出处为本册契约表。

## A7 本地资源

> **来源**：《本地资源支持设计（M6）》（本册 A7；2026-11-09 从《本地文档支持设计》§7（M6：本地资源）、§12.3 与 §17 的 M6a / M6b / M6c 拆出）。
> **状态行（保留）**：M6a/M6b/M6c 已实施并过层验收（2026-12-15，证据见验收档案 `docs/acceptance/local-resources-evidence-2026-12-15.md`）；GUI 真机轮未实施。
> **修订记**：① **范围修订（2026-12-15）**——由"本地相对**位图**"扩到"文档里的**引用资源**"整体：读取按 MIME 通用，行为按引用在渲染后 HTML 里的**角色**分派（§7）；原文"不扩张 MIME 白名单、SVG 按资源不可用处理"、对应"明确不做"条目与旧版验收 M6-6 被取代；实施顺序改为**预览先行**，导出冻结（M6c）后置（§13）。② **组织修订（2026-12-15）**——读取与缓存归会话内资产集（ResourceSet，即上下文的 resources 面）一处；**本地端口不穿过渲染管线**；预览与导出只消费已组织的资源（§2）；原端口接线方式与对应落点行被取代。文中"原文"指 2026-11-09 初版档，修订层叠保留。共享契约（文档模型、资产管线、导出冻结点、来源守卫、上下文三面）见《本地文档支持设计》§1.1 与 §4，本章不改写既有契约。本章小节编号沿用源档 § 号原样（代码按 §5/§7.2/§8.1 引用），未吸收的小节编号留空位。

### §0 决策摘要

| 项                 | 决定                                                                                                                                                     | 理由                                                                                                                                                           |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 引用资源的解析时机 | **渲染/准备期**，由 `collectAssets` 的本地端口解析并内联                                                                                                 | 预览分页、导出准备、Markdown 打包三条链路共用同一处；文档正文保持相对引用原样，产物自包含                                                                      |
| 引用角色分派       | 按**渲染后 HTML 的标签角色**分派，不按扩展名：嵌入型（`img`、`svg image`、`use` 的外部引用）读取并内联；链接型（`a href`）**不读、不进资产、保持原引用** | 图片是文档的一部分、链接只是引用，这是 Markdown/HTML 规范本身的语义，不是新造的需求；净化器已禁 `video/audio/iframe/object/embed/link`，嵌入角色面因此是封闭的 |
| 资源类型           | **按 MIME 通用读取**，取代原"位图白名单不扩张"：位图沿用签名校验；SVG 作为文档型资源**读后净化**再内联；其余类型按"资源不可用"提示                       | 类型边界由"净化后仍存在的嵌入角色 × 可安全内联的 MIME"共同决定，而不是一张固定位图清单                                                                         |
| 资产键             | `asset.source` = **文档里的引用原文，逐字不变**；解析只在原生侧做                                                                                        | 全链路按 `a.source === 引用原文` 精确匹配；键若变成解析后的路径，预览与导出会同时失效，且路径会随产物外传                                                      |
| 绝对路径引用       | **首版不支持**                                                                                                                                           | 净化器会丢弃该属性（`safeUrl` 对 `C:\` 判非法），且绝对路径会随文档与产物外传                                                                                  |
| 目录授权           | 打开文件时**同时授权其所在目录**（只读），原生侧以授权目录和实际打开的对象校验边界                                                                       | 相对路径的基准目录必须有授权来源，否则本章的断言无从验收                                                                                                       |
| 资产预算           | 在预览准备和导出准备时执行，打开文档与图片读取分离                                                                                                       | 打开期硬闸会让"含 30 张共 40MiB 图的普通 .md"打不开，报错还与"打开一个 md"毫无关系                                                                             |
| 本地资产能力       | **平台条件性**：无法可靠执行"同句柄读取 + 拒绝链接组件"的平台不启用本地资产读取                                                                          | 这是能力门，不是降级实现——用不安全的方式读本地文件，比不读更糟                                                                                                 |
| 资源的组织与消费   | **ResourceSet（resources 面）拥有读取与缓存**；预览与导出只消费已组织的资源，**本地端口不穿过渲染管线**（2026-12-15 组织修订）                           | 无论资源来自哪里，预览与导出的路径不变；来源差异收敛到一处，就不存在"第二条预览/导出路径"                                                                      |

### §1.3 不变量

- 文档正文里的引用串**不因本地解析而被改写**（《本地文档支持设计》§1.3 #8）。
- 解析结果（绝对路径）不进入 `asset.source`，也不随产物外传。
- 基准目录由原生侧持有，**不作为路径回传前端**。
- 能力缺席是能力门，不是降级实现：平台不满足约束时**不启用**，不静默少读。
- 链接型引用（`a href`）**不读文件、不进资产、不改写**；读不读只由引用在文档里的**角色**决定，不由扩展名决定。

### §2 解析与内联的落点

引用资源在**渲染/准备期**解析并内联。**落点是会话内的资产集（ResourceSet，即上下文的 resources 面）**（组织修订 2026-12-15）：

```
ResourceSet（按 引用原文 键控 资产 | 失败原因；绑定作用域生灭）
  prepare(renderedHtml, 文档自带资产) —— 唯一读取入口（判法即 collectAssets 那一套）：
    遍历渲染后 HTML 里带引用的元素，按角色分派（§7.1）：
      链接型（a[href]）⇒ 不读、不进资产、保持原引用
      嵌入型（img[src]、svg image[href|xlink:href]）
        data: / 远端 / 相对引用 ⇒ 各按来源读取、校验、内联或记录失败
        缓存命中 ⇒ 复用已验证字节，不重读
    失败（含远端被策略拒绝）⇒ 按引用收集为 pending / unavailable，不让整份文档失败
```

- **本地端口归 ResourceSet 持有**，不穿过渲染管线 ⇒⇒ 流式、A4、导出、打包**不因资源来源不同而不同**——不存在第二条预览/导出路径。
- **消费方式才是各路径的差别**：流式=应用资产、A4=分页、导出与打包=消费冻结快照（M6c）。
- 无绑定时 prepare 照常运行（无本地端口）：相对引用记为待处理（M6-3）。原文"没有端口 ⇒ 照旧抛错（Web 端行为不变）"一句作废——与 §5 及 M6-3 对齐，且 Web 端相对引用同样归待处理。
- （原文"`collectAssets` 增加 local 参数、四条路径各自传入端口"的接线方式被本次修订取代：**判法留在 collectAssets，调用与缓存归 ResourceSet**。）

资产快照随当前文档会话保存在内存，包含引用原文、已验证字节、摘要及逐项失败状态。**M6 实施时上下文才多出 resources 面**（《本地文档支持设计》§4.1 此刻只有 file 与 sync 两个面）——应用层不留用不上的概念（《概念裁剪》§1）。首次准备与引用集合变化时构建快照，未变引用可复用当前授权下的既有结果。流式和 A4 预览使用同一快照。接受导出操作时冻结文档修订和不可变的资产快照。若准备仍在进行，则固定该次准备任务及其结果，刷新不得替换此引用。HTML 系列由 prepare 消费冻结输入，Markdown 打包直接由 generateMarkdownBundle 消费相同输入。纯 Markdown 源输出只消费源快照。需要资产的路径在快照尚未完成时等待该次准备，后续编辑或刷新不改变已冻结的导出输入，也不为导出另行重读磁盘。无法取得对应快照时明确失败。

快照的失败项计数是它的**派生量**，不另存副本；界面直接读快照。

### §3 资产键

**`asset.source` = 文档里的引用原文，逐字节不变。** 路径解析只在原生侧进行，解析结果不进入 `source`。

全链路都按 `a.source === 引用原文` 精确匹配（`collectAssets` 查既有资产、`applyDocumentAssets` 回填预览、`markdownBundle` 写 manifest），键若变成解析后的绝对路径，预览会全裂、导出会报错，且本机路径会随产物外传。

`assetSchema` 要求 `source` 在非 `data:` 时长度 ≤ 4096 —— 相对引用天然满足。

### §5 路径解析与目录授权

```
链接型引用（a[href]） → 不读文件，保持原引用
嵌入型引用
  ├─ 外链或内联（http/https/data:/blob:） → 原样保留
  └─ 相对路径
       ├─ 有绑定 ⇒ 以绑定所指文件的所在目录为基准解析
       │            解析结果必须落在已授权目录范围内
       └─ 无绑定 ⇒ 不解析，记为待处理
```

- 基准目录来自绑定所指的原生侧位置，**不作为路径回传前端**。
- **目录授权**：打开文件时为所在目录签发会话内只读授权，覆盖普通子目录中的文件。拒绝绝对路径、越界路径及路径组件中的符号链接和 Windows 重解析点，目录内指向目录内的链接也拒绝。原生侧从授权目录解析和打开，读取前确认实际打开对象符合授权，读取使用同一对象句柄。仅比较 realpath 或先检查路径再按字符串重新打开均不足。无法可靠执行上述约束的平台暂不启用本地资产读取。
  - **基线目录取打开文件的 realpath 目录**，符号链接与重解析点的检查只针对**该目录以下**的路径组件。基线目录自身可能经由系统符号链接（macOS 的 `/tmp` → `/private/tmp`、`/var` → `/private/var`），那是文件系统布局，不是被授权对象的逃逸；若把检查扩到基线之上，macOS 上从这些目录打开的文档会读不到任何本地图片。
- 解析不出或越权的引用按"资源不可用"处理：给出可理解的提示，不静默裂图，也不把失败伪装成空图。这类引用的数量由资产快照派生（《本地文档支持设计》§4.1 的 resources 面），状态区显示"有 N 处引用资源未能解析"。
- **Web 形态的第二条基准目录来源**（§16 增补，2026-12-16）：无文件绑定但有**目录授权**时同样解析；都没有才记为待处理。

### §6 预算与外链

- **预算**：打开 Markdown 时不读取图片。流式和 A4 预览准备以及导出准备沿用 128 项、单项 10 MiB、累计 25 MiB 的限制和既有 MIME、签名、SHA-256 校验。原生侧在分配或完整读取前检查可用预算，并按剩余预算限量读取，防止文件在读取期间增大。预览保留成功资源，对超限资源显示占位和原因，A4 仍可排版。需要这些资源的导出明确失败，不产出缺图文件。仅保存源文本的操作沿用源快照规则。
  - 因此本地读取端口的调用要**携带剩余预算**（`maxBytes`）：原生侧无从自行知道"还剩多少可用"，没有这个参数就只能整份读回再判断，限量读取也就无从谈起。
- **外链仍按导出期策略**：`allowRemote` 为假时外链图片**按引用收集为"资源不可用"**——预览不因它整档失败（与本地失败同一语义 ✓，§2 组织修订 ✓），**需要它的导出明确失败**，不产出缺图文件。"渲染只读文档内数据"只对**本地**资源成立。

### §7 引用角色与资源类型边界

#### §7.1 角色：读不读由引用在文档里的位置决定

分派依据是**渲染后 HTML 的标签角色**，不是文件扩展名——图片是文档的一部分，链接只是引用，这是 Markdown/HTML 规范本身的语义。

| 角色        | 渲染后仍存在的元素                             | 行为                                                                                 |
| ----------- | ---------------------------------------------- | ------------------------------------------------------------------------------------ |
| 嵌入型      | `img[src]`、`svg image[href\|xlink:href]`      | 解析、读取、按 MIME 校验、内联；失败按"资源不可用"提示                               |
| 链接型      | `a[href]`（含指向本地 `.md` 或任意文件的链接） | **不读文件、不进资产、不改写**；预览里仍是一个普通链接；首版不提示目标是否存在（Q5） |
| 首版不读    | `use` 的**外部**引用（`other.svg#id`）         | 按"资源不可用"提示并记录（Q4）；`#` 片段仍走 `rewriteFragments`                      |
| 片段        | 任何以 `#` 开头的引用                          | 不读；沿用既有 `rewriteFragments`                                                    |
| CSS `url()` | 样式里的资源                                   | 仍是既有自包含规则（`assertSelfContainedCss`），本章不接管                           |

角色面是**封闭**的：净化器已禁 `video / audio / iframe / object / embed / link / style / script / canvas / foreignObject` 与 SMIL 动画标签（`src/core/render/htmlPolicy.ts:75-97`），渲染后不存在这些引用，本章不为它们开口子。

#### §7.2 类型：按 MIME 通用读取

允许集合 = **嵌入角色面 × 可安全内联的 MIME**，不是一张固定位图清单：

| 类型                                  | 读取与校验                                                                                                                  | 内联形式                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 位图 `png / jpeg / gif / webp / avif` | 沿用既有签名校验（`assertImageSignature`）与 MIME 一致性                                                                    | `data:<mime>;base64,…`（既有）                |
| SVG `image/svg+xml`                   | **文档型资源**：读取后必须**重新过一遍净化**（`sanitizeDocumentHtml`），不得当字节直接内联——磁盘上的 SVG 不受渲染时净化约束 | **`data:image/svg+xml;base64,…`**（已定，Q3） |
| 其余任何类型                          | 不读                                                                                                                        | 按"资源不可用"提示                            |

本次修订**取代**原文"不扩张 MIME 白名单、本地 SVG 按资源不可用处理"：SVG 纳入，前提是**读后净化**。

**SVG 内联形式（Q3 已定，2026-12-15）**：统一走 `data:image/svg+xml;base64,…`，不插入净化后的 `<svg>` 节点。理由与随之定下的约束：

- **要的是渲染**：引用是 `img[src]` / `svg image[href]`，保持"这是个图像资源"的语义最省事——预览、导出、Markdown 打包三条链路都只认 `asset.data` 这一个键，不必为 SVG 再开一条节点插入路径。
- **读后净化仍是硬前提**：磁盘上的 SVG 不经过渲染时的净化，必须先 `sanitizeDocumentHtml` 再序列化。data URI 不是安全边界。
- **序列化要自带命名空间**：净化后的片段序列化进 data URI 时必须带 `xmlns="http://www.w3.org/2000/svg"`，否则 `<img>` 解析不出图形（表现为"读到了、净化过了、还是不显示"）。
- **不要依赖"img 上下文不执行脚本"当安全边界**：浏览器在 `<img>` / `<image>` 上下文里确实不执行 SVG 脚本、不发外部请求，但那是实现行为，本设计的安全依据是**读后净化**；这条只作为纵深防御记录，不写进验收。

#### §7.3 随之要改的既有约束（不改则新能力进不来）

- `assetSchema`（`src/core/model/documentSchema.ts:14-33`）：`mime` 是 5 种位图的 `z.enum`，`data` 正则只接受这 5 种位图的 `data:` URI ⇒ 通用读取的资产**进不了模型**，必须先扩：`mime` 加 `image/svg+xml`，`data` 正则加 `data:image/svg+xml;base64,…`。
- `safeUrl`（`src/core/policy/htmlRules.ts:20`）：image 分支只放行 5 种位图的 `data:` ⇒ **内联后的 `data:image/svg+xml` 会被净化器整条丢属性**，读取端口与净化器要一起改，否则表现为"读到了但渲染不出来"。
- `assertImageSignature` 是位图专用 ⇒ 通用读取需要"MIME 声明 vs 实际字节"的规则：位图用签名，SVG 用文本 + 净化，其余不读。

### §8.1 读取侧的第一次加工（2026-12-15 修订，随引擎执行拓扑定）

**加工跟着数据的第一落点走**（引擎抽取方案（随 1.0.0 清理移出主树，git 历史可回溯） §4 执行拓扑 ✓，用户裁定 ✓）：本地读取的字节从原生侧来 ⇒⇒ 第一次加工就在原生侧完成 ⇒⇒ 消除 web 端"IPC 二进制 → Uint8Array → base64 大字符串循环"的三段转换 ✓。

- **端口契约扩形**：`LocalResourceReader` 的返回从 `Uint8Array` 扩为结构化产物 `{bytes, sha256, dataUri, detectedMime}`——`read_native_resource` 在读取的同一遍里顺手产出（sha256 / base64 / 头部嗅探 / 尺寸；`file.take` 本就逐字节读过 ⇒⇒ 零额外遍历）。
- **判法不分裂**：原生交**事实**（字节、摘要、嗅探到的类型），判定（MIME 白名单、签名与声明一致性、预算）仍归引擎 `collectAssets` 一处。
- **跨宿主不破**：本地读取只在桌面宿主存在（web 无目录授权 ✓）；远端与内嵌路径仍走 web 计算——两侧 sha/base64 等价性进契约测试（同一字节两侧 A/B ✓），对拍语料是载体。
- **实施排期**：独立一轮（动 Rust 命令契约与 `documentAssets` 消费链），R4 包化之后。
- **实施记录**（2026-12-16，architecture-refactor）：① 契约扩形落 `engine/src/model/localResource.ts`（`classifyLocalProduct` 采纳判定 + `register` facts 免解码免重哈希）；② 原生同遍产出落 `resource.rs` 的 `read_product`（sha256 / base64 / 魔数嗅探 / 尺寸），IPC 载荷改 JSON 事实，编码家随迁 `engine/src/model/encoding.ts`（`dataUriFromBase64`：现成 base64 直拼，免重编码）；③ 两侧等价进 `tests/unit/document-assets.test.ts`（同一字节 A/B ⇒ 逐字段同一资产，png + svg 语料）。运行期可配：`[resources] native_facts = false` 让桌面侧退回 web 计算路——**开关在事实产地一侧**（原生只控制是否携带，读取与计算不分叉；缺省原生 ✓）。

### §9 界面与文案

| 位置     | 读什么 / 怎么说                                                        |
| -------- | ---------------------------------------------------------------------- |
| 状态区   | 待处理资源数 = `resources.snapshot` 的失败项计数（派生量，不另存副本） |
| 提示文案 | 资源不可用：指出是哪一处引用、为什么不可用                             |

### §10 验收（M6-1…M6-15，编号保留）

| 编号  | 断言                                                                                                                                                                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M6-1  | 相对图片经共用资产准备，在流式与 A4 预览都正常显示                                                                                                                                                                                      |
| M6-2  | 越界路径、目录内外链接及 Windows 重解析点被拒。模拟检查后路径替换，实际读取不越界                                                                                                                                                       |
| M6-3  | 未关联本地文件时相对路径不被解析，记为待处理，状态区显示待处理数量                                                                                                                                                                      |
| M6-4  | 导出产物在无原图的机器上打开，图片完好（已内联）                                                                                                                                                                                        |
| M6-5  | 产物内容中不含**绝对**本地路径；`asset.source` 等于文档里的引用原文                                                                                                                                                                     |
| M6-6  | 资源类型按 MIME 通用：位图沿用签名校验；SVG **读后净化**再内联为 `data:image/svg+xml`（序列化自带命名空间，否则不显示），脚本、外链 `url()`、`foreignObject`、SMIL 动画不可执行；其余类型按"资源不可用"提示；`svg image` 内联位图仍可用 |
| M6-7  | 超限文档可打开，流式与 A4 预览有占位和原因，需该资源的导出失败。在完整读取前或读取中截断并拒绝超限输入                                                                                                                                  |
| M6-8  | 绝对路径引用被明确拒绝并提示，不静默裂图                                                                                                                                                                                                |
| M6-9  | 新增受保护命令（`is_native_synced`）及 G4 同步写入入口有与既有六个命令同等的来源守卫证据（枚举 + 注册 + 运行期取证）                                                                                                                    |
| M6-10 | 修改磁盘图片后，刷新前预览与导出使用同一快照。显式刷新后更新两种预览，进行中的导出仍使用原冻结输入                                                                                                                                      |
| M6-11 | 换绑（读或写成功之后）与授权失效淘汰旧缓存，迟到读取不覆盖新快照。刷新失败项不显示旧字节                                                                                                                                                |
| M6-12 | 无法可靠执行同句柄读取与链接拒绝的平台**不启用**本地资产读取（能力缺席，不是降级实现）；该平台上的本地图片按"资源不可用"处理并提示                                                                                                      |
| M6-13 | 接受 Markdown 打包后刷新资产，进行中的打包仍使用接受时冻结的资产输入，后续打包使用刷新后的快照                                                                                                                                          |
| M6-14 | 链接型引用（`a href`，含指向本地 `.md` 的链接）**不读文件、不进资产、不改写**，预览与产物里仍是原引用；只有嵌入型引用才读取                                                                                                             |
| M6-15 | 内联后的新形式过得了模型与净化器：资产进得了 `assetSchema`，`safeUrl` 不再把内联结果整条丢属性（否则表现为"读到了但渲染不出来"）                                                                                                        |

### §13 实施步骤

**顺序：预览先行。** M6a → M6b 先落地并验收（流式与 A4 预览）；M6c（导出与打包的冻结输入）另起一轮，不在本轮范围。

| 步骤                   | 面        | 实现范围                                                                                                            | 退出依据                                                                                                              |
| ---------------------- | --------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| M6a 目录能力与限量读取 | resources | 在支持平台接入会话目录授权、同句柄验证与读取、链接拒绝及读取预算。平台能力不足时返回明确的不可用状态                | Rust 安全与预算测试覆盖 M6-2、M6-6 至 M6-9、M6-12 的端口部分，补路径替换和原生来源守卫证据。用真实平台验证能力门      |
| M6b 资产快照与预览     | resources | 接入共用资产准备、会话缓存及失效。让流式与 A4 使用同一快照，处理刷新、迟到结果、待处理和超限占位                    | 定向预览与会话回归 M6-1、M6-3、M6-6 至 M6-8、M6-10 至 M6-12 的预览部分。**UI 断言**：状态区的待处理数量与超限占位文案 |
| M6c 导出与打包         | resources | 在接受操作时固定文档修订及资产快照或准备任务。HTML 系列与 Markdown 打包消费冻结输入，需用的资产缺失或超限时明确失败 | 定向导出与打包回归 M6-4、M6-5、M6-7、M6-10、M6-13。抽查离线成品和刷新期间的冻结字节，核对纯源保存行为                 |

### §16 增补（2026-12-16）：Web 端目录授权（待处理时补授权）

原 §5 的"目录授权"只给原生侧（打开文件时随绑定签发）；Web 形态没有绑定 ⇒ 相对引用恒为待处理。本增补给 Web 加**第二条基准目录来源**：**Chromium 系**的 File System Access（`showDirectoryPicker`）。

- **时机**：待处理时补授权——状态栏资源行出现"关联本地目录"入口（仅 Web + 有 FSA 时；桌面走文件绑定，Firefox / Safari 无原语，均不出现），用户点一次授权，之后该文档的相对引用按桌面同一语义解析（判型、白名单、预算、导出门禁全部复用，引擎零改动）。
- **键控**：授权跟文档走（`webdir:+documentId`），句柄存独立 IndexedDB（`markflow_dir_grants`，不动 `markflow_db` 的版本序列）；`WorkspaceResourceSets` 按 `文件绑定 ?? 目录授权 ?? 无端口` 取键 ⇒ 换键换集（M6-11 同一语义），**不碰 DocumentFileContexts**（那是文件绑定与同步生命周期）。
- **权限模型**：会话内 granted 即用；重启后 `queryPermission` 回落 'prompt' 的留存不激活 ⇒ 入口再现，一次手势（`requestPermission` 或重选）恢复。句柄不可结构化克隆或 IDB 缺席 ⇒ 降级为会话内存。
- **越界**：引擎 `safeUrl` 先挡（绝对路径、盘符、UNC、根斜杠）；读取器对 `..` 再挡一道并按稳定码抛 `FileFailure`（`resource-out-of-bounds` / `not-a-file` / `resource-too-large` 带 limitBytes / `resource-read-failed` / 未授权 `resource-read-unavailable`）。FSA 的目录句柄天然越不出授权目录（无路径拼接）。
- **重跑**：授权成功 ⇒ `runtime.forget(docId)` 删渲染配置版本 ⇒ cacheKey 变 ⇒ 预览不命中缓存 ⇒ finalize 现取新资产集重解析；`webDiskPorts.readResource` 保持原样抛（目录授权不走 diskPorts）。
- **桌面端不在此路**：桌面未保存的新文档仍是 M6-3 待处理（正路是保存为本机文件建立绑定）。
- **读取用解码形，资产键用原文**（2026-12-16 实单）：从地址栏/工具拷来的引用常是百分号编码形（`%E8%A1%8C….png`），磁盘名是解码形 ⇒⇒ 读取端口收**解码名**；资产键与改写用**原文**（文档里那条引用不变）；解不开（文件名里真有 `%`）就原样用。判由进日志（`resource_status` 事件，定位串 `引用:判由`，引用截 150 保判由不被挤掉）。
- **拖拽授权**（2026-12-16）：文件夹直接拖进预览窗格 = 授权（`getAsFileSystemHandle` 拿真句柄 ✓）⇒⇒ 与点击入口同一套后续；只认目录条目；Firefox/Safari 无此原语 ⇒⇒ 条目跳过。
- **预览自动抓外链**（2026-12-16）：预览的资产组织带 `remote: true` ⇒⇒ http 引用零手势进资产（预算、嗅探、单条失败不整档照旧）；**导出不动**——仍按 `allowRemoteAssets` 选项冻结。
- **并集按 source 去重**（2026-12-16 实单）：文档自带资产被复用后落进会话缓存 ⇒⇒ 第二次 organize 的并集曾因同名被判"资产清单损坏或超过限制"（加载成功后点分页整场失败）；`ResourceSet` 的组织与冻结并集一律去重，文档那份优先。渲染/分页失败进日志：`preview-failed` 类别（`page_error` 事件，引擎错误串作定位串）。
- **预算基线含 existing**（2026-12-16 第二实单，同一句文案掩盖的第二根因）：`collectAssets` 的合计预算曾**每次调用从零起算** ⇒⇒ 跨多次 organize 缓存悄悄灌过 25MiB（每次各自"合规"）⇒⇒ 下一次 organize 的 `verifyAssets` 按总量整场炸掉（仍是"加载成功后点分页失败"）。修法：预算基线 = 既有资产之和，复用不重复计费；超限在**读的当下**按单条拒（`resource-budget-exceeded`），不再延后炸全场。
- **事实捷径只对位图成立**（2026-12-16 第三实单，明确文案后现形）：本地读的 §8.1 事实捷径（带 `bytes`/`sha256` 免重算）曾对 SVG 也生效 ⇒⇒ SVG 的 `data` 是净化重序列化的另一份字节（序言被剥 ⇒⇒ 与原文件不等长）⇒⇒ 资产天生"大小与数据不符" ⇒⇒ 第二次 organize 整场炸。修法：SVG 恒不带 facts、按 `data` 重算；位图不变（`data` 与 `product.bytes` 同源 ✓）。
- **清单验证收到边界**（2026-12-16 收口）：sha256 验证按**信任边界**执行——文档清单（持久层事实 ✓）进会话验一次（按引用记忆 ⇒⇒ 同一份数组不重验；记忆只在验成后落 ⇒⇒ 毒清单每次进会话都被拒 ✓）、导出冻结照验；会话缓存不重验（本会话 `register` 自建自洽 ✓）、复用不再解码重算 ⇒⇒ 编辑与分页不为同一批图反复付哈希成本 ✓。sha256 是唯一抓"等长内容损坏"的 ⇒⇒ 边界必验；长度检查只抓截断 ✓。
- **一个判定一句话**（2026-12-16 用户令：日志要明确）：`verifyAssets` 的五合一文案拆开——来源重复 / 总量超限 / 类型与数据不符 / 大小与数据不符 / 摘要与数据不符，各带出事的 source（或总量数字）⇒⇒ 失败串进 `preview-failed` 定位串 ⇒⇒ 日志直接答"哪一条、哪一个"。

## A8 桌面壳与路线

> **来源**：《Tauri 桌面与编辑交互迁移方案》（源档已并入本章，git 历史可回溯）。
> **现行状态（按 2026-12-20 复查注记改写，取代原 2026-11-02 快照句）**：当前代码核对基线 architecture-refactor / 00a8ce2。M0—M3、E0—E2 已实现并有历史验收；M4b / M5a / M5-b3 已完成，仅 M5-b4 真机证据待做（见《本地文档支持设计》§17.2，2026-12-20 复查核）；M6（本地资源）已实施并过层验收（2026-12-15，见 A7）；M7—M11 生产迁移未实施。原 2026-11-02 快照句（"M4 及后续生产迁移未完成"）已过时，保留在源档头部仅作历史痕迹。原始业务/来源基线及各阶段证据保留在源档与 M0 清单，不用当前 HEAD 改写历史。当前输出层已包含后续 OMML 及交付调整，完整现状和剩余路线统一见《输出方案》（`docs/design/export-outputs-formula-and-print-plan-2026-10-30.md`）。
> M0 的契约明细不在本章复述：不可变基线 JSON（`docs/contracts/tauri-migration-m0-baseline-2026-10-29.json`）与 M0 契约档（`docs/contracts/tauri-migration-m0-contract-2026-10-29.md`）已归档为 `docs/contracts/` 的单页契约档，需要明细到那里查（§2 处同样只留指路）。本章小节编号沿用源档 § 号原样；§10 Future 属路线尾部，一并保留。

### §1 范围与不变量

- 沿用当前DocumentSessions、多Tab唯一激活、修订绑定保存、任务前后台各自串行、共享DOM、预览产物缓存及错误恢复。
- 沿用当前ExportService：单次准备冻结HTML、检查与一次确认、统一导出入口、独立busy。HTML为正文唯一映射和格式输出源；原始MD/资源ZIP保留既定源保存例外。
- Web和Tauri上层操作一致，平台能力分别实现；不将路径、文件句柄、原生IPC或SDK放进纯应用模块、任务/Worker消息或输出附件。
- 自动换行和分栏拖动属于共享工作台功能，Web与Tauri同时受益；不随桌面条件分叉编辑器。
- 桌面迁移不另建OMML实现，复用当前输出方案已有能力；不引入编辑器引擎替换、SVG图片资产扩白名单、旧补丁下载中心、持久化预览缓存或通用平台框架。MathJax3.2.2/Paged.js0.4.3保留；不封装Chromium/Puppeteer，不采用截图PDF。

### §2 Git参考与选择性迁入

历史cherry-pick清单不作长期入口：迁入来源SHA、逐项可复用与排除决定冻结在不可变基线JSON（`docs/contracts/tauri-migration-m0-baseline-2026-10-29.json`）与M0契约（见本章头部指路：`docs/contracts/` 单页契约档），明细进入阶段追溯。提交只作为实现来源和差异证据，迁入形成新的适配提交并保留来源SHA；后续选择性迁入仍以冻结的实际SHA复核，分支后续更新不自动混入。

### §3 平台与业务接口

#### §3.1 组合入口

启动时选择Web或Tauri平台适配器，选择同一个ExportService类的Web/Tauri组合根；一个运行环境只使用一个服务单例，busy不因导出窗口重开而重置。共用生成器，不复制业务服务。当前解析、资源校验、冻结HTML、格式生成及会话协调继续复用。Tauri SDK只允许位于既有门禁准许的src/core/platform/tauri或src/platform/tauri目录。组件调用应用服务，不散布isTauri分支，不创建第二个预览/导出入口。缺失原生能力明确反馈，不在一次操作失败后偷偷换下载或打印途径。

#### §3.2 字节导出与PDF回执

- 复用ExportFile的完整文件名、扩展名和MIME，包括255 UTF-8字节/完整grapheme规则；适配器不再补一套后缀/命名规则。
- Tauri实现selectSave：用户取消返回未选目标，错误抛出；只选择路径，不在内容和确认完成前打开目标写入。
- ByteSaveTarget.save在实际提交写入后回报saved；Web下载仍为download-started。原文件写入失败保护使用原生可验证的提交方式，临时文件同目录、失败清理；不把直接writeFile视为天然原子写入，行为以各OS验证为准。
- 当前顺序是接受冻结快照、检查/一次确认、生成完整字节后选择目标并写入；不恢复旧的先选位置再生成。异步生成不保证Web用户激活仍有效，沿用明确下载回执而非假称选择器已弹出。导出不调用markSaved，不改变源文件绑定。
- 公共ByteSaveTarget拟增加可选幂等release；Tauri必须实现。应用服务取得目标后finally释放，包括失败；选择中途授权构造失败由平台清理。释放失败保留诊断，不掩盖原写入错误、不把已提交文件误报失败；不释放源文件绑定的其他授权。
- PDF共用冻结HTML及既有Paged.js完整分页产物；Web保留浏览器输出，handed-off不证明保存。桌面目标为三平台原生静默导出，Windows先在前置D1验证隐藏WebView2顶层加载分页HTML→PrintToPdf→目标同目录临时PDF→同卷受控提交目标，成功才saved；macOS WKWebView和Linux WebKitGTK列Future最后评估，均标待验证。
- deliverPdf(html, ExportFile)拟返回独立PdfDeliveryReceipt：handed-off/saved/cancelled，不混入字节SaveReceipt。saved只在目标成功提交后返回；cancelled仅用于可观察到的取消选择，原生运行阶段不伪称可取消；端口cancelled映射ExportResult.cancelled，handed-off/saved才映射completed+成功回执，不采用completed+cancelled。Web提示系统对话框完成，桌面成功提示已保存，失败抛错；afterprint不证明保存。
- 专用宿主输出冻结文档，而非直接指定现有iframe；不读取可见DOM，不重复映射/分页，不要求用户切A4。保存选择仍可显示，打印面板和输出宿主不显示。Rust保留路径；完成/失败/超时处理须防迟到提交，清理WebView、资源和临时文件，不扩大用户内容权限。详见《输出方案》第4.1节（`docs/design/export-outputs-formula-and-print-plan-2026-10-30.md`）。
- tauri旧Rust export_pdf_direct只写临时HTML并返回就绪；旧前端走旧iframe打印。这两条不作为原生PDF写出成果迁入。优先做系统WebView能力PoC；无法确认的平台保留未验/不支持，不增加重型或截图后备。

#### §3.3 文件来源、导入、保存

为每个文档管理小型本地绑定：文档ID、由本次用户打开/另存操作建立的原生文件标识与显示名、源格式。路径只留平台侧；应用持有可识别绑定的键，不扩展可携带DocumentRecord.meta，不把源附件中的路径当授权。

绑定只在当前进程有效；恢复草稿不恢复旧key或写权限。UI区分"草稿已保存"和"本次会话内原文件已写回"；重启后显示"草稿已恢复，未关联本地文件"，原位保存引导另存为。有来源证据时才标记"关联已失效"，否则只称未关联。绑定是读或写成功之后的副效应（没有独立的改绑动作）；另存为不读盘覆盖草稿，建立授权本身不算写回；取消/失败不改变草稿、修订或编辑状态。新建草稿也显示未关联，不误称恢复。关闭/解绑在在途使用结束后释放对应授权。

跨重启绑定恢复延期：可后续由Rust保存locator与不透明ID，经明确授权后重建grant，路径不必传给前端；首版不实施，不改变DocumentRecord schema，不把历史写回记录当当前有效状态。

原生选择和拖放统一进入SourceImport单批次；平台先受控读取字节、限制读取量，再严格UTF-8解码，沿用扩展名/NUL/schema/资产校验。适配NativeFile读取端口，不在UI绕过现有验证。多文件按顺序处理，失败不覆盖已有草稿；同一已绑定文件聚焦已有Tab，不把dirty重置为false。重复文件身份采用平台提供的规范路径/标识，不用前端手写跨OS路径规范化规则。

源保存区分应用草稿持久化与原文件写回。现有700ms自动持久化仍只保存应用草稿，不自动覆盖磁盘原文件。原文件保存与另存通过显式动作接受来源快照、写出后按文档ID/修订确认，切Tab不重定向保存结果；原文件失败不得因草稿保存成功而清除原文件未保存提示。最小补充本地绑定的已写回修订，避免把会话原dirty字段变成多用途状态。原文件未保存状态按当前修订与已写回修订比较；关闭Tab/桌面窗口及标题标记都须考虑它，不能因应用草稿自动保存完成而跳过提示。

可编辑HTML打开后若原位保存，沿用可编辑HTML内容及源附件生成路径，不用Markdown字节覆盖.html；另存时明确所选源格式。原始MD仍精确保存，不渲染公式。另存成功后才更新绑定；取消/失败保留旧绑定、标题及状态。

本节的语义、状态维度、授权模型、UI规格与验收条目，在《本地文档支持设计》（本册 A4）里展开；该设计以本节与既有契约为约束，另给出可实施层面的补足：稳定文件身份（原语目前每次选择发新key，无法判定同一文件，故"重复打开聚焦已有Tab"需前置补齐）、绑定记录形态、取消与失败的分流、原文件写回的修订判定。设计不新增隔离层，文件能力仍只经files.rs的受守卫命令。

#### §3.4 本地图片与缓存

先从已授权源目录/用户选择的资源读取字节，再进入当前DocumentAsset MIME、file-type签名、大小/总量/数量、SHA-256及冻结流程。输出不依赖asset/file本地路径，正文仍来自统一HTML。预览若使用原生资源URL，其授权/清理归平台；不全局放行任意文档中的file/asset URL。

本地读取权限按用户本次选择的文件/目录授予，优先使用Tauri公开路径/文件API；不复制fs/assetProtocol的全盘通配范围。资源变化以实际重新读取/冻结的内容更新渲染配置版本；另存目录改变相对引用的解释上下文时重算或失效对应预览引用，不复用旧上下文缓存。暂不增加后台磁盘监视或通用权限平台。

《本地文档支持设计》（本册 A4）第7节把"导入期冻结、不在渲染期读盘"作为该节的具体化：预览只读文档内已内联的资源，不引入本地路径协议与协议白名单，导出产物自带资源；由此派生的原语缺口是目录级授权与资源读取命令，新增受保护命令须补与既有五个命令同等的来源守卫证据。

### §4 自动换行与拖动分栏

#### §4.1 行位置映射先于换行

迁移前的sourceScroll按固定行高将源码行与scrollTop互算（E0/E1实施状态见§6）。先增加由编辑器持有的行布局映射，供行号、大纲定位、双向同步和Tab恢复共用；源码行号/字符offset仍是原Markdown逻辑位置，不把视觉折行写回源文本或Worker source map。

采用3686eed的镜像测量思路并核对textarea实际内容宽度（扣内边距/滚动条）、字体、字号、line-height、tab-size、空行/尾空行、中英文和长串的换行规则。记录逻辑行起点/高度，支持top到逻辑行和反向定位；单行内部可保留视觉偏移。值、可用宽度、字体就绪和字号变化使几何失效。测量由requestAnimationFrame合并，未变化不重测；避免拖动每个pointer事件触发整份DOM读写交错。初版可测整份文档，不先增加虚拟编辑器或Worker布局引擎；用项目既有大文档夹具检查开销并记录，不凭空承诺时延。

#### §4.2 软换行

默认启用软换行，使用wrap=soft，不写入额外换行。保留"自动换行"偏好开关以便代码/表格编辑，入口放现有设置弹窗；关闭后支持水平滚动。行号按逻辑行显示，折行延续不重复编号。切换模式保持选区、撤销重做、IME输入及逻辑阅读位置。行测量仅跟随已提交value，不在IME组合输入期间改文本或光标。

#### §4.3 分栏与内容宽度

分栏条仅在编辑器和HTML均开启时显示，作用于这两个面板扣除分隔条后的可用宽度，不改变左侧工作区宽度。默认比例1:1；复用原分支15%—85%偏好边界，但实际比例还受现有面板最小可用宽度限制；宽度不足时保持最小宽度并在工作台内横滚，不自动隐藏视图，也不反转min/max产生负宽度。

支持Pointer拖动、键盘左右微调、Home/Enter或双击恢复1:1；separator具备名称、方向、有效范围及当前值。指针捕获、pointercancel/lostpointercapture、窗口失焦和组件卸载均清理拖动状态。拖动只改布局，不抢编辑焦点/选区；完成拖动再持久化偏好，非法偏好回默认。隐藏任一视图时取消拖动，单视图填满；恢复后沿用最近合法比例，最后一个视图不可隐藏。

面板比例与内容max-width是不同偏好：前者分配工作台空间，后者控制面板内部行长。保留编辑器/HTML默认1024px及现有最大宽度配置，拖动不改值、不改文档主题。当前代码共用一个contentMaxWidth，迁移分栏不顺带扩成两个独立设置；既有设计中的独立设置差额另列，不宣称本轮已补齐。所有设置默认隐藏在弹窗内。

#### §4.4 同步、Tab与预览产物

重排前捕获逻辑行/字符锚点及视口内偏移，布局就绪后恢复并限制合法scrollTop；不能把旧scrollTop直接用于新宽度。选区仍以字符offset保存。当前会话像素位置字段可兼容保留，新增可选逻辑锚点，不迁移持久化文档schema。相同布局可恢复像素；跨布局以逻辑锚点为准。当前Tab及暂时隐藏视图恢复均遵守此规则。

大纲点击逻辑章节居顶；编辑器视口中心章节高亮；编辑器与HTML双向同步在flow/A4及缓存切回中保留。拖动引起的几何变化不被当作用户滚动反向拉回；用户新滚动/点击优先于待恢复动作。调整工作台宽度/换行不改变MD hash或文档revision，不清空预览缓存，不重启真实Worker或重新分页；仅重算展示几何/HTML响应式布局。A4物理页面尺寸及分页结果不随面板比例变化。

#### §4.5 滚动的模型：内容、窗口、同步

工作台的滚动有三个概念，混在一起就会出错：

- **内容**：源文档的行序列。两个面板渲染的是同一份内容，只是呈现不同（编辑器是连续的行，预览是排好版的页面）。
- **窗口**：内容上的一个选取区间，起点是视口顶部那一行，终点是视口底部那一行。
- **滚动**：在内容上移动这个窗口。

**同步 = 把另一个面板的窗口起点对齐到这个窗口的起点。** 不是让两个窗口相等——编辑器一屏几十行，预览一页装不下同样的行数，相等做不到；对齐起点，与既有行为一致。

**判据落在内容坐标上，不落在像素上。** 像素是布局的结果：慢设备、字体加载、面板宽度变化、产物替换都会让它漂移；行号不会。

1. **状态 = 应用上次对这个面板做过的一次放置**，记两样：**位置**（浏览器会原样报回来，精确）与**行**（这次放置对应的是哪一行，内容坐标）。窗口是从位置与几何**导出**的，不是状态。
2. **输入 = 滚动事件**。手势（滚轮、按下、按键）与滚动是同一种输入：都在说"用户此刻在这个面板上"。归属判定因此不需要手势。
3. **归属用位置判定，不用行判定**。位置是应用自己设的，浏览器原样报回来 ⇒ 等值比较，不是猜测；行是从几何导出的，可能差一行以上，拿它判身份就是猜。事件的位置与记忆的位置一致 ⇒ 这是应用自己造成的 ⇒ 忽略它（应用自己造成的那条直接用记忆的行，不重新反推，往返因此精确，不漂）；不一致 ⇒ 用户滚的 ⇒ 按窗口起点同步另一侧。
4. **匹配时不消费记忆**：同一次程序化滚动可能带来两个事件，第二个若因记录已被消费而落空，就会被当成用户的滚动。位置对不上时记忆作废（面板已经不在应用放的地方了）。
5. **满屏**：窗口覆盖全部内容时没有滚动可言，`scrollTop` 恒为 0，位置不携带任何信息。这一档不需要特判（窗口起点就是第 1 行，与既有行为一致），但它说明**位置判据不能独立成立**，所以判据必须落在内容坐标上。
6. **记忆要清**：换文档时清掉（换文档后记忆的行不再属于任何窗口）。窗口跨过满屏边界时记忆的行会落在窗口外，归属判定失准——但那时它只是"匹配不上"，不会造成错误同步。

**已知缺口（已定位，另立设计）**：预览未就绪时的滚动会被丢弃——那时的位置属于旧内容，映射不出意图。至于预览为何会在就绪之后又不可用（`workbenchPreviewRuntime` 的 `activate` 无条件把视图置为 `pending`）：`pending` 只在**确实需要新产物**时才会暴露给 React（缓存命中时 `refresh()` 同步把它恢复成 ready），所以这一行本身不是缺陷；真正缺的是"渲染期间屏上显示什么、什么时候刷新"这层契约——它此前只存在于代码里，且实现与它在竞态上不一致（有时显示旧内容、有时留白）。该契约与落地路线见《预览优化》（`docs/design/preview-optimization-plan-2026-12-19.md`；未来版本的工作项；当前版本不动渲染链，只保证渲染正确）。

### §5 CI与bundle迁移

普通ci.yml沿用当前严格门禁，仅按需要追加目标分支；不拿旧package scripts替换当前多tsconfig、type coverage和module boundaries。桌面构建以tauri最终tauri-build.yml为经用户验证的来源：保留Bun1.4.2/frozen lock、macOS universal目标、Ubuntu系统依赖、Windows打包与ZIP及安装包产物格式。原分支已验证不等于本次目标提交已验证；保存来源SHA和原运行记录（若可取），新工程重新跑对应平台矩阵。

先build-only迁入，后发布：workflow_dispatch默认仅构建/归档，不创建release；真实版本tag且质量门禁通过后才发布。复用原矩阵和bundle配置，不重写整套流水线。当前应用版本不因迁移自动提升，不创建/移动tag。M10发布收口必须补齐对应实际平台证据。

按目标工程增量添加Tauri依赖并更新bun.lock，保留filenamify/file-type/parse5等当前锁项；不迁旧package-lock作为第二包管理权威。纳入桌面Cargo.lock及工具链版本以记录可复现基线。桌面release复用共同检查结果，同一提交通过后打包；不因它只跑typecheck/build而绕过lint/unit/browser门禁。正式release写权限限发布步骤/job，构建产物与发布分离。

Windows ZIP继续迁入，准确记录是否仅主exe、旁置资源及系统WebView运行时要求；不得以找到exe就证明干净机器开箱可用，缺少要求的产物应失败。MSI/NSIS、DMG、DEB/AppImage等实际产物以原配置和新运行结果核对，不把glob匹配写成已验。开发/CI使用的Chromium不进入产品包。

### §6 旧阶段与本路线关系

本文是桌面工程和共享交互的迁移路线，不另建第二套EX-T导出阶段。既有HTML能力契约（`docs/contracts/html-capabilities.md`）要求EX-T0以完整EX-W3通过为前置（该门槛的承接记录见《现行架构说明》（`docs/design/architecture-2026-12.md`）§8 未决项）；本路线没有撤销该门槛。当前已完成M0—M3与E0—E2【2026-12-20 复查注记：此句为 2026-11-02 快照、已过时——M4b/M5a/M5-b3 已完成，仅 M5-b4 真机证据待做（《本地文档支持设计》§17.2）；M6（本地资源）已实施并过层验收（2026-12-15，见 A7）；见本章头部现行状态】；这些历史验收不证明当前远端矩阵、M7及后续生产接入或发布通过。

壳构建、平台接口夹具、原文件工作流和Web共享UI作为工程准备单列，不等于EX-T0/1/2已经验收。M7差异冻结、M8产品化验收及M9生产接入仍按原EX-T门槛推进。本次仅允许独立技术夹具D1前置，无需完整EX-W3/M4—M7，不等于EX-T启动或产品验收；其他EX-T并行工程仍须明确裁决。EX-W0和原生保存/WordWPS等发布门槛仍保留。

### §7 小步实施与提交单位

M0—M3、E0—E2已完成单位的实施与验收记录进入阶段追溯（审查记录见 `docs/reviews/`），完成状态见§6；M0契约见本章头部指路（`docs/contracts/` 单页契约档）。M4及后续尚未实施【2026-12-20 复查注记：已过时——M4b/M5a/M5-b3 已完成，仅 M5-b4 真机证据待做；M6 已实施并过层验收（见 A7）；M7—M11 未实施】。主代理实现，GPT-6 Luna执行测试；正式独立审查集中M11，发现问题小步修复。每个实质小步经相关审查验证后一次本地提交，不推送；D1总阶段拆为D1a—D1d，不再要求一次大提交。可继续拆分单个单位，不能以进度跳过必要验证。

| 单位                          | 前置                                                                       | 单次提交范围                                                                                                                                                                                                                                                               | 验收                                                                                                                                                                                                                                                                                          |
| ----------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M4 打开与拖放接会话           | M3                                                                         | 原生文件与多文件拖放接SourceImport，建立会话绑定、恢复未关联UI及重新关联入口；标题同步/事件清理                                                                                                                                                                            | 重复打开聚焦草稿、失败不覆盖、Tab位置/undo保留，事件无重复订阅；细则见《本地文档支持设计》（本册 A4），前置为稳定文件身份                                                                                                                                                                     |
| M5 原文件保存                 | M4                                                                         | 显式保存/另存及已写回修订接当前源保存；草稿自动存储职责保留                                                                                                                                                                                                                | 切Tab/编辑期间完成只确认接受修订；MD/可编辑HTML类型正确；失败/取消不改绑定不清未写回状态；关联不算写回，重启不复活授权；细则见《本地文档支持设计》（本册 A4）                                                                                                                                 |
| M6 本地资源                   | M5                                                                         | 当前授权上下文下解析读取图片并进入现有资产冻结，更新配置版本                                                                                                                                                                                                               | 相对/绝对路径及目录变更、中文路径、源附件伪造路径、MIME/签名/预算/散列；自包含输出无本地路径依赖；细则见《本地文档支持设计》（本册 A4）与 A6，前置为目录级授权原语                                                                                                                            |
| 前置D1技术探索（非新M阶段）   | D0固定产物/环境、入口/依赖、首选宿主及IPC边界核对；无需完整EX-W3/M4—M7或D2 | 首选独立visible(false) WebviewWindow及控制器，原生接口/回调/COM生命周期和IPC负向验证，不接生产UI                                                                                                                                                                           | 按主方案§8.1分D1a—D1d提交；D1d完成内容核验与通过/当前形态不可行/未能确认结论，后两者暂停D7/D8，D1c生成文件不算整体通过                                                                                                                                                                        |
| M7 EX-T0差异冻结              | M6、完整EX-W3及原EX-T0启动条件                                             | 映射当前端口与已完成准备工作，列出各OS导出能力和占位清理范围                                                                                                                                                                                                               | 复用准备成果不重复提交；禁止把临时HTML命令当PDF成功                                                                                                                                                                                                                                           |
| M8 EX-T1 Windows产品化验收    | M7、前置D1与D2契约                                                         | 映射D7，复用技术PoC验收目标选择/同目录临时提交/覆盖失败保护/超时迟到及清理，不重建PoC                                                                                                                                                                                      | 完整PDF与真实文件证据、命名取消准确、失败保留原文件，不接生产UI                                                                                                                                                                                                                               |
| M9 EX-T2a Windows统一导出接入 | Windows M8通过（2026-11-05 ✓）                                             | 启动选择Web/Tauri双组合根（选择归配置文件 ✓），共用ExportService；Tauri selectSave/deliverPdf、独立PDF回执及目标finally释放，沿用同一生成/确认（打印的就是同一份导出HTML ✓）；**隔离只有一道闸** ✓（能力清单文件已删 ✓，不加第二道 ✓）；非Windows只有Web根且**不许回落** ✓ | 六格式同命名/源快照/单次prepare/busy；真实保存/取消/覆盖/失败，错误不降级不覆盖源；**并排对照** ✓（同一份真实文档 ✓，Web 一份 ✓ vs 原生一份 ✓：字体嵌入 ✓、文本层 ✓ —— 差别即价值证明 ✓）。规划见《输出公式与打印方案》（`docs/design/export-outputs-formula-and-print-plan-2026-10-30.md`）✓ |
| M10 EX-T2b多平台包与发布配置  | M2、M9、E2及所声明OS验收                                                   | 核对bundle、离线资源/系统WebView条件，完成tag发布控制，保持默认不发布                                                                                                                                                                                                      | 对每个实际支持OS验证安装包/ZIP启动与文件操作；Web回归通过，未验OS明确标记                                                                                                                                                                                                                     |
| M11 最终审查与收口            | 已授权阶段完成                                                             | Luna独立代码/文档审查、自动回归、系统/产物证据核对及支持表；修复按小步提交                                                                                                                                                                                                 | 自动通过与完整发布分开；EX-W0/原生保存/WordWPS/跨OS缺项不标通过；不自动推送/创建release                                                                                                                                                                                                       |

执行按表列依赖；M线为平台迁移，E线为跨平台共享编辑交互。

建议实际推进顺序：M0→M1→M2→M3→M4→M5→M6；E0→E1→E2可在M0后独立推进，仍单次验证/提交；满足既有EX-T前置后M7→M8→M9→M10→M11。若EX-W3手工证据未补齐，可完成独立准备、共享UI与前置D1后停在M7前，不冒充桌面导出已验。

### §8 证据与退出条件

遇到依赖SDK必须泄漏至业务、路径/宽权限才能运行、HTML旁路、软换行破坏源映射、拖动触发重复生成或错误保存清除dirty时，修复本步而非放宽既有契约。回退只撤销迁移受控改动，不重置用户文件、不移动已有tag。

### §10 Future：其他系统静默PDF（当前路线最后）

Windows先做前置D1技术探索，再D7/M8产品化验收，通过后D8/M9生产接入，再按M10/M11限定声明范围收口。最后才安排macOS与Linux原生PDF评估，均为待验证：Mac比较WKWebView createPDF及printOperation多页输出；Linux验证WebKitPrintOperation明确PDF文件输出与发行版/打印后端差异。两者均复用冻结HTML与统一应用服务，成功提交才saved；隐藏宿主、字体/图片/分页及失败清理必须各自验证。未验不自动回退、不标不支持、不宣称已支持；新平台接入后补对应系统及包验收。此排序不取消完整EX-W3、EX-T或发布门槛。

### CM6 迁移接缝

CM6 编辑器迁移不落在本册：cm6 §0.3（随迁移带出规则的落点）归入《现行架构说明》（`docs/design/architecture-2026-12.md`）的未来规划一节承接，本册只留此接缝，不复制 cm6 的内容。
