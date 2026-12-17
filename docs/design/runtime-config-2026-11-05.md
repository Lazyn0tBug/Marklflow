# 运行期配置契约

日期：2026-11-05。基线：architecture-refactor / `9a63c63`。状态：原有配置及 2026-11-11 新增 stdout、call_timeout_ms 有历史自动证据，retention_days 已接入且 f5dd8a4 日轮转基线自动验证通过，补充差异自动验证通过；其余新增日志配置和真实 Windows 验收待补。

本文定义 MarkFlow 运行期的**唯一输入面**：配置文件 ✓。与[日志基座设计](log-base-plan-2026-11-03.md)同源 ✓ —— 那份管记录怎么写 ✓，这份管运行怎么被配置 ✓。

## 1. 动因

1. **环境变量是隐式输入** ✓：它跨进程继承 ✓、不由代码掌控 ✓、**单测会因它而红** ✓。2026-11-04 交付宿主上就红过一次 ✓：`cargo test` 继承了上一轮的 `MARKFLOW_PROBE_PRODUCT_PRINT=1` ✓，一条本该固定的断言当场失配 ✓（"测试不密封"✓，不是那条断言写错了 ✓）。
2. **改一次行为的代价有两头** ✓：设变量要记住 ✓，用完要记得清干净 ✓ —— 漏清就串到下一轮 ✓（同一次事故的第二种形状 ✓）。
3. **证据要说得清这轮跑的是哪份配置** ✓：配置的值与**来源**都要进日志 ✓ —— 否则"配置没生效"与"配置生效了但值不对"分不开 ✓。

## 2. 位置

| 项           | 位置                                     | 说明                                                                                                                                                                           |
| ------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **读的位置** | `<当前目录>\conf\markflow.toml`          | 当前目录是**运行期的根** ✓ —— 不是编译期的仓库路径 ✓（那在别的机器上不存在 ✓）                                                                                                 |
| 开发期       | `<仓库>\conf\markflow.toml`              | 开发期的根是**有 `conf/` 的那一层祖先** ✓ ⇒⇒ `tauri dev` 把当前目录设成 `src-tauri/` ✓ ⇒⇒ 往上一层就是仓库根 ✓ ⇒⇒ 这份文件**随仓库管理** ✓（改用例就是改文件 ✓，改动看得见 ✓） |
| 发布后       | 用户自备 `<当前目录>\conf\markflow.toml` | 仓库里那份**改名成 `markflow.toml.example`** ✓ —— 发布出去的是**形状** ✓，不是某台机器上的取值 ✓                                                                               |
| 日志目录     | `<当前目录>\log`                         | **配置与日志同一个根** ✓ ⇒⇒ 小工具定位 ✓ ⇒⇒ 无论从哪儿启动都在那儿 ✓ ⇒⇒⇒④                                                                                                      |

当前目录由进程工作目录决定，**控制配置文件位置，也决定日志目录** ✓ ⇒⇒ 两者同一个根 ✓ ⇒⇒ 这是小工具的定位 ✓ ⇒⇒ 换句话说：应用带在哪儿，配置与日志就在哪儿 ✓ ⇒⇒⇒④

## 3. 形状

```toml
[log]
level = "info" # error / warn / info / debug / trace / off
format = "json" # json / text
stdout = false # 开发排障时显式开启
directory = "" # 空串使用平台日志目录
retention_days = 14
call_timeout_ms = 200

[export]
root = "web" # web（浏览器打印对话框）或 native（Windows 静默路径）

[window]
style = "app" # app（应用自己的角色色）或 windows（Windows 惯例）⇒⇒ 那条浅灰边框两种都有

[probe]
sample = "docs/acceptance/pdf-probe/frozen-sample.html"
pdf_output = "docs/acceptance/pdf-probe/probe-pdf-output.pdf"
product_print = false
page_ready_timeout_seconds = 60
report_timeout_seconds = 600
```

仓库里那份在 `conf/markflow.toml` ✓（开发期入仓 ✓）。

## 4. 字段

