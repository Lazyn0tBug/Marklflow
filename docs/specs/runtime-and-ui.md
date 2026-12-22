# 运行期配置、工作台间距、文件名与已知限制

本文件汇总与运行期行为及外部契约直接相关的精简规格，均为现行实现所遵循的约束。

---

## 1. 运行期配置（`conf/markflow.toml`）

桌面端启动时读取 `<当前工作目录>/conf/markflow.toml`（开发期向上查找包含 `conf/` 的仓库根），日志目录固定为 `<当前工作目录>/log/`。配置缺失或损坏时自动回退默认值，并将配置来源写入启动日志 `run_start`。

| 字段                               | 类型   | 默认值                                          | 说明                                                                           |
| ---------------------------------- | ------ | ----------------------------------------------- | ------------------------------------------------------------------------------ |
| `log.level`                        | string | `info`                                          | 全局级别：`error` / `warn` / `info` / `debug` / `trace` / `off`                |
| `log.format`                       | string | `text`（`conf/markflow.toml` 示例用 `json`）    | 日志格式：`json` 或 `text`                                                     |
| `log.stdout`                       | bool   | `false`                                         | 是否将桌面日志同步镜像到 stdout                                                |
| `log.call_timeout_ms`              | int    | `200`（范围 `10..2000`）                        | 前端向原生发送独立日志的接收等待上限（毫秒）                                   |
| `log.retention_days`               | int    | `14`（范围 `1..365`）                           | UTC 按日轮转归档的保留天数                                                     |
| `export.root`                      | string | `web`                                           | 导出路径：`web`（浏览器打印对话框）或 `native`（Windows 静默打印，缺失不回落） |
| `window.style`                     | string | `app`                                           | 桌面窗体标题栏配色：`app`（应用角色色）或 `windows`（Windows 系统风格）        |
| `resources.native_facts`           | bool   | `true`                                          | `true` 由原生同遍计算资源哈希/数据 URI；`false` 仅传字节由引擎计算             |
| `probe.sample`                     | string | `tests/fixtures/pdf-probe/frozen-sample.html`   | 仅 `pdf-probe` 开发特性使用的固化样本路径                                      |
| `probe.pdf_output`                 | string | `tests/fixtures/pdf-probe/probe-pdf-output.pdf` | 仅 `pdf-probe` 开发特性使用的 PDF 输出路径                                     |
| `probe.product_print`              | bool   | `false`                                         | 探针模式是否触发产品形态打印对话框                                             |
| `probe.page_ready_timeout_seconds` | int    | `60`                                            | 探针页就绪护栏（秒）                                                           |
| `probe.report_timeout_seconds`     | int    | `600`                                           | 探针报告总超时护栏（秒）                                                       |

---

## 2. 工作台间距规格

工作台视图留白遵循统一的分层规则与现代 CSS 单位制，避免编辑器与预览区留白不对称或随系统字号缩放错位：

| 量                | 单位        | 规则                                                                                                                                                                                                     |
| ----------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 视图留白 `v`      | `rem`       | 按面板自身宽度分三档：`0.75rem`（`< 43.75rem`）/ `1.125rem`（`43.75rem..68.75rem`）/ `1.5rem`（`>= 68.75rem`）；实际水平间隙为 `max(v, 居中余量 / 2)`；垂直方向固定 `0.75rem` 透明边框以保持双栏首行对齐 |
| 代码边距 `m`      | `ch`        | 编辑器正文内缩固定 `1ch`，随代码字体缩放                                                                                                                                                                 |
| 行号列宽度        | `ch + rem`  | 随总行数位数动态计算，独立于 `v` 与 `m`                                                                                                                                                                  |
| 文档内容边距      | `rem + cqi` | `--mf-content-padding: clamp(1rem, 4cqi, 3.5rem)`；流式预览顶部镜像编辑器 `1ch` 以便首块对齐                                                                                                             |
| 面板最小宽/分隔条 | `rem`       | 由 `--mf-pane-min` 与 `--mf-split-handle` 唯一驱动，JS 解析后用于窄屏判断                                                                                                                                |

`px` 仅允许用于 1px 物理发丝线、用户可选内容宽度档位（800 / 1024 / 1280 / 1440px）与运行时测量值。

---

## 3. 导出文件名规则

导出建议文件名由 `filenamify/browser`（替换字符 `_`、启用 NFC 与保留设备名处理）配合应用层 UTF-8 字节预算策略生成：

- **255 字节上限**：完整主名 + 保留名修正 + 目标后缀的总 UTF-8 字节数不超过 255 字节，截断严格发生在完整 grapheme 边界；无法容纳任一 grapheme 或清洗后为空/纯点时回退 `MarkFlow-Document`。
- **后缀归一**：大小写不敏感剥除已知重复输出后缀（`.markflow.html`、`.html`、`.docx`、`.pdf`、`.md`、`.zip`、`.png`、`.avif`），保留普通用户后缀（如 `.notes`）。
- **路径与设备名安全**：相对路径片段（如 `../name`）仅作为建议名清洗，不构成路径授权；常见 Windows 保留设备名（如 `CON`、`COM1`）按库策略追加 `_`。
- **不自动重命名**：不自动追加序号、不静默覆盖，实际目标选择交由浏览器下载或系统保存对话框决定。

---

## 4. HTML 与多格式能力边界

- **安全净化**：普通 Markdown 与导入 HTML 不执行作者 JavaScript、不加载外部未授权样式表；URL、内联样式、颜色格式与片段引用均受 `INV-HTML-1..5`（见 [invariants.md](invariants.md)）约束。
- **渲染与导出一致性**：预览、独立 HTML、A4 分页与图片导出共享正文排版 CSS 与纸张尺寸常量（`engine/src/model/paperSizes.ts`）；应用界面色板与文档纸张色板严格隔离。
- **跨环境验证边界**：自动化测试覆盖引擎纯逻辑、Chromium 端到端渲染与静态门禁；Word/WPS 原生公式可编辑性、Windows 静默打印与实体打印机效果需按对应环境独立实测验收。

---

## 5. 已知端到端限制（Known Failures）

端到端测试中当前标记 `test.fixme()` 的已知缺陷：

| 用例                                                                                                                          | 现象                                                                                 | 首次记录   | 状态 |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------- | ---- |
| `tests/e2e/workbench-tabs.spec.ts` → 「keeps flow/A4 cache entries independent and invalidates a changed math configuration」 | 切换公式输出模式后，流式预览的 `data-preview-reference` 未失效，导致缓存失效断言失败 | 2026-11-01 | 待修 |

修复后需移除对应 `test.fixme()` 与本表条目。
