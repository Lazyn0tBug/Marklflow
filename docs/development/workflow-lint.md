# 工作流自身的门：怎么用

- 日期：2026-11-29
- 状态：已复审（按 AGENTS.md 两遍：执行一遍、复审一遍）
- 适用：改了 `.github/workflows/` 里的文件、或者被这两道门拦下来的时候。

## 0. 这份文档是什么

- 是**怎么用**这两道门：本地怎么跑、报了一个 finding 怎么办、哪些坑已经踩过。
- 机制（有哪些 job、跑什么、什么进什么不进）在[CI 说明](../ci.md) 的"工作流自身的门"节。
- 不是这两个工具的教程，也不是它们能力的完整清单。

工作流文件决定"什么会被执行、什么被发布" ⇒ ⇒ 它们自己也要有人看 ⇒ ⇒ 有两道门查它们（见 CI 说明）。

## 1. 两道门

| 门                | 查什么                                                                                           | 本地怎么跑                           | CI 里怎么跑                                      |
| ----------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------ | ------------------------------------------------ |
| actionlint 1.7.12 | 语法、表达式类型、`needs` 依赖、runner 标签、action 入参；顺带用 shellcheck 查 `run:` 里的 shell | `actionlint .github/workflows/*.yml` | 下载发布件 + 核对 SHA256 后跑（**不用 Docker**） |
| zizmor v0.9.2     | 模板注入、危险的触发器、权限过大、版本没钉住、镜像没钉 digest；**也查 `.github/` 下的其它文件**  | `zizmor --persona=pedantic .`        | `zizmorcore/zizmor-action`，persona = pedantic   |

**本地那条命令要扫的对象与 CI 一样** ⇒ ⇒ CI 那个 action 扫的是**整个仓库**（`GHA_ZIZMOR_INPUTS: .` ✓）⇒ ⇒
本地只扫 `.github/workflows/` ⇒ ⇒ `.github/dependabot.yml` 那类文件压根没进过本地那一次 ⇒ ⇒
⇒⇒ **子集冒充整档** ⇒ ⇒ 本地那条命令就写成 `.`（仓库根）✓ ⇒ ⇒ 一次 finding 都不会漏 ✓
（真漏过：`dependabot-cooldown` 那条就是在 `.github/dependabot.yml` 上的 ⇒ ⇒ 本地没看见 ⇒ ⇒ CI 才报 ⇒ ⇒ 见 CI-16 ✓）。

**本地与 CI 必须是同一道门** ⇒ ⇒ 两处都写死了版本 ⇒ ⇒ 本地装的时候也要对上：

```sh
brew install actionlint               # 本机这份要和 CI 里的 1.7.12 同版本
pip3 install --user 'zizmor==1.33.1'   # 本机这份要和 CI 里钉的 CLI 版本一样
```

**两个版本号不是一回事** ✓：zizmor 的 **action** 是 `v0.9.2` ✓，**CLI** 是另一条版本线
（`1.x` ✓）⇒ ⇒ action 会去拉 CLI ⇒ ⇒ **CLI 版本要单独钉** ✓（那个 action 的 `version`
入参默认是 `latest` ✓ ⇒ ⇒ 不钉的话门的结果取决于哪天跑的 ✓）。

**persona 两边要一样** ✓：CI 用 `pedantic` ✓ ⇒ ⇒ 本地也要带 `--persona=pedantic` ✓ ⇒ ⇒
否则"本地干净"与"CI 干净"看的不是同一批 finding ✓ ⇒ ⇒ 那就等于没有门 ✓。

## 2. 需要注意的几件事

### 2.1 忽略注释必须与目标同行

zizmor 的 `# zizmor: ignore[audit]` **放在上一行不生效** ⇒ ⇒ 要写成**同行尾注**：

```yaml
uses: ./.github/workflows/ci.yml # zizmor: ignore[self-repository]
```

**理由写在别处**（上面的注释行）⇒ ⇒ 忽略注释那一行只留指令本身 ✓。

**例外**：写成"上一行的独立注释"也认 ⇒ ⇒ 但**必须落在 step 里面**（`uses:` 那一行的前一行 ✓）⇒ ⇒
写在 `- uses:` 之前（也就是 step 外面）⇒ ⇒ **不生效** ✓ ⇒ ⇒ 两种都验过（同行尾注 ✓、step 内的上一行 ✓）⇒ ⇒
本仓库用的是**后一种**（理由可以写在旁边几行 ✓ ⇒ ⇒ 半年后的人看得懂为什么 ✓）。

