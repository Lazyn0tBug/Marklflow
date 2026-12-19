# Windows 静默 PDF 探针阶段记录

统一阶段记录，按小步增量追加。方案见[探针实施方案](../design/pdf-probe-implementation-plan-2026-11-02.md)，决策溯源见[输出方案 §8.2](../design/export-outputs-formula-and-print-plan-2026-10-30.md)（原决策记录已随 1.0.0 清理移出主树）。

本文件只记实际执行与证据，不改写既有结论。所有结论按其性质标注为**源码级**（读实现得出）或**运行级**（实际执行得出）。

> **角色（2026-12-19 修订）**：本文件是探针阶段的**证据索引与阶段结论行容器**。能力结论已提炼至[探针能力结论](../design/pdf-probe-capability-2026-12-19.md)，操作说明见[Windows检查说明](windows-build-check-2026-11-03.md)。逐轮日志流水、复跑诊断与机器状态已于 2026-12-19 移出正文（**git 历史承接**，移出节名清单见文末）；他文引用的"阶段记录 Lnnn"以瘦身前版本为准，git 可回溯。取证文件在 `docs/acceptance/pdf-probe/`，由 `scripts/pdf-probe-check.ts` 按 CLI 消费——文件路径引用保持有效。

## D0 基线与产物核对（2026-11-02）

- 基线提交 `a65c5ee5adfba8328b65ddfe939e4b1d5e3aa7e0`；macOS 26.6.2 arm64、Rust 1.94.0、Playwright chromium 1.64.1；只读核对与受控样本生成，不改产品代码。

### 九项核对结论

