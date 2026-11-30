# 工作流自身的门：怎么用

- 日期：2026-11-30
- 状态：已复审（按 AGENTS.md 两遍：执行一遍、复审一遍）
- 适用：改了 `.github/workflows/` 里的文件的时候。

## 0. 这份文档是什么

- 是**本地**怎么查工作流文件：用什么工具、怎么装、哪些坑。
- **它现在不是 CI 上的门** ⇒ ⇒ 那道门曾经有（actionlint + zizmor），**因为依赖在线服务而撤掉了** ⇒ ⇒ 理由见[故障档案](../ci-incidents.md) 的 CI-14 ✓ ⇒ ⇒
- 机制（有哪些 job、跑什么）在 [CI 说明](../ci.md) ⇒ ⇒ 那一页现在写的是"工作流自身的检查（本地门，不是 CI 门）" ✓

## 1. 唯一的工具：actionlint

| 项     | 值                                                             |
| ------ | -------------------------------------------------------------- |
| 工具   | [actionlint](https://github.com/rhysd/actionlint) ✓            |
| 查什么 | 语法、表达式类型、`needs` 依赖、runner 标签、action 入参 ✓     |
| 顺带   | 用 `run:` 里的 shell 跑 shellcheck ✓（装了 shellcheck 才有 ✓） |
| 怎么装 | `brew install actionlint` ✓                                    |
| 怎么跑 | `actionlint`（在仓库根跑，它自己找 `.github/workflows/` ✓）    |

**为什么只有它** ⇒ ⇒ zizmor 那道被撤了（依赖在线服务 ⇒ ⇒ 网络一抖就跑不了 ⇒ ⇒）⇒ ⇒ ⇒⇒ 而 actionlint 是**本地二进制** ⇒ ⇒ 装了就能跑 ⇒ ⇒ 不依赖任何在线服务 ✓ ⇒⇒ ⇒⇒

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
SHA 钉法都触发"该 SHA 不指向 tag"⇒ ⇒ 这一条在它身上恒成立 ⇒ ⇒ 那道门已撤 ⇒ ⇒
留作记录 ✓。

## 3. 这道（本地）检查查不到的东西

- **工作流的运行时行为** ⇒ ⇒ 静态查一遍只查形状 ⇒ ⇒ **第一次跑仍然要人看日志** ✓
- **action 内部的行为** ⇒ ⇒ 那是 action 自己的事 ✓
- **权限过大、模板注入这类安全形状** ⇒ ⇒ 那几条本来由 zizmor 管 ⇒ ⇒ **现在没人管**
  ⇒ ⇒ ⇒⇒ 这是撤掉那道门的代价 ⇒ ⇒ ⇒⇒ 要补就得自己查 ⇒ ⇒ 不用在线服务也能查一部分
  （权限声明是文件里的字面量 ✓）⇒ ⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒

## 4. 相关文档

- [CI 说明](../ci.md)：机制、job 清单、版本与发版。
- [CI 与门禁故障档案](../ci-incidents.md)：CI-14（那道门为何撤）、CI-18（默认 shell）。
- [CI 脚本的分段模型](ci-script-model.md)：这类对象分哪几段、每段的问题从哪来。
