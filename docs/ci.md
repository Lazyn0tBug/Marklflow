# CI

GitHub Actions 工作流：`.github/workflows/ci.yml`。

**怎么理解这类对象**（它分哪几段、每段的问题从哪来、防法与边界）⇒ ⇒ 见[CI 脚本的分段模型](development/ci-script-model.md) ⇒ ⇒ 这一页是**机制与清单**，那一页是**模型** ⇒ ⇒ 两页分工不同 ⇒ ⇒ ⇒⇒ 本页里的每一条门，都归到那一页的某一段 ⇒ ⇒ ⇒⇒

## 触发与检查

- 推送 main、所有目标分支的 Pull Request、手动 workflow_dispatch。
- **只有 tag 会发布构建产物**：typecheck、lint、单元/契约测试、端到端测试在任何推送上都跑；生产构建（`vite build`）与产物上传只由 tag 触发。端到端测试在非 tag 时自己构建以供测试（`bun run test:e2e` 内含构建），但不发布任何产物。tag 命名沿用仓库现状（`0.9.1`、`0.9.8-pre2`，无 `v` 前缀）。
- 桌面构建（`.github/workflows/tauri-build.yml`）同样只由 tag 触发：先跑同一套门禁（复用 ci.yml），再产出 macOS/Windows/Linux 三个平台的桌面包，按提交 SHA 上传，保存14天。
- Ubuntu 24.04，Bun 1.4.2，15 分钟超时；同分支/PR 的旧运行由新运行取消。
- `bun install --frozen-lockfile`，不更新锁文件。
- **格式检查是这一档的一个节点** ✓ ⇒ ⇒ 它不是 lint 的子项 ✓ ⇒ ⇒ CI 与本地日常档跑的是同一串节点（typecheck → format:check → lint → 单元/契约测试 → 构建）✓ ⇒ ⇒ 这串清单由 `tests/unit/verification-gates.test.ts` 钉住 ✓ ⇒ ⇒ CI 少一个节点 ⇒ ⇒ 那条测试就红 ✓。
- `bun run --bun lint`：目前实际为 `tsc --noEmit`，不是 ESLint。
- `bun run --bun build`：使用 Bun 运行现有 Vite 构建；类型检查失败后仍收集构建结果，但整体不会变绿。
- 验证 dist/index.html、JavaScript 构建资产及清单/锁文件没有被改写。
- 全部成功才上传带提交 SHA 的 dist 产物，保存14天。

本地对应命令（仓库根目录）：

```sh
bun install --frozen-lockfile
bun run --bun lint
bun run --bun build
```

## 权限和范围

Action 固定到官方仓库提交；默认只读权限，checkout 不持久化凭据；无需 Secrets。不使用 pull_request_target，不部署站点、不公开预览、不发布软件包。

**五条 job，五条都要设成必需检查** ✓（`CI` 三条 ✓ + `CI lint` 两条 ✓）⇒ ⇒ ⇒ ⇒ 哪一条不是必需的，它就随时可以被跳过 ✓ ⇒ ⇒ 一条会被跳过的门比没有门更糟 ✓（它给的是虚假的安全感 ✓）：

| job                   | 工作流    | 跑什么                                                                                  | 为什么单独一条                  |
| --------------------- | --------- | --------------------------------------------------------------------------------------- | ------------------------------- |
| `Typecheck and build` | `CI`      | typecheck → format:check → lint → 单元/契约测试 → （tag 时）生产构建与产物上传 → 端到端 | 前端与浏览器侧的门              |
| `Rust build`          | `CI`      | 格式 → 两种 feature 形状的 clippy 与测试（Linux）                                       | 原生侧在非 Windows 上也要有人编 |
| `Windows build`       | `CI`      | Windows 专属那一段的交叉检查 → 默认构建的 clippy                                        | 平台专属代码只有这条 job 编得到 |
| `Workflow syntax`     | `CI lint` | actionlint：语法、表达式类型、`needs`、runner 标签、action 入参（顺带 shellcheck）      | 工作流文件自己的门              |
| `Workflow security`   | `CI lint` | zizmor：模板注入、危险触发器、权限过大、版本没钉住、镜像没钉 digest                     | 工作流文件自己的门              |