| 项                          | 结论                                                                                                                                                                                                                                                                                                                                                                                                            | 性质   | 证据                                                                                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D0-1 COM 接口覆盖           | 成立。`ICoreWebView2_7::PrintToPdf` 在 `webview2-com-sys 0.39.1/src/bindings.rs` 声明；`webview2-com` 经 `pub use webview2_com_sys::Microsoft`（`webview2-com-0.39.1/src/lib.rs:2`）再导出，路径为 `webview2_com::Microsoft::WebView2::ICoreWebView2_7`。`webview2-com` 手写包装层不暴露 `PrintToPdf`，须走 sys 层                                                                                              | 源码级 | registry `index.crates.io-*/webview2-com-sys-0.39.1/src/bindings.rs`                                                                                                                              |
| D0-1 备选路线               | **纠正**：锁定版本只有 webview2-com 一条路线。`windows 0.62.2` 不含 `Win32_System_Win32_WebView2` 特性，亦无 `src/Windows/Win32/WebView2` 目录。前轮"若 webview2-com 不含 ICoreWebView2_7 可改用 windows crate"的备选在锁定版本下不存在                                                                                                                                                                         | 源码级 | `windows-0.62.2/Cargo.toml`、`windows-0.62.2/src`                                                                                                                                                 |
| D0-2 PlatformWebview 形态   | 成立。`controller()` 与 `environment()` 均为包装层方法                                                                                                                                                                                                                                                                                                                                                          | 源码级 | `tauri-2.12.4/src/webview/mod.rs:184`、`:193`                                                                                                                                                     |
| D0-3 应用自定义命令默认行为 | **应用自定义命令在本地来源下默认放行，ACL 不构成隔离**。invoke 时的 ACL 判定仅在「插件命令 / `has_app_acl_manifest` / 非本地来源」三者之一成立时才检查；`has_app_manifest` 为 `acl.contains_key(APP_ACL_KEY)`，而生成的 `gen/schemas/acl-manifests.json` 中只有 `core:*` 与 `dialog`，**无应用作用域条目**（仓库无 `src-tauri/permissions/` 目录），故 `has_app_acl` 为 false，本地来源的应用自定义命令不走 ACL | 源码级 | `tauri-2.12.4/src/webview/mod.rs:2078-2083`；`tauri-utils-2.10.2/src/acl/mod.rs:352`；`tauri-2.12.4/src/ipc/authority.rs:462`、`:121`、`:213`、`:338`；`src-tauri/gen/schemas/acl-manifests.json` |
| D0-4 异步身份注入           | **纠正**：无同步或异步约束。`impl CommandArg for Webview<R>` 存在，`from_command` 返回 `command.message.webview()` 且注释写明 never fail；`CommandArg` trait 签名不含同步或异步约束                                                                                                                                                                                                                             | 源码级 | `tauri-2.12.4/src/webview/mod.rs:2604`；`tauri-2.12.4/src/ipc/command.rs:66`                                                                                                                      |
| D0-4 注入类型               | 支持 Q23 与 Q33。`WebviewWindow` 的 `CommandArg` 实现在调用方非 WebviewWindow 时返回错误，注入 `Webview` 无此失败模式                                                                                                                                                                                                                                                                                           | 源码级 | `tauri-2.12.4/src/webview/webview_window.rs:1606`                                                                                                                                                 |
| D0-5 invoke 通道            | 成立。`invoke` 直接调用 `window.__TAURI_INTERNALS__.invoke`；`window.__TAURI__` 只是 `withGlobalTauri` 控制的全局命名空间，底层通道不依赖它。internals 由 initialization script 注入，不受页面 CSP `script-src` 约束                                                                                                                                                                                            | 源码级 | `node_modules/@tauri-apps/api/core.js:340-341`；`tauri-2.12.4/src/app.rs:1733`、`:1808`                                                                                                           |
| D0-6 探针通道与签发入口     | 形态已由 Q14、Q17、Q18、Q20、Q21 定形，本轮无新增核对项                                                                                                                                                                                                                                                                                                                                                         | 决定   | 决策记录 §4、§5（现见输出方案 §8.2 溯源）                                                                                                                                                         |
| D0-7 主界面身份对应         | 源码级成立。`WebviewWindowBuilder::new` 把同一 label 传给 `WebviewBuilder::new`，`from_config` 取 config 的 label，故主界面前端 WebView 的 label 与窗口 label 同为 `main`，身份对为 `("main","main")`。运行时由 D1a-6 核对                                                                                                                                                                                      | 源码级 | `tauri-2.12.4/src/webview/webview_window.rs:105`、`:150`                                                                                                                                          |
| D0-8 附着式继承机制         | 机制已录：`resolve_access` 以 `cmd.webviews` 或 `cmd.windows` 任一匹配即通过，故同窗 webview 命中 `windows:["main"]` 的 capability；capability 亦可用 `webviews:[...]` 精确列举。按 Q27 未创建、未调用该形态                                                                                                                                                                                                    | 源码级 | `tauri-2.12.4/src/ipc/authority.rs:462-489`                                                                                                                                                       |
| D0-9 发行脚本与有效 feature | 成立（2026-11-02 核对）。三条 matrix `args` 均无 `--features` 或 `--all-features`（`--target`/`--bundles`/`--ci`/`-- --locked`）；`src-tauri/Cargo.toml` 当时无 `[features]` 段；`ci.yml` 无 cargo 构建步骤；`tauri-build.yml` 固定 toolchain 1.94.0。**现行形态见 D1b：`pdf-probe` feature 默认关闭，来源守卫不在其后**                                                                                           | 源码级 | `.github/workflows/tauri-build.yml:33-40`、`:55-58`；`.github/workflows/ci.yml`；`src-tauri/Cargo.toml`                                                                                           |

（D0-3 的四条后果、双保险补记与简化方向、两项/第三项工程事实、样本字体环境定论、工具链评审 R1—R3：定论已并入[探针能力结论](../design/pdf-probe-capability-2026-12-19.md) §1.1/§1.5 与[实施方案 §18](../design/pdf-probe-implementation-plan-2026-11-02.md)，流水随 git 历史承接。）

### 交接物（五项）

| 项            | 内容                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 固化分页 HTML | `docs/acceptance/pdf-probe/frozen-sample.html`，129184 字节；元数据同目录 `frozen-sample.meta.json`                                                                                                                                                                                                                                                                                                                 |
| 文件 SHA-256  | `78aff00c92253b499fb400c72117348bdad7af8c1b0a9ace50812d0f553b50c0`（`shasum -a 256` 独立复算一致，与交付宿主原件逐字节相同）。**只锁定这一个文件**                                                                                                                                                                                                                                                                  |
| 输入身份      | `mdHash` = `d70fc6c053386ce0b17b1a29b8e5d856d8310229a88732a58a4ea7693b288b6b`；`renderConfigVersion` = `00a5fd6b1931c6ed41caf7635ea88405a29883fe4b6d45575ff9a60f5a784f4e`。**同一输入的稳定标识**，跨运行、跨宿主一致                                                                                                                                                                                               |
| 预期值        | `data-export-pages="3"`；页面盒 3；HEAD 标记第 1 页、TAIL 标记第 3 页，各出现 1 次；随机 UUID 属性 635 处                                                                                                                                                                                                                                                                                                           |
| 环境说明      | **交付宿主**：Windows 11，内部版本 10.0.26300，x64；Playwright chromium 1.64.1（Chromium 156.0.8078.4）；vite 运行时 `node`；主题字体栈 `--mf-font: system-ui,"Microsoft YaHei","PingFang SC",sans-serif`；宿主实际解析到的平台字体 **Microsoft YaHei UI**（CJK 与拉丁，948 字形／58 节点）与 **Consolas**（代码，51／1）；WebView2 运行时 156.0.4314.58；样本源 `tests/fixtures/export-source/pdf-probe-sample.md` |
| 结论          | D1 可直接加载该固定文件，不在 D1 重新驱动前端生成。**本表已换成交付宿主产出的样本**（此前为 macOS 占位，不得用于 D1）                                                                                                                                                                                                                                                                                               |