### 2.2 保留 `./`，不换成 `$/`

`$/` 是 GitHub 2026-07 的新语法（自引用工作流）⇒ ⇒ zizmor 建议换 ⇒ ⇒ 但它**要求 runner v2.336.0+** ⇒ ⇒ GitHub Enterprise Server 上没有 ⇒ ⇒ 而且 **actionlint 1.7.12 认不得它** ⇒ ⇒ 换过去工作流自己的检查会红 ⇒ ⇒ 两种写法指向同一个提交 ⇒ ⇒ **保留能被校验的那个**。

### 2.3 actionlint 的版本与校验和写死在工作流里

CI 那一步里有两处要改：版本号（`version=1.7.12`）与 SHA256 ⇒ ⇒ 升级时**两处一起改** ⇒ ⇒
校验和从 release 的 `actionlint_<版本>_checksums.txt` 里取（资产名是 `linux_amd64`）⇒ ⇒ 改错会当场红 ✓。

### 2.4 shellcheck 必须在 runner 上

actionlint 的 shell 集成靠 PATH 里的 shellcheck ⇒ ⇒ CI 那一步**显式检查它在不在** ⇒ ⇒ 不在就直接失败 ⇒ ⇒
不静默降级成"只查了语法" ⇒ ⇒ 一个恒绿的门比没有门更糟。

### 2.5 缓存是跨分支共享的

`oven-sh/setup-bun` **默认缓存下载的 bun** ⇒ ⇒ runner 缓存跨分支共享 ⇒ ⇒ 一次投毒能让后面的构建拿到被换过的 bun ⇒ ⇒
而 tag 构建会把产物发出去 ⇒ ⇒ 那条路不能留 ⇒ ⇒ 三处 setup-bun 都是 `no-cache: true` ⇒ ⇒ **新增 setup-bun 时别忘了这一条**。

### 2.6 矩阵值不要展开进命令行

`run:` 里不要写 `${{ matrix.* }}` ⇒ ⇒ 值走环境变量 ⇒ ⇒ 模板注入这条路不存在 ⇒ ⇒
（今天矩阵值是写死在文件里的，但"今天安全"不等于"以后安全" ⇒ ⇒ 形状本身要改。）

### 2.10 用了 `$VAR` 的步骤必须显式声明 `shell`

runner 的**默认 shell 按平台不同** ⇒ ⇒ Linux/macOS 是 bash ✓ ⇒ ⇒ **Windows 是
PowerShell** ✓ ⇒ ⇒ 而 `"$VAR"` 是 **bash** 写法 ⇒ ⇒ 在 PowerShell 里它就是**字面量**
⇒ ⇒ 传下去的是那六个字符而不是值 ⇒ ⇒ ⇒⇒ 这一步在 Linux/macOS 上绿、在 Windows 上
红 ⇒ ⇒ ⇒⇒ 而两边跑的是**同一个工作流的同一步** ⇒ ⇒ ⇒⇒ **不声明 shell 就等于按平台
各写各的** ✓ ⇒ ⇒ ⇒⇒ 声明了就是一处 ✓。

**怎么写**：

```yaml
- name: Collect and verify required artifacts
  shell: bash
  env:
    ARTIFACT_PLATFORM: ${{ matrix.artifact_platform }}
  run: bun scripts/desktop-artifacts.ts "$ARTIFACT_PLATFORM"
```

⇒ ⇒ `shell: bash` 在三个平台都可用（Windows 上是 Git Bash ✓）⇒ ⇒ ⇒⇒ **跨平台跑的
步骤一律显式声明** ✓ ⇒ ⇒ 声明错了 actionlint 也不会拦（它按 workflow 的默认 shell
检查 ✓）⇒ ⇒ ⇒⇒ 所以这条只能靠人记住 ⇒ ⇒ ⇒⇒ 撞过一次就记在这里（见[故障档案](../ci-incidents.md)
的 CI-18 ✓）。

### 2.7 不要用 `latest`

actionlint 钉版本、zizmor 的 action 钉 commit、**zizmor 的 CLI 也钉版本** ✓ ⇒ ⇒
与仓库里其它 action 同一口径 ⇒ ⇒ 门的结果不取决于哪天跑的 ✓ ⇒ ⇒
（那个 action 的 `version` 入参默认是 `latest` ✓ ⇒ ⇒ 不钉就是没钉 ✓。）

