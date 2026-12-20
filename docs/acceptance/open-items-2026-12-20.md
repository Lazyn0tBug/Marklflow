# 未决与待验清单（2026-12-20）

- **职责**：全仓唯一一处"还没收口"的清单——真机验证 / 发布门槛 / 产品决定 / 待复核四类；取代散在各评审与验收清单里的未结项记录，随收口逐条销账。
- **分界**：本清单收**验收与真机侧**；设计/依赖/规划侧未决项见[现行架构说明 §8](../design/architecture-2026-12.md)。
- **来源**（2026-12-20 逐源提取）：ex-w0 / word-wps / tauri-c-a / tauri-m3 / m5-b4 五份清单、export-pdf 结案评审、native-print-paper-size 复核、OS 兼容审计 §六/§七、third-party-boundary-x 门槛。所引评审原档随 1.0.0 清理轮 R5 移出主树（git 历史可回溯）；acceptance 清单仍在盘，销账时回填。
- **证据档核查**（2026-12-20）：`docs/acceptance/` 下五份清单均无回填证据档 ⇒ 全部视为未执行。

## 一、真机验证（19）

1. EX-W0 macOS 保存矩阵两行（MathML/SVG × 浏览器打印存 PDF）待验（ex-w0 清单 :56-57）。
2. EX-W0 Windows 保存矩阵四行待验；MPTP 默认名已有终局证词（浏览器+MPTP+默认名空白），但实际路径/探针 JSON/文件级核验缺（ex-w0 :65-68）。
3. EX-W0 取消：每个输出目标各取消一次，取消位置/是否产生文件/能否重新导出待填（ex-w0 :102-104）。
4. EX-W0 整份证据档未落盘（探针 JSON、保存矩阵、文件级核验、取消、截图、未验证项与限制）（ex-w0 :111-127）。
5. Word/WPS 原生公式 9 步人工验收 × macOS Word / Windows Word / WPS 未跑；证据落点不存在（word-wps 清单 :34-43,65）。
6. 【已销账 2026-12-20】桌面壳 C(a) 环境表：Windows 11 家庭中文版 10.0.26300 x64、WebView2 Edge 159.0.4402.55、直接运行 release exe、0.9.9——已回填 c-a 清单 §1。
7. 【已销账 2026-12-20】桌面壳 C(a) 整份执行完毕：§2 7/7（A4 分页初验异常已修复并真机复验，见 c-a 清单 §6）、§3 导出三连（DOCX/HTML 原生保存框 →「文档」目录成功；PDF 系统打印面板交接、面板内取消不可观测——设计如此，`exportService.ts:337-340`）、§4 桌面边界（缩放阈值按设计生效 ✓、退出无残留 ✓、重启回上次文档 ✓；主题呈现两处现象记录在 c-a §6 后记，另批处理）（c-a :32-64）。
8. M3 原生 I/O 取消记录待填（"未选择…无法区分主动取消与系统弹窗故障" + 应用侧有无别的提示）（m3 清单 :61-63）。
9. M3 跨 OS 七行 × 每 OS 待填（选择器外观/默认目录、保存框默认名扩展名、覆盖询问、占用/只读、新建目录 ACL、中文空格路径、磁盘核对）（m3 :73-79）。
10. M5-b4 六条真机操作（写回落盘、门两分支、状态区文案、关闭只问写回、冲突三选一、另存为与归属）待填；单平台通过只计该平台（m5-b4 :136-141）。
11. 本地资源 GUI 真机轮：绑定文档+相对图片 → 流式与 A4 预览、状态区计数、日志 `read_native_resource` 两字段、换绑旧字节淘汰、另存其它目录（local-resources-evidence :55）。
12. 桌面壳真机"选 A3 ⇒ 导出 PDF 页面是 A3"无真机证据；代码链已读出接通（原 native-print-paper-size :70-71）。
13. `accept` 扩展名前导点：WebView2 未真机验过（Chromium/Edge 已证必须带点；真机导出一次即判）（原 OS 审计 :112）。
14. Windows 桌面构建点日志入口 → 文件管理器打开 `log` 子目录（原 OS 审计 :117）。
15. 打印取消 / A3 纸张 / 标签"答否"三条在真机上等（原 OS 审计 :118）。
16. 删掉当前打开的文档 → 工作区落到下一个 + 删除确认框在桌面宿主真的弹出（原 OS 审计 :122）。
17. 生产包里失败日志定位串形态取证（bundle 内位置 ≠ 源文件与行）（原 OS 审计 :123）。
18. 日志通道真机验收：真实 Windows"默认关闭/显式开启"两轮落盘 + 有效配置（原 OS 审计 :128）。
19. M3 原生 I/O 系统选择器交互与跨 OS 验收整块未补（原 OS 审计 :124）。

## 二、发布门槛（6）

1. 验收总闸 `fullAcceptancePassed` 仍为 false：EX-W0 原生 PDF 文件/默认名/取消、原生字节保存磁盘/覆盖/权限、Word/WPS 人工显示、跨 OS、干净安装、远端 CI 全部待补或未执行（原 third-party-boundary-x :22）。
2. M3 评审整块保留未过：跨 OS 真实替换/权限/文件系统差异、远端 CI、安装包、系统 PDF 文件与默认名（原 OS 审计 :127）。
3. persist 替换原子性与权限/ACL 继承只在 Windows 开发机测过；断电持久性不做承诺（原 OS 审计 :126）。
4. 系统选择器只给 Option 无错误通道 ⇒ "取消"与"对话框故障"不可区分；不得以 mock 代替真实验收（原 OS 审计 :125）。
5. 桌面壳与桥接：Windows release/bundle、macOS/Linux、远端 CI 未验（原 OS 审计 :129，自 M1 迁入）。
6. macOS/Linux 的 `F_GETPATH`/procfs 路径语义断言只在 Windows 实跑（local-resources-evidence :56）。

