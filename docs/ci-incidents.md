# CI 与门禁故障档案

- 日期：2026-11-29
- 状态：已复审（按 AGENTS.md 两遍：执行一遍、复审一遍）
- 范围：CI 与本地门禁踩过的坑。

这一页是**故障档案**。每条写清四段：**现象 → 原因 → 修法 → 下次怎么早发现**。

分工：

- CI 的机制、触发条件、门禁清单在 [CI 说明](ci.md)。
- 改动落在哪一档、证据怎么算在[分析与验证规范](development/analysis-and-verification.md)。
- 这一页只回答一件事：**红了、卡住了，或者"绿了但我不信"，先看哪一条**。

编号（CI-1、CI-2……）是稳定的，往后翻这一页时直接说编号。

## 元规则：比条目更重要的七条

**1. 不会红的闸门不是闸门。** 一个跑不起来的检查比没有检查更糟：它给的是虚假的安心。改闸门的时候先问"它坏了会红吗"，并给它一个已知会失败的输入看它变红。

**2. 先读输出，再改代码。** CI 的输出是诊断证据，不是提示。日志里打印了什么，那**就是**诊断结论。

**3. 症状不是原因。** 一条用例之后的超时、连接拒绝、元素缺失，常常是上游进程崩掉的余波。按症状改代码会改错地方（见 CI-3）。

**4. "CI 绿了"要问的是另一个问题**：它验的**是不是**我们改的那件事。默认构建编不到的部分（feature 门控、平台分支），绿灯对它们不成立。

**5. 两秒就红 = 环境问题；永远排队 = 标签问题。** job 失败得极快，通常是它根本没开始跑；job 一直 queued 通常是 runner 标签匹配不到镜像，而不是队列忙。

**6. 本地与 CI 必须是同一道门。** 两边漏的节点不一样 ⇒ 谁都不查 ⇒ "本地全绿"与"CI 全绿"说明不了同一件事 ⇒ 节点清单要钉在一起（`tests/unit/verification-gates.test.ts` 就在钉这个，见 CI-10）。

**7. 门不要递归。** 检查门的那条门，**止于能被证据覆盖的那一层** ⇒ ⇒ 一条检查如果只能靠"再加一条检查"来证伪 ⇒ ⇒ 那条就不加 ⇒ ⇒ 证据要**人能读**（一次红的运行、一份日志、一个 diff）⇒ ⇒ 而不是靠下一层检查去推断 ⇒ ⇒ ⇒⇒ 无限递归的门，最后一件也没证着 ⇒ ⇒ 而每多一条门都有维护它的代价 ⇒ ⇒ ⇒⇒ **停在哪一层，要说清** ✓（本仓库停在哪：仓库里那份 [ruleset 定义](../.github/ruleset.json) 与 GitHub 上那一份之间的漂移**有意不查** ⇒ ⇒ 改的时候人肉应用一次 ⇒ ⇒ 那一次动作本身就是证据 ✓ ⇒ ⇒ 理由见 [CI 说明](ci.md) 的"分支保护"节 ✓）。

## 症状速查表

| 你看到的                                   | 多半是                           | 条目  |
| ------------------------------------------ | -------------------------------- | ----- |
| CI 绿，但仓库里没有测试在跑                | 早期 CI 的占位通过               | CI-1  |
| 端到端全绿，但测的是上一版代码             | 构建比源码旧                     | CI-2  |
| 一条用例通过，后面一片 idle 超时和连接拒绝 | 上游服务进程崩了                 | CI-3  |
| 端到端报"等不到某个元素"，超时几十秒       | 应用根本没起来                   | CI-4  |
| 边界检查红了却带着提交出去                 | 只跑了 lint 里的一个子项         | CI-5  |
| 本机全绿，交付宿主上炸                     | 平台专属分支本机编不到           | CI-6  |
| 本地 clippy 绿、CI clippy 红               | 本地与 CI 的工具链版本不同       | CI-7  |
| 改了 Rust 侧，CI 里却没人编它              | 原生侧的门只有 Windows 那条      | CI-8  |
| 默认关闭的 feature 坏了，CI 一声不吭       | 没人编那个 feature               | CI-9  |
| 本地那一档有的门，CI 里没有                | 两边不是同一档                   | CI-10 |
| Rust 侧排版乱了，没有任何一道门拦          | 原生侧没有格式门                 | CI-11 |
| Windows 交叉检查"通过"了，但它什么都没编   | 整条检查跳过了                   | CI-12 |
| 某条语义只在 Windows 上被执行与断言        | 跨平台语义挂在了平台实现下面     | CI-13 |
| 改了工作流，坏掉的地方没有任何人发现       | 工作流文件自己就没有门           | CI-14 |
| 新加的门，第一次跑就红                     | 第一次跑就是第一次验             | CI-15 |
| 上轮说"验过了"，这次却红了                 | 那个结论是猜的，或本地跑的是子集 | CI-16 |
| 第一次跑 tag 路径，Windows 打包才红        | 版本号撞上打包器的约定           | CI-17 |
| 同一步 Linux/macOS 绿，Windows 红          | runner 的默认 shell 按平台不同   | CI-18 |

## 逐条

### CI-1 早期 CI 全绿，但一条测试也没跑

**现象**：工作流绿灯，但仓库当时没有测试脚本与测试文件，"通过"只表示"没有可跑的东西"。

**原因**：工作流按"没有测试也通过"处理。

**修法**：明确拒绝占位步骤，不使用"没有测试也通过"的写法；接入 Vitest 契约/单元与 Playwright 后再增加独立检查。

**下次怎么早发现**：审查工作流时逐 step 问一句"这一步在验什么，它坏了会红吗"；绿灯不代表覆盖。

**依据**：[docs/ci.md](ci.md) 的"权限和范围"节与"html 分支增加的门禁"节（该节已把"没有测试"标为初始 CI 历史）。

### CI-2 端到端测的是上一版代码

**现象**：端到端套件全绿，但它测的不是当前代码。

**原因**：套件跑的是 `dist/` 里的生产构建；构建比源码旧时，套件测到上一版却按当前版汇报。

**修法**：加构建新鲜度闸门 `scripts/check-fresh-build.ts`，比较 `dist/` 与 `src/`、`index.html`、`vite.config.ts`、`bun.lock` 的最新修改时间；`bun run test:e2e` 改为先构建再跑，Playwright 的 `globalSetup` 也指向该闸门，直接跑 `playwright test` 同样被拦下。

**下次怎么早发现**：闸门本身有单元测试（`tests/unit/build-freshness.test.ts` 构造新旧两种时间戳，断言过期与缺失时报错、新鲜时放行，并断言两处接线仍在）。

**依据**：[docs/ci.md](ci.md) 的"端到端测试的构建新鲜度闸门"节。

### CI-3 Linux 上 Vite 服务进程崩了，后面的用例一片超时

**现象**：CI 日志 03:13:10.906 UTC，前一项"离开等待中的交付页面"已通过；随后 Bun 1.4.2 / Linux 下 Vite 服务报 `ERR_STREAM_WRITE_AFTER_END` 并 exit 1；接着原生 PDF 夹具保持 idle 超时，随后 4176 连接拒绝。

**原因**：**未取得更深的内部 trace，无法断言具体哪次 HTTP 响应导致异常**。本机 Windows 局部 2/2、重复 6/6 通过，未稳定复现 Linux 崩溃。idle 超时与连接拒绝是服务进程已死之后的余波，不是原因。

**修法**：Playwright 的三项 Vite HTTP 服务改由 Node 显式启动（Bun 1.4.2 仍负责包管理、脚本与构建，依赖与 MathJax/Paged.js 不变）；CI 使用固定的 setup-node 提交与 Node 24.21.0，版本与本机一致；不在应用里封装 Node 或浏览器，不改变正式应用运行方式。同一轮另有 `lostpointercapture` 用例失败，属独立问题：测试需继续发送原生指针事件，让浏览器派发 `lostpointercapture` 后再检查恢复，不靠加超时、加重试或改分栏业务通过。

**下次怎么早发现**：失败时保留完整的 stdout/stderr、退出码与报告文件；**不按用户摘录的 idle/connection refused 推断导出业务失败**。判断一个现象是不是余波，看它前面有没有进程退出。

**依据**：[docs/reviews/ci-e2e-stability-2026-10-30.md](reviews/ci-e2e-stability-2026-10-30.md) 与 [docs/acceptance/ci-e2e-stability-2026-10-30.json](acceptance/ci-e2e-stability-2026-10-30.json)（含失败运行链接、输入哈希与证据目录）。

### CI-4 档内漏了类型检查，真实错误被超时掩盖

**现象**（2026-11-06）：一轮改动里跑了 build 与端到端，漏了 typecheck ⇒ 应用因缺一个 import 起不来 ⇒ 端到端报成"等不到 textarea"的 60 秒超时，真实错误（`ReferenceError`）被掩盖成元素缺失。

**原因**：档内挑着跑，没有整道跑。

**修法**：按[分析与验证规范](development/analysis-and-verification.md) §4 选档后整道跑；编辑过程中只需要 `bun run typecheck`（约 1 秒）。

**下次怎么早发现**：报"等不到元素"时先确认应用是否起来；症状指向"元素缺失"而根因是"起不来"时，先查类型与导入。

**依据**：分析与验证规范 §4.3 的事故记录。

### CI-5 档内漏了 lint 里的模块边界检查

