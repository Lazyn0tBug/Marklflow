# 可提取的通用操作清单（字符 / 路径 / 文件类，2026-12-15 扫描）

- 来源：三路正交扫描（src/ + scripts/，重复 ≥2 处且无共享具名函数才算候选）。
- 先例（正确形态参照）：`documentAssets` 的 `decodeImage`/`base64Bytes`、`check-module-boundaries` 的 `portable()`/`aliasTarget()`/`isEngineFacade()`。
- 提取原则（用户 2026-12-15 定）：**字符层操作抽成语义操作**——共享具名函数，不做裸正则/裸拼接的散抄。
- **P1 实施状态（2026-12-15 完成 ✓）**：`scripts/lib/paths.ts`（`walkFiles` / `repoRoot` / `portable` / `ranDirectly`）与 `scripts/lib/hash.ts`（`sha256Hex` / `sha256HexText` 双口径）落地。迁移计数：walk 11/13、repoRoot 10/10、portable 5/5（含门禁本地版收编）、ranDirectly 12/17（见下）、hash 5/5。**有理未迁**：`check-source-policy`（deny-all 门禁需要空忽略表，`walkFiles` 的 `DEFAULT_SKIP` 无法关闭——API 已知限制，需要时给 WalkOptions 加显式关闭语义）；`pdf-probe-check` 的 collectLogFiles（单层 readdir + `.log.NNN` 轮转扩展名，形状不同）；ranDirectly 的 7 处 `endsWith` 变体（与 URL 派行为不等价，保守不混）。已知微差在案：`walkFiles` 扩展名匹配大小写不敏感（原三脚本为敏感，现库存无大写扩展名文件）。门禁：lint / typecheck / 单测全绿。

## P0 — 不只是重复，有行为分歧风险

**状态（2026-12-15 ✓）**：三项全部收口，其中两项定性经侦察修正——

| #   | 问题                        | 结局                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | UTF-8→base64 两套不一致写法 | **定性修正后完成 ✓**：storage 的两处实为**同文件自洽的编解码对**（`encodeSourcePayload`/`extractPayloadFromHtml`，percent 双重编码是设计而非 bug，且恢复文件是外部存量、解码端永不能动 ⇒⇒ **storage 不动**）；真正收敛的是 `docxExporter` 的 `btoa(unescape(...))` 废弃技法与三处 `data:` URI 散拼——统一走 `documentAssets` 导出的 `base64Bytes` / `bytesFromBase64` / **`dataUri`（mime+base64 唯一拼装点）**；等价性有对拍单测作证（`document-assets.test.ts` 末用例：与旧技法逐字节一致 + 往返） |
| 2   | 同文件两种 sha256 口径      | **定性修正后完成 ✓**（随 P1）：两口径各有正当理由（源指纹跨平台归一 / 夹具按字节），收为 `sha256Hex` / `sha256HexText` 两个显式语义函数，非统一收敛                                                                                                                                                                                                                                                                                                                                                 |
| 3   | 手搓 `file://${argv[1]}`    | **完成 ✓**（随 P1）：`ranDirectly` 统一，手拼与漏 resolve 变体一并消除                                                                                                                                                                                                                                                                                                                                                                                                                              |

## P1 — 高重复，纯搬运/合并

| #   | 操作                                                          | 重复度                                                                                           | 提取落点                                                                                 |
| --- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| 4   | 递归 walk（readdir+withFileTypes+扩展名过滤+忽略表）          | **13 处**（check 系、pdf-probe、measure 全各写各的；忽略表两处逐字相同）                         | `walkFiles(root, {ext, skip})`，sync/async 两版，`scripts/lib/paths.ts`                  |
| 5   | `"直接运行"判定`                                              | **17 处、4 种写法不一致**（9 处 pathToFileURL、1 处漏 resolve、1 处手拼 file://、7 处 endsWith） | `isMainModule()`，`scripts/lib/paths.ts`                                                 |
| 6   | 仓库根定位 `resolve(import.meta.dirname,'..')`                | **10 处**原句复制                                                                                | `repoRoot()`，`scripts/lib/paths.ts`                                                     |
| 7   | sha256 摘要样板 `createHash('sha256').update().digest('hex')` | 5 处内联（desktop-artifacts 已具名未共享）                                                       | `sha256Hex` / `sha256HexText`，`scripts/lib/hash.ts`（src 侧已统一走 enginePorts，不动） |
| 8   | 路径可移植化 `replaceAll('\\','/')`（+折叠）                  | 5 处手搓（先例 `portable()` 在 check-module-boundaries 内未导出）                                | `portable()` 导出共享；顺带消各处外层冗余 `toLowerCase`                                  |

