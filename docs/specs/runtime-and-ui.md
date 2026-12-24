# 运行期配置、工作台间距、文件名与已知限制

本文件汇总与运行期行为及外部契约直接相关的精简规格，均为现行实现所遵循的约束。

---

## 1. 运行期配置（`conf/markflow.toml` 与用户覆写）

桌面端采用只读基线 + 可选用户覆写的两层 TOML 配置模型，并将发布版运行日志收敛到用户级可写数据目录（详见 [数据、存储与配置汇聚规格](data-and-storage.md) §4.4）：

- **基线配置（只读）**：`<app_root>/conf/markflow.toml`（开发期向上查找包含 `conf/` 的仓库根；发布期为可执行文件所在目录）。
- **用户覆写配置（可选、手写）**：`<app_local_data_dir>/markflow.toml`，存在时按表级字段覆写基线，程序绝不自动回写；任一层缺失或损坏均不阻断启动（有效层保留，均无效时回退默认值），最终来源写入启动日志 `run_start` 的 `config_source`。
- **日志目录路由**：开发构建保持 `<仓库根>/log/`（`log_directory_source = "current_directory"`）；发布构建落于 `<app_local_data_dir>/log/`（`log_directory_source = "app_local_data_dir"`，不可用时回退 `<app_root>/log/`）。

| 字段                               | 类型   | 默认值                                          | 说明                                                                            |
| ---------------------------------- | ------ | ----------------------------------------------- | ------------------------------------------------------------------------------- |
| `log.level`                        | string | `info`                                          | 全局级别：`error` / `warn` / `info` / `debug` / `trace` / `off`                 |
| `log.format`                       | string | `text`（`conf/markflow.toml` 示例用 `json`）    | 日志格式：`json` 或 `text`                                                      |
| `log.stdout`                       | bool   | `false`                                         | 是否将桌面日志同步镜像到 stdout                                                 |
| `log.call_timeout_ms`              | int    | `200`（范围 `10..2000`）                        | 前端向原生发送独立日志的接收等待上限（毫秒）                                    |
| `log.retention_days`               | int    | `14`（范围 `1..365`）                           | UTC 按日轮转归档的保留天数                                                      |
| `export.root`                      | string | `web`                                           | 导出路径：`web`（浏览器打印对话框）或 `native`（Windows 静默打印，缺失不回落）  |
| `window.style`                     | string | `app`                                           | 桌面窗体标题栏配色：`app`（应用角色色）或 `windows`（Windows 系统风格）         |
| `resources.native_facts`           | bool   | `true`                                          | `true` 由原生同遍计算资源哈希/数据 URI；`false` 仅传字节由引擎计算              |
| `diagrams.enabled`                 | bool   | `false`                                         | 受控本机图形工具总开关；`false` 时 `render_native_diagram` 直接拒绝，零进程探测 |
| `diagrams.plantuml_bin`            | string | `""`                                            | 可选本机 PlantUML 可执行文件绝对路径（需真实存在且为常规文件）                  |
| `diagrams.graphviz_bin`            | string | `""`                                            | 可选本机 Graphviz `dot` 可执行文件绝对路径（需真实存在且为常规文件）            |
| `diagrams.timeout_ms`              | int    | `10000`（范围 `1000..30000`）                   | 单次本机图形渲染进程超时上限（毫秒），超时立即终止子进程                        |
| `probe.sample`                     | string | `tests/fixtures/pdf-probe/frozen-sample.html`   | 仅 `pdf-probe` 开发特性使用的固化样本路径                                       |
| `probe.pdf_output`                 | string | `tests/fixtures/pdf-probe/probe-pdf-output.pdf` | 仅 `pdf-probe` 开发特性使用的 PDF 输出路径                                      |
| `probe.product_print`              | bool   | `false`                                         | 探针模式是否触发产品形态打印对话框                                              |
| `probe.page_ready_timeout_seconds` | int    | `60`                                            | 探针页就绪护栏（秒）                                                            |
| `probe.report_timeout_seconds`     | int    | `600`                                           | 探针报告总超时护栏（秒）                                                        |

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

当前无标记 `test.fixme()` 的已知端到端缺陷（2026-12-24 已清零 `workbench-tabs.spec.ts` 中 `mathMode` 切换流式预览缓存失效条目：补齐 `PreviewView.renderConfigVersion` 同步失配判定与工具栏 `SVG` 分段按钮选择器，待具备 Chromium 环境补跑对应 E2E 用例复核）。

---