工作流文件自己另有一条工作流查（见下文"工作流自身的门"）⇒ ⇒ **它那两条也是必需检查** ✓ ⇒⇒ 五个 context 与 [ruleset](../.github/ruleset.json) 里那五个一一对应 ✓ ⇒⇒ 一致性由 `tests/unit/verification-gates.test.ts` 钉住 ✓ ⇒⇒ 少一条就红 ✓ ⇒⇒ ⇒⇒

当前仓库没有测试脚本/测试文件，也没有 ESLint/格式检查配置，因此本工作流不宣称覆盖测试、代码风格、浏览器、离线或打印验收。接入相应工具后再增加独立检查，不使用“没有测试也通过”的占位步骤。依赖、源码及已有 lint 脚本保持原样。

可在 GitHub 分支保护中把上面那五条 job 都配置成必需检查（一条都不能少）。远端分支保护**已设**（ruleset `CI required` ⇒ ⇒ 见下文"分支保护"节 ✓）。

## 版本与发版

**版本号在四处** ⇒ ⇒ 四处必须相等 ⇒ ⇒ 有一道门管这件事 ⇒ ⇒ [scripts/check-version.ts](../scripts/check-version.ts)（`bun run check:version`，在 `lint` 那条链里 ⇒ ⇒ 本地与 CI 同一档 ✓）：

| 地方                        | 它决定什么                                                                     |
| --------------------------- | ------------------------------------------------------------------------------ |
| `package.json`              | 前端侧与工具看到的版本                                                         |
| `src-tauri/Cargo.toml`      | 原生 crate 的版本                                                              |
| `src-tauri/tauri.conf.json` | **应用自报的版本** ⇒ ⇒ 装机后"关于"里那个                                      |
| `src-tauri/Cargo.lock` 根包 | 锁文件里的根包版本 ⇒ ⇒ `cargo --locked` 会因它对不上而拒绝 ⇒ ⇒ ⇒⇒ 顺带被守着 ✓ |

⇒ ⇒ 少改一处 ⇒ ⇒ 应用自报一个版本、产物名带另一个 ⇒ ⇒ 而那两样是**各自**从不同地方取的 ⇒ ⇒ ⇒⇒ 门在这里红 ✓。

**门还查两条**：

- **MSI 的预约束** ✓ ⇒ ⇒ Windows Installer 的 `ProductVersion` 是四段数字 ⇒ ⇒ tauri 把**预发布号塞进第四段** ⇒ ⇒ 所以预发布标识必须是**纯数字且 ≤ 65535** ⇒ ⇒ ⇒⇒ `0.9.9-pre1` 打不出 MSI ✓ ⇒ ⇒ `0.9.9-1` 可以 ✓ ⇒ ⇒ ⇒⇒ 这条在**推 tag 之前**就能看出来 ✓ ⇒ ⇒ 不用等三个平台的 runner 跑完才发现 ✓（那次撞上的经过见[故障档案](ci-incidents.md) CI-17 ✓）。
- **CHANGELOG 要有当前版本那一节** ✓ ⇒ ⇒ "记了产品变更"不能靠自觉 ✓。

**发版要做的事**（顺序就是依赖关系）：

1. **四处版本一起改** ⇒ ⇒ 同一个版本号 ✓ ⇒ ⇒ 改完跑一次 `cargo check --offline` 让锁文件跟上 ✓（`cargo --locked` 会替你拦一次 ✓）。
2. **CHANGELOG 加一节** `## [x.y.z] - 日期` ⇒ ⇒ 内容写**这次做了什么** ⇒ ⇒ 底下补一行 compare 链接 ✓ ⇒ ⇒ 门会查这两样 ✓。
3. **跑本地档** ⇒ ⇒ `bun run check` ✓ ⇒ ⇒ 含那条版本门 ✓。
4. **推分支** ⇒ ⇒ 等 CI 绿 ✓ ⇒ ⇒ 再打 tag ✓ ⇒ ⇒ tag 打在**绿的那一个 commit** 上 ✓。
5. **打 tag 并推** ⇒ ⇒ `git tag -a <版本> -m "<一句话>"` ⇒ ⇒ 命名沿用仓库现状（裸版本号 ✓，无 `v` 前缀 ✓）⇒ ⇒ 推上去 ⇒ ⇒ ⇒⇒ tag 会触发构建与产物上传（**不发 Release** ✓）。

**tag 触发的是什么、不是什么**（别把两件事混了）：

