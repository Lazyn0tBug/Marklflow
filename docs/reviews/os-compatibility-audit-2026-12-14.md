# 操作系统兼容那一轮：发布目标上几乎什么都没跑（2026-12-14）

## 一、为什么查这个

用户的要求：**检查代码和配置中的操作系统兼容性，避免只在 macOS/Linux 可用**。

⇒⇒ 这个应用**发布目标是 Windows** ✓ ⇒⇒ 于是"兼容"有两头 ⇒⇒⇒④
⇒⇒⇒④ 一头是**在 Windows 上不能坏** ✓ ⇒⇒ 另一头是**不能有只在 macOS/Linux 上才有的东西** ✓ ⇒⇒⇒④

## 二、怎么查的

划成**四个互不重叠的面**，各派一路去查 ⇒⇒ ⇒④

| 面 | 范围 | 查什么 |
| --- | --- | --- |
| 原生侧 | `src-tauri/src/**` | 路径 ✓ 文件名 ✓ 文件系统语义 ✓ 编码 ✓ 进程 ✓ `cfg` 分支 ✓ |
| 应用侧 | `src/**` | 快捷键 ✓ 文件名 ✓ 下载 ✓ 编码 ✓ 本地化与时区 ✓ 存储 ✓ |
| 测试 | `tests/**` | POSIX 路径 ✓ 大小写 ✓ 行尾 ✓ 权限 ✓ 时钟 ✓ Playwright ✓ |
| 门禁与配置 | `.github/**` ✓ `package.json` ✓ `scripts/**` ✓ 配置文件 ✓ | POSIX shell ✓ CI 矩阵 ✓ 跳过式门禁 ✓ 路径大小写 ✓ |

⇒⇒ 出 **44 条候选** ⇒⇒ ⇒④
⇒⇒⇒④ **我自己复核了最关键的那些** ⇒⇒ 报告里标"已核"的是打开代码确认过的 ⇒⇒⇒④
⇒⇒⇒④ 其余是各路读出来的 ⇒⇒ **没复核** ⇒⇒ 动手前要再核一遍 ⇒⇒⇒④

## 三、最要紧的一条

**发布目标上几乎什么都没跑** ✓ ⇒⇒ ⇒④

⇒⇒⇒④ 前端那一整条链（类型 ✓ 排版 ✓ 那十九道门 ✓ 单测 ✓ 构建 ✓ 端到端 ✓）**只在 `ubuntu-24.04`**（`ci.yml:21` ✓）⇒⇒ ⇒④
⇒⇒⇒④ 原生侧在 ubuntu ✓ 与 macOS 上跑（`ci.yml:130` ✓ `ci.yml:197` ✓）⇒⇒ ⇒④
⇒⇒⇒④ `windows-latest` 那条 job（`ci.yml:252` ✓）**只做交叉编译与一条 clippy** ✓ ⇒⇒ **没有 `cargo test`** ✓ ⇒⇒ ⇒④
⇒⇒⇒④ 而那道交叉编译的门**缺件时跳过并 exit 0**（`check-windows-com.ts:226` ✓ `:233` ✓）⇒⇒ ⇒④
⇒⇒⇒④ ⇒⇒ 那个 job 可以在"**一行 Windows 代码都没编过**"的情况下是绿的 ⇒⇒ ⇒④

⇒⇒ 所以下面那些不是"零散的兼容问题" ⇒⇒ 是**在这台 macOS 上永远看不见**的问题 ⇒⇒⇒④

## 四、这一轮改了哪些（门禁与两处产品行为）

### 门禁先能在 Windows 上跑

| 改了什么 | 文件 |
| --- | --- |
| PATH 用**平台自己的分隔符**切 | `scripts/check-toolchain.ts:68` ✓ `scripts/check-windows-com.ts:344` ✓ |
| 缺件时**本机跳过 ✓ CI 里失败** | `scripts/check-windows-com.ts`（`skipIsFailure` ✓） |
| `clean` 去掉 `rm -rf` | `scripts/clean.ts` ✓ `package.json` ✓ |
| 原生档里带上 Windows 那道门 | `package.json` 的 `check:rust` ✓ |

