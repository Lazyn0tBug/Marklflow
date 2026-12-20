# C(a) 桌面壳层人工验收

日期：2026-11-01。适用构建：`0.9.8-pre3`（GitHub Actions「Build Tauri Desktop」产出的 `markflow-<platform>-<sha>` 产物）。

## 0. 本轮要证明什么

**不是**"原生文件对话框可用"——那是 M4/M5/M9 的事。本轮只回答：**桌面包能不能装、能起、工作台能不能用、导出在桌面壳里实际发生了什么。**

已核实的现状（决定本单口径，不得再推测）：

| 事实                                                                                                                                                                                 | 出处                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| 原生适配器**未接线**：`invoke` 只出现在 `src/core/platform/tauri/` 内，`src/` 其余部分零引用 ⇒ 桌面壳走 **web 路径**（FSA / `window.print`），**不会**弹出 Tauri 原生打开/保存对话框 | `src/core/platform/tauri/files.ts`、`runtime.ts` |
| Rust 侧已有 5 个原生命令（`select_native_open` / `select_native_save` / `read_native_text` / `write_native_bytes` / `release_native_file`）与 `get_platform_info`，但生产组合未调用  | `src-tauri/src/files.rs`、`src-tauri/src/lib.rs` |
| 桌面包自带前端构建（`beforeBuildCommand: bun run build`），不依赖 CI 的 web 产物                                                                                                     | `src-tauri/tauri.conf.json`                      |
| 应用标识：`MarkFlow`，窗口标题「MarkFlow 墨流 - Markdown 排版与发布工作台」，默认 1280×840，最小 800×600                                                                             | 同上                                             |
| 能力清单为空：无 JS 侧文件系统/对话框权限                                                                                                                                            | `src-tauri/capabilities/default.json`            |

⇒ **凡是"应该出现原生对话框"的地方，本轮记录实际现象，不写成缺陷结论**（是否接线由 M4/M5/M9 决策）。

## 1. 环境与产物

| 项                                      | 记录                                                                |
| --------------------------------------- | ------------------------------------------------------------------- |
| 产物名                                  | `markflow.exe` 0.9.9（本地 `bun run tauri build`，page_build=427dee6；msi/nsis 已产出未安装） |
| 来源                                    | 本地构建（非 CI 产物）                                              |
| OS / 版本                               | Windows 11 家庭中文版 10.0.26300（WebView2 Edge 159.0.4402.55）     |
| 机器架构（Apple Silicon / Intel / x64） | x64                                                                 |
| 安装方式（dmg 拖入 / msi 安装 / 解包）  | 直接运行 `target/release/markflow.exe`                              |
| 应用版本与窗口标题                      | 0.9.9 /「MarkFlow 墨流 - Markdown 排版与发布工作台」✓               |

## 2. 启动与基本可用性

逐项记 **通过 / 异常 / 现象**：

1. 启动应用：窗口是否出现、标题是否如上、有无控制台报错弹窗、首屏是否加载出工作台。
2. 打开文档：侧边「文档」能否列出本地已存文档；点开后正文是否进入编辑器。
3. 编辑：输入字符，预览是否随之更新（渲染是否变 pending 再回 ready）。
4. 预览：A4 分页模式能否排版出页；页数是否合理；分页过程中是否有报错。
5. 双向同步滚动：编辑器与 HTML 视图滚动是否互相跟随；行号列是否与正文对齐。
6. 侧边大纲：点击章节标题能否跳转并高亮。
7. 标签页：新建/切换/关闭文档是否正常。

截图：本地留存即可（测试产物不入库 ✓）；要留证据，就把**结论**写进本清单 ✓。

## 3. 导出（记录实际行为，不预设）

对 **DOCX / HTML / PDF** 各做一次，记录**实际发生了什么**：

| 导出 | 现象记录（2026-12-20 真机）                                                                                     |
| ---- | --------------------------------------------------------------------------------------------------------------- |
| DOCX | 弹出**原生保存对话框**（接线已生效 ✓），落到「文档」目录，成功，右下角提示                                       |
| HTML | 同 DOCX：原生保存对话框、「文档」目录、成功、右下角提示                                                         |
| PDF  | 弹出**系统打印界面**（非保存框）；打印面板无文件名；**面板内取消后**应用仍显示「已提交 PDF 输出请求…」——按设计：浏览器判不出打印还是取消，界面不说成功（`exportService.ts:337-340`，出处：导出与打印方案 §51） |