### 命令与退出码

| 命令                                | 退出码 | 结果                                                                                                |
| ----------------------------------- | ------ | --------------------------------------------------------------------------------------------------- |
| `cargo fetch --locked`（src-tauri） | 0      | 取到 tauri 2.12.4、wry 0.57.1、webview2-com(-sys) 0.39.1、windows 0.62.2；未改仓库、未改 Cargo.lock |
| `cargo build`（src-tauri）          | 0      | 225 crates，32.51s；生成 `src-tauri/gen/schemas/`（构建产物，不入库）                               |
| `cargo test --locked`（src-tauri）  | 0      | 6 passed / 3 suites                                                                                 |
| `bun scripts/pdf-probe-sample.ts`   | 0      | 产出固化样本并自检（页数、标记、页盒数一致、字体证据已取）                                          |
| `bun run lint`                      | 0      | check:source、check:boundaries、oxlint 均通过                                                       |
| `bun run typecheck`                 | 0      | 四个 tsconfig 配置全部通过；`bun run test:unit` 69 文件 491 用例通过                                |

### 未验项与待 D1 验证的边界

- 全部结论为源码级；运行能力未验证
- D0-3 的运行期确认归 D1b（输出宿主实际拦截路径）
- D0-5 的探针页实际发起调用归 D1b
- D0-7 的运行时实际身份归 D1a-6
- D0-9 的当次发行环境归 D1b 与 D7

（上述四项已被 D1b/D1a-6 的运行证据覆盖，见下"证据总账"；D0-9 的当次发行环境仍按次核对。）

### D0 结论

九项核对全部有结论（源码级），交接物五项齐备且输入身份（mdHash、renderConfigVersion）跨运行一致、文件哈希可复算。生成工具已入库（`scripts/pdf-probe-sample.ts`），并已记录宿主实际解析到的平台字体。**归档已换成交付宿主产出的样本（2026-11-03），D1 可直接加载该文件开工。**

## D1a 来源限制与身份回报（2026-11-03）

生产代码，不受 `pdf-probe` feature 控制，D8 生产接入复用。（实现落点、五入口×四项接线证据、六条断言明细与逐轮验证表：结论已并入[探针能力结论](../design/pdf-probe-capability-2026-12-19.md) §1.2，明细随 git 历史承接。）

### D1a 退出结论

六条断言全部成立：D1a-1 至 D1a-5 由实现、定向源码审查与单元测试成立（其中 D1a-1 的注入行为已由交付宿主的真实调用一并印证）；D1a-6 由交付宿主运行值核对成立。类型检查、定向回归（Rust 13 项、TS 497 项）、lint、全量 e2e 均通过。

**本步只证明来源限制的判定逻辑与接线成立，不证明真实 IPC 隔离**：主窗口与输出宿主的实际允许/拒绝证据归 D1b，未测的真实宿主不作已测宣称。

## D1b 授权夹具与权限探针（2026-11-03）

仅测试路径受默认关闭的 `pdf-probe` feature 控制。正常授权释放、来源检查与业务清理始终保留。（TBD-14 处置见[实施方案 §13.2](../design/pdf-probe-implementation-plan-2026-11-02.md)；实现落点、本机流程验证、两次复跑流水与缺陷修复随 git 历史承接；"装配缺陷与隔离失败"判读对照表见[实施方案 §8](../design/pdf-probe-implementation-plan-2026-11-02.md)。）

### 交付宿主复跑结论（2026-11-03）