**现象**（2026-11-09）：一轮改动里跑了 typecheck 与 oxlint，漏了 lint 里的模块边界检查 ⇒ `src/core/model/limits.ts` 引了纯模块不许引的契约文件 ⇒ 边界检查变红却带着提交出去。

**原因**：oxlint 不是一档门，它是 `lint` 里的一个子项，挑它等于把另外几道检查一起挑掉。

**修法**：`lint` 是由 `check:source`、`check:boundaries`、`check:native`、`check:commands`、`check:vocabulary`、`check:version` 与 oxlint 组成的档内节点，整道跑，不按需挑。

**下次怎么早发现**：这串顺序由 `tests/unit/verification-gates.test.ts` 钉住；改了 `package.json` 的脚本就重跑那个测试。

**依据**：分析与验证规范 §4.3 的事故记录；[设计原则](design/design-principles.md) §1.10。

### CI-6 本机全绿，交付宿主上炸

**现象**（2026-11-04）：Windows 分支调用了一个不存在的函数，本机 clippy 全绿，交付宿主上才炸。

**原因**：平台专属、`cfg` 门控的代码本机默认构建编不到，"本机 clippy 全绿"对它们不成立。

**修法**：Windows 专属代码要有一条本机真能编它的路：`scripts/check-windows-com.ts` 交叉检查夹具（用 `#[path]` 挂应用的真实模块，不复制实现），并由 CI 的 `windows-print-chain` job 跑交叉检查与默认构建的 `cargo clippy`。

**下次怎么早发现**：任何平台或 feature 门控分支的改动，先跑那条交叉夹具，再看别的。

**依据**：分析与验证规范 §4.4；[.github/workflows/ci.yml](../.github/workflows/ci.yml) 的 `windows-print-chain` job。

### CI-7 本地闸门不是 CI 的闸门（已修）

**现象**：CI 用 `dtolnay/rust-toolchain` 固定工具链 1.94.0 并显式安装 clippy；仓库里没有 `rust-toolchain.toml`，本地 cargo 用的是本机 rustc。

**原因**：lint 集合跟着编译器走；本地 rustc 与 CI 的 1.94.0 不同版本时，两边查的不是同一件事。**包管理器装的 rustc 不认 `rust-toolchain.toml`**（Homebrew、发行版自带的），所以光加那个文件还不够。

**修法**（2026-11-29）：三处一起钉。

- 仓库根加 [rust-toolchain.toml](../rust-toolchain.toml)：channel `1.94.0` + clippy + rustfmt + Windows 目标。
- 加 [scripts/check-toolchain.ts](../scripts/check-toolchain.ts)：**直接问实际的版本**（`rustc -V`、clippy 的次版本号、rustfmt 与 rustc 是否来自同一个工具链目录）⇒ 版本对不上就退出非零 ⇒ 原生档的第一道门就是它。
- CI 与本地档的节点清单由 [tests/unit/verification-gates.test.ts](../tests/unit/verification-gates.test.ts) 钉在一起（CI 的 `toolchain:` 与 `rust-toolchain.toml` 的 channel 必须一致 ⇒ 改一处就要改另一处）。

**下次怎么早发现**：CI 的原生门红了，先比工具链版本；本地 `bun run check:rust` 第一步就会拦下来。

**依据**：[.github/workflows/ci.yml](../.github/workflows/ci.yml) 的工具链步骤；[src-tauri/Cargo.toml](../src-tauri/Cargo.toml) 的 `rust-version = "1.94"`。

### CI-8 原生侧在 CI 里只有 Windows 那一条（已修）

**现象**：`src-tauri/` 这个 crate 在 CI 里**只有** `windows-print-chain` 那一条 job 碰过 ⇒ ⇒ Linux 与 macOS 上从来没有编过它 ⇒ ⇒ 一份只在 Windows 上编得过的代码可以一直绿着。

**原因**：静默打印是 Windows 专属 ⇒ ⇒ 交叉检查与默认构建的 lint 都放进了 Windows 那条 job ⇒ ⇒ 非 Windows 的那半边没人管。

**修法**（2026-11-29）：CI 新增 `Rust build` job（Linux）：格式、两种 feature 形状的 clippy 与测试。

**下次怎么早发现**：原生侧改动时，CI 里必须有一条在 Linux 上编这个 crate 的 job；改 job 时对着这一条看。

**依据**：[.github/workflows/ci.yml](../.github/workflows/ci.yml) 的 `Rust build` job。

### CI-9 默认关闭的 feature 没有任何一条门编它（已修）

**现象**：`pdf-probe` 默认关闭 ⇒ ⇒ 默认构建编不到它 ⇒ ⇒ 而它在 CI 里**也没有**任何一条 Unix 侧的门编它（Windows 那条里只有交叉检查夹具编了它）⇒ ⇒ 没人编的 feature 会静悄悄腐烂。

**原因**：feature 门控是本仓库的既有约定（探针是开发期夹具，不进产品路径）⇒ ⇒ 默认构建这一侧天然看不到它。

**修法**（2026-11-29）：`Rust build` job 与本地原生档都跑 `--all-features` 的 lint 与测试 ⇒ ⇒ 两种形状各过一遍。

**下次怎么早发现**：改动落在 feature 门控的代码里 ⇒ ⇒ 那一档必须带上 `--all-features`（分析与验证规范 §4.4）。

**依据**：[src-tauri/Cargo.toml](../src-tauri/Cargo.toml) 的 `pdf-probe` feature；[package.json](../package.json) 的 `check:rust`。

### CI-10 本地那一档有的门，CI 里没有（已修）

**现象**：本地日常档是 typecheck → format:check → lint → unit → build 五个节点 ⇒ ⇒ 而 CI 里**没有 format:check** ⇒ ⇒ 排版问题可以一路进 main ⇒ ⇒ 两边不是同一档。

**原因**：CI 的工作流是逐步加起来的，加的时候没对着本地那一档的节点清单核。

**修法**（2026-11-29）：CI 补上 `Format check` 步骤；并由 [tests/unit/verification-gates.test.ts](../tests/unit/verification-gates.test.ts) 把两边的节点清单钉在一起 ⇒ ⇒ CI 少一个节点 ⇒ ⇒ 那条测试红 ⇒ ⇒ 补上。

**下次怎么早发现**：改了 `package.json` 的脚本或 CI 的工作流 ⇒ ⇒ 跑那条测试。

**依据**：[package.json](../package.json) 的 `check`；[.github/workflows/ci.yml](../.github/workflows/ci.yml)。

### CI-11 原生侧没有格式门（已修）

**现象**：Rust 侧的排版没有任何一道门 ⇒ ⇒ 排版随人变 ⇒ ⇒ 而 rustfmt 默认**跟着宿主机走**（`newline_style = "Native"`）⇒ ⇒ 同一份代码在三台机器上排出来的结果不一样 ⇒ ⇒ 就算加了门，结果也取决于哪台机器跑的。

**修法**（2026-11-29）：`cargo fmt --check` 进原生档与 CI；[src-tauri/rustfmt.toml](../src-tauri/rustfmt.toml) 把行尾钉成 `Unix` ⇒ 三台机器的结果一样。

**下次怎么早发现**：改 `rustfmt.toml` 或原生侧排版时，跑原生档。

**依据**：[src-tauri/rustfmt.toml](../src-tauri/rustfmt.toml)；仓库根 `.gitattributes` 已经把 `*` 钉成 `text=auto eol=lf` ⇒ 两头一致。

### CI-12 Windows 交叉检查"通过"了，但它什么都没编（已修）

**现象**：`bun scripts/check-windows-com.ts` 打印"跳过：本机没有 rustup 工具链"并以 **0 退出** ⇒ ⇒ 在本机它看起来是绿的 ⇒ ⇒ 实际上什么都没编。

**原因**（两条叠在一起）：

- 脚本默认用 `stable` 工具链 ⇒ ⇒ `stable` 会漂 ⇒ ⇒ 而且本机那个 `stable` **根本没装 rustc** ⇒ ⇒ 检查整条跳过 ⇒ ⇒ 一个恒绿的检查比没有检查更糟（它给的是虚假的安全感）。
- 夹具的**依赖清单是人抄的** ⇒ ⇒ 应用给日志基座加了 `tracing-appender`，夹具的清单还停在旧版本 ⇒ ⇒ 夹具**编不过** ⇒ ⇒ 而**本机看不见**（整条跳过）⇒ ⇒ 直到 CI 上那条 Windows job 编它才红。

**修法**（2026-11-29）：

- 脚本的工具链**默认读仓库钉住的那个版本**（`rust-toolchain.toml` 的 channel），不再用会漂的 `stable` ⇒ ⇒ 本地与 CI 用同一个工具链 ⇒ ⇒ 本机这条门真的跑得起来。
- 夹具的**依赖清单从应用那份 `Cargo.toml` 取**（`[dependencies]`、`[target.'cfg(windows)'.dependencies]`、`[lints.clippy]`）⇒ ⇒ **抄漏的洞关上** ⇒ ⇒ 应用加依赖时夹具自动跟上。这与"模块清单曾经是人抄的"是同一个坑 ⇒ ⇒ 同一个修法：**从源头推**。
- 夹具的 `#![allow(dead_code)]` 补上理由 ⇒ ⇒ 应用那份 `allow_attributes_without_reason` 的 lint 也管得到它。

