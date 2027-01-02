# 日志与可观测性架构规格

本规格定义 MarkFlow 从 Web 前端、开发态日志服务到 Tauri 桌面原生层的端到端日志与可观测性设计原则、跨端契约与并发可靠性要求。

---

## 1. 一级设计原则

1. **Web 端只负责单向发射日志，不接触也不感知文件系统**：
   - Web 前端（含桌面壳内运行的 WebView）只能通过单向发射端口向外发送受控结构化日志事件，**不得持有、读取、接收任何本地日志目录绝对路径，也不提供从 Web 端唤起系统文件管理器打开日志目录的 IPC 命令**（`INV-LOG-1`）。
   - 物理日志目录路由、UTC 按日轮转、按 PID 分文件写入、保留期清理与健康快照汇总完全封闭在原生 `src-tauri/src/logging/`（以及开发态 `scripts/devLog.ts`）内部；桌面用户按 [运行期与 UI 规格](runtime-and-ui.md) §1 约定路径定位日志目录。
2. **隐私边界不可破**：
   - 落盘日志严禁写入用户文档正文、完整文件系统路径（含 OS 用户名）、原始异常堆栈、认证凭证或自由格式用户文本；`source` 仅承载受控代码位置或有界机器标识。
   - **字符串拒绝的内容前缀属于有界机器标识**（`rejection:string:<前 160 字>`，压平空白、去控制符）：原生命令与应用代码写的拒绝串是机器诊断文本，是字符串拒绝**唯一的定位依据**（Error 拒绝已有 `名字@帧` ✓）；含用户数据的拒绝属调用点违规，不是日志层能挡的。
   - **对象拒绝的有界 JSON、标量拒绝的字面量同属有界机器标识**（`rejection:object:<前 160 字 JSON>`、`rejection:<种类>:<字面量>`，2027-01-01）：机器代码写的对象/标量拒绝说的是状态码与字段名，是这类拒绝**唯一的定位依据**；环形引用序列化不了就明写 `rejection:object:unserializable`；含用户数据的拒绝同属调用点违规（`INV-LOG-6`）。
   - 原生侧 `WebEventPayload` 维持封闭枚举与 `#[serde(deny_unknown_fields)]`，跨端词表由 `scripts/check-message-vocabulary.ts` 直接对账。
3. **排障锚点单向闭环，内存诊断通道按需保留**：
   - 保留 `src/platform/web/diagnostics.ts` 的 40 行纯内存 `diagnostic()` 环缓冲（零文件系统接触），用于导出等复杂流程在 DevTools 与用户报错上下文中的现场留痕。
   - 通过受控 `diagnostic_id`（格式 `e-\d+`）贯通界面通知编号与桌面落盘日志（`INV-LOG-2`）；桌面端 `tauriMessagePort.report()` 同时把完整上下文（`diagnosticId`、`detail`、`cause`）输出到浏览器控制台 `console.error` 供 DevTools 排障，但绝不写入原生磁盘日志。
4. **各记各的账，零重复埋点**：
   - 原生受保护命令由 Rust 侧 `command_span` 唯一记录命令起止、来源判定、`call_id`、`elapsed_ms` 与 `operation_result`。
   - Web 端调用原生命令经 `invokeNative` 透传 `callId`，不再前后补发重复的 `call_started` / `call_finished`（`INV-LOG-4`）；`call_started` / `call_finished` 仅保留给没有单一原生主命令的多步纯前端流程（如 `page_export`）。
5. **单一配置与级别真相**：
   - `conf/markflow.toml`（含 `<app_root>/markflow.toml` 用户覆写层）的 `[log] level` 同时约束原生 `tracing` 事件与前端 `web_event`（`INV-LOG-3`）：`level = "off"` 全量关闭，`level = "warn"` 仅保留 `WARN`/`ERROR` 级别事件，`page_ready` / `resource_status` 等 `INFO` 事件按标准级别统一过滤。
6. **每条落盘失败记录必须可定位**（`INV-LOG-6`，2027-01-01）：
   - **`category` + `source` 同时在场，缺一或只剩种类即管道缺陷**："如果日志不能定位，那就不是日志"——只记 `rejection:object` 这类种类串与不记等价 ✗。
   - **捕获链算不出定位就明写 `locator-absent`**（`callsite.ts` 单一常量，`reportFailure` 兜底、`hereSource` 同款）：无栈错误、跨 realm ⇒⇒ `ourFrame` 落空时记录明说"定位链断了、且是页面侧断的"，这句话本身就是诊断。
   - **原生侧同一条防线**：`page_error` 缺 `source` 时补写 `locator-absent`（只给失败类；里程碑类靠事件名定位，不掺这一句）——管道任何一跳丢定位都会显形 ✗。
   - **渲染期错误的来源串**：组件栈头一帧优先；缺席时退异常栈里我们产物的那一帧（`react@<帧>`），再退才明写 `react@no-stack`。

---

## 2. 端到端通道拓扑与便携目录路由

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
                                                                            ├── 便携优先按日按 PID 落盘
                                                                            ├── WARN/ERROR 立即 flush
                                                                            └── 定时/退出写唯一 log_health