## 6. 文件同步与草稿模式（2026-12-24 设计）

绑定文件的编辑器语义由一条不变式统摄：**同步开着的文档，进入后台时文件基线一致 ⇒ 回到前台只剩同步，没有冲突裁决**。双端同时编辑按不存在处理；外部改动只发生在应用处于后台的窗口里（前台空闲时由同步工具改文件的情形由写前守卫兜底，见 6.2）。

### 6.1 自动同步（默认，仅绑定文档）

- 编辑落定后 **3 秒防抖**写回磁盘，走与手动写回**同一条** `syncer.save`：写前 digest 守卫、冲突对话框、簿记一字不差；差别只在反馈音量——成功不进消息区，状态台说话。
- 输入法组合期间推迟落盘（半截拼音不是内容）；组合落定那一次输入重新排程。
- 反馈链：编辑 → 状态台「未同步」→ 写回 →「已同步」；失败状态台亮「失败」并保留重试动作，消息区只在**由成功转入失败**的那一次提示（连败只报头一次）。
- 手动「写回文件」与 Ctrl+S 保留：显式意图出口，语义不变。
- 无绑定文档（Web）不参与自动同步，草稿落盘机制照旧。

### 6.2 聚焦回归巡检

回到前台（window focus）时按固定顺序执行：**先冲刷未落盘的尾笔 → 对每个绑定文档 `detect` → 按裁决执行**。

| 磁盘状态  | 文档干净                           | 文档有草稿                                  |
| --------- | ---------------------------------- | ------------------------------------------- |
| `changed` | 拉入外部版（消息区报一句）         | 保留草稿 + 提示一次（写回前守卫会再次确认） |
| `missing` | 提示；内容照常可编辑，另存为是出口 | 同左                                        |

- 「拉入」走与冲突对话框「载入外部」**同一扇门**（syncer `reloadDocument`）：读即认版（原生侧读时记 digest），拉完基线对齐，下一发自动写回照常。
- 巡检只回答"要不要拉入"，不回答"要不要写回"——写回永远由守卫或用户发起。

### 6.3 草稿模式（绑定文档的沙盒）

- 工具栏次级 toggle，**每文档一位**；无绑定文档不渲染（无通道可关）。
- 期间：自动写回停、聚焦巡检**跳过**（沙盒冻结：文件与文档互不打扰）；手动写回保留——那是沙盒内的检查点出口，写回后的内容在恢复时会从磁盘拿回来。
- 状态台常驻「草稿模式」一条：忘记自己在沙盒里的人，在恢复那一刻最受伤。
- **恢复 toggle**：干净文档直接取磁盘最新；有草稿则先一次确认（"恢复同步将放弃草稿改动，载入磁盘最新状态"；想保住编辑的出口是另存为），确认后才取磁盘。
- **另存即自动退出草稿模式** ✓：另存必然换绑（写入已发生、基线已新）⇒⇒ 草稿模式随之失效，同步语义从新文件干净重启；实现上进入时快照绑定引用，"是否仍在草稿模式"派生为引用未变 ⇒⇒ 不需要清除代码路径。
- **另存后原文档对象回退磁盘基线** ✓：草稿已落进新文件 ⇒⇒ 原文档的沙盒随之作废 ✓ ⇒⇒ 原文档内容回退为其绑定文件的磁盘基线（与聚焦拉入同一扇门 ✓）、回到同步编辑模式 ⇒⇒ 草稿内容不会在两个文档里各活一份 ✓ ⇒⇒ 重新打开原文件看到的就是基线与编辑模式 ✓。非草稿模式下的另存行为保持不变。
- **草稿模式是沙盒不是暂存**：恢复时草稿改动一律不落盘。这条语义使系统只保留两个状态，不存在"恢复时要不要写回"的裁决。

### 6.4 机制复用清单（实现不得另起炉灶）

`syncer.save`（守卫与冲突兜底）、`reloadDocument`（拉入与恢复共用）、`applyPulledToDraft`/`markPulled`（回填与基线）、读即认版（`read_native_text` 读时记 digest）、关闭标签脏检查、冲突对话框（退居兜底，日常路径不出现）。

### 6.5 文档模型账本：解耦现状与唯一的合账（2026-12-24 评估）

**五本账分立，各有其家** ✓——同步设计不需要为文档模型动刀：