| 是                                                                       | 不是                                                              |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `CI`（typecheck/格式/lint/单测/e2e）+ 生产构建产物                       | GitHub Release（tauri-action 不带 release 入参 ✓）                |
| `Build Tauri Desktop`：macOS dmg / Linux deb+appimage / Windows msi+nsis | 分发与安装包签名                                                  |
| 产物按提交 SHA 归档、保存 14 天                                          | 许可清单与校验值（设计文档的发布内容要求 ✓ ⇒ ⇒ 不在这条路径上 ✓） |

⇒ ⇒ ⇒⇒ 所以"打了 tag"**不等于**"发布了" ⇒ ⇒ ⇒⇒ 两者在 CHANGELOG 与 README 里都别混着说 ✓。

## html 分支增加的门禁

已加入Vitest契约/单元与Playwright生产构建测试，main/html推送或PR触发；CI安装独立Chromium，验证语义/负例、容器响应、图表/资源离线与源载荷往返、长文自动分页和DOCX静态化提示/媒体结构、打印资源就绪及失败路径。浏览器证据保存14天。前述“没有测试”为初始CI历史，现以本节/工作流为准，不宣称已配置ESLint或全浏览器/系统打印验收。

本地：bun run test:unit；bun run --bun playwright install chromium；bun run test:e2e。未推送，不存在本分支远端CI通过结论。

### 端到端测试的构建新鲜度闸门

端到端套件跑的是 `dist/` 里的生产构建，不是源码。构建比源码旧时，套件会测到上一版代码却按当前版汇报，因此闸门在构建过期时直接拒绝启动：

- `bun run test:e2e` = `bun run --bun build && playwright test`，先构建再跑测试；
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

原生侧的 crate 是 `src-tauri/`，它的门在两条 job 上：

- **`Rust build`（Linux）**：格式（`cargo fmt --check`）→ 默认构建的 clippy → `--all-features` 的 clippy → 默认构建的测试 → `--all-features` 的测试。
  **两种 feature 形状都要过** ✓ ⇒ ⇒ `pdf-probe` 默认关闭 ⇒ ⇒ 默认构建编不到它 ⇒ ⇒ 没人编的 feature 会静悄悄腐烂 ✓。
  这条 job 存在的理由：原生侧原先只有 Windows 那一条 job 碰过 ⇒ ⇒ Linux 上从来没有编过这个 crate（见[故障档案](ci-incidents.md) CI-8）。
- **`Windows build`（Windows）**：Windows 专属那一段的交叉检查（`bun scripts/check-windows-com.ts`）→ 默认构建的 `cargo clippy`。

**工具链钉在 1.94.0** ✓：两条 job 都用 `dtolnay/rust-toolchain` 显式装同一个版本 ✓，与仓库根的 `rust-toolchain.toml` 一致 ⇒ ⇒ 改一处就要改另一处（由 `tests/unit/verification-gates.test.ts` 钉住）✓。lint 集合跟着编译器走 ⇒ ⇒ 本地与 CI 不是同一个版本时，两边查的不是同一件事 ⇒ ⇒ 本地那道门是 `bun run check:toolchain` ✓。

本地对应命令：`bun run check:rust`（工具链核对 → 格式 → 两种 feature 形状的测试与 lint）。约 15 秒。

## 工作流自身的门

工作流文件决定“什么会被执行、什么被发布”，它们自己也要有人看 ⇒ ⇒ 单独一条工作流（`.github/workflows/ci-lint.yml`）查它们：

| 工具              | 查什么                                                                                               | 为什么是它                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| actionlint 1.7.12 | 语法、表达式类型、`needs` 依赖、runner 标签、action 入参；它会顺带用 shellcheck 查 `run:` 里的 shell | 这些错了 GitHub 要到跑的时候才报 ⇒ ⇒ 那时候已经晚了   |
| zizmor v0.9.2     | 模板注入、危险的触发器、权限过大、版本没钉住、镜像没钉 digest                                        | 这些是“能被人利用的形状” ⇒ ⇒ 静态查一遍比出事再查便宜 |

**两条都钉住版本**：actionlint 直接取发布件并核对 SHA256（**不用 Docker** ⇒ ⇒ 不依赖镜像 tag ⇒ ⇒ 钉的是字节）；zizmor 的 action 钉在 commit 上。zizmor 的 **persona 是 pedantic** ⇒ ⇒ 与本地那一条一致 ⇒ ⇒ 两边看的必须是同一批 finding。

