# 日志与可观测性架构规格

本规格定义 MarkFlow 从 Web 前端、开发态日志服务到 Tauri 桌面原生层的端到端日志与可观测性设计原则、跨端契约、并发可靠性要求与门禁不变量。

---

## 1. 一级设计原则

1. **Web 端只负责单向发射日志，不接触也不感知文件系统**：
   - Web 前端（含桌面壳内运行的 WebView）只能通过单向发射端口向外发送受控结构化日志事件，**不得持有、读取、接收任何本地日志目录绝对路径，也不提供从 Web 端唤起系统文件管理器打开日志目录的 IPC 命令**。
   - 物理日志目录路由、UTC 按日轮转、按 PID 分文件写入、保留期清理与健康快照汇总完全封闭在原生 `src-tauri/src/logging/`（以及开发态 `scripts/devLog.ts`）内部。
   - 历史 `open_log_directory` 命令、`LogDirectoryPort`、`supportsLogDirectory` 及旧 `INV-LOGDIR-1..5` 随本规格退场；桌面用户按 [运行期与 UI 规格](runtime-and-ui.md) §1 约定路径定位日志目录。
2. **隐私边界不可破**：
   - 落盘日志严禁写入用户文档正文、完整文件系统路径（含 OS 用户名）、原始异常堆栈、认证凭证或自由格式用户文本；`source` 仅承载受控代码位置或有界机器标识。
   - 原生侧 `WebEventPayload` 维持封闭枚举与 `#[serde(deny_unknown_fields)]`，跨端词表继续由 `scripts/check-message-vocabulary.ts` 直接对账。
3. **排障锚点单向闭环，内存诊断通道按需保留**：
   - 保留 `src/platform/web/diagnostics.ts` 的 40 行纯内存 `diagnostic()` 环缓冲（零文件系统接触），用于导出等复杂流程在 DevTools 与用户报错上下文中的现场留痕。
   - 通过受控 `diagnostic_id`（格式 `e-\d+`）贯通界面通知编号与桌面落盘日志；桌面端 `tauriMessagePort.report()` 同时把完整上下文（`diagnosticId`、`detail`、`cause`）输出到浏览器控制台 `console.error` 供 DevTools 排障，但绝不写入原生磁盘日志。
4. **各记各的账，零重复埋点**：
   - 原生受保护命令由 Rust 侧 `command_span` 唯一记录命令起止、来源判定、`call_id`、`elapsed_ms` 与 `operation_result`。
   - Web 端调用原生命令不再前后各补发 `log_event(call_started)` 与 `log_event(call_finished)`（消除单次调用 3 次 IPC 及限流自杀），统一经轻量调用辅助生成并透传 `callId`。
   - `call_started` / `call_finished` 仅保留给没有单一原生主命令的多步纯前端流程（如 `page_export`）。
5. **单一配置与级别真相**：
   - `conf/markflow.toml`（含用户覆写层）的 `[log] level` 同时约束原生 `tracing` 事件与前端 `web_event`：`level = "off"` 全量关闭，`level = "warn"` 仅保留 `WARN`/`ERROR` 级别（如 `page_error`），`page_ready` / `resource_status` 等 `INFO` 事件按标准级别统一过滤。

---

## 2. 端到端通道拓扑

```text
Web / 应用层
  ├── ErrorCapture / reportFailure / reportEvent
  │     └── MessagePort（单向发射，不感知文件系统）
  │           ├── 桌面壳：tauriMessagePort ──▶ invoke('log_event', payload) ──▶ Rust logging/web.rs
  │           │     └─ report() 额外写 console.error（仅本地 DevTools 可见，不落盘）
  │           ├── 开发 Web：webMessagePort ──▶ console + POST /__dev/log ──▶ scripts/devLog.ts
  │           └── 生产 Web：webMessagePort ──▶ console
  └── diagnostic()（纯内存 40 行环 + console.info('[diag]')，零磁盘接触）

原生层（src-tauri/src/logging/）
  ├── tracing RecordLayer（max_level 门禁） ──┐
  └── record_web_event（准入 + 限流 + max_level）──┴─▶ RecordEmitter ──▶ Bounded SyncChannel(1024)
                                                                            │
                                                                    独立 writer 线程
                                                                            ├── 按日按 PID 落盘
                                                                            ├── WARN/ERROR 立即 flush
                                                                            └── 定时/退出写唯一 log_health
```

---

## 3. 跨端契约与类型收紧

### 3.1 `WebEventPayload`（TS ↔ Rust）

