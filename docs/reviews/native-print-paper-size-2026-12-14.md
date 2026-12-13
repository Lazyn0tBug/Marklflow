# 桌面端导出 PDF：纸张被钉死成 A4

## 一、现象

用户在顶栏把纸张改成 **A3**（或 B5）：

| 地方           | 用的是哪张纸                                             |
| -------------- | -------------------------------------------------------- |
| 预览分页       | **A3** ✓（分页舞台用文档那张纸 ✓）                        |
| 网页端导出 PDF | **A3** ✓（`@page{size:A3}` ✓ + 打印宿主写 CSS 毫米 ✓）     |
| **桌面端导出 PDF** | **A4** ⇒⇒ 内容按 A3 排、纸却是 A4 ⇒⇒ 页面尺寸与预览对不上 ⇒⇒ |

⇒⇒ 默认是 A4 ⇒⇒ 默认路径上两个根一致 ⇒⇒ ⇒④
⇒⇒ 改了纸张才分叉 ⇒⇒ 而桌面壳那条路**本轮没有真机验证** ⇒⇒ ⇒④

## 二、代码上断在哪

**改纸张这条路是通的** ⇒⇒ `src/components/header/TopBar.tsx:309` ⇒⇒ `onPaperSizeChange` ⇒⇒
`withPaperSize`（`src/application/workspace/documentOptions.ts:26`）⇒⇒ 改的是当前文档的主题 ✓ ⇒⇒ ⇒④

**分页与产物都用那张纸** ⇒⇒ `src/core/render/documentPaginator.ts:28`（分页 ✓）⇒⇒
`src/core/export/pdfExporter.ts:26`（`@page{size:…}` ✓）⇒⇒ ⇒④

**网页根守住了** ⇒⇒ `src/core/platform/web/pdfDelivery.ts:41`（打印宿主写 CSS 毫米 ✓）⇒⇒ ⇒④

**原生根没守住** ⇒⇒ 尺寸**在边界上被丢掉了** ⇒⇒ ⇒④

1. `src/application/exports/exportService.ts:97` ⇒⇒ 端口的签名**带着**那张纸 ✓ ⇒⇒ `:304` ⇒⇒ 也**传了** ✓ ⇒⇒ ⇒④
2. `src/core/platform/tauri/exportService.ts:25` ⇒⇒ `deliverPdfNative(html, file)` **只接两个参数** ⇒⇒
   ⇒⇒ 第三个（那张纸）**被丢掉** ✓ ⇒⇒ ⇒④
3. `src-tauri/src/files/pdf.rs:80` ⇒⇒ `print_native_pdf` 命令**没有纸张参数** ✓ ⇒⇒ ⇒④
4. `src-tauri/src/print_com.rs:96` ⇒⇒ 页面尺寸**显式钉死** ⇒⇒ `SetPageWidth`/`SetPageHeight` ⇒⇒ ⇒④

⇒⇒ **端口的形状是对的** ⇒⇒ 断的是**原生那一侧没接** ⇒⇒ ⇒④
⇒⇒ ⇒□ 这正是"一个根有、另一个根没有"那种形状 ⇒⇒ 与 §2.2 的 AVIF 是同一类 ⇒⇒ ⇒④

## 三、已经做掉的部分

- **尺寸本身只有一处** ⇒⇒ `docs/contracts/paper-sizes.json` ✓ ⇒⇒
  页面侧（`src/core/model/paperSizes.ts` ✓）与原生侧（`src-tauri/src/paper.rs` ✓）读**同一个文件** ✓ ⇒⇒ ⇒④
  ⇒⇒ 原生那侧原来写着 `210.0 / 25.4` ✓ ⇒⇒ 现在从契约取 ✓ ⇒⇒ ⇒④
- **契约写下了那条规则** ⇒⇒ `INV-PAPER-2`（`docs/contracts/paper-sizes.json` ✓）⇒⇒
  ⇒⇒ 导出产物的纸张尺寸就是文档选的那张纸 ⇒⇒ 两个根都要守 ✓ ⇒⇒ ⇒④
  ⇒⇒ ⇒□ **原生根目前没守** ⇒⇒ 那一条记在这份复核里 ⇒⇒ ⇒④
- **网页根那条被强制着** ⇒⇒ `tests/unit/pdf-export.test.ts` ✓、`tests/unit/pdf-delivery.test.ts` ✓ ⇒⇒ ⇒④

## 四、要改的话，改哪几处

1. `deliverPdfNative` **接住**那张纸 ⇒⇒ 传给命令 ✓
2. `print_native_pdf` 命令**多一个参数** ⇒⇒ 名字要在那份契约里 ⇒⇒ 不认就退回 A4 并说明 ✓
3. COM 那层**按传进来的名字取尺寸** ⇒⇒ 不再钉死 A4 ✓
4. **真机验证** ⇒⇒ Windows 桌面壳 ⇒⇒ 选 A3 ⇒⇒ 导出 ⇒⇒ PDF 的页面尺寸是 A3 ✓ ⇒⇒ ⇒④
   ⇒⇒ ⇒□ 这一步**本轮做不到** ⇒⇒ 本机是 macOS ⇒⇒ 桌面壳那条路**一个真机证据都没有** ⇒⇒ ⇒④

## 五、这一轮的证据到哪

- **已验** ⇒⇒ 契约对账 ✓、页面侧与原生侧读同一份尺寸 ✓（`tests/unit/paper-sizes.test.ts` ✓ 与
  `src-tauri/src/paper.rs` 的 `inv_paper_1_…` ✓）、Rust 两侧测试 ✓、Windows 侧交叉编译 ✓（含新模块 `paper` ✓）
- **未验** ⇒⇒ 桌面壳上的真机行为 ⇒⇒ 本机没有那个环境 ⇒⇒ ⇒④
  ⇒⇒ ⇒□ 这一份复核里的"现象"那一节是**读代码读出来的** ⇒⇒ 不是真机看到的 ⇒⇒ ⇒④
