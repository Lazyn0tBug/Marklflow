# 桌面端导出 PDF：纸张被钉死成 A4（**已接上**）

## 一、现象

用户在顶栏把纸张改成 **A3**（或 B5）：

| 地方               | 用的是哪张纸                                             |
| ------------------ | -------------------------------------------------------- |
| 预览分页           | **A3** ✓（分页舞台用文档那张纸 ✓）                        |
| 网页端导出 PDF     | **A3** ✓（`@page{size:A3}` ✓ + 打印宿主写 CSS 毫米 ✓）     |
| **桌面端导出 PDF** | **A4** ⇒⇒ 内容按 A3 排、纸却是 A4 ⇒⇒ 页面尺寸与预览对不上 ⇒⇒ |

⇒⇒ 默认是 A4 ⇒⇒ 默认路径上两个根一致 ⇒⇒ ⇒④
⇒⇒ 改了纸张才分叉 ⇒⇒ 而桌面壳那条路**没有真机验证** ⇒⇒ ⇒④

## 二、代码上断在哪（**已接上**）

**改纸张这条路是通的** ⇒⇒ `src/components/header/TopBar.tsx:309` ⇒⇒ `onPaperSizeChange` ⇒⇒
`withPaperSize`（`src/application/workspace/documentOptions.ts:26`）⇒⇒ 改的是当前文档的主题 ✓ ⇒⇒ ⇒④

**分页与产物都用那张纸** ⇒⇒ `src/core/render/documentPaginator.ts:28`（分页 ✓）⇒⇒
`src/core/export/pdfExporter.ts:26`（`@page{size:…}` ✓）⇒⇒ ⇒④

**网页根守住了** ⇒⇒ `src/core/platform/web/pdfDelivery.ts:41`（打印宿主写 CSS 毫米 ✓）⇒⇒ ⇒④

**原生根原来没守住** ⇒⇒ 尺寸**在边界上被丢掉了** ⇒⇒ ⇒④

1. `src/application/exports/exportService.ts:97` ⇒⇒ 端口的签名**带着**那张纸 ✓ ⇒⇒ `:304` ⇒⇒ 也**传了** ✓ ⇒⇒ ⇒④
2. `src/core/platform/tauri/exportService.ts` ⇒⇒ `deliverPdfNative(html, file)` **只接两个参数** ⇒⇒
   ⇒⇒ 第三个（那张纸）**被丢掉** ✓ ⇒⇒ ⇒④
3. `src-tauri/src/files/pdf.rs` ⇒⇒ `print_native_pdf` 命令**没有纸张参数** ✓ ⇒⇒ ⇒④
4. `src-tauri/src/print_com.rs` ⇒⇒ 页面尺寸**显式钉死** ⇒⇒ `SetPageWidth`/`SetPageHeight` ⇒⇒ ⇒④

⇒⇒ **端口的形状是对的** ⇒⇒ 断的是**原生那一侧没接** ⇒⇒ ⇒④
⇒⇒ ⇒□ 这正是"一个根有、另一个根没有"那种形状 ⇒⇒ 与 §2.2 的 AVIF 是同一类 ⇒⇒ ⇒④

## 三、接上了（这一轮）

**那张纸一路送到打印设置** ⇒⇒ ⇒④

| 那一跳                                                            | 现在是什么                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------ |
| `src/application/exports/exportService.ts`                        | 端口**带着**那张纸 ✓、**传了** ✓                              |
| `src/core/platform/tauri/exportService.ts`                        | `deliverPdfNative(html, file, paperSize = 'A4')` ✓ ⇒⇒ **接住了** |
| `src/core/platform/tauri/files.ts`                                | `printNativePdf(key, html, paperSize)` ⇒⇒ 命令**带上了** ✓      |
| `src-tauri/src/files/pdf.rs`                                      | 命令多一个 `paper_size` ✓ ⇒⇒ `resolve_paper` **先认** ✓        |
| `src-tauri/src/pdf_print.rs` · `platform.rs` · `print_host.rs`     | 一路把**那张纸**传下去 ✓                                       |
| `src-tauri/src/print_com.rs`                                      | `SetPageWidth`/`SetPageHeight` **按那张纸** ✓ ⇒⇒ 不再钉死 A4 ✓  |

**认不得就不猜** ⇒⇒ `resolve_paper` ⇒⇒ 名字要在那份契约里 ⇒⇒ 认不得**报错** ⇒⇒
⇒⇒ 不静默换成 A4 ⇒⇒ 静默换掉 ⇒⇒ 产物与预览对不上 ⇒⇒ 那是最坏的失败 ✓ ⇒⇒ ⇒④
⇒⇒ **没给就是默认那张** ⇒⇒ 旧的调用方照样能打 ✓ ⇒⇒ ⇒④

**诊断句不再丢掉** ⇒⇒ 命令边界那条日志**带上原因**了 ✓ ⇒⇒ ⇒④
⇒⇒ ⇒□ 此前 `failure.reason` **被丢掉了** ⇒⇒ 只剩一个 `print-failed` ⇒⇒ ⇒④

**尺寸本身只有一处** ⇒⇒ `docs/contracts/paper-sizes.json` ✓ ⇒⇒
页面侧（`src/core/model/paperSizes.ts` ✓）与原生侧（`src-tauri/src/paper.rs` ✓）读**同一个文件** ✓ ⇒⇒ ⇒④

**契约** ⇒⇒ `INV-PAPER-2`（`docs/contracts/paper-sizes.json` ✓）⇒⇒ 两个根都要守 ✓ ⇒⇒ ⇒④
⇒⇒ 强制点：网页根两个用例 ✓、页面侧那个用例 ✓、原生侧 `files/pdf.rs` 的 `inv_paper_2_…` ✓ ⇒⇒ ⇒④

## 四、这一轮的证据到哪

- **已验** ⇒⇒ 页面侧把那张纸交给命令 ✓（`tests/unit/tauri-export-service.test.ts` ✓）⇒⇒
  原生侧**只认契约里那张纸** ✓（`files/pdf.rs` 的 `inv_paper_2_…` ✓）⇒⇒
  Rust 两侧测试 ✓、Windows 侧交叉编译 ✓（含新参数的那条 COM 路 ✓）
- **先证明它能红** ⇒⇒ 页面侧把那张纸丢掉 ⇒⇒ 那条用例红了 ✓ ⇒⇒
  原生侧认不得时静默换 A4 ⇒⇒ 那条用例红了 ✓ ⇒⇒ ⇒④
- **未验** ⇒⇒ **桌面壳上的真机行为** ⇒⇒ 本机是 macOS ⇒⇒ **这一步本轮做不到** ⇒⇒ ⇒④
  ⇒⇒ ⇒□ "选 A3 ⇒⇒ 导出的 PDF 页面是 A3"这件事**还没有真机证据** ⇒⇒ ⇒④
  ⇒⇒ ⇒□ 代码这一侧是**读出来的**：端口带着 ✓、实现接了 ✓、命令带上了 ✓、打印设置按它设了 ✓ ⇒⇒ ⇒④
