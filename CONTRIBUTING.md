# Contributing to MarkFlow

感谢关注并参与 MarkFlow 的开发与改进！本指南介绍本地环境准备、开发命令、测试门禁与提交规范。

## 1. 开发环境

- **运行时与包管理**：[Bun](https://bun.sh/)（推荐使用项目 `bun.lock` 锁定的依赖）与 Node.js 22+
- **桌面端构建（可选）**：Rust 工具链（版本见 `rust-toolchain.toml`）与 Tauri 2 对应系统依赖
- **端到端测试（可选）**：Playwright Chromium（`bunx playwright install chromium`）

安装依赖（同时启用仓库的 git 钩子：提交前自动排版，推送前按改动跑检查）：

```bash
bun install
```

## 2. 常用开发命令

```bash
# 启动 Web 开发服务器（http://localhost:3000）
bun run dev

# 启动桌面端开发模式（需本地 Rust / Tauri 环境）
bun run tauri dev

# 格式化代码（oxfmt、箭头写法、rustfmt）
bun run format

# 日常提交前检查（类型检查 + 引擎包检查 + 格式 + 全部静态门禁 + 单元测试 + 生产构建）
bun run check

# 涉及 src-tauri/ 时补跑 Rust 检查
bun run check:rust

# 完整验证（6 条 lane，与 CI 完全等价）
bun run check:full
```

更多 lane 细节与端到端测试子集见 [docs/ci.md](docs/ci.md)。

## 3. 代码与架构约定

- **分层边界**：纯逻辑与导出引擎放在 `engine/`（`@marklflow/engine`），应用编排放在 `src/application/`，平台与宿主适配放在 `src/platform/`，原生桌面代码放在 `src-tauri/`。详细说明见 [docs/architecture.md](docs/architecture.md)。
- **代码即唯一事实源**：TS 与 Rust 共享的常量、词表与导出产物规格直接以代码定义并通过静态脚本/单测对账，不引入额外的 JSON 契约中间文件。
- **静态门禁零警告**：PR 须通过 `bun run lane:static`（oxfmt、oxlint `--deny-warnings`、4 套 tsconfig 及全部自定义架构/契约门禁）。
- **文档同步**：修改架构边界、运行期配置或受管不变量时，请同步更新 `docs/` 下对应文档并保持 [docs/README.md](docs/README.md) 索引准确。

## 4. 提交与 Pull Request

- 建议使用清晰的 Conventional Commits 格式（如 `feat(preview): ...`、`fix(export): ...`、`refactor(engine): ...`、`docs: ...`）。
- 在 PR 描述中简要说明改动目的、已执行的验证命令以及任何受环境限制未覆盖的平台测试项（如 Windows 静默打印或 Word/WPS 实测）。