⇒⇒ **为什么 CI 里不能跳过** ✓ ⇒⇒ 那道门是 Windows 那半边**唯一**的编译证据 ✓ ⇒⇒
⇒⇒ 跳过 ⇒⇒ 恒绿 ⇒⇒ **一个恒绿的检查比没有检查更糟** ✓ ⇒⇒⇒④

### CI 在发布目标上真的跑

- 新增一条 `Windows check` ⇒⇒ 前端那一档（类型 ✓ 排版 ✓ 门 ✓ 单测 ✓）在 `windows-latest` 上跑一遍 ⇒⇒⇒④
- Windows 那条 job 补上**工具链那道门** ✓ **格式** ✓ **测试**（`cargo test --locked` ✓）⇒⇒⇒④
- 交叉检查改走 `bun run check:windows` ⇒⇒ 与本地是同一道门 ⇒⇒⇒④
- `.github/ruleset.json` 加上那条新 job ⇒⇒ 必需检查与 job 显示名一一对应 ⇒⇒⇒④

### 四条在 Windows 上必红的单测

`tests/unit/capture.test.ts:149` ✓ `failure-through.test.ts:52` ✓ `failures.test.ts:138` ✓
`export-root-failure.test.ts:24` ⇒⇒ 都按 `/src/` 匹配栈帧 ⇒⇒ **Windows 的栈帧是反斜杠** ⇒⇒
⇒⇒ 一条都不匹配 ⇒⇒ 定位串永远是空的 ⇒⇒ ⇒④

⇒⇒ 改成**分隔符无关**的判法（`tests/unit/ourSourceFiles.ts` ✓）⇒⇒ ⇒④
⇒⇒ 两条否定断言（`not.toContain('platform/failures.ts')` ✓）也一并改成两种写法都认 ⇒⇒⇒④

### 那个重做的快捷键

**此前在真浏览器里是死的** ✓ ⇒⇒ 按住 Shift 那个键是大写的 `Z` ✓ ⇒⇒
⇒⇒ 判 `e.key === 'z'` ⇒⇒ 那一条**永远不成立** ✓ ⇒⇒ ⇒④

⇒⇒ 判法抽到应用层（`src/application/workspace/editorShortcuts.ts` ✓）⇒⇒ ⇒④
⇒⇒ **只判小写** ✓ ⇒⇒ CapsLock 开着也一样 ✓ ⇒⇒ ⇒④
⇒⇒ 顺带把 **Windows 习惯的 `Ctrl+Y`** 也认了 ⇒⇒ ⇒④
⇒⇒ 工具栏那几个提示改成"Ctrl/Cmd+…" ⇒⇒ 不再在 macOS 上说一个不起作用的键 ⇒⇒⇒④

## 五、这一轮的一个教训

**端到端看不出来** ✓ ⇒⇒ ⇒④

⇒⇒⇒④ **测试台的合成事件给的是小写** ✓ ⇒⇒ 真浏览器里按住 Shift 那个键是大写的 `Z` ✓ ⇒⇒ ⇒④
⇒⇒⇒④ ⇒⇒ 端到端那条只能证**接线**没断 ⇒⇒ 那条大写的规则**只有单测能证** ⇒⇒ ⇒④
⇒⇒⇒④ ⇒⇒ 两样都要有 ⇒⇒ 端到端证"按下去有反应" ✓ 单测证"大写也认" ✓ ⇒⇒⇒④

## 六、这一轮又改了哪些，还差哪些

### 已经改掉的（都有先证明它能红的证据）

