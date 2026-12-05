# 已知失败

端到端套件里**已知存在缺陷、暂时不阻塞信号**的用例。它们在规格里用 `test.fixme()` 标注，报告里显示为 fixme 而不是失败；缺陷修好后把标注去掉，用例重新参与门禁。

| 用例                                                                                                                                          | 现象                                                                                         | 首次记录                                     | 状态                 |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------- |
| `tests/e2e/workbench-tabs.spec.ts` → 「keeps flow/A4 cache entries independent and invalidates a changed math configuration」                 | 切换公式输出模式后，流式预览的 `data-preview-reference` 没有失效，断言 `not.toBe(flow)` 失败 | 2026-11-01（早于间距改动，干净基线同样失败） | 待修                 |
| `tests/e2e/workbench-source-scroll.spec.ts` → 「U4(b) a scroll the program wrote does not move the other pane」                               | 程序写的预览滚动把编辑器也带走了（编辑器从 201 行到 211 行），旧机制分不出程序写的滚动       | 2026-12-05（U4 判别用例，`ecbbae1`）         | 待修 ⇒ U5 接线后复跑 |
| `tests/e2e/workbench-source-scroll.spec.ts` → 「U4(c) scrolling the preview while a key is held interrupts the reader」                       | 按住键时在预览里滚轮没有弹出打断对话框，旧门限只管合成期间的滚动                             | 2026-12-05（U4 判别用例，`ecbbae1`）         | 待修 ⇒ U5 接线后复跑 |
| `tests/e2e/workbench-source-scroll.spec.ts` → 「U4(d) clicking the outline while an IME composition is active interrupts the reader」         | 合成期间点击大纲没有弹出打断对话框，旧门限只发通知不打断                                     | 2026-12-05（U4 判别用例，`ecbbae1`）         | 待修 ⇒ U5 接线后复跑 |
| `tests/e2e/workbench-source-scroll.spec.ts` → 「U4(e) the outline chapter follows the editor centre when the viewport height changes」        | 视口高度变化后大纲的当前章节没有按新的中心重算（中心已跨到第四章，大纲仍停在第五章）         | 2026-12-05（U4 判别用例，`ecbbae1`）         | 待修 ⇒ U5 接线后复跑 |
| `tests/e2e/workbench-source-scroll.spec.ts` → 「U4(f) with the sync off each pane keeps its own place, and turning it on aligns the preview」 | 同步重新打开后预览没有对齐编辑器                                                             | 2026-12-05（U4 判别用例，`ecbbae1`）         | 待修 ⇒ U5 接线后复跑 |
| `tests/e2e/workbench-source-scroll.spec.ts` → 「U4(g) a key pressed in the middle of a wheel in the preview interrupts the reader」           | 预览里滚轮中途按键没有弹出打断对话框                                                         | 2026-12-05（U4 判别用例，`ecbbae1`）         | 待修 ⇒ U5 接线后复跑 |

## 约定

- 新增条目时写清**现象**（断言挂在哪、实际是什么）和**首次记录**（哪个基线开始失败），避免把既有缺陷记成新引入。
- 修复后：删掉规格里的 `test.fixme()` 标注、从本表移除该行、在提交说明里写清根因。
- 不把"不稳定"（flaky）长期留在这里：flaky 用例要单独隔离并限期消除，不能当作已知失败长期豁免。