| 账本               | 住处                              | 内容                                                                                                                  |
| ------------------ | --------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 文档本体           | engine `DocumentRecord`           | markdown、revision、meta、theme、options、lineEnding——纯数据，不含绑定/同步/UI                                        |
| 绑定与同步基线     | `DocumentFileContexts` + 原生账本 | file.reference/handle/sourceFormat、`sync.lastSyncedRevision`；不进文档、不落 IndexedDB，桌面端经原生账本跨重启持久化 |
| 会话事实           | `DocumentSessions`                | document + position + savedRevision；`dirty` 是派生（revision ≠ savedRevision）                                       |
| 草稿落盘           | `DraftPersister`                  | 独立持久化通道                                                                                                        |
| 草稿模式/布局/显隐 | workbench 容器                    | draftModes 引用快照、previewModes、layout                                                                             |

**唯一的合账**：`revision` 单一账本——内容编辑与呈现改动（mathMode/纸张/三主题/图片质量，`documentOptions.ts`）共用同一个 `revision + 1`。三个后果：

1. **自动同步空写**：纯呈现改动也排程写回，markdown 格式的绑定文档编出的字节与上次相同，摸一次磁盘（mtime 变、内容不变）；html 格式则本来就该写。
2. **"未同步"闪现**：纯呈现改动让状态台亮 3 秒"未同步"。
3. **撤销栈已分开**：呈现变更有意不压文字撤销栈（`recordUndo: false`），只有 revision 维度合账。

**决定：不拆账本**。拆成内容/呈现两本会让 html 绑定文档的写回字节依赖两账合并，复杂度上升，收益只有省一次空写与状态台不闪。**替代**：原生侧 `commit_bytes` 在存在 `expected` 且待写字节 digest 与 `expected` 相同时，先校验目标仍为常规文件且磁盘当前内容 digest 亦等于 `expected`，全匹配则直接返回 `Ok(())`（不建临时文件、不碰磁盘 `mtime`）；若磁盘已被外部改写或删除，则仍照常返回 `write-target-changed` / `native-target-missing`（或按 `allow_missing` 重建），守卫一丝不松——空写消失，模型不动（已实施，对应 [native-executor-ports.md](native-executor-ports.md) §6 Phase 2a）。

### 6.6 持久化本地文件关联（桌面端）

- **原生账本单一事实源**：桌面端在系统用户应用数据目录（`app_local_data_dir()/file-bindings.json`）原子落盘版本化绑定账本（`documentId`、本机路径、`sourceFormat`、磁盘基线摘要、`lastSyncedRevision`）。路径与摘要始终留在 Rust，前端、IndexedDB 与 `DocumentRecord` 仅接收不透明 `key` / `reference`、`name`、`size`、`sourceFormat`、`lastSyncedRevision` 与 `targetPresent`（不破 `INV-SYNC-8` / `INV-SELECT-1`）。账本缺失、损坏或版本不兼容时记警告并安全降级为空，不阻塞启动。
- **建立与推进**：桌面端每次打开、另存为、写到新目标、写回成功或反向拉入成功后同步更新账本；原生侧读写刷新摘要时同步更新账本基线，确保重启后的写前冲突守卫连续有效。
- **生命周期边界**：
  - **重启恢复**：启动就绪且确认为桌面宿主后，对文档库全部 `documentId` 执行 `restore_native_bindings(..., pruneMissing: true)`，重新铸造不透明句柄并清理已不存在文档的孤立条目；当前已打开会话立即刷新本地资源预览并执行磁盘对账。
  - **关闭标签页（`closeTab`）**：照旧释放前端内存上下文与原生运行期句柄（`INV-SYNC-7`），**不删除**持久化账本条目；随后从侧栏重新打开该文档或重启应用时按 `documentId` 自动恢复绑定并对账。
  - **删除文档（`deleteDocument`）**：永久调用 `remove_native_binding` 从账本中移除对应条目。
- **启动与重开对账**：与 §6.2 聚焦巡检共用同一套裁决，但以「是否存在未同步草稿」（`session.dirty || lastSyncedRevision === null || lastSyncedRevision !== doc.revision`）替代单纯的会话 `dirty`：若上次退出前改动已落 IndexedDB 但未写回磁盘，启动对账视为有本地草稿，绝不静默拉入外部内容覆盖；干净且外部已改时走 `reloadDocument` 拉入并同步排队落盘 IndexedDB，外部文件缺失时置 `targetPresent = false` 并提示一次。
- **后续存储汇聚演进**：文档库、偏好、会话快照、日志与文件关联账本的整体存储治理路线见 [数据、存储与配置汇聚规格](data-and-storage.md)。
