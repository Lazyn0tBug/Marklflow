# 导出图失败：页面被当成 XML 解析，浏览器整份不收

## 一、现象

用户在 Windows 真机上导出图失败，日志里只有类别、没有原因：

```
2026-12-13T09:04:26.218Z INFO  event=web_event call_id=91f217a1… command=page_export export_format=image-avif        page_event=call_started
2026-12-13T09:04:26.892Z WARN  event=web_event call_id=91f217a1… error_category=export-failed  source=…/ExportModal.tsx:548
2026-12-13T09:04:26.900Z INFO  event=web_event call_id=91f217a1… command=page_export export_format=image-avif        page_event=call_finished result=error
2026-12-13T09:04:36.006Z INFO  event=web_event call_id=2544795a… command=page_export export_format=image-pages-avif  page_event=call_started
2026-12-13T09:04:36.621Z WARN  event=web_event call_id=2544795a… error_category=export-failed  source=…/ExportModal.tsx:548
```

- **两次都在一秒内失败** ⇒ ⇒ 不是 20 秒的分页超时 ⇒ ⇒ ⇒①
- **AVIF 与 PNG 无关** ⇒ ⇒ 公共段是**捕获**那一段 ⇒ ⇒ ⇒①
- **PDF 不受影响** ⇒ ⇒ PDF 走的是真的打印路径，不用 SVG 套 SVG ⇒ ⇒ ⇒①
- **测试全绿** ⇒ ⇒ 端到端那份文档是纯段落 ⇒ ⇒ 一个 void 元素都没有 ⇒ ⇒ ⇒①

## 二、探针：把捕获那一段搬进浏览器

把 `src/core/export/imageCapture.ts` 的 `rasterizeSvg` 原样搬进页面，对几种页面内容各跑一遍（`tests/e2e/zz-probe.spec.ts`，跑完即删）：

| 页面里有什么                    | 结果                                            |
| ------------------------------- | ----------------------------------------------- |
| `<p>中文正文</p>`                | `ok`（2357 字节 PNG）                            |
| `<p>1 &lt; 2</p>`（`&` 已转义）  | `ok`（1690 字节 PNG）                            |
| `<p>一<br>二</p>`               | `decode` 失败：`The source image cannot be decoded` |
| `<p>上</p><hr><p>下</p>`        | `decode` 失败                                     |
| `<p><img src="data:image/png;…">` | `decode` 失败                                  |
| `<p>a & b</p>`（裸 `&`）         | `decode` 失败                                     |

再在应用里复现一次（文档里放一张图）⇒ **没有下载** ⇒ 与真机同一现象。

## 三、根因

`capturePage` 把一页拼成 **SVG 字符串**，再作为 `data:image/svg+xml` 交给浏览器当图片解码：

```
<svg …><foreignObject …><div …>${css}${element.outerHTML}</div></foreignObject></svg>
```

- `data:image/svg+xml` 按 **XML** 解析 ⇒ ⇒ `outerHTML` 给的是 **HTML** 序列化 ⇒ ⇒ ⇒②
- HTML 的 void 元素（`<br>` `<img>` `<hr>`）在 XML 里必须自闭合 ⇒ ⇒ 不合法 ⇒ ⇒ ⇒②
- 裸 `&` 在 XML 里必须写成 `&amp;` ⇒ ⇒ 不合法 ⇒ ⇒ ⇒②
- 于是**整份不是良构 XML** ⇒ ⇒ 浏览器直接拒绝解码 ⇒ ⇒ `rasterizeSvg` 拿到 `undefined` ⇒ ⇒ ⇒②
- 重试三次仍是空白 ⇒ ⇒ 抛 `图片导出：截图为空，已中止（不给白图）` ⇒ ⇒ ⇒②
- 那是一个普通 `Error` ⇒ ⇒ 导出层只认 `AvifUnsupportedError` 与 `ImagePageLimitError` ⇒ ⇒ ⇒②
- ⇒ ⇒ 落到通用 `export-failed` ⇒ ⇒ 日志载荷只有 `error_category` 与 `source` ⇒ ⇒ **原因一个字都没留下** ⇒ ⇒ ⇒②

