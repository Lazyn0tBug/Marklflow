# 运行期配置、工作台间距、文件名与文件同步规格

本文件汇总与运行期行为及外部契约直接相关的精简规格，均为现行实现所遵循的约束。

---

## 1. 运行期配置（`conf/markflow.toml` 与用户覆写）

桌面端采用只读基线 + 可选用户覆写的两层 TOML 配置模型；配置覆写与发布版运行日志均**优先随应用目录走**（便携定位，详见 [数据、存储与配置规格](data-and-storage.md) §4.4）：

- **基线配置（只读）**：`<app_root>/conf/markflow.toml`（开发期向上查找包含 `conf/` 的仓库根；发布期为可执行文件所在目录）。
- **用户覆写配置（可选、手写）**：`<app_root>/markflow.toml`（随应用目录走），存在时按表级字段覆写基线，程序绝不自动回写；任一层缺失或损坏均不阻断启动（有效层保留，均无效时回退默认值），最终来源写入启动日志 `run_start` 的 `config_source`。
- **日志目录路由（便携优先）与零接触原则**：开发构建保持 `<仓库根>/log/`（`log_directory_source = "current_directory"`）；发布构建优先落 `<app_root>/log/`（`log_directory_source = "application_directory"`），应用目录不可写（如 `Program Files`）时回退 `<app_local_data_dir>/log/`（`"app_local_data_dir"`），全部不可用则文件 sink 停用（`"unavailable"`）、应用照常运行。Web 端只负责单向发射日志、不接触文件系统（详见 [日志与可观测性架构规格](logging-and-observability.md)）。

| 字段                               | 类型   | 默认值                                          | 说明                                                                                                         |
| ---------------------------------- | ------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `log.level`                        | string | `info`                                          | 全局级别（同时约束原生 `tracing` 与前端 `web_event`）：`error` / `warn` / `info` / `debug` / `trace` / `off` |
| `log.format`                       | string | `text`（`conf/markflow.toml` 示例用 `json`）    | 日志格式：`json` 或 `text`                                                                                   |
| `log.stdout`                       | bool   | `false`                                         | 是否将桌面日志同步镜像到 stdout                                                                              |
| `log.call_timeout_ms`              | int    | `200`（范围 `10..2000`）                        | 前端向原生发送独立日志的接收等待上限（毫秒）                                                                 |
| `log.retention_days`               | int    | `14`（范围 `1..365`）                           | UTC 按日轮转归档的保留天数                                                                                   |
| `export.root`                      | string | `web`                                           | 导出路径：`web`（浏览器打印对话框）或 `native`（Windows 静默打印，缺失不回落）                               |
| `window.style`                     | string | `app`                                           | 桌面窗体标题栏配色：`app`（应用角色色）或 `windows`（Windows 系统风格）                                      |
| `resources.native_facts`           | bool   | `true`                                          | `true` 由原生同遍计算资源哈希/数据 URI；`false` 仅传字节由引擎计算                                           |
| `diagrams.enabled`                 | bool   | `false`                                         | 受控本机图形工具总开关；`false` 时 `render_native_diagram` 直接拒绝，零进程探测                              |
| `diagrams.plantuml_bin`            | string | `""`                                            | 可选本机 PlantUML 可执行文件绝对路径（需真实存在且为常规文件）                                               |
| `diagrams.graphviz_bin`            | string | `""`                                            | 可选本机 Graphviz `dot` 可执行文件绝对路径（需真实存在且为常规文件）                                         |
| `diagrams.timeout_ms`              | int    | `10000`（范围 `1000..30000`）                   | 单次本机图形渲染进程超时上限（毫秒），超时立即终止子进程                                                     |
| `probe.sample`                     | string | `tests/fixtures/pdf-probe/frozen-sample.html`   | 仅 `pdf-probe` 开发特性使用的固化样本路径                                                                    |
| `probe.pdf_output`                 | string | `tests/fixtures/pdf-probe/probe-pdf-output.pdf` | 仅 `pdf-probe` 开发特性使用的 PDF 输出路径                                                                   |
| `probe.product_print`              | bool   | `false`                                         | 探针模式是否触发产品形态打印对话框                                                                           |
| `probe.page_ready_timeout_seconds` | int    | `60`                                            | 探针页就绪护栏（秒）                                                                                         |
| `probe.report_timeout_seconds`     | int    | `600`                                           | 探针报告总超时护栏（秒）                                                                                     |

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
- **渲染与导出一致性**：预览、独立 HTML、A4/A3/B5 分页与图片导出共享正文排版 CSS 与纸张尺寸常量（`engine/src/model/paperSizes.ts`）；应用界面色板与文档纸张色板严格隔离。
- **跨环境验证边界**：自动化测试覆盖引擎纯逻辑、Chromium 端到端渲染与静态门禁；Word/WPS 原生公式可编辑性、Windows 静默打印与实体打印机效果需按对应环境独立实测验收。

