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

**7. 门不要递归。** 检查门的那条门，**止于能被证据覆盖的那一层** ⇒⇒ 一条检查如果只能靠"再加一条检查"来证伪 ⇒⇒ 那条就不加 ⇒⇒ 证据要**人能读**（一次红的运行、一份日志、一个 diff）⇒⇒ 而不是靠下一层检查去推断 ⇒⇒ 无限递归的门，最后一件也没证着 ⇒⇒ 而每多一条门都有维护它的代价 ⇒⇒ **停在哪一层，要说清** ✓（本仓库停在哪：仓库里那份 [ruleset 定义](../.github/ruleset.json) 与 GitHub 上那一份之间的漂移**有意不查** ⇒⇒ 改的时候人肉应用一次 ⇒⇒ 那一次动作本身就是证据 ✓ ⇒⇒ 理由见 [CI 说明](ci.md) 的"分支保护"节 ✓）。

## 症状速查表

| 你看到的                                   | 多半是                           | 条目          |
| ------------------------------------------ | -------------------------------- | ------------- |
| CI 绿，但仓库里没有测试在跑                | 早期 CI 的占位通过               | CI-1          |
| 端到端全绿，但测的是上一版代码             | 构建比源码旧                     | CI-2          |
| 一条用例通过，后面一片 idle 超时和连接拒绝 | 上游服务进程崩了                 | CI-3          |
| 端到端报"等不到某个元素"，超时几十秒       | 应用根本没起来                   | CI-4          |
| 边界检查红了却带着提交出去                 | 只跑了 lint 里的一个子项         | CI-5          |
| 本机全绿，交付宿主上炸                     | 平台专属分支本机编不到           | CI-6          |
| 本地 clippy 绿、CI clippy 红               | 本地与 CI 的工具链版本不同       | CI-7          |
| 改了 Rust 侧，CI 里却没人编它              | 原生侧的门只有 Windows 那条      | CI-8          |
| 默认关闭的 feature 坏了，CI 一声不吭       | 没人编那个 feature               | CI-9          |
| 本地那一档有的门，CI 里没有                | 两边不是同一档                   | CI-10         |
| Rust 侧排版乱了，没有任何一道门拦          | 原生侧没有格式门                 | CI-11         |
| Windows 交叉检查"通过"了，但它什么都没编   | 整条检查跳过了                   | CI-12         |
| 某条语义只在 Windows 上被执行与断言        | 跨平台语义挂在了平台实现下面     | CI-13         |
| 改了工作流，坏掉的地方没有任何人发现       | 工作流文件自己就没有门           | CI-14         |
| 新加的门，第一次跑就红                     | 第一次跑就是第一次验             | CI-15         |
| 上轮说"验过了"，这次却红了                 | 那个结论是猜的，或本地跑的是子集 | CI-16         |
| 第一次跑 tag 路径，Windows 打包才红        | 版本号撞上打包器的约定           | CI-17         |
| 同一步 Linux/macOS 绿，Windows 红          | runner 的默认 shell 按平台不同   | CI-18         |
| 端到端偶发红一条，单独跑总过               | 应用覆盖了用户刚做的滚动         | CI-19         |
| 端到端偶发红，报错落在产物收尾             | 两个 Playwright 挤在同一个检出里 | CI-20         |
| 端到端偶发红"那一批不见了"                 | 机制未定位（探针只覆盖一半红处） | CI-21         |
| 切回标签后编辑器位置回到 916               | 放回落在帧末，晚了一拍（已修）   | CI-22（已修） |
| 一行里只剩箭头，正文没了                   | 写的人卡进了重复模式             | CI-24         |
| 命令盒里那一条等久了就超时                 | 等用户回答的时间被算进去了       | CI-25         |
| 端到端偶发红"预览没有对齐"                 | 核对器把"视口被别人动过"判成收手 | CI-26（已修） |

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

**现象**：`src-tauri/` 这个 crate 在 CI 里**只有** `windows-print-chain` 那一条 job 碰过 ⇒⇒ Linux 与 macOS 上从来没有编过它 ⇒⇒ 一份只在 Windows 上编得过的代码可以一直绿着。

**原因**：静默打印是 Windows 专属 ⇒⇒ 交叉检查与默认构建的 lint 都放进了 Windows 那条 job ⇒⇒ 非 Windows 的那半边没人管。

**修法**（2026-11-29）：CI 新增 `Rust build` job（Linux）：格式、两种 feature 形状的 clippy 与测试。

**下次怎么早发现**：原生侧改动时，CI 里必须有一条在 Linux 上编这个 crate 的 job；改 job 时对着这一条看。

**依据**：[.github/workflows/ci.yml](../.github/workflows/ci.yml) 的 `Rust build` job。

### CI-9 默认关闭的 feature 没有任何一条门编它（已修）

**现象**：`pdf-probe` 默认关闭 ⇒⇒ 默认构建编不到它 ⇒⇒ 而它在 CI 里**也没有**任何一条 Unix 侧的门编它（Windows 那条里只有交叉检查夹具编了它）⇒⇒ 没人编的 feature 会静悄悄腐烂。

**原因**：feature 门控是本仓库的既有约定（探针是开发期夹具，不进产品路径）⇒⇒ 默认构建这一侧天然看不到它。

**修法**（2026-11-29）：`Rust build` job 与本地原生档都跑 `--all-features` 的 lint 与测试 ⇒⇒ 两种形状各过一遍。

**下次怎么早发现**：改动落在 feature 门控的代码里 ⇒⇒ 那一档必须带上 `--all-features`（分析与验证规范 §4.4）。

**依据**：[src-tauri/Cargo.toml](../src-tauri/Cargo.toml) 的 `pdf-probe` feature；[package.json](../package.json) 的 `check:rust`。

### CI-10 本地那一档有的门，CI 里没有（已修）

**现象**：本地日常档是 typecheck → format:check → lint → unit → build 五个节点 ⇒⇒ 而 CI 里**没有 format:check** ⇒⇒ 排版问题可以一路进 main ⇒⇒ 两边不是同一档。

**原因**：CI 的工作流是逐步加起来的，加的时候没对着本地那一档的节点清单核。

**修法**（2026-11-29）：CI 补上 `Format check` 步骤；并由 [tests/unit/verification-gates.test.ts](../tests/unit/verification-gates.test.ts) 把两边的节点清单钉在一起 ⇒⇒ CI 少一个节点 ⇒⇒ 那条测试红 ⇒⇒ 补上。

**下次怎么早发现**：改了 `package.json` 的脚本或 CI 的工作流 ⇒⇒ 跑那条测试。

**依据**：[package.json](../package.json) 的 `check`；[.github/workflows/ci.yml](../.github/workflows/ci.yml)。

### CI-11 原生侧没有格式门（已修）

**现象**：Rust 侧的排版没有任何一道门 ⇒⇒ 排版随人变 ⇒⇒ 而 rustfmt 默认**跟着宿主机走**（`newline_style = "Native"`）⇒⇒ 同一份代码在三台机器上排出来的结果不一样 ⇒⇒ 就算加了门，结果也取决于哪台机器跑的。

**修法**（2026-11-29）：`cargo fmt --check` 进原生档与 CI；[src-tauri/rustfmt.toml](../src-tauri/rustfmt.toml) 把行尾钉成 `Unix` ⇒ 三台机器的结果一样。

**下次怎么早发现**：改 `rustfmt.toml` 或原生侧排版时，跑原生档。

**依据**：[src-tauri/rustfmt.toml](../src-tauri/rustfmt.toml)；仓库根 `.gitattributes` 已经把 `*` 钉成 `text=auto eol=lf` ⇒ 两头一致。

### CI-12 Windows 交叉检查"通过"了，但它什么都没编（已修）

**现象**：`bun scripts/check-windows-com.ts` 打印"跳过：本机没有 rustup 工具链"并以 **0 退出** ⇒⇒ 在本机它看起来是绿的 ⇒⇒ 实际上什么都没编。

**原因**（两条叠在一起）：

- 脚本默认用 `stable` 工具链 ⇒⇒ `stable` 会漂 ⇒⇒ 而且本机那个 `stable` **根本没装 rustc** ⇒⇒ 检查整条跳过 ⇒⇒ 一个恒绿的检查比没有检查更糟（它给的是虚假的安全感）。
- 夹具的**依赖清单是人抄的** ⇒⇒ 应用给日志基座加了 `tracing-appender`，夹具的清单还停在旧版本 ⇒⇒ 夹具**编不过** ⇒⇒ 而**本机看不见**（整条跳过）⇒⇒ 直到 CI 上那条 Windows job 编它才红。

**修法**（2026-11-29）：

- 脚本的工具链**默认读仓库钉住的那个版本**（`rust-toolchain.toml` 的 channel），不再用会漂的 `stable` ⇒⇒ 本地与 CI 用同一个工具链 ⇒⇒ 本机这条门真的跑得起来。
- 夹具的**依赖清单从应用那份 `Cargo.toml` 取**（`[dependencies]`、`[target.'cfg(windows)'.dependencies]`、`[lints.clippy]`）⇒⇒ **抄漏的洞关上** ⇒⇒ 应用加依赖时夹具自动跟上。这与"模块清单曾经是人抄的"是同一个坑 ⇒⇒ 同一个修法：**从源头推**。
- 夹具的 `#![allow(dead_code)]` 补上理由 ⇒⇒ 应用那份 `allow_attributes_without_reason` 的 lint 也管得到它。

**下次怎么早发现**：改了应用的依赖或 lint 策略，夹具自动跟着变 ⇒⇒ 不会漏；本机跑一次这条检查，看它是不是真的编了（它现在会打印编过的模块清单）⇒⇒ **注意它只编一种形状**（带探针特性那一种 ✓）⇒⇒ 「没有探针」那一种形状它不编 ⇒⇒ 那一种形状的问题它看不见 ⇒⇒ 那种形状由 **CI 的 Windows job** 编**应用 crate 本身**来验 ✓（见 CI-16 ✓）。

**这条检查抓到过一次同类的问题** ⇒⇒ 一次是夹具漏了依赖（上面那条）⇒⇒ **而"三处 `expect(dead_code)` 的条件"那件事它没抓到** ⇒⇒ 那三处的条件当时只写了 feature 那一维，复审时补上平台那一维 ⇒⇒ 而那个前提是**猜的** ⇒⇒ CI 真跑之后才红 ⇒⇒ **一条恒定只跑一种形状的检查，答不了别的形状的问题** ⇒⇒ 详见 [Rust 判据](development/rust-feature-criteria.md) §4 与 CI-16 ✓。

**依据**：[scripts/check-windows-com.ts](../scripts/check-windows-com.ts)；[rust-toolchain.toml](../rust-toolchain.toml)。

### CI-13 跨平台语义被挂在平台特定的实现下面（已修）

**现象**：授权模型里有一条规则——"**只读授权当写授权用 ⇒ 授权作废**"（原 `consume_grant`）——它与 OS 无关 ⇒⇒ 但它**只被 Windows 那条静默打印路径调用**（`files.rs` 的 `print_native_pdf_impl` 是 `#[cfg(target_os = "windows")]`）⇒⇒ 这条语义**只在 Windows 上被执行** ⇒⇒ 通用写与原文件写回不消费那条只读授权 ⇒⇒ 同一件事在两个平台上结果不同。

**原因**：功能语义与 OS 机制混在了同一层——平台特有的实现（Windows 静默打印）**下面**挂着一条跨平台的规则 ⇒⇒ 规则的存亡取决于平台 ⇒⇒ 它其实没被跨平台统一。

**判据**（见 rencoder 的那条经验）：**cfg 在定义处、统一的是契约而不是机制**——平台机制可以不同，但**同一组断言**必须在每个平台上都成立。本仓库原生侧的 `#[cfg]` 有 33 处、分布在 7 个文件里 ⇒⇒ 没有"一个 platform 模块"⇒⇒ 平台机制散在业务文件里。

**修法**（2026-11-29，分两步做）：

1. **先写语义**（[平台接口契约](design/tauri-migration-m0-contract-2026-10-29.md) §4.2）：一条与平台无关的规则——能力不匹配 ⇒ 该次操作失败 ⇒ **且该授权随之作废**；并记下否掉的方向（统一成"只失败、不作废"）与理由。
2. **再提规则**：`FileAccess::path_for_write` 落在共享层 ⇒⇒ 通用写、原文件写回、打印三条路径都走它 ⇒⇒ 同一个结果；平台特定的那条路径不再自带一份规则（原 `consume_grant` 删除）。**统一的是授权的后果**；对外的呈现仍按各命令的契约（写回给状态 `Invalid`，通用写与打印给错误码 `file-capability-mismatch`）。

**跨平台契约测试**：规则落在共享层 ⇒⇒ 原来那条只挂在 Windows 专属函数上的断言，现在每个平台跑的是同一条 ⇒⇒ 另加一条"通用写路径同样消费授权"的断言 ⇒⇒ 两条都在每个平台上成立 ✓。

**下次怎么早发现**：新增或改动一条"语义与 OS 无关"的行为时，问一句"它在别的平台上也被执行与断言吗"；写新规则时，先问"它该落在共享层还是平台层"。

**依据**：[src-tauri/src/files/](../src-tauri/src/files/) 的 `path_for_write`（在 `access.rs` ✓）与 `print_native_pdf_impl`（在 `mod.rs` ✓）；[平台接口契约](design/tauri-migration-m0-contract-2026-10-29.md) §4.2；[设计原则](design/design-principles.md) §1.5。

### CI-14 工作流文件自己没有任何门（**已修两次：一次撤了，第二次不依赖在线服务**）

**现象**：`.github/workflows/` 里的文件决定"什么会被执行、什么被发布"，但**没有任何检查在看它们** ⇒⇒ 语法错、表达式类型错、runner 标签错、action 入参错 ⇒⇒ GitHub 要到跑的时候才报 ⇒⇒ 那时候已经晚了。

⇒⇒ **2026-12-11 复核：前提还在，但暴露是零** ⇒⇒⇒④
⇒⇒ **门仍然没有** ⇒⇒ `.github/workflows/` 只有 `ci.yml` 与 `tauri-build.yml` ⇒⇒⇒④
⇒⇒ **⇒⇒ 而工作流文件自 `df7fd04`（2026-11-30，撤门那一笔）起没人再改过** ⇒⇒⇒④
⇒⇒ **⇒⇒ 所以今天它是"没人改、所以没暴露"** ⇒⇒ **⇒⇒ 不是"改了没人查"** ⇒⇒⇒④
⇒⇒ **⇒⇒ 这一条要在有人改工作流文件时重新看** ⇒⇒⇒④
⇒⇒ **⇒⇒ 复核之后当天就补了（见下面的"第二次修法"）⇒⇒⇒④**

**原因**：门一直只建在"代码"上（typecheck、lint、测试、原生侧那几道）⇒⇒ 工作流是配置，不是代码 ⇒⇒ 于是没人给它建门。

**第一次修法**（2026-11-29）：新增 `.github/workflows/ci-lint.yml`：**actionlint**（语法、表达式类型、`needs`、runner 标签、action 入参；顺带用 shellcheck 查 `run:` 里的 shell）+ **zizmor**（模板注入、危险触发器、权限过大、版本没钉住）⇒⇒ 顺带修掉 zizmor 报出来的真问题：三处 setup-bun 开了缓存（runner 缓存跨分支共享 ⇒⇒ 一次投毒能让 tag 构建拿到被换过的 bun ⇒⇒ 产物会被发出去 ⇒⇒ 改成 `no-cache: true`）；一处把矩阵值展开进了命令行（改成走环境变量）⇒⇒ 用 `# zizmor: ignore[...]` 逐条记下**为什么不管** ⇒⇒ **忽略注释必须与目标同行** ⇒⇒ 放在上一行不生效 ⇒⇒ 理由写在别处 ✓ ⇒⇒

**又撤了**（2026-11-30）：**那道门依赖在线服务** ⇒⇒ zizmor 的在线审计（`impostor-commit` ✓、`known-vulnerable-actions` ✓）要打 GitHub API ⇒⇒ actionlint 的发布件要在运行时下载 ⇒⇒ **网络一抖，这道门就跑不了** ⇒⇒ 而一道"有时跑不了"的门比没有门更糟（它给的是虚假的安全感 ⇒⇒）⇒⇒
⇒⇒ **所以撤掉的是"CI 上那道"** ⇒⇒ 工具本身留在**本地**（actionlint ✓）⇒⇒ 改工作流时本地跑一遍 ⇒⇒⇒④ ⇒⇒ **⇒⇒ 而缺口还在** ⇒⇒ 只是从"没人查"变成"只有本地人查" ⇒⇒

**第二次修法**（2026-12-11）：**补的是"不依赖在线服务的那一半"** ⇒⇒ 新增 `scripts/check-workflow-gates.ts` ⇒⇒ **它只读文件里的字面量** ⇒⇒ 零网络 ⇒⇒ 本地与 CI 是同一道门 ⇒⇒⇒④
⇒⇒ **它在 `lint` 链里** ⇒⇒ **CI 的 `Lint` 步骤会跑它** ⇒⇒⇒④（`lint` 链的节点清单由 `tests/unit/verification-gates.test.ts` 钉住 ⇒⇒ 少一个节点就红 ✓）
⇒⇒ **查七件事** ⇒⇒ ① 每个 action 钉到 SHA；② `oven-sh/setup-bun` 必须 `no-cache: true`；③ 用了 `$VAR` 的步骤必须显式声明 `shell`；④ `run:` 里不直接展开 `${{ }}`；⑤ 顶层 `permissions` 必须声明且只读；⑥ job 自己不能放大权限；⑦ job 引用别的工作流也要钉住 ⇒⇒⇒④
⇒⇒ **规则本身有单测** ⇒⇒ `tests/unit/workflow-gates.test.ts` ⇒⇒ 喂合成的源码 ⇒⇒ **每条规则都有一条例外** ⇒⇒ 改回去就红 ⇒⇒⇒④
⇒⇒ **解析用 `yaml` 包** ⇒⇒ 不是 `Bun.YAML` ⇒⇒ **node 与 bun 下都跑得动** ⇒⇒⇒④ （单测跑在 vitest 的 node worker 里 ⇒⇒ `Bun` 不存在 ⇒⇒ 用包就两边都过 ✓）
⇒⇒ **查不动的仍在本地** ⇒⇒ 语法、表达式类型、`needs`、runner 标签、action 入参 ⇒⇒ actionlint ✓ ⇒⇒⇒④ SHA 在不在默认分支历史里 ⇒⇒ 那要打 GitHub API ⇒⇒ 仍留在本地 ✓

