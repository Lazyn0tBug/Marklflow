# AGENTS.md

本文件面向参与本仓库开发与审查的代理与开发者，汇总日常协作规则、验证档位与工程红线。更详细的架构与 CI 说明见 [docs/architecture.md](docs/architecture.md) 与 [docs/ci.md](docs/ci.md)。

## 1. 验证与选档纪律

- **一律通过 `package.json` 脚本运行验证**，不要直接拼 `npx tsc` / `npx vitest` / `npx playwright`，避免遗漏多套 tsconfig 或静态门禁。
- **验证前先选档，档内整道运行**：
  - 日常前端 / 引擎 / 文档改动：`bun run check`（`lane:static` + `lane:unit` + `lane:build`）。
  - 涉及同步滚动或预览位置恢复：加跑 `bun run test:e2e:scroll`。
  - 涉及导出流程或产物格式：加跑 `bun run test:e2e:export`。
  - 改动 `src-tauri/`：加跑 `bun run check:rust`（`lane:native` + `lane:windows`）。
  - 阶段收口、发版或跨层改动：`bun run check:full`（6 条 lane，与 CI 完全一致）。
- **git 钩子必须开着，不许跳过**：`bun install` 会启用 `.githooks/`。提交前钩子自动排版并补齐 `Cargo.lock`；推送前钩子按改动跑对应的 lane，并在工作区有没提交的改动时拦下推送。钩子拦下时修好报出的问题再提交或推送，不要用 `--no-verify`（会被 `.claude/hooks/repo_scripts.py` 拦下）；确实要跳过由用户自己执行。
- **门的清单只在 `scripts/lanes.ts`**：加门、改顺序只改那里，`package.json` 里的 lane 脚本只调 `scripts/run-lane.ts`。
- **诚实说明验证边界**：区分「实际跑过」「环境限制未跑（如缺少 Chromium / Cargo）」「需人工实测（如 Word/WPS 公式可编辑性、Windows 静默打印）」，不要把静态通过说成端到端已验。
- **执行后复审**：完成改动后只针对本轮 diff 及受影响的上下游做一次独立复审，确认没有破坏分层边界、遗漏错误路径或留下死链接。

## 2. 分析与排障原则

- **先划区间、再选最省钱的探针**：出现报错或门禁变红时，先读报错原文、改动文件与对应源码/门禁规则，不要看到症状就盲改猜答案。
- **有界执行**：探索与排障保持明确范围与上界；超出当前范围的问题记录下来，不默默扩大改动面。
- **给主张配会红的验证**：新增或修改门禁与不变量时，必须确保错误输入真的能让门禁或测试变红。
- **样式改动要有样式证据**（2027-01-02 补 ✓）：改的是样式（类名、CSS、令牌），证据就必须出自样式本身——浏览器 computed style 断言或构建产物 CSS 的选择器 grep；状态与事件断言（`aria-checked`、`toBeChecked` 等）不证明样式，Tailwind 对编译不出效果的类静默放过，lint 与 tsc 也看不见。

## 3. 代码与架构红线

- **路径与导入规范**：
  - 跨模块导入使用 `@/` 仓库根锚点（如 `@/src/...`），同目录保留相对路径 `./x`；`engine/` 包内部使用相对导入，应用层只通过 `@marklflow/engine` 或子门面消费。
  - 引擎与纯应用模块严禁导入 `docs/` 或平台宿主实现（由 `bun run check:boundaries` 强制）。
  - 禁止新增 JSON 契约中间层：跨 TS ↔ Rust 的封闭词表、常量与约束以代码为唯一事实源，直接通过静态脚本或单测双端对账；跨语言共享测试向量放 `tests/fixtures/`。
- **宿主隔离**：所有 `@tauri-apps/*` 调用只允许出现在 `src/platform/tauri/`（`bun run check:native` 强制）。
- **版面读数端口**：上层组件与同步逻辑只经 `src/application/layout/readings.ts` 读写版面几何（`bun run check:layout-readings` 强制）。
- **界面色板**：界面层使用语义 CSS Token，禁止硬编码颜色（`bun run check:palette` 强制）；应用界面主题与文档纸张主题保持解耦。
- **界面投影**：浮层投影/光晕用 `src/styles/tokens.css` 的命名令牌（光晕族 `shadow-glow-rest`/`shadow-hover-glow`/`shadow-pulse-live`/`shadow-on-indicator`/`drop-shadow-band`/`drop-shadow-icon`，垫底族 `shadow-raised-accent`），颜色唯一出处三族 = `--color-primary-ink`（光晕默认）、`--color-primary-ink-current`（悬停光晕，贴近青色文字亮度）与 `--color-primary-surface-deep`（垫底），均 color-mix 调透明度；组件禁止手拼 `shadow-<色>/<透明度>` 组合，新投影先在 tokens.css 定义令牌再使用，不再使用的令牌即删；悬停供效分两族：按钮面用 `.mf-button:hover` 的 `shadow-hover-glow`（自带悬停投影的面用 `--mf-hover-shadow` 声名保留），表单行（勾选框行、下拉框）用**反色配方** `mf-invert` / `mf-hover-invert`（workbench.css utilities 段唯一出处 ✓ 编辑区主题卡选中态与表单行悬停共用 ✓ 勾选行的行内边距尺寸也是基类契约）；层级与角色约定见 tokens.css 投影段注释。
- **Rust（`src-tauri/`）**：满足 `cargo fmt --check`、`cargo test --locked`（含 `--all-features`）及 `cargo clippy --all-targets -- -D warnings`；优先使用 `#[expect(..., reason = "...")]` 而非宽泛 `#[allow]`。

## 4. 不变量与文档维护

- **唯一事实源**：同一条规则只维护一处，其余位置仅做链接引用。
- **门禁直连文档**：
  - `docs/specs/invariants.md` 承载 `bun run check:contracts` 校验的全部 `INV-*` 三列表（编号、规则、强制点）；新增受管不变量时须在测试标题/断言字符串或 Rust 函数名中显式包含编号。
  - `docs/specs/layout-readings.md` 与 `src/application/layout/readings.ts` 由 `tests/unit/layout-readings.test.ts` 逐行核对。
- **文档简洁原则**：不在 `docs/` 下堆积阶段流水、一次性评审稿或本机抓包日志；新增长期文档须同步登记到 [docs/README.md](docs/README.md)。
- **不越权提交或发布**：未经用户明确指令，不擅自执行 `git push`、合并分支或打发布标签。