D1b 六条断言在交付宿主上全部通过；人工项（未弹原生对话框）已确认并附阳性对照（主窗口放行时原生对话框确实会弹）；日志已归档。

## L1/L2 日志基座（2026-11-03）

设计与取信契约见[日志基座设计](../design/log-base-plan-2026-11-03.md)（§4—§5 为现行契约）；实现 L1 见 `src-tauri/src/logging.rs`（提交 `a8616ae`）、L2 见 `src-tauri/src/lib.rs` 的 `log_event`（只写日志、发不出任何能力）。机器校验器 `scripts/pdf-probe-check.ts` 按证据矩阵逐条判定 D1b-1—D1b-6，三态结论，另有契约体检与脱敏扫描；退出码 0/1/2。L1 的 26 项单测与 L2 校验器的 12 项单测通过；真实 8 MiB 触发的端到端轮转、崩溃尾部不保证、脱敏最终验证属取证时核对。（落地明细随 git 历史承接。）

## D1c/D1d（2026-11-03—04）

（TBD-12 消解：输出路径由调用方给 `PCWSTR`，同目录临时 + rename 可行，完成经回调无 operation 对象；TBD-11 消解（原生实测）：原生受控脚本执行不受冻结 HTML CSP 约束、就绪判据须带文档身份；打印设置钉死 A4 零边距；发起在 UI 线程、等待在后台线程；交叉编译检查 `scripts/check-windows-com.ts`——以上定论已并入[探针能力结论](../design/pdf-probe-capability-2026-12-19.md) §1.3/§1.4 与[实施方案 §6](../design/pdf-probe-implementation-plan-2026-11-02.md)，诊断流水随 git 历史承接。）

- **D1d 内容核对改为人工**（2026-11-04 决定）：不装 poppler、不自建 PDF 解析器；取舍见[PDF 内容核验的实现选择](pdf-content-check-decision-2026-11-04.md)。已成立：页数与页面尺寸（3 页 A4）、静默性、产出与提交；未独立核对：正文逐字内容、字体报告、公式图表渲染正确性（人工核对补）。
- `custom-protocol` 特性缺失**不是缺陷**：Tauri v2 CLI 直接启用依赖构件的特性，发行构建实测通过、前端确认内嵌。
- **交付宿主第五次复跑（2026-11-04）：静默 PDF 产出成立**——`probe_pdf ok=true bytes=205821 committed=true`；就绪→打印→提交→清理全程通过，机器核对错误 0、告警 0。

## D1 阶段结论（2026-11-04）：**通过**

按[探针实施方案](../design/pdf-probe-implementation-plan-2026-11-02.md) §7.2 的三档：**通过**（D1d-1—D1d-7 成立，且 D1a／D1b／D1c 证据齐备）。这一档的后果是"**允许进入 D7 评估；不自动推进**"——进 D7 要另行决定。

### 证据总账

| 段    | 断言                                 | 结论                                          | 证据（归档）                                                                         |
| ----- | ------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| D1a   | 六条（身份回报、来源限制、命令签名） | 成立 ✓                                        | 交付宿主运行期身份核对 ✓                                                             |
| D1b-1 | 通道阳性                             | 通过 ✓                                        | 探针构建日志 ✓                                                                       |
| D1b-2 | 主窗口同命令允许                     | 通过 ✓                                        | 同上 ✓（`allow` + `ok` + `bytes=25` ✓）                                              |
| D1b-3 | 输出宿主同命令拒绝                   | 通过 ✓                                        | 同上 ✓（`deny` + `native-source-denied` ✓ + 无泄露 ✓）                               |
| D1b-4 | 选择器补充                           | 机器部分通过 ✓ + **人工确认未弹原生对话框** ✓ | 同上 ✓ + 阳性对照（主窗口放行时确实会弹 ✓）                                          |
| D1b-5 | feature 关闭构建                     | 通过 ✓                                        | 默认构建日志 ✓（无探针痕迹 ✓ + 主窗口放行 ✓）                                        |
| D1b-6 | 清理证据                             | 通过 ✓                                        | 探针构建日志 ✓                                                                       |
| D1c-1 | 就绪判据                             | 通过 ✓                                        | 探针构建日志 ✓（`complete` ✓、`fonts=loaded` ✓、页面盒 3 个 794×1123 ✓、图片 1/1 ✓） |
| D1c-2 | 取得实际 PDF                         | 通过 ✓                                        | 探针构建日志 ✓（205821 字节 ✓、`committed=true` ✓、284 ms ✓）                        |
| D1c-3 | 同卷、提交受控、失败时原文件不变     | 通过 ✓                                        | 同目录临时文件 + rename ✓（失败路径见下 ✓）                                          |
| D1c-4 | 清理、无残留、迟到回调不改回执       | 通过 ✓                                        | 探针专用宿主显式关闭 ✓、临时文件删除或 rename ✓、超时即失败 ✓                        |
| D1c-5 | 无窗口闪现、无打印面板               | **人工确认无** ✓                              | 探针运行期间屏幕观察 ✓                                                               |
| D1d   | 内容核验                             | **人工核对** ✓                                | 页数与 A4 ✓、首末标记落在第 1／3 页 ✓、公式与图渲染正常 ✓、正文可选中复制 ✓          |