**下次怎么早发现**：改了应用的依赖或 lint 策略，夹具自动跟着变 ⇒ ⇒ 不会漏；本机跑一次这条检查，看它是不是真的编了（它现在会打印编过的模块清单）⇒ ⇒ **注意它只编一种形状**（带探针特性那一种 ✓）⇒ ⇒ 「没有探针」那一种形状它不编 ⇒ ⇒ 那一种形状的问题它看不见 ⇒ ⇒ ⇒⇒ 那种形状由 **CI 的 Windows job** 编**应用 crate 本身**来验 ✓（见 CI-16 ✓）。

**这条检查抓到过一次同类的问题** ⇒ ⇒ 一次是夹具漏了依赖（上面那条）⇒ ⇒ **而"三处 `expect(dead_code)` 的条件"那件事它没抓到** ⇒ ⇒ 那三处的条件当时只写了 feature 那一维，复审时补上平台那一维 ⇒ ⇒ 而那个前提是**猜的** ⇒ ⇒ CI 真跑之后才红 ⇒ ⇒ ⇒⇒ **一条恒定只跑一种形状的检查，答不了别的形状的问题** ⇒ ⇒ ⇒⇒ 详见 [Rust 判据](development/rust-feature-criteria.md) §4 与 CI-16 ✓。

**依据**：[scripts/check-windows-com.ts](../scripts/check-windows-com.ts)；[rust-toolchain.toml](../rust-toolchain.toml)。

### CI-13 跨平台语义被挂在平台特定的实现下面（已修）

**现象**：授权模型里有一条规则——"**只读授权当写授权用 ⇒ 授权作废**"（原 `consume_grant`）——它与 OS 无关 ⇒ ⇒ 但它**只被 Windows 那条静默打印路径调用**（`files.rs` 的 `print_native_pdf_impl` 是 `#[cfg(target_os = "windows")]`）⇒ ⇒ 这条语义**只在 Windows 上被执行** ⇒ ⇒ 通用写与原文件写回不消费那条只读授权 ⇒ ⇒ 同一件事在两个平台上结果不同。

**原因**：功能语义与 OS 机制混在了同一层——平台特有的实现（Windows 静默打印）**下面**挂着一条跨平台的规则 ⇒ ⇒ 规则的存亡取决于平台 ⇒ ⇒ 它其实没被跨平台统一。

**判据**（见 rencoder 的那条经验）：**cfg 在定义处、统一的是契约而不是机制**——平台机制可以不同，但**同一组断言**必须在每个平台上都成立。本仓库原生侧的 `#[cfg]` 有 33 处、分布在 7 个文件里 ⇒ ⇒ 没有"一个 platform 模块"⇒ ⇒ 平台机制散在业务文件里。

**修法**（2026-11-29，分两步做）：

1. **先写语义**（[平台接口契约](design/tauri-migration-m0-contract-2026-10-29.md) §4.2）：一条与平台无关的规则——能力不匹配 ⇒ 该次操作失败 ⇒ **且该授权随之作废**；并记下否掉的方向（统一成"只失败、不作废"）与理由。
2. **再提规则**：`FileAccess::path_for_write` 落在共享层 ⇒ ⇒ 通用写、原文件写回、打印三条路径都走它 ⇒ ⇒ 同一个结果；平台特定的那条路径不再自带一份规则（原 `consume_grant` 删除）。**统一的是授权的后果**；对外的呈现仍按各命令的契约（写回给状态 `Invalid`，通用写与打印给错误码 `file-capability-mismatch`）。

**跨平台契约测试**：规则落在共享层 ⇒ ⇒ 原来那条只挂在 Windows 专属函数上的断言，现在每个平台跑的是同一条 ⇒ ⇒ 另加一条"通用写路径同样消费授权"的断言 ⇒ ⇒ 两条都在每个平台上成立 ✓。

**下次怎么早发现**：新增或改动一条"语义与 OS 无关"的行为时，问一句"它在别的平台上也被执行与断言吗"；写新规则时，先问"它该落在共享层还是平台层"。

**依据**：[src-tauri/src/files/](../src-tauri/src/files/) 的 `path_for_write`（在 `access.rs` ✓）与 `print_native_pdf_impl`（在 `mod.rs` ✓）；[平台接口契约](design/tauri-migration-m0-contract-2026-10-29.md) §4.2；[设计原则](design/design-principles.md) §1.5。

### CI-14 工作流文件自己没有任何门（**已修过一次，又撤了**）

**现象**：`.github/workflows/` 里的文件决定"什么会被执行、什么被发布"，但**没有任何检查在看它们** ⇒ ⇒ 语法错、表达式类型错、runner 标签错、action 入参错 ⇒ ⇒ GitHub 要到跑的时候才报 ⇒ ⇒ 那时候已经晚了。

**原因**：门一直只建在"代码"上（typecheck、lint、测试、原生侧那几道）⇒ ⇒ 工作流是配置，不是代码 ⇒ ⇒ 于是没人给它建门。

**第一次修法**（2026-11-29）：新增 `.github/workflows/ci-lint.yml`：**actionlint**（语法、表达式类型、`needs`、runner 标签、action 入参；顺带用 shellcheck 查 `run:` 里的 shell）+ **zizmor**（模板注入、危险触发器、权限过大、版本没钉住）⇒ ⇒ 顺带修掉 zizmor 报出来的真问题：三处 setup-bun 开了缓存（runner 缓存跨分支共享 ⇒ ⇒ 一次投毒能让 tag 构建拿到被换过的 bun ⇒ ⇒ 产物会被发出去 ⇒ ⇒ 改成 `no-cache: true`）；一处把矩阵值展开进了命令行（改成走环境变量）⇒ ⇒ 用 `# zizmor: ignore[...]` 逐条记下**为什么不管** ⇒ ⇒ **忽略注释必须与目标同行** ⇒ ⇒ 放在上一行不生效 ⇒ ⇒ 理由写在别处 ✓ ⇒⇒

**又撤了**（2026-11-30）：**那道门依赖在线服务** ⇒ ⇒ zizmor 的在线审计（`impostor-commit` ✓、`known-vulnerable-actions` ✓）要打 GitHub API ⇒ ⇒ actionlint 的发布件要在运行时下载 ⇒ ⇒ ⇒⇒ **网络一抖，这道门就跑不了** ⇒ ⇒ ⇒⇒ 而一道"有时跑不了"的门比没有门更糟（它给的是虚假的安全感 ⇒ ⇒）⇒ ⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒
⇒ ⇒ ⇒⇒ **所以撤掉的是"CI 上那道"** ⇒ ⇒ 工具本身留在**本地**（actionlint ✓）⇒ ⇒ 改工作流时本地跑一遍 ⇒ ⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒

⇒ ⇒ ⇒⇒ **这一条没有"已修"** ⇒ ⇒ 因为**它现在仍是个缺口** ⇒ ⇒ 只是缺口从"没人查"变成"只有本地人查" ⇒ ⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒

**下次怎么早发现**：改工作流时**本地跑一遍 actionlint**（见[工作流自身的门：怎么用](development/workflow-lint.md) ✓）⇒ ⇒ 别指望 CI 会替你查 ⇒ ⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒

**依据**：[docs/ci.md](ci.md) 的"工作流自身的检查（本地门，不是 CI 门）"节；[工作流自身的门：怎么用](development/workflow-lint.md)。

### CI-15 新加的门，第一次跑就红（已修）

**现象**（2026-11-29 推送后）：这一轮新加的三条门**同时**红，而本地全绿。