| 字段                               | 类型   | 默认                                             | 作用                                                                                                                                                                                                                 |
| ---------------------------------- | ------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `log.level`                        | 字符串 | 空或未知 → debug 与 release 均为 info            | 全局日志级别 ✓                                                                                                                                                                                                       |
| `log.stdout`                       | 布尔   | `false`                                          | 控制 Tauri 文件日志的 stdout 镜像，debug 与 release 均缺省关闭，文件不可用时同样遵循此值                                                                                                                             |
| `log.format`                       | 字符串 | `text`                                           | 记录形态 ✓：`json` 是机器验收用的形态 ✓                                                                                                                                                                              |
| `probe.sample`                     | 字符串 | `docs/acceptance/pdf-probe/frozen-sample.html`   | 受控样本的归档原件 ✓（相对路径按当前目录解析 ✓）                                                                                                                                                                     |
| `probe.pdf_output`                 | 字符串 | `docs/acceptance/pdf-probe/probe-pdf-output.pdf` | 静默 PDF 的输出目标 ✓                                                                                                                                                                                                |
| `export.root`                      | 字符串 | `web`                                            | 导出的根 ✓：`web`（浏览器打印对话框 ✓）或 `native`（Windows 的静默路径 ✓）。**平台没有静默 PDF 而选了它 ⇒ 不回落 ✓**，导出明说 ✓ ✓                                                                                   |
| `window.style`                     | 字符串 | `app`                                            | 桌面窗口外框用哪套**配色** ✓：`app`（应用自己的角色色 ✓）或 `windows`（Windows 惯例 ✓：透明底、关闭键悬停变红 ✓）。**那条浅灰边框两种都有** ✓ —— 它是窗体的一部分 ✓。写错的值按 `app` 走 ✓（《自绘窗口外框》§4.2 ✓） |
| `probe.product_print`              | 布尔   | `false`                                          | 探针页是否做一次产品形态的打印 ✓（会弹原生保存对话框 ✓）                                                                                                                                                             |
| `probe.page_ready_timeout_seconds` | 整数   | `60`                                             | 页面就绪的护栏 ✓（**护栏不是需求** ✓）                                                                                                                                                                               |
| `probe.report_timeout_seconds`     | 整数   | `600`                                            | 读报告的总数上限 ✓（探针请了人来选目标 ✓，得容得下人的时间 ✓）                                                                                                                                                       |
| `resources.native_facts`           | 布尔   | `true`                                           | 本地资源读取的第一次加工缺省走原生同遍事实 ✓；`false` ⇒ 只交字节 ⇒ 引擎按 web 计算路自算（两侧等价 ✓）                                                                                                               |

**探针那一节是开发期夹具的形状** ✓，不进产品路径 ✓。

下表 log.call_timeout_ms 与 log.retention_days 已实现；log.directory 待实现。call_timeout_ms 通过 get_runtime_prefs.logCallTimeoutMs 交给应用消息端口，仅约束日志接收等待，配置读数等待最多200ms；retention_days 仅由原生写线程使用，不新增前端IPC字段。

| 字段                | 类型   | 默认与约束                                                                        |
| ------------------- | ------ | --------------------------------------------------------------------------------- |
| log.directory       | 字符串 | **不再有** ✓ ⇒⇒ 日志目录固定在应用当前目录下 ✓ ⇒⇒ 要换地方就换应用所在目录 ✓ ⇒⇒⇒④ |
| log.retention_days  | 整数   | 14，允许 1 至 365 天                                                              |
| log.call_timeout_ms | 整数   | 200，允许 10 至 2000 ms，约束独立日志发送的接收等待                               |

采用 tracing-appender UTC按日轮转，大小轮转延期，不提供8 MiB文件阈值配置。`log.retention_days` 的默认 14 天及 1–365 范围已接入LS3，f5dd8a4 基线自动验证通过，补充差异自动验证通过；取消归档数量和总量上限，不提供 max_total_bytes/归档数量配置；旧方案的 80 MiB 预算作废。历史文件不因新策略首次启用而绕过活跃实例保护。

上述数值为本轮设计默认值，实施时用实际会话日志量和交互测量复核。整数越界回退该项默认值，类型错误按整份配置 invalid 处理。stdout=false 同样适用于文件不可用。目录实际路径只在本机诊断入口展示，run_start 记录目录来源、有效轮转策略daily_utc、保留期和等待值。

