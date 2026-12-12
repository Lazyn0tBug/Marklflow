# PDF 导出没有文件名；导出对话框要点两次（未结记录）

日期：2026-12-12；基线：`architecture-refactor / ecc8e19`；环境：macOS（`bun run dev`，浏览器）与 Windows（桌面壳）各一轮。

本文只记录**这一轮要解决、但没有解决完**的问题 ⇒⇒ 现象、已知事实、平台证据、未核实的部分、下一步要采的证据 ⇒⇒ **不宣布任何一条已解决** ⇒⇒ ⇒④

---

## 一、PDF 导出没有文件名（未结）

### 1.1 现象

用户在浏览器那一轮导出：**Word 导出正常（有名字）**，**PDF 导出没有名字** ⇒⇒ 原话「word export is ok, pdf export is no filename, yet.」⇒⇒ ⇒④

**这条观察发生在 `6914200`（打印宿主按产物命名）之后** ⇒⇒ 那个提交没有改变用户看到的东西 ⇒⇒ ⇒④

### 1.2 那一轮日志说了什么

`log/markflow.dev.90891.log.2026-12-12`（2026-12-12T14:45Z）：

```
call_started  command=page_export export_format=docx
call_finished command=page_export export_format=docx  result=ok
call_started  command=page_export export_format=print-pdf
call_finished command=page_export export_format=print-pdf result=ok
```

⇒⇒ 两次导出**都走完了并报告成功** ⇒⇒ ⇒④
⇒⇒ **所以"没有文件名"不是我们抛错造成的** ⇒⇒ 它是**系统保存窗口给的名字** ⇒⇒ ⇒④
⇒⇒ 与 DOCX 的差别在**交付方式** ⇒⇒ DOCX 走字节保存（名字由我们的保存器/选择器给）⇒⇒ PDF 走**系统打印流程**（名字由那个流程给）⇒⇒ ⇒④

**同一天更早的两轮（14:31Z）却是失败的** ⇒⇒ `export_format=docx` 与 `export_format=print-pdf` 都 `result=error`，`error_category=export-failed`，定位串落在用户那份工作副本的 `ExportModal.tsx:486`（catch 那一段）⇒⇒ ⇒④
⇒⇒ 之后 14:34Z 与 14:45Z 两轮都正常 ⇒⇒ **"整批报错 e-3"这一条自己消失了，原因未定位** ⇒⇒ 与本文两条无关，但仍未结 ⇒⇒ ⇒④

### 1.3 代码里名字其实一路都在

| 位置 | 事实 |
| ---- | ---- |
| `src/application/exports/exportService.ts:199-203` | PDF 分支把 `file.baseName` 交给生成器：`generatePdfHtml(artifact, {title: file.baseName})` |
| `src/core/export/pdfExporter.ts:11-16` | 生成器把它写进交付 HTML 的 `<title>` |
| `src/core/platform/web/pdfDelivery.ts:87-91` | 交付时又把它当作**打印宿主（iframe 元素）的 `title` 属性**（`6914200` 改的就是这里） |

⇒⇒ **应用手里有名字，而且给了两处** ⇒⇒ 一处是**被打印那份文档的 `<title>`** ✓ ⇒⇒ 一处是**iframe 元素的 `title` 属性** ✓ ⇒⇒ ⇒④

### 1.4 平台那边的机制（外部证据）