| 门                      | 红的真因                                                                                                                                                                         |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CI lint` 的 zizmor job | **zizmor 本身过了**（退出码 0 ✓）⇒ ⇒ 红的是它内部**上传 SARIF** 那一步 ⇒ ⇒ 那一步要 `security-events: write` ⇒ ⇒ 而这道门是只读权限 ⇒ ⇒ "Resource not accessible by integration" |
| `Rust build`（Linux）   | Tauri 在 Linux 上要系统依赖（webkit2gtk 那一套）⇒ ⇒ 没装 ⇒ ⇒ `gdk-sys` 的构建脚本过不去 ⇒ ⇒ **编译阶段**就红                                                                     |
| `Format check`          | `.github/dependabot.yml` 没排版 ⇒ ⇒ **本地只查了 docs/scripts/tests 这些子集** ⇒ ⇒ 没跑整档 ⇒ ⇒ 违反"档内整道跑"                                                                 |

**原因**：三条都是"**新加的门自己第一次跑**"才暴露的 ⇒ ⇒ 本地没验过它们 ⇒ ⇒ ⇒ "第一次跑就是第一次验"⇒ ⇒ ⇒ 而"第一次跑"发生在**推送之后** ⇒ ⇒ ⇒⇒ 应该在推送前就跑到。

**修法**：

- zizmor-action 传 `advanced-security: false` ⇒ ⇒ 不上传 SARIF ⇒ ⇒ finding 只进日志 ⇒ ⇒ **门照样红**（zizmor 的退出码 ✓）⇒ ⇒ 权限保持只读 ✓ ⇒ ⇒ 而且 fork 的 PR 也跑得动 ✓（fork 的 token 没有写权限 ⇒ ⇒ 传了也会红 ✓）。
- `Rust build` 装 Tauri 的系统依赖（`libwebkit2gtk-4.1-dev`、`libayatana-appindicator3-dev`、`librsvg2-dev`）⇒ ⇒ **只装编译要的** ⇒ ⇒ patchelf 与字体是打包才要的 ✓。
- `.github/dependabot.yml` 排版 ✓ ⇒ ⇒ 且**本地改用整档 `bun run format:check`** ✓ ⇒ ⇒ 不再用子集冒充整档 ✓。

**下次怎么早发现**：新加的工作流或门 ⇒ ⇒ **推送前先在本地把它跑一遍** ⇒ ⇒ actionlint 本地可跑 ✓（zizmor 那条门已撤 ⇒ ⇒ 见 CI-14 ✓）⇒ ⇒ 而**平台特有的那一半**（Linux 的系统依赖）本地跑不了 ⇒ ⇒ ⇒⇒ 那种只能靠第一次 CI ⇒ ⇒ ⇒⇒ **分支保护是那道保险** ⇒ ⇒ ⇒⇒ 它已于 2026-11-30 设上（ruleset `CI required` ✓ ⇒ ⇒ 四个 job 都是 `main` 的必需检查 ✓ ⇒ ⇒ 无人可绕过 ✓ ⇒ ⇒ 详见 [CI 说明](ci.md) 的"分支保护"节 ✓）。

**依据**：[.github/workflows/ci.yml](../.github/workflows/ci.yml) 的 `Rust build` job；[.github/workflows/ci.yml](../.github/workflows/ci.yml)（那条 `ci-lint.yml` 已于 2026-11-30 撤销 ⇒ ⇒ 见 CI-14 ✓）；运行 `46261782236`（主 CI）与 `46261782283`（CI lint）。

### CI-16 上一轮"验过了"的那句话，是猜的（已修）

**现象**（2026-11-29 推送 `0317ade` 后，运行 `46271274631` 与 `46271274663`）：两条门红。

| 门                                                  | 红的真因                                                                                                                                                                                                                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CI` 的 `Windows build` 的 `Lint the default build` | 应用 crate 在 **Windows 默认构建**里报三条死代码（`config::resolve`、`register_probe_instance`、`probe_span`）⇒ ⇒ 这三处 `#[expect(dead_code)]` 的条件里**多了平台那一维** ⇒ ⇒ 恰好在 Windows 上把「它是死的」那一维关掉 ⇒ ⇒ `expect` 没生效 ⇒ ⇒ lint 直接报出来 |
| `CI lint` 的 zizmor job                             | `impostor-commit`：`dtolnay/rust-toolchain` 那个 SHA "在本仓库的历史里没有" ⇒ ⇒ 三处（`ci.yml` 两处、`tauri-build.yml` 一处）                                                                                                                                    |

**再修一轮**（2026-11-30 推送 `79e175c` 后，运行 `46339229930`）：上面两条修掉了（zizmor 那条变成"8 个忽略、0 high" ✓）⇒ ⇒ **又冒出一条新的** ⇒ ⇒ 不是回归 ⇒ ⇒ 是本地那条命令**压根没扫过那个文件**：

| 门                      | 红的真因                                                                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CI lint` 的 zizmor job | `dependabot-cooldown`：`.github/dependabot.yml` 的 `github-actions` 那一条**没有 `cooldown` 块** ⇒ ⇒ Dependabot 自 2026-07-14 起的**隐式**冷却是**三天** ⇒ ⇒ zizmor 要求**七天以上** ⇒ ⇒ 判不足 ⇒ ⇒ 红 |

⇒ ⇒ **本地为什么没看见**：本地那条命令是 `zizmor --persona=pedantic .github/workflows/` ⇒ ⇒ 只扫工作流目录 ⇒ ⇒ `.github/dependabot.yml` **不在里面** ⇒ ⇒ 而 CI 那个 action 扫的是**整个仓库**（`GHA_ZIZMOR_INPUTS: .` ✓）⇒ ⇒ ⇒⇒ **本地那条是子集，CI 那条是整档** ⇒ ⇒ 子集冒充整档（CI-15 已经栽过一次同一个坑 ✓）⇒ ⇒ 本地那条命令改成 `.` ✓。

**原因**（三条，前两条是"上一轮的结论建立在猜测上"，第三条是"本地跑的不是同一档"）：

- 第一条：上一轮把那三处的使用者**猜**成"探针 **+** Windows 的静默打印路径" ⇒ ⇒ 于是条件里补了 `target_os = "windows"` ⇒ ⇒ 而**使用者只有探针一处**（`probe.rs` ✓ ⇒ 它在 `lib.rs` 里是 `#[cfg(feature = "pdf-probe")] mod probe;` ✓）⇒ ⇒ 平台与它们无关 ⇒ ⇒ 补平台那一维 = 把「死的」那一维关掉 ⇒ ⇒ 必红。
  ⇒ ⇒ **本地为什么没看见**：那条 Windows 交叉检查**始终带 `pdf-probe` 特性**编 ⇒ ⇒ 验的始终是「有探针」那一种形状 ⇒ ⇒ 在那一种形状里那三项都是活的 ⇒ ⇒ 「没有探针」那一种形状它压根没编 ⇒ ⇒ ⇒⇒ "Windows 两种形状都验过"是**错的** ⇒ ⇒ 更正 ✓。
- 第二条：那个 SHA 取自 `stable` 那条线的**旧头** ⇒ ⇒ 上游把那条线重写过 ⇒ ⇒ 该 SHA 现在落在默认分支历史之外（`compare` 显示 `diverged` ✓）⇒ ⇒ zizmor 问的是"这个提交在这个仓库的**历史**里吗"⇒ ⇒ 答"不在" ⇒ ⇒ 红 ⇒ ⇒ 而"提交还在不在"是另一回事（`gh api` 查得到它 ✓ ⇒ ⇒ **"存在"与"在历史里"是两回事** ✓）⇒ ⇒ 同一个 action **只有一个 tag**（`v1` ✓）⇒ ⇒ 任何 SHA 钉法都触发 `stale-action-refs` ⇒ ⇒ 那条也不成立。
- 第三条：本地那条 zizmor 命令只扫工作流目录 ⇒ ⇒ `dependabot.yml` 没进过本地那一次 ⇒ ⇒ ⇒⇒ 本地"zizmor 干净"与 CI"zizmor 干净"说的不是同一件事 ✓。

**修法**（2026-11-30）：

- 三处条件去掉平台那一维，回到"使用者是谁"这件事上：`config::resolve` → `not(any(test, feature = "pdf-probe"))`；`register_probe_instance`、`probe_span` → `not(feature = "pdf-probe")` ⇒ ⇒ 与代码一致 ✓。
- action 改钉 `master` 那条线的头（`df2a88e9…`）⇒ ⇒ 那个 action 的说明写着"**显式给 `toolchain` 入参时用 `@master`**"✓ ⇒ ⇒ 本仓库正是显式给入参 ✓ ⇒ ⇒ 那一版把 `toolchain` 标成必填 ⇒ ⇒ 漏写就红 ✓ ⇒ ⇒ 不会悄悄装成 stable ✓。
- `# zizmor: ignore[stale-action-refs]` 逐处记下理由（它只有一个 tag ⇒ ⇒ 这一条在它身上不成立 ✓）⇒ ⇒ **忽略注释必须写在 step 里面**（`- uses:` 之前不算 ✓ ⇒ ⇒ 同行尾注也认 ✓）⇒ ⇒ 且一条注释只管一条 audit ⇒ ⇒ 两条要写两行 ✓。
- `.github/dependabot.yml` 写上 `cooldown: default-days: 7` ⇒ ⇒ 这条**是真问题**（不是误报）⇒ ⇒ 一个刚被投毒的上游版本不会三天就进到依赖图里 ✓ ⇒ ⇒ 按 zizmor 的安全修法补 ✓（不放过 ✓）。
- 本地那条 zizmor 命令扫**仓库根**（`.`）⇒ ⇒ 与 CI 同一档 ✓ ⇒ ⇒ 一次 finding 都不会漏 ✓。

**这一轮本地验到了什么、没验到什么**（不许含糊）：

- 验到（macOS / Unix）：`bun run check:rust` **整档**绿 ✓（工具链核对 ✓ → 格式 ✓ → 两种 feature 形状各一遍测试与 lint ✓ ⇒ ⇒ 退出码 0 ✓）；Windows 交叉检查夹具（带探针特性那一种形状）本地跑通 ✓；zizmor（扫仓库根 ✓ ⇒ ⇒ 退出码 0 ✓）与 actionlint（1.7.12 ✓ ⇒ ⇒ 退出码 0 ✓）本地跑通 ✓；`bun run test:unit` 845 条绿 ✓；`bun run lint` 绿 ✓。
- 没验到：**应用 crate 在 Windows 上的默认构建** ⇒ ⇒ 本机编不了它（Tauri 的构建脚本要 `llvm-rc` ⇒ ⇒ Windows 资源编译 ⇒ ⇒ macOS 上没有 ⇒ ⇒ 那一种形状只能由 CI 的 Windows job 验 ✓）⇒ ⇒ ⇒⇒ **Windows 那一条本轮不声称它绿** ⇒ ⇒ 由 CI 与另一台机器验 ✓。

**结案**（2026-11-30 推送 `49340ee` 后）：运行 `46339698055` 三条 job 全绿（`Rust build` ✓、`Typecheck and build` ✓、`Windows build` ✓）⇒ ⇒ **Windows 默认构建那条由 CI 验过了** ✓ ⇒ ⇒ 上一条"没验到"到此刻为止 ✓ ⇒ ⇒ 本条归档 ✓。