## 5. 取值纪律

| 情况                   | 行为                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 文件缺失               | 全部默认值 ✓；来源记 `config_source=missing` ✓                                                                         |
| 文件存在但解析不了     | **同样走默认值** ✓；来源记 `config_source=invalid` ✓。**配置坏掉不该让应用起不来** ✓ —— 配置是输入 ✓，不是启动条件 ✓   |
| 已知字段给了不对的类型 | 那个文件整体按 `invalid` 处理 ✓                                                                                        |
| 未知字段               | 忽略 ✓（多写的键不该让应用起不来 ✓）                                                                                   |
| 超时给了 0             | 按默认值走 ✓ —— 这条规矩原来属于环境变量 ✓（给的不是正整数就按默认值 ✓），**改输入的通道换了，输入的约束不该跟着换** ✓ |
| 路径字段给了空串       | 按默认值走 ✓                                                                                                           |

**来源、有效级别、有效形态都写进 `run_start`** ✓（`config_source`、`log_level`、`log_format`、`log_stdout`、`log_call_timeout_ms`、`log_retention_days`、`log_rotation`）—— 记的是**有效值** ✓，不是文件里的原文 ✓。

## 6. 相对路径

配置里的相对路径**按当前目录解析** ✓ —— 与配置本身同一个根 ✓，不引入第二个"相对谁"的答案 ✓。绝对路径原样用 ✓。

## 7. 发布的那一步

发布时统一做三件事 ✓：

1. `conf/markflow.toml` **改名**成 `conf/markflow.toml.example` ✓（发布出去的是形状 ✓）。
2. `.gitignore` 加 `conf/markflow.toml` ✓（发布之后它就是用户自己的文件了 ✓，不该被提交 ✓）。
3. 发布说明写明**日志在应用当前目录下** ✓ 与**打开日志目录及导出日志的入口** ✓（应用带在哪儿，日志就在那儿 ✓ ⇒⇒ 入口要给出那个路径 ✓ ⇒⇒⇒④）。

**在发布之前不改这三件事** ✓ —— 开发期那份配置是要随仓库管理的 ✓。

## 8. 被移除的环境变量

| 原来的变量                          | 现在在哪                             | 为什么                                                                          |
| ----------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------- |
| `MARKFLOW_LOG`                      | `log.level` ✓                        | 隐式输入 ✓                                                                      |
| `MARKFLOW_LOG_FORMAT`               | `log.format`                         | 沿用配置文件作为唯一输入来源                                                    |
| `MARKFLOW_PROBE_SAMPLE`             | `probe.sample` ✓                     | 同上 ✓                                                                          |
| `MARKFLOW_PROBE_PDF`                | `probe.pdf_output` ✓                 | 同上 ✓                                                                          |
| `MARKFLOW_PROBE_PRODUCT_PRINT`      | `probe.product_print` ✓              | 同上 ✓；且**探针页 URL 的构造改回纯函数** ✓ —— 开关是参数 ✓，不是读环境得来的 ✓ |
| `MARKFLOW_PROBE_PAGE_READY_TIMEOUT` | `probe.page_ready_timeout_seconds` ✓ | 同上 ✓                                                                          |
| `MARKFLOW_PROBE_REPORT_TIMEOUT`     | `probe.report_timeout_seconds` ✓     | 同上 ✓                                                                          |

**脚本里的环境变量不动** ✓：`RUST_TOOLCHAIN` 是 CI 钉工具链的标准通道 ✓，`BASELINE_URL`／`BASELINE_OUTPUT` 是脚本自己的旋钮 ✓ —— 它们不是应用的输入面 ✓。

## 9. 验证