- **Chrome 取的是**顶层文档**的 `document.title`，不是被打印那一帧的** ⇒⇒ iframe 自己的标题**不算数** ⇒⇒ ⇒④
  证据：[StackOverflow 42014507（Kaiido 的答案）](https://stackoverflow.com/questions/42014507/)：Chrome 忽略 iframe 的 `document.title`，读顶层文档的；同源的做法是 `document.title = window.parent.document.title = "yourTitle"` 再 `print()`。
- **Chrome 还是异步读的** ⇒⇒ `print()` 之后才去取 ⇒⇒ 改完标题要**保持住几秒**（约 3 秒）⇒⇒ 框架回写标题时还会被覆盖 ⇒⇒ ⇒④
  证据：[同一篇的 gist 修订](https://gist.github.com/danielrose7/adb604b9334118d98de6e856efd043df/revisions)。
- **顶层标题为空时** ⇒⇒ 系统给一个通用名（`Document.pdf`）⇒⇒ ⇒④
  证据：[《How to Set a Custom File Name When Saving a Print Page》](https://www.xjavascript.com/blog/javascript-how-to-create-a-custom-file-name-for-a-file-while-saving-the-print-page)。
- **Windows 的「Microsoft Print to PDF」直接给空名** ⇒⇒ 驱动层取什么名字，应用管不了 ⇒⇒ ⇒④
  证据：本仓 [PDF导出名称传递及系统保存边界](pdf-export-filename-2026-10-26.md)（2026-10-26，用户原始反馈：Windows 保存名为空、macOS 带默认名）与 [EX-W0 手动清单](../acceptance/ex-w0-native-manual-checklist-2026-11-01.md) §3.2（Windows 两行的"未修改前默认名"至今**待填**）⇒⇒ ⇒④

### 1.5 因此，`6914200` 的两个结论要复核

`6914200` 的提交说明与它同步写进 [总体设计 §8.2](../design/Markdown编辑器总体设计方案_V0.2.11.md)（第 17 行与第 900 行）断言：

> **打印宿主的标题就是产物的名字** ⇒ ⇒ 系统保存窗口里那个名字取自被打印的那一帧的标题

⇒⇒ **与 §1.4 的平台证据冲突** ⇒⇒ 那句话目前**不能当事实** ⇒⇒ ⇒④
⇒⇒ 而且 `6914200` 改的是 **iframe 元素的 `title` 属性** ⇒⇒ 它是**无障碍名** ⇒⇒ **不是**被打印文档的 `<title>` ⇒⇒ ⇒④
⇒⇒ 换句话说：**应用侧该给的名字一直给了** ⇒⇒ **平台侧取的是另一个名字** ⇒⇒ ⇒④

### 1.6 未核实的部分（下一台机器要补）

1. **用户是在哪一轮看到"没有文件名"的** ⇒⇒ 浏览器（Chrome 打印预览 → 存储为 PDF）还是桌面壳（WebView2 → Microsoft Print to PDF）⇒⇒ 两条路的机制**不同** ⇒⇒ ⇒④
2. **那个保存窗口里的默认名字具体是什么** ⇒⇒ 空？`Document.pdf`？应用标题？⇒⇒ ⇒④
3. **应用标题在打印那一刻是不是真的为空** ⇒⇒ 浏览器里 `index.html` 有标题 ⇒⇒ 桌面壳里由 Tauri 决定 ⇒⇒ **两处不一样** ⇒⇒ ⇒④
4. **DOCX 的名字为什么是好的** ⇒⇒ 走的是我们的选择器（浏览器 `showSaveFilePicker` / 原生保存对话框）⇒⇒ 名字由我们给 ⇒⇒ ⇒④

### 1.7 可选路线（**都未决**，本轮不选）

| 路线 | 做法 | 代价 |
| ---- | ---- | ---- |
| A. 借顶层标题 | 打印前把**顶层** `document.title` 临时换成 `file.baseName`，打印后（约 3 秒内）换回 | 改应用/标签页标题；Chrome 异步读 ⇒ ⇒ 要保持 ⇒ ⇒ 有竞态；**桌面壳里改的是窗口标题** |
| B. 换交付路径 | 桌面壳走**原生根**（`conf/markflow.toml` 的 `export.root = "native"`）⇒ ⇒ 名字由原生保存对话框给 | 只在 Windows 有原生静默 PDF；根是**启动时定的** ⇒⇒ 改配置即换行为；不回落那条规矩仍成立 |
| C. 认下平台名 | 承认系统打印流程给什么就是什么 ⇒⇒ 界面明说 | 用户要的"文件名"就没有了 |
| D. 自己出字节 | 应用内生成 PDF 字节 ⇒⇒ 名字完全由我们给 | 设计已明确**不**把 html2canvas + jsPDF 当默认路径；文字可选/可检索是硬要求 ⇒⇒ 成本高 |

⇒⇒ **A 与 B 都还不成立** ⇒⇒ 差一条证据：**平台到底取哪个名字**（§1.6 第 2、3 条）⇒⇒ ⇒④

---

## 二、导出对话框要点两次（未结）

### 2.1 现象（原话）

> another bug is, I need click the button twice, because the second option will show after I click first.

⇒⇒ 「点了第一个之后，第二个选项才出现」⇒⇒ 所以**要点两次** ⇒⇒ ⇒④
⇒⇒ **哪个按钮、哪个"第二选项"，未确认** ⇒⇒ ⇒④

### 2.2 候选位置

| 位置 | 事实 |
| ---- | ---- |
| `src/components/export/ExportTargetStrip.tsx` | 目标轨：受控单选组（Radix `ToggleGroup type="single"`）；每个目标项上还有 `onFocus={() => props.onChange(choice.id)}`；**选中后用 `behavior: 'smooth'` 把选中那张滚到中间** |
| `src/components/export/ExportModal.tsx:630` | 下面那张详情卡只渲染**当前选中目标**的选项（`targetOptions[target]`）⇒⇒ 没选中就没有 ⇒⇒ ⇒④ |
| `src/components/export/ExportModal.tsx:585` | 「建议文件名」那行随所选目标变 |

⇒⇒ 三个候选机制，**都还没核** ⇒⇒ ⇒④
- **(a) 目标轨的滚动动画**：第一次点击时那张卡正在被平滑滚动 ⇒⇒ 落点变了 ⇒⇒ ⇒④
- **(b) 受控单选组 + focus 回调两次上报**：`onFocus` 与 `onValueChange` 都改同一个值 ⇒⇒ ⇒④
- **(c) 交互本该如此**：选中目标才出现该目标的选项 ⇒⇒ 于是"选 PNG"要点目标再点单选 ⇒⇒ 是**交互设计**问题，不是缺陷 ⇒⇒ ⇒④

### 2.3 下一台机器要采的

1. **点的是哪个控件**（目标轨上的卡？详情卡里的选项？还是「立即导出并保存」？）⇒⇒ ⇒④
2. **第二次点的是不是同一个控件** ⇒⇒ ⇒④
3. **第一次点击之后界面变了什么**（出现了什么"第二选项"）⇒⇒ ⇒④
4. 最好一段 **10 秒录屏** ⇒⇒ 比文字描述省事 ⇒⇒ ⇒④

---

## 三、这一轮顺手记下的其它未结项

1. **浏览器那一轮导出曾整批报错**（`error_category=export-failed`，两次都在 `export_format=docx` / `print-pdf` 上）⇒⇒ 14:31Z 红、14:34Z 与 14:45Z 绿 ⇒⇒ **原因未定位** ⇒⇒ ⇒④
2. **CI-20 / CI-21** 仍未定位（见 [故障档案](../ci-incidents.md)）⇒⇒ ⇒④
3. **EX-W0 §3.2 的 Windows 默认名两行仍"待填"** ⇒⇒ 与本文第一条同源 ⇒⇒ ⇒④
4. **PDF 交付的字体与文字层**在浏览器路径上与原生路径**不同**（Web 路径经系统驱动 ⇒⇒ 无文本层；原生路径经 WebView2 ⇒⇒ 字体全嵌入、有文本层）⇒⇒ 见 [D8/M9 接入计划 §2](../design/export-outputs-d8-m9-plan-2026-11-05.md) 的并排对照 ⇒⇒ ⇒④

---

## 四、下一台机器的清单

- [ ] 确认"没有文件名"发生在**哪条交付路径**上（浏览器打印预览 / 桌面壳系统打印）⇒⇒ 记下保存窗口里**未经修改**的默认名 ⇒⇒ （§1.6）
- [ ] 记下**打印那一刻**应用顶层 `document.title` 的值（浏览器与桌面壳各一次）⇒⇒ （§1.6 第 3 条）
- [ ] 决定 §1.7 的路线（A／B／C／D）⇒⇒ **先有 §1.6 的证据再定** ⇒⇒
- [ ] 复核 [总体设计 §8.2](../design/Markdown编辑器总体设计方案_V0.2.11.md) 里那句话 ⇒⇒ 与平台证据冲突时**改文档**（不是改历史）⇒⇒ （§1.5）⇒⇒ 本轮已把那句改成「平台取哪个名字，未核」⇒⇒ **机制定下来后再改一次** ⇒⇒ ⇒④
- [ ] 复核 `src/core/platform/web/pdfDelivery.ts` 里那几行注释 ⇒⇒ 它现在写着「平台给这次打印起的名，取的是被打印的那一帧的标题」⇒⇒ **这句与 §1.4 的证据冲突** ⇒⇒ ⇒④
- [ ] `6914200` 的提交说明里同一句话**改不了**（历史）⇒⇒ 记在这里，不假装它成立 ⇒⇒ ⇒④
- [ ] 采 §2.3 的四项 ⇒⇒ 定 §2.2 的三个候选里哪一个成立 ⇒⇒
- [ ] 定位 §3.1 那条"自己消失的整批报错" ⇒⇒

## 相关

- [故障档案](../ci-incidents.md)：CI-19—CI-26（导出与预览那一批偶发红）
- [导出名称契约](../design/export-filename-contract-2026-10-29.md)：名字只有一处事实（`exportFile`）⇒⇒ 与本文是同一处事实的不同交付面
- [D8/M9 接入计划](../design/export-outputs-d8-m9-plan-2026-11-05.md)：两个根的分工与并排对照
- [EX-W0 手动清单](../acceptance/ex-w0-native-manual-checklist-2026-11-01.md)：系统保存与默认名的**当前**手动验收口径
