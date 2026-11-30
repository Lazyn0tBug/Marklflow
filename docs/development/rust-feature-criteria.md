# Rust 侧技术选型判据

- 日期：2026-11-29
- 状态：已复审（按 AGENTS.md 两遍：执行一遍、复审一遍）
- 范围：`src-tauri/` 里的 Rust 代码与它的工具链配置。

## 0. 这份文档是什么

- 是"引入一个 Rust 特性或依赖之前要过的三问"，加上**已经定下的**决定与**已经落地的**改动。
- 不是 Rust 教程，不是 API 索引，不是版本发布说明。
- 不是决策正文：具体决定要么在代码里，要么在它自己的设计文档里；这里只指路（[设计原则](../design/design-principles.md) §0、§1.8）。

## 1. 判据：三个问题，至少满足一条

1. **它让一类错误变得不可能** —— 不是"少写一行"，而是"编译器现在能拦住它了"。
2. **它替掉了一段要人维护的基础设施** —— 一段我们自己写的、以后还要改还要测的代码。
3. **仓库里已经有人在用这个写法** —— 一致性本身有价值。

三条都不满足 ⇒ **不引入**。理由很实在：新写法要有人会读、有人会维护，而收益只是"短一点"。

**第 1 条最值钱**：它把一类错误从"运行期才发现"挪到"编译期就报"。

## 2. 本仓库的地板与门

| 项                     | 值                                                                                | 依据                                                       |
| ---------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| edition                | `2021`                                                                            | [src-tauri/Cargo.toml](../../src-tauri/Cargo.toml)         |
| MSRV（`rust-version`） | `1.94`                                                                            | 同上                                                       |
| 工具链                 | `1.94.0`（channel + clippy + rustfmt + Windows 目标）                             | [rust-toolchain.toml](../../rust-toolchain.toml)           |
| clippy 的地板          | `msrv = "1.94"`                                                                   | [src-tauri/clippy.toml](../../src-tauri/clippy.toml)       |
| 依赖解析               | `resolver = "3"`（照 MSRV 选依赖）                                                | [src-tauri/Cargo.toml](../../src-tauri/Cargo.toml)         |
| 行尾                   | `newline_style = "Unix"`（格式门的结果与宿主机无关）                              | [src-tauri/rustfmt.toml](../../src-tauri/rustfmt.toml)     |
| 默认关闭的 feature     | `pdf-probe`                                                                       | [src-tauri/Cargo.toml](../../src-tauri/Cargo.toml)         |
| 本地原生档             | `bun run check:rust`：工具链核对 → 格式 → 两种 feature 形状各跑测试与 lint        | [package.json](../../package.json)                         |
| CI 的原生门            | `Rust build`（Linux）✓、`Rust build macOS`（macOS）✓、`Windows build`（Windows）✓ | [.github/workflows/ci.yml](../../.github/workflows/ci.yml) |
| 平台专属代码的编译证据 | `scripts/check-windows-com.ts` 交叉检查夹具 + CI 的 Windows job                   | 同上                                                       |

**三个必须记住的约束**：

1. **`pdf-probe` 默认不编。** 默认构建通过不代表那段代码可编译 ⇒ 改动涉及它时，两种 feature 形状都要编（分析与验证规范 §4.4）。
2. **本地 rustc 必须与 CI 的同一个。** lint 集合跟着编译器走 ⇒ 由 `bun run check:toolchain` 核对（[CI 与门禁故障档案](../ci-incidents.md) 的 CI-7）。
3. **原生侧现在也有格式门。** `cargo fmt --check` 进原生档与 CI；行尾由 `rustfmt.toml` 钉死 ⇒ 闸门的结果不取决于哪台机器跑的。

## 3. 已经落地的（2026-11-29 这一轮）