**下次怎么早发现**：**`bun run check:workflow-gates`**（在 `lint` 链里 ⇒⇒ 提交前跑 `bun run lint` 就跑到了 ✓）⇒⇒ 改了工作流文件，本地再跑一遍 `actionlint`（见[工作流自身的门：怎么用](development/workflow-lint.md) ✓）⇒⇒⇒④ ⇒⇒ **⇒⇒ CI 上那道查的是"文件里读得出来的"** ⇒⇒⇒④ **⇒⇒ 查不出来的那些（入参、表达式、SHA 在不在历史里）只能本地查** ⇒⇒⇒④ ⇒⇒ **⇒⇒ 早发现的顺序：先跑两道门** ⇒⇒ 改回本地那道 ⇒⇒ 改回 CI 那道 ⇒⇒

**依据**：[docs/ci.md](ci.md) 的"工作流自身的检查（CI 上一道 + 本地一道）"节；[工作流自身的门：怎么用](development/workflow-lint.md)；`scripts/check-workflow-gates.ts`；`tests/unit/workflow-gates.test.ts`。

### CI-15 新加的门，第一次跑就红（已修）

**现象**（2026-11-29 推送后）：这一轮新加的三条门**同时**红，而本地全绿。

| 门                      | 红的真因                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CI lint` 的 zizmor job | **zizmor 本身过了**（退出码 0 ✓）⇒⇒ 红的是它内部**上传 SARIF** 那一步 ⇒⇒ 那一步要 `security-events: write` ⇒⇒ 而这道门是只读权限 ⇒⇒ "Resource not accessible by integration" |
| `Rust build`（Linux）   | Tauri 在 Linux 上要系统依赖（webkit2gtk 那一套）⇒⇒ 没装 ⇒⇒ `gdk-sys` 的构建脚本过不去 ⇒⇒ **编译阶段**就红                                                                    |
| `Format check`          | `.github/dependabot.yml` 没排版 ⇒⇒ **本地只查了 docs/scripts/tests 这些子集** ⇒⇒ 没跑整档 ⇒⇒ 违反"档内整道跑"                                                                |

**原因**：三条都是"**新加的门自己第一次跑**"才暴露的 ⇒⇒ 本地没验过它们 ⇒⇒⇒ "第一次跑就是第一次验"⇒⇒⇒ 而"第一次跑"发生在**推送之后** ⇒⇒ 应该在推送前就跑到。

**修法**：

- zizmor-action 传 `advanced-security: false` ⇒⇒ 不上传 SARIF ⇒⇒ finding 只进日志 ⇒⇒ **门照样红**（zizmor 的退出码 ✓）⇒⇒ 权限保持只读 ✓ ⇒⇒ 而且 fork 的 PR 也跑得动 ✓（fork 的 token 没有写权限 ⇒⇒ 传了也会红 ✓）。
- `Rust build` 装 Tauri 的系统依赖（`libwebkit2gtk-4.1-dev`、`libayatana-appindicator3-dev`、`librsvg2-dev`）⇒⇒ **只装编译要的** ⇒⇒ patchelf 与字体是打包才要的 ✓。
- `.github/dependabot.yml` 排版 ✓ ⇒⇒ 且**本地改用整档 `bun run format:check`** ✓ ⇒⇒ 不再用子集冒充整档 ✓。

**下次怎么早发现**：新加的工作流或门 ⇒⇒ **推送前先在本地把它跑一遍** ⇒⇒ actionlint 本地可跑 ✓（zizmor 那条门已撤 ⇒⇒ 见 CI-14 ✓）⇒⇒ 而**平台特有的那一半**（Linux 的系统依赖）本地跑不了 ⇒⇒ 那种只能靠第一次 CI ⇒⇒ **分支保护是那道保险** ⇒⇒ 它已于 2026-11-30 设上（ruleset `CI required` ✓ ⇒⇒ 四个 job 都是 `main` 的必需检查 ✓ ⇒⇒ 无人可绕过 ✓ ⇒⇒ 详见 [CI 说明](ci.md) 的"分支保护"节 ✓）。

**依据**：[.github/workflows/ci.yml](../.github/workflows/ci.yml) 的 `Rust build` job；[.github/workflows/ci.yml](../.github/workflows/ci.yml)（那条 `ci-lint.yml` 已于 2026-11-30 撤销 ⇒⇒ 见 CI-14 ✓）；运行 `46261782236`（主 CI）与 `46261782283`（CI lint）。

### CI-16 上一轮"验过了"的那句话，是猜的（已修）

**现象**（2026-11-29 推送 `0317ade` 后，运行 `46271274631` 与 `46271274663`）：两条门红。

| 门                                                  | 红的真因                                                                                                                                                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CI` 的 `Windows build` 的 `Lint the default build` | 应用 crate 在 **Windows 默认构建**里报三条死代码（`config::resolve`、`register_probe_instance`、`probe_span`）⇒⇒ 这三处 `#[expect(dead_code)]` 的条件里**多了平台那一维** ⇒⇒ 恰好在 Windows 上把「它是死的」那一维关掉 ⇒⇒ `expect` 没生效 ⇒⇒ lint 直接报出来 |
| `CI lint` 的 zizmor job                             | `impostor-commit`：`dtolnay/rust-toolchain` 那个 SHA "在本仓库的历史里没有" ⇒⇒ 三处（`ci.yml` 两处、`tauri-build.yml` 一处）                                                                                                                                 |

**再修一轮**（2026-11-30 推送 `79e175c` 后，运行 `46339229930`）：上面两条修掉了（zizmor 那条变成"8 个忽略、0 high" ✓）⇒⇒ **又冒出一条新的** ⇒⇒ 不是回归 ⇒⇒ 是本地那条命令**压根没扫过那个文件**：

| 门                      | 红的真因                                                                                                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CI lint` 的 zizmor job | `dependabot-cooldown`：`.github/dependabot.yml` 的 `github-actions` 那一条**没有 `cooldown` 块** ⇒⇒ Dependabot 自 2026-07-14 起的**隐式**冷却是**三天** ⇒⇒ zizmor 要求**七天以上** ⇒⇒ 判不足 ⇒⇒ 红 |

⇒⇒ **本地为什么没看见**：本地那条命令是 `zizmor --persona=pedantic .github/workflows/` ⇒⇒ 只扫工作流目录 ⇒⇒ `.github/dependabot.yml` **不在里面** ⇒⇒ 而 CI 那个 action 扫的是**整个仓库**（`GHA_ZIZMOR_INPUTS: .` ✓）⇒⇒ **本地那条是子集，CI 那条是整档** ⇒⇒ 子集冒充整档（CI-15 已经栽过一次同一个坑 ✓）⇒⇒ 本地那条命令改成 `.` ✓。

**原因**（三条，前两条是"上一轮的结论建立在猜测上"，第三条是"本地跑的不是同一档"）：

- 第一条：上一轮把那三处的使用者**猜**成"探针 **+** Windows 的静默打印路径" ⇒⇒ 于是条件里补了 `target_os = "windows"` ⇒⇒ 而**使用者只有探针一处**（`probe.rs` ✓ ⇒ 它在 `lib.rs` 里是 `#[cfg(feature = "pdf-probe")] mod probe;` ✓）⇒⇒ 平台与它们无关 ⇒⇒ 补平台那一维 = 把「死的」那一维关掉 ⇒⇒ 必红。
  ⇒⇒ **本地为什么没看见**：那条 Windows 交叉检查**始终带 `pdf-probe` 特性**编 ⇒⇒ 验的始终是「有探针」那一种形状 ⇒⇒ 在那一种形状里那三项都是活的 ⇒⇒ 「没有探针」那一种形状它压根没编 ⇒⇒ "Windows 两种形状都验过"是**错的** ⇒⇒ 更正 ✓。
- 第二条：那个 SHA 取自 `stable` 那条线的**旧头** ⇒⇒ 上游把那条线重写过 ⇒⇒ 该 SHA 现在落在默认分支历史之外（`compare` 显示 `diverged` ✓）⇒⇒ zizmor 问的是"这个提交在这个仓库的**历史**里吗"⇒⇒ 答"不在" ⇒⇒ 红 ⇒⇒ 而"提交还在不在"是另一回事（`gh api` 查得到它 ✓ ⇒⇒ **"存在"与"在历史里"是两回事** ✓）⇒⇒ 同一个 action **只有一个 tag**（`v1` ✓）⇒⇒ 任何 SHA 钉法都触发 `stale-action-refs` ⇒⇒ 那条也不成立。
- 第三条：本地那条 zizmor 命令只扫工作流目录 ⇒⇒ `dependabot.yml` 没进过本地那一次 ⇒⇒ 本地"zizmor 干净"与 CI"zizmor 干净"说的不是同一件事 ✓。

**修法**（2026-11-30）：

- 三处条件去掉平台那一维，回到"使用者是谁"这件事上：`config::resolve` → `not(any(test, feature = "pdf-probe"))`；`register_probe_instance`、`probe_span` → `not(feature = "pdf-probe")` ⇒⇒ 与代码一致 ✓。
- action 改钉 `master` 那条线的头（`df2a88e9…`）⇒⇒ 那个 action 的说明写着"**显式给 `toolchain` 入参时用 `@master`**"✓ ⇒⇒ 本仓库正是显式给入参 ✓ ⇒⇒ 那一版把 `toolchain` 标成必填 ⇒⇒ 漏写就红 ✓ ⇒⇒ 不会悄悄装成 stable ✓。
- `# zizmor: ignore[stale-action-refs]` 逐处记下理由（它只有一个 tag ⇒⇒ 这一条在它身上不成立 ✓）⇒⇒ **忽略注释必须写在 step 里面**（`- uses:` 之前不算 ✓ ⇒⇒ 同行尾注也认 ✓）⇒⇒ 且一条注释只管一条 audit ⇒⇒ 两条要写两行 ✓。
- `.github/dependabot.yml` 写上 `cooldown: default-days: 7` ⇒⇒ 这条**是真问题**（不是误报）⇒⇒ 一个刚被投毒的上游版本不会三天就进到依赖图里 ✓ ⇒⇒ 按 zizmor 的安全修法补 ✓（不放过 ✓）。
- 本地那条 zizmor 命令扫**仓库根**（`.`）⇒⇒ 与 CI 同一档 ✓ ⇒⇒ 一次 finding 都不会漏 ✓。

**这一轮本地验到了什么、没验到什么**（不许含糊）：

- 验到（macOS / Unix）：`bun run check:rust` **整档**绿 ✓（工具链核对 ✓ → 格式 ✓ → 两种 feature 形状各一遍测试与 lint ✓ ⇒⇒ 退出码 0 ✓）；Windows 交叉检查夹具（带探针特性那一种形状）本地跑通 ✓；zizmor（扫仓库根 ✓ ⇒⇒ 退出码 0 ✓）与 actionlint（1.7.12 ✓ ⇒⇒ 退出码 0 ✓）本地跑通 ✓；`bun run test:unit` 845 条绿 ✓；`bun run lint` 绿 ✓。
- 没验到：**应用 crate 在 Windows 上的默认构建** ⇒⇒ 本机编不了它（Tauri 的构建脚本要 `llvm-rc` ⇒⇒ Windows 资源编译 ⇒⇒ macOS 上没有 ⇒⇒ 那一种形状只能由 CI 的 Windows job 验 ✓）⇒⇒ **Windows 那一条本轮不声称它绿** ⇒⇒ 由 CI 与另一台机器验 ✓。

**结案**（2026-11-30 推送 `49340ee` 后）：运行 `46339698055` 三条 job 全绿（`Rust build` ✓、`Typecheck and build` ✓、`Windows build` ✓）⇒⇒ **Windows 默认构建那条由 CI 验过了** ✓ ⇒⇒ 上一条"没验到"到此刻为止 ✓ ⇒⇒ 本条归档 ✓。

**下次怎么早发现**：写 `expect`/`allow` 条件之前 ⇒⇒ 先把**使用者**列出来（谁引用它、那个引用在什么条件下成立 ✓）⇒⇒ 别从"它大概在某个平台上被用"开始 ⇒⇒ 而**一条恒定只跑一种形状的检查，答不了别的形状的问题** ⇒⇒ 报"验过了"之前先问"验的是哪几种形状" ⇒⇒ 而钉 action 的 SHA 时 ⇒⇒ 挑**在默认分支历史里**的那个 ⇒⇒ 不挑"提交还存在"的那个 ✓ ⇒⇒ 而**本地那条命令扫的对象要与 CI 同一档** ⇒⇒ 子集不算 ✓。

**依据**：运行 `46271274631` 与 `46271274663`（第一轮）、`46339229930`（第二轮）；[src-tauri/src/config.rs](../src-tauri/src/config.rs)、[src-tauri/src/logging/mod.rs](../src-tauri/src/logging/mod.rs) 的三处条件；[.github/workflows/ci.yml](../.github/workflows/ci.yml) 与 [tauri-build.yml](../.github/workflows/tauri-build.yml) 的 action 钉法；[.github/dependabot.yml](../.github/dependabot.yml) 的冷却期；[Rust 判据](development/rust-feature-criteria.md) §4；[工作流自身的门](development/workflow-lint.md) §1、§2.1、§2.9。

### CI-17 第一次跑 tag 路径，就撞上一个从没被验过的约束（已修）

**现象**（2026-11-30 推 tag `0.9.9-pre1` 后，运行 `46349666651`）：`Build Tauri Desktop` 里 macOS ✓、Linux ✓，**Windows ✗** ⇒⇒ 失败在 `Build platform bundles` ⇒⇒ 日志原文：

```
optional pre-release identifier in app version must be numeric-only
and cannot be greater than 65535 for msi target
```

⇒⇒ 应用在 Windows 上**编译成了**（`Built application at: …markflow.exe` ✓）⇒⇒ 失败在**打包**那一步 ⇒⇒ 不是代码问题，是版本号与打包器的一个约定 ✓。

**原因**：Windows Installer 的 `ProductVersion` 是**四段数字**（major.minor.patch.第四段 ✓）⇒⇒ tauri 把**预发布号塞进第四段** ⇒⇒ 所以预发布标识必须是**纯数字且 ≤ 65535** ⇒⇒ `pre1` 不是数字 ⇒⇒ MSI 打不出来 ⇒⇒（NSIS 那条路只用 major.minor.patch ⇒⇒ 宽容 ✓ ⇒⇒ 但交付物里有 MSI ⇒⇒ 约束落在**版本号**上，不是落在"哪个 bundler"上 ✓）。

⇒⇒ **为什么以前没撞上**：历史那些 tag（`0.9.8-pre5` 等）它们 commit 里的**应用版本是 0.9.1**（不是自己的 tag 号 ✓）⇒⇒ MSI 看到的永远是 0.9.1 ⇒⇒ 永远没有预发布号 ⇒⇒ **版本与 tag 不一致，把这条约束一直掩盖着** ⇒⇒ 今天把两者对齐 ⇒⇒ 它第一次变成可见的失败 ✓ ⇒⇒ **一致性不是洁癖 ⇒⇒ 它让隐藏的约束显形** ✓。

**修法**（2026-11-30）：

- 标签用 `0.9.9`（纯版本号 ⇒⇒ MSI/NSIS 都装得下 ✓）⇒⇒ `0.9.9-pre1` 已删 ✓ ⇒⇒ tag 重推 ⇒⇒ 三个平台的桌面构建全过 ✓。
- **把这条约束做成门**（不是靠记性）：[scripts/check-version.ts](../scripts/check-version.ts) 的 `check:version` ⇒⇒ 进 `lint` 那条链 ⇒⇒ 本地与 CI 同一档 ✓ ⇒⇒ **推 tag 之前就能看出来** ⇒⇒ 不用等三个平台的 runner 跑完才发现 ✓。
- 门查三件事：**四处版本相等** ✓、**MSI 预约束** ✓、**CHANGELOG 有当前版本那一节** ✓ ⇒⇒ 三件都是"靠记性就会漏"的 ⇒⇒ 所以要有门 ✓。

**下次怎么早发现**：版本号带预发布标识时 ⇒⇒ 只能是**纯数字**（`0.9.9-1` ✓ ⇒⇒ `0.9.9-pre1` ✗）⇒⇒ 门会拦 ✓ ⇒⇒ 而**改版本号时四处一起改**（`package.json` ✓、`src-tauri/Cargo.toml` ✓、`src-tauri/tauri.conf.json` ✓、`src-tauri/Cargo.lock` 根包 ✓）⇒⇒ `cargo --locked` 也会拦一次（锁文件与版本对不上 ⇒⇒ 直接拒绝 ✓）⇒⇒ 别绕过它 ✓。

**依据**：运行 `46349666651`（Build Tauri Desktop）；tauri-bundler 的 `bundle/windows/msi/mod.rs` 的 `convert_version` ⇒⇒ 预发布号与构建元数据都要 `parse::<u64>()` 且 ≤ 65535 ✓ ⇒⇒ 第四段就是 MSI 的 `ProductVersion` ✓。

**结案**（2026-11-30）：tag `0.9.9`（纯版本号 ⇒⇒ 应用内版本与 tag 同为 `0.9.9` ⇒⇒）跑完 `Build Tauri Desktop` ⇒⇒ **三个平台的桌面包全过**（运行 `46374567243` ⇒⇒ macOS ✓、Linux ✓、**Windows ✓** ⇒⇒）⇒⇒ 这一条从"隐藏约束"变成"一条会红的门"（`check:version` 的 MSI 预约束 ✓）⇒⇒ 而在那之前，它被**版本与 tag 不一致**掩盖着 ⇒⇒

### CI-18 同一步在 Linux/macOS 上绿，在 Windows 上红（已修）

