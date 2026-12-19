# HTML 静态能力契约 H0/H1

能力清单见 html-capabilities.json。status 区分 planned、unverified、verified、unsupported；适配分 native、mapped、static、unsupported。JSON 中的目标适配不是当前能力声明。

批准语义HTML、MathML/SVG及受管理模板；普通Markdown不执行作者JS，不接入任意CSS。预览与独立HTML共享正文CSS，默认HEX/RGB；应用OKLCH独立。A4及DOCX分别验收；字体/资源/环境未测试时不得标verified。

验证记录须有 featureId、提交、环境/版本、模式、格式、日期、检测/真实显示结果、文字可选取/可编辑/交互/视觉及限制。H2–H4均未实施，0.9标签不变。源码原文权威；导出冻结文档修订。数据不丢失、图表不留占位、失败不宣称成功为强制要求。

当前证据索引：../acceptance/html-review-evidence.json，审查说明：../reviews/html-review-2026-10-24.md。html-capabilities.json中的status仍为跨环境总体unverified；索引中的sample-verified只适用于指定Windows/Chromium、样例和检测层次，不能覆盖Word阅读器、实体打印或H2–H4。禁止以语法检测替代显示，也不以ZIP对象存在替代原生可编辑/视觉验证。

## 外来 HTML契约规则（2026-12-19 自 contracts/ 迁入）

## 范围与边界

- 管：外来 HTML 的边界规则 ⇒⇒ 打开一份别人写的 HTML ⇒⇒ 它能带进来什么、不能带进来什么 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**外来 HTML 进门时的那道边界** ⇒⇒ 规则本体在 `engine/src/policy/htmlRules.ts` ✓ ⇒⇒ 净化那层在 `engine/src/render/htmlPolicy.ts` ✓ ⇒⇒⇒④ 导出那侧的产物与字节在 `export-artifacts.json` ✓ ⇒⇒ 不在这份里 ⇒⇒⇒④

## 规则清单

| 编号         | 规则                                                                                                                                                                                                                                                             | 强制点                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `INV-HTML-1` | **URL 只放行那几种** ⇒⇒ 片段 ✓、相对路径 ✓、http(s) ✓、mailto ✓ ⇒⇒ `javascript:` ✓、`data:text/html` ✓、`vbscript:` ✓、`file:` ✓、协议相对 `//host` ✓ 一律拒绝 ⇒⇒⇒④ ⇒⇒ 图片才放行 `data:image/*;base64` ✓ 与 `blob:https://` ✓ ⇒⇒⇒④ ⇒⇒ 带控制字符的一律拒绝 ⇒⇒⇒④ | `tests/unit/html-boundary.test.ts` |
| `INV-HTML-2` | **样式只留白名单那几条** ⇒⇒ 白名单外 ✓、`!important` ✓、`url()` ✓、`var()`/`env()`/`attr()`/`expression()` ✓ 一律去掉 ⇒⇒⇒④ ⇒⇒ 剩下的按原样拼回 ⇒⇒⇒④                                                                                                              | `tests/unit/html-boundary.test.ts` |
| `INV-HTML-3` | **颜色只认 HEX/RGB** ⇒⇒ 具名色 ✓、`oklch()` ✓、`rgb(var(--x))` ✓ 一律抛错 ⇒⇒⇒④ ⇒⇒ 抛错而不是改写成别的 ⇒⇒⇒④                                                                                                                                                      | `tests/unit/html-boundary.test.ts` |
| `INV-HTML-4` | **片段引用按新 id 改写** ⇒⇒ `href` ✓、`style`/`fill`/`stroke` 里的 `url(#id)` ✓、`aria-labelledby` ✓ 都要改 ⇒⇒⇒④ ⇒⇒ 认不出的 id 原样留下 ⇒⇒⇒④ ⇒⇒ 别的属性不动 ⇒⇒⇒④                                                                                               | `tests/unit/html-boundary.test.ts` |
| `INV-HTML-5` | **净化之后剩下什么** ⇒⇒ 脚本 ✓、内嵌框架 ✓、样式表 ✓、事件属性 ✓、`javascript:` 链接 ✓ 一律没有 ⇒⇒⇒④ ⇒⇒ 语义（figcaption ✓）与公式（MathML ✓）与图形（SVG ✓）还在 ⇒⇒⇒④ ⇒⇒ 作者的类名只留注册过的那几个 ⇒⇒⇒④                                                      | `tests/unit/html-boundary.test.ts` |

## 补充

**version**：

```json
1
```

契约 JSON：[html-boundary.json](../design/contracts/html-boundary.json)（骨架已迁至 `docs/design/contracts/`（与正文同目录），供 `check:contracts` 门禁校验强制点；骨架迁出后本节为唯一出处）。

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。
