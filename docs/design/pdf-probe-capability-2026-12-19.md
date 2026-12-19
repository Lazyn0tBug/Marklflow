# PDF 探针能力结论（2026-12-19）

- **职责**：收录 Windows 静默 PDF 探针（D0、D1a—D1d，及 D7-1、M9 取证）已确立的能力结论；逐轮流水与取证明细不在此处，指针见 §4。
- **状态**：现行。结论提炼自[阶段记录](../acceptance/pdf-probe-stage-record-2026-11-02.md)（2026-11-02 起）与探针实施方案（随 1.0.0 清理移出主树，git 历史可回溯）的现行设计决定；引用标"阶段记录 Lnnn"（**Lnnn 为 2026-12-19 瘦身前行号**，瘦身版仅保留结论与索引，原文随 git 历史可回溯；现行文按节名可找到）。
- **关联正文**：操作说明 [Windows 检查说明](../acceptance/windows-build-check-2026-11-03.md)（步骤、排错、逐项检查表）；执行层索引与断言定义 探针实施方案（随 1.0.0 清理移出主树，git 历史可回溯）；上层约定 [统一输出方案](export-outputs-formula-and-print-plan-2026-10-30.md) §4.1/§4.2/§8；平台契约 [M0 契约](tauri-migration-m0-contract-2026-10-29.md) §3；[日志基座设计](log-base-plan-2026-11-03.md)；[运行期配置](runtime-config-2026-11-05.md)。
- **退出条件**：D9/M11 收口形成发布支持/证据索引时并入该索引并退出；此前若隔离或发行前提变化（引入应用级 ACL manifest、打印宿主输入面扩大、身份拓扑变化），§1.1/§1.2/§1.5 须复核更新。

## 1. 探针建立了什么（已确立结论）

### 1.1 IPC 隔离层

- **D0-3 定论**：本地来源的应用自定义命令**默认放行，ACL 不构成隔离**——invoke 时的 ACL 判定仅在「插件命令 / `has_app_acl_manifest` / 非本地来源」三者之一成立时才检查；仓库无应用级 `permissions/` 目录，`gen/schemas/acl-manifests.json` 只有 `core:*` 与 `dialog`。四条后果：D1b-3 的正向证据完全自有（共享稳定拒绝码 `native-source-denied`，不需匹配 Tauri 消息格式）；**来源守卫是唯一隔离层**；D1a 落地前输出宿主不存在任何 IPC 隔离（不得提前创建）；复用前提须含「未引入应用级 ACL manifest」。〔阶段记录 L20、L29-37；实施方案 §18〕
- 复用前提已由机器断言守着：`scripts/check-native-isolation.ts` 断言 `src-tauri/permissions/` 不存在，接进 `bun run lint`。〔阶段记录 L37〕
- 能力清单文件 `src-tauri/capabilities/default.json` 什么都不做（空 permissions、无应用清单、插件 JS 命令未用）——它是误导物，已在交付宿主删前删后各两轮逐条一致后删除。〔阶段记录 L33-34、L1055〕
- **双保险边界**：打印宿主加载的是被清洗过的导出 HTML（CSP `default-src 'none'`、DOMPurify、零脚本），守卫对它的拒绝是"万一"；守卫真正不可替代处是**它是验收标的物**（D1b-3 的正向证据就是"输出宿主被拒"）。当打印 HTML 不再只来自该导出链（插件、第三方模板、用户自带 HTML、导出链引入脚本）时，守卫变成唯一一道，须按当时输入面重评。〔阶段记录 L39-66〕
- **用户维度无对象**：身份是 webview 的身份，不是人的身份；桌面应用单用户，不加用户/角色体系。〔阶段记录 L52-53、L60〕

### 1.2 身份模型

- 身份为 **(window label, webview label) 静态配对，label 级，不含实例标识**；实例级会使允许范围动态化，等同权限平台。〔阶段记录 L225-227；实施方案 §4.1；输出方案 Q34〕
- 主窗口身份对 `("main","main")`：D0-7 源码级成立，D1a-6 由交付宿主 `get_platform_info` 运行值逐项核对一致。〔阶段记录 L25、L252〕
- 输出宿主 `OUTPUT_HOST = ("pdf-output","pdf-output")` 由生产侧具名单点定义（`src-tauri/src/source_guard.rs`），**默认不在允许范围内**；允许范围 `ALLOWED_CALLERS` 只含主界面，静态、默认拒绝。〔阶段记录 L224-227〕
- 五个受保护命令（`select_native_open`、`select_native_save`、`read_native_text`、`write_native_bytes`、`release_native_file`）入口共用守卫 `ensure_allowed`，拒绝返回共享稳定码；`get_platform_info` 不受守卫限制，承担调用方身份回报职责（前端 strict schema 同步）。〔阶段记录 L228-231、L233-241；实施方案 §4.2、Q38、Q46〕
- D0-8 机制已录未验：附着式宿主的 `resolve_access` 以 webviews 或 windows 任一匹配即通过；该形态未创建、未调用。〔阶段记录 L26〕