**下次怎么早发现**：写 `expect`/`allow` 条件之前 ⇒ ⇒ 先把**使用者**列出来（谁引用它、那个引用在什么条件下成立 ✓）⇒ ⇒ 别从"它大概在某个平台上被用"开始 ⇒ ⇒ 而**一条恒定只跑一种形状的检查，答不了别的形状的问题** ⇒ ⇒ 报"验过了"之前先问"验的是哪几种形状" ⇒ ⇒ 而钉 action 的 SHA 时 ⇒ ⇒ 挑**在默认分支历史里**的那个 ⇒ ⇒ 不挑"提交还存在"的那个 ✓ ⇒ ⇒ 而**本地那条命令扫的对象要与 CI 同一档** ⇒ ⇒ 子集不算 ✓。

**依据**：运行 `46271274631` 与 `46271274663`（第一轮）、`46339229930`（第二轮）；[src-tauri/src/config.rs](../src-tauri/src/config.rs)、[src-tauri/src/logging/mod.rs](../src-tauri/src/logging/mod.rs) 的三处条件；[.github/workflows/ci.yml](../.github/workflows/ci.yml) 与 [tauri-build.yml](../.github/workflows/tauri-build.yml) 的 action 钉法；[.github/dependabot.yml](../.github/dependabot.yml) 的冷却期；[Rust 判据](development/rust-feature-criteria.md) §4；[工作流自身的门](development/workflow-lint.md) §1、§2.1、§2.9。

### CI-17 第一次跑 tag 路径，就撞上一个从没被验过的约束（已修）

**现象**（2026-11-30 推 tag `0.9.9-pre1` 后，运行 `46349666651`）：`Build Tauri Desktop` 里 macOS ✓、Linux ✓，**Windows ✗** ⇒ ⇒ 失败在 `Build platform bundles` ⇒ ⇒ 日志原文：

```
optional pre-release identifier in app version must be numeric-only
and cannot be greater than 65535 for msi target
```

⇒ ⇒ 应用在 Windows 上**编译成了**（`Built application at: …markflow.exe` ✓）⇒ ⇒ 失败在**打包**那一步 ⇒ ⇒ ⇒⇒ 不是代码问题，是版本号与打包器的一个约定 ✓。

**原因**：Windows Installer 的 `ProductVersion` 是**四段数字**（major.minor.patch.第四段 ✓）⇒ ⇒ tauri 把**预发布号塞进第四段** ⇒ ⇒ 所以预发布标识必须是**纯数字且 ≤ 65535** ⇒ ⇒ `pre1` 不是数字 ⇒ ⇒ ⇒⇒ MSI 打不出来 ⇒ ⇒（NSIS 那条路只用 major.minor.patch ⇒ ⇒ 宽容 ✓ ⇒ ⇒ 但交付物里有 MSI ⇒ ⇒ ⇒⇒ 约束落在**版本号**上，不是落在"哪个 bundler"上 ✓）。

⇒ ⇒ **为什么以前没撞上**：历史那些 tag（`0.9.8-pre5` 等）它们 commit 里的**应用版本是 0.9.1**（不是自己的 tag 号 ✓）⇒ ⇒ MSI 看到的永远是 0.9.1 ⇒ ⇒ 永远没有预发布号 ⇒ ⇒ ⇒⇒ **版本与 tag 不一致，把这条约束一直掩盖着** ⇒ ⇒ ⇒⇒ 今天把两者对齐 ⇒ ⇒ 它第一次变成可见的失败 ✓ ⇒ ⇒ ⇒⇒ **一致性不是洁癖 ⇒ ⇒ 它让隐藏的约束显形** ✓。

**修法**（2026-11-30）：

- 标签用 `0.9.9`（纯版本号 ⇒ ⇒ MSI/NSIS 都装得下 ✓）⇒ ⇒ `0.9.9-pre1` 已删 ✓ ⇒ ⇒ tag 重推 ⇒ ⇒ 三个平台的桌面构建全过 ✓。
- **把这条约束做成门**（不是靠记性）：[scripts/check-version.ts](../scripts/check-version.ts) 的 `check:version` ⇒ ⇒ 进 `lint` 那条链 ⇒ ⇒ 本地与 CI 同一档 ✓ ⇒ ⇒ ⇒⇒ **推 tag 之前就能看出来** ⇒ ⇒ 不用等三个平台的 runner 跑完才发现 ✓。
- 门查三件事：**四处版本相等** ✓、**MSI 预约束** ✓、**CHANGELOG 有当前版本那一节** ✓ ⇒ ⇒ 三件都是"靠记性就会漏"的 ⇒ ⇒ 所以要有门 ✓。

**下次怎么早发现**：版本号带预发布标识时 ⇒ ⇒ 只能是**纯数字**（`0.9.9-1` ✓ ⇒ ⇒ `0.9.9-pre1` ✗）⇒ ⇒ 门会拦 ✓ ⇒ ⇒ 而**改版本号时四处一起改**（`package.json` ✓、`src-tauri/Cargo.toml` ✓、`src-tauri/tauri.conf.json` ✓、`src-tauri/Cargo.lock` 根包 ✓）⇒ ⇒ `cargo --locked` 也会拦一次（锁文件与版本对不上 ⇒ ⇒ 直接拒绝 ✓）⇒ ⇒ ⇒⇒ 别绕过它 ✓。

**依据**：运行 `46349666651`（Build Tauri Desktop）；tauri-bundler 的 `bundle/windows/msi/mod.rs` 的 `convert_version` ⇒ ⇒ 预发布号与构建元数据都要 `parse::<u64>()` 且 ≤ 65535 ✓ ⇒ ⇒ 第四段就是 MSI 的 `ProductVersion` ✓。

**结案**（2026-11-30）：tag `0.9.9`（纯版本号 ⇒ ⇒ 应用内版本与 tag 同为 `0.9.9` ⇒ ⇒）跑完 `Build Tauri Desktop` ⇒ ⇒ **三个平台的桌面包全过**（运行 `46374567243` ⇒ ⇒ macOS ✓、Linux ✓、**Windows ✓** ⇒ ⇒）⇒ ⇒ ⇒⇒ 这一条从"隐藏约束"变成"一条会红的门"（`check:version` 的 MSI 预约束 ✓）⇒ ⇒ ⇒⇒ 而在那之前，它被**版本与 tag 不一致**掩盖着 ⇒ ⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒

### CI-18 同一步在 Linux/macOS 上绿，在 Windows 上红（已修）

**现象**（2026-11-30 推 tag `0.9.9` 后，运行 `46363051157`）：`Build Tauri Desktop` 里 macOS ✓、Linux ✓、**Windows ✗** ⇒ ⇒ 而这次失败在**更靠后**的一步 ⇒ ⇒ `Build platform bundles` ✓（**MSI 打出来了 ✓ ⇒⇒ CI-17 那条约束解决了 ✓**）⇒ ⇒ 失败的是 `Collect and verify required artifacts` ✓：

```
error: Expected windows-x64, macos-universal, or linux-x64
  at desktopPlatform (scripts/desktop-artifacts.ts:25:13)
```

**原因**：**runner 的默认 shell 按平台不同** ✓ ⇒ ⇒ Linux/macOS 是 bash ✓ ⇒ ⇒ **Windows 是 PowerShell** ✓ ⇒ ⇒ 而步骤里写的是 `"$ARTIFACT_PLATFORM"` ⇒ ⇒ 那是 **bash** 的写法 ✓ ⇒ ⇒ 在 PowerShell 里 `$ARTIFACT_PLATFORM` 是**字面量**（PowerShell 读环境变量要写 `$env:ARTIFACT_PLATFORM` ✓）⇒ ⇒ 脚本收到的是那十三个字符而不是平台名 ✓ ⇒ ⇒ ⇒⇒ 于是当场抛错 ✓ ⇒ ⇒ ⇒⇒ **同一步、同一份工作流，三个平台两种 shell** ⇒ ⇒ ⇒⇒ 这一步以前从没跑过 ⇒ ⇒ 第一次跑就撞上 ✓。

**修法**（2026-11-30）：那一步显式写 `shell: bash` ✓ ⇒ ⇒ 三个平台同一套语法 ✓ ⇒ ⇒ Windows 上是 Git Bash ✓ ⇒ ⇒ ⇒⇒ **一处** ⇒ ⇒ 不按平台各写各的 ✓。

**下次怎么早发现**：**跨平台跑的 `run:` 步骤 ⇒ ⇒ 显式声明 `shell:`** ✓ ⇒ ⇒ 尤其步骤里用了 `$VAR` ✓ ⇒ ⇒ 因为不声明就等于默认按平台走 ✓ ⇒ ⇒ ⇒⇒ 而 actionlint **不会**拦这一条（它按 workflow 的默认 shell 检查 ✓ ⇒ ⇒ 声明错了它也不报 ✓）⇒ ⇒ ⇒⇒ ⇒⇒ 只能靠人记住 ⇒ ⇒ ⇒⇒ 所以写进[工作流自身的门](development/workflow-lint.md) §2.10 ✓ ⇒ ⇒ 撞过一次就记在这里 ✓。

**依据**：运行 `46363051157`（Build Tauri Desktop）；[.github/workflows/tauri-build.yml](../.github/workflows/tauri-build.yml) 的 `Collect and verify required artifacts` 步骤；GitHub 的 runner 默认 shell（Windows 是 PowerShell ✓）。

