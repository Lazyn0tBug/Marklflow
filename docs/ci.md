# CI 与本地验证说明

仓库的本地验证脚本与 GitHub Actions 工作流（`.github/workflows/ci.yml`）共享同一套 lane 定义，并由 `scripts/check-gate-parity.ts` 与 `scripts/check-workflow-gates.ts` 保持同步。

> **基本约定**：本地一律通过 `package.json` 中的 `bun run ...` 脚本运行检查，不要手拼零散的 `tsc` / `vitest` / `playwright` 命令，避免漏掉多套 tsconfig 或静态门禁。

---

## 1. 六条标准 Lane

| Lane           | 脚本命令               | 覆盖内容                                                                                                        |
| -------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `lane:static`  | `bun run lane:static`  | 4 套 TS 项目类型检查（app / worker / tools / integration）+ 引擎包独立检查 + oxfmt + 21 项静态门禁 + oxlint     |
| `lane:unit`    | `bun run lane:unit`    | Vitest 单元测试套件                                                                                             |
| `lane:build`   | `bun run lane:build`   | Vite 生产构建                                                                                                   |
| `lane:e2e`     | `bun run lane:e2e`     | 生产构建 + Playwright Chromium 端到端测试                                                                       |
| `lane:native`  | `bun run lane:native`  | Rust toolchain 校验 + `cargo fmt --check` + `cargo test`（默认与 `--all-features`）+ `cargo clippy -D warnings` |
| `lane:windows` | `bun run lane:windows` | Windows COM / 静默打印静态约束检查                                                                              |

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

---

## 3. 主要静态门禁一览

`bun run lint` 包含的关键守护脚本（均位于 `scripts/`）：

- **架构与边界**：`check:boundaries`（模块分层依赖）、`check:native`（Tauri 宿主隔离）、`check:layout-readings`（版面读数端口边界）、`check:engine-package`（`@marklflow/engine` 独立编译）。
- **TS ↔ Rust 一致性**：`check:commands`（受守卫原生命令清单）、`check:vocabulary`（消息与产物词表）、`check:native-failures`（原生失败码覆盖）、`check:export-artifacts`（导出格式与 `INV-ART-*` 规格）。
- **规格与 UI 质量**：`check:contracts`（`docs/specs/invariants.md` 中全部 `INV-*` 挂接校验）、`check:notify-surface`（可行动通知文案）、`check:palette`（界面色板零硬编码）、`check:buttons`（按钮规范）。
- **工程与发版**：`check:version`（`package.json` / `Cargo.toml` / `tauri.conf.json` / `CHANGELOG.md` 四处版本一致）、`check:workflow-gates` 与 `check:gate-parity`（CI 工作流语法、6 条 lane 对账、各工作流 `toolchain:` 与 `rust-toolchain.toml` 的钉版一致）。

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

- **门只有一份清单**：lane 定义在 `package.json`，CI 步骤只能调 lane；在工作流里手抄门命令（`cargo test`、`playwright test` 等）即漂移（`check:gate-parity` 规则 2）。
- **平台是清单的一部分**：每条 lane 声明它该跑的平台；少一列即红（规则 1）。发布目标上必须有人证的门（`lane:e2e`、`lane:static` 等）不得只在一列跑。
- **聚合器恰好是全部 lane，快车道 ⊆ 全面门**（规则 3、4）。

### 5.2 版本与依赖钉死

- **工具链三点一体**：`rust-toolchain.toml` 的 `channel`（＝ MSRV）＝ CI 的 `toolchain:` 入参 ＝ 本地 `check:toolchain` 核对的实际版本。三处由 `check:gate-parity` 规则 5 对账，改一处必改另一处。MSRV 与钉版刻意重合：契约带内所有机器跑同一个 rustfmt 构建件，排版行为稳定（2026-12-27 实测：1.89/1.94 两个发行的同版本号 rustfmt、六个历史 diff 文件逐字节一致）。`rustfmt.toml` 只承担配置层（行尾），不承担版本一致。
- **依赖钉死**：前端 `bun install --frozen-lockfile`；Rust 全程 `--locked`。`Cargo.lock` 是被测内容的一部分：改 `Cargo.toml` 的提交必须带上重算的锁（维护入口 `bun run sync:lock`）。本机裸 `cargo test` 会静默重写锁，不得作为验证手段。

### 5.3 被测内容 ＝ 提交内容