### 1.3 通道与脚本执行

- **D0-5**：`invoke` 走 `window.__TAURI_INTERNALS__.invoke`，由 initialization script 注入，**不受页面 CSP `script-src` 约束**；`__TAURI__` 只是 `withGlobalTauri` 的全局命名空间。〔阶段记录 L23；实施方案 §18〕
- **D0-4**：async 命令可注入 owned `tauri::Webview`（`CommandArg` 无同步/异步约束）；注入 `WebviewWindow` 在调用方非 WebviewWindow 时失败。〔阶段记录 L21-22〕
- **TBD-11 定论（原生实测）**：原生受控脚本执行（WebView2 `ExecuteScript`）**不受冻结 HTML `default-src 'none'` 约束**；就绪判据（文档加载完成 + 字体已加载 + 图片解码 + 页面盒核对）全部成立，且**须带文档身份**（`is_target`——导航换文档时求值可能落在旧文档上）。〔阶段记录 L653-686〕

### 1.4 原生输出

- **D0-1**：`ICoreWebView2_7::PrintToPdf` 在 `webview2-com-sys` 声明、经 `webview2-com` 再导出可达，须走 sys 层；锁定版本下唯一路线（`windows 0.62.2` 不含 WebView2 绑定，不得混用其 COM 类型）。〔阶段记录 L17-18〕
- **TBD-12 定论**：输出路径由调用方给 `PCWSTR`，目标目录由我们选——**同目录临时文件 + rename 提交可行**；完成经回调 `Invoke(errorcode, result)` 送达，**不返回 operation 对象**（无须管理 Close）。〔阶段记录 L620-639〕
- 打印设置必须显式钉死：PageWidth/Height = 210÷25.4、297÷25.4 英寸、四边 Margin 0、无页眉页脚（样本有两条 `@page` 规则，页面盒 794×1123 px = 210×297 mm @96dpi）；`ShouldPrintBackgrounds=true` 只影响裁切标记。〔阶段记录 L641-647、L709-711〕
- **发起与等待分开**：COM 线程亲和，发起在 UI 线程、等待在后台线程——在 UI 线程上等就是自己等自己。〔阶段记录 L719；实施方案 §6.1〕
- 受控样本按路径 `file://` 加载归档原件，**不走 dev server**（注入 react-refresh/vite client 后的字节与登记 SHA-256 不是同一份）。〔阶段记录 L692〕
- **静默产出成立**（交付宿主第五次复跑）：就绪→打印 205821 字节→rename 提交→清理全程通过；隐藏宿主（`visible(false)`）可正常排版并打印。〔阶段记录 L750、L824-832〕
- 交叉编译检查固定为 `scripts/check-windows-com.ts`：COM 部分独立成不依赖 tauri 的模块，由临时小 crate 编译成 Windows 目标（编译的是仓库真文件）。〔阶段记录 L725-729〕
- **D7-1**：打印机制抽成可复用模块 `src-tauri/src/pdf_print.rs`（隐藏宿主载文档 → 原生读就绪 → COM `PrintToPdf` → 同目录临时 → rename 提交 → 关宿主）；产品入口 `print_native_pdf(html, key)`，目标由 `select_native_save` 授权给出（**路径只在原生侧可见**），打印完即释放授权，目标提交成功才 saved。〔阶段记录 L947-953〕

### 1.5 发行与构建形态

- **D0-9**（2026-11-02 核对）：当时发行脚本无 feature 开关、Cargo.toml 无 `[features]` 段。〔阶段记录 L27〕
- **现行形态**：D1b 引入 `pdf-probe` feature，**默认关闭、显式启用**；来源守卫不在 feature 之后，生产构建始终带守卫；D1b-5 已取得默认构建的运行证据（无探针事件与探针身份、主窗口受保护命令放行）。〔阶段记录 L294、L802-822〕
- app 构件缺 `custom-protocol` 特性**不是缺陷**：Tauri v2 CLI 直接启用依赖构件的特性，发行构建实测通过、前端确认内嵌。〔阶段记录 L785-800〕
- 输入面从环境变量换成 `conf/markflow.toml`（运行期入口读一次；当前目录必须是仓库根）；已归档证据不受影响，取新证据的步骤变了。〔阶段记录 L1013-1035；详见运行期配置文档〕

### 1.6 Web 路径与原生路径的本质差异（M9 取证）

- 同一份文档：Web 路径（`Microsoft: Print To PDF` 打印驱动）产出**"文档的照片"**——无字体嵌入、无文本层、整页 JPEG、体积大一个量级；原生 `PrintToPdf` 产出**"文档"**——字体全嵌入（子集）、有文本层与 `/ToUnicode`、矢量为主。〔阶段记录 L1085-1096〕
- **失败语义不同**：Web 写不进去目标时浏览器自己再弹一次对话框；原生一次说清（`print-not-committed`，旧文件未动、前后哈希相同）。〔阶段记录 L1119-1120〕
- M9 生产接入取证：六轮产品构建（feature=default）；原生三轮 saved、取消轮无打印命令、失败轮旧文件哈希不变；六格式（含字节格式）都走**原生保存对话框**。〔阶段记录 L1104-1129〕