**现象**（2026-11-30 推 tag `0.9.9` 后，运行 `46363051157`）：`Build Tauri Desktop` 里 macOS ✓、Linux ✓、**Windows ✗** ⇒⇒ 而这次失败在**更靠后**的一步 ⇒⇒ `Build platform bundles` ✓（**MSI 打出来了 ✓ ⇒⇒ CI-17 那条约束解决了 ✓**）⇒⇒ 失败的是 `Collect and verify required artifacts` ✓：

```
error: Expected windows-x64, macos-universal, or linux-x64
  at desktopPlatform (scripts/desktop-artifacts.ts:25:13)
```

**原因**：**runner 的默认 shell 按平台不同** ✓ ⇒⇒ Linux/macOS 是 bash ✓ ⇒⇒ **Windows 是 PowerShell** ✓ ⇒⇒ 而步骤里写的是 `"$ARTIFACT_PLATFORM"` ⇒⇒ 那是 **bash** 的写法 ✓ ⇒⇒ 在 PowerShell 里 `$ARTIFACT_PLATFORM` 是**字面量**（PowerShell 读环境变量要写 `$env:ARTIFACT_PLATFORM` ✓）⇒⇒ 脚本收到的是那十三个字符而不是平台名 ✓ ⇒⇒ 于是当场抛错 ✓ ⇒⇒ **同一步、同一份工作流，三个平台两种 shell** ⇒⇒ 这一步以前从没跑过 ⇒⇒ 第一次跑就撞上 ✓。

**修法**（2026-11-30）：那一步显式写 `shell: bash` ✓ ⇒⇒ 三个平台同一套语法 ✓ ⇒⇒ Windows 上是 Git Bash ✓ ⇒⇒ **一处** ⇒⇒ 不按平台各写各的 ✓。

**下次怎么早发现**：**跨平台跑的 `run:` 步骤 ⇒⇒ 显式声明 `shell:`** ✓ ⇒⇒ 尤其步骤里用了 `$VAR` ✓ ⇒⇒ 因为不声明就等于默认按平台走 ✓ ⇒⇒ 而 actionlint **不会**拦这一条（它按 workflow 的默认 shell 检查 ✓ ⇒⇒ 声明错了它也不报 ✓）⇒⇒ 只能靠人记住 ⇒⇒ 所以写进[工作流自身的门](development/workflow-lint.md) §2.10 ✓ ⇒⇒ 撞过一次就记在这里 ✓。

**依据**：运行 `46363051157`（Build Tauri Desktop）；[.github/workflows/tauri-build.yml](../.github/workflows/tauri-build.yml) 的 `Collect and verify required artifacts` 步骤；GitHub 的 runner 默认 shell（Windows 是 PowerShell ✓）。

**结案**（2026-11-30）：tag `0.9.9` 重新打在**门已过的那个 commit** 上（段 4 的规则 ✓）⇒⇒ `Build Tauri Desktop` 的 **Windows 那条也过了**（运行 `46374567243` ⇒⇒）⇒⇒ 三个平台的桌面包全过 ⇒⇒ 而这一条与 CI-17 一起，**两次红都变成了"下一次不用再发现它"的东西**（CI-17 ⇒⇒ 一条会红的门 ✓；CI-18 ⇒⇒ 一条写下来的规则 ✓）⇒⇒

### CI-19 全量端到端里偶发红一条，单独跑总过（**已定位，已修**）

**现象**（2026-12-02，界面原语层那轮收口）：`bun run test:e2e` 在 `tests/e2e/workbench-source-scroll.spec.ts` 上红过一次 ⇒⇒ 那次红的是 `:91`（映射段落同步与编辑区中心章高亮 ✓）⇒⇒ 早一轮同一份树上红的是 `:453`（恢复隐藏面板后的同步 ✓）⇒⇒ **两次红的不是同一条断言 ✓** ⇒⇒

**原因**（2026-12-02 定位）：**应用会覆盖用户刚做的滚动 ✓** ⇒⇒ 应用的放置与用户的滚动落在同一帧 ⇒⇒ 浏览器把两次滚动合成一个事件上报 ⇒⇒ 上报的是**应用那个位置** ⇒⇒ 事件被 `isOwnScroll` 判成"应用自己的" ⇒⇒ **用户的滚动就此消失** ⇒⇒⇒④ 编辑器因此停在原处（实测差 **70.98** 行 ✓）⇒⇒⇒④
**第二个缺陷 ✓**：**应用自己的放置会被布局变化撤掉 ✓** ⇒⇒ 锚点只听得见滚动事件 ⇒⇒ 事件晚到一帧 ⇒⇒ 那一帧里几何变了 ⇒⇒ 编辑器按**旧锚点**贴回去 ⇒⇒⇒④
**为什么偶发 ✓**：侧栏宽度有过渡（200ms ✓）⇒⇒ 那段时间里编辑器宽度逐帧变 ⇒⇒ 几何逐帧重建 ⇒⇒ 还原逐帧发生 ⇒⇒ **用户的滚动落在哪一帧决定它丢不丢** ⇒⇒⇒④ ⇒⇒ 全量跑时机器更慢 ⇒⇒ 时间线更长 ⇒⇒ 撞上的机会更多 ✓ ⇒⇒⇒④
**不是断言松紧的问题 ✓** ⇒⇒ 断言全程没动过 ✓ ⇒⇒ 变的是应用自己踩了自己的放置 ✓ ⇒⇒⇒④

**修法**（2026-12-02）：**应用的放置不覆盖用户挪过的面板 ✓** ⇒⇒ 判据是位置（应用自己放的位置会原样报回来 ✓ ⇒⇒ 对不上就是用户挪的 ✓）⇒⇒⇒④ **锚点归模块所有 ✓** ⇒⇒ 谁挪了滚动谁改它 ✓ ⇒⇒ 应用放下位置时也改 ✓ ⇒⇒⇒④
**断言不动** ✓ ⇒⇒ 两条新增用例分别钉这两个缺陷 ✓ ⇒⇒ 去掉守卫时它们 10 次全红 ✓ ⇒⇒ 装上守卫时 10 次全过 ✓ ⇒⇒⇒④

**下次怎么早发现**：**收口档连续跑两次全量端到端** ✓ ⇒⇒ 哪一次红了就**单独跑那条 spec** ✓ ⇒⇒ 单独跑过 ⇒⇒ 记成负载敏感 ✓ ⇒⇒ 不动断言 ✓ ⇒⇒ **新增** ✓ ⇒⇒ **偶发的那条 spec 重复跑 20 次** ✓ ⇒⇒ 偶发的东西在重复里现形 ✓ ⇒⇒ 单跑十次全过不能结案 ✓ ⇒⇒⇒④

**依据**：2026-12-02 的两轮 `bun run test:e2e` 输出；`bunx playwright test tests/e2e/workbench-source-scroll.spec.ts`（修前重复 20 次红 2 次 ✓ ⇒⇒ 单跑十次全过 ✓）；修后同一条重复 40 次全过 ✓；全量端到端 208 过 ✓（新增两条用例 ✓）。

**补记**（2026-12-05，滚动同步重建那轮）：**上面的修法是在旧前提上打的补丁** ✓ ⇒⇒ 判据是"应用自己放的位置" ⇒⇒ 那是**猜** ⇒⇒⇒④ ⇒⇒ 猜错就是吞掉读者的滚动 ⇒⇒ 这一类偶发还会再来 ⇒⇒⇒④
⇒⇒ **根因在前提** ✓ ⇒⇒ 位置同步没有唯一事实 ⇒⇒ 两栏各自记位置 ⇒⇒ 谁先谁后靠时间 ⇒⇒⇒④
⇒⇒ **新模型** ⇒⇒ 事实只有一份（每份文档一份）⇒⇒ 视口变化只认输入视图 ⇒⇒ 放置不成为同步的源 ⇒⇒⇒④
⇒⇒ **那一轮的守卫与锚点机制一起退役** ⇒⇒ 退役的名字进了门禁 ⇒⇒ 源码里再出现就红 ⇒⇒⇒④
⇒⇒ 详见 [滚动同步重建计划](design/scroll-sync-rebuild-plan-2026-12-05.md) ⇒⇒⇒④

### CI-20 全量端到端里偶发红一条，报错落在产物收尾（**未定位**）

⇒⇒ **2026-12-11：机制 A 又发生了一次（见下面那段）** ⇒⇒⇒④

**现象**（2026-12-04，滚动同步那轮收口）：`bun run check:full` ⇒⇒ 端到端那一档红一条 ⇒⇒ 是 `tests/e2e/web-native-pdf-baseline.spec.ts` 的「built mathml」⇒⇒ 214 过、1 跳过、1 红 ⇒⇒ 而**报错不在断言上** ⇒⇒ 落在 Playwright 收自己录像产物的那一段 ⇒⇒：

```
Error: browserContext.close: ENOENT: no such file or directory, open
'.../test-results/.playwright-artifacts-0/traces/79b47864763f63c9819c-bdafc19311de0b258acd-recording280.trace'
```

⇒⇒ **2026-12-11 复核：前提还在** ⇒⇒⇒④
⇒⇒ **那条收尾路径一行未动** ⇒⇒ `playwright.config.ts` 最后改于 `993aa5b`（2026-11-09）· `tests/e2e/fixtures.ts` 于 `a8e8409`（2026-11-07）⇒⇒ **⇒⇒ 都在那件事之前** ⇒⇒⇒④

**⇒⇒ 2026-12-11 二次复核：机制 A 又发生了一次，形态不同** ⇒⇒⇒④
⇒⇒ **⇒⇒ 那一轮在量 CI-22 的频率** ⇒⇒ 两个 `bun run test:e2e:tabs` 重叠 ⇒⇒⇒④
⇒⇒ **⇒⇒ 症状不是产物收尾的 ENOENT** ⇒⇒ 是 **端口 4176 已被占用** ⇒⇒⇒④
⇒⇒ **⇒⇒ 与机制 A 的共同点** ⇒⇒ **同一个检出目录里同时跑着两个 Playwright** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 不同点** ⇒⇒ 机制 A 删掉的是第一个 runner 的**录像文件** ⇒⇒ 这一次挡住的是**第二个 runner 的 webServer 端口** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 所以它不是"又红了一次"** ⇒⇒ **⇒⇒ 它是"量出来的数是假的"** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 那两批数据当时被作废了** ⇒⇒ **⇒⇒ 重跑四轮、端口干净 ⇒⇒ 3/40** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 教训** ⇒⇒ **⇒⇒ 量一个偶发的数之前，先确认没有第二个 runner** ⇒⇒⇒④

**原因**：**未定位** ⇒⇒ **已排除的范围** ⇒⇒

- **不是断言失败** ⇒⇒ 那一条 spec 单独跑 **9/9 全过** ✓ ⇒⇒ 含红的那一条 ✓ ⇒⇒⇒④
- **不是应用行为** ⇒⇒ 报错发生在 `browserContext.close` ⇒⇒ 是 Playwright 收产物那一段 ⇒⇒⇒④
- **不是这一轮的改动** ⇒⇒ 同一份树上 2026-12-04 的三轮全量端到端 ⇒⇒ 215 过 ✓ ⇒⇒ 214 过 1 红 ✓ ⇒⇒ 215 过 ✓ ⇒⇒⇒④
- **与 CI-19 不是同一类** ⇒⇒ CI-19 红的是断言（应用覆盖了用户刚做的滚动 ⇒⇒ 已由这一轮改掉 ✓）⇒⇒ 这一条红在**产物收尾** ⇒⇒⇒④

**修法**：**未修**（未定位）⇒⇒ 不拿"重跑就过"当修法 ⇒⇒ 单跑全过不能结案（CI-19 的规矩 ✓）⇒⇒⇒④

**下次怎么早发现**：**收口档连续跑两次全量端到端** ✓ ⇒⇒ 红了就**单独跑那条 spec** ✓ ⇒⇒ 单独跑过 ⇒⇒ 记成负载敏感 ⇒⇒ **不动断言** ⇒⇒⇒④ ⇒⇒ 偶发的那条 spec 重复跑 20 次 ⇒⇒ 偶发的东西在重复里现形 ✓ ⇒⇒ 单跑十次全过不能结案 ✓ ⇒⇒⇒④
⇒⇒ **2026-12-11 补：量之前先确认没有第二个 runner** ⇒⇒⇒④
⇒⇒ **⇒⇒ 动作** ⇒⇒ 起那一条之前 ⇒⇒ 确认 4173 / 4175 / 4176 三个端口没有别的 Playwright 占着 ⇒⇒⇒④
⇒⇒ **⇒⇒ 判据** ⇒⇒ 端口被占 ⇒⇒ **那一轮的数据作废** ⇒⇒ 那是机制 A ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 而"端口被占"与"真的红"要分得开** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 前者的报错是 `Port 4176 is already in use`、后者是断言失败 ⇒⇒⇒④

**依据**：2026-12-04 的三轮 `bun run test:e2e` 输出（215 过 ✓ / 214 过 1 红 ✓ / 215 过 ✓）；`bun run test:e2e -- tests/e2e/web-native-pdf-baseline.spec.ts`（9/9 全过 ✓）；`bun run check:full` 那一轮的输出 ⇒⇒ 那一轮因为这一条红**没有跑到 Rust 那一档** ⇒⇒ 补跑 `bun run check:rust` ⇒⇒ 退出码 0 ✓（工具链核对 ✓、fmt ✓、两种 feature 形状各一次测试与 clippy ✓）；**2026-12-11 二次复核：机制 A 又发生了一次**（两个 `bun run test:e2e:tabs` 重叠 ⇒⇒ 报错 `Port 4176 is already in use` ⇒⇒ 那一批数据作废 ⇒⇒ 重跑四轮、端口干净 ⇒⇒ 3/40 ⇒⇒ 见 CI-22 里那段）**。

**补记**（2026-12-05，滚动同步重建那轮的收口验证）：**同一类又出现一次，红在别的 spec 上** ⇒⇒ `tests/e2e/message-region.spec.ts` 的「body portal notifications stay above the open export dialog at 1600px」⇒⇒ 报错同样是 `browserContext.close: ENOENT … recording152.trace` ⇒⇒⇒④
⇒⇒ **单独跑那条 spec 15/15 全过** ✓ ⇒⇒ **不是断言失败** ✓ ⇒⇒⇒④
⇒⇒ **这一条每次落在不同的 spec 上** ⇒⇒ 与"某条 spec 有问题"那种形状不同 ⇒⇒⇒④

**这一类已定位一种机制，不是"随机"** ⇒⇒ 收尾要打开的是 `test-results/.playwright-artifacts-0/traces/<id>-recording*.trace` ⇒⇒ 那是**本次运行的暂存目录** ⇒⇒ 文件在收尾前不在了 ⇒⇒⇒④：

- **机制 A：同一个检出目录里同时跑了两个 Playwright** ⇒⇒ 第二个 runner 建产物目录并在收尾时清空 ⇒⇒ 把第一个正在写的录像删了 ⇒⇒⇒④
  ⇒⇒ **这一轮的红就是它** ⇒⇒ 当时后台在跑全量端到端 ✓ ⇒⇒ 同一检出里又起了 `check:sync` 的端到端 ✓ ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 2026-12-11 又见了一次，同一个成因、另一种形态** ⇒⇒ 这次是第二个 runner 的 webServer 抢不到端口（4176）⇒⇒⇒④
  ⇒⇒ **⇒⇒ 共同点是"两个 runner 挤在同一个检出目录"** ⇒⇒ **⇒⇒ 而症状可以完全不同** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ **⇒⇒ 所以这条机制不是"一种红"，是"一整类假的量出来的数"** ⇒⇒⇒④
  ⇒⇒ **证据** ⇒⇒ 串行重跑 ⇒⇒ 全量端到端 223 过 ✓、退出码 0 ✓ ⇒⇒⇒④
  ⇒⇒ **修法** ⇒⇒ 一个检出目录一次只跑一个 Playwright ✓ ⇒⇒ 不并发 ⇒⇒⇒④

- **"保留失败录像的搬运与收尾次序"那个猜测不成立** ⇒⇒ 单独把红过的那条 spec 重复跑 20 次（300 条）⇒⇒ **全过** ✓ ⇒⇒ 收尾错误一次都没出现 ⇒⇒⇒④
  ⇒⇒ 它不是那条 spec 自己的竞态 ⇒⇒ 撤掉这个机制 ⇒⇒⇒④

- **2026-12-04 那一次仍未定位** ⇒⇒ 已排除：CI 里每个 job 各自一份检出且只跑一次端到端 ✓ ⇒⇒ 仓库里没有嵌套的 Playwright runner ✓ ⇒⇒⇒④
  ⇒⇒ 只用库启动浏览器的脚本不写 runner 的暂存目录 ✓ ⇒⇒⇒④

⇒⇒ **依据**：2026-12-05 的 `bun run test:e2e` 输出（222 过 ✓、1 跳过 ✓、1 红 ✓ ⇒⇒ 红的那条报错落在产物收尾 ✓）；`npx playwright test tests/e2e/message-region.spec.ts`（15/15 全过 ✓）；`npx playwright test tests/e2e/message-region.spec.ts --repeat-each=20`（**300 条全过** ✓ ⇒⇒ 那个猜测不成立 ✓）；串行重跑的全量端到端（223 过 ✓、退出码 0 ✓）。

### CI-21 全量端到端里偶发红"导入结果那一批不见了"（**未定位**）

⇒⇒ **2026-12-11 复核：前提一半已经不成立（见下面那段）** ⇒⇒⇒④

**现象**（2026-12-08，阶段 B 收尾那几轮全量端到端 ⇒⇒ 三轮红）：

- 03:07 起那轮 ⇒⇒ 红 `tests/e2e/message-lifecycle.spec.ts:167` ⇒⇒ 235 过、1 跳过、1 红。
- 09:25 起那轮 ⇒⇒ 红 `message-lifecycle.spec.ts:167` 与 `message-lifecycle.spec.ts:97` ⇒⇒ 234 过、1 跳过、2 红。
- 09:58 起那轮 ⇒⇒ 红 `message-lifecycle.spec.ts:167` 与 `tests/e2e/message-region.spec.ts:174` ⇒⇒ 234 过、1 跳过、2 红。