```

- **便携优先目录路由**：开发构建写入 `<仓库根>/log/`（`log_directory_source = "current_directory"`）；桌面发布构建优先写入 `<app_root>/log/`（`"application_directory"`），应用目录不可写（如 `Program Files`）时回退 `<app_local_data_dir>/log/`（`"app_local_data_dir"`），全部不可用则停用文件 sink（`"unavailable"`）且应用照常运行。

---

## 3. 跨端契约与类型收紧

### 3.1 `WebEventPayload`（TS ↔ Rust）

| 字段             | TS 类型            | Rust 类型                  | 约束与说明                                                                                                  |
| :--------------- | :----------------- | :------------------------- | :---------------------------------------------------------------------------------------------------------- |
| `event`          | `WebEventKind`     | `WebEventKind`             | 封闭 6 项：`page_ready`、`page_error`、`call_started`、`call_finished`、`resource_status`、`startup_timing` |
| `call_id`        | `string?`          | `Option<String>`           | 仅 8..64 位 ASCII 字母数字与 `-`/`_`，用于跨端关联或 `page_calls` span                                      |
| `diagnostic_id`  | `string?`          | `Option<String>`           | 受控诊断锚点，严格校验 `^e-[1-9][0-9]{0,11}$`（如 `e-3`），非法值静默忽略                                   |
| `command`        | `WebCommandName?`  | `Option<WebCommand>`       | 封闭联合类型，与 Rust `WebCommand` 一致                                                                     |
| `result`         | `WebCallResult?`   | `Option<WebResult>`        | `'ok' \| 'denied' \| 'error' \| 'cancelled' \| 'blocked'`                                                   |
| `error_category` | `MessageCategory?` | `Option<WebErrorCategory>` | 封闭错误类别词表，与 `web_error_categories!` 对账                                                           |
| `export_format`  | `ExportFormat?`    | `Option<WebExportFormat>`  | 封闭导出产物词表，与 `export_formats!` 对账                                                                 |
| `source`         | `string?`          | `Option<String>`           | 有界且单行清洗的代码位置或机器标识；**严禁塞入原始中文提示或文件名**                                        |
| `timings`        | `StartupTimings?`  | `Option<StartupTimings>`   | 仅 `page_ready` 携带                                                                                        |
| `build`          | `string?`          | `Option<String>`           | 页面构建标识，经单行清洗后记为 `page_build`                                                                 |

### 3.2 原生 IPC 调用透传统一

- `src/platform/tauri/invokeNative.ts` 提供统一薄封装：按需生成 `callId` 并附带进受保护命令参数，覆盖 `files.ts`、`workspaceStore.ts`、`imageExport.ts`、`diagrams.ts`、`fonts.ts` 与 `windowChrome.ts`。
- 浏览器/桌面共用的纯前端多步操作（如 `page_export`）通过 `openPageCall` 发出 `call_started` / `call_finished`。

---

## 4. 算法、并发与执行可靠性契约

1. **优雅退出（`logging::shutdown`）**：
   - 使用独立 `AtomicBool` 停止信号通知 writer 线程退出（配合尽力发送唤醒空记录），即使 1024 槽通道已满，writer 线程在排空当前积压后也能立刻感知停止并退出，不空等 `SHUTDOWN_TIMEOUT`（2 秒）。
   - 退出时的最终 `log_health` 仅由 writer 线程退出收尾路径写入一次（`observed_by = "shutdown"`），无重复健康记录。
2. **双桶预检限流（单调时钟）**：
   - `RateLimiter` 采用 `std::time::Instant` 单调时钟；在同一锁内先确认全局桶（100/s）与单身份桶（20/s）均有余量再同步扣减，防止单个刷屏身份空耗全局配额。
3. **前端错误捕获防风暴与恢复（`ErrorCapture`）**：
   - `(category, source)` 去重表采用带 **TTL（默认 30 秒）与容量上限（默认 256 条）** 的滑动抑制窗口，限流与去重统一使用单调时钟 `performance.now()`（可注入测试时钟），不受系统校时回拨影响（`INV-LOG-5`）。
4. **跨平台堆栈归因（`callsite.ts`）**：
   - `isOurBuildUrl()` 同步识别 `http://`、`https://` 以及 Tauri v2 macOS/Linux 发布态协议 `tauri://` 与 `asset://`。
5. **单行文本日志安全与 `devLog.ts` 对齐**：
   - Rust `text_record` 对所有字段值做控制字符/空白单行转义（替换 `\r`/`\n`/`\t` 等），防止原生错误消息折断单行文本日志。
   - `scripts/devLog.ts` 对齐全字段单行控制字符转义、流式累计阶段即时拦截超过 `MAX_PAYLOAD_BYTES` 的请求体、Promise 链串行落盘与按 UTC 日期动态滚动日志文件名。
6. **异步语义与首帧非阻塞**：
   - `reportFailure()` 真实 `await reportToPort(...)`（内部错误被吞并，不向业务抛错）；
   - `createTauriMessagePort()` 后台预热 `get_runtime_prefs` 超时配置而不阻塞首条 `page_ready` 发送（预热前使用 200ms 兜底超时）；
   - 工作区加载告警使用固定机器定位标识（如 `workspace:load_warning`），严禁将含文件名的原始提示写入 `source`。

---

## 5. 门禁不变量与验证边界

- **门禁不变量**：全部 6 条受门禁校验的日志与可观测性不变量（`INV-LOG-1` 至 `INV-LOG-6`）统一维护于唯一事实源 [核心不变量规格（invariants.md）](invariants.md#日志与可观测性边界log)，由 `bun run check:contracts` 自动核验。
- **自动化覆盖**：TS 类型检查、静态门禁（`check:contracts`、`check:commands`、`check:vocabulary`、`check:native`、`check:boundaries`）、Vitest 单测（`log-payload`、`tauri-invoke-native`、`capture`、`callsite`、`dev-log` 等）与 Rust 单测（`logging::web`、`logging::record`、`logging::sink`、`logging::mod`）。
- **需按真实桌面环境独立验收**：`bun run check:rust`（本地具备 Rust 工具链或 CI）及 macOS/Linux/Windows 打包态便携日志落盘、只读安装目录回退与 DevTools 排障实测。