| 字段             | TS 类型            | Rust 类型                  | 约束与说明                                                                                                  |
| :--------------- | :----------------- | :------------------------- | :---------------------------------------------------------------------------------------------------------- |
| `event`          | `WebEventKind`     | `WebEventKind`             | 封闭 6 项：`page_ready`、`page_error`、`call_started`、`call_finished`、`resource_status`、`startup_timing` |
| `call_id`        | `string?`          | `Option<String>`           | 仅 8..64 位 ASCII 字母数字与 `-`/`_`，用于跨端关联或 `page_calls` span                                      |
| `diagnostic_id`  | `string?`          | `Option<String>`           | 受控诊断锚点，严格校验 `^e-[1-9][0-9]{0,11}$`（如 `e-3`），非法值静默忽略                                   |
| `command`        | `WebCommandName?`  | `Option<WebCommand>`       | 收紧为封闭联合类型，与 Rust `WebCommand` 一致                                                               |
| `result`         | `WebCallResult?`   | `Option<WebResult>`        | 收紧为 `'ok' \| 'denied' \| 'error' \| 'cancelled' \| 'blocked'`                                            |
| `error_category` | `MessageCategory?` | `Option<WebErrorCategory>` | 收紧为封闭错误类别词表，与 `web_error_categories!` 对账                                                     |
| `export_format`  | `ExportFormat?`    | `Option<WebExportFormat>`  | 封闭导出产物词表，与 `export_formats!` 对账                                                                 |
| `source`         | `string?`          | `Option<String>`           | 有界且单行清洗的代码位置或机器标识；**严禁塞入原始中文提示或文件名**                                        |
| `timings`        | `StartupTimings?`  | `Option<StartupTimings>`   | 仅 `page_ready` 携带                                                                                        |
| `build`          | `string?`          | `Option<String>`           | 页面构建标识，经单行清洗后记为 `page_build`                                                                 |

### 3.2 原生 IPC 调用透传统一

- `src/platform/tauri/invokeNative.ts` 提供统一薄封装：按需生成 `callId` 并附带进受保护命令参数，替代分散在 `files.ts` / `workspaceStore.ts` 中重复的 `call_started` + 业务调用 + `call_finished` 包装器；同时统一覆盖 `imageExport.ts`、`diagrams.ts`、`fonts.ts` 与 `windowChrome.ts`。
- 浏览器/桌面共用的纯前端多步操作（如 `page_export`）继续通过 `openPageCall` 发出 `call_started` / `call_finished`。

---

## 4. 算法、并发与执行可靠性契约

1. **优雅退出（`logging::shutdown`）**：
   - 使用独立 `AtomicBool` 停止信号通知 writer 线程退出（配合尽力发送唤醒空记录），即使 1024 槽通道已满，writer 线程在排空当前积压后也能立刻感知停止并退出，绝不因哨兵 `try_send` 丢弃而白等完整 `SHUTDOWN_TIMEOUT`（2 秒）。
   - 退出时的最终 `log_health` 仅由 writer 线程退出收尾路径写入一次（`observed_by = "shutdown"`），消除退出双条 `log_health`。
2. **双桶预检限流（单调时钟）**：
   - `RateLimiter` 采用 `std::time::Instant` 单调时钟；在同一锁内先确认全局桶（100/s）与单身份桶（20/s）均有余量再同步扣减，防止单个刷屏身份空耗全局配额。
3. **前端错误捕获防风暴与恢复（`ErrorCapture`）**：
   - `(category, source)` 去重表不再永久会话级拉黑，改为带 **TTL（默认 30 秒）与容量上限（默认 256 条）** 的滑动抑制窗口；限流与去重统一改用单调时钟 `performance.now()`（可注入测试时钟），不受系统校时回拨影响。
4. **跨平台堆栈归因（`callsite.ts`）**：
   - `isOurBuildUrl()` 除 `http://` / `https://` 外同步识别 Tauri v2 macOS/Linux 发布态协议 `tauri://` 与 `asset://`，消除非 Windows 发布版 `source` 恒为 `undefined` 的缺口。
5. **单行文本日志安全与 `devLog.ts` 对齐**：
   - Rust `text_record` 对所有字段值做控制字符/空白单行转义（替换 `\r`/`\n`/`\t` 等控制字符），防止原生错误消息折断单行文本日志。
   - `scripts/devLog.ts` 对齐单行控制字符转义（覆盖 `build` 与全部字符串字段）、在 `req.on('data')` 流式累计阶段即时拦截超过 `MAX_PAYLOAD_BYTES` 的请求体、以 Promise 链串行化落盘防并发乱序，并按当前 UTC 日期动态解析日志文件名实现跨日滚动。