## P2 — 低重复，顺手抽

**状态（2026-12-15 ✓）**：

| #   | 操作                    | 结局                                                                                                                                                                                                                                        |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 9   | data:URI 校验正则三处抄 | **改为对账方案 ✓**：三处保持内联（共享模块方案实测有环与 zod 双实例症状 ✓——policy→model 的值依赖边在 vitest 里触发 `theme: expected a Zod schema` ✓），由 `check:character-operations` 的对账段盯 mime 集合逐字一致 ✓                       |
| 10  | base64→bytes 循环 4 处  | **完成 ✓**（随 P0-1：`bytesFromBase64` 收编 docx 栅格化与探针）                                                                                                                                                                             |
| 11  | JSON+zod 读取样板       | **完成 ✓**：`scripts/lib/json.ts` 的 `readJson(file, schema)`，收编 measure 与 check-architecture-baseline；desktop-artifacts / check-native-failures / check-contracts 三处为**手写校验语义**（错误文案、后续核对各有含义），不强做 zod 化 |
| 12  | src 前缀层级谓词        | **不做**：两处谓词语义域不同（layout 的管辖面 vs boundaries 的纯层集合），共享需引入层模型间接层，收益小于成本                                                                                                                              |

## 门禁：`check:character-operations`（2026-12-15 立 ✓）

**提取只是清理一次，门禁才是保持**（用户定）。名单制（与 `domGlobals`、`file-type` 特定位同构 ✓）：三类**具体模式**在实现点白名单之外出现即红——base64 裸调（`atob`/`btoa`/`unescape`，实现点 documentAssets 与 storage 的存量豁免）、路径分隔符归一（`portable()`）、`data:` URI 字面拼装（`dataUri()`）；src 全管、scripts 管分隔符与 `unescape`、tests 不管；外加三处判形正则对账。单测 4 用例（`tests/unit/check-character-operations.test.ts`），lint 链登记（`verification-gates` 的清单对账同步 ✓）。**首跑即抓到三处分隔符散抄并收编** ✓。

## 明确不抽

- mkdir 样板（形态各异、语义即"备目录"，抽象价值低）
- 文件内小重复（exportFile 尾缀清洗、crypto 的 hex lambda、measure 的 moduleUrl——文件内局部函数即可）
- escapeHtml（已是共享具名函数）、'@/' 解析与剥扩展名（全仓各 1 处手搓，无重复）

## 实施注意

- `scripts/lib/` 会被 `tsconfig.tools.json` 编译——建目录后确认 include 覆盖。
- 抽取属机械重构：每轮先 lint 后 test，不混入行为变更；P0-1（base64 统一）例外——它**是**行为收敛，需带对拍（同一字节两种旧编码各自有解码端，统一后两端一起改）。

## 2026-12-16 增补：底座与段级语义（包化执行轮立 ✓）

