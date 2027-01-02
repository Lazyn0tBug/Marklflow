# CI 与本地验证说明

仓库的本地验证脚本与 GitHub Actions 工作流（`.github/workflows/ci.yml`）共享同一套 lane 定义：门的清单只写在 `scripts/lanes.ts`，由 `scripts/run-lane.ts` 执行，`scripts/check-gate-parity.ts` 与 `scripts/check-workflow-gates.ts` 核对其余各处与它一致。

执行器跑完一条 lane 的全部步骤才判红：每一步的结果与用时列成一张表（CI 上写进 job 摘要），一次就能看到所有失败的步骤，不会修一个、推一次、再撞下一个。本地想在第一个失败处停下，加 `--fail-fast`（如 `bun scripts/run-lane.ts static --fail-fast`）。

> **基本约定**：本地一律通过 `package.json` 中的 `bun run ...` 脚本运行检查，不要手拼零散的 `tsc` / `vitest` / `playwright` 命令，避免漏掉多套 tsconfig 或静态门禁。

---

## 1. 六条标准 Lane

| Lane           | 脚本命令               | 覆盖内容                                                                                                                         |
| -------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `lane:static`  | `bun run lane:static`  | 4 套 TS 项目类型检查（app / worker / tools / integration）+ 引擎包独立检查 + 排版（oxfmt、箭头写法、rustfmt）+ 静态门禁 + oxlint |
| `lane:unit`    | `bun run lane:unit`    | Vitest 单元测试套件                                                                                                              |
| `lane:build`   | `bun run lane:build`   | Vite 生产构建                                                                                                                    |
| `lane:e2e`     | `bun run lane:e2e`     | 生产构建 + Playwright Chromium 端到端测试                                                                                        |
| `lane:native`  | `bun run lane:native`  | Rust toolchain 校验 + `cargo fmt --check` + `cargo test`（默认与 `--all-features`）+ `cargo clippy -D warnings`                  |
| `lane:windows` | `bun run lane:windows` | Windows COM / 静默打印静态约束检查                                                                                               |

---

## 2. 本地选档策略

根据改动影响面选择对应验证档位，档内整道运行、不挑拣跳过：

| 改动类型                         | 推荐命令                                   | 说明                                                |
| -------------------------------- | ------------------------------------------ | --------------------------------------------------- |
| 日常前端 / 引擎 / 文档改动       | `bun run check`                            | 依次执行 `lane:static` + `lane:unit` + `lane:build` |
| 涉及同步滚动或预览位置恢复       | `bun run check && bun run test:e2e:scroll` | 补跑滚动同步端到端回归                              |
| 涉及导出弹窗、格式插件或导出产物 | `bun run check && bun run test:e2e:export` | 补跑导出链路端到端回归                              |
| 修改 `src-tauri/` Rust 代码      | `bun run check && bun run check:rust`      | 增加 `lane:native` 与 `lane:windows`                |
| 阶段收口、发版或跨层重构         | `bun run check:full`                       | 跑满全部 6 条 lane，与 CI 门禁完全等价              |

**git 钩子替你选档**：`bun install` 时经 `prepare` 把 `core.hooksPath` 指向 `.githooks/`（也可 `bun run hooks:install`）。

- **提交前**（`scripts/hooks/pre-commit.ts`）：对完整暂存的文件跑 oxfmt、箭头写法修正与 cargo fmt 并重新暂存；暂存了 `src-tauri/Cargo.toml` 时让 cargo 补齐 `Cargo.lock` 一起暂存。只暂存了一部分的文件不动，只提示。
- **推送前**（`scripts/hooks/pre-push.ts`）：按这次推送的改动跑对应的 lane（与 CI 的 `Detect changes` 用同一份路径规则 `scripts/lib/changes.ts`）：总跑 static 与 unit，网页侧加 build，原生侧加 native 与 windows；e2e 默认只提示，`MARKFLOW_PUSH_E2E=1 git push` 时一起跑。工作区有没提交的改动或没加进来的新文件时拦下推送，因为那时本机测的不是要推的提交。
- `MARKFLOW_SKIP_HOOKS=1` 跳过两个钩子；代理不得用 `--no-verify` 跳过（`.claude/hooks/repo_scripts.py` 会拦）。

---