机器核对（两份交付宿主日志合并）：**八条断言全通过，错误 0、告警 0，退出码 0**。

### 这轮结论的边界（不掩盖）

1. **D1b-2 的"内容逐字相符"只有页面自述依据**：原生不记正文，能证明的是"放行、读成功、返回 25 字节"。
2. **公式与图不能选中复制，这是它们的本来形态**：公式在样本里是 SVG（PDF 里成路径），图是 PNG（位图）。D1d-3 要的是**正文**与 CJK 可提取，D1d-5 要的是**渲染正确**，两条都不要求图形可选。
3. **产出的 PDF 文件不入库**：留 hash 与环境记录，内容核对由人在交付宿主上做。归档那轮的 `probe_pdf` 只有字节数与 committed，没有 sha256 字段——sha256 是其后才加进探针的，归档证据证明不了它，不追认。
4. **交付宿主上的 Rust 是 1.98.1**，不是 CI 的 1.94.0——本机结果不视作 CI 工具链的结果。
5. **Windows 完整产品化保真证据归 D7**，本轮结论不覆盖它。
6. **生产 UI 尚无原生文件路径**——生产接线归 D8。

## D7 与 M9（2026-11-04—05）

（D7-0 差异冻结清单已并入[输出方案](../design/export-outputs-formula-and-print-plan-2026-10-30.md)；D7-1 打印机制抽成 `src-tauri/src/pdf_print.rs`、产品入口 `print_native_pdf`、证据链返工四缺陷与原生侧评审五处——定论已并入[探针能力结论](../design/pdf-probe-capability-2026-12-19.md) §1.4/§1.6，返工流水随 git 历史承接。输入面换 `conf/markflow.toml` 见[运行期配置](../design/runtime-config-2026-11-05.md)。）

### 交付宿主复验结论（2026-11-05）

- 机器判定：D1b-1—D1b-6 与 D1c-1、D1c-2 **全通过**，错误 0、告警 0、提示 1（已知的"内容准确只有页面自述依据"）。
- **能力清单文件**：删前删后各两轮逐条一致（记录条数、页面侧 web 事件条数、守卫判定、`log_health`、校验器判定全同），原生保存对话框删后照常弹——它什么都不管，已删。
- **D7-1 验收项已取**：命名（默认名落目标）、取消（机器证据 `granted=false` + 无打印命令 + 一个字节没写）、同目录临时提交（`committed=true` + `pdf_temp_removed=true`）、覆盖失败保护（`print-not-committed`、临时已清、**旧文件前后哈希相同**为人工项）、资源/超时/迟到清理、完整 PDF（3 页 A4、1:1、零边距）、字体与文本（三字体全嵌入子集、正文与 CJK 可提取、`/ToUnicode` 四处）。
- 两份 PDF 大小相同、hash 不同是预期的（创建时间与文档 ID 每次新生成）；sha256 标识这一份产物，不复现同一份产物。

### M9 生产接入取证结论（2026-11-05）

六轮日志全部是产品构建（`feature=default`）——静默打印随产品走。原生三轮：`select_native_save granted=true` → `print_native_pdf result=ok committed=true pdf_temp_removed=true` → `release_native_file ok`；取消轮 `granted=false` 且无打印命令；失败轮 `print-not-committed`、旧文件前后哈希相同（人工核对）。Web 三轮各只有三条记录——未调任何原生命令。两份 PDF 并排（同一文档）：原生 `Skia/PDF`、字体全嵌入、有文本层、矢量为主；Web `Microsoft: Print To PDF`、无字体、无文本层、整页 JPEG——**一个根给文档，另一个给文档的照片**。失败语义不同：Web 写不进去浏览器再弹一次对话框，原生一次说清。六格式（含字节格式）都走原生保存对话框。归档：`docs/acceptance/pdf-probe/` 下六份日志与 `delivery-host-windows-m9.meta.json`（PDF 不入库，只留事实与哈希）。

