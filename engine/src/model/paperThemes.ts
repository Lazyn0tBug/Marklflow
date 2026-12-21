/**
 * 文档浅色纸面主题词表（§8H P2）✓：
 *
 * **独立叶子模块（零外部导入）**：同时被 `themeSchema.ts`、`document.ts`、`documentPalettes.ts` 消费，
 * 与 `paperSizes.ts` 一致，构造上杜绝 `document.ts <-> documentSchema.ts <-> themeSchema.ts` 循环初始化 ✓。
 */

/** **受支持的浅色纸面色系 ID（§8H P2）** ✓：文档纸面始终保持浅色系，不追随工作界面深浅切换 ✓。 */
export const LIGHT_PAPER_THEME_IDS = [
  'clean-white',
  'warm-paper',
  'soft-gray',
  'soft-sage',
] as const;

export type PaperThemeId = (typeof LIGHT_PAPER_THEME_IDS)[number];

/** **兼容历史存储值的纸面主题类型** ✓：旧文档可能残留 `'dark-slate'`，读入放行、渲染自动归入 `'clean-white'` ✓。 */
export type StoredPaperThemeId = PaperThemeId | 'dark-slate';

/** **纸面主题归一化** ✓：将历史 `'dark-slate'` 或未识别值安全归入浅色系默认 `'clean-white'` ✓。 */
export function normalizePaperTheme(theme: string | undefined): PaperThemeId {
  return (LIGHT_PAPER_THEME_IDS as readonly string[]).includes(theme ?? '')
    ? (theme as PaperThemeId)
    : 'clean-white';
}
