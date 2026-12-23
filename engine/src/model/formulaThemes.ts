/**
 * 公式（Formula）呈现主题词表（三角色文档呈现模型）✓：
 *
 * **独立叶子模块（零外部导入）**：v1 仅提供 `'document-ink'`（跟随文档正文墨色），
 * 为模型层确立公式角色占位并预留 `--mf-formula-ink` 样式槽位；待引入第二套真实公式观感后再进入弹层 UI ✓。
 */

export const FORMULA_THEME_IDS = ['document-ink'] as const;

export type FormulaThemeId = (typeof FORMULA_THEME_IDS)[number];

export const DEFAULT_FORMULA_THEME: FormulaThemeId = 'document-ink';

/** **公式主题归一化** ✓：缺省或未识别值安全回落至 `'document-ink'` ✓。 */
export function normalizeFormulaTheme(theme: string | undefined): FormulaThemeId {
  return (FORMULA_THEME_IDS as readonly string[]).includes(theme ?? '')
    ? (theme as FormulaThemeId)
    : DEFAULT_FORMULA_THEME;
}