---

## 5. 端到端判据与已知限制

- **已知缺陷状态**：当前无遗留已知端到端功能缺陷（Linux 与 Windows CI E2E 套件均接入自动化回归）。
- **CodeMirror 6 测量与同步约定**：
  - 编辑器位置测量与落位优先取已渲染 DOM 坐标（`posAtCoords` / `coordsAtPos` 经吸附反验修正），仅在无 DOM 环境下回退高度图估算；
  - 落位收敛窗口期内量测返回当前活跃落位意图；软换行切换时先捕获读者逻辑行位置再于重排后落位；
  - E2E 编辑器交互统一经 `tests/e2e/editor.ts` 桥接（`scripts/check-e2e-editor.ts` 守卫）。
- **重排恢复判据口径**（与 [docs/ci.md](../ci.md) §5.4 联动）：重排后「回到原处」以**内容行位置**为准而非像素偏移——恢复与位置保留断言采用 **±1 行内容尺**（以视口顶所在行计，亚行小数为像素残差不计入行差）。

---

## 6. 文件同步与草稿模式

绑定文件的编辑器语义由一条核心不变式统摄：**同步开启的文档，进入后台时文件基线一致，回到前台仅执行同步而无需冲突裁决**。外部改动默认发生在应用处于后台的窗口期（前台空闲期间被外部工具改动时由写前 digest 守卫兜底）。

### 6.1 自动同步（默认，仅绑定文档）

- 编辑落定后 **3 秒防抖**写回磁盘，与手动写回共用同一条 `syncer.save` 路径（写前 digest 守卫、冲突对话框与簿记完全一致）；成功仅更新状态栏，不打扰消息区。
- 输入法组合期间推迟落盘，组合落定后重新排程。
- 反馈链：编辑 → 状态栏「未同步」→ 写回 →「已同步」；失败时状态栏显示「失败」并提供重试入口，消息区仅在**由成功首次转入失败**时提示一次。
- 手动「写回文件」与 `Ctrl/Cmd+S` 作为显式立即保存出口保持不变；无绑定文档（如 Web 端）不参与自动同步，仅走 700ms 草稿落盘。

### 6.2 聚焦回归巡检

回到前台（`window focus`）时按固定顺序执行：**先冲刷未落盘尾笔 → 对每个绑定文档 `detect` → 按裁决执行**：

| 磁盘状态  | 文档干净                           | 文档有草稿                                  |
| --------- | ---------------------------------- | ------------------------------------------- |
| `changed` | 拉入外部版（消息区提示一次）       | 保留草稿 + 提示一次（写回前守卫会再次确认） |
| `missing` | 提示；内容照常可编辑，另存为是出口 | 同左                                        |

- 「拉入」与冲突对话框「载入外部」共用 `syncer.reloadDocument`（原生侧读时刷新 digest），拉完基线对齐，后续自动写回照常运行。
- 巡检只裁决「是否拉入」，不自动发起写回。

### 6.3 草稿模式（绑定文档沙盒）

- 工具栏次级开关，**按文档独立维护**；无绑定文档不渲染。
- 开启期间：暂停自动写回、跳过聚焦巡检（文件与文档互不打扰），手动写回保留作为沙盒内显式检查点；状态栏常驻「草稿模式」标识。
- **恢复同步**：干净文档直接载入磁盘最新；存在本地草稿时先弹一次确认（恢复同步将放弃草稿改动，需保留改动请先另存为），确认后再载入磁盘最新。
- **另存为自动退出草稿模式**：另存后新标签以新文件干净启动同步模式；原文档沙盒随之作废，内容回退为原绑定文件的磁盘基线并恢复同步模式，避免同一份草稿在两篇文档里分叉存活。非草稿模式下的另存为行为不变。