| 项           | 怎么验                                                                                                  | 结果                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 配置解析     | `cargo test`（`config::tests` 8 条 ✓）                                                                  | 缺失／损坏／覆盖／归一／相对路径／导出的根各一条 ✓                                                |
| 探针 URL     | `cargo test`（`the_product_print_switch_is_a_parameter_and_not_an_ambient_one` ✓）                      | 开关是参数 ✓，环境里有没有那个变量都一样 ✓                                                        |
| 用例总数     | `cargo test --features pdf-probe`                                                                       | 全仓 62 条 ✓：macOS 60 条 ✓（3 条 unix only 除外 ✓），Windows 59 条 ✓（2 条 windows only 除外 ✓） |
| 静态检查     | `cargo clippy --all-targets --features pdf-probe -- -D warnings`                                        | 无告警 ✓                                                                                          |
| Windows 分支 | `bun scripts/check-windows-com.ts`                                                                      | 配置模块也进夹具 ✓ —— 它在 Windows 上一样要编 ✓                                                   |
| 前端         | `bun run lint` ✓ `bun run typecheck` ✓ `bun run test:unit`（542 条 ✓） `bun run test:e2e`（143 通过 ✓） | 全绿 ✓                                                                                            |

### 9.1 日志配置新增验收（stdout 与等待配置已自动验证，其余待补）

验证配置文件缺失、字段缺省、显式 false 与 true。字符串 "true" 属类型错误，按 §5 整体回退默认并记录 config_source=invalid、log_stdout=false。run_start 记录有效布尔值。分别验证普通记录、健康摘要、文件不可用三条路径，关闭时均不发送 stdout，关闭与输出失败分别表示。开启后 stdout 返回错误只停用镜像，阻塞风险按日志设计 §3.1 记录。Windows 桌面运行验证关闭和显式开启的配置、日志文件与实际终端输出。增加默认 INFO、directory 默认与覆盖、数值上下界与非法值、UTC按日轮转与14天年龄清理、日志获取入口及日志独立发送等待验收。新增 stdout 与 call_timeout_ms 的配置边界、镜像开关和通道等待已有自动证据，见[日志收口记录](../reviews/log-closeout-2026-11-11.md)；新策略 f5dd8a4 基线自动验证通过，补充清理测试由 GPT-6.1 Sol 验证通过，系统项待补，实施状态见[LS3记录](../reviews/log-ls3-2026-11-11.md)；真实 Windows 应用输出、平台目录与获取入口不计入本轮已验范围。

## 10. 关联文档

- [日志基座设计](log-base-plan-2026-11-03.md)：记录怎么写 ✓；本文管运行怎么被配置 ✓。
- [Windows 构建与验收清单](../reviews/windows-build-check-2026-11-03.md)：宿主上怎么改配置、怎么取日志 ✓。
- [探针阶段记录](../reviews/pdf-probe-stage-record-2026-11-02.md)：探针的取证过程 ✓；2026-11-05 记了输入面从环境变量换成配置这一笔 ✓。

## 10. 语义修正实施依赖（LS1/LS2有历史证据，LS3自动验证通过，系统项待补）

日志设计 §6.2 的 LS1/LS2/LS3 先于 Rust 模块整理。LS1 取消非法诊断 ID 否决业务，保留日志载荷校验；LS2 令无关联页面事件挂 run，根父级为空；LS3 才接入 retention_days 并替换现有10份裁剪。默认 stdout=false、INFO 和 call_timeout_ms 不变。无数量/总字节预算不代表永不清理：按最后修改时间满保留天数、在启动时及运行期间每24小时清理精确匹配的旧日常规日志，当前日及未来日文件跳过，旧格式与锁标记不自动处理，失败如实记录。关联字段不新增授权能力，也不改变命令参数名或结果结构。

上述决策制定时仅更新契约；当前LS1/LS2保留历史证据；LS3已切换tracing-appender日轮转，f5dd8a4 基线已由 Luna 审查并通过自动门禁，补充清理测试由 GPT-6.1 Sol 验证通过，系统项待补，见[LS1记录](../reviews/log-ls1-2026-11-11.md)、[LS2记录](../reviews/log-ls2-2026-11-11.md)、[LS3记录](../reviews/log-ls3-2026-11-11.md)。conf/markflow.toml 已增加 retention_days=14；不再创建文件锁标记；清理不依赖日轮转触发，不新增前端IPC字段。原有自动验证不追认未测系统场景通过。目录配置与日志获取入口仍待独立实施，真实 Windows 验收继续待补。
