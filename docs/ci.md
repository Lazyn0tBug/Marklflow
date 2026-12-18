# CI

GitHub Actions 工作流：`.github/workflows/ci.yml`。

**怎么理解这类对象**（它分哪几段、每段的问题从哪来、防法与边界）⇒⇒ 见[CI 脚本的分段模型](development/ci-script-model.md) ⇒⇒ 这一页是**机制与清单**，那一页是**模型** ⇒⇒ 两页分工不同 ⇒⇒ 本页里的每一条门，都归到那一页的某一段 ⇒⇒

## 触发与检查

- 推送 main / html / typescript-strict / architecture-refactor 四个分支、所有目标分支的 Pull Request、手动 workflow_dispatch（完整的触发清单见[分段模型](development/ci-script-model.md) §3 段 0 ✓）。
- **只有 tag 会发布构建产物**：typecheck、lint、单元/契约测试、端到端测试在任何推送上都跑；生产构建（`bun run lane:build`）与产物上传只由 tag 触发。端到端测试在非 tag 时自己构建以供测试（`bun run test:e2e` 内含构建），但不发布任何产物。tag 命名沿用仓库现状（`0.9.1`、`0.9.8-pre2`，无 `v` 前缀）。
- 桌面构建（`.github/workflows/tauri-build.yml`）同样只由 tag 触发：先跑同一套门禁（复用 ci.yml），再产出 macOS/Windows/Linux 三个平台的桌面包，按提交 SHA 上传，保存14天。
- Ubuntu 24.04，Bun 1.4.2，15 分钟超时；同分支/PR 的旧运行由新运行取消。
- `bun install --frozen-lockfile`，不更新锁文件。
- **门拆成 lane，清单只有一份** ✓ ⇒⇒ 一条 lane = 一组门 ✓ ⇒⇒ **CI 的门步骤调的就是这些 lane** ✓ ⇒⇒ 工作流里没有手抄的门命令 ✓ ⇒⇒ 清单见下面"门清单只有一份"一节 ✓ ⇒⇒ 少一处 ⇒⇒ `bun run check:gate-parity` 就红 ✓。
- **格式检查是静态那一组里的一个节点** ✓ ⇒⇒ 它不是 lint 的子项 ✓ ⇒⇒ "跑了 lint"不等于"格式过了" ✓ ⇒⇒ 节点的清单由 `tests/unit/verification-gates.test.ts` 钉住 ✓。
- **引擎包独立档是静态那一组里的一个节点** ✓（`check:engine-package` ✓）⇒⇒ 引擎作为 workspace 包**离开应用编译图仍然成立**：engine 本位类型检查（`engine/tsconfig.json`，不在四个应用 project 里 ✓）+ exports 全部入口的消费方解析冒烟与门面裸导入 ✓ ⇒⇒ 包化迁移（§6.1）不是"应用构建图里恰好能跑" ✓。
- `bun run lane:static`：类型检查（`tsc --noEmit`）+ 引擎包独立档 + 格式检查 + 二十二道本地检查（源码/旧位置机制/边界/原生隔离/命令准入/词表/色板/按钮/版本/CSS 知识/版面读数/空箭头/工作流文件/**门禁对账** ✓）+ Oxlint；**不是 ESLint** ⇒⇒ 换工具要有意识地改这一行与本地脚本 ⇒⇒ 节点清单的**事实来源是 `tests/unit/verification-gates.test.ts`** ⇒⇒ 少一个节点就红 ⇒⇒⇒④
- `bun run lane:build`：使用 Bun 运行现有 Vite 构建；类型检查失败后仍收集构建结果，但整体不会变绿。
- 验证 dist/index.html、JavaScript 构建资产及清单/锁文件没有被改写。
- 全部成功才上传带提交 SHA 的 dist 产物，保存14天。

本地对应命令（仓库根目录）：

```sh
bun install --frozen-lockfile
bun run check:full   # 全面门：六条 lane，与 CI 跑的是同一套
```

## 权限和范围

Action 固定到官方仓库提交；默认只读权限，checkout 不持久化凭据；无需 Secrets。不使用 pull_request_target，不部署站点、不公开预览、不发布软件包。

**五条 job，五条都要设成必需检查** ✓（全在 `CI` 那条工作流里 ✓）⇒⇒ 哪一条不是必需的，它就随时可以被跳过 ✓ ⇒⇒ 一条会被跳过的门比没有门更糟 ✓（它给的是虚假的安全感 ✓）：

| job                   | 工作流 | 跑什么（**lane** ✓ ⇒⇒ 清单只有一份 ✓）                                       | 为什么单独一条                   |
| --------------------- | ------ | ---------------------------------------------------------------------------- | -------------------------------- |
| `Typecheck and build` | `CI`   | `lane:static` → `lane:unit` → （tag 时）`lane:build` 与产物上传 → `lane:e2e` | 前端与浏览器侧的门               |
| `Windows check`       | `CI`   | `lane:static` → `lane:unit` → `lane:e2e`（Windows）                          | 那一整条链原先只在 ubuntu 上跑过 |
| `Rust build`          | `CI`   | `lane:native`（Linux）                                                       | 原生侧在非 Windows 上也要有人编  |
| `Rust build macOS`    | `CI`   | `lane:native`（macOS）                                                       | macOS 那一列原先只在开发机上验   |
| `Windows build`       | `CI`   | `lane:native` → `lane:windows`                                               | 平台专属代码只有这条 job 编得到  |

⇒⇒ 五个 context 与 [ruleset](../.github/ruleset.json) 里那五个一一对应 ✓ ⇒⇒ 一致性由 `tests/unit/verification-gates.test.ts` 钉住 ✓ ⇒⇒ 少一条就红 ✓ ⇒⇒

测试、代码风格、浏览器、离线与打印验收**都在** `Typecheck and build` 那条 job 里 ⇒⇒ （格式 → lint → 单元/契约测试 → 端到端 → 生产构建 ✓）⇒⇒ 不另设占位步骤 ⇒⇒

可在 GitHub 分支保护中把上面那**五条** job 都配置成必需检查（一条都不能少）。远端分支保护**已设**（ruleset `CI required` ⇒⇒ 见本节"权限和范围" ✓ ⇒⇒ 定义在 [.github/ruleset.json](../.github/ruleset.json) ✓ ⇒⇒ 与那四个 context 一一对应 ✓ ⇒⇒ 一致性由 `tests/unit/verification-gates.test.ts` 钉住 ✓ ⇒⇒ 少一条就红 ✓ ⇒⇒）。

## 版本与发版

**版本号在四处** ⇒⇒ 四处必须相等 ⇒⇒ 有一道门管这件事 ⇒⇒ [scripts/check-version.ts](../scripts/check-version.ts)（`bun run check:version`，在 `lint` 那条链里 ⇒⇒ 本地与 CI 同一档 ✓）：

| 地方                        | 它决定什么                                                                |
| --------------------------- | ------------------------------------------------------------------------- |
| `package.json`              | 前端侧与工具看到的版本                                                    |
| `src-tauri/Cargo.toml`      | 原生 crate 的版本                                                         |
| `src-tauri/tauri.conf.json` | **应用自报的版本** ⇒⇒ 装机后"关于"里那个                                  |
| `src-tauri/Cargo.lock` 根包 | 锁文件里的根包版本 ⇒⇒ `cargo --locked` 会因它对不上而拒绝 ⇒⇒ 顺带被守着 ✓ |

⇒⇒ 少改一处 ⇒⇒ 应用自报一个版本、产物名带另一个 ⇒⇒ 而那两样是**各自**从不同地方取的 ⇒⇒ 门在这里红 ✓。

**门还查两条**：

- **MSI 的预约束** ✓ ⇒⇒ Windows Installer 的 `ProductVersion` 是四段数字 ⇒⇒ tauri 把**预发布号塞进第四段** ⇒⇒ 所以预发布标识必须是**纯数字且 ≤ 65535** ⇒⇒ `0.9.9-pre1` 打不出 MSI ✓ ⇒⇒ `0.9.9-1` 可以 ✓ ⇒⇒ 这条在**推 tag 之前**就能看出来 ✓ ⇒⇒ 不用等三个平台的 runner 跑完才发现 ✓（那次撞上的经过见[故障档案](ci-incidents.md) CI-17 ✓）。
- **CHANGELOG 要有当前版本那一节** ✓ ⇒⇒ "记了产品变更"不能靠自觉 ✓。

**发版要做的事**（顺序就是依赖关系）：

1. **四处版本一起改** ⇒⇒ 同一个版本号 ✓ ⇒⇒ 改完跑一次 `cargo check --offline` 让锁文件跟上 ✓（`cargo --locked` 会替你拦一次 ✓）。
2. **CHANGELOG 加一节** `## [x.y.z] - 日期` ⇒⇒ 内容写**这次做了什么** ⇒⇒ 底下补一行 compare 链接 ✓ ⇒⇒ 门会查这两样 ✓。
3. **跑本地档** ⇒⇒ `bun run check` ✓ ⇒⇒ 含那条版本门 ✓。
4. **推分支** ⇒⇒ 等 CI 绿 ✓ ⇒⇒ 再打 tag ✓ ⇒⇒ tag 打在**绿的那一个 commit** 上 ✓。
5. **打 tag 并推** ⇒⇒ `git tag -a <版本> -m "<一句话>"` ⇒⇒ 命名沿用仓库现状（裸版本号 ✓，无 `v` 前缀 ✓）⇒⇒ 推上去 ⇒⇒ tag 会触发构建与产物上传（**不发 Release** ✓）。

**tag 触发的是什么、不是什么**（别把两件事混了）：

| 是                                                                       | 不是                                                             |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `CI`（typecheck/格式/lint/单测/e2e）+ 生产构建产物                       | GitHub Release（tauri-action 不带 release 入参 ✓）               |
| `Build Tauri Desktop`：macOS dmg / Linux deb+appimage / Windows msi+nsis | 分发与安装包签名                                                 |
| 产物按提交 SHA 归档、保存 14 天                                          | 许可清单与校验值（设计文档的发布内容要求 ✓ ⇒⇒ 不在这条路径上 ✓） |

⇒⇒ 所以"打了 tag"**不等于**"发布了" ⇒⇒ 两者在 CHANGELOG 与 README 里都别混着说 ✓。

## html 分支增加的门禁

已加入Vitest契约/单元与Playwright生产构建测试，main/html推送或PR触发；CI安装独立Chromium，验证语义/负例、容器响应、图表/资源离线与源载荷往返、长文自动分页和DOCX静态化提示/媒体结构、打印资源就绪及失败路径。浏览器证据保存14天。前述“没有测试”为初始CI历史，现以本节/工作流为准，不宣称已配置ESLint或全浏览器/系统打印验收。

本地：bun run test:unit；bun run --bun playwright install chromium；bun run test:e2e。未推送，不存在本分支远端CI通过结论。

### 端到端测试的构建新鲜度闸门

端到端套件跑的是 `dist/` 里的生产构建，不是源码。构建比源码旧时，套件会测到上一版代码却按当前版汇报，因此闸门在构建过期时直接拒绝启动：

- `bun run test:e2e` = `bun run build && playwright test`，先构建再跑测试（**构建走 bun 运行时** ✓ ⇒⇒ 本地与 CI 同一档 ✓）；
- `playwright.config.ts` 的 `globalSetup` 指向 `scripts/check-fresh-build.ts`，直接跑 `playwright test` 同样会被拦下；
- `bun run check:build-fresh` 可单独校验；比较 `dist/` 与 `src/`、`index.html`、`vite.config.ts`、`bun.lock` 的最新修改时间。

闸门本身由 `tests/unit/build-freshness.test.ts` 覆盖（构造新旧两种时间戳，断言过期与缺失时报错、新鲜时放行，并断言上面两处接线仍在）。

### 按改动范围跑子集

不必每次跑全量。脚本参数会追加到命令末尾，因此按文件指定子集即可：

```sh
bun run test:unit tests/unit/foo.test.ts      # 单个单元/契约文件
bun run test:e2e tests/e2e/foo.spec.ts        # 单个端到端规格（仍会先构建）
bun run test:unit:changed                      # vitest --changed：受改动影响的用例
```

实测说明：`vitest run --changed` 在本仓库模块图较密，选中面偏大（接近全量），要精确到文件时用显式路径；`--related`（Jest 的按依赖筛选）在本仓库的 Vitest 5.0.5 中不存在。

已知存在缺陷、暂不阻塞信号的用例用 `test.fixme()` 标注，并登记在 [已知失败](contracts/known-failures.md)；报告里它们显示为 fixme 而非失败。

R0–R4审查后，本地样例为37项单元/契约及19项Chromium测试，覆盖SVG资源/公式隔离、DOCX文本/编号/锚点、分页外壳隔离与容器、七种显隐组合、设置对话框、草稿恢复及双向同步。数量为本次快照，以实际测试收集为准。运行环境JSON与长表格/代码的独立HTML/PDF也进入test-results证据目录；CI既有上传覆盖这些文件。远端尚未执行本分支。

## 原生侧（Rust）的门

原生侧的 crate 是 `src-tauri/`，它的门在**三条** job 上：

- **`Rust build`（Linux）**：`bun run lane:native` → 工具链核对 → 格式 → 两种 feature 形状的 clippy 与测试。
  **两种 feature 形状都要过** ✓ ⇒⇒ `pdf-probe` 默认关闭 ⇒⇒ 默认构建编不到它 ⇒⇒ 没人编的 feature 会静悄悄腐烂 ✓。
  这条 job 存在的理由：原生侧原先只有 Windows 那一条 job 碰过 ⇒⇒ Linux 上从来没有编过这个 crate（见[故障档案](ci-incidents.md) CI-8）。
- **`Rust build macOS`（macOS）**：同一条 lane ⇒⇒ **macOS 那一列原先只在开发机上验** ⇒⇒ 这一条补上它 ✓（见[分段模型](development/ci-script-model.md) §3 段 2 的矩阵覆盖清单 ✓）。
- **`Windows check`（Windows）**：`bun run lane:static` → `bun run lane:unit` → `bun run lane:e2e` ✓ ⇒⇒ **那一整条链原先只在 ubuntu 上跑过** ✓ ⇒⇒ 只在 macOS/Linux 上能过的门在发布目标上没人知道 ✓ ⇒⇒ 这一条补上它 ✓（见[操作系统兼容审计](reviews/os-compatibility-audit-2026-12-14.md) ✓）
- **`Windows build`（Windows）**：`bun run lane:native`（工具链核对 ✓ 格式 ✓ 两种 feature 形状的 clippy 与测试 ✓）→ `bun run lane:windows`（Windows 专属那一段的交叉检查 ✓）✓ ⇒⇒ 此前只 lint 不测 ⇒⇒ 原生那些测试在任何 runner 上都没执行过 ✓

**工具链钉在 1.94.0** ✓：三条 job 都用 `dtolnay/rust-toolchain` 显式装同一个版本 ✓，与仓库根的 `rust-toolchain.toml` 一致 ⇒⇒ 改一处就要改另一处（由 `tests/unit/verification-gates.test.ts` 钉住）✓。lint 集合跟着编译器走 ⇒⇒ 本地与 CI 不是同一个版本时，两边查的不是同一件事 ⇒⇒ 本地那道门是 `bun run check:toolchain` ✓。

本地对应命令：`bun run check:rust`（= `lane:native` + `lane:windows`）。约 15 秒。

## 门清单只有一份（lane 与对账门）

**门拆成 lane** ✓ ⇒⇒ 一条 lane = 一组门 ✓ ⇒⇒ **同一组门在每个平台上跑的是同一道** ✓。

| lane           | 是什么                                                | 在哪些平台被 CI 调到     |
| -------------- | ----------------------------------------------------- | ------------------------ |
| `lane:static`  | typecheck ✓ 引擎包独立档 ✓ format:check ✓ lint        | ubuntu ✓ windows         |
| `lane:unit`    | 单元与契约测试                                        | ubuntu ✓ windows         |
| `lane:build`   | 生产构建（**发布产物**只有 ubuntu 那条路上有 ✓）      | ubuntu                   |
| `lane:e2e`     | 生产构建 + 全量端到端                                 | ubuntu ✓ windows         |
| `lane:native`  | 工具链核对 ✓ 格式 ✓ 两种 feature 形状的 clippy 与测试 | ubuntu ✓ macos ✓ windows |
| `lane:windows` | Windows 专属那半边的交叉编译检查                      | windows                  |

- **全面门** ✓ ⇒⇒ `bun run check:full` ⇒⇒ 依次跑那六条 lane ✓ ⇒⇒ **它就是 CI 跑的那一套** ✓ ⇒⇒ 本地绿了 CI 才可能绿 ✓。
- **快车道** ✓ ⇒⇒ `bun run check:sync` ⇒⇒ 静态 ✓ 单元 ✓ 构建 ✓ ⇒⇒ **它是全面门的子集** ✓ ⇒⇒ 编辑期用 ✓ ⇒⇒ **别把它的绿当"验过了"** ✓（见[故障档案](ci-incidents.md) CI-27 ✓）。
- **日常档** ✓ ⇒⇒ `bun run check` ⇒⇒ 静态 ✓ 单元 ✓ 构建 ✓。

**CI 的门步骤调的就是这些 lane** ✓ ⇒⇒ 工作流里**没有手抄的门命令** ✓ ⇒⇒ 清单只有一份 ✓。

**对账门** ✓ ⇒⇒ `bun run check:gate-parity` ⇒⇒ 它在 `lint` 链里 ⇒⇒ 提交前就会跑到 ✓ ⇒⇒ 四条规则：

1. **每条 lane 在它该跑的那些平台上被 CI 调到** ✓ ⇒⇒ 某平台少一道 ⇒⇒ 红 ✓。
2. **CI 里每个门步骤都是某条 lane** ✓ ⇒⇒ 手抄的 `cargo test` ✓、`playwright test` ✓ 也会红 ✓。
3. **聚合器恰好是那些 lane** ✓ ⇒⇒ 漏一条 ⇒⇒ 全面门就不全面 ⇒⇒ 红 ✓。
4. **快车道是全面门的子集** ✓ ⇒⇒ "子集冒充整档"被挡住 ✓。

它自己也有用例（`tests/unit/gate-parity.test.ts` ✓）：喂它三份假清单（CI 少调一条 ✓、CI 手抄一道 ✓、聚合器漏一条 ✓）⇒⇒ 三种漂移都必须红 ✓ ⇒⇒ **否则它就是个恒绿的门** ✓。

## 工作流自身的检查（CI 上一道 + 本地一道）

工作流文件决定"什么会被执行、什么被发布"，它们自己也要有人看 ⇒⇒

**CI 上那道** ✓ ⇒⇒ `bun run check:workflow-gates` ⇒⇒ 它在 `lint` 链里 ⇒⇒ **CI 的 `Lint` 步骤会跑它** ✓
⇒⇒ **它只查文件里的字面量**（action 钉没钉 SHA、setup-bun 关没关缓存、用了 `$VAR` 的步骤声明没声明 `shell`、`run:` 里有没有直接展开模板、`permissions` 声明没声明且是不是只读、job 有没有放大权限、job 引用别的工作流钉没钉）⇒⇒
⇒⇒ **零网络** ⇒⇒ 本地与 CI 是同一道门 ✓

**本地那道** ✓ ⇒⇒ actionlint（语法、表达式类型、`needs`、runner 标签、action 入参）⇒⇒
⇒⇒ **它要装二进制** ⇒⇒ CI 里装不得 ⇒⇒ 查不动的那些留在本地 ⇒⇒

**为什么第一版没有 CI 门** ✓ ⇒⇒ 那道门（actionlint + zizmor）**依赖在线服务** ⇒⇒ zizmor 的在线审计要打 GitHub API ⇒⇒ actionlint 的发布件要在运行时下载 ⇒⇒ **网络一抖，这道门就跑不了** ⇒⇒ 而一道"有时跑不了"的门比没有门更糟（它给的是虚假的安全感 ⇒⇒）⇒⇒
⇒⇒ **所以 2026-12-11 补的是"不依赖在线服务的那一半"** ⇒⇒ 边界画在"文件里能读出来的" ⇒⇒ 剩下的那一半仍是本地 ⇒⇒ 详见[故障档案](ci-incidents.md) 的 CI-14 ✓
⇒⇒ **工作流文件改完，本地跑一遍 actionlint** ✓ ⇒⇒ 工具见[工作流自身的门：怎么用](development/workflow-lint.md) ✓

## 普通 HTTP 兼容性回归（0.9.1 之后）

新增浏览器测试使用普通 HTTP 来源，断言 isSecureContext=false 且 randomUUID/subtle 缺失，再验证预览、公式与图片导出、SHA-256 校验和源文档重导入。随机标识优先 randomUUID，回退到 getRandomValues；资产摘要优先原生 SHA-256，回退到动态加载的 hash.js。单元测试覆盖 SHA-256 分块和填充边界以及随机数能力缺失的明确失败，不使用弱随机数代替。历史 R0–R4 验证记录保持原样；本次运行结果以当前 CI 为准。

## TypeScript 严格化分支门禁

当前 typecheck 独立执行 tsc --noEmit（strict=true，allowJs=false），检查 src、tests 以及 Vite/Vitest/Playwright 配置；public/vendor 保留第三方发布产物，不纳入应用源码类型检查。lint 改为 Oxlint 1.89.0，检查显式 any、无说明的类型忽略及基础控制流可靠性，不宣称全套风格/类型感知 lint。check 顺序为 typecheck、lint、单元测试、生产构建；CI 独立执行各项。之前章节中的 lint=tsc 为历史配置。

严格化审查R1进一步增加第一方JS拒绝策略（src/tests/scripts及根工具配置；不处理vendor），纳入lint；tsc检查源码/测试/脚本与ts/mts/cts工具配置，编译专用负契约防止严格选项被误关。Oxlint扫描仓库并排除vendor/生成物。typescript-strict推送也已配置触发，但本地审查期间不推送。

本地严格化完整审查最终快照为76单元/契约、22 Chromium，运行环境及边界见 [审查报告](reviews/typescript-strict-review-2026-10-25.md)。编译专用负契约位于tests/types，不由Vitest执行，而由typecheck覆盖；正常检查通过，放宽关键严格选项应因未使用expect-error而失败。未推送，因此远端CI仍未执行。
