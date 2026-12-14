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

## 六、还没改的（下一轮的清单）

### 产品侧

| 位置 | 现象 |
| --- | --- |
| `src/core/platform/web/byteDelivery.ts:15` | `revokeObjectURL` 跟 `link.click()` 同一拍 ⇒⇒ Chromium/WebView2 会把下载掐掉 ⇒⇒ **Windows 桌面壳的导出只有这一条路** ⇒⇒ （`src/App.tsx:448` 已有延后 1 秒的正解 ✓） |
| `src/presentation/workbench/useInputGate.ts:75` | 用 `WheelEvent.momentum`（**WebKit 专属** ✓）⇒⇒ Chromium 上恒为 undefined ⇒⇒ Windows 上每次滚轮都算真输入 ⇒⇒ 读者被误判成被打断 |
| `src/application/workspace/sourceBytes.ts:26` | 写回永远是 LF ⇒⇒ Windows 用户第一次保存就把 CRLF 文件整体改写 ⇒⇒ git 里是整文件 diff |
| `src/core/platform/web/sourceImport.ts:19` | UTF-16（**Windows 原生编码** ✓）的文件被拒 ⇒⇒ 说"不是合法的 UTF-8" |
| `src/application/workspace/sourceImport.ts:57` | 文档键用原样的文件名 ⇒⇒ **大小写不敏感的文件系统上**同一个文件是两个文档 |
| `src/application/exports/exportFile.ts:106` | 255 字节的预算只算基名 ⇒⇒ 拼上 `_001.png` 会超 ⇒⇒ ZIP 条目在 Windows/macOS 上解不开 |
| `src/application/workspace/useDocumentDerived` 一侧 | 字符数把 `\r` 也算进去 ⇒⇒ CRLF 文档的字数与阅读时长偏大 |
| `src/components/editor/Editor.tsx` 的镜像层 | 渲染时留着行尾的 `\r` ⇒⇒ 量出来的版面与用户看到的不一样 |

### 原生侧

| 位置 | 现象 |
| --- | --- |
| `src-tauri/src/logging/mod.rs:251` ✓ `config.rs:212` | 日志与配置都按 **cwd** 找 ⇒⇒ **Windows 的 GUI 进程 cwd 不是应用目录** ⇒⇒ 配置找不到 ✓ 日志落不下去 ⇒⇒ "打开日志目录"打开一个不存在的路径 ⇒⇒ ⇒④ **这一条要定**：改用 `current_exe().parent()` 吗 ⇒⇒ 那会改 `log_directory_source` 的语义 ⇒⇒ |
| `src-tauri/src/platform.rs:92` | 打开目录时对逗号做 `^,` 转义 ⇒⇒ 那是 **cmd.exe 的语法** ✓ 而 `explorer.exe` 是直接 spawn 的 ⇒⇒ 路径带逗号就打不开 ⇒⇒ 同一处 `display()` 还是一次有损的 UTF-8 转换 |
| `src-tauri/src/files/io.rs:19` | 只映射 `NotFound` 与 `PermissionDenied` ⇒⇒ **Windows 的锁**（共享冲突）落到 `Uncategorized` ⇒⇒ 那条"在、但写不进去 ⇒⇒ 建议另存"的状态在 Windows 上从来没到过 |
| `src-tauri/src/pdf_print.rs:190` | 暂存的那份 HTML（**含用户全文** ✓）删不掉时错误被丢掉 ⇒⇒ Windows 上 Edge 攥着句柄 ⇒⇒ 那份文件留在 `%TEMP%` 里 |
| `src-tauri/src/pdf_print.rs:213` | 暂存名可预测（`markflow-print-<pid>-<seq>.html` ✓）⇒⇒ Unix 的 `/tmp` 是世界可写的 ⇒⇒ 别的本地用户可以抢先占住 |
| `src-tauri/src/pdf_print.rs:283` | `file_name()` 没有时 `with_file_name("")` 指向一个目录 ⇒⇒ 后面那次改名失败得莫名其妙 |
| `src-tauri/src/files/ipc.rs:281` | 保存名校验漏了 Windows 的保留设备名 ✓ 尾点尾空格 ✓ `:` ⇒⇒ |
| `src-tauri/src/files/access.rs:216` | 引用令牌用 `canonical_name` ⇒⇒ **大小写不敏感的文件系统上**同一个文件能拿到两个令牌 ⇒⇒ 一份文档裂成两份 |
| `src-tauri/src/lib.rs:104` | 日志目录的路径绕了一次 `String` ⇒⇒ 不是合法 UTF-8 的路径会被改写成另一个路径 |

### 门禁与配置

| 位置 | 现象 |
| --- | --- |
| `scripts/check-contracts.ts:199` | 契约 JSON 解析不了就**跳过** ⇒⇒ Windows 上被 BOM 弄坏的那份文件整个逃过检查 |
| `.github/workflows/ci.yml:89` | `playwright install --with-deps` 是 Linux 专属 ⇒⇒ Windows 的端到端那条腿要另写 |
| `.github/workflows/ci.yml:128` | `check:toolchain` **在 CI 上一次都没跑过** ⇒⇒ 它把 PATH 用 `:` 切这件事就没人发现 ⇒⇒（**这一轮已补上 Windows 那一条** ✓） |
| `.gitattributes:3` | `* text=auto eol=lf` ⇒⇒ 将来若有 `.bat`/`.cmd` ⇒⇒ `cmd.exe` 会误读 LF 的批处理 |

## 七、还缺的那一块

**真机** ⇒⇒ 这一轮全是自动验证 ⇒⇒ ⇒④
⇒⇒⇒④ Windows 桌面构建上：**点那个日志入口** ⇒⇒ 文件管理器打开的是 `log` 子目录 ⇒⇒⇒④
⇒⇒⇒④ 打印取消 ✓ A3 纸张 ✓ 标签"答否" ⇒⇒ 那三条也还在真机上等 ⇒⇒⇒④
