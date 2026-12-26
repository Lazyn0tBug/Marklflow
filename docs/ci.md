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