**结案**（2026-11-30）：tag `0.9.9` 重新打在**门已过的那个 commit** 上（段 4 的规则 ✓）⇒ ⇒ `Build Tauri Desktop` 的 **Windows 那条也过了**（运行 `46374567243` ⇒ ⇒）⇒ ⇒ ⇒⇒ 三个平台的桌面包全过 ⇒ ⇒ ⇒⇒ 而这一条与 CI-17 一起，**两次红都变成了"下一次不用再发现它"的东西**（CI-17 ⇒⇒ 一条会红的门 ✓；CI-18 ⇒⇒ 一条写下来的规则 ✓）⇒ ⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒

### CI-19 全量端到端里偶发红一条，单独跑总过（**已定位，已修**）

**现象**（2026-12-02，界面原语层那轮收口）：`bun run test:e2e` 在 `tests/e2e/workbench-source-scroll.spec.ts` 上红过一次 ⇒ ⇒ 那次红的是 `:91`（映射段落同步与编辑区中心章高亮 ✓）⇒ ⇒ 早一轮同一份树上红的是 `:453`（恢复隐藏面板后的同步 ✓）⇒ ⇒ ⇒⇒ **两次红的不是同一条断言 ✓** ⇒ ⇒ ⇒⇒

**原因**（2026-12-02 定位）：**应用会覆盖用户刚做的滚动 ✓** ⇒ ⇒ 应用的放置与用户的滚动落在同一帧 ⇒ ⇒ 浏览器把两次滚动合成一个事件上报 ⇒ ⇒ 上报的是**应用那个位置** ⇒ ⇒ 事件被 `isOwnScroll` 判成"应用自己的" ⇒ ⇒ **用户的滚动就此消失** ⇒ ⇒ ⇒④ 编辑器因此停在原处（实测差 **70.98** 行 ✓）⇒ ⇒ ⇒④
**第二个缺陷 ✓**：**应用自己的放置会被布局变化撤掉 ✓** ⇒ ⇒ 锚点只听得见滚动事件 ⇒ ⇒ 事件晚到一帧 ⇒ ⇒ 那一帧里几何变了 ⇒ ⇒ 编辑器按**旧锚点**贴回去 ⇒ ⇒ ⇒④
**为什么偶发 ✓**：侧栏宽度有过渡（200ms ✓）⇒ ⇒ 那段时间里编辑器宽度逐帧变 ⇒ ⇒ 几何逐帧重建 ⇒ ⇒ 还原逐帧发生 ⇒ ⇒ **用户的滚动落在哪一帧决定它丢不丢** ⇒ ⇒ ⇒④ ⇒ ⇒ 全量跑时机器更慢 ⇒ ⇒ 时间线更长 ⇒ ⇒ 撞上的机会更多 ✓ ⇒ ⇒ ⇒④
**不是断言松紧的问题 ✓** ⇒ ⇒ 断言全程没动过 ✓ ⇒ ⇒ 变的是应用自己踩了自己的放置 ✓ ⇒ ⇒ ⇒④

**修法**（2026-12-02）：**应用的放置不覆盖用户挪过的面板 ✓** ⇒ ⇒ 判据是位置（应用自己放的位置会原样报回来 ✓ ⇒ ⇒ 对不上就是用户挪的 ✓）⇒ ⇒ ⇒④ **锚点归模块所有 ✓** ⇒ ⇒ 谁挪了滚动谁改它 ✓ ⇒ ⇒ 应用放下位置时也改 ✓ ⇒ ⇒ ⇒④
**断言不动** ✓ ⇒ ⇒ 两条新增用例分别钉这两个缺陷 ✓ ⇒ ⇒ 去掉守卫时它们 10 次全红 ✓ ⇒ ⇒ 装上守卫时 10 次全过 ✓ ⇒ ⇒ ⇒④

**下次怎么早发现**：**收口档连续跑两次全量端到端** ✓ ⇒ ⇒ 哪一次红了就**单独跑那条 spec** ✓ ⇒ ⇒ 单独跑过 ⇒⇒ 记成负载敏感 ✓ ⇒⇒ 不动断言 ✓ ⇒ ⇒ ⇒⇒ **新增** ✓ ⇒ ⇒ **偶发的那条 spec 重复跑 20 次** ✓ ⇒ ⇒ 偶发的东西在重复里现形 ✓ ⇒ ⇒ 单跑十次全过不能结案 ✓ ⇒ ⇒ ⇒④

**依据**：2026-12-02 的两轮 `bun run test:e2e` 输出；`bunx playwright test tests/e2e/workbench-source-scroll.spec.ts`（修前重复 20 次红 2 次 ✓ ⇒ ⇒ 单跑十次全过 ✓）；修后同一条重复 40 次全过 ✓；全量端到端 208 过 ✓（新增两条用例 ✓）。

**补记**（2026-12-05，滚动同步重建那轮）：**上面的修法是在旧前提上打的补丁** ✓ ⇒ ⇒ 判据是"应用自己放的位置" ⇒ ⇒ 那是**猜** ⇒ ⇒ ⇒④ ⇒ ⇒ 猜错就是吞掉读者的滚动 ⇒ ⇒ 这一类偶发还会再来 ⇒ ⇒ ⇒④
⇒ ⇒ **根因在前提** ✓ ⇒ ⇒ 位置同步没有唯一事实 ⇒ ⇒ 两栏各自记位置 ⇒ ⇒ 谁先谁后靠时间 ⇒ ⇒ ⇒④
⇒ ⇒ **新模型** ⇒ ⇒ 事实只有一份（每份文档一份）⇒ ⇒ 视口变化只认输入视图 ⇒ ⇒ 放置不成为同步的源 ⇒ ⇒ ⇒④
⇒ ⇒ **那一轮的守卫与锚点机制一起退役** ⇒ ⇒ 退役的名字进了门禁 ⇒ ⇒ 源码里再出现就红 ⇒ ⇒ ⇒④
⇒ ⇒ 详见 [滚动同步重建计划](design/scroll-sync-rebuild-plan-2026-12-05.md) ⇒ ⇒ ⇒④

### CI-20 全量端到端里偶发红一条，报错落在产物收尾（**未定位**）

**现象**（2026-12-04，滚动同步那轮收口）：`bun run check:full` ⇒ ⇒ 端到端那一档红一条 ⇒ ⇒ 是 `tests/e2e/web-native-pdf-baseline.spec.ts` 的「built mathml」⇒ ⇒ 214 过、1 跳过、1 红 ⇒ ⇒ 而**报错不在断言上** ⇒ ⇒ 落在 Playwright 收自己录像产物的那一段 ⇒ ⇒：

```
Error: browserContext.close: ENOENT: no such file or directory, open
'.../test-results/.playwright-artifacts-0/traces/79b47864763f63c9819c-bdafc19311de0b258acd-recording280.trace'
```

**原因**：**未定位** ⇒ ⇒ **已排除的范围** ⇒ ⇒

- **不是断言失败** ⇒ ⇒ 那一条 spec 单独跑 **9/9 全过** ✓ ⇒ ⇒ 含红的那一条 ✓ ⇒ ⇒ ⇒④
- **不是应用行为** ⇒ ⇒ 报错发生在 `browserContext.close` ⇒ ⇒ 是 Playwright 收产物那一段 ⇒ ⇒ ⇒④
- **不是这一轮的改动** ⇒ ⇒ 同一份树上 2026-12-04 的三轮全量端到端 ⇒ ⇒ 215 过 ✓ ⇒⇒ 214 过 1 红 ✓ ⇒⇒ 215 过 ✓ ⇒⇒ ⇒④
- **与 CI-19 不是同一类** ⇒ ⇒ CI-19 红的是断言（应用覆盖了用户刚做的滚动 ⇒ ⇒ 已由这一轮改掉 ✓）⇒ ⇒ 这一条红在**产物收尾** ⇒ ⇒ ⇒④

**修法**：**未修**（未定位）⇒ ⇒ 不拿"重跑就过"当修法 ⇒ ⇒ 单跑全过不能结案（CI-19 的规矩 ✓）⇒ ⇒ ⇒④

**下次怎么早发现**：**收口档连续跑两次全量端到端** ✓ ⇒ ⇒ 红了就**单独跑那条 spec** ✓ ⇒ ⇒ 单独跑过 ⇒ ⇒ 记成负载敏感 ⇒ ⇒ **不动断言** ⇒ ⇒ ⇒④ ⇒ ⇒ 偶发的那条 spec 重复跑 20 次 ⇒ ⇒ 偶发的东西在重复里现形 ✓ ⇒ ⇒ 单跑十次全过不能结案 ✓ ⇒ ⇒ ⇒④

**依据**：2026-12-04 的三轮 `bun run test:e2e` 输出（215 过 ✓ / 214 过 1 红 ✓ / 215 过 ✓）；`bun run test:e2e -- tests/e2e/web-native-pdf-baseline.spec.ts`（9/9 全过 ✓）；`bun run check:full` 那一轮的输出 ⇒ ⇒ 那一轮因为这一条红**没有跑到 Rust 那一档** ⇒ ⇒ 补跑 `bun run check:rust` ⇒ ⇒ 退出码 0 ✓（工具链核对 ✓、fmt ✓、两种 feature 形状各一次测试与 clippy ✓）。