- **提交必须出自门跑绿的树**：跑过的 lane 才算数，"应该绿"不算。选档见 §2，涉及原生侧的改动 `lane:native` 不可省。
- **工作区漂移会让本地绿对远端无意义**（CI-28：本机锁被静默改对、提交的是旧锁 ⇒ 三平台秒败）。冻结输入门（`check:frozen-inputs` ✓）在 `lane:native` 首位核对 `package.json` / `bun.lock` / `rust-toolchain.toml` / `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock` 与提交一致；漂移未提交就红，并把修法写进报错。

### 5.4 环境条件：先钉住，后复现

- **已识别的条件在本地钉死**：工具链版本、锁、浏览器版本、视口尺寸、判据口径。CI 与本地跑同一条 lane，条件钉死后本地绿即远端绿。
- **未识别的条件只能由 CI 首见**：每发现一轮，就把该条件钉进本地（字体、时序、平台行为），此后本地可复现。禁止以"再跑一遍碰绿"关闭。
- **判据契约先行**：断言口径由规格写明（例：位置恢复用"±1 行内容尺、行尺取视口顶所在行"，见 `specs/runtime-and-ui.md` §5）；用例不得比契约更严或更松。
- **OS 机械差异必须有实现层防线**：行尾（`.gitattributes` ＋ `rustfmt.toml`）、路径分隔符归一化（`isOurSourceFile` 模式：判定前 `replace(/\\/g, '/')`）、平台编译形状（工具链 `targets` ＋ `check-windows-com.ts`，skip 即红不许静默跳过）。

### 5.5 工作流安全与卫生

- 第三方 action 钉 commit SHA；唯一例外 `dtolnay/rust-toolchain`（该 action 无 tag，注释已说明）。
- **发布路径不缓存**：runner 缓存跨分支共享，tag 构建可被投毒（CI-14）。
- 每 job 显式 `timeout-minutes`；workflow 级 `concurrency` 取消过期 run。
- 最小 `permissions`；含环境变量的步骤显式 `shell`（CI-18）。
- **e2e 失败必须留现场**：`error-context` / trace 进 artifact，每一列都一样 —— 没有现场的红不可诊断（CI-30：Linux 与 Windows 列均按平台区分 artifact 名称上传 `test-results/` 与 `playwright-report/`）。

### 5.6 CI 的角色定位

- CI 是**新组合的第一次见证**：runner 镜像更新、新增平台列、新依赖的第一次相遇，只会发生在 CI。这是结构属性，不是配置缺口；本地化的目标是把这类首见收敛为一次性事件（发现 ⇒ 钉住 ⇒ 进 §5.4）。
- **每次红必须归因到三分类之一**（见 [事故档案](ci-incidents.md) 头部）并回写：提交纪律类补防线、环境未钉类钉条件、新组合首见类进档案等下一轮钉住。关闭红的唯一方式是防线落地或条件钉死，不是重跑。
- **红不等于代码坏了，先看爆炸半径**：失败的 lane 与提交的爆炸半径不相交 ⇒ 按间歇族处理（归档、等二现），不当回归排查（实证：纯 docs 提交红 web e2e、Rust 提交红 web e2e，均与提交无关）。

### 5.7 测试探针的确定性（CI-30/31/33 族纪律）

探针也是代码 ⇒⇒ 与产品代码同一纪律：**不得与真实时间窗竞速**。本地的机器快，竞速恒赢 ⇒⇒ 只有 CI 的慢机器会输 ⇒⇒ 这类缺陷本地看不见、CI 间歇显形。三条硬规则：

1. **断言读记录，不读现场**：要读"某个状态出现那一刻"的值（如过渡中的样式），在动作**之前**装 `MutationObserver`（或把动作与读数放进同一次 `page.evaluate`）把值**预记录**下来，断言读记录。记录一旦写入恒在 ⇒⇒ 谓词不会过期。
2. **谓词不得有"过期"形状**：轮询谓词若只在目标元素在场时返回真值、元素移除后恒为 falsy 且无恢复路径，就是洞——轮询间隔一旦被负载拉过真值窗口，必然等满超时。退场窗口 ~280ms、轮询 100ms ⇒⇒ 一次 >280ms 的评估间隔即触发（CI-33）。
3. **收敛类断言只打 settled 态**：产品里有收敛回路（落位、同步）时，断言落点必须是收敛完成的稳态，不打收敛中的中间态（CI-29/31）。

**时间不可钉**：§5.4 能钉版本、输入与平台清单，但 runner 的负载与时钟钉不住 ⇒⇒ 探针纪律是这一维度上唯一的防线；违者按事故档案逐族烧掉。