## 3. 主要静态门禁一览

`bun run lint` 包含的关键守护脚本（均位于 `scripts/`，完整清单与顺序见 `scripts/lanes.ts`）：

- **架构与边界**：`check:boundaries`（模块分层依赖）、`check:native`（Tauri 宿主隔离）、`check:layout-readings`（版面读数端口边界）、`check:engine-package`（`@marklflow/engine` 独立编译）。
- **TS ↔ Rust 一致性**：`check:commands`（受守卫原生命令清单）、`check:vocabulary`（消息与产物词表）、`check:native-failures`（原生失败码覆盖）、`check:export-artifacts`（导出格式与 `INV-ART-*` 规格）。
- **规格与 UI 质量**：`check:contracts`（`docs/specs/invariants.md` 中全部 `INV-*` 挂接校验）、`check:notify-surface`（可行动通知文案）、`check:palette`（界面色板零硬编码）、`check:buttons`（按钮规范）。
- **工程与发版**：`check:version`（`package.json` / `Cargo.toml` / `tauri.conf.json` / `CHANGELOG.md` 四处版本一致）、`check:probe-ratchet`（端到端探针齿轮：固定睡眠存量只许减不许增，见 §5.7）、`check:workflow-gates` 与 `check:gate-parity`（CI 工作流语法；lane、分组与聚合脚本都交给执行器、每个 `check:*` 都在某条 lane 里或列为按需、CI 在每个平台上调到每条 lane；各工作流 `toolchain:` 与 `rust-toolchain.toml` 的钉版一致）。
- **排版**：`format:check:ts`（oxfmt）、`format:check:arrows`（箭头写法：两个箭头紧挨着、不留只剩箭头的行、不留空方框标记）、`format:check:rust`（rustfmt）。三者都是机械问题，`bun run format` 一并改好，提交前的钩子也会改好。

---

## 4. 发版与工作流维护要点