## 关键取证文件索引（`docs/acceptance/pdf-probe/`）

| 文件                                                       | 内容                                             |
| ---------------------------------------------------------- | ------------------------------------------------ |
| `frozen-sample.html` + `frozen-sample.meta.json`           | 固化分页样本与元数据（交接物五项）               |
| `local-macos-pdf-probe.jsonl` + `.meta.json`               | macOS 占位/流程验证（D1 不得加载 macOS 样本）    |
| `delivery-host-windows-pdf-probe.txt` / `-v2.jsonl`        | 交付宿主探针轮（D1b/D1c 证据）                   |
| `delivery-host-windows-default-with-probe-page.txt` / `-v2.jsonl` | 默认构建轮（D1b-5 证据）                  |
| `delivery-host-windows-dialog-positive-control.txt`        | 阳性对照（主窗口放行时对话框会弹）               |
| `delivery-host-windows.meta.json`                          | 上述轮次元数据                                   |
| `delivery-host-windows-configured-{probe-round,product-print-round}.jsonl`、`-default-build-round.txt`、`.meta.json` | 配置文件输入面复验（探针/产品/默认构建轮） |
| `delivery-host-windows-capability-removed-{probe,product}-round.jsonl` | 删能力清单对照（逐条一致）           |
| `delivery-host-windows-product-print-{cancelled,cancelled-repeat,not-committed}.jsonl` | 产品形态取消/失败轮   |
| `delivery-host-windows-m9-{native,native-cancelled,native-not-committed,web,web-failed}.jsonl`、`-m9.meta.json` | M9 生产接入六轮 |

机器验收：`bun scripts/pdf-probe-check.ts <日志文件或目录...>`（用法与退出码见[日志基座设计](../design/log-base-plan-2026-11-03.md) §5.3）。

## 待补（未验项清单，2026-12-19 按记录现状整理）

- D1a 已完成（运行期身份核对通过）；D1b 已完成（交付宿主六条断言通过，人工项确认）；L1/L2 已实现且校验器可读两种形态。
- D1c 已完成（第五次复跑产出成立）；D1d 已按人工核对收口；D1 阶段结论：通过（2026-11-04）。
- D7-1 验收项与返工四项验证已在交付宿主复验轮完成（2026-11-05）。
- 仍开放：**生产 UI 的原生组合接入（D8/M9 生产根）**——探针产品形态取证已过，生产组合根接入待实施（见[输出方案 §8](../design/export-outputs-formula-and-print-plan-2026-10-30.md) D8 行）；当次发行环境的 feature 核对按次执行；Windows 完整产品化保真的完整样本部分归 D7。
- 全仓库评审的其余待修项记于[全仓库代码评审记录](codebase-review-2026-11-02.md)，本文件只记探针相关者。

## 移出节名清单（2026-12-19 瘦身，原文随 git 历史承接）

D0-3 的四条后果（含双保险补记与简化方向）、两项工程事实、第三项工程事实、样本的字体环境、交付宿主首次取样/宿主事实/字体实测/归一化/加强自检/取样步骤、工具链评审发现、D1a 实现落点与五入口×四项证据与六条断言与本轮验证、TBD-14 处置、D1b 实现落点/证据矩阵/本机验证/两处缺陷/交付宿主首次复跑、L1/L2 落地明细与校验器六处偏差与本机实跑/交付宿主取证步骤/已知边界、交付宿主第二次复跑（白屏诊断与修复）、交付宿主第三次复跑（取证成立/顺带三处/凭据脱敏/D1b-4 人工项）、两处加固与一项路径修正、TBD-12 消解、TBD-11 消解、D1c 实施落点与设计错误与图谱复审与待真机风险、D1d 改人工的讨论全文与爆内存缺陷、custom-protocol 查证全文、D1b-5 默认构建证据全文、交付宿主第三/四/五次复跑流水、D7-0/D7-1 及返工与原生侧评审流水、输入面换配置文件流水、复验轮次明细、接线前的现状与 M9 取证全文。