⇒⇒ **三轮红的组合不同** ⇒⇒ 不是同一条断言 ⇒⇒ 与 CI-19 同一形状（症状不是原因 ✓ ⇒ 元规则第三条 ✓）。

**报错原文**（Playwright 的 error details，三轮各一份）：

- `:167`（三轮里红了两轮，03:07 那轮红在**同一行**）⇒⇒

  ```
  Error: expect(locator).toBeVisible() failed
  Locator: locator('.mf-message-result')
  Expected: visible
  Timeout: 5000ms
  Error: element(s) not found
    > 179 |   await expect(page.locator('.mf-message-result')).toBeVisible();
  ```

  ⇒⇒ **那一批导入结果不在页面里** ⇒⇒ 失败瞬间的页面快照只剩导航按钮与 `status: "[]"`（那是 `data-exits`）。

- `:97`（non-finite engine timing uses the bounded exception deadline）⇒⇒ `expect(locator('[data-exits]')).toHaveText('[1]')` 得到 `[]`，超时 1500ms ⇒⇒ **卡片在期限内没有走完退场**。

**规律**：

- 五次红**全部落在对着开发服务器（4175）跑的 spec 上** ⇒⇒ `message-lifecycle` 的夹具页与 `message-region` 的视觉页都在 4175 ⇒⇒ 而 4173（生产构建的预览）上的用例一条没红 ⇒⇒⇒④
- ⇒⇒ **但这不等于"4175 是原因"** ⇒⇒ 一次全量里开发服务器被十条 spec 触及（`export-html-contract`、`math-shared-dom`、`markdown-worker`、`dual-worker`、`math-omml-probe`、`web-native-pdf-baseline` 各有一条 development 分支，`message-presentation` 无条件用它，`architecture-pure-worker` 用它的夹具页）⇒⇒ **十条里红了两条** ⇒⇒⇒④
- 单独跑总过（各 5/5；反复跑也过）⇒⇒⇒④
- ⇒⇒ **这一条不是"负载敏感"** ⇒⇒ 2026-12-08 之后按负载专门找过它 ⇒⇒ 六轮**带并发只读负载**的全量端到端（每轮 236 过 ✓）⇒⇒ 两条 spec 各 6 遍（150 条全过 ✓）⇒⇒ 早前那轮的四轮变异观察器与六轮带抖动计时的探针 ⇒⇒ **一次都没现形** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 所以前面把它叫"负载敏感"是没有根据的 ⇒⇒ 这里改口** ⇒⇒⇒④
- 这几轮前后各有一次全绿（236 过 / 237 过）⇒⇒⇒④

**补记**（2026-12-18，门禁拆 lane 那轮的收口）：又一轮样本 ⇒⇒ **症状与 2026-12-08 那三轮同形** ⇒⇒ 红的仍是 `message-lifecycle.spec.ts` 的导入结果那条 ⇒⇒ 报错仍是 `expect(locator).toBeVisible() failed` ⇒⇒ `locator('.mf-message-result')` ⇒⇒ `element(s) not found` ⇒⇒ `Timeout: 5000ms` ⇒⇒ 失败瞬间的探针状态是 `{"batch":null,"notices":[],"results":0,"region":true,"exits":"[]","hides":0}` ⇒⇒ **那一批不在页面里** ✓。
⇒⇒ **那一轮全量的其余部分全绿** ⇒⇒ 单测 1362 过 ✓ ⇒⇒ 语料导出那条（本轮修过的）✓ ⇒⇒ 原生侧 ✓ ⇒⇒ **只有这一条红** ✓。
⇒⇒ **不是本轮引入的** ✓ ⇒⇒ 本轮的改动面在 Rust 的测试期望 ✓、语料夹具与归一化 ✓、门禁脚本与工作流 ✓、文档 ✓ ⇒⇒ **够不到消息/导入那一侧** ✓ ⇒⇒ 而端到端一直就是用 bun 运行时构建的 ✓（`test:e2e` 里本来就是 `bun run --bun build` ✓ ⇒⇒ 本轮把日常构建也统一到那个运行时 ⇒⇒ **被测的产物没有变** ✓）⇒⇒⇒④
⇒⇒ **单独跑仍全过** ✓ ⇒⇒ `bun run test:e2e:probe`（`message-region` + `message-lifecycle` 各 6 遍）⇒⇒ **150 条全过** ✓ ⇒⇒ 但**这不能结案** ✓ ⇒⇒ 本条目已经说过一次"单独跑总过 ⇒⇒ 不是负载敏感" ✓ ⇒⇒ **这一轮仍记为未定位** ✓ ⇒⇒ 排除范围没有变化 ✓ ⇒⇒⇒④
⇒⇒ **同日第二轮全面门全绿** ✓ ⇒⇒ 端到端 **281 过** ✓ ⇒⇒ 其余五段（对账 ✓ 单元 1364 ✓ 构建 ✓ 原生 145/149 ✓ Windows 交叉检查 ✓）全绿 ✓ ⇒⇒ **同一份树上，一次红一次绿** ✓ ⇒⇒ 与之前那些轮次同形 ✓ ⇒⇒ **仍未定位** ✓ ⇒⇒⇒④

**这一轮把区间收窄了**（2026-12-18，复盘）⇒⇒ **红的时刻页面状态是夹具的初始状态** ✓ ⇒⇒ `batch: null` ✓ `results: 0` ✓ ⇒⇒ 而且探针日志里**只有两条 REMOVE** ✓ ⇒⇒ batch 1（手动关 ✓）与 batch 2（自动过期 ✓）⇒⇒ **batch 3 从未进过 DOM** ✓ ⇒⇒⇒⇒ **⇒⇒ "导入失败"那一次点击的效果没有落地** ✓ ⇒⇒ ⇒④
⇒⇒ **⇒⇒ 这就排除了三族解释** ✓ ⇒⇒ "退场把它收走了" ✓ ⇒⇒ "守卫清错了批次" ✓ ⇒⇒ "通知的自动隐藏顺手带走了它" ✓ ⇒⇒ ⇒④
⇒⇒ **⇒⇒ 而 `notices: []` 不是证据** ✓ ⇒⇒ 通知 10s 自动隐藏（`NOTICE_AUTO_HIDE_MS = 10000` ✓）⇒⇒ 用例等了 10400ms ⇒⇒ 它本来就该消失 ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 时序没有整体偏移** ✓ ⇒⇒ 用例总耗时 26.3s ⇒⇒ 减去 450ms + 10400ms + 5000ms ⇒⇒ count-0 那一步约 **10.45s** ⇒⇒ **成功批次的过期是准时的** ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 区间因此收窄成一句话** ✓ ⇒⇒ _点击被 React 接收了，但它的效果没有落地_ ✓ ⇒⇒ 三种可能：**I1** 页面被整页重载（Vite dev server 的 full-reload ✓ ⇒⇒ React 树全新 ✓）⇒⇒ **I2** React 抛错（开发模式下根树被卸载重挂 ✓ ⇒⇒ 状态归零 ✓）⇒⇒ **I3** 事件没进 React ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 为什么只伤 4175** ✓ ⇒⇒ I1 与 I2 都发生在**开发服务器**上 ✓ ⇒⇒ 4173 是生产预览（不重优化 ✓、不 Fast Refresh ✓）⇒⇒⇒⇒ **⇒⇒ "五次红全部落在 4175 上"这一条观察，到此有了机制解释** ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 为什么"单独跑总过"** ✓ ⇒⇒ I1 的前提是"运行中途发现了新依赖" ✓ ⇒⇒ 单独跑一条 spec ⇒⇒ 只加载一个夹具页 ⇒⇒ **没有新依赖 ⇒⇒ 优化器无事可做 ⇒⇒ 没有重优化 ⇒⇒ 没有重载** ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 而"六轮带并发只读负载"那六轮** ⇒⇒ **读负载不引入新依赖** ✓ ⇒⇒ **那六轮根本没触发这个机制** ✓ ⇒⇒⇒⇒ **⇒⇒ 那不是"它不敏感"，是"那六轮没有触发条件"** ✓ ⇒⇒ **⇒⇒ 结论不变，理由要换** ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 还没确定的** ✓ ⇒⇒ 那轮日志里没有 Vite 的重优化/重载消息（`optimiz` ✓ `full-reload` ✓ `hmr` 三个词都 grep 过 ✓ ⇒⇒ 两个通道都没有 ✓）⇒⇒ **要么它没发生，要么 Playwright 没把 server 侧 stdout 收进来** ✓ ⇒⇒ **未定** ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 而那轮的 trace 被后一轮覆盖了**（`test-results/` 被清 ✓）⇒⇒ **归档前先把它拷出来** ✓ ⇒⇒⇒④

**下次怎么早发现**（2026-12-18 已改成可执行的动作 ✓）⇒⇒ **三个探针已装上** ✓ ⇒⇒ 下一次红**自带诊断** ✓ ⇒⇒⇒④
⇒⇒ **夹具那侧**（`tests/fixtures/messages/message-lifecycle-client.tsx` ✓）⇒⇒ 探针状态多了三栏 ✓ ⇒⇒ `navigation`（这一页是首次导航还是**被重载过** ✓ ⇒⇒ `performance.getEntriesByType('navigation')` 自己记着 ✓）⇒⇒ `sinceLoad`（距这一页加载过了多久 ✓ ⇒⇒ 比用例自己走的时间小很多 ⇒⇒ 中途重载过 ✓）⇒⇒ `errors`（页面级错误计数 ✓ ⇒⇒ 非零 ⇒⇒ React 抛过错 ✓）⇒⇒⇒④
⇒⇒ **用例那侧**（`tests/e2e/message-lifecycle.spec.ts` ✓）⇒⇒ **点击之后立刻读一次探针** ✓ ⇒⇒ 没落地就在**当场**断掉（不用再等十秒后从"元素不见了"倒推 ✓）⇒⇒ **断言 `navigation` 必须是 `'navigate'`** ✓ ⇒⇒ 是 `'reload'` ⇒⇒ 失败消息直接写"页面被整页重载过" ✓ ⇒⇒ **查 `pageErrors` 并断言为空** ✓ ⇒⇒ 同文件其余用例都查它 ✓ ⇒⇒ **这一条原来漏了** ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 于是下一次红 ⇒⇒ 日志自己说它是 I1 ✓、I2 ✓ 还是 I3 ✓** ⇒⇒ **不必再靠一轮 7 分钟的复现尝试** ✓ ⇒⇒⇒④