| 落点                                       | 做了什么                                                                             | 属于哪一类    |
| ------------------------------------------ | ------------------------------------------------------------------------------------ | ------------- |
| `rust-toolchain.toml`                      | 钉住 1.94.0 + clippy + rustfmt + Windows 目标                                        | 工具链层      |
| `src-tauri/clippy.toml`                    | `msrv = "1.94"` ⇒ clippy 知道地板，建议不会超出地板                                  | 工具链层      |
| `src-tauri/Cargo.toml` 的 `[lints.clippy]` | lint 策略搬进包里（不再散在命令行参数里）                                            | 工具链层      |
| `src-tauri/Cargo.toml` 的 `[workspace]`    | `resolver = "3"` ⇒ 照 MSRV 选依赖                                                    | 工具链层      |
| `src-tauri/rustfmt.toml`                   | 行尾钉成 LF ⇒ 格式门与宿主机无关                                                     | 工具链层      |
| 精选的 pedantic lint 集合                  | 组合子、let-else、格式化内联、闭包转调、例外必带理由                                 | 第 1、2、3 条 |
| `#[expect(lint, reason = "...")]`          | 取代 `#[allow]`：理由不成立时自己报未兑现                                            | 第 1 条       |
| `let ... else`                             | `match` 只解构一个模式的地方                                                         | 第 1 条       |
| 组合子                                     | `map(f).unwrap_or(a)` ⇒ `map_or(a, f)`；`map(f).unwrap_or(false)` ⇒ `is_some_and(f)` | 第 3 条       |
| 删掉 5 处多余的 `#[allow(dead_code)]`      | 那几项在任何构建形状里都是活的 ⇒ 标注纯属多余                                        | 第 2 条       |
| `cargo fmt --check` 进原生档与 CI          | 原生侧也有格式门                                                                     | 工具链层      |
| `bun scripts/check-toolchain.ts`           | 本地与 CI 的工具链必须是同一个                                                       | 工具链层      |
| Windows 交叉检查的依赖清单从源头取         | 应用加依赖时夹具自动跟上 ⇒ 抄漏的洞关上                                              | 第 2 条       |
| Windows 交叉检查用钉住的工具链             | 本机那条门真的跑得起来 ⇒ 不再是恒绿                                                  | 工具链层      |

## 4. `expect` 与 `allow` 的边界

`#[expect(lint, reason = "...")]` 比 `#[allow]` 好：理由一旦不成立（那个 lint 不再触发），它自己报未兑现 ⇒ 例外被迫清掉。

**但它有边界**：lint **是否触发**依赖构建形状时，`expect` 会在另一种形状里变成"未兑现" ⇒ 构建失败。本仓库的 `dead_code` 就是这种。

**判据**（本轮量出来的，不是猜的）：死代码触发与否取决于三件事——**平台 × feature × 是否测试构建** ⇒

| 情形                                       | 用什么                                                                                                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 只随 feature / 测试构建变化，条件能写准    | `#[cfg_attr(条件, expect(dead_code, reason = "..."))]` —— 条件必须精确到"它确实触发"的那几种形状                                                            |
| 还随平台变化（**某个 OS 上真的有人调用**） | 条件里补上平台那一维；补不准就保持 `#[cfg_attr(..., allow(dead_code, reason = "..."))]`，**理由必须写清**（`clippy::allow_attributes_without_reason` 会查） |

**本轮踩到三次，三次的性质不同**：

- 第一次：`consume_grant` 的 `expect` 是在 macOS 上量出来的 ⇒ ⇒ **Windows 形状下当场未兑现**（由 [Windows 交叉检查](../../scripts/check-windows-com.ts) 抓到）⇒ ⇒ 它只有 Windows 的静默打印调用 ⇒ ⇒ 改成 `allow`。
- 第二次（复审时才发现）：`config::resolve`、`register_probe_instance`、`probe_span` 三处 ⇒ ⇒ 条件当时**只写了 feature 那一维** ⇒ ⇒ 复审时的判断是"**Windows 的静默打印路径也要它们**" ⇒ ⇒ 于是条件里补上平台那一维 ⇒ ⇒ 并声称"Windows 有/无 feature 两种形状各跑一遍交叉检查 ✓"。
- 第三次（CI 真跑之后）：第二次那个判断是**猜的，而且那条检查答不了这个问题** ⇒ ⇒ 那三处的使用者**只有探针一处**（`probe.rs` ✓ ⇒ 它在 `lib.rs` 里是 `#[cfg(feature = "pdf-probe")] mod probe;` ✓）⇒ ⇒ 平台与它们无关 ⇒ ⇒ 补上平台那一维的结果是**恰好在 Windows 上把「它是死的」那一维关掉** ⇒ ⇒ Windows 默认构建里它们确实死着却没人放过 ⇒ ⇒ **CI 的 Windows job 照样红**（见 [CI 与门禁故障档案](../ci-incidents.md) 的 CI-16 ✓）。
  ⇒ ⇒ 而本地为什么没看见：那条 Windows 交叉检查**始终带 `pdf-probe` 特性**编（[check-windows-com.ts](../../scripts/check-windows-com.ts) 的 `--features pdf-probe` ✓）⇒ ⇒ 验的始终是「有探针」那一种形状 ⇒ ⇒ 「没有探针」那一种形状它压根没编 ⇒ ⇒ ⇒⇒ **"Windows 两种形状都在本地验过"是错的** ⇒ ⇒ 更正 ✓。

**三条教训**：