6. **异步语义与首帧非阻塞**：
   - `reportFailure()` 真实 `await reportToPort(...)`（内部错误被吞并，不向业务抛错），保证调用方 `await reportFailure(...)` 与上报完成语义一致。
   - `createTauriMessagePort()` 后台预热 `get_runtime_prefs` 超时配置而不串行阻塞首条 `page_ready` 发送（预热完成前使用默认 200ms 兜底超时）。
   - `App.tsx` 工作区加载告警不再把原始中文警告文本（含文件名）塞入 `source`，改用固定机器定位标识（如 `workspace:load_warning`）。

---

## 5. 分步实施路线与门禁不变量

| 阶段                       | 范围                     | 核心交付                                                                                                                                                                                                                                                                                                                     |
| :------------------------- | :----------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Step 1（Doc First）**    | 规格与既有原生变更补齐   | 落盘本规格，补齐 `native-executor-ports.md` / `data-and-storage.md` / `runtime-and-ui.md` 中三档线程模型、受保护 `encode_avif`、ZIP 全路径冒号规则与日志级别契约                                                                                                                                                             |
| **Step 2（设计层）**       | 通道原则、锚点与契约收紧 | 移除 `open_log_directory` 与 Web 端日志目录入口；`WebEventPayload` 新增受控 `diagnostic_id`；桌面 `report()` 同步输出 `console.error`；`emit_web` 接入 `max_level` 门禁；抽 `invokeNative()` 撤除原生 IPC 重复 `call_started`/`call_finished`；收紧 `WebEvent` TS 联合类型；同步更新 `invariants.md` 与 `check-contracts.ts` |
| **Step 3（算法与并发层）** | 退出、去重与跨平台归因   | 修复 `logging::shutdown()` 停止信号与单条 `log_health`；`ErrorCapture` 改 TTL + 上限 + 单调时钟；`callsite.ts` 兼容 `tauri://` / `asset://`                                                                                                                                                                                  |
| **Step 4（编码与执行层）** | 转义、隐私与 devLog 对齐 | 修复 `App.tsx` `source` 隐私越界；`text_record` 单行转义；`devLog.ts` 流式上限/串行队列/按日滚动/全字段转义；修正 `reportFailure` `await` 与 `tauriMessagePort` 超时预热                                                                                                                                                     |

### 拟纳门不变量（Step 2 随代码与单测同步登记至 `docs/specs/invariants.md`）

<!-- 契约门：不纳 -->

| 编号        | 规则                                                                                                                                    | 计划强制点                                                               |
| :---------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------- |
| `INV-LOG-1` | **Web 端只发射日志、不接触文件系统**：不存在 `open_log_directory` 原生命令与前端日志目录路径端口                                        | `scripts/check-command-admission.ts`, `tests/unit/host-platform.test.ts` |
| `INV-LOG-2` | **诊断锚点贯通**：受控 `diagnostic_id`（`e-\d+`）进入 `reportPayload` 并被原生 `web_event` 保留，非法格式被拒/忽略                      | `tests/unit/log-payload.test.ts`, `src-tauri/src/logging/web.rs`         |
| `INV-LOG-3` | **级别单一真相**：`[log] level` 同时约束原生 `tracing` 与 `web_event`（`off` 全停，`warn` 过滤 `INFO` 类 web 事件）                     | `src-tauri/src/logging/web.rs`                                           |
| `INV-LOG-4` | **无重复原生命令埋点**：`files.ts` / `workspaceStore.ts` 经统一 `invokeNative` 透传 `callId`，不再发重复 `call_started`/`call_finished` | `tests/unit/tauri-invoke-native.test.ts`                                 |
| `INV-LOG-5` | **去重有界且可恢复**：`ErrorCapture` 抑制窗口带 TTL 与上限并使用单调时钟，不永久静默整次会话                                            | `tests/unit/capture.test.ts`                                             |

---

## 6. 验证与支持边界

- **自动化覆盖**：TS 类型检查、静态门禁（含 `check:contracts`、`check:command-admission`、`check:vocabulary`、`check:native-isolation`、`check:boundaries`）、Vitest 单测（`logPayload`、`tauriMessagePort`、`invokeNative`、`errorCapture`、`callsite`、`devLog`）与 Rust 单测（`logging::web`、`logging::record`、`logging::sink`、`logging::mod`）。
- **需在配备 Rust 工具链与真实桌面环境独立验收**：`bun run check:rust`（`cargo fmt --check`、`cargo test --locked`、`cargo clippy --all-targets -- -D warnings`）及 macOS/Linux/Windows 打包态日志落盘与 DevTools 排障实测。