**补记**（2026-12-05，滚动同步重建那轮的收口验证）：**同一类又出现一次，红在别的 spec 上** ⇒ ⇒ `tests/e2e/message-region.spec.ts` 的「body portal notifications stay above the open export dialog at 1600px」⇒ ⇒ 报错同样是 `browserContext.close: ENOENT … recording152.trace` ⇒ ⇒ ⇒④
⇒ ⇒ **单独跑那条 spec 15/15 全过** ✓ ⇒ ⇒ **不是断言失败** ✓ ⇒ ⇒ ⇒④
⇒ ⇒ **这一条每次落在不同的 spec 上** ⇒ ⇒ 与"某条 spec 有问题"那种形状不同 ⇒ ⇒ ⇒④

**这一类已定位一种机制，不是"随机"** ⇒⇒ 收尾要打开的是 `test-results/.playwright-artifacts-0/traces/<id>-recording*.trace` ⇒⇒ 那是**本次运行的暂存目录** ⇒⇒ 文件在收尾前不在了 ⇒⇒ ⇒④：

- **机制 A：同一个检出目录里同时跑了两个 Playwright** ⇒⇒ 第二个 runner 建产物目录并在收尾时清空 ⇒⇒ 把第一个正在写的录像删了 ⇒⇒ ⇒④
  ⇒⇒ **这一轮的红就是它** ⇒⇒ 当时后台在跑全量端到端 ✓ ⇒⇒ 同一检出里又起了 `check:sync` 的端到端 ✓ ⇒⇒ ⇒④
  ⇒⇒ **证据** ⇒⇒ 串行重跑 ⇒⇒ 全量端到端 223 过 ✓、退出码 0 ✓ ⇒⇒ ⇒④
  ⇒⇒ **修法** ⇒⇒ 一个检出目录一次只跑一个 Playwright ✓ ⇒⇒ 不并发 ⇒⇒ ⇒④

- **"保留失败录像的搬运与收尾次序"那个猜测不成立** ⇒⇒ 单独把红过的那条 spec 重复跑 20 次（300 条）⇒⇒ **全过** ✓ ⇒⇒ 收尾错误一次都没出现 ⇒⇒ ⇒④
  ⇒⇒ ⇒⇒ 它不是那条 spec 自己的竞态 ⇒⇒ 撤掉这个机制 ⇒⇒ ⇒④

- **2026-12-04 那一次仍未定位** ⇒⇒ 已排除：CI 里每个 job 各自一份检出且只跑一次端到端 ✓ ⇒⇒ 仓库里没有嵌套的 Playwright runner ✓ ⇒⇒ ⇒④
  ⇒⇒ ⇒⇒ 只用库启动浏览器的脚本不写 runner 的暂存目录 ✓ ⇒⇒ ⇒④

⇒ ⇒ **依据**：2026-12-05 的 `bun run test:e2e` 输出（222 过 ✓、1 跳过 ✓、1 红 ✓ ⇒ ⇒ 红的那条报错落在产物收尾 ✓）；`npx playwright test tests/e2e/message-region.spec.ts`（15/15 全过 ✓）；`npx playwright test tests/e2e/message-region.spec.ts --repeat-each=20`（**300 条全过** ✓ ⇒ ⇒ 那个猜测不成立 ✓）；串行重跑的全量端到端（223 过 ✓、退出码 0 ✓）。

### CI-21 全量端到端里偶发红"导入结果那一批不见了"（**未定位**）

**现象**（2026-12-08，阶段 B 收尾那几轮全量端到端 ⇒ ⇒ 三轮红）：

- 03:07 起那轮 ⇒ ⇒ 红 `tests/e2e/message-lifecycle.spec.ts:167` ⇒ ⇒ 235 过、1 跳过、1 红。
- 09:25 起那轮 ⇒ ⇒ 红 `message-lifecycle.spec.ts:167` 与 `message-lifecycle.spec.ts:97` ⇒ ⇒ 234 过、1 跳过、2 红。
- 09:58 起那轮 ⇒ ⇒ 红 `message-lifecycle.spec.ts:167` 与 `tests/e2e/message-region.spec.ts:174` ⇒ ⇒ 234 过、1 跳过、2 红。

⇒ ⇒ **三轮红的组合不同** ⇒ ⇒ 不是同一条断言 ⇒ ⇒ 与 CI-19 同一形状（症状不是原因 ✓ ⇒ 元规则第三条 ✓）。

**报错原文**（Playwright 的 error details，三轮各一份）：

- `:167`（三轮里红了两轮，03:07 那轮红在**同一行**）⇒ ⇒

  ```
  Error: expect(locator).toBeVisible() failed
  Locator: locator('.mf-message-result')
  Expected: visible
  Timeout: 5000ms
  Error: element(s) not found
    > 179 |   await expect(page.locator('.mf-message-result')).toBeVisible();
  ```

  ⇒ ⇒ **那一批导入结果不在页面里** ⇒ ⇒ 失败瞬间的页面快照只剩导航按钮与 `status: "[]"`（那是 `data-exits`）。

- `:97`（non-finite engine timing uses the bounded exception deadline）⇒ ⇒ `expect(locator('[data-exits]')).toHaveText('[1]')` 得到 `[]`，超时 1500ms ⇒ ⇒ **卡片在期限内没有走完退场**。

**规律**：

- 五次红**全部落在对着开发服务器（4175）跑的 spec 上** ⇒ ⇒ `message-lifecycle` 的夹具页与 `message-region` 的视觉页都在 4175 ⇒ ⇒ 而 4173（生产构建的预览）上的用例一条没红 ⇒ ⇒ ⇒④
- ⇒ ⇒ **但这不等于"4175 是原因"** ⇒ ⇒ 一次全量里开发服务器被十条 spec 触及（`export-html-contract`、`math-shared-dom`、`markdown-worker`、`dual-worker`、`math-omml-probe`、`web-native-pdf-baseline` 各有一条 development 分支，`message-presentation` 无条件用它，`architecture-pure-worker` 用它的夹具页）⇒ ⇒ **十条里红了两条** ⇒ ⇒ ⇒④
- 单独跑总过（各 5/5；反复跑也过）⇒ ⇒ ⇒④
- ⇒ ⇒ **这一条不是"负载敏感"** ⇒ ⇒ 2026-12-08 之后按负载专门找过它 ⇒ ⇒ 六轮**带并发只读负载**的全量端到端（每轮 236 过 ✓）⇒ ⇒ 两条 spec 各 6 遍（150 条全过 ✓）⇒ ⇒ 早前那轮的四轮变异观察器与六轮带抖动计时的探针 ⇒ ⇒ **一次都没现形** ⇒ ⇒ ⇒④
  ⇒ ⇒ ⇒⇒ **⇒⇒ 所以前面把它叫"负载敏感"是没有根据的 ⇒⇒ 这里改口** ⇒⇒ ⇒④
- 这几轮前后各有一次全绿（236 过 / 237 过）⇒ ⇒ ⇒④

**已排除的范围**：

1. **不是"页面被重载 ⇒ 状态被清空"** ⇒ ⇒ 这一条被四个探针各测一次，全部否定 ⇒ ⇒ ⇒④
   - 探针一（往树里写文件）：页面里放一个 `window` 上的标记，依次写 `dist/` 里的 html、`dist/index.html`、仓库里的 md、`src/` 下的源文件、被引用的 `src/App.tsx` ⇒ ⇒ 标记都还在 ⇒ ⇒ 没有重载 ⇒ ⇒ ⇒④
   - 探针二（真的跑一次 `vite build`，写满 `dist/`）⇒ ⇒ 4175 上的两个页面都没有重载 ⇒ ⇒ ⇒④
   - 探针三（早前那轮的）：往 `test-results/` 里写一个文件 ⇒ ⇒ 页面没有重载 ⇒ ⇒ ⇒④
   - 探针四（早前那轮的，冷的开发服务器 ⇒ ⇒ 第一次打开夹具页）⇒ ⇒ 日志里只有一次导航 ⇒ ⇒ 没有重载 ⇒ ⇒ ⇒④
     ⇒ ⇒ **写文件不会让开发服务器重载页面，冷服务器也不会** ⇒ ⇒ 这条路走不通 ⇒ ⇒ ⇒④
2. **不是"快照少了元素 ⇒ 页面被换掉"** ⇒ ⇒ 静置时那个夹具页面的 aria 快照是「导航 + 两个 status + textbox"编辑器"」，而失败快照在第一个 status 之后就被截断了 ⇒ ⇒ **Playwright 的失败快照是截短的** ⇒ ⇒ 快照里没有 textarea **不能**当页面被重载的证据 ⇒ ⇒ ⇒④
3. **不是 CI-20 那个形状**（产物收尾的 `browserContext.close: ENOENT`）⇒ ⇒ 这几轮报的是断言失败，不是收尾报错 ⇒ ⇒ ⇒④
4. **不是这一轮的改动** ⇒ ⇒ 改前改后各有一次全绿 ⇒ ⇒ ⇒④
5. **不是"那一刻跑的不是这份代码"** ⇒ ⇒ 开发服务器**会**失效缓存 ⇒ ⇒ ⇒④
   - ⇒ ⇒ 同一个 URL、同一个服务器，只改文件 ⇒ ⇒ 下一次页面加载拿到的是**新代码** ⇒ ⇒ ⇒④
   - ⇒ ⇒ ⇒⇒ `tests/` 下的夹具模块 ✓ 与 `src/` 下的模块 ✓ 都验过 ⇒ ⇒ ⇒④
   - ⇒ ⇒ ⇒⇒ **⇒⇒ 所以后两轮红不是"发的是修复前的代码"** ⇒ ⇒ ⇒④

