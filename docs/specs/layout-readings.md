# 版面读数规格（Layout Readings）

应用层的版面读数端口定义在 `src/application/layout/readings.ts`（`LAYOUT_READINGS_CONTRACT` 为代码唯一出处），由 `tests/unit/layout-readings.test.ts` 与 `scripts/check-layout-readings.ts` 校验边界和实现一致性。

## 核心原则

- **读数不存**：版面读数按需现量，只有由观察器负责失效的测量可短时缓存且缓存与失效同处（`INV-WB-9`）。
- **上层不直量**：应用与视图层仅通过 `src/application/layout/readings.ts` 端口读取几何，不直接访问底层 DOM 测量原语（`INV-WB-10`）。

## 读数清单

| #   | id                     | 读数                                   | 含义归属                     | 量法依据                                 | 当前实现                                                                                      | 调用方                                          |
| --- | ---------------------- | -------------------------------------- | ---------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1   | `editor-lines`         | 编辑器的行 ↔ 像素（量、放）            | 标准的（行、像素）           | CodeMirror 6 行块度量 API                | CodeMirror 6 `EditorView` 行块读取（`src/components/editor/cm6Measure.ts`）                   | `viewSync` 的 `measureEditor` / `placeEditor`   |
| 2   | `preview-blocks`       | 预览的块（视口顶在哪一块、某行落在哪） | 应用模型（带源码行号的元素） | CSSOM View（盒子几何、滚动偏移）         | `src/platform/web/layout/previewBlocks.ts` 与 `src/components/preview/usePreviewPlacement.ts` | `viewSync` 的 `measurePreview` / `alignPreview` |
| 3   | `pane-geometry`        | 面板几何（下限、分隔条、窄屏阈值）     | 应用模型（CSS 表达式阈值）   | CSSOM（计算样式值）                      | `src/platform/web/layout/lengthProbe.ts` + `src/platform/web/layout/paneReadings.ts`          | `App.tsx`                                       |
| 4a  | `print-paper`          | 纸张与打印框（打印）                   | 标准的（物理毫米）           | CSS Paged Media（`@page`、`break-*`）    | 打印引擎与毫米样式定义（`engine/src/model/paperSizes.ts`）                                    | 打印宿主                                        |
| 4b  | `screen-pages`         | 屏幕上的分页                           | 标准的（页）                 | 无原生屏幕分页标准                       | Paged.js（`engine/src/render/htmlPaginator.ts`）                                              | `htmlPaginator`                                 |
| 5   | `ink-center`           | 文字的墨迹中心（光学对齐）             | 标准的（字形度量）           | Canvas 字形度量（`text-box` 在此不适用） | `src/platform/web/textMetrics.ts`                                                             | `Sidebar.tsx`                                   |
| 6   | `rendered-pixels`      | 渲染出来的像素（图片导出）             | 标准的（光栅像素）           | Web 端无免授权原生截图接口               | iframe + Paged.js + SVG `foreignObject` 光栅化（`src/platform/web/imageCapture.ts`）          | 导出服务                                        |
| 7   | `preview-scroll-ratio` | 预览的滚动比（工具坞的阅读进度）       | 应用模型（0..1 的阅读位置）  | CSSOM View（滚动位置与滚动范围）         | `src/platform/web/layout/previewScroll.ts`                                                    | `App.tsx`（工具坞比例事实）                     |

> 维护说明：本表的序号 `#` 与 `id` 列由 `tests/unit/layout-readings.test.ts` 与 `src/application/layout/readings.ts` 逐行核对。变更读数来源时须同步更新代码常量与本表。