| 原来那条 | 现在 |
| --- | --- |
| `src/core/platform/web/byteDelivery.ts` 同一拍就放掉那个 URL ⇒⇒ Chromium 与 WebView2 会把下载掐掉 ⇒⇒ **而那是 Windows 桌面壳唯一的导出路径** | 延后一秒再放（页面自己发的那条早就是这么写的 ✓） |
| `src/presentation/workbench/useDocumentDerived.ts` 字符数把行尾那个回车也算进去 | 不算了 ⇒⇒ CRLF 文档的字数与 LF 文档一样（`INV-IMPORT-7` ✓） |
| `src/components/editor/Editor.tsx` 镜像层留着行尾那个回车 ⇒⇒ 量的与用户看到的不是同一份 | 两处都先归一（`INV-IMPORT-7` ✓） |
| `src/application/exports/exportFile.ts` 255 字节的预算没给 `_001.png` 让位置 ⇒⇒ ZIP 条目超限 ⇒⇒ Windows 与 macOS 上解不开 | 基名让出后缀那几字节 ⇒⇒ 重新洗一遍 |
| `src/core/platform/sourceImport.ts` 文档键用原样的文件名 ⇒⇒ **大小写不敏感的文件系统上**同一个文件是两个文档 | 名字按小写找 ⇒⇒ 内容摘要还在 ⇒⇒ 内容不同仍是两份（`INV-IMPORT-8` ✓） |
| `src-tauri/src/files/io.rs` 只映射 `NotFound` 与 `PermissionDenied` ⇒⇒ **Windows 的锁**落成"未归类" ⇒⇒ 那条"在、但写不进去 ⇒⇒ 建议另存"的状态在 Windows 上从来没到过 | 共享冲突与锁冲突 ⇒⇒ 归到 `native-permission-denied` ⇒⇒ 那一档状态到得了 |
| `src-tauri/src/files/ipc.rs` 保存名校验漏了 Windows 的保留设备名 ✓ 尾点尾空格 ✓ `:` | 补齐 ⇒⇒ 有一处判法（`is_usable_file_name` ✓）⇒⇒ 带扩展名的 `CON.txt` 也是那个设备 ⇒⇒ |

⇒⇒ 前一条的**证据在那一侧是红的** ⇒⇒（那条原生用例在改动前会红 ✓）⇒⇒⇒④

### 还差着的