- **`scripts/lib/paths.ts` 底座换 [pathe](https://www.npmjs.com/package/pathe)** ✓：`resolve`/`join` 恒输出 `/` 分隔 ⇒⇒ "win32 resolve 产物进 posix 运算"这类混形态从构造上不可能（纪律防不住的，库来防 ✓）。评估过 `node:path/posix`（只解决输出、不解决输入——win32 绝对路径整串被当单段，静默错 ✓）与链式路径库（`@mojojs/path` 是构造/导航容器、`@thingts/path` 是类型安全路径族——与"检测"用例形态错位 ⇒⇒ 未采用 ✓）。
- **新增 `scripts/lib/specs.ts`（段级语义操作）** ✓：门禁里一至多层目录检测的病根是"在字符串上反复做局部前缀判断" ⇒⇒ **一次解析成段结构**（`parseSpec` / `joinSpec` ✓），比对走**游标链**（`specOf(x).after('src').after('core')` 的 `hit` / `rest` / `exactly` ✓，死链恒死不打断 ✓）⇒⇒ 深度即链长 ✓、前缀误配从构造上排除 ✓。`check-module-boundaries` 已全量迁移（`inside` / `at` + 段根清单取代裸 startsWith ✓），对拍单测 `tests/unit/spec-ops.test.ts` ✓。

## 2026-12-16 增补二：简单无语义拼接收编 + 引号测量（用户定 ✓）

**尺子**：有名包裹 = 已语义化（`pathFor` 内部的 `'assets/' + …` 不算散抄）；文案拼接（`: ' + message`、日志标签）有语义不动；**往返对**（组装/拆解两侧都裸写）最优先收编。

| 家族                       | 位点                             | 收编                                                          |
| -------------------------- | -------------------------------- | ------------------------------------------------------------- |
| 同名标题消歧键（往返对 ✓） | outlineTree 组装/拆解相距 150 行 | `outlineKeyOf` / `outlineTextOf`                              |
| RFC 6901 段转义拼接        | recoveryEncoding 路径构造        | `childPath`（转义+拼装一处 ✓）                                |
| `data:` URI 载荷提取       | docxExporter 的 `split(',')[1]`  | `model/encoding` 增 `dataUriPayload`（与 `dataUri` 族同家 ✓） |
| parse5 QName 三胞胎        | markdownBundle 同一表达式 ×3     | `qNameOf`（唯一拼装点 ✓）                                     |
| 恢复槽位标签 ×3            | documentRepository 报告指认      | `recoverySlotLabel(slot, index?)`                             |
| 块分组键                   | previewBlocks                    | 注释标明形态（单点，无拆解侧）                                |

**引号测量结论（基线 ✓）**：生产代码手工包引号 ≈ 0（属性引号拼装 0、反斜杠转义 0）；语义引号已是既有姿势（`JSON.stringify` ×21、`escapeHtml` 家族、encoding 家族）；scripts/ 全部 `execFileSync(command, args)` argv 形态——**不过 shell ⇒ 无引号可拼**。引号之痛只在仓外临场探针脚本（教训入 agent 记忆，不入仓）。

**不加新门禁条目的理由**：本轮家族皆单文件内聚（往返对两侧同文件，漂移面已最小）；现有三条名单（base64 裸调 / 分隔符归一 / `data:` 拼装）+ 三处判形对账已覆盖高频病根，为低位点加规则会误伤文案类合法拼接。

## 2026-12-16 增补三：层级语义基线（结构交给类型——已验证的边界结论 ✓）

**规则（用户方向 ✓）**：消除拼接是止血"结构压平进分隔符"；下一步是**让类型承载结构**——但仅对**内部**位点（不出模块、不落盘、不跨 API）；跨界面的字符串即契约，不动。

**边界事实（三候选逐一核实）**：

- 大纲消歧键（SEP）：流入 React 行键 + 会话覆盖表 ⇒⇒ **跨界面 ⇒ 契约 ⇒ 不动** ✓
- parse5 QName：界是 parse5 的字符串 API ⇒⇒ **同界 ⇒ 不动** ✓（`qNameOf` 已是语义操作 ✓）
- previewBlocks 复合键：Map 复合键机制——结构化键在 JS Map 下要回退引用相等 ⇒⇒ **字符串是机制本体 ⇒ 不动** ✓

**解码侧普查（`split` 拆解全量）**：剩余位点全在真文本域（markdown 行、DOT 源码、调用栈、CSS 声明、mime 标准格式、front-matter 行迭代）⇒⇒ 字符串即数据。**结论：无内部可升级位点，"结构交给类型"已达均衡**——再升级是无收益的类型剧场。此为基线：新代码若在内部位点把层级压进分隔符字符串，应先问类型。