**⇒⇒ 2026-12-11 复核：这一条的前提**一半还在、一半已经不在了** ⇒⇒⇒④
⇒⇒ **⇒⇒ 「消息面那一段代码没动过」成立** ⇒⇒ `src/application/messages.ts`、`notices.ts`、`src/presentation/messages/` 三处自 `d2f275e` 起**逐字未动** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而夹具、通知存储、那一批的**状态与两段式仍在** ⇒⇒ `App.tsx:134-142` 的 `importResultBatch` 仍是那个形状 ⇒⇒⇒④
⇒⇒ **⇒⇒ 但「`App` 那一份代码没动过」不成立** ⇒⇒ `App.tsx` 自那时起改了 **1893 行** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而**导入结果的产出路径搬进了命令层**（`src/application/commands/openCommands.ts:141-146`）⇒⇒⇒④
⇒⇒ **⇒⇒ 三处 `importResults(...)` 的调用点从 `App` 挪进了 `openCommands` ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 所以"形状没变"是真的、"那一份代码没动"不是** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 探针只覆盖红着的两条 spec 里的一条** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ `message-lifecycle.spec.ts` 带着 `?probe=1` 跑 ⇒⇒ 而 `message-region.spec.ts` 里 `probe` 出现 **0** 次** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 而红着的两条里就有它** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 所以"下一次它红的时候，证据自动在输出里"这句话，对另一半红处**不成立** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 那个探针装在夹具页上，而 `message-region` 走的是开发服务器的视觉页** ⇒⇒ 两处不是同一条路径 ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 而"那一批不见了"的机制仍未定位** ⇒⇒ **⇒⇒ 同族的 [CI-26](#ci-26-全量端到端里偶发红预览没有对齐已修2026-12-12) 已经修好** ⇒⇒ **⇒⇒ 而那两处的**不是同一段代码** ⇒⇒ **⇒⇒ 共用的只是"视口被别人动过 ⇒ 收手"那个判据形状** ⇒⇒⇒④

**已排除的范围**（**2026-12-11 复核：前四条仍成立（它们量的是夹具页）⇒⇒ 第五条起要重做** ⇒⇒⇒④）：

1. **不是"页面被重载 ⇒ 状态被清空"** ⇒⇒ 这一条被四个探针各测一次，全部否定 ⇒⇒⇒④
   - 探针一（往树里写文件）：页面里放一个 `window` 上的标记，依次写 `dist/` 里的 html、`dist/index.html`、仓库里的 md、`src/` 下的源文件、被引用的 `src/App.tsx` ⇒⇒ 标记都还在 ⇒⇒ 没有重载 ⇒⇒⇒④
   - 探针二（真的跑一次 `vite build`，写满 `dist/`）⇒⇒ 4175 上的两个页面都没有重载 ⇒⇒⇒④
   - 探针三（早前那轮的）：往 `test-results/` 里写一个文件 ⇒⇒ 页面没有重载 ⇒⇒⇒④
   - 探针四（早前那轮的，冷的开发服务器 ⇒⇒ 第一次打开夹具页）⇒⇒ 日志里只有一次导航 ⇒⇒ 没有重载 ⇒⇒⇒④
     ⇒⇒ **写文件不会让开发服务器重载页面，冷服务器也不会** ⇒⇒ 这条路走不通 ⇒⇒⇒④
2. **不是"快照少了元素 ⇒ 页面被换掉"** ⇒⇒ 静置时那个夹具页面的 aria 快照是「导航 + 两个 status + textbox"编辑器"」，而失败快照在第一个 status 之后就被截断了 ⇒⇒ **Playwright 的失败快照是截短的** ⇒⇒ 快照里没有 textarea **不能**当页面被重载的证据 ⇒⇒⇒④
3. **不是 CI-20 那个形状**（产物收尾的 `browserContext.close: ENOENT`）⇒⇒ 这几轮报的是断言失败，不是收尾报错 ⇒⇒⇒④
4. **不是这一轮的改动** ⇒⇒ 改前改后各有一次全绿 ⇒⇒⇒④
5. **不是"那一刻跑的不是这份代码"** ⇒⇒ 开发服务器**会**失效缓存 ⇒⇒⇒④
   - ⇒⇒ 同一个 URL、同一个服务器，只改文件 ⇒⇒ 下一次页面加载拿到的是**新代码** ⇒⇒⇒④
   - ⇒⇒ `tests/` 下的夹具模块 ✓ 与 `src/` 下的模块 ✓ 都验过 ⇒⇒⇒④
   - ⇒⇒ **⇒⇒ 所以后两轮红不是"发的是修复前的代码"** ⇒⇒⇒④

**原因**：**未定位** ⇒⇒ 但已经收窄到一句话 ⇒⇒ **那一批不是被退场收走的，是被直接卸载的** ⇒⇒ 证据是早前那轮那个变异观察器探针：⇒⇒

```
21378 REMOVE result(leaving=null, text=导入结果3.md：失败)   ← 被移除时没有退场标志
21378 ADD    result(leaving=null, text=导入结果4.md：失败)   ← 同一毫秒出现了下一批
```

⇒⇒ **退场收走的那一批带 `leaving=true`（成功批次就是这样：10861 REMOVE result(leaving=true, ...)）** ⇒⇒ **失败批次被移除时 `leaving=null` ⇒⇒ 它没有走退场 ⇒⇒ 是 React 直接把它摘了** ⇒⇒ 而且摘它的同一毫秒出现了**下一批** ⇒⇒⇒④

⇒⇒ **⚠️ 这一条观察要配上时刻看** ⇒⇒ 它发生在 12-08 11:32 ⇒⇒ 而**夹具的契约是 15:35 才改的**（把"正在退场"从组件内部搬到主人那儿 ✓ ⇒⇒ 那正是 `d2f275e` 的一部分 ✓）⇒⇒⇒④
⇒⇒ **⇒⇒ 所以那次观察说的是修复前那份代码** ⇒⇒ 而三轮红里**只有第一轮（11:07）在修复之前** ⇒⇒ 后两轮（17:30 / 18:09）在修复之后 ⇒⇒⇒④
⇒⇒ **⇒⇒ 后两轮为什么还会红，这一点还没有解释** ⇒⇒ 两边都留着：① 那一刻开发服务器发的是修复前的代码（它按需转换、应当失效缓存 ✓ ⇒⇒ 待验 ✓）⇒⇒ ② 修复后的代码里仍有一条能摘掉那一批的路（当前代码里 `onClose` 只在 hook 的 `finish()` 里被调用 ✓ ⇒⇒ 而 `finish()` 只在 `leaving` 为真时可达 ✓ ⇒⇒ 而 `leaving` 只由主人置真 ✓ ⇒⇒⇒④）⇒⇒⇒④
⇒⇒ **⇒⇒ 两条现在都排除了** ⇒⇒ 枚举排除了 ② ✓ ⇒⇒ 失效缓存的探针排除了 ① ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 剩下的只有"那一刻那一批的状态与 DOM 对不上"** ⇒⇒⇒④

⇒⇒ **⇒⇒ 剩下要问的是**：那一批的状态是怎么变成 null（或变成另一个批次）的 ⇒⇒ 而夹具里能这么做的只有 `setBatch` ⇒⇒⇒④

⇒⇒ **⇒⇒ 2026-12-10 在浏览器里量出来的（更正上面那段推理）** ⇒⇒⇒④
⇒⇒ **⇒⇒ 用一个只观察 DOM 的探针量** ⇒⇒ **不从 CSS 推时间** ⇒⇒ 每一批结果的进与出都带时刻与标志 ⇒⇒⇒④
⇒⇒ **⇒⇒ 量到"失败批次换成下一批失败批次"** ⇒⇒ **REMOVE 与 ADD 同一毫秒、REMOVE 带 `leaving=null`** ⇒⇒ **与上面那段观察逐字同形** ⇒⇒⇒④
⇒⇒ **⇒⇒ 但那不是异常** ⇒⇒ **那是"换一批"的正常表现** ⇒⇒ 夹具用 `key={batch.id}` ⇒⇒ 换 id ⇒⇒ React 卸载旧的、挂上新的 ⇒⇒⇒④
⇒⇒ **⇒⇒ 上面把它当成"被直接摘了"的证据 ⇒⇒ 是误读** ⇒⇒ **它证的是"换批"，不是"消失"** ⇒⇒⇒④
⇒⇒ **⇒⇒ "那一批不见了"是另一件事** ⇒⇒ **至今没有在当前代码上现形** ⇒⇒⇒④

⇒⇒ **⇒⇒ 量到的健康基线（当前代码，2026-12-10）** ⇒⇒⇒④
⇒⇒ **⇒⇒ 成功批次**：ADD 199ms ⇒⇒ REMOVE **10500ms** ⇒⇒ 带 `leaving=true` ⇒⇒ **10301ms ＝ 10000（期限）＋ 301（退场动画）** ⇒⇒⇒④
⇒⇒ **⇒⇒ 失败批次**：无期限 ⇒⇒ 等 10.4 秒仍在 ⇒⇒ 结果数 = 1 ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 退场期间换批**：旧批次 REMOVE 带 `leaving=true`、主人已是新批次 ⇒⇒ **旧批次的收尾没有摘掉新批次** ✓ ⇒⇒⇒④
⇒⇒ **⇒⇒ 那正是"cannot clear replacements"那条契约** ⇒⇒⇒④

⇒⇒ **⇒⇒ 30 遍连跑（2026-12-10）** ⇒⇒ `message-lifecycle.spec.ts` 全条 30 遍 ＝ **300 条全过**（13.7 分钟）⇒⇒ **一次没现形** ⇒⇒⇒④

⇒⇒ **⇒⇒ 用例那个 10.4 秒的等待：核过了，它必要** ⇒⇒⇒④
⇒⇒ **⇒⇒ 它等的是"失败批次与失败通知都**没有期限**"** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而"没有期限"只能靠时间验** ⇒⇒ **等一个超过成功批次期限（10 秒）的点** ⇒⇒ **10.4 秒是刚够的那个数** ⇒⇒⇒④
⇒⇒ **⇒⇒ 缩短它 ⇒⇒ 就分不出"有期限"与"无期限"了** ⇒⇒ **⇒⇒ 那条等待不能改** ⇒⇒⇒④
⇒⇒ **⇒⇒ 两条契约另有单测**（`notices.test.ts` 的 `needsAcknowledgement` · `source-import-save.test.ts` 的 `importResultsAutoHide`）⇒⇒ **⇒⇒ 但单测验的是"算出来的期限对不对"、端到端验的是"到期了它真的不走"** ⇒⇒ **⇒⇒ 两处不是重复** ⇒⇒⇒④

**判别探针已经装好并武装着** ⇒⇒ `tests/fixtures/messages/message-lifecycle-client.tsx` 现在挂着两样东西（**只在 `?probe=1` 时装上 ✓** ⇒⇒ 别的 spec 不受影响 ✓）⇒⇒⇒④

- `window.__probeState()` ⇒⇒ 那一刻的 `batch`（id/failed/leaving）、`noticeStore.list()`、DOM 里 `.mf-message-result` 的个数、`.mf-message` 区域还在不在、`exits`/`hides` ⇒⇒⇒④
- 一个变异观察器 ⇒⇒ 每一次结果或卡片被摘掉都记下**它带着什么 `leaving` 标志**与那一刻的状态 ⇒⇒⇒④

⇒⇒ **健康路径上的基线已经拿到** ⇒⇒ 每一次移除都带 `leaving=true`（退场收走的）⇒⇒ **不带的就是异常** ⇒⇒⇒④
⇒⇒ **⇒⇒ 健康时那一刻的状态是** `batch={id:3, failed:true, leaving:false}`、`notices=[保存失败通知]`、`results=1` ⇒⇒⇒④
⇒⇒ **⇒⇒ 三样里少哪一样，机制就是哪一条** ⇒⇒⇒④

⇒⇒ **下一次它红的时候，证据自动在输出里** ⇒⇒ 不用谁记得先架探针 ⇒⇒⇒④

**枚举做完了（不靠复现）** ⇒⇒ 在**当前**代码里追一遍 `onClose`（唯一能移除批次的回调）的全部到达路径 ⇒⇒⇒④
⇒⇒ 它只在 hook 的 `finish()` 里被调用 ⇒⇒ `finish()` 只在 `leaving` 为真时可达 ⇒⇒ `leaving` 只由主人经 `onHide` 置真 ⇒⇒⇒④
⇒⇒ **⇒⇒ 而"请求"只有两个来源：关闭按钮、停留期限的定时器** ⇒⇒⇒④
⇒⇒ **⇒⇒ 所以：失败的导入结果那一批，只能被用户关掉** ⇒⇒ （它没有停留资格 ✓ ⇒⇒ `importResultsAutoHide` ✓ ⇒⇒ 已有单元守卫 ✓）⇒⇒⇒④
⇒⇒ **⇒⇒ 枚举与守卫写进了 [消息面设计](design/message-surface-2026-11-07.md) §10.9** ⇒⇒⇒④

**这条契约从此有单元守卫** ⇒⇒ 此前**只由那条间歇红的端到端用例在管** ⇒⇒ 现在落到 `tests/unit/message-lifecycle.test.ts` ⇒⇒ 每次都跑 ⇒⇒⇒④
⇒⇒ **没有人要求过 ⇒⇒ 它不走** ⇒⇒ 判别力：给没有资格的那一批也定一个期限 ⇒⇒ **只红这一条** ✓ ⇒⇒⇒④
⇒⇒ **有期限 ⇒⇒ 先请求、再退场、最后才被收走** ⇒⇒ 判别力：退场一开始就收走 ⇒⇒ 就红 ⇒⇒⇒④
⇒⇒ **⇒⇒ 这三条把"那一批会不会自己没了"钉在每次都跑的地方** ⇒⇒⇒④

**修法**：**未修**（未定位）⇒⇒ 按 CI-19 的规矩，**不拿"重跑就过"当修法** ⇒⇒ **断言不动** ⇒⇒⇒④
⇒⇒ **⇒⇒ 2026-12-10 的处置** ⇒⇒ **用例不动**（断言与那 10.4 秒的等待都核过了、都在验东西 ✓）⇒⇒⇒④

**下次怎么早发现**：

- 收口档连续跑两次全量端到端 ⇒⇒ 红了就单独跑那条 spec ⇒⇒ 单独跑过 ⇒⇒ 记成"单独跑不出来" ⇒⇒ 不动断言 ⇒⇒⇒④
- ⇒⇒ **不要写成"负载敏感"** ⇒⇒ 这一条已经被专门找过 ⇒⇒ 带并发负载跑不出它 ⇒⇒⇒④
- **探针已经武装着** ⇒⇒ `message-lifecycle` 那条 spec 永远带着 `?probe=1` 跑 ⇒⇒ 下一次红的时候，输出里直接就有"那一批是怎么没的" ⇒⇒ 不用谁记得先架 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 但它只覆盖红着的两条里的一条** ⇒⇒ `message-region` 那条走开发服务器的视觉页 ⇒⇒ 探针装在夹具页上 ⇒⇒ 装不到 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 所以那条红了的时候，输出里**没有**"那一批是怎么没的"** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 补法** ⇒⇒ 给视觉页那条也挂上同一个探针 ⇒⇒ **⇒⇒ 或者** ⇒⇒ 那条红了就手动架 ⇒⇒⇒④
- ⇒⇒ **全量端到端要留整份输出** ⇒⇒ 不要只留末尾 ⇒⇒ 探针那几行在前面 ⇒⇒ 截断就等于没留 ⇒⇒⇒④
- 全量端到端与别的门禁**不要同时在一个检出目录里跑**（CI-20 机制 A 那一条 ✓）⇒⇒⇒④

**2026-12-09 这一轮的进展** ⇒⇒ 五件事 ⇒⇒⇒④

1. **串行规则改了** ⇒⇒ 从"一条通道、按到达顺序排队"改成**一个命令盒、长度为一** ⇒⇒ 多余的**丢弃**（用户一次只下一个命令 ⇒⇒ 连按十次不该建出十份文档 ⇒⇒⇒④）⇒⇒ 丢弃分两种：**盒子满了**（新来的被丢）与**在盒子里等超时**（它被丢）⇒⇒ **两种都弹窗告警** ⇒⇒ 超时那一种还让用户决定**要不要再等一次** ⇒⇒⇒④
   ⇒⇒ 通道于是变成：**运行中一条 ＋ 盒子里至多一条 ＋ 其余丢弃** ⇒⇒ 弹窗**只保留最后一条** ⇒⇒ 连按十次只弹一次 ⇒⇒⇒④
2. **找它没找着** ⇒⇒ 六轮带并发只读负载的全量端到端（每轮 236 过 ✓）⇒⇒ 两条 spec 各 6 遍（150 条全过 ✓）⇒⇒ 早前那轮的四轮变异观察器与六轮带抖动计时的探针 ⇒⇒ **一次都没现形** ⇒⇒⇒④
   ⇒⇒ **⇒⇒ 所以"负载敏感"这个说法被证伪** ⇒⇒ 前面写进这一条的那句"时限敏感"作废 ⇒⇒⇒④
3. **探针一直武装着** ⇒⇒ 夹具上挂着 `window.__probeState()`（那一刻的批次状态、通知列表、DOM 里还剩几个）与一个变异观察器（每次移除都记下它带着什么 `leaving` 标志）⇒⇒ **下一次它红，输出里直接就有答案** ⇒⇒⇒④
   ⇒⇒ **⇒⇒ 健康时的基线已经拿到** ⇒⇒ 每一次移除都带 `leaving=true` ⇒⇒ **不带的就是异常** ⇒⇒ 那一刻的状态是 `batch={id:3,failed:true,leaving:false}`、`notices=[保存失败通知]`、`results=1` ⇒⇒⇒④
4. **同一棵树、一红一绿** ⇒⇒ 2026-12-09 中午 ⇒⇒ U10b＋U10c 那棵树 ⇒⇒ 全量端到端**红三条**（`message-lifecycle.spec.ts:177`、`message-region.spec.ts:96`、`message-region.spec.ts:307`）⇒⇒ 234 过、1 跳过、3 红 ⇒⇒ 二十来分钟后再跑**同一棵树** ⇒⇒ **237 过、1 跳过、0 红** ✓ ⇒⇒⇒④
   ⇒⇒ **⇒⇒ 所以红的那一轮不是"这棵树坏了"** ⇒⇒ 形状与间歇一致 ✓ ⇒⇒⇒④
   ⇒⇒ **⇒⇒ 红的头一条（`message-lifecycle.spec.ts:177`）跑的是夹具页** ⇒⇒ **夹具页只引消息面那几个模块、不加载 App**（`message-lifecycle.html` ⇒⇒ `message-lifecycle-client.tsx` ✓）⇒⇒ **⇒⇒ 本轮 App 那三处改动（草稿落盘器、命令盒、写回族装配）结构上碰不到它** ⇒⇒⇒④
   ⇒⇒ 绿的那一轮探针基线与上面记的**逐字相同** ⇒⇒ 每一次移除都带 `leaving=true` ✓ ⇒⇒⇒④
5. **这一轮红的证据没有留下** ⇒⇒ 那一次只留了输出日志的**末尾** ⇒⇒ 探针那几行在更早的地方 ⇒⇒ 被截掉了 ⇒⇒⇒④
   ⇒⇒ **⇒⇒ 所以下一次跑全量要留整份输出** ⇒⇒ 不要只留末尾 ⇒⇒ 否则探针的证据又没了 ⇒⇒⇒④

⇒⇒ **U13 收尾那一轮的探针（2026-12-10）** ⇒⇒ 跑 `bun run test:e2e:probe`（两个 spec 各 6 遍，150 条）⇒⇒⇒④
⇒⇒ **⇒⇒ 150 条全过** ⇒⇒ 症状这一轮**没现形** ⇒⇒⇒④
⇒⇒ **⇒⇒ 探针的每一次移除都带 `leaving=true`** ⇒⇒⇒④

⇒⇒ **U12 那一轮（2026-12-09）** ⇒⇒ 全量端到端又红了**同两条** ⇒⇒⇒④
⇒⇒ `message-lifecycle.spec.ts:177`（`.mf-message-result` 不在页面里 ⇒⇒ 那一批不见了）⇒⇒ `message-region.spec.ts:96`（焦点没落回消息区）⇒⇒⇒④
⇒⇒ **⇒⇒ 而这一回探针给出的形状不一样** ⇒⇒⇒④

⇒⇒ **U12 那一轮的探针（2026-12-09）** ⇒⇒ 跑了 6 遍那两个 spec（150 条）⇒⇒ **红了 4 条** ⇒⇒⇒④
⇒⇒ **⇒⇒ 那 4 条不是这一条的症状** ⇒⇒ 一条是 CI-20 那个产物收尾的 `browserContext.close: ENOENT` ⇒⇒ 三条是「应用 30 秒没到 ready」⇒⇒⇒④
⇒⇒ **⇒⇒ 原因是并发** ⇒⇒ 探针在跑的时候同时起了全量端到端 ⇒⇒ 那个全量的构建把 `test-results/` 冲了 ⇒⇒⇒④

⇒⇒ **仍然没解释的** ⇒⇒ **那三次异常移除** ⇒⇒⇒④

⇒⇒ 早前那个变异观察器探针（12-08 11:32）看到过一次**失败批次被移除时没有 `leaving` 标志、且同一毫秒冒出下一批** ⇒⇒⇒④
⇒⇒ **但那一刻跑的是修复前的代码** ⇒⇒ 修复前的夹具里"正在退场"住在组件内部（12-08 15:35 才搬到主人那儿 ✓）⇒⇒ 修复前的运行器在退场结束时读的是"此刻最新"的那一对回调 ✓ ⇒⇒ **⇒⇒ 那一次观察说的正是那个已修的缺陷** ⇒⇒⇒④
⇒⇒ 三次红里只有第一次（11:07）在修复之前 ⇒⇒ **后两次（17:30 / 18:09）在修复之后** ⇒⇒ **⇒⇒ 这两次还没有解释** ⇒⇒⇒④
⇒⇒ 剩下的可能只有两个 ⇒⇒ ① **那一刻开发服务器发的是修复前的代码**（它按需转换、应当失效缓存 ✓ ⇒⇒ **探针验过：同一个 URL、同一个服务器、只改文件 ⇒⇒ 下一次加载拿到的是新代码 ✓ ⇒⇒ 这条基本排除** ✓）⇒⇒ ② **修复后的代码里仍有一条能摘掉那一批的路** ⇒⇒ 枚举的结果：**在当前代码里，失败的导入结果那一批只能被用户关掉** ⇒⇒ 没有别的路 ⇒⇒⇒④
⇒⇒ **⇒⇒ 剩下的就是"那一刻跑的到底是不是这份代码"** ⇒⇒ 而探针已经能在那一刻回答它 ⇒⇒⇒④

**依据**：2026-12-08 三轮 `bun run test:e2e` 的输出（235 过 / 1 跳过 / 1 红 与 两轮 234 过 / 1 跳过 / 2 红）；三轮的 Playwright error details 与失败瞬间的页面快照；两条 spec 单独跑各 5/5 全过；早前那轮的四个探针（变异观察器、计时抖动、往树里写文件、冷的开发服务器）与其输出；本轮的两个探针（写文件与真的 `vite build` 都不重载、静置页面的 aria 快照）；**本轮为找它专门做的六轮带并发只读负载的全量端到端（每轮 236 过 ✓）与两条 spec 各 6 遍（150 条全过 ✓）**；**探针的基线输出**（健康时每一次移除都带 `leaving=true` ✓ ⇒⇒ 那一刻的状态是 `batch={id:3,failed:true,leaving:false}` / `notices=[保存失败通知]` / `results=1` ✓）；**那几个时刻**（夹具契约 15:35 改 ✓、钩子 14:08 与 15:33 改 ✓、三轮红在 11:07 / 17:30 / 18:09 ✓、早前探针在 11:32 ✓）与**修复前那份夹具**（`batch` 是 `{id, failed}` ✓ ⇒⇒ 退场标志住在组件内部 ✓ ⇒⇒ 只有 `onClose` 移除批次 ✓ ⇒⇒ 而修复前的 `finish()` 读的是"此刻最新"的那一对回调 ✓）；**2026-12-11 二次复核的核对**（`git diff d2f275e..HEAD -- src/application/messages.ts src/application/notices.ts src/presentation/messages/` 为空 ✓；`git diff --stat d2f275e..HEAD -- src/App.tsx` 为 1893 行 ✓；`openCommands.ts:141-146` 的三处 `importResults(...)` ✓；`tests/e2e/message-region.spec.ts` 里 `probe` 出现 0 次 ✓）。

### CI-22 全量端到端里偶发红"切回标签后编辑器位置回到 916"（**已修**，2026-12-12）

⇒⇒ **2026-12-11：在今天的树上原样复现（3/40，见下面那段）** ⇒⇒⇒④

⇒⇒ **2026-12-11 与 CI-23 合并** ⇒⇒ 两条是**同一个症状、同一条断言**（`workbench-tabs.spec.ts:121`、同一个 916/400）⇒⇒ 只是不同轮次 ⇒⇒⇒④
⇒⇒ **⇒⇒ 编号不回收** ⇒⇒ CI-23 那一条标成「已并入 CI-22」⇒⇒⇒④

**现象**（2026-12-09，U10d 那一轮；CI-23 记的是同一天 U12 那一轮，同一个症状）：

⇒⇒ 红的是 `tests/e2e/workbench-tabs.spec.ts:121`（"keeps bottom tabs, independent history/selection/scroll and restores cache without generation"）⇒⇒⇒④
⇒⇒ **报错原文** ⇒⇒ 切回 Alpha 标签后编辑器的位置对不上 ⇒⇒⇒④

```
Error: expect(received).toEqual(expected) // deep equality
  Object {
    "end": 22,
    "left": 0,
    "start": 12,
-   "top": 400,
+   "top": 916,
  }
```

⇒⇒ **症状与 `3bbb55d` 记的那一条一模一样** ⇒⇒ 那一提交写的是"1/10 的间歇失败"⇒⇒ 补上 `pointerdown` 之后 20/20 通过 ⇒⇒⇒④
⇒⇒ **⇒⇒ 那一条补过、它还在 ⇒⇒ 它是同一条，不是新的** ⇒⇒⇒④

**这一轮它红了两次** ⇒⇒ 两轮都是带 U10d 那棵树的**全量端到端** ⇒⇒⇒④

**⇒⇒ 2026-12-11 复核：这一条的前提动过** ⇒⇒⇒④
⇒⇒ **它记的是 2026-12-09 两轮全量的树** ⇒⇒ **⇒⇒ 而那之后这条线上动过两处** ⇒⇒⇒④
⇒⇒ **⇒⇒ ① 位置存档的字段改名** ⇒⇒ `ff230b6`（2026-12-08，L4）⇒⇒ 会话里的 `scrollTop` 改叫 `editorScrollLeft` ⇒⇒⇒④
⇒⇒ **⇒⇒ ② 预览那条线改了 65 行** ⇒⇒ `c6aa46d`（2026-12-09，U11b）⇒⇒ `usePreviewPlacement.ts` ＋ `ReadingPreview.tsx` ＋ `PagedPreview.tsx` ⇒⇒⇒④
⇒⇒ **⇒⇒ ③ 那三个追值 ref 在 U10a 就消失了** ⇒⇒ `importOpen`／`openSaved`／`nativeFlow` 现在 App 里一个都没有 ⇒⇒⇒④
⇒⇒ **⇒⇒ 结论** ⇒⇒ **那两轮的排除范围是在当时的树上做的** ⇒⇒ **今天的树已经不覆盖它们** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而"今天那条用例仍会红"是量过的** ⇒⇒ 单独跑 10 遍红 1 次（2026-12-11）⇒⇒⇒④
⇒⇒ **⇒⇒ 红着的机制未必还是当时那个** ⇒⇒ **⇒⇒ 要重新定位才能算"这一条还准"** ⇒⇒⇒④

**⇒⇒ 2026-12-11 二次复核：症状在今天的树上原样复现，机制仍未定位** ⇒⇒⇒④
⇒⇒ **⇒⇒ 量法** ⇒⇒ `bun run test:e2e:tabs`（`--repeat-each=10`）**连着跑四轮** ⇒⇒ **中间不并发任何别的 Playwright** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而头两批数据是**被污染的** ⇒⇒ 两个 Playwright 同时起 ⇒⇒ 端口 4176 冲突 ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 那是 [CI-20](#ci-20-全量端到端里偶发红一条报错落在产物收尾未定位) 机制 A 本身** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 重跑四轮、每次之间确认没有残留进程 ⇒⇒ 端口干净 ⇒⇒⇒④**
⇒⇒ **⇒⇒ **⇒⇒ 结果** ⇒⇒ **40 次执行里红 3 次**（第 2 轮 2 次、第 3 轮 1 次、第 1 与第 4 轮全过）⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 报错原文与归档里那一份逐字同形** ⇒⇒⇒④

```
Error: expect(received).toEqual(expected) // deep equality
- Expected  - 1
+ Received  + 1
Object {
"end": 22,
"left": 0,
"start": 12,
-   "top": 400,
+   "top": 916,
}
  166 |       left: el.scrollLeft,
  167 |     })),
> 168 |   ).toEqual(saved);
```

⇒⇒ **⇒⇒ **⇒⇒ 同一行断言、同一个 916/400** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 频率比归档里记的两份都高** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ CI-22 说"单独跑 5 遍全绿"、CI-23 说"10 遍里红 1 次" ⇒⇒ 今天量的是 **3/40** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 而两边都留着、哪边对没有证据** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ **⇒⇒ 结论：症状仍是今天这一条** ⇒⇒ **⇒⇒ 机制要重新定位** ⇒⇒ **⇒⇒ 排除范围那四条全部作废**（它们量的是 12-09 的树）⇒⇒⇒④

**已排除的范围**（**当时那棵树上的** ⇒⇒ **2026-12-11 复核：那些树已经不在 ⇒⇒ 而今天症状原样复现 ⇒⇒ **这四条全部作废**（它们量的是 12-09 的树）⇒⇒⇒④）：

1. **不是 U10d 那几处改动** ⇒⇒ 同一棵树去掉"导入在飞时关标签"那条新用例、保留 U10d 的代码 ⇒⇒ **两轮全量都绿**（239 过 ✓）⇒⇒⇒④
2. **不是那条新用例** ⇒⇒ 它在的时候又跑了两轮全量 ⇒⇒ **两轮都绿**（240 过 ✓）⇒⇒⇒④
   ⇒⇒ **⇒⇒ 且把这两条用例放一起单独跑 5 遍 ⇒⇒ 全绿**（50 条 ✓）⇒⇒⇒④
3. **不是"新用例改变了后面那条的状态"** ⇒⇒ 每个用例一个浏览器上下文 ⇒⇒ IndexedDB、页面、计时器都不共享 ⇒⇒⇒④
4. **不是 CI-21 那一条** ⇒⇒ 症状不同（编辑器位置 vs 通知区）、红的文件不同 ⇒⇒⇒④

**⇒⇒ 2026-12-12：机制已定位 ⇒⇒ 12-09 那套机制在今天的树上不成立** ⇒⇒⇒④

**原因**：**已定位** ⇒⇒ **不是"那次合成的滚动没有被准入"** ⇒⇒⇒④
⇒⇒ **⇒⇒ 探针量到：那次合成滚动**被准入了** ⇒⇒⇒④
⇒⇒ **⇒⇒ 读数** ⇒⇒ `onEditorScroll inputView=editor admitted=true` ⇒⇒ 紧接着 `recordEditor measured=17/8` ⇒⇒⇒④
⇒⇒ **⇒⇒ 17/8 就是 scrollTop 400 那一行** ⇒⇒ **事实记对了** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而事实对了 ⇒⇒ 帧末那条放回落下来时位置也就对** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 真正的问题不是"放的位置不对" ⇒⇒ 是"放得太晚"** ⇒⇒⇒④**

**机制**（**在浏览器里量出来的** ⇒⇒ 不是推的 ⇒⇒⇒④）

⇒⇒ **放回有两条路，帧末那条晚了一拍** ⇒⇒⇒④
⇒⇒ **⇒⇒ ① 应用那条** ⇒⇒ `viewSync.settle()` 的 `marks.switched` 分支 ⇒⇒ `ports.placeEditor(truth.line, truth.pixel)` ⇒⇒⇒④
⇒⇒ **⇒⇒ 而结算排在 `requestAnimationFrame` 里** ⇒⇒ `usePositionSync.ts:127` ⇒⇒⇒④
⇒⇒ **⇒⇒ ② 编辑器自己那条** ⇒⇒ `Editor.tsx` 的布局效果里"按事实放回" ⇒⇒⇒④
⇒⇒ **⇒⇒ 而它有一个条件：`previous.value === value`** ⇒⇒ **内容变了就不放** ⇒⇒⇒④
⇒⇒ **⇒⇒ 换文档 ⇒⇒ 内容变了 ⇒⇒ 编辑器自己不放** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 于是只剩帧末那条路 ⇒⇒ 换文档那一刻位置还是旧的** ⇒⇒⇒④**

⇒⇒ **探针读数（修复前，红的那一轮）** ⇒⇒⇒④

```
[probe34] resolveDoc doc_a73e7f56-… -> doc_quantum_report_001   ← 换文档被看见了
[probe] docId effect doc_quantum_report_001
[probe] scheduleSettle pending=78                                 ← 排了一帧，还没跑
--- after {"start":12,"end":22,"top":916,…}                       ← 读者读到的是旧位置
```

⇒⇒ **同一轮里帧末跑完的那几次** ⇒⇒ 结算打的是 `switched to doc_quantum_report_001 truth.line=17 truth.pixel=8` ⇒⇒ 位置对 ⇒⇒⇒④
⇒⇒ **⇒⇒ 也就是：帧末跑完了就绿，没跑完就红** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 而 `requestAnimationFrame` 的回调在这一帧的绘制之前 ⇒⇒ 人眼看不见那一拍 ⇒⇒⇒④**
⇒⇒ **⇒⇒ **⇒⇒ 但机器读得到 ⇒⇒ 那条用例读的就是它 ⇒⇒⇒④**

**判别探针已经够用** ⇒⇒ 那条用例失败时**保留 trace**（`trace: 'retain-on-failure'` ✓）⇒⇒⇒④
⇒⇒ **⇒⇒ 下一次它红 ⇒⇒ 先把那份 trace 与整份输出留下** ⇒⇒⇒④
⇒⇒ **⇒⇒ 输出要留整份** ⇒⇒ 不要只留末尾 ⇒⇒ 探针那几行在前面 ⇒⇒ 截断就等于没留 ⇒⇒⇒④

**修法**（2026-12-12）：**编辑器换文档时自己放回自己** ⇒⇒⇒④
⇒⇒ **⇒⇒ 改哪一处** ⇒⇒ `src/components/editor/Editor.tsx` 的布局效果 ⇒⇒⇒④
⇒⇒ **⇒⇒ 原来** ⇒⇒ 「内容没变 ⇒⇒ 按事实放回」⇒⇒ **内容变了就不放** ⇒⇒⇒④
⇒⇒ **⇒⇒ 现在** ⇒⇒ **换了一份文档 ⇒⇒ 也放** ⇒⇒⇒④
⇒⇒ **⇒⇒ 判据是 `sessionId` 变了** ⇒⇒ 那不是读者改的 ⇒⇒ 事实就是当下的 ⇒⇒⇒④（`INV-SYNC-1` ✓）
⇒⇒ **⇒⇒ **⇒⇒ "内容变了不放"留给读者改的那一种** ⇒⇒ 事实要等帧末才改写 ⇒⇒ 放回去会撤掉读者刚敲的那一下 ⇒⇒⇒④**
⇒⇒ **⇒⇒ **⇒⇒ 而预览早就是自己放自己（`createPreviewRestoration`）⇒⇒ 两栏一个规矩 ⇒⇒⇒④**
⇒⇒ **⇒⇒ 放回要当拍** ⇒⇒ 换文档那一刻内容就换了 ⇒⇒ 位置也该那一刻换 ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 不等帧末 ⇒⇒ 帧末那条路还有一帧的旧位置 ⇒⇒⇒④**
⇒⇒ **⇒⇒ 断言不动** ⇒⇒ 那条用例一个字没改 ⇒⇒⇒④
⇒⇒ **⇒⇒ 而另加了一条确定性的** ⇒⇒ `workbench-tabs.spec.ts:207`「switches back to the reader's place in the same commit, not one frame later」⇒⇒⇒④
⇒⇒ **⇒⇒ 它量的是"点完标签那一刻" ⇒⇒ 放回若还在帧末 ⇒⇒ 它就红 ⇒⇒⇒④**

**判别力**（变异核过，两处）⇒⇒⇒④
⇒⇒ **⇒⇒ 去掉"换了一份文档也放"那条** ⇒⇒ 原有那条用例 40 遍红 **3** 次、新加那条 30 遍红 **26** 次 ⇒⇒⇒④
⇒⇒ **⇒⇒ 留着它** ⇒⇒ 原有那条用例 40 遍红 **0** 次、新加那条 30 遍红 **0** 次 ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 判别力从 7.5% 提到 87%** ⇒⇒ 这一族不用再靠重复跑碰 ⇒⇒⇒④**

**下次怎么早发现**：

- 收口档连续跑两次全量端到端 ⇒⇒ 红了就单独跑那条 spec ⇒⇒ 单独跑过 ⇒⇒ 记成"单独跑不出来" ⇒⇒ 不动断言 ⇒⇒⇒④
- ⇒⇒ **那条用例单独跑 5 遍全绿** ⇒⇒ **要全量跑到它才现形** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 判据是"它之前跑过什么、那一刻机器在忙什么"** ⇒⇒⇒④
- ⇒⇒ **⇒⇒ 与 CI-21 一样：那一轮的输出要留整份** ⇒⇒⇒④
- ⇒⇒ **⇒⇒ 2026-12-11 补：量它之前先确认没有别的 Playwright 在跑** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 那一条的频率（3/40）是在端口干净时量的** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 而并发着量会得到别的数** ⇒⇒ 端口 4176 冲突 ⇒⇒ 收尾报错 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ **⇒⇒ 那正是 CI-20 机制 A** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ **⇒⇒ 所以量的那条命令前后要确认没有残留的 runner** ⇒⇒⇒④
- ⇒⇒ **⇒⇒ 2026-12-11 补：机制要重新定位，不能沿用 12-09 的排除范围** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 那四条排除都是在那两轮的树上量的** ⇒⇒ **⇒⇒ 而今天的树已经换过** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 症状今天原样复现** ⇒⇒ **⇒⇒ 但"为什么没有被准入"要重新问一遍** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 现成的入口** ⇒⇒ `usePositionSync.ts:123-125`（放置落地后清空输入视图）⇒⇒⇒④
  ⇒⇒ **⇒⇒ 与 `src/application/input/inputGate.ts` 的准入判据** ⇒⇒⇒④
- ⇒⇒ **⇒⇒ 2026-12-12 补：这一族现在有一条确定性的用例** ⇒⇒ 「切回标签当拍就回到读者离开的地方」⇒⇒⇒④
  ⇒⇒ **⇒⇒ 它量的是"点完标签那一刻" ⇒⇒ 不等预览就绪 ⇒⇒⇒④**
  ⇒⇒ **⇒⇒ 放回若还在帧末 ⇒⇒ 它就红 ⇒⇒⇒④**
  ⇒⇒ **⇒⇒ 所以这一族改判据就能看见 ⇒⇒ 不用重复跑到碰** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ **⇒⇒ 跑它** ⇒⇒ `bun run test:e2e:probe:full -- tests/e2e/workbench-tabs.spec.ts -g "same commit"` ⇒⇒⇒④**

**CI-23 那一轮补的量（2026-12-12 合并时并进来）** ⇒⇒⇒④

| 树                                  | 结果                          |
| ----------------------------------- | ----------------------------- |
| U12 之前（去掉那条新用例）          | 241 过、**绿** ✓              |
| U12（含那条新用例）· 第一轮         | 239 过、**红**（就是这一条）✗ |
| U12（含那条新用例）· 第二轮         | 239 过、**红**（就是这一条）✗ |
| U12（含那条新用例）· 修完夹具那一轮 | 242 过、**绿** ✓              |

⇒⇒ **⇒⇒ 两次观察互相矛盾** ⇒⇒ CI-22 记的是"单独跑 5 遍全绿、要全量跑到它才现形" ⇒⇒ CI-23 记的是"单独跑 10 遍也会红、10 遍里红 1 次" ⇒⇒⇒④
⇒⇒ **⇒⇒ 两边都留着** ⇒⇒ 哪一边对**没有证据** ⇒⇒ **⇒⇒ 那是这一条仍未结的地方之一** ⇒⇒⇒④
⇒⇒ **⇒⇒ 2026-12-11 补：第三份数据在两边之间** ⇒⇒ **⇒⇒ 单独跑 10 遍 × 4 轮 ⇒⇒ 红 3 次（3/40）** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 三份都是单独跑的 ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 而三份的频率各不相同（0 / 1/10 / 3/40）⇒⇒⇒④
**依据**：2026-12-09 的七轮全量端到端（四轮绿、三轮红 ⇒⇒ 红的两轮都是这条）；两轮隔离运行（去掉那条新用例 ⇒⇒ 绿）；两轮带那条新用例的复跑（绿）；那两条用例一起跑 5 遍（50 条全绿）；`3bbb55d` 的提交记录、报错原文与它当时的探针结论；**CI-23 那一轮的三次全量（上表）与 2026-12-10 量到的"10 遍里红 1 次"**；**2026-12-11 在今天的树上重量的四轮（`bun run test:e2e:tabs` 连着跑、每次之间确认无残留 runner ⇒⇒ 40 次执行红 3 次 ⇒⇒ 报错原文逐字同形 ⇒⇒ 见上面那段）**；**2026-12-12 定位时的探针读数（准入为真、`recordEditor measured=17/8`、帧末结算与读者读数的前后关系 ⇒⇒ 见上面那段）**；**2026-12-12 的判别力量法（去掉那条 ⇒⇒ 40 遍红 3、30 遍红 26；留着它 ⇒⇒ 40 遍红 0、30 遍红 0）**。
⇒⇒ **⇒⇒ **⇒⇒ **⇒⇒ 这一条单独跑就能现形，只是频率低** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ **⇒⇒ 早发现那一段要改成"重复跑、跑到够多次"** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 那条用例要能单独重复跑** ⇒⇒ 脚本：`bun run test:e2e:tabs`（`--repeat-each=10`）⇒⇒⇒④

**依据**：2026-12-09 的七轮全量端到端（四轮绿、三轮红 ⇒⇒ 红的两轮都是这条）；两轮隔离运行（去掉那条新用例 ⇒⇒ 绿）；两轮带那条新用例的复跑（绿）；那两条用例一起跑 5 遍（50 条全绿）；`3bbb55d` 的提交记录、报错原文与它当时的探针结论；**CI-23 那一轮的三次全量（上表）与 2026-12-10 量到的"10 遍里红 1 次"**；**2026-12-11 在今天的树上重量的四轮（`bun run test:e2e:tabs` 连着跑、每次之间确认无残留 runner ⇒⇒ 40 次执行红 3 次 ⇒⇒ 报错原文逐字同形 ⇒⇒ 见上面那段）**。

### CI-23 标签页那条用例间歇红"切回标签后编辑器位置回到 916"（**已并入 CI-22**）

⇒⇒ **2026-12-12 并入 [CI-22](#ci-22-全量端到端里偶发红切回标签后编辑器位置回到-916已修2026-12-12)** ⇒⇒⇒④
⇒⇒ **⇒⇒ 它记的也是 2026-12-09 那两轮 ⇒⇒ 前提同样动过** ⇒⇒ **详见 CI-22 里那段复核** ⇒⇒⇒④
⇒⇒ **⇒⇒ 两条是同一个症状、同一条断言**（`workbench-tabs.spec.ts:121`、同一个 916/400）⇒⇒⇒④
⇒⇒ **⇒⇒ 编号不回收** ⇒⇒ **这一条留在这儿** ⇒⇒ **⇒⇒ 内容已并进 CI-22**（含那张三次全量的表与"10 遍里红 1 次"）⇒⇒⇒④
⇒⇒ **⇒⇒ 有一处两边矛盾**（单独跑会不会红）⇒⇒ **⇒⇒ 两边都留着、在 CI-22 里标了"没有证据"** ⇒⇒⇒④
⇒⇒ **⇒⇒ 下面这段是并入之前的原文** ⇒⇒⇒④

**现象**（2026-12-09，U12 那一轮）：

⇒⇒ 红的是 `tests/e2e/workbench-tabs.spec.ts:121`（"keeps bottom tabs, independent history/selection/scroll and restores cache without generation"）⇒⇒⇒④
⇒⇒ **报错原文** ⇒⇒ 切回标签后编辑器的滚动位置是 916 而不是 400 ⇒⇒⇒④

```
Error: expect(received).toEqual(expected) // deep equality
  Object {
    "end": 22,
    "left": 0,
    "start": 12,
-   "top": 400,
+   "top": 916,
  }
```

⇒⇒ **与 `3bbb55d` 记的那一条症状逐字相同** ⇒⇒ 那一提交写的是"1/10 的间歇失败"⇒⇒ 补上 `pointerdown` 之后 20/20 通过 ⇒⇒⇒④

**这一轮的三次全量端到端**：

| 树                                  | 结果                          |
| ----------------------------------- | ----------------------------- |
| U12 之前（去掉那条新用例）          | 241 过、**绿** ✓              |
| U12（含那条新用例）· 第一轮         | 239 过、**红**（就是这一条）✗ |
| U12（含那条新用例）· 第二轮         | 239 过、**红**（就是这一条）✗ |
| U12（含那条新用例）· 修完夹具那一轮 | 242 过、**绿** ✓              |

**原因**：**未定位** ⇒⇒ **与 `3bbb55d` 的症状逐字相同** ⇒⇒ 那一提交给的机制是「那次合成的滚动没有被准入 ⇒⇒ 输入门限不认它是读者的滚动 ⇒⇒ 事实不改写」 ⇒⇒⇒④
⇒⇒ **⇒⇒ 而「这一轮为什么没有被准入」没有解释** ⇒⇒⇒④

⇒⇒ **⇒⇒ U12 那几处改动没有证据牵连它** ⇒⇒⇒④
⇒⇒ 那一档只动启动与容器 ⇒⇒ 通知区与滚动不在那条线上 ⇒⇒⇒④

**修法**：**未修**（未定位）⇒⇒ 按 CI-19 的规矩，**不拿"重跑就过"当修法** ⇒⇒ **断言不动** ⇒⇒⇒④

**下次怎么早发现**：

- 收口档连续跑两次全量端到端 ⇒⇒ 红了就单独跑那条 spec ⇒⇒ **单独跑 10 遍** ⇒⇒ 不动断言 ⇒⇒⇒④
- ⇒⇒ **那条用例要能单独重复跑** ⇒⇒ 脚本：`bun run test:e2e:tabs`（`--repeat-each=10`）⇒⇒⇒④
- ⇒⇒ **单独跑也会红** ⇒⇒ 2026-12-10 量到：**10 遍里红 1 次** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 所以不是"要全量才现形"** ⇒⇒ 是它本来就 1/10 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 壳那轮改动前后同频** ⇒⇒⇒④

**依据**：2026-12-09 的三次全量端到端（上表）与两次失败的报错原文；`3bbb55d` 的提交记录与它当时的探针结论。

### CI-24 空箭头行 —— 一行里只剩箭头，正文没了（**文件里的已修，提交信息里的改不了**）

**症状**：一行只剩 `⇒⇒`、`*` 与空白 ⇒⇒ 读起来像那是有意的排版 ⇒⇒ 实际是写的人卡进了重复模式 ⇒⇒⇒④

**范围**：全仓扫下来，**文件里 12 行**（`docs/ci-incidents.md` 8 行、`src/App.tsx` 2 行、`docs/ci.md` 1 行、`scripts/check-message-vocabulary.ts` 1 行）⇒⇒ **提交信息里 4 行**（`95d92c9` 1 行、`22de2f2` 3 行）⇒⇒⇒④

**原因**：输出退化 ⇒⇒ 它是静默的 ⇒⇒ 写的人当时没有察觉 ⇒⇒⇒④
⇒⇒ **⇒⇒ 而且它会传染** ⇒⇒ 几轮会话里反复出现 ⇒⇒⇒④

**修法**：

- **文件里那 12 行** ⇒⇒ **已删** ⇒⇒ 前一句都已经用 `⇒④` 收尾 ⇒⇒ 删掉不留半截 ⇒⇒⇒④
- **提交信息里那 4 行** ⇒⇒ **改不了** ⇒⇒ 那两个提交已经推上去了 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 改它要重写历史** ⇒⇒ 而重写已经试过一次 ⇒⇒ 代价是每一个下游 id 全变、引用全断 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 2026-12-10 那次重写已经撤回** ⇒⇒ 远端的原 id 已经恢复 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 不再重写** ⇒⇒ 那 4 行记在这里 ⇒⇒ 不假装能改 ⇒⇒⇒④

**下次怎么早发现**：

- **一道门** ⇒⇒ `bun run check:empty-arrows`（在 `lint` 里）⇒⇒ 逐文件核 ⇒⇒ 多一行就红 ⇒⇒⇒④
  ⇒⇒ **规则要窄** ⇒⇒ 行尾的 `⇒④` 是句号标记 ⇒⇒ 放过 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 判据** ⇒⇒ 去掉 `⇒④` 之后还只剩 `⇒` ⇒⇒ 才是空壳 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 提交信息不在门里** ⇒⇒ 已经推上去的信息是冻结的 ⇒⇒⇒④
- **变异核** ⇒⇒ 文件里加一行 `⇒⇒ **⇒⇒**` ⇒⇒ **门就红** ✓ ⇒⇒⇒④

**依据**：2026-12-10 用 `^[\s*⇒]*$` 逐文件扫的结果（12 行）；`git log --format=%B` 扫最近 40 个提交信息（4 行，在 `95d92c9` 与 `22de2f2`）。

### CI-25 命令盒里那一条的时限：等用户回答的时间被算进去了（**已修**）

**症状**（2026-12-10，E 阶段复审时发现）：

⇒⇒ **前面那一条命令在问用户**（跨目录确认、冲突提问…）⇒⇒ **用户在想答案** ⇒⇒⇒④
⇒⇒ **⇒⇒ 后面按下的那一条在盒子里等** ⇒⇒ **等够 10 秒就被丢弃** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而前面那条只是在等一个人回答** ⇒⇒ 它没有"卡住" ⇒⇒⇒④
⇒⇒ **⇒⇒ 于是两个对话框叠在一起** ⇒⇒ 用户刚答完一个、又看见一个"没有执行" ⇒⇒⇒④

**为什么这是问题** ⇒⇒ **两处口径不一致** ⇒⇒⇒④
⇒⇒ **⇒⇒ 执行上限**已经扣掉等对话框的时间（`flowRunner.ts` 里 `dialogMs` 那段）⇒⇒⇒④
⇒⇒ **⇒⇒ 盒子的时限没扣** ⇒⇒ 同一件事、两把尺 ⇒⇒⇒④
⇒⇒ **⇒⇒ 而"无限等"与"等得久"是两件事** ⇒⇒ 时限本意是"别让用户干等" ⇒⇒⇒④

**⇒⇒ 先更正一条说法**（2026-12-10）⇒⇒⇒④
⇒⇒ **⇒⇒ 上一版写的是"前面那条慢就误丢"** ⇒⇒ **那个说法不准确** ⇒⇒⇒④
⇒⇒ **⇒⇒ "从进盒子那一刻起算"本身没有错** ⇒⇒ 时限本意是"别让用户干等" ⇒⇒ 而他干等了多久 ⇒⇒
⇒⇒ **⇒⇒ 正好就是从按下按钮算起** ⇒⇒⇒④
⇒⇒ **⇒⇒ 前面那条自己跑满 10 秒、后面那条被问一句** ⇒⇒ **那是设计内的行为** ⇒⇒ 不是故障 ⇒⇒⇒④
⇒⇒ **⇒⇒ 弹窗说的是"前面的操作还没结束。要不要再等一次？"** ⇒⇒ **那句话是准确的** ⇒⇒ 用户也能选"再等一次" ⇒⇒⇒④

**原因**（**已定位到机制那一层**）⇒⇒ `application/flows/flowRunner.ts` ⇒⇒⇒④

⇒⇒ **计时器在进盒子那一刻就起表** ⇒⇒ `clock.schedule(waitLimitMs, ...)` 在 `boxed = {flow, ...}` **之前** ⇒⇒⇒④
⇒⇒ **⇒⇒ 它量的是"从进盒子到被轮到"的总时长** ⇒⇒ 前面那条跑多久都算在里面 ⇒⇒⇒④
⇒⇒ **⇒⇒ 而前面那条等用户回答的那段也被算进去了** ⇒⇒ 那段不是用户干等 ⇒⇒⇒④
⇒⇒ **⇒⇒ 这是与执行上限不一致的地方** ⇒⇒ 那边扣了、这边没扣 ⇒⇒⇒④
⇒⇒ **⇒⇒ 计时器确实没清** ⇒⇒ 被轮到之后它仍会到点 ⇒⇒ 那时被 `boxed?.settle !== resolve` 守卫挡掉 ⇒⇒ **无害** ⇒⇒⇒④

⇒⇒ **设计没定这一条** ⇒⇒ 工作台模型 §11.2 只写"默认 10 秒（可配）" ⇒⇒ **没写那 10 秒量的是什么** ⇒⇒⇒④
⇒⇒ **⇒⇒ 所以代码那一处是实现选的，不是设计定的** ⇒⇒⇒④

**修法**：**已修**（2026-12-10）⇒⇒⇒④

⇒⇒ **保留 10 秒时限** ⇒⇒ **保留"从进盒子起算"** ⇒⇒ 只改两处 ⇒⇒⇒④

⇒⇒ **① 等用户回答的时间不计入时限** ⇒⇒ 前面那条进 `ask` 时盒子的计时暂停、记下还剩多少 ⇒⇒ 答完续上 ⇒⇒⇒④
⇒⇒ **⇒⇒ 复用了执行上限已经在用的那个对话框时间窗口** ⇒⇒ 判据现成、不用另想"有没有在动"怎么判 ⇒⇒⇒④
⇒⇒ **② 被轮到时清掉它的计时器** ⇒⇒ 它已经在跑、不再等了 ⇒⇒⇒④

⇒⇒ **⇒⇒ 落点** ⇒⇒ `flowRunner.ts`：计时器改成可暂停续跑（`createPausableTimer`）⇒⇒ 加一个"前面那条正在问用户"的标记 ⇒⇒⇒④
⇒⇒ **⇒⇒ 进盒子的那一刻也要看那个标记** ⇒⇒ 用户按下第二条时前面那条可能已经在问了 ⇒⇒ 那时它一进盒子就暂停 ⇒⇒⇒④

⇒⇒ **⇒⇒ 行为变更一处** ⇒⇒ 原来"前面那条在问用户时、后面那条等满 10 秒会被丢" ⇒⇒ **现在不会了** ⇒⇒⇒④
⇒⇒ **⇒⇒ 那条端到端**（`command-box-timeout.spec.ts`）量的是夹具页的半秒盒子、前面那条不问他 ⇒⇒ **行为不变** ⇒⇒⇒④
⇒⇒ **⇒⇒ 单测里那条"盒子里等超时的：丢弃"改了时序** ⇒⇒ 原来它在问用户、现在改成自己跑着 ⇒⇒ **断言不变、场景变了** ⇒⇒⇒④

**下次怎么早发现**：

- **三条单测**（`tests/unit/flow-runner.test.ts`，假时钟）⇒⇒⇒④
  ⇒⇒ **① 前面那条在问用户 ⇒⇒ 盒子里那一条的等待暂停 ⇒⇒ 问完了续上** ⇒⇒⇒④
  ⇒⇒ **② 问完了、前面那条还在跑 ⇒⇒ 后面那一条的等待续上 ⇒⇒ 到点仍会超时** ⇒⇒⇒④
  ⇒⇒ **③ 被轮到的时候计时器已清 ⇒⇒ 假时钟里不留挂着的定时器** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ "前面那条不问、自己跑满 10 秒 ⇒⇒ 后面那条超时"由那条既有的"盒子里等超时的：丢弃"覆盖** ⇒⇒⇒④
- ⇒⇒ **⇒⇒ 变异核四处** ⇒⇒ 进盒子时不暂停（红 1）· 被轮到时不清（红 1）· 问完了不续（红 1）· …⇒⇒⇒④
- ⇒⇒ **⇒⇒ 复审时问一句"这 10 秒量的是什么"** ⇒⇒ 设计没写的地方就是实现自己选的 ⇒⇒⇒④
- ⇒⇒ **⇒⇒ 用例里写死的等待要核一遍它还在验什么** ⇒⇒ 规则变了、契约有单测了 ⇒⇒ 那段等待**可能**就是白等 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 但核完要写清楚**：**缩短它可能让"有期限"与"无期限"分不出来** ⇒⇒ 那就是必要的、不能改 ⇒⇒⇒④

**依据**：2026-12-10 读 `application/flows/flowRunner.ts` 与 `application/flows/flowEntry.ts:93-103`；
`flowRunner.ts` 的 `FLOW_WAIT_LIMIT_MS = 10000` 与 `dialogMs` 那段（执行上限已经在扣对话框时间）；
工作台模型 §11.2（原文只写"默认 10 秒"，现已补上"量的是什么"）。

### CI-26 全量端到端里偶发红"预览没有对齐"（**已修**，2026-12-12）

**现象**（2026-12-10，U17 那一轮）：

⇒⇒ 红的是 `tests/e2e/workbench-source-scroll.spec.ts:1319`（"the preview stays aligned when a sibling appears above the content"）⇒⇒ 241 过、1 跳过、**红 1 条** ⇒⇒⇒④

```
Error: expect(received).toBeLessThan(expected)
  Expected: < 3
  Received:   6.328125
  - Timeout 5000ms exceeded while waiting on the predicate
  > 1331 |   await expect.poll(() => previewOffset(page, line)).toBeLessThan(3);
```

⇒⇒ **⇒⇒ 偏移停在 6.33、5 秒里一直没动** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而相邻那条（`:1297`，内边距跳档）1.6 秒就过了** ⇒⇒ **同一个机制、一条补满一条差 6px** ⇒⇒⇒④

**机制**（**在浏览器里量出来的** ⇒⇒ 不是从 CSS 推的 ⇒⇒⇒④）

⇒⇒ **那一条靠的是浏览器自己的滚动锚定** ⇒⇒ `overflow-anchor: auto`（`ReadingPreview.tsx:87`）⇒⇒⇒④
⇒⇒ **⇒⇒ 插入 16px 的兄弟节点 ⇒⇒ 容器滚 16px 把内容顶回去 ⇒⇒ 预览在视口里不动 ⇒⇒ 偏移不变** ⇒⇒⇒④

|                      | 偏移                 | 容器 scrollTop        | 谁动的               |
| -------------------- | -------------------- | --------------------- | -------------------- |
| 插入前               | 0.328125             | 5396                  | —                    |
| 插入后（本地，健康） | **0.328125**（不变） | **5412（+16，补满）** | 浏览器自己的滚动锚定 |
| 插入后（CI，红）     | **6.328125**         | 补了 10 而不是 16     | 同上                 |

⇒⇒ **⇒⇒ 应用的核对器在这一档「收手」** ⇒⇒ `previewRestoration.ts:133` ⇒⇒⇒④
⇒⇒ **⇒⇒ 「scrollTop 变了 ⇒ 别人动了视口 ⇒ stop」这个判据**先于**「块动了 ⇒ replace」** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而浏览器自己的锚定也在动 scrollTop** ⇒⇒⇒④
⇒⇒ **⇒⇒ 浏览器若只补了一半 ⇒⇒ 应用永远不去纠正 ⇒⇒ **那个差值就永久停着** ⇒⇒⇒④

**⇒⇒ 已定位到一半** ⇒⇒ 「浏览器为什么会只补一半」**仍未定位** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而"核对器收手"那一半已定位** ⇒⇒ 它是**差值会永久停住**的原因 ⇒⇒⇒④

**已排除的范围**（**2026-12-10 当天核的** ⇒⇒ **⇒⇒ 核的就是今天这棵树** ⇒⇒⇒④）：

1. **不是 U15/U16/U17 引入的** ⇒⇒ 预览那条线（`usePreviewPlacement.ts`、`previewRestoration.ts`）与 `6c5ac2b` **逐字相同** ⇒⇒⇒④
2. **不是 U15 改了 DOM** ⇒⇒ 搬前后的骨架**逐字相同**（`data-workbench`、`data-view="outline"`、`ResizablePanes` 的位置）⇒⇒⇒④
3. **不是那一档的偏移与 CI-23 相同** ⇒⇒ 那是标签页的位置 916/400；这一条是**预览的像素偏移** ⇒⇒⇒④
4. **本地复现不出来** ⇒⇒ 全量端到端 242 过、0 红；那条 spec 单独跑 10 遍 390 条全过 ⇒⇒⇒④
5. **不是 CI-21 那一条** ⇒⇒ 症状不同（预览对齐 vs 通知区那一批不见了）⇒⇒⇒④

**⇒⇒ 2026-12-11 复核：这一条的前提仍然成立** ⇒⇒⇒④
⇒⇒ **⇒⇒ 预览那条线自 2026-12-10 起一行未动** ⇒⇒ `git diff 6c5ac2b..HEAD -- src/components/preview/ src/application/sync/` 仍是空 ⇒⇒⇒④
⇒⇒ **⇒⇒ 所以那条排除（第 1 条）今天仍然成立** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而"锚定只补一半"那半边仍未定位** ⇒⇒⇒④
⇒⇒ **⇒⇒ 归档里引的那处 `overflow-anchor: auto`（`ReadingPreview.tsx:87`）现在写成了**行内样式** ⇒⇒⇒④
⇒⇒ **⇒⇒ 属性名与位置都不变 ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 只是提法要跟着改：不是 CSS 规则、那是 React 的 `style` ⇒⇒⇒④**

**⇒⇒ 2026-12-12 二次复核：机制已定位到一半的那一半，也定位到了** ⇒⇒⇒④
⇒⇒ **⇒⇒ 那一半是"浏览器为什么会只补一半"** ⇒⇒⇒④
⇒⇒ **⇒⇒ 量到的** ⇒⇒ 兄弟节点 +16px、内边距 +6px ⇒⇒ 内容一共挪 **22px** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而浏览器自己的滚动锚定只补了 **16px** ⇒⇒⇒④
⇒⇒ **⇒⇒ 残差 **6px** 就是永久停着的那个差 ⇒⇒⇒④
⇒⇒ **⇒⇒ 探针读数（修复前）** ⇒⇒ `scrollTop` 5396 → 5412（+16）、`blockTop` 5396.33 → 5418.33（+22）、偏移 0.328 → 6.328 ⇒⇒⇒④
⇒⇒ **⇒⇒ 而只插兄弟节点（浏览器补满 16px）那一档是绿的** ⇒⇒⇒④
⇒⇒ **⇒⇒ 探针读数（那一档）** ⇒⇒ `scrollTop` +16、`blockTop` +16、偏移不变 ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 两档的差别只有"补偿有没有补满"** ⇒⇒⇒④

**修法**（2026-12-12）：**改核对器那个判据** ⇒⇒⇒④
⇒⇒ **⇒⇒ 原来** ⇒⇒ 「视口动过 ⇒ 收手」在「那一块动了 ⇒ 再放」**前面** ⇒⇒⇒④
⇒⇒ **⇒⇒ 而浏览器自己的锚定也要动视口** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 所以"视口动过"分不出是读者滚的还是浏览器补的** ⇒⇒ 收手了 ⇒⇒ 那个差就永久停着 ⇒⇒⇒④
⇒⇒ **⇒⇒ 现在** ⇒⇒ **先看那一块** ⇒⇒ `blockTop` 量的是**内容坐标** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 读者滚视口时内容没挪 ⇒⇒ `blockTop` 不动 ⇒⇒⇒④**
⇒⇒ **⇒⇒ **⇒⇒ 而浏览器的补偿一定带着内容一起挪** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 两者分得开** ⇒⇒⇒④
⇒⇒ **⇒⇒ 补三条** ⇒⇒⇒④
⇒⇒ **⇒⇒ ① 只有视口动了（内容没动）⇒⇒ 那是读者 ⇒⇒ 收手** ⇒⇒⇒④
⇒⇒ **⇒⇒ ② 视口的移动不是内容带来的补偿 ⇒⇒ 与内容移位无关 ⇒⇒ 那是读者 ⇒⇒ 收手** ⇒⇒⇒④
⇒⇒ **⇒⇒ ③ 补偿补满了（差是零）⇒⇒ 继续看，但把基线挪到当下** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ ③ 里"挪基线"是为了下一次量的是从当下算的** ⇒⇒⇒④
⇒⇒ **⇒⇒ **⇒⇒ 不挪它 ⇒⇒ 读者在锚定之后再滚一下 ⇒⇒ 会被算成"内容动了" ⇒⇒⇒④
⇒⇒ **⇒⇒ 断言不动** ⇒⇒ 那条用例从 `test.fixme` 改成真用例（`workbench-source-scroll.spec.ts:1346`）⇒⇒⇒④
⇒⇒ **⇒⇒ 而"已知失败"表里那一行已删** ⇒⇒⇒④

**判别力**（变异核过，四处）⇒⇒⇒④
⇒⇒ **⇒⇒ 去掉"视口的移动是不是补偿"那条判据** ⇒⇒ 「别人动了视口」那条红 ⇒⇒⇒④
⇒⇒ **⇒⇒ 去掉"只有视口动了才是读者"那条** ⇒⇒ 「别人动了视口」与「锚定补满之后读者又滚了」两条红 ⇒⇒⇒④
⇒⇒ **⇒⇒ 把判据的次序换回原来** ⇒⇒ 「内容动了而视口没动」那条红 ⇒⇒⇒④
⇒⇒ **⇒⇒ 恢复原来那份实现** ⇒⇒ 三条新的**全部**红 ⇒⇒⇒④

**下次怎么早发现**：

- **收口档连续跑两次全量端到端** ⇒⇒ 红了就单独跑那条 spec ⇒⇒ 单独跑过 ⇒⇒ 不动断言 ⇒⇒⇒④
- ⇒⇒ **那条用例要能单独重复跑** ⇒⇒ 脚本：`bun run test:e2e:scroll --repeat-each=20` ⇒⇒⇒④
- ⇒⇒ **2026-12-12 补：这一族现在有一条确定性的用例** ⇒⇒ 「兄弟节点与内边距同时变」那条已是真用例 ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 它测的正是"锚定只补一半"这一档** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 而"只插兄弟节点"那一档（浏览器补满）也在同一条 spec 里** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 两档的区别只有"补偿有没有补满"** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ **⇒⇒ 所以这一族不用再靠重复跑碰** ⇒⇒ 改判据 ⇒⇒ 那条用例就红 ⇒⇒⇒④
- ⇒⇒ **⇒⇒ 输出要留整份** ⇒⇒ 不要只留末尾 ⇒⇒⇒④
- ⇒⇒ **⇒⇒ 探针**：**插兄弟节点的同时改容器内边距** ⇒⇒ 锚定要同时补两处 ⇒⇒ **只补得上一半** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 那时应用「收手」⇒⇒ 差值永久停着** ⇒⇒ **⇒⇒ 这是这一族里第一条能确定性造出来的** ⇒⇒⇒④
  ⇒⇒ **⇒⇒ 2026-12-10 量过**：插 16px 兄弟 ＋ 内边距 24→30 ⇒⇒ 偏移停在 **5.578125**（CI 那次是 6.328125，同一形状）⇒⇒ **⇒⇒ 1.5 秒后仍在那个数上** ⇒⇒⇒④

**依据**：2026-12-10 CI 那次红的输出（`48533141807`，报错原文如上）；本地在浏览器里量的三次读数（插入前 / 插入后 +0ms / +2000ms，健康路径 scrollTop +16、偏移不变）；`src/components/preview/previewRestoration.ts:130-137`；`src/components/preview/ReadingPreview.tsx:87`（**行内样式 `style={{overflowAnchor: 'auto'}}` ⇒⇒ 不是 CSS 规则 ⇒⇒ 属性与位置都不变**）；`git diff 6c5ac2b..HEAD -- src/components/preview/ src/application/sync/`（空 ⇒⇒ 那一段没动过 ⇒⇒ **2026-12-11 复核：今天仍是空的**）。

### CI-27 本地例行门是 CI 的子集 ⇒⇒ 两个门各自躲在一个覆盖缺口后面（**已修**）

**现象**（2026-12-18，`feat/cm6-editor` 那轮）：`bun run check:sync` 全绿 ⇒⇒ 紧接着跑**范围更大的**两道门 ⇒⇒ **两条都红** ⇒⇒

| 门                                 | 红的真因                                                                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `check:rust`（`cargo test --lib`） | `files::resource::tests::absolute_and_escaping_references_are_refused_before_any_read` panic ⇒⇒ 那条用例把 **Windows 的路径语义**写成了平台无关的期望 ⇒⇒ Unix 上 `C:\windows\notepad.exe` 是一个普通文件名 ⇒⇒ 不拒 ⇒⇒ `unwrap_err()` 炸 ⇒⇒ |
| `test:e2e`（全量）                 | `engine-corpus-export.spec.ts` 的金样对不上 ⇒⇒ 差在 mermaid 那张图的**几何**上 ⇒⇒ `viewBox` 168×144 vs 140×140、节点高 44 vs 42 ⇒⇒                                                                                                         |

**原因**（两条根子是同一条）：

- **本地例行门（`check:sync`）结构上够不到那两处** ⇒⇒ 它不含 cargo 测试 ✓ ⇒⇒ 原生侧一行测试都没跑过 ✓ ⇒⇒ 它也不含全量端到端 ✓ ⇒⇒ 只跑 `workbench-source-scroll` 那一个 spec ✓ ⇒⇒ 语料导出那个 spec 从没被跑过 ✓ ⇒⇒ **"全绿"说的是它跑过的那部分 ✓ ⇒⇒ 其余部分是"没被问" ✓ 不是"通过了" ✓**。
- **CI 跑的那套与本地跑的那套是两处手抄的清单** ⇒⇒ `ci.yml` 里写着 `cargo clippy --locked --all-targets -- -D warnings` ✓ ⇒⇒ `package.json` 的 `check:rust` 里也抄了一份 ✓ ⇒⇒ 两边靠人保持一致 ⇒⇒ 人会漏 ✓ ⇒⇒ 而**没有任何一道门问过"两边跑的是不是同一套"** ✓ ⇒⇒ [`check:workflow-gates`](../../scripts/check-workflow-gates.ts) 只查字面量（action 钉没钉 SHA ✓、缓存关没关 ✓、`permissions` ✓）⇒⇒ **"CI 少跑了一个门"这件事之前没有人问过** ✓。
- **这一族之前栽过两次** ✓ ⇒⇒ CI-15（新加的门，第一次跑才红 ✓）与 CI-16（本地跑的是子集 ✓）⇒⇒ 而两次的修法都是**改那一处** ⇒⇒ **没人动"两处各写一份"这个根子** ✓ ⇒⇒ 这一条是那个根子的第三次采样 ✓。

**修法**（2026-12-18）：

- **门拆成 lane，清单只有一份** ✓ ⇒⇒ 六条 lane（静态与契约 ✓、单元 ✓、构建 ✓、端到端 ✓、原生 ✓、Windows 专属那半边 ✓）写进 `package.json` ✓ ⇒⇒ 本地跑它 ✓ ⇒⇒ **CI 也调它** ✓（`ci.yml` 的每个门步骤改成 `bun run lane:…` ✓）⇒⇒ **手抄的门命令从工作流里消失** ✓。
- **新增一道对账门** ✓ ⇒⇒ `scripts/check-gate-parity.ts` ✓ ⇒⇒ 四条规则：每条 lane 在它该跑的那些平台上被 CI 调到 ✓、CI 里每个门步骤都是某条 lane ✓（手抄的 `cargo test` ✓、`playwright test` ✓ 也会红 ✓）、聚合器恰好是那些 lane ✓、快车道是全面门的子集 ✓ ⇒⇒ **差一处就红** ✓ ⇒⇒ 它在 `lint` 链里 ⇒⇒ 提交前就会跑到 ✓。
- **它自己也要被证** ✓ ⇒⇒ `tests/unit/gate-parity.test.ts` 喂它三份假清单（CI 少调一条 ✓、CI 手抄一道 ✓、聚合器漏一条 ✓）⇒⇒ 三种漂移都必须红 ✓ ⇒⇒ **否则它就是个恒绿的门** ✓。
- **两个真缺陷各自按"哪一边错"修** ✓ ⇒⇒ 那条 Rust 用例**实现是对的**（Unix 上那个名字确实不越出基准 ✓）⇒⇒ **错的是期望** ⇒⇒ Windows 专属的那几条移到 `#[cfg(windows)]` ✓ ⇒⇒ Unix 侧另钉一条"反斜杠是普通字符" ✓；那份金样**归一化掉宿主字体决定的量**（`viewBox` ✓、`d` ✓、`x`/`y` ✓、`transform` ✓、`data-points` ✓、`max-width` ✓）⇒⇒ **结构、标签文字、id、图形种类仍然是逐字节的契约** ✓ ⇒⇒ 另加一条"图量出来的宽度为正"保住"测宽是能力"这件事 ✓。

**下次怎么早发现**：**推送前跑 `bun run check:full`** ✓ ⇒⇒ 那是**全面门** ✓ ⇒⇒ 它的节点就是那六条 lane ✓ ⇒⇒ 与 CI 跑的是同一套 ✓ ⇒⇒ 本地绿了 CI 才可能绿 ✓ ⇒⇒ 而 `bun run check:sync` 是**快车道** ✓ ⇒⇒ 它是全面门的子集 ✓ ⇒⇒ 这一条由对账那道门守着（快车道里不许出现全面门之外的东西 ✓）。
⇒⇒ **新增一个平台** ⇒⇒ 对账那道门会红（那个平台上没有 lane 调到它 ✓）⇒⇒ **把一条门从 CI 里删掉** ⇒⇒ 对账那道门会红 ✓ ⇒⇒ **门命令被手抄回工作流** ⇒⇒ 对账那道门会红 ✓ ⇒⇒⇒④

**依据**：2026-12-18 的 `bun run check:sync`（全绿 ✓）、`bun run check:rust`（exit 101 ✓，`cargo test --lib` 143 passed / 1 failed ⇒⇒ 修后 145 passed ✓）、`bun run test:e2e`（280 passed / 1 failed / 1 skipped ✓ ⇒⇒ 缩到 `bun run test:e2e:export` 15 个用例仍红 ✓ ⇒⇒ **确定性的** ⇒⇒ 两次运行的 expected 与 received **逐字节相同** ✓）；修后的 `bun run check:full`（六条 lane 全绿 ✓）；`scripts/check-gate-parity.ts` 的三次负向验证（三种漂移都红 ✓ ⇒⇒ 还原后绿 ✓）。

### CI-28 语料导出金样把宿主字体度量钉了进去 ⇒⇒ 那份金样只在写它的那台机器上成立（**已修**）

**现象**（2026-12-18，与 CI-27 同一次收口）：`tests/e2e/engine-corpus-export.spec.ts` 逐字节比对 `code-and-diagrams.md` 的导出档 ⇒⇒ 差在 mermaid 那张图上 ⇒⇒ `viewBox="4 4 168 144"` vs `"4 4 140 140"`、节点 `y="-22" height="44"` vs `y="-21" height="42"`、边 `d="M88,56L88,92"` vs `d="M88,54L88,90"` ⇒⇒ **结构、id、标签文字、图形种类全都一样** ✓ ⇒⇒ 只有几何不一样 ✓。

**原因**：`engine/src/render/mermaidRender.ts` 用 `fontFamily: 'system-ui'` ⇒⇒ mermaid 的节点尺寸来自**宿主对标签文字的实测** ⇒⇒ 同一份图在两台机器上**几何不同** ⇒⇒ 而金样把几何**逐字节**存了下来 ⇒⇒ **那份金样是写它的那台机器的快照，不是契约** ✓。
⇒⇒ **它当时只在开发机上验过** ⇒⇒ 单测面拍的是轻样本 ✓（jsdom 里 mermaid 出不来 ✓ ⇒⇒ 出的是占位 ✓ ⇒⇒ 几何不在那份金样里 ✓）⇒⇒ 重样本走真浏览器 ✓ ⇒⇒ **那份金样从写下来起就没在第二台机器上通过过** ✓。
⇒⇒ **为什么不是"mermaid 换了版本"** ✓ ⇒⇒ `bun.lock` 里 `mermaid` ✓、`dagre-d3-es` ✓、`cytoscape` ✓、`elkjs` ✓ 在写金样那次提交与今天**都是同一个版本** ✓ ⇒⇒ 而 `mermaidRender.ts` ✓、金样文件 ✓、探针页 ✓ **一个都没变** ✓ ⇒⇒ 剩下的变量只有宿主 ✓。

**修法**（2026-12-18）：**宿主决定的量不属于契约** ✓ ⇒⇒ 归一化掉它们 ✓ ⇒⇒ 新增 `tests/fixtures/engine-corpus/normalize.ts` ✓ ⇒⇒ **单测面与端到端面共用同一份** ✓ ⇒⇒ 否则"两面拍的是同一契约"那句话是假的 ✓。
⇒⇒ **只动 mermaid 图** ✓ ⇒⇒ 作者自己写的 SVG（`data-mf-author-html="true"` ✓）是**源码** ✓ ⇒⇒ 它的几何是作者定的 ✓ ⇒⇒ 那是契约的一部分 ✓ ⇒⇒ 不动 ✓；`dot` 图的布局是确定性的 ✓ ⇒⇒ 不动 ✓。
⇒⇒ **"测宽"这个能力换一种问法** ✓ ⇒⇒ 它要问的是"量到了吗" ✓ ⇒⇒ 不是"它是多少" ✓ ⇒⇒ 另加一条断言：图的宽度为正且有限 ✓。

**下次怎么早发现**：**重样本的那份金样在第二台机器上跑一遍** ✓ ⇒⇒ CI 上 Ubuntu 与 Windows 各跑一次全量端到端 ✓ ⇒⇒ **那正是它一直没被跑过的那两次** ✓ ⇒⇒ 现在有了：本地 `bun run check:full` 里的 `lane:e2e` 跑全量 ✓ ⇒⇒ CI 的 Ubuntu 与 Windows 两条 job 也跑 ✓ ⇒⇒⇒④
⇒⇒ **新增一个走宿主字体的图形器** ⇒⇒ 它的金样也得归一化 ✓ ⇒⇒ 归一化的清单写在 `normalize.ts` 一处 ✓ ⇒⇒ 新增一个属性就在那一处加一条 ✓ ⇒⇒ 两面共用同一份 ✓ ⇒⇒ 不会各写各的 ✓ ⇒⇒⇒④

**依据**：2026-12-18 的 `bun run test:e2e` 输出（`code-and-diagrams.md` 的 diff）✓；缩到 `bun run test:e2e:export` 后仍红 ✓；两次运行的 received **逐字节相同** ✓ ⇒⇒ 确定性失败 ✓；`git show d425c3d:bun.lock` 与今天逐项比过 `mermaid` ✓、`dagre-d3-es` ✓、`cytoscape` ✓、`elkjs` ✓ 版本相同 ✓；`git diff d425c3d..HEAD -- engine/src/render/mermaidRender.ts`（空 ✓）✓；重录后的金样与旧金样比对：id 清单一致 ✓、标签文字一致 ✓、图形种类一致 ✓、只有几何被换成记号 ✓。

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