### 6.4 机制复用清单

`syncer.save`（写前守卫与冲突兜底）、`reloadDocument`（拉入与恢复共用）、`applyPulledToDraft`/`markPulled`（回填与基线推进）、读即认版（`read_native_text` 读时记录 digest）、关闭标签脏检查与冲突对话框。

### 6.5 文档模型账本与零空写优化

五类状态分立存放，互不越界：

| 账本               | 归属                              | 内容                                                                                                      |
| ------------------ | --------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 文档本体           | engine `DocumentRecord`           | markdown、revision、meta、theme、options、lineEnding（纯数据，不含绑定/同步/UI）                          |
| 绑定与同步基线     | `DocumentFileContexts` + 原生账本 | file.reference/handle/sourceFormat、`sync.lastSyncedRevision`（桌面端经原生 `file-bindings.json` 持久化） |
| 会话事实           | `DocumentSessions`                | document + position + savedRevision（`dirty` 派生自 `revision !== savedRevision`）                        |
| 草稿落盘           | `DraftPersister`                  | 独立防抖持久化通道（700ms）                                                                               |
| 草稿模式/布局/显隐 | workbench 容器                    | draftModes 引用快照、previewModes、layout                                                                 |

正文编辑与呈现选项变更共用 `revision`（呈现变更设 `recordUndo: false`，不污染文字撤销栈）。为避免 Markdown 绑定文档仅改呈现选项时触发无效磁盘写回，原生 `commit_bytes` 在待写字节 digest 与基线 `expected` 一致时先校验磁盘原件仍为常规文件且内容未变，全匹配则直接返回 `Ok(())` 跳过物理落盘（不改 `mtime`）；若磁盘已被外部改写或删除，仍照常返回冲突或缺失错误。

### 6.6 持久化本地文件关联（桌面端）

- **原生账本单一事实源**：桌面端在 `<app_local_data_dir>/file-bindings.json` 原子落盘版本化绑定账本（`documentId`、本机路径、`sourceFormat`、磁盘基线摘要、`lastSyncedRevision`）。路径与摘要始终留在 Rust，前端、`DocumentRecord` 与工作区文档 JSON 仅接收不透明 `key` / `reference`、`name`、`size`、`sourceFormat`、`lastSyncedRevision` 与 `targetPresent`（遵守 `INV-SYNC-8` / `INV-SELECT-1`）。账本缺失、损坏或版本不兼容时记警告并安全降级为空，不阻塞启动。
- **建立与推进**：桌面端每次打开、另存为、写到新目标、写回成功或反向拉入成功后同步更新账本；原生侧读写刷新摘要时同步更新账本基线，确保重启后的写前冲突守卫连续有效。
- **生命周期边界**：
  - **重启恢复**：启动就绪且确认为桌面宿主后，对工作区文档库全部 `documentId` 执行 `restore_native_bindings(..., pruneMissing: true)`，重新铸造不透明句柄并清理已不存在文档的孤立条目；当前打开会话立即刷新本地资源预览并执行磁盘对账。
  - **关闭标签页（`closeTab`）**：释放前端内存上下文与原生运行期句柄（`INV-SYNC-7`），**不删除**持久化账本条目；重新打开该文档或重启应用时自动恢复绑定并对账。
  - **删除文档（`deleteDocument`）**：由原生 `delete_native_document` 在同一命令内联动清理文档文件与 `file-bindings.json` 条目（详见 [数据、存储与配置规格](data-and-storage.md) §4.5）。
- **启动与重开对账**：与 §6.2 聚焦巡检共用同一裁决，以「是否存在未同步草稿」（`session.dirty || lastSyncedRevision === null || lastSyncedRevision !== doc.revision`）替代单纯会话 `dirty`：上次退出前改动已落本地工作区但未写回磁盘时，启动对账保留本地草稿，绝不静默覆盖；干净且外部已改时拉入外部版本并排队更新本地工作区；外部文件缺失时置 `targetPresent = false` 并提示一次。