### 2.8 Dependabot 只管 github-actions

那些 action 的 SHA 由 [Dependabot](../../.github/dependabot.yml) 更新（每周一次）⇒ ⇒
JS 依赖（`bun.lock`）**不在其中**⇒ ⇒ 那一件事要单独定 ⇒ ⇒ 别让一个不确定的生态混进这条已经确定的。

### 2.9 钉 SHA 要挑"在默认分支历史里"的那个

zizmor 的 `impostor-commit` 问的是"**这个提交在这个仓库的历史里吗**"⇒ ⇒
不是"这个提交还在不在"⇒ ⇒ 两个是不同的问题 ⇒ ⇒
（`gh api repos/<owner>/<repo>/commits/<sha>` 查得到它 ⇔ zizmor 仍然判它不属于 ⇒ ⇒ 这种组合不矛盾 ✓。）

**为什么会踩到**：上游把某条分支**重写过**（那条线的旧头落到历史之外 ⇒ ⇒ `compare` 显示 `diverged` ✓）⇒ ⇒
拿旧 SHA 钉住 ⇒ ⇒ 提交对象还在 ⇒ ⇒ 但它不在默认分支的历史里 ⇒ ⇒ 红。

**怎么挑**：`gh api repos/<owner>/<repo>/compare/<sha>...<默认分支>` ⇒ ⇒
状态是 `identical` 或 `behind` ⇒ ⇒ 在历史里 ✓ ⇒ ⇒ `diverged` ⇒ ⇒ 那条线被重写过 ⇒ ⇒ **换默认分支的头** ✓。

**有的 action 一个 tag 都没有**（`dtolnay/rust-toolchain` 只有一个 `v1` ✓）⇒ ⇒
任何 SHA 钉法都触发 `stale-action-refs` ⇒ ⇒ 这一条在它身上恒成立 ⇒ ⇒ 放过并写理由 ✓。

## 3. 报了一个 finding 怎么办

1. **先读它指的是什么** —— 输出就是诊断证据（见[故障档案](../ci-incidents.md) 的元规则 2）。
2. **是真问题** ⇒ 修：格式、注入、权限、钉住、缓存。
3. **是本仓库的有意决定** ⇒ 用 `# zizmor: ignore[audit]` 标注 ⇒ ⇒ **理由必须写在旁边** ⇒ ⇒
   半年后的人看得懂为什么 ⇒ ⇒ 理由也进版本历史 ⇒ ⇒ 不是藏在脑子里。
   ⇒ ⇒ **注释要写在 step 里面**（`uses:` 那一行的**前一行** ✓）⇒ ⇒
   写在 `- uses:` 之前（也就是 step 外面）⇒ ⇒ **不生效** ✓ ⇒ ⇒
   **一条注释只管一条 audit** ⇒ ⇒ 逗号连写（`ignore[a, b]`）也不生效 ✓ ⇒ ⇒ 要管两条就写两行 ✓。
4. **改完本地跑一遍两个工具** ⇒ ⇒ 两边都干净才算干净 ⇒ ⇒ 再推。

## 4. 这道门查不到的东西

诚实地列出来，免得把"门绿了"当成"工作流没问题"：

- **工作流的运行时行为** ⇒ ⇒ 这道门只查静态形状 ⇒ ⇒ **第一次跑仍然要人看日志** ⇒ ⇒
  （本仓库新加的 `ci-lint` 工作流还没在 GitHub 上跑过 ⇒ ⇒ 第一次跑就是第一次验。）
- **composite action 里的内嵌脚本** ⇒ ⇒ 本仓库没有 composite action ⇒ ⇒ 暂时无对象 ⇒ ⇒
  将来有了，要么把它抽成独立的 `.sh` 交给 shellcheck，要么接受它不被查。
- **action 内部的行为** ⇒ ⇒ 那是 action 自己的事。
- **依赖漏洞** ⇒ ⇒ 那不在这两道门的范围里 ⇒ ⇒ 本仓库没有启用依赖漏洞扫描 ⇒ ⇒
  Dependabot 现在只做 action 的版本更新。

## 5. 相关文档

- [CI 说明](../ci.md)：机制、job 清单、工作流自身的门。
- [CI 与门禁故障档案](../ci-incidents.md)：CI-14（工作流文件自己曾经没有任何门）与它的修法。
- [分析与验证规范](analysis-and-verification.md)：选档与证据。
