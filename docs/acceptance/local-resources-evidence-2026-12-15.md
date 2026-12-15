# 本地资源 M6a/M6b/M6c 层验收证据（2026-12-15）

- 范围：设计《本地资源支持》M6a（目录能力与限量读取）、M6b（资产快照与预览）与 M6c（导出与打包消费冻结输入）的**自动化层验收**；GUI 真机轮另记（见 §5）。
- 机器：Windows 11 / NTFS / rustc 1.94.0（`check:toolchain` 与 CI 同款 ✓）。
- 设计条目引用均指《本地资源支持》设计文档。

## 1. 命令身份与来源守卫（M6-9）

| 证据 | 位置 |
| --- | --- |
| 枚举 + 稳定名 `read_native_resource` + 名称往返 | `src-tauri/src/commands.rs`（枚举与 `command_name`，测试 `the_log_name_of_a_command_is_the_name_the_page_sends` 覆盖 12 命令） |
| 注册 | `src-tauri/src/lib.rs`（`generate_handler!`） |
| **运行期取证** | `src-tauri/src/files/ipc.rs` 测试 `diagnostic_ids_preserve_business_results_source_guards_and_log_redaction`：`read_native_resource` 的 `source_decision` allow/deny、`operation_result`、命令名、call_id 脱敏进入**同一份捕获式日志夹具**——与既有命令同一标准 |
| 失败形状 | `NativeFailure{code, limitBytes?}`；`limit_for(ReadNativeResource) = RESOURCE_READ_LIMIT`（测试 `the_size_failure_carries_the_limit_of_its_command`） |

## 2. 目录授权、边界与读取（M6-2、M6-6~M6-8、M6-12 的端口部分）

`src-tauri/src/files/resource.rs` 内联测试 10 条，全部在**真实 Windows 文件系统**上执行（本机允许创建符号链接——链接拒绝用例真跑了，不是跳过）：

- 词法拒绝：绝对引用（盘符 / UNC / 盘符相对 / 根）、`..` 走出基准、**反斜杠穿越**（`sub\..\..\outside.png`，路径替换证据）、空与 NUL
- 链接拒绝：目录内指向目录内的符号链接（`resource-link-rejected`）
- 同句柄语义：打开后经 `GetFinalPathNameByHandleW` 取最终名、`under_baseline` 逐分量边界（Windows ASCII 折叠、非 ASCII 保守拒绝——2026-12-15 已定）
- 预算：`min(剩余预算, 单项 10MiB)` 截断后拒绝（`file-too-large`）；合计 25MiB 逐项归因
- 事实归类：目录 / 缺失 / 未知 key 各归稳定码
- 能力门：`IS_AVAILABLE`（Windows/macOS/Linux 各有机制，其余平台明确 `resource-read-unavailable`，M6-12）

契约对账：`docs/contracts/file-read.json` 的 `resourceReadBytes: 10485760` 与 `files/mod.rs` 常量相等（测试 `the_limits_match_the_shared_contract`）。

## 3. M6b 层验收（预览侧，交叉引用）

| 断言族 | 位置 |
| --- | --- |
| 角色分派 / 待处理 / 不可用 / SVG 读后净化与命名空间 / 预算 / `use` 外链（M6-1/2/3/6/7/8/14 的层部分） | `tests/unit/local-resources.test.ts`（12 用例） |
| 远端按引用归因 / 签名一致性 / 流截断 | `tests/unit/image-signature.test.ts`、`document-assets.test.ts` |
| 状态区计数行（M6-3 UI 断言） | `tests/unit/sync-status-row.test.ts`（资源行用例） |
| 端口装配语义（未安装报错 / 装配存在性） | `tests/unit/engine-ports.test.ts` |
| 分页定向 e2e 冒烟（SharedDom 搬迁后） | `pagination-shared-dom.spec.ts` + `paginated-preview-parity.spec.ts` 4/4 ✓ |

## 4. M6c 层验收（导出与打包，2026-12-15 第二轮）

| 断言族 | 位置 |
| --- | --- |
| **冻结语义**（M6-10/M6-13 ✓）：接受时刻字节固定、换绑后新集合才读新字节；在途准备锚定（等它、共用其读取）；冻结不写回会话缓存（导出是只读消费者） | `tests/unit/export-resource-freeze.test.ts`（5 用例，`ResourceSet.freeze` 同步段拷缓存 + 锚定 `inFlight`） |
| **导出与打包只消费已组织的资源**（§2 组织修订 ✓）：`exportContent` / `markdownBundle` 不再直调 `collectAssets`，端口签名携带 `AssetOrganizer`；缺省为无状态组织（无本地、不落缓存） | 同上 2 用例（stub 上下文断言产物 = 组织产物）；`export-service.test.ts` 断言端口收到**冻结形态**（≠会话集合） |
| **冻结点在"接受操作"**（§2 ✓）：`ExportService.run` 同步段 `freeze()`；预告（页数 / DOCX 降级项）传会话集合本身 | `src/application/exports/exportService.ts`（`ExportInput.resources` 必传） |
| M6-4/M6-5/M6-7（内联完好、无绝对路径、超限明确失败） | 门禁 `assertNoUnresolvedResources` 两条路径 + `html-export.spec.ts` 真实下载断言 |
| **定向导出与打包 e2e** | `bun run test:e2e:export`（新脚本，5 文件 14 用例 ✓） |

**语义修正（随 M6c 裁定）**：内嵌 `data:` 声明与签名不符，从整档抛错（M6b 的旧断言）改为**按引用收集**（`resource-signature-mismatch`）——源文本里的引用与远端引用同地位，预览不因单条失败而整档失败（§2 组织修订 ✓）；文档模型清单的损坏仍由 `verifyAssets` 抛出。取证过程：基线对照（fc58d11 绿）→ 失败截图 → 页面可见文本探针定位到 `assertImageSignature` 抛错；矛盾双方（unit 旤断言 vs e2e 期望）按设计总则裁定。

**门禁演进**：`enginePublicModules` 白名单加入 `resourceSet`（引擎公开面第二次使用；过渡形态，R4 门面落正式成员——见《引擎抽取方案》§3.1）。

## 5. 未完成（挂起项）

- **GUI 真机轮**（人工核对）：绑定文档 + 相对图片 ⇒ 流式与 A4 预览显示、状态区计数、应用日志出现 `read_native_resource` 的 `source_decision=allow` 与 `operation_result=ok`；换绑后旧字节淘汰（M6-11 的真机面）；另存到其它目录时的同目录提示（M5-10 联动）；改图后刷新前导出、显式刷新后进行中导出仍用旧字节（M6-10 的真机面）。
- macOS / Linux 平台的 `F_GETPATH` / procfs 路径：CI 三平台构建过，语义断言目前只在 Windows 实跑。

## 6. 门禁

- M6a/M6b 轮：`bun run check:rust` 全绿（工具链核对 → fmt → 两种 feature 形状测试 → 双档 clippy → Windows 交叉检查）。
- M6c 轮：`bun run lint` exit 0；`bun run test:unit` 179 文件 / 1282 用例全绿；`bun run test:e2e:export` 14/14。
