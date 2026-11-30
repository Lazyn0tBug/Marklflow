# Changelog

记录已提交的产品变更；产品版本与设计文档修订号独立。`0.9.1`基于`0.9`，发布在`html`分支，不代表已合并至`main`或通过1.0正式验收。

## Unreleased

### 工程与可靠性

- 新增 `Rust build macOS` job（macOS 上原生侧的两种 feature 形状各跑一遍 clippy 与测试）⇒ ⇒ macOS 那一列不再只在开发机上验 ⇒ ⇒ ⇒⇒
- 撤掉 `CI lint` 那道门（actionlint + zizmor）⇒ ⇒ **它依赖在线服务**（zizmor 的在线审计要打 GitHub API ⇒ ⇒ actionlint 的发布件要运行时下载）⇒ ⇒ 网络一抖那道门就跑不了 ⇒ ⇒ ⇒⇒ actionlint 改为**本地**工具 ⇒ ⇒ 四个必需检查（`Typecheck and build`、`Rust build`、`Rust build macOS`、`Windows build`）⇒ ⇒ ⇒⇒

- 完整审查严格化分支：补齐新增JS拒绝与编译负契约，修复MathJax正常公式文本误判、同步工厂和会话边界，以及Paged.js部分初始化/活动任务/加载超时/宿主清理与错误聚合；本地76单元、22 Chromium通过，未推送。

- 在本地 typescript-strict 分支开启 strict、noUncheckedIndexedAccess、exactOptionalPropertyTypes，明确源码/测试/配置检查范围。
- 分离 typecheck 与 Oxlint 基础 lint，接入 check/CI；修复空集合、索引、正则捕获及精确可选字段。
- 收紧 MathJax/Paged.js 运行时边界，校验能力、输出和清理生命周期；引擎版本保持不变。
- 本地 0.9.2 标签标记上述严格化之前的 HTTP 修复基线，标签/分支未推送。

### 修复

- 修复非安全HTTP环境没有`crypto.randomUUID()`时解析器崩溃：降级使用`crypto.getRandomValues()`生成128位随机标识，不使用Math.random。
- 修复同环境没有`crypto.subtle`时图片资产哈希/导入导出失败：优先原生SHA-256，缺失时使用已有hash.js依赖的SHA-256兼容路径。
- 增加API缺失单测与真实非安全HTTP来源的预览、公式、图片导出、哈希和重导入回归。已发布0.9.1标签保持不变，修复位于html分支后续提交。

## [0.9.9] - 2026-11-30

架构重构分支 `architecture-refactor` 上的**第一个标签** ⇒ ⇒ **它触发的是构建路径，不是发布**：tag 只让 CI 产出并上传产物（tauri-action 不带 release 入参 ⇒ ⇒ 不发 GitHub Release ⇒ ⇒ 许可清单与校验值不在这条路径上 ⇒ ⇒ 见设计文档的发布内容要求）⇒ ⇒ 产物按提交 SHA 归档、保存 14 天 ⇒ ⇒ ⇒⇒ 应用内版本与标签同为 `0.9.9` ⇒ ⇒ 产物名带 `MarkFlow_0.9.9_…` ✓。

### 工程与可靠性

- 原生侧的平台机制收进一个模块（`src-tauri/src/platform.rs`）⇒ ⇒ 业务文件里一处平台分支都不剩 ⇒ ⇒ 静默打印能力与文件权限按平台统一 ⇒ ⇒ 加一个平台只改这一个文件 ✓。
- 跨平台语义统一：授权"只读当写用即作废"那条规则从 Windows 专属实现里提到共享层 ⇒ ⇒ 每个平台跑的是同一组断言 ⇒ ⇒ 平台差异只剩机制 ✓。
- 原生侧纳入日常档与 CI：工具链钉住 1.94.0（本地与 CI 同一个）⇒ ⇒ 格式门 ⇒ ⇒ 默认与 `--all-features` 两种 feature 形状各跑一遍 clippy 与测试 ✓。
- CI 补上 Linux 原生构建、Windows 默认构建 lint、工作流自身的门（actionlint + zizmor）⇒ ⇒ 工作流文件自己也有人看 ✓。
- 分支保护（ruleset `CI required`）⇒ ⇒ 五条 job 是 `main` 的必需检查 ⇒ ⇒ 无人可绕过 ⇒ ⇒ 一条会被跳过的门比没有门更糟 ⇒ ⇒ 所以不留后门 ✓。
- 故障档案补到 CI-16 ⇒ ⇒ 每条写清现象/原因/修法/下次怎么早发现 ⇒ ⇒ 含"上一轮说验过了、这次却红了"那条（结论建立在猜测上 ⇒ ⇒ 本地只跑一种形状）✓。