| 位置 | 现象 | 为什么这一轮没动 |
| --- | --- | --- |
| `src/presentation/workbench/useInputGate.ts` | `WheelEvent.momentum` 是 **WebKit 专属的字段** ⇒⇒ Chromium 上恒为 undefined ⇒⇒ 每次滚轮都算真输入 | **它是不是"只在 macOS 上才对"还没有证据** ⇒⇒ 代码里的注释说 macOS 的 WKWebView **也不给**这个字段 ⇒⇒ 那样的话两个平台一样 ⇒⇒ 不是跨平台的差别 ⇒⇒④ **改它要一个真机证据** ⇒⇒ 猜着改会把真实的滚动判成惯性 ⇒⇒ |
| `src/core/platform/web/sourceImport.ts` ✓ `src-tauri/src/files/io.rs` | UTF-16（**Windows 原生的编码**）的文件被拒 ⇒⇒ 说"不是合法的 UTF-8" | **两端要一起改** ⇒⇒ 一端认另一端不认 ⇒⇒ 就成了新的不一致 ⇒⇒④ 且 UTF-16 的 Markdown 本来就少 ⇒⇒⇒④ |
| `src-tauri/src/platform.rs` | 打开目录时对逗号做 `^,` 转义 ⇒⇒ 那是 **cmd.exe 的语法** ✓ 而 `explorer.exe` 是直接 spawn 的 ⇒⇒ 路径带逗号就打不开；同一处 `display()` 还是一次有损的 UTF-8 转换 | 正解是走 `ShellExecuteW` 的宽字符路径 ⇒⇒ 那要引 `windows` 那套 API ⇒⇒ 这一轮没有引新依赖 ⇒⇒ |
| `src-tauri/src/pdf_print.rs` | 暂存的那份 HTML（**含用户全文**）在 Windows 上删不掉时错误被丢掉 ⇒⇒ 留在 `%TEMP%` 里；暂存名可预测 ⇒⇒ Unix 的 `/tmp` 是世界可写的 | 要改暂存目录的建法与删除的报法 ⇒⇒ 动的是打印那条链 ⇒⇒ 真机证据还没有 ⇒⇒ |
| `src-tauri/src/files/access.rs` | 引用令牌用 `canonical_name` ⇒⇒ **大小写不敏感的文件系统上**同一个文件能拿到两个令牌 ⇒⇒ 一份文档裂成两份 | 归一要在**授权层**做 ⇒⇒ 与绑定那族一起改 ⇒⇒ 这一轮没碰授权层 ⇒⇒ |
| `src-tauri/src/pdf_print.rs` | `file_name()` 没有时 `with_file_name("")` 指向一个目录 ⇒⇒ 后面那次改名失败得莫名其妙 | 小改 ⇒⇒ 与上一条一起做更省事 ⇒⇒ |
| 导出路径的总长 | 255 字节的预算只管**基名** ⇒⇒ 目录部分加上名字可能超 **260** ⇒⇒ Windows 的 `MAX_PATH` | 要**长路径支持**（`\\?\` 前缀或清单里的 `longPathAware`）⇒⇒ 那是产品决定 ⇒⇒ |
| `src/core/platform/web/byteDelivery.ts` 的 `accept` 扩展名带前导点 | Chromium 实测必须带点（W3C 规范文本与实现不一致）⇒⇒ Edge 已证 | **WebView2 未在真机验过**（预期一致）⇒⇒ 真机导出一次即判 ⇒⇒ 不带点会 `TypeError: Extension must start with '.'` ⇒⇒④ |

## 七、还缺的那一块

**真机** ⇒⇒ 这一轮全是自动验证 ⇒⇒ ⇒④
⇒⇒⇒④ Windows 桌面构建上：**点那个日志入口** ⇒⇒ 文件管理器打开的是 `log` 子目录 ⇒⇒⇒④
⇒⇒⇒④ 打印取消 ✓ A3 纸张 ✓ 标签"答否" ⇒⇒ 那三条也还在真机上等 ⇒⇒⇒④

**承接自删除清单 T2 的三份历史评审（2026-12-19 迁入）** ⇒⇒ ⇒④

⇒⇒⇒④ 删掉当前打开的那份文档 ⇒⇒ 工作区应落到列表里的下一个 ⇒⇒ 且删除确认对话框在桌面宿主里真的弹出 ⇒⇒⇒④
⇒⇒⇒④ 生产包里失败日志的定位串长什么样（bundle 内位置 ≠ 源文件与行；开发构建才是源行）⇒⇒ 需一次真机/发布包取证 ⇒⇒⇒④
⇒⇒⇒④ 原生 I/O（M3 独立适配层）只在 Windows 本机自动验证过 ⇒⇒ 系统选择器交互与跨 OS 验收整块未补 ⇒⇒⇒④
⇒⇒⇒④ 系统选择器对话框：插件只给 Option 无错误通道 ⇒⇒ "取消"与"对话框故障"目前不可区分 ⇒⇒ 跨 OS 取证（取消/覆盖弹窗/异常路径）待补 ⇒⇒ 不以 mock 选择器代替真实验收 ⇒⇒⇒④
⇒⇒⇒④ persist 替换的原子性与权限/ACL 继承 ⇒⇒ 只在开发机 Windows 上测过 ⇒⇒ 其余 OS（macOS/Linux）未验证 ⇒⇒ 断电持久性不做承诺 ⇒⇒⇒④
⇒⇒⇒④ 原生 I/O 的跨 OS 真实替换/权限/文件系统差异 ✓ 远端 CI ✓ 安装包 ✓ 系统 PDF 文件与默认名（EX-W0 门槛）⇒⇒ M3 评审里整块保留未过 ⇒⇒⇒④
⇒⇒⇒④ 日志通道的真机验收：真实 Windows 上"默认关闭/显式开启"两轮落盘 ⇒⇒ 成功 ✓ 受控拒绝 ✓ 同名调用 ✓ 各一轮 ⇒⇒ 有效配置（call_timeout_ms 等）⇒⇒ 自动检查不代替这些 ⇒⇒⇒④
⇒⇒⇒④ 桌面壳与桥接（M1 范围）的 Windows release/bundle、macOS/Linux、远端 CI 未验 ⇒⇒ 2026-12-20 自 M1 阶段记录迁入（原档随删除轮 R2 移出主树）⇒⇒⇒④
