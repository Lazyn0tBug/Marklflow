# MarkFlow 文档导航

本目录仅保留面向公开仓库维护者与用户的精简、现行有效文档。历史阶段评审与归档记录可通过 Git 历史追溯。

## 按任务查找

| 你要做什么                               | 文档入口                                                     |
| ---------------------------------------- | ------------------------------------------------------------ |
| 了解功能、快捷键与写作语法               | [README.md](../README.md) / [TUTORIAL.md](../TUTORIAL.md)    |
| 参与贡献与本地开发上手                   | [CONTRIBUTING.md](../CONTRIBUTING.md)                        |
| 查看代理与仓库协作红线                   | [AGENTS.md](../AGENTS.md)                                    |
| 理解整体分层、引擎包与原生架构           | [架构说明](architecture.md)                                  |
| 运行本地验证档位、静态门禁与 CI          | [CI 与验证说明](ci.md)                                       |
| 追查 CI 防线的出处与历史事故归因         | [CI 事故档案](ci-incidents.md)                               |
| 查阅受门禁校验的全部 `INV-*` 规格        | [核心不变量规格](specs/invariants.md)                        |
| 查阅版面读数端口与测量实现清单           | [版面读数规格](specs/layout-readings.md)                     |
| 查阅全局快捷键注册表与分发语义           | [全局快捷键规格](specs/global-shortcuts.md)                  |
| 查阅常驻工具坞（指示盘与工具环）规格     | [常驻工具坞规格](specs/command-dock.md)                      |
| 查阅运行期配置、间距、文件名与同步规则   | [运行期与 UI 规格](specs/runtime-and-ui.md)                  |
| 查阅原生执行器端口与双端边界契约         | [原生执行器端口契约](specs/native-executor-ports.md)         |
| 查阅数据、存储与配置规格                 | [数据、存储与配置规格](specs/data-and-storage.md)            |
| 查阅编辑区主题、语法高亮与字体管理规格   | [编辑区主题与字体规格](specs/editor-theme-and-typography.md) |
| 查阅界面状态契约、投影令牌与主题治理规格 | [UI 交互与视觉契约](specs/ui-contract.md)                    |
| 查阅端到端日志与可观测性架构规格         | [日志与可观测性规格](specs/logging-and-observability.md)     |
| 查看版本发布记录                         | [CHANGELOG.md](../CHANGELOG.md)                              |

## 目录结构

```text
docs/
  README.md                        本索引文件
  architecture.md                  分层模型、@marklflow/engine、主题与字体、导出插件及 Tauri 原生架构
  ci.md                            6 条 CI lane、本地选档、静态门禁、发版规则与 CI 编写约束
  ci-incidents.md                  CI 事故编号注册表：机制、防线与归因三分类
  specs/
    invariants.md                  check:contracts 校验的全部 132 条核心不变量（INV-*）
    layout-readings.md             layout-readings.test.ts 对账的版面读数清单
    global-shortcuts.md            全局快捷键注册表、分发语义与不变量（INV-SHORT-*）
    command-dock.md                常驻工具坞：指示盘与工具环、全屏原语与不变量（INV-DOCK-*）
    runtime-and-ui.md              conf/markflow.toml 配置、工作台间距、导出文件名、文件同步与草稿模式、HTML 边界与 E2E 判据
    native-executor-ports.md       三档线程模型、原生窗口同步、流式 ZIP、AVIF 编码、本机图形与系统字体端口契约
    data-and-storage.md            桌面两根 / Web 三槽存储拓扑、偏好/会话/原生工作区原子落盘与两层配置契约
    editor-theme-and-typography.md 编辑区双层主题令牌、CodeMirror 6 语法高亮与三域全应用字体管理规格
    logging-and-observability.md   端到端日志与可观测性架构、Web 零文件系统接触原则与可靠性契约
```

## 验证与支持边界

- **自动化验证覆盖**：TypeScript 4 套工程类型检查、`@marklflow/engine` 独立包校验、21 项静态架构/契约门禁、Vitest 单元测试、Playwright Chromium 端到端测试（Linux + Windows）、Rust `cargo test` / `clippy`（Linux + macOS + Windows）。
- **需按真实环境独立验收**：Windows 原生静默 PDF 打印、Microsoft Word / WPS 对导出 DOCX 原生公式（OMML）的可编辑性与显示效果、实体打印输出及各桌面平台安装包。