### 版本

- 加一条**版本门**（[scripts/check-version.ts](../scripts/check-version.ts)）：几处版本必须相等 ⇒ ⇒ CHANGELOG 必须有当前版本那一节 ⇒ ⇒ **版本号要满足 MSI 的预约束** ⇒ ⇒ ⇒⇒ 预发布标识必须是纯数字且 ≤ 65535 ⇒ ⇒（Windows Installer 的 `ProductVersion` 是四段数字 ⇒ ⇒ tauri 把预发布号放进第四段 ⇒ ⇒ `0.9.9-pre1` 打不出 MSI ⇒ ⇒）⇒ ⇒ 这一条在推 tag 之前就能看出来 ⇒ ⇒ 不用等三个平台的 runner 跑完才发现 ✓。

## [0.9.1] - 2026-10-25

### 新增

- 归档完整总体设计方案V0.2.10及配套版本规划，增加文档导航；保留原始设计版本与日期。
- 补齐HTML兼容性契约、unified语义解析、共享文档CSS、命名容器及静态HTML/打印/DOCX适配路径。
- 支持冻结文档及导出选项、完整公式/图表渲染、图片资产封装与哈希/许可校验、单文件HTML离线及源载荷往返。
- 引入Paged.js自动分页适配、资源就绪屏障与独立打印宿主；CI增加单元和生产浏览器测试及证据上传。

### 修复

- 修复DOT环图死循环、GFM任务状态丢失、未支持内容静默删除、SVG外部URL策略和引用重写问题。
- 修复SVG图片未封装/解码、资产许可丢失、公式跨文档状态污染及未知命令假成功。
- 修复DOCX混合容器正文、列表起始编号、段落、内部锚点和显式分页映射；无适配能力明确阻断。
- 修复分页器覆盖容器查询、打印隐藏规则泄漏至应用、长表格/代码溢出及超时清理竞争。
- 修复最后视图隐藏、宽度配置弹窗、保存恢复、公式偏好及双向滚动事件竞争。
- 移除审查看板固定“100%通过”和1.0就绪结论，改为真实冻结样本检查与明确未验说明。

### 验证

- 2026-10-24的本地审查基线：37项单元/契约、19项Chromium生产浏览器测试及类型检查、生产构建通过。
- Windows Chromium 156.0.8078.4：验证离线HTML、源载荷往返、7种视图组合、设置弹窗、保存恢复、同步滚动及DOCX结构。
- 普通样本A4 PDF为1页、长样本8页，检查全部90行表格、140行代码及文末文字；查看首末页。历史验证指纹对应审查提交，不将版本号与文档归档更动冒充重新执行的功能验收。
- 0.9.1提交的实际CI结果以GitHub Actions为准；本文件不预先声明远端通过。

### 已知限制

- Word/WPS的实际显示与编辑、原生系统打印/实体打印、其他浏览器和Tauri未验；OpenXML结构验证不代替阅读器验收。
- MathJax保持3.2.2；复杂宏、前向引用、复杂MathML、全部图型与字体覆盖未穷尽。DOT为有限语法实现。
- 原始MathML、跨行表格及特殊编号的DOCX映射明确unsupported；公式/图表为静态图片，不是OMML。
- H2–H4、PPTX/EPUB、高级编辑器/字体模板与专项性能优化不在此版本实施；导出HTML离线不等于整应用PWA离线。

## [0.9] - 2026-10-24

- 建立初始GitHub仓库及类型检查、构建和产物上传CI，保留`0.9`标签作为HTML改造前基线。
- 基线提交：`fae43767c2fc5f4d0957b0c610f573e2bfda661f`。
- 本节为已有标签的追溯记录，不将当时实现视为1.0正式验收完成。

[0.9.9]: https://github.com/Lazyn0tBug/Marklflow/compare/0.9.8...0.9.9
[0.9.1]: https://github.com/Lazyn0tBug/Marklflow/compare/0.9...0.9.1
[0.9]: https://github.com/Lazyn0tBug/Marklflow/tree/0.9