**怎么用、哪些坑**：见[工作流自身的门：怎么用](development/workflow-lint.md)（本地怎么跑、忽略注释必须同行、版本与校验和怎么升、缓存为什么不能留）。

**这一轮修掉的（见[故障档案](ci-incidents.md) CI-14）**：三处 setup-bun 开了缓存 ⇒ ⇒ runner 缓存跨分支共享 ⇒ ⇒ 一次投毒能让后面的构建拿到被换过的 bun ⇒ ⇒ tag 构建会把产物发出去 ⇒ ⇒ 那条路不能留 ⇒ ⇒ 三处都改成 `no-cache: true`；一处把矩阵值展开进了命令行 ⇒ ⇒ 改成走环境变量。

**没有加的，以及为什么**：

- **ShellCheck / shfmt / hadolint / checkmake / cmake-lint**：仓库里没有独立的 `.sh`、Dockerfile、Makefile 或 CMake 文件 ⇒ ⇒ 没有对象。`run:` 里的 shell 由 actionlint 的 shellcheck 集成覆盖 ✓。
- **yamllint**：只管缩进与重复键，信号弱；TS/JSON 的格式由 oxfmt 管，YAML 的排版靠 review。
- **pinact / ratchet**：仓库里每个 `uses:` 已经是 commit SHA ⇒ ⇒ pinact 无事可做；那些 SHA 的更新交给 [Dependabot](../.github/dependabot.yml)（`github-actions` 生态，每周一次）。

**分支保护已经设了**（2026-11-30）：仓库级 ruleset **`CI required`**（id `28365799`）⇒ ⇒ `enforcement: active` ⇒ ⇒ 只作用于 `refs/heads/main` ⇒ ⇒ **五个 job 全是必需检查**（`Typecheck and build`、`Rust build`、`Windows build`、`Workflow syntax`、`Workflow security`）⇒ ⇒ `strict`（合并前分支要与 `main` 同步）⇒ ⇒ `bypass_actors` 为空（**没有人能绕过** ⇒ ⇒ 含管理员 ⇒ ⇒ 一条会被跳过的门比没有门更糟 ⇒ ⇒ 那正是要挡的）⇒ ⇒ ⇒⇒ 所以不留后门 ✓。

**它带来的后果，先知道再用**：

- **直接 push 到 `main` 会被拒**（必需检查在那个 commit 上还没跑过）⇒ ⇒ **`main` 的合并走 PR** ⇒ ⇒ PR 头上五个 job 都会跑（`pull_request` 触发 ✓）⇒ ⇒ 齐了才能合 ✓。
  - **这是有意的**（2026-11-30 定）⇒ ⇒ 以后要放开"直接 push `main`"，办法是给规则加一个 admin bypass（`bypass_actors: [{actor_type: "RepositoryRole", role: "admin"}]` ⇒ ⇒ 管理员可绕过 ✓）⇒ ⇒ ⇒⇒ 但那等于**门可以被管理员跳过** ⇒ ⇒ 那正是 CI-15 记的"一条会被跳过的门比没有门更糟"⇒ ⇒ ⇒⇒ **先不放** ⇒ ⇒ 真的需要时再放 ⇒ ⇒ 放的那一刻记得把这里改成"已放开" ✓。
- **工作分支 `architecture-refactor` 刻意不在规则里** ⇒ ⇒ 它要的就是"直接 push"（agent 那一轮就是直接推它 ✓）⇒ ⇒ 把它放进去会把那条路堵死 ⇒ ⇒ ⇒⇒ 要保护它 ⇒ ⇒ 得给一条 admin bypass ⇒ ⇒ 那就把"必需检查"变成了"可以跳过" ⇒ ⇒ 所以不保护它 ✓ ⇒ ⇒ 保护的是**落地的那条分支** ✓。
- `main` 当前的头（`fae4376`）只跑过 `Typecheck and build` 一个（另外四个 job 是之后才加的）⇒ ⇒ 所以它现在**不满足**这条规则 ⇒ ⇒ 那正是保护刚生效时的正常状态 ⇒ ⇒ 下一次 PR 合并后五个就齐了 ✓。

**这份定义在仓库里**：[.github/ruleset.json](../.github/ruleset.json) ⇒ ⇒ 那是**唯一的一份** ⇒ ⇒ 改它，然后把它应用到 GitHub：

