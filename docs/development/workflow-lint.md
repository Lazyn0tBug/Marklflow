# 工作流自身的门：怎么用

- 日期：2026-11-30（2026-12-11 补上 CI 上那道 ⇒⇒ 见 §1.1）
- 状态：已复审（按 AGENTS.md 两遍：执行一遍、复审一遍）
- 适用：改了 `.github/workflows/` 里的文件的时候。

## 0. 这份文档是什么

- 是**本地**怎么查工作流文件：用什么工具、怎么装、哪些坑。
- **现在有两道** ⇒ ⇒ **CI 上那道查文件里的字面量**（`bun run check:workflow-gates` ⇒⇒ 在 `lint` 链里 ⇒⇒ CI 的 `Lint` 步骤会跑它 ✓）⇒ ⇒ **本地那道查语法与表达式**（actionlint ✓）
- **CI 上那道为什么不依赖在线服务** ⇒ ⇒ 它只读文件里的字面量 ⇒ ⇒ **零网络** ⇒ ⇒ 本地与 CI 是同一道门 ✓
- **第一版没有 CI 门的那段经过** ⇒ ⇒ 见[故障档案](../ci-incidents.md) 的 CI-14 ✓ ⇒ ⇒
- 机制（有哪些 job、跑什么）在 [CI 说明](../ci.md) ⇒ ⇒ 那一页现在写的是"工作流自身的检查（CI 上一道 + 本地一道）" ✓

## 1. 两道门，各管一半

### 1.1 CI 上那道：check:workflow-gates（查字面量）

| 项     | 值                                                              |
| ------ | --------------------------------------------------------------- |
| 工具   | `scripts/check-workflow-gates.ts`（仓库自己的脚本 ✓）           |
| 跑法   | `bun run check:workflow-gates`（也在 `lint` 链里 ⇒⇒ CI 会跑 ✓） |
| 查什么 | 文件里的字面量：七件事，见下 ✓                                  |
| 依赖   | **无网络** ⇒⇒ 只用 `yaml` 包解析 ⇒⇒ node 与 bun 下都跑得动 ✓    |

**查的七件事** ⇒ ⇒ 每条都有一条例外 ⇒ ⇒ 规则本身有单测（`tests/unit/workflow-gates.test.ts` ✓）：

1. **每个 action 钉到 SHA** ⇒ ⇒ tag 会被人挪走 ⇒ ⇒ 同一份提交在不同时候跑的是不同的东西 ✓
2. **`oven-sh/setup-bun` 必须 `no-cache: true`** ⇒ ⇒ runner 的缓存**跨分支共享** ✓
3. **用了 `$VAR` 的步骤必须显式声明 `shell`** ⇒ ⇒ 默认 shell 按平台不同 ✓（§2.2）
4. **`run:` 里不直接展开 `${{ }}`** ⇒ ⇒ 模板注入这条路不存在 ✓（§2.1）
5. **顶层 `permissions` 必须声明且只读** ⇒ ⇒ 权限过大是能被利用的形状 ✓
6. **job 自己也不能放大权限** ⇒ ⇒ 顶层那份只是**上限** ⇒ ⇒ job 里再写一份就是另开一个口子 ✓
7. **job 引用别的工作流也要钉住** ⇒ ⇒ 那也是别人家的代码 ⇒ ⇒ 本地引用（`./`）不算 ✓

**为什么只查字面量** ⇒ ⇒ 语法、表达式类型、`needs`、runner 标签、action 入参 ⇒⇒ 那些要 actionlint ⇒ ⇒
**在线审计（zizmor 的 `impostor-commit` 等）** ⇒ ⇒ 那些要打 GitHub API ⇒ ⇒ **本地与 CI 都跑不了** ⇒ ⇒
⇒ ⇒ ⇒⇒ **所以边界画在"文件里能读出来的"** ⇒ ⇒ 剩下的那一半归本地那道（§1.2）✓

### 1.2 本地那道：actionlint（查语法与表达式）