### 1.7 阶段结论

- **D1 阶段结论（2026-11-04）：通过**。后果是"允许进入 D7 评估；不自动推进"。〔阶段记录 L892-894〕
- 证据总账（D1a 六条、D1b-1—6、D1c-1—5、D1d 人工核对）见[阶段记录](../acceptance/pdf-probe-stage-record-2026-11-02.md)"证据总账"表（引用不复制）；机器核对八条断言全通过、错误 0、告警 0。
- 结论的边界（不掩盖）6 条原文保留在阶段记录同节：D1b-2 内容逐字相符只有页面自述依据、PDF 文件不入库（留 hash 与环境）、交付宿主 Rust 1.98.1 非 CI 1.94.0、Windows 完整产品化保真归 D7、生产接线归 D8。〔阶段记录 L916-923〕

## 2. 探针怎么跑（指向既有操作说明，不复制）

- **操作步骤与排错**：[Windows 检查说明](../acceptance/windows-build-check-2026-11-03.md)——操作清单、产品形态打印、删能力清单对照、M9 取证、逐项检查表、"出问题时按这个顺序查"、本地交叉检查。
- **日志基座与机器校验器**：[日志基座设计](log-base-plan-2026-11-03.md)（证据形态与取信规则 §4—§5 为现行契约）；`scripts/pdf-probe-check.ts` 按 CLI 消费 `docs/acceptance/pdf-probe/` 的日志（用法与退出码见基座文档 §5.3）。
- **运行配置**：[运行期配置](runtime-config-2026-11-05.md)——`conf/markflow.toml`，当前目录须为仓库根。
- **样本生成**：人工在交付宿主执行 `bun scripts/pdf-probe-sample.ts`；**样本必须在与交付宿主相同字体环境生成**（度量不同则断行与页面盒不同，跨环境加载会重排溢出）。〔阶段记录 L108-116；实施方案 §18〕

## 3. 当前能力状态（截至 2026-12-19）

- **已验（运行级，交付宿主）**：D1a 六断言、D1b 六断言（含人工项阳性对照）、D1c-1—5、D1d 人工核对、D7-1 验收项（命名/取消/同目录临时提交/覆盖失败保护/清理/完整 PDF/字体与文本）、M9 生产接入六轮取证。见阶段记录证据总账与复验、M9 各节结论行。
- **未验/边界**（与[输出方案 §8.2 待验证类](export-outputs-formula-and-print-plan-2026-10-30.md)一致，引用不复制）：冻结 HTML 跨环境重输出版式一致性、PDF 成品跨机阅读保证（字体嵌入只是一层证据）、Windows 完整产品化保真的 D7 完整样本部分、Word/WPS 公式支持、macOS/Linux 原生 PDF（Future）、生产组合根接入（D8/M9）。
- 与 §8.2 措辞的出入见 §5 待复核。

## 4. 冻结样本与取证文件指针

- 固化样本：`docs/acceptance/pdf-probe/frozen-sample.html` + `frozen-sample.meta.json`；SHA-256 `78aff00c…50c0`；输入身份 `mdHash`/`renderConfigVersion` 与预期值见阶段记录"交接物（五项）"表（**只锁定输入，不证明内容正确或跨机一致**）。
- 取证轮次归档（探针轮、默认构建轮、阳性对照、删能力清单对照、配置文件输入面复验、取消/失败轮、M9 六轮）与各 `meta.json` 均在 `docs/acceptance/pdf-probe/`，清单见[阶段记录](../acceptance/pdf-probe-stage-record-2026-11-02.md)"关键取证文件索引"节；`scripts/pdf-probe-check.ts` 按 CLI 消费这些文件，路径引用须保持有效。
- 产出的 PDF 文件不入库：留字节数/hash 与环境记录（归档 meta 的 `pdf_inspection`）。〔阶段记录 L920、L1067〕

## 5. 待复核

1. D0-9 的"发行无 feature 开关"是 2026-11-02 结论；D1b 之后存在 `pdf-probe` feature（默认关闭），发行形态以 §1.5 现行形态为准。
2. 已收口（2026-12-20）：实施方案 §8「装配缺陷与隔离失败」判读对照表六行已逐条并入[Windows 检查说明 §4](../acceptance/windows-build-check-2026-11-03.md)排查表（1 行原已承接、5 行增补，行内注明迁入来源）；实施方案随删除轮 R3 移出主树。
3. 阶段记录原"交付宿主取证步骤"（原 L419-474）与 Windows 检查说明 §2 的步骤是否完全等价，未逐条比对；删流水前该疑点保留于此。

（原第 1 条已于 2026-12-19 定夺收口：输出方案 §8.2 待验证类首两条的"未实施/待 D1 实测"快照已按阶段记录更正为"已实施并通过"（D1 通过 2026-11-04）并指向本文 §3/§5，不再待复核。）