```sh
# 改 .github/ruleset.json 之后：
gh api --method PUT repos/Lazyn0tBug/Marklflow/rulesets/28365799 --input .github/ruleset.json
```

**它与 job 名绑在一起 ⇒ ⇒ 有人盯着** ⇒ ⇒ [tests/unit/verification-gates.test.ts](../tests/unit/verification-gates.test.ts) 里那两条测试把**必需检查的清单**与**两个工作流里的 job 显示名**钉在一起 ⇒ ⇒ 改了一个 job 名而没改这里 ⇒ ⇒ **本地就红** ✓ ⇒ ⇒ ⇒⇒ 不用等 GitHub 静默不匹配才发现 ✓ ⇒ ⇒ 那条测试也钉住了"只保护 `main`"与"没有人能绕过"这两条决定 ✓ ⇒ ⇒ 要改它们 ⇒ ⇒ 改的时候把理由写进 [docs/ci.md](ci.md) ✓。

**查与撤**：`gh api repos/Lazyn0tBug/Marklflow/rulesets` ⇒ 看生效的那条；`gh api --method DELETE repos/Lazyn0tBug/Marklflow/rulesets/28365799` ⇒ 撤掉（**撤之前想清楚**：撤掉之后那几条 job 又可以被跳过了 ⇒ ⇒ 那正是 CI-15 记的那件事 ✓）。

**这一层的漂移有意不查** ⇒ ⇒ 仓库里这份与 GitHub 上那份可能不一致（谁在 UI 上改过，仓库不知道）⇒ ⇒ 那要不要加一条"比对两边"的检查？⇒ ⇒ **不要** ⇒ ⇒ 那条检查只能靠再加一条检查来证伪 ⇒ ⇒ 无限递归 ⇒ ⇒ 最后一件也没证着 ⇒ ⇒ 见[故障档案](ci-incidents.md) 的元规则 7 ✓ ⇒ ⇒ ⇒⇒ **停在这里**：改 ruleset 时**人肉应用一次**（上面那条 `gh api --method PUT … --input .github/ruleset.json` ✓）⇒ ⇒ 那一次动作本身就是证据 ✓ ⇒ ⇒ 而"必需检查的名字与 job 名对不上"那一层**是查了的** ⇒ ⇒ 由 `tests/unit/verification-gates.test.ts` 那两条测试管着 ✓ ⇒ ⇒ 那才是真正会咬人的那一处 ✓。

## 普通 HTTP 兼容性回归（0.9.1 之后）

新增浏览器测试使用普通 HTTP 来源，断言 isSecureContext=false 且 randomUUID/subtle 缺失，再验证预览、公式与图片导出、SHA-256 校验和源文档重导入。随机标识优先 randomUUID，回退到 getRandomValues；资产摘要优先原生 SHA-256，回退到动态加载的 hash.js。单元测试覆盖 SHA-256 分块和填充边界以及随机数能力缺失的明确失败，不使用弱随机数代替。历史 R0–R4 验证记录保持原样；本次运行结果以当前 CI 为准。

## TypeScript 严格化分支门禁

当前 typecheck 独立执行 tsc --noEmit（strict=true，allowJs=false），检查 src、tests 以及 Vite/Vitest/Playwright 配置；public/vendor 保留第三方发布产物，不纳入应用源码类型检查。lint 改为 Oxlint 1.89.0，检查显式 any、无说明的类型忽略及基础控制流可靠性，不宣称全套风格/类型感知 lint。check 顺序为 typecheck、lint、单元测试、生产构建；CI 独立执行各项。之前章节中的 lint=tsc 为历史配置。

严格化审查R1进一步增加第一方JS拒绝策略（src/tests/scripts及根工具配置；不处理vendor），纳入lint；tsc检查源码/测试/脚本与ts/mts/cts工具配置，编译专用负契约防止严格选项被误关。Oxlint扫描仓库并排除vendor/生成物。typescript-strict推送也已配置触发，但本地审查期间不推送。

本地严格化完整审查最终快照为76单元/契约、22 Chromium，运行环境及边界见 [审查报告](reviews/typescript-strict-review-2026-10-25.md)。编译专用负契约位于tests/types，不由Vitest执行，而由typecheck覆盖；正常检查通过，放宽关键严格选项应因未使用expect-error而失败。未推送，因此远端CI仍未执行。