- **版本一致性**：版本号统一维护在 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json` 与 `CHANGELOG.md`，由 `bun run check:version` 校验。
- **工作流修改规则**：
  - 凡使用环境变量（如 `$VAR`）的步骤必须显式声明 `shell`。
  - 第三方 GitHub Actions 优先固定到默认分支历史内的 commit SHA。
  - 修改 `.github/workflows/ci.yml` 后须通过 `bun run check:workflow-gates` 与 `bun run check:gate-parity`（本地建议配合 `actionlint` 复查表达式语法）。
- **端到端构建新鲜度**：`test:e2e` 始终先执行 `bun run build`，避免拿过期 `dist/` 误判回归。

---

## 5. CI 编写约束

CI 的正确性来自成文约束，**不来自跑测试碰撞**。改动工作流、lane 或门之前先对照本节；每次 CI 红按 [事故档案](ci-incidents.md) 归因后回写本节与档案。

### 5.1 门与清单的唯一性

- **门只有一份清单**：lane 定义在 `scripts/lanes.ts`，`package.json` 的 lane 脚本只调执行器，CI 步骤只能调 lane；在工作流里手抄门命令（`cargo test`、`playwright test` 等）即漂移（`check:gate-parity`）。加一道门：写成 `package.json` 脚本，再放进 `scripts/lanes.ts` 的某一组；不在任何一组、也不在 `ON_DEMAND` 里的 `check:*` 脚本会被对账门挡下。
- **平台是清单的一部分**：每条 lane 声明它该跑的平台；少一列即红（规则 1）。发布目标上必须有人证的门（`lane:e2e`、`lane:static` 等）不得只在一列跑。
- **聚合入口也写在清单里**（`AGGREGATES`：`check`、`check:sync`、`check:rust`、`check:full`），`check:full` 恰好是全部 lane，顺序按依赖（端到端在构建之后，CI-2）。

### 5.2 版本与依赖钉死

- **工具链三点一体**：`rust-toolchain.toml` 的 `channel`（＝ MSRV）＝ CI 的 `toolchain:` 入参 ＝ 本地 `check:toolchain` 核对的实际版本。三处由 `check:gate-parity` 规则 5 对账，改一处必改另一处。MSRV 与钉版刻意重合：契约带内所有机器跑同一个 rustfmt 构建件，排版行为稳定（2026-12-27 实测：1.89/1.94 两个发行的同版本号 rustfmt、六个历史 diff 文件逐字节一致）。`rustfmt.toml` 只承担配置层（行尾），不承担版本一致。
- **依赖钉死**：前端 `bun install --frozen-lockfile`；Rust 全程 `--locked`。`Cargo.lock` 是被测内容的一部分：改 `Cargo.toml` 的提交必须带上重算的锁（维护入口 `bun run sync:lock`）。本机裸 `cargo test` 会静默重写锁，不得作为验证手段。

### 5.3 被测内容 ＝ 提交内容

- **提交必须出自门跑绿的树**：跑过的 lane 才算数，"应该绿"不算。选档见 §2，涉及原生侧的改动 `lane:native` 不可省。
- **工作区漂移会让本地绿对远端无意义**（CI-28：本机锁被静默改对、提交的是旧锁 ⇒ 三平台秒败）。冻结输入门（`check:frozen-inputs` ✓）在 `lane:native` 首位核对 `package.json` / `bun.lock` / `rust-toolchain.toml` / `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock` 与提交一致；漂移未提交就红，并把修法写进报错。

### 5.4 环境条件：先钉住，后复现

- **已识别的条件在本地钉死**：工具链版本、锁、浏览器版本、视口尺寸、判据口径。CI 与本地跑同一条 lane，条件钉死后本地绿即远端绿。
- **未识别的条件只能由 CI 首见**：每发现一轮，就把该条件钉进本地（字体、时序、平台行为），此后本地可复现。禁止以"再跑一遍碰绿"关闭。
- **重试只分类，不关闭**：CI 上 e2e 每个用例最多重试一次（本地不重试）。重试才过的记为**抖动**：`tests/e2e/flaky-reporter.ts` 把它列进 job 摘要、加一条警告注释、写进随现场上传的 `test-results/flaky.json`，不挡推送。重试仍失败才算红。同一用例第二次出现在抖动记录里，就按 §5.6 进事故档案归因；重试不关闭任何事故，只让"确实坏了"与"抖了一次"分开，免得每一次抖动都挡住推送、把红变成噪音。
- **判据契约先行**：断言口径由规格写明（例：位置恢复用"±1 行内容尺、行尺取视口顶所在行"，见 `specs/runtime-and-ui.md` §5）；用例不得比契约更严或更松。
- **OS 机械差异必须有实现层防线**：行尾（`.gitattributes` ＋ `rustfmt.toml`）、路径分隔符归一化（`isOurSourceFile` 模式：判定前 `replace(/\\/g, '/')`）、平台编译形状（工具链 `targets` ＋ `check-windows-com.ts`，skip 即红不许静默跳过）。

### 5.5 工作流安全与卫生

- 第三方 action 钉 commit SHA；唯一例外 `dtolnay/rust-toolchain`（该 action 无 tag，注释已说明）。
- **发布路径不缓存**：runner 缓存跨分支共享，tag 构建可被投毒（CI-14）。
- 每 job 显式 `timeout-minutes`；workflow 级 `concurrency` 取消过期 run。
- **runner 映像钉具体版本**（`ubuntu-24.04`、`windows-2025`、`macos-15`），不用 `-latest`：映像一升就是一次新组合（§5.6）。升级映像单独一个提交，红了原因只有它。
- 最小 `permissions`；含环境变量的步骤显式 `shell`（CI-18）。
- **e2e 失败必须留现场**：`error-context` / trace 进 artifact，每一列都一样 —— 没有现场的红不可诊断（CI-30：Linux 与 Windows 列均按平台区分 artifact 名称上传 `test-results/` 与 `playwright-report/`）。

### 5.6 CI 的角色定位

- CI 是**新组合的第一次见证**：runner 镜像更新、新增平台列、新依赖的第一次相遇，只会发生在 CI。这是结构属性，不是配置缺口；本地化的目标是把这类首见收敛为一次性事件（发现 ⇒ 钉住 ⇒ 进 §5.4）。
- **每次红必须归因到三分类之一**（见 [事故档案](ci-incidents.md) 头部）并回写：提交纪律类补防线、环境未钉类钉条件、新组合首见类进档案等下一轮钉住。关闭红的唯一方式是防线落地或条件钉死，不是重跑。
- **红不等于代码坏了，先看爆炸半径**：失败的 lane 与提交的爆炸半径不相交 ⇒ 按间歇族处理（归档、等二现），不当回归排查（实证：纯 docs 提交红 web e2e、Rust 提交红 web e2e，均与提交无关）。
- **每次推送只跑改动涉及的那几块**：`Detect changes` 以这条分支上次全绿的提交为基准算改动（`scripts/ci-changes.ts`，路径规则与推送前钩子共用 `scripts/lib/changes.ts`）：Rust 三个 job 只在原生侧有改动时跑，Linux 的 e2e 只在网页侧有改动时跑，静态与单元两档总是跑。认不出的路径、打 tag、手动触发一律全跑。
- **同树已验放行（避免同内容反复跑 CI）**：`push` 与 `pull_request` 在算出本次所需档位后，`scripts/ci-changes.ts` 核对近期 `CI` 绿 run 中是否存在与当前 `HEAD^{tree}`（仓库代码树与工作流内容）完全一致、**未跳过重 job** 且已覆盖本次所需档位的真实绿 run。命中则输出 `skip=true`，下游 5 个重 job 通过 `if` 跳过（GitHub Ruleset 将 `if` 跳过视为通过，必需检查约 15 秒变绿），消除 `push 分支 -> PR -> 合并进 main` 对同一代码树连跑多遍的重复消耗。以下情形**永不跳过**：`main` 推进导致合并树变化、前次绿 run 仅覆盖更窄档位、API 异常或查无历史、`schedule`/`workflow_dispatch`/`inputs.full`，以及 `refs/tags/`（`tauri-build.yml` 的 `quality` 发版门继续跑完整校验，含平时不跑的 Windows e2e）。
- **Windows 上的 e2e 只在全跑时跑**：每日一次（`nightly.yml`，覆盖 `main` 与 `architecture-refactor`）、打 tag 与手动触发。它测的是 Windows 上的无头 Chromium，不是产品在 Windows 上用的 WebView2，而 Windows 列的间歇红最多（CI-30、CI-32、CI-33）。定时触发只在默认分支上生效，`nightly.yml` 到了 `main` 才开始跑。

### 5.7 Barrier 契约（时间族总纲，CI-30/31/33 族纪律）

**两个时钟、缺协议**是时间族所有漏洞的本质：观察者与生产者各有一台自己的时钟（rAF 节拍、CSS 过渡引擎、React 渲染、收敛回路、轮询间隔），中间没有约定谁先谁后——两台时钟都没坏，坏的是缺协议。时间不可钉（§5.4），能钉的只有协议 ⇒⇒ 两条义务：

- **产品侧义务**：每个异步段（挂载、测量、过渡、收敛、防抖落盘）必须以**可观察的终态事实**收尾（事件、单调状态标记、代次/静默计数）。声明不出终态事实的异步段是设计缺口，不是测试问题。
- **测试侧义务**：只许等事实。判据是**谓词的单调性**——"这个真值会不会翻回假？"会翻回假就是时序，不是 barrier：

| 等级         | 形状                                                            | 合规                         |
| :----------- | :-------------------------------------------------------------- | :--------------------------- |
| 事件 barrier | `transitionend`、动作前装 `MutationObserver` 预记录首现一刻的值 | ✓                            |
| 声明的事实   | 生产者盖戳、真了恒真（如 `data-render-state="ready"`）          | ✓                            |
| 轮询发现事实 | `expect.poll` 单调谓词                                          | ✓（节奏必须显式间隔，CI-30） |
| 非单调窗口   | 谓词只在窗口内为真（leaving 在场 ~280ms 即移除，CI-33）         | ✗                            |
| 固定时长     | `waitForTimeout` 睡 N ms                                        | ✗（齿轮门只许减不许增）      |

**执行面两道**：`tests/e2e/fixtures.ts` 封死 rAF 节奏的 `waitForFunction`（无显式 `polling` 即抛错，新违规写下那一刻就本地红）；`check:probe-ratchet` 冻结固定睡眠存量（只许减不许增）。收敛类断言只打 settled 态（CI-29/31）。"时间即语义"的特性（防抖 3s、通知 10s 退场）时钟不可替代，但测试等它的**产出事实**（状态出现、元素移除），不等窗口本身。