1. **条件要从"使用者是谁"推出来**，不要从"它大概在某个平台上被用"开始 ⇒ ⇒ 先把使用者列出来（谁引用它、那个引用在什么条件下成立 ✓）⇒ ⇒ 再写条件 ✓。
2. **只在一个平台上量的条件，不算条件** ⇒ ⇒ 涉及平台的形状，要么把三个维度都写进条件，要么就让那条检查真的跑起来验一遍。
3. **一条恒定只跑一种形状的检查，答不了别的形状的问题** ⇒ ⇒ 说"验过了"之前先问一句"验的是哪几种形状" ⇒ ⇒ 而"应用 crate 在 Windows 默认构建"那一种形状 ⇒ ⇒ 本机编不了（Tauri 的构建脚本要 `llvm-rc` ✓）⇒ ⇒ 只能由 CI 的 Windows job 验 ✓。

## 5. 明确不做

| 不做                                    | 理由                                                                                                                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 整体开 `clippy::pedantic`               | 量过：全开是 97 条告警，文档与风格类占大头（`doc_markdown` 11、`needless_pass_by_value` 15、`missing_panics_doc` 1、`too_many_lines` 1）⇒ 开了就把闸门的信号淹掉 ⇒ 只开"让写法更新"那一类 |
| `clippy::needless_pass_by_value`        | 按值传有时就是答案；这条 lint 会逼着改成按引用传 ⇒ 与本仓库自己的取舍打架                                                                                                                 |
| 把 edition 升到 2024                    | 量过：全仓只有 **2 处**嵌套 `if let`（let 链的落点）⇒ 换来的收益是一次 `if let` 临时值作用域的行为审计 ⇒ 不划算 ⇒ 等落点变多再搬                                                          |
| 手写 `core::error::Error` 实现          | `NativeFailure` 的错误码是跨语言契约的一部分（[设计原则](../design/design-principles.md) §1.7）⇒ 手写一遍是降级                                                                           |
| 引入第二个异步运行时                    | Tauri 已带运行时；`src-tauri` 里再加一个只是多一份依赖与一份心智负担                                                                                                                      |
| 为省一次克隆而混用 `Rc` / `Arc`         | 共享状态要么单线程内，要么走通道                                                                                                                                                          |
| `assert_matches!`（1.96）               | 高于当前地板 1.94 ⇒ 用它就要抬地板，而收益只在测试里 ⇒ 不划算                                                                                                                             |
| `PathBuf::with_added_extension`（1.91） | 现有写法一样好读 ⇒ 不值得                                                                                                                                                                 |
| 用 `unsafe` 手写更快的路径              | 没有基准证明它是瓶颈之前，不换安全性                                                                                                                                                      |

## 6. 引入一个新特性或依赖的流程

1. **过 §1 的三问。** 一条都不满足就停。
2. **确认它落在 1.94 上。** 版本地板是承诺，不是本地现状；`clippy.toml` 的 `msrv` 只让 clippy 知道地板，不会替你确认。
3. **写进 §3 或 §5。** 决定要么进正文（代码或设计文档），要么进本文件的表，不留在对话里。
4. **两种 feature 形状都要过。** 默认构建与 `--all-features` 各跑一遍 lint 与测试（[分析与验证规范](analysis-and-verification.md) §4.4）。
5. **验证按分析与验证规范选档**，并说清本轮验的是不是被改的那件事（[收口清单](closure-checklist.md) 2.6）。

## 7. 待评估

| 主题                                    | 状态                                                          | 结论落点  |
| --------------------------------------- | ------------------------------------------------------------- | --------- |
| edition 2024 与 let 链                  | 现在只有 2 处落点 ⇒ 不划算；等落点变多再评估                  | 本文件 §5 |
| `assert_matches!`（1.96）               | 高于当前地板 1.94 ⇒ 用它就要抬地板，而收益只在测试里 ⇒ 不划算 | 本文件 §5 |
| `PathBuf::with_added_extension`（1.91） | 现有写法一样好读 ⇒ 不值得                                     | 本文件 §5 |
| `core::error::Error`                    | 判据 2 不满足 ⇒ 不做                                          | 本文件 §5 |

新增条目按 §6 的流程走；结论写进 §3 或 §5 ⇒ ⇒ 本表是**评估队列** ⇒ ⇒ 行里写的是**待重评的触发条件** ⇒ ⇒ 结论一旦定下来就搬进 §3 或 §5 ⇒ ⇒ ⇒⇒

## 8. 相关文档

- [分析与验证规范](analysis-and-verification.md)：选档与证据。
- [收口清单](closure-checklist.md)：说"做完了"之前要确认的事。
- [CI 与门禁故障档案](../ci-incidents.md)：门踩过的坑与它们的编号。
- [设计原则与决策索引](../design/design-principles.md)：跨语言的取舍原则。
- [Rust 模块整理方案](../design/rust-module-organization-plan-2026-11-11.md)：原生侧的模块组织（是否实施以实际阶段记录为准）。