**原因**：**未定位** ⇒ ⇒ 但已经收窄到一句话 ⇒ ⇒ **那一批不是被退场收走的，是被直接卸载的** ⇒ ⇒ 证据是早前那轮那个变异观察器探针：⇒ ⇒

```
21378 REMOVE result(leaving=null, text=导入结果3.md：失败)   ← 被移除时没有退场标志
21378 ADD    result(leaving=null, text=导入结果4.md：失败)   ← 同一毫秒出现了下一批
```

⇒ ⇒ **退场收走的那一批带 `leaving=true`（成功批次就是这样：10861 REMOVE result(leaving=true, ...)）** ⇒ ⇒ **失败批次被移除时 `leaving=null` ⇒ ⇒ 它没有走退场 ⇒ ⇒ 是 React 直接把它摘了** ⇒ ⇒ 而且摘它的同一毫秒出现了**下一批** ⇒ ⇒ ⇒④

⇒ ⇒ **⚠️ 这一条观察要配上时刻看** ⇒ ⇒ 它发生在 12-08 11:32 ⇒ ⇒ 而**夹具的契约是 15:35 才改的**（把"正在退场"从组件内部搬到主人那儿 ✓ ⇒ ⇒ 那正是 `d2f275e` 的一部分 ✓）⇒ ⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ 所以那次观察说的是修复前那份代码** ⇒⇒ 而三轮红里**只有第一轮（11:07）在修复之前** ⇒⇒ 后两轮（17:30 / 18:09）在修复之后 ⇒⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ ⇒⇒ 后两轮为什么还会红，这一点还没有解释** ⇒⇒ 两边都留着：① 那一刻开发服务器发的是修复前的代码（它按需转换、应当失效缓存 ✓ ⇒⇒ 待验 ✓）⇒⇒ ② 修复后的代码里仍有一条能摘掉那一批的路（当前代码里 `onClose` 只在 hook 的 `finish()` 里被调用 ✓ ⇒⇒ 而 `finish()` 只在 `leaving` 为真时可达 ✓ ⇒⇒ 而 `leaving` 只由主人置真 ✓ ⇒⇒ ⇒④）⇒⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ ⇒⇒ ⇒⇒ 两条现在都排除了** ⇒⇒ 枚举排除了 ② ✓ ⇒⇒ 失效缓存的探针排除了 ① ✓ ⇒⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ 剩下的只有"那一刻那一批的状态与 DOM 对不上"** ⇒⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒** ⇒⇒ ⇒④

⇒ ⇒ **⇒⇒ 剩下要问的是**：那一批的状态是怎么变成 null（或变成另一个批次）的 ⇒ ⇒ 而夹具里能这么做的只有 `setBatch` ⇒ ⇒ ⇒④

**判别探针已经装好并武装着** ⇒ ⇒ `tests/fixtures/messages/message-lifecycle-client.tsx` 现在挂着两样东西（**只在 `?probe=1` 时装上 ✓** ⇒⇒ 别的 spec 不受影响 ✓）⇒ ⇒ ⇒④

- `window.__probeState()` ⇒⇒ 那一刻的 `batch`（id/failed/leaving）、`noticeStore.list()`、DOM 里 `.mf-message-result` 的个数、`.mf-message` 区域还在不在、`exits`/`hides` ⇒ ⇒ ⇒④
- 一个变异观察器 ⇒⇒ 每一次结果或卡片被摘掉都记下**它带着什么 `leaving` 标志**与那一刻的状态 ⇒⇒ ⇒④

⇒ ⇒ **健康路径上的基线已经拿到** ⇒ ⇒ 每一次移除都带 `leaving=true`（退场收走的）⇒ ⇒ **不带的就是异常** ⇒ ⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ 健康时那一刻的状态是** `batch={id:3, failed:true, leaving:false}`、`notices=[保存失败通知]`、`results=1` ⇒⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ ⇒⇒ 三样里少哪一样，机制就是哪一条** ⇒⇒ ⇒④

⇒ ⇒ **下一次它红的时候，证据自动在输出里** ⇒ ⇒ 不用谁记得先架探针 ⇒⇒ ⇒④

**枚举做完了（不靠复现）** ⇒ ⇒ 在**当前**代码里追一遍 `onClose`（唯一能移除批次的回调）的全部到达路径 ⇒ ⇒ ⇒④
⇒ ⇒ 它只在 hook 的 `finish()` 里被调用 ⇒ ⇒ `finish()` 只在 `leaving` 为真时可达 ⇒ ⇒ `leaving` 只由主人经 `onHide` 置真 ⇒ ⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ ⇒⇒ 而"请求"只有两个来源：关闭按钮、停留期限的定时器** ⇒⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ 所以：失败的导入结果那一批，只能被用户关掉** ⇒⇒ （它没有停留资格 ✓ ⇒⇒ `importResultsAutoHide` ✓ ⇒⇒ 已有单元守卫 ✓）⇒⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ 枚举与守卫写进了 [消息面设计](design/message-surface-2026-11-07.md) §10.9** ⇒⇒ ⇒④

**这条契约从此有单元守卫** ⇒ ⇒ 此前**只由那条间歇红的端到端用例在管** ⇒ ⇒ 现在落到 `tests/unit/message-lifecycle.test.ts` ⇒ ⇒ 每次都跑 ⇒ ⇒ ⇒④
⇒ ⇒ **没有人要求过 ⇒⇒ 它不走** ⇒⇒ 判别力：给没有资格的那一批也定一个期限 ⇒⇒ **只红这一条** ✓ ⇒⇒ ⇒④
⇒ ⇒ **有期限 ⇒⇒ 先请求、再退场、最后才被收走** ⇒⇒ 判别力：退场一开始就收走 ⇒⇒ 就红 ⇒⇒ ⇒④
⇒ ⇒ ⇒⇒ **⇒⇒ ⇒⇒ ⇒⇒ 这三条把"那一批会不会自己没了"钉在每次都跑的地方** ⇒⇒ ⇒④

**修法**：**未修**（未定位）⇒ ⇒ 按 CI-19 的规矩，**不拿"重跑就过"当修法** ⇒ ⇒ **断言不动** ⇒ ⇒ ⇒④

**下次怎么早发现**：

- 收口档连续跑两次全量端到端 ⇒ ⇒ 红了就单独跑那条 spec ⇒ ⇒ 单独跑过 ⇒ ⇒ 记成"单独跑不出来" ⇒ ⇒ 不动断言 ⇒ ⇒ ⇒④
- ⇒ ⇒ **不要写成"负载敏感"** ⇒ ⇒ 这一条已经被专门找过 ⇒⇒ 带并发负载跑不出它 ⇒⇒ ⇒④
- **探针已经武装着** ⇒ ⇒ `message-lifecycle` 那条 spec 永远带着 `?probe=1` 跑 ⇒ ⇒ 下一次红的时候，输出里直接就有"那一批是怎么没的" ⇒ ⇒ 不用谁记得先架 ⇒ ⇒ ⇒④
- 全量端到端与别的门禁**不要同时在一个检出目录里跑**（CI-20 机制 A 那一条 ✓）⇒ ⇒ ⇒④

**依据**：2026-12-08 三轮 `bun run test:e2e` 的输出（235 过 / 1 跳过 / 1 红 与 两轮 234 过 / 1 跳过 / 2 红）；三轮的 Playwright error details 与失败瞬间的页面快照；两条 spec 单独跑各 5/5 全过；早前那轮的四个探针（变异观察器、计时抖动、往树里写文件、冷的开发服务器）与其输出；本轮的两个探针（写文件与真的 `vite build` 都不重载、静置页面的 aria 快照）；**本轮为找它专门做的六轮带并发只读负载的全量端到端（每轮 236 过 ✓）与两条 spec 各 6 遍（150 条全过 ✓）**；**探针的基线输出**（健康时每一次移除都带 `leaving=true` ✓ ⇒⇒ 那一刻的状态是 `batch={id:3,failed:true,leaving:false}` / `notices=[保存失败通知]` / `results=1` ✓）；**那几个时刻**（夹具契约 15:35 改 ✓、钩子 14:08 与 15:33 改 ✓、三轮红在 11:07 / 17:30 / 18:09 ✓、早前探针在 11:32 ✓）与**修复前那份夹具**（`batch` 是 `{id, failed}` ✓ ⇒⇒ 退场标志住在组件内部 ✓ ⇒⇒ 只有 `onClose` 移除批次 ✓ ⇒⇒ 而修复前的 `finish()` 读的是"此刻最新"的那一对回调 ✓）。

## 新增条目的规则

- **编号稳定，不重用**。删掉的条目留编号，标注"已作废"，不回收。
- **四段齐全**。哪一段没有证据，就写"未记录"并说明缺什么，**不要编**。
- **早发现那一段必须是一条可执行的动作**，不能是"以后注意"。
- **归档前先核对原始证据**：运行链接、测试输出、报告文件、复现步骤至少能在一处对上。原始证据已在归档期外的，写清存放位置与获取方式。
- **原因未定位的条目照收**，但原因那一段要写明"未定位"以及已排除的范围，不要用推测填。

## 相关文档

- [CI 说明](ci.md)：机制、触发与门禁清单。
- [分析与验证规范](development/analysis-and-verification.md)：选档、证据、全量验证的触发条件。
- [收口清单](development/closure-checklist.md)：说"做完了"之前要确认的事。
- [已知失败](contracts/known-failures.md)：已知存在缺陷、暂不阻塞信号的用例。
