import {join} from 'node:path';

import {BUILT_IN_UI_THEMES} from '../src/application/theme/palettes/builtInThemes';
import {
  evaluateBuiltInUiThemes,
  UI_INVERT_PAIR_MIN,
} from '../src/application/theme/uiThemeContract';

/**
 * **UI 主题反色配对门** ✓（INV-UI-1 ✓）：内置主题的每份 scheme 里，反色供效
 * （`mf-invert` 族 ✓）的面（`primarySurfaceDeep`）与字（`primaryInkHighlight`）
 * 对比度须过 `UI_INVERT_PAIR_MIN`（WCAG AA 4.5 ✓ 与编辑区主题同一条线 ✓）。
 * **为什么是门** ✓：配方消费令牌 ⇒⇒ 新主题只要配对失调，反色就在那一套主题下整体失明 ✗
 * ⇒⇒ 在登记处拦住 ✓ 不等用户用眼睛发现 ✓。
 */
const rows = evaluateBuiltInUiThemes(BUILT_IN_UI_THEMES);
const broken = rows.filter((row) => !row.ok);
for (const row of rows) {
  const mark = row.ok ? '✓' : '✗';
  console.log(
    `${mark} ${row.scheme}: 反色配对 ${row.text} on ${row.face} = ${row.ratio}（下限 ${row.minimum}）`,
  );
}
if (broken.length > 0) {
  console.error(`INV-UI-1：${broken.length} 份 scheme 的反色配对低于 ${UI_INVERT_PAIR_MIN}:1`);
  process.exit(1);
}
console.log(
  `INV-UI-1 ✓：${rows.length} 份 scheme 的反色配对全部过 ${UI_INVERT_PAIR_MIN}:1（${join('docs/specs/ui-contract.md')} §3 ✓）`,
);