同时记录：应用是否使用了 Tauri 原生对话框（预期：**不会**，适配器未接线）；若观察到原生对话框出现，反而说明接线已生效，需要记录并回报。
⇒ **2026-12-20 复核**：DOCX/HTML 均弹原生保存对话框——M3/M5 之后原生文件适配器已接线且成为设计行为，本节 2026-11-01 的"未接线"前提已过时，以实际架构文档为准。

## 4. 桌面特有边界

- 窗口缩放到最小（800×600）与拉大：分栏、预览、A4 排版是否仍正常；有无布局错乱。
- 深色模式（若桌面提供切换）下的预览与编辑区。
- 退出应用后是否有残留进程；重新启动是否回到上次文档。
- 与浏览器版的差异点（凡是"桌面上做不到但在浏览器里可以"的，逐条记）。

## 5. 回填格式

```text
日期/代码提交：2026-12-20 / 427dee6（分页修复与本清单回填同批提交）
产物名/SHA：`markflow.exe` 0.9.9 本地 tauri build（page_build=427dee6）
OS/版本/架构：Windows 11 家庭中文版 10.0.26300 / x64（WebView2 Edge 159.0.4402.55）
安装方式：直接运行 `target/release/markflow.exe`
应用版本/窗口标题：0.9.9 /「MarkFlow 墨流 - Markdown 排版与发布工作台」✓

启动：
- [x] 通过（窗口标题与文档一致，首屏工作台完整）

打开文档：通过
编辑与预览：通过
A4 分页：初验异常 ⇒ 已修复 ⇒ 复验通过（根因与证据见 §6）
双向同步：通过
大纲跳转：通过
标签页：通过

导出 DOCX：通过（原生保存框 → 「文档」目录，成功，右下提示）
导出 HTML：通过（同 DOCX）
导出 PDF：按设计记录（系统打印面板交接，取消不可观测——见 §3 表与 §6 后记）
原生对话框是否出现：是（DOCX/HTML 原生保存框 = 接线已生效，见 §3 复核注记）

窗口缩放：未验（§4 待跑）
深色模式：未验（§4 待跑）
退出与重启：未验（§4 待跑）
与浏览器版的差异：修复前桌面壳独有（CSP 差异，见 §6）

截图列表：无（按 §2 约定本地留存、不入库）
未验证项：§4 桌面特有边界待跑
```

## 6. 异常记录（2026-12-20 真机首验）

**现象**：§2 第 4 项 A4 分页报「排版失败：TypeError: Cannot read properties of null (reading 'insertRule')」，两次复现。应用日志有账：`target/release/log/markflow.11360.log.2026-12-20` 两条 WARN（`error_category=preview-failed`、`page_build=427dee6`）——横幅与日志两侧齐全 ✓。

**根因**：Tauri v2 的 CSP 自动加固往 `style-src` 里加 `'nonce-…'` ⇒⇒ 按 CSP 规范，源列表里出现 nonce 时 `'unsafe-inline'` 失效 ⇒⇒ 运行时新建的内联 `<style>`（Paged.js、MathJax 都这样做）全部被拦 ⇒⇒ `style.sheet` 为 null ⇒⇒ paged.js `PageCounter.scopeCounters`（afterParsed 时机）写计数器即崩。dev 模式 WebView2 直连 vite、浏览器/e2e 走 `vite preview`，都没有这层响应头，故只有桌面包炸——一周内的分页修正只验过 web 端，桌面壳首验才暴露。

**证据链**：CDP `Debugger.setPauseOnExceptions` 抓到精确抛出栈（`ji.constructor.insertRule` ← `scopeCounters` ← afterParsed）；元素级实验：新建 `<style>`（含带内容者）4/4 拿不到 `.sheet`，400ms 后依旧；实际响应头 `style-src 'self' 'unsafe-inline' 'nonce-…'`；MathJax 注入的 `.CtxtMenu_*` 样式同样被拦（未达 insertRule 故未报错）。

**修复**：`tauri.conf.json` 加 `"dangerousDisableAssetCspModification": ["style-src"]`（tauri-utils 2.10.2 `DisabledCspModificationKind` 为 bool|指令数组 untagged enum，认此形式；官方文档明示此门用于"已自行配好 CSP"的场景——本配置本来就声明 `'unsafe-inline'`）。复验：同一崩溃文档（公式+脚注+坏图+120 段长文）经 CDP 驱动真实桌面壳跑出 `ready | 共 10 页`，随后真机确认分页正常。守卫：`tests/unit/startup-background.test.ts` 钉住 style-src 的 `'unsafe-inline'` 与该配置键不被删。
```