| 项     | 值                                                             |
| ------ | -------------------------------------------------------------- |
| 工具   | [actionlint](https://github.com/rhysd/actionlint) ✓            |
| 查什么 | 语法、表达式类型、`needs` 依赖、runner 标签、action 入参 ✓     |
| 顺带   | 用 `run:` 里的 shell 跑 shellcheck ✓（装了 shellcheck 才有 ✓） |
| 怎么装 | `brew install actionlint` ✓                                    |
| 怎么跑 | `actionlint`（在仓库根跑，它自己找 `.github/workflows/` ✓）    |

**为什么它只在本地** ⇒ ⇒ zizmor 那道被撤了（依赖在线服务 ⇒ ⇒ 网络一抖就跑不了 ⇒ ⇒）⇒ ⇒ ⇒⇒ 而 actionlint 是**本地二进制** ⇒ ⇒ 装了就能跑 ⇒ ⇒ 不依赖任何在线服务 ✓ ⇒⇒ ⇒⇒
⇒ ⇒ ⇒⇒ **它是"文件里读不出来的那些"** ⇒ ⇒ CI 上那道管不到 ⇒ ⇒

## 2. 几个坑

### 2.1 矩阵值不要展开进命令行

`run:` 里不要写 `${{ matrix.* }}` ⇒ ⇒ 值走环境变量 ⇒ ⇒ 模板注入这条路不存在 ⇒ ⇒
（今天矩阵值是写死在文件里的，但"今天安全"不等于"以后安全" ⇒ ⇒ 形状本身要改。）

### 2.2 用了 `$VAR` 的步骤必须显式声明 `shell`

runner 的**默认 shell 按平台不同** ⇒ ⇒ Linux/macOS 是 bash ✓ ⇒ ⇒ **Windows 是
PowerShell** ✓ ⇒ ⇒ 而 `"$VAR"` 是 **bash** 写法 ⇒ ⇒ 在 PowerShell 里它就是**字面量**
⇒ ⇒ 传下去的是那六个字符而不是值 ⇒ ⇒ ⇒⇒ 这一步在 Linux/macOS 上绿、在 Windows 上
红 ⇒ ⇒ ⇒⇒ **不声明 shell 就等于按平台各写各的** ✓ ⇒ ⇒ ⇒⇒ 声明了就是一处 ✓。

```yaml
- name: Collect and verify required artifacts
  shell: bash
  env:
    ARTIFACT_PLATFORM: ${{ matrix.artifact_platform }}
  run: bun scripts/desktop-artifacts.ts "$ARTIFACT_PLATFORM"
```

⇒ ⇒ `shell: bash` 在三个平台都可用（Windows 上是 Git Bash ✓）⇒ ⇒ **跨平台跑的步骤
一律显式声明** ✓ ⇒ ⇒ 那次撞上的经过见[故障档案](../ci-incidents.md) 的 CI-18 ✓。

### 2.3 缓存是跨分支共享的

`oven-sh/setup-bun` **默认缓存下载的 bun** ⇒ ⇒ runner 缓存跨分支共享 ⇒ ⇒ 一次投毒能
让 tag 构建拿到被换过的 bun ⇒ ⇒ 而 tag 构建会把产物发出去 ⇒ ⇒ 那条路不能留 ⇒ ⇒
三处 setup-bun 都是 `no-cache: true` ⇒ ⇒ **新增 setup-bun 时别忘了这一条**。

### 2.4 保留 `./`，不换成 `$/`

`$/` 是 GitHub 2026-07 的新语法（自引用工作流）⇒ ⇒ 它**要求 runner v2.336.0+** ⇒ ⇒
GitHub Enterprise Server 上没有 ⇒ ⇒ 而且 **actionlint 1.7.12 认不得它** ⇒ ⇒ 换过去
工作流自己的检查会红 ⇒ ⇒ 两种写法指向同一个提交 ⇒ ⇒ **保留能被校验的那个**。

### 2.5 钉 action 的 SHA 要挑"在默认分支历史里"的那个

zizmor 的 `impostor-commit` 查的是"**这个提交在这个仓库的历史里吗**"⇒ ⇒ 不是"这个
提交还在不在"⇒ ⇒ 两个是不同的问题 ⇒ ⇒ ⇒⇒ **"存在"与"在历史里"是两回事** ✓ ⇒⇒

**为什么会踩到**：上游把某条分支**重写过**（那条线的旧头落到历史之外 ⇒ ⇒ `compare`
显示 `diverged` ✓）⇒ ⇒ 拿旧 SHA 钉住 ⇒ ⇒ 提交对象还在 ⇒ ⇒ 但它不在默认分支的历史
里 ⇒ ⇒ ⇒⇒

**怎么挑**：`gh api repos/<owner>/<repo>/compare/<sha>...<默认分支>` ⇒ ⇒ 状态是
`identical` 或 `behind` ⇒ ⇒ 在历史里 ✓ ⇒ ⇒ `diverged` ⇒ ⇒ 那条线被重写过 ⇒ ⇒
**换默认分支的头** ✓。

**有的 action 一个 tag 都没有**（`dtolnay/rust-toolchain` 只有一个 `v1` ✓）⇒ ⇒ 任何
SHA 钉法都触发"该 SHA 不指向 tag"⇒ ⇒ 这一条在它身上恒成立 ⇒ ⇒ 那道在线门已撤 ⇒ ⇒
留作记录 ✓。

## 3. 两道门都查不到的东西

- **工作流的运行时行为** ⇒ ⇒ 静态查一遍只查形状 ⇒ ⇒ **第一次跑仍然要人看日志** ✓
- **action 内部的行为** ⇒ ⇒ 那是 action 自己的事 ✓
- **SHA 在不在默认分支的历史里** ⇒ ⇒ 那要打 GitHub API ⇒ ⇒ **在线才查得到** ⇒ ⇒
  CI 上那道只查"钉没钉" ⇒ ⇒ 钉住但钉错了历史外的 SHA，它查不出来 ⇒ ⇒
- **action 的入参对不对** ⇒ ⇒ 那要 actionlint ⇒ ⇒ **本地那道查** ✓

## 4. 相关文档

- [CI 说明](../ci.md)：机制、job 清单、版本与发版。
- [CI 与门禁故障档案](../ci-incidents.md)：CI-14（那道门为何撤、后来怎么补上的）、CI-18（默认 shell）。
- [CI 脚本的分段模型](ci-script-model.md)：这类对象分哪几段、每段的问题从哪来。