**守卫本身是对的**：`hasInk` 宁可不给白图也不给错图（`INV-IMG-6` ✓）⇒ ⇒ 这次是它**误伤**了一份其实能截的页面 ⇒ ⇒ ⇒②

## 四、修法

| 改哪                  | 改成什么                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| `imageCapture.buildSvg` | 用 **DOM 造**那份 SVG，交给 `XMLSerializer` 出去 ⇒ ⇒ void 元素自闭合 ✓、裸 `&` 被转义 ✓ ⇒ ⇒ ⇒③ |
| `imageCapture` 的失败  | 分成四种并各带机器码：`rejected` / `blank` / `pagination-timeout` / `canvas-unavailable` ⇒ ⇒ ⇒③ |
| 导出层                | 捕获这四种 ⇒ ⇒ 各给各的机器码与一句人话 ⇒ ⇒ 能改条件的算**被挡住**、不能的算**这次没成** ⇒ ⇒ ⇒③ |
| 词表（两侧）          | `export-image-rejected` / `export-image-blank` / `export-image-pagination-timeout` / `export-image-canvas-unavailable` ⇒ ⇒ ⇒③ |
| 通知面（`NOTIFYING`） | 四个类别都要**发一条通知** ⇒ ⇒ 否则用户只看到"没成"却不知道为什么 ⇒ ⇒ ⇒⑤ |

新增不变量 `INV-IMG-12`：**截图的载体是良构的 XML** ⇒ ⇒ HTML 序列化不能直接塞进 SVG ⇒ ⇒ ⇒③

## 五、验证：**用例本身也要验**

一直绿的检查不证明任何事 ⇒ ⇒ 每条新用例都要**先证明它能红** ⇒ ⇒ ⇒⑤

| 用例                                             | 怎么证明它有效                                                                                                                                  |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 端到端「带 void 元素的文档也能导出」              | 先量前提：那份 markdown 渲染出来**确实有** `<img>` `<br>` `<hr>` 各一个（否则用例空转）⇒ ⇒ 再把 `buildSvg` 退回旧写法 ⇒ ⇒ **这条变红**（无下载）⇒ ⇒ ⇒⑤ |
| 单测「四种捕获失败各给各的机器码」                | 服务层给出 `status` 与 `category` ⇒ ⇒ 对着四种逐一断言 ⇒ ⇒ ⇒⑤                                                                            |
| 单测「失败也带自己的码，且通知面没有吞掉它」      | 把 `NOTIFYING` 里那一条去掉 ⇒ ⇒ **这条变红**（通知没发出来）⇒ ⇒ ⇒⑤                                                                        |
| 端到端「文档里的图真的进了导出的图」              | 量导出 PNG 里的**红色像素** > 0 ⇒ ⇒ 证明 SVG 那一层没把 `<img>` 丢掉 ⇒ ⇒ ⇒⑤                                                                 |

跑过的门禁：`bun run check`（typecheck ✓、format ✓、lint ✓ 词表两侧各 43 ✓、单测 1176 ✓、build ✓）、受影响的端到端 24 条 ✓、`bun run check:rust`（118 ✓、clippy ✓、fmt ✓）。

## 六、这次留下的两条通用教训

1. **"测试都对"不等于"对的"**：端到端那份文档是纯段落 ⇒ ⇒ 缺陷就在没人写过的形状上 ⇒ ⇒ ⇒④
2. **诊断缺口比缺陷本身更贵**：这次真正卡住的是"日志里没有原因" ⇒ ⇒ 下一次同类问题还是查不出 ⇒ ⇒ ⇒④

## 七、还没做的两件（下一轮）

- **界面不预知浏览器能不能编 AVIF** ⇒ ⇒ 那张卡上仍给 PNG / AVIF 两个选项 ⇒ ⇒ 选到编不出来的那个才失败 ⇒ ⇒ 更好的做法是**按能力禁用** ⇒ ⇒ ⇒⑤
- **失败的用户面文案有两处** ⇒ ⇒ 服务自己那句与词表里那一句 ⇒ ⇒ 现在两处都在 ⇒ ⇒ 以后要收成一处 ⇒ ⇒ ⇒⑤