## 三、产品决定（4）

1. 导出路径总长可超 Windows MAX_PATH 260 ⇒ 长路径支持（`\\?\` 或 `longPathAware`）是产品决定（原 OS 审计 :111）。
2. UTF-16（Windows 原生编码）文件被拒 ⇒ 两端一起改与否待定（原 OS 审计 :106）。
3. 打开目录路径带逗号打不开（cmd.exe 转义语法误用于 explorer spawn）⇒ `ShellExecuteW` 改向待定（原 OS 审计 :107）。
4. 工作台浅色主题目前是"外壳级"（根底色、`color-scheme`、消息模块三处跟随），面板与顶栏是硬编码深色调色板（全库仅 8 处 `dark:` 变体）⇒ 完整浅色皮肤（token 化或逐组件补浅色档）是设计级产品决定（2026-12-20 C(a) §4 发现，现象见 c-a 清单 §6 后记；本批只修了流式预览纸面与浅色背景的区分）。

## 四、待复核（15）

1. PDF 平台侧取名机制定下来后，平台侧那句话"再改一次"（export-pdf 评审 :193-194 义务，由该档承载至其移出；此后本清单承接）。
2. `pdfDelivery.ts` 注释与平台证据冲突待改（export-pdf 评审 :195）。
3. 浏览器导出整批报错 `error_category=export-failed` 原因未定位（export-pdf 评审 :199）。
4. CI-20 / CI-21 仍未定位（见 ci-incidents）。
5. PDF 交付字体与文字层：浏览器路径（无文本层）与原生路径（全嵌入）不同 ⇒ 承接见 D8/M9 接入计划 §2（export-pdf 评审 :184）。
6. `useInputGate` 的 `WheelEvent.momentum` 是否"只在 macOS 才对"无证据；猜着改会把真实滚动判成惯性（原 OS 审计 :105）。
7. pdf_print 暂存 HTML 删不掉时错误被丢、留 `%TEMP%`、暂存名可预测 ⇒ 改法与真机证据缺（原 OS 审计 :108）。
8. files/access.rs 引用令牌 `canonical_name` ⇒ 大小写不敏感文件系统一份文档裂两份；归一在授权层（原 OS 审计 :109）。
9. pdf_print `file_name()` 为空时 `with_file_name("")` 指向目录（小改，与上条一起）（原 OS 审计 :110）。
10. 原生 PDF 打印宿主输入面扩大时守卫复核（探针能力结论 §1.1 双保险边界）。
11. third-party-boundary-x 结尾"尚未提交"状态句疑已被后续提交解决，销账时核并删（原 third-party-boundary-x :3）。
12. workbench-ui-design 步骤 8（输出层 mm/pt 整体审计）完成与否待判：无独立实施记录、paperSizes mm 有反证；判据是纸的物理属性统一到 mm/pt、其余保留绝对单位（导出产物在任何浏览器字号设置下渲染一致）（原 workbench-ui-design §9，随 R6b-2 修剪迁入）。

**分页状态栏批次遗留（2026-12-20，代码已收口，状态栏已升为解耦状态显示台）**：

13. 【已收口 2026-12-20】App 状态 `pagedOverflow` 已移除：溢出读数迁入 `PreviewView.overflowPages`（`WorkbenchPreviewRuntime.reportOverflow` 去重持有），同时将底部 `StatusBar` 重构为领域无关的解耦状态显示台（`src/application/status/` 纯模型与投影 + `StatusBoard` 通道注册表 + `StatusBoardProvider` / `useStatusChannel`），`preview.pagination` 通道直连 `runtime`/`workbench`/`sessions`，`check:layout-readings` 复绿。
14. 【已收口 2026-12-20】`tests/e2e/workbench-source-scroll.spec.ts:1629/:1656` 已改定位到状态显示台钩子 `[data-pagination-total]`。
15. 【已修复待浏览器复跑 2026-12-20】两条几何用例根因均已定位并修复：① 适宽用例（review-pagination :116）24px 差额是误量含 `.mf-view` 左右 12px 内边距的容器 `clientWidth` ⇒ 改为量流内全宽舞台 `stageRef.clientWidth`（天然扣除内边距与纵向滚动条并由 `ResizeObserver` 监听）；② `INV-PAGE-5`（parity :26）1px 页高差额是 CSS `zoom` 在 Blink 中对 297mm（1122.52px）做缩放像素量化（约半数面板宽下 `offsetHeight` 落到 1122）⇒ 改为纯显示变换 `transform: scale(fit)` 配合 `mf-pagination-frame` 显式缩放盒与 `overflow: clip`（`overflow-clip-margin: 6px` 保纸缘阴影），布局 `offsetWidth`/`offsetHeight` 在任意缩放比下恒定。注：当前容器无 Chromium，待有浏览器的环境复跑 4 条 e2e 销账。
