/**
 * 代码块独立主题词表（§8H P3）✓：
 *
 * **独立叶子模块（零外部导入）**：同时被 `themeSchema.ts`、`document.ts`、`codePalettes.ts` 消费，
 * 与 `paperSizes.ts` / `paperThemes.ts` 同构，杜绝模型层循环初始化 ✓。
 */

/** **受支持的代码块独立主题 ID（§8H P3）** ✓：与浅色文档纸面自由组合 ✓。 */
export const CODE_THEME_IDS = ['light-clean', 'dark-card'] as const;

export type CodeThemeId = (typeof CODE_THEME_IDS)[number];

export const DEFAULT_CODE_THEME: CodeThemeId = 'light-clean';

/** **代码块主题归一化** ✓：缺省或未识别值安全回落至 `'light-clean'` ✓。 */
export function normalizeCodeTheme(theme: string | undefined): CodeThemeId {
  return (CODE_THEME_IDS as readonly string[]).includes(theme ?? '')
    ? (theme as CodeThemeId)
    : DEFAULT_CODE_THEME;
}
